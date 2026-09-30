"use client";

import { useState } from "react";
import { ImageOffIcon, PaletteIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export type VisualCardProps = { brief: string; url: string | null; failed: boolean };

export function VisualCard({ brief, url, failed }: VisualCardProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);

  if (failed || (url !== null && brokenUrl === url)) {
    return (
      <figure className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
        <ImageOffIcon className="size-4 shrink-0" aria-hidden />
        <figcaption>Couldn&apos;t draw a diagram for this one: {brief}</figcaption>
      </figure>
    );
  }

  const loaded = url !== null && loadedUrl === url;
  return (
    <figure className="max-w-[70ch] space-y-2">
      {!loaded ? (
        <div role="status" aria-label="Drawing a diagram" className="relative">
          <Skeleton className="h-56 w-full rounded-xl" />
          <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <PaletteIcon className="size-4 animate-pulse" aria-hidden />
            Drawing a diagram…
          </p>
        </div>
      ) : null}
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={(img) => {
            if (!img?.complete) return;
            if (img.naturalWidth > 0) setLoadedUrl(url);
            else setBrokenUrl(url);
          }}
          src={url}
          alt={brief}
          onLoad={() => setLoadedUrl(url)}
          onError={() => setBrokenUrl(url)}
          className={loaded ? "max-h-[28rem] w-full animate-in rounded-xl border bg-white object-contain fade-in-0" : "sr-only"}
        />
      ) : null}
      <figcaption className="text-xs text-muted-foreground">{brief}</figcaption>
    </figure>
  );
}
