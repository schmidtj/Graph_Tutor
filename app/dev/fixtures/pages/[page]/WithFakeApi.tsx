"use client";

import { useEffect, useState } from "react";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { GraphExplorer } from "@/components/graph/GraphExplorer";
import { ReviewLoop } from "@/components/review/ReviewLoop";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { createFakeApi } from "@/lib/ui/fakeApi";

export const FAKE_PAGES = { dashboard: Dashboard, graph: GraphExplorer, review: ReviewLoop, settings: SettingsForm } as const;
export type FakePage = keyof typeof FAKE_PAGES;

const realFetch = typeof window === "undefined" ? null : window.fetch.bind(window);

let mounted = 0;

function patchFetch(api: ReturnType<typeof createFakeApi>) {
  if (!realFetch) return;
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    return (await api(method, url.pathname, body)) ?? realFetch(input, init);
  };
}

export function WithFakeApi({ page }: { page: FakePage }) {
  const [api] = useState(() => {
    const created = createFakeApi();
    patchFetch(created);
    return created;
  });
  useEffect(() => {
    mounted += 1;
    patchFetch(api);
    return () => {
      mounted -= 1;
      // Deferred so Strict Mode's simulated remount keeps the patch while children refetch.
      queueMicrotask(() => {
        if (mounted === 0 && realFetch) window.fetch = realFetch;
      });
    };
  }, [api]);
  const Page = FAKE_PAGES[page];
  return (
    <>
      <p className="mb-6 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">Fixture data. Every request to /api is answered locally.</p>
      <Page />
    </>
  );
}
