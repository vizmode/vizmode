/**
 * What the components guide's element reference says of the elements,
 * held to what they do: arc's angles and turn, path data's mirrored
 * sweep flag, default paint, shapes drawn about their middle, text's
 * default alignment and an empty text's missing key, arrow()'s bend and
 * lack of a gap, labelAlong's upright letters, and ctx.random and
 * ctx.measure as the guide calls them.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component, RenderContext } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { Element } from "../src/element.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import { parseSvgPath, pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  arc,
  arrow,
  fitText,
  labelAlong,
  line,
  rect,
  text,
  textWidth,
} from "../src/std.ts";

const shaper = await testShaper();

function draw(
  render: (ctx: RenderContext) => Element | Element[],
  more: SceneNode[] = [],
): Frame {
  const library = new Map<string, Component>([
    ...STANDARD_COMPONENTS,
    [
      "Drawing",
      component({ props: z.object({}), render: (_p, ctx) => render(ctx) }),
    ],
  ]);
  return evaluateScene(
    {
      name: "t",
      nodes: [{ id: "d", use: "Drawing" }, ...more],
      params: {},
      camera: {},
    },
    library,
    shaper,
  );
}

const near = (a: number, b: number, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) <= tol, `expected ${b}, got ${a}`);

void suite("the element reference", () => {
  void test("arc() turns counterclockwise from +x in degrees, and clockwise when a1 is the smaller", () => {
    const quarter = pathBounds(arc(1, 0, 90).d as Path);
    near(quarter.x0, 0);
    near(quarter.y0, 0);
    near(quarter.x1, 1);
    near(quarter.y1, 1);
    // Its start is a0's point either way round.
    const start = (d: Path) => d[0]!.pts.slice(0, 2).map(Math.round);
    assert.deepEqual(start(arc(1, 0, 90).d as Path), [1, 0]);
    assert.deepEqual(start(arc(1, 90, 0).d as Path), [0, 1]);
  });

  void test("path data's sweep flag turns counterclockwise as seen, a browser's mirror", () => {
    // From the right of the circle to its left: 1 goes over the top.
    const over = pathBounds(parseSvgPath("M 1 0 A 1 1 0 0 1 -1 0"));
    near(over.y1, 1);
    near(over.y0, 0);
    const under = pathBounds(parseSvgPath("M 1 0 A 1 1 0 0 0 -1 0"));
    near(under.y0, -1);
  });

  void test("a path is stroked in its color 0.04 wide and unfilled; text is filled and unstroked", () => {
    const f = draw(() => [
      rect(1, 1, { key: "box" }),
      text("hi", { key: "t" }),
      rect(1, 1, {
        key: "solid",
        at: [3, 0],
        fill: "currentColor",
        color: "teal",
        stroke: null,
      }),
    ]);
    const box = f.marks.find((m) => m.key === "d/box")!;
    assert.equal(box.fill, null);
    assert.notEqual(box.stroke, null);
    assert.equal(box.width, 0.04);
    const letter = f.marks.find((m) => m.key.startsWith("d/t/"))!;
    assert.notEqual(letter.fill, null);
    assert.equal(letter.stroke, null);
    const solid = f.marks.find((m) => m.key === "d/solid")!;
    assert.notEqual(solid.fill, null);
    assert.equal(solid.stroke, null);
  });

  void test("a rect's at is its middle", () => {
    const f = draw(() => rect(2, 1, { key: "r", at: [3, 0] }));
    const b = markBox(f.marks.find((m) => m.key === "d/r")!);
    near((b.x0 + b.x1) / 2, 3);
    near((b.y0 + b.y1) / 2, 0);
  });

  void test("text sits left and on its baseline unless told, and text('') has no key", () => {
    const f = draw(() => text("Hx", { key: "t", at: [1, 0] }));
    const ink = f.marks
      .filter((m) => m.key.startsWith("d/t/"))
      .map(markBox)
      .reduce((a, b) => ({
        x0: Math.min(a.x0, b.x0),
        y0: Math.min(a.y0, b.y0),
        x1: Math.max(a.x1, b.x1),
        y1: Math.max(a.y1, b.y1),
      }));
    assert.ok(ink.x0 >= 1 - 0.05 && ink.x0 < 1.1, `starts at x 1: ${ink.x0}`);
    near(ink.y0, 0, 0.02);
    const empty = draw(
      () => [text("", { key: "label" }), rect(1, 1, { key: "box" })],
      [
        {
          id: "c",
          use: "Callouts",
          props: { labels: [{ to: "d.label", text: "x" }] },
        },
      ],
    );
    assert.match(
      empty.issues.map(formatIssue).join("\n"),
      /"d" has no part, anchor or keyed element "label"/,
    );
    // At opacity 0 it is still there to name.
    const hidden = draw(
      () => [
        text("x", { key: "label", opacity: 0 }),
        rect(1, 1, { key: "box" }),
      ],
      [
        {
          id: "c",
          use: "Callouts",
          props: { labels: [{ to: "d.label", text: "x" }] },
        },
      ],
    );
    assert.deepEqual(
      hidden.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
  });

  void test("arrow() has no gap, and a positive bend bows left of travel", () => {
    const shaft = (a: ReturnType<typeof arrow>) =>
      pathBounds((a.children as readonly { d: Path }[])[0]!.d);
    const rightward = shaft(arrow([-1, 0], [1, 0], { bend: 0.3 }));
    assert.ok(rightward.y1 > 0.3 && rightward.y0 > -1e-9, "up");
    const leftward = shaft(arrow([1, 0], [-1, 0], { bend: 0.3 }));
    assert.ok(leftward.y0 < -0.3 && leftward.y1 < 1e-9, "down");
    // Its tail is at its start exactly.
    near(
      pathBounds(
        (arrow([-1, 0], [1, 0]).children as readonly { d: Path }[])[0]!.d,
      ).x0,
      -1,
    );
  });

  void test("labelAlong keeps its letters upright on a slanted line", () => {
    const along = labelAlong(line([0, 0], [2, 2], { key: "v" }), 0.5, "v");
    assert.equal(along.rotate, undefined);
    assert.equal(along.key, "vLabel");
  });

  void test("textWidth measures a text, and fitText shrinks one to a width on one line", () => {
    let wide = 0;
    let fitted = 0;
    let kept = 0;
    let floored = 0;
    draw((ctx) => {
      wide = textWidth(ctx, "a rather long name", { size: 0.42 });
      fitted = fitText(ctx, "a rather long name", wide / 2).size ?? 0;
      kept = fitText(ctx, "short", 5).size ?? 0;
      floored =
        fitText(ctx, "a rather long name", 0.1, { minSize: 0.25 }).size ?? 0;
      return [];
    });
    assert.ok(wide > 2, `${wide}`);
    near(fitted, 0.21, 1e-6);
    assert.equal(kept, 0.42);
    assert.equal(floored, 0.25);
  });

  void test("ctx.random and ctx.measure, as the guide calls them", () => {
    let drawn: number[] = [];
    let again: number[] = [];
    const f = draw((ctx) => {
      const r = ctx.random(7);
      drawn = [r(), r(), r()];
      const s = ctx.random(7);
      again = [s(), s(), s()];
      const label = text("a label", {
        key: "label",
        align: "center",
        valign: "middle",
      });
      const b = ctx.measure(label);
      return [
        rect(b.x1 - b.x0 + 0.5, b.y1 - b.y0 + 0.3, { key: "box", radius: 0.1 }),
        label,
      ];
    });
    assert.deepEqual(drawn, again);
    assert.ok(drawn.every((x) => x >= 0 && x < 1));
    assert.notEqual(drawn[0], drawn[1]);
    const box = markBox(f.marks.find((m) => m.key === "d/box")!);
    const label = f.marks
      .filter((m) => m.key.startsWith("d/label/"))
      .map(markBox);
    assert.ok(
      label.every((l) => l.x0 > box.x0 && l.x1 < box.x1),
      "the box holds its label",
    );
  });

  void test("ctx.measure gives one text's wrapped lines and their height, as the guide stacks rows with them", () => {
    const got: Partial<
      Record<"one" | "wrapped" | "group", ReturnType<RenderContext["measure"]>>
    > = {};
    const items = [
      "short",
      "a much longer row of words that has to wrap onto more than one line",
      "two",
    ];
    const f = draw((ctx) => {
      got.one = ctx.measure(text("one line"));
      got.wrapped = ctx.measure(text(items[1]!, { maxWidth: 3 }));
      got.group = ctx.measure([text("a"), text("b")]);
      // As the guide writes it.
      let y = 0;
      return items.map((s, i) => {
        const t = text(s, { key: "r" + i, maxWidth: 3, valign: "top" });
        const m = ctx.measure(t);
        const at: [number, number] = [0, y];
        y -= m.height! + 0.2;
        return { ...t, at };
      });
    });
    const { one, wrapped, group } = got;
    assert.ok(one !== undefined && wrapped !== undefined);
    assert.deepEqual(one.lines, ["one line"]);
    near(one.height!, one.y1 - one.y0);
    // Each line as written, a space between words, and none lost.
    const lines = wrapped.lines!;
    assert.ok(lines.length >= 3, JSON.stringify(lines));
    assert.equal(lines.join(" "), items[1]);
    near(wrapped.height!, wrapped.y1 - wrapped.y0);
    assert.ok(wrapped.height! > 2.5 * one.height!);
    // A list or group is measured as a box alone.
    assert.equal(group?.lines, undefined);
    // The stacked rows do not overlap: each starts below the last's end.
    const rows = [0, 1, 2].map((i) =>
      f.marks.filter((m) => m.key.startsWith(`d/r${i}/`)).map(markBox),
    );
    for (const i of [1, 2]) {
      const above = Math.min(...rows[i - 1]!.map((b) => b.y0));
      const top = Math.max(...rows[i]!.map((b) => b.y1));
      assert.ok(top < above, `row ${i} starts below row ${i - 1}`);
    }
  });

  void test("ctx.measure's lines keep a line break and wrap a right-to-left text in reading order", () => {
    let lines: readonly string[] | undefined;
    let arabic: readonly string[] | undefined;
    draw((ctx) => {
      lines = ctx.measure(text("first\nsecond line")).lines;
      arabic = ctx.measure(text("مرحبا بالعالم", { maxWidth: 0.5 })).lines;
      return [];
    });
    assert.deepEqual(lines, ["first", "second line"]);
    assert.deepEqual(arabic, ["مرحبا", "بالعالم"]);
  });
});
