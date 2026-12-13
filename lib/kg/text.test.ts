import { describe, expect, it } from "vitest";
import {
  normalizeConceptName,
  overlap,
  statementKey,
  stem,
  stemSet,
  stemsMatch,
  stripGoalPrefix,
  tokenize,
} from "@/lib/kg/text";

describe("stem", () => {
  it("collapses plural and gerund forms onto one stem", () => {
    expect(stem("eigenvalues")).toBe(stem("eigenvalue"));
    expect(stem("eigenvectors")).toBe(stem("eigenvector"));
    expect(stem("synapses")).toBe(stem("synapse"));
    expect(stem("pruning")).toBe(stem("prune"));
    expect(stem("pruned")).toBe(stem("prune"));
  });

  it("leaves short words alone", () => {
    expect(stem("ion")).toBe("ion");
    expect(stem("mass")).toBe(stem("mass"));
  });
});

describe("stemsMatch", () => {
  it("relates forms the suffix rules cannot reach", () => {
    expect(stemsMatch(stem("prune"), stem("pruning"))).toBe(true);
    expect(stemsMatch(stem("synapse"), stem("synaptic"))).toBe(true);
    expect(stemsMatch(stem("synapse"), stem("derivative"))).toBe(false);
  });
});

describe("tokenize", () => {
  it("drops stopwords and punctuation, keeping content stems", () => {
    expect(tokenize("What is a derivative, really?").map((t) => t.stem)).toEqual([stem("derivative")]);
  });

  it("drops the instructional goal prefix", () => {
    expect(tokenize(stripGoalPrefix("Teach me: Eigenvector")).map((t) => t.stem)).toEqual([stem("eigenvector")]);
  });

  it("dedupes repeated stems", () => {
    expect(stemSet("prune pruning pruned")).toEqual(new Set([stem("prune")]));
    expect(stemSet("synapse synapses synaptic").size).toBe(2);
  });
});

describe("normalizeConceptName", () => {
  it("converts snake_case slugs to readable title case", () => {
    expect(normalizeConceptName("synapse_structure_and_function")).toBe("Synapse Structure And Function");
    expect(normalizeConceptName("germline_only_inheritance")).toBe("Germline Only Inheritance");
  });

  it("strips question marks and collapses whitespace", () => {
    expect(normalizeConceptName("Which vectors stay on their line?")).toBe("Which vectors stay on their line");
    expect(normalizeConceptName("  A   non-obvious   example  ")).toBe("A non-obvious example");
  });
});

describe("statementKey", () => {
  it("treats statements differing only in punctuation and case as identical", () => {
    expect(statementKey("ALL direct genetic instruction is done through proteins.")).toBe(
      statementKey("all direct genetic instruction is done through proteins"),
    );
  });

  it("keeps genuinely different statements apart", () => {
    expect(statementKey("A is B")).not.toBe(statementKey("A is C"));
  });

  it("never collapses a claim with its opposite", () => {
    expect(statementKey("Rotation for lambda<0 and lambda=0")).not.toBe(
      statementKey("Rotation for lambda>0 and lambda=0"),
    );
    expect(statementKey("det(A) = 0")).not.toBe(statementKey("det(A) != 0"));
    expect(statementKey("f is continuous")).not.toBe(statementKey("f is not continuous"));
  });

  it("still collapses spacing and quote differences", () => {
    expect(statementKey("A  matrix   is  a map")).toBe(statementKey("a matrix is a map"));
    expect(statementKey('He said "yes"')).toBe(statementKey("He said yes"));
  });
});

describe("overlap", () => {
  it("scores a near-duplicate above a merely related text", () => {
    const base = "Growing axons navigate to targets by detecting protein cues.";
    expect(overlap(base, "Growing axons navigate to targets using protein cues")).toBeGreaterThan(
      overlap(base, "A synapse is a junction between neurons"),
    );
  });

  it("returns zero when either side has no content", () => {
    expect(overlap("", "anything")).toBe(0);
    expect(overlap("the and of", "the and of")).toBe(0);
  });
});
