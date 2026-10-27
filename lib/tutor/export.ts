import { getToolName, isToolUIPart, type UIMessage } from "ai";
import type { AskUserQuestionResult, LessonPlan, PresentPlanResult, QuizGrade, QuizInput } from "@/lib/domain";
import type { SessionRecord } from "@/lib/tutor/store";

type ToolPart = Extract<UIMessage["parts"][number], { toolCallId: string }>;

function mermaidLabel(text: string): string {
  return text.replace(/"/g, "#quot;");
}

export function planMermaid(plan: Pick<LessonPlan, "nodes" | "edges">): string {
  return [
    "```mermaid",
    "graph TD",
    ...plan.nodes.map((node) => `  ${node.key}["${mermaidLabel(node.label)}"]`),
    ...plan.edges.map((edge) => `  ${edge.to} --> ${edge.from}`),
    "```",
  ].join("\n");
}

function labelsFor(input: QuizInput, values: string[]): string {
  return values.map((value) => input.options.find((o) => o.value === value)?.label ?? value).join(", ");
}

function quizMarkdown(part: ToolPart): string {
  const input = part.input as QuizInput;
  const lines = [`**Quiz:** ${input.question}`];
  if (input.details) lines.push("", input.details);
  lines.push("", ...input.options.map((o) => `- ${o.label}`));
  if (part.state !== "output-available") return lines.join("\n");
  const grade = part.output as QuizGrade & { confidence?: string | null; note?: string | null };
  const answer =
    grade.outcome.kind === "dont_know"
      ? "I don't know"
      : grade.outcome.kind === "wrong"
        ? labelsFor(input, grade.outcome.chosen)
        : labelsFor(input, grade.correctValues);
  const mark = grade.outcome.kind === "correct" ? "correct" : grade.outcome.kind === "wrong" ? "wrong" : "not known";
  lines.push("", `**Your answer:** ${answer} (${mark}${grade.confidence ? `, ${grade.confidence}` : ""})`);
  if (grade.note) lines.push(`**Your note:** ${grade.note}`);
  lines.push(`**Correct answer:** ${labelsFor(input, grade.correctValues)}`, "", `**Why:** ${grade.explanation}`);
  return lines.join("\n");
}

function toolMarkdown(part: ToolPart, origin: string): string | null {
  const input = part.input as Record<string, unknown> | undefined;
  const output = part.state === "output-available" ? (part.output as Record<string, unknown>) : null;
  switch (getToolName(part)) {
    case "quiz":
      return input ? quizMarkdown(part) : null;
    case "ask_user_question": {
      const answer = output as AskUserQuestionResult | null;
      const reply = answer ? [...answer.selected, ...(answer.freeText ? [answer.freeText] : [])].join("; ") : "(no answer)";
      return `**Question:** ${String(input?.question ?? "")}\n\n**Your answer:** ${reply}`;
    }
    case "present_plan": {
      if (!input) return null;
      const plan = input as unknown as LessonPlan;
      const result = output as PresentPlanResult | null;
      const verdict = !result ? "" : result.approved ? "\n\n*Plan approved.*" : `\n\n*Changes requested:* ${result.feedback}`;
      return `## Plan\n\n${plan.approach}\n\n${planMermaid(plan)}${verdict}`;
    }
    case "research":
      return output
        ? `<details>\n<summary>Research: ${String(input?.question ?? "")}</summary>\n\n${String(output.brief)}\n\n</details>`
        : null;
    case "visualize":
      if (!output) return null;
      return typeof output.url === "string"
        ? `![${String(input?.brief ?? "visual")}](${origin}${output.url})`
        : `*A visual could not be made: ${String(input?.brief ?? "")}*`;
    case "animate":
      if (!output) return null;
      return typeof output.url === "string"
        ? `[Interactive visual: ${String(input?.brief ?? "")}](${origin}${output.url})`
        : `*An interactive visual could not be made: ${String(input?.brief ?? "")}*`;
    case "finish_probe":
      return output ? "---\n\n*Probe finished. Planning the lesson.*" : null;
    case "set_current_node":
      return output ? `### ${String(output.label)}` : null;
    case "complete_node":
      return output ? `*Completed: ${String(output.label)}*` : null;
    case "finish_session":
      return output ? `## Summary\n\n${String(input?.summary ?? "")}` : null;
    default:
      return null;
  }
}

/** Only answered quizzes show their correct answer, so an export never reveals an open quiz. */
export function sessionMarkdown(session: SessionRecord, messages: UIMessage[], origin: string): string {
  const blocks = [`# ${session.goal}`, `*Phase: ${session.phase}. Exported ${new Date().toISOString().slice(0, 10)}.*`];
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type === "text") {
        if (!part.text.trim()) continue;
        blocks.push(message.role === "user" ? `**You:** ${part.text}` : part.text);
      } else if (isToolUIPart(part)) {
        const block = toolMarkdown(part, origin);
        if (block) blocks.push(block);
      }
    }
  }
  return `${blocks.join("\n\n")}\n`;
}
