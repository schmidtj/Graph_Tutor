import fs from "node:fs/promises";
import path from "node:path";
import { visualsDir } from "@/lib/tutor/visualize";

export const runtime = "nodejs";

const FILE = /^[A-Za-z0-9_-]+\.png$/;

export async function GET(_request: Request, ctx: RouteContext<"/api/visuals/[file]">) {
  const { file } = await ctx.params;
  const dir = visualsDir();
  const target = path.resolve(dir, file);
  if (!FILE.test(file) || path.dirname(target) !== dir) return new Response("not found", { status: 404 });
  const png = await fs.readFile(target).catch(() => null);
  if (!png) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" },
  });
}
