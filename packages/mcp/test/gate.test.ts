/**
 * The gate's timing (src/gate/gate-ops.ts) on a clock the test moves:
 * how long a refusal pauses grants, and when an overdue slot is taken
 * back, each to the millisecond. voice-gate.test.ts runs the gate in
 * workerd, where these would be measured on the wall clock, which a
 * loaded computer stretches.
 */

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { suite, test } from "node:test";
import type { Grant } from "../src/gate/gate.ts";
import { BACKOFF_MS, MAX_BACKOFF_MS } from "../src/gate/gate.ts";
import { Gate } from "../src/gate/gate-ops.ts";

/** A request's grant, once it has come. */
interface Asked {
  grant: Grant | undefined;
}

function ask(gate: Gate, waitMs?: number): Asked {
  const asked: Asked = { grant: undefined };
  void gate.acquire(Date.now(), waitMs).then((g) => {
    asked.grant = g;
  });
  return asked;
}

/** Lets the grants the gate made reach their requests. */
const settle = () => new Promise((r) => setImmediate(r));

/** A gate on the test's clock (setTimeout and Date). */
function gateOn(t: TestContext, o: { limit: number; slotMs?: number }): Gate {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  return new Gate({ ...o, now: () => Date.now() });
}

/**
 * Asks for a slot, and asserts it is granted `ms` later, and not a
 * millisecond sooner. Returns the slot.
 */
async function grantedAfter(
  t: TestContext,
  gate: Gate,
  ms: number,
): Promise<string> {
  const asked = ask(gate);
  await settle();
  if (ms > 0) {
    t.mock.timers.tick(ms - 1);
    await settle();
    assert.equal(asked.grant, undefined, `granted before ${ms} ms`);
    t.mock.timers.tick(1);
    await settle();
  }
  const slot = asked.grant?.slot;
  assert.ok(typeof slot === "string", `not granted at ${ms} ms`);
  return slot;
}

void suite("the gate's timing, on a clock the test moves", () => {
  void test("pauses for a 429's Retry-After, or a pause doubling to its most, until an answer resets it", async (t) => {
    const gate = gateOn(t, { limit: 10 });
    const a = await grantedAfter(t, gate, 0);
    gate.release(a, { refused: true, retryAfter: 1 });
    assert.equal(gate.status().pausedUntil, Date.now() + 1000);
    const b = await grantedAfter(t, gate, 1000);
    // Refused with no Retry-After: the pause doubles each time.
    let slot = b;
    for (const pause of [1000, 2000, 4000, MAX_BACKOFF_MS, MAX_BACKOFF_MS]) {
      gate.release(slot, { refused: true });
      slot = await grantedAfter(t, gate, pause);
    }
    // A request answered resets the pause: the next is granted at once,
    // and the next refusal pauses for the first pause again.
    gate.release(slot, { refused: false });
    const c = await grantedAfter(t, gate, 0);
    gate.release(c, { refused: true });
    const d = await grantedAfter(t, gate, BACKOFF_MS);
    gate.release(d, { refused: false });
    assert.equal(gate.status().held, 0);
  });

  void test("takes back a slot not returned in time, so a crashed story holds none", async (t) => {
    const gate = gateOn(t, { limit: 1, slotMs: 400 });
    const lost = await grantedAfter(t, gate, 0);
    // Never returned: the next waits until the gate takes it back.
    const next = await grantedAfter(t, gate, 400);
    // Returned late, the lost slot changes nothing.
    gate.release(lost, { refused: false });
    assert.equal(gate.status().held, 1);
    const none = ask(gate, 0);
    t.mock.timers.tick(0);
    await settle();
    assert.deepEqual(none.grant, { slot: null }, "no room while next holds");
    gate.release(next, { refused: false });
    assert.equal(gate.status().held, 0);
  });

  void test("answers a request with no slot after its wait, to ask again", async (t) => {
    const gate = gateOn(t, { limit: 1 });
    const held = await grantedAfter(t, gate, 0);
    const asked = ask(gate, 300);
    t.mock.timers.tick(299);
    await settle();
    assert.equal(asked.grant, undefined);
    assert.equal(gate.status().waiting, 1);
    t.mock.timers.tick(1);
    await settle();
    assert.deepEqual(asked.grant, { slot: null });
    assert.equal(gate.status().waiting, 0);
    gate.release(held, { refused: false });
  });
});
