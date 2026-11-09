import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conceptState, srsCards } from "@/lib/db/schema";
import type { ConceptInput } from "@/lib/domain";
import { kg, setCanonicalizer, setReranker } from "@/lib/kg/graph";
import { createQuiz, gradeQuiz } from "@/lib/quiz/quiz";
import { retrievability } from "@/lib/srs/srs";

function input(name: string): ConceptInput {
  return { name, statement: `${name} statement.`, kind: "definition", domain: "math" };
}

const OPTIONS = [
  { label: "the first claim", value: "first" },
  { label: "the second claim", value: "second" },
  { label: "the third claim", value: "third" },
  { label: "the fourth claim", value: "fourth" },
];

async function askAndAnswer(concept: ConceptInput, conceptName: string, quizId: string, correct: boolean) {
  await createQuiz(
    quizId,
    {
      question: `Which claim holds for ${conceptName}?`,
      options: OPTIONS,
      multiSelect: false,
      correctAnswer: "first",
      explanation: "The first claim is the correct one.",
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

beforeEach(() => {
  setCanonicalizer(async (items) => items.map((item) => ({ index: item.index, existingId: null })));
  setReranker(async () => ({ ids: [] }));
});

describe("scheduling starts on first evidence", () => {
  it("creates an SRS card and a retrievability value from a single graded answer", async () => {
    const concept = input("Scheduling alpha");
    await askAndAnswer(concept, "Scheduling alpha", "sched-one", true);

    const resolved = await kg.resolveConcepts([concept]);
    const id = resolved[0]!.id;

    const card = getDb().select().from(srsCards).where(eq(srsCards.conceptId, id)).get();
    expect(card).toBeDefined();
    expect(card?.due).toBeGreaterThan(0);
    expect(retrievability(id, Date.now())).not.toBeNull();
  });

  it("keeps the schedule moving instead of waiting for solid mastery", async () => {
    const concept = input("Scheduling beta");
    await askAndAnswer(concept, "Scheduling beta", "sched-two-a", true);
    const id = (await kg.resolveConcepts([concept]))[0]!.id;
    const firstDue = getDb().select().from(srsCards).where(eq(srsCards.conceptId, id)).get()?.due ?? 0;
    expect(firstDue).toBeGreaterThan(0);

    await askAndAnswer(concept, "Scheduling beta", "sched-two-b", true);
    const secondDue = getDb().select().from(srsCards).where(eq(srsCards.conceptId, id)).get()?.due ?? 0;
    expect(secondDue).toBeGreaterThanOrEqual(firstDue);

    const state = getDb().select().from(conceptState).where(eq(conceptState.conceptId, id)).get();
    expect(state?.evidenceCount).toBe(2);
  });

  it("records a miss on the same concept without a second card", async () => {
    const concept = input("Scheduling gamma");
    await askAndAnswer(concept, "Scheduling gamma", "sched-three", false);
    const id = (await kg.resolveConcepts([concept]))[0]!.id;
    const cards = getDb().select().from(srsCards).where(eq(srsCards.conceptId, id)).all();
    expect(cards).toHaveLength(1);
  });
});
