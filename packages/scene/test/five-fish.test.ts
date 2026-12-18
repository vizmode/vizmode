/**
 * A porcupinefish, an anglerfish, a hammerhead, a manta ray and an
 * electric eel: the one thing each is asked about, in one box throughout
 * (notebooks/assets.md, "Five fish, and the one thing each is asked
 * about").
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { CELLS, pulseAt } from "../src/fish-electric.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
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

const PUFFER = buildOf("longspined_porcupinefish");
const ANGLER = buildOf("humpback_anglerfish");
const HAMMER = buildOf("scalloped_hammerhead");
const MANTA = buildOf("giant_oceanic_manta_ray");
const EEL = buildOf("electric_eel");

function draw(
  build: Record<string, unknown>,
  props: Record<string, unknown> = {},
): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Fish", props: { ...build, ...props } }],
    params: {},
    camera: {},
  };
  const f = evaluateScene(scene, STANDARD_COMPONENTS, shaper);
  return f;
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

/** What is seen: every mark but those not there yet. */
const seen = (f: Frame): string =>
  JSON.stringify(
    f.marks
      .filter((m) => m.opacity !== 0)
      .map((m) => [m.key, m.path, m.fill, m.opacity]),
  );

/** Every moment in one box, and every mark in it. */
function holds(
  build: Record<string, unknown>,
  states: readonly Record<string, unknown>[],
): void {
  const at = boxOf(draw(build, { ...states[0] }));
  const e = 0.012 * (at.x1 - at.x0);
  for (const state of states) {
    const f = draw(build, state);
    const what = JSON.stringify(state);
    assert.deepEqual(errors(f), [], what);
    assert.deepEqual(boxOf(f), at, what);
    for (const m of f.marks) {
      const b = exactMarkBox(m);
      assert.ok(
        b.x0 >= at.x0 - e &&
          b.x1 <= at.x1 + e &&
          b.y0 >= at.y0 - e &&
          b.y1 <= at.y1 + e,
        `${what}: ${m.key} leaves the box`,
      );
    }
  }
}

const count = (prop: string, more = {}): Record<string, unknown>[] =>
  Array.from({ length: 21 }, (_, i) => ({ ...more, [prop]: i / 20 }));

/** How tall a part is. */
const tall = (f: Frame, ...keys: string[]): number => {
  const b = round(of(f, ...keys));
  return b.y1 - b.y0;
};

void suite("five fish", () => {
  void test("each does its one thing in one box, at rest on whole counts", () => {
    const all: [Record<string, unknown>, string, Record<string, unknown>][] = [
      [PUFFER, "puff", {}],
      [PUFFER, "swim", { puff: 1 }],
      [ANGLER, "mouth", {}],
      [ANGLER, "gulp", {}],
      [ANGLER, "jig", {}],
      [HAMMER, "swim", {}],
      [HAMMER, "gulp", { view: "below" }],
      [HAMMER, "swim", { view: "side" }],
      [MANTA, "swim", {}],
      [MANTA, "mouth", { view: "below" }],
      [EEL, "swim", {}],
      [EEL, "shock", {}],
      [EEL, "shock", { section: true }],
      [EEL, "shock", { close: "organ" }],
    ];
    for (const [build, prop, more] of all) {
      // Every moment in the box it has with nothing given.
      holds(build, [{ ...more, [prop]: 0 }, ...count(prop, more)]);
      if (prop !== "puff" && prop !== "mouth") {
        const at = (n: number): string =>
          seen(draw(build, { ...more, [prop]: n }));
        assert.equal(at(1), at(0), prop);
        assert.equal(at(3), at(0), prop);
        assert.notEqual(at(0.35), at(0), prop);
      }
    }
    const box = (more = {}) => boxOf(draw(PUFFER, more));
    assert.deepEqual(box({ puff: 1 }), box());
  });

  void test("a porcupinefish swells to a ball, its tail and its snout as they were", () => {
    const [flat, full] = [draw(PUFFER), draw(PUFFER, { puff: 1 })];
    const deep = (f: Frame): number => tall(f, "body", "shape");
    // Two to three times as deep (Animal Diversity Web).
    const times = deep(full) / deep(flat);
    assert.ok(times > 2 && times < 3, `${times}`);
    const body = round(of(full, "body", "shape"));
    const round_ = deep(full) / (body.x1 - body.x0);
    assert.ok(round_ > 0.78 && round_ < 1.1, `${round_}`);
    assert.equal(round(of(full, "body")).x1, round(of(flat, "body")).x1);
    assert.deepEqual(
      of(full, "tailFin").map((m) => m.path),
      of(flat, "tailFin").map((m) => m.path),
    );
  });

  void test("its spines lie back along it, and stand out as it fills", () => {
    const out = (puff: number): number => {
      const f = draw(PUFFER, { puff });
      return round(of(f, "spines")).y1 - round(of(f, "body", "shape")).y1;
    };
    const at = [0, 0.25, 0.5, 0.75, 1].map(out);
    assert.ok(at[0]! < 0.06, `${at[0]}`);
    assert.ok(at[4]! > 0.12, `${at[4]}`);
    // The same ones, however far it has filled.
    const keys = (puff: number): string[] =>
      of(draw(PUFFER, { puff }), "spines").map((m) => m.key);
    const all = new Set(keys(0));
    assert.ok(keys(1).filter((k) => all.has(k)).length > 0.9 * all.size);
  });

  void test("an anglerfish's light is one gradient, in front of its mouth", () => {
    const f = draw(ANGLER);
    const halo = of(f, "lure", "halo");
    assert.equal(halo.length, 1);
    assert.equal(halo[0]!.fillGradient?.kind, "radial");
    assert.equal(halo[0]!.fillGradient.stops.at(-1)!.color[3], 0);
    assert.equal(of(draw(ANGLER, { glow: 0 }), "lure", "halo").length, 0);
    const [lure, mouth] = [
      f.nodes.get("n")!.anchors.lure!,
      round(of(f, "mouth")),
    ];
    assert.ok(lure[0] > mouth.x1 && lure[1] > mouth.y1);
  });

  void test("the whole lower jaw of an anglerfish turns down, and the body behind it is still", () => {
    const [shut, open] = [draw(ANGLER), draw(ANGLER, { mouth: 1 })];
    const tip = (f: Frame): number => round(of(f, "teeth", "lower0")).y0;
    assert.ok(tip(open) < tip(shut) - 0.3);
    assert.ok(round(of(open, "mouth", "jaw")).x1 > round(of(shut, "body")).x1);
    assert.deepEqual(
      of(open, "body", "shape").map((m) => m.path),
      of(shut, "body", "shape").map((m) => m.path),
    );
    // Long teeth, on both jaws.
    for (const jaw of ["upper0", "lower0"]) {
      assert.equal(of(open, "teeth", jaw).length, 1);
    }
  });

  void test("a hammerhead's eyes are in the ends of the hammer, and its pores under it", () => {
    for (const view of ["above", "below"]) {
      const f = draw(HAMMER, { view });
      const hammer = round(of(f, "hammer"));
      const wide = hammer.y1 - hammer.y0;
      const eyes = [round(of(f, "eye")), round(of(f, "eye2"))];
      assert.ok(Math.abs(eyes[0]!.y0 - eyes[1]!.y0) > 0.9 * wide);
      // 24 to 30 percent of its length is usual; it is no wider.
      const all = round(of(f, "body"));
      assert.ok(
        wide / (round(of(f, "body")).x1 - round(of(f, "tailFin")).x0) < 0.31,
      );
      assert.ok(hammer.x1 >= all.x1 - 1e-6);
    }
    assert.equal(of(draw(HAMMER), "ampullae").length, 0);
    assert.ok(of(draw(HAMMER, { view: "below" }), "ampullae").length > 40);
    assert.equal(of(draw(HAMMER, { view: "below" }), "dorsalFin").length, 0);
    assert.ok(of(draw(HAMMER, { view: "side" }), "hammer").length > 0);
  });

  void test("a manta's wings beat, the fins on its head open to feed, and it has no sting", () => {
    const span = (swim: number): number => {
      const f = draw(MANTA, { swim });
      const b = round(of(f, "body", "shape"));
      return b.y1 - b.y0;
    };
    // Up and down alike, and flat in between.
    assert.ok(span(0.25) < 0.8 * span(0));
    assert.ok(Math.abs(span(0.25) - span(0.75)) < 1e-9);
    assert.ok(Math.abs(span(0.5) - span(0)) < 1e-6);
    const still = round(of(draw(MANTA), "body", "shape"));
    // It is over twice as wide as its disc is long.
    assert.ok(still.y1 - still.y0 > 2 * (still.x1 - still.x0));
    const fin = (mouth: number): number =>
      tall(draw(MANTA, { view: "below", mouth }), "cephalicFin");
    assert.ok(fin(1) > 1.4 * fin(0));
    assert.equal(of(draw(MANTA), "sting").length, 0);
  });

  void test("an electric eel's shock follows its signal, and leaves by the head", () => {
    for (let i = 0; i <= 100; i++) {
      const { signal, fire } = pulseAt(i / 100);
      assert.ok(fire === 0 || signal === 1, `${i}`);
    }
    assert.equal(of(draw(EEL), "current").length, 0);
    const f = draw(EEL, { shock: 0.5 });
    const [eel, current] = [round(of(f, "body")), round(of(f, "current"))];
    assert.ok(current.y1 > eel.y1 && current.y0 < eel.y0);
    // The way it goes: a point of it moves from the head toward the tail.
    const point = (shock: number): number =>
      round(of(draw(EEL, { shock }), "current", "above2way1")).x0;
    assert.ok(point(0.6) < point(0.45));
  });

  void test("its organs fill most of it, its other organs the front fifth", () => {
    const f = draw(EEL, { section: true });
    const body = round(of(f, "body", "shape"));
    const long = body.x1 - body.x0;
    const front = round(of(f, "vitalOrgans", "shape"));
    assert.ok((body.x1 - front.x0) / long < 0.23);
    const [main, hunters, sachs] = [
      "electricOrgan",
      "huntersOrgan",
      "sachsOrgan",
    ].map((k) => round(of(f, k, "shape")));
    const share = (main!.x1 - sachs!.x0) / long;
    assert.ok(share > 0.7 && share < 0.82, `${share}`);
    assert.ok(main!.x1 < front.x0 && sachs!.x1 < main!.x0);
    // Hunter's organ is under the main one.
    const at = (b: { y0: number; y1: number }) => (b.y0 + b.y1) / 2;
    assert.ok(at(hunters!) < at(main!));
  });

  void test("its cells are alike at rest, and in step when they fire, the head's end up", () => {
    const line = (shock: number): Mark =>
      of(draw(EEL, { close: "organ", shock }), "voltage")[0]!;
    const high = (shock: number): number => {
      const b = exactMarkBox(line(shock));
      return b.y1 - b.y0;
    };
    assert.ok(high(0) < 0.05);
    assert.ok(high(0.5) > 0.5);
    const f = draw(EEL, { close: "organ", shock: 0.5 });
    assert.equal(of(f, "electrocyte").length, CELLS);
    // Sodium is outside on the nerve's side, and in once it fires.
    const sodium = (shock: number): number =>
      round(of(draw(EEL, { close: "organ", shock }), "sodium", "na0x0")).x0;
    const cell = round(of(f, "electrocyte", "cell0"));
    assert.ok(sodium(0) < cell.x0 && sodium(0.5) > cell.x0);
    const nerve = round(of(f, "nerve", "end0x0"));
    assert.ok(nerve.x0 < cell.x0);
  });

  void test("what a fish has no part to do is refused in words", () => {
    const refused: [Frame, string, RegExp][] = [
      [draw(ANGLER, { puff: 1 }), "puff", /doesn't swell/],
      [draw(PUFFER, { jig: 1 }), "jig", /this fish has none/],
      [draw(PUFFER, { glow: 1 }), "glow", /this fish has none/],
      [draw(MANTA, { shock: 1 }), "shock", /electric_eel/],
      [draw(MANTA, { close: "organ" }), "close", /electric_eel/],
      [draw(EEL, { close: "organ", section: true }), "section", /give one of/],
      [draw(HAMMER, { section: true }), "section", /isn't drawn/],
      [draw({}, { hammer: true }), "hammer", /a shark's head/],
      [draw({}, { winged: true }), "winged", /"body": "disc"/],
      [draw({}, { view: "above" }), "view", /hammerhead/],
      [draw({}, { markings: "shoulders" }), "markings", /manta/],
      [draw(HAMMER, { lure: true }), "lure", /"globe"/],
    ];
    for (const [f, prop, words] of refused) {
      const [e = ""] = errors(f);
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });
});
