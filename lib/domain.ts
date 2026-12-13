import { z } from "zod";

export type ConceptId = string & { readonly __brand: "ConceptId" };
export type SessionId = string & { readonly __brand: "SessionId" };
export type AttemptId = string & { readonly __brand: "AttemptId" };

export const ConceptKind = z.enum(["unconditional_truth", "definition", "derived"]);
export type ConceptKind = z.infer<typeof ConceptKind>;

export type Concept = {
  id: ConceptId;
  name: string;
  statement: string;
  kind: ConceptKind;
  domain: string;
  aliases: string[];
  createdAt: number;
};

/** What the tutor model supplies when it mentions a concept. Resolved to a Concept by the KG (dedup or create). */
export const ConceptInput = z.object({
  name: z.string().min(1),
  statement: z.string().default(""),
  kind: ConceptKind.default("derived"),
  domain: z.string().default("general"),
});
export type ConceptInput = z.infer<typeof ConceptInput>;

/** `from` depends on `to`: `to` must be understood before `from`. */
export type DependencyEdge = { from: ConceptId; to: ConceptId; why: string };

export type ConceptState = {
  conceptId: ConceptId;
  mastery: number;
  evidenceCount: number;
  lastEvidenceAt: number | null;
  retrievability: number | null;
};

export type MasteryStatus = "unknown" | "frontier" | "learning" | "solid" | "decayed";

export function deriveStatus(s: ConceptState): MasteryStatus {
  if (s.retrievability !== null && s.retrievability < 0.7) return "decayed";
  if (s.mastery >= 0.9) return "solid";
  if (s.mastery >= 0.5) return "learning";
  if (s.evidenceCount > 0) return "frontier";
  return "unknown";
}

export type Confidence = "sure" | "guessing";

export type QuizOutcome =
  | { kind: "correct" }
  | { kind: "wrong"; chosen: string[] }
  | { kind: "dont_know" };

export type QuizAttempt = {
  id: AttemptId;
  sessionId: SessionId | null;
  quizId: string;
  conceptIds: ConceptId[];
  outcome: QuizOutcome;
  optionCount: number;
  confidence: Confidence | null;
  note: string | null;
  createdAt: number;
};

export type GraphNode = Concept & { state: ConceptState; status: MasteryStatus };
export type GraphView = { nodes: GraphNode[]; edges: DependencyEdge[] };

export type ConceptDetail = GraphNode & {
  dependsOn: Concept[];
  dependents: Concept[];
  misconceptions: string[];
  attempts: QuizAttempt[];
  sessions: { id: SessionId; goal: string; role: SessionRole }[];
};

export type SessionRole = "probed" | "taught" | "reviewed";

export type LearnerContext = {
  related: GraphNode[];
  edges: DependencyEdge[];
  misconceptions: { conceptId: ConceptId; description: string }[];
};

export interface KnowledgeGraph {
  resolveConcepts(inputs: ConceptInput[]): Promise<Concept[]>;
  addDependencies(edges: DependencyEdge[]): Promise<void>;
  /**
   * Attach plan concepts to concepts from earlier sessions. Never throws: linking is
   * additive, and a failed link must not cost the learner their plan.
   */
  linkToExisting(nodes: Concept[], options?: LinkOptions): Promise<DependencyEdge[]>;
  recordMisconception(conceptId: ConceptId, description: string): Promise<void>;
  linkSession(sessionId: SessionId, conceptIds: ConceptId[], role: SessionRole): Promise<void>;
  learnerContext(query: string): Promise<LearnerContext>;
  subgraph(conceptIds: ConceptId[], hops: number): Promise<GraphView>;
  fullGraph(): Promise<GraphView>;
  conceptDetail(id: ConceptId): Promise<ConceptDetail | null>;
  dependentsOf(id: ConceptId): Promise<ConceptId[]>;
  /** Dependents within `maxHops`, keyed by distance, best distance per concept. */
  dependencyClosure(id: ConceptId, maxHops: number): Promise<Map<ConceptId, number>>;
}

export type LinkOptions = { maxEdges?: number };

export const PHASES = ["probe", "plan", "teach", "done"] as const;
export type Phase = (typeof PHASES)[number];

export const PHASE_TRANSITIONS: Record<Phase, readonly Phase[]> = {
  probe: ["plan"],
  plan: ["teach", "probe"],
  teach: ["plan", "done"],
  done: [],
};

export const TOOL_NAMES = [
  "quiz",
  "ask_user_question",
  "get_learner_context",
  "research",
  "finish_probe",
  "present_plan",
  "set_current_node",
  "complete_node",
  "visualize",
  "animate",
  "finish_session",
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const TOOLS_BY_PHASE: Record<Phase, readonly ToolName[]> = {
  probe: ["quiz", "ask_user_question", "get_learner_context", "research", "finish_probe"],
  plan: ["ask_user_question", "get_learner_context", "research", "present_plan"],
  teach: [
    "quiz",
    "ask_user_question",
    "get_learner_context",
    "research",
    "visualize",
    "animate",
    "set_current_node",
    "complete_node",
    "finish_session",
  ],
  done: [],
};

export type PlanNodeStatus = "pending" | "current" | "done";

export const PlanNodeInput = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  statement: z.string(),
  kind: ConceptKind,
  /** Keeps new concepts in the lesson's topic instead of defaulting to "general". */
  domain: z.string().min(1).optional(),
});

export const PresentPlanInput = z.object({
  approach: z.string().min(1),
  nodes: z.array(PlanNodeInput).min(1),
  /** `from` depends on `to`, matching DependencyEdge. `why` is one short reason. */
  edges: z.array(z.object({ from: z.string(), to: z.string(), why: z.string().optional() })),
  goalKey: z.string(),
});
export type PresentPlanInput = z.infer<typeof PresentPlanInput>;

export type PlanNode = z.infer<typeof PlanNodeInput> & { conceptId: ConceptId; status: PlanNodeStatus };
export type LessonPlan = {
  approach: string;
  nodes: PlanNode[];
  /** `from` depends on `to`, matching DependencyEdge. */
  edges: { from: string; to: string }[];
  goalKey: string;
  approved: boolean;
};

export type PresentPlanResult = { approved: true } | { approved: false; feedback: string };

export const QuizOptionInput = z.object({ label: z.string().min(1), value: z.string().min(1) });

/** Tool input as written by the model. `correctAnswer` and `explanation` must never reach the browser before grading. */
export const QuizInput = z.object({
  question: z.string().min(1),
  details: z.string().optional(),
  options: z.array(QuizOptionInput).min(2),
  multiSelect: z.boolean().default(false),
  correctAnswer: z.union([z.string(), z.array(z.string())]),
  explanation: z.string().min(1),
  shuffle: z.boolean().default(true),
  concepts: z.array(ConceptInput).min(1),
});
export type QuizInput = z.infer<typeof QuizInput>;

/** What the browser is allowed to see before the learner answers. */
export type PublicQuiz = {
  quizId: string;
  question: string;
  details?: string;
  options: { label: string; value: string }[];
  multiSelect: boolean;
};

export type QuizAnswer = {
  quizId: string;
  selected: string[];
  dontKnow: boolean;
  confidence: Confidence | null;
  note: string | null;
};

export type QuizGrade = {
  quizId: string;
  outcome: QuizOutcome;
  correctValues: string[];
  explanation: string;
};

export const AskUserQuestionInput = z.object({
  question: z.string().min(1),
  options: z.array(z.object({ label: z.string(), value: z.string() })).min(2),
  allowMultiple: z.boolean().default(false),
  allowFreeText: z.boolean().default(true),
});
export type AskUserQuestionResult = { selected: string[]; freeText: string | null };

export const MODEL_ROLES = ["tutor", "researcher", "canonicalizer", "visual", "vision"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

export const DEFAULT_MODELS: Record<ModelRole, string> = {
  tutor: "anthropic/claude-sonnet-5.5",
  researcher: "z-ai/glm-5.3",
  canonicalizer: "google/gemini-3.8-flash",
  visual: "anthropic/claude-sonnet-5.5",
  vision: "google/gemini-3.8-flash",
};

export type Settings = {
  models: Record<ModelRole, string>;
  learningPhilosophy: string;
};
