/**
 * A firefly, a cricket, a mantis, an aphid and a cockroach: what each
 * does when it is counted, at rest on whole numbers and in one box
 * throughout (notebooks/assets.md, "Five insects, and the one thing each
 * is asked about").
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  gapAt,
  glowAt,
  pressed,
  strikeAt,
  wingSongAt,
} from "../src/insect-parts.ts";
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

const FIREFLY = buildOf("common_eastern_firefly");
const CRICKET = buildOf("house_cricket");
const MANTIS = buildOf("european_mantis");
const APHID = buildOf("pea_aphid");
const COCKROACH = buildOf("american_cockroach");

function draw(
  build: Record<string, unknown>,
  props: Record<string, unknown> = {},
): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Insect", props: { ...build, ...props } }],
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

void suite("five insects", () => {
  void test("each does its one thing in one box, at rest on whole counts", () => {
    const all: [Record<string, unknown>, string, Record<string, unknown>][] = [
      [FIREFLY, "glow", {}],
      [FIREFLY, "glow", { mood: "flying" }],
      [FIREFLY, "glow", { close: "lantern" }],
      [CRICKET, "chirp", {}],
      [CRICKET, "chirp", { view: "above" }],
      [CRICKET, "chirp", { close: "file" }],
      [MANTIS, "strike", {}],
      [MANTIS, "strike", { view: "above" }],
      [APHID, "sap", { stem: true }],
      [COCKROACH, "squeeze", { gap: true }],
    ];
    for (const [build, prop, more] of all) {
      holds(build, count(prop, more));
      if (prop !== "squeeze") {
        const at = (n: number): string =>
          seen(draw(build, { ...more, [prop]: n }));
        assert.equal(at(1), at(0), `${prop} ${JSON.stringify(more)}`);
        assert.notEqual(at(0.4), at(0), `${prop} ${JSON.stringify(more)}`);
      }
    }
  });

  void test("a lantern lights quickly and fades slowly, under the end of the tail alone", () => {
    assert.equal(glowAt(0), 0);
    assert.equal(glowAt(3), 0);
    assert.equal(glowAt(0.5), 1);
    const above = Array.from({ length: 101 }, (_, i) => glowAt(i / 100));
    const up = above.filter((g, i) => i > 0 && g > above[i - 1]!).length;
    const down = above.filter((g, i) => i > 0 && g < above[i - 1]!).length;
    assert.ok(up < down, `${up} rising, ${down} fading`);
    const dark = draw(FIREFLY);
    const lit = draw(FIREFLY, { glow: 0.5 });
    assert.equal(of(dark, "light").length, 0);
    assert.ok(of(lit, "light").length > 0);
    const [tail, body] = [round(of(lit, "lantern")), round(of(lit, "abdomen"))];
    assert.ok(tail.x1 < (body.x0 + body.x1) / 2, "the tail's half");
  });

  void test("its light is one gradient that ends clear, with no edge to it", () => {
    for (const [more, kind] of [
      [{}, "radial"],
      [{ close: "lantern" }, "linear"],
    ] as const) {
      const f = draw(FIREFLY, { ...more, glow: 0.5 });
      const soft = of(f, "light").flatMap((m) => m.fillGradient ?? []);
      assert.deepEqual(
        soft.map((g) => g.kind),
        [kind],
      );
      assert.equal(soft[0]!.stops.at(-1)!.color[3], 0);
    }
  });

  void test("oxygen comes to the light cells before they light", () => {
    const at = (glow: number): Frame =>
      draw(FIREFLY, { close: "lantern", glow });
    const cells = (f: Frame) => round(of(f, "lightCells", "cell000"));
    const low = (f: Frame): number =>
      Math.min(...of(f, "oxygen").map((m) => exactMarkBox(m).y0));
    const color = (f: Frame) => of(f, "lightCells", "cell000")[0]!.fill;
    // Down among them, and they are dark still.
    assert.ok(low(at(0)) > cells(at(0)).y1);
    assert.ok(low(at(0.25)) < round(of(at(0), "lightCells")).y1);
    assert.deepEqual(color(at(0.25)), color(at(0)));
    assert.notDeepEqual(color(at(0.48)), color(at(0)));
  });

  void test("a cricket sings with its wings, which never part, and its legs are still", () => {
    const rest = draw(CRICKET);
    for (let i = 1; i < 20; i++) {
      const f = draw(CRICKET, { chirp: i / 20 });
      assert.deepEqual(
        of(f, "hindleg").map((m) => m.path),
        of(rest, "hindleg").map((m) => m.path),
      );
      // From above, the one still lies across the other at their roots.
      const top = draw(CRICKET, { chirp: i / 20, view: "above" });
      const [near, far] = [
        round(of(top, "forewing", "edge")),
        round(of(top, "forewingFar", "edge")),
      ];
      assert.ok(near.y1 > far.y0, `${i / 20}: the wings come apart`);
    }
    // The sound is made as they shut.
    for (let i = 1; i < 200; i++) {
      const [a, b] = [wingSongAt((i - 1) / 200), wingSongAt(i / 200)];
      if (a.sound > 0 && b.sound > 0 && b.raised === 1 && a.raised === 1) {
        assert.ok(b.parted <= a.parted + 1e-9, `${i / 200}`);
      }
    }
  });

  void test("the scraper is at the file's teeth through every stroke", () => {
    for (let i = 0; i <= 40; i++) {
      const f = draw(CRICKET, { close: "file", chirp: i / 40 });
      const [teeth, edge] = [
        round(of(f, "file", "teeth")),
        round(of(f, "scraper")),
      ];
      assert.ok(edge.y1 > teeth.y0, `${i / 40}: it doesn't reach them`);
      assert.ok(
        edge.x0 > teeth.x0 && edge.x1 < teeth.x1,
        `${i / 40}: past them`,
      );
    }
  });

  void test("a mantis's forelegs go out and shut in a moment, and it holds the prey between them", () => {
    const folded = round(of(draw(MANTIS), "foreleg")).x1;
    assert.ok(round(of(draw(MANTIS, { strike: 0.4 }), "foreleg")).x1 > folded);
    // Out and shut take a fifth of the count.
    assert.ok(!strikeAt(0.28).held && strikeAt(0.46).held);
    for (const strike of [0.46, 0.55, 0.68, 0.75]) {
      const f = draw(MANTIS, { strike });
      const [leg, prey] = [
        round([...of(f, "foreleg", "femur"), ...of(f, "foreleg", "tibia")]),
        round(of(f, "prey", "body")),
      ];
      const middle = [(prey.x0 + prey.x1) / 2, (prey.y0 + prey.y1) / 2];
      assert.ok(
        middle[0]! > leg.x0 &&
          middle[0]! < leg.x1 &&
          middle[1]! > leg.y0 &&
          middle[1]! < leg.y1,
        `${strike}: the prey is out of its grip`,
      );
    }
    // Its wings and its other legs are where they were.
    const at = (strike: number) =>
      of(draw(MANTIS, { strike }), "hindleg").map((m) => m.path);
    assert.deepEqual(at(0.4), at(0));
  });

  void test("an aphid's mouthparts reach the sap, and its honeydew leaves its tail and falls", () => {
    const f = draw(APHID, { stem: true });
    const [thread, tube] = [
      round(of(f, "stylets", "tube")),
      round(of(f, "phloem")),
    ];
    assert.ok(thread.y0 < tube.y1 && thread.y0 > tube.y0);
    const drop = (sap: number) =>
      round(of(draw(APHID, { stem: true, sap }), "honeydew", "drop"));
    const tall = (sap: number): number => drop(sap).y1 - drop(sap).y0;
    assert.ok(tall(0.7) > 2 * tall(0.3));
    assert.ok(drop(0.92).y1 < drop(0.7).y0);
    assert.equal(of(f, "honeydew").length, 0);
  });

  void test("a cockroach is under the roof as far as it has gone in, pressed to half its height", () => {
    // Pressed to just under half, all of it once all of it is in.
    const gap = gapAt(1, 2, 0.6, 1, -1);
    for (const x of [-0.8, 0, 0.8]) {
      const [, , z] = pressed(gap, 2)([x, 0, 0.6]);
      assert.ok(z < gap.roof && z > 0.4 * 0.6 && z < 0.5 * 0.6, `${x}: ${z}`);
    }
    const open = draw(COCKROACH, { gap: true });
    const shut = draw(COCKROACH, { gap: true, squeeze: 1 });
    // It goes in head first: the head is down before the tail is.
    const half = draw(COCKROACH, { gap: true, squeeze: 0.6 });
    const top = (f: Frame, part: string): number => round(of(f, part)).y1;
    assert.ok(top(half, "pronotum") < top(open, "pronotum") - 0.02);
    const tail = (f: Frame): number => round(of(f, "abdomen")).x0;
    assert.equal(tail(half), tail(open));
    // The roof's edge comes back along it, from before its head to past its tail.
    const edge = (f: Frame): number => round(of(f, "gap", "edge")).x0;
    assert.ok(edge(open) > round(of(open, "head")).x1);
    assert.ok(edge(shut) < round(of(shut, "forewing")).x0);
    // Its feet stay on the floor.
    const feet = (f: Frame): number => round(of(f, "midleg")).y0;
    assert.ok(Math.abs(feet(shut) - feet(open)) < 0.06);
  });

  void test("what an insect has no part to do is refused in words", () => {
    const refused: [Frame, string, RegExp][] = [
      [draw(CRICKET, { glow: 1 }), "glow", /name one that lights/],
      [draw(CRICKET, { strike: 1 }), "strike", /name one that strikes/],
      [draw(COCKROACH, { stem: true }), "stem", /does not drink so/],
      [draw(APHID, { sap: 1 }), "sap", /give "stem": true/],
      [draw(CRICKET, { gap: true }), "gap", /press itself flat/],
      [draw(COCKROACH, { squeeze: 1 }), "squeeze", /give "gap": true/],
      [draw(COCKROACH, { chirp: 1 }), "chirp", /does not sing/],
      [draw(CRICKET, { close: "lantern" }), "close", /has none/],
      [draw(FIREFLY, { close: "file" }), "close", /sings with its wings/],
      [
        draw(FIREFLY, { close: "lantern", stride: 1 }),
        "stride",
        /leave "stride" out/,
      ],
      [draw(APHID, { stem: true, stride: 1 }), "stride", /standing still/],
      [
        draw(COCKROACH, { gap: true, view: "above" }),
        "gap",
        /seen from the side/,
      ],
      [draw({}, { rest: "flat" }), "rest", /"wings": "tegmina"/],
    ];
    for (const [f, prop, words] of refused) {
      const [e = ""] = errors(f);
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });
});
