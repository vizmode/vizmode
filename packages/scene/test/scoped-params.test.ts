/**
 * Params scoped to the scene that uses them (#178): a new scene drops
 * the params nothing in it reads, keeping their values so a beat
 * committed before still draws as it did; a param's removal goes as
 * its beat ends, checked against what reads it then; and one animate
 * step moves several params at once.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import type { Scene } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const fold = (prev: Scene, beat: Beat) =>
  foldBeat(prev, beat, STANDARD_COMPONENTS);

/** The end of a run of beats, each folded over the one before. */
function story(...beats: Beat[]): Scene {
  return beats.reduce((scene, beat) => {
    const f = fold(scene, beat);
    assert.deepEqual(f.issues, [], JSON.stringify(beat));
    return f.end;
  }, EMPTY_SCENE);
}

const range = (value: number) => ({ value, min: 0, max: 1 });

/** A first scene with a param for each way a node reads one. */
const FIRST: Beat = {
  params: {
    x: range(0.2),
    lr: range(0.5),
    day: range(0.3),
    g: { $: "day * 2" },
    s: range(0.1),
    k: range(1),
    hours: { value: 1, scrub: true },
    unused: range(0),
  },
  script: [
    { say: "Everything that reads a param." },
    {
      add: [
        { id: "dot", use: "Dot", props: { at: [{ $: "x" }, 0] } },
        { id: "knob", use: "Slider", props: { param: "lr" } },
        { id: "grow", use: "Dot", props: { r: { $: "0.1 + g / 10" } } },
        { id: "curve", use: "Plot", props: { f: "k * x^2" } },
        { id: "track", use: "Line", props: { from: [-2, -2], to: [2, -2] } },
      ],
    },
  ],
};

void suite("a new scene keeps only the params it reads", () => {
  void test("those its carried nodes read stay, through derived params and formulas; the rest drop, with their values", () => {
    const before = story(FIRST);
    const f = fold(before, {
      scene: { name: "two", carry: ["grow", "curve", "knob"] },
      script: [{ say: "Some of it carries on." }],
    });
    assert.deepEqual(f.issues, []);
    // grow reads g, derived from day; the Plot's formula reads k and x;
    // the Slider is bound to lr; hours scrubs the story, not a scene.
    assert.deepEqual(f.start.dropped, ["s", "unused"]);
    // Dropped, each keeps its value, so a beat that reads one again
    // without declaring it draws as it did before scenes dropped any.
    assert.deepEqual(f.start.params, before.params);
  });

  void test("a param the opening beat declares or moves is kept", () => {
    const f = fold(story(FIRST), {
      scene: { name: "two" },
      params: { s: range(0.9) },
      script: [{ say: "Only these." }, { animate: "unused", to: 1 }],
    });
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.start.dropped, ["day", "g", "k", "lr", "x"]);
    assert.deepEqual(f.start.params["s"], range(0.9));
  });

  void test("a later beat that reads or declares a dropped param takes it back", () => {
    const two = story(FIRST, {
      scene: { name: "two" },
      script: [{ say: "An empty scene." }],
    });
    assert.deepEqual(two.dropped, ["day", "g", "k", "lr", "s", "unused", "x"]);
    const three = fold(two, {
      params: { lr: range(0.7) },
      script: [
        { say: "Two come back." },
        { add: { id: "late", use: "Dot", props: { r: { $: "0.1 + g" } } } },
      ],
    });
    assert.deepEqual(three.issues, []);
    // g came back with day, which it reads; lr was declared afresh.
    assert.deepEqual(three.end.dropped, ["k", "s", "unused", "x"]);
    assert.deepEqual(three.end.params["lr"], range(0.7));
    assert.equal(three.end.params["day"], FIRST.params!["day"]);
  });

  void test("a scene that reads every param drops none", () => {
    const f = fold(story(FIRST), {
      scene: {
        name: "two",
        carry: ["dot", "knob", "grow", "curve", "track"],
      },
      params: { s: range(0.2), unused: range(0.3) },
      script: [{ say: "All of it." }],
    });
    assert.equal(f.start.dropped, undefined);
  });
});

void suite("a param's removal goes as its beat ends", () => {
  const ONE: Beat = {
    params: { x: range(0.5) },
    script: [
      { say: "A dot that reads x." },
      { add: { id: "d", use: "Dot", props: { at: [{ $: "x" }, 0] } } },
    ],
  };

  void test("a beat may remove a node and then the param it read", () => {
    const f = fold(story(ONE), {
      params: { x: null },
      script: [{ say: "It goes." }, { remove: "d" }],
    });
    assert.deepEqual(f.issues, []);
    // Every step of the beat still has it; the next beat does not.
    assert.ok(f.states.every((s) => "x" in s.params));
    assert.equal("x" in f.end.params, false);
  });

  void test("a node still reading it at the end is named", () => {
    const f = fold(story(ONE), {
      params: { x: null },
      script: [{ say: "It stays." }],
    });
    assert.deepEqual(
      f.issues.map((i) => i.message),
      [
        'params.x: null removes "x" as the beat ends, but "d" still reads it then; remove "d" in a step, or keep "x"',
      ],
    );
  });

  void test("a node a later step adds is named with that step", () => {
    const f = fold(story(ONE), {
      params: { x: null },
      script: [
        { say: "Gone, then another." },
        { remove: "d" },
        { add: { id: "e", use: "Dot", props: { at: [0, { $: "x" }] } } },
      ],
    });
    assert.deepEqual(f.issues, [
      {
        step: 2,
        message:
          'step 3 (add "e"): "e" reads param "x", which this beat removes ("x": null) as it ends; remove "e" in a later step, or keep "x"',
      },
    ]);
  });

  void test("a carried node is named as carried, and so is a derived param that reads it", () => {
    const f = fold(
      story({
        ...ONE,
        params: { x: range(0.5), y: { $: "x + 1" } },
      }),
      {
        scene: { name: "two", carry: ["d"] },
        params: { x: null },
        script: [{ say: "Across the cut." }],
      },
    );
    assert.deepEqual(
      f.issues.map((i) => i.message),
      [
        'params.x: null removes "x" as the beat ends, but "d", carried into this scene, still reads it then; remove "d" in a step, or leave it out of "carry", or keep "x"',
        'params.x: null removes "x", but param "y" reads it; remove "y" too, or keep "x"',
      ],
    );
  });
});

void suite("a node called back brings back the params it reads (#226)", () => {
  /** A first scene, "front": an arm at an angle, moved to 0.8, and a curve. */
  const FRONT: Beat = {
    scene: { name: "front" },
    params: { angle: range(0.2), day: range(0.3), g: { $: "day * 2" } },
    script: [
      { say: "An arm, seen from the front." },
      {
        add: [
          { id: "arm", use: "Dot", props: { at: [{ $: "angle" }, 0] } },
          { id: "grow", use: "Dot", props: { r: { $: "0.1 + g / 10" } } },
        ],
      },
      { animate: "angle", to: 0.8 },
    ],
  };
  const SIDE: Beat = {
    scene: { name: "side" },
    script: [
      { say: "From the side." },
      { add: { id: "side", use: "Dot", props: { at: [1, 1] } } },
    ],
  };
  const notes = (f: ReturnType<typeof fold>) =>
    (f.restored ?? []).map((n) => n.message);

  void test("a param removed since comes back as the scene it is called back from ended", () => {
    const gone = story(FRONT, SIDE, {
      params: { angle: null },
      script: [{ say: "The angle goes." }],
    });
    assert.equal("angle" in gone.params, false);
    const f = fold(gone, {
      scene: { name: "front again", carry: ["arm"] },
      script: [{ say: "The arm returns." }],
    });
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.start.params["angle"], range(0.8));
    assert.equal(f.start.dropped?.includes("angle") ?? false, false);
    assert.deepEqual(notes(f), [
      'scene: "arm", called back from scene "front", brings back the param it reads as that scene ended: "angle" at 0.8; declare it in this beat\'s "params" to start it otherwise',
    ]);
  });

  void test("a param declared afresh since, and dropped again, comes back at its old value", () => {
    const f = fold(
      story(
        FRONT,
        {
          scene: { name: "side" },
          params: { angle: range(0.1) },
          script: [
            { say: "Another angle, from the side." },
            {
              add: {
                id: "side",
                use: "Dot",
                props: { at: [{ $: "angle" }, 1] },
              },
            },
          ],
        },
        { scene: { name: "top" }, script: [{ say: "From the top." }] },
      ),
      {
        scene: { name: "front again", carry: ["arm"] },
        script: [{ say: "The arm returns." }],
      },
    );
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.start.params["angle"], range(0.8));
  });

  void test("with what the params it reads read in turn", () => {
    const f = fold(
      story(FRONT, SIDE, {
        params: { g: null, day: null },
        script: [{ say: "They go." }],
      }),
      {
        scene: { name: "front again", carry: ["grow"] },
        script: [{ say: "It grows again." }],
      },
    );
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.start.params["g"], FRONT.params!["g"]);
    assert.deepEqual(f.start.params["day"], FRONT.params!["day"]);
  });

  void test("a param the scene being left still reads stays as it is there", () => {
    const f = fold(
      story(FRONT, {
        scene: { name: "side" },
        script: [
          { say: "The same arm, from the side." },
          {
            add: { id: "side", use: "Dot", props: { at: [{ $: "angle" }, 1] } },
          },
          { animate: "angle", to: 0.3 },
        ],
      }),
      {
        scene: { name: "front again", carry: ["arm"] },
        script: [{ say: "And from the front." }],
      },
    );
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.start.params["angle"], range(0.3));
    assert.deepEqual(notes(f), []);
  });

  void test("a param the new scene declares is its own", () => {
    const f = fold(
      story(FRONT, SIDE, {
        params: { angle: null },
        script: [{ say: "The angle goes." }],
      }),
      {
        scene: { name: "front again", carry: ["arm"] },
        params: { angle: range(0.5) },
        script: [{ say: "The arm returns." }],
      },
    );
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.start.params["angle"], range(0.5));
    assert.deepEqual(notes(f), []);
  });

  void test("what is not carried stays dropped", () => {
    const f = fold(
      story(FRONT, SIDE, {
        params: { angle: null },
        script: [{ say: "The angle goes." }],
      }),
      {
        scene: { name: "front again", carry: ["grow"] },
        script: [{ say: "Only the dot returns." }],
      },
    );
    assert.deepEqual(f.issues, []);
    assert.equal("angle" in f.start.params, false);
  });
});

void suite("one animate moves several params", () => {
  const TWO: Beat = {
    params: { a: range(0), b: range(0), on: { value: false } },
    script: [{ say: "Two dots." }],
  };

  void test("each to its value, as one change with one timing", () => {
    const f = fold(story(TWO), {
      script: [
        { say: "Both jump at once here." },
        {
          animate: { a: 1, b: 0.5, on: true },
          at: "jump",
          ease: "snap",
        },
      ],
    });
    assert.deepEqual(f.issues, []);
    assert.equal(f.cues.length, 1);
    assert.deepEqual(f.cues[0]!.params, ["a", "b", "on"]);
    assert.equal(f.cues[0]!.ease, "snap");
    assert.deepEqual(
      [f.end.params["a"], f.end.params["b"], f.end.params["on"]],
      [range(1), range(0.5), { value: true }],
    );
  });

  void test("folds as the same params moved one step each would", () => {
    const together = fold(story(TWO), {
      script: [
        { say: "Over the line." },
        { animate: { a: 1, b: 0.5 }, over: "line" },
      ],
    });
    const apart = fold(story(TWO), {
      script: [
        { say: "Over the line." },
        { animate: "a", to: 1, over: "line" },
        { animate: "b", to: 0.5, over: "line" },
      ],
    });
    assert.deepEqual(together.end, apart.end);
    assert.deepEqual(
      { ...together.cues[0]!, params: undefined },
      { ...apart.cues[0]!, params: undefined },
    );
  });

  void test("says what is wrong, by the param", () => {
    const m = (step: object) =>
      fold(story(TWO), {
        params: { t: { value: 0, clock: true } },
        script: [{ say: "Wrong." }, step as never],
      }).issues.map((i) => i.message);
    assert.deepEqual(m({ animate: { a: 1 }, to: 1 }), [
      'step 2 (animate "a"): "animate" names its params with their values, {"animate": {"a": 1, "b": 0.5}}, so it takes no "to"; to move one param, write {"animate": "a", "to": 1}',
    ]);
    assert.deepEqual(m({ animate: { a: [0.5, 1] } }), [
      'step 2 (animate "a"): "animate" gives "a" [0.5,1], but a step of several params gives each one value, a number or true/false; to go through several values, or to a point, give "a" a step of its own',
    ]);
    assert.deepEqual(m({ animate: { a: 1, c: 1 } }), [
      `step 2 (animate "a", "c"): there is no param "c"; declare it in the beat's "params" first`,
    ]);
    assert.match(m({ animate: { a: 1, t: 2 } })[0]!, /param "t" is a clock/);
  });

  void test("a set that names a param says an animate moves it", () => {
    const m = fold(story(TWO), {
      script: [{ say: "Set." }, { set: "a", props: { value: 1 } }],
    }).issues.map((i) => i.message);
    assert.deepEqual(m, [
      'step 2 (set "a"): there is no node "a"; "a" is a param, which an animate moves: {"animate": {"a": 1}, "at": "word", "ease": "snap"} sets it at once on its word, and names several as readily',
    ]);
  });
});
