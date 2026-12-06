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

  void test("at is a word, or one word per node of a list", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { say: "Dread, then the body." },
        {
          add: [
            { id: "a", use: "Dot" },
            { id: "b", use: "Dot" },
          ],
          at: ["dread", "body"],
        },
        { pulse: ["a", "b"], at: "dread", stagger: true },
      ]),
      [],
    );
    const list =
      'a word of the line, as a string, or for a list of nodes one word per node, such as ["dread", "body"]';
    assert.deepEqual(
      check([
        { add: { id: "a", use: "Dot" }, at: [] },
        { add: { id: "b", use: "Dot" }, at: ["dread", 2] },
        { add: { id: "c", use: "Dot" }, at: 3, over: ["x"] },
        { pulse: "a", stagger: "yes" },
      ]),
      [
        `script[0].at: ${list}`,
        `script[1].at: ${list}`,
        `script[2].at: ${list}`,
        "script[2].over: a word of the line, as a string",
        "script[3].stagger: true, to bring a list of nodes in one after another",
      ],
    );
  });

  void test("via on set is arc or a list of names; shape on flow is a node id", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { set: "her", place: { beside: "s2" }, via: "arc" },
        { set: "her", place: { beside: "s3" }, via: ["c1", "golgi.trans"] },
        { flow: ["golgi.trans", "membrane"], shape: "vesicle" },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { set: "her", place: { beside: "s2" }, via: "hop" },
        { flow: ["a", "b"], shape: ["vesicle"] },
      ]),
      [
        'script[0].via: how the node travels to its new place: "arc" to hop over, or a list of connectors, arrows, nodes or parts ("golgi.trans") to travel along, in order',
        "script[1].shape: the id of a node whose drawing travels in place of the packet",
      ],
    );
  });
});
