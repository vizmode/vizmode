/**
 * The in-chat view's events reach the server in the order the view
 * sent them, whatever each call's way through the host takes: the
 * server stamps each as it arrives, and Claude reads them so.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { App } from "@modelcontextprotocol/ext-apps";
import { McpSource } from "../src/mcp-source.ts";

/** A host whose calls take as long as `delay` says, logging arrivals. */
function host(delay: (n: number) => number, fail = (_n: number) => false) {
  const arrived: string[] = [];
  let n = 0;
  const app = {
    callServerTool: (call: { arguments: { kind: string; beat: string } }) => {
      const i = n++;
      return new Promise((resolve, reject) =>
        setTimeout(() => {
          arrived.push(`${call.arguments.kind} ${call.arguments.beat}`);
          if (fail(i)) {
            reject(new Error("the host dropped it"));
          } else {
            resolve({ content: [] });
          }
        }, delay(i)),
      );
    },
  } as unknown as App;
  return { app, arrived };
}

/**
 * Waits until `n` calls have arrived, however long a loaded computer
 * takes, failing only past a deadline no answer should need; then a
 * moment more, so one that should not come has had its chance.
 */
async function arrivedAll(
  arrived: readonly string[],
  n: number,
): Promise<void> {
  const end = Date.now() + 10_000;
  while (arrived.length < n && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 5));
  }
  await new Promise((r) => setTimeout(r, 20));
}

void suite("the in-chat view's events", () => {
  void test("arrive in the order sent, though the first call is the slowest", async () => {
    // A turn's end, and the next turn's play a moment later: the first
    // call's way is slow, the second's quick.
    const { app, arrived } = host((i) => (i === 0 ? 60 : 5));
    const source = new McpSource(app, "s1");
    source.send({ kind: "ended", beat: "b1" });
    source.send({ kind: "play", beat: "b2" });
    source.send({ kind: "ended", beat: "b2" });
    await arrivedAll(arrived, 3);
    assert.deepEqual(arrived, ["ended b1", "play b2", "ended b2"]);
  });

  void test("a view whose looks are refused looks less often, not every half second", async (t) => {
    // A page with no observer, visible, as a view is.
    const g = globalThis as unknown as { document?: unknown };
    const had = g.document;
    g.document = {
      visibilityState: "visible",
      addEventListener: () => undefined,
    };
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      let looks = 0;
      let refusing = true;
      const app = {
        callServerTool: () => {
          looks++;
          return refusing
            ? Promise.reject(new Error("too many requests; wait a minute"))
            : Promise.resolve({ structuredContent: { stamp: "s" } });
        },
      } as unknown as App;
      new McpSource(app, "s1").listen(
        () => undefined,
        () => undefined,
      );
      const run = async (ms: number) => {
        for (let i = 0; i < ms / 100; i++) {
          t.mock.timers.tick(100);
          await Promise.resolve();
          await Promise.resolve();
        }
      };
      // A minute of refusals: at most a handful of looks, where every
      // half second would have been 120.
      await run(60_000);
      assert.ok(looks <= 8, `${looks} looks in a minute of refusals`);
      // Answered again, it looks as it does when all is quiet, every
      // few seconds, the wait gone.
      refusing = false;
      await run(31_000);
      const before = looks;
      await run(9_000);
      assert.ok(
        looks - before >= 2,
        `${looks - before} looks in 9 s once answered`,
      );
    } finally {
      g.document = had;
    }
  });

  void test("a refused state is asked again, later each time, and loads once answered", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let asked = 0;
    const app = {
      callServerTool: () => {
        asked++;
        return asked <= 3
          ? Promise.reject(new Error("too many requests; wait a minute"))
          : Promise.resolve({ structuredContent: { id: "s1", beats: [] } });
      },
    } as unknown as App;
    const loading = new McpSource(app, "s1").state();
    for (let i = 0; i < 100 && asked < 4; i++) {
      t.mock.timers.tick(500);
      await Promise.resolve();
      await Promise.resolve();
    }
    assert.equal(((await loading) as unknown as { id: string }).id, "s1");
    assert.equal(asked, 4);
  });

  void test("a state refused every time says so, in the service's words", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const app = {
      callServerTool: () =>
        Promise.reject(new Error("too many requests; wait a minute")),
    } as unknown as App;
    const loading = new McpSource(app, "s1").state();
    const failed = assert.rejects(loading, /too many requests/);
    for (let i = 0; i < 200; i++) {
      t.mock.timers.tick(500);
      await Promise.resolve();
      await Promise.resolve();
    }
    await failed;
  });

  void test("one that fails holds none after it", async () => {
    const { app, arrived } = host(
      () => 5,
      (i) => i === 0,
    );
    const source = new McpSource(app, "s1");
    source.send({ kind: "ended", beat: "b1" });
    source.send({ kind: "play", beat: "b2" });
    await arrivedAll(arrived, 2);
    assert.deepEqual(arrived, ["ended b1", "play b2"]);
  });

  void test("a look that fails loses the connection, once, and the next answered catches up", async (t) => {
    const g = globalThis as unknown as { document?: unknown };
    const had = g.document;
    g.document = {
      visibilityState: "visible",
      addEventListener: () => undefined,
    };
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      let failing = false;
      const app = {
        callServerTool: () =>
          failing
            ? Promise.reject(new Error("the host dropped it"))
            : Promise.resolve({ structuredContent: { stamp: "same" } }),
      } as unknown as App;
      const heard: string[] = [];
      new McpSource(app, "s1").listen(
        () => undefined,
        () => heard.push("open"),
        () => heard.push("lost"),
      );
      const run = async (ms: number) => {
        for (let i = 0; i < ms / 100; i++) {
          t.mock.timers.tick(100);
          await Promise.resolve();
          await Promise.resolve();
        }
      };
      await run(2000);
      // Once as it starts, and once at the first look.
      assert.deepEqual(heard, ["open", "open"]);
      failing = true;
      await run(5000);
      assert.deepEqual(heard, ["open", "open", "lost"], "lost, said once");
      failing = false;
      await run(5000);
      // The stamp is the same as before, but whatever was said while
      // lost went unheard: it catches up all the same.
      assert.deepEqual(heard, ["open", "open", "lost", "open"]);
    } finally {
      g.document = had;
    }
  });
});
