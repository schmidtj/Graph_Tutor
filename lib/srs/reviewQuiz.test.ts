import { describe, expect, it } from "vitest";
import { nextReview } from "@/lib/srs/reviewQuiz";

describe("nextReview", () => {
  it("reports an empty queue when every card is due after the instant", async () => {
    expect(await nextReview(0)).toEqual({ done: true, dueCount: 0 });
  });
});
