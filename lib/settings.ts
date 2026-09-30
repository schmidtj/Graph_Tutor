import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { settings } from "@/lib/db/schema";
import { DEFAULT_MODELS, type ModelRole, type Settings } from "@/lib/domain";

const SETTINGS_KEY = "settings";

const settingsSchema = z.object({
  models: z.object({
    tutor: z.string().min(1),
    researcher: z.string().min(1),
    canonicalizer: z.string().min(1),
    visual: z.string().min(1),
    vision: z.string().min(1),
  } satisfies Record<ModelRole, z.ZodString>),
  learningPhilosophy: z.string(),
});

function defaultSettings(): Settings {
  return {
    models: { ...DEFAULT_MODELS },
    learningPhilosophy: "",
  };
}

export function getSettings(): Settings {
  const row = getDb().select().from(settings).where(eq(settings.key, SETTINGS_KEY)).get();
  if (!row) return defaultSettings();
  return settingsSchema.parse(row.value);
}

export function putSettings(next: Settings): Settings {
  const value = settingsSchema.parse(next);
  getDb()
    .insert(settings)
    .values({ key: SETTINGS_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
  return value;
}
