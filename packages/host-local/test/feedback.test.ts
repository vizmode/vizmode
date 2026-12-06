import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  feedbackFrom,
  feedbackSince,
  formatFeedback,
} from "../src/feedback.ts";

void suite("vizmode feedback", () => {
  const now = Date.parse("2026-12-06T12:00:00.000Z");

  void test("reads --since as a span back from now or as a date, and nothing else", () => {
    assert.equal(feedbackSince("7d", now), now - 7 * 86_400_000);
    assert.equal(feedbackSince("12h", now), now - 12 * 3_600_000);
    assert.equal(feedbackSince("30m", now), now - 30 * 60_000);
    assert.equal(
      feedbackSince("2026-12-01", now),
      Date.parse("2026-12-01T00:00:00.000Z"),
    );
    assert.equal(feedbackSince("soon", now), undefined);
    assert.equal(feedbackSince("7w", now), undefined);
  });

  void test("prints a local report as it always has, and keeps only those since, oldest first", () => {
    const old = {
      session: "dev",
      beat: "",
      message: "older",
      at: "2026-11-01T00:00:00.000Z",
    };
    const recent = {
      session: "20261206-110000",
      beat: "b2",
      message: "first line\nsecond line",
      at: "2026-12-06T11:00:00.000Z",
    };
    const kept = feedbackFrom([recent, old], feedbackSince("7d", now));
    assert.deepEqual(kept, [recent]);
    assert.equal(
      formatFeedback(feedbackFrom([recent, old])),
      `2026-11-01T00:00:00.000Z  dev\n  older\n\n` +
        `2026-12-06T11:00:00.000Z  20261206-110000 b2\n  first line\n  second line\n\n`,
    );
    assert.equal(formatFeedback(kept, true), `${JSON.stringify(recent)}\n`);
  });
});
