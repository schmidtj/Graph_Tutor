import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { sessions } from "@/lib/db/schema";
import type { ConceptId, ConceptInput, SessionId } from "@/lib/domain";
import { kg, setCanonicalizer, setReranker, type CanonicalizerItem, type RerankerItem } from "@/lib/kg/graph";

function input(name: string, statement = ""): ConceptInput {
  return { name, statement, kind: "definition", domain: "math" };
}

beforeEach(() => {
  setCanonicalizer(async (items: CanonicalizerItem[]) =>
    items.map((item) => ({ index: item.index, existingId: null })),
  );
  setReranker(async () => ({ ids: [] }));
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
    // Unique vocabulary: the test database is shared across files, so a common word like
    // "token" would pull in concepts other test files created.
    const [alpha, beta, gamma, delta] = await kg.resolveConcepts([
      input("Zorbulon seed", "zorbolonmarker lives here"),
      input("Quellix middle", "quellixnode"),
      input("Vantrix far", "vantrixnode"),
      input("Wexilon beyond", "wexilonnode"),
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

    const context = await kg.learnerContext("zorbolonmarker");
    const relatedIds = context.related.map((node) => node.id);
    expect(relatedIds).toEqual(expect.arrayContaining([alpha.id, beta.id, gamma.id]));
    expect(relatedIds).not.toContain(delta.id);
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
    const withMisconception = await kg.learnerContext("zorbolonmarker");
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

describe("learnerContext retrieval", () => {
  it("finds a concept from a goal phrased as a question, not just a bare noun", async () => {
    const [eigen] = await kg.resolveConcepts([
      input("Gradient descent", "A method that steps against the gradient of a loss function."),
      input("Learning rate", "The step size used when moving against the gradient."),
      input("Momentum", "An accumulator that carries past gradients into the next step."),
    ]);
    if (!eigen) throw new Error("concept missing");

    const context = await kg.learnerContext("I want an intuitive introduction to gradient descent");
    expect(context.related.map((node) => node.id)).toContain(eigen.id);
  });

  it("returns concepts from both subjects when the goal bridges them", async () => {
    const [math, biology] = await kg.resolveConcepts([
      input("Eigenvector intuition", "A vector whose direction survives a transformation."),
      input("Synaptic pruning", "Removing unused synapses during development."),
      input("Unrelated filler", "Nothing to do with the query words."),
    ]);
    if (!math || !biology) throw new Error("concepts missing");

    const context = await kg.learnerContext("How do eigenvector intuition ideas relate to synaptic pruning?");
    const ids = context.related.map((node) => node.id);
    expect(ids).toContain(math.id);
    expect(ids).toContain(biology.id);
  });

  it("keeps the lexical seeds when the rerank fails", async () => {
    const [kept] = await kg.resolveConcepts([
      input("Backpropagation core", "The chain rule applied backwards through a network."),
      input("Chain rule statement", "The derivative of a composition multiplies the inner derivative."),
      input("Optimizer state", "Momentum and variance buffers held between steps."),
    ]);
    if (!kept) throw new Error("concept missing");

    setReranker(async () => {
      throw new Error("model unavailable");
    });
    const context = await kg.learnerContext("backpropagation core");
    expect(context.related.map((node) => node.id)).toContain(kept.id);
  });

  it("keeps the lexical seeds when the rerank returns nothing", async () => {
    const [kept] = await kg.resolveConcepts([
      input("Attention weights", "Scores that decide how much of each token to read."),
      input("Positional encoding", "A signal that gives tokens an order."),
      input("Decoder stack", "Layers that emit the output sequence."),
    ]);
    if (!kept) throw new Error("concept missing");

    setReranker(async () => ({ ids: [] }));
    const context = await kg.learnerContext("attention weights");
    expect(context.related.map((node) => node.id)).toContain(kept.id);
  });

  it("ignores ids the rerank invents outside its candidate set", async () => {
    const [real] = await kg.resolveConcepts([
      input("Regularization strength", "How much a penalty term constrains the weights."),
      input("Dropout rate", "The fraction of activations dropped during training."),
      input("Batch normalization", "Rescaling activations per batch."),
    ]);
    if (!real) throw new Error("concept missing");

    setReranker(async () => ({ ids: ["invented-id", real.id] }));
    const context = await kg.learnerContext("regularization strength");
    expect(context.related.map((node) => node.id)).toContain(real.id);
    expect(context.related.map((node) => node.id)).not.toContain("invented-id");
  });

  it("lets the rerank narrow the seeds to the ones the learner meant", async () => {
    const [wanted, decoy] = await kg.resolveConcepts([
      input("Kernel trick", "Replacing an inner product with a kernel function."),
      input("Kernel panic", "A fatal fault raised by an operating system kernel."),
      input("Kernel density", "A smoothed estimate of a distribution."),
    ]);
    if (!wanted || !decoy) throw new Error("concepts missing");

    setReranker(async (item: RerankerItem) => ({
      ids: item.candidates.filter((candidate) => candidate.name === "Kernel trick").map((candidate) => candidate.id),
    }));
    const context = await kg.learnerContext("kernel");
    const ids = context.related.map((node) => node.id);
    expect(ids).toContain(wanted.id);
    expect(ids).not.toContain(decoy.id);
  });

  it("returns an empty context instead of throwing when nothing matches", async () => {
    await kg.resolveConcepts([input("Thermal conductivity", "Heat flow per unit gradient.")]);
    const context = await kg.learnerContext("baroque counterpoint");
    expect(context.related).toEqual([]);
    expect(context.edges).toEqual([]);
  });
});
