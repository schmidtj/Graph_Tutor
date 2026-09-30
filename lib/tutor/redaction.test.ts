import type { UIMessage, UIMessageChunk } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicQuiz, QuizInput, SessionId } from "@/lib/domain";

const publicQuizzes = new Map<string, PublicQuiz>();

vi.mock("@/lib/quiz/quiz", () => ({
  createQuiz: vi.fn(async (quizId: string, input: QuizInput): Promise<PublicQuiz> => {
    const quiz = { quizId, question: input.question, options: [...input.options].reverse(), multiSelect: input.multiSelect };
    publicQuizzes.set(quizId, quiz);
    return quiz;
  }),
  getPublicQuiz: vi.fn((quizId: string) => publicQuizzes.get(quizId) ?? null),
}));

const { redactMessages, redactQuizChunks } = await import("@/lib/tutor/redaction");

const quizInput = {
  question: "What does $Av = \\lambda v$ say about $v$?",
  options: [
    { label: "A only stretches v", value: "stretch" },
    { label: "A rotates v", value: "rotate" },
  ],
  multiSelect: false,
  correctAnswer: "SECRET-VALUE-123",
  explanation: "SECRET-EXPL",
  shuffle: true,
  concepts: [{ name: "Eigenvector", statement: "", kind: "definition", domain: "math" }],
};

const quizArgs = JSON.stringify(quizInput);

async function run(chunks: UIMessageChunk[]): Promise<UIMessageChunk[]> {
  const source = new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  const out: UIMessageChunk[] = [];
  const reader = source.pipeThrough(redactQuizChunks("s1" as SessionId)).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out.push(value);
  }
}

beforeEach(() => publicQuizzes.clear());

describe("redactQuizChunks", () => {
  it("drops quiz input deltas and replaces the quiz input with the public quiz", async () => {
    const out = await run([
      { type: "start", messageId: "m1" },
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "Quick check." },
      { type: "text-end", id: "t1" },
      { type: "tool-input-start", toolCallId: "q1", toolName: "quiz" },
      { type: "tool-input-delta", toolCallId: "q1", inputTextDelta: quizArgs.slice(0, 60) },
      { type: "tool-input-delta", toolCallId: "q1", inputTextDelta: quizArgs.slice(60) },
      {
        type: "tool-input-available",
        toolCallId: "q1",
        toolName: "quiz",
        input: quizInput,
        providerMetadata: { openrouter: { raw: quizArgs } },
      },
      { type: "finish" },
    ]);
    const serialized = JSON.stringify(out);

    expect(serialized).not.toContain("SECRET-VALUE-123");
    expect(serialized).not.toContain("SECRET-EXPL");
    expect(serialized).toContain("What does $Av = \\\\lambda v$ say about $v$?");
    expect(out.map((chunk) => chunk.type)).toEqual([
      "start",
      "text-start",
      "text-delta",
      "text-end",
      "tool-input-available",
      "finish",
    ]);
    expect(out[4]).toEqual({
      type: "tool-input-available",
      toolCallId: "q1",
      toolName: "quiz",
      input: {
        quizId: "q1",
        question: "What does $Av = \\lambda v$ say about $v$?",
        options: [
          { label: "A rotates v", value: "rotate" },
          { label: "A only stretches v", value: "stretch" },
        ],
        multiSelect: false,
      },
    });
  });

  it("hides the raw input and SDK error text of an invalid quiz call", async () => {
    const out = await run([
      {
        type: "tool-input-error",
        toolCallId: "q2",
        toolName: "quiz",
        input: quizInput,
        dynamic: true,
        errorText: `Invalid input for tool quiz: ${quizArgs}`,
      },
      { type: "tool-output-error", toolCallId: "q2", errorText: `Invalid input: ${quizArgs}`, dynamic: true },
    ]);
    const serialized = JSON.stringify(out);

    expect(serialized).not.toContain("SECRET-VALUE-123");
    expect(serialized).not.toContain("SECRET-EXPL");
    expect(out).toEqual([
      {
        type: "tool-input-error",
        toolCallId: "q2",
        toolName: "quiz",
        input: null,
        errorText: "The quiz could not be shown.",
        dynamic: true,
      },
      { type: "tool-output-error", toolCallId: "q2", errorText: "The quiz could not be shown." },
    ]);
  });

  it("drops reasoning, where the model drafts the answer key", async () => {
    const out = await run([
      { type: "reasoning-start", id: "r1" },
      { type: "reasoning-delta", id: "r1", delta: "correctAnswer: SECRET-VALUE-123" },
      { type: "reasoning-end", id: "r1", providerMetadata: { openrouter: { reasoning_details: "SECRET-EXPL" } } },
      { type: "reasoning-file", url: "data:text/plain,SECRET-EXPL", mediaType: "text/plain" },
      { type: "text-start", id: "t1" },
    ]);
    expect(out).toEqual([{ type: "text-start", id: "t1" }]);
  });

  it("strips provider metadata, which carries the reasoning text, from every chunk", async () => {
    const metadata = { openrouter: { reasoning_details: [{ text: "correctAnswer: SECRET-VALUE-123" }] } };
    const out = await run([
      { type: "text-start", id: "t1", providerMetadata: metadata },
      {
        type: "tool-input-available",
        toolCallId: "a1",
        toolName: "ask_user_question",
        input: { question: "How deep?" },
        providerMetadata: metadata,
      },
      { type: "tool-output-available", toolCallId: "r1", output: { brief: "b" }, providerMetadata: metadata },
    ]);
    expect(JSON.stringify(out)).not.toContain("SECRET-VALUE-123");
    expect(out).toEqual([
      { type: "text-start", id: "t1" },
      { type: "tool-input-available", toolCallId: "a1", toolName: "ask_user_question", input: { question: "How deep?" } },
      { type: "tool-output-available", toolCallId: "r1", output: { brief: "b" } },
    ]);
  });

  it("passes other tools' input chunks through unchanged", async () => {
    const chunk: UIMessageChunk = {
      type: "tool-input-available",
      toolCallId: "r1",
      toolName: "research",
      input: { question: "Who coined eigenvalue?" },
    };
    expect(await run([chunk])).toEqual([chunk]);
  });
});

describe("redactMessages", () => {
  it("replaces stored quiz inputs with the public quiz and keeps the grade", async () => {
    publicQuizzes.set("q1", {
      quizId: "q1",
      question: quizInput.question,
      options: quizInput.options,
      multiSelect: false,
    });
    const stored: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "teach me" }] },
      {
        id: "a1",
        role: "assistant",
        parts: [
          { type: "reasoning", text: "correctAnswer: SECRET-VALUE-123", state: "done" },
          { type: "text", text: "Check:", state: "done", providerMetadata: { openrouter: { note: "SECRET-EXPL" } } },
          {
            type: "tool-quiz",
            toolCallId: "q1",
            state: "input-available",
            input: quizInput,
            callProviderMetadata: { openrouter: { reasoning_details: "correctAnswer: SECRET-VALUE-123" } },
          },
          {
            type: "tool-research",
            toolCallId: "r1",
            state: "output-available",
            input: { question: "q" },
            output: { brief: "b" },
          },
        ],
      },
    ];

    const redacted = redactMessages(stored);

    expect(JSON.stringify(redacted)).not.toContain("SECRET-VALUE-123");
    expect(JSON.stringify(redacted)).not.toContain("SECRET-EXPL");
    expect(redacted[1].parts.map((part) => part.type)).toEqual(["text", "tool-quiz", "tool-research"]);
    expect(redacted[1].parts[0]).toEqual({ type: "text", text: "Check:", state: "done" });
    expect(redacted[1].parts[1]).toEqual({
      type: "tool-quiz",
      toolCallId: "q1",
      state: "input-available",
      input: { quizId: "q1", question: quizInput.question, options: quizInput.options, multiSelect: false },
    });
    expect(redacted[1].parts[2]).toEqual(stored[1].parts[3]);
    expect(JSON.stringify(stored)).toContain("SECRET-VALUE-123");
  });
});
