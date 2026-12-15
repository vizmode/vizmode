import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { nearPairs } from "../src/lint.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { CameraDef, Scene, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  circle,
  group,
  polygon,
  rect,
  text,
} from "../src/std.ts";

const shaper = await testShaper();

function scene(nodes: SceneNode[], camera: CameraDef = {}): Scene {
  return { name: "test", nodes, params: {}, camera };
}

function run(s: Scene, library = STANDARD_COMPONENTS): Frame {
  return evaluateScene(s, library, shaper);
}

function warnings(f: Frame): string {
  return f.issues
    .filter((i) => i.severity === "warning")
    .map(formatIssue)
    .join("\n");
}

/** The scene-space boxes of a node's glyphs, in draw order. */
function glyphBoxes(f: Frame, node: string): Box[] {
  return f.marks
    .filter((m) => m.node === node && m.glyph !== undefined)
    .map((m) => transformBox(m.matrix, pathBounds(m.path)));
}

/** A row of small dots from one point to another, as a dotted outline. */
const Dots = component({
  props: z.object({
    from: z.tuple([z.number(), z.number()]),
    to: z.tuple([z.number(), z.number()]),
  }),
  render: (p) =>
    group(
      { key: "dots" },
      Array.from({ length: 41 }, (_, i) =>
        circle(0.03, {
          key: `d${i}`,
          at: [
            p.from[0] + ((p.to[0] - p.from[0]) * i) / 40,
            p.from[1] + ((p.to[1] - p.from[1]) * i) / 40,
          ],
          fill: "teal",
          stroke: null,
        }),
      ),
    ),
});

/** A filled oval, as a cell's membrane is drawn. */
const Oval = component({
  props: z.object({
    at: z.tuple([z.number(), z.number()]).default([0, 0]),
    rx: z.number(),
    ry: z.number(),
  }),
  render: (p) =>
    polygon(
      Array.from({ length: 96 }, (_, i): [number, number] => {
        const t = (i / 96) * 2 * Math.PI;
        return [p.at[0] + p.rx * Math.cos(t), p.at[1] + p.ry * Math.sin(t)];
      }),
      { key: "body", fill: "#1d2e33", stroke: "teal", width: 0.05 },
    ),
});

/** A filled disc at a point of the scene, as an organelle. */
const Disc = component({
  props: z.object({ at: z.tuple([z.number(), z.number()]), r: z.number() }),
  render: (p) =>
    circle(p.r, { key: "disc", at: p.at, fill: "purple", stroke: null }),
});

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Dots", Dots],
  ["Oval", Oval],
  ["Disc", Disc],
]);

void suite("a Code panel's file label", () => {
  void test("passes the check whenever the code does", () => {
    const panel = (size: number) =>
      run({
        name: "t",
        nodes: [
          {
            id: "c",
            use: "Code",
            props: {
              source: "const pack = repack(objects);",
              language: "ts",
              file: "src/repack.ts",
              size,
            },
          },
        ],
        params: {},
        camera: {},
      }).issues.filter(
        (i) => i.severity === "error" || i.measure?.subject === "text size",
      );
    assert.deepEqual(panel(0.22), [], "code at 0.22, as githost wrote it");
    assert.deepEqual(panel(0.2), []);
    // Code under the minimum is told, as before.
    assert.ok(panel(0.18).length > 0);
  });
});

void suite("lint", () => {
  void test("a camera framing part of the scene names what it leaves out in one line", () => {
    const nodes: SceneNode[] = [
      { id: "subject", use: "Dot", props: { r: 0.3 } },
      { id: "far1", use: "Dot", props: { r: 0.3 }, place: { center: [-6, 3] } },
      {
        id: "far2",
        use: "Text",
        props: { text: "aside" },
        place: { center: [6, -3] },
      },
      // Cut by the view's right edge, which sits at x = 2 at zoom 4.
      {
        id: "cut",
        use: "Box",
        props: { width: 2, height: 0.5 },
        place: { center: [1.6, 0.6] },
      },
    ];
    const zoomed = warnings(run(scene(nodes, { zoom: 4 }), library));
    // A close-up crops what lies around its subject on purpose: what it
    // cuts into joins what it leaves out, in the same line.
    assert.equal(
      zoomed,
      'the camera frames part of the scene, and 1 node runs past its edges ("cut"), and 2 nodes lie wholly outside its view ("far1", "far2"); that is fine if the shot crops them on purpose',
    );
    assert.match(
      warnings(run(scene(nodes.slice(0, 3), { zoom: 4 }), library)),
      /^the camera frames part of the scene, and 2 nodes lie wholly outside its view \("far1", "far2"\); that is fine if the shot leaves them out on purpose$/m,
    );
    // At the full frame a node off screen is a mistake, named alone.
    const lost: SceneNode = {
      id: "lost",
      use: "Dot",
      props: { r: 0.3 },
      place: { center: [20, 0] },
    };
    const full = warnings(run(scene([nodes[0]!, lost]), library));
    assert.match(full, /node "lost": is entirely outside the camera's view/);
    assert.doesNotMatch(full, /frames part of the scene/);
  });

  void test("a close-up still warns of its subject cut off, and of words it cuts", () => {
    // At zoom 4 on the origin the view runs from x = -2 to 2.
    const wide: SceneNode = {
      id: "wide",
      use: "Box",
      props: { width: 6, height: 1 },
    };
    const label: SceneNode = {
      id: "label",
      use: "Text",
      props: { text: "a label" },
      place: { center: [2, -0.8] },
    };
    const subject = warnings(
      run(scene([wide, label], { focus: "wide", zoom: 4 }), library),
    );
    assert.match(
      subject,
      /node "wide": extends 1 past the left edge of the camera's view; the camera focuses on it, so give the camera more "pad" or less "zoom"/,
    );
    assert.match(
      subject,
      /node "label": its text "a label" is cut [\d.]+ by the right edge of the camera's view; move it into the shot or out of it, or frame the shot wider/,
    );
    // Looking at a layout, what it holds is the subject.
    const pair: SceneNode[] = [
      { id: "p", use: "Box", props: { width: 2, height: 1 } },
      { id: "q", use: "Box", props: { width: 2, height: 1 } },
      { id: "row", use: "Row", props: { items: ["p", "q"], gap: 0.5 } },
    ];
    assert.match(
      warnings(run(scene(pair, { focus: "row", zoom: 4 }), library)),
      /node "q": extends [\d.]+ past the right edge of the camera's view; the camera focuses on it/,
    );
    // Looking at a part, the part must show whole, and the rest of its
    // node may be cropped.
    const oval: SceneNode = { id: "o", use: "Oval", props: { rx: 3, ry: 0.5 } };
    const part = warnings(
      run(scene([oval], { focus: "o.body", zoom: 4 }), library),
    );
    assert.match(
      part,
      /node "o": the camera focuses on "o.body", but it extends 1(\.\d+)? past the left edge of the camera's view; give the camera more "pad" or less "zoom"/,
    );
    assert.doesNotMatch(part, /node "o": extends/);
    // What the shot holds whole is held to its edges as ever: the
    // margin of the screen, 0.25, which at zoom 4 is 0.0625 of the
    // scene. Its right side stands 0.05 from the edge, 0.2 on screen.
    const snug: SceneNode = {
      id: "snug",
      use: "Dot",
      props: { r: 0.2 },
      place: { center: [1.75, 0] },
    };
    assert.match(
      warnings(run(scene([snug], { zoom: 4 }), library)),
      /node "snug": sits 0\.05 from the right edge of the view; leave at least 0\.06/,
    );
    // 0.1 from the edge is 0.4 on screen, past the margin.
    assert.doesNotMatch(
      warnings(
        run(
          scene([{ ...snug, place: { center: [1.7, 0] } }], { zoom: 4 }),
          library,
        ),
      ),
      /node "snug": sits/,
    );
  });

  void test("a backdrop runs off the frame, and lies under text unwarned", () => {
    const label: SceneNode = {
      id: "label",
      use: "Text",
      props: { text: "a label" },
    };
    const specks: SceneNode = {
      id: "specks",
      use: "Dots",
      props: { from: [-2, 0], to: [2, 0] },
    };
    // Plain dots under the text are a crossing, with a word on texture.
    assert.match(
      warnings(run(scene([specks, label]), library)),
      /node "specks": dots it draws lie on the text of "label"; move one of them, or, if the dots are only texture, mark "specks" "backdrop": true$/m,
    );
    assert.equal(
      warnings(run(scene([{ ...specks, backdrop: true }, label]), library)),
      "",
    );
    // Drawn over the text, a backdrop is in the way like anything else.
    assert.match(
      warnings(run(scene([label, { ...specks, backdrop: true }]), library)),
      /node "specks": it is a backdrop, but dots it draws lie over the text of "label", drawn after it; draw it beneath: give it a lower "z" than "label"/,
    );
    assert.equal(
      warnings(
        run(scene([label, { ...specks, backdrop: true, z: -1 }]), library),
      ),
      "",
    );
    // A label on the ground is not overflowing it, and the ground may
    // run off the frame.
    const ground: SceneNode = {
      id: "ground",
      use: "Oval",
      props: { at: [0, -4], rx: 9, ry: 3 },
    };
    const sign: SceneNode = {
      id: "sign",
      use: "Text",
      props: { text: "a sign on the ground" },
      place: { center: [0, -1] },
    };
    const plain = warnings(run(scene([ground, sign]), library));
    assert.match(
      plain,
      /node "sign": its text .* lies across the edge of "ground\.body"/,
    );
    assert.match(plain, /node "ground": extends [\d.]+ past the left edge/);
    assert.equal(
      warnings(run(scene([{ ...ground, backdrop: true }, sign]), library)),
      "",
    );
  });

  void test("a line through the first line of wrapped text, or its first letter, is a crossing", () => {
    // Two lines, as the cell session's panel title wrapped. Boxed as one
    // element and shrunk by a share of its two lines' height, the upper
    // part of the first line fell outside the box the check tested.
    const title: SceneNode = {
      id: "title",
      use: "Text",
      props: { text: "Plasma membrane", size: 0.5, maxWidth: 4.2 },
    };
    const glyphs = glyphBoxes(run(scene([title])), "title");
    const top = glyphs.filter((b) => b.y0 > 0);
    assert.ok(top.length > 0 && top.length < glyphs.length, "it wraps");
    const y1 = Math.max(...top.map((b) => b.y1));
    const y0 = Math.min(...top.map((b) => b.y0));
    const across = (from: [number, number], to: [number, number]) =>
      warnings(
        run(
          scene([
            title,
            { id: "edge", use: "Line", props: { from, to, width: 0.02 } },
          ]),
        ),
      );
    const high = y1 - 0.3 * (y1 - y0);
    assert.match(
      across([-4, high], [4, high]),
      /node "edge": a line of it runs through the text "[^"]*" of "title"/,
    );
    // Clear of the ink, it is not.
    assert.doesNotMatch(
      across([-4, y1 + 0.1], [4, y1 + 0.1]),
      /runs through the text/,
    );

    // A long line's first letter: a share of its width was excused.
    const caption: SceneNode = {
      id: "caption",
      use: "Text",
      props: { text: "a caption that runs a long way across" },
    };
    const first = glyphBoxes(run(scene([caption])), "caption")[0]!;
    const x = (first.x0 + first.x1) / 2;
    assert.match(
      warnings(
        run(
          scene([
            caption,
            {
              id: "rule",
              use: "Line",
              props: { from: [x, -1], to: [x, 1], width: 0.02 },
            },
          ]),
        ),
      ),
      /node "rule": a line of it runs through the text "[^"]*" of "caption"/,
    );
  });

  void test("a row of dots through text counts as a line", () => {
    const f = run(
      scene([
        { id: "label", use: "Text", props: { text: "a label" } },
        { id: "rim", use: "Dots", props: { from: [-2, 0], to: [2, 0] } },
      ]),
      library,
    );
    assert.match(
      warnings(f),
      /node "rim": dots it draws lie on the text of "label"/,
    );
  });

  void test("text under a later filled shape is hidden; under an earlier one it is not", () => {
    const title: SceneNode = {
      id: "title",
      use: "Text",
      props: { text: "A strain map" },
    };
    const panel: SceneNode = {
      id: "panel",
      use: "Box",
      props: { width: 5, height: 1.5 },
    };
    assert.match(
      warnings(run(scene([title, panel]))),
      /node "title": its text "A strain map" is hidden under "panel", which is drawn after it \(all 10 letters covered\); move them apart, or draw the text later: add it after "panel" or give it a higher "z"; if it is meant to, "overlap": "panel" on the step that places it says so$/,
    );
    // Drawn first, the box is the text's background.
    assert.doesNotMatch(warnings(run(scene([panel, title]))), /hidden/);
    assert.doesNotMatch(
      warnings(run(scene([title, { ...panel, z: -1 }]))),
      /hidden/,
    );
    // A faint fill is a tint the text shows through.
    assert.doesNotMatch(
      warnings(run(scene([title, { ...panel, opacity: 0.3 }]))),
      /hidden/,
    );
    // Covering the first letter alone still hides it, and says so.
    const glyphs = glyphBoxes(run(scene([title])), "title");
    const a = glyphs[0]!;
    const w = warnings(
      run(
        scene([
          title,
          {
            id: "patch",
            use: "Box",
            props: {
              width: a.x1 - a.x0 + 0.04,
              height: a.y1 - a.y0 + 0.04,
              radius: 0,
            },
            place: { center: [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2] },
          },
        ]),
      ),
    );
    assert.match(w, /is hidden under "patch", .*\(1 of 10 letters covered\)/);
  });

  void test("a node declared within another warns when it pokes out, or overlaps a sibling", () => {
    const cell: SceneNode = {
      id: "cell",
      use: "Oval",
      props: { rx: 4, ry: 2.5 },
    };
    const disc = (
      id: string,
      at: [number, number],
      r: number,
      within: string | null = "cell",
    ): SceneNode => ({
      id,
      use: "Disc",
      props: { at, r },
      ...(within === null ? {} : { within }),
    });
    const lint = (...nodes: SceneNode[]) =>
      warnings(run(scene([cell, ...nodes]), library));

    // Inside, apart: nothing to say.
    assert.equal(lint(disc("a", [-1.5, 0], 0.8), disc("b", [1.5, 0], 0.8)), "");
    // Through the oval's right edge, at x = 4, by 0.4.
    assert.match(
      lint(disc("b", [3.6, 0], 0.8)),
      /^node "b": pokes 0\.4 out of "cell" at its right, though it is declared within it; move it inside or make it smaller$/m,
    );
    // Two siblings 0.8 apart with radii 0.8 and 0.5 overlap by 0.5.
    assert.match(
      lint(disc("a", [-1, 0], 0.8), disc("c", [-0.2, 0], 0.5)),
      /^node "a": overlaps "c" by 0\.5, though both are declared within "cell"; move them apart$/m,
    );
    // Overlap without a shared container is not this check's business.
    assert.doesNotMatch(
      lint(disc("a", [-1, 0], 0.8), disc("c", [-0.2, 0], 0.5, null)),
      /overlaps/,
    );
    // A container must draw an area to hold anything.
    assert.match(
      lint(
        { id: "rule", use: "Line", props: { from: [-1, 1], to: [1, 1] } },
        disc("d", [0, 0], 0.3, "rule"),
      ),
      /node "d": is declared within "rule", but "rule" draws no filled or closed shape to hold it/,
    );
  });

  void test("within names an existing node other than itself", () => {
    const f = run(
      scene([
        { id: "cell", use: "Oval", props: { rx: 4, ry: 2.5 } },
        { id: "a", use: "Disc", props: { at: [0, 0], r: 0.5 }, within: "cel" },
        { id: "b", use: "Disc", props: { at: [1, 0], r: 0.5 }, within: "b" },
      ]),
      library,
    );
    const errors = f.issues
      .filter((i) => i.severity === "error")
      .map(formatIssue);
    assert.deepEqual(errors, [
      'node "a": is declared "within" "cel", but there is no such node (did you mean "cell"?); name the node whose shape it sits inside, or set "within" to null',
      'node "b": is declared "within" itself; name the node whose shape it sits inside',
    ]);
    // Both still draw: a container shapes the lint, not the picture.
    assert.ok(f.nodes.has("a") && f.nodes.has("b"));
  });

  void test("a line hidden behind a label's own box does not cross its text", () => {
    const rule: SceneNode = {
      id: "rule",
      use: "Line",
      props: { from: [-3, 0], to: [3, 0], width: 0.04 },
    };
    const box: SceneNode = {
      id: "box",
      use: "Box",
      props: { label: "scheduler", width: 2.4 },
    };
    // Drawn first, the line runs behind the box and its label.
    assert.doesNotMatch(warnings(run(scene([rule, box]))), /runs through/);
    // Drawn last, it runs across the label.
    assert.match(
      warnings(run(scene([box, rule]))),
      /node "rule": a line of it runs through the text "[^"]*" of "box"/,
    );
  });

  void test("a node placed inside another is warned when it is drawn past it", () => {
    const cells = ["k1", "k2", "k3", "k4", "k5", "k6"].map((id): SceneNode => ({
      id,
      use: "Box",
      props: { width: 1, height: 0.5 },
    }));
    const at = (height: number, offset?: [number, number]) =>
      warnings(
        run(
          scene([
            { id: "kern", use: "Box", props: { width: 3, height } },
            ...cells,
            {
              id: "grid",
              use: "Grid",
              props: {
                items: cells.map((c) => c.id),
                columns: 2,
                gap: 0.4,
                rowGap: 0.25,
              },
              place: {
                inside: "kern",
                ...(offset === undefined ? {} : { offset }),
              },
            },
          ]),
        ),
      );
    // Three rows of 0.5 with two gaps of 0.25 stand 2 tall.
    assert.match(
      at(1.2),
      /^node "grid": is placed inside "kern" but is drawn 0\.4 past its top and 0\.4 past its bottom; give "kern" more height, or make what is inside it smaller: a layout with fewer rows or columns, or smaller gaps$/m,
    );
    assert.equal(at(2.4), "");
    // An offset moves it out on purpose.
    assert.doesNotMatch(at(2.4, [0, 0.6]), /placed inside/);
  });

  void test("a callout pointing at a part that cannot be seen is warned of", () => {
    const disc = (extra: Partial<SceneNode> = {}): SceneNode => ({
      id: "d",
      use: "Disc",
      props: { at: [0, 0], r: 0.4 },
      ...extra,
    });
    const labels: SceneNode = {
      id: "labels",
      use: "Callouts",
      props: { labels: [{ to: "d.disc", text: "the disc" }] },
    };
    const said = (nodes: SceneNode[]) =>
      warnings(run(scene(nodes), library))
        .split("\n")
        .filter((w) => w.startsWith('node "labels"'));
    assert.deepEqual(said([disc(), labels]), []);
    assert.deepEqual(said([disc({ opacity: 0 }), labels]), [
      'node "labels": its label "disc" points at "d.disc", which cannot be seen: it is drawn transparent at this moment; leave the label out until it shows, or point it at what does',
    ]);
    const lid: SceneNode = {
      id: "lid",
      use: "Box",
      props: { width: 2, height: 2, fill: "#333333" },
    };
    assert.deepEqual(said([disc(), lid, labels]), [
      'node "labels": its label "disc" points at "d.disc", which cannot be seen: it is hidden under "lid", which is drawn after it; leave the label out until it shows, or point it at what does',
    ]);
    // Drawn first, the box is only the disc's ground.
    assert.deepEqual(said([lid, disc(), labels]), []);
  });

  void test("an arrow too short to show its shaft is warned about, naming its ends", () => {
    const pair = (gap: number, arrow: SceneNode) =>
      warnings(
        run(
          scene([
            { id: "a", use: "Box", props: { label: "VFS" } },
            { id: "b", use: "Box", props: { label: "drivers" } },
            { id: "row", use: "Row", props: { items: ["a", "b"], gap } },
            arrow,
          ]),
        ),
      );
    const connector: SceneNode = {
      id: "c",
      use: "Connector",
      props: { from: "a", to: "b" },
    };
    assert.match(
      pair(0.25, connector),
      /^node "c": its shaft shows 0 beside a head 0\.13 long, so it reads as a lone arrowhead between "a" and "b"; set them at least 0\.35 further apart, or leave the arrow out$/m,
    );
    // As far apart as it asks, the head fits with a shaft to spare.
    assert.doesNotMatch(pair(0.25 + 0.35, connector), /shaft/);
    assert.doesNotMatch(pair(1.2, connector), /shaft/);
    const arrow: SceneNode = {
      id: "c",
      use: "Arrow",
      props: { from: { $: "@a.right" }, to: { $: "@b.left" } },
    };
    assert.match(
      pair(0.35, arrow),
      /node "c": its shaft shows .* so it reads as .* between "a" and "b"/,
    );
    assert.doesNotMatch(pair(1.2, arrow), /shaft/);
  });
});

void suite("text against text, outlines, and boxes", () => {
  void test("quotes monospaced words whole, spaced only where the text has a space", () => {
    // A monospaced letter's ink is narrow in its cell: judged by ink,
    // "library" was quoted "lib ra ry".
    const f = run(
      scene([
        {
          id: "fn",
          use: "Text",
          props: { text: "evaluate(scene, library)", font: "mono", size: 0.4 },
        },
        { id: "over", use: "Text", props: { text: "a title", size: 0.4 } },
      ]),
    );
    assert.match(
      warnings(f),
      /its text "evaluate\(scene, library\)" overlaps the text "a title"|its text "a title" overlaps the text "evaluate\(scene, library\)"/,
    );
  });

  void test("text turned with its slab is held to the slab as if neither were turned", () => {
    const Slab = component({
      props: z.object({
        angle: z.number(),
        length: z.number(),
        thick: z.number(),
      }),
      render: (p) =>
        group({ key: "slab", rotate: p.angle }, [
          rect(p.length, p.thick, {
            key: "body",
            fill: "#2f5d62",
            stroke: "#7fb7be",
            width: 0.03,
          }),
          text("a leaning slab", {
            key: "label",
            size: 0.34,
            align: "center",
            valign: "middle",
          }),
        ]),
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Slab", Slab]]);
    const slab = (angle: number, length: number, thick: number) =>
      run(
        scene([{ id: "s", use: "Slab", props: { angle, length, thick } }]),
        library,
      );
    // The label's ink, unturned, sizes the slabs.
    const ink = union(glyphBoxes(slab(0, 6, 2), "s"));
    const long = ink.x1 - ink.x0;
    const tall = ink.y1 - ink.y0;
    for (const angle of [0, 30, 45, 70, 90]) {
      // Room to spare at the ends and the sides: said nothing of, where
      // the turned letters' boxes reach past the slab at 30°.
      assert.doesNotMatch(
        warnings(slab(angle, long + 0.2, tall + 0.1)),
        /past the edge/,
        `${angle}°`,
      );
      // Too short by 0.4: said, where at 70° and 90° the turned line's
      // box stood taller than the slab and none was found to hold it.
      assert.match(
        warnings(slab(angle, long - 0.4, tall + 0.1)),
        /node "s": its text "a leaning slab" runs 0\.2\d? past the edge of "s\.slab\.body", the shape it sits in; shorten it, make it smaller, or widen the shape/,
        `${angle}°`,
      );
    }
  });

  void test("text sits in the topmost fill beneath it, not a dot hidden under that fill", () => {
    // A dot drawn first, a filled box over it, and the box's label: the
    // dot is smaller and holds the label's middle, but the box hides it
    // there, so the label is in the box, which it fits.
    const Chip = component({
      props: z.object({ over: z.boolean() }),
      render: (p) => [
        circle(0.25, { key: "dot", fill: "#e33", stroke: null }),
        ...(p.over
          ? [
              rect(1.4, 0.7, {
                key: "panel",
                fill: "#22262d",
                stroke: "#888",
                width: 0.03,
              }),
            ]
          : []),
        text("4200", {
          key: "label",
          size: 0.24,
          align: "center",
          valign: "middle",
        }),
      ],
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Chip", Chip]]);
    const chip = (over: boolean) =>
      warnings(
        run(scene([{ id: "c", use: "Chip", props: { over } }]), library),
      );
    assert.doesNotMatch(chip(true), /past the edge/);
    // With no box over it, the dot is what the label is set on.
    assert.match(
      chip(false),
      /node "c": its text "4200" runs [\d.]+ past the edge of "c\.dot", the shape it sits in/,
    );
  });

  void test("a title drawn down over a sentence's capitals is overlap, however thin", () => {
    // Long lines crossing in a band: too little of either box for the
    // area measure, yet letter on letter.
    const pair = (y: number) =>
      warnings(
        run(
          scene([
            {
              id: "title",
              use: "Text",
              props: { text: "An abstract in five sentences", size: 0.6 },
              place: { center: [0, 3.5] },
            },
            {
              id: "s1",
              use: "Text",
              props: {
                text: "Cities are getting hotter, and street trees are a cheap way to cool them.",
                size: 0.36,
              },
              place: { center: [0.5, y] },
            },
          ]),
        ),
      );
    assert.match(
      pair(3.1),
      /node "title": its text "[^"]+" overlaps the text "[^"]+" of "s1"/,
    );
    assert.doesNotMatch(pair(2.6), /overlaps/);
  });

  void test("a Callouts label is held to other nodes' text and to its own labels", () => {
    const figure: SceneNode[] = [
      {
        id: "fort",
        use: "Blob",
        props: { rx: 1.5, ry: 1, seed: 2, color: "red" },
        place: { center: [-3, 0] },
      },
      {
        id: "hill",
        use: "Blob",
        props: { rx: 0.6, ry: 0.4, seed: 3, fill: "gold" },
        place: { center: [-3, 0] },
      },
    ];
    // A label set right runs into a column of dates standing there.
    const dates: SceneNode = {
      id: "dates",
      use: "Text",
      props: { text: "52 BC · Gergovia holds", size: 0.34 },
      place: { center: [5, -0.2] },
    };
    const labels = (side: string): SceneNode => ({
      id: "walls",
      use: "Callouts",
      props: {
        around: "fort",
        labels: [
          {
            to: "hill",
            text: "the plateau of Alesia, the town of the Mandubii",
            side,
          },
        ],
      },
    });
    assert.match(
      warnings(run(scene([...figure, dates, labels("right")]))),
      /node "walls": its label "hill" (overlaps the text "[^"]+" of|comes within .* of the text of) "dates"/,
    );
    // Two labels on one side, level with each other, stand an em apart
    // rather than reading as one phrase.
    const below = run(
      scene([
        ...figure,
        {
          id: "walls",
          use: "Callouts",
          props: {
            around: "fort",
            labels: [
              { to: "hill", text: "inner wall: faces in", side: "below" },
              { to: "fort", text: "outer wall: faces out", side: "below" },
            ],
          },
        },
      ]),
    );
    assert.doesNotMatch(warnings(below), /walls/);
    const boxes = ["hill", "fort"].map((k) =>
      union(
        below.marks
          .filter((m) => m.key.startsWith(`walls/${k}/text/`))
          .map((m) => transformBox(m.matrix, pathBounds(m.path))),
      ),
    );
    const [l, r] = boxes[0]!.x0 < boxes[1]!.x0 ? boxes : [boxes[1]!, boxes[0]!];
    assert.ok(r!.x0 - l!.x1 >= 0.3, `${r!.x0 - l!.x1} apart`);
  });

  void test("texts of two nodes crowding each other are warned of", () => {
    const two = (dx: number, dy: number) =>
      warnings(
        run(
          scene([
            {
              id: "t1",
              use: "Text",
              props: { text: "a city held by\nprophets, 1534", size: 0.28 },
              place: { center: [0, 0] },
            },
            {
              id: "t2",
              use: "Text",
              props: { text: "the world to end\nOctober 1844", size: 0.28 },
              place: { center: [dx, dy] },
            },
          ]),
        ),
      );
    // Side by side, a hair apart; then one above the other.
    assert.match(
      two(1.95, 0),
      /node "t1": its text "a city held by prophets, 1534" comes within .* of the text of "t2" along a line, so the two read as one/,
    );
    assert.match(two(0, -0.72), /comes within .* one above the other/);
    assert.equal(two(3.4, 0), "");
    assert.equal(two(0, -1.2), "");
  });

  void test("a label crowding one text does not hide another lying on a second", () => {
    // As towns on a map of tribes: Cenabum's name ends just short of
    // one tribe's, and Avaricum's sits on the top of another's.
    const Names = component({
      props: z.object({}),
      render: () => [
        text("Bituriges", {
          key: "a",
          at: [0, 0],
          size: 0.3,
          valign: "middle",
        }),
        text("Senones", { key: "b", at: [0, 2], size: 0.3, valign: "middle" }),
      ],
    });
    const f = run(
      scene([
        { id: "names", use: "Names", place: { center: [0, 0] } },
        {
          id: "towns",
          use: "Dots",
          props: {
            halo: false,
            dots: [
              { at: [0.44, -1], label: "Cenabum", side: "right" },
              { at: [1, 0.816], label: "Avaricum", side: "above" },
            ],
          },
        },
      ]),
      new Map([...STANDARD_COMPONENTS, ["Names", Names]]),
    );
    const w = warnings(f);
    assert.match(
      w,
      /its label "Cenabum" comes within .* of the text of "names"/,
    );
    assert.match(
      w,
      /its label "Avaricum" overlaps the text "Senones" of "names"/,
    );
  });

  void test("one component's own texts are checked against each other", () => {
    const Ties = component({
      props: z.object({ iso: z.number() }),
      render: (p) => [
        text("outside world", { key: "heading", at: [0, 1], size: 0.4 }),
        text("family", {
          key: "family",
          at: [0, 1 - 1.2 * (1 - p.iso)],
          size: 0.4,
        }),
      ],
    });
    const lib = new Map([...STANDARD_COMPONENTS, ["Ties", Ties]]);
    const at = (iso: number) =>
      warnings(run(scene([{ id: "ties", use: "Ties", props: { iso } }]), lib));
    assert.match(
      at(0.9),
      /node "ties": its text "family" overlaps its text "outside world"|node "ties": its text "outside world" overlaps its text "family"/,
    );
    assert.equal(at(0), "");
  });

  void test("text across a shape's outline is judged by the outline, and names it", () => {
    // A town well inside the land, but inside the box of a province
    // whose outline is far below it.
    const Map2 = component({
      props: z.object({}),
      render: () => [
        polygon(
          [
            [-5, -3],
            [5, -3],
            [5, 3.5],
            [-5, 3.5],
          ],
          { key: "land", fill: "gray-dark" },
        ),
        polygon(
          [
            [-3, -2.5],
            [3, -2.5],
            [3, 1.5],
            [-3, -2],
          ],
          { key: "province", fill: "red-dark" },
        ),
      ],
    });
    const lib = new Map([...STANDARD_COMPONENTS, ["Map2", Map2]]);
    const town = (at: [number, number]) =>
      warnings(
        run(
          scene([
            { id: "map", use: "Map2", props: {} },
            {
              id: "town",
              use: "Text",
              props: { text: "Gergovia", size: 0.3 },
              place: { center: at },
            },
          ]),
          lib,
        ),
      );
    assert.equal(town([-1.5, 1.2]), "");
    assert.match(
      town([2.6, 1.05]),
      /node "town": its text "Gergovia" lies across the edge of "map\.province"/,
    );
  });

  void test("a closed outline cutting across a labeled box is warned of", () => {
    const boxes: SceneNode[] = [
      {
        id: "ctx",
        use: "Box",
        props: { label: "Context", width: 6 },
        place: { center: [0, 1] },
      },
      {
        id: "gap",
        use: "Box",
        props: { label: "Gap", width: 3 },
        place: { center: [0, -1] },
      },
    ];
    const outline = (points: [number, number][]): SceneNode => ({
      id: "waist",
      use: "Shape",
      props: { points, closed: true, dash: [0.1, 0.08], color: "gold" },
    });
    assert.match(
      warnings(
        run(
          scene([
            ...boxes,
            outline([
              [-2, 2],
              [2, 2],
              [2, -2],
              [-2, -2],
            ]),
          ]),
        ),
      ),
      /node "waist": its outline cuts across the box of "ctx", in at one side and out at another; draw it round "ctx" whole or clear of it; if it is meant to, "overlap": "ctx" on the step that places it says so$/,
    );
    // Round both boxes whole, it crosses neither.
    assert.doesNotMatch(
      warnings(
        run(
          scene([
            ...boxes,
            outline([
              [-3.5, 2],
              [3.5, 2],
              [3.5, -2],
              [-3.5, -2],
            ]),
          ]),
        ),
      ),
      /cuts across/,
    );
  });

  void test("a Box whose text wraps stands taller than its siblings, and says so", () => {
    const steps = (width: number) =>
      warnings(
        run(
          scene([
            { id: "w1", use: "Box", props: { label: "1  Figures", width } },
            {
              id: "w4",
              use: "Box",
              props: { label: "4  Introduction", width },
            },
            { id: "row", use: "Row", props: { items: ["w1", "w4"] } },
          ]),
        ),
      );
    assert.match(
      steps(2.6),
      /node "w4": prop "label": its label "4  Introduction" wraps to 2 lines in a width of 2\.6, so it stands .* taller than "w1" in "row"; a width of .* keeps it from wrapping/,
    );
    assert.equal(steps(3.2), "");
  });
});

void suite("lines through letters, texts at a corner, a moved camera", () => {
  /** A title, and a line across it at a height above its letters' feet. */
  const across = (above: number) => {
    const words: SceneNode = {
      id: "title",
      use: "Text",
      props: { text: "The food runs out", size: 0.5, weight: "semibold" },
      place: { center: [0, 2] },
    };
    const feet = Math.min(
      ...glyphBoxes(run(scene([words])), "title").map((b) => b.y0),
    );
    return warnings(
      run(
        scene([
          words,
          {
            id: "loop",
            use: "Line",
            props: { from: [-4, feet + above], to: [4, feet + above] },
          },
        ]),
      ),
    );
  };

  void test("a line running along the feet of a title's letters crosses it", () => {
    // As a Connector routed "above" ran under a title, through the
    // bottoms of its letters: inside the margin the line box forgives,
    // yet through every letter it passes.
    assert.match(
      across(0.04),
      /node "loop": a line of it runs through the text "[^"]*" of "title"/,
    );
    // Clear of the letters, it is not.
    assert.equal(across(-0.05), "");
  });

  void test("texts that nearly meet at a corner read as one", () => {
    // An axis label ending a hair short of a readout beside the plot,
    // the readout a little higher, so the two share only some height.
    const pair = (gap: number) => {
      const label: SceneNode = {
        id: "plot",
        use: "Text",
        props: { text: "days without sunlight", size: 0.32 },
        place: { center: [0, 0] },
      };
      const right = Math.max(
        ...glyphBoxes(run(scene([label])), "plot").map((b) => b.x1),
      );
      const readout: SceneNode = {
        id: "readD",
        use: "Text",
        props: { text: "10 years in", size: 0.36 },
        place: { center: [10, 0.22] },
      };
      const width = (() => {
        const bs = glyphBoxes(run(scene([readout])), "readD");
        return (
          Math.max(...bs.map((b) => b.x1)) - Math.min(...bs.map((b) => b.x0))
        );
      })();
      return warnings(
        run(
          scene([
            label,
            {
              ...readout,
              place: { center: [right + gap + width / 2, 0.22] },
            },
          ]),
        ),
      );
    };
    assert.match(
      pair(0.03),
      /node "plot": its text "days without sunlight" comes within 0\.0\d of the text of "readD" side by side, so the two read as one/,
    );
    assert.equal(pair(0.4), "");
  });

  void test("a fixed title is checked where it shows under a moved camera", () => {
    // The camera looks at [5, 2] at twice the size, so a label at
    // [5, 3.8] in the scene shows at [0, 3.6] on screen, under a fixed
    // title placed there in screen units.
    const nodes = (labelAt: [number, number]): SceneNode[] => [
      {
        id: "title",
        use: "Text",
        props: { text: "The yolk and the white", size: 0.5 },
        place: { center: [0, 3.6] },
        fixed: true,
      },
      {
        id: "label",
        use: "Text",
        props: { text: "chalaza holds the yolk", size: 0.25 },
        place: { center: labelAt },
      },
    ];
    const camera = { zoom: 2, center: [5, 2] as [number, number] };
    assert.match(
      warnings(run(scene(nodes([5, 3.8]), camera))),
      /overlaps the text "chalaza holds the yolk" of "label"|"label": its text "chalaza holds the yolk" overlaps/,
    );
    // Where the two lie in the scene's own units is not where they
    // show: there they overlap, on screen they do not.
    assert.doesNotMatch(
      warnings(run(scene(nodes([0, 3.6]), camera))),
      /overlaps/,
    );
  });
});

void suite("the lint's cost", () => {
  void test("nearPairs finds exactly the pairs a loop over every pair would, in its order", () => {
    // A seeded spread of boxes, some long, and one not finite.
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 20;
    const boxes: Box[] = Array.from({ length: 400 }, (_, i) => {
      const x = r();
      const y = r();
      const w = i % 50 === 0 ? 15 : r() / 20;
      return { x0: x, y0: y, x1: x + w, y1: y + r() / 20 };
    });
    boxes.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const margin = (i: number) => (i % 3) * 0.05;
    const grown = (i: number): Box => {
      const b = boxes[i]!;
      const m = margin(i);
      return { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m };
    };
    const every: [number, number][] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = grown(i);
        const b = grown(j);
        const wild = j === boxes.length - 1;
        if (
          wild ||
          (a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1)
        ) {
          every.push([i, j]);
        }
      }
    }
    assert.ok(every.length > 400, `${every.length} pairs`);
    assert.deepEqual(nearPairs(boxes, margin), every);
  });

  void test("a long Code block is linted in time about linear in its length", () => {
    // Its texts were compared every one with every other, each glyph
    // looked back through every mark drawn before it, and each row
    // searched every token: 1000 lines took 111 seconds to check.
    const source = "let a = 1; // x\n".repeat(1000);
    const started = performance.now();
    const f = run(
      scene([{ id: "c", use: "Code", props: { source, size: 0.2 } }]),
    );
    const took = performance.now() - started;
    assert.ok(f.marks.length > 10_000, `${f.marks.length} marks`);
    assert.ok(took < 10_000, `linted in ${Math.round(took)} ms`);
  });
});

function union(bs: readonly Box[]): Box {
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}
