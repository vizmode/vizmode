/**
 * The check's count of parts kept apart (#240): a part costs the frame
 * that first draws it, whatever it reads, and a part that grows costs
 * each frame what it gains, unless the player drew it before the beat
 * played. Frames built by hand, so the count is all that is tested.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Folded, Frame, RenderCost } from "@vizmode/scene";
import { slowRenders, worstFrame } from "../src/frame-cost.ts";

const scene = {
  name: "s",
  nodes: [{ id: "worm", use: "Worm", props: {} }],
  params: {},
  camera: {},
} as unknown as Folded["end"];

const folded = { cues: [], end: scene } as unknown as Folded;

/** A frame whose node draws nothing of its own and holds `part`, `size` numbers of it. */
function holding(
  part: object,
  size: number,
): { frame: Frame; scene: Folded["end"] } {
  const costs: RenderCost[] = [
    {
      use: "Worm",
      own: true,
      params: [],
      ticks: 0,
      cells: 0,
      size: 0,
      drawing: [],
    },
    {
      use: "Worm",
      own: true,
      params: [],
      part: "crowns",
      props: [],
      ticks: 0,
      cells: 0,
      size,
      drawing: part as RenderCost["drawing"],
    },
  ];
  return {
    frame: { renders: new Map([["worm", costs]]) } as unknown as Frame,
    scene,
  };
}

void suite("parts kept apart, in the frame that draws them", () => {
  void test("a part reading nothing that moves costs the frame that first holds it", () => {
    const crowns: object = [];
    const frames = [holding(crowns, 60_000), holding(crowns, 60_000)];
    const worst = worstFrame(folded, frames);
    assert.equal(worst?.again[0]?.size, 60_000);
    assert.deepEqual(worst?.again[0]?.first, ["crowns"]);
    const lines = slowRenders(folded, frames);
    assert.equal(lines.length, 1);
    assert.match(
      lines[0]!,
      /^node "worm": Worm draws the part it keeps apart "crowns" in a frame partway through the beat, more than the player draws before the beat plays, and that frame takes about 19 ms/,
    );
  });

  void test("one the player drew before the beat played costs nothing", () => {
    const crowns: object = [];
    const frames = [holding(crowns, 60_000), holding(crowns, 60_000)];
    assert.deepEqual(
      slowRenders(folded, frames, new Map([[crowns, 60_000]])),
      [],
    );
  });

  void test("one that grows costs each frame what it gains, past what was drawn before", () => {
    const crowns: object = [];
    const frames = [
      holding(crowns, 20_000),
      holding(crowns, 30_000),
      holding(crowns, 75_000),
    ];
    const warmed = new Map([[crowns, 20_000]]);
    assert.equal(worstFrame(folded, frames, warmed)?.again[0]?.size, 45_000);
    assert.equal(slowRenders(folded, frames, warmed).length, 1);
    assert.deepEqual(
      slowRenders(folded, frames, new Map([[crowns, 75_000]])),
      [],
    );
  });
});
