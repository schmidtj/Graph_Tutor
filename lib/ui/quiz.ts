import type { QuizGrade } from "@/lib/domain";

export type QuizKeyAction = { type: "pick"; index: number } | { type: "submit" } | { type: "dont_know" };

export type KeyInput = { key: string; inTextField: boolean; modifier: boolean; repeat: boolean };

export function quizKeyAction(e: KeyInput, optionCount: number): QuizKeyAction | null {
  if (e.repeat) return null;
  if (e.inTextField) return e.key === "Enter" && e.modifier ? { type: "submit" } : null;
  if (e.modifier) return e.key === "Enter" ? { type: "submit" } : null;
  if (e.key === "Enter") return { type: "submit" };
  if (e.key === "d" || e.key === "D") return { type: "dont_know" };
  if (/^[1-9]$/.test(e.key)) {
    const index = Number(e.key) - 1;
    return index < optionCount ? { type: "pick", index } : null;
  }
  return null;
}

export function pick(selected: readonly string[], value: string, multiSelect: boolean): string[] {
  if (!multiSelect) return [value];
  return selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];
}

/** What the learner chose, recovered from the grade so a reloaded card shows the same result. */
export function chosenValues(grade: QuizGrade): string[] {
  switch (grade.outcome.kind) {
    case "correct":
      return grade.correctValues;
    case "wrong":
      return grade.outcome.chosen;
    case "dont_know":
      return [];
  }
}

export type OptionMark = "hit" | "missed" | "wrong" | "none";

export function optionMark(value: string, grade: QuizGrade): OptionMark {
  const correct = grade.correctValues.includes(value);
  const chosen = chosenValues(grade).includes(value);
  if (correct) return chosen ? "hit" : "missed";
  return chosen ? "wrong" : "none";
}
