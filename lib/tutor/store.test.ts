import { describe, expect, it } from "vitest";
import type { SessionId } from "@/lib/domain";
import { isTurnRunning, trackTurn } from "@/lib/tutor/store";

describe("trackTurn", () => {
  it("reports a session's turn as running until its promise settles, even if it fails", async () => {
    const id = "s-turn" as SessionId;
    let finish!: () => void;
    const turn = new Promise<void>((resolve) => (finish = resolve));
    trackTurn(id, turn);
    expect(isTurnRunning(id)).toBe(true);
    finish();
    await turn;
    await Promise.resolve();
    expect(isTurnRunning(id)).toBe(false);

    const failing = Promise.reject(new Error("aborted"));
    trackTurn(id, failing);
    expect(isTurnRunning(id)).toBe(true);
    await failing.catch(() => {});
    await Promise.resolve();
    expect(isTurnRunning(id)).toBe(false);
  });
});
