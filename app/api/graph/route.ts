import type { ConceptId } from "@/lib/domain";
import { kg } from "@/lib/kg/graph";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const idsParam = url.searchParams.get("ids");
  if (idsParam === null) return Response.json(await kg.fullGraph());

  const hopsRaw = url.searchParams.get("hops") ?? "1";
  const hops = Number(hopsRaw);
  if (!Number.isInteger(hops) || hops < 0) {
    return Response.json({ error: "hops must be a non-negative integer" }, { status: 400 });
  }
  const ids = idsParam
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .map((id) => id as ConceptId);
  return Response.json(await kg.subgraph(ids, hops));
}
