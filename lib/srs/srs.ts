import { eq } from "drizzle-orm";
import { createEmptyCard, fsrs, Rating, type Card, type Grade } from "ts-fsrs";
import { getDb } from "@/lib/db/client";
import { conceptState, srsCards } from "@/lib/db/schema";
import type { ConceptId, ConceptState, Confidence, QuizOutcome } from "@/lib/domain";
import { deriveStatus } from "@/lib/domain";
import type { ReviewStats } from "@/lib/api-types";
import { cypher } from "@/lib/kg/ladybug";

const scheduler = fsrs({ enable_fuzz: false });

function ratingFor(kind: QuizOutcome["kind"], confidence: Confidence | null): Grade {
  if (kind !== "correct") return Rating.Again;
  if (confidence === "guessing") return Rating.Hard;
  return Rating.Good;
}

function serialize(card: Card): Record<string, unknown> {
  return JSON.parse(JSON.stringify(card)) as Record<string, unknown>;
}

function revive(raw: Record<string, unknown>): Card {
  const lastReview = raw.last_review;
  return {
    due: new Date(raw.due as string | number),
    stability: Number(raw.stability),
    difficulty: Number(raw.difficulty),
    elapsed_days: Number(raw.elapsed_days),
    scheduled_days: Number(raw.scheduled_days),
    learning_steps: Number(raw.learning_steps),
    reps: Number(raw.reps),
    lapses: Number(raw.lapses),
    state: Number(raw.state) as Card["state"],
    last_review: lastReview == null ? undefined : new Date(lastReview as string | number),
  };
}

function loadCard(conceptId: ConceptId): Card | null {
  const row = getDb().select().from(srsCards).where(eq(srsCards.conceptId, conceptId)).get();
  if (!row) return null;
  return revive(row.card);
}

function saveCard(conceptId: ConceptId, card: Card): void {
  const due = card.due.getTime();
  getDb()
    .insert(srsCards)
    .values({ conceptId, card: serialize(card), due })
    .onConflictDoUpdate({ target: srsCards.conceptId, set: { card: serialize(card), due } })
    .run();
}

function asCount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error("count was not a number");
}

export function hasCard(conceptId: ConceptId): boolean {
  return loadCard(conceptId) !== null;
}

export function ensureCard(conceptId: ConceptId, now = Date.now()): void {
  if (hasCard(conceptId)) return;
  saveCard(conceptId, createEmptyCard(new Date(now)));
}

/**
 * Puts every concept that already has evidence into the review schedule. Concepts learned
 * before cards existed would otherwise never come due, never reach "solid", and never decay.
 * Returns how many cards it created.
 */
export function backfillCards(now = Date.now()): number {
  let created = 0;
  for (const row of getDb().select().from(conceptState).all()) {
    if (row.evidenceCount <= 0) continue;
    const id = row.conceptId as ConceptId;
    if (hasCard(id)) continue;
    saveCard(id, createEmptyCard(new Date(now)));
    created += 1;
  }
  return created;
}

export function retrievability(conceptId: ConceptId, now: number): number | null {
  const card = loadCard(conceptId);
  if (!card || card.reps === 0) return null;
  return scheduler.get_retrievability(card, new Date(now), false);
}

export function dueConceptIds(now: number): ConceptId[] {
  return getDb()
    .select()
    .from(srsCards)
    .all()
    .filter((row) => row.due <= now)
    .sort((a, b) => a.due - b.due || a.conceptId.localeCompare(b.conceptId))
    .map((row) => row.conceptId as ConceptId);
}

function masteryState(conceptId: ConceptId, card: Card, now: number): ConceptState {
  const row = getDb().select().from(conceptState).where(eq(conceptState.conceptId, conceptId)).get();
  return {
    conceptId,
    mastery: row?.mastery ?? 0,
    evidenceCount: row?.evidenceCount ?? 0,
    lastEvidenceAt: row?.lastEvidenceAt ?? null,
    retrievability: card.reps === 0 ? null : scheduler.get_retrievability(card, new Date(now), false),
  };
}

/** How far a lost prerequisite reaches. Two hops covers a lesson's typical chain depth. */
const DECAY_HOPS = 2;
/** Per-hop retention factor. Each further hop weakens the effect. */
const DECAY_FACTOR = 0.85;

/**
 * A missed prerequisite weakens what was built on it, and what was built on that, with
 * the effect fading by hop. A dependent reached at two hops is never decayed twice.
 */
async function decayDependents(conceptId: ConceptId): Promise<void> {
  const { kg } = await import("@/lib/kg/graph");
  const closure = await kg.dependencyClosure(conceptId, DECAY_HOPS);
  for (const [dependentId, hop] of closure) {
    const row = getDb().select().from(conceptState).where(eq(conceptState.conceptId, dependentId)).get();
    if (!row) continue;
    const factor = DECAY_FACTOR ** hop;
    const mastery = Math.min(0.999, Math.max(0.001, row.mastery * factor));
    getDb().update(conceptState).set({ mastery }).where(eq(conceptState.conceptId, dependentId)).run();
  }
}

export function scheduleCards(
  conceptIds: readonly ConceptId[],
  outcome: QuizOutcome,
  confidence: Confidence | null,
  now = Date.now(),
): ConceptId[] {
  const rating = ratingFor(outcome.kind, confidence);
  const lapsingSolid = new Set<ConceptId>();
  for (const conceptId of conceptIds) {
    const card = loadCard(conceptId);
    if (!card) throw new Error(`No SRS card for ${conceptId}`);
    if (rating === Rating.Again && deriveStatus(masteryState(conceptId, card, now)) === "solid") {
      lapsingSolid.add(conceptId);
    }
    const result = scheduler.next(card, new Date(now), rating);
    saveCard(conceptId, result.card);
  }
  return [...lapsingSolid].sort((a, b) => a.localeCompare(b));
}

export async function decayFrom(conceptIds: readonly ConceptId[]): Promise<void> {
  for (const conceptId of conceptIds) {
    await decayDependents(conceptId);
  }
}

export async function reviewCards(
  conceptIds: readonly ConceptId[],
  outcome: QuizOutcome,
  confidence: Confidence | null,
  now = Date.now(),
): Promise<void> {
  const lapsingSolid = scheduleCards(conceptIds, outcome, confidence, now);
  // Only a previously solid concept can rot into a broken foundation. Losing a concept the
  // learner never held does not weaken anything built on it.
  await decayFrom(lapsingSolid);
}

export async function reviewCard(
  conceptId: ConceptId,
  outcome: QuizOutcome,
  confidence: Confidence | null,
  now = Date.now(),
): Promise<void> {
  await reviewCards([conceptId], outcome, confidence, now);
}

export async function stats(now = Date.now()): Promise<ReviewStats> {
  const rows = getDb().select().from(conceptState).all();
  let solidCount = 0;
  for (const row of rows) {
    const conceptId = row.conceptId as ConceptId;
    const state: ConceptState = {
      conceptId,
      mastery: row.mastery,
      evidenceCount: row.evidenceCount,
      lastEvidenceAt: row.lastEvidenceAt,
      retrievability: retrievability(conceptId, now),
    };
    if (deriveStatus(state) === "solid") solidCount += 1;
  }
  const counted = await cypher<{ n: number | bigint }>("MATCH (c:Concept) RETURN count(c) AS n");
  return {
    dueCount: dueConceptIds(now).length,
    solidCount,
    conceptCount: asCount(counted[0]?.n ?? 0),
  };
}
