import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { pageTurns } from "../src/turns.ts";

void suite("turns taken with a page", () => {
  void test("each comes in a task of its own, in the order asked for", async (t) => {
    const ports: MessagePort[] = [];
    const Channel = globalThis.MessageChannel;
    globalThis.MessageChannel = class extends Channel {
      constructor() {
        super();
        ports.push(this.port1, this.port2);
      }
    };
    t.after(() => {
      globalThis.MessageChannel = Channel;
      ports.forEach((port) => port.close());
    });
    const turns = pageTurns();
    const order: string[] = [];
    const before = turns.now();
    // However long a chain of microtasks, it ends before a new task.
    void (async () => {
      for (let i = 0; i < 20; i++) {
        await Promise.resolve();
      }
      order.push("microtasks");
    })();
    await turns.next();
    order.push("turn");
    assert.deepEqual(order, ["microtasks", "turn"]);
    await Promise.all([
      turns.next().then(() => order.push("first")),
      turns.next().then(() => order.push("second")),
    ]);
    assert.deepEqual(order.slice(2), ["first", "second"]);
    assert.ok(turns.now() >= before);
  });
});
