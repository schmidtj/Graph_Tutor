import { describe, expect, it } from "vitest";
import type { ChatItem } from "@/lib/api-types";
import { phaseSteps } from "@/lib/ui/phases";
import { graphRefreshKey, isNearBottom, nextTurnWait, slugify, thinkingWait } from "@/lib/ui/session";

describe("graphRefreshKey", () => {
  it("changes when a quiz is graded or a step event arrives, not while text streams", () => {
    const items: ChatItem[] = [
      { kind: "assistant_text", id: "a", markdown: "hi", streaming: true },
      { kind: "quiz", id: "q1", quiz: null, grade: null },
      { kind: "quiz", id: "q2", quiz: null, grade: { quizId: "x", outcome: { kind: "correct" }, correctValues: [], explanation: "" } },
      { kind: "node_event", id: "n1", nodeKey: "k", label: "K", event: "done" },
    ];
    expect(graphRefreshKey(items)).toBe("q2,n1");
    expect(graphRefreshKey([{ ...items[0], markdown: "hi there" } as ChatItem, ...items.slice(1)])).toBe("q2,n1");
  });
});

describe("thinkingWait", () => {
  it("counts seconds, and adds the longer-turn note at 15s", () => {
    expect(thinkingWait(0)).toEqual({ label: "Thinking… 0s", hint: null });
    expect(thinkingWait(12)).toEqual({ label: "Thinking… 12s", hint: null });
    expect(thinkingWait(15)).toEqual({
      label: "Thinking… 15s",
      hint: "Working out the next step. Longer turns usually mean fact-checking or planning.",
    });
  });
});

describe("nextTurnWait", () => {
  it("waits only until the first new visible item of a turn, then resets", () => {
    expect(nextTurnWait(null, false, ["a"])).toEqual({ baseline: null, waiting: false });
    const started = nextTurnWait(null, true, ["a"]);
    expect(started).toEqual({ baseline: ["a"], waiting: true });
    expect(nextTurnWait(started.baseline, true, ["a"])).toEqual({ baseline: ["a"], waiting: true });
    expect(nextTurnWait(started.baseline, true, ["a", "b"])).toEqual({ baseline: ["a"], waiting: false });
    expect(nextTurnWait(started.baseline, false, ["a", "b"])).toEqual({ baseline: null, waiting: false });
    expect(nextTurnWait(null, true, ["a", "b"])).toEqual({ baseline: ["a", "b"], waiting: true });
  });
});

describe("isNearBottom", () => {
  it("is true within the threshold of the bottom", () => {
    expect(isNearBottom({ scrollTop: 840, viewportHeight: 1000, scrollHeight: 2000 })).toBe(true);
    expect(isNearBottom({ scrollTop: 800, viewportHeight: 1000, scrollHeight: 2000 })).toBe(false);
  });
});

describe("slugify", () => {
  it("makes a readable file name from a goal", () => {
    expect(slugify("What is a derivative, really?")).toBe("what-is-a-derivative-really");
    expect(slugify("Teach me: Möbius strips")).toBe("teach-me-mobius-strips");
    expect(slugify("???")).toBe("lesson");
  });
});

describe("phaseSteps", () => {
  it("marks earlier phases complete and the active one current", () => {
    expect(phaseSteps("plan")).toEqual([
      { phase: "probe", state: "complete" },
      { phase: "plan", state: "current" },
      { phase: "teach", state: "upcoming" },
    ]);
    expect(phaseSteps("done").map((s) => s.state)).toEqual(["complete", "complete", "complete"]);
  });
});
