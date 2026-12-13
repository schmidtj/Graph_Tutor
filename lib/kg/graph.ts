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
  LinkOptions,
  QuizAttempt,
  SessionId,
  SessionRole,
} from "@/lib/domain";
import { ConceptKind, deriveStatus, type MasteryStatus } from "@/lib/domain";
import { cypher } from "@/lib/kg/ladybug";
import { findExactMatch, selectCandidates } from "@/lib/kg/retrieval";
import { normalizeConceptName, statementKey } from "@/lib/kg/text";
import { retrievability } from "@/lib/srs/srs";

/** How many lexical candidates the model rerank sees. */
const CANDIDATE_CAP = 20;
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
  const key = normalizeConceptName(name).toLowerCase();
  return (
    concepts.find((concept) => normalizeConceptName(concept.name).toLowerCase() === key) ??
    concepts.find((concept) => concept.aliases.some((alias) => normalizeConceptName(alias).toLowerCase() === key))
  );
}

/** Lexical candidates for the canonicalizer, scored by the shared ranking. */
function topCandidates(input: ConceptInput, concepts: Concept[]): CanonicalizerCandidate[] {
  const query = `${input.name} ${input.statement}`;
  return selectCandidates(query, concepts, { limit: 8 }).map((concept) => ({
    id: concept.id,
    name: concept.name,
    statement: concept.statement,
    aliases: concept.aliases,
  }));
}

async function createConcept(input: ConceptInput): Promise<Concept> {
  const name = normalizeConceptName(input.name);
  const raw = input.name.trim();
  const aliases = raw !== name ? [raw] : [];
  const concept: Concept = {
    id: conceptId(nanoid()),
    name,
    statement: input.statement,
    kind: input.kind,
    domain: input.domain,
    aliases,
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
  const key = normalizeConceptName(trimmed).toLowerCase();
  if (
    normalizeConceptName(concept.name).toLowerCase() === key ||
    concept.aliases.some((item) => normalizeConceptName(item).toLowerCase() === key)
  ) {
    return concept;
  }
  const aliases = [...concept.aliases, trimmed];
  await cypher("MATCH (c:Concept {id: $id}) SET c.aliases = $aliases RETURN c.aliases AS aliases", {
    id: concept.id,
    aliases,
  });
  return { ...concept, aliases };
}

async function resolveConcepts(inputs: ConceptInput[]): Promise<Concept[]> {
  const byId = new Map((await loadConcepts()).map((concept) => [concept.id, concept]));
  const byStatement = new Map<string, Concept>();
  for (const concept of byId.values()) {
    const key = statementKey(concept.statement);
    if (key.length > 0 && !byStatement.has(key)) byStatement.set(key, concept);
  }
  const resolved: Array<Concept | undefined> = new Array(inputs.length);
  const pending: number[] = [];

  /** Identity that needs no model: same name, same alias, or the same statement text. */
  const deterministicMatch = (candidate: ConceptInput): Concept | undefined => {
    const key = statementKey(candidate.statement);
    if (key.length > 0) {
      const hit = byStatement.get(key);
      if (hit) return hit;
    }
    return exactMatch(candidate.name, [...byId.values()]);
  };

  for (let index = 0; index < inputs.length; index += 1) {
    const hit = deterministicMatch(inputs[index]!);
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

  const remember = (concept: Concept): void => {
    byId.set(concept.id, concept);
    const key = statementKey(concept.statement);
    if (key.length > 0 && !byStatement.has(key)) byStatement.set(key, concept);
  };

  for (const index of pending) {
    const input = inputs[index]!;
    const again = deterministicMatch(input);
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
      remember(updated);
      resolved[index] = updated;
      continue;
    }
    const created = await createConcept(input);
    remember(created);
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

/**
 * True when `from` already transitively depends on `to`'s new dependent, meaning this edge
 * would close a cycle. A prerequisite cycle has no meaning and breaks the DAG the lesson
 * plan and the graph view both rely on.
 */
async function wouldCycle(from: ConceptId, to: ConceptId): Promise<boolean> {
  const rows = await cypher<{ fromId: string; toId: string }>(
    "MATCH (a:Concept)-[:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId",
  );
  const prerequisites = new Map<string, string[]>();
  for (const row of rows) {
    prerequisites.set(row.fromId, [...(prerequisites.get(row.fromId) ?? []), row.toId]);
  }
  // Walk down from `to`. If we reach `from`, the new edge would close a loop.
  const seen = new Set<string>();
  const stack: string[] = [to];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === from) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of prerequisites.get(current) ?? []) stack.push(next);
  }
  return false;
}

async function addDependencies(edges: DependencyEdge[]): Promise<void> {
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    await requireEndpoints(edge.from, edge.to);
    if (await wouldCycle(edge.from, edge.to)) continue;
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

/**
 * Chooses which of the lexical candidates the learner actually means. The model sees
 * names and statements only, and may return only ids from the candidate set. A model
 * that fails, times out, or invents an id leaves the lexical ranking in place.
 */
export type RerankerDecision = { ids: string[] };

export type RerankerItem = {
  query: string;
  candidates: { id: string; name: string; statement: string; domain: string; status: MasteryStatus }[];
};

export type Reranker = (item: RerankerItem) => Promise<RerankerDecision>;

const rerankSchema = z.object({
  ids: z.array(z.string()),
});

async function llmReranker(item: RerankerItem): Promise<RerankerDecision> {
  if (item.candidates.length === 0) return { ids: [] };
  const { output } = await generateText({
    model: modelFor("canonicalizer"),
    maxOutputTokens: 2000,
    providerOptions: { openrouter: { reasoning: { max_tokens: 1200 } } },
    output: Output.object({ schema: rerankSchema, name: "relevant_concepts" }),
    system: [
      "You decide which concepts a learner's request is actually about.",
      "Return the ids of every candidate that the request touches, including concepts from a different subject that it asks about by name.",
      "Prefer candidates whose name or statement the request names, restates, or asks to build on.",
      "Drop candidates that are only loosely related by shared vocabulary.",
      "Return an empty list when no candidate is genuinely relevant. Never invent an id.",
    ].join(" "),
    prompt: JSON.stringify({
      request: item.query,
      candidates: item.candidates.map(({ id, name, statement, domain, status }) => ({
        id,
        name,
        statement,
        domain,
        mastery: status,
      })),
    }),
  });
  return { ids: output?.ids ?? [] };
}

let reranker: Reranker = llmReranker;

export function setReranker(next: Reranker): void {
  reranker = next;
}

/** Below this many candidates there is nothing to disambiguate, so skip the model call. */
const RERANK_MIN_CANDIDATES = 3;

/** Lexical seeds, narrowed by the model when it has an opinion, never widened by it. */
async function chooseSeeds(query: string, concepts: Concept[]): Promise<ConceptId[]> {
  const exact = findExactMatch(query, concepts);
  const candidates = selectCandidates(query, concepts, { limit: CANDIDATE_CAP });
  if (candidates.length === 0) return exact ? [exact.id] : [];
  if (candidates.length < RERANK_MIN_CANDIDATES) return candidates.map((concept) => concept.id);

  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const nodes = await withState(candidates);
  const allowed = new Set(candidates.map((concept) => concept.id));
  let chosen: ConceptId[] = candidates.map((concept) => concept.id);

  try {
    const decision = await reranker({
      query,
      candidates: nodes.map((node) => ({
        id: node.id,
        name: node.name,
        statement: node.statement,
        domain: node.domain,
        status: node.status,
      })),
    });
    const kept = decision.ids
      .map((id) => conceptId(id))
      .filter((id) => allowed.has(id) && byId.has(id));
    if (kept.length > 0) chosen = [...new Set(kept)];
  } catch {
    // A blocked or failing rerank must not empty the context block.
  }

  if (exact && !chosen.some((id) => id === exact.id)) chosen = [exact.id, ...chosen];
  return chosen.map((id) => conceptId(id));
}

async function learnerContext(query: string): Promise<LearnerContext> {
  const concepts = await loadConcepts();
  if (concepts.length === 0) return { related: [], edges: [], misconceptions: [] };
  const seeds = await chooseSeeds(query, concepts);
  if (seeds.length === 0) return { related: [], edges: [], misconceptions: [] };

  const edges = await loadEdges();
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const ordered: Concept[] = [];
  const seen = new Set<ConceptId>();
  const add = (id: ConceptId) => {
    if (seen.has(id) || ordered.length >= NODE_CAP) return;
    const concept = byId.get(id);
    if (!concept) return;
    seen.add(id);
    ordered.push(concept);
  };
  for (const seed of seeds) add(seed);
  let frontier = [...seeds];
  // Seed first, then grow outward. A neighbour seen on hop 1 is not revisited on hop 2.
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

/** Dependents within `maxHops`, best distance per concept. Used to decay a whole strand. */
async function dependencyClosure(id: ConceptId, maxHops: number): Promise<Map<ConceptId, number>> {
  const result = new Map<ConceptId, number>();
  if (maxHops <= 0) return result;
  const rows = await cypher<{ fromId: string; toId: string }>(
    "MATCH (d:Concept)-[:DEPENDS_ON]->(c:Concept) RETURN d.id AS fromId, c.id AS toId",
  );
  // Edge direction: a dependent points at its prerequisite. Walk backwards.
  const prerequisitesOf = new Map<string, string[]>();
  for (const row of rows) {
    prerequisitesOf.set(row.toId, [...(prerequisitesOf.get(row.toId) ?? []), row.fromId]);
  }
  let frontier: ConceptId[] = [id];
  const seen = new Set<ConceptId>([id]);
  for (let hop = 1; hop <= maxHops && frontier.length > 0; hop += 1) {
    const next: ConceptId[] = [];
    for (const current of frontier) {
      for (const dependent of prerequisitesOf.get(current) ?? []) {
        const dependents = conceptId(dependent);
        if (seen.has(dependents)) continue;
        seen.add(dependents);
        result.set(dependents, hop);
        next.push(dependents);
      }
    }
    frontier = next;
  }
  return result;
}

/**
 * The cross-session link. Plan nodes get attached to concepts the learner already met,
 * which is what turns per-session islands into one graph. A deterministic pre-filter
 * keeps the model call small; a model failure simply means no new edges that turn.
 */
export type LinkProposal = { nodeName: string; existingId: string; why: string };

export type LinkerItem = {
  nodes: { name: string; statement: string; domain: string }[];
  existing: { id: string; name: string; statement: string; domain: string }[];
};

export type Linker = (item: LinkerItem) => Promise<LinkProposal[]>;

const linkSchema = z.object({
  links: z.array(
    z.object({
      nodeName: z.string(),
      existingId: z.string(),
      why: z.string().min(1),
    }),
  ),
});

async function llmLinker(item: LinkerItem): Promise<LinkProposal[]> {
  if (item.nodes.length === 0 || item.existing.length === 0) return [];
  const { output } = await generateText({
    model: modelFor("canonicalizer"),
    maxOutputTokens: 4000,
    providerOptions: { openrouter: { reasoning: { max_tokens: 2000 } } },
    output: Output.object({ schema: linkSchema, name: "cross_session_links" }),
    system: [
      "You connect a new lesson's concepts to concepts the learner already studied.",
      "For each new concept, name existing concepts it builds on. A link is valid only when the new concept needs the existing one to be understood.",
      "Links across subjects are the point, not a mistake. If a new concept genuinely rests on an earlier one from another field, link it.",
      "nodeName must be copied exactly from the new concepts. existingId must be copied from the existing concepts. why states the dependency in one short sentence, in the form '<new> needs <existing> because ...'.",
      "Never link a concept to itself, and never invent a name or id. Return an empty list when nothing genuinely connects.",
    ].join(" "),
    prompt: JSON.stringify(item),
  });
  return output?.links ?? [];
}

let linker: Linker = llmLinker;

export function setLinker(next: Linker): void {
  linker = next;
}

/** How many existing concepts each plan node is compared against. */
const LINK_CANDIDATES_PER_NODE = 4;
const LINK_MAX_EDGES = 12;

async function linkToExisting(nodes: Concept[], options: LinkOptions = {}): Promise<DependencyEdge[]> {
  const maxEdges = options.maxEdges ?? LINK_MAX_EDGES;
  if (nodes.length === 0) return [];
  const planIds = new Set(nodes.map((node) => node.id));

  let all: Concept[];
  try {
    all = await loadConcepts();
  } catch {
    return [];
  }
  const existing = all.filter((concept) => !planIds.has(concept.id));
  if (existing.length === 0) return [];

  const candidates = new Map<string, Concept>();
  for (const node of nodes) {
    for (const match of selectCandidates(`${node.name} ${node.statement}`, existing, { limit: LINK_CANDIDATES_PER_NODE })) {
      candidates.set(match.id, match);
    }
  }
  if (candidates.size === 0) return [];

  let proposals: LinkProposal[];
  try {
    proposals = await linker({
      nodes: nodes.map((node) => ({ name: node.name, statement: node.statement, domain: node.domain })),
      existing: [...candidates.values()].map((concept) => ({
        id: concept.id,
        name: concept.name,
        statement: concept.statement,
        domain: concept.domain,
      })),
    });
  } catch {
    // The lesson still teaches without the link; the repair script can infer it later.
    return [];
  }

  const byName = new Map(nodes.map((node) => [node.name, node]));
  const allowedExisting = new Set(candidates.keys());
  const edges: DependencyEdge[] = [];
  const seen = new Set<string>();
  for (const proposal of proposals) {
    if (edges.length >= maxEdges) break;
    const from = byName.get(proposal.nodeName);
    if (!from || !allowedExisting.has(proposal.existingId)) continue;
    if (from.id === proposal.existingId) continue;
    const key = `${from.id}->${proposal.existingId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const why = proposal.why.trim();
    if (why === "") continue;
    edges.push({ from: from.id, to: conceptId(proposal.existingId), why });
  }

  if (edges.length > 0) {
    try {
      await addDependencies(edges);
    } catch {
      return [];
    }
  }
  return edges;
}

export const kg: KnowledgeGraph = {
  resolveConcepts,
  addDependencies,
  linkToExisting,
  recordMisconception,
  linkSession,
  learnerContext,
  subgraph,
  fullGraph,
  conceptDetail,
  dependentsOf,
  dependencyClosure,
};
