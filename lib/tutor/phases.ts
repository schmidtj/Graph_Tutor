import { PHASE_TRANSITIONS, TOOLS_BY_PHASE, type Phase, type ToolName } from "@/lib/domain";

export type PhaseEvent = "finish_probe" | "plan_approved" | "plan_rejected" | "request_replan" | "finish_session";

const EVENT_TARGETS: Record<PhaseEvent, { from: Phase; to: Phase }> = {
  finish_probe: { from: "probe", to: "plan" },
  plan_approved: { from: "plan", to: "teach" },
  plan_rejected: { from: "plan", to: "plan" },
  request_replan: { from: "teach", to: "plan" },
  finish_session: { from: "teach", to: "done" },
};

export class IllegalTransitionError extends Error {
  constructor(phase: Phase, event: PhaseEvent) {
    super(`"${event}" is not allowed in phase "${phase}"`);
  }
}

export function nextPhase(phase: Phase, event: PhaseEvent): Phase {
  const { from, to } = EVENT_TARGETS[event];
  if (phase !== from) throw new IllegalTransitionError(phase, event);
  if (to !== phase && !PHASE_TRANSITIONS[phase].includes(to)) throw new IllegalTransitionError(phase, event);
  return to;
}

export function activeToolsFor(phase: Phase): ToolName[] {
  return [...TOOLS_BY_PHASE[phase]];
}

export function isToolActive(phase: Phase, tool: string): boolean {
  return (TOOLS_BY_PHASE[phase] as readonly string[]).includes(tool);
}
