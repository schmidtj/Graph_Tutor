import { convertToModelMessages, readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conceptState, quizAttempts } from "@/lib/db/schema";
import type { ConceptInput, QuizInput, SessionId } from "@/lib/domain";
import { kg, setCanonicalizer } from "@/lib/kg/graph";
import { createQuiz, getGrade, getPublicQuiz, gradeQuiz } from "@/lib/quiz/quiz";
import { redactQuizChunks, settleQuizChunks } from "@/lib/tutor/redaction";

function concept(name: string): ConceptInput {
  return { name, statement: name, kind: "definition", domain: "math" };
}

function quizInput(overrides: Partial<QuizInput> & Pick<QuizInput, "concepts" | "correctAnswer">): QuizInput {
  return {
    question: "Which claim holds?",
    options: [
      { label: "the vector", value: "vector" },
      { label: "the scalar", value: "scalar" },
      { label: "the point", value: "point" },
      { label: "the chart", value: "chart" },
    ],
    multiSelect: false,
    explanation: "A covector eats one vector.",
    shuffle: false,
    ...overrides,
  };
}

beforeEach(() => {
  setCanonicalizer(async (items) => items.map((item) => ({ index: item.index, existingId: null })));
});

describe("gradeQuiz", () => {
  it("updates mastery once for a correct answer and returns that grade on a second call", async () => {
    const created = await createQuiz(
      "quiz-correct",
      quizInput({
        question: "A covector eats which argument?",
        concepts: [concept("Grade fresh covector")],
        correctAnswer: "vector",
      }),
      null,
    );
    expect(created.options.map((option) => option.value)).toEqual(["vector", "scalar", "point", "chart"]);
    expect(getGrade("quiz-correct")).toBe(null);

    const grade = await gradeQuiz(
      { quizId: "quiz-correct", selected: ["vector"], dontKnow: false, confidence: null, note: null },
      null,
    );
    expect(grade).toEqual({
      quizId: "quiz-correct",
      outcome: { kind: "correct" },
      correctValues: ["vector"],
      explanation: "A covector eats one vector.",
    });

    const [resolved] = await kg.resolveConcepts([concept("Grade fresh covector")]);
    const row = getDb().select().from(conceptState).where(eq(conceptState.conceptId, resolved!.id)).get();
    expect(row?.mastery).toBe(0.6657303370786517);
    expect(row?.evidenceCount).toBe(1);

    const again = await gradeQuiz(
      { quizId: "quiz-correct", selected: ["scalar"], dontKnow: false, confidence: "sure", note: "retry" },
      null,
    );
    expect(again).toEqual(grade);
    const after = getDb().select().from(conceptState).where(eq(conceptState.conceptId, resolved!.id)).get();
    expect(after?.evidenceCount).toBe(1);
    expect(getDb().select().from(quizAttempts).where(eq(quizAttempts.quizId, "quiz-correct")).all()).toHaveLength(1);
  });

  it("grades multi-select as an exact set and dont_know as not-knowing", async () => {
    await createQuiz(
      "quiz-multi",
      quizInput({
        question: "Which are tensors?",
        multiSelect: true,
        options: [
          { label: "vector", value: "vector" },
          { label: "scalar", value: "scalar" },
          { label: "covector", value: "covector" },
        ],
        correctAnswer: ["vector", "covector"],
        explanation: "Both are tensors.",
        concepts: [concept("Grade multiset")],
      }),
      null,
    );
    const correct = await gradeQuiz(
      { quizId: "quiz-multi", selected: ["covector", "vector"], dontKnow: false, confidence: "sure", note: null },
      null,
    );
    expect(correct.outcome).toEqual({ kind: "correct" });
    expect(correct.correctValues).toEqual(["vector", "covector"]);

    await createQuiz(
      "quiz-partial",
      quizInput({
        question: "Which are tensors?",
        multiSelect: true,
        options: [
          { label: "vector", value: "vector" },
          { label: "scalar", value: "scalar" },
          { label: "covector", value: "covector" },
        ],
        correctAnswer: ["vector", "covector"],
        explanation: "Both are tensors.",
        concepts: [concept("Grade partial")],
      }),
      null,
    );
    const partial = await gradeQuiz(
      { quizId: "quiz-partial", selected: ["vector"], dontKnow: false, confidence: null, note: null },
      null,
    );
    expect(partial.outcome).toEqual({ kind: "wrong", chosen: ["vector"] });
    const [partialConcept] = await kg.resolveConcepts([concept("Grade partial")]);
    expect(
      getDb().select().from(conceptState).where(eq(conceptState.conceptId, partialConcept!.id)).get()?.mastery,
    ).toBe(0.060402684563758385);

    await createQuiz(
      "quiz-gap",
      quizInput({
        concepts: [concept("Grade gap")],
        correctAnswer: "vector",
        explanation: "The gap is real.",
      }),
      null,
    );
    const gap = await gradeQuiz(
      { quizId: "quiz-gap", selected: [], dontKnow: true, confidence: null, note: "no idea" },
      null,
    );
    expect(gap.outcome).toEqual({ kind: "dont_know" });
    const [gapConcept] = await kg.resolveConcepts([concept("Grade gap")]);
    expect(getDb().select().from(conceptState).where(eq(conceptState.conceptId, gapConcept!.id)).get()?.mastery).toBe(
      0.0410958904109589,
    );
  });

  it("records a misconception for a confident wrong answer and keeps a stored shuffle", async () => {
    const options = Array.from({ length: 8 }, (_, index) => ({
      label: `claim ${index}`,
      value: `v${index}`,
    }));
    const first = await createQuiz(
      "quiz-shuffle",
      quizInput({
        question: "Which claim is the covector?",
        options,
        correctAnswer: "v3",
        explanation: "Only v3.",
        shuffle: true,
        concepts: [concept("Grade shuffle")],
      }),
      null,
    );
    const second = await createQuiz("quiz-shuffle", quizInput({ concepts: [concept("Other")], correctAnswer: "vector" }), null);
    expect(second).toEqual(first);
    expect(getPublicQuiz("quiz-shuffle")).toEqual(first);

    await createQuiz(
      "quiz-misconception",
      quizInput({
        question: "A 1-form is which object?",
        options: [
          { label: "a vector", value: "vector" },
          { label: "a covector", value: "covector" },
        ],
        correctAnswer: "covector",
        explanation: "It eats a vector.",
        concepts: [concept("Grade misconception")],
      }),
      null,
    );
    const grade = await gradeQuiz(
      { quizId: "quiz-misconception", selected: ["vector"], dontKnow: false, confidence: "sure", note: null },
      null,
    );
    expect(grade.outcome).toEqual({ kind: "wrong", chosen: ["vector"] });
    const [conceptRow] = await kg.resolveConcepts([concept("Grade misconception")]);
    const detail = await kg.conceptDetail(conceptRow!.id);
    expect(detail?.misconceptions).toEqual([
      'Confident wrong answer on "A 1-form is which object?": a vector',
    ]);

    await expect(
      createQuiz(
        "quiz-bad",
        quizInput({ concepts: [concept("Grade bad")], correctAnswer: "missing" }),
        null,
      ),
    ).rejects.toThrow('correctAnswer missing is not an option');
  });
});

const LEAK_REASON = 'The question contains the correct option "zero everywhere". Remove it from the question.';

async function through(stream: TransformStream<UIMessageChunk, UIMessageChunk>, chunks: UIMessageChunk[]): Promise<UIMessageChunk[]> {
  const source = new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  const out: UIMessageChunk[] = [];
  const reader = source.pipeThrough(stream).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out.push(value);
  }
}

async function storedMessage(chunks: UIMessageChunk[]): Promise<UIMessage> {
  let message: UIMessage | undefined;
  const source = new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  for await (const snapshot of readUIMessageStream({ stream: source })) message = snapshot;
  if (!message) throw new Error("stream produced no message");
  return message;
}

describe("createQuiz answer leaks", () => {
  it("rejects a question that embeds the correct label, even with different case and whitespace", async () => {
    const input = quizInput({
      question: "The slope of a constant function is Zero\nEverywhere",
      options: [
        { label: "zero everywhere", value: "flat" },
        { label: "one everywhere", value: "steep" },
      ],
      correctAnswer: "flat",
      concepts: [concept("Leak slope")],
    });

    await expect(createQuiz("quiz-leak-label", input, null)).rejects.toThrow(LEAK_REASON);
    expect(getPublicQuiz("quiz-leak-label")).toBe(null);

    const settled = await through(settleQuizChunks(null), [
      { type: "tool-input-available", toolCallId: "quiz-leak-stream", toolName: "quiz", input },
    ]);
    expect(settled).toEqual([
      {
        type: "tool-input-error",
        toolCallId: "quiz-leak-stream",
        toolName: "quiz",
        input,
        errorText: LEAK_REASON,
      },
    ]);

    const stored = await storedMessage(settled);
    expect(stored.parts[0]).toMatchObject({ state: "output-error", errorText: LEAK_REASON });
    const model = await convertToModelMessages([stored], { ignoreIncompleteToolCalls: true });
    expect(model).toEqual([
      {
        role: "assistant",
        content: [{ type: "tool-call", toolCallId: "quiz-leak-stream", toolName: "quiz", input }],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "quiz-leak-stream",
            toolName: "quiz",
            output: { type: "error-text", value: LEAK_REASON },
          },
        ],
      },
    ]);

    const browser = await through(redactQuizChunks("s1" as SessionId), settled);
    expect(browser).toEqual([
      {
        type: "tool-input-error",
        toolCallId: "quiz-leak-stream",
        toolName: "quiz",
        input: null,
        errorText: "The quiz could not be shown.",
      },
    ]);
    expect(JSON.stringify(browser)).not.toContain("zero everywhere");
  });

  it("allows a short numeric correct label even when the question contains it", async () => {
    const created = await createQuiz(
      "quiz-short-label",
      quizInput({
        question: "Which integer is -1?",
        options: [
          { label: "-1", value: "neg" },
          { label: "4", value: "four" },
        ],
        correctAnswer: "neg",
        concepts: [concept("Short label")],
      }),
      null,
    );
    expect(created.question).toBe("Which integer is -1?");
    expect(created.options.map((option) => option.label)).toEqual(["-1", "4"]);
  });

  it("rejects a justification word that only the correct option carries", async () => {
    await expect(
      createQuiz(
        "quiz-because",
        quizInput({
          question: "Which claim holds?",
          options: [
            { label: "it preserves length, because the map is orthogonal", value: "yes" },
            { label: "it reverses orientation", value: "no" },
          ],
          correctAnswer: "yes",
          concepts: [concept("Justification leak")],
        }),
        null,
      ),
    ).rejects.toThrow(
      'The correct option "it preserves length, because the map is orthogonal" uses "because" and the other options do not. Make every option a bare claim.',
    );
  });

  it("allows the same justification word on every option", async () => {
    const created = await createQuiz(
      "quiz-because-even",
      quizInput({
        question: "Which claim holds?",
        options: [
          { label: "it preserves length, because the map is orthogonal", value: "yes" },
          { label: "it reverses orientation, because the map is a reflection", value: "no" },
        ],
        correctAnswer: "yes",
        concepts: [concept("Justification even")],
      }),
      null,
    );
    expect(created.question).toBe("Which claim holds?");
  });
});
