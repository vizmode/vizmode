import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { AssetSource } from "@vizmode/scene";
import { Credits } from "../src/credits.ts";

const source = (title: string) => ({ title }) as AssetSource;
const settle = () => new Promise((r) => setImmediate(r));

/** Credits whose loads are written down, and fail while `down`. */
function harness() {
  const asked: (readonly string[])[] = [];
  const state = { down: false, changes: 0 };
  const credits = new Credits(
    (ids) => {
      asked.push(ids);
      return state.down
        ? Promise.reject(new Error("no connection"))
        : Promise.resolve(Object.fromEntries(ids.map((i) => [i, source(i)])));
    },
    () => state.changes++,
  );
  return { credits, asked, state };
}

void suite("the credits a story owes", () => {
  void test("are loaded once, as the story comes to owe them", async () => {
    const { credits, asked, state } = harness();
    credits.owe([]);
    assert.deepEqual(asked, [], "a story that owes none loads none");
    credits.owe(["a"]);
    credits.owe(["a"]);
    await settle();
    credits.owe(["a", "b"]);
    await settle();
    credits.owe(["a", "b"]);
    credits.retry();
    assert.deepEqual(asked, [["a"], ["b"]]);
    assert.deepEqual(Object.keys(credits.held), ["a", "b"]);
    assert.equal(state.changes, 2);
  });

  void test("stay failed until a real need asks again", async () => {
    const { credits, asked, state } = harness();
    state.down = true;
    credits.owe(["a"]);
    await settle();
    assert.ok(credits.failed);
    credits.owe(["a"]);
    assert.equal(asked.length, 1);
    state.down = false;
    credits.retry();
    await settle();
    assert.ok(!credits.failed);
    assert.deepEqual(Object.keys(credits.held), ["a"]);
  });
});
