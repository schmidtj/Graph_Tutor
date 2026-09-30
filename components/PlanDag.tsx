"use client";

import { useMemo } from "react";
import { CytoscapeCanvas } from "@/components/graph/CytoscapeCanvas";
import type { PlanNodeStatus } from "@/lib/domain";
import { planElements, type PlanShape } from "@/lib/ui/graphElements";
import { cn } from "@/lib/utils";

const STATUS_TEXT: Record<PlanNodeStatus, string> = { pending: "up next", current: "in progress", done: "done" };

export type PlanDagProps = { plan: PlanShape; className?: string };

export function PlanDag({ plan, className }: PlanDagProps) {
  const elements = useMemo(() => planElements(plan), [plan]);
  return (
    <div className={cn("relative h-64 w-full", className)}>
      <CytoscapeCanvas elements={elements} label="Lesson plan: each step builds toward the goal" />
      <ol className="sr-only">
        {plan.nodes.map((n) => (
          <li key={n.key}>
            {n.label}, {STATUS_TEXT[n.status]}
            {n.key === plan.goalKey ? ", the goal" : ""}
          </li>
        ))}
      </ol>
    </div>
  );
}
