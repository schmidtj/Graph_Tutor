import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import type { QuizGrade } from "@/lib/domain";
import { mergeIncomingMessage } from "@/lib/tutor/merge";

const fullQuiz = { question: "2+2?", options: [{ label: "4", value: "four" }, { label: "5", value: "five" }], correctAnswer: "four", explanation: "arithmetic" };

const stored: UIMessage[] = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "teach me" }] },
  {
    id: "a1",
    role: "assistant",
    parts: [
      { type: "step-start" },
      { type: "tool-quiz", toolCallId: "q1", state: "input-available", input: fullQuiz },
      { type: "tool-ask_user_question", toolCallId: "k1", state: "input-available", input: { question: "Why?" } },
    ],
  },
];

const dbGrade: QuizGrade = {
  quizId: "q1",
  outcome: { kind: "wrong", chosen: ["five"] },
  correctValues: ["four"],
  explanation: "arithmetic",
};

const grades = (id: string) => (id === "q1" ? dbGrade : null);

describe("mergeIncomingMessage", () => {
  it("replaces the client's quiz output with the stored grade and keeps the stored input", () => {
    const incoming: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "step-start" },
        {
          type: "tool-quiz",
          toolCallId: "q1",
          state: "output-available",
          input: { quizId: "q1", question: "tampered" },
          output: { outcome: { kind: "correct" }, correctValues: ["five"], confidence: "sure", note: "easy" },
        },
        { type: "tool-ask_user_question", toolCallId: "k1", state: "input-available", input: { question: "Why?" } },
      ],
    };

    const result = mergeIncomingMessage(stored, incoming, grades);

    expect(result).toEqual({
      ok: true,
      outputs: [
        {
          toolName: "quiz",
          toolCallId: "q1",
          output: { ...dbGrade, confidence: "sure", note: "easy" },
        },
      ],
      messages: [
        stored[0],
        {
          id: "a1",
          role: "assistant",
          parts: [
            { type: "step-start" },
            {
              type: "tool-quiz",
              toolCallId: "q1",
              state: "output-available",
              input: fullQuiz,
              output: { ...dbGrade, confidence: "sure", note: "easy" },
            },
            { type: "tool-ask_user_question", toolCallId: "k1", state: "input-available", input: { question: "Why?" } },
          ],
        },
      ],
    });
  });

  it("rejects a quiz output that was never graded", () => {
    const incoming: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [{ type: "tool-quiz", toolCallId: "q1", state: "output-available", input: {}, output: { outcome: { kind: "correct" } } }],
    };
    expect(mergeIncomingMessage(stored, incoming, () => null)).toEqual({ ok: false, error: "quiz q1 has no stored grade" });
  });

  it("appends a user message and settles unanswered client tool calls as skipped", () => {
    const incoming: UIMessage = { id: "u2", role: "user", parts: [{ type: "text", text: "wait, what is a matrix?" }] };

    const result = mergeIncomingMessage(stored, incoming, grades);

    expect(result.ok && result.messages.map((m) => m.id)).toEqual(["u1", "a1", "u2"]);
    expect(result.ok && result.messages[1].parts.slice(1)).toEqual([
      {
        type: "tool-quiz",
        toolCallId: "q1",
        state: "output-error",
        input: fullQuiz,
        errorText: "The learner replied in the chat instead of answering this.",
      },
      {
        type: "tool-ask_user_question",
        toolCallId: "k1",
        state: "output-error",
        input: { question: "Why?" },
        errorText: "The learner replied in the chat instead of answering this.",
      },
    ]);
  });

  it("refuses tool outputs for an assistant message that is not the latest", () => {
    const incoming: UIMessage = { id: "old", role: "assistant", parts: [] };
    expect(mergeIncomingMessage(stored, incoming, grades)).toEqual({
      ok: false,
      error: "only the latest assistant message can carry tool outputs",
    });
  });
});
