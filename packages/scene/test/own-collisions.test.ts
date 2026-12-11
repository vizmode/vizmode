/**
 * A node's own drawing against itself: lines, arrows and dashes through
 * its own words, a label on a tick, and a shape that has outgrown the
 * box of its own drawing it sits in. The checks between nodes always
 * saw these; within one node they saw only text over text. A
 * component's own layering, a label in its box or on its badge, an
 * arrow's label beside it, a grid under its numbers, stays quiet. Then
 * the shapes text is judged to sit in, the small checks, and the
 * legibility warning's words.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Rendered } from "../src/element.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { CameraDef, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  arrow,
  circle,
  group,
  labelAlong,
  line,
  polygon,
  rect,
  text,
} from "../src/std.ts";

const shaper = await testShaper();

/** A component that draws whatever a test hands it. */
function drawing(draw: () => Rendered) {
  return component({ props: z.object({}), render: () => draw() });
}

function run(
  nodes: SceneNode[],
  library = STANDARD_COMPONENTS,
  extra: { focus?: string[]; camera?: CameraDef } = {},
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes,
      params: {},
      camera: extra.camera ?? {},
      ...(extra.focus === undefined ? {} : { focus: extra.focus }),
    },
    library,
    shaper,
  );
}

function warningsOf(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

/** The warnings a drawing of one node, "p", gives. */
function drawn(draw: () => Rendered): string[] {
  return warningsOf(
    run(
      [{ id: "p", use: "P", props: {} }],
      new Map([...STANDARD_COMPONENTS, ["P", drawing(draw)]]),
    ),
  );
}

const word = (s: string, at: [number, number] = [0, 0], size = 0.4) =>
  text(s, { key: "t", size, align: "center", valign: "middle", at });

void suite("a node's own lines through its own words", () => {
  void test("a line, a dashed line and an arrow through its words are warned of, naming the part", () => {
    assert.deepEqual(
      drawn(() => [
        word("Hello world"),
        line([-2, -0.5], [2, 0.5], { key: "l" }),
      ]),
      [
        'node "p": its "l" runs through its own text "Hello world", which clears it 0.35 lower; move one of them apart in its drawing',
      ],
    );
    assert.deepEqual(
      drawn(() => [
        word("Hello world"),
        line([-2, 0.05], [2, 0.05], { key: "rule", dash: [0.1, 0.1] }),
      ]),
      [
        'node "p": its "rule" runs through its own text "Hello world", which clears it 0.07 lower; move one of them apart in its drawing',
      ],
    );
    assert.deepEqual(
      drawn(() => [
        word("Hello world"),
        arrow([-2, -0.6], [2, 0.6], { key: "a" }),
      ]),
      [
        'node "p": its "a.shaft" runs through its own text "Hello world", which clears it 0.4 lower; move one of them apart in its drawing',
      ],
    );
  });

  void test("a label set on a tick, and a Plot whose upright axis runs through the 0 under it", () => {
    assert.deepEqual(
      drawn(() => [
        line([-2, 0], [2, 0], { key: "axis" }),
        line([0, -0.1], [0, 0.1], { key: "tick" }),
        word("10", [0, 0], 0.36),
      ]),
      [
        'node "p": its "axis" runs through its own text "10", which clears it 0.12 higher; move one of them apart in its drawing',
      ],
    );
    // A Plot whose range runs below 0 draws its upright axis down
    // through the 0 under the other, as the Riemann story's did.
    const plot = (y: [number, number]) =>
      warningsOf(
        run([
          {
            id: "strip",
            use: "Plot",
            props: {
              x: [-1.5, 2.5],
              y,
              width: 5.2,
              height: 5,
              xTicks: [0, 1],
              yStep: 10,
              numbers: true,
            },
          },
        ]),
      );
    assert.deepEqual(plot([-3, 47]), [
      'node "strip": its "axes.yAxis.shaft" runs through its own text "0", which clears it 0.07 lower; change its props to set them apart: its text, a size, a range or a side',
    ]);
    assert.deepEqual(plot([0, 47]), []);
  });

  void test("its own layering is quiet: a label in its box, on its badge, beside its arrow or line, struck through", () => {
    assert.deepEqual(
      drawn(() => [
        rect(3, 1, { key: "box", fill: "#223", stroke: "gray" }),
        word("Inside"),
        circle(0.3, { key: "badge", at: [2.5, 0], fill: "red", stroke: null }),
        text("3", {
          key: "n",
          size: 0.3,
          align: "center",
          valign: "middle",
          at: [2.5, 0],
        }),
        arrow([-2, -1.5], [2, -1.5], { key: "v", label: "flow" }),
        line([-2, -2.5], [2, -2.2], { key: "w" }),
        labelAlong(line([-2, -2.5], [2, -2.2]), 0.5, "rising", {
          key: "wLabel",
        }),
        text("gone", { key: "s", size: 0.4, strike: true, at: [0, 1.5] }),
      ]),
      [],
    );
  });

  void test("a grid faint on its panel, and words faded back, may lie under its lines", () => {
    // A grid line the color of the panel it is drawn on, under a label.
    assert.deepEqual(
      drawn(() => [
        rect(6, 4, { key: "panel", fill: "#1e2227", stroke: null }),
        line([-3, 0], [3, 0], { key: "grid", stroke: "#2a3036", width: 0.02 }),
        word("row space"),
      ]),
      [],
    );
    // The same line drawn bright is in the way.
    assert.equal(
      drawn(() => [
        rect(6, 4, { key: "panel", fill: "#1e2227", stroke: null }),
        line([-3, 0], [3, 0], { key: "grid", stroke: "white", width: 0.02 }),
        word("row space"),
      ]).length,
      1,
    );
    // A column set back, faded to a fifth, under the line drawn across it.
    assert.deepEqual(
      drawn(() => [
        group({ key: "col", opacity: 0.2 }, [word("GFN 3")]),
        line([-2, -0.3], [2, 0.3], { key: "direct" }),
      ]),
      [],
    );
  });

  void test("a tag set on its own dot is warned of; a dot grazing a letter beside it is not", () => {
    assert.match(
      drawn(() => [
        circle(0.06, { key: "pt", at: [0.1, 0], fill: "gold", stroke: null }),
        text("peak", {
          key: "tag",
          size: 0.3,
          valign: "middle",
          at: [-0.05, 0],
        }),
      ]).join("\n"),
      /its "pt" lies under its own text "peak" \(\d of 4 letters\)/,
    );
    assert.deepEqual(
      drawn(() => [
        circle(0.06, { key: "pt", at: [0, 0], fill: "gold", stroke: null }),
        text("peak", {
          key: "tag",
          size: 0.3,
          valign: "middle",
          at: [0.02, 0],
        }),
      ]),
      [],
    );
  });

  void test("its words over its own filled heads, dots and bars are warned of; on its own badge they are not", () => {
    // Labels set on the filled arrowheads of its own message arrows, as
    // a sequence-style component drew "lag 0" over each head.
    const heads = drawn(() =>
      [0, 1].map((k) =>
        group({ key: `m${k}` }, [
          line([-2, -k], [0.9, -k], { key: "shaft", width: 0.04 }),
          // Keyed as standard arrows key theirs, a head beside a shaft.
          polygon(
            [
              [0.9, 0.2 - k],
              [1.7, -k],
              [0.9, -0.2 - k],
            ],
            { key: "head", fill: "gray", stroke: null },
          ),
          text(`lag ${k}`, {
            key: "lag",
            size: 0.3,
            align: "center",
            valign: "middle",
            at: [1.3, -k],
          }),
        ]),
      ),
    );
    assert.deepEqual(heads, [
      'node "p": its "m0.head" lies under its own text "lag 0" (3 of 4 letters), so the two run together; move one of them apart in its drawing',
      'node "p": its "m1.head" lies under its own text "lag 1" (3 of 4 letters), so the two run together; move one of them apart in its drawing',
    ]);
    // A bar drawn after a label, over its end.
    assert.match(
      drawn(() => [
        word("throughput", [0, 0], 0.4),
        rect(0.6, 0.5, {
          key: "bar",
          at: [0.9, 0],
          fill: "teal",
          stroke: null,
        }),
      ]).join("\n"),
      /its "bar" lies over its own text "throughput" \(\d of 10 letters\)/,
    );
    // On its own badge, a count is quiet; so is a label beside a head.
    assert.deepEqual(
      drawn(() => [
        circle(0.3, { key: "badge", fill: "red", stroke: null }),
        text("12", { key: "n", size: 0.3, align: "center", valign: "middle" }),
        arrow([-2, -1], [1, -1], { key: "a", width: 0.04 }),
        text("lag 0", {
          key: "lag",
          size: 0.3,
          valign: "middle",
          at: [1.25, -1],
        }),
      ]),
      [],
    );
  });

  void test("a box round a word of its own grazes the words beside it, as emphasis does", () => {
    assert.deepEqual(
      drawn(() => [
        text("let", { key: "a", size: 0.4, at: [-0.9, 0], valign: "middle" }),
        text("first", { key: "b", size: 0.4, at: [-0.2, 0], valign: "middle" }),
        text("=", { key: "c", size: 0.4, at: [0.75, 0], valign: "middle" }),
        rect(1.0, 0.5, {
          key: "cursor",
          at: [0.22, 0],
          fill: null,
          stroke: "yellow",
        }),
      ]),
      [],
    );
  });

  void test("standard components drawn as meant are quiet", () => {
    const f = run([
      {
        id: "seq",
        use: "Sequence",
        props: {
          lifelines: ["A", "B", "C", "D"],
          messages: [
            { key: "m1", from: "A", to: "B", label: "open" },
            { key: "m2", from: "B", to: "C", label: "call", kind: "call" },
            { key: "m3", from: "C", to: "B", label: "reply", kind: "reply" },
            { key: "m4", from: "B", to: "D", label: "write" },
            {
              note: "retry until every replica acknowledges",
              over: ["B", "D"],
            },
          ],
          groups: [{ kind: "loop", label: "every 5 s", from: "m2", to: "m4" }],
        },
        place: { at: "top", margin: 0.4 },
      },
    ]);
    assert.deepEqual(warningsOf(f), []);
    const alone = (node: SceneNode, more: SceneNode[] = []) =>
      warningsOf(run([node, ...more]));
    assert.deepEqual(
      alone({
        id: "tb",
        use: "Table",
        props: {
          columns: ["Rust", "C"],
          rows: [
            ["owner", "caller"],
            ["borrow", "pointer"],
          ],
        },
      }),
      [],
    );
    assert.deepEqual(
      alone({
        id: "tl",
        use: "Timeline",
        props: {
          events: [
            { date: 1900, label: "First" },
            { date: 1950, label: "Second" },
            { date: 2000, label: "Third" },
          ],
          current: 3,
        },
      }),
      [],
    );
    assert.deepEqual(
      alone(
        {
          id: "b",
          use: "Box",
          props: { label: "Body", width: 3, height: 1.5 },
        },
        [
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: "b", text: "the body", side: "right" }] },
          },
        ],
      ),
      [],
    );
  });
});

void suite(
  "a shape that outgrows the box of its own drawing it sits in",
  () => {
    void test("a chip wider than its panel is warned of, by how far past each side", () => {
      assert.deepEqual(
        drawn(() => [
          rect(2, 1, { key: "panel", fill: "#223", stroke: "gray" }),
          rect(2.4, 0.4, { key: "chip", fill: "teal", stroke: null }),
        ]),
        [
          'node "p": its "chip" runs 0.2 past the left and 0.2 past the right of its "panel", the box it sits in; make "chip" smaller, or "panel" larger, in its drawing',
        ],
      );
      // A bar past one end of its track.
      assert.match(
        drawn(() => [
          rect(4, 0.4, { key: "track", fill: "#223", stroke: null }),
          rect(3, 0.2, {
            key: "bar",
            at: [0.7, 0],
            fill: "teal",
            stroke: null,
          }),
        ]).join("\n"),
        /its "bar" runs 0\.2 past the right of its "track"/,
      );
    });

    void test("an overhang drawn on purpose is quiet: a lid on its can, a black key over two white ones, a badge on a corner", () => {
      assert.deepEqual(
        drawn(() => [
          rect(1, 1.2, { key: "can", fill: "purple", stroke: null }),
          rect(1.08, 0.1, {
            key: "lid",
            at: [0, 0.6],
            fill: "violet",
            stroke: null,
          }),
        ]),
        [],
      );
      assert.deepEqual(
        drawn(() => [
          rect(0.6, 2, {
            key: "c",
            at: [-0.3, 0],
            fill: "white",
            stroke: "gray",
          }),
          rect(0.6, 2, {
            key: "d",
            at: [0.3, 0],
            fill: "white",
            stroke: "gray",
          }),
          rect(0.36, 1.2, {
            key: "cSharp",
            at: [0.05, 0.4],
            fill: "black",
            stroke: null,
          }),
        ]),
        [],
      );
      assert.deepEqual(
        drawn(() => [
          rect(2, 1, { key: "card", fill: "#223", stroke: null }),
          circle(0.2, {
            key: "badge",
            at: [1, 0.5],
            fill: "red",
            stroke: null,
          }),
        ]),
        [],
      );
    });
  },
);

void suite("the shape text sits in", () => {
  void test("a shadow set off behind a card is not the card: text is judged by the card it is seen on", () => {
    const card = (label: string) =>
      drawn(() => [
        rect(3, 1, {
          key: "shadow",
          at: [0.12, -0.12],
          fill: "#000000",
          stroke: null,
        }),
        rect(3, 1, { key: "card", fill: "#334", stroke: null }),
        word(label, [0.1, 0], 0.4),
      ]);
    assert.deepEqual(card("fits"), []);
    assert.match(
      card("a label much too long for its card").join("\n"),
      /runs [\d.]+ past the edge of "p\.card", the shape it sits in/,
    );
  });

  void test("an outline, an arrowhead or a chip under a word's middle holds none of it", () => {
    // An outline round part of a word is no box the word sits in.
    assert.deepEqual(
      drawn(() => [
        word("cursor here"),
        rect(0.6, 0.6, {
          key: "cursor",
          fill: null,
          stroke: "yellow",
          at: [0, 0],
        }),
      ]).filter((w) => / past the edge of /.test(w)),
      [],
    );
    // An arrowhead drawn over the middle of a label.
    assert.deepEqual(
      drawn(() => [
        word("a label with an arrow"),
        arrow([-0.4, 0], [0.05, 0], { key: "a", width: 0.02 }),
      ]).filter((w) => / past the edge of /.test(w)),
      [],
    );
    // A chip drawn over a label, holding its middle but little of its
    // letters, is not the box it sits in; under it at rest, the words
    // have outgrown it, and passing under them, the check in motion
    // leaves it (core's validate).
    assert.deepEqual(
      drawn(() => [
        word("a long label passing under"),
        rect(0.5, 0.5, { key: "chip", fill: "teal", stroke: null }),
      ]).filter((w) => / past the edge of /.test(w)),
      [],
    );
    assert.match(
      drawn(() => [
        rect(0.5, 0.5, { key: "chip", fill: "teal", stroke: null }),
        word("a long label set on it"),
      ]).join("\n"),
      /its text "a long label set on it" runs [\d.]+ past the edge of "p\.chip", the shape it sits in/,
    );
    // A shape its drawing marks as holding no text.
    assert.deepEqual(
      drawn(() => [
        rect(1.2, 0.6, {
          key: "glow",
          fill: "#334",
          stroke: null,
          container: false,
        }),
        word("wider than the glow"),
      ]),
      [],
    );
  });

  void test("a word fading out where another fades in is a crossfade, not an overlap", () => {
    const at = (a: number, b: number) =>
      drawn(() => [
        group({ key: "old", opacity: a }, [
          text("before", {
            key: "t",
            size: 0.5,
            align: "center",
            valign: "middle",
          }),
        ]),
        group({ key: "new", opacity: b }, [
          text("after", {
            key: "t",
            size: 0.5,
            align: "center",
            valign: "middle",
          }),
        ]),
      ]);
    assert.deepEqual(at(0.4, 0.6), []);
    // Both drawn whole, they lie on each other.
    assert.equal(at(1, 1).length, 1);
    // Both showing more than a crossfade lets, the fix is named.
    assert.match(
      at(0.7, 0.7).join("\n"),
      /overlaps .*as between\(\) phases that share an end do$/,
    );
  });
});

void suite("the small checks", () => {
  void test("a dash too fine to read at the frame's size", () => {
    assert.deepEqual(
      drawn(() => [
        line([-2, 0], [2, 0], { key: "edge", dash: [0.02, 0.02], width: 0.03 }),
      ]),
      [
        'node "p": its "edge" is dashed [0.02,0.02], too fine to read at the size it is shown: its gaps close to 0 on screen, under its 0.03 width\'s round ends, so it reads as a solid line; give it a "dash" of at least [0.07,0.07]',
      ],
    );
    assert.deepEqual(
      drawn(() => [line([-2, 0], [2, 0], { key: "edge", dash: [0.12, 0.08] })]),
      [],
    );
  });

  void test("an arrow's label run into its head", () => {
    assert.deepEqual(
      drawn(() => {
        const v = arrow([-1, 0], [1, 0], { key: "v" });
        return [v, labelAlong(v, 0.97, "speed", { side: "left" })];
      }),
      [
        'node "p": its label "speed" touches its arrowhead, so the words and the point run together; set the label further back along the arrow (a smaller t), or make the arrow longer',
      ],
    );
    assert.deepEqual(
      drawn(() => {
        const v = arrow([-1, 0], [1, 0], { key: "v" });
        return [v, labelAlong(v, 0.4, "speed", { side: "left" })];
      }),
      [],
    );
  });

  void test("a focus on a part drawn at no size", () => {
    const P = drawing(() => [
      rect(1, 1, { key: "box", fill: "#334", stroke: null }),
      rect(0, 0.5, { key: "bar", fill: "teal", stroke: null, at: [0, 0] }),
    ]);
    const f = run(
      [{ id: "p", use: "P", props: {} }],
      new Map([...STANDARD_COMPONENTS, ["P", P]]),
      {
        focus: ["p.bar"],
      },
    );
    assert.deepEqual(warningsOf(f), [
      'node "p": the focus lights "p.bar", which is drawn at no size at this moment, so it lights nothing to see; light it once it has grown, or light what holds it',
    ]);
  });

  void test("a connector that leaves the group holding both its ends", () => {
    const f = run([
      { id: "a", use: "Box", props: { label: "A" } },
      { id: "b", use: "Box", props: { label: "B" } },
      { id: "c", use: "Box", props: { label: "C" } },
      { id: "g", use: "Group", props: { items: ["a", "b", "c"], pad: 0.2 } },
      {
        id: "ac",
        use: "Connector",
        props: { from: "a", to: "c", route: "above", around: ["b"] },
      },
    ]);
    assert.match(
      warningsOf(f).join("\n"),
      /node "ac": its line runs [\d.]+ outside "g" at its top, though "g" holds both its ends, so it reads as leaving the group; route it another way \("route"\), or give "g" more "pad"/,
    );
  });

  void test("connectors out of one point that run along each other", () => {
    // Out of one side of a node, connectors spread along it (#180); out
    // of one point of it, they share it, and can run on together.
    const f = run([
      {
        id: "hub",
        use: "Box",
        props: { label: "hub" },
        place: { center: [-4, 0] },
      },
      {
        id: "x",
        use: "Box",
        props: { label: "x" },
        place: { center: [3, 0.6] },
      },
      {
        id: "y",
        use: "Box",
        props: { label: "y" },
        place: { center: [3, -0.6] },
      },
      {
        id: "hx",
        use: "Connector",
        props: { from: "hub.right", to: "x", route: "elbow", label: "reads" },
      },
      {
        id: "hy",
        use: "Connector",
        props: { from: "hub.right", to: "y", route: "elbow", label: "writes" },
      },
    ]);
    assert.match(
      warningsOf(f).join("\n"),
      /node "hy": its line runs along the line of "hx" for [\d.]+, out of "hub.right" which both join, so the two read as one/,
    );
  });
});

void suite("legibility", () => {
  void test("names the text by its words and part, never rounds up to the floor, and gives the scale that passes", () => {
    const f = run([
      { id: "t", use: "Text", props: { text: "fine print", size: 0.199 } },
    ]);
    assert.deepEqual(warningsOf(f), [
      'node "t": its text "fine print" (t.text) is 0.19 tall on screen, under the legible minimum of 0.2; give it "size": 0.2, or zoom in',
    ]);
    const P = drawing(() => [word("small", [0, 0], 0.3)]);
    const g = run(
      [{ id: "p", use: "P", props: {}, place: { scale: 0.5 } }],
      new Map([...STANDARD_COMPONENTS, ["P", P]]),
    );
    assert.deepEqual(warningsOf(g), [
      'node "p": its text "small" (p.t) is 0.15 tall on screen, under the legible minimum of 0.2; it is drawn at scale 0.5, and a "scale" of 0.67 in its "place" would make it legible, or zoom in',
    ]);
  });

  void test("a Card fitted small is told to have more room, not a larger size its floor would not lift", () => {
    const f = run([
      {
        id: "c",
        use: "Card",
        props: {
          kicker: "Chapter 3",
          headline:
            "The pressure drops, and the water in the pan begins to boil at last",
          size: 0.36,
          width: 22,
        },
        place: { fit: true },
      },
    ]);
    assert.match(
      warningsOf(f).join("\n"),
      /^node "c": its text "Chapter 3" \(c\.kicker\) is 0\.1\d tall on screen, under the legible minimum of 0\.2; it is fitted to its room at scale 0\.\d+ and needs 1: give it more room, or less to hold, or zoom in$/m,
    );
  });

  void test("words hidden under a fill of their own node drawn after them collide with nothing", () => {
    const covered = (opacity: number) =>
      drawn(() => [
        word("a label under the lid"),
        line([-2, -0.4], [2, 0.4], { key: "wire" }),
        rect(5, 1, { key: "lid", fill: "#334", stroke: null, opacity }),
      ]);
    assert.deepEqual(covered(1), []);
    // A lid that shows the words through it hides nothing.
    assert.equal(covered(0.2).length, 1);
    // Another node's words set over the lid lie on nothing that shows.
    const lidded = (opacity: number) =>
      warningsOf(
        run(
          [
            { id: "p", use: "P", props: {} },
            { id: "note", use: "Text", props: { text: "open me" }, z: 1 },
          ],
          new Map([
            ...STANDARD_COMPONENTS,
            [
              "P",
              drawing(() => [
                word("a label under the lid"),
                rect(5, 1, { key: "lid", fill: "#334", stroke: null, opacity }),
              ]),
            ],
          ]),
        ),
      );
    assert.deepEqual(lidded(1), []);
    assert.match(lidded(0.2).join("\n"), /overlaps/);
  });

  void test("a Card's kicker keeps to the floor at the sizes that put it under", () => {
    for (const size of [0.36, 0.37, 0.38]) {
      const f = run([
        {
          id: "c",
          use: "Card",
          props: {
            kicker: "Chapter 3",
            headline: "The pressure drops",
            deck: "and the water boils",
            size,
          },
        },
      ]);
      assert.deepEqual(warningsOf(f), [], `size ${size}`);
    }
  });
});
