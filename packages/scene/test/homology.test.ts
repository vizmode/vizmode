/**
 * Homologous structures (homology.ts): each bone is one color in every
 * limb that has it and none other's, each limb has the bones its source
 * counts, the four are drawn to one length, the numbers stand clear, and
 * a fly's wing has no bones.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  marksOf,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import { distanceTo } from "../src/cell-geom.ts";
import type { Vec } from "../src/geometry.ts";
import * as H from "../src/homology.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";

const USE = "Homology";
const STATES = counts(H.LAST, 4);
const KEYS = ["arm", "foreleg", "flipper", "wing"] as const;
const of = (
  props: Record<string, unknown>,
  ...within: readonly string[]
): Mark[] =>
  draw(USE, props).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const ptsOf = (ms: readonly Mark[]): Vec[] => ms.flatMap(outlines).flat();
const most = (ns: readonly number[]): number =>
  ns.reduce((a, b) => Math.max(a, b), -Infinity);
const least = (ns: readonly number[]): number => -most(ns.map((n) => -n));
const xs = (pts: readonly Vec[]): number[] => pts.map((p) => p[0]);
const ys = (pts: readonly Vec[]): number[] => pts.map((p) => p[1]);
const said = (props: Record<string, unknown>): Map<string, string> =>
  words(H.drawHomology(H.homologyBuild(props)));
/** The bones of one kind drawn in a limb, each an outline. */
const bonesOf = (
  props: Record<string, unknown>,
  limb: string,
  kind: string,
): Vec[][] => of(props, limb, kind, "bone").flatMap(outlines);
const fillsOf = (ms: readonly Mark[]): string[] => [
  ...new Set(
    ms.filter((m) => m.fill !== null).map((m) => JSON.stringify(m.fill)),
  ),
];

void suite("homologous structures", () => {
  void test("both pictures draw at every count, all of it in its bounds and readable", () => {
    for (const compare of H.COMPARED) {
      for (const course of STATES) {
        assert.deepEqual(
          issues(draw(USE, { compare, course })).filter(
            (i) => !i.includes("both anchors and keyed"),
          ),
          [],
          `${compare} ${course}`,
        );
      }
    }
  });

  void test("every label ends on what it names, at every count and each eighth between", () => {
    for (const compare of H.COMPARED) {
      assert.deepEqual(
        counts(H.LAST, 8).flatMap((course) =>
          labelsAstray(USE, course, { compare }),
        ),
        [],
      );
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    // The fly is in the other picture, which its reader is sent to.
    const fly = /(otherWing|veins): is drawn at "compare": "wings"/;
    assert.deepEqual(
      refusalsAstray(USE, H.LAST).filter((s) => !fly.test(s)),
      [],
    );
    for (const part of ["otherWing", "veins"]) {
      assert.ok(of({ compare: "wings" }, part).length > 0);
    }
    const absent = H.Homology.absent!(
      H.Homology.props.parse({ compare: "wings", course: H.LAST }),
      {} as never,
    );
    assert.deepEqual(Object.keys(absent).sort(), [
      "arm",
      "flipper",
      "foreleg",
      "gristle",
    ]);
    for (const why of Object.values(absent)) {
      assert.match(why, /"compare": "limbs"/);
    }
  });

  void test("each limb has the bones its source counts, each drawn apart", () => {
    const fingers = { arm: 14, foreleg: 14, flipper: 18, wing: 10 };
    const palm = { arm: 5, foreleg: 5, flipper: 4, wing: 5 };
    for (const key of KEYS) {
      const p = { course: 1 };
      for (const kind of ["radius", "ulna"]) {
        assert.equal(bonesOf(p, key, kind).length, 1, `${key} ${kind}`);
      }
      assert.ok(bonesOf(p, key, "humerus").length > 0);
      assert.ok(bonesOf(p, key, "wrist").length >= 3);
      assert.equal(bonesOf(p, key, "palm").length, palm[key], key);
      assert.equal(bonesOf(p, key, "fingers").length, fingers[key], key);
    }
  });

  void test("no two bones of one kind touch, and bones that meet differ in tone before they are lit", () => {
    const p = { course: 1 };
    const apart = (a: readonly Vec[], b: readonly Vec[]): number =>
      least([
        ...a.map((q) => distanceTo(b, q)),
        ...b.map((q) => distanceTo(a, q)),
      ]);
    for (const key of KEYS) {
      const bones = H.KINDS.flatMap((kind) =>
        bonesOf(p, key, kind).map((o) => ({
          kind,
          o,
          tone: fillsOf(of(p, key, kind, "bone"))[0]!,
        })),
      );
      for (const [i, a] of bones.entries()) {
        for (const b of bones.slice(i + 1)) {
          // The humerus is one bone in two shapes, its shaft and its head.
          if (
            a.tone === b.tone &&
            (a.kind !== "humerus" || b.kind !== "humerus")
          ) {
            const gap = apart(a.o, b.o);
            assert.ok(gap > 0.009, `${key} ${a.kind} ${b.kind} ${gap}`);
          }
        }
      }
    }
  });

  void test("a whale's four fingers have 3, 8, 7 and 4 bones with the palm's, and it has no thumb", () => {
    const whale = H.LIMBS.find((l) => l.key === "flipper")!;
    assert.deepEqual(
      [1, 2, 3, 4, 5].map(
        (d) => whale.bones.filter((b) => b.digit === d).length,
      ),
      [0, 3, 8, 7, 4],
    );
    const p = { course: H.LAST };
    assert.equal(of(p, "flipper", "thumb").length, 0);
    for (const key of ["arm", "foreleg", "wing"]) {
      assert.ok(of(p, key, "thumb").length > 0, key);
    }
    assert.ok(of(p, "flipper", "gristle").length > 0);
    const numbers = [...said(p).keys()].filter((k) => /^flipper\d$/.test(k));
    assert.deepEqual(numbers.sort(), [
      "flipper2",
      "flipper3",
      "flipper4",
      "flipper5",
    ]);
  });

  void test("the bat's ulna ends on its radius", () => {
    const [ulna] = bonesOf({ course: 1 }, "wing", "ulna");
    const [radius] = bonesOf({ course: 1 }, "wing", "radius");
    const tip = ulna!.reduce((a, b) => (b[1] < a[1] ? b : a));
    assert.ok(least(ys(radius!)) < tip[1] - 0.5);
    assert.ok(
      radius!.some(([x, y]) => Math.hypot(x - tip[0], y - tip[1]) < 0.03),
    );
  });

  void test("each bone has one color in all four, its own in the key, and no two bones the same", () => {
    const p = { course: H.LAST };
    const hues = H.KINDS.map((kind) => {
      const own = fillsOf(of(p, kind, "bone"));
      assert.equal(own.length, 1, kind);
      assert.deepEqual(fillsOf(of(p, `${kind}Key`, "swatch")), own, kind);
      for (const key of KEYS) {
        assert.ok(of(p, key, kind, "bone").length > 0, `${key} ${kind}`);
      }
      return own[0]!;
    });
    assert.equal(new Set(hues).size, H.KINDS.length);
  });

  void test("each bone is lit at its own count with its name, and stays lit", () => {
    for (const kind of H.KINDS) {
      const bare = fillsOf(of({ course: 1 }, kind, "bone"));
      const lit = fillsOf(of({ course: H.LAST }, kind, "bone"));
      for (const course of counts(H.LAST).slice(1)) {
        const on = course >= H.LIT[kind];
        assert.deepEqual(
          fillsOf(of({ course }, kind, "bone")),
          on ? lit : bare,
        );
        assert.equal(of({ course }, `${kind}Key`).length > 0, on);
      }
    }
    const names = Object.values(H.CALLED);
    for (const plain of ["upper arm", "forearm", "wrist", "palm", "fingers"]) {
      assert.ok(names.some((n) => n.startsWith(plain)));
    }
    assert.equal(of({ course: 0 }, "bones").length, 0);
  });

  void test("all four are drawn to one length, their true ones written", () => {
    const p = { course: H.LAST };
    const long = KEYS.map((key) => {
      const y = ys(ptsOf(of(p, key, "bones")));
      return most(y) - least(y);
    });
    for (const n of long) {
      assert.ok(Math.abs(n - long[0]!) < 0.35, long.join(" "));
    }
    const w = said(p);
    assert.deepEqual(
      KEYS.map((key) => w.get(`${key}Size`)),
      [
        "holding, about 75 cm",
        "walking, about 27 cm",
        "steering, about 3.7 m",
        "flying, about 12 cm",
      ],
    );
  });

  void test("no bone sticks out of its limb, but a cat's claws", () => {
    for (const key of KEYS) {
      const skin = of({ course: 1 }, key, "flesh").flatMap(outlines);
      const bones = of({ course: 1 }, key, "bones").filter(
        (m) => !(key === "foreleg" && m.key.includes("fingers")),
      );
      for (const [x, y] of ptsOf(bones)) {
        const near = [-0.035, 0, 0.035].flatMap((a) =>
          [-0.035, 0, 0.035].map((b): Vec => [x + a, y + b]),
        );
        assert.ok(
          near.some((q) => skin.some((o) => insidePolygon(o, q))),
          `${key} at ${x} ${y}`,
        );
      }
    }
  });

  void test("no number meets a bone, a line or another number", () => {
    for (const compare of H.COMPARED) {
      const p = { compare, course: H.LAST };
      const f = draw(USE, p);
      const boxes = [
        ...Map.groupBy(marksOf(f, "numbers"), (m) =>
          m.key.split("/").find((k) => /^[a-z]+\d$/.test(k)),
        ).entries(),
      ].map(([key, ms]) => {
        const pts = ptsOf(ms);
        return {
          key,
          x0: least(xs(pts)),
          x1: most(xs(pts)),
          y0: least(ys(pts)),
          y1: most(ys(pts)),
        };
      });
      assert.equal(boxes.length, compare === "limbs" ? 19 : 5);
      const solid = [
        ...ptsOf(marksOf(f, "bones")),
        ...ptsOf(of(p, "ancestor", "lines")),
        ...ptsOf(marksOf(f, "from")),
      ];
      for (const b of boxes) {
        assert.ok(
          solid.every(
            ([x, y]) =>
              x < b.x0 - 0.03 ||
              x > b.x1 + 0.03 ||
              y < b.y0 - 0.03 ||
              y > b.y1 + 0.03,
          ),
          `${compare} ${b.key}`,
        );
        // Clear of the bracket by a third of its own height.
        assert.ok(
          b.y0 > most(ys(ptsOf(of(p, "ancestor", "lines")))) + 0.05,
          `${compare} ${b.key} on the line below`,
        );
        for (const c of boxes) {
          assert.ok(
            c === b ||
              c.x0 > b.x1 + 0.03 ||
              c.x1 < b.x0 - 0.03 ||
              c.y0 > b.y1 + 0.03 ||
              c.y1 < b.y0 - 0.03,
            `${compare} ${b.key} on ${c.key}`,
          );
        }
      }
    }
  });

  void test("what is written over the limbs doesn't run together", () => {
    for (const course of counts(H.LAST)) {
      const f = draw(USE, { course });
      for (const row of ["Name", "Size"]) {
        const title = xs(
          ptsOf([...marksOf(f, "title"), ...marksOf(f, "titleToo")]),
        );
        const spans = [
          [least(title), most(title)] as const,
          ...KEYS.map((k) => {
            const x = xs(ptsOf(marksOf(f, `${k}${row}`)));
            return [least(x), most(x)] as const;
          }),
        ];
        for (const [i, s] of spans.entries()) {
          assert.ok(
            i === 0 || s[0] > spans[i - 1]![1] + 0.12,
            `${row} ${i} at ${course}`,
          );
        }
      }
    }
  });

  void test("the four meet in one ancestor; a bat's wing and a fly's in none", () => {
    for (const compare of H.COMPARED) {
      assert.equal(of({ compare, course: H.LAST - 1 }, "ancestor").length, 0);
    }
    const joined = ptsOf(of({ course: H.LAST }, "ancestor", "lines"));
    assert.ok(most(xs(joined)) - least(xs(joined)) > 6);
    const apart = of(
      { compare: "wings", course: H.LAST },
      "ancestor",
      "lines",
    ).flatMap(outlines);
    assert.equal(apart.length, 2);
    for (const o of apart) {
      assert.ok(most(xs(o)) - least(xs(o)) < 0.05);
    }
  });

  void test("beside the bat's wing, the fly's has veins and no bones, and says so", () => {
    for (const course of counts(H.LAST)) {
      const p = { compare: "wings", course };
      assert.equal(of(p, "otherWing", "bone").length, 0);
      assert.ok(of(p, "otherWing", "veins").length > 0);
      assert.equal(of(p, "wing", "bone").length > 0, course > 0);
      const w = said(p);
      assert.equal(w.get("wingInside"), course > 0 ? "bones" : undefined);
      assert.equal(
        w.get("otherWingInside"),
        course > 0 ? "no bones" : undefined,
      );
    }
  });
});
