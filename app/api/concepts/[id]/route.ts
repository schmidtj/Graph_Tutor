import type { ConceptId } from "@/lib/domain";
import { kg } from "@/lib/kg/graph";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const detail = await kg.conceptDetail(id as ConceptId);
  if (!detail) return Response.json({ error: "Concept not found" }, { status: 404 });
  return Response.json(detail);
}
