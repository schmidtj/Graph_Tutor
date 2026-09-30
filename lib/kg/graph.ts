import { generateText, Output } from "ai";
import { eq } from "drizzle-orm";
import type { LbugValue } from "lbug";
import { nanoid } from "nanoid";
import { z } from "zod";
import { modelFor } from "@/lib/ai/openrouter";
import { getDb } from "@/lib/db/client";
import { conceptState, quizAttempts, sessionConcepts, sessions } from "@/lib/db/schema";
import type {
  Concept,
  ConceptDetail,
  ConceptId,
  ConceptInput,
  ConceptState,
  DependencyEdge,
  GraphNode,
  GraphView,
  KnowledgeGraph,
  LearnerContext,
  QuizAttempt,
  SessionId,
  SessionRole,
} from "@/lib/domain";
import { ConceptKind, deriveStatus } from "@/lib/domain";
import { cypher } from "@/lib/kg/ladybug";
import { retrievability } from "@/lib/srs/srs";

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "or",
  "to",
  "in",
  "on",
  "for",
  "with",
  "by",
  "from",
  "at",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "that",
  "this",
  "it",
  "its",
  "into",
  "over",
  "than",
]);

const NODE_CAP = 40;

export type CanonicalizerCandidate = {
  id: string;
  name: string;
  statement: string;
  aliases: string[];
};

export type CanonicalizerItem = {
  index: number;
  input: ConceptInput;
  candidates: CanonicalizerCandidate[];
};

export type CanonicalizerDecision = {
  index: number;
  existingId: string | null;
};

export type Canonicalizer = (items: CanonicalizerItem[]) => Promise<CanonicalizerDecision[]>;

const decisionSchema = z.object({
  decisions: z.array(
    z.object({
      index: z.number().int(),
      existingId: z.string().nullable(),
    }),
  ),
});

async function llmCanonicalizer(items: CanonicalizerItem[]): Promise<CanonicalizerDecision[]> {
  const { output } = await generateText({
    model: modelFor("canonicalizer"),
    maxOutputTokens: 8000,
    providerOptions: {
      openrouter: {
        reasoning: { max_tokens: 3000 },
      },
    },
    output: Output.object({ schema: decisionSchema, name: "concept_matches" }),
    system: [
      "You decide whether each proposed concept is the same concept as one candidate, or a new concept.",
      "Match synonyms, abbreviations, and notation variants.",
      "A 1-form is the same concept as a covector field when a candidate describes that object.",
      "Do not match a name to a broader theory, a prerequisite, or a different object.",
      "existingId must be copied from that item's candidate ids, or null when none is the same concept.",
    ].join(" "),
    prompt: JSON.stringify(items),
  });
  if (!output) throw new Error("canonicalizer returned no decision");
  return output.decisions.map((decision) => ({
    index: decision.index,
    existingId: decision.existingId && decision.existingId.length > 0 ? decision.existingId : null,
  }));
}

let canonicalizer: Canonicalizer = llmCanonicalizer;

export function setCanonicalizer(next: Canonicalizer): void {
  canonicalizer = next;
}

function conceptId(id: string): ConceptId {
  return id as ConceptId;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0 && !STOPWORDS.has(token));
}

function asNumber(value: LbugValue, label: string): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error(`${label} was not a number`);
}

function asStrings(value: LbugValue): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error("aliases were not a list");
  return value.map((item) => {
    if (typeof item !== "string") throw new Error("alias was not a string");
    return item;
  });
}

type ConceptRow = {
  id: string;
  name: string;
  statement: string;
  kind: string;
  domain: string;
  aliases: LbugValue;
  createdAt: LbugValue;
};

const CONCEPT_RETURN =
  "c.id AS id, c.name AS name, c.statement AS statement, c.kind AS kind, c.domain AS domain, c.aliases AS aliases, c.createdAt AS createdAt";

function rowToConcept(row: ConceptRow): Concept {
  return {
    id: conceptId(row.id),
    name: row.name,
    statement: row.statement,
    kind: ConceptKind.parse(row.kind),
    domain: row.domain,
    aliases: asStrings(row.aliases),
    createdAt: asNumber(row.createdAt, "createdAt"),
  };
}

async function loadConcepts(): Promise<Concept[]> {
  const rows = await cypher<ConceptRow>(`MATCH (c:Concept) RETURN ${CONCEPT_RETURN}`);
  return rows.map(rowToConcept).sort((a, b) => a.id.localeCompare(b.id));
}

async function loadEdges(): Promise<DependencyEdge[]> {
  const rows = await cypher<{ fromId: string; toId: string; why: string }>(
    "MATCH (a:Concept)-[r:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId, r.why AS why",
  );
  return rows
    .map((row) => ({ from: conceptId(row.fromId), to: conceptId(row.toId), why: row.why }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

async function loadMisconceptions(): Promise<{ conceptId: ConceptId; description: string }[]> {
  const rows = await cypher<{ conceptId: string; description: string }>(
    "MATCH (m:Misconception)-[:ABOUT]->(c:Concept) RETURN c.id AS conceptId, m.description AS description",
  );
  return rows.map((row) => ({ conceptId: conceptId(row.conceptId), description: row.description }));
}

async function withState(concepts: Concept[]): Promise<GraphNode[]> {
  const now = Date.now();
  const nodes: GraphNode[] = [];
  for (const concept of concepts) {
    const row = getDb().select().from(conceptState).where(eq(conceptState.conceptId, concept.id)).get();
    const state: ConceptState = {
      conceptId: concept.id,
      mastery: row?.mastery ?? 0,
      evidenceCount: row?.evidenceCount ?? 0,
      lastEvidenceAt: row?.lastEvidenceAt ?? null,
      retrievability: retrievability(concept.id, now),
    };
    nodes.push({ ...concept, state, status: deriveStatus(state) });
  }
  return nodes;
}

function exactMatch(name: string, concepts: Concept[]): Concept | undefined {
  const key = name.trim().toLowerCase();
  return (
    concepts.find((concept) => concept.name.toLowerCase() === key) ??
    concepts.find((concept) => concept.aliases.some((alias) => alias.toLowerCase() === key))
  );
}

function topCandidates(input: ConceptInput, concepts: Concept[]): CanonicalizerCandidate[] {
  const wanted = new Set(tokens(input.name));
  return concepts
    .map((concept) => {
      const have = new Set(tokens(`${concept.name} ${concept.aliases.join(" ")} ${concept.statement}`));
      let score = 0;
      for (const token of wanted) if (have.has(token)) score += 1;
      return { concept, score };
    })
    .sort((a, b) => b.score - a.score || a.concept.id.localeCompare(b.concept.id))
    .slice(0, 8)
    .map(({ concept }) => ({
      id: concept.id,
      name: concept.name,
      statement: concept.statement,
      aliases: concept.aliases,
    }));
}

async function createConcept(input: ConceptInput): Promise<Concept> {
  const concept: Concept = {
    id: conceptId(nanoid()),
    name: input.name.trim(),
    statement: input.statement,
    kind: input.kind,
    domain: input.domain,
    aliases: [],
    createdAt: Date.now(),
  };
  await cypher(
    `CREATE (c:Concept {id: $id, name: $name, nameLower: $nameLower, statement: $statement, kind: $kind, domain: $domain, aliases: $aliases, createdAt: $createdAt})`,
    {
      id: concept.id,
      name: concept.name,
      nameLower: concept.name.toLowerCase(),
      statement: concept.statement,
      kind: concept.kind,
      domain: concept.domain,
      aliases: concept.aliases,
      createdAt: concept.createdAt,
    },
  );
  return concept;
}

async function appendAlias(concept: Concept, alias: string): Promise<Concept> {
  const trimmed = alias.trim();
  const key = trimmed.toLowerCase();
  if (concept.name.toLowerCase() === key || concept.aliases.some((item) => item.toLowerCase() === key)) {
    return concept;
  }
  await cypher(
    "MATCH (c:Concept {id: $id}) SET c.aliases = list_append(c.aliases, $alias) RETURN c.id AS id",
    { id: concept.id, alias: trimmed },
  );
  return { ...concept, aliases: [...concept.aliases, trimmed] };
}

async function resolveConcepts(inputs: ConceptInput[]): Promise<Concept[]> {
  const byId = new Map((await loadConcepts()).map((concept) => [concept.id, concept]));
  const resolved: Array<Concept | undefined> = new Array(inputs.length);
  const pending: number[] = [];

  for (let index = 0; index < inputs.length; index += 1) {
    const hit = exactMatch(inputs[index]!.name, [...byId.values()]);
    if (hit) resolved[index] = hit;
    else pending.push(index);
  }

  const items: CanonicalizerItem[] = [];
  for (const index of pending) {
    const candidates = topCandidates(inputs[index]!, [...byId.values()]);
    if (candidates.length > 0) items.push({ index, input: inputs[index]!, candidates });
  }
  const decisions = new Map<number, string | null>();
  if (items.length > 0) {
    for (const decision of await canonicalizer(items)) decisions.set(decision.index, decision.existingId);
  }

  for (const index of pending) {
    const input = inputs[index]!;
    const again = exactMatch(input.name, [...byId.values()]);
    if (again) {
      resolved[index] = again;
      continue;
    }
    const item = items.find((candidate) => candidate.index === index);
    const allowed = new Set(item?.candidates.map((candidate) => candidate.id) ?? []);
    const wanted = decisions.get(index);
    const existing = wanted && allowed.has(wanted) ? byId.get(conceptId(wanted)) : undefined;
    if (existing) {
      const updated = await appendAlias(existing, input.name);
      byId.set(updated.id, updated);
      resolved[index] = updated;
      continue;
    }
    const created = await createConcept(input);
    byId.set(created.id, created);
    resolved[index] = created;
  }

  return resolved.map((concept, index) => {
    if (!concept) throw new Error(`concept ${inputs[index]?.name ?? index} was not resolved`);
    return concept;
  });
}

async function requireEndpoints(from: ConceptId, to: ConceptId): Promise<void> {
  const rows = await cypher<{ id: string }>(
    "MATCH (c:Concept) WHERE c.id = $from OR c.id = $to RETURN c.id AS id",
    { from, to },
  );
  const ids = new Set(rows.map((row) => row.id));
  if (!ids.has(from) || !ids.has(to)) throw new Error(`dependency endpoint missing: ${from} -> ${to}`);
}

async function addDependencies(edges: DependencyEdge[]): Promise<void> {
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    await requireEndpoints(edge.from, edge.to);
    await cypher(
      "MATCH (a:Concept {id: $from}), (b:Concept {id: $to}) MERGE (a)-[r:DEPENDS_ON]->(b) ON CREATE SET r.why = $why",
      { from: edge.from, to: edge.to, why: edge.why },
    );
  }
}

async function recordMisconception(id: ConceptId, description: string): Promise<void> {
  const found = await cypher<{ id: string }>("MATCH (c:Concept {id: $id}) RETURN c.id AS id", { id });
  if (found.length === 0) throw new Error(`concept ${id} not found`);
  const misconceptionId = nanoid();
  await cypher(
    "CREATE (m:Misconception {id: $id, description: $description, createdAt: $createdAt})",
    { id: misconceptionId, description, createdAt: Date.now() },
  );
  await cypher(
    "MATCH (m:Misconception {id: $mid}), (c:Concept {id: $cid}) CREATE (m)-[:ABOUT]->(c)",
    { mid: misconceptionId, cid: id },
  );
}

async function linkSession(sessionId: SessionId, conceptIds: ConceptId[], role: SessionRole): Promise<void> {
  for (const id of conceptIds) {
    getDb()
      .insert(sessionConcepts)
      .values({ sessionId, conceptId: id, role })
      .onConflictDoNothing()
      .run();
  }
}

function expand(seeds: ConceptId[], edges: DependencyEdge[], hops: number): Set<ConceptId> {
  const seen = new Set(seeds);
  let frontier = new Set(seeds);
  for (let hop = 0; hop < hops; hop += 1) {
    const next = new Set<ConceptId>();
    for (const edge of edges) {
      if (frontier.has(edge.from) && !seen.has(edge.to)) next.add(edge.to);
      if (frontier.has(edge.to) && !seen.has(edge.from)) next.add(edge.from);
    }
    for (const id of next) seen.add(id);
    frontier = next;
  }
  return seen;
}

async function viewOf(concepts: Concept[], edges: DependencyEdge[]): Promise<GraphView> {
  const ids = new Set(concepts.map((concept) => concept.id));
  return {
    nodes: await withState(concepts),
    edges: edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
  };
}

async function learnerContext(query: string): Promise<LearnerContext> {
  const queryTokens = tokens(query);
  if (queryTokens.length === 0) return { related: [], edges: [], misconceptions: [] };
  const concepts = await loadConcepts();
  const edges = await loadEdges();
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const seeds = concepts.filter((concept) => {
    const text = [concept.name, concept.statement, ...concept.aliases].join(" ").toLowerCase();
    return queryTokens.every((token) => text.includes(token));
  });
  const ordered: Concept[] = [];
  const seen = new Set<ConceptId>();
  const add = (id: ConceptId) => {
    if (seen.has(id) || ordered.length >= NODE_CAP) return;
    const concept = byId.get(id);
    if (!concept) return;
    seen.add(id);
    ordered.push(concept);
  };
  for (const seed of seeds) add(seed.id);
  let frontier = seeds.map((seed) => seed.id);
  for (let hop = 0; hop < 2 && ordered.length < NODE_CAP; hop += 1) {
    const next: ConceptId[] = [];
    for (const edge of edges) {
      const neighbors: ConceptId[] = [];
      if (frontier.includes(edge.from)) neighbors.push(edge.to);
      if (frontier.includes(edge.to)) neighbors.push(edge.from);
      for (const id of neighbors) {
        if (seen.has(id)) continue;
        add(id);
        next.push(id);
      }
    }
    frontier = next;
  }
  const view = await viewOf(ordered, edges);
  const ids = new Set(ordered.map((concept) => concept.id));
  const misconceptions = (await loadMisconceptions()).filter((item) => ids.has(item.conceptId));
  return { related: view.nodes, edges: view.edges, misconceptions };
}

async function subgraph(ids: ConceptId[], hops: number): Promise<GraphView> {
  const concepts = await loadConcepts();
  const edges = await loadEdges();
  const seen = expand(ids, edges, hops);
  return viewOf(
    concepts.filter((concept) => seen.has(concept.id)),
    edges,
  );
}

async function fullGraph(): Promise<GraphView> {
  return viewOf(await loadConcepts(), await loadEdges());
}

function loadAttempts(id: ConceptId): QuizAttempt[] {
  return getDb()
    .select()
    .from(quizAttempts)
    .all()
    .filter((row) => row.conceptIds.includes(id))
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((row) => ({
      id: row.id as QuizAttempt["id"],
      sessionId: row.sessionId ? (row.sessionId as SessionId) : null,
      quizId: row.quizId,
      conceptIds: row.conceptIds.map(conceptId),
      outcome: row.outcome,
      optionCount: row.optionCount,
      confidence: row.confidence ?? null,
      note: row.note,
      createdAt: row.createdAt,
    }));
}

function loadSessions(id: ConceptId): { id: SessionId; goal: string; role: SessionRole }[] {
  const links = getDb().select().from(sessionConcepts).where(eq(sessionConcepts.conceptId, id)).all();
  const result: { id: SessionId; goal: string; role: SessionRole }[] = [];
  for (const link of links) {
    const session = getDb().select().from(sessions).where(eq(sessions.id, link.sessionId)).get();
    if (!session || !link.role) continue;
    result.push({ id: session.id as SessionId, goal: session.goal, role: link.role });
  }
  return result;
}

async function conceptDetail(id: ConceptId): Promise<ConceptDetail | null> {
  const concepts = await loadConcepts();
  const concept = concepts.find((item) => item.id === id);
  if (!concept) return null;
  const edges = await loadEdges();
  const byId = new Map(concepts.map((item) => [item.id, item]));
  const dependsOn = edges.flatMap((edge) => (edge.from === id && byId.has(edge.to) ? [byId.get(edge.to)!] : []));
  const dependents = edges.flatMap((edge) => (edge.to === id && byId.has(edge.from) ? [byId.get(edge.from)!] : []));
  const misconceptions = (await loadMisconceptions())
    .filter((item) => item.conceptId === id)
    .map((item) => item.description);
  const [node] = await withState([concept]);
  if (!node) return null;
  return {
    ...node,
    dependsOn,
    dependents,
    misconceptions,
    attempts: loadAttempts(id),
    sessions: loadSessions(id),
  };
}

async function dependentsOf(id: ConceptId): Promise<ConceptId[]> {
  const rows = await cypher<{ id: string }>(
    "MATCH (d:Concept)-[:DEPENDS_ON]->(c:Concept {id: $id}) RETURN d.id AS id",
    { id },
  );
  return rows.map((row) => conceptId(row.id)).sort((a, b) => a.localeCompare(b));
}

export const kg: KnowledgeGraph = {
  resolveConcepts,
  addDependencies,
  recordMisconception,
  linkSession,
  learnerContext,
  subgraph,
  fullGraph,
  conceptDetail,
  dependentsOf,
};
