/**
 * Knowledge graph health. The lever for this run: one command that reports the
 * structural shape of the graph and how much of it a session goal can retrieve.
 * Run before and after each change and diff the JSON.
 *
 *   DATA_DIR=./data-copy node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/kg-health.ts --json
 */
import type { LbugValue } from "lbug";

const { cypher } = await import("@/lib/kg/ladybug");
const { kg } = await import("@/lib/kg/graph");
const { getDb } = await import("@/lib/db/client");
const { sessions } = await import("@/lib/db/schema");

const asJson = process.argv.includes("--json");

const concepts = await cypher<{ id: string; name: string; domain: string; createdAt: LbugValue }>(
  "MATCH (c:Concept) RETURN c.id AS id, c.name AS name, c.domain AS domain, c.createdAt AS createdAt",
);
const edges = await cypher<{ fromId: string; toId: string; why: string }>(
  "MATCH (a:Concept)-[r:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId, r.why AS why",
);

const degree = new Map<string, number>();
for (const edge of edges) {
  degree.set(edge.fromId, (degree.get(edge.fromId) ?? 0) + 1);
  degree.set(edge.toId, (degree.get(edge.toId) ?? 0) + 1);
}

const parent = new Map<string, string>(concepts.map((concept) => [concept.id, concept.id]));
function root(id: string): string {
  let cursor = id;
  while (parent.get(cursor) !== cursor) cursor = parent.get(cursor) ?? cursor;
  return cursor;
}
for (const edge of edges) {
  if (!parent.has(edge.fromId) || !parent.has(edge.toId)) continue;
  parent.set(root(edge.fromId), root(edge.toId));
}
const components = new Map<string, string[]>();
for (const concept of concepts) {
  const key = root(concept.id);
  components.set(key, [...(components.get(key) ?? []), concept.id]);
}

const createdAt = new Map(concepts.map((concept) => [concept.id, Number(concept.createdAt)]));
const HOUR = 60 * 60 * 1000;
const crossSessionEdges = edges.filter((edge) => {
  const from = createdAt.get(edge.fromId);
  const to = createdAt.get(edge.toId);
  return from !== undefined && to !== undefined && Math.abs(from - to) > HOUR;
}).length;

/** A prerequisite cycle has no meaning and breaks the DAG the plan and graph view rely on. */
function countCycles(list: readonly { fromId: string; toId: string }[]): number {
  const prerequisites = new Map<string, string[]>();
  for (const edge of list) {
    prerequisites.set(edge.fromId, [...(prerequisites.get(edge.fromId) ?? []), edge.toId]);
  }
  const found = new Set<string>();
  for (const start of prerequisites.keys()) {
    const stack: { node: string; path: string[] }[] = [{ node: start, path: [] }];
    while (stack.length > 0) {
      const { node, path } = stack.pop()!;
      const at = path.indexOf(node);
      if (at !== -1) {
        found.add([...path.slice(at)].sort().join(">"));
        continue;
      }
      if (path.length > 8) continue;
      for (const next of prerequisites.get(node) ?? []) stack.push({ node: next, path: [...path, node] });
    }
  }
  return found.size;
}

const storedGoals = getDb()
  .select()
  .from(sessions)
  .all()
  .map((session) => session.goal);

const probes = [
  ...new Set([
    ...storedGoals,
    "I want an intuitive introduction to eigenvalues",
    "How do eigenvectors relate to what I learned about synapses?",
    "Teach me: Eigenvector",
  ]),
];

const retrieval = [];
for (const goal of probes) {
  const context = await kg.learnerContext(goal);
  retrieval.push({
    goal,
    concepts: context.related.length,
    edges: context.edges.length,
    misconceptions: context.misconceptions.length,
    domains: [...new Set(context.related.map((node) => node.domain))].sort(),
    top: context.related.slice(0, 4).map((node) => node.name),
  });
}

const report = {
  structure: {
    concepts: concepts.length,
    edges: edges.length,
    components: components.size,
    largestComponent: Math.max(0, ...[...components.values()].map((group) => group.length)),
    isolated: concepts.filter((concept) => (degree.get(concept.id) ?? 0) === 0).length,
    crossSessionEdges,
    emptyEdgeReasons: edges.filter((edge) => !edge.why || edge.why.trim() === "").length,
    cycles: countCycles(edges),
  },
  retrieval: {
    probes: retrieval.length,
    resolved: retrieval.filter((entry) => entry.concepts > 0).length,
    totalConceptsRetrieved: retrieval.reduce((sum, entry) => sum + entry.concepts, 0),
    results: retrieval,
  },
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const s = report.structure;
  console.log(
    `concepts ${s.concepts}  edges ${s.edges}  components ${s.components}  isolated ${s.isolated}  crossSessionEdges ${s.crossSessionEdges}  emptyWhy ${s.emptyEdgeReasons}  cycles ${s.cycles}`,
  );
  console.log(`retrieval: ${report.retrieval.resolved}/${report.retrieval.probes} goals resolve to at least one concept`);
  for (const entry of retrieval) {
    console.log(`  ${String(entry.concepts).padStart(2)} concepts  ${entry.goal.slice(0, 58)}`);
  }
}
process.exit(0);
