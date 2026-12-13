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

  it("grades a quiz covering both a solid prerequisite and its solid dependent identically regardless of concept order", async () => {
    async function runOrder(tag: string, reverse: boolean) {
      const base = input(`Order ${tag} base`);
      const dependent = input(`Order ${tag} dependent`);
      const grandchild = input(`Order ${tag} grandchild`);
      const [baseConcept, dependentConcept, grandchildConcept] = await kg.resolveConcepts([
        base,
        dependent,
        grandchild,
      ]);
      if (!baseConcept || !dependentConcept || !grandchildConcept) throw new Error("concepts missing");
      await kg.addDependencies([
        { from: dependentConcept.id, to: baseConcept.id, why: "needs base" },
        { from: grandchildConcept.id, to: dependentConcept.id, why: "needs dependent" },
      ]);

      for (let index = 0; index < 4; index += 1) {
        await answer(base, true);
        await answer(dependent, true);
      }
      expect(masteryOf(baseConcept.id)).toBeGreaterThan(0.9);
      expect(masteryOf(dependentConcept.id)).toBeGreaterThan(0.9);

      getDb()
        .insert(conceptState)
        .values({ conceptId: grandchildConcept.id, mastery: 0.8, evidenceCount: 2, lastEvidenceAt: Date.now() })
        .onConflictDoUpdate({
          target: conceptState.conceptId,
          set: { mastery: 0.8, evidenceCount: 2 },
        })
        .run();

      counter += 1;
      const quizId = `decay-order-${tag}-${counter}`;
      await createQuiz(
        quizId,
        {
          question: `Which claim holds for ${tag}?`,
          options: OPTIONS,
          multiSelect: false,
          correctAnswer: "first",
          explanation: "The first claim is correct.",
          shuffle: false,
          concepts: reverse ? [dependent, base] : [base, dependent],
        },
        null,
      );
      await gradeQuiz(
        { quizId, selected: ["second"], dontKnow: false, confidence: "sure", note: null },
        null,
      );

      return {
        base: masteryOf(baseConcept.id),
        dependent: masteryOf(dependentConcept.id),
        grandchild: masteryOf(grandchildConcept.id),
      };
    }

    const forward = await runOrder("forward", false);
    const reversed = await runOrder("reversed", true);

    expect(forward.base).toBeCloseTo(reversed.base, 10);
    expect(forward.dependent).toBeCloseTo(reversed.dependent, 10);
    expect(forward.grandchild).toBeCloseTo(reversed.grandchild, 10);
    // Both base and dependent started with identical pre-answer mastery; dependent receives
    // the same BKT update from its clean pre-answer prior, followed by 1-hop decay from base.
    expect(forward.dependent).toBeCloseTo(forward.base * 0.85, 6);
    // Both base (2 hops -> 0.85^2) and dependent (1 hop -> 0.85) were solid before the answer.
    expect(forward.grandchild).toBeCloseTo(0.8 * 0.85 ** 3, 6);
  });
});
