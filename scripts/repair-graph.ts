/**
 * One-time repair of the existing graph, in place. Merges concepts that say the same
 * thing, rewrites every reference to the removed ids, normalizes names, and infers the
 * cross-session edges the old code never wrote.
 *
 * Dry run by default prints the whole plan and changes nothing.
 *
 *   DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/repair-graph.ts
 *   DATA_DIR=./data node --experimental-strip-types --import ./scripts/register-alias.mjs scripts/repair-graph.ts --apply
 */
import type { LbugValue } from "lbug";
import type { RepairConcept } from "@/lib/kg/repair";

const apply = process.argv.includes("--apply");
const skipLinks = process.argv.includes("--no-links");
const skipAdjudication = process.argv.includes("--no-adjudicate");
const backfill = process.argv.includes("--backfill-schedule");

const { cypher } = await import("@/lib/kg/ladybug");
const { kg } = await import("@/lib/kg/graph");
const { planMerges, planRenames, remapEdges, remapOf } = await import("@/lib/kg/repair");
const { getDb } = await import("@/lib/db/client");
const schema = await import("@/lib/db/schema");
const { conceptState, quizAttempts, quizzes, sessionConcepts, sessions, srsCards } = schema;
const { eq } = await import("drizzle-orm");

type Row = { id: string; name: string; statement: string; domain: string; aliases: LbugValue; createdAt: LbugValue };

const rows = await cypher<Row>(
  "MATCH (c:Concept) RETURN c.id AS id, c.name AS name, c.statement AS statement, c.domain AS domain, c.aliases AS aliases, c.createdAt AS createdAt",
);
const edgeRows = await cypher<{ fromId: string; toId: string; why: string }>(
  "MATCH (a:Concept)-[r:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId, r.why AS why",
);

const concepts: RepairConcept[] = rows.map((row) => ({
  id: row.id,
  name: row.name,
  statement: row.statement,
  domain: row.domain,
  aliases: Array.isArray(row.aliases) ? row.aliases.filter((item): item is string => typeof item === "string") : [],
  createdAt: Number(row.createdAt),
}));

const evidence = new Map(
  getDb()
    .select()
    .from(conceptState)
    .all()
    .map((row) => [
      row.conceptId,
      { mastery: row.mastery, evidenceCount: row.evidenceCount, lastEvidenceAt: row.lastEvidenceAt },
    ]),
);

const groups = await planMerges(concepts, evidence, {
  adjudicate: skipAdjudication
    ? async () => false
    : async (left, right) => {
        try {
          const { generateText, Output } = await import("ai");
          const { z } = await import("zod");
          const { modelFor } = await import("@/lib/ai/openrouter");
          const { output } = await generateText({
            model: modelFor("canonicalizer"),
            maxOutputTokens: 500,
            output: Output.object({
              schema: z.object({ same: z.boolean() }),
              name: "same_concept",
            }),
            system:
              "You decide whether two stored concepts are the same idea under different names. Answer true only when a learner would be wrong to hold them as two separate pieces of knowledge. A broader theory and one of its instances are not the same concept. Answer with the structured output only.",
            prompt: JSON.stringify({ left, right }),
          });
          const same = output?.same ?? false;
          console.log(`  ask model: "${left.name}" vs "${right.name}" -> ${same}`);
          return same;
        } catch (error) {
          console.log(`  ask model: "${left.name}" vs "${right.name}" -> no answer, kept separate`);
          void error;
          return false;
        }
      },
});
const remap = remapOf(groups);
const renames = planRenames(concepts, remap);
const edges = remapEdges(
  edgeRows.map((row) => ({ from: row.fromId, to: row.toId, why: row.why })),
  remap,
);

console.log(`${apply ? "APPLYING" : "DRY RUN"} on ${concepts.length} concepts, ${edgeRows.length} edges`);
console.log(`\nMERGE GROUPS (${groups.length})`);
for (const group of groups) {
  console.log(`  keep ${group.keeper.name} [${group.reason}] mastery ${group.mastery.toFixed(2)} evidence ${group.evidenceCount}`);
  for (const child of group.absorbed) console.log(`    absorb ${child.name}`);
  if (group.aliases.length > 0) console.log(`    aliases ${group.aliases.join(" | ")}`);
}

console.log(`\nRENAMES (${renames.length})`);
for (const rename of renames) console.log(`  ${rename.from}  ->  ${rename.to}`);

const before = edgeRows.length;
const after = edges.length;
const emptyWhy = edges.filter((edge) => edge.why.trim() === "").length;
console.log(
  `\nEDGES ${before} -> ${after} (${before - after} self-loops, duplicates, or cycles removed), ${emptyWhy} still have no reason`,
);

if (!apply) {
  console.log("\nDry run. Re-run with --apply to write these changes.");
  process.exit(0);
}

for (const group of groups) {
  await cypher(
    "MATCH (c:Concept {id: $id}) SET c.aliases = $aliases, c.name = $name, c.nameLower = $nameLower",
    {
      id: group.keeper.id,
      aliases: group.aliases,
      name: group.keeper.name,
      nameLower: group.keeper.name.toLowerCase(),
    },
  );

  for (const child of group.absorbed) {
    await cypher(
      "MATCH (m:Misconception)-[:ABOUT]->(child:Concept {id: $childId}), (keeper:Concept {id: $keeperId}) MERGE (m)-[:ABOUT]->(keeper)",
      { childId: child.id, keeperId: group.keeper.id },
    );
    await cypher("MATCH (c:Concept {id: $id}) DETACH DELETE c", { id: child.id });

    const childState = getDb().select().from(conceptState).where(eq(conceptState.conceptId, child.id)).get();
    const keeperState = getDb().select().from(conceptState).where(eq(conceptState.conceptId, group.keeper.id)).get();
    const mastery = Math.max(keeperState?.mastery ?? 0, childState?.mastery ?? 0);
    getDb()
      .insert(conceptState)
      .values({
        conceptId: group.keeper.id,
        mastery,
        evidenceCount: group.evidenceCount,
        lastEvidenceAt: group.lastEvidenceAt,
      })
      .onConflictDoUpdate({
        target: conceptState.conceptId,
        set: { mastery, evidenceCount: group.evidenceCount, lastEvidenceAt: group.lastEvidenceAt },
      })
      .run();
    getDb().delete(conceptState).where(eq(conceptState.conceptId, child.id)).run();

    const childCard = getDb().select().from(srsCards).where(eq(srsCards.conceptId, child.id)).get();
    if (childCard) {
      const keeperCard = getDb().select().from(srsCards).where(eq(srsCards.conceptId, group.keeper.id)).get();
      const childReps = Number(childCard.card.reps ?? 0);
      const keeperReps = keeperCard ? Number(keeperCard.card.reps ?? 0) : -1;
      if (!keeperCard || (keeperReps === 0 && childReps > 0)) {
        getDb()
          .insert(srsCards)
          .values({ conceptId: group.keeper.id, card: childCard.card, due: childCard.due })
          .onConflictDoUpdate({
            target: srsCards.conceptId,
            set: { card: childCard.card, due: childCard.due },
          })
          .run();
      }
      getDb().delete(srsCards).where(eq(srsCards.conceptId, child.id)).run();
    }
  }
}

for (const rename of renames) {
  // Read the current aliases from the graph, not from the pre-merge snapshot: the merge
  // pass above has already written the absorbed names there, and rebuilding the list from
  // the snapshot would silently drop them and make those concepts unreachable.
  const current = await cypher<{ aliases: LbugValue }>(
    "MATCH (c:Concept {id: $id}) RETURN c.aliases AS aliases",
    { id: rename.id },
  );
  const raw = current[0]?.aliases;
  const aliases = new Set(
    (Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : []).map((alias) =>
      alias.trim(),
    ).filter((alias) => alias !== ""),
  );
  aliases.add(rename.from);
  await cypher(
    "MATCH (c:Concept {id: $id}) SET c.name = $name, c.nameLower = $nameLower, c.aliases = $aliases",
    { id: rename.id, name: rename.to, nameLower: rename.to.toLowerCase(), aliases: [...aliases] },
  );
}

const desiredEdges = new Set(edges.map((edge) => `${edge.from}->${edge.to}`));
const remainingEdges = await cypher<{ fromId: string; toId: string }>(
  "MATCH (a:Concept)-[:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId",
);
for (const existing of remainingEdges) {
  if (desiredEdges.has(`${existing.fromId}->${existing.toId}`)) continue;
  await cypher("MATCH (a:Concept {id: $from})-[r:DEPENDS_ON]->(b:Concept {id: $to}) DELETE r", {
    from: existing.fromId,
    to: existing.toId,
  });
}
for (const edge of edges) {
  await cypher(
    "MATCH (a:Concept {id: $from}), (b:Concept {id: $to}) MERGE (a)-[r:DEPENDS_ON]->(b) SET r.why = $why",
    { from: edge.from, to: edge.to, why: edge.why },
  );
}

for (const row of getDb().select().from(sessionConcepts).all()) {
  const keeper = remap.get(row.conceptId);
  if (!keeper || keeper === row.conceptId) continue;
  getDb()
    .insert(sessionConcepts)
    .values({ sessionId: row.sessionId, conceptId: keeper, role: row.role })
    .onConflictDoNothing()
    .run();
  getDb()
    .delete(sessionConcepts)
    .where(eq(sessionConcepts.conceptId, row.conceptId))
    .run();
}

const rewriteList = (ids: string[]): string[] => [...new Set(ids.map((id) => remap.get(id) ?? id))];
for (const quiz of getDb().select().from(quizzes).all()) {
  const next = rewriteList(quiz.conceptIds);
  if (next.join() !== quiz.conceptIds.join()) {
    getDb().update(quizzes).set({ conceptIds: next }).where(eq(quizzes.id, quiz.id)).run();
  }
}
for (const attempt of getDb().select().from(quizAttempts).all()) {
  const next = rewriteList(attempt.conceptIds);
  if (next.join() !== attempt.conceptIds.join()) {
    getDb().update(quizAttempts).set({ conceptIds: next }).where(eq(quizAttempts.id, attempt.id)).run();
  }
}
for (const session of getDb().select().from(sessions).all()) {
  if (!session.plan) continue;
  const plan = session.plan;
  const nodes = plan.nodes.map((node) => ({ ...node, conceptId: (remap.get(node.conceptId) ?? node.conceptId) as never }));
  getDb().update(sessions).set({ plan: { ...plan, nodes } }).where(eq(sessions.id, session.id)).run();
}

if (!skipLinks) {
  for (const session of getDb().select().from(sessions).all()) {
    if (!session.plan) continue;
    const taught = session.plan.nodes.map((node) => {
      const known = concepts.find((concept) => concept.id === (remap.get(node.conceptId) ?? node.conceptId));
      return {
        id: (remap.get(node.conceptId) ?? node.conceptId) as never,
        name: known?.name ?? node.label,
        statement: known?.statement || node.statement,
        kind: node.kind,
        domain: known?.domain ?? "general",
        aliases: known?.aliases ?? [],
        createdAt: known?.createdAt ?? session.createdAt,
      };
    });
    const linked = await kg.linkToExisting(taught);
    if (linked.length > 0) console.log(`  linked ${linked.length} edges for "${session.goal.slice(0, 40)}"`);
  }
}

const final = await cypher<{ n: LbugValue }>("MATCH (c:Concept) RETURN count(c) AS n");
const finalEdges = await cypher<{ n: LbugValue }>("MATCH ()-[r:DEPENDS_ON]->() RETURN count(r) AS n");
console.log(`\ndone. concepts ${Number(final[0]?.n ?? 0)}, edges ${Number(finalEdges[0]?.n ?? 0)}`);

if (backfill) {
  const { backfillCards } = await import("@/lib/srs/srs");
  const created = backfillCards();
  console.log(`scheduled ${created} concepts that had evidence but no review card`);
}
process.exit(0);
