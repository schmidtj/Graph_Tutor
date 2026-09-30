import { describe, expect, it } from "vitest";
import { conceptDetailFor, createFakeApi } from "@/lib/ui/fakeApi";

describe("fake api", () => {
  it("walks the review queue to done as quizzes are graded", async () => {
    const api = createFakeApi();
    const titles: string[] = [];
    for (;;) {
      const next = await (await api("GET", "/api/review/next", null))!.json();
      if (next.done) break;
      titles.push(next.concept.name);
      await api("POST", "/api/quiz/grade", { quizId: next.quiz.quizId, selected: [], dontKnow: true, confidence: null, note: null, sessionId: null });
    }
    expect(titles).toEqual(["Limits", "Slope of a line", "Functions"]);
  });

  it("answers unknown routes with null so real fetch runs", async () => {
    expect(await createFakeApi()("GET", "/api/nope", null)).toBe(null);
  });

  it("derives a concept's neighbours from the fixture graph", () => {
    const d = conceptDetailFor("derivative");
    expect(d?.dependsOn.map((c) => c.name)).toEqual(["Limits", "Average rate of change"]);
    expect(d?.dependents.map((c) => c.name)).toEqual(["Chain rule"]);
  });
});
