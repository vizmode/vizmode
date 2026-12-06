import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { ICON_NAMES, nearIcons } from "../src/icons.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

const icon = (props: Record<string, unknown>): SceneNode => ({
  id: "i",
  use: "Icon",
  props,
});

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, part: string): Mark[] {
  return f.marks.filter((m) => m.key.split("/").includes(part));
}

function boxOf(marks: readonly Mark[]): Box {
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

void suite("Icon", () => {
  void test("every icon draws inside its square, at any size", () => {
    for (const name of ICON_NAMES) {
      for (const size of [1, 0.5, 2]) {
        const f = run([icon({ name, size })]);
        assert.deepEqual(errors(f), [], name);
        assert.ok(f.marks.length > 0, name);
        const b = boxOf(f.marks);
        const h = size / 2;
        // Its geometry stays inside the square; only half a stroke may
        // reach past it.
        const slack = (2.3 / 24) * size;
        assert.ok(
          b.x0 >= -h - slack &&
            b.x1 <= h + slack &&
            b.y0 >= -h - slack &&
            b.y1 <= h + slack,
          `${name} at ${size}: ${JSON.stringify(b)}`,
        );
        assert.deepEqual(f.nodes.get("i")!.box, {
          x0: -h,
          y0: -h,
          x1: h,
          y1: h,
        });
      }
    }
  });

  void test("its strokes grow with its size", () => {
    const width = (size: number) =>
      marksOf(run([icon({ name: "bowl", size })]), "body")[0]!.width;
    assert.ok(Math.abs(width(2) - 2 * width(1)) < 1e-9);
  });

  void test("an unknown name lists the near ones, and every name", () => {
    const message = errors(run([icon({ name: "pann" })])).join("\n");
    assert.match(
      message,
      /node "i": prop "name": there is no icon "pann"; the nearest are "pan", /,
    );
    assert.match(message, /The icons are bowl, pan, pot, burner/);
    assert.equal(nearIcons("flame")[0], "fire");
    assert.ok(nearIcons("flam").includes("fire"));
    assert.equal(nearIcons("hart")[0], "heart");
  });

  void test("other words for a thing draw the same thing", () => {
    const keys = (name: string) =>
      run([icon({ name })]).marks.map((m) => m.key);
    assert.deepEqual(keys("mug"), keys("cup"));
    assert.deepEqual(keys("castle"), keys("fort"));
    assert.deepEqual(keys("cavalry"), keys("horse"));
  });

  void test("level fills a vessel to its height, keeping its outline over it", () => {
    const surface = (level: number) => {
      const f = run([icon({ name: "cup", level })]);
      return marksOf(f, "liquid");
    };
    assert.equal(surface(0).length, 0);
    const half = surface(0.5);
    const full = surface(1);
    assert.equal(half.length, 1);
    // The fill is clipped to the cup and its top rises with the level.
    assert.ok(half[0]!.clip !== undefined);
    assert.ok(markBox(full[0]!).y1 > markBox(half[0]!).y1 + 0.2);
    const f = run([icon({ name: "cup", level: 1 })]);
    const order = f.marks.map((m) => m.key);
    assert.ok(
      order.indexOf("i/liquidEdge") > order.indexOf("i/liquid/surface"),
    );
  });

  void test("level sizes a burner's flames and turns a timer's hand", () => {
    assert.equal(
      marksOf(run([icon({ name: "burner", level: 0 })]), "flameM").length,
      0,
    );
    const tall = (level: number) =>
      boxOf(marksOf(run([icon({ name: "burner", level })]), "flameM"));
    assert.ok(tall(1).y1 > tall(0.4).y1 + 0.1);
    const hand = (level: number) =>
      boxOf(marksOf(run([icon({ name: "timer", level })]), "hand"));
    // A quarter gone points right, half gone points down.
    assert.ok(hand(0.25).x1 > hand(0).x1 + 0.2);
    assert.ok(hand(0.5).y0 < hand(0.25).y0 - 0.2);
  });

  void test("level is a thermometer's reading, its column rising from the bulb", () => {
    const column = (level: number) =>
      boxOf(marksOf(run([icon({ name: "thermometer", level })]), "column"));
    const low = column(0);
    const high = column(1);
    // The column always starts in the bulb, and its top rises.
    assert.ok(Math.abs(low.y0 - high.y0) < 1e-9);
    assert.ok(high.y1 > low.y1 + 0.35);
    assert.ok(column(0.5).y1 > low.y1 && column(0.5).y1 < high.y1);
    // The bulb stays full however cold it is.
    assert.equal(
      marksOf(run([icon({ name: "thermometer", level: 0 })]), "bulb").length,
      1,
    );
  });

  void test("level is how much a factory smokes and a reactor steams", () => {
    for (const [name, part] of [
      ["factory", "smoke"],
      ["reactor", "steam"],
    ] as const) {
      assert.equal(marksOf(run([icon({ name, level: 0 })]), part).length, 0);
      const big = boxOf(marksOf(run([icon({ name })]), part));
      const small = boxOf(marksOf(run([icon({ name, level: 0.4 })]), part));
      assert.ok(big.x1 - big.x0 > small.x1 - small.x0 + 0.05, name);
    }
  });

  void test("the science icons answer to the words a story uses", () => {
    const keys = (name: string) =>
      run([icon({ name })]).marks.map((m) => m.key);
    for (const [word, name] of [
      ["temperature", "thermometer"],
      ["snow", "snowflake"],
      ["wheat", "grain"],
      ["cattle", "cow"],
      ["nuclear", "reactor"],
      ["forest", "tree"],
    ] as const) {
      assert.deepEqual(keys(word), keys(name), word);
    }
    assert.equal(nearIcons("thermometr")[0], "thermometer");
    assert.equal(nearIcons("snowflakes")[0], "snowflake");
  });

  void test("a label sits under it, and its box makes room", () => {
    const f = run([icon({ name: "glove", label: "gloves on" })]);
    const label = boxOf(marksOf(f, "label"));
    const box = f.nodes.get("i")!.box;
    assert.ok(label.y1 < -0.5);
    assert.ok(box.y0 <= label.y0 + 0.05);
    assert.ok(box.x0 <= label.x0 && box.x1 >= label.x1);
  });

  void test("follows the theme, as a Box does: its colors are not true colors", () => {
    const f = run([icon({ name: "heart" })]);
    assert.ok(f.marks.every((m) => m.trueColor !== true));
  });
});
