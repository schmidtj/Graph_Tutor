import type { UIMessage } from "ai";
import type { z } from "zod";
import type {
  AskUserQuestionInput,
  AskUserQuestionResult,
  GraphNode,
  LessonPlan,
  Phase,
  PresentPlanResult,
  PublicQuiz,
  QuizAnswer,
  QuizGrade,
  SessionId,
} from "@/lib/domain";

export type SessionSummary = {
  id: SessionId;
  goal: string;
  phase: Phase;
  updatedAt: number;
};

/** GET /api/sessions/[id]. Messages are redacted: quiz inputs never include answers. */
export type SessionPayload = SessionSummary & {
  plan: LessonPlan | null;
  messages: UIMessage[];
  /** A tutor turn is still running on the server; `messages` catch up once it ends. */
  turnRunning: boolean;
};

/** POST /api/sessions body. Response: SessionSummary. */
export type CreateSessionBody = { goal: string };

/** POST /api/quiz/grade body. Response: QuizGrade. */
export type GradeQuizBody = QuizAnswer & { sessionId: SessionId | null };

/** GET /api/review/next response. */
export type ReviewNext = { done: true; dueCount: 0 } | { done: false; dueCount: number; concept: GraphNode; quiz: PublicQuiz };

/** GET /api/review/stats response. */
export type ReviewStats = { dueCount: number; solidCount: number; conceptCount: number };

/** GET /api/models response, from OpenRouter's model list. */
export type ModelOption = { id: string; name: string; supportsImages: boolean };

/**
 * The render model for a tutor session. The session hook derives these from UIMessages
 * so components never inspect raw tool parts.
 */
export type ChatItem =
  | { kind: "user_text"; id: string; text: string }
  | { kind: "assistant_text"; id: string; markdown: string; streaming: boolean }
  | { kind: "quiz"; id: string; quiz: PublicQuiz | null; grade: QuizGrade | null }
  | {
      kind: "question";
      id: string;
      input: z.infer<typeof AskUserQuestionInput>;
      result: AskUserQuestionResult | null;
    }
  | { kind: "plan"; id: string; plan: LessonPlan | null; result: PresentPlanResult | null }
  | { kind: "research"; id: string; query: string; brief: string | null }
  | { kind: "visual"; id: string; brief: string; url: string | null; failed: boolean }
  | { kind: "widget"; id: string; brief: string; url: string | null; failed: boolean }
  | { kind: "phase_change"; id: string; phase: Phase }
  | { kind: "node_event"; id: string; nodeKey: string; label: string; event: "current" | "done" };

export type TutorSession = {
  status: "loading" | "ready" | "streaming" | "error";
  error: string | null;
  goal: string;
  phase: Phase;
  plan: LessonPlan | null;
  items: ChatItem[];
  /** True when the tutor is waiting on a quiz, question, or plan response. Text input stays enabled. */
  awaitingInteraction: boolean;
  send(text: string): void;
  answerQuiz(itemId: string, answer: Omit<QuizAnswer, "quizId">): Promise<QuizGrade>;
  answerQuestion(itemId: string, result: AskUserQuestionResult): void;
  respondToPlan(itemId: string, result: PresentPlanResult): void;
  stop(): void;
};
