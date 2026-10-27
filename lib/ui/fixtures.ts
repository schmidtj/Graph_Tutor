import type { ChatItem, ModelOption, ReviewNext, ReviewStats, SessionSummary } from "@/lib/api-types";
import { widgetDocument } from "@/lib/tutor/widgetDocument";
import type {
  ConceptDetail,
  ConceptId,
  GraphNode,
  GraphView,
  LessonPlan,
  MasteryStatus,
  PublicQuiz,
  QuizAnswer,
  QuizGrade,
  SessionId,
  Settings,
} from "@/lib/domain";

const cid = (s: string) => s as ConceptId;
const sid = (s: string) => s as SessionId;
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 8, 30, 15, 0, 0);

function node(id: string, name: string, status: MasteryStatus, mastery: number, statement: string, domain = "calculus"): GraphNode {
  return {
    id: cid(id),
    name,
    statement,
    kind: status === "solid" ? "unconditional_truth" : "derived",
    domain,
    aliases: [],
    createdAt: NOW - 20 * DAY,
    state: {
      conceptId: cid(id),
      mastery,
      evidenceCount: status === "unknown" ? 0 : 3,
      lastEvidenceAt: status === "unknown" ? null : NOW - 2 * DAY,
      retrievability: status === "decayed" ? 0.55 : status === "solid" ? 0.93 : null,
    },
    status,
  };
}

export const fixtureGraph: GraphView = {
  nodes: [
    node("sets", "Sets", "solid", 0.96, "A set is a collection of distinct objects.", "foundations"),
    node("functions", "Functions", "solid", 0.93, "A function assigns each input exactly one output.", "foundations"),
    node("slope", "Slope of a line", "solid", 0.95, "Slope is rise over run: $\\frac{\\Delta y}{\\Delta x}$."),
    node("limits", "Limits", "learning", 0.64, "$\\lim_{x \\to a} f(x) = L$ means $f(x)$ gets as close to $L$ as we like near $a$."),
    node("rate", "Average rate of change", "frontier", 0.35, "How much the output changes per unit of input, over an interval."),
    node("derivative", "Derivative", "unknown", 0.1, "The instantaneous rate of change: $f'(a) = \\lim_{h \\to 0} \\frac{f(a+h) - f(a)}{h}$."),
    node("chain", "Chain rule", "unknown", 0.1, "$(f \\circ g)' = (f' \\circ g) \\cdot g'$."),
    node("exp", "Exponential growth", "decayed", 0.81, "Growth proportional to the current amount.", "algebra"),
    node("euler", "The number e", "frontier", 0.3, "$e = \\lim_{n \\to \\infty} (1 + \\frac{1}{n})^n$.", "algebra"),
  ],
  edges: [
    { from: cid("functions"), to: cid("sets"), why: "A function is a set of input-output pairs." },
    { from: cid("limits"), to: cid("functions"), why: "Limits describe a function's behavior." },
    { from: cid("rate"), to: cid("slope"), why: "Average rate of change is a slope." },
    { from: cid("rate"), to: cid("functions"), why: "It is measured on a function." },
    { from: cid("derivative"), to: cid("limits"), why: "Defined as a limit." },
    { from: cid("derivative"), to: cid("rate"), why: "The limit of average rates." },
    { from: cid("chain"), to: cid("derivative"), why: "A rule for derivatives." },
    { from: cid("euler"), to: cid("limits"), why: "Defined as a limit." },
    { from: cid("euler"), to: cid("exp"), why: "The natural base of growth." },
  ],
};

export const fixturePlan: LessonPlan = {
  approach:
    "We'll start from **slope**, which you already know, and ask what happens when the interval shrinks to nothing. That question *forces* the idea of a limit, and the derivative falls out of it.",
  goalKey: "derivative",
  approved: true,
  nodes: [
    { key: "slope", label: "Slope of a line", statement: "Rise over run.", kind: "unconditional_truth", conceptId: cid("slope"), status: "done" },
    { key: "limits", label: "Limits", statement: "Getting arbitrarily close.", kind: "definition", conceptId: cid("limits"), status: "done" },
    { key: "rate", label: "Average rate of change", statement: "Slope of a secant.", kind: "derived", conceptId: cid("rate"), status: "current" },
    { key: "derivative", label: "Derivative", statement: "Slope of the tangent.", kind: "derived", conceptId: cid("derivative"), status: "pending" },
  ],
  edges: [
    { from: "rate", to: "slope" },
    { from: "derivative", to: "rate" },
    { from: "derivative", to: "limits" },
  ],
};

export const fixturePendingPlan: LessonPlan = {
  ...fixturePlan,
  approved: false,
  nodes: fixturePlan.nodes.map((n) => ({ ...n, status: "pending" })),
};

export const fixtureQuizzes = {
  secant: {
    quizId: "q-secant",
    question: "As $h \\to 0$, what does $\\dfrac{f(a+h) - f(a)}{h}$ approach?",
    details: "Think about the line through $(a, f(a))$ and $(a+h, f(a+h))$.",
    options: [
      { label: "The slope of the tangent line at $a$", value: "tangent" },
      { label: "The value $f(a)$", value: "value" },
      { label: "Zero, since $h$ goes to zero", value: "zero" },
      { label: "It is undefined, since we divide by $h$", value: "undefined" },
    ],
    multiSelect: false,
  },
  lines: {
    quizId: "q-lines",
    question: "Which of these have a constant slope?",
    options: [
      { label: "$y = 3x + 1$", value: "linear" },
      { label: "$y = x^2$", value: "square" },
      { label: "$y = -2x$", value: "negative" },
      { label: "$y = \\sin x$", value: "sine" },
    ],
    multiSelect: true,
  },
  slope: {
    quizId: "q-slope",
    question: "What is the slope of the line through $(1, 2)$ and $(3, 8)$?",
    options: [
      { label: "$3$", value: "three" },
      { label: "$\\tfrac{1}{3}$", value: "third" },
      { label: "$6$", value: "six" },
    ],
    multiSelect: false,
  },
  limit: {
    quizId: "q-limit",
    question: "What is $\\displaystyle\\lim_{x \\to 2} \\frac{x^2 - 4}{x - 2}$?",
    options: [
      { label: "$0$", value: "zero" },
      { label: "$4$", value: "four" },
      { label: "It does not exist", value: "dne" },
    ],
    multiSelect: false,
  },
} satisfies Record<string, PublicQuiz>;

const ANSWER_KEY: Record<string, { correctValues: string[]; explanation: string }> = {
  "q-secant": {
    correctValues: ["tangent"],
    explanation:
      "The fraction is the slope of a **secant** line. As $h$ shrinks, the second point slides toward the first, and the secant turns into the tangent. The top and bottom both go to $0$, so the ratio can settle on any number.",
  },
  "q-lines": {
    correctValues: ["linear", "negative"],
    explanation: "Any line $y = mx + b$ has constant slope $m$. Curves like $x^2$ and $\\sin x$ get steeper and shallower as you move along them.",
  },
  "q-slope": { correctValues: ["three"], explanation: "Rise over run: $\\frac{8 - 2}{3 - 1} = \\frac{6}{2} = 3$." },
  "q-limit": {
    correctValues: ["four"],
    explanation: "Factor the top: $\\frac{(x-2)(x+2)}{x-2} = x + 2$ for $x \\ne 2$, which approaches $4$.",
  },
};

export function fixtureGrade(quizId: string, answer: Omit<QuizAnswer, "quizId">): QuizGrade {
  const key = ANSWER_KEY[quizId];
  const correct = [...key.correctValues].sort().join() === [...answer.selected].sort().join();
  return {
    quizId,
    outcome: answer.dontKnow ? { kind: "dont_know" } : correct ? { kind: "correct" } : { kind: "wrong", chosen: answer.selected },
    correctValues: key.correctValues,
    explanation: key.explanation,
  };
}

export function fakeAnswer(quizId: string, delayMs = 500) {
  return (answer: Omit<QuizAnswer, "quizId">) =>
    new Promise<QuizGrade>((resolve) => setTimeout(() => resolve(fixtureGrade(quizId, answer)), delayMs));
}

const MERMAID_OK = [
  "```mermaid",
  "flowchart TB",
  "  slope[Slope of a line] --> rate[Average rate of change]",
  "  limits[Limits] --> derivative[Derivative]",
  "  rate --> derivative",
  "```",
].join("\n");

const WIDGET_CODE = `const ctx = viz.canvas();
const speed = viz.slider({ label: "Speed", min: 0.5, max: 3, step: 0.5, value: 1, format: (v) => v + "×" });
viz.animate((t) => {
  ctx.clearRect(0, 0, viz.width, viz.height);
  const x = 60 + ((t * 120 * speed.value) % 520);
  ctx.strokeStyle = "#111"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(40, 300); ctx.lineTo(600, 300); ctx.stroke();
  ctx.fillStyle = "#5a60d0"; ctx.beginPath(); ctx.arc(x, 280, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#111"; ctx.font = "18px sans-serif"; ctx.fillText("x = " + Math.round(x - 60), 40, 60);
});`;

const DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#ffffff"/><path d="M20 160 Q160 160 300 20" fill="none" stroke="#5a60d0" stroke-width="3"/><line x1="60" y1="170" x2="300" y2="40" stroke="#dc9d34" stroke-width="2" stroke-dasharray="6 4"/><circle cx="120" cy="140" r="5" fill="#3da469"/><circle cx="240" cy="75" r="5" fill="#3da469"/><text x="130" y="165" font-family="sans-serif" font-size="12" fill="#4a5163">secant through two points</text></svg>`;

export const fixtureItems: ChatItem[] = [
  { kind: "phase_change", id: "p1", phase: "probe" },
  { kind: "user_text", id: "u1", text: "I want to understand what a derivative really is,\nnot just how to compute one." },
  {
    kind: "assistant_text",
    id: "a1",
    streaming: false,
    markdown: [
      "Great goal. Before we build anything, let me find where your footing is solid.",
      "",
      "Here's the object we'll end up studying, the **difference quotient**, written inline as $\\frac{f(a+h)-f(a)}{h}$ and on its own line as",
      "",
      "$$",
      "f'(a) = \\lim_{h \\to 0} \\frac{f(a+h) - f(a)}{h}.",
      "$$",
      "",
      "| Idea | You'll need it for |",
      "| --- | --- |",
      "| Slope | measuring steepness |",
      "| Limits | shrinking $h$ to zero |",
      "",
      "- [x] Slope, which you know",
      "- [ ] Limits, which we'll check",
    ].join("\n"),
  },
  { kind: "quiz", id: "quiz-graded", quiz: fixtureQuizzes.slope, grade: fixtureGrade("q-slope", { selected: ["three"], dontKnow: false, confidence: "sure", note: null }) },
  { kind: "quiz", id: "quiz-wrong", quiz: fixtureQuizzes.limit, grade: fixtureGrade("q-limit", { selected: ["dne"], dontKnow: false, confidence: "sure", note: null }) },
  { kind: "quiz", id: "quiz-dont-know", quiz: fixtureQuizzes.lines, grade: fixtureGrade("q-lines", { selected: [], dontKnow: true, confidence: null, note: null }) },
  { kind: "quiz", id: "quiz-open", quiz: fixtureQuizzes.secant, grade: null },
  { kind: "quiz", id: "quiz-streaming", quiz: null, grade: null },
  {
    kind: "question",
    id: "question-open",
    input: {
      question: "How do you like to learn new math?",
      options: [
        { label: "Pictures first", value: "visual" },
        { label: "Worked examples", value: "examples" },
        { label: "Let me figure it out", value: "socratic" },
      ],
      allowMultiple: true,
      allowFreeText: true,
    },
    result: null,
  },
  {
    kind: "question",
    id: "question-answered",
    input: {
      question: "Have you seen limit notation before?",
      options: [
        { label: "Yes", value: "yes" },
        { label: "Vaguely", value: "vaguely" },
        { label: "No", value: "no" },
      ],
      allowMultiple: false,
      allowFreeText: true,
    },
    result: { selected: ["vaguely"], freeText: "In school, years ago. I remember the arrow." },
  },
  { kind: "phase_change", id: "p2", phase: "plan" },
  { kind: "research", id: "research-pending", query: "standard definitions of the derivative", brief: null },
  {
    kind: "research",
    id: "research-done",
    query: "how calculus textbooks motivate the derivative",
    brief:
      "Most introductory texts (Stewart, Strang) motivate the derivative through the **tangent line problem** and **instantaneous velocity**, both as limits of average rates.\n\n1. [Strang, *Calculus*, ch. 2](https://ocw.mit.edu/courses/res-18-001-calculus-fall-2023/)\n2. Stewart, *Calculus: Early Transcendentals*, §2.7",
  },
  { kind: "plan", id: "plan-drafting", plan: null, result: null },
  { kind: "plan", id: "plan-open", plan: fixturePendingPlan, result: null },
  { kind: "plan", id: "plan-rejected", plan: fixturePendingPlan, result: { approved: false, feedback: "I already know limits well, skip that step." } },
  { kind: "plan", id: "plan-approved", plan: fixturePlan, result: { approved: true } },
  { kind: "phase_change", id: "p3", phase: "teach" },
  { kind: "node_event", id: "n1", nodeKey: "limits", label: "Limits", event: "done" },
  { kind: "node_event", id: "n2", nodeKey: "rate", label: "Average rate of change", event: "current" },
  {
    kind: "assistant_text",
    id: "a-mermaid",
    streaming: false,
    markdown: `Here's how the pieces connect:\n\n${MERMAID_OK}\n\nEverything flows into the derivative.`,
  },
  {
    kind: "assistant_text",
    id: "a-mermaid-bad",
    streaming: false,
    markdown: "This diagram has a typo, so you'll see its source instead:\n\n```mermaid\nflowchart TB\n  a[Slope --> \n```",
  },
  { kind: "visual", id: "v-loading", brief: "Secant lines approaching a tangent", url: null, failed: false },
  { kind: "visual", id: "v-failed", brief: "A 3D surface with its tangent plane", url: null, failed: true },
  {
    kind: "visual",
    id: "v-ready",
    brief: "A secant line through two points on a curve",
    url: `data:image/svg+xml;utf8,${encodeURIComponent(DIAGRAM_SVG)}`,
    failed: false,
  },
  { kind: "widget", id: "w-loading", brief: "A ball rolling at constant speed", url: null, failed: false },
  { kind: "widget", id: "w-failed", brief: "A wave packet spreading over time", url: null, failed: true },
  {
    kind: "widget",
    id: "w-ready",
    brief: "A ball rolling at constant speed, with a speed slider",
    url: `data:text/html;charset=utf-8,${encodeURIComponent(widgetDocument(WIDGET_CODE, "A ball rolling at constant speed"))}`,
    failed: false,
  },
  {
    kind: "assistant_text",
    id: "a-streaming",
    streaming: true,
    markdown: "Picture it as a chain of ideas, each one leaning on the last:\n\n$$\n\\text{secant} \\to \\text{tangent}\n$$\n\n```mermaid\nflowchart LR\n  secant --> tan",
  },
  {
    kind: "assistant_text",
    id: "a-streaming-equation",
    streaming: true,
    markdown: "And the slope of that tangent is\n\n$$\nf'(a) = \\lim_{h \\to 0} \\frac{f(a+h)",
  },
];

export const fixtureConceptDetail: ConceptDetail = {
  ...fixtureGraph.nodes[3],
  dependsOn: [fixtureGraph.nodes[1]],
  dependents: [fixtureGraph.nodes[5], fixtureGraph.nodes[8]],
  misconceptions: ["Thinks a limit is the value of the function at the point."],
  attempts: [
    {
      id: "att-1" as ConceptDetail["attempts"][number]["id"],
      sessionId: sid("s-derivative"),
      quizId: "q-limit",
      conceptIds: [cid("limits")],
      outcome: { kind: "wrong", chosen: ["dne"] },
      optionCount: 3,
      confidence: "sure",
      note: null,
      createdAt: NOW - 3 * DAY,
    },
    {
      id: "att-2" as ConceptDetail["attempts"][number]["id"],
      sessionId: sid("s-derivative"),
      quizId: "q-limit-2",
      conceptIds: [cid("limits")],
      outcome: { kind: "correct" },
      optionCount: 4,
      confidence: "guessing",
      note: null,
      createdAt: NOW - 2 * DAY,
    },
  ],
  sessions: [{ id: sid("s-derivative"), goal: "What is a derivative, really?", role: "taught" }],
};

export const fixtureSessions: SessionSummary[] = [
  { id: sid("s-derivative"), goal: "What is a derivative, really?", phase: "teach", updatedAt: NOW - 2 * 3_600_000 },
  { id: sid("s-tcp"), goal: "How does TCP make sure data arrives?", phase: "plan", updatedAt: NOW - DAY },
  { id: sid("s-vaccines"), goal: "How do vaccines train the immune system?", phase: "done", updatedAt: NOW - 6 * DAY },
];

export const fixtureReviewStats: ReviewStats = { dueCount: 4, solidCount: 3, conceptCount: 9 };

export const fixtureReviewNext: ReviewNext = { done: false, dueCount: 4, concept: fixtureGraph.nodes[7], quiz: fixtureQuizzes.slope };

export const fixtureModels: ModelOption[] = [
  { id: "moonshotai/kimi-k3", name: "MoonshotAI: Kimi K3", supportsImages: false },
  { id: "z-ai/glm-5.3", name: "Z.ai: GLM 5.3", supportsImages: false },
  { id: "google/gemini-3.8-flash", name: "Google: Gemini 3.8 Flash", supportsImages: true },
  { id: "anthropic/claude-sonnet-5.5", name: "Anthropic: Claude Sonnet 5.5", supportsImages: true },
];

export const fixtureSettings: Settings = {
  models: {
    tutor: "moonshotai/kimi-k3",
    researcher: "z-ai/glm-5.3",
    canonicalizer: "google/gemini-3.8-flash",
    visual: "anthropic/claude-sonnet-5.5",
    vision: "z-ai/glm-5.3",
  },
  learningPhilosophy: "I learn best from a picture first, then the formal definition.",
};
