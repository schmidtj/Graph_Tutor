import { chromium, type Browser, type BrowserContext } from "playwright-core";

const LOAD_TIMEOUT_MS = 5000;
const MAX_SLIDERS_CHECKED = 3;

export type Frame = { caption: string; png: Buffer };
export type Capture = { errors: string[]; frames: Frame[] };

const globalForBrowser = globalThis as typeof globalThis & { __widgetBrowser?: Promise<Browser> };

function browser(): Promise<Browser> {
  const existing = globalForBrowser.__widgetBrowser;
  if (existing) return existing;
  const launched = chromium.launch({ headless: true }).then((b) => {
    b.on("disconnected", () => {
      if (globalForBrowser.__widgetBrowser === launched) globalForBrowser.__widgetBrowser = undefined;
    });
    return b;
  });
  launched.catch(() => {
    if (globalForBrowser.__widgetBrowser === launched) globalForBrowser.__widgetBrowser = undefined;
  });
  globalForBrowser.__widgetBrowser = launched;
  return launched;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function captureFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const timedOut = error instanceof Error && (error.name === "TimeoutError" || /Timeout \d+ms exceeded/i.test(message));
  return timedOut
    ? `The page hung after loading and did not respond within ${LOAD_TIMEOUT_MS / 1000} s. Look for an infinite loop or blocking work after startup, such as inside a frame callback or timer.`
    : `Capturing the page failed: ${message}`;
}

/**
 * Runs a widget page offline and records what a learner would see: the first view, later
 * moments if it animates, and each slider at its maximum. Errors short-circuit the frames.
 */
export async function captureWidget(html: string): Promise<Capture> {
  const errors: string[] = [];
  const frames: Frame[] = [];
  let context: BrowserContext | undefined;
  try {
    context = await (await browser()).newContext({ viewport: { width: 760, height: 640 }, deviceScaleFactor: 1 });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(LOAD_TIMEOUT_MS);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    const shot = async (caption: string) => frames.push({ caption, png: await page.locator("body").screenshot() });

    try {
      await page.setContent(html, { waitUntil: "load", timeout: LOAD_TIMEOUT_MS });
    } catch {
      return { errors: [`The page did not finish loading within ${LOAD_TIMEOUT_MS / 1000} s. Look for an infinite loop or blocking work at startup.`], frames };
    }
    await sleep(400);
    if (errors.length) return { errors, frames };
    await shot("First view, 0.4 s after load");

    if (await page.evaluate(() => (window as { __vizAnimated?: boolean }).__vizAnimated === true)) {
      await sleep(1100);
      await shot("1.5 s after load");
      await sleep(2000);
      await shot("3.5 s after load");
    }

    const sliders = await page.locator("#controls input[type=range]").all();
    for (const slider of sliders.slice(0, MAX_SLIDERS_CHECKED)) {
      const label = (await slider.evaluate((el) => el.parentElement?.firstChild?.textContent ?? "a slider")).trim();
      const initial = await slider.inputValue();
      await slider.evaluate((el: HTMLInputElement) => {
        el.value = el.max;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await sleep(300);
      await shot(`"${label}" slider moved to its maximum`);
      await slider.evaluate((el: HTMLInputElement, value) => {
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, initial);
    }
    return { errors, frames };
  } catch (error) {
    errors.push(captureFailure(error));
    return { errors, frames };
  } finally {
    await context?.close().catch(() => {});
  }
}
