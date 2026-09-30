"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { SessionLayout } from "@/components/session/SessionLayout";
import type { ChatItem, TutorSession } from "@/lib/api-types";
import type { SessionId } from "@/lib/domain";
import { fakeAnswer, fixtureGraph, fixtureItems, fixturePlan } from "@/lib/ui/fixtures";

const STORY = ["p1", "u1", "a1", "quiz-graded", "quiz-wrong", "question-answered", "p2", "research-done", "plan-approved", "p3", "n1", "n2", "a-mermaid", "v-ready", "quiz-open"];

const initialItems = STORY.map((id) => fixtureItems.find((i) => i.id === id)).filter((i): i is ChatItem => i !== undefined);

function isWaiting(item: ChatItem): boolean {
  return (item.kind === "quiz" && item.grade === null) || (item.kind === "question" && item.result === null) || (item.kind === "plan" && item.result === null);
}

export function FixtureSession() {
  const [items, setItems] = useState(initialItems);
  const [status, setStatus] = useState<TutorSession["status"]>("ready");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = useCallback((id: string, patch: (item: ChatItem) => ChatItem) => setItems((all) => all.map((i) => (i.id === id ? patch(i) : i))), []);

  const session = useMemo<TutorSession>(
    () => ({
      status,
      error: null,
      goal: "What is a derivative, really?",
      phase: "teach",
      plan: fixturePlan,
      items,
      awaitingInteraction: items.some(isWaiting),
      send(text) {
        const id = `u-${Date.now()}`;
        setItems((all) => [...all, { kind: "user_text", id, text }, { kind: "assistant_text", id: `${id}-a`, markdown: "", streaming: true }]);
        setStatus("streaming");
        timer.current = setTimeout(() => {
          update(`${id}-a`, (i) => (i.kind === "assistant_text" ? { ...i, markdown: "Good question. Let's look at it through **slopes** first.", streaming: false } : i));
          setStatus("ready");
        }, 1800);
      },
      async answerQuiz(itemId, answer) {
        const item = items.find((i) => i.id === itemId);
        if (item?.kind !== "quiz" || !item.quiz) throw new Error("unknown quiz");
        const grade = await fakeAnswer(item.quiz.quizId)(answer);
        update(itemId, (i) => (i.kind === "quiz" ? { ...i, grade } : i));
        return grade;
      },
      answerQuestion: (itemId, result) => update(itemId, (i) => (i.kind === "question" ? { ...i, result } : i)),
      respondToPlan: (itemId, result) => update(itemId, (i) => (i.kind === "plan" ? { ...i, result } : i)),
      stop() {
        if (timer.current) clearTimeout(timer.current);
        setItems((all) => all.map((i) => (i.kind === "assistant_text" && i.streaming ? { ...i, streaming: false, markdown: i.markdown || "_Stopped._" } : i)));
        setStatus("ready");
      },
    }),
    [items, status, update],
  );

  return <SessionLayout sessionId={"s-fixture" as SessionId} session={session} loadSubgraph={async () => fixtureGraph} />;
}
