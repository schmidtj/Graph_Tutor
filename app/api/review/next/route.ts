import { nextReview } from "@/lib/srs/reviewQuiz";

export const runtime = "nodejs";

export async function GET() {
  try {
    return Response.json(await nextReview());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: 500 });
  }
}
