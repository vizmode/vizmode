/**
 * The check's count of a component's hooks, which run with every
 * drawing of a node (#240). Frames built by hand, so the count is all
 * that is tested.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Folded, Frame, RenderCost } from "@vizmode/scene";
import { slowRenders, worstFrame } from "../src/frame-cost.ts";

void suite("a component's hooks, run with every drawing", () => {
  /** A frame whose node's render is kept and whose anchors draw it again, `size` numbers. */
  function hooking(size: number): { frame: Frame; scene: Folded["end"] } {
    const costs: RenderCost[] = [
      {
        use: "Figure",
        own: true,
        params: [],
        ticks: 0,
        cells: 0,
        size: 0,
        drawing: [],
      },
      {
        use: "Figure",
        own: true,
        hook: "anchors",
        params: [],
        ticks: 0,
        cells: 0,
        size,
        // What it made: `size` numbers, as the check weighs a drawing.
        drawing: [
          { d: Array.from({ length: size }, () => 1) },
        ] as unknown as RenderCost["drawing"],
      },
    ];
    return {
      frame: { renders: new Map([["fig", costs]]) } as unknown as Frame,
      scene: moving,
    };
  }
  const moving = {
    name: "s",
    nodes: [
      { id: "fig", use: "Figure", props: {} },
      { id: "dot", use: "Dot", props: { x: { $: "t" } } },
    ],
    params: { t: { value: 0 } },
    camera: {},
  } as unknown as Folded["end"];
  const animating = {
    cues: [{ params: ["t"] }],
    end: moving,
  } as unknown as Folded;

  void test("cost every frame while anything moves, though the node's render is kept", () => {
    const frames = [hooking(250_000), hooking(250_000)];
    const worst = worstFrame(animating, frames);
    assert.deepEqual(worst?.again[0]?.hooks, ["anchors"]);
    assert.equal(worst?.again[0]?.size, 250_000);
    const lines = slowRenders(animating, frames);
    assert.equal(lines.length, 1);
    assert.match(
      lines[0]!,
      /^node "fig": Figure is drawn again every frame while the beat moves, and that takes about 20 ms \(its anchors worked out again with each drawing, a drawing of 250,000 numbers\), longer than a whole frame/,
    );
  });

  void test("cost nothing while nothing moves", () => {
    const still = {
      cues: [],
      end: { ...moving, params: {} },
    } as unknown as Folded;
    assert.deepEqual(
      slowRenders(still, [hooking(250_000), hooking(250_000)]),
      [],
    );
  });
});
