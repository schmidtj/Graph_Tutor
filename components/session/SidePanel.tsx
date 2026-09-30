"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CircleDotIcon, CircleIcon, MapIcon, NetworkIcon } from "lucide-react";
import { EmptyState, LoadError } from "@/components/EmptyState";
import { KnowledgeGraph } from "@/components/KnowledgeGraph";
import { PlanDag } from "@/components/PlanDag";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { GraphView, LessonPlan, PlanNodeStatus } from "@/lib/domain";
import type { Remote } from "@/lib/ui/api";
import { cn } from "@/lib/utils";

export type LoadSubgraph = (conceptIds: string[]) => Promise<GraphView>;

const DEBOUNCE_MS = 700;

function useSubgraph(conceptIds: string[], refreshKey: string, load: LoadSubgraph): Remote<GraphView> & { reload(): void } {
  const [attempt, setAttempt] = useState(0);
  const request = `${conceptIds.join(",")}|${refreshKey}|${attempt}`;
  const [debounced, setDebounced] = useState(request);
  const [result, setResult] = useState<{ value: Remote<GraphView> } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(request), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [request]);

  useEffect(() => {
    const ids = debounced.split("|")[0].split(",").filter(Boolean);
    if (ids.length === 0) return;
    let live = true;
    load(ids).then(
      (data) => live && setResult({ value: { status: "ready", data } }),
      (e: unknown) => live && setResult((prev) => (prev?.value.status === "ready" ? prev : { value: { status: "error", error: String(e) } })),
    );
    return () => {
      live = false;
    };
  }, [debounced, load]);

  return { ...(result?.value ?? { status: "loading" }), reload: () => setAttempt((a) => a + 1) };
}

const STEP_ICON: Record<PlanNodeStatus, typeof CheckIcon> = { done: CheckIcon, current: CircleDotIcon, pending: CircleIcon };

function PlanSteps({ plan }: { plan: LessonPlan }) {
  return (
    <ol className="space-y-1.5 text-sm">
      {plan.nodes.map((n) => {
        const Icon = STEP_ICON[n.status];
        return (
          <li key={n.key} className={cn("flex items-center gap-2", n.status === "pending" && "text-muted-foreground")} aria-current={n.status === "current" ? "step" : undefined}>
            <Icon className={cn("size-4 shrink-0", n.status === "done" && "text-success", n.status === "current" && "text-primary")} aria-hidden />
            <span className={cn(n.status === "current" && "font-medium")}>{n.label}</span>
            {n.key === plan.goalKey ? <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-[0.7rem] text-accent-foreground">Goal</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function SessionGraph({ conceptIds, refreshKey, load }: { conceptIds: string[]; refreshKey: string; load: LoadSubgraph }) {
  const graph = useSubgraph(conceptIds, refreshKey, load);
  if (conceptIds.length === 0) {
    return (
      <EmptyState icon={<NetworkIcon />} title="Nothing here yet">
        Once there&apos;s a plan, you&apos;ll see how its ideas connect to what you already know, and watch them light up as you learn.
      </EmptyState>
    );
  }
  if (graph.status === "error") return <LoadError what="your graph" onRetry={graph.reload} />;
  if (graph.status === "loading") return <div className="h-80 animate-pulse rounded-xl bg-muted/50" role="status" aria-label="Loading your graph" />;
  return <KnowledgeGraph view={graph.data} legend="below" className="h-[28rem]" />;
}

export type SidePanelProps = { plan: LessonPlan | null; refreshKey: string; loadSubgraph: LoadSubgraph };

export function SidePanel({ plan, refreshKey, loadSubgraph }: SidePanelProps) {
  const conceptIds = plan ? plan.nodes.map((n) => n.conceptId as string) : [];
  return (
    <Tabs defaultValue="plan" className="gap-4">
      <TabsList className="w-full">
        <TabsTrigger value="plan">
          <MapIcon aria-hidden />
          Lesson plan
        </TabsTrigger>
        <TabsTrigger value="graph">
          <NetworkIcon aria-hidden />
          Your graph
        </TabsTrigger>
      </TabsList>
      <TabsContent value="plan" className="space-y-4">
        {plan ? (
          <>
            <div className="rounded-xl border bg-card p-2">
              <PlanDag plan={plan} className="h-72" />
            </div>
            <PlanSteps plan={plan} />
          </>
        ) : (
          <EmptyState icon={<MapIcon />} title="Your plan comes next">
            After a few warm-up questions to see what you already know, your tutor will map a path from there to your goal.
          </EmptyState>
        )}
      </TabsContent>
      <TabsContent value="graph">
        <SessionGraph conceptIds={conceptIds} refreshKey={refreshKey} load={loadSubgraph} />
      </TabsContent>
    </Tabs>
  );
}
