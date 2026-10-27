import type { UIMessage } from "ai";
import { asc, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { SessionSummary } from "@/lib/api-types";
import { getDb } from "@/lib/db/client";
import { messages, sessions } from "@/lib/db/schema";
import type { LessonPlan, Phase, SessionId } from "@/lib/domain";

export type SessionRecord = SessionSummary & { plan: LessonPlan | null };

function toRecord(row: typeof sessions.$inferSelect): SessionRecord {
  return {
    id: row.id as SessionId,
    goal: row.goal,
    phase: row.phase,
    plan: row.plan ?? null,
    updatedAt: row.updatedAt,
  };
}

export function createSession(goal: string): SessionSummary {
  const now = Date.now();
  const id = nanoid() as SessionId;
  getDb().insert(sessions).values({ id, goal, phase: "probe", plan: null, createdAt: now, updatedAt: now }).run();
  return { id, goal, phase: "probe", updatedAt: now };
}

export function listSessions(): SessionSummary[] {
  return getDb()
    .select({ id: sessions.id, goal: sessions.goal, phase: sessions.phase, updatedAt: sessions.updatedAt })
    .from(sessions)
    .orderBy(desc(sessions.updatedAt))
    .all()
    .map((row) => ({ ...row, id: row.id as SessionId }));
}

export function getSession(id: string): SessionRecord | null {
  const row = getDb().select().from(sessions).where(eq(sessions.id, id)).get();
  return row ? toRecord(row) : null;
}

export function updateSession(id: SessionId, patch: { phase?: Phase; plan?: LessonPlan }): SessionRecord {
  getDb()
    .update(sessions)
    .set({ ...patch, updatedAt: Date.now() })
    .where(eq(sessions.id, id))
    .run();
  const record = getSession(id);
  if (!record) throw new Error(`session ${id} not found`);
  return record;
}

export function loadMessages(sessionId: SessionId): UIMessage[] {
  return getDb()
    .select({ message: messages.message })
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(asc(messages.position))
    .all()
    .map((row) => row.message);
}

type RunningTurn = { count: number; generation: number };

/** Turns outlive the request that started them, so this is per process, shared across route bundles. */
const globalForTurns = globalThis as typeof globalThis & { __runningTurns?: Map<SessionId, RunningTurn> };
const runningTurns = (globalForTurns.__runningTurns ??= new Map<SessionId, RunningTurn>());

function runningTurn(sessionId: SessionId): RunningTurn {
  const state = runningTurns.get(sessionId) ?? { count: 0, generation: 0 };
  runningTurns.set(sessionId, state);
  return state;
}

/**
 * Counts every in-flight turn for the session. The returned generation stays current
 * until a later turn starts, so an older turn can avoid overwriting that turn's messages.
 */
export function trackTurn(sessionId: SessionId, turn: Promise<unknown>): number {
  const state = runningTurn(sessionId);
  state.count += 1;
  state.generation += 1;
  const generation = state.generation;
  const done = () => {
    state.count -= 1;
    if (state.count < 0) state.count = 0;
  };
  void turn.then(done, done);
  return generation;
}

export function isTurnRunning(sessionId: SessionId): boolean {
  return (runningTurns.get(sessionId)?.count ?? 0) > 0;
}

export function isCurrentTurn(sessionId: SessionId, generation: number): boolean {
  return runningTurns.get(sessionId)?.generation === generation;
}

export function saveMessages(sessionId: SessionId, list: UIMessage[]): void {
  const db = getDb();
  db.transaction((tx) => {
    tx.delete(messages).where(eq(messages.sessionId, sessionId)).run();
    list.forEach((message, position) => {
      tx.insert(messages)
        .values({ id: `${sessionId}/${message.id}`, sessionId, position, message })
        .run();
    });
    tx.update(sessions).set({ updatedAt: Date.now() }).where(eq(sessions.id, sessionId)).run();
  });
}
