import type { CSSProperties } from "react";
import type { MasteryStatus } from "@/lib/domain";
import { GRAPH_PALETTES, MASTERY_COPY, MASTERY_STATUSES } from "@/lib/ui/palette";
import { cn } from "@/lib/utils";

export function StatusDot({ status, className }: { status: MasteryStatus; className?: string }) {
  const light = GRAPH_PALETTES.light.tones[status];
  const dark = GRAPH_PALETTES.dark.tones[status];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3 shrink-0 rounded-[4px] border-[1.5px] border-(--b) bg-(--f) dark:border-(--bd) dark:bg-(--fd)",
        className,
      )}
      style={{ "--f": light.fill, "--b": light.border, "--fd": dark.fill, "--bd": dark.border } as CSSProperties}
    />
  );
}

export function MasteryLegend({ layout = "column" }: { layout?: "column" | "row" }) {
  return (
    <ul
      aria-label="What the colors mean"
      className={cn("flex gap-x-5 gap-y-3 text-sm", layout === "column" ? "flex-row flex-wrap sm:w-48 sm:flex-col" : "flex-row flex-wrap")}
    >
      {MASTERY_STATUSES.map((s) => (
        <li key={s} className="flex items-start gap-2">
          <StatusDot status={s} className="mt-1" />
          <span>
            <span className="font-medium">{MASTERY_COPY[s].label}</span>
            {layout === "column" ? <span className="hidden text-xs text-muted-foreground sm:block">{MASTERY_COPY[s].hint}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
