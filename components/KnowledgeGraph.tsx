"use client";

import { useMemo, useRef } from "react";
import { MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react";
import { CytoscapeCanvas, type CytoscapeHandle } from "@/components/graph/CytoscapeCanvas";
import { MasteryLegend } from "@/components/graph/MasteryLegend";
import { Button } from "@/components/ui/button";
import type { ConceptId, GraphView } from "@/lib/domain";
import { knowledgeElements } from "@/lib/ui/graphElements";
import { MASTERY_COPY } from "@/lib/ui/palette";
import { cn } from "@/lib/utils";

export type KnowledgeGraphProps = {
  view: GraphView;
  selectedId?: ConceptId | null;
  onSelect?: (id: ConceptId) => void;
  legend?: "side" | "below" | "none";
  className?: string;
};

export function KnowledgeGraph({ view, selectedId = null, onSelect, legend = "side", className }: KnowledgeGraphProps) {
  const elements = useMemo(() => knowledgeElements(view), [view]);
  const canvas = useRef<CytoscapeHandle>(null);

  return (
    <div className={cn("flex h-96 w-full gap-4", legend === "below" ? "flex-col" : "flex-col sm:flex-row", className)}>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border bg-card">
        <CytoscapeCanvas
          ref={canvas}
          interactive
          elements={elements}
          selectedId={selectedId}
          onSelect={onSelect ? (id) => onSelect(id as ConceptId) : undefined}
          label="Your knowledge graph. Drag to move around, scroll to zoom, click an idea to see details."
        />
        <div className="absolute right-2 bottom-2 flex flex-col gap-1 rounded-lg border bg-background/80 p-1 shadow-sm backdrop-blur">
          <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => canvas.current?.zoomBy(1.25)}>
            <PlusIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => canvas.current?.zoomBy(0.8)}>
            <MinusIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Fit to view" onClick={() => canvas.current?.fit()}>
            <MaximizeIcon />
          </Button>
        </div>
        {onSelect ? (
          <ul className="sr-only" aria-label="Ideas in your graph">
            {view.nodes.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => onSelect(n.id)}>
                  {n.name}, {MASTERY_COPY[n.status].label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {legend === "none" ? null : <MasteryLegend layout={legend === "below" ? "row" : "column"} />}
    </div>
  );
}
