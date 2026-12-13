import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "@/lib/db/client";
import { conceptState, quizAttempts, quizzes, sessionConcepts } from "@/lib/db/schema";
import type {
  ConceptId,
  Phase,
  PublicQuiz,
  QuizAnswer,
  QuizGrade,
  QuizInput,
  QuizOutcome,
  SessionId,
  SessionRole,
} from "@/lib/domain";
import { QuizInput as QuizInputSchema } from "@/lib/domain";
import { kg } from "@/lib/kg/graph";
import { applyEvidence } from "@/lib/mastery/bkt";
import { decayFrom, ensureCard, retrievability, scheduleCards } from "@/lib/srs/srs";
import { getSession } from "@/lib/tutor/store";

export class QuizNotFoundError extends Error {
  constructor(quizId: string) {
    super(`Quiz ${quizId} not found`);
    this.name = "QuizNotFoundError";
  }
}

export class InvalidQuizError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidQuizError";
  }
}

function correctValuesOf(correctAnswer: string | string[]): string[] {
  return typeof correctAnswer === "string" ? [correctAnswer] : [...correctAnswer];
}

function sameSet(left: string[], right: string[]): boolean {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size !== b.size || a.size !== left.length || b.size !== right.length) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}

/** Labels shorter than this are not distinctive enough to treat as leaks ("-1", "4"). */
const MIN_LEAK_LABEL_LENGTH = 6;

const JUSTIFICATION = /\b(because|therefore|so that)\b/;

function normalized(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function assertNoAnswerLeak(input: QuizInput): void {
  const correct = new Set(correctValuesOf(input.correctAnswer));
  const surfaces: { name: "question" | "details"; text: string }[] = [
    { name: "question", text: normalized(input.question) },
  ];
  if (input.details) surfaces.push({ name: "details", text: normalized(input.details) });

  for (const option of input.options) {
    if (!correct.has(option.value)) continue;
    const label = normalized(option.label);
    if (label.length < MIN_LEAK_LABEL_LENGTH) continue;
    const hit = surfaces.find((surface) => surface.text.includes(label));
    if (!hit) continue;
    const verb = hit.name === "details" ? "contain" : "contains";
    throw new InvalidQuizError(
      `The ${hit.name} ${verb} the correct option "${option.label}". Remove it from the ${hit.name}.`,
    );
  }

  const marked = input.options.flatMap((option) => {
    const word = normalized(option.label).match(JUSTIFICATION)?.[1];
    return word ? [{ option, word }] : [];
  });
  const correctMarked = marked.filter((entry) => correct.has(entry.option.value));
  const incorrectMarked = marked.some((entry) => !correct.has(entry.option.value));
  const leaked = correctMarked[0];
  if (leaked && !incorrectMarked) {
    throw new InvalidQuizError(
      `The correct option "${leaked.option.label}" uses "${leaked.word}" and the other options do not. Make every option a bare claim.`,
    );
  }
}

function assertAnswersExist(input: QuizInput): string[] {
  const values = new Set(input.options.map((option) => option.value));
  if (values.size !== input.options.length) throw new InvalidQuizError("option values must be unique");
  const correct = correctValuesOf(input.correctAnswer);
  if (correct.length === 0) throw new InvalidQuizError("correctAnswer is empty");
  if (new Set(correct).size !== correct.length) throw new InvalidQuizError("correctAnswer values must be unique");
  for (const value of correct) {
    if (!values.has(value)) throw new InvalidQuizError(`correctAnswer ${value} is not an option`);
  }
  if (!input.multiSelect && correct.length !== 1) {
    throw new InvalidQuizError("single-select correctAnswer must be one value");
  }
  return correct;
}

function toPublic(quizId: string, input: QuizInput, displayOptions: PublicQuiz["options"]): PublicQuiz {
  const quiz: PublicQuiz = {
    quizId,
    question: input.question,
    options: displayOptions,
    multiSelect: input.multiSelect,
  };
  if (input.details) quiz.details = input.details;
  return quiz;
}

function shuffleOptions(options: PublicQuiz["options"]): PublicQuiz["options"] {
  const next = [...options];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = next[index]!;
    next[index] = next[swap]!;
    next[swap] = current;
  }
  return next;
}

function outcomeFor(answer: QuizAnswer, correct: string[]): QuizOutcome {
  if (answer.dontKnow) return { kind: "dont_know" };
  if (sameSet(answer.selected, correct)) return { kind: "correct" };
  return { kind: "wrong", chosen: [...answer.selected] };
}

export async function createQuiz(
  quizId: string,
  rawInput: QuizInput,
  sessionId: SessionId | null,
): Promise<PublicQuiz> {
  const existing = getDb().select().from(quizzes).where(eq(quizzes.id, quizId)).get();
  if (existing) return toPublic(existing.id, existing.input, existing.displayOptions);

  const input = QuizInputSchema.parse(rawInput);
  assertAnswersExist(input);
  assertNoAnswerLeak(input);
  const concepts = await kg.resolveConcepts(input.concepts);
  const displayOptions = input.shuffle === false ? input.options : shuffleOptions(input.options);
  getDb()
    .insert(quizzes)
    .values({
      id: quizId,
      sessionId,
      input,
      displayOptions,
      conceptIds: concepts.map((concept) => concept.id),
      createdAt: Date.now(),
    })
    .run();
  return toPublic(quizId, input, displayOptions);
}

export function getPublicQuiz(quizId: string): PublicQuiz | null {
  const row = getDb().select().from(quizzes).where(eq(quizzes.id, quizId)).get();
  if (!row) return null;
  return toPublic(row.id, row.input, row.displayOptions);
}

export function getGrade(quizId: string): QuizGrade | null {
  const attempt = getDb().select().from(quizAttempts).where(eq(quizAttempts.quizId, quizId)).get();
  const quiz = getDb().select().from(quizzes).where(eq(quizzes.id, quizId)).get();
  if (!attempt || !quiz) return null;
  return {
    quizId,
    outcome: attempt.outcome,
    correctValues: correctValuesOf(quiz.input.correctAnswer),
    explanation: quiz.input.explanation,
  };
}

function upsertMastery(id: ConceptId, mastery: number, evidenceCount: number, lastEvidenceAt: number | null): void {
  getDb()
    .insert(conceptState)
    .values({ conceptId: id, mastery, evidenceCount, lastEvidenceAt })
    .onConflictDoUpdate({
      target: conceptState.conceptId,
      set: { mastery, evidenceCount, lastEvidenceAt },
    })
    .run();
}

/**
 * The provenance role earned by answering a quiz in a given phase. Teaching links
 * "taught" when a node completes, so a graded quiz during teaching adds nothing new.
 */
export function provenanceForPhase(phase: Phase): SessionRole | null {
  if (phase === "probe") return "probed";
  if (phase === "done") return "reviewed";
  return null;
}

export async function gradeQuiz(answer: QuizAnswer, sessionId: SessionId | null): Promise<QuizGrade> {
  const existing = getGrade(answer.quizId);
  if (existing) return existing;

  const quiz = getDb().select().from(quizzes).where(eq(quizzes.id, answer.quizId)).get();
  if (!quiz) throw new QuizNotFoundError(answer.quizId);
  const correct = assertAnswersExist(quiz.input);
  const optionValues = new Set(quiz.input.options.map((option) => option.value));
  if (!answer.dontKnow) {
    for (const value of answer.selected) {
      if (!optionValues.has(value)) throw new InvalidQuizError(`selected ${value} is not an option`);
    }
  }

  const outcome = outcomeFor(answer, correct);
  const conceptIds = quiz.conceptIds.map((id) => id as ConceptId);
  const now = Date.now();

  // Order matters: scheduleCards checks pre-answer mastery before any BKT write or
  // prerequisite decay, applyEvidence updates every concept from its pre-answer mastery,
  // and decayFrom then decays dependents of any solid concept that lapsed.
  for (const id of conceptIds) ensureCard(id, now);
  const lapsingSolid = scheduleCards(conceptIds, outcome, answer.confidence, now);

  for (const id of conceptIds) {
    const row = getDb().select().from(conceptState).where(eq(conceptState.conceptId, id)).get();
    const before = {
      conceptId: id,
      mastery: row?.mastery ?? 0,
      evidenceCount: row?.evidenceCount ?? 0,
      lastEvidenceAt: row?.lastEvidenceAt ?? null,
      retrievability: retrievability(id, now),
    };
    const next = applyEvidence(before, {
      correct: outcome.kind === "correct",
      dontKnow: outcome.kind === "dont_know",
      optionCount: quiz.input.options.length,
      confidence: answer.confidence,
    });
    upsertMastery(id, next.mastery, next.evidenceCount, next.lastEvidenceAt);
  }

  await decayFrom(lapsingSolid);

  if (outcome.kind === "wrong" && answer.confidence === "sure") {
    const selected = new Set(answer.selected);
    const labels = quiz.displayOptions.filter((option) => selected.has(option.value)).map((option) => option.label);
    const description = `Confident wrong answer on "${quiz.input.question}": ${labels.join(", ")}`;
    for (const id of conceptIds) await kg.recordMisconception(id, description);
  }

  getDb()
    .insert(quizAttempts)
    .values({
      id: nanoid(),
      quizId: answer.quizId,
      sessionId,
      conceptIds: quiz.conceptIds,
      outcome,
      optionCount: quiz.input.options.length,
      confidence: answer.confidence,
      note: answer.note,
      createdAt: Date.now(),
    })
    .run();

  const grade = getGrade(answer.quizId);
  if (!grade) throw new Error(`grade for ${answer.quizId} was not stored`);

  if (sessionId) {
    const role = provenanceForPhase(getSession(sessionId)?.phase ?? "probe");
    if (role) await kg.linkSession(sessionId, conceptIds, role);
  } else {
    // A spaced review has no session of its own. Record it against the sessions that taught
    // the concept, so a review is never unattributed evidence.
    for (const id of conceptIds) {
      const taughtBy = getDb()
        .select()
        .from(sessionConcepts)
        .all()
        .filter((row) => row.conceptId === id && row.role === "taught")
        .map((row) => row.sessionId as SessionId);
      for (const taughtIn of taughtBy) await kg.linkSession(taughtIn, [id], "reviewed");
    }
  }
  return grade;
}
