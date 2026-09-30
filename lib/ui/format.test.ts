import { describe, expect, it } from "vitest";
import { percent, relativeTime } from "@/lib/ui/format";

const NOW = Date.UTC(2026, 8, 30, 12);

describe("relativeTime", () => {
  it("describes past times in friendly words", () => {
    expect(relativeTime(NOW - 20_000, NOW)).toBe("just now");
    expect(relativeTime(NOW - 2 * 3_600_000, NOW)).toBe("2 hours ago");
    expect(relativeTime(NOW - 86_400_000, NOW)).toBe("yesterday");
    expect(relativeTime(NOW - 6 * 86_400_000, NOW)).toBe("6 days ago");
  });
});

describe("percent", () => {
  it("rounds and clamps mastery to a whole percent", () => {
    expect(percent(0.644)).toBe("64%");
    expect(percent(1.2)).toBe("100%");
  });
});
