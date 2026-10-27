"use client";

import type { ComponentType } from "react";
import { NodeEventDivider, PhaseDivider } from "@/components/chat/Dividers";
import { PlanCard } from "@/components/chat/PlanCard";
import { QuestionCard } from "@/components/chat/QuestionCard";
import { ResearchCard } from "@/components/chat/ResearchCard";
import { VisualCard } from "@/components/chat/VisualCard";
import { WidgetCard } from "@/components/chat/WidgetCard";
import { Markdown } from "@/components/Markdown";
import { QuizCard } from "@/components/QuizCard";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChatItem, TutorSession } from "@/lib/api-types";

export type ChatActions = Pick<TutorSession, "answerQuiz" | "answerQuestion" | "respondToPlan">;

type Kind = ChatItem["kind"];
export type ItemRendererProps<K extends Kind> = { item: Extract<ChatItem, { kind: K }>; actions: ChatActions; isLatest: boolean };

export const CHAT_RENDERERS: { [K in Kind]: ComponentType<ItemRendererProps<K>> } = {
  user_text: ({ item }) => (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-[0.95rem] whitespace-pre-wrap text-accent-foreground">
        {item.text}
      </p>
    </div>
  ),
  assistant_text: ({ item }) => <Markdown streaming={item.streaming}>{item.markdown}</Markdown>,
  quiz: ({ item, actions, isLatest }) =>
    item.quiz ? (
      <QuizCard quiz={item.quiz} grade={item.grade} onAnswer={(a) => actions.answerQuiz(item.id, a)} autoFocus={isLatest} />
    ) : (
      <div role="status" aria-label="Writing a question" className="space-y-3 rounded-2xl border bg-card p-6">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    ),
  question: ({ item, actions }) => (
    <QuestionCard input={item.input} result={item.result} onSubmit={(r) => actions.answerQuestion(item.id, r)} />
  ),
  plan: ({ item, actions }) => <PlanCard plan={item.plan} result={item.result} onRespond={(r) => actions.respondToPlan(item.id, r)} />,
  research: ({ item }) => <ResearchCard query={item.query} brief={item.brief} />,
  visual: ({ item }) => <VisualCard brief={item.brief} url={item.url} failed={item.failed} />,
  widget: ({ item }) => <WidgetCard brief={item.brief} url={item.url} failed={item.failed} />,
  phase_change: ({ item }) => <PhaseDivider phase={item.phase} />,
  node_event: ({ item }) => <NodeEventDivider label={item.label} event={item.event} />,
};

export function ChatItemView({ item, actions, isLatest }: { item: ChatItem; actions: ChatActions; isLatest: boolean }) {
  const Renderer = CHAT_RENDERERS[item.kind] as ComponentType<ItemRendererProps<Kind>>;
  return <Renderer item={item} actions={actions} isLatest={isLatest} />;
}
