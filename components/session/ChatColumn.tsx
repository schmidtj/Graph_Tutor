"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChatItemView, type ChatActions } from "@/components/chat/registry";
import type { ChatItem } from "@/lib/api-types";
import { isNearBottom, nextTurnWait, thinkingWait } from "@/lib/ui/session";

function useElapsedSeconds(active: boolean): number {
  const startedAt = useRef<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  if (!active && elapsed !== 0) setElapsed(0);
  useEffect(() => {
    if (!active) return;
    startedAt.current = Date.now();
    const id = window.setInterval(() => {
      const started = startedAt.current;
      if (started === null) return;
      setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    }, 1000);
    return () => {
      window.clearInterval(id);
      startedAt.current = null;
    };
  }, [active]);
  return active ? elapsed : 0;
}

function scrollToBottom() {
  window.scrollTo({ top: document.documentElement.scrollHeight });
}

function StreamingIndicator({ mode, elapsed }: { mode: "waiting" | "writing" | "thinking"; elapsed: number }) {
  const wait = thinkingWait(elapsed);
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-1 text-sm text-muted-foreground">
      <div className="flex items-center gap-2">
        <span className="flex gap-1" aria-hidden>
          {[0, 150, 300].map((delay) => (
            <span key={delay} className="size-1.5 animate-bounce rounded-full bg-primary/60 motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />
          ))}
        </span>
        {mode === "waiting" ? <span aria-hidden>{wait.label}</span> : null}
        <span className={mode === "thinking" ? undefined : "sr-only"}>{mode === "writing" ? "Your tutor is writing" : "Thinking"}</span>
      </div>
      {mode === "waiting" && wait.hint ? <p className="max-w-[70ch] text-xs leading-5">{wait.hint}</p> : null}
    </div>
  );
}

export function ChatColumn({ items, actions, streaming }: { items: ChatItem[]; actions: ChatActions; streaming: boolean }) {
  const listRef = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  const lastUserId = useRef<string | null>(null);

  useEffect(() => {
    const onScroll = () => {
      stick.current = isNearBottom({
        scrollTop: window.scrollY,
        viewportHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => stick.current && scrollToBottom());
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const lastUser = items.findLast((i) => i.kind === "user_text");
    const sentNow = lastUser !== undefined && lastUser.id !== lastUserId.current && lastUserId.current !== null;
    lastUserId.current = lastUser?.id ?? "";
    if (sentNow) stick.current = true;
    if (stick.current) scrollToBottom();
  }, [items]);

  const visible = items.filter((i) => i.kind !== "assistant_text" || i.markdown !== "");
  const visibleIds = visible.map((item) => item.id);
  const [baseline, setBaseline] = useState<readonly string[] | null>(null);
  const turn = nextTurnWait(baseline, streaming, visibleIds);
  if (turn.baseline !== baseline) setBaseline(turn.baseline);
  const elapsed = useElapsedSeconds(turn.waiting);
  const last = visible.at(-1);
  const writing = last?.kind === "assistant_text" && last.streaming;
  const latestId = last?.id;
  const mode = turn.waiting ? "waiting" : writing ? "writing" : "thinking";

  return (
    <ol ref={listRef} aria-label="Conversation" className="flex flex-col gap-6 pb-2">
      {visible.map((item) => (
        <li key={item.id} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none">
          <ChatItemView item={item} actions={actions} isLatest={item.id === latestId} />
        </li>
      ))}
      {streaming ? (
        <li>
          <StreamingIndicator mode={mode} elapsed={elapsed} />
        </li>
      ) : null}
    </ol>
  );
}
