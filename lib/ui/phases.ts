import type { Phase } from "@/lib/domain";

export const PHASE_COPY: Record<Phase, { name: string; meaning: string; started: string }> = {
  probe: {
    name: "Probe",
    meaning: "A few quick questions to find where your knowledge ends.",
    started: "Finding what you already know",
  },
  plan: {
    name: "Plan",
    meaning: "A path from what you know to your goal, for you to approve.",
    started: "Planning your path",
  },
  teach: {
    name: "Teach",
    meaning: "One step at a time, each checked with a quick question.",
    started: "Learning, one step at a time",
  },
  done: {
    name: "Done",
    meaning: "You reached your goal. It's saved to your graph for review.",
    started: "Lesson complete",
  },
};

export const STEPPER_PHASES = ["probe", "plan", "teach"] as const satisfies readonly Phase[];

export type StepState = "complete" | "current" | "upcoming";

export function phaseSteps(phase: Phase): { phase: (typeof STEPPER_PHASES)[number]; state: StepState }[] {
  const at = phase === "done" ? STEPPER_PHASES.length : STEPPER_PHASES.indexOf(phase);
  return STEPPER_PHASES.map((p, i) => ({ phase: p, state: i < at ? "complete" : i === at ? "current" : "upcoming" }));
}
