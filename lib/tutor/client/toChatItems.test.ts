import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import type { ConceptId, LessonPlan } from "@/lib/domain";
import { deriveSessionState, isAwaitingInteraction, toChatItems } from "@/lib/tutor/client/toChatItems";

const draft: LessonPlan = {
  approach: "From linear maps to eigenvectors.",
  goalKey: "eig",
  approved: false,
  edges: [{ from: "eig", to: "map" }],
  nodes: [
    { key: "map", label: "Linear map", statement: "A matrix is a linear map.", kind: "definition", conceptId: "c1" as ConceptId, status: "pending" },
    { key: "eig", label: "Eigenvector", statement: "Av = λv.", kind: "derived", conceptId: "c2" as ConceptId, status: "pending" },
  ],
};

const afterNode: LessonPlan = {
  ...draft,
  approved: true,
  nodes: [{ ...draft.nodes[0], status: "done" }, draft.nodes[1]],
};

const publicQuiz = { quizId: "q1", question: "2+2?", options: [{ label: "4", value: "four" }, { label: "5", value: "five" }], multiSelect: false };
const grade = { quizId: "q1", outcome: { kind: "correct" }, correctValues: ["four"], explanation: "arithmetic" };

const messages: UIMessage[] = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "Teach me eigenvalues" }] },
  {
    id: "a1",
    role: "assistant",
    parts: [
      { type: "step-start" },
      { type: "text", text: "First, a check.", state: "done" },
      { type: "tool-quiz", toolCallId: "q1", state: "output-available", input: publicQuiz, output: grade },
      {
        type: "tool-ask_user_question",
        toolCallId: "k1",
        state: "output-available",
        input: { question: "Why eigenvalues?", options: [{ label: "ML", value: "ml" }, { label: "Physics", value: "phys" }] },
        output: { selected: ["ml"], freeText: null },
      },
      { type: "tool-get_learner_context", toolCallId: "g1", state: "output-available", input: { query: "x" }, output: { summary: "" } },
      { type: "tool-finish_probe", toolCallId: "f1", state: "output-available", input: { edgeSummary: "e" }, output: { phase: "plan" } },
      { type: "tool-research", toolCallId: "r1", state: "output-available", input: { question: "Who named them?" }, output: { brief: "## Summary\nHilbert." } },
      { type: "tool-present_plan", toolCallId: "p1", state: "output-available", input: draft, output: { approved: true } },
    ],
  },
  {
    id: "a2",
    role: "assistant",
    parts: [
      { type: "tool-set_current_node", toolCallId: "n1", state: "output-available", input: { key: "map" }, output: { nodeKey: "map", label: "Linear map", event: "current", plan: draft } },
      { type: "tool-visualize", toolCallId: "v1", state: "output-available", input: { brief: "v and Av" }, output: { url: "/api/visuals/x.png" } },
      { type: "tool-visualize", toolCallId: "v2", state: "output-available", input: { brief: "too much" }, output: { failed: true } },
      { type: "tool-animate", toolCallId: "w1", state: "output-available", input: { brief: "v sweeps" }, output: { url: "/api/widgets/w.html" } },
      { type: "tool-animate", toolCallId: "w2", state: "input-available", input: { brief: "still building" } },
      { type: "tool-complete_node", toolCallId: "n2", state: "output-available", input: { key: "map" }, output: { nodeKey: "map", label: "Linear map", event: "done", plan: afterNode } },
      { type: "text", text: "Now eigenvectors", state: "streaming" },
      { type: "tool-quiz", toolCallId: "q2", state: "input-streaming", input: undefined },
    ],
  },
];

describe("toChatItems", () => {
  it("maps every part kind to its ChatItem", () => {
    expect(toChatItems(messages)).toEqual([
      { kind: "user_text", id: "u1:0", text: "Teach me eigenvalues" },
      { kind: "assistant_text", id: "a1:1", markdown: "First, a check.", streaming: false },
      { kind: "quiz", id: "q1", quiz: publicQuiz, grade },
      {
        kind: "question",
        id: "k1",
        input: {
          question: "Why eigenvalues?",
          options: [{ label: "ML", value: "ml" }, { label: "Physics", value: "phys" }],
          allowMultiple: false,
          allowFreeText: true,
        },
        result: { selected: ["ml"], freeText: null },
      },
      { kind: "phase_change", id: "f1", phase: "plan" },
      { kind: "research", id: "r1", query: "Who named them?", brief: "## Summary\nHilbert." },
      { kind: "plan", id: "p1", plan: { ...draft, approved: true }, result: { approved: true } },
      { kind: "phase_change", id: "p1:phase", phase: "teach" },
      { kind: "node_event", id: "n1", nodeKey: "map", label: "Linear map", event: "current" },
      { kind: "visual", id: "v1", brief: "v and Av", url: "/api/visuals/x.png", failed: false },
      { kind: "visual", id: "v2", brief: "too much", url: null, failed: true },
      { kind: "widget", id: "w1", brief: "v sweeps", url: "/api/widgets/w.html", failed: false },
      { kind: "widget", id: "w2", brief: "still building", url: null, failed: false },
      { kind: "node_event", id: "n2", nodeKey: "map", label: "Linear map", event: "done" },
      { kind: "assistant_text", id: "a2:6", markdown: "Now eigenvectors", streaming: true },
      { kind: "quiz", id: "q2", quiz: null, grade: null },
    ]);
  });
});

describe("deriveSessionState", () => {
  it("follows finish_probe, plan approval, and node progress to the latest plan", () => {
    expect(deriveSessionState(messages, { phase: "probe", plan: null })).toEqual({ phase: "teach", plan: afterNode });
  });

  it("keeps the initial state when no part changes it", () => {
    const initial = { phase: "plan" as const, plan: draft };
    expect(deriveSessionState(messages.slice(0, 1), initial)).toBe(initial);
  });
});

describe("a present_plan input still streaming", () => {
  const streaming: UIMessage[] = [
    {
      id: "a1",
      role: "assistant",
      parts: [{ type: "tool-present_plan", toolCallId: "p1", state: "input-streaming", input: { approach: "From maps", nodes: [] } }],
    },
  ];

  it("shows the plan placeholder rather than a half-parsed plan", () => {
    expect(toChatItems(streaming)).toEqual([{ kind: "plan", id: "p1", plan: null, result: null }]);
  });

  it("leaves the session's plan alone", () => {
    const initial = { phase: "plan" as const, plan: null };
    expect(deriveSessionState(streaming, initial)).toBe(initial);
  });
});

describe("isAwaitingInteraction", () => {
  it("is true only while the last assistant message has an unanswered client tool", () => {
    const waiting: UIMessage = {
      id: "a3",
      role: "assistant",
      parts: [{ type: "tool-quiz", toolCallId: "q3", state: "input-available", input: publicQuiz }],
    };
    expect(isAwaitingInteraction([...messages, waiting])).toBe(true);
    expect(isAwaitingInteraction(messages)).toBe(false);
  });
});
