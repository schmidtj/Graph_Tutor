"use client";

import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  return parse<T>(await fetch(url, { signal, headers: { accept: "application/json" } }));
}

export async function sendJson<T>(url: string, method: "POST" | "PUT", body: unknown): Promise<T> {
  return parse<T>(await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}

export type Remote<T> = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; data: T };

/** Fetches `url` (skipped when null) and refetches on `reload()` or when the url changes. */
export function useJson<T>(url: string | null): Remote<T> & { reload(): void } {
  const [attempt, setAttempt] = useState(0);
  const key = url === null ? null : `${attempt}:${url}`;
  const [result, setResult] = useState<{ key: string; value: Remote<T> } | null>(null);

  useEffect(() => {
    if (url === null || key === null) return;
    const controller = new AbortController();
    getJson<T>(url, controller.signal).then(
      (data) => setResult({ key, value: { status: "ready", data } }),
      (e: unknown) => {
        if (!controller.signal.aborted) setResult({ key, value: { status: "error", error: e instanceof Error ? e.message : String(e) } });
      },
    );
    return () => controller.abort();
  }, [url, key]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  const value: Remote<T> = result && result.key === key ? result.value : { status: "loading" };
  return { ...value, reload };
}
