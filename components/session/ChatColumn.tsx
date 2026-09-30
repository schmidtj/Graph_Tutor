"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { ChatItemView, type ChatActions } from "@/components/chat/registry";
import type { ChatItem } from "@/lib/api-types";
import { isNearBottom } from "@/lib/ui/session";

function scrollToBottom() {
  window.scrollTo({ top: document.documentElement.scrollHeight });
}

function StreamingIndicator({ writing }: { writing: boolean }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="flex gap-1" aria-hidden>
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-1.5 animate-bounce rounded-full bg-primary/60 motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
      <span className={writing ? "sr-only" : undefined}>{writing ? "Your tutor is writing" : "Thinking"}</span>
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
  const last = visible.at(-1);
  const writing = last?.kind === "assistant_text" && last.streaming;
  const latestId = last?.id;

  return (
    <ol ref={listRef} aria-label="Conversation" className="flex flex-col gap-6 pb-2">
      {visible.map((item) => (
        <li key={item.id} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none">
          <ChatItemView item={item} actions={actions} isLatest={item.id === latestId} />
        </li>
      ))}
      {streaming ? (
        <li>
          <StreamingIndicator writing={writing} />
        </li>
      ) : null}
    </ol>
  );
}
