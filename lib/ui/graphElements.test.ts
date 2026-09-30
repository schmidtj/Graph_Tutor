import { describe, expect, it } from "vitest";
import type { ConceptId, GraphNode, GraphView } from "@/lib/domain";
import { countByStatus, filterGraph, knowledgeElements, nodeSize, planElements } from "@/lib/ui/graphElements";

function node(id: string, name: string, status: GraphNode["status"], domain = "math", aliases: string[] = []): GraphNode {
  return {
    id: id as ConceptId,
    name,
    statement: "",
    kind: "definition",
    domain,
    aliases,
    createdAt: 0,
    state: { conceptId: id as ConceptId, mastery: 0, evidenceCount: 0, lastEvidenceAt: null, retrievability: null },
    status,
  };
}

const view: GraphView = {
  nodes: [node("a", "Sets", "solid"), node("b", "Functions", "learning", "math", ["maps"]), node("c", "Cells", "decayed", "biology")],
  edges: [
    { from: "b" as ConceptId, to: "a" as ConceptId, why: "a function is a set of pairs" },
    { from: "b" as ConceptId, to: "missing" as ConceptId, why: "dangling" },
  ],
};

describe("knowledgeElements", () => {
  it("colors nodes by status and points edges from prerequisite to dependent, dropping dangling edges", () => {
    expect(knowledgeElements(view)).toEqual([
      { group: "nodes", data: { id: "a", label: "Sets", tone: "solid", w: 54, h: 36 } },
      { group: "nodes", data: { id: "b", label: "Functions", tone: "learning", w: 87, h: 36 } },
      { group: "nodes", data: { id: "c", label: "Cells", tone: "decayed", w: 61, h: 36 } },
      { group: "edges", data: { id: "a->b", source: "a", target: "b" } },
    ]);
  });
});

describe("nodeSize", () => {
  it("wraps long labels onto more lines at a capped width", () => {
    expect(nodeSize("The fundamental theorem of calculus, part two")).toEqual({ w: 178, h: 36 + 16 });
  });
});

describe("planElements", () => {
  it("marks the goal, prefixes finished steps with a check, and tones by step status", () => {
    const els = planElements({
      goalKey: "goal",
      nodes: [
        { key: "base", label: "Limits", statement: "", kind: "definition", conceptId: "c1" as ConceptId, status: "done" },
        { key: "goal", label: "Derivative", statement: "", kind: "derived", conceptId: "c2" as ConceptId, status: "current" },
      ],
      edges: [{ from: "goal", to: "base" }],
    });
    expect(els.map((e) => e.data)).toEqual([
      { id: "base", label: "✓ Limits", tone: "plan_done", goal: false, w: 81, h: 36 },
      { id: "goal", label: "Derivative", tone: "plan_current", goal: true, w: 94, h: 36 },
      { id: "base->goal", source: "base", target: "goal" },
    ]);
  });
});

describe("filterGraph", () => {
  it("filters by domain, status and name or alias, keeping only edges between survivors", () => {
    expect(filterGraph(view, { query: "", domain: "math", statuses: [] }).nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(filterGraph(view, { query: "MAPS", domain: null, statuses: [] }).nodes.map((n) => n.id)).toEqual(["b"]);
    const solidOnly = filterGraph(view, { query: "", domain: null, statuses: ["solid", "decayed"] });
    expect(solidOnly.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(solidOnly.edges).toEqual([]);
    expect(filterGraph(view, { query: "", domain: null, statuses: ["solid", "learning"] }).edges).toEqual([view.edges[0]]);
  });
});

describe("countByStatus", () => {
  it("tallies every status", () => {
    expect(countByStatus(view)).toEqual({ unknown: 0, frontier: 0, learning: 1, solid: 1, decayed: 1 });
  });
});
