import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { ModelRole } from "@/lib/domain";
import { env } from "@/lib/env";
import { getSettings } from "@/lib/settings";

const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY, appName: "Graph Tutor", appUrl: "http://localhost/graph-tutor" });

export function modelFor(role: ModelRole) {
  return openrouter.chat(getSettings().models[role]);
}
