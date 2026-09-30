import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import type { SessionId } from "@/lib/domain";
import { planMermaid, sessionMarkdown } from "@/lib/tutor/export";

const quiz = (correctAnswer: string) => ({
  question: "Which vectors keep their direction under A?",
  options: [
    { label: "Eigenvectors", value: "eig" },
    { label: "Unit vectors", value: "unit" },
  ],
  correctAnswer,
  explanation: "Av is a multiple of v.",
});

const session = { id: "s1" as SessionId, goal: "Eigenvalues", phase: "teach" as const, updatedAt: 0, plan: null };

describe("sessionMarkdown", () => {
  it("shows the learner's answer and the correct answer only for graded quizzes", () => {
    const messages: UIMessage[] = [
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "tool-quiz",
            toolCallId: "q1",
            state: "output-available",
            input: quiz("eig"),
            output: {
              quizId: "q1",
              outcome: { kind: "wrong", chosen: ["unit"] },
              correctValues: ["eig"],
              explanation: "Av is a multiple of v.",
              confidence: "sure",
              note: null,
            },
          },
          { type: "tool-quiz", toolCallId: "q2", state: "input-available", input: quiz("OPEN-SECRET") },
          {
            type: "tool-visualize",
            toolCallId: "v1",
            state: "output-available",
            input: { brief: "vector v" },
            output: { url: "/api/visuals/abc.png" },
          },
        ],
      },
    ];

    const md = sessionMarkdown(session, messages, "http://localhost:3012");

    expect(md).toContain(
      "**Your answer:** Unit vectors (wrong, sure)\n**Correct answer:** Eigenvectors\n\n**Why:** Av is a multiple of v.",
    );
    expect(md).toContain("![vector v](http://localhost:3012/api/visuals/abc.png)");
    expect(md).not.toContain("OPEN-SECRET");
    expect(md.match(/\*\*Correct answer:\*\*/g)).toHaveLength(1);
  });
});

describe("planMermaid", () => {
  it("draws prerequisites pointing at the nodes that depend on them", () => {
    expect(
      planMermaid({
        nodes: [
          { key: "map", label: 'The "linear" map', statement: "", kind: "definition", conceptId: "c1" as never, status: "done" },
          { key: "eig", label: "Eigenvector", statement: "", kind: "derived", conceptId: "c2" as never, status: "pending" },
        ],
        edges: [{ from: "eig", to: "map" }],
      }),
    ).toBe('```mermaid\ngraph TD\n  map["The #quot;linear#quot; map"]\n  eig["Eigenvector"]\n  map --> eig\n```');
  });
});
