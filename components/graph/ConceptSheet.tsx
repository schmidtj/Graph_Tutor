"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CheckIcon, CircleHelpIcon, GraduationCapIcon, Loader2Icon, XIcon } from "lucide-react";
import { LoadError } from "@/components/EmptyState";
import { StatusDot } from "@/components/graph/MasteryLegend";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { Concept, ConceptDetail, ConceptId, QuizOutcome } from "@/lib/domain";
import { useJson } from "@/lib/ui/api";
import { percent, relativeTime } from "@/lib/ui/format";
import { MASTERY_COPY } from "@/lib/ui/palette";
import { useStartSession } from "@/lib/ui/useStartSession";

const OUTCOME: Record<QuizOutcome["kind"], { label: string; icon: ReactNode }> = {
  correct: { label: "Got it right", icon: <CheckIcon className="size-4 text-success" aria-hidden /> },
  wrong: { label: "Missed it", icon: <XIcon className="size-4 text-destructive" aria-hidden /> },
  dont_know: { label: "Didn't know yet", icon: <CircleHelpIcon className="size-4 text-muted-foreground" aria-hidden /> },
};

const ROLE_LABEL = { probed: "Checked in", taught: "Taught in", reviewed: "Reviewed in" } as const;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

function ConceptLinks({ concepts, empty, onNavigate }: { concepts: Concept[]; empty: string; onNavigate: (id: ConceptId) => void }) {
  if (concepts.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {concepts.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => onNavigate(c.id)}
            className="rounded-full border bg-background px-2.5 py-1 text-sm outline-none hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {c.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Detail({ detail, onNavigate }: { detail: ConceptDetail; onNavigate: (id: ConceptId) => void }) {
  const { start, pendingGoal } = useStartSession();
  const [now] = useState(() => Date.now());
  const goal = `Teach me: ${detail.name}`;
  return (
    <div className="flex flex-col gap-6 px-4 pb-6">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm">
          <StatusDot status={detail.status} />
          <span className="font-medium">{MASTERY_COPY[detail.status].label}</span>
          <span className="ml-auto text-muted-foreground tabular-nums">{percent(detail.state.mastery)}</span>
        </div>
        <Progress value={Math.round(detail.state.mastery * 100)} aria-label={`Mastery ${percent(detail.state.mastery)}`} />
        <p className="text-xs text-muted-foreground">{MASTERY_COPY[detail.status].hint}</p>
      </div>

      {detail.statement ? <Markdown className="text-[0.95rem]">{detail.statement}</Markdown> : null}

      <Button onClick={() => void start(goal)} disabled={pendingGoal !== null} className="self-start">
        {pendingGoal ? <Loader2Icon className="animate-spin" /> : <GraduationCapIcon />}
        Teach me this
      </Button>

      <Block title="Builds on">
        <ConceptLinks concepts={detail.dependsOn} empty="Nothing. This is a starting point." onNavigate={onNavigate} />
      </Block>
      <Block title="Leads to">
        <ConceptLinks concepts={detail.dependents} empty="Nothing yet." onNavigate={onNavigate} />
      </Block>

      {detail.misconceptions.length > 0 ? (
        <Block title="Common mix-ups to watch for">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {detail.misconceptions.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Block>
      ) : null}

      <Block title="Quiz history">
        {detail.attempts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No quizzes yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border text-sm">
            {[...detail.attempts]
              .sort((a, b) => b.createdAt - a.createdAt)
              .map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-3 py-2">
                  {OUTCOME[a.outcome.kind].icon}
                  <span>{OUTCOME[a.outcome.kind].label}</span>
                  {a.confidence ? <span className="text-xs text-muted-foreground">({a.confidence === "sure" ? "felt sure" : "was guessing"})</span> : null}
                  <span className="ml-auto text-xs text-muted-foreground">{relativeTime(a.createdAt, now)}</span>
                </li>
              ))}
          </ul>
        )}
      </Block>

      <Block title="Lessons">
        {detail.sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not part of a lesson yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {detail.sessions.map((s) => (
              <li key={`${s.id}-${s.role}`}>
                <span className="text-muted-foreground">{ROLE_LABEL[s.role]} </span>
                <Link href={`/session/${s.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                  {s.goal}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  );
}

export type ConceptSheetProps = {
  conceptId: ConceptId | null;
  onNavigate: (id: ConceptId) => void;
  onClose: () => void;
};

export function ConceptSheet({ conceptId, onNavigate, onClose }: ConceptSheetProps) {
  const detail = useJson<ConceptDetail>(conceptId ? `/api/concepts/${encodeURIComponent(conceptId)}` : null);
  const ready = detail.status === "ready" ? detail.data : null;
  return (
    <Sheet open={conceptId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="pr-12">
          {ready ? (
            <>
              <SheetTitle className="text-lg">{ready.name}</SheetTitle>
              <SheetDescription className="flex flex-wrap gap-1.5">
                <Badge variant="secondary">{ready.domain}</Badge>
                {ready.aliases.map((a) => (
                  <Badge key={a} variant="outline">
                    {a}
                  </Badge>
                ))}
              </SheetDescription>
            </>
          ) : (
            <>
              <SheetTitle className="sr-only">Idea details</SheetTitle>
              <Skeleton className="h-6 w-40" />
            </>
          )}
        </SheetHeader>
        {detail.status === "loading" ? (
          <div className="space-y-3 px-4">
            <Skeleton className="h-2 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : null}
        {detail.status === "error" ? (
          <div className="px-4">
            <LoadError what="this idea" onRetry={detail.reload} />
          </div>
        ) : null}
        {ready ? <Detail detail={ready} onNavigate={onNavigate} /> : null}
      </SheetContent>
    </Sheet>
  );
}
