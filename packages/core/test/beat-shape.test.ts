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

  void test("play is a step of its own, timed like the others, never in seconds", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { say: "Do, re." },
        { play: { notes: ["C4", "D4"] }, at: ["do", "re"], over: "line" },
      ]),
      [],
    );
    assert.deepEqual(check([{ play: ["C4"] }]), [
      'script[0].play: {"notes": ["C4", "G4"], "wave"?: "sine" | "harmonic" | "pluck", "pulse"?: id or ids}; a list inside "notes" is a chord (guide: sound)',
    ]);
    assert.deepEqual(check([{ play: { notes: ["C4"] }, duration: 1 }]), [
      'script[0] (play): unknown key "duration" (beats have no seconds; use "at" a word of the line and "over" a span)',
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

  void test("backdrop is true or false, on add and on set", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", backdrop: true } },
        { set: "o", backdrop: false },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", backdrop: "yes" } },
        { set: "o", backdrop: null },
      ]),
      [
        "script[0].add.backdrop: true marks the node as background texture, false as content",
        "script[1].backdrop: true marks the node as background texture, false as content",
      ],
    );
  });

  void test("placement keys beside a node's own say they go under place", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([{ add: { id: "o", use: "Organ", origin: [1, -0.5] } }]),
      [
        'script[0].add: "origin" is a placement and belongs under "place": write "place": {"origin":[1,-0.5]}',
      ],
    );
    // Joined with the place there is, and on a set too, where "at"
    // stays the step's own timing word.
    assert.deepEqual(
      check([
        { say: "Then it moves." },
        {
          set: "o",
          place: { beside: "a" },
          gap: 0.3,
          side: "left",
          at: "moves",
        },
      ]),
      [
        'script[1] (set): "gap", "side" are placements and belong under "place": write "place": {"beside":"a","gap":0.3,"side":"left"}',
      ],
    );
  });

  void test("node keys on an add step say where they go, opacity what to use", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot" }, opacity: 0.4 },
        { add: { id: "p", use: "Dot" }, z: 2 },
      ]),
      [
        'script[0] (add): unknown key "opacity" (a node\'s lasting opacity belongs inside it: {"add": {"id": …, "use": …, "opacity": 0.5}}; to fade it in as it arrives, give the step "style": "fade"; to bring a list in one after another, "stagger": true)',
        'script[1] (add): unknown key "z" (it belongs inside the node: {"add": {"id": …, "use": …, "z": …}})',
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
