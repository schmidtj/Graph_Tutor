import { getToolName, isToolUIPart, type UIMessage, type UIMessageChunk } from "ai";
import { QuizInput, type SessionId } from "@/lib/domain";
import { createQuiz, getPublicQuiz } from "@/lib/quiz/quiz";

const QUIZ = "quiz";
const HIDDEN_QUIZ_ERROR = "The quiz could not be shown.";

/**
 * Runs before the turn is stored. createQuiz either keeps the call, or replaces it
 * with an output error that carries InvalidQuizError's message. A dropped call gives
 * the model nothing to rewrite. The browser transform below replaces that message.
 */
export function settleQuizChunks(sessionId: SessionId | null): TransformStream<UIMessageChunk, UIMessageChunk> {
  return new TransformStream({
    async transform(chunk, controller) {
      if (chunk.type !== "tool-input-available" || chunk.toolName !== QUIZ) {
        controller.enqueue(chunk);
        return;
      }
      const parsed = QuizInput.safeParse(chunk.input);
      if (!parsed.success) {
        controller.enqueue(quizCallError(chunk, parsed.error.issues.map((issue) => issue.message).join("; ")));
        return;
      }
      try {
        await createQuiz(chunk.toolCallId, parsed.data, sessionId);
        controller.enqueue(chunk);
      } catch (error) {
        controller.enqueue(quizCallError(chunk, error instanceof Error ? error.message : String(error)));
      }
    },
  });
}

function quizCallError(
  chunk: { toolCallId: string; input: unknown; dynamic?: boolean },
  errorText: string,
): UIMessageChunk {
  return {
    type: "tool-input-error",
    toolCallId: chunk.toolCallId,
    toolName: QUIZ,
    input: chunk.input,
    errorText,
    ...(chunk.dynamic ? { dynamic: true } : {}),
  };
}

/**
 * Runs on the UI message stream after persistence and before the browser. Quiz input
 * deltas are dropped, and each complete quiz input is replaced by its PublicQuiz.
 * Only whitelisted fields are forwarded, so provider metadata and SDK error text
 * (which can echo the raw tool arguments) never leave the server. Reasoning and all
 * provider metadata are dropped because the model drafts the answer key in its reasoning.
 */
export function redactQuizChunks(sessionId: SessionId): TransformStream<UIMessageChunk, UIMessageChunk> {
  const quizCalls = new Set<string>();
  return new TransformStream({
    async transform(chunk, controller) {
      switch (chunk.type) {
        case "reasoning-start":
        case "reasoning-delta":
        case "reasoning-end":
        case "reasoning-file":
          return;
        case "tool-input-start":
          if (chunk.toolName !== QUIZ) break;
          quizCalls.add(chunk.toolCallId);
          return;
        case "tool-input-delta":
          if (quizCalls.has(chunk.toolCallId)) return;
          break;
        case "tool-input-available": {
          if (chunk.toolName !== QUIZ) break;
          quizCalls.add(chunk.toolCallId);
          const parsed = QuizInput.safeParse(chunk.input);
          const quiz = parsed.success
            ? await createQuiz(chunk.toolCallId, parsed.data, sessionId).catch(() => null)
            : null;
          controller.enqueue(
            quiz
              ? { type: "tool-input-available", toolCallId: chunk.toolCallId, toolName: QUIZ, input: quiz }
              : hiddenInputError(chunk.toolCallId),
          );
          return;
        }
        case "tool-input-error":
          if (chunk.toolName !== QUIZ) break;
          quizCalls.add(chunk.toolCallId);
          controller.enqueue(hiddenInputError(chunk.toolCallId, chunk.dynamic));
          return;
        case "tool-output-available":
          if (quizCalls.has(chunk.toolCallId)) return;
          break;
        case "tool-output-error":
          if (!quizCalls.has(chunk.toolCallId)) break;
          controller.enqueue({ type: "tool-output-error", toolCallId: chunk.toolCallId, errorText: HIDDEN_QUIZ_ERROR });
          return;
      }
      controller.enqueue(withoutProviderMetadata(chunk));
    },
  });
}

const PROVIDER_METADATA_KEYS = ["providerMetadata", "callProviderMetadata", "resultProviderMetadata"];

/** Providers such as OpenRouter attach the reasoning text to provider metadata on text and tool chunks. */
function withoutProviderMetadata<T extends object>(value: T): T {
  if (!PROVIDER_METADATA_KEYS.some((key) => key in value)) return value;
  const copy = { ...value } as Record<string, unknown>;
  for (const key of PROVIDER_METADATA_KEYS) delete copy[key];
  return copy as T;
}

function hiddenInputError(toolCallId: string, dynamic?: boolean): UIMessageChunk {
  return {
    type: "tool-input-error",
    toolCallId,
    toolName: QUIZ,
    input: null,
    errorText: HIDDEN_QUIZ_ERROR,
    ...(dynamic ? { dynamic: true } : {}),
  };
}

/**
 * The browser view of stored messages: reasoning and provider metadata are removed,
 * and every quiz input becomes its stored PublicQuiz.
 */
export function redactMessages(messages: UIMessage[]): UIMessage[] {
  return messages.map((message) => {
    if (message.role !== "assistant") return message;
    return {
      ...message,
      parts: message.parts.filter((part) => !isReasoning(part)).map((stored) => {
        const part = withoutProviderMetadata(stored);
        if (!isToolUIPart(part) || getToolName(part) !== QUIZ) return part;
        const redacted = { ...part, input: getPublicQuiz(part.toolCallId) };
        if (redacted.state === "output-error") redacted.errorText = HIDDEN_QUIZ_ERROR;
        if ("rawInput" in redacted) delete redacted.rawInput;
        return redacted as typeof part;
      }),
    };
  });
}

function isReasoning(part: UIMessage["parts"][number]): boolean {
  return part.type === "reasoning" || part.type === "reasoning-file";
}
