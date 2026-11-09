import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { conceptState, srsCards } from "@/lib/db/schema";
import type { ConceptId, ConceptInput } from "@/lib/domain";
import { kg, setCanonicalizer } from "@/lib/kg/graph";
import { dueConceptIds, ensureCard, retrievability, reviewCard, stats } from "@/lib/srs/srs";

const NOW = Date.parse("2026-01-01T00:00:00.000Z");

function input(name: string): ConceptInput {
  return { name, statement: name, kind: "definition", domain: "math" };
}

describe("reviewCard rating map", () => {
  it("schedules Good, Hard, and Again to the FSRS dues for 2026-01-01", async () => {
    const sure = "card-sure" as ConceptId;
    const unmarked = "card-unmarked" as ConceptId;
    const guessing = "card-guessing" as ConceptId;
    const wrong = "card-wrong" as ConceptId;
    const gap = "card-gap" as ConceptId;

    ensureCard(sure, NOW);
    ensureCard(unmarked, NOW);
    ensureCard(guessing, NOW);
    ensureCard(wrong, NOW);
    ensureCard(gap, NOW);

    expect(retrievability(sure, NOW)).toBe(null);

    await reviewCard(sure, { kind: "correct" }, "sure", NOW);
    await reviewCard(unmarked, { kind: "correct" }, null, NOW);
    await reviewCard(guessing, { kind: "correct" }, "guessing", NOW);
    await reviewCard(wrong, { kind: "wrong", chosen: ["no"] }, "sure", NOW);
    await reviewCard(gap, { kind: "dont_know" }, null, NOW);

    const dueOf = (id: ConceptId) =>
      getDb().select().from(srsCards).where(eq(srsCards.conceptId, id)).get()?.due;

    expect(dueOf(sure)).toBe(Date.parse("2026-01-01T00:10:00.000Z"));
    expect(dueOf(unmarked)).toBe(Date.parse("2026-01-01T00:10:00.000Z"));
    expect(dueOf(guessing)).toBe(Date.parse("2026-01-01T00:06:00.000Z"));
    expect(dueOf(wrong)).toBe(Date.parse("2026-01-01T00:01:00.000Z"));
    expect(dueOf(gap)).toBe(Date.parse("2026-01-01T00:01:00.000Z"));
    expect(retrievability(sure, NOW)).toBe(1);
  });
});

describe("dueConceptIds", () => {
  it("returns the earlier due card first", () => {
    const older = "due-older" as ConceptId;
    const newer = "due-newer" as ConceptId;
    ensureCard(older, Date.parse("2000-01-01T00:00:00.000Z"));
    ensureCard(newer, Date.parse("2000-06-01T00:00:00.000Z"));
    expect(dueConceptIds(Date.parse("2001-01-01T00:00:00.000Z"))).toEqual([older, newer]);
  });
});

describe("decay", () => {
  it("decays dependents by hop, leaving concepts beyond the hop limit alone", async () => {
    setCanonicalizer(async (items) => items.map((item) => ({ index: item.index, existingId: null })));
    const [base, dependent, far] = await kg.resolveConcepts([
      input("Decay base"),
      input("Decay dependent"),
      input("Decay far"),
    ]);
    if (!base || !dependent || !far) throw new Error("concepts missing");
    await kg.addDependencies([
      { from: dependent.id, to: base.id, why: "needs the base" },
      { from: far.id, to: dependent.id, why: "one hop further" },
    ]);

    getDb()
      .insert(conceptState)
      .values([
        { conceptId: base.id, mastery: 0.95, evidenceCount: 3, lastEvidenceAt: NOW },
        { conceptId: dependent.id, mastery: 0.8, evidenceCount: 2, lastEvidenceAt: NOW },
        { conceptId: far.id, mastery: 0.8, evidenceCount: 2, lastEvidenceAt: NOW },
      ])
      .run();
    ensureCard(base.id, NOW);

    await reviewCard(base.id, { kind: "wrong", chosen: ["no"] }, "sure", NOW);

    const masteryOf = (id: ConceptId) =>
      getDb().select().from(conceptState).where(eq(conceptState.conceptId, id)).get()?.mastery;

    expect(masteryOf(dependent.id)).toBeCloseTo(0.8 * 0.85, 3);
    expect(masteryOf(far.id)).toBeCloseTo(0.8 * 0.85 ** 2, 3);

    const before = await stats(NOW);
    getDb()
      .insert(conceptState)
      .values({ conceptId: "solid-extra" as ConceptId, mastery: 0.95, evidenceCount: 1, lastEvidenceAt: NOW })
      .run();
    const after = await stats(NOW);
    expect(after.solidCount - before.solidCount).toBe(1);
  });

  it("leaves dependents unchanged when the missed concept was not solid", async () => {
    setCanonicalizer(async (items) => items.map((item) => ({ index: item.index, existingId: null })));
    const [base, dependent] = await kg.resolveConcepts([input("Soft base"), input("Soft dependent")]);
    if (!base || !dependent) throw new Error("concepts missing");
    await kg.addDependencies([{ from: dependent.id, to: base.id, why: "needs the base" }]);
    getDb()
      .insert(conceptState)
      .values([
        { conceptId: base.id, mastery: 0.5, evidenceCount: 2, lastEvidenceAt: NOW },
        { conceptId: dependent.id, mastery: 0.8, evidenceCount: 2, lastEvidenceAt: NOW },
      ])
      .run();
    ensureCard(base.id, NOW);
    await reviewCard(base.id, { kind: "dont_know" }, null, NOW);
    const mastery = getDb().select().from(conceptState).where(eq(conceptState.conceptId, dependent.id)).get()?.mastery;
    expect(mastery).toBe(0.8);
  });
});
