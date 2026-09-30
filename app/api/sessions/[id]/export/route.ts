import { sessionMarkdown } from "@/lib/tutor/export";
import { getSession, loadMessages } from "@/lib/tutor/store";

export const runtime = "nodejs";

export async function GET(request: Request, ctx: RouteContext<"/api/sessions/[id]/export">) {
  const { id } = await ctx.params;
  const session = getSession(id);
  if (!session) return Response.json({ error: "session not found" }, { status: 404 });
  const markdown = sessionMarkdown(session, loadMessages(session.id), new URL(request.url).origin);
  const filename = session.goal.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "session";
  return new Response(markdown, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}.md"`,
    },
  });
}
