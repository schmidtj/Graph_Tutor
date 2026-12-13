import { beforeEach, describe, expect, it } from "vitest";
import type { ConceptInput } from "@/lib/domain";
import { kg, setCanonicalizer, setReranker, type CanonicalizerItem } from "@/lib/kg/graph";

function input(name: string, statement = ""): ConceptInput {
  return { name, statement, kind: "definition", domain: "math" };
}

/** Records how many batches reach the model, so a deterministic pass can be proven to skip it. */
let modelCalls = 0;

beforeEach(() => {
  modelCalls = 0;
  setCanonicalizer(async (items: CanonicalizerItem[]) => {
    modelCalls += 1;
    return items.map((item) => ({ index: item.index, existingId: null }));
  });
  setReranker(async () => ({ ids: [] }));
});

describe("statement fingerprint", () => {
  it("reuses a concept whose statement is already stored under a different name", async () => {
    const [first] = await kg.resolveConcepts([
      input("DNA Only Encodes Proteins and RNAs", "ALL direct genetic instruction is done through proteins and RNA."),
    ]);
    const [second] = await kg.resolveConcepts([
      input("protein_only_genome", "all direct genetic instruction is done through proteins and rna"),
    ]);
    expect(second?.id).toBe(first?.id);
    expect(second?.name).toBe("DNA Only Encodes Proteins and RNAs");
  });

  it("does not merge concepts that merely share a domain", async () => {
    const [a] = await kg.resolveConcepts([input("Gradient", "The direction of steepest increase of a function.")]);
    const [b] = await kg.resolveConcepts([input("Divergence", "The flux density of a vector field.")]);
    expect(a?.id).not.toBe(b?.id);
  });

  it("ignores an empty statement instead of collapsing everything onto one node", async () => {
    const [a, b] = await kg.resolveConcepts([input("Alpha one", ""), input("Beta two", "")]);
    expect(a?.id).not.toBe(b?.id);
  });
});

describe("normalized names", () => {
  it("stores snake_case slugs as readable names and keeps the slug as an alias", async () => {
    const [concept] = await kg.resolveConcepts([input("synapse_structure_and_function", "A junction between neurons.")]);
    expect(concept?.name).toBe("Synapse Structure And Function");
    expect(concept?.aliases).toContain("synapse_structure_and_function");
  });

  it("matches a later prose form to the slug concept it already created", async () => {
    const [first] = await kg.resolveConcepts([input("germline_only_inheritance", "Only germline DNA is inherited.")]);
    const [second] = await kg.resolveConcepts([input("Germline Only Inheritance", "Only germline DNA is inherited.")]);
    expect(second?.id).toBe(first?.id);
  });

  it("strips a trailing question mark from a name", async () => {
    const [concept] = await kg.resolveConcepts([
      input("Which vectors stay on their line?", "Vectors that are only scaled by the transformation."),
    ]);
    expect(concept?.name).toBe("Which vectors stay on their line");
  });

  it("matches a canonicalized snake_case or question-mark alias deterministically on later lookups", async () => {
    const [canonical] = await kg.resolveConcepts([
      input("Eigenvector alias target", "A nonzero vector whose direction is preserved by a linear map."),
    ]);
    if (!canonical) throw new Error("concept missing");

    setCanonicalizer(async (items: CanonicalizerItem[]) => {
      modelCalls += 1;
      return items.map((item) => ({
        index: item.index,
        existingId: item.input.name === "eigen_vector_alias?" ? canonical.id : null,
      }));
    });

    const [aliased] = await kg.resolveConcepts([
      input("eigen_vector_alias?", "Different phrasing for a preserved direction."),
    ]);
    expect(aliased?.id).toBe(canonical.id);

    const callsBefore = modelCalls;
    const [repeatRaw] = await kg.resolveConcepts([
      input("eigen_vector_alias?", "Yet another phrasing that should hit the stored alias."),
    ]);
    const [repeatNormalized] = await kg.resolveConcepts([
      input("Eigen Vector Alias", "Normalized form of the stored alias."),
    ]);
    expect(repeatRaw?.id).toBe(canonical.id);
    expect(repeatNormalized?.id).toBe(canonical.id);
    expect(modelCalls).toBe(callsBefore);
  });
});

describe("in-batch dedupe", () => {
  it("returns one concept when a single plan names the same idea twice", async () => {
    const [a, b] = await kg.resolveConcepts([
      input("Eigenvector", "A vector whose direction survives the map."),
      input("Eigenvector", "A vector whose direction survives the map."),
    ]);
    expect(a?.id).toBe(b?.id);
  });

  it("does not call the model when every input resolves deterministically", async () => {
    await kg.resolveConcepts([input("Deterministic alpha", "Alpha statement.")]);
    const before = modelCalls;
    await kg.resolveConcepts([input("Deterministic alpha", "Alpha statement.")]);
    expect(modelCalls).toBe(before);
  });
});
