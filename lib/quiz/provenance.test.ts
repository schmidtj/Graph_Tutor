import { describe, expect, it } from "vitest";
import type { Phase } from "@/lib/domain";
import { provenanceForPhase } from "@/lib/quiz/quiz";

describe("provenanceForPhase", () => {
  it("records a probe answer as probed", () => {
    expect(provenanceForPhase("probe")).toBe("probed");
  });

  it("records a review answer as reviewed", () => {
    expect(provenanceForPhase("done")).toBe("reviewed");
  });

  it("adds nothing during teaching, where completing a node already records taught", () => {
    expect(provenanceForPhase("teach")).toBeNull();
  });

  it("covers every phase", () => {
    const phases: Phase[] = ["probe", "plan", "teach", "done"];
    expect(phases.map(provenanceForPhase)).toEqual(["probed", null, null, "reviewed"]);
  });
});
