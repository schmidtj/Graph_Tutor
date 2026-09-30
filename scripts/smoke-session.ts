import {
  generateId,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  readUIMessageStream,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import type { SessionPayload, SessionSummary } from "@/lib/api-types";
import type { Phase, PublicQuiz, QuizGrade } from "@/lib/domain";

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3012";
const GOAL = "I want an intuitive introduction to eigenvalues";
const MAX_TURNS = Number(process.env.SMOKE_MAX_TURNS ?? 60);

type ToolPart = Extract<UIMessage["parts"][number], { toolCallId: string }>;

let browserBytes = "";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function log(message: string) {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);
}

function brief(value: unknown): string {
  const text = JSON.stringify(value) ?? "";
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  assert(response.ok, `${init?.method ?? "GET"} ${path} returned ${response.status}: ${await response.clone().text()}`);
  return (await response.json()) as T;
}

function parseSse(raw: string): UIMessageChunk[] {
  return raw
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice(6)) as UIMessageChunk);
}

function assertAnswersSecret(raw: string, chunks: UIMessageChunk[]) {
  assert(!raw.includes('"correctAnswer"'), "no correctAnswer key appears anywhere in the raw stream bytes");
  assert(!/ProviderMetadata|providerMetadata/.test(raw), "no provider metadata is streamed");
  const quizCalls = new Set<string>();
  for (const chunk of chunks) {
    assert(!chunk.type.startsWith("reasoning"), `reasoning chunks are not streamed (got ${chunk.type})`);
    if ((chunk.type === "tool-input-start" || chunk.type === "tool-input-available" || chunk.type === "tool-input-error") && chunk.toolName === "quiz") {
      quizCalls.add(chunk.toolCallId);
    }
    if (chunk.type === "tool-input-delta") {
      assert(!quizCalls.has(chunk.toolCallId), `quiz ${chunk.toolCallId} input deltas are not streamed`);
    }
    if ((chunk.type === "tool-input-available" || chunk.type === "tool-input-error") && chunk.toolName === "quiz") {
      const input = (chunk.input ?? {}) as Record<string, unknown>;
      assert(!("correctAnswer" in input), `quiz ${chunk.toolCallId} input has no correctAnswer key`);
      assert(!("explanation" in input), `quiz ${chunk.toolCallId} input has no explanation key`);
    }
  }
}

async function streamTurn(sessionId: string, message: UIMessage): Promise<UIMessage> {
  const response = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, message }),
    timeout: false,
  } as RequestInit);
  assert(response.ok, `POST /api/chat returned ${response.status}: ${await response.clone().text()}`);
  const raw = await response.text();
  browserBytes += raw;
  const chunks = parseSse(raw);
  assertAnswersSecret(raw, chunks);

  for (const chunk of chunks) {
    if (chunk.type === "tool-input-available") log(`tool call ${chunk.toolName} ${brief(chunk.input)}`);
    if (chunk.type === "tool-input-error") log(`tool input error ${chunk.toolName}: ${chunk.errorText}`);
    if (chunk.type === "tool-output-available") log(`tool output ${brief(chunk.output)}`);
    if (chunk.type === "tool-output-error") log(`tool error ${chunk.errorText}`);
    if (chunk.type === "error") log(`stream error ${chunk.errorText}`);
  }

  let assistant: UIMessage | undefined;
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  for await (const snapshot of readUIMessageStream({
    message: message.role === "assistant" ? structuredClone(message) : undefined,
    stream,
    terminateOnError: true,
  })) {
    assistant = snapshot;
  }
  assert(assistant, "the chat stream produced an assistant message");
  const newParts = assistant.parts.slice(message.role === "assistant" ? message.parts.length : 0);
  const text = newParts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" ").trim();
  if (text) log(`tutor: ${text.length > 300 ? `${text.slice(0, 300)}…` : text}`);
  return assistant;
}

async function answer(sessionId: string, part: ToolPart): Promise<unknown> {
  switch (getToolName(part)) {
    case "quiz": {
      const quiz = part.input as PublicQuiz;
      const grade = await json<QuizGrade>("/api/quiz/grade", {
        method: "POST",
        body: JSON.stringify({
          quizId: quiz.quizId,
          selected: [quiz.options[0].value],
          dontKnow: false,
          confidence: "sure",
          note: null,
          sessionId,
        }),
      });
      log(`answered quiz "${quiz.question}" with "${quiz.options[0].label}": ${grade.outcome.kind}`);
      const explanation = JSON.stringify(grade.explanation).slice(1, -1);
      assert(!browserBytes.includes(explanation), `the explanation of quiz ${quiz.quizId} never reached the browser before grading`);
      return { ...grade, confidence: "sure", note: null };
    }
    case "ask_user_question": {
      const input = part.input as { question: string; options: { label: string; value: string }[] };
      log(`answered question "${input.question}" with "${input.options[0].label}"`);
      return { selected: [input.options[0].value], freeText: null };
    }
    case "present_plan":
      log("approved the plan");
      return { approved: true };
    default:
      throw new Error(`unexpected client tool ${getToolName(part)}`);
  }
}

async function assertPayloadSecret(sessionId: string): Promise<SessionPayload> {
  const response = await fetch(`${BASE}/api/sessions/${sessionId}`);
  const raw = await response.text();
  browserBytes += raw;
  assert(response.ok, `GET /api/sessions/${sessionId} returned ${response.status}`);
  assert(!raw.includes('"correctAnswer"'), "the session payload never contains a correctAnswer key");
  assert(!/ProviderMetadata|providerMetadata|"reasoning"/.test(raw), "the session payload has no reasoning or provider metadata");
  return JSON.parse(raw) as SessionPayload;
}

async function main() {
  const session = await json<SessionSummary>("/api/sessions", { method: "POST", body: JSON.stringify({ goal: GOAL }) });
  log(`session ${session.id} created in phase ${session.phase}`);
  assert(session.phase === "probe", "a new session starts in probe");

  let phase: Phase = session.phase;
  let next: UIMessage = { id: generateId(), role: "user", parts: [{ type: "text", text: GOAL }] };

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    log(`turn ${turn}: sending ${next.role} message`);
    const assistant = await streamTurn(session.id, next);

    const payload = await assertPayloadSecret(session.id);
    if (payload.phase !== phase) {
      log(`PHASE ${phase} -> ${payload.phase}`);
      phase = payload.phase;
    }

    const completed = assistant.parts.find(
      (part) => isToolUIPart(part) && getToolName(part) === "complete_node" && part.state === "output-available",
    );
    if (completed && phase === "teach") {
      const output = (completed as ToolPart & { output: { label: string } }).output;
      log(`NODE COMPLETE: ${output.label}`);
      const exported = await fetch(`${BASE}/api/sessions/${session.id}/export`).then((r) => r.text());
      log(`export is ${exported.length} characters of Markdown`);
      log("SMOKE PASSED");
      return;
    }

    const pending = assistant.parts.filter(
      (part): part is ToolPart =>
        isToolUIPart(part) &&
        part.state === "input-available" &&
        ["quiz", "ask_user_question", "present_plan"].includes(getToolName(part)),
    );
    if (pending.length > 0) {
      const outputs = new Map<string, unknown>();
      for (const part of pending) outputs.set(part.toolCallId, await answer(session.id, part));
      next = {
        ...assistant,
        parts: assistant.parts.map((part) =>
          isToolUIPart(part) && outputs.has(part.toolCallId)
            ? ({ ...part, state: "output-available", output: outputs.get(part.toolCallId) } as ToolPart)
            : part,
        ),
      };
    } else if (lastAssistantMessageIsCompleteWithToolCalls({ messages: [assistant] })) {
      next = assistant;
    } else {
      next = { id: generateId(), role: "user", parts: [{ type: "text", text: "Please continue." }] };
    }
  }
  throw new Error(`no node completed within ${MAX_TURNS} turns (phase ${phase})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
