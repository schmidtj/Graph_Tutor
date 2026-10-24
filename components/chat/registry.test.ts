import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatItemView, type ChatActions } from "@/components/chat/registry";
import type { ChatItem } from "@/lib/api-types";
import { fixtureItems } from "@/lib/ui/fixtures";

const actions: ChatActions = {
  answerQuiz: () => Promise.reject(new Error("unused")),
  answerQuestion: () => undefined,
  respondToPlan: () => undefined,
};

function render(id: string): string {
  const item = fixtureItems.find((i) => i.id === id);
  if (!item) throw new Error(`no fixture ${id}`);
  return renderToStaticMarkup(createElement(ChatItemView, { item, actions, isLatest: false }));
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
}

describe("chat item registry", () => {
  it("has a fixture for every item kind", () => {
    const kinds: ChatItem["kind"][] = ["user_text", "assistant_text", "quiz", "question", "plan", "research", "visual", "widget", "phase_change", "node_event"];
    expect([...new Set(fixtureItems.map((i) => i.kind))].sort()).toEqual([...kinds].sort());
  });

  it("renders dividers for phase changes and plan steps", () => {
    expect(text(render("p2"))).toBe("Planning your path");
    expect(text(render("n1"))).toBe("Finished Limits");
    expect(text(render("n2"))).toBe("Now learning Average rate of change");
  });

  it("renders the learner's own message", () => {
    expect(text(render("u1"))).toBe("I want to understand what a derivative really is, not just how to compute one.");
  });

  it("renders display math through KaTeX", () => {
    expect(render("a1")).toContain('class="katex-display"');
  });

  it("shows an unclosed mermaid block as source while streaming", () => {
    const html = render("a-streaming");
    expect(html).toContain('aria-label="Diagram source"');
    expect(text(html)).toContain("flowchart LR secant --&gt; tan");
    expect(html).toContain('class="katex-display"');
  });

  it("shows an unclosed equation as source while streaming, after the settled text", () => {
    const html = render("a-streaming-equation");
    expect(html).not.toContain("katex");
    expect(text(html)).toBe("And the slope of that tangent is $$ f'(a) = \\lim_{h \\to 0} \\frac{f(a+h)");
  });

  it("renders open and graded quizzes", () => {
    const open = text(render("quiz-open"));
    expect(open).toContain("I don't know D");
    expect(open).toContain("Check answer");
    const wrong = text(render("quiz-wrong"));
    expect(wrong).toContain("Not quite");
    expect(wrong).toContain("Factor the top");
    expect(wrong).not.toContain("Check answer");
    expect(text(render("quiz-dont-know"))).toContain("Good to know. Here's the answer.");
  });

  it("renders plan, question and research states", () => {
    expect(text(render("plan-approved"))).toContain("Plan approved. Let's begin.");
    expect(text(render("plan-rejected"))).toContain("I already know limits well, skip that step.");
    expect(text(render("plan-open"))).toContain("Looks good, start");
    expect(text(render("question-answered"))).toContain("In school, years ago. I remember the arrow.");
    expect(text(render("research-pending"))).toBe("Fact-checking: standard definitions of the derivative");
    expect(text(render("v-failed"))).toBe("Couldn't draw a diagram for this one: A 3D surface with its tangent plane");
  });
});
