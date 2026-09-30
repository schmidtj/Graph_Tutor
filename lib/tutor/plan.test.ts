import { describe, expect, it, vi } from "vitest";
import type { ConceptId, LessonPlan } from "@/lib/domain";

vi.mock("@/lib/kg/graph", () => ({ kg: {} }));
vi.mock("@/lib/tutor/store", () => ({}));

const { markNode, planIssues } = await import("@/lib/tutor/plan");

const plan: LessonPlan = {
  approach: "a",
  goalKey: "c",
  approved: true,
  edges: [{ from: "b", to: "a" }],
  nodes: ["a", "b", "c"].map((key) => ({
    key,
    label: key.toUpperCase(),
    statement: "",
    kind: "derived" as const,
    conceptId: `id-${key}` as ConceptId,
    status: "pending" as const,
  })),
};

describe("markNode", () => {
  it("keeps a single current node and leaves done nodes done", () => {
    const afterA = markNode(markNode(plan, "a", "current"), "a", "done");
    const afterB = markNode(markNode(afterA, "b", "current"), "c", "current");
    expect(afterB.nodes.map((n) => [n.key, n.status])).toEqual([
      ["a", "done"],
      ["b", "pending"],
      ["c", "current"],
    ]);
  });

  it("throws with the valid keys when the key is unknown", () => {
    expect(() => markNode(plan, "z", "done")).toThrow('"z" is not a node in the plan. Valid keys: a, b, c');
  });
});

describe("planIssues", () => {
  it("reports a missing goal key and dangling edges", () => {
    expect(
      planIssues({
        approach: "a",
        goalKey: "x",
        nodes: [{ key: "a", label: "A", statement: "", kind: "definition" }],
        edges: [{ from: "a", to: "q" }],
      }),
    ).toEqual(['goalKey "x" is not a node key', "edge a -> q references an unknown key"]);
  });
});
