import { describe, expect, it } from "vitest";
import { deriveStatus, type ConceptId, type ConceptState } from "@/lib/domain";

function state(mastery: number, retrievability: number | null): ConceptState {
  return {
    conceptId: "c1" as ConceptId,
    mastery,
    evidenceCount: 1,
    lastEvidenceAt: null,
    retrievability,
  };
}

describe("deriveStatus", () => {
  it("maps mastery 0.95 and null retrievability to solid", () => {
    expect(deriveStatus(state(0.95, null))).toBe("solid");
  });

  it("maps retrievability 0.5 to decayed", () => {
    expect(deriveStatus(state(0.95, 0.5))).toBe("decayed");
  });
});
