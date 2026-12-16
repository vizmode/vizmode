/**
 * Searches made in steps (steps.ts): where Callouts' labels stand, found
 * a little at a time between a page's other work, must be what an
 * engine finds at once.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { EvaluateOptions } from "../src/evaluate.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { PendingError } from "../src/shape.ts";
import { STANDARD_COMPONENTS, circle, rect } from "../src/std.ts";
import type { Turns } from "../src/steps.ts";
import { InSteps, SearchPending, Searches } from "../src/steps.ts";

const shaper = await testShaper();

/** A figure of parts packed so that leaders to the inner ones mislead. */
const Cells = component({
  props: z.object({ spread: z.number().default(0.55) }),
  render: (p) => [
    rect(6 * p.spread, 5 * p.spread, { key: "wall", fill: "#235" }),
    ...Array.from({ length: 20 }, (_, i) =>
      circle(p.spread * 0.44, {
        key: `c${i}`,
        at: [((i % 5) - 2) * p.spread, (Math.floor(i / 5) - 1.5) * p.spread],
        fill: "#59c",
        stroke: null,
      }),
    ),
  ],
});

const LABELS = [0, 4, 6, 7, 8, 12, 17].map((i) => ({
  to: `f.c${i}`,
  text: `cell number ${i}`,
}));

const LIBRARY: ReadonlyMap<string, Component> = new Map([
  ...STANDARD_COMPONENTS,
  ["Cells", Cells],
]);

const figure = (over: Partial<SceneNode> = {}): SceneNode => ({
  id: "f",
  use: "Cells",
  props: {},
  ...over,
});
const callouts = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "c",
  use: "Callouts",
  props: { around: "f", labels: LABELS, ...props },
});

/**
 * Turns on a page where a step of a search takes `step` milliseconds: by
 * default so many that it takes several slices, and longer than a slice,
 * so that it stops wherever it may. They count themselves.
 */
function shortTurns(step = 0.5): Turns & { taken: number } {
  let now = 0;
  const turns = {
    taken: 0,
    now: () => (now += step),
    next: async () => {
      turns.taken++;
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
  return turns;
}

/** Draws as a viewer does, again once what a picture waits for is there. */
async function inTurns(
  scene: Scene,
  searches: Searches,
  options: EvaluateOptions = {},
  library = LIBRARY,
): Promise<Frame> {
  while (true) {
    let ready: Promise<unknown> | undefined;
    try {
      const frame = evaluateScene(scene, library, shaper, {
        ...options,
        searches,
      });
      ready = frame.pending;
      if (ready === undefined) {
        return frame;
      }
    } catch (err) {
      assert.ok(err instanceof SearchPending, String(err));
      ready = err.ready;
    }
    await ready;
  }
}

/** The same scene drawn by an engine, with a library that has kept nothing. */
const atOnce = (scene: Scene, options: EvaluateOptions = {}) =>
  evaluateScene(scene, new Map(LIBRARY), shaper, options);

const scene = (nodes: SceneNode[], over: Partial<Scene> = {}): Scene => ({
  name: "s",
  nodes,
  params: {},
  camera: {},
  ...over,
});

void suite("a search made in steps", () => {
  void test("finds what it finds at once, the page having a turn after every step", async () => {
    const s = scene([figure(), callouts()]);
    const turns = shortTurns(100);
    const drawn = await inTurns(s, new Searches(turns));
    assert.deepEqual(drawn.marks, atOnce(s).marks);
    assert.ok(turns.taken > 500, `the page had ${turns.taken} turns`);
  });

  void test("ends a leader where its part shows, under another, as it does at once (#242)", async () => {
    // Limbs with an arm over each one's middle, as a crab's claw lies
    // over its legs: each leader's end is moved off the arm onto where
    // its limb shows, found in the search, a step at a time.
    const Limbs = component({
      props: z.object({}),
      render: () =>
        [-1.2, 0, 1.2].flatMap((y, i) => [
          rect(3, 0.2, { key: `leg${i}`, at: [0, y], fill: "#58a" }),
          rect(1.5, 0.8, { key: `arm${i}`, at: [0.3 * i, y], fill: "#36c" }),
        ]),
    });
    const library = new Map([...LIBRARY, ["Limbs", Limbs]]);
    const s = scene([
      { id: "f", use: "Limbs" },
      callouts({
        labels: [0, 1, 2].map((i) => ({
          to: `f.leg${i}`,
          text: `leg ${i}`,
          side: "above",
        })),
      }),
    ]);
    const drawn = await inTurns(s, new Searches(shortTurns(100)), {}, library);
    assert.deepEqual(
      drawn.marks,
      evaluateScene(s, new Map(library), shaper).marks,
    );
    // The leaders end on the legs, off the arms.
    for (const i of [0, 1, 2]) {
      const leader = drawn.marks.find((m) => m.key === `c/leg${i}/leader`)!;
      const [x] = [
        leader.matrix[0] * leader.path[0]!.pts[0]! + leader.matrix[4],
      ];
      assert.ok(x < -0.75 + 0.3 * i || x > 0.75 + 0.3 * i, `leg ${i}: ${x}`);
    }
  });

  void test("reads the drawing as it stood, not what is drawn after it", async () => {
    // Searches long enough for the page to have had turns, then looks
    // for a node that comes after it in the scene.
    const Looks = component({
      props: z.object({}),
      steady: true,
      inSteps: true,
      render: (_, ctx) => {
        const seen = ctx.steady(
          "seen",
          new InSteps(function* () {
            for (let i = 0; i < 100; i++) {
              yield;
            }
            return ctx.inkOf("later") !== undefined;
          }),
        );
        return [circle(seen ? 2 : 1, { key: "dot", fill: "teal" })];
      },
    });
    const library = new Map([...LIBRARY, ["Looks", Looks]]);
    const s = scene([
      { id: "looks", use: "Looks", props: {} },
      figure({ id: "later" }),
    ]);
    const turns = shortTurns(1);
    const drawn = await inTurns(s, new Searches(turns), {}, library);
    assert.ok(turns.taken > 1);
    assert.deepEqual(
      drawn.marks,
      evaluateScene(s, new Map(library), shaper).marks,
    );
  });

  void test("is the camera's own in each pass, where a camera frames the figure", async () => {
    const s = scene([figure(), callouts()], { camera: { focus: "f" } });
    const drawn = await inTurns(s, new Searches(shortTurns()));
    assert.deepEqual(drawn.marks, atOnce(s).marks);
    assert.deepEqual(drawn.view, atOnce(s).view);
  });

  void test("with a clock running, is the one made at rest", async () => {
    const s = scene(
      [figure({ props: { spread: { $: "0.5 + 0.05 * sin(t)" } } }), callouts()],
      { params: { t: { value: 0, clock: true } } },
    );
    const options = { params: { t: 1.3 } };
    const drawn = await inTurns(s, new Searches(shortTurns()), options);
    assert.deepEqual(drawn.marks, atOnce(s, options).marks);
  });

  void test("a picture with many of them is drawn, each made once", async () => {
    let made = 0;
    const Seeker = component({
      props: z.object({}),
      steady: true,
      inSteps: true,
      render: (_p, ctx) => {
        const size = ctx.steady(
          "size",
          new InSteps(function* () {
            made++;
            yield;
            yield;
            return 0.5;
          }),
        );
        return [circle(size, { key: "dot" })];
      },
    });
    const library = new Map<string, Component>([
      ...STANDARD_COMPONENTS,
      ["Seeker", Seeker],
    ]);
    const many = Array.from({ length: 100 }, (_, i): SceneNode => ({
      id: `s${i}`,
      use: "Seeker",
      props: {},
    }));
    // A clock has each made twice, a moment apart.
    const s = scene(many, { params: { t: { value: 0, clock: true } } });
    const searches = new Searches(shortTurns(9));
    let frame: Frame | undefined;
    for (let draws = 0; frame === undefined && draws < 500; draws++) {
      try {
        frame = evaluateScene(s, library, shaper, { searches });
      } catch (err) {
        assert.ok(err instanceof SearchPending, String(err));
        await err.ready;
      }
    }
    assert.ok(frame !== undefined, `never drawn, after ${made} searches`);
    assert.equal(frame.marks.length, many.length);
    assert.equal(made, 2 * many.length);
  });

  void test("one beside another each keeps its own count of work", async () => {
    // Each takes about a third of the work a layout may do, so counted
    // together they would stop before the last was done.
    const labels = [0, 2, 4, 6, 7, 8, 11, 12, 13, 15, 17, 19].map((i) => ({
      to: `f.c${i}`,
      text: `cell number ${i}`,
    }));
    const searches = new Searches(shortTurns(0.05));
    const scenes = [0.3, 0.4, 0.45, 0.5, 0.55].map((spread) =>
      scene([figure({ props: { spread } }), callouts({ labels })]),
    );
    const drawn = await Promise.all(scenes.map((s) => inTurns(s, searches)));
    for (const [i, f] of drawn.entries()) {
      assert.deepEqual(f.marks, atOnce(scenes[i]!).marks, `scene ${i}`);
    }
  });

  void test("waits for a part still loading, rather than search a drawing without it", async () => {
    let arrive: () => void = () => undefined;
    const loading = new Promise<void>((resolve) => (arrive = resolve));
    let here = false;
    const Late = component({
      props: z.object({}),
      render: () => {
        if (!here) {
          throw new PendingError(loading, "the part");
        }
        return [rect(3, 4, { key: "slab", fill: "#744" })];
      },
    });
    // Beside the figure, where labels would stand without it.
    const s = scene([
      { id: "late", use: "Late", props: {}, place: [{ center: [4, 0] }] },
      figure(),
      callouts(),
    ]);
    const own = new Map([...LIBRARY, ["Late", Late]]);
    const searches = new Searches(shortTurns());
    const draw = () => evaluateScene(s, own, shaper, { searches });
    assert.ok(draw().pending !== undefined);
    assert.equal(searches.busy, false, "nothing searched yet");
    here = true;
    arrive();
    let drawn: Frame | undefined;
    while (drawn === undefined) {
      try {
        drawn = draw();
      } catch (err) {
        assert.ok(err instanceof SearchPending);
        await err.ready;
      }
    }
    assert.deepEqual(drawn.marks, evaluateScene(s, new Map(own), shaper).marks);
  });

  void test("left out, its node is not drawn and the rest is", () => {
    const s = scene([figure(), callouts()]);
    const f = evaluateScene(s, new Map(LIBRARY), shaper, { searches: "none" });
    assert.ok(f.pending !== undefined);
    assert.ok(f.nodes.has("f"));
    assert.ok(!f.marks.some((m) => m.node === "c"));
  });

  void test("a search asked for later goes first, and a failure is told when asked for again", async () => {
    const searches = new Searches(shortTurns(100));
    const done: string[] = [];
    const steps = (name: string, n: number) =>
      new InSteps<string>(function* () {
        for (let i = 0; i < n; i++) {
          yield;
        }
        done.push(name);
        if (name === "bad") {
          throw new Error("no place");
        }
        return name;
      });
    const begun = (name: string, n: number): Promise<unknown> => {
      try {
        searches.find(LIBRARY, "p", name, steps(name, n));
      } catch (err) {
        assert.ok(err instanceof SearchPending);
        return err.ready;
      }
      throw new Error(`${name} took no time`);
    };
    const waits = [begun("long", 30), begun("bad", 5)];
    assert.ok(searches.busy);
    await Promise.all(waits);
    assert.deepEqual(done, ["bad", "long"]);
    assert.equal(searches.busy, false);
    assert.equal(
      searches.find(LIBRARY, "p", "long", steps("long", 30)),
      "long",
    );
    assert.deepEqual(done, ["bad", "long"], "searched for once");
    assert.throws(() => searches.find(LIBRARY, "p", "bad", steps("bad", 5)), {
      message: "no place",
    });
  });
});

void suite("a player whose searches take turns with its page", () => {
  const BEAT = {
    script: [
      { say: "Here is a wall of cells, side by side." },
      { add: figure(), at: "cells" },
      { say: "Some of them have a number of their own." },
      { add: callouts(), at: "number" },
      { say: "Now they draw together." },
      { set: "f", props: { spread: 0.5 }, at: "draw" },
    ],
  };
  const player = (searches?: Searches, library = new Map(LIBRARY)) => {
    const p = new Player(shaper);
    p.searches = searches;
    p.push({ id: "b1", library, beat: BEAT });
    return p;
  };

  void test("gives a picture that waits on one its caption alone, then the picture whole", async () => {
    const p = player(new Searches(shortTurns()));
    const line = p.schedule(0).lines[2]!;
    const t = line.end;
    let f = p.frame(0, t - 0.01, "alone");
    assert.equal(f.searching, true);
    assert.equal(f.marks.length, 0);
    assert.equal(f.caption?.text, "Now they draw together.");
    while (f.pending !== undefined) {
      await f.pending;
      f = p.frame(0, t - 0.01, "alone");
    }
    assert.deepEqual(f.marks, player().frame(0, t - 0.01, "alone").marks);
  });

  void test("makes them ahead, so that no moment of the turn waits", async () => {
    const searches = new Searches(shortTurns());
    const p = player(searches);
    assert.equal(p.frame(0, 0, "alone").pending, undefined);
    let looks = 0;
    while (p.ahead(0, 0, "alone")) {
      looks++;
      while (searches.busy) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    assert.ok(looks > 2 && looks < 30, `${looks} looks`);
    const engine = player();
    for (let t = 0; t <= p.duration(0, "alone"); t += 0.2) {
      const f = p.frame(0, t, "alone");
      assert.equal(f.pending, undefined, `at ${t}`);
      assert.deepEqual(f.marks, engine.frame(0, t, "alone").marks, `at ${t}`);
    }
  });

  void test("makes none ahead for a turn with no labels, or whose param drains all the time", () => {
    const searches = new Searches(shortTurns());
    const bare = new Player(shaper);
    bare.searches = searches;
    bare.push({
      id: "b1",
      library: LIBRARY,
      beat: { script: [{ say: "Cells." }, { add: figure() }] },
    });
    assert.equal(bare.ahead(0, 0, "alone"), false);
    const draining = new Player(shaper);
    draining.searches = searches;
    draining.push({
      id: "b1",
      library: LIBRARY,
      beat: {
        params: {
          a: { value: 1, min: 0, max: 1, relax: { to: 0, rate: 0.2 } },
        },
        script: [
          { add: figure({ props: { spread: { $: "0.5 + 0.1 * a" } } }) },
          { add: callouts() },
          { say: "They settle." },
        ],
      },
    });
    assert.equal(draining.ahead(0, 0, "alone"), false);
    assert.equal(searches.busy, false);
  });

  void test("looks at where the rest is without one", () => {
    const searches = new Searches(shortTurns());
    const p = player(searches);
    const t = p.duration(0, "alone") - 0.01;
    const f = p.without(() => p.frame(0, t, "alone"));
    assert.ok(f.nodes.get("f") !== undefined);
    assert.equal(searches.busy, false);
    // And only then: the next picture is drawn whole.
    assert.equal(p.frame(0, t, "alone").searching, true);
  });

  void test("makes one once for where an animate lands, as it travels and at rest there", () => {
    let made = 0;
    const Counted = component({
      props: z.object({ r: z.number() }),
      steady: true,
      render: (p, ctx) => {
        const r = ctx.steady("r", () => {
          made++;
          return p.r;
        });
        return [circle(r, { key: "dot", fill: "teal", stroke: null })];
      },
    });
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: new Map([...LIBRARY, ["Counted", Counted]]),
      beat: {
        params: { a: { value: 1, min: 0, max: 3 } },
        script: [
          { add: { id: "d", use: "Counted", props: { r: { $: "a" } } } },
          { say: "It grows as this is said." },
          { animate: "a", to: 2, over: "line" },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    p.frame(0, (line.start + line.end) / 2, "alone");
    assert.equal(made, 2, "where it sets out and where it lands");
    p.end(0);
    assert.equal(made, 2, "and no more once it is there");
  });

  void test("a cut between scenes waits for what either still loads", () => {
    const Loading = component({
      props: z.object({}),
      render: () => {
        throw new PendingError(new Promise(() => undefined), "the part");
      },
    });
    const library = new Map([...LIBRARY, ["Loading", Loading]]);
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library,
      beat: { script: [{ add: figure() }, { say: "Cells." }] },
    });
    p.push({
      id: "b2",
      library,
      beat: {
        scene: { name: "next" },
        script: [
          { add: { id: "late", use: "Loading", props: {} } },
          { say: "Then this." },
        ],
      },
    });
    assert.ok(p.frame(1, 0.1, "sequence").pending !== undefined);
  });
});
