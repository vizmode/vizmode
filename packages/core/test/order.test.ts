import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { ABOVE_GRACE, holdForTurnAbove } from "../src/order.ts";

const at = (ms: number) => new Date(ms).toISOString();
const T = Date.parse("2026-12-06T00:21:33.100Z");

void suite("holdForTurnAbove", () => {
  void test("holds when both views appear together, long after the commits", () => {
    // The real case: b4 and b5 committed a minute before Desktop showed
    // their views. b5's view asks before b4's has even said it is open.
    assert.equal(
      holdForTurnAbove(undefined, { now: T, since: T, duration: 20 }),
      true,
    );
    // b4's view opens, then plays: b5 keeps holding.
    assert.equal(
      holdForTurnAbove(
        { opened: at(T + 50) },
        { now: T + 400, since: T, duration: 20 },
      ),
      true,
    );
    assert.equal(
      holdForTurnAbove(
        { opened: at(T + 50), played: at(T + 390) },
        { now: T + 10_000, since: T, duration: 20 },
      ),
      true,
    );
    // b4 ends: b5 plays.
    assert.equal(
      holdForTurnAbove(
        { opened: at(T + 50), played: at(T + 390), ended: at(T + 20_400) },
        { now: T + 20_500, since: T, duration: 20 },
      ),
      false,
    );
  });

  void test("holds while the view above waits for its own turn above", () => {
    assert.equal(
      holdForTurnAbove(
        { opened: at(T) },
        { now: T + 60_000, since: T, duration: 20 },
      ),
      true,
    );
  });

  void test("does not hold for a turn nobody is going to play", () => {
    // No view above appeared within the grace period.
    assert.equal(
      holdForTurnAbove(undefined, {
        now: T + ABOVE_GRACE,
        since: T,
        duration: 20,
      }),
      false,
    );
    // Its view opened long ago and was never played.
    assert.equal(
      holdForTurnAbove(
        { opened: at(T - 3_600_000) },
        { now: T + ABOVE_GRACE, since: T, duration: 20 },
      ),
      false,
    );
    // It was started and left paused well past its length.
    assert.equal(
      holdForTurnAbove(
        { played: at(T - 60_000) },
        { now: T, since: T, duration: 20 },
      ),
      false,
    );
  });

  void test("a replay of the turn above holds again until it ends", () => {
    assert.equal(
      holdForTurnAbove(
        { played: at(T), ended: at(T - 5_000) },
        { now: T + 2_000, since: T, duration: 20 },
      ),
      true,
    );
  });
});
