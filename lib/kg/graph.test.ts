import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { sessions } from "@/lib/db/schema";
import type { ConceptId, ConceptInput, SessionId } from "@/lib/domain";
import { kg, setCanonicalizer, type CanonicalizerItem } from "@/lib/kg/graph";

function input(name: string, statement = ""): ConceptInput {
  return { name, statement, kind: "definition", domain: "math" };
}

beforeEach(() => {
  setCanonicalizer(async (items: CanonicalizerItem[]) =>
    items.map((item) => ({ index: item.index, existingId: null })),
  );
});

describe("resolveConcepts", () => {
  it("returns the same id for a repeated name and for a canonicalized synonym", async () => {
    const [created] = await kg.resolveConcepts([input("Covector field", "A field of covectors.")]);
    const [repeated] = await kg.resolveConcepts([input("Covector field", "A field of covectors.")]);
    expect(repeated?.id).toBe(created?.id);

    let calls = 0;
    setCanonicalizer(async (items) => {
      calls += 1;
      return items.map((item) => ({
        index: item.index,
        existingId:
          item.input.name === "1-form"
            ? (item.candidates.find((candidate) => candidate.name === "Covector field")?.id ?? null)
            : null,
      }));
    });

    const [synonym] = await kg.resolveConcepts([input("1-form", "A smooth covector field.")]);
    expect(synonym?.id).toBe(created?.id);
    expect(calls).toBe(1);
    expect((await kg.conceptDetail(created!.id))?.aliases).toEqual(["1-form"]);

    const [again] = await kg.resolveConcepts([input("1-form", "A smooth covector field.")]);
    expect(again?.id).toBe(created?.id);
    expect(calls).toBe(1);
    expect(again?.aliases).toEqual(["1-form"]);
  });
});

describe("dependencies and context", () => {
  it("skips self-loops and duplicate edges, and expands a query two hops", async () => {
    const [alpha, beta, gamma, delta] = await kg.resolveConcepts([
      input("Alpha seed", "alpha-token lives here"),
      input("Beta middle", "middle node"),
      input("Gamma far", "far node"),
      input("Delta beyond", "beyond node"),
    ]);
    if (!alpha || !beta || !gamma || !delta) throw new Error("concepts missing");

    await kg.addDependencies([
      { from: alpha.id, to: alpha.id, why: "self" },
      { from: alpha.id, to: beta.id, why: "once" },
      { from: alpha.id, to: beta.id, why: "twice" },
      { from: beta.id, to: gamma.id, why: "next" },
      { from: gamma.id, to: delta.id, why: "too far" },
    ]);

    const graph = await kg.subgraph([alpha.id], 1);
    expect(graph.edges.filter((edge) => edge.from === alpha.id && edge.to === alpha.id)).toEqual([]);
    expect(graph.edges.filter((edge) => edge.from === alpha.id && edge.to === beta.id)).toEqual([
      { from: alpha.id, to: beta.id, why: "once" },
    ]);

    expect(await kg.dependentsOf(beta.id)).toEqual([alpha.id]);
    expect(await kg.dependentsOf(alpha.id)).toEqual([]);

    const context = await kg.learnerContext("alpha-token");
    expect(context.related.map((node) => node.id).sort()).toEqual([alpha.id, beta.id, gamma.id].sort());
    expect(context.edges.map((edge) => `${edge.from}->${edge.to}`).sort()).toEqual(
      [`${alpha.id}->${beta.id}`, `${beta.id}->${gamma.id}`].sort(),
    );
    expect(context.related.find((node) => node.id === alpha.id)?.status).toBe("unknown");
    expect(context.related.find((node) => node.id === alpha.id)?.state).toMatchObject({
      mastery: 0,
      evidenceCount: 0,
      retrievability: null,
    });

    await kg.recordMisconception(alpha.id, "alpha is beta");
    const withMisconception = await kg.learnerContext("alpha-token");
    expect(withMisconception.misconceptions).toEqual([{ conceptId: alpha.id, description: "alpha is beta" }]);

    getDb()
      .insert(sessions)
      .values({
        id: "sess-alpha",
        goal: "learn forms",
        phase: "probe",
        plan: null,
        createdAt: 1,
        updatedAt: 1,
      })
      .run();
    await kg.linkSession("sess-alpha" as SessionId, [alpha.id], "taught");
    await kg.linkSession("sess-alpha" as SessionId, [alpha.id], "taught");

    const detail = await kg.conceptDetail(alpha.id);
    expect(detail?.dependsOn.map((concept) => concept.id)).toEqual([beta.id]);
    expect(detail?.dependents).toEqual([]);
    expect(detail?.misconceptions).toEqual(["alpha is beta"]);
    expect(detail?.attempts).toEqual([]);
    expect(detail?.sessions).toEqual([{ id: "sess-alpha", goal: "learn forms", role: "taught" }]);
    expect(await kg.conceptDetail("missing" as ConceptId)).toBe(null);

    const stored = getDb().select().from(sessions).where(eq(sessions.id, "sess-alpha")).get();
    expect(stored?.goal).toBe("learn forms");
  });
});
