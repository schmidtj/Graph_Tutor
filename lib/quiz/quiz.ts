import type { PublicQuiz, QuizAnswer, QuizGrade, QuizInput, SessionId } from "@/lib/domain";

/**
 * Resolves the quiz's concepts in the graph, shuffles options, and persists the full input
 * under `quizId`. Idempotent per quizId, so a retried stream does not duplicate or reshuffle.
 */
export async function createQuiz(
  quizId: string,
  input: QuizInput,
  sessionId: SessionId | null,
): Promise<PublicQuiz> {
  void quizId;
  void input;
  void sessionId;
  throw new Error("not implemented");
}

/** The stored public view of a quiz, or null if unknown. */
export function getPublicQuiz(quizId: string): PublicQuiz | null {
  void quizId;
  throw new Error("not implemented");
}

/** The stored grade if this quiz was already answered, or null. */
export function getGrade(quizId: string): QuizGrade | null {
  void quizId;
  throw new Error("not implemented");
}

/**
 * Grades against the stored answer, records the attempt, updates mastery, records a
 * misconception on a confident wrong answer, and creates or reviews the concept's SRS card.
 * Idempotent per quizId: a second call returns the first grade.
 */
export async function gradeQuiz(answer: QuizAnswer, sessionId: SessionId | null): Promise<QuizGrade> {
  void answer;
  void sessionId;
  throw new Error("not implemented");
}
