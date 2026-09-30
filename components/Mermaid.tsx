"use client";

import { useEffect, useId, useState } from "react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

type MermaidApi = typeof import("mermaid").default;

let mermaidPromise: Promise<MermaidApi> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

function loadMermaid(): Promise<MermaidApi> {
  mermaidPromise ??= import("mermaid").then((m) => m.default);
  return mermaidPromise;
}

async function renderMermaid(id: string, source: string, dark: boolean): Promise<string> {
  const mermaid = await loadMermaid();
  const job = renderQueue.then(async () => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: dark ? "dark" : "neutral",
      fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui",
    });
    await mermaid.parse(source);
    const { svg } = await mermaid.render(id, source);
    return svg;
  });
  renderQueue = job.catch(() => undefined);
  return job;
}

type RenderState = { key: string; svg: string | null; failed: boolean };

export function MermaidSource({ source, note }: { source: string; note?: string }) {
  return (
    <figure className="my-3">
      <pre className="!my-0 text-muted-foreground" aria-label="Diagram source">
        <code>{source}</code>
      </pre>
      {note ? <figcaption className="mt-1.5 text-xs text-muted-foreground">{note}</figcaption> : null}
    </figure>
  );
}

export function Mermaid({ source, className }: { source: string; className?: string }) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const key = `${dark ? "d" : "l"}:${source}`;
  const [state, setState] = useState<RenderState>({ key: "", svg: null, failed: false });

  useEffect(() => {
    let cancelled = false;
    renderMermaid(`${id}-${dark ? "d" : "l"}`, source, dark).then(
      (svg) => !cancelled && setState({ key, svg, failed: false }),
      () => !cancelled && setState({ key, svg: null, failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [id, key, source, dark]);

  const current = state.key === key ? state : null;
  if (current?.failed) return <MermaidSource source={source} note="This diagram couldn't be drawn, so here is its source." />;
  if (!current?.svg) {
    return (
      <div
        role="status"
        aria-label="Drawing diagram"
        className={cn("my-3 h-40 animate-pulse rounded-xl border bg-muted/50", className)}
      />
    );
  }
  return (
    <figure
      role="img"
      aria-label="Diagram"
      className={cn("my-3 flex justify-center overflow-x-auto rounded-xl border bg-card p-4 [&_svg]:h-auto [&_svg]:max-w-full", className)}
      dangerouslySetInnerHTML={{ __html: current.svg }}
    />
  );
}
