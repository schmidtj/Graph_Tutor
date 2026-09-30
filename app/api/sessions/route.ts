import { z } from "zod";
import { createSession, listSessions } from "@/lib/tutor/store";

export const runtime = "nodejs";

const Body = z.object({ goal: z.string().trim().min(1) });

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "expected {goal}" }, { status: 400 });
  return Response.json(createSession(body.data.goal), { status: 201 });
}

export async function GET() {
  return Response.json(listSessions());
}
