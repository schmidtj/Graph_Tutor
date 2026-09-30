import { z } from "zod";
import type { SessionId } from "@/lib/domain";
import { gradeQuiz, InvalidQuizError, QuizNotFoundError } from "@/lib/quiz/quiz";

export const runtime = "nodejs";

const gradeBody = z.object({
  quizId: z.string().min(1),
  selected: z.array(z.string()),
  dontKnow: z.boolean(),
  confidence: z.enum(["sure", "guessing"]).nullable(),
  note: z.string().nullable(),
  sessionId: z.string().min(1).nullable(),
});

function failure(error: unknown): Response {
  if (error instanceof QuizNotFoundError) return Response.json({ error: error.message }, { status: 404 });
  if (error instanceof InvalidQuizError || error instanceof z.ZodError) {
    return Response.json({ error: error instanceof Error ? error.message : "invalid quiz" }, { status: 400 });
  }
  const message = error instanceof Error ? error.message : String(error);
  return Response.json({ error: message }, { status: 500 });
}

export async function POST(request: Request) {
  try {
    const body = gradeBody.parse(await request.json());
    const grade = await gradeQuiz(
      {
        quizId: body.quizId,
        selected: body.selected,
        dontKnow: body.dontKnow,
        confidence: body.confidence,
        note: body.note,
      },
      body.sessionId === null ? null : (body.sessionId as SessionId),
    );
    return Response.json(grade);
  } catch (error) {
    return failure(error);
  }
}
