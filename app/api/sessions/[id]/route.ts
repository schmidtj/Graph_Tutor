import type { SessionPayload } from "@/lib/api-types";
import { redactMessages } from "@/lib/tutor/redaction";
import { getSession, isTurnRunning, loadMessages } from "@/lib/tutor/store";

export const runtime = "nodejs";

export async function GET(_request: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const { id } = await ctx.params;
  const session = getSession(id);
  if (!session) return Response.json({ error: "session not found" }, { status: 404 });
  const payload: SessionPayload = {
    ...session,
    messages: redactMessages(loadMessages(session.id)),
    turnRunning: isTurnRunning(session.id),
  };
  return Response.json(payload);
}
