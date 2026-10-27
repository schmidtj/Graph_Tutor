import { describe, expect, it } from "vitest";
import type { SessionId } from "@/lib/domain";
import { isCurrentTurn, isTurnRunning, trackTurn } from "@/lib/tutor/store";

describe("trackTurn", () => {
  it("reports a session's turn as running until its promise settles, even if it fails", async () => {
    const id = "s-turn" as SessionId;
    let finish!: () => void;
    const turn = new Promise<void>((resolve) => (finish = resolve));
    const generation = trackTurn(id, turn);
    expect(isTurnRunning(id)).toBe(true);
    expect(isCurrentTurn(id, generation)).toBe(true);
    finish();
    await turn;
    await Promise.resolve();
    expect(isTurnRunning(id)).toBe(false);
    expect(isCurrentTurn(id, generation)).toBe(true);

    const failing = Promise.reject(new Error("aborted"));
    const failedGeneration = trackTurn(id, failing);
    expect(isTurnRunning(id)).toBe(true);
    expect(isCurrentTurn(id, generation)).toBe(false);
    expect(isCurrentTurn(id, failedGeneration)).toBe(true);
    await failing.catch(() => {});
    await Promise.resolve();
    expect(isTurnRunning(id)).toBe(false);
  });

  it("keeps the session running until every overlapping drain settles", async () => {
    const id = "s-overlap" as SessionId;
    let finishFirst!: () => void;
    let failSecond!: (error: Error) => void;
    const first = new Promise<void>((resolve) => (finishFirst = resolve));
    const second = new Promise<void>((_, reject) => (failSecond = reject));
    const firstGeneration = trackTurn(id, first);
    const secondGeneration = trackTurn(id, second);
    expect(isTurnRunning(id)).toBe(true);
    expect(isCurrentTurn(id, firstGeneration)).toBe(false);
    expect(isCurrentTurn(id, secondGeneration)).toBe(true);

    finishFirst();
    await first;
    await Promise.resolve();
    expect(isTurnRunning(id)).toBe(true);
    expect(isCurrentTurn(id, secondGeneration)).toBe(true);

    failSecond(new Error("stopped"));
    await second.catch(() => {});
    await Promise.resolve();
    expect(isTurnRunning(id)).toBe(false);
    expect(isCurrentTurn(id, firstGeneration)).toBe(false);
    expect(isCurrentTurn(id, secondGeneration)).toBe(true);
  });
});
