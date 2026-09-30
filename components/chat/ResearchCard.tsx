"use client";

import { useId, useState } from "react";
import { BookCheckIcon, ChevronRightIcon, Loader2Icon } from "lucide-react";
import { Markdown } from "@/components/Markdown";
import { cn } from "@/lib/utils";

export type ResearchCardProps = { query: string; brief: string | null };

export function ResearchCard({ query, brief }: ResearchCardProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const ready = brief !== null;
  return (
    <section className="rounded-xl border border-dashed bg-muted/30 text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={!ready}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-left text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:hover:text-muted-foreground"
      >
        {ready ? <BookCheckIcon className="size-4 shrink-0" aria-hidden /> : <Loader2Icon className="size-4 shrink-0 animate-spin" aria-hidden />}
        <span className="min-w-0 flex-1 truncate">
          {ready ? "Fact-checked: " : "Fact-checking: "}
          <span className="text-foreground">{query}</span>
        </span>
        {ready ? <ChevronRightIcon className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} aria-hidden /> : null}
      </button>
      {open && ready ? (
        <div id={panelId} className="animate-in border-t px-4 py-3 fade-in-0">
          <Markdown className="text-sm">{brief}</Markdown>
        </div>
      ) : null}
    </section>
  );
}
