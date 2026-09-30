"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, PartyPopperIcon } from "lucide-react";
import { EmptyState, LoadError } from "@/components/EmptyState";
import { StatusDot } from "@/components/graph/MasteryLegend";
import { QuizCard } from "@/components/QuizCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { GradeQuizBody, ReviewNext } from "@/lib/api-types";
import type { QuizGrade } from "@/lib/domain";
import { getJson, sendJson } from "@/lib/ui/api";
import { MASTERY_COPY } from "@/lib/ui/palette";

type Due = Extract<ReviewNext, { done: false }>;

type Step =
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "asking"; due: Due }
  | { name: "answered"; due: Due; grade: QuizGrade }
  | { name: "done" };

export function ReviewLoop() {
  const [step, setStep] = useState<Step>({ name: "loading" });
  const [reviewed, setReviewed] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    getJson<ReviewNext>("/api/review/next").then(
      (next) => live && setStep(next.done ? { name: "done" } : { name: "asking", due: next }),
      (e: unknown) => live && setStep({ name: "error", message: String(e) }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const next = useCallback(() => {
    setStep({ name: "loading" });
    setAttempt((a) => a + 1);
  }, []);

  useEffect(() => {
    if (step.name !== "answered") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "Enter" || e.repeat || t.tagName === "TEXTAREA" || t.tagName === "INPUT" || (t.tagName === "BUTTON" && !t.hasAttribute("data-review-next"))) return;
      e.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step.name, next]);

  const dueCount =
    step.name === "asking" ? step.due.dueCount : step.name === "answered" ? Math.max(0, step.due.dueCount - 1) : step.name === "done" ? 0 : null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Review</h1>
          <p className="mt-1 text-muted-foreground">Quick questions on ideas you&apos;ve learned, timed so they stick.</p>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {reviewed} reviewed{dueCount !== null ? `, ${dueCount} due` : ""}
        </p>
      </header>

      {step.name === "loading" ? (
        <div role="status" aria-label="Loading the next review" className="space-y-3 rounded-2xl border bg-card p-6">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      ) : null}

      {step.name === "error" ? <LoadError what="your next review" onRetry={next} /> : null}

      {step.name === "asking" || step.name === "answered" ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <StatusDot status={step.due.concept.status} />
            <span>
              <span className="font-medium text-foreground">{step.due.concept.name}</span> · {MASTERY_COPY[step.due.concept.status].label.toLowerCase()}
            </span>
          </p>
          <QuizCard
            key={step.due.quiz.quizId}
            quiz={step.due.quiz}
            grade={step.name === "answered" ? step.grade : null}
            autoFocus
            onAnswer={async (answer) => {
              const body: GradeQuizBody = { ...answer, quizId: step.due.quiz.quizId, sessionId: null };
              const grade = await sendJson<QuizGrade>("/api/quiz/grade", "POST", body);
              setReviewed((n) => n + 1);
              setStep({ name: "answered", due: step.due, grade });
              return grade;
            }}
          />
          {step.name === "answered" ? (
            <div className="flex animate-in items-center justify-end gap-3 fade-in-0">
              <span className="text-xs text-muted-foreground">Press Enter to continue</span>
              <Button onClick={next} autoFocus data-review-next>
                Next
                <ArrowRightIcon />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {step.name === "done" ? (
        <EmptyState
          icon={<PartyPopperIcon />}
          title={reviewed > 0 ? "All caught up" : "Nothing to review right now"}
          action={
            <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
              Back to dashboard
            </Button>
          }
        >
          {reviewed > 0
            ? `You reviewed ${reviewed} ${reviewed === 1 ? "idea" : "ideas"}. They'll come back when they're about to fade.`
            : "Reviews appear as the ideas you've learned start to fade. Come back later, or start a new lesson."}
        </EmptyState>
      ) : null}
    </div>
  );
}
