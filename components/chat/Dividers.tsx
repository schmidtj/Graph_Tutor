import type { ReactNode } from "react";
import { CheckIcon, FootprintsIcon } from "lucide-react";
import type { Phase } from "@/lib/domain";
import { PHASE_COPY } from "@/lib/ui/phases";

function Divider({ children }: { children: ReactNode }) {
  return (
    <div role="separator" aria-label={typeof children === "string" ? children : undefined} className="flex items-center gap-3 py-1 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      <span className="flex items-center gap-1.5">{children}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function PhaseDivider({ phase }: { phase: Phase }) {
  return <Divider>{PHASE_COPY[phase].started}</Divider>;
}

export function NodeEventDivider({ label, event }: { label: string; event: "current" | "done" }) {
  return (
    <Divider>
      {event === "done" ? <CheckIcon className="size-3.5 text-success" aria-hidden /> : <FootprintsIcon className="size-3.5" aria-hidden />}
      <span>
        {event === "done" ? "Finished" : "Now learning"} <span className="font-medium text-foreground">{label}</span>
      </span>
    </Divider>
  );
}
