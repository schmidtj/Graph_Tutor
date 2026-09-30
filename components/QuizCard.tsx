"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CheckIcon, CircleHelpIcon, Loader2Icon, NotebookPenIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Confidence, PublicQuiz, QuizAnswer, QuizGrade } from "@/lib/domain";
import { chosenValues, optionMark, pick, quizKeyAction, type OptionMark } from "@/lib/ui/quiz";
import { cn } from "@/lib/utils";

export type QuizCardProps = {
  quiz: PublicQuiz;
  grade: QuizGrade | null;
  onAnswer: (answer: Omit<QuizAnswer, "quizId">) => Promise<QuizGrade>;
  autoFocus?: boolean;
};

type Stage = { name: "answering" } | { name: "checking"; dontKnow: boolean };

const MARK_STYLE: Record<OptionMark, string> = {
  hit: "border-success/60 bg-success-soft text-foreground",
  missed: "border-success/60 border-dashed bg-success-soft/50 text-foreground",
  wrong: "border-destructive/50 bg-danger-soft text-foreground",
  none: "opacity-60",
};

const MARK_LABEL: Record<OptionMark, string> = {
  hit: "Your answer, correct",
  missed: "Correct answer",
  wrong: "Your answer, not correct",
  none: "",
};

function canTakeFocus(): boolean {
  const active = document.activeElement;
  if (!active || active === document.body) return true;
  return active instanceof HTMLTextAreaElement && "composer" in active.dataset && active.value === "";
}

export function QuizCard({ quiz, grade, onAnswer, autoFocus = false }: QuizCardProps) {
  const headingId = useId();
  const cardRef = useRef<HTMLElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [stage, setStage] = useState<Stage>({ name: "answering" });
  const [localGrade, setLocalGrade] = useState<QuizGrade | null>(null);

  const result = grade ?? localGrade;
  const locked = result !== null || stage.name === "checking";
  const canSubmit = !locked && (quiz.multiSelect ? selected.length > 0 : selected.length === 1);

  useEffect(() => {
    if (autoFocus && !result && canTakeFocus()) cardRef.current?.focus({ preventScroll: true });
  }, [autoFocus, result]);

  async function submit(dontKnow: boolean) {
    if (locked || (!dontKnow && !canSubmit)) return;
    setStage({ name: "checking", dontKnow });
    try {
      const graded = await onAnswer({
        selected: dontKnow ? [] : selected,
        dontKnow,
        confidence: dontKnow ? null : confidence,
        note: note.trim() === "" ? null : note.trim(),
      });
      setLocalGrade(graded);
    } catch {
      toast.error("Couldn't check that answer. Please try again.");
    } finally {
      setStage({ name: "answering" });
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (locked) return;
    const target = e.target as HTMLElement;
    const action = quizKeyAction(
      {
        key: e.key,
        inTextField: target.tagName === "TEXTAREA" || target.tagName === "INPUT",
        modifier: e.metaKey || e.ctrlKey || e.altKey,
        repeat: e.repeat,
      },
      quiz.options.length,
    );
    if (!action) return;
    e.preventDefault();
    if (action.type === "pick") setSelected((s) => pick(s, quiz.options[action.index].value, quiz.multiSelect));
    if (action.type === "submit") void submit(false);
    if (action.type === "dont_know") void submit(true);
  }

  const shownSelection = result ? chosenValues(result) : selected;

  return (
    <section
      ref={cardRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      aria-labelledby={headingId}
      aria-busy={stage.name === "checking"}
      data-awaiting={result ? undefined : "true"}
      className="rounded-2xl border bg-card p-5 shadow-xs outline-none transition-shadow focus-within:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/40 sm:p-6"
    >
      <p className="mb-2 flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <CircleHelpIcon className="size-3.5" aria-hidden />
        Quick check{quiz.multiSelect ? " · pick all that apply" : ""}
      </p>
      <div id={headingId} className="text-base font-medium">
        <Markdown inline>{quiz.question}</Markdown>
      </div>
      {quiz.details ? <Markdown className="mt-2 text-sm text-muted-foreground">{quiz.details}</Markdown> : null}

      <div role={quiz.multiSelect ? "group" : "radiogroup"} aria-labelledby={headingId} className="mt-4 grid gap-2">
        {quiz.options.map((o, i) => {
          const mark = result ? optionMark(o.value, result) : null;
          const isSelected = shownSelection.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role={quiz.multiSelect ? "checkbox" : "radio"}
              aria-checked={isSelected}
              aria-disabled={locked}
              aria-description={mark ? MARK_LABEL[mark] || undefined : undefined}
              onClick={() => !locked && setSelected((s) => pick(s, o.value, quiz.multiSelect))}
              className={cn(
                "group flex w-full items-start gap-3 rounded-xl border bg-background px-3.5 py-3 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                !locked && "hover:border-primary/40 hover:bg-accent/40",
                !mark && isSelected && "border-primary bg-accent/70 ring-1 ring-primary/30",
                mark && MARK_STYLE[mark],
                locked && "cursor-default",
              )}
            >
              <kbd
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border bg-muted font-mono text-[0.7rem] text-muted-foreground",
                  !mark && isSelected && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {i + 1}
              </kbd>
              <Markdown inline className="min-w-0 flex-1">
                {o.label}
              </Markdown>
              {mark && mark !== "none" ? (
                <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-muted-foreground" aria-hidden>
                  {mark === "missed" ? "Correct answer" : "Your answer"}
                  {mark === "wrong" ? <XIcon className="size-4 text-destructive" /> : <CheckIcon className="size-4 text-success" />}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {result ? (
        <GradedFeedback grade={result} note={note.trim() || null} />
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span id={`${headingId}-conf`}>How sure are you?</span>
              <ToggleGroup
                aria-labelledby={`${headingId}-conf`}
                variant="outline"
                size="sm"
                spacing={0}
                value={confidence ? [confidence] : []}
                onValueChange={(v) => setConfidence((v[0] as Confidence | undefined) ?? null)}
                disabled={locked}
              >
                <ToggleGroupItem value="sure">Sure</ToggleGroupItem>
                <ToggleGroupItem value="guessing">Guessing</ToggleGroupItem>
              </ToggleGroup>
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={noteOpen}
              onClick={() => setNoteOpen((o) => !o)}
              disabled={locked}
              className="text-muted-foreground"
            >
              <NotebookPenIcon />
              {noteOpen ? "Hide note" : "Add a note"}
            </Button>
          </div>
          {noteOpen ? (
            <Textarea
              aria-label="Note for the tutor"
              placeholder="Anything you want the tutor to know about your answer"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={locked}
              className="mt-3 min-h-16 animate-in fade-in-0 slide-in-from-top-1"
            />
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button variant="outline" onClick={() => submit(true)} disabled={locked} aria-keyshortcuts="D">
              {stage.name === "checking" && stage.dontKnow ? <Loader2Icon className="animate-spin" /> : null}
              I don&apos;t know
              <kbd className="ml-1 rounded border px-1 font-mono text-[0.65rem] text-muted-foreground">D</kbd>
            </Button>
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {quiz.options.length > 1 ? `1–${Math.min(9, quiz.options.length)} to choose, Enter to check` : "Enter to check"}
              </span>
              <Button onClick={() => submit(false)} disabled={!canSubmit} aria-keyshortcuts="Enter">
                {stage.name === "checking" && !stage.dontKnow ? (
                  <>
                    <Loader2Icon className="animate-spin" />
                    Checking…
                  </>
                ) : (
                  "Check answer"
                )}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

const VERDICT = {
  correct: { title: "Correct", tone: "bg-success-soft text-success", Icon: CheckIcon },
  wrong: { title: "Not quite", tone: "bg-danger-soft text-destructive", Icon: XIcon },
  dont_know: { title: "Good to know. Here's the answer.", tone: "bg-muted text-muted-foreground", Icon: CircleHelpIcon },
} as const;

function GradedFeedback({ grade, note }: { grade: QuizGrade; note: string | null }) {
  const verdict = VERDICT[grade.outcome.kind];
  return (
    <div role="status" className="mt-5 animate-in space-y-3 border-t pt-4 fade-in-0 slide-in-from-bottom-1 motion-reduce:animate-none">
      <p className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium", verdict.tone)}>
        <verdict.Icon className="size-4" aria-hidden />
        {verdict.title}
      </p>
      <Markdown className="text-sm">{grade.explanation}</Markdown>
      {note ? <p className="text-xs text-muted-foreground">Your note: {note}</p> : null}
    </div>
  );
}
