import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/openrouter", () => ({ modelFor: () => null }));
vi.mock("@/lib/env", () => ({ env: { DATA_DIR: "./data-test", OPENROUTER_API_KEY: "x" } }));

const { extractScript, syntaxError } = await import("@/lib/tutor/widget");
const { captureWidget } = await import("@/lib/tutor/widgetBrowser");
const { widgetDocument } = await import("@/lib/tutor/widgetDocument");

afterAll(async () => {
  const pending = (globalThis as { __widgetBrowser?: Promise<{ close(): Promise<void> }> }).__widgetBrowser;
  await (await pending)?.close();
});

describe("extractScript", () => {
  it("takes the fenced program, or bare code, but not HTML", () => {
    expect(extractScript("Here:\n```js\nviz.canvas();\n```")).toBe("viz.canvas();");
    expect(extractScript("viz.svg();")).toBe("viz.svg();");
    expect(extractScript("<html><script>x</script></html>")).toBeNull();
  });
});

describe("syntaxError", () => {
  it("reports a syntax error without running the code", () => {
    expect(syntaxError("throw new Error('ran')")).toBeNull();
    expect(syntaxError("const = 1")).toMatch(/Unexpected|token/i);
  });
});

describe("widgetDocument", () => {
  it("locks the page down and keeps a closing script tag in the code inert", () => {
    const html = widgetDocument('const s = "</script><b>x</b>";', "A <title>");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain("</script><b>");
    expect(html).toContain("A &#60;title&#62;");
  });
});

describe("captureWidget", () => {
  it("captures the first view, later moments of an animation, and each slider at its maximum", async () => {
    const code = `const ctx = viz.canvas();
const r = viz.slider({ label: "Radius", min: 10, max: 80, value: 20 });
viz.animate((t) => { ctx.clearRect(0, 0, 640, 400); ctx.beginPath(); ctx.arc(100 + t * 50, 200, r.value, 0, 7); ctx.fill(); });`;
    const { errors, frames } = await captureWidget(widgetDocument(code, "test"));
    expect(errors).toEqual([]);
    expect(frames.map((f) => f.caption)).toEqual([
      "First view, 0.4 s after load",
      "1.5 s after load",
      "3.5 s after load",
      '"Radius" slider moved to its maximum',
    ]);
    expect(frames[0].png.subarray(1, 4).toString()).toBe("PNG");
  }, 20000);

  it("reports runtime errors", async () => {
    const { errors } = await captureWidget(widgetDocument("viz.canvas(); undefinedThing.draw();", "test"));
    expect(errors.join("\n")).toMatch(/undefinedThing/);
  }, 20000);

  it("blocks network access", async () => {
    const code = `fetch("https://example.com").then(() => { throw new Error("network reached"); });`;
    const { errors } = await captureWidget(widgetDocument(code, "test"));
    expect(errors.join("\n")).not.toMatch(/network reached/);
    expect(errors.join("\n")).toMatch(/Content Security Policy|Failed to fetch|refused/i);
  }, 20000);

  it("gives up on a page that never finishes loading", async () => {
    const { errors, frames } = await captureWidget(widgetDocument("while (true) {}", "test"));
    expect(frames).toEqual([]);
    expect(errors[0]).toMatch(/did not finish loading/);
  }, 20000);

  it("reports a page that hangs after load instead of throwing", async () => {
    const code = `addEventListener("load", () => setTimeout(() => { while (true) {} }, 0));`;
    const { errors } = await captureWidget(widgetDocument(code, "test"));
    expect(errors[0]).toMatch(/hung after loading/);
  }, 20000);
});
