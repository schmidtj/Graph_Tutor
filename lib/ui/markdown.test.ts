import { describe, expect, it } from "vitest";
import { fenceIsClosed, fenceLanguage, hastText, splitUnclosedMath } from "@/lib/ui/markdown";

describe("fenceIsClosed", () => {
  it("accepts a block that ends with its closing fence", () => {
    expect(fenceIsClosed("```mermaid\nflowchart LR\n  a --> b\n```")).toBe(true);
    expect(fenceIsClosed("~~~mermaid\ngraph TD\n~~~\n\n")).toBe(true);
  });

  it("rejects a block still being streamed", () => {
    expect(fenceIsClosed("```mermaid")).toBe(false);
    expect(fenceIsClosed("```mermaid\nflowchart LR\n  a --> b")).toBe(false);
    expect(fenceIsClosed("```mermaid\nflowchart LR\n``")).toBe(false);
  });
});

describe("splitUnclosedMath", () => {
  it("holds back an equation that hasn't closed yet", () => {
    expect(splitUnclosedMath("As they merge,\n\n$$\n\\frac{\\Delta y}{\\Delta x} \\to\n\n```mermaid\nflowchart")).toEqual({
      settled: "As they merge,\n\n",
      pending: "$$\n\\frac{\\Delta y}{\\Delta x} \\to\n\n```mermaid\nflowchart",
    });
    expect(splitUnclosedMath("Inline $$x^")).toEqual({ settled: "Inline ", pending: "$$x^" });
  });

  it("leaves closed equations and dollars inside code alone", () => {
    expect(splitUnclosedMath("$$\na = b\n$$\nand $$c$$ too")).toEqual({ settled: "$$\na = b\n$$\nand $$c$$ too", pending: null });
    expect(splitUnclosedMath("```sh\necho $$\n```\nprice")).toEqual({ settled: "```sh\necho $$\n```\nprice", pending: null });
  });
});

describe("fenceLanguage and hastText", () => {
  const pre = {
    type: "element",
    tagName: "pre",
    children: [
      {
        type: "element",
        tagName: "code",
        properties: { className: ["language-mermaid"] },
        children: [{ type: "text", value: "flowchart LR\n  a --> b\n" }],
      },
    ],
  };

  it("reads the fence language and text of a code block", () => {
    expect(fenceLanguage(pre)).toBe("mermaid");
    expect(hastText(pre)).toBe("flowchart LR\n  a --> b\n");
  });

  it("returns null for an unlabeled fence", () => {
    expect(fenceLanguage({ type: "element", tagName: "pre", children: [{ type: "element", tagName: "code", children: [] }] })).toBe(null);
  });
});
