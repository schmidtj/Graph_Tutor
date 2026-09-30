"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NetworkIcon, SearchIcon } from "lucide-react";
import { EmptyState, LoadError } from "@/components/EmptyState";
import { ConceptSheet } from "@/components/graph/ConceptSheet";
import { StatusDot } from "@/components/graph/MasteryLegend";
import { KnowledgeGraph } from "@/components/KnowledgeGraph";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { ConceptId, GraphView, MasteryStatus } from "@/lib/domain";
import { useJson } from "@/lib/ui/api";
import { countByStatus, filterGraph } from "@/lib/ui/graphElements";
import { MASTERY_COPY, MASTERY_STATUSES } from "@/lib/ui/palette";
import { cn } from "@/lib/utils";

const ALL_TOPICS = "__all__";

function Explorer({ view }: { view: GraphView }) {
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState<string>(ALL_TOPICS);
  const [statuses, setStatuses] = useState<MasteryStatus[]>([]);
  const [selected, setSelected] = useState<ConceptId | null>(null);

  const domains = useMemo(() => [...new Set(view.nodes.map((n) => n.domain))].sort(), [view]);
  const counts = useMemo(() => countByStatus(view), [view]);
  const filtered = useMemo(
    () => filterGraph(view, { query, domain: domain === ALL_TOPICS ? null : domain, statuses }),
    [view, query, domain, statuses],
  );
  const filtering = query.trim() !== "" || domain !== ALL_TOPICS || statuses.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search ideas by name" placeholder="Search ideas" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 pl-8" />
        </div>
        <Select value={domain} onValueChange={(v) => setDomain(v ?? ALL_TOPICS)}>
          <SelectTrigger aria-label="Filter by topic" className="h-9 min-w-40">
            <SelectValue>{(v: string) => (v === ALL_TOPICS ? "All topics" : v)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_TOPICS}>All topics</SelectItem>
            {domains.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div role="group" aria-label="Filter by how well you know it" className="flex flex-wrap gap-2">
        {MASTERY_STATUSES.map((s) => {
          const on = statuses.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => setStatuses((cur) => (on ? cur.filter((x) => x !== s) : [...cur, s]))}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                on ? "border-primary bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <StatusDot status={s} className="size-2.5" />
              {MASTERY_COPY[s].label}
              <span className="tabular-nums opacity-70">{counts[s]}</span>
            </button>
          );
        })}
        {filtering ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setQuery("");
              setDomain(ALL_TOPICS);
              setStatuses([]);
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtering ? `Showing ${filtered.nodes.length} of ${view.nodes.length} ideas` : `${view.nodes.length} ideas. Click one to see how it connects.`}
      </p>
      {filtered.nodes.length === 0 ? (
        <EmptyState title="No ideas match these filters" className="h-[32rem]" />
      ) : (
        <KnowledgeGraph view={filtered} selectedId={selected} onSelect={setSelected} className="h-[34rem]" />
      )}
      <ConceptSheet conceptId={selected} onNavigate={setSelected} onClose={() => setSelected(null)} />
    </div>
  );
}

export function GraphExplorer() {
  const graph = useJson<GraphView>("/api/graph");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Your knowledge graph</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">
          Every idea you&apos;ve met, with arrows from what it builds on. Colors show how well you know each one.
        </p>
      </header>
      {graph.status === "loading" ? (
        <div className="space-y-3" role="status" aria-label="Loading your graph">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-[34rem] w-full rounded-xl" />
        </div>
      ) : null}
      {graph.status === "error" ? <LoadError what="your graph" onRetry={graph.reload} /> : null}
      {graph.status === "ready" && graph.data.nodes.length === 0 ? (
        <EmptyState
          icon={<NetworkIcon />}
          title="Your graph is empty for now"
          action={
            <Button nativeButton={false} render={<Link href="/" />}>
              Start a lesson
            </Button>
          }
        >
          It grows as you learn. Every idea you&apos;re taught or quizzed on shows up here, linked to the ideas it builds on.
        </EmptyState>
      ) : null}
      {graph.status === "ready" && graph.data.nodes.length > 0 ? <Explorer view={graph.data} /> : null}
    </div>
  );
}
