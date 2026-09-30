import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/openrouter", () => ({ modelFor: () => null }));
vi.mock("@/lib/env", () => ({ env: { DATA_DIR: "./data-test", OPENROUTER_API_KEY: "x" } }));

const { extractSvg, renderSvg } = await import("@/lib/tutor/visualize");

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30"><line x1="0" y1="15" x2="60" y2="15" stroke="black"/></svg>';

describe("extractSvg", () => {
  it("pulls the svg document out of fenced model output", () => {
    expect(extractSvg("Here you go:\n```svg\n" + svg + "\n```")).toBe(svg);
    expect(extractSvg("no picture")).toBeNull();
  });
});

describe("renderSvg", () => {
  it("renders a PNG scaled to 1200 pixels wide", () => {
    const png = renderSvg(svg);
    expect([...png.subarray(1, 4)].map((b) => String.fromCharCode(b)).join("")).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(600);
  });
});
