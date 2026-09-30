import { describe, expect, it } from "vitest";
import { activeToolsFor, isToolActive, nextPhase } from "@/lib/tutor/phases";

describe("nextPhase", () => {
  it("walks the legal path probe, plan, teach, done", () => {
    expect(nextPhase("probe", "finish_probe")).toBe("plan");
    expect(nextPhase("plan", "plan_approved")).toBe("teach");
    expect(nextPhase("teach", "finish_session")).toBe("done");
  });

  it("keeps a rejected plan in plan and lets teach go back to plan", () => {
    expect(nextPhase("plan", "plan_rejected")).toBe("plan");
    expect(nextPhase("teach", "request_replan")).toBe("plan");
  });

  it("throws on events that do not belong to the current phase", () => {
    expect(() => nextPhase("probe", "plan_approved")).toThrow('"plan_approved" is not allowed in phase "probe"');
    expect(() => nextPhase("plan", "finish_probe")).toThrow('"finish_probe" is not allowed in phase "plan"');
    expect(() => nextPhase("done", "finish_session")).toThrow('"finish_session" is not allowed in phase "done"');
    expect(() => nextPhase("probe", "finish_session")).toThrow('"finish_session" is not allowed in phase "probe"');
  });
});

describe("activeToolsFor", () => {
  it("returns the probe tools and no teach tools in probe", () => {
    expect(activeToolsFor("probe")).toEqual([
      "quiz",
      "ask_user_question",
      "get_learner_context",
      "research",
      "finish_probe",
    ]);
    expect(isToolActive("probe", "complete_node")).toBe(false);
  });

  it("offers present_plan only in plan and nothing in done", () => {
    expect(activeToolsFor("plan")).toContain("present_plan");
    expect(isToolActive("teach", "present_plan")).toBe(false);
    expect(activeToolsFor("done")).toEqual([]);
  });
});
