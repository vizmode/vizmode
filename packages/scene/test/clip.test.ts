import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue, markBox, moveMark } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  circle,
  group,
  line,
  rect,
  text,
} from "../src/std.ts";
import { blob } from "../src/organic.ts";
import { frameToSvg } from "../src/svg.ts";
import { MorphCache, morphMark } from "../src/tween.ts";
import { isEmpty, translate } from "../src/geometry.ts";
import { suggest } from "../src/suggest.ts";

const shaper = await testShaper();

/** Stitches running past the cloth's left edge, clipped to it. */
const Cloth = component({
  props: z.object({
    shift: z.number().default(0),
    clip: z.boolean().default(true),
  }),
  render: (p) => {
    const stitches = Array.from({ length: 8 }, (_, i) =>
      line([-5 + i + p.shift, 0], [-4.4 + i + p.shift, 0], {
        key: `s${i}`,
        width: 0.06,
      }),
    );
    return [
      rect(6, 1, { key: "cloth", fill: "blue-dark", stroke: null }),
      p.clip
        ? group({ key: "sewn", clip: [-3, -0.5, 3, 0.5] }, stitches)
        : group({ key: "sewn" }, stitches),
    ];
  },
});

const library = new Map([...STANDARD_COMPONENTS, ["Cloth", Cloth]]);

function run(nodes: SceneNode[], params: Record<string, ParamDef> = {}): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, library, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, prefix: string): Mark[] {
  return f.marks.filter((m) => m.key.startsWith(prefix));
}

void suite("clip on group()", () => {
  void test("gives the group's marks its clip, keyed by the group, placed with the node", () => {
    const f = run([
      {
        id: "c",
        use: "Cloth",
        props: { shift: 0.7 },
        place: { center: [2, 1] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const sewn = marksOf(f, "c/sewn/");
    assert.equal(sewn.length, 8);
    assert.equal(
      sewn[0]!.key,
      "c/sewn/s0",
      "keys are what they were unclipped",
    );
    assert.equal(sewn[0]!.clip!.length, 1);
    assert.equal(sewn[0]!.clip![0]!.key, "c/sewn");
    assert.equal(
      sewn[0]!.clip![0],
      sewn[1]!.clip![0],
      "one clip for the group's marks",
    );
    // Stitch 1 crosses the cloth's edge, and the node is placed at
    // [2, 1]: it shows from the edge, which moved with the node.
    const b = markBox(sewn[1]!);
    assert.equal(markBox(sewn[0]!).x0, Infinity, "stitch 0 is hidden");
    assert.ok(
      Math.abs(b.x0 - (-3 + 2)) < 1e-9,
      `clipped at the cloth's edge, ${b.x0}`,
    );
    assert.equal(marksOf(f, "c/cloth")[0]!.clip, undefined);
  });

  void test("sizes the node by what shows", () => {
    const clipped = run([{ id: "c", use: "Cloth", props: {} }]).nodes.get(
      "c",
    )!.box;
    const loose = run([
      { id: "c", use: "Cloth", props: { clip: false } },
    ]).nodes.get("c")!.box;
    assert.ok(
      Math.abs(clipped.x0 + 3) < 1e-9,
      `clipped box starts at the cloth, ${clipped.x0}`,
    );
    assert.ok(loose.x0 < -4.9, `unclipped box takes the stitches, ${loose.x0}`);
  });

  void test("nests clips, outermost first, and clips to closed shapes", () => {
    const Nested = component({
      props: z.object({}),
      render: () =>
        group({ key: "outer", clip: blob(2, 1, { at: [0.5, 0] }) }, [
          group({ key: "inner", clip: circle(0.5, { at: [2, 0] }) }, [
            rect(6, 4, { key: "bg", fill: "teal" }),
          ]),
        ]),
    });
    const f = evaluateScene(
      {
        name: "t",
        params: {},
        camera: {},
        nodes: [{ id: "n", use: "Nested", props: {} }],
      },
      new Map([...library, ["Nested", Nested]]),
      shaper,
    );
    assert.deepEqual(errors(f), []);
    const bg = marksOf(f, "n/outer/inner/bg")[0]!;
    assert.deepEqual(
      bg.clip!.map((c) => c.key),
      ["n/outer", "n/outer/inner"],
    );
    const b = markBox(bg);
    // Only the part of the circle inside the blob's box shows.
    assert.ok(
      b.x0 >= 1.5 - 1e-9 && b.x1 <= 2.5 + 1e-9 && b.x1 < 2.8,
      JSON.stringify(b),
    );
    const svg = frameToSvg(f);
    assert.match(
      svg,
      /<clipPath id="clip1" clipPathUnits="userSpaceOnUse" clip-path="url\(#clip0\)">/,
    );
    assert.match(svg, /<path clip-path="url\(#clip1\)" d=/);
  });

  void test("clips to a polygon's points, and keeps a stroke whose edge shows", () => {
    const Tri = component({
      props: z.object({}),
      render: () => [
        group(
          {
            key: "tri",
            clip: [
              [0, 0],
              [2, 0],
              [1, 2],
            ],
          },
          [rect(4, 4, { key: "bg", fill: "teal" })],
        ),
        group({ key: "edge", clip: [-3, -3, 3, -1] }, [
          // Its centerline is just past the clip; half its width is in.
          line([-2, -0.97], [2, -0.97], { key: "l", width: 0.1 }),
        ]),
      ],
    });
    const f = evaluateScene(
      {
        name: "t",
        params: {},
        camera: {},
        nodes: [{ id: "n", use: "Tri", props: {} }],
      },
      new Map([...library, ["Tri", Tri]]),
      shaper,
    );
    assert.deepEqual(errors(f), []);
    const b = markBox(marksOf(f, "n/tri/bg")[0]!);
    assert.deepEqual([b.x0, b.y0, b.x1, b.y1], [0, 0, 2, 2]);
    assert.equal(frameToSvg(f).match(/clip-path="url/g)?.length, 2);
  });

  void test("names the group when its clip is not a shape", () => {
    const Bad = component({
      props: z.object({}),
      render: () => group({ key: "g", clip: [1, 0, 0, 1] }, [circle(1)]),
    });
    const f = evaluateScene(
      {
        name: "t",
        params: {},
        camera: {},
        nodes: [{ id: "n", use: "Bad", props: {} }],
      },
      new Map([...library, ["Bad", Bad]]),
      shaper,
    );
    assert.match(
      errors(f).join("\n"),
      /node "n": group "g": clip \[1, 0, 0, 1\] has x0 > x1 or y0 > y1; give \[x0, y0, x1, y1\], a polygon's points, or a closed shape such as rect\(w, h\), circle\(r\), ellipse\(rx, ry\) or blob\(rx, ry\)/,
    );
  });

  void test("a label on a part clipped away wholly says it draws nothing, never suggesting the name given", () => {
    const label = (to: string) =>
      errors(
        run([
          { id: "c", use: "Cloth", props: {} },
          {
            id: "labels",
            use: "Callouts",
            props: { labels: [{ to, text: "a stitch" }] },
          },
        ]),
      );
    // s0 runs from x -5 to -4.4, all of it outside the clip [-3, 3].
    assert.deepEqual(label("c.s0"), [
      'node "labels": prop "labels[0].to": names "c.s0", but "c.s0" draws nothing here: all of it is clipped away, or it has no size, so there is nothing to point at; name a part that shows, or bring this one into view first; it has keyed elements cloth, sewn, s0…s7',
    ]);
    assert.deepEqual(label("c.s3"), []);
    // A slip of case still finds the name, from every key, not the run.
    assert.match(label("c.S3").join(), /\(did you mean "s3"\?\)/);
    assert.equal(suggest("l", ["l", "m"]), "");
    assert.equal(suggest("L", ["l"]), ' (did you mean "l"?)');
  });

  void test("draws only what shows, through resvg, and leaves out what is hidden", () => {
    const Hidden = component({
      props: z.object({}),
      render: () =>
        group({ key: "g", clip: [0, 0, 1, 1] }, [
          circle(0.5, { key: "half", at: [0, 0.5], fill: "red", opacity: 0.5 }),
          circle(0.3, { key: "gone", at: [3, 3], fill: "red", opacity: 0.5 }),
        ]),
    });
    const f = evaluateScene(
      {
        name: "t",
        params: {},
        camera: {},
        nodes: [{ id: "n", use: "Hidden", props: {} }],
      },
      new Map([...library, ["Hidden", Hidden]]),
      shaper,
    );
    const svg = frameToSvg(f, { width: 320 });
    assert.equal(
      svg.match(/clip-path="url/g)?.length,
      1,
      "the wholly hidden circle is left out",
    );
    // A translucent mark partly clipped renders, rather than panicking.
    const png = new Resvg(svg).render();
    assert.equal(png.width, 320);
    // Its left half is clipped away: the pixel left of the clip is background.
    const px = (x: number, y: number) => {
      const i = (y * png.width + x) * 4;
      return [...png.pixels.subarray(i, i + 3)];
    };
    const cy = Math.round(png.height / 2 - (0.5 * 320) / 16);
    assert.deepEqual(
      px(160 - 4, cy),
      px(5, 5),
      "left of the clip is background",
    );
    assert.notDeepEqual(px(160 + 4, cy), px(5, 5), "right of it shows red");
  });

  void test("measures what shows: a clipped line through a label is not a crossing", () => {
    const nodes = (clip: boolean): SceneNode[] => [
      { id: "c", use: "Cloth", props: { clip } },
      {
        id: "label",
        use: "Text",
        props: { text: "selvage" },
        place: { center: [-4.2, 0] },
      },
    ];
    const crossing = /a line of it runs through the text "[^"]*" of "label"/;
    const loose = run(nodes(false)).issues.map(formatIssue).join("\n");
    assert.match(loose, crossing);
    const clipped = run(nodes(true)).issues.map(formatIssue).join("\n");
    assert.doesNotMatch(clipped, crossing);
  });

  void test("keeps text hidden by a clip out of the off-camera check", () => {
    const Label = component({
      props: z.object({}),
      render: () =>
        group({ key: "g", clip: [-1, -1, 1, 1] }, [
          text("inside", {
            key: "in",
            size: 0.3,
            align: "center",
            valign: "middle",
          }),
          text("far away", { key: "out", size: 0.3, at: [30, 0] }),
        ]),
    });
    const f = evaluateScene(
      {
        name: "t",
        params: {},
        camera: {},
        nodes: [{ id: "n", use: "Label", props: {} }],
      },
      new Map([...library, ["Label", Label]]),
      shaper,
    );
    assert.deepEqual(f.issues.map(formatIssue), []);
  });

  void test("a clip shrunk to nothing draws nothing, not a dot of the strokes through it", () => {
    // A yolk's vessels clipped to the yolk, which a param shrinks to a
    // floor of 0.001 (#97); and a band squashed flat.
    const Yolk = component({
      props: z.object({ r: z.number(), flat: z.boolean().default(false) }),
      render: (p) =>
        group(
          {
            key: "vessels",
            clip: p.flat ? rect(2, 0) : circle(p.r, { at: [0, 0] }),
          },
          [line([-1, 0], [1, 0], { key: "v", color: "red", width: 0.2 })],
        ),
      bounds: () => [-1, -1, 1, 1],
    });
    const draw = (props: { r: number; flat?: boolean }) => {
      const f = evaluateScene(
        {
          name: "t",
          params: {},
          // Close in, where a clip of 0.001 would show a dot 2 px across.
          camera: { center: [0, 0], zoom: 10 },
          nodes: [{ id: "y", use: "Yolk", props }],
        },
        new Map([...library, ["Yolk", Yolk]]),
        shaper,
      );
      assert.deepEqual(errors(f), []);
      const png = new Resvg(frameToSvg(f, { width: 1600 })).render();
      const i = (450 * png.width + 800) * 4;
      return {
        box: markBox(marksOf(f, "y/vessels/v")[0]!),
        red: png.pixels[i]! - png.pixels[i + 1]!,
      };
    };
    for (const props of [
      { r: 0 },
      { r: 1e-9 },
      { r: 0.001 },
      { r: 1, flat: true },
    ]) {
      const { box, red } = draw(props);
      const what = JSON.stringify(props);
      assert.ok(isEmpty(box), `${what}: shows ${JSON.stringify(box)}`);
      assert.equal(red, 0, `${what}: a dot`);
    }
    // A small clip that is more than a speck still shows what it holds.
    const small = draw({ r: 0.01 });
    assert.ok(!isEmpty(small.box));
    assert.ok(small.red > 100, "red shows through");
  });

  void test("morphs a clip that moves, and moves clips with their marks", () => {
    const at = (shift: number) => {
      const f = run([{ id: "c", use: "Cloth", props: { shift } }]);
      return marksOf(f, "c/sewn/s3")[0]!;
    };
    const a = at(0);
    const b = moveMark(at(0.5), translate(1, 0));
    assert.ok(Math.abs(b.clip![0]!.matrix[4] - 1) < 1e-9);
    const mid = morphMark(a, b, 0.5, new MorphCache());
    assert.ok(
      Math.abs(mid.clip![0]!.matrix[4] - 0.5) < 1e-9,
      "the clip slides halfway",
    );
    assert.equal(mid.clip![0]!.key, "c/sewn");
    // A mark that loses its clip keeps it until the morph ends.
    const { clip: _, ...bare } = b;
    assert.equal(morphMark(a, bare, 0.5, new MorphCache()).clip, a.clip);
    assert.equal(morphMark(a, bare, 1, new MorphCache()).clip, undefined);
  });
});
