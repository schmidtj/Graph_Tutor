import type { ChatItem } from "@/lib/api-types";

/** Changes only when something that moves mastery lands: a graded quiz or a finished or started step. */
export function graphRefreshKey(items: readonly ChatItem[]): string {
  return items
    .filter((i) => (i.kind === "quiz" && i.grade !== null) || i.kind === "node_event")
    .map((i) => i.id)
    .join(",");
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
