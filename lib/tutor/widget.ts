import fs from "node:fs";
import path from "node:path";
import { generateText, Output, type ModelMessage, type UserContent } from "ai";
import { nanoid } from "nanoid";
import { modelFor } from "@/lib/ai/openrouter";
import { env } from "@/lib/env";
import { Verdict, type VisualResult } from "@/lib/tutor/visualize";
import { captureWidget, type Frame } from "@/lib/tutor/widgetBrowser";
import { STAGE_HEIGHT, STAGE_WIDTH, widgetDocument } from "@/lib/tutor/widgetDocument";

const MAX_ATTEMPTS = 3;

const WIDGET_MAKER = `# Interactive Visual Maker

You write a small JavaScript program that shows ONE idea as an animated and/or interactive picture for a learner. A teacher already decided the idea and wrote the brief; preserve it exactly. Above everything, **correctness**: the picture must never assert anything false, in any frame or at any slider setting.

## Where your code runs

A sandboxed page with no network, no imports, and no libraries. Plain browser JavaScript (a classic script, no top-level await, no modules). A ${STAGE_WIDTH}×${STAGE_HEIGHT} stage sits above a controls bar. Everything you draw uses stage coordinates: x from 0 to ${STAGE_WIDTH} rightwards, y from 0 to ${STAGE_HEIGHT} downwards. Plan a mapping from the idea's own coordinates to the stage before drawing, with margins.

A global \`viz\` helper is already defined:
- \`viz.canvas()\` → a CanvasRenderingContext2D for the full stage, already scaled for sharpness. Draw in stage coordinates.
- \`viz.svg()\` → an <svg> element with viewBox "0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}" filling the stage. Add children with document.createElementNS("http://www.w3.org/2000/svg", ...).
- \`viz.animate(draw, { duration, loop })\` → calls draw(t) every frame with t in seconds. Adds Play/Pause and Replay buttons. With a duration and loop: false it stops on the final frame. Without a duration it runs forever. draw must repaint the whole picture for time t (clear first). It starts paused when the learner prefers reduced motion.
- \`viz.slider({ label, min, max, step, value, format }, onChange)\` → adds a labelled slider and returns { value }. onChange(v) runs on every move. format(v) returns the text shown beside it.
- \`viz.button(text, onClick)\` → adds a button.
- \`viz.toStage(pointerEvent)\` → { x, y } in stage coordinates, for dragging. Listen for pointerdown/pointermove/pointerup on viz.stage.
- \`viz.width\`, \`viz.height\`, \`viz.stage\`, \`viz.reducedMotion\`.

## Make it teach

- Motion or interaction must reveal the idea: the thing that changes is the thing to understand. If nothing needs to move, the teacher should not have asked you.
- At most 3 controls. Every control visibly changes the picture, and every value it allows is drawn correctly.
- Show the numbers that matter as live labels when the brief involves quantities.
- Animations should be slow enough to follow, about 2 to 8 seconds per cycle.

## Style

White background, dark strokes, at most two accent colours. Labels at least 16px, placed clear of the lines they annotate. Nothing touches the stage edge. Sparse and large beats busy and tiny.

## Checking

Your page is run in a headless browser. Any error fails it. A reviewer sees the first view, two later moments if it animates, and each slider at its maximum, and checks them against the brief. If there are problems you get them back; fix every one and return the full corrected program.

## Output

Reply with only the JavaScript program, in one \`\`\`js fenced block. No HTML, no commentary.`;

const INSPECTOR = `You check an interactive teaching visual against the brief it was built from. You see captioned frames: the first view, later moments if it animates, and each slider at its maximum. Look at every frame critically:
- Is every coordinate, angle, direction, quantity, and label correct for the brief, in every frame? Re-derive values if unsure.
- Does the motion or slider change what the brief says should change, and only that?
- Are labels legible and clear of lines and each other? Is anything clipped or cramped?
- Would a learner instantly read the intended idea?
- Does it show anything the brief did not ask for?
Set ok to true only if every frame is correct and clean. Otherwise list each concrete problem, the frame it appears in, and how to fix it.`;

export function extractScript(text: string): string | null {
  const fenced = text.match(/```(?:js|javascript)?\s*\n([\s\S]*?)```/i);
  const code = (fenced ? fenced[1] : text).trim();
  return code.length > 0 && !code.startsWith("<") ? code : null;
}

/** Compiles without running, to report syntax errors before paying for a browser run. */
export function syntaxError(code: string): string | null {
  try {
    new Function(code);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function widgetsDir(): string {
  return path.resolve(env.DATA_DIR, "widgets");
}

function save(html: string): string {
  const id = nanoid();
  fs.mkdirSync(widgetsDir(), { recursive: true });
  fs.writeFileSync(path.join(widgetsDir(), `${id}.html`), html);
  return `/api/widgets/${id}.html`;
}

async function inspect(brief: string, frames: Frame[]) {
  const content: UserContent = [{ type: "text", text: `Brief:\n${brief}` }];
  for (const frame of frames) {
    content.push({ type: "text", text: `Frame: ${frame.caption}` }, { type: "file", mediaType: "image/png", data: frame.png });
  }
  const { output } = await generateText({
    model: modelFor("vision"),
    instructions: INSPECTOR,
    output: Output.object({ schema: Verdict }),
    messages: [{ role: "user", content }],
  });
  return output;
}

export async function buildWidget(brief: string): Promise<VisualResult> {
  const messages: ModelMessage[] = [{ role: "user", content: `Brief:\n${brief}` }];
  const retry = (content: string) => messages.push({ role: "user", content });
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const draft = await generateText({ model: modelFor("visual"), instructions: WIDGET_MAKER, messages });
    messages.push({ role: "assistant", content: draft.text });
    const code = extractScript(draft.text);
    if (!code) {
      retry("Your reply contained no JavaScript program. Reply with the full program in one ```js block.");
      continue;
    }
    const syntax = syntaxError(code);
    if (syntax) {
      retry(`The program has a syntax error: ${syntax}. Return the full corrected program.`);
      continue;
    }
    const html = widgetDocument(code, brief);
    const capture = await captureWidget(html);
    if (capture.errors.length) {
      retry(`Running the program produced errors:\n${capture.errors.map((e) => `- ${e}`).join("\n")}\nReturn the full corrected program.`);
      continue;
    }
    const verdict = await inspect(brief, capture.frames);
    if (verdict.ok) return { url: save(html) };
    retry(
      `A reviewer looked at the frames and found these problems:\n${verdict.problems.map((p) => `- ${p}`).join("\n")}\nReturn the full corrected program.`,
    );
  }
  return { failed: true };
}
