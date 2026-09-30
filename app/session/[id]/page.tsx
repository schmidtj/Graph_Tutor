import { SessionView } from "@/components/session/SessionView";
import type { SessionId } from "@/lib/domain";

export default async function SessionPage({ params }: PageProps<"/session/[id]">) {
  const { id } = await params;
  return <SessionView sessionId={id as SessionId} />;
}
