import { z } from "zod";
import type { ModelOption } from "@/lib/api-types";
import { env } from "@/lib/env";

export const runtime = "nodejs";

const TEN_MINUTES = 10 * 60 * 1000;

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  architecture: z
    .object({
      input_modalities: z.array(z.string()).optional(),
    })
    .optional(),
});

const listSchema = z.object({
  data: z.array(modelSchema),
});

const globalForModels = globalThis as typeof globalThis & {
  __openRouterModels?: { at: number; models: ModelOption[] };
};

export async function GET() {
  const cached = globalForModels.__openRouterModels;
  if (cached && Date.now() - cached.at < TEN_MINUTES) return Response.json(cached.models);

  const response = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
  });
  if (!response.ok) {
    return Response.json({ error: `OpenRouter models returned ${response.status}` }, { status: 502 });
  }
  const parsed = listSchema.safeParse(await response.json());
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 502 });

  const models = parsed.data.data.map((model) => ({
    id: model.id,
    name: model.name,
    supportsImages: (model.architecture?.input_modalities ?? []).includes("image"),
  }));
  globalForModels.__openRouterModels = { at: Date.now(), models };
  return Response.json(models);
}
