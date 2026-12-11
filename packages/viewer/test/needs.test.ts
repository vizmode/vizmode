import assert from "node:assert/strict";
import { mock, suite, test } from "node:test";
import { Needs, untilLoaded } from "../src/needs.ts";

/** Lets every settled promise run on. */
const settle = () => new Promise<void>((done) => setImmediate(done));

void suite("a part of the player that failed to load (#211)", () => {
  void test("is said at once, stays failed with no clock, and is tried again at the next real need", async () => {
    const timers = mock.method(globalThis, "setTimeout");
    try {
      const needs = new Needs();
      let tries = 0;
      let down = true;
      const said: string[] = [];
      let retried = 0;
      let fonts: Record<string, string> | undefined;
      void untilLoaded(
        () => {
          tries++;
          return down
            ? Promise.reject(new Error("the fonts did not load (404)"))
            : Promise.resolve({ "sans-regular": "Inter" });
        },
        needs,
        {
          failed: (e) => said.push((e as Error).message),
          retrying: () => retried++,
        },
      ).then((f) => (fonts = f));
      await settle();
      assert.deepEqual(said, ["the fonts did not load (404)"], "said at once");
      assert.equal(tries, 1);
      // However long it waits, nothing tries again of its own.
      for (let i = 0; i < 10; i++) {
        await settle();
      }
      assert.equal(tries, 1, "no try of its own");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
      assert.equal(fonts, undefined);
      // A real need, still failing: said again, and waits for the next.
      needs.now();
      await settle();
      assert.equal(tries, 2);
      assert.equal(retried, 1);
      assert.equal(said.length, 2);
      // The next real need, with the fonts there now: loaded.
      down = false;
      needs.now();
      await settle();
      assert.equal(tries, 3);
      assert.deepEqual(fonts, { "sans-regular": "Inter" });
      assert.equal(said.length, 2, "nothing more to say");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
    } finally {
      timers.mock.restore();
    }
  });

  void test("a load that succeeds at once never waits on a need", async () => {
    const needs = new Needs();
    const loaded = await untilLoaded(() => Promise.resolve(7), needs, {
      failed: () => assert.fail("not failed"),
    });
    assert.equal(loaded, 7);
    // A need with no one waiting does nothing.
    needs.now();
  });
});
