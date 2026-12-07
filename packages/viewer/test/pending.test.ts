/**
 * A picture that waits on a part still loading (MathJax, loaded with a
 * story's first formula) is never drawn without it: what is on screen
 * stays until the part arrives, and a part that fails is said.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import { FONT_FILES, Player, createShaper } from "@vizmode/scene";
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

async function harness(loadMathEngine: () => Promise<never | object>) {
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
    },
  );
  p.speech = false;
  p.add(FORMULA, undefined);
  return { p, drawn, failed, reported };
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
