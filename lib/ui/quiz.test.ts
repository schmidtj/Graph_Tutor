import { describe, expect, it } from "vitest";
import type { QuizGrade } from "@/lib/domain";
import { chosenValues, optionMark, pick, quizKeyAction } from "@/lib/ui/quiz";

const key = (k: string, extra: Partial<{ inTextField: boolean; modifier: boolean; repeat: boolean }> = {}) => ({
  key: k,
  inTextField: false,
  modifier: false,
  repeat: false,
  ...extra,
});

describe("quizKeyAction", () => {
  it("maps digits to options within range", () => {
    expect(quizKeyAction(key("1"), 4)).toEqual({ type: "pick", index: 0 });
    expect(quizKeyAction(key("4"), 4)).toEqual({ type: "pick", index: 3 });
    expect(quizKeyAction(key("5"), 4)).toBe(null);
  });

  it("maps Enter to submit and D to I don't know", () => {
    expect(quizKeyAction(key("Enter"), 3)).toEqual({ type: "submit" });
    expect(quizKeyAction(key("d"), 3)).toEqual({ type: "dont_know" });
    expect(quizKeyAction(key("D"), 3)).toEqual({ type: "dont_know" });
  });

  it("leaves typing in the note alone except Ctrl or Cmd+Enter", () => {
    expect(quizKeyAction(key("d", { inTextField: true }), 3)).toBe(null);
    expect(quizKeyAction(key("Enter", { inTextField: true }), 3)).toBe(null);
    expect(quizKeyAction(key("Enter", { inTextField: true, modifier: true }), 3)).toEqual({ type: "submit" });
  });

  it("ignores held keys and shortcuts with modifiers", () => {
    expect(quizKeyAction(key("1", { repeat: true }), 3)).toBe(null);
    expect(quizKeyAction(key("d", { modifier: true }), 3)).toBe(null);
  });
});

describe("pick", () => {
  it("replaces in single select and toggles in multi select", () => {
    expect(pick(["a"], "b", false)).toEqual(["b"]);
    expect(pick(["a"], "b", true)).toEqual(["a", "b"]);
    expect(pick(["a", "b"], "a", true)).toEqual(["b"]);
  });
});

describe("grading marks", () => {
  const wrong: QuizGrade = { quizId: "q", outcome: { kind: "wrong", chosen: ["a", "c"] }, correctValues: ["a", "b"], explanation: "" };
  const unknown: QuizGrade = { quizId: "q", outcome: { kind: "dont_know" }, correctValues: ["b"], explanation: "" };

  it("marks each option against the correct answer and the learner's choice", () => {
    expect(["a", "b", "c", "d"].map((v) => optionMark(v, wrong))).toEqual(["hit", "missed", "wrong", "none"]);
    expect(["a", "b"].map((v) => optionMark(v, unknown))).toEqual(["none", "missed"]);
  });

  it("recovers the learner's choice from the outcome", () => {
    expect(chosenValues({ ...wrong, outcome: { kind: "correct" } })).toEqual(["a", "b"]);
    expect(chosenValues(wrong)).toEqual(["a", "c"]);
    expect(chosenValues(unknown)).toEqual([]);
  });
});
