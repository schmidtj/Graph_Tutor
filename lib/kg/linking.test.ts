import { beforeEach, describe, expect, it } from "vitest";
import { cypher } from "@/lib/kg/ladybug";
import type { ConceptId, ConceptInput } from "@/lib/domain";
import {
  kg,
  setCanonicalizer,
  setLinker,
  setReranker,
  type CanonicalizerItem,
  type LinkerItem,
} from "@/lib/kg/graph";

function input(name: string, statement: string, domain = "neuroscience"): ConceptInput {
  return { name, statement, kind: "definition", domain };
}

/**
 * A linker stand-in that behaves like a competent model: it proposes a link only when
 * the new concept's statement names the existing concept's subject.
 */
function linkingOn(keyword: string) {
  setLinker(async (item: LinkerItem) => {
    const links = [];
    for (const node of item.nodes) {
      if (!node.name.toLowerCase().includes(keyword)) continue;
      for (const existing of item.existing) {
        if (!existing.name.toLowerCase().includes("synapse")) continue;
        links.push({
          nodeName: node.name,
          existingId: existing.id,
          why: `${node.name} needs ${existing.name} because it describes what happens at that junction`,
        });
      }
    }
    return links;
  });
}

beforeEach(() => {
  setCanonicalizer(async (items: CanonicalizerItem[]) =>
    items.map((item) => ({ index: item.index, existingId: null })),
  );
  setReranker(async () => ({ ids: [] }));
  setLinker(async () => []);
});

async function components(): Promise<Map<string, string[]>> {
  const concepts = await cypher<{ id: string; name: string }>("MATCH (c:Concept) RETURN c.id AS id, c.name AS name");
  const edges = await cypher<{ fromId: string; toId: string }>(
    "MATCH (a:Concept)-[:DEPENDS_ON]->(b:Concept) RETURN a.id AS fromId, b.id AS toId",
  );
  const parent = new Map(concepts.map((concept) => [concept.id, concept.id]));
  const root = (id: string): string => {
    let cursor = id;
    while (parent.get(cursor) !== cursor) cursor = parent.get(cursor) ?? cursor;
    return cursor;
  };
  for (const edge of edges) parent.set(root(edge.fromId), root(edge.toId));
  const groups = new Map<string, string[]>();
  for (const concept of concepts) {
    const key = root(concept.id);
    groups.set(key, [...(groups.get(key) ?? []), concept.name]);
  }
  return groups;
}

describe("cross-session linking", () => {
  it("joins two lessons into one connected component", async () => {
    const sessionOne = await kg.resolveConcepts([
      input("Chemical synapse signal flow", "Vesicles release transmitter onto postsynaptic receptors."),
      input("Synapse components", "Presynaptic active zones face a postsynaptic density."),
    ]);
    await kg.addDependencies([{ from: sessionOne[0]!.id, to: sessionOne[1]!.id, why: "flow needs the parts" }]);

    const sessionTwo = await kg.resolveConcepts([
      input("Activity-dependent synapse refinement", "Which synapses survive depends on correlated firing."),
      input("Molecular handshake at the junction", "Adhesion proteins align the two sides of the synapse."),
    ]);

    linkingOn("synapse");
    const linked = await kg.linkToExisting(sessionTwo);
    expect(linked.length).toBeGreaterThan(0);

    const groups = await components();
    const withBoth = [...groups.values()].filter(
      (names) =>
        names.includes("Chemical synapse signal flow") &&
        names.some((name) => name.startsWith("Activity-dependent")),
    );
    expect(withBoth).toHaveLength(1);
  });

  it("returns no edges when the linker proposes nothing", async () => {
    const existing = await kg.resolveConcepts([input("Existing anchor", "Some earlier concept.")]);
    const future = await kg.resolveConcepts([input("Later concept", "A concept taught afterwards.")]);
    expect(existing.length).toBe(1);
    setLinker(async () => []);
    expect(await kg.linkToExisting(future)).toEqual([]);
  });

  it("never throws when the linker fails", async () => {
    const nodes = await kg.resolveConcepts([input("Resilient concept", "Taught despite a broken model.")]);
    setLinker(async () => {
      throw new Error("model unavailable");
    });
    await expect(kg.linkToExisting(nodes)).resolves.toEqual([]);
  });

  it("ignores a link that points at an id outside the candidate set", async () => {
    await kg.resolveConcepts([input("Prior anchor", "An earlier concept about attention.")]);
    const nodes = await kg.resolveConcepts([input("Newcomer concept", "A freshly taught idea.")]);
    setLinker(async (item: LinkerItem) => [
      { nodeName: item.nodes[0]!.name, existingId: "invented-id", why: "fabricated" },
    ]);
    expect(await kg.linkToExisting(nodes)).toEqual([]);
  });

  it("ignores self-links and empty reasons", async () => {
    const nodes = await kg.resolveConcepts([input("Anchor concept again", "Another idea.")]);
    const anchorId = nodes[0]!.id;
    setLinker(async (item: LinkerItem) => [
      { nodeName: item.nodes[0]!.name, existingId: anchorId, why: "self" },
      { nodeName: item.nodes[0]!.name, existingId: item.existing[0]?.id ?? "missing", why: "   " },
    ]);
    const edges = await kg.linkToExisting(nodes);
    expect(edges).toEqual([]);
  });
});

describe("dependencyClosure", () => {
  it("refuses an edge that would close a prerequisite cycle", async () => {
    const [a, b, c] = await kg.resolveConcepts([
      input("Cycle alpha", "First."),
      input("Cycle beta", "Second."),
      input("Cycle gamma", "Third."),
    ]);
    if (!a || !b || !c) throw new Error("concepts missing");
    await kg.addDependencies([
      { from: b.id, to: a.id, why: "b needs a" },
      { from: c.id, to: b.id, why: "c needs b" },
    ]);
    // c already depends on a through b, so a must not depend on c.
    await kg.addDependencies([{ from: a.id, to: c.id, why: "would close a loop" }]);

    const detail = await kg.conceptDetail(a.id);
    expect(detail?.dependsOn.map((concept) => concept.id)).not.toContain(c.id);
  });

  it("still allows a diamond, where two paths share a prerequisite", async () => {
    const [base, left, right, top] = await kg.resolveConcepts([
      input("Diamond base", "Base."),
      input("Diamond left", "Left."),
      input("Diamond right", "Right."),
      input("Diamond top", "Top."),
    ]);
    if (!base || !left || !right || !top) throw new Error("concepts missing");
    await kg.addDependencies([
      { from: left.id, to: base.id, why: "left needs base" },
      { from: right.id, to: base.id, why: "right needs base" },
      { from: top.id, to: left.id, why: "top needs left" },
      { from: top.id, to: right.id, why: "top needs right" },
    ]);
    const detail = await kg.conceptDetail(top.id);
    expect(detail?.dependsOn).toHaveLength(2);
  });

  it("reports dependents with the closest distance", async () => {
    const [goal, middle, base] = await kg.resolveConcepts([
      input("Closure goal", "The top of the chain."),
      input("Closure middle", "The middle of the chain."),
      input("Closure base", "The bottom of the chain."),
    ]);
    if (!goal || !middle || !base) throw new Error("concepts missing");
    await kg.addDependencies([
      { from: goal.id, to: middle.id, why: "goal needs middle" },
      { from: middle.id, to: base.id, why: "middle needs base" },
    ]);

    const closure = await kg.dependencyClosure(base.id, 2);
    expect(closure.get(middle.id as ConceptId)).toBe(1);
    expect(closure.get(goal.id as ConceptId)).toBe(2);
    expect(closure.has(base.id as ConceptId)).toBe(false);
  });

  it("stops at the hop limit", async () => {
    const [goal, middle, base] = await kg.resolveConcepts([
      input("Hop goal", "Top."),
      input("Hop middle", "Middle."),
      input("Hop base", "Bottom."),
    ]);
    if (!goal || !middle || !base) throw new Error("concepts missing");
    await kg.addDependencies([
      { from: goal.id, to: middle.id, why: "a" },
      { from: middle.id, to: base.id, why: "b" },
    ]);
    expect((await kg.dependencyClosure(base.id, 1)).has(goal.id as ConceptId)).toBe(false);
    expect(await kg.dependencyClosure(base.id, 0)).toEqual(new Map());
  });
});
