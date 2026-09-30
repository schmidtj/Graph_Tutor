"use client";

import { useState } from "react";
import { CheckCircle2Icon, MapIcon, PencilLineIcon } from "lucide-react";
import { Markdown } from "@/components/Markdown";
import { PlanDag } from "@/components/PlanDag";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { LessonPlan, PresentPlanResult } from "@/lib/domain";

export type PlanCardProps = {
  plan: LessonPlan | null;
  result: PresentPlanResult | null;
  onRespond: (result: PresentPlanResult) => void;
};

export function PlanCard({ plan, result, onRespond }: PlanCardProps) {
  const [sent, setSent] = useState<PresentPlanResult | null>(null);
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState("");
  const response = result ?? sent;

  function respond(r: PresentPlanResult) {
    setSent(r);
    onRespond(r);
  }

  if (!plan) {
    return (
      <section aria-label="Lesson plan" className="space-y-3 rounded-2xl border bg-card p-6" role="status">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MapIcon className="size-4" aria-hidden />
          Sketching your lesson plan…
        </p>
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </section>
    );
  }

  return (
    <section
      aria-label="Proposed lesson plan"
      data-awaiting={response ? undefined : "true"}
      tabIndex={-1}
      className="rounded-2xl border bg-card p-5 shadow-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:p-6"
    >
      <p className="mb-3 flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <MapIcon className="size-3.5" aria-hidden />
        Your lesson plan
      </p>
      <Markdown>{plan.approach}</Markdown>
      <div className="mt-4 rounded-xl border bg-background/60 p-2">
        <PlanDag plan={plan} className="h-72" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Each step builds on the ones above it. The outlined step is where you&apos;re headed.</p>

      {response ? (
        <div role="status" className="mt-5 border-t pt-4 text-sm">
          {response.approved ? (
            <p className="flex items-center gap-2 font-medium text-success">
              <CheckCircle2Icon className="size-4" aria-hidden />
              Plan approved. Let&apos;s begin.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="flex items-center gap-2 font-medium">
                <PencilLineIcon className="size-4" aria-hidden />
                You asked for changes
              </p>
              <p className="rounded-xl bg-muted/60 px-3.5 py-2.5">{response.feedback}</p>
            </div>
          )}
        </div>
      ) : revising ? (
        <form
          className="mt-5 space-y-3 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (feedback.trim()) respond({ approved: false, feedback: feedback.trim() });
          }}
        >
          <Textarea
            autoFocus
            aria-label="What should change?"
            placeholder="What should change? For example: I already know limits, skip ahead."
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRevising(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!feedback.trim()}>
              Send feedback
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={() => setRevising(true)}>
            Request changes
          </Button>
          <Button onClick={() => respond({ approved: true })}>Looks good, start</Button>
        </div>
      )}
    </section>
  );
}
