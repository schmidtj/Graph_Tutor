import { describe, expect, it } from "vitest";
import {
  hasLongerSchedule,
  planMerges,
  planRenames,
  remapEdges,
  remapOf,
  type RepairConcept,
  type RepairEdge,
  type RepairEvidence,
} from "@/lib/kg/repair";

function concept(
  id: string,
  name: string,
  statement: string,
  createdAt = 0,
  aliases: string[] = [],
): RepairConcept {
  return { id, name, statement, domain: "math", aliases, createdAt };
}

function evidence(entries: Record<string, RepairEvidence>): Map<string, RepairEvidence> {
  return new Map(Object.entries(entries));
}

describe("statement fingerprint merges", () => {
  it("merges two concepts holding the same statement, keeping the one with more evidence", async () => {
    const groups = await planMerges(
      [
        concept("a", "DNA Only Encodes Proteins and RNAs", "ALL direct genetic instruction is done through proteins."),
        concept("b", "protein_only_genome", "all direct genetic instruction is done through proteins"),
      ],
      evidence({
        a: { mastery: 0, evidenceCount: 0, lastEvidenceAt: null },
        b: { mastery: 0.67, evidenceCount: 1, lastEvidenceAt: 5 },
      }),
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]?.keeper.id).toBe("b");
    expect(groups[0]?.absorbed.map((entry) => entry.id)).toEqual(["a"]);
    expect(groups[0]?.mastery).toBe(0.67);
  });

  it("sums evidence and unions aliases across the group", async () => {
    const groups = await planMerges(
      [
        concept("a", "Synapse parts", "A junction where neurons communicate.", 1, ["synapse components"]),
        concept("b", "synapse_structure_and_function", "A junction where neurons communicate.", 2, ["junction"]),
      ],
      evidence({
        a: { mastery: 0.5, evidenceCount: 2, lastEvidenceAt: 10 },
        b: { mastery: 0.2, evidenceCount: 3, lastEvidenceAt: 20 },
      }),
    );
    expect(groups[0]?.evidenceCount).toBe(5);
    expect(groups[0]?.lastEvidenceAt).toBe(20);
    expect(groups[0]?.keeper.id).toBe("b");
    expect(groups[0]?.aliases).toContain("Synapse parts");
    expect(groups[0]?.aliases).toContain("junction");
    expect(groups[0]?.aliases).toContain("synapse components");
  });

  it("needs no adjudicator to merge identical statements", async () => {
    const groups = await planMerges(
      [
        concept("a", "One", "The very same sentence about synapses here."),
        concept("b", "Two", "The very same sentence about synapses here."),
      ],
      evidence({}),
    );
    expect(groups).toHaveLength(1);
  });

  it("leaves distinct statements alone", async () => {
    const groups = await planMerges(
      [concept("a", "Gradient", "Steepest increase direction."), concept("b", "Divergence", "Flux per unit volume.")],
      evidence({}),
    );
    expect(groups).toEqual([]);
  });
});

describe("model adjudication", () => {
  it("merges a near-duplicate only when the adjudicator agrees", async () => {
    const candidates = [
      concept("a", "Growth cone guidance", "Axon tips navigate to targets using attractive and repulsive cues."),
      concept("b", "Axon pathfinding", "Axon tips navigate to targets by reading attractive and repulsive cues."),
    ];
    const merged = await planMerges(candidates, evidence({}), { adjudicate: async () => true });
    expect(merged).toHaveLength(1);

    const kept = await planMerges(candidates, evidence({}), { adjudicate: async () => false });
    expect(kept).toEqual([]);
  });

  it("never merges on names alone when a statement is missing", async () => {
    let asked = 0;
    const groups = await planMerges(
      [concept("a", "Synaptic pruning", ""), concept("b", "Overproduce, then prune", "")],
      evidence({}),
      {
        adjudicate: async () => {
          asked += 1;
          return true;
        },
      },
    );
    expect(asked).toBe(0);
    expect(groups).toEqual([]);
  });

  it("never asks about a pair that shares almost nothing", async () => {
    let asked = 0;
    await planMerges(
      [
        concept("a", "Prime number", "An integer with exactly two divisors."),
        concept("b", "Synaptic pruning", "Removing unused synapses during development."),
      ],
      evidence({}),
      {
        adjudicate: async () => {
          asked += 1;
          return true;
        },
      },
    );
    expect(asked).toBe(0);
  });

  it("puts a concept in at most one group", async () => {
    const groups = await planMerges(
      [
        concept("a", "Alpha neuron wiring rules", "Wiring obeys protein rules encoded in the genome here."),
        concept("b", "Beta neuron wiring rules", "Wiring obeys protein rules encoded in the genome here."),
        concept("c", "Gamma neuron wiring rules", "Wiring obeys protein rules encoded in the genome here."),
        concept("d", "Delta near duplicate", "Wiring obeys protein rules encoded in the genome here too."),
      ],
      evidence({}),
      { adjudicate: async () => true },
    );
    const seen = new Set<string>();
    for (const group of groups) {
      for (const member of [group.keeper, ...group.absorbed]) {
        expect(seen.has(member.id)).toBe(false);
        seen.add(member.id);
      }
    }
  });
});

describe("remapEdges", () => {
  it("rewrites both endpoints and drops the self-loop a merge creates", () => {
    const remap = new Map([
      ["old", "new"],
    ]);
    const edges: RepairEdge[] = [
      { from: "x", to: "old", why: "x needs old" },
      { from: "old", to: "y", why: "old needs y" },
      { from: "old", to: "new", why: "collapses to a self-loop" },
    ];
    expect(remapEdges(edges, remap)).toEqual([
      { from: "x", to: "new", why: "x needs old" },
      { from: "new", to: "y", why: "old needs y" },
    ]);
  });

  it("dedupes parallel edges and keeps a non-empty reason", () => {
    const remap = new Map([
      ["a", "k"],
      ["b", "k"],
    ]);
    const edges: RepairEdge[] = [
      { from: "k", to: "z", why: "" },
      { from: "a", to: "z", why: "the real reason" },
    ];
    expect(remapEdges(edges, remap)).toEqual([{ from: "k", to: "z", why: "the real reason" }]);
  });

  it("produces the same result when applied twice", () => {
    const remap = new Map([
      ["a", "k"],
    ]);
    const edges: RepairEdge[] = [{ from: "a", to: "z", why: "why" }];
    const once = remapEdges(edges, remap);
    expect(remapEdges(once, remap)).toEqual(once);
  });

  it("drops edges that would introduce a prerequisite cycle after merging a chain regardless of input order", () => {
    const remap = new Map([["a", "c"]]);
    const edges: RepairEdge[] = [
      { from: "a", to: "b", why: "a needs b" },
      { from: "b", to: "c", why: "b needs c" },
    ];
    const remapped = remapEdges(edges, remap);
    expect(remapped).toEqual([{ from: "b", to: "c", why: "b needs c" }]);
    expect(remapEdges([...edges].reverse(), remap)).toEqual(remapped);
    expect(remapEdges(remapped, remap)).toEqual(remapped);

    const longerRemap = new Map([["a", "d"]]);
    const longerEdges: RepairEdge[] = [
      { from: "a", to: "b", why: "a->b" },
      { from: "b", to: "c", why: "b->c" },
      { from: "c", to: "d", why: "c->d" },
    ];
    const expectedLonger = [
      { from: "b", to: "c", why: "b->c" },
      { from: "c", to: "d", why: "c->d" },
    ];
    expect(remapEdges(longerEdges, longerRemap)).toEqual(expectedLonger);
    expect(remapEdges([...longerEdges].reverse(), longerRemap)).toEqual([...expectedLonger].reverse());

    const rewrittenCycleRemap = new Map([
      ["a1", "x"],
      ["b1", "y"],
    ]);
    const rewrittenCycle: RepairEdge[] = [
      { from: "b1", to: "x", why: "y->x" },
      { from: "a1", to: "y", why: "x->y" },
    ];
    expect(remapEdges(rewrittenCycle, rewrittenCycleRemap)).toEqual([{ from: "x", to: "y", why: "x->y" }]);
    expect(remapEdges([...rewrittenCycle].reverse(), rewrittenCycleRemap)).toEqual([
      { from: "x", to: "y", why: "x->y" },
    ]);
  });
});

describe("hasLongerSchedule", () => {
  it("prefers the card with more reps, breaking ties by higher stability", () => {
    const empty = { card: { reps: 0, stability: 0 }, due: 100 };
    const oneRep = { card: { reps: 1, stability: 2 }, due: 200 };
    const fiveReps = { card: { reps: 5, stability: 15 }, due: 500 };
    const fiveRepsHigherStability = { card: { reps: 5, stability: 30 }, due: 600 };

    expect(hasLongerSchedule(empty, undefined)).toBe(true);
    expect(hasLongerSchedule(oneRep, empty)).toBe(true);
    expect(hasLongerSchedule(fiveReps, oneRep)).toBe(true);
    expect(hasLongerSchedule(oneRep, fiveReps)).toBe(false);
    expect(hasLongerSchedule(fiveRepsHigherStability, fiveReps)).toBe(true);
    expect(hasLongerSchedule(fiveReps, fiveRepsHigherStability)).toBe(false);
  });
});

describe("planRenames", () => {
  it("renames slug and question names but leaves the absorbed ids alone", async () => {
    const concepts = [
      concept("keep", "synapse_structure_and_function", "A junction."),
      concept("gone", "protein_is_needed", "Proteins are needed."),
      concept("fine", "Already Readable", "Is fine."),
    ];
    const remap = new Map([["gone", "keep"]]);
    expect(planRenames(concepts, remap)).toEqual([
      { id: "keep", from: "synapse_structure_and_function", to: "Synapse Structure And Function" },
    ]);
  });
});

describe("remapOf", () => {
  it("maps every absorbed id to its keeper", async () => {
    const groups = await planMerges(
      [
        concept("a", "Same statement one", "Identical text about the same idea here."),
        concept("b", "Same statement two", "Identical text about the same idea here."),
        concept("c", "Same statement three", "Identical text about the same idea here."),
      ],
      evidence({}),
    );
    const remap = remapOf(groups);
    expect(remap.size).toBe(2);
    expect(new Set(remap.values()).size).toBe(1);
  });
});
