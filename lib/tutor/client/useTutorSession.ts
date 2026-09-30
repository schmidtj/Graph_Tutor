"use client";

import type { SessionId } from "@/lib/domain";
import type { TutorSession } from "@/lib/api-types";

export function useTutorSession(sessionId: SessionId): TutorSession {
  void sessionId;
  throw new Error("not implemented");
}
