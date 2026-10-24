"use client";

import { useEffect, useRef, useState } from "react";
import { MonitorPlayIcon, MonitorXIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { WIDGET_MESSAGE } from "@/lib/tutor/widgetDocument";

export type WidgetCardProps = { brief: string; url: string | null; failed: boolean };

const MAX_HEIGHT = 900;
/** The iframe is border-box with a 1px border, so its height must cover the content plus both borders. */
const FRAME_BORDER = 2;

export function WidgetCard({ brief, url, failed }: WidgetCardProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as { type?: unknown; height?: unknown };
      if (data?.type === WIDGET_MESSAGE && typeof data.height === "number" && data.height > 0) {
        setHeight(Math.min(MAX_HEIGHT, Math.ceil(data.height) + FRAME_BORDER));
      }
    };
    window.addEventListener("message", onMessage);
    frameRef.current?.contentWindow?.postMessage({ type: WIDGET_MESSAGE, request: "height" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (failed) {
    return (
      <figure className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
        <MonitorXIcon className="size-4 shrink-0" aria-hidden />
        <figcaption>Couldn&apos;t build an interactive visual for this one: {brief}</figcaption>
      </figure>
    );
  }

  return (
    <figure className="max-w-[70ch] space-y-2">
      {url === null ? (
        <div role="status" aria-label="Building an interactive visual" className="relative">
          <Skeleton className="aspect-[16/11] w-full rounded-xl" />
          <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <MonitorPlayIcon className="size-4 animate-pulse" aria-hidden />
            Building an interactive visual…
          </p>
        </div>
      ) : (
        <iframe
          ref={frameRef}
          src={url}
          title={brief}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={(e) => e.currentTarget.contentWindow?.postMessage({ type: WIDGET_MESSAGE, request: "height" }, "*")}
          style={height ? { height } : undefined}
          className={`w-full animate-in rounded-xl border bg-white fade-in-0 ${height ? "" : "aspect-[16/11]"}`}
        />
      )}
      <figcaption className="text-xs text-muted-foreground">{brief}</figcaption>
    </figure>
  );
}
