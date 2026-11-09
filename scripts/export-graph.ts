/**
 * Writes the whole knowledge graph to JSON so a repair can be replayed onto a fresh
 * database. The live graph lives under data/, which is gitignored, so a backup there
 * does not survive a clone. This export is small, reviewable, and safe to commit.
 *
 *   DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/export-graph.ts
 */
import fs from "node:fs";
import path from "node:path";
import type { LbugValue } from "lbug";

const { cypher } = await import("@/lib/kg/ladybug");

const concepts = await cypher<{ id: string; name: string; statement: string; kind: string; domain: string; aliases: LbugValue; createdAt: LbugValue }>(
  "MATCH (c:Concept) RETURN c.id AS id, c.name AS name, c.statement AS statement, c.kind AS kind, c.domain AS domain, c.aliases AS aliases, c.createdAt AS createdAt",
);
const edges = await cypher<{ fromId: string; toId: string; why: string }>(
  "MATCH (a:Concept)-[r:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId, r.why AS why",
);
const misconceptions = await cypher<{ id: string; description: string; conceptId: string }>(
  "MATCH (m:Misconception)-[:ABOUT]->(c:Concept) RETURN m.id AS id, m.description AS description, c.id AS conceptId",
);

const snapshot = {
  exportedAt: new Date().toISOString(),
  concepts: concepts.map((row) => ({
    id: row.id,
    name: row.name,
    statement: row.statement,
    kind: row.kind,
    domain: row.domain,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    createdAt: Number(row.createdAt),
  })),
  edges: edges.map((row) => ({ from: row.fromId, to: row.toId, why: row.why })),
  misconceptions,
};

const out = path.resolve("graph-snapshots");
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, `graph-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
fs.writeFileSync(file, JSON.stringify(snapshot, null, 2));
console.log(`wrote ${snapshot.concepts.length} concepts, ${snapshot.edges.length} edges to ${file}`);
process.exit(0);
