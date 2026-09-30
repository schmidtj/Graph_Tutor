import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";
import type { QuizGrade } from "@/lib/domain";

const CLIENT_TOOLS = ["quiz", "ask_user_question", "present_plan"] as const;
type ClientTool = (typeof CLIENT_TOOLS)[number];

const SKIPPED = "The learner replied in the chat instead of answering this.";

const QuizExtras = z.object({
  confidence: z.enum(["sure", "guessing"]).nullable().catch(null),
  note: z.string().nullable().catch(null),
});

const AskResult = z.object({ selected: z.array(z.string()), freeText: z.string().nullable() });

const PlanResult = z.union([
  z.object({ approved: z.literal(true) }),
  z.object({ approved: z.literal(false), feedback: z.string() }),
]);

export type ClientToolOutput =
  | { toolName: "quiz"; toolCallId: string; output: QuizGrade & z.infer<typeof QuizExtras> }
  | { toolName: "ask_user_question"; toolCallId: string; output: z.infer<typeof AskResult> }
  | { toolName: "present_plan"; toolCallId: string; output: z.infer<typeof PlanResult> };

export type MergeResult =
  | { ok: true; messages: UIMessage[]; outputs: ClientToolOutput[] }
  | { ok: false; error: string };

type ToolPart = Extract<UIMessage["parts"][number], { toolCallId: string }>;

function isClientTool(name: string): name is ClientTool {
  return (CLIENT_TOOLS as readonly string[]).includes(name);
}

function pendingClientTool(part: UIMessage["parts"][number]): part is ToolPart {
  return isToolUIPart(part) && part.state === "input-available" && isClientTool(getToolName(part));
}

function withOutput(part: ToolPart, output: unknown): ToolPart {
  return { ...part, state: "output-available", output } as ToolPart;
}

function withError(part: ToolPart, errorText: string): ToolPart {
  return { ...part, state: "output-error", errorText } as ToolPart;
}

function parseOutput(
  toolName: ClientTool,
  toolCallId: string,
  output: unknown,
  quizGrade: (toolCallId: string) => QuizGrade | null,
): ClientToolOutput | string {
  switch (toolName) {
    case "quiz": {
      const grade = quizGrade(toolCallId);
      if (!grade) return `quiz ${toolCallId} has no stored grade`;
      const extras = QuizExtras.parse({ confidence: null, note: null, ...(output as object) });
      return { toolName, toolCallId, output: { ...grade, ...extras } };
    }
    case "ask_user_question": {
      const parsed = AskResult.safeParse(output);
      return parsed.success ? { toolName, toolCallId, output: parsed.data } : `invalid ask_user_question output for ${toolCallId}`;
    }
    case "present_plan": {
      const parsed = PlanResult.safeParse(output);
      return parsed.success ? { toolName, toolCallId, output: parsed.data } : `invalid present_plan output for ${toolCallId}`;
    }
  }
}

/**
 * Merges the one message the browser sent into the stored history. The browser is trusted
 * only for client-tool outputs on calls the server is still waiting on. Its copy of the
 * tool inputs is ignored, and a quiz output is replaced by the grade stored at grading time.
 */
export function mergeIncomingMessage(
  stored: UIMessage[],
  incoming: UIMessage,
  quizGrade: (toolCallId: string) => QuizGrade | null,
): MergeResult {
  if (incoming.role === "user") {
    if (stored.some((message) => message.id === incoming.id)) return { ok: true, messages: stored, outputs: [] };
    const last = stored.at(-1);
    const settled =
      last?.role === "assistant"
        ? [...stored.slice(0, -1), { ...last, parts: last.parts.map((p) => (pendingClientTool(p) ? withError(p, SKIPPED) : p)) }]
        : stored;
    return { ok: true, messages: [...settled, incoming], outputs: [] };
  }

  const last = stored.at(-1);
  if (incoming.role !== "assistant" || last?.role !== "assistant" || last.id !== incoming.id) {
    return { ok: false, error: "only the latest assistant message can carry tool outputs" };
  }

  const answers = new Map(
    incoming.parts.filter(isToolUIPart).map((part) => [part.toolCallId, part] as const),
  );
  const outputs: ClientToolOutput[] = [];
  const parts: UIMessage["parts"] = [];
  for (const part of last.parts) {
    const answer = pendingClientTool(part) ? answers.get(part.toolCallId) : undefined;
    if (!pendingClientTool(part) || !answer) {
      parts.push(part);
    } else if (answer.state === "output-error") {
      parts.push(withError(part, answer.errorText));
    } else if (answer.state === "output-available") {
      const parsed = parseOutput(getToolName(part) as ClientTool, part.toolCallId, answer.output, quizGrade);
      if (typeof parsed === "string") return { ok: false, error: parsed };
      outputs.push(parsed);
      parts.push(withOutput(part, parsed.output));
    } else {
      parts.push(part);
    }
  }
  return { ok: true, messages: [...stored.slice(0, -1), { ...last, parts }], outputs };
}
