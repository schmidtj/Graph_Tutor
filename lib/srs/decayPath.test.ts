import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conceptState } from "@/lib/db/schema";
import type { ConceptId, ConceptInput } from "@/lib/domain";
import { kg, setCanonicalizer, setReranker } from "@/lib/kg/graph";
import { createQuiz, gradeQuiz } from "@/lib/quiz/quiz";

function input(name: string): ConceptInput {
  return { name, statement: `${name} statement.`, kind: "definition", domain: "math" };
}

const OPTIONS = [
  { label: "the first claim", value: "first" },
  { label: "the second claim", value: "second" },
  { label: "the third claim", value: "third" },
  { label: "the fourth claim", value: "fourth" },
];

let counter = 0;

async function answer(concept: ConceptInput, correct: boolean) {
  counter += 1;
  const quizId = `decay-via-grade-${counter}`;
  await createQuiz(
    quizId,
    {
      question: `Which claim holds for ${concept.name}?`,
      options: OPTIONS,
      multiSelect: false,
      correctAnswer: "first",
      explanation: "The first claim is correct.",
      shuffle: false,
      concepts: [concept],
    },
    null,
  );
  return gradeQuiz(
    {
      quizId,
      selected: [correct ? "first" : "second"],
      dontKnow: false,
      confidence: "sure",
      note: null,
    },
    null,
  );
}

function masteryOf(id: ConceptId): number {
  return getDb().select().from(conceptState).where(eq(conceptState.conceptId, id)).get()?.mastery ?? 0;
}

beforeEach(() => {
  setCanonicalizer(async (items) => items.map((item) => ({ index: item.index, existingId: null })));
  setReranker(async () => ({ ids: [] }));
});

describe("decay through the real grading path", () => {
  it("weakens a dependent when a solid prerequisite is missed", async () => {
    const base = input("Grading decay base");
    const dependent = input("Grading decay dependent");
    const [baseConcept, dependentConcept] = await kg.resolveConcepts([base, dependent]);
    if (!baseConcept || !dependentConcept) throw new Error("concepts missing");
    await kg.addDependencies([{ from: dependentConcept.id, to: baseConcept.id, why: "needs the base" }]);

    // Make the prerequisite solid the way a learner would, through graded answers.
    for (let index = 0; index < 4; index += 1) await answer(base, true);
    expect(masteryOf(baseConcept.id)).toBeGreaterThan(0.9);

    getDb()
      .insert(conceptState)
      .values({ conceptId: dependentConcept.id, mastery: 0.8, evidenceCount: 2, lastEvidenceAt: Date.now() })
      .onConflictDoUpdate({
        target: conceptState.conceptId,
        set: { mastery: 0.8, evidenceCount: 2 },
      })
      .run();

    await answer(base, false);

    expect(masteryOf(dependentConcept.id)).toBeCloseTo(0.8 * 0.85, 2);
  });

  it("leaves dependents alone when the missed prerequisite was never solid", async () => {
    const base = input("Grading soft base");
    const dependent = input("Grading soft dependent");
    const [baseConcept, dependentConcept] = await kg.resolveConcepts([base, dependent]);
    if (!baseConcept || !dependentConcept) throw new Error("concepts missing");
    await kg.addDependencies([{ from: dependentConcept.id, to: baseConcept.id, why: "needs the base" }]);

    await answer(base, true);
    getDb()
      .insert(conceptState)
      .values({ conceptId: dependentConcept.id, mastery: 0.8, evidenceCount: 2, lastEvidenceAt: Date.now() })
      .onConflictDoUpdate({ target: conceptState.conceptId, set: { mastery: 0.8 } })
      .run();

    await answer(base, false);
    expect(masteryOf(dependentConcept.id)).toBe(0.8);
  });
});
