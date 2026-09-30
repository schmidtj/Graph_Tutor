"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, BrainIcon, CalendarCheckIcon, Loader2Icon, NetworkIcon, SparklesIcon } from "lucide-react";
import { LoadError } from "@/components/EmptyState";
import { StatusDot } from "@/components/graph/MasteryLegend";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReviewStats, SessionSummary } from "@/lib/api-types";
import type { GraphView } from "@/lib/domain";
import { useJson } from "@/lib/ui/api";
import { relativeTime } from "@/lib/ui/format";
import { countByStatus } from "@/lib/ui/graphElements";
import { GRAPH_PALETTES, MASTERY_COPY, MASTERY_STATUSES } from "@/lib/ui/palette";
import { PHASE_COPY } from "@/lib/ui/phases";
import { useStartSession } from "@/lib/ui/useStartSession";
import { cn } from "@/lib/utils";

const EXAMPLE_GOALS = [
  "What is a derivative, really?",
  "How do vaccines train the immune system?",
  "How does TCP make sure data arrives?",
  "Why does compound interest grow so fast?",
];

const METHOD = [
  { title: "Finds your edge", text: "A few quick questions show what you already know, so nothing is too easy or too hard." },
  { title: "Plans a path", text: "It maps the ideas between your foundations and your goal, and you approve the plan." },
  { title: "Teaches step by step", text: "Each idea builds on the last and is checked with a question before moving on." },
  { title: "Remembers", text: "What you learn is saved to your graph, and short reviews keep it fresh." },
];

function Hero() {
  const [goal, setGoal] = useState("");
  const { start, pendingGoal } = useStartSession();

  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center pt-6 pb-4 text-center sm:pt-12">
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">What do you want to learn?</h1>
      <p className="mt-3 max-w-lg text-muted-foreground text-pretty">
        Name a goal. Your tutor starts from what you already know and builds from there, one step at a time.
      </p>
      <form
        className="mt-8 flex w-full items-center gap-2 rounded-2xl border bg-card p-2 shadow-sm transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
        onSubmit={(e) => {
          e.preventDefault();
          void start(goal);
        }}
      >
        <label htmlFor="goal" className="sr-only">
          Your learning goal
        </label>
        <input
          id="goal"
          autoFocus
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="e.g. How do neural networks learn?"
          className="h-12 min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-muted-foreground"
        />
        <Button type="submit" size="lg" className="h-11 rounded-xl px-4" disabled={!goal.trim() || pendingGoal !== null}>
          {pendingGoal ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
          Start
        </Button>
      </form>
      <ul className="mt-4 flex flex-wrap justify-center gap-2" aria-label="Example goals">
        {EXAMPLE_GOALS.map((g) => (
          <li key={g}>
            <button
              type="button"
              disabled={pendingGoal !== null}
              onClick={() => void start(g)}
              className="rounded-full border bg-background px-3 py-1.5 text-sm text-muted-foreground transition-colors outline-none hover:border-primary/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
            >
              {pendingGoal === g ? <Loader2Icon className="mr-1.5 inline size-3.5 animate-spin" aria-hidden /> : null}
              {g}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Panel({ title, icon, action, children, className }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("flex flex-col gap-4 rounded-2xl border bg-card p-5", className)}>
      <header className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground [&_svg]:size-4">
          {icon}
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function ReviewsCard() {
  const stats = useJson<ReviewStats>("/api/review/stats");
  return (
    <Panel title="Reviews" icon={<CalendarCheckIcon />}>
      {stats.status === "loading" ? <Skeleton className="h-16 w-full" /> : null}
      {stats.status === "error" ? <LoadError what="your reviews" onRetry={stats.reload} /> : null}
      {stats.status === "ready" ? (
        stats.data.dueCount > 0 ? (
          <div className="flex items-end justify-between gap-4">
            <p>
              <span className="block text-4xl font-semibold tabular-nums">{stats.data.dueCount}</span>
              <span className="text-sm text-muted-foreground">{stats.data.dueCount === 1 ? "idea is" : "ideas are"} ready for a quick review</span>
            </p>
            <Button nativeButton={false} render={<Link href="/review" />}>
              Review now
              <ArrowRightIcon />
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {stats.data.solidCount > 0 ? "All caught up. Nothing to review today." : "Once you've learned a few ideas, short reviews will show up here to keep them fresh."}
          </p>
        )
      ) : null}
    </Panel>
  );
}

function StatusBar({ counts, total }: { counts: ReturnType<typeof countByStatus>; total: number }) {
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      {MASTERY_STATUSES.filter((s) => counts[s] > 0).map((s) => (
        <span
          key={s}
          className="h-full bg-(--f) dark:bg-(--fd)"
          style={{ width: `${(counts[s] / total) * 100}%`, "--f": GRAPH_PALETTES.light.tones[s].border, "--fd": GRAPH_PALETTES.dark.tones[s].border } as CSSProperties}
        />
      ))}
    </div>
  );
}

function GraphCard() {
  const graph = useJson<GraphView>("/api/graph");
  return (
    <Panel
      title="Your graph"
      icon={<NetworkIcon />}
      action={
        <Link href="/graph" className="rounded text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
          Explore
        </Link>
      }
    >
      {graph.status === "loading" ? <Skeleton className="h-16 w-full" /> : null}
      {graph.status === "error" ? <LoadError what="your graph" onRetry={graph.reload} /> : null}
      {graph.status === "ready" ? <GraphSummary view={graph.data} /> : null}
    </Panel>
  );
}

function GraphSummary({ view }: { view: GraphView }) {
  const total = view.nodes.length;
  if (total === 0) return <p className="text-sm text-muted-foreground">Every idea you learn or get tested on will appear here, connected to what it builds on.</p>;
  const counts = countByStatus(view);
  return (
    <div className="space-y-3">
      <p>
        <span className="text-4xl font-semibold tabular-nums">{total}</span>{" "}
        <span className="text-sm text-muted-foreground">
          ideas, {counts.solid} solid, across {new Set(view.nodes.map((n) => n.domain)).size} topics
        </span>
      </p>
      <StatusBar counts={counts} total={total} />
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {MASTERY_STATUSES.filter((s) => counts[s] > 0).map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <StatusDot status={s} className="size-2.5" />
            {MASTERY_COPY[s].label} {counts[s]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="rounded-2xl border border-dashed p-6">
      <h2 id="how-title" className="flex items-center gap-2 font-medium">
        <BrainIcon className="size-4 text-primary" aria-hidden />
        How your tutor works
      </h2>
      <ol className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {METHOD.map((m, i) => (
          <li key={m.title} className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="flex size-5 items-center justify-center rounded-full bg-accent text-[0.7rem] text-accent-foreground">{i + 1}</span>
              {m.title}
            </p>
            <p className="text-sm text-muted-foreground">{m.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function RecentSessions() {
  const sessions = useJson<SessionSummary[]>("/api/sessions");
  const [now] = useState(() => Date.now());
  if (sessions.status === "ready" && sessions.data.length === 0) return <HowItWorks />;
  return (
    <Panel title="Recent lessons" icon={<SparklesIcon />}>
      {sessions.status === "loading" ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : null}
      {sessions.status === "error" ? <LoadError what="your lessons" onRetry={sessions.reload} /> : null}
      {sessions.status === "ready" ? (
        <ul className="-mx-2 divide-y">
          {[...sessions.data]
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, 8)
            .map((s) => (
              <li key={s.id}>
                <Link
                  href={`/session/${s.id}`}
                  className="group flex items-center gap-3 rounded-lg px-2 py-3 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{s.goal}</span>
                  <Badge variant={s.phase === "done" ? "secondary" : "outline"}>{PHASE_COPY[s.phase].name}</Badge>
                  <span className="hidden w-24 text-right text-xs text-muted-foreground sm:block">{relativeTime(s.updatedAt, now)}</span>
                  <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
        </ul>
      ) : null}
    </Panel>
  );
}

export function Dashboard() {
  return (
    <div className="flex flex-col gap-10">
      <Hero />
      <div className="grid gap-4 md:grid-cols-2">
        <ReviewsCard />
        <GraphCard />
      </div>
      <RecentSessions />
    </div>
  );
}
