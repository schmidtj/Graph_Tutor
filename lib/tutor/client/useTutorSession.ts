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

const RESUME_POLL_MS = 2000;

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `${response.status} ${response.statusText}`;
}

async function fetchSession(sessionId: SessionId): Promise<SessionPayload> {
  const response = await fetch(`/api/sessions/${sessionId}`);
  if (!response.ok) throw new Error(await errorOf(response));
  return (await response.json()) as SessionPayload;
}

export function useTutorSession(sessionId: SessionId): TutorSession {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** The page was opened while a turn it didn't start is still running server-side. */
  const [resuming, setResuming] = useState(false);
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

  const apply = useCallback(
    (payload: SessionPayload) => {
      setMessages(payload.messages);
      setLoaded({ goal: payload.goal, phase: payload.phase, plan: payload.plan });
      setResuming(payload.turnRunning);
    },
    [setMessages],
  );

  useEffect(() => {
    if (loadedFor.current === sessionId) return;
    loadedFor.current = sessionId;
    fetchSession(sessionId)
      .then((payload) => {
        apply(payload);
        if (payload.messages.length === 0 && !payload.turnRunning) void sendMessage({ text: payload.goal });
      })
      .catch((cause: unknown) => setLoadError(cause instanceof Error ? cause.message : String(cause)));
  }, [sessionId, apply, sendMessage]);

  useEffect(() => {
    if (!resuming) return;
    const id = window.setInterval(() => {
      fetchSession(sessionId).then((payload) => !payload.turnRunning && apply(payload), () => {});
    }, RESUME_POLL_MS);
    return () => window.clearInterval(id);
  }, [resuming, sessionId, apply]);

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
        : resuming || status === "submitted" || status === "streaming"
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
