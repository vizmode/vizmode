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
});
