/**
 * The in-chat view's events reach the server in the order the view
 * sent them, whatever each call's way through the host takes: the
 * server stamps each as it arrives, and Claude reads them so.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { App } from "@modelcontextprotocol/ext-apps/app-with-deps";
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

const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));

void suite("the in-chat view's events", () => {
  void test("arrive in the order sent, though the first call is the slowest", async () => {
    // A turn's end, and the next turn's play a moment later: the first
    // call's way is slow, the second's quick.
    const { app, arrived } = host((i) => (i === 0 ? 60 : 5));
    const source = new McpSource(app, "s1");
    source.send({ kind: "ended", beat: "b1" });
    source.send({ kind: "play", beat: "b2" });
    source.send({ kind: "ended", beat: "b2" });
    await settle(150);
    assert.deepEqual(arrived, ["ended b1", "play b2", "ended b2"]);
  });

  void test("one that fails holds none after it", async () => {
    const { app, arrived } = host(
      () => 5,
      (i) => i === 0,
    );
    const source = new McpSource(app, "s1");
    source.send({ kind: "ended", beat: "b1" });
    source.send({ kind: "play", beat: "b2" });
    await settle(60);
    assert.deepEqual(arrived, ["ended b1", "play b2"]);
  });
});
