import fs from "node:fs/promises";
import path from "node:path";
import { widgetsDir } from "@/lib/tutor/widget";
import { WIDGET_CSP } from "@/lib/tutor/widgetDocument";

export const runtime = "nodejs";

const FILE = /^[A-Za-z0-9_-]+\.html$/;

export async function GET(_request: Request, ctx: RouteContext<"/api/widgets/[file]">) {
  const { file } = await ctx.params;
  const dir = widgetsDir();
  const target = path.resolve(dir, file);
  if (!FILE.test(file) || path.dirname(target) !== dir) return new Response("not found", { status: 404 });
  const html = await fs.readFile(target, "utf8").catch(() => null);
  if (html === null) return new Response("not found", { status: 404 });
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // The sandbox directive keeps the page in an opaque origin even when opened outside its iframe.
      "content-security-policy": `sandbox allow-scripts; ${WIDGET_CSP}`,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
