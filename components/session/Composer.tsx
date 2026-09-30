"use client";

import { useState } from "react";
import { ArrowUpIcon, HandIcon, SquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

function focusAwaitingCard() {
  const cards = document.querySelectorAll<HTMLElement>("[data-awaiting]");
  const card = cards[cards.length - 1];
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.focus({ preventScroll: true });
}

export type ComposerProps = {
  streaming: boolean;
  awaitingInteraction: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
};

export function Composer({ streaming, awaitingInteraction, onSend, onStop }: ComposerProps) {
  const [text, setText] = useState("");
  const canSend = !streaming && text.trim() !== "";

  function send() {
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  return (
    <div className="sticky bottom-0 z-10 -mx-1 bg-linear-to-t from-background from-70% to-transparent px-1 pt-6 pb-4">
      {awaitingInteraction && !streaming ? (
        <p className="mb-2 flex animate-in items-center gap-2 text-sm text-muted-foreground fade-in-0" role="status">
          <HandIcon className="size-4 shrink-0" aria-hidden />
          <span>Your tutor is waiting on your answer above.</span>
          <button type="button" onClick={focusAwaitingCard} className="rounded font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            Go to it
          </button>
        </p>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-end gap-2 rounded-2xl border bg-card p-2 shadow-sm transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
      >
        <Textarea
          data-composer=""
          aria-label="Message your tutor"
          placeholder={awaitingInteraction ? "Or ask a question, or say what's on your mind" : "Ask a question, or tell your tutor what you think"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          className="max-h-48 min-h-10 resize-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {streaming ? (
          <Button type="button" variant="secondary" size="icon-lg" onClick={onStop} aria-label="Stop the tutor">
            <SquareIcon className="fill-current" />
          </Button>
        ) : (
          <Button type="submit" size="icon-lg" disabled={!canSend} aria-label="Send message">
            <ArrowUpIcon />
          </Button>
        )}
      </form>
      <p className="mt-1.5 px-2 text-[0.7rem] text-muted-foreground">Enter to send, Shift+Enter for a new line</p>
    </div>
  );
}
