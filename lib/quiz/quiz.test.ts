import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conceptState, quizAttempts } from "@/lib/db/schema";
import type { ConceptInput, QuizInput } from "@/lib/domain";
import { kg, setCanonicalizer } from "@/lib/kg/graph";
import { createQuiz, getGrade, getPublicQuiz, gradeQuiz } from "@/lib/quiz/quiz";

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
