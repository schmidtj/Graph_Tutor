import type { ChatItem } from "@/lib/api-types";

/** Changes only when something that moves mastery lands: a graded quiz or a finished or started step. */
export function graphRefreshKey(items: readonly ChatItem[]): string {
  return items
    .filter((i) => (i.kind === "quiz" && i.grade !== null) || i.kind === "node_event")
    .map((i) => i.id)
    .join(",");
}

const THINKING_HINT = "Working out the next step. Longer turns usually mean fact-checking or planning.";

export function thinkingWait(elapsedSeconds: number): { label: string; hint: string | null } {
  return {
    label: `Thinking… ${elapsedSeconds}s`,
    hint: elapsedSeconds >= 15 ? THINKING_HINT : null,
  };
}

/** While a turn is streaming, `baseline` is the visible item ids from the moment it started. */
export function nextTurnWait(
  baseline: readonly string[] | null,
  streaming: boolean,
  visibleIds: readonly string[],
): { baseline: readonly string[] | null; waiting: boolean } {
  if (!streaming) return { baseline: null, waiting: false };
  const captured = baseline ?? visibleIds;
  return {
    baseline: captured,
    waiting: visibleIds.every((id) => captured.includes(id)),
  };
}

export function isNearBottom(m: { scrollTop: number; viewportHeight: number; scrollHeight: number }, threshold = 160): boolean {
  return m.scrollHeight - (m.scrollTop + m.viewportHeight) <= threshold;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "lesson"
  );
}
