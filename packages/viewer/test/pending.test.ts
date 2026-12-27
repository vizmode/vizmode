/**
 * A picture that waits on a part still loading (MathJax, loaded with a
 * story's first formula) is never drawn without it: what is on screen
 * stays until the part arrives, and a part that fails is said.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import type { Component } from "@vizmode/scene";
import {
  FONT_FILES,
  Player,
  STANDARD_COMPONENTS,
  circle,
  component,
  createShaper,
  lazyComponent,
  z,
} from "@vizmode/scene";
import type { Narration } from "../src/audio.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";

const fonts = Object.fromEntries(
  Object.entries(FONT_FILES).map(([face, file]) => [
    face,
    new Uint8Array(
      fs.readFileSync(new URL(`../../scene/fonts/${file}`, import.meta.url)),
    ),
  ]),
);

let frames: FrameRequestCallback[] = [];
globalThis.requestAnimationFrame = (callback) => {
  frames.push(callback);
  return frames.length;
};
const tick = () => {
  const pending = frames;
  frames = [];
  for (const f of pending) {
    f(0);
  }
};

const FORMULA: BeatEntry = {
  id: "b1",
  beat: {
    script: [
      { say: "Euler's identity." },
      {
        add: {
          id: "f",
          use: "Math",
          props: { tex: "e^{i\\pi} + 1 = 0" },
          place: { center: [0, 0] },
        },
      },
      { add: { id: "dot", use: "Dot", props: { at: [3, 0] } } },
    ],
  },
  library: 0,
  scene: "main",
  committed: "2026-12-01T00:00:00.000Z",
  lines: [{ id: "l1", text: "Euler's identity." }],
};

async function harness(
  loadMathEngine: () => Promise<never | object>,
  first = FORMULA,
) {
  frames = [];
  const shaper = await createShaper({
    fonts,
    lazyMath: true,
    loadMathEngine: loadMathEngine as Parameters<
      typeof createShaper
    >[0]["loadMathEngine"],
  });
  const drawn: (readonly { node: string }[])[] = [];
  const failed: string[] = [];
  const reported: string[] = [];
  const unable: [string, readonly string[]][] = [];
  const p = new Playback(
    new Player(shaper),
    {
      now: () => 0,
      stop: () => undefined,
      tones: () => undefined,
    } as unknown as Narration,
    {
      draw: (marks: readonly { node: string }[]) => drawn.push(marks),
    } as unknown as Renderer,
    {
      send: () => undefined,
      report: (m: string) => reported.push(m),
    } as Partial<Source> as Source,
    {
      caption: () => undefined,
      status: () => undefined,
      chapter: () => undefined,
      position: () => undefined,
      failed: (m) => failed.push(m),
      unable: (beat, what) => unable.push([beat, what]),
    },
  );
  p.speech = false;
  p.add(first, undefined);
  return { p, drawn, failed, reported, unable };
}

void suite("a picture waiting on MathJax", () => {
  void test("is not drawn until MathJax has loaded, then drawn whole", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const { p, drawn } = await harness(async () => {
      await gate;
      return import("@vizmode/scene/math-engine");
    });
    const settled = p.settled();
    let isSettled = false;
    void settled.then(() => (isSettled = true));
    p.hold(0);
    tick();
    tick();
    assert.equal(drawn.length, 0, "nothing drawn without the formula");
    assert.ok(p.waiting);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(isSettled, false, "not ready while waiting");
    release();
    for (let i = 0; i < 20 && p.waiting; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    tick();
    assert.ok(drawn.length > 0, "drawn once MathJax loaded");
    const nodes = new Set(drawn.at(-1)!.map((m) => m.node));
    assert.ok(nodes.has("f") && nodes.has("dot"), "the formula and the dot");
    await settled;
  });

  void test("MathJax that fails to load leaves out only the formula, and the view says so", async () => {
    const { p, drawn, failed } = await harness(() =>
      Promise.reject(new Error("a part of the player did not load: math")),
    );
    const settled = p.settled();
    p.hold(0);
    tick();
    assert.equal(drawn.length, 0, "held while MathJax loads");
    for (let i = 0; i < 20 && p.waiting; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    tick();
    await settled;
    const nodes = new Set(drawn.at(-1)!.map((m) => m.node));
    assert.ok(nodes.has("dot"), "the rest is drawn");
    assert.ok(!nodes.has("f"), "the formula is left out");
    assert.equal(failed.length, 1);
    assert.match(failed[0]!, /did not load/);
  });
});

/** A drawing whose code is loaded on demand, as a player's are. */
const real = component({
  props: z.object({ r: z.number().default(1) }),
  render: (p) => [circle(p.r, { key: "body" })],
}) as unknown as Component;

/**
 * A drawing named `name` in the standard library by its stand-in, and
 * its loads, each settled by hand.
 */
function drawing(name: string) {
  const loads: { come: () => void; fail: () => void }[] = [];
  (STANDARD_COMPONENTS as Map<string, Component>).set(
    name,
    lazyComponent(
      name,
      Object.keys(real),
      {},
      () =>
        new Promise((come, fail) =>
          loads.push({
            come: () => come(real),
            fail: () => fail(new Error("no connection")),
          }),
        ),
    ),
  );
  return loads;
}

const beatOf = (
  id: string,
  node: object,
  standardProps: Record<string, string[]>,
): BeatEntry => ({
  id,
  beat: { script: [{ say: "Look." }, { add: node }] } as BeatEntry["beat"],
  library: 0,
  scene: "main",
  committed: "2026-12-01T00:00:00.000Z",
  lines: [{ id: "l1", text: "Look." }],
  standardProps,
});
const DOT = beatOf(
  "b1",
  { id: "dot", use: "Dot", props: { at: [3, 0] } },
  { Dot: ["at"] },
);
const foxBeat = (use: string, props = {}, id = "b2") =>
  beatOf(id, { id: "fox", use, props }, { [use]: Object.keys(props) });

const settle = () => new Promise((r) => setImmediate(r));
const noMath = () => Promise.reject(new Error("no formula here"));
const nodesOf = (marks: readonly { node: string }[]) =>
  [...new Set(marks.map((m) => m.node))].sort();

void suite("a picture waiting on a drawing's code", () => {
  void test("a story that uses none asks for none", async () => {
    const loads = drawing("UnusedFox");
    const { p, drawn } = await harness(noMath, DOT);
    p.hold(0);
    tick();
    assert.deepEqual(nodesOf(drawn.at(-1)!), ["dot"]);
    assert.equal(loads.length, 0);
  });

  void test("a beat that brings one in asks for its code at once, keeps the last picture until it comes, then is drawn whole", async () => {
    const loads = drawing("LiveFox");
    const { p, drawn, failed, unable } = await harness(noMath, DOT);
    p.hold(0);
    tick();
    const before = drawn.length;
    p.add(foxBeat("LiveFox", { r: 2, tail: 1 }), undefined);
    assert.equal(loads.length, 1, "asked for as the beat arrives");
    p.hold(1);
    tick();
    tick();
    assert.equal(drawn.length, before, "nothing drawn without the fox");
    assert.ok(p.waiting);
    assert.deepEqual(
      unable.at(-1),
      ["b2", []],
      "what this build lacks of it is not yet known",
    );
    loads[0]!.come();
    await settle();
    tick();
    assert.deepEqual(nodesOf(drawn.at(-1)!), ["dot", "fox"]);
    assert.equal(loads.length, 1);
    assert.deepEqual(failed, []);
    assert.deepEqual(unable.at(-1), ["b2", ["LiveFox prop tail"]]);
  });

  void test("code that fails to load leaves out only its node, says so, and is asked for again only at a real need", async () => {
    const loads = drawing("LostFox");
    const { p, drawn, failed } = await harness(noMath, DOT);
    p.add(foxBeat("LostFox"), undefined);
    loads[0]!.fail();
    await settle();
    // Loaded ahead, its failure is no one's yet: drawn, it is asked for.
    p.hold(1);
    tick();
    assert.equal(loads.length, 2);
    assert.ok(p.waiting);
    loads[1]!.fail();
    await settle();
    for (let i = 0; i < 5; i++) {
      p.hold(1);
      tick();
      await settle();
    }
    assert.equal(loads.length, 2, "no clock and no frame asks again");
    assert.deepEqual(nodesOf(drawn.at(-1)!), ["dot"]);
    assert.match(failed.at(-1)!, /did not load/);
    // As a press of Play does.
    assert.ok(p.player.retryFailed());
    p.hold(1);
    tick();
    assert.equal(loads.length, 3);
    loads[2]!.come();
    await settle();
    tick();
    assert.deepEqual(nodesOf(drawn.at(-1)!), ["dot", "fox"]);
  });

  void test("a new turn asks again for what failed", async () => {
    const loads = drawing("AgainFox");
    const { p, drawn } = await harness(noMath, DOT);
    p.add(foxBeat("AgainFox"), undefined);
    p.hold(1);
    tick();
    loads[0]!.fail();
    await settle();
    p.add(foxBeat("AgainFox", { r: 2 }, "b3"), undefined);
    assert.equal(loads.length, 2);
    loads[1]!.come();
    await settle();
    p.hold(1);
    tick();
    assert.deepEqual(nodesOf(drawn.at(-1)!), ["dot", "fox"]);
  });
});
