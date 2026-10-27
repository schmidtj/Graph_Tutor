"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, DownloadIcon, Loader2Icon, PanelRightIcon } from "lucide-react";
import { toast } from "sonner";
import { ChatColumn } from "@/components/session/ChatColumn";
import { Composer } from "@/components/session/Composer";
import { PhaseStepper } from "@/components/session/PhaseStepper";
import { SidePanel, type LoadSubgraph } from "@/components/session/SidePanel";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { TutorSession } from "@/lib/api-types";
import type { GraphView, SessionId } from "@/lib/domain";
import { getJson } from "@/lib/ui/api";
import { PHASE_COPY } from "@/lib/ui/phases";
import { graphRefreshKey, slugify } from "@/lib/ui/session";

const fetchSubgraph: LoadSubgraph = (ids) => getJson<GraphView>(`/api/graph?ids=${ids.map(encodeURIComponent).join(",")}&hops=1`);

function ExportButton({ sessionId, goal }: { sessionId: SessionId; goal: string }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/export`);
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(new Blob([await res.text()], { type: "text/markdown" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `${slugify(goal)}.md` });
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Couldn't export this lesson. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" onClick={download} disabled={busy} aria-label="Export this lesson as Markdown">
      {busy ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
      <span className="hidden sm:inline">Export</span>
    </Button>
  );
}

function LessonComplete() {
  return (
    <section aria-label="Lesson complete" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5">
      <p className="flex items-center gap-2 text-sm">
        <CheckCircle2Icon className="size-4 shrink-0 text-success" aria-hidden />
        {PHASE_COPY.done.meaning}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" nativeButton={false} render={<Link href="/review" />}>
          Review
        </Button>
        <Button nativeButton={false} render={<Link href="/" />}>
          Back to dashboard
        </Button>
      </div>
    </section>
  );
}

function LoadingChat() {
  return (
    <div role="status" aria-label="Loading your lesson" className="space-y-4">
      <Skeleton className="ml-auto h-10 w-2/3 rounded-2xl" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-40 w-full rounded-2xl" />
    </div>
  );
}

export type SessionLayoutProps = { sessionId: SessionId; session: TutorSession; loadSubgraph?: LoadSubgraph };

export function SessionLayout({ sessionId, session, loadSubgraph = fetchSubgraph }: SessionLayoutProps) {
  const refreshKey = graphRefreshKey(session.items);
  const actions = useMemo(
    () => ({ answerQuiz: session.answerQuiz, answerQuestion: session.answerQuestion, respondToPlan: session.respondToPlan }),
    [session.answerQuiz, session.answerQuestion, session.respondToPlan],
  );
  const panel = <SidePanel plan={session.plan} refreshKey={refreshKey} loadSubgraph={loadSubgraph} />;
  const streaming = session.status === "streaming";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Your lesson</p>
          {session.status === "loading" && !session.goal ? (
            <Skeleton className="mt-2 h-7 w-72" />
          ) : (
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-balance">{session.goal}</h1>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Sheet>
            <SheetTrigger render={<Button variant="outline" className="lg:hidden" aria-label="Show lesson plan and your graph" />}>
              <PanelRightIcon />
              <span className="hidden sm:inline">Plan and graph</span>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
              <SheetHeader>
                <SheetTitle>Plan and graph</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">{panel}</div>
            </SheetContent>
          </Sheet>
          <ExportButton sessionId={sessionId} goal={session.goal} />
        </div>
      </header>

      <PhaseStepper phase={session.phase} />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col">
          {session.status === "loading" ? <LoadingChat /> : <ChatColumn items={session.items} actions={actions} streaming={streaming} />}
          {session.status === "error" ? (
            <div role="alert" className="mt-6 rounded-xl border border-destructive/30 bg-danger-soft px-4 py-3 text-sm">
              <p className="font-medium">Something interrupted your tutor.</p>
              <p className="text-muted-foreground">{session.error ?? "Please try sending your message again."}</p>
            </div>
          ) : null}
          {session.phase === "done" && !streaming ? <LessonComplete /> : null}
          <Composer streaming={streaming} awaitingInteraction={session.awaitingInteraction} onSend={session.send} onStop={session.stop} />
        </div>
        <aside aria-label="Lesson plan and your graph" className="hidden lg:block">
          <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto pb-4">{panel}</div>
        </aside>
      </div>
    </div>
  );
}
