import { generateText, Output } from "ai";
import { nanoid } from "nanoid";
import { z } from "zod";
import { modelFor } from "@/lib/ai/openrouter";
import type { ReviewNext } from "@/lib/api-types";
import type { ConceptDetail, GraphNode, QuizInput } from "@/lib/domain";
import { QuizInput as QuizInputSchema } from "@/lib/domain";
import { kg } from "@/lib/kg/graph";
import { createQuiz, InvalidQuizError } from "@/lib/quiz/quiz";
import { dueConceptIds } from "@/lib/srs/srs";

const generatedSchema = z.object({
  question: z.string().min(1),
  details: z.string().optional(),
  options: z.array(z.object({ label: z.string().min(1), value: z.string().min(1) })).min(2),
  multiSelect: z.boolean().default(false),
  correctAnswer: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  explanation: z.string().min(1),
  shuffle: z.boolean().default(true),
});

function reviewPrompt(detail: ConceptDetail): string {
  const prerequisites = detail.dependsOn.map((concept) => `- ${concept.name}: ${concept.statement}`).join("\n");
  const misconceptions = detail.misconceptions.map((item) => `- ${item}`).join("\n");
  return [
    "Write one graded quiz that checks whether the learner still holds this concept.",
    `Concept: ${detail.name}`,
    `Statement: ${detail.statement}`,
    `Kind: ${detail.kind}`,
    `Domain: ${detail.domain}`,
    "Prerequisites:",
    prerequisites || "(none)",
    "Recorded misconceptions:",
    misconceptions || "(none)",
    "Every option is a bare claim. Put every justification in explanation, never in an option.",
    "Write the correct claim first, then mutate that same skeleton into each distractor.",
    "Each distractor is one real misconception or a confused neighbor, in the same length and form as the correct claim.",
    "Do not bold a term in only one option.",
    "Do not add an option such as I don't know, I'm not sure, or not sure.",
    "Write math as LaTeX, using $inline$ or $$display$$, not plain-text approximations.",
    "correctAnswer is the option value, not a position. Use an array only when more than one option is correct.",
    "Option values are short stable ids such as covector, not letters or positions.",
    "details is shown before the learner answers. Omit it, or use it only for notation shared by every option. Do not say which claim is correct.",
  ].join("\n");
}

async function generateQuizInput(detail: ConceptDetail): Promise<QuizInput> {
  const { output } = await generateText({
    model: modelFor("tutor"),
    maxOutputTokens: 8000,
    output: Output.object({ schema: generatedSchema, name: "review_quiz" }),
    system: "You write graded review quizzes.",
    prompt: reviewPrompt(detail),
  });
  if (!output) throw new Error(`review quiz for ${detail.name} was empty`);
  return QuizInputSchema.parse({
    ...output,
    concepts: [
      {
        name: detail.name,
        statement: detail.statement,
        kind: detail.kind,
        domain: detail.domain,
      },
    ],
  });
}

function asNode(detail: ConceptDetail): GraphNode {
  return {
    id: detail.id,
    name: detail.name,
    statement: detail.statement,
    kind: detail.kind,
    domain: detail.domain,
    aliases: detail.aliases,
    createdAt: detail.createdAt,
    state: detail.state,
    status: detail.status,
  };
}

export async function nextReview(now = Date.now()): Promise<ReviewNext> {
  const due = dueConceptIds(now);
  if (due.length === 0) return { done: true, dueCount: 0 };
  const conceptId = due[0];
  if (!conceptId) return { done: true, dueCount: 0 };
  const detail = await kg.conceptDetail(conceptId);
  if (!detail) throw new Error(`Due concept ${conceptId} is missing from the graph`);

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const quiz = await createQuiz(nanoid(), await generateQuizInput(detail), null);
      return { done: false, dueCount: due.length, concept: asNode(detail), quiz };
    } catch (error) {
      lastError = error;
      if (!(error instanceof InvalidQuizError)) throw error;
    }
  }
  throw lastError;
}
