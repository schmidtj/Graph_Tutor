"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { CreateSessionBody, SessionSummary } from "@/lib/api-types";
import { sendJson } from "@/lib/ui/api";

export function useStartSession() {
  const router = useRouter();
  const [pendingGoal, setPendingGoal] = useState<string | null>(null);

  async function start(goal: string) {
    const trimmed = goal.trim();
    if (!trimmed || pendingGoal) return;
    setPendingGoal(trimmed);
    try {
      const session = await sendJson<SessionSummary>("/api/sessions", "POST", { goal: trimmed } satisfies CreateSessionBody);
      router.push(`/session/${session.id}`);
    } catch {
      toast.error("Couldn't start that lesson. Please try again.");
      setPendingGoal(null);
    }
  }

  return { start, pendingGoal };
}
