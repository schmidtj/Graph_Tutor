import { z } from "zod";

const envSchema = z.object({
  OPENROUTER_API_KEY: z.string().min(1),
  DATA_DIR: z.string().min(1).default("./data"),
});

export const env = envSchema.parse({
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
  DATA_DIR: process.env.DATA_DIR,
});
