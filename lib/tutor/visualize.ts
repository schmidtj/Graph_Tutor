import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { generateText, Output, type ModelMessage } from "ai";
import { nanoid } from "nanoid";
import { z } from "zod";
import { modelFor } from "@/lib/ai/openrouter";
import { env } from "@/lib/env";

const MAX_ATTEMPTS = 3;

const SVG_MAKER = `# SVG Maker

You are a diagram author for spatial and geometric pictures. You receive a brief describing ONE idea that needs precise placement, and you return ONE clean, correct picture by hand-authoring SVG.

You do NOT decide *what* idea to show. The caller (a teacher) already decided that, and you must preserve it exactly. Your job is faithful, precise composition, and above everything **correctness**: the picture must not assert anything false. A right-angle mark on the wrong corner, a vector pointing the wrong way, a point plotted at the wrong coordinate is a failure even if it renders cleanly.

## Your superpower: exact control

You place every element at coordinates you choose, so what you write is exactly what appears. That precision is the reason to use SVG. It also means correctness is entirely on you: do the geometry deliberately.

## Workflow

1. **Plan the coordinate space.** Choose a viewBox and decide where each element sits before drawing. Leave margins so nothing touches the edge. Keep it to ONE idea and few elements.
2. **Write the source**: a complete <svg>…</svg> with explicit width, height, and viewBox, a white background rect, font-family="sans-serif", and font sizes large enough to read when embedded (at least 16 in a 600-wide viewBox).
3. Your SVG is rendered to a PNG and a reviewer looks at it against the brief. If the reviewer finds problems, you get them back. Fix every one and return the full corrected SVG.

## Output

Reply with exactly one complete SVG document and nothing else. No Markdown fences, no commentary.

## Guidelines

- **Correctness is non-negotiable.** Do the arithmetic and geometry deliberately; don't eyeball positions that need to be exact.
- **One idea, fewest elements.** Sparse and large beats busy and tiny.
- **Draw only what the brief specifies.** Don't invent data points, values, or shapes to fill space.
- **Keep type legible.** Labels sit off the lines they annotate so nothing overlaps.
- **Plain, clean styling.** Light background, dark strokes, one accent colour at most. This is an explanatory diagram, not art.
- No external references: no <image>, no web fonts, no scripts.`;

const INSPECTOR = `You check a rendered teaching diagram against the brief it was drawn from. Look at the image critically:
- Is every coordinate, angle, direction, and proportion correct for the brief? Re-derive the geometry if unsure.
- Are labels clear, not overlapping lines or each other?
- Is anything clipped, too small to read, or cramped?
- Would a learner instantly read the intended idea from this picture alone?
- Does it show anything the brief did not ask for?
Set ok to true only if the picture is correct and clean. Otherwise list each concrete problem and how to fix it.`;

export const Verdict = z.object({ ok: z.boolean(), problems: z.array(z.string()) });

export type VisualResult = { url: string } | { failed: true };

export function extractSvg(text: string): string | null {
  const match = text.match(/<svg[\s\S]*<\/svg>/i);
  return match ? match[0] : null;
}

export function renderSvg(svg: string): Buffer {
  return new Resvg(svg, {
    background: "white",
    fitTo: { mode: "width", value: 1200 },
    font: { loadSystemFonts: true, defaultFontFamily: "sans-serif" },
  })
    .render()
    .asPng();
}

async function inspect(brief: string, png: Buffer) {
  const { output } = await generateText({
    model: modelFor("vision"),
    instructions: INSPECTOR,
    output: Output.object({ schema: Verdict }),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `Brief:\n${brief}` },
          { type: "file", mediaType: "image/png", data: png },
        ],
      },
    ],
  });
  return output;
}

export function visualsDir(): string {
  return path.resolve(env.DATA_DIR, "visuals");
}

function save(png: Buffer): string {
  const id = nanoid();
  fs.mkdirSync(visualsDir(), { recursive: true });
  fs.writeFileSync(path.join(visualsDir(), `${id}.png`), png);
  return `/api/visuals/${id}.png`;
}

export async function visualize(brief: string): Promise<VisualResult> {
  const messages: ModelMessage[] = [{ role: "user", content: `Brief:\n${brief}` }];
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const draft = await generateText({ model: modelFor("visual"), instructions: SVG_MAKER, messages });
    messages.push({ role: "assistant", content: draft.text });
    const svg = extractSvg(draft.text);
    if (!svg) {
      messages.push({ role: "user", content: "Your reply contained no <svg> element. Reply with one complete SVG document." });
      continue;
    }
    let png: Buffer;
    try {
      png = renderSvg(svg);
    } catch (error) {
      messages.push({ role: "user", content: `The SVG failed to render: ${error instanceof Error ? error.message : String(error)}. Fix it.` });
      continue;
    }
    const verdict = await inspect(brief, png);
    if (verdict.ok) return { url: save(png) };
    messages.push({
      role: "user",
      content: `A reviewer looked at the rendered PNG and found these problems:\n${verdict.problems.map((p) => `- ${p}`).join("\n")}\nReturn the full corrected SVG.`,
    });
  }
  return { failed: true };
}
