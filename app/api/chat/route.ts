import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { modelFor } from "@/lib/ai/openrouter";
import type { SessionId } from "@/lib/domain";
import { kg } from "@/lib/kg/graph";
import { getGrade } from "@/lib/quiz/quiz";
import { getSettings } from "@/lib/settings";
import { mergeIncomingMessage, type ClientToolOutput } from "@/lib/tutor/merge";
import { activeToolsFor, nextPhase } from "@/lib/tutor/phases";
import { draftPlanChunks } from "@/lib/tutor/plan";
import { redactQuizChunks, settleQuizChunks } from "@/lib/tutor/redaction";
import { getSession, isCurrentTurn, loadMessages, saveMessages, trackTurn, updateSession, type SessionRecord } from "@/lib/tutor/store";
import { buildSystemPrompt } from "@/lib/tutor/systemPrompt";
import { tutorTools } from "@/lib/tutor/tools";

export const runtime = "nodejs";
export const maxDuration = 600;

const Body = z.object({
  sessionId: z.string().min(1),
  message: z.object({
    id: z.string().min(1),
    role: z.enum(["user", "assistant"]),
    parts: z.array(z.looseObject({ type: z.string() })),
  }),
});

function incomingMessage(message: z.infer<typeof Body>["message"]): UIMessage {
  if (message.role === "assistant") return message as UIMessage;
  const parts = message.parts.flatMap((part) =>
    part.type === "text" && typeof part.text === "string" ? [{ type: "text" as const, text: part.text }] : [],
  );
  return { id: message.id, role: "user", parts };
}

function applyClientOutputs(session: SessionRecord, outputs: ClientToolOutput[]): SessionRecord {
  let next = session;
  for (const { toolName, output } of outputs) {
    if (toolName !== "present_plan") continue;
    if (!next.plan) throw new Error("present_plan was answered but no draft plan is stored");
    next = output.approved
      ? updateSession(next.id, { phase: nextPhase(next.phase, "plan_approved"), plan: { ...next.plan, approved: true } })
      : updateSession(next.id, { phase: nextPhase(next.phase, "plan_rejected") });
  }
  return next;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * What to look up in the graph. The goal alone is too coarse once teaching starts, so the
 * node being taught is included while it is current. That is what makes a mid-lesson
 * lookup find the earlier work the current step actually rests on.
 */
export function retrievalQuery(session: SessionRecord): string {
  const parts = [session.goal];
  const current = session.plan?.nodes.find((node) => node.status === "current");
  if (current) parts.push(`${current.label}. ${current.statement}`);
  return parts.join(" ");
}

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "expected {sessionId, message}" }, { status: 400 });

  const sessionId = body.data.sessionId as SessionId;
  const stored = getSession(sessionId);
  if (!stored) return Response.json({ error: "session not found" }, { status: 404 });

  const merged = mergeIncomingMessage(loadMessages(sessionId), incomingMessage(body.data.message), getGrade);
  if (!merged.ok) return Response.json({ error: merged.error }, { status: 400 });

  let session: SessionRecord;
  try {
    session = applyClientOutputs(stored, merged.outputs);
  } catch (error) {
    return Response.json({ error: errorText(error) }, { status: 409 });
  }

  let endTurn: () => void = () => {};
  const generation = trackTurn(sessionId, new Promise<void>((resolve) => (endTurn = resolve)));
  let drain: Promise<unknown> | undefined;
  try {
    saveMessages(sessionId, merged.messages);
    const settings = getSettings();
    // One retrieval per turn. A step re-runs inside the same turn would repeat the model
    // rerank for no new information, so the context is computed once and reused.
    let contextCache: { key: string; value: Awaited<ReturnType<typeof kg.learnerContext>> } | null = null;
    const contextFor = async (s: SessionRecord) => {
      const key = retrievalQuery(s);
      if (contextCache?.key === key) return contextCache.value;
      const value = await kg.learnerContext(key);
      contextCache = { key, value };
      return value;
    };
    const instructionsFor = async (s: SessionRecord) =>
      buildSystemPrompt({
        goal: s.goal,
        phase: s.phase,
        plan: s.plan,
        learnerContext: await contextFor(s),
        learningPhilosophy: settings.learningPhilosophy,
      });
    const tools = tutorTools(sessionId);

    const result = streamText({
      model: modelFor("tutor"),
      instructions: await instructionsFor(session),
      messages: await convertToModelMessages(merged.messages, { ignoreIncompleteToolCalls: true }),
      tools,
      activeTools: activeToolsFor(session.phase),
      prepareStep: async () => {
        const current = getSession(sessionId) ?? session;
        return { activeTools: activeToolsFor(current.phase), instructions: await instructionsFor(current) };
      },
      stopWhen: isStepCount(20),
    });

    const stream = createUIMessageStream({
      originalMessages: merged.messages,
      onError: errorText,
      execute: ({ writer }) => {
        writer.merge(
          toUIMessageStream({ stream: result.stream, tools, onError: errorText })
            .pipeThrough(draftPlanChunks(sessionId))
            .pipeThrough(settleQuizChunks(sessionId)),
        );
      },
      onEnd: ({ messages }) => {
        if (isCurrentTurn(sessionId, generation)) saveMessages(sessionId, messages);
      },
    });

    const [browser, server] = stream.pipeThrough(redactQuizChunks(sessionId)).tee();
    // Draining a server-side branch keeps the turn running, and onEnd persisting, after the browser disconnects.
    drain = server.pipeTo(new WritableStream());
    return createUIMessageStreamResponse({ stream: browser });
  } finally {
    void (drain ?? Promise.resolve()).then(endTurn, endTurn);
  }
}
