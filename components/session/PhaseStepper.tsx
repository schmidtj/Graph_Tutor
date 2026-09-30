import { CheckIcon } from "lucide-react";
import type { Phase } from "@/lib/domain";
import { PHASE_COPY, phaseSteps } from "@/lib/ui/phases";
import { cn } from "@/lib/utils";

export function PhaseStepper({ phase, className }: { phase: Phase; className?: string }) {
  const steps = phaseSteps(phase);
  return (
    <nav aria-label="Lesson progress" className={className}>
      <ol className="grid grid-cols-3 gap-2 sm:gap-4">
        {steps.map(({ phase: p, state }, i) => (
          <li
            key={p}
            aria-current={state === "current" ? "step" : undefined}
            className={cn(
              "relative flex gap-3 rounded-xl border px-3 py-2.5 transition-colors",
              state === "current" && "border-primary/40 bg-accent/60",
              state === "upcoming" && "border-dashed",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                state === "complete" && "border-success/50 bg-success-soft text-success",
                state === "current" && "border-primary bg-primary text-primary-foreground",
                state === "upcoming" && "text-muted-foreground",
              )}
            >
              {state === "complete" ? <CheckIcon className="size-3.5" aria-label="Done" /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm font-medium", state === "upcoming" && "text-muted-foreground")}>{PHASE_COPY[p].name}</span>
              <span className="hidden text-xs leading-snug text-muted-foreground sm:block">{PHASE_COPY[p].meaning}</span>
            </span>
          </li>
        ))}
      </ol>
      {phase === "done" ? <p className="mt-2 text-sm text-success">{PHASE_COPY.done.meaning}</p> : null}
    </nav>
  );
}
