"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ChatItemView, type ChatActions } from "@/components/chat/registry";
import { KnowledgeGraph } from "@/components/KnowledgeGraph";
import { PlanDag } from "@/components/PlanDag";
import { QuizCard } from "@/components/QuizCard";
import { PhaseStepper } from "@/components/session/PhaseStepper";
import { Button } from "@/components/ui/button";
import type { ConceptId } from "@/lib/domain";
import { fakeAnswer, fixtureGraph, fixtureItems, fixturePlan, fixtureQuizzes } from "@/lib/ui/fixtures";

const actions: ChatActions = {
  answerQuiz(itemId, answer) {
    const item = fixtureItems.find((i) => i.id === itemId);
    if (item?.kind !== "quiz" || !item.quiz) return Promise.reject(new Error("unknown quiz"));
    return fakeAnswer(item.quiz.quizId)(answer);
  },
  answerQuestion: () => undefined,
  respondToPlan: () => undefined,
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="space-y-4">
      <h2 id={`${id}-title`} className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function FixtureGallery() {
  const { resolvedTheme, setTheme } = useTheme();
  const [selected, setSelected] = useState<ConceptId | null>(null);
  const selectedName = fixtureGraph.nodes.find((n) => n.id === selected)?.name;

  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">UI fixtures</h1>
          <p className="text-sm text-muted-foreground">Every component, driven by literal data. Development only.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" nativeButton={false} render={<Link href="/dev/fixtures/session" />}>
            Full session page
          </Button>
          <Button variant="outline" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            Toggle light and dark
          </Button>
        </div>
        <nav aria-label="Pages on fixture data" className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="text-muted-foreground">Pages on fixture data:</span>
          {(["dashboard", "graph", "review", "settings"] as const).map((page) => (
            <Link key={page} href={`/dev/fixtures/pages/${page}`} className="text-primary capitalize underline-offset-4 hover:underline">
              {page}
            </Link>
          ))}
        </nav>
      </header>

      <Section id="stepper" title="Phase stepper">
        <PhaseStepper phase="plan" />
      </Section>

      <Section id="quiz-demo" title="Quiz, answer with the keyboard">
        <div className="max-w-2xl">
          <QuizCard quiz={fixtureQuizzes.secant} grade={null} onAnswer={fakeAnswer(fixtureQuizzes.secant.quizId)} />
        </div>
      </Section>

      <Section id="plan-dag" title="Plan DAG">
        <div className="rounded-2xl border bg-card p-3">
          <PlanDag plan={fixturePlan} className="h-80" />
        </div>
      </Section>

      <Section id="knowledge-graph" title="Knowledge graph, every status">
        <KnowledgeGraph view={fixtureGraph} selectedId={selected} onSelect={setSelected} className="h-[26rem]" />
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {selectedName ? `Selected: ${selectedName}` : "Click an idea to select it."}
        </p>
      </Section>

      <Section id="chat-items" title="Every chat item kind">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          {fixtureItems.map((item) => (
            <div key={item.id} className="space-y-1.5">
              <p className="font-mono text-[0.7rem] text-muted-foreground">
                {item.kind} · {item.id}
              </p>
              <ChatItemView item={item} actions={actions} isLatest={false} />
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
