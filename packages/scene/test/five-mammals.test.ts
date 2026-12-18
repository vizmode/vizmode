/**
 * A hedgehog, a sloth, a mole, a beaver and a red deer: the one thing
 * each is asked about, in one box throughout (notebooks/assets.md, "Five
 * mammals, and the one thing each is asked about").
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import { antlersAt, winterAt } from "../src/quadruped-antlers.ts";
import { waterAt } from "../src/quadruped-beaver.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const buildOf = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: Record<string, unknown> }
  ).build;

const HEDGEHOG = buildOf("european_hedgehog");
const SLOTH = buildOf("brown_throated_sloth");
const MOLE = buildOf("european_mole");
const BEAVER = buildOf("north_american_beaver");
const DEER = buildOf("red_deer");
const COW = buildOf("cow");

function draw(
  build: Record<string, unknown>,
  props: Record<string, unknown> = {},
): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Quadruped", props: { ...build, ...props } }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

/** The marks under a part, by its key or by keys one inside another. */
const of = (f: Frame, ...keys: readonly string[]): Mark[] =>
  f.marks.filter((m) => {
    const at = m.key.split("/");
    return keys.every((k) => at.includes(k));
  });

const boxOf = (f: Frame) => f.nodes.get("n")!.box;
const anchor = (f: Frame, name: string) => f.nodes.get("n")!.anchors[name]!;

/** The box round some marks. */
function round(marks: readonly Mark[]) {
  const all = marks.map(exactMarkBox);
  assert.ok(all.length > 0);
  return {
    x0: Math.min(...all.map((b) => b.x0)),
    x1: Math.max(...all.map((b) => b.x1)),
    y0: Math.min(...all.map((b) => b.y0)),
    y1: Math.max(...all.map((b) => b.y1)),
  };
}

const seen = (f: Frame): string =>
  JSON.stringify(
    f.marks
      .filter((m) => m.opacity !== 0)
      .map((m) => [m.key, m.path, m.fill, m.opacity]),
  );

void suite("five mammals", () => {
  void test("each does its one thing in one box", () => {
    const all: [Record<string, unknown>, string, Record<string, unknown>][] = [
      [HEDGEHOG, "curl", {}],
      [SLOTH, "stride", {}],
      [MOLE, "dig", {}],
      [MOLE, "dig", { tunnel: true }],
      [BEAVER, "done", { work: "tree" }],
      [BEAVER, "done", { work: "dam" }],
      [DEER, "year", {}],
    ];
    for (const [build, prop, more] of all) {
      const at = boxOf(draw(build, { ...more, [prop]: 0 }));
      const e = 0.015 * Math.max(at.x1 - at.x0, at.y1 - at.y0);
      for (let i = 0; i <= 20; i++) {
        const f = draw(build, { ...more, [prop]: i / 20 });
        const what = `${prop} ${i / 20} ${JSON.stringify(more)}`;
        assert.deepEqual(errors(f), [], what);
        assert.deepEqual(boxOf(f), at, what);
        for (const m of f.marks) {
          const b = exactMarkBox(m);
          assert.ok(
            b.x0 >= at.x0 - e &&
              b.x1 <= at.x1 + e &&
              b.y0 >= at.y0 - e &&
              b.y1 <= at.y1 + e,
            `${what}: ${m.key} leaves the box, ${JSON.stringify([b, at])}`,
          );
        }
      }
    }
  });

  void test("strokes and years rest at whole counts", () => {
    const counted: [
      Record<string, unknown>,
      string,
      Record<string, unknown>,
    ][] = [
      [MOLE, "dig", { tunnel: true }],
      [DEER, "year", {}],
    ];
    for (const [build, prop, more] of counted) {
      const at = (n: number): string =>
        seen(draw(build, { ...more, [prop]: n }));
      assert.equal(at(1), at(0), prop);
      assert.equal(at(3), at(0), prop);
      assert.notEqual(at(0.6), at(0), prop);
    }
  });

  void test("a hedgehog rolls into a ball with nothing of it left outside", () => {
    const [flat, ball] = [draw(HEDGEHOG), draw(HEDGEHOG, { curl: 1 })];
    const b = round(of(ball, "spines", "coat"));
    const shape = (b.x1 - b.x0) / (b.y1 - b.y0);
    assert.ok(shape > 0.95 && shape < 1.05, `${shape}`);
    for (const part of ["head", "legFront", "legBack", "body", "ear"]) {
      assert.ok(of(flat, part).length > 0, part);
      assert.equal(of(ball, part).length, 0, part);
    }
    // Every spine raised stands out past the skin, all the way round.
    const tips = round(of(ball, "spines", "tips"));
    for (const past of [
      b.x0 - tips.x0,
      tips.x1 - b.x1,
      b.y0 - tips.y0,
      tips.y1 - b.y1,
    ]) {
      assert.ok(past > 0.05, `${past}`);
    }
    // The skin reaches down past its belly, not only over its back.
    const low = (curl: number): number =>
      round(of(draw(HEDGEHOG, { curl }), "spines", "coat")).y0;
    const down = [0, 0.3, 0.5, 0.7, 1].map(low);
    assert.ok(down.every((y, i) => i === 0 || y < down[i - 1]!));
    assert.ok(down[4]! < down[0]! - 0.15);
    const e = draw(HEDGEHOG, { curl: 1 }).nodes.get("n")!;
    assert.equal(e.anchors.nose, undefined);
  });

  void test("a sloth hangs with its back down, its head up and its claws over the branch", () => {
    const f = draw(SLOTH);
    const branch = round(of(f, "branch", "bark"));
    const body = round(of(f, "body"));
    assert.ok(body.y1 < branch.y0);
    const claws = round(of(f, "claws"));
    assert.ok(claws.y1 >= branch.y1 - 0.02 && claws.y0 < branch.y1);
    // Right way up: its mouth under its eye, and its eye under its crown.
    const [mouth, eye, head] = ["mouth", "eye", "head"].map((k) =>
      anchor(f, k),
    );
    assert.ok(mouth![1] < eye![1] && eye![1] < head![1]);
    // It walks along under it, always held by some of its feet.
    for (let i = 0; i < 20; i++) {
      const at = draw(SLOTH, { stride: 1 + i / 20 });
      assert.ok(round(of(at, "claws")).y1 >= branch.y0);
    }
    assert.ok(
      round(of(f, "legFront")).y1 - round(of(f, "legFront")).y0 >
        1.1 * (round(of(f, "legBack")).y1 - round(of(f, "legBack")).y0),
    );
  });

  void test("a mole's hands dig by turns, and its earth goes up the shaft", () => {
    const hand = (key: string, dig: number): number => {
      const b = round(of(draw(MOLE, { dig }), key, "spade"));
      return (b.x0 + b.x1) / 2;
    };
    // One pushes back while the other holds the ground, then the other.
    const gone = (key: string, dig: number): number =>
      hand(key, dig + 0.2) - hand(key, dig);
    assert.ok(gone("legFront", 0.2) < -0.1);
    assert.equal(gone("legFrontFar", 0.2), 0);
    assert.ok(gone("legFrontFar", 0.64) < -0.1);
    assert.equal(gone("legFront", 0.64), 0);
    assert.equal(of(draw(MOLE), "molehill").length, 0);
    const f = draw(MOLE, { tunnel: true });
    const [hill, grass] = [round(of(f, "molehill")), round(of(f, "grass"))];
    assert.ok(hill.y1 > grass.y1);
    const mole = round(of(f, "body"));
    const tunnel = round(of(f, "tunnel", "hollow"));
    assert.ok(mole.y0 >= tunnel.y0 - 0.05 && mole.y1 < tunnel.y1);
    // There is loose earth above the mole, in the shaft to the hill.
    assert.ok(round(of(f, "spoil")).y1 > mole.y1);
    for (const key of ["claws", "legFront", "legFrontFar"]) {
      assert.ok(of(f, key).length > 0, key);
    }
  });

  void test("a beaver gnaws a tree to a waist, and it falls away from it", () => {
    const at = (done: number): Frame => draw(BEAVER, { work: "tree", done });
    const waist = (done: number): number => {
      const b = round(of(at(done), "stump", "cut"));
      return b.y1 - b.y0;
    };
    assert.ok(waist(0.8) > 2 * waist(0));
    const tall = (done: number): number =>
      round(of(at(done), "fallen", "bole")).y1;
    assert.equal(tall(0.4), tall(0));
    assert.ok(tall(1) < 0.4 * (tall(0) - boxOf(at(0)).y0) + boxOf(at(0)).y0);
    const fallen = round(of(at(1), "fallen", "bole"));
    assert.ok(fallen.x1 > round(of(at(1), "stump")).x1 + 1);
    assert.ok(fallen.x1 > round(of(at(1), "body")).x1);
    // Its teeth are orange with iron, and seen as it bites.
    const teeth = [...Array(15).keys()].flatMap((i) =>
      of(at(0.05 * i), "incisors"),
    );
    assert.ok(teeth.length > 0);
    const [r, g, b] = teeth[0]!.fill!;
    assert.ok(r > g && g > b);
  });

  void test("a dam makes a pond deep enough to hide the lodge's ways in", () => {
    const levels = [0, 0.25, 0.5, 0.75, 1].map(waterAt);
    assert.deepEqual(
      [...levels].sort((a, b) => a - b),
      levels,
    );
    const f = draw(BEAVER, { work: "dam", done: 1 });
    const pond = round(of(f, "pond", "water"));
    const stream = round(of(f, "stream"));
    assert.ok(pond.y1 > stream.y1 + 0.5);
    const room = round(of(f, "chamber"));
    const ways = round(of(f, "entrances"));
    assert.ok(room.y0 > pond.y1, "its room is dry");
    assert.ok(ways.y0 < pond.y1 - 0.2, "its ways in are under water");
    const lodge = round(of(f, "lodge", "heap"));
    assert.ok(lodge.y1 > pond.y1);
    // It is small there, and its parts are the place's.
    assert.equal(f.nodes.get("n")!.anchors.nose, undefined);
  });

  void test("a stag's antlers are cast, grown in velvet and rubbed clean, in a year", () => {
    const months = Array.from({ length: 12 }, (_, i) => antlersAt(i / 12));
    // Clean from September to February.
    for (const m of [0, 1, 2, 3, 4, 5]) {
      assert.deepEqual([months[m]!.near, months[m]!.grown], [0, 1], `${m}`);
      assert.equal(months[m]!.velvet && months[m]!.rubbed < 1, false, `${m}`);
    }
    // Down by April, and grown again from May to July.
    assert.ok(months[7]!.grown < 0.15);
    assert.ok(months[8]!.grown < months[9]!.grown);
    assert.ok(months[9]!.grown < months[10]!.grown);
    for (const m of [8, 9, 10]) {
      assert.equal(months[m]!.velvet, true);
    }
    const on = (year: number, key: string): number =>
      of(draw(DEER, { year }), key).length;
    assert.ok(on(0, "antlers") > 0 && on(0, "velvet") === 0);
    assert.ok(on(0.59, "castAntlers") > 0 && on(0.57, "antlers") === 0);
    assert.ok(on(0.8, "velvet") > 0 && on(0.8, "castAntlers") === 0);
    assert.ok(on(0.94, "velvetStrips") > 0);
    // It keeps the stump they grow from, all year.
    for (const year of [0, 0.3, 0.58, 0.7, 0.9]) {
      assert.ok(on(year, "pedicle") > 0, `${year}`);
    }
    // Antlers are no horns, and the young have neither.
    assert.equal(on(0, "horns"), 0);
    assert.equal(of(draw(DEER, { age: "young" }), "antlers").length, 0);
    // Winter's coat by the new year, summer's by July.
    assert.ok(winterAt(4 / 12) > 0.95 && winterAt(10 / 12) < 0.05);
  });

  void test("what an animal has no part to do is refused in words", () => {
    const refused: [Frame, string, RegExp][] = [
      [draw(COW, { curl: 1 }), "curl", /european_hedgehog/],
      [draw(COW, { hang: true }), "hang", /brown_throated_sloth/],
      [draw(COW, { dig: 1 }), "dig", /european_mole/],
      [draw(COW, { tunnel: true }), "tunnel", /european_mole/],
      [draw(COW, { work: "dam" }), "work", /north_american_beaver/],
      [draw(BEAVER, { done: 1 }), "done", /"work": "tree" or "dam"/],
      [draw(COW, { year: 0.5 }), "year", /horns, which it keeps/],
      [draw(HEDGEHOG, { year: 0.5 }), "year", /red_deer/],
      [draw(HEDGEHOG, { curl: 1, pose: "sit" }), "pose", /"curl"/],
      [draw(BEAVER, { work: "tree", stride: 1 }), "stride", /"work"/],
      [draw({}, { horns: "antlers" }), "horns", /modeled/],
      [draw({}, { spines: true }), "spines", /modeled/],
    ];
    for (const [f, prop, words] of refused) {
      const [e = ""] = errors(f);
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });
});
