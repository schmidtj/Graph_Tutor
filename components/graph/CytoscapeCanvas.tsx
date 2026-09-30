"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Core, ElementDefinition } from "cytoscape";
import { useTheme } from "next-themes";
import { graphStylesheet } from "@/lib/ui/graphElements";
import { GRAPH_PALETTES } from "@/lib/ui/palette";
import { cn } from "@/lib/utils";

type CytoscapeFactory = typeof import("cytoscape");

let cytoscapePromise: Promise<CytoscapeFactory> | null = null;

function loadCytoscape(): Promise<CytoscapeFactory> {
  cytoscapePromise ??= Promise.all([import("cytoscape"), import("cytoscape-dagre")]).then(([cy, dagre]) => {
    cy.default.use(dagre.default);
    return cy.default;
  });
  return cytoscapePromise;
}

const LAYOUT = { name: "dagre", rankDir: "TB", nodeSep: 28, rankSep: 46, edgeSep: 10, padding: 16 } as const;
const MAX_FIT_ZOOM = 1.25;

function fitCalmly(cy: Core) {
  cy.fit(undefined, 16);
  if (cy.zoom() > MAX_FIT_ZOOM) {
    cy.zoom(MAX_FIT_ZOOM);
    cy.center();
  }
}

export type CytoscapeHandle = { zoomBy(factor: number): void; fit(): void };

type Props = {
  elements: ElementDefinition[];
  label: string;
  interactive?: boolean;
  selectedId?: string | null;
  dimmedIds?: ReadonlySet<string>;
  onSelect?: (id: string) => void;
  className?: string;
};

export const CytoscapeCanvas = forwardRef<CytoscapeHandle, Props>(function CytoscapeCanvas(
  { elements, label, interactive = false, selectedId = null, dimmedIds, onSelect, className },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [cy, setCy] = useState<Core | null>(null);
  const onSelectRef = useRef(onSelect);
  const { resolvedTheme } = useTheme();
  const palette = GRAPH_PALETTES[resolvedTheme === "dark" ? "dark" : "light"];

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useImperativeHandle(
    ref,
    () => ({
      zoomBy(factor) {
        if (!cy) return;
        cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
      },
      fit() {
        cy?.animate({ fit: { eles: cy.elements(), padding: 24 }, duration: 200 });
      },
    }),
    [cy],
  );

  useEffect(() => {
    let instance: Core | null = null;
    let cancelled = false;
    loadCytoscape().then((cytoscape) => {
      if (cancelled || !containerRef.current) return;
      const created = cytoscape({
        container: containerRef.current,
        autounselectify: true,
        boxSelectionEnabled: false,
        autoungrabify: true,
        userZoomingEnabled: interactive,
        userPanningEnabled: interactive,
        minZoom: 0.2,
        maxZoom: 2.5,
      });
      created.on("tap", "node", (e) => onSelectRef.current?.(e.target.id()));
      instance = created;
      setCy(created);
    });
    return () => {
      cancelled = true;
      instance?.destroy();
    };
  }, [interactive]);

  useEffect(() => {
    cy?.style(graphStylesheet(palette));
  }, [cy, palette]);

  useEffect(() => {
    if (!cy) return;
    cy.batch(() => {
      cy.elements().remove();
      cy.add(elements);
    });
    cy.layout(LAYOUT).run();
    fitCalmly(cy);
  }, [cy, elements]);

  useEffect(() => {
    if (!cy) return;
    cy.batch(() => {
      cy.nodes().removeClass("selected dimmed");
      if (selectedId) cy.getElementById(selectedId).addClass("selected");
      dimmedIds?.forEach((id) => cy.getElementById(id).addClass("dimmed"));
    });
  }, [cy, elements, selectedId, dimmedIds]);

  useEffect(() => {
    const el = containerRef.current;
    if (!cy || !el) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        cy.resize();
        fitCalmly(cy);
      });
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [cy]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      className={cn("relative h-full w-full", interactive && "cursor-grab active:cursor-grabbing", !cy && "animate-pulse rounded-xl bg-muted/40", className)}
    />
  );
});
