import fs from "node:fs";
import type { AssetTable } from "../src/catalog.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { heldBy, madeAnew, madeEachFrame } from "../src/made.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { createShaper, FONT_FILES } from "../src/shape.ts";
import type { Shaper } from "../src/shape.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const fontDir = new URL("../fonts/", import.meta.url);

let shared: Promise<Shaper> | undefined;

/** One shaper for every test in a process: fonts load once. */
export function testShaper(): Promise<Shaper> {
  shared ??= createShaper({
    loadMathEngine: () => import("../src/math-engine.ts"),
    fonts: Object.fromEntries(
      Object.entries(FONT_FILES).map(([face, file]) => [
        face,
        new Uint8Array(fs.readFileSync(new URL(file, fontDir))),
      ]),
    ),
  });
  return shared;
}

/**
 * What a frame of a count builds, as the frame-cost check weighs it
 * (core's frame-cost.ts, made.ts): the numbers node `n`'s render makes
 * that the other frame's drawing does not hold, between the count at
 * 0.2 and at 0.8, the larger of the two ways round. A phone's frame
 * leaves 12,500 for renders. Errors are the frames' own, formatted.
 */
export async function builtByCount(
  use: string,
  props: Record<string, unknown>,
  count: string,
  assets: AssetTable,
): Promise<{ readonly made: number; readonly errors: readonly string[] }> {
  const shaper = await testShaper();
  const at = async (c: number): Promise<Frame> => {
    const scene: Scene = {
      name: "t",
      nodes: [{ id: "n", use, props: { ...props, [count]: { $: "c" } } }],
      params: { c: { value: c, min: 0, max: 3 } },
      camera: {},
    };
    let f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets });
    while (f.pending !== undefined) {
      await f.pending;
      f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets });
    }
    return f;
  };
  const a = await at(0.2);
  const b = await at(0.8);
  const errors = [a, b].flatMap((f) =>
    f.issues.filter((i) => i.severity === "error").map(formatIssue),
  );
  if (errors.length > 0) {
    return { made: 0, errors };
  }
  let made = 0;
  for (const [now, before] of [
    [b, a],
    [a, b],
  ] as const) {
    const own = madeEachFrame(
      now.renders!.get("n")!,
      before.renders!.get("n"),
    ).filter((c) => c.part === undefined);
    made = Math.max(
      made,
      own.reduce((n, c) => n + c.size + c.ticks + c.cells, 0),
    );
  }
  return { made, errors };
}

/**
 * What each frame builds as a count or a drive runs from 0 to `to` over
 * `frames` frames, played in order as a viewer plays them: the numbers
 * node `n`'s renders make, parts kept apart included, that no frame
 * before it in the play held, taken before the frame is drawn, so a
 * part that grows as it is played (tube.ts's `Waves`) is charged on the
 * frame that grows it, and a drawing shown again is not built again: a
 * frame that matches one drawn earlier, as by another test, is that
 * render, with the parts it held then. The frame-cost check compares two frames far apart, and
 * a part kept for every frame is not weighed there; this is the work a
 * phone does on each frame in turn.
 */
export async function builtAcross(
  use: string,
  props: Record<string, unknown>,
  prop: string,
  assets: AssetTable,
  to: number,
  frames: number,
): Promise<{
  readonly each: readonly number[];
  readonly errors: readonly string[];
}> {
  const shaper = await testShaper();
  const at = async (v: number): Promise<Frame> => {
    const scene: Scene = {
      name: "t",
      nodes: [{ id: "n", use, props: { ...props, [prop]: { $: "v" } } }],
      params: { v: { value: v, min: 0, max: to } },
      camera: {},
    };
    let f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets });
    while (f.pending !== undefined) {
      await f.pending;
      f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets });
    }
    return f;
  };
  const drawings = (f: Frame) => f.renders!.get("n")!.map((c) => c.drawing);
  const held = heldBy(drawings(await at(0)));
  const each: number[] = [];
  const errors: string[] = [];
  for (let i = 1; i <= frames; i++) {
    const now = await at((i / frames) * to);
    errors.push(
      ...now.issues.filter((x) => x.severity === "error").map(formatIssue),
    );
    each.push(madeAnew(drawings(now), held));
    // Walked afresh: a kept part grows in place, and what is in it now
    // was not in it when an earlier frame held it.
    for (const o of heldBy(drawings(now))) {
      held.add(o);
    }
  }
  return { each, errors };
}
