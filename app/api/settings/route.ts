import { z } from "zod";
import { getSettings, putSettings } from "@/lib/settings";

export const runtime = "nodejs";

const settingsBody = z.object({
  models: z.object({
    tutor: z.string().min(1),
    researcher: z.string().min(1),
    canonicalizer: z.string().min(1),
    visual: z.string().min(1),
    vision: z.string().min(1),
  }),
  learningPhilosophy: z.string(),
});

export function GET() {
  return Response.json(getSettings());
}

export async function PUT(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = settingsBody.safeParse(json);
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  return Response.json(putSettings(parsed.data));
}
