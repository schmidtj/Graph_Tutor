import { stats } from "@/lib/srs/srs";

export const runtime = "nodejs";

export async function GET() {
  return Response.json(await stats());
}
