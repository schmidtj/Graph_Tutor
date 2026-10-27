import { getToolName, isToolUIPart, type UIMessage } from "ai";
import type { ChatItem } from "@/lib/api-types";
import {
  AskUserQuestionInput,
  type AskUserQuestionResult,
  type LessonPlan,
  type Phase,
  type PresentPlanResult,
  type PublicQuiz,
  type QuizGrade,
} from "@/lib/domain";

type ToolPart = Extract<UIMessage["parts"][number], { toolCallId: string }>;
type Obj = Record<string, unknown>;

const CLIENT_TOOLS = new Set(["quiz", "ask_user_question", "present_plan"]);

function outputOf(part: ToolPart): Obj | null {
  return part.state === "output-available" && part.output && typeof part.output === "object"
    ? (part.output as Obj)
    : null;
}

function inputOf(part: ToolPart): Obj | null {
  return part.input && typeof part.input === "object" ? (part.input as Obj) : null;
}

/** A streaming present_plan input is partial JSON (e.g. `nodes: []` with no edges yet), never a LessonPlan. */
function planInputOf(part: ToolPart): LessonPlan | null {
  return part.state === "input-streaming" ? null : asLessonPlan(inputOf(part));
}

function asLessonPlan(value: Obj | null): LessonPlan | null {
  if (!value || !Array.isArray(value.nodes)) return null;
  const nodes = value.nodes as Obj[];
  return nodes.every((node) => typeof node.conceptId === "string" && typeof node.status === "string")
    ? (value as unknown as LessonPlan)
    : null;
}

function toolItems(part: ToolPart): ChatItem[] {
  const id = part.toolCallId;
  const input = inputOf(part);
  const output = outputOf(part);
  switch (getToolName(part)) {
    case "quiz":
      return [
        {
          kind: "quiz",
          id,
          quiz: input && typeof input.quizId === "string" ? (input as unknown as PublicQuiz) : null,
          grade: output as QuizGrade | null,
        },
      ];
    case "ask_user_question": {
      if (part.state === "input-streaming") return [];
      const parsed = AskUserQuestionInput.safeParse(input);
      if (!parsed.success) return [];
      return [{ kind: "question", id, input: parsed.data, result: output as AskUserQuestionResult | null }];
    }
    case "present_plan": {
      const result = output as PresentPlanResult | null;
      const draft = planInputOf(part);
      const plan = draft && result?.approved ? { ...draft, approved: true } : draft;
      const items: ChatItem[] = [{ kind: "plan", id, plan, result }];
      if (result?.approved) items.push({ kind: "phase_change", id: `${id}:phase`, phase: "teach" });
      return items;
    }
    case "research":
      return [
        {
          kind: "research",
          id,
          query: typeof input?.question === "string" ? input.question : "",
          brief: typeof output?.brief === "string" ? output.brief : null,
        },
      ];
    case "visualize":
      return [
        {
          kind: "visual",
          id,
          brief: typeof input?.brief === "string" ? input.brief : "",
          url: typeof output?.url === "string" ? output.url : null,
          failed: output?.failed === true || part.state === "output-error",
        },
      ];
    case "animate":
      return [
        {
          kind: "widget",
          id,
          brief: typeof input?.brief === "string" ? input.brief : "",
          url: typeof output?.url === "string" ? output.url : null,
          failed: output?.failed === true || part.state === "output-error",
        },
      ];
    case "finish_probe":
      return output ? [{ kind: "phase_change", id, phase: "plan" }] : [];
    case "finish_session":
      return output ? [{ kind: "phase_change", id, phase: "done" }] : [];
    case "set_current_node":
    case "complete_node":
      return output
        ? [
            {
              kind: "node_event",
              id,
              nodeKey: String(output.nodeKey),
              label: String(output.label),
              event: output.event === "done" ? "done" : "current",
            },
          ]
        : [];
    default:
      return [];
  }
}

export function toChatItems(messages: UIMessage[]): ChatItem[] {
  return messages.flatMap((message) =>
    message.parts.flatMap((part, index): ChatItem[] => {
      const id = `${message.id}:${index}`;
      if (part.type === "text") {
        if (message.role === "user") return [{ kind: "user_text", id, text: part.text }];
        if (message.role !== "assistant" || !part.text) return [];
        return [{ kind: "assistant_text", id, markdown: part.text, streaming: part.state === "streaming" }];
      }
      return isToolUIPart(part) ? toolItems(part) : [];
    }),
  );
}

export type SessionState = { phase: Phase; plan: LessonPlan | null };

/** Folds phase and plan changes carried by tool parts over the state the server last reported. */
export function deriveSessionState(messages: UIMessage[], initial: SessionState): SessionState {
  let state = initial;
  for (const message of messages) {
    for (const part of message.parts) {
      if (!isToolUIPart(part)) continue;
      const name = getToolName(part);
      const output = outputOf(part);
      if (name === "present_plan") {
        const draft = planInputOf(part);
        const approved = (output as PresentPlanResult | null)?.approved === true;
        if (draft) state = { ...state, plan: { ...draft, approved } };
        if (approved) state = { ...state, phase: "teach" };
      } else if (output && (name === "set_current_node" || name === "complete_node")) {
        const plan = asLessonPlan(output.plan as Obj);
        if (plan) state = { ...state, plan };
      } else if (output && name === "finish_probe") {
        state = { ...state, phase: "plan" };
      } else if (output && name === "finish_session") {
        state = { ...state, phase: "done" };
      }
    }
  }
  return state;
}

export function isAwaitingInteraction(messages: UIMessage[]): boolean {
  const last = messages.at(-1);
  return (
    last?.role === "assistant" &&
    last.parts.some((part) => isToolUIPart(part) && part.state === "input-available" && CLIENT_TOOLS.has(getToolName(part)))
  );
}
