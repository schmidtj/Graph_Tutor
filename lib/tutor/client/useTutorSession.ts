"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from "ai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GradeQuizBody, SessionPayload, TutorSession } from "@/lib/api-types";
import type { QuizGrade, SessionId } from "@/lib/domain";
import {
  deriveSessionState,
  isAwaitingInteraction,
  toChatItems,
  type SessionState,
} from "@/lib/tutor/client/toChatItems";

type Loaded = SessionState & { goal: string };

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `${response.status} ${response.statusText}`;
}

export function useTutorSession(sessionId: SessionId): TutorSession {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadedFor = useRef<SessionId | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ messages }) => ({ body: { sessionId, message: messages.at(-1) } }),
      }),
    [sessionId],
  );

  const { messages, setMessages, sendMessage, addToolOutput, status, error, stop } = useChat({
    id: sessionId,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  });

  useEffect(() => {
    if (loadedFor.current === sessionId) return;
    loadedFor.current = sessionId;
    fetch(`/api/sessions/${sessionId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await errorOf(response));
        return (await response.json()) as SessionPayload;
      })
      .then((payload) => {
        setMessages(payload.messages);
        setLoaded({ goal: payload.goal, phase: payload.phase, plan: payload.plan });
        if (payload.messages.length === 0) void sendMessage({ text: payload.goal });
      })
      .catch((cause: unknown) => setLoadError(cause instanceof Error ? cause.message : String(cause)));
  }, [sessionId, setMessages, sendMessage]);

  const items = useMemo(() => toChatItems(messages), [messages]);
  const { phase, plan } = useMemo(
    () => deriveSessionState(messages, loaded ?? { phase: "probe", plan: null }),
    [messages, loaded],
  );

  const answerQuiz = useCallback<TutorSession["answerQuiz"]>(
    async (itemId, answer) => {
      const item = items.find((candidate) => candidate.kind === "quiz" && candidate.id === itemId);
      const quizId = item?.kind === "quiz" && item.quiz ? item.quiz.quizId : itemId;
      const body: GradeQuizBody = { ...answer, quizId, sessionId };
      const response = await fetch("/api/quiz/grade", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await errorOf(response));
      const grade = (await response.json()) as QuizGrade;
      void addToolOutput({
        tool: "quiz",
        toolCallId: itemId,
        output: { ...grade, confidence: answer.confidence, note: answer.note },
      });
      return grade;
    },
    [items, sessionId, addToolOutput],
  );

  const answerQuestion = useCallback<TutorSession["answerQuestion"]>(
    (itemId, result) => void addToolOutput({ tool: "ask_user_question", toolCallId: itemId, output: result }),
    [addToolOutput],
  );

  const respondToPlan = useCallback<TutorSession["respondToPlan"]>(
    (itemId, result) => void addToolOutput({ tool: "present_plan", toolCallId: itemId, output: result }),
    [addToolOutput],
  );

  const send = useCallback<TutorSession["send"]>((text) => void sendMessage({ text }), [sendMessage]);

  const sessionStatus: TutorSession["status"] =
    loadError || status === "error"
      ? "error"
      : !loaded
        ? "loading"
        : status === "submitted" || status === "streaming"
          ? "streaming"
          : "ready";

  return {
    status: sessionStatus,
    error: loadError ?? error?.message ?? null,
    goal: loaded?.goal ?? "",
    phase,
    plan,
    items,
    awaitingInteraction: isAwaitingInteraction(messages),
    send,
    answerQuiz,
    answerQuestion,
    respondToPlan,
    stop,
  };
}
