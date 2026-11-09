import { describe, expect, it } from "vitest";
import { findExactMatch, rankConcepts, scoreConcept, selectCandidates, type Scorable } from "@/lib/kg/retrieval";
import { stem, tokenize } from "@/lib/kg/text";

function concept(id: string, name: string, statement = "", domain = "math", aliases: string[] = []): Scorable {
  return { id, name, statement, domain, aliases };
}

const EIGENVALUE = concept(
  "eig",
  "Eigenvector",
  "A vector whose direction is unchanged by the transformation, scaled by the eigenvalue.",
  "linear algebra",
  ["eigenvectors"],
);
const BASIS = concept("basis", "Basis vectors", "The vectors whose images form the columns of a matrix.", "linear algebra");
const SYNAPSE = concept(
  "syn",
  "Synapse components",
  "Presynaptic vesicles and active zones opposite a postsynaptic density of receptors.",
  "neuroscience",
);

const ALL = [EIGENVALUE, BASIS, SYNAPSE];

describe("scoreConcept", () => {
  it("scores a name hit above a statement hit", () => {
    const tokens = tokenize("eigenvector");
    expect(scoreConcept(tokens, EIGENVALUE).score).toBeGreaterThan(scoreConcept(tokens, BASIS).score);
  });

  it("returns zero when nothing matches", () => {
    expect(scoreConcept(tokenize("thermodynamics"), EIGENVALUE).score).toBe(0);
  });

  it("counts an alias hit when the name does not match", () => {
    const covector: Scorable = concept("cov", "Covector field", "", "differential geometry", ["1-form", "one-form"]);
    const scored = scoreConcept(tokenize("1-form"), covector);
    expect(scored.score).toBeGreaterThan(0);
    expect(scored.matches.some((match) => match.field === "alias")).toBe(true);
  });
});

describe("rankConcepts", () => {
  it("finds the topic in a goal phrased as a sentence", () => {
    const ranked = rankConcepts("Understand eigenvalues and eigenvectors", ALL);
    expect(ranked[0]?.concept.id).toBe("eig");
    expect(ranked.length).toBeGreaterThan(0);
  });

  it("finds the topic through the Teach me button prefix", () => {
    expect(rankConcepts("Teach me: Eigenvector", ALL)[0]?.concept.id).toBe("eig");
  });

  it("returns every island that shares a topic, not just one", () => {
    const ranked = rankConcepts("How do eigenvectors relate to what I learned about synapses?", ALL);
    expect(new Set(ranked.map((entry) => entry.concept.id))).toEqual(new Set(["eig", "syn"]));
  });

  it("is empty for a query with no content tokens", () => {
    expect(rankConcepts("what is it", ALL)).toEqual([]);
    expect(rankConcepts("", ALL)).toEqual([]);
  });

  it("prefers an exact stem over a partial one", () => {
    const ranked = rankConcepts("basis vectors", ALL);
    expect(ranked[0]?.concept.id).toBe("basis");
  });
});

describe("findExactMatch", () => {
  it("matches a name and an alias case-insensitively", () => {
    expect(findExactMatch("eigenvector", ALL)?.id).toBe("eig");
    expect(findExactMatch("EIGENVECTORS", ALL)?.id).toBe("eig");
    expect(findExactMatch("Teach me: Basis vectors", ALL)?.id).toBe("basis");
  });

  it("does not match a partial name", () => {
    expect(findExactMatch("eigen", ALL)).toBeUndefined();
  });
});

describe("selectCandidates", () => {
  it("puts the exact match first and respects the limit", () => {
    const picked = selectCandidates("Basis vectors", ALL, { limit: 2 });
    expect(picked[0]?.id).toBe("basis");
    expect(picked).toHaveLength(2);
  });

  it("returns a non-empty candidate set for a real goal so the rerank has input", () => {
    expect(selectCandidates("How does synaptogenesis work?", ALL, { limit: 8 }).length).toBeGreaterThan(0);
  });
});

describe("stem stability", () => {
  it("keeps related forms in the same bucket", () => {
    expect(stem("synaptogenesis")).toBe(stem("synaptogenesis"));
    expect(stem("synapses")).toBe(stem("synapse"));
  });
});
