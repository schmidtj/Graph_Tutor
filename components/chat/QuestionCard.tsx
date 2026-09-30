"use client";

import { useId, useState } from "react";
import { CheckIcon, MessageCircleQuestionIcon } from "lucide-react";
import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AskUserQuestionResult } from "@/lib/domain";
import type { ChatItem } from "@/lib/api-types";
import { pick } from "@/lib/ui/quiz";
import { cn } from "@/lib/utils";

export type QuestionCardProps = {
  input: Extract<ChatItem, { kind: "question" }>["input"];
  result: AskUserQuestionResult | null;
  onSubmit: (result: AskUserQuestionResult) => void;
};

export function QuestionCard({ input, result, onSubmit }: QuestionCardProps) {
  const headingId = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [freeText, setFreeText] = useState("");
  const [sent, setSent] = useState<AskUserQuestionResult | null>(null);
  const answer = result ?? sent;
  const text = freeText.trim();
  const canSend = !answer && (selected.length > 0 || text !== "");

  function send() {
    if (!canSend) return;
    const r = { selected, freeText: text === "" ? null : text };
    setSent(r);
    onSubmit(r);
  }

  return (
    <section
      aria-labelledby={headingId}
      data-awaiting={answer ? undefined : "true"}
      tabIndex={-1}
      className="rounded-2xl border bg-card p-5 shadow-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:p-6"
    >
      <p className="mb-2 flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <MessageCircleQuestionIcon className="size-3.5" aria-hidden />
        A question for you{input.allowMultiple ? " · pick any" : ""}
      </p>
      <div id={headingId} className="text-base font-medium">
        <Markdown inline>{input.question}</Markdown>
      </div>
      <div role={input.allowMultiple ? "group" : "radiogroup"} aria-labelledby={headingId} className="mt-4 flex flex-wrap gap-2">
        {input.options.map((o) => {
          const on = (answer?.selected ?? selected).includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role={input.allowMultiple ? "checkbox" : "radio"}
              aria-checked={on}
              aria-disabled={answer !== null}
              onClick={() => !answer && setSelected((s) => (input.allowMultiple ? pick(s, o.value, true) : s[0] === o.value ? [] : [o.value]))}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border bg-background px-3.5 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                !answer && "hover:border-primary/40 hover:bg-accent/40",
                on && "border-primary bg-accent text-accent-foreground",
                answer && !on && "opacity-50",
              )}
            >
              {on ? <CheckIcon className="size-3.5" aria-hidden /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
      {answer ? (
        answer.freeText ? (
          <p className="mt-3 rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm">{answer.freeText}</p>
        ) : null
      ) : (
        <>
          {input.allowFreeText ? (
            <Textarea
              aria-label="Your answer in your own words"
              placeholder="Or say it in your own words"
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              className="mt-3 min-h-12"
            />
          ) : null}
          <div className="mt-4 flex justify-end">
            <Button onClick={send} disabled={!canSend}>
              Send
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
