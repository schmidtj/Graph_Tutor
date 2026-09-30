import { describe, expect, it } from "vitest";
import type { ConceptId, ConceptState } from "@/lib/domain";
import { applyEvidence } from "@/lib/mastery/bkt";

function fresh(): ConceptState {
  return {
    conceptId: "covector" as ConceptId,
    mastery: 0,
    evidenceCount: 0,
    lastEvidenceAt: null,
    retrievability: null,
  };
}

describe("applyEvidence", () => {
  it("moves a fresh concept from 0.3 to 0.6657303370786517 after a correct 4-option answer", () => {
    const before = Date.now();
    const next = applyEvidence(fresh(), {
      correct: true,
      dontKnow: false,
      optionCount: 4,
      confidence: null,
    });
    const after = Date.now();

    expect(next.mastery).toBe(0.6657303370786517);
    expect(next.evidenceCount).toBe(1);
    expect(next.conceptId).toBe("covector");
    expect(next.retrievability).toBe(null);
    expect(next.lastEvidenceAt).toBeGreaterThanOrEqual(before);
    expect(next.lastEvidenceAt).toBeLessThanOrEqual(after);
  });

  it("uses pGuess 0.5 when a correct answer was marked guessing", () => {
    const next = applyEvidence(fresh(), {
      correct: true,
      dontKnow: false,
      optionCount: 4,
      confidence: "guessing",
    });
    expect(next.mastery).toBe(0.5201612903225807);
    expect(next.evidenceCount).toBe(1);
  });

  it("does not apply the learning transition after a wrong answer", () => {
    const next = applyEvidence(fresh(), {
      correct: false,
      dontKnow: false,
      optionCount: 4,
      confidence: "sure",
    });
    expect(next.mastery).toBe(0.05405405405405406);
  });

  it("treats dont_know as not-knowing with pGuess 0", () => {
    const next = applyEvidence(fresh(), {
      correct: false,
      dontKnow: true,
      optionCount: 4,
      confidence: null,
    });
    expect(next.mastery).toBe(0.0410958904109589);
    expect(next.evidenceCount).toBe(1);
  });

  it("clamps a near-certain correct answer to 0.999", () => {
    const next = applyEvidence(
      { ...fresh(), mastery: 0.998, evidenceCount: 4, lastEvidenceAt: 1 },
      { correct: true, dontKnow: false, optionCount: 4, confidence: "sure" },
    );
    expect(next.mastery).toBe(0.999);
    expect(next.evidenceCount).toBe(5);
  });
});
