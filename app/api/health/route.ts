import { generateText } from "ai";
import { sql } from "drizzle-orm";
import { modelFor } from "@/lib/ai/openrouter";
import { getDb } from "@/lib/db/client";
import { cypher } from "@/lib/kg/ladybug";

export const runtime = "nodejs";

type SqliteHealth = { ok: true; tables: number } | { ok: false; error: string };
type GraphHealth = { ok: true; concepts: number } | { ok: false; error: string };
type OpenRouterHealth =
  | {
      ok: true;
      text: string;
      finishReason: string;
      outputTokens: number | null;
      id: string | null;
    }
  | { ok: false; error: string };

function failure(error: unknown): { ok: false; error: string } {
  return { ok: false, error: error instanceof Error ? error.message : String(error) };
}

function asCount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error("count was not a number");
}

export async function GET(request: Request) {
  let sqlite: SqliteHealth;
  try {
    const row = getDb().get<{ n: number }>(
      sql`SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
    );
    sqlite = { ok: true, tables: asCount(row?.n) };
  } catch (error) {
    sqlite = failure(error);
  }

  let graph: GraphHealth;
  try {
    const rows = await cypher<{ n: number | bigint }>("MATCH (c:Concept) RETURN count(c) AS n");
    graph = { ok: true, concepts: asCount(rows[0]?.n) };
  } catch (error) {
    graph = failure(error);
  }

  const body: {
    sqlite: SqliteHealth;
    graph: GraphHealth;
    openrouter?: OpenRouterHealth;
  } = { sqlite, graph };

  if (new URL(request.url).searchParams.get("llm") === "1") {
    try {
      const result = await generateText({
        model: modelFor("canonicalizer"),
        prompt: "Reply with the single word ok.",
        maxOutputTokens: 1,
      });
      body.openrouter = {
        ok: true,
        text: result.text,
        finishReason: result.finishReason,
        outputTokens: result.usage.outputTokens ?? null,
        id: result.response.id ?? null,
      };
    } catch (error) {
      body.openrouter = failure(error);
    }
  }

  const status = sqlite.ok && graph.ok && body.openrouter?.ok !== false ? 200 : 500;
  return Response.json(body, { status });
}
