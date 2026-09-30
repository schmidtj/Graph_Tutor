import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/Markdown";

const html = (md: string) => renderToStaticMarkup(createElement(Markdown, null, md));

describe("Markdown math", () => {
  it("renders inline math with the markup the loaded KaTeX stylesheet targets", () => {
    const out = html("for $x \\ne 2$ only");
    expect(out).toContain('class="math math-inline"');
    expect(out).toContain('class="katex-inner"');
    expect(out).not.toContain('class="inner"');
  });

  it("renders display math as a block", () => {
    const out = html("$$\n\\frac{1}{2}\n$$");
    expect(out).toContain('class="math math-display"');
    expect(out).toContain('class="katex-display"');
    expect(out).not.toContain("<pre");
  });

  it("leaves ordinary inline code alone", () => {
    expect(html("run `bun test`")).toContain("<code>bun test</code>");
  });
});
