/**
 * A region of the frame drawn as its own picture (#214): culled and cut
 * against the region, not the whole frame, so nothing reaching resvg
 * lies far outside what it draws. resvg 2.6 panics on a filter region
 * that starts more than twice the picture's width or height before its
 * top-left corner or ends that far past it; the pictures themselves are
 * drawn in host-local's tests, where a panic costs only a child process.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { Element } from "../src/element.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE as V } from "../src/std.ts";
import type { SvgOptions } from "../src/svg.ts";
import { frameToSvg, regionBox } from "../src/svg.ts";

const shaper = await testShaper();

function draw(render: () => Element[], camera = {}): Frame {
  const library = new Map<string, Component>([
    ...STANDARD_COMPONENTS,
    ["Drawing", component({ props: z.object({}), render })],
  ]);
  const node: SceneNode = { id: "d", use: "Drawing" };
  return evaluateScene(
    { name: "t", nodes: [node], params: {}, camera },
    library,
    shaper,
  );
}

/** A glowing disc at the left, a plain box at the top right. */
const apart = (): Element[] => [
  V.circle(0.8, { key: "sun", at: [-6, 0], fill: "#ffd54f", glow: 0.8 }),
  V.rect(1, 0.5, { key: "box", at: [6, 3], fill: "#4fc3f7" }),
];

/** Each filter region a picture's SVG holds, as a box. */
function filters(svg: string) {
  return [
    ...svg.matchAll(
      /<filter [^>]*\bx="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g,
    ),
  ].map(([, x, y, w, h]) => ({
    x0: Number(x),
    y0: Number(y),
    x1: Number(x) + Number(w),
    y1: Number(y) + Number(h),
  }));
}

/**
 * Asserts every filter in a picture lies where resvg draws it without
 * panicking: no further than twice the picture's width and height
 * before its top-left corner, and no further past it.
 */
function assertFiltersSafe(svg: string, options: SvgOptions): void {
  const width = options.width ?? 1600;
  const v = regionBox(options.region, width, Math.round((width * 9) / 16));
  const w = v.x1 - v.x0;
  const h = v.y1 - v.y0;
  for (const f of filters(svg)) {
    assert.ok(f.x0 >= v.x0 - 2 * w && f.y0 >= v.y0 - 2 * h, JSON.stringify(f));
    assert.ok(f.x1 <= v.x0 + 2 * w && f.y1 <= v.y0 + 2 * h, JSON.stringify(f));
  }
}

void suite("a region of the frame as its own picture", () => {
  void test("is the region's box enlarged to the width, its height following its shape", () => {
    const frame = draw(apart);
    const whole = frameToSvg(frame, { width: 1280 });
    assert.match(
      whole,
      /^<svg [^>]*width="1280" height="720" viewBox="0 0 1280 720">/,
    );
    const corner = frameToSvg(frame, { width: 1280, region: [4, 2, 8, 4.5] });
    assert.match(
      corner,
      /^<svg [^>]*width="1280" height="800" viewBox="960 0 320 200">/,
    );
    const left = frameToSvg(frame, { width: 1600, region: [-8, -4.5, 0, 4.5] });
    assert.match(left, /width="1600" height="1800" viewBox="0 0 800 900"/);
  });

  void test("leaves out a glowing mark wholly outside the region, as it would off the frame", () => {
    const frame = draw(apart);
    const whole = frameToSvg(frame, { width: 1280 });
    assert.equal(filters(whole).length, 1, "the glow, in the whole frame");
    // A Sun at the left and a region at the right, the case that
    // panicked resvg: its filter was written, far outside the region.
    const right = frameToSvg(frame, { width: 1280, region: [4, 2, 8, 4.5] });
    assert.equal(filters(right).length, 0);
    assert.equal(right.match(/<path /g)?.length, 1, "the box alone");
  });

  void test("cuts a glow seen close up to where resvg draws it", () => {
    const frame = draw(apart);
    // Regions beside the disc, inside its halo, some far smaller than it.
    for (const region of [
      [-5.2, -0.2, -4.8, 0.2],
      [-7, -1, -5, 1],
      [-6.05, -0.01, -6, 0.01],
      [-8, 0.5, 8, 0.52],
    ] as const) {
      const svg = frameToSvg(frame, { width: 1280, region });
      assert.equal(filters(svg).length, 1, JSON.stringify(region));
      assertFiltersSafe(svg, { width: 1280, region });
    }
  });

  void test("cuts a glow seen through a close camera the same way, region or none", () => {
    const frame = draw(apart, { zoom: 12, center: [-5.5, 0] });
    const svg = frameToSvg(frame, { width: 1280 });
    assert.equal(filters(svg).length, 1);
    assertFiltersSafe(svg, { width: 1280 });
  });

  void test("nested in a sheet, is a group placed there, each mark past its frame clipped to it", () => {
    const frame = draw(apart);
    // The disc's glow reaches into the region; the box is wholly in it.
    const region = [-5, -1, 7, 4] as const;
    const tile = frameToSvg(frame, {
      width: 600,
      region,
      ids: "t0",
      nested: { x: 10, y: 20 },
    });
    // The region, 12 units of the frame's 16, scaled to 600 wide.
    assert.match(
      tile,
      /^<g transform="matrix\(1\.333 0 0 1\.333 -140 -5\.037\)">/,
    );
    assert.ok(tile.endsWith("</g>"));
    assert.match(
      tile,
      /<clipPath id="t0frame" clipPathUnits="userSpaceOnUse"><rect /,
    );
    // The glowing disc, reaching past the frame, takes the clip on the
    // element that carries its filter: one layer in resvg, not two.
    assert.match(
      tile,
      /<path clip-path="url\(#t0frame\)" filter="url\(#t0fx0-0\)"/,
    );
    // The box, wholly inside, needs none.
    assert.equal(tile.match(/clip-path=/g)?.length, 1);
    assertFiltersSafe(tile, { width: 600, region });
  });

  void test("keeps text partly inside the region", () => {
    const frame = draw(() => [
      V.text("partly inside", { key: "words", at: [3.5, 3], size: 0.5 }),
    ]);
    const svg = frameToSvg(frame, { width: 1280, region: [4, 2, 8, 4.5] });
    assert.ok((svg.match(/<path /g)?.length ?? 0) > 0, "the words that show");
  });
});
