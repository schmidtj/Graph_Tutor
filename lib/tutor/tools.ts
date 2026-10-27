import { tool } from "ai";
import { z } from "zod";
import {
  AskUserQuestionInput,
  PresentPlanInput,
  QuizInput,
  type LessonPlan,
  type SessionId,
  type ToolName,
} from "@/lib/domain";
import { kg } from "@/lib/kg/graph";
import { isToolActive, nextPhase } from "@/lib/tutor/phases";
import { findNode, markNode, planIssues } from "@/lib/tutor/plan";
import { research } from "@/lib/tutor/research";
import { getSession, updateSession, type SessionRecord } from "@/lib/tutor/store";
import { summarizeLearnerContext } from "@/lib/tutor/systemPrompt";
import { visualize } from "@/lib/tutor/visualize";
import { buildWidget } from "@/lib/tutor/widget";

export type PhaseOutput = { phase: "plan" | "done" };
export type NodeOutput = { nodeKey: string; label: string; event: "current" | "done"; plan: LessonPlan };

const QuizToolInput = QuizInput.superRefine((quiz, ctx) => {
  const values = new Set(quiz.options.map((o) => o.value));
  const answers = Array.isArray(quiz.correctAnswer) ? quiz.correctAnswer : [quiz.correctAnswer];
  for (const answer of answers) {
    if (!values.has(answer)) ctx.addIssue({ code: "custom", message: `correctAnswer "${answer}" matches no option value` });
  }
  if (values.size !== quiz.options.length) ctx.addIssue({ code: "custom", message: "option values must be unique" });
  if (!quiz.multiSelect && answers.length !== 1) ctx.addIssue({ code: "custom", message: "single-select quizzes take one correctAnswer" });
});

const PlanToolInput = PresentPlanInput.superRefine((plan, ctx) => {
  for (const message of planIssues(plan)) ctx.addIssue({ code: "custom", message });
});

function sessionIn(sessionId: SessionId, toolName: ToolName): SessionRecord {
  const session = getSession(sessionId);
  if (!session) throw new Error(`session ${sessionId} not found`);
  if (!isToolActive(session.phase, toolName)) {
    throw new Error(`${toolName} is not available in the ${session.phase} phase`);
  }
  return session;
}

function approvedPlan(session: SessionRecord): LessonPlan {
  if (!session.plan?.approved) throw new Error("there is no approved plan");
  return session.plan;
}

export function tutorTools(sessionId: SessionId) {
  return {
    quiz: tool({
      description:
        "Ask the learner ONE graded multiple-choice question with a known correct answer. The learner sees the question and shuffled options plus an automatic \"I don't know\" choice, an optional sure/guessing toggle, and a note field. The answer and explanation stay on the server until the learner answers. The result is the grade with the learner's confidence and note.",
      inputSchema: QuizToolInput,
    }),
    ask_user_question: tool({
      description:
        "Ask the learner ONE ungraded question: a preference, a decision, or what they want. Options plus optional free text. If you recommend an option, put it first and append \"(Recommended)\". Never use this for questions with a right answer.",
      inputSchema: AskUserQuestionInput,
    }),
    present_plan: tool({
      description:
        "Present the lesson plan as a dependency graph for the learner to approve. Nodes are unconditional truths and derived steps; an edge {from, to, why} means from depends on to, and why is one short reason. The result says whether the learner approved or requested changes, with feedback.",
      inputSchema: PlanToolInput,
    }),
    get_learner_context: tool({
      description: "Look up what the learner's knowledge graph records about concepts related to a query: status, mastery, dependencies, misconceptions.",
      inputSchema: z.object({ query: z.string().min(1) }),
      execute: async ({ query }) => {
        sessionIn(sessionId, "get_learner_context");
        return { summary: summarizeLearnerContext(await kg.learnerContext(query)) };
      },
    }),
    research: tool({
      description:
        "Fact-check or scope a topic with a web-searching researcher. Returns a Markdown brief with citations. Use it the moment you are unsure of any fact, and to map the topic before planning.",
      inputSchema: z.object({ question: z.string().min(1).describe("A self-contained question with all needed context.") }),
      execute: async ({ question }) => {
        sessionIn(sessionId, "research");
        return { brief: await research(question) };
      },
    }),
    finish_probe: tool({
      description: "End the probe once every goal-relevant strand is bracketed. Moves the session to planning.",
      inputSchema: z.object({ edgeSummary: z.string().min(1).describe("Per strand: what the learner has and where it ends.") }),
      execute: async (): Promise<PhaseOutput> => {
        const session = sessionIn(sessionId, "finish_probe");
        updateSession(sessionId, { phase: nextPhase(session.phase, "finish_probe") });
        return { phase: "plan" };
      },
    }),
    set_current_node: tool({
      description: "Mark the plan node you are starting to teach now.",
      inputSchema: z.object({ key: z.string().min(1) }),
      execute: async ({ key }): Promise<NodeOutput> => {
        const plan = markNode(approvedPlan(sessionIn(sessionId, "set_current_node")), key, "current");
        updateSession(sessionId, { plan });
        return { nodeKey: key, label: findNode(plan, key).label, event: "current", plan };
      },
    }),
    complete_node: tool({
      description: "Mark a plan node as taught, after its quiz-check landed.",
      inputSchema: z.object({ key: z.string().min(1) }),
      execute: async ({ key }): Promise<NodeOutput> => {
        const plan = markNode(approvedPlan(sessionIn(sessionId, "complete_node")), key, "done");
        const node = findNode(plan, key);
        await kg.linkSession(sessionId, [node.conceptId], "taught");
        updateSession(sessionId, { plan });
        return { nodeKey: key, label: node.label, event: "done", plan };
      },
    }),
    finish_session: tool({
      description: "End the lesson once the goal node has landed.",
      inputSchema: z.object({ summary: z.string().min(1) }),
      execute: async (): Promise<PhaseOutput> => {
        const session = sessionIn(sessionId, "finish_session");
        updateSession(sessionId, { phase: nextPhase(session.phase, "finish_session") });
        return { phase: "done" };
      },
    }),
    visualize: tool({
      description:
        "Get a verified SVG picture for a spatial or geometric idea. A maker draws it, renders it to PNG, and a vision model checks it against the brief. Returns {url} to embed as ![alt](url), or {failed: true}.",
      inputSchema: z.object({ brief: z.string().min(1).describe("One idea, the concrete elements, fewest possible.") }),
      execute: async ({ brief }) => {
        sessionIn(sessionId, "visualize");
        return visualize(brief);
      },
    }),
    animate: tool({
      description:
        "Get a verified animated and/or interactive visual for an idea that is about change: motion, a process unfolding, or how one quantity responds to another. A maker writes it as JavaScript, a headless browser runs it, and a vision model checks its frames against the brief. It appears in the chat on its own. Returns {url} or {failed: true}.",
      inputSchema: z.object({
        brief: z
          .string()
          .min(1)
          .describe("One idea: what is drawn, what moves or which controls the learner gets, and what must stay true in every frame."),
      }),
      execute: async ({ brief }) => {
        sessionIn(sessionId, "animate");
        return buildWidget(brief);
      },
    }),
  } satisfies Record<ToolName, unknown>;
}

export type TutorTools = ReturnType<typeof tutorTools>;
