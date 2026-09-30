import { describe, expect, it } from "vitest";
import type { ConceptId, GraphNode, LearnerContext, LessonPlan } from "@/lib/domain";
import { buildSystemPrompt, summarizeLearnerContext } from "@/lib/tutor/systemPrompt";

function node(id: string, name: string, mastery: number, status: GraphNode["status"]): GraphNode {
  return {
    id: id as ConceptId,
    name,
    statement: "",
    kind: "definition",
    domain: "math",
    aliases: [],
    createdAt: 0,
    state: { conceptId: id as ConceptId, mastery, evidenceCount: 3, lastEvidenceAt: null, retrievability: null },
    status,
  };
}

const context: LearnerContext = {
  related: [node("c1", "Matrix", 0.93, "solid"), node("c2", "Eigenvector", 0.2, "frontier")],
  edges: [{ from: "c2" as ConceptId, to: "c1" as ConceptId, why: "" }],
  misconceptions: [{ conceptId: "c2" as ConceptId, description: "thinks every vector is an eigenvector" }],
};

const plan: LessonPlan = {
  approach: "Start from linear maps.",
  goalKey: "eig",
  approved: true,
  edges: [{ from: "eig", to: "map" }],
  nodes: [
    { key: "map", label: "Linear map", statement: "A matrix is a linear map.", kind: "definition", conceptId: "c1" as ConceptId, status: "done" },
    { key: "eig", label: "Eigenvector", statement: "Av = λv.", kind: "derived", conceptId: "c2" as ConceptId, status: "current" },
  ],
};

describe("summarizeLearnerContext", () => {
  it("lists name, status, and mastery, then dependencies and misconceptions", () => {
    expect(summarizeLearnerContext(context)).toBe(
      [
        "Concepts:",
        "- Matrix: solid, mastery 0.93",
        "- Eigenvector: frontier, mastery 0.20",
        "Dependencies:",
        "- Eigenvector depends on Matrix",
        "Recorded misconceptions:",
        "- Eigenvector: thinks every vector is an eigenvector",
      ].join("\n"),
    );
  });
});

describe("buildSystemPrompt", () => {
  const input = { goal: "eigenvalues", learnerContext: context, plan, learningPhilosophy: "  Use physics examples.  " };

  it("includes the approved plan with node statuses only in teach", () => {
    const teach = buildSystemPrompt({ ...input, phase: "teach" });
    expect(teach).toContain("- [current] eig: Eigenvector. Av = λv.");
    expect(buildSystemPrompt({ ...input, phase: "probe" })).not.toContain("- [current] eig: Eigenvector.");
  });

  it("appends the trimmed learning philosophy last", () => {
    expect(buildSystemPrompt({ ...input, phase: "probe" }).endsWith("\n\nUse physics examples.")).toBe(true);
  });
});
