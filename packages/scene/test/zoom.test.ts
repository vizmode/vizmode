import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { keepRenders } from "../src/memo.ts";
import type { CameraDef, SceneNode } from "../src/scene.ts";
import { FIT_INSET } from "../src/layout.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "../src/lint.ts";
import { STANDARD_COMPONENTS, circle, line } from "../src/std.ts";

const shaper = await testShaper();

/**
 * The height a framing camera fills: the 9 tall frame less the
 * captions band, the top margin and the inset a fit leaves.
 */
const ROOM_HEIGHT = 9 - CAPTION_ROOM - EDGE_ROOM - 2 * FIT_INSET;

// These components record what each render saw, so every render must
// run, rather than a kept one stand in for it (memo.ts).
keepRenders(false);

/** What each node's component saw as its zoom, and how often it drew. */
let seen = new Map<string, number>();
let renders = 0;

/** A membrane that draws its lipid tails only when shown large. */
const Membrane = component({
  props: z.object({ grow: z.boolean().default(false) }),
  render: (p, ctx) => {
    renders++;
    seen.set(ctx.node, ctx.zoom);
    const out = [circle(1, { key: "outline", fill: null })];
    if (ctx.zoom >= 3) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 2 * Math.PI;
        // Without fixed bounds, the detail reaches past the outline.
        const r = p.grow ? 1.4 : 0.9;
        out.push(
          line([Math.cos(a), Math.sin(a)], [r * Math.cos(a), r * Math.sin(a)], {
            key: `t${i}`,
          }),
        );
      }
    }
    return out;
  },
});

const Plain = component({
  props: z.object({}),
  render: () => {
    renders++;
    return circle(0.5, { key: "c" });
  },
});

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Membrane", Membrane],
  ["Plain", Plain],
]);

function run(nodes: SceneNode[], camera: CameraDef = {}) {
  seen = new Map();
  renders = 0;
  return evaluateScene(
    { name: "t", nodes, params: {}, camera },
    library,
    shaper,
  );
}

void suite("ctx.zoom", () => {
  void test("is 1 with the whole frame in view, and the camera's zoom when it zooms", () => {
    run([{ id: "m", use: "Membrane", props: {} }]);
    assert.equal(seen.get("m"), 1);
    const f = run([{ id: "m", use: "Membrane", props: {} }], { zoom: 4 });
    assert.equal(seen.get("m"), 4);
    assert.ok(
      f.marks.some((m) => m.key === "m/t0"),
      "the tails show",
    );
  });

  void test("measures a camera that frames the node, though its box sets the zoom", () => {
    const f = run([{ id: "m", use: "Membrane", props: {} }], {
      focus: "m",
      pad: 0.2,
    });
    // A circle of radius 1 framed with 0.2 to spare fills the room the
    // frame leaves above the captions.
    assert.ok(
      Math.abs(f.view.zoom - ROOM_HEIGHT / 2.4) < 1e-6,
      `zoom ${f.view.zoom}`,
    );
    assert.equal(seen.get("m"), f.view.zoom);
    assert.ok(
      f.marks.some((m) => m.key === "m/t0"),
      "the tails show up close",
    );
  });

  void test("includes the node's own scale, and leaves the camera out of a fixed node", () => {
    run([{ id: "m", use: "Membrane", props: {}, place: { scale: 2 } }], {
      zoom: 1.5,
    });
    assert.equal(seen.get("m"), 3);
    run(
      [
        {
          id: "m",
          use: "Membrane",
          props: {},
          fixed: true,
          place: { scale: 0.5 },
        },
      ],
      { zoom: 4 },
    );
    assert.equal(seen.get("m"), 0.5);
  });

  void test("draws a scene again only when some component read the zoom", () => {
    run([{ id: "p", use: "Plain", props: {} }], { focus: "p" });
    assert.equal(renders, 1);
    run(
      [
        { id: "p", use: "Plain", props: {} },
        { id: "m", use: "Membrane", props: {} },
      ],
      { focus: "m" },
    );
    assert.equal(renders, 4, "both nodes draw twice");
  });

  void test("ends and repeats itself when detail changes the box the camera frames", () => {
    // The tails make the box larger, so the camera framing it zooms out
    // a little: the zoom told is the first layout's, measured once.
    const a = run([{ id: "m", use: "Membrane", props: { grow: true } }], {
      focus: "m",
      pad: 0.2,
    });
    const told = seen.get("m")!;
    const b = run([{ id: "m", use: "Membrane", props: { grow: true } }], {
      focus: "m",
      pad: 0.2,
    });
    assert.equal(told, ROOM_HEIGHT / 2.4);
    assert.ok(
      a.view.zoom < told,
      "the camera frames the drawing with its detail",
    );
    assert.deepEqual(
      a.marks.map((m) => m.key),
      b.marks.map((m) => m.key),
    );
    assert.deepEqual(a.view, b.view);
  });
});
