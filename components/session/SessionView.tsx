"use client";

import Link from "next/link";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { EmptyState } from "@/components/EmptyState";
import { SessionLayout } from "@/components/session/SessionLayout";
import { Button } from "@/components/ui/button";
import type { SessionId } from "@/lib/domain";
import { useTutorSession } from "@/lib/tutor/client/useTutorSession";

function LiveSession({ sessionId }: { sessionId: SessionId }) {
  const session = useTutorSession(sessionId);
  return <SessionLayout sessionId={sessionId} session={session} />;
}

export function SessionView({ sessionId }: { sessionId: SessionId }) {
  return (
    <ErrorBoundary
      fallback={(reset) => (
        <EmptyState
          title="This lesson couldn't be opened"
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={reset}>
                Try again
              </Button>
              <Button nativeButton={false} render={<Link href="/" />}>
                Back to dashboard
              </Button>
            </div>
          }
        >
          Something went wrong while loading it. Your progress is saved.
        </EmptyState>
      )}
    >
      <LiveSession sessionId={sessionId} />
    </ErrorBoundary>
  );
}
