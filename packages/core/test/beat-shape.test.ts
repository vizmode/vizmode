import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { checkBeatShape } from "../src/beat-shape.ts";

const errors = (params: unknown): string[] => {
  const result = checkBeatShape({
    params,
    script: [{ say: "It keeps going." }],
  });
  return "errors" in result ? result.errors : [];
};

void suite("beat shape", () => {
  void test("a clock param is declared with clock: true and a number", () => {
    assert.deepEqual(errors({ t: { value: 0, clock: true } }), []);
    assert.deepEqual(errors({ t: { value: 0, clock: "yes" } }), [
      'params.t.clock: true makes the param a clock, counting playback seconds from its value; leave "clock" out for an ordinary param',
    ]);
    assert.equal(errors({ t: { value: 0, clock: false } }).length, 1);
    assert.deepEqual(errors({ t: { value: true, clock: true } }), [
      'params.t: a clock counts seconds, so its "value" is the number it starts from, such as {"value": 0, "clock": true}',
    ]);
  });

  void test("within names a node: a string on add, a string or null on set", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", within: "cell" } },
        { set: "o", within: null },
        { set: "o", within: "cell" },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", within: 3 } },
        { set: "o", within: ["cell"] },
      ]),
      [
        "script[0].add.within: the id of the node whose shape this one sits inside",
        "script[1].within: the id of the node whose shape it sits inside, or null for none",
      ],
    );
  });
});
