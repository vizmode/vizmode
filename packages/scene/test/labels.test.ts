import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { intersects } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, group, polygon } from "../src/std.ts";
import { elementMarks } from "../src/parts.ts";
import { enterMark, entries } from "../src/tween.ts";

const shaper = await testShaper();

function scene(nodes: SceneNode[], focus?: string[]): Scene {
  return {
    name: "test",
    nodes,
    params: {},
    camera: {},
    ...(focus === undefined ? {} : { focus }),
  };
}

function run(s: Scene, library = STANDARD_COMPONENTS): Frame {
  let f = evaluateScene(s, library, shaper);
  assert.equal(f.pending, undefined);
  assert.deepEqual(
    f.issues.filter((i) => i.severity === "error").map(formatIssue),
    [],
  );
  f = evaluateScene(s, library, shaper);
  return f;
}

function warnings(f: Frame): string {
  return f.issues
    .filter((i) => i.severity === "warning")
    .map(formatIssue)
    .join("\n");
}

const river: SceneNode = {
  id: "river",
  use: "Line",
  props: { from: [-3, 0.05], to: [3, 0.05], color: "blue" },
};

function label(props: Record<string, unknown>): SceneNode {
  return { id: "town", use: "Text", props: { text: "Riverford", ...props } };
}

/** A drawing of closed shapes and no text, as a dog or a person is. */
const Figure = component({
  props: z.object({ at: z.tuple([z.number(), z.number()]) }),
  render: (p) =>
    group({ key: "figure" }, [
      circle(0.3, { key: "head", at: [p.at[0], p.at[1] + 0.6], fill: "gold" }),
      polygon(
        [
          [p.at[0] - 0.4, p.at[1] - 0.6],
          [p.at[0] + 0.4, p.at[1] - 0.6],
          [p.at[0] + 0.3, p.at[1] + 0.25],
          [p.at[0] - 0.3, p.at[1] + 0.25],
        ],
        { key: "body", fill: "orange", stroke: "orange-dark" },
      ),
    ]),
});

const library = new Map([...STANDARD_COMPONENTS, ["Figure", Figure]]);

void suite("halos", () => {
  void test("a halo rings each letter in the background's color, drawn before the text", () => {
    const f = run(scene([label({ halo: true })]));
    const halos = f.marks.filter((m) => m.halo === true);
    const glyphs = f.marks.filter((m) => m.glyph !== undefined);
    assert.equal(halos.length, glyphs.length);
    // Every halo before every letter, so none cuts into its neighbor.
    const lastHalo = f.marks.lastIndexOf(halos.at(-1)!);
    assert.ok(lastHalo < f.marks.indexOf(glyphs[0]!));
    for (const [i, h] of halos.entries()) {
      assert.equal(h.key, `${glyphs[i]!.key}~halo`);
      assert.equal(h.fill, null);
      assert.deepEqual(h.stroke?.slice(0, 3), [25 / 255, 25 / 255, 25 / 255]);
      assert.ok(Math.abs(h.width - 0.42 * 0.25) < 1e-9);
    }
    // A color of its own matches what the text sits on.
    const green = run(scene([label({ halo: "green-dark" })]));
    const stroke = green.marks.find((m) => m.halo === true)!.stroke!;
    assert.notDeepEqual(stroke.slice(0, 3), [25 / 255, 25 / 255, 25 / 255]);
    // No halo, no halo marks.
    assert.equal(
      run(scene([label({})])).marks.filter((m) => m.halo === true).length,
      0,
    );
    // A Dot's label and a Callouts node's labels take one too.
    const haloed = (f: Frame, node: string) =>
      f.marks.some((m) => m.node === node && m.halo === true);
    const dot: SceneNode = {
      id: "dot",
      use: "Dot",
      props: { label: "Riverford", halo: true },
    };
    const callouts: SceneNode = {
      id: "labels",
      use: "Callouts",
      props: { labels: [{ to: "dot", text: "a town" }], halo: true },
    };
    const both = run(scene([dot, callouts]));
    assert.ok(haloed(both, "dot") && haloed(both, "labels"));
  });

  void test("haloed text reads over a thin line beneath it, and the check accepts it", () => {
    const bare = warnings(run(scene([river, label({})])));
    assert.match(
      bare,
      /node "river": a line of it runs through the text "[^"]*" of "town", which clears it [\d.]+ (higher|lower|further left|further right); .*give the text a "halo"/,
    );
    assert.equal(warnings(run(scene([river, label({ halo: true })]))), "");
  });

  void test("a halo cannot paint out a line drawn over its text, or one wider than itself", () => {
    // Added after the text, the line draws over it.
    const over = warnings(run(scene([label({ halo: true }), river])));
    assert.match(
      over,
      /node "river": a line of it runs over the haloed text "Riverford" of "town", drawn after it, where the halo cannot paint it out; draw it beneath: give it a lower "z" than "town"/,
    );
    const wide = warnings(
      run(
        scene([
          { ...river, props: { ...river.props, width: 0.3 } },
          label({ halo: true }),
        ]),
      ),
    );
    assert.match(
      wide,
      /node "river": a line of it, 0\.3 wide, runs through the text "Riverford" of "town", wider than the 0\.11 its halo paints out; make the line thinner, or move one of them/,
    );
  });

  void test("haloed text may lie across the edge of a shape drawn beneath it, as a name across a border", () => {
    const land: SceneNode = {
      id: "land",
      use: "Shape",
      props: {
        points: [
          [-4, -2],
          [0.2, -2],
          [0.2, 2],
          [-4, 2],
        ],
        closed: true,
        fill: "#22301f",
        color: "green-dark",
        width: 0.03,
      },
    };
    // The label starts on the land and runs off it to the east.
    const bare = warnings(run(scene([land, label({})])));
    assert.match(
      bare,
      /node "town": its text "Riverford" lies across the edge of "land\.shape"/,
    );
    assert.match(
      bare,
      /node "land": a line of it runs through the text "[^"]*" of "town"/,
    );
    assert.equal(warnings(run(scene([land, label({ halo: true })]))), "");
  });

  void test("a halo arrives and leaves with its letter", () => {
    const f = run(scene([label({ halo: true })]));
    const marks = f.marks.filter((m) => m.node === "town");
    const order = entries(marks, 0.5, undefined);
    const glyphs = marks.filter((m) => m.glyph !== undefined);
    for (const g of glyphs) {
      const halo = marks.find((m) => m.key === `${g.key}~halo`)!;
      assert.deepEqual(order.get(halo), order.get(g));
    }
    // Written on, a letter and its halo are traced as far as each other.
    const first = glyphs[0]!;
    const entry = order.get(first)!;
    const halo = marks.find((m) => m.key === `${first.key}~halo`)!;
    const traced = (m: Mark) =>
      enterMark(m, entry.t, "write", entry.index, entry.count)?.path.length;
    assert.equal(traced(halo), traced(first));
  });
});

void suite("labeled dots", () => {
  /** Where each label of a Dots node is drawn, by its key. */
  function labelBoxes(f: Frame, node: string): Map<string, Box> {
    const out = new Map<string, Box>();
    for (const m of f.marks) {
      if (m.node !== node || m.glyph === undefined) {
        continue;
      }
      const key = m.key.split("/")[1]!;
      const b = markBox(m);
      const was = out.get(key);
      out.set(
        key,
        was === undefined
          ? b
          : {
              x0: Math.min(was.x0, b.x0),
              y0: Math.min(was.y0, b.y0),
              x1: Math.max(was.x1, b.x1),
              y1: Math.max(was.y1, b.y1),
            },
      );
    }
    return out;
  }

  void test("a label takes its dot's right, unless that crosses the figure's lines", () => {
    const road: SceneNode = {
      id: "road",
      use: "Line",
      props: { from: [-3, 0], to: [3, 0], color: "orange", width: 0.2 },
    };
    const open = run(
      scene([
        {
          id: "towns",
          use: "Dots",
          props: { dots: [{ at: [0, 1.5], label: "Fenton" }] },
        },
      ]),
    );
    const alone = labelBoxes(open, "towns").get("Fenton")!;
    assert.ok(alone.x0 > 0 && alone.y0 < 1.5 && alone.y1 > 1.5);
    // On the road, every side level with the dot crosses it; the label
    // goes above or below instead, off the line.
    const f = run(
      scene([
        road,
        {
          id: "towns",
          use: "Dots",
          props: { around: "road", dots: [{ at: [0, 0], label: "Fenton" }] },
        },
      ]),
    );
    const b = labelBoxes(f, "towns").get("Fenton")!;
    assert.ok(b.y0 > 0.1 || b.y1 < -0.1, JSON.stringify(b));
    assert.equal(warnings(f), "");
  });

  void test("labels keep clear of each other and of the other dots", () => {
    const f = run(
      scene([
        {
          id: "towns",
          use: "Dots",
          props: {
            dots: [
              { at: [0, 0], label: "Westbury" },
              { at: [1.1, 0], label: "Eastbury" },
              { at: [0.5, -0.3], label: "Middleton" },
            ],
          },
        },
      ]),
    );
    const boxes = [...labelBoxes(f, "towns").values()];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        assert.ok(!intersects(boxes[i]!, boxes[j]!));
      }
    }
    const dots = f.marks.filter((m) => m.key.endsWith("/dot")).map(markBox);
    for (const b of boxes) {
      for (const d of dots) {
        assert.ok(!intersects(b, d));
      }
    }
    assert.equal(warnings(f), "");
  });

  void test("a label stays inside the figure, and the frame", () => {
    const land: SceneNode = {
      id: "land",
      use: "Box",
      props: { width: 6, height: 4 },
    };
    // A town on the east coast: its name goes west, into the land.
    const f = run(
      scene([
        land,
        {
          id: "towns",
          use: "Dots",
          props: { around: "land", dots: [{ at: [2.8, 0], label: "Portsea" }] },
        },
      ]),
    );
    const b = labelBoxes(f, "towns").get("Portsea")!;
    assert.ok(b.x1 < 2.8, JSON.stringify(b));
    // At the frame's right edge with no figure, likewise.
    const edge = run(
      scene([
        {
          id: "towns",
          use: "Dots",
          props: { dots: [{ at: [7.4, 0], label: "Portsea" }] },
        },
      ]),
    );
    assert.ok(labelBoxes(edge, "towns").get("Portsea")!.x1 < 7.4);
  });

  void test("a side may be fixed, a dot named by a part, and keys are labels", () => {
    const f = run(
      scene([
        { id: "anchor", use: "Dot", props: { at: [1, 1], r: 0.05 } },
        {
          id: "towns",
          use: "Dots",
          props: {
            dots: [{ at: "anchor.dot", label: "St. Ives", side: "below-left" }],
          },
        },
      ]),
    );
    const b = labelBoxes(f, "towns").get("St Ives")!;
    assert.ok(b.x1 < 1 && b.y1 < 1, JSON.stringify(b));
    assert.ok(f.marks.some((m) => m.key === "towns/St Ives/dot"));
    // Labels are haloed unless told otherwise.
    assert.ok(f.marks.some((m) => m.node === "towns" && m.halo === true));
    const twice = evaluateScene(
      scene([
        {
          id: "towns",
          use: "Dots",
          props: {
            dots: [
              { at: [0, 0], label: "Ash" },
              { at: [1, 1], label: "Ash" },
            ],
          },
        },
      ]),
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.match(
      twice.issues.map(formatIssue).join("\n"),
      /node "towns": prop "dots\[1\]": two dots are keyed "Ash"; give one of them a "key" of its own/,
    );
  });
});

void suite("braces", () => {
  const eq: SceneNode = {
    id: "eq",
    use: "Math",
    props: { tex: "y = \\cssId{ws}{w_1 x_1 + w_2 x_2}", size: 0.6 },
  };

  void test("a brace spans its term below it, with its label beyond the tip", () => {
    const f = run(
      scene([
        eq,
        { id: "br", use: "Brace", props: { to: "eq.ws", label: "weights" } },
      ]),
    );
    const term = f.nodes.get("eq")!.parts.ws!;
    const brace = markBox(f.marks.find((m) => m.key === "br/brace")!);
    assert.ok(Math.abs(brace.x0 - term.x0) < 0.03);
    assert.ok(Math.abs(brace.x1 - term.x1) < 0.03);
    assert.ok(brace.y1 < term.y0 && brace.y1 > term.y0 - 0.2);
    const words = f.marks
      .filter((m) => m.node === "br" && m.glyph !== undefined)
      .map(markBox);
    assert.ok(words.every((w) => w.y1 < brace.y0));
    assert.equal(warnings(f), "");
  });

  void test("above, a brace's label in dollars is set as TeX", () => {
    const f = run(
      scene([
        eq,
        {
          id: "br",
          use: "Brace",
          props: { to: "eq.ws", label: "$w \\ge 0$", side: "above" },
        },
      ]),
    );
    const term = f.nodes.get("eq")!.parts.ws!;
    const brace = markBox(f.marks.find((m) => m.key === "br/brace")!);
    assert.ok(brace.y0 > term.y1);
    // TeX glyphs are keyed by code point: the ≥ sign is U+2265.
    assert.ok(f.marks.some((m) => m.node === "br" && m.glyph === "≥"));
  });

  void test("a brace needs a box to span", () => {
    const f = evaluateScene(
      scene([
        { id: "d", use: "Dot", props: { at: [0, 0] } },
        { id: "br", use: "Brace", props: { to: "d.dot" } },
      ]),
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /node "br": prop "to": "d\.dot" is a point, and a brace spans a box/,
    );
  });
});

void suite("hidden drawings", () => {
  const figure: SceneNode = { id: "dog", use: "Figure", props: { at: [0, 0] } };

  void test("a filled node drawn over a drawing hides it, and the check says so", () => {
    const box: SceneNode = {
      id: "step",
      use: "Box",
      props: { width: 2, height: 2.4 },
    };
    assert.match(
      warnings(run(scene([figure, box]), library)),
      /node "dog": its drawing is hidden under "step" \(its "box"\), drawn after it: 100% of its outline is covered; move them apart, or draw it later: add it after "step" or give it a higher "z"; if it is meant to, "overlap": "step" on the step that places it says so$/,
    );
    // Two boxes each over half of it hide it together.
    const half = (id: string, x: number): SceneNode => ({
      id,
      use: "Box",
      props: { width: 1.2, height: 2.4 },
      place: { center: [x, 0] },
    });
    assert.match(
      warnings(
        run(scene([figure, half("left", -0.5), half("right", 0.5)]), library),
      ),
      /node "dog": its drawing is hidden under "(left|right)" \(its "box"\) and "(left|right)", drawn after it: 100% of its outline is covered; move them apart, or draw it later: add it after them/,
    );
    // Drawn after the box, it shows.
    assert.doesNotMatch(
      warnings(run(scene([box, figure]), library)),
      /hidden under/,
    );
    // A corner over it is an overlap, not a drawing lost.
    const corner: SceneNode = {
      ...box,
      props: { width: 1, height: 1 },
      place: { center: [0.6, 1.1] },
    };
    assert.doesNotMatch(
      warnings(run(scene([figure, corner]), library)),
      /hidden under/,
    );
  });

  void test("a group's panel hides a drawing it does not hold, not the ones it does", () => {
    const note: SceneNode = { id: "note", use: "Text", props: { text: "hi" } };
    const panel: SceneNode = {
      id: "panel",
      use: "Group",
      props: { items: ["note"], title: "why" },
      place: { center: [0, 0] },
      z: 1,
    };
    assert.match(
      warnings(run(scene([figure, note, panel]), library)),
      /node "dog": its drawing is hidden under "panel"/,
    );
    const held: SceneNode = {
      ...panel,
      props: { items: ["dog"], title: "why" },
      z: 0,
    };
    assert.doesNotMatch(
      warnings(run(scene([figure, held]), library)),
      /hidden under/,
    );
  });

  void test("lines into filled nodes, and dots over dots, are not drawings hidden", () => {
    const a: SceneNode = {
      id: "a",
      use: "Dot",
      props: { at: [-1, 0], r: 0.4 },
    };
    const b: SceneNode = { id: "b", use: "Dot", props: { at: [1, 0], r: 0.4 } };
    // An edge drawn center to center, under the nodes it joins.
    const edge: SceneNode = {
      id: "edge",
      use: "Line",
      props: { from: [-1, 0], to: [1, 0] },
    };
    assert.doesNotMatch(
      warnings(run(scene([edge, a, b]), library)),
      /hidden under/,
    );
    // A dart landing on a dart.
    const d1: SceneNode = { id: "d1", use: "Dot", props: { at: [0, 2] } };
    const d2: SceneNode = { id: "d2", use: "Dot", props: { at: [0.02, 2] } };
    assert.doesNotMatch(
      warnings(run(scene([d1, d2]), library)),
      /hidden under/,
    );
  });

  void test("a focus lights a label with what it names, and leaves the others dim", () => {
    const nodes: SceneNode[] = [
      { id: "dog", use: "Figure", props: { at: [-3, 0] } },
      { id: "cat", use: "Figure", props: { at: [3, 0] } },
      {
        id: "names",
        use: "Callouts",
        props: {
          labels: [
            { to: "dog.head", text: "head" },
            { to: "dog.body", text: "body" },
            { to: "dog", text: "a dog", key: "whole" },
            { to: ["dog.head", "cat.head"], text: "two heads", key: "heads" },
            { to: [0, 2], text: "here", key: "here" },
          ],
        },
      },
      {
        id: "towns",
        use: "Dots",
        props: {
          dots: [
            { at: "cat.top", label: "north" },
            { at: "cat.bottom", label: "south" },
          ],
        },
      },
    ];
    const library = new Map([...STANDARD_COMPONENTS, ["Figure", Figure]]);
    const keys = ["head", "body", "whole", "heads", "here", "north", "south"];
    const lit = (...focus: string[]): string[] => {
      const f = run(scene(nodes, focus), library);
      return keys.filter((key) => {
        const marks = ["names", "towns"].flatMap((id) =>
          elementMarks(f.marks, id, key),
        );
        assert.ok(marks.length > 0, key);
        const dim = marks.map((m) => m.opacity < 0.5);
        assert.equal(new Set(dim).size, 1, `${key} is lit or dim as one`);
        return dim[0] === false;
      });
    };
    assert.deepEqual(lit("dog.head"), ["head", "heads"]);
    assert.deepEqual(lit("cat.head"), ["heads"]);
    // A label of the whole is lit only with the whole.
    assert.deepEqual(lit("dog"), ["head", "body", "whole", "heads"]);
    assert.deepEqual(lit("dog.head", "dog.body"), [
      "head",
      "body",
      "whole",
      "heads",
    ]);
    // A label named itself is lit alone, as before.
    assert.deepEqual(lit("names.body"), ["body"]);
    // A point lights its own dot, and the drawing round it its labels.
    assert.deepEqual(lit("cat.top"), ["heads", "north"]);
  });

  void test("a focus dims a fill and what lies under it alike, so the fill still hides it", () => {
    // A line drawn under two boxes, through their labels.
    const p: SceneNode = {
      id: "p",
      use: "Box",
      props: { label: "F" },
      place: { center: [-1.5, 0] },
    };
    const q: SceneNode = {
      id: "q",
      use: "Box",
      props: { label: "B" },
      place: { center: [1.5, 0] },
    };
    const edge: SceneNode = {
      id: "edge",
      use: "Line",
      props: { from: [-1.5, 0], to: [1.5, 0] },
    };
    const lone: SceneNode = { id: "lone", use: "Dot", props: { at: [0, 3] } };
    assert.equal(warnings(run(scene([edge, p, q, lone]), library)), "");
    assert.equal(
      warnings(run(scene([edge, p, q, lone], ["lone"]), library)),
      "",
    );
  });
});
