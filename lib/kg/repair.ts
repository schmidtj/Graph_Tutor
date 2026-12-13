/**
 * Merge planning for the one-time graph repair. Pure: no database, no model. The script
 * supplies the concepts and the adjudicator; everything here can be tested directly.
 *
 * Two concepts are the same concept when their statements say the same thing. A statement
 * fingerprint decides that without a model. Near-duplicates need the model, and only ever
 * choose between ids the caller already narrowed.
 */
import { normalizeConceptName, overlap, statementKey } from "@/lib/kg/text";

/** Edge endpoints as plain strings. The repair works below the branded domain types. */
export type RepairEdge = { from: string; to: string; why: string };

export type RepairConcept = {
  id: string;
  name: string;
  statement: string;
  domain: string;
  aliases: string[];
  createdAt: number;
};

export type RepairEvidence = { mastery: number; evidenceCount: number; lastEvidenceAt: number | null };

export type MergeGroup = {
  keeper: RepairConcept;
  absorbed: RepairConcept[];
  aliases: string[];
  evidenceCount: number;
  mastery: number;
  lastEvidenceAt: number | null;
  reason: string;
};

export type Adjudicator = (left: RepairConcept, right: RepairConcept) => Promise<boolean>;

/**
 * Gates on whether a pair is worth asking about, not on identity. Paraphrased duplicates
 * in this corpus score around 0.25 on statements, so a stricter gate never fires. The
 * model makes the actual call on every pair that passes.
 */
const STATEMENT_SIMILARITY = 0.25;
const NAME_SIMILARITY = 0.5;

/**
 * Both sides need real statement text. A merge decided on matching names alone is not
 * evidence that two stored facts are one fact, and merging is destructive.
 */
function worthAsking(left: RepairConcept, right: RepairConcept): boolean {
  if (left.statement.trim() === "" || right.statement.trim() === "") return false;
  return (
    overlap(left.statement, right.statement) >= STATEMENT_SIMILARITY ||
    overlap(left.name, right.name) >= NAME_SIMILARITY
  );
}

function evidenceOf(evidence: ReadonlyMap<string, RepairEvidence>, id: string): RepairEvidence {
  return evidence.get(id) ?? { mastery: 0, evidenceCount: 0, lastEvidenceAt: null };
}

/** Most evidence wins. Ties go to the earlier concept, so a rerun is stable. */
function pickKeeper(group: RepairConcept[], evidence: ReadonlyMap<string, RepairEvidence>): RepairConcept {
  return [...group].sort((a, b) => {
    const byEvidence = evidenceOf(evidence, b.id).evidenceCount - evidenceOf(evidence, a.id).evidenceCount;
    if (byEvidence !== 0) return byEvidence;
    return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
  })[0]!;
}

function buildGroup(
  members: RepairConcept[],
  evidence: ReadonlyMap<string, RepairEvidence>,
  reason: string,
): MergeGroup {
  const keeper = pickKeeper(members, evidence);
  const absorbed = members.filter((member) => member.id !== keeper.id);
  const aliases = new Set(keeper.aliases.map((alias) => alias.trim()).filter((alias) => alias !== ""));
  let evidenceCount = 0;
  let lastEvidenceAt: number | null = null;

  for (const member of members) {
    const state = evidenceOf(evidence, member.id);
    evidenceCount += state.evidenceCount;
    if (state.lastEvidenceAt !== null && (lastEvidenceAt === null || state.lastEvidenceAt > lastEvidenceAt)) {
      lastEvidenceAt = state.lastEvidenceAt;
    }
    if (member.id === keeper.id) continue;
    const absorbedName = member.name.trim();
    if (absorbedName.toLowerCase() !== keeper.name.trim().toLowerCase()) aliases.add(absorbedName);
    for (const alias of member.aliases) if (alias.trim() !== "") aliases.add(alias.trim());
  }

  return {
    keeper,
    absorbed,
    aliases: [...aliases].sort(),
    evidenceCount,
    mastery: evidenceOf(evidence, keeper.id).mastery,
    lastEvidenceAt,
    reason,
  };
}

/**
 * Groups by statement fingerprint, then asks the adjudicator about near-duplicate pairs.
 * A concept is merged into at most one group. Deterministic merges happen even when the
 * adjudicator is unavailable.
 */
export async function planMerges(
  concepts: readonly RepairConcept[],
  evidence: ReadonlyMap<string, RepairEvidence>,
  options: { adjudicate?: Adjudicator } = {},
): Promise<MergeGroup[]> {
  const claimed = new Set<string>();
  const groups: MergeGroup[] = [];

  const byStatement = new Map<string, RepairConcept[]>();
  for (const concept of concepts) {
    const key = statementKey(concept.statement);
    if (key.length === 0) continue;
    byStatement.set(key, [...(byStatement.get(key) ?? []), concept]);
  }
  for (const members of byStatement.values()) {
    if (members.length < 2) continue;
    groups.push(buildGroup(members, evidence, "identical statement"));
    for (const member of members) claimed.add(member.id);
  }

  if (options.adjudicate) {
    const adjudicate = options.adjudicate;
    const remaining = concepts.filter((concept) => !claimed.has(concept.id));
    for (let i = 0; i < remaining.length; i += 1) {
      const left = remaining[i]!;
      if (claimed.has(left.id)) continue;
      const partners: RepairConcept[] = [];
      for (let j = i + 1; j < remaining.length; j += 1) {
        const right = remaining[j]!;
        if (claimed.has(right.id)) continue;
        if (!worthAsking(left, right)) continue;
        if (!(await adjudicate(left, right))) continue;
        partners.push(right);
      }
      if (partners.length === 0) continue;
      groups.push(buildGroup([left, ...partners], evidence, "model confirmed near-duplicate"));
      for (const member of [left, ...partners]) claimed.add(member.id);
    }
  }

  return groups;
}

/** Old id to keeper id, for rewriting every reference. */
export function remapOf(groups: readonly MergeGroup[]): Map<string, string> {
  const remap = new Map<string, string>();
  for (const group of groups) for (const child of group.absorbed) remap.set(child.id, group.keeper.id);
  return remap;
}

function reaches(adjacency: ReadonlyMap<string, string[]>, start: string, target: string): boolean {
  const seen = new Set<string>();
  const stack: string[] = [start];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === target) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of adjacency.get(current) ?? []) stack.push(next);
  }
  return false;
}

/**
 * Rewrites endpoints, drops self-loops, duplicates, and cycles, and keeps the first non-empty reason.
 * Cycle breaking is independent of input order: edges whose endpoints were not rewritten are kept
 * before remapped edges, with ties broken deterministically by endpoint id.
 */
export function remapEdges(edges: readonly RepairEdge[], remap: ReadonlyMap<string, string>): RepairEdge[] {
  type Candidate = { key: string; edge: RepairEdge; untouched: boolean };
  const candidates: Candidate[] = [];
  const index = new Map<string, number>();

  for (const edge of edges) {
    const from = remap.get(edge.from) ?? edge.from;
    const to = remap.get(edge.to) ?? edge.to;
    if (from === to) continue;
    const untouched = from === edge.from && to === edge.to;
    const key = `${from}->${to}`;
    const at = index.get(key);
    if (at === undefined) {
      index.set(key, candidates.length);
      candidates.push({ key, edge: { from, to, why: edge.why }, untouched });
      continue;
    }
    const existing = candidates[at]!;
    if (untouched) existing.untouched = true;
    if (existing.edge.why.trim() === "" && edge.why.trim() !== "") existing.edge.why = edge.why;
  }

  const ordered = [...candidates].sort((a, b) => {
    if (a.untouched !== b.untouched) return a.untouched ? -1 : 1;
    return a.edge.from.localeCompare(b.edge.from) || a.edge.to.localeCompare(b.edge.to);
  });

  const accepted = new Set<string>();
  const adjacency = new Map<string, string[]>();
  for (const { key, edge } of ordered) {
    if (reaches(adjacency, edge.to, edge.from)) continue;
    accepted.add(key);
    adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), edge.to]);
  }

  return candidates.filter((candidate) => accepted.has(candidate.key)).map((candidate) => candidate.edge);
}

export type RepairSrsCard = { card: Record<string, unknown>; due: number };

/** Returns true when `candidate` carries more review history than `current` (more reps, or higher stability on a tie). */
export function hasLongerSchedule(candidate: RepairSrsCard, current: RepairSrsCard | null | undefined): boolean {
  if (!current) return true;
  const candidateReps = Number(candidate.card.reps ?? 0);
  const currentReps = Number(current.card.reps ?? 0);
  if (candidateReps !== currentReps) return candidateReps > currentReps;
  const candidateStability = Number(candidate.card.stability ?? 0);
  const currentStability = Number(current.card.stability ?? 0);
  return candidateStability > currentStability;
}

/** Names that the repair would rewrite, and what they become. */
export function planRenames(concepts: readonly RepairConcept[], remap: ReadonlyMap<string, string>): {
  id: string;
  from: string;
  to: string;
}[] {
  const renames: { id: string; from: string; to: string }[] = [];
  for (const concept of concepts) {
    const keeperId = remap.get(concept.id) ?? concept.id;
    if (keeperId !== concept.id) continue;
    const to = normalizeConceptName(concept.name);
    if (to !== concept.name) renames.push({ id: concept.id, from: concept.name, to });
  }
  return renames;
}
