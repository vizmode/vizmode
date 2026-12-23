/**
 * How Dolly the sheep was cloned (cloning.ts): the three ewes the
 * library's sheep, each step drawn from its count, where her DNA came
 * from, and the paper's count of eggs joined, embryos and lambs.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { suite, test } from "node:test";
import { counts, draw, issues, labelsAstray, refusalsAstray } from "./drawn.ts";
import { parseColor } from "../src/color.ts";
import { markBox } from "../src/mark.ts";
import type { Mark } from "../src/mark.ts";
import {
  BLACKFACE_EWE,
  CLONING_BOUNDS,
  DOLLY,
  EMBRYOS,
  FINN_DORSET,
  GREW,
  JOINED,
  LAST,
  SHEEP,
} from "../src/cloning.ts";

const spec = (name: string): unknown =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: unknown }
  ).build;

const within = (f: ReturnType<typeof draw>, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));
const opacityOf = (f: ReturnType<typeof draw>, key: string): number => {
  const m = f.marks.find((k) => k.key.endsWith(`/${key}`));
  assert.ok(m !== undefined, key);
  return m.opacity ?? 1;
};

void suite(
  "how Dolly the sheep was cloned: three ewes, an udder cell joined to an egg with no nucleus, and one lamb of 277 tries",
  () => {
    void test("the ewes are the library's sheep: the Blackfaces differ only in a ewe's horns, and the Finn Dorset in its white face, ears and legs and no horns", () => {
      assert.deepEqual(SHEEP, spec("sheep"));
      const differ = (build: Record<string, unknown>): string[] =>
        Object.keys(build)
          .filter(
            (k) =>
              JSON.stringify(build[k]) !==
              JSON.stringify(SHEEP[k as keyof typeof SHEEP]),
          )
          .sort();
      assert.deepEqual(differ(BLACKFACE_EWE), ["horns"]);
      // Horned, as every Blackface is, but not the ram's full curl.
      assert.notEqual(BLACKFACE_EWE.horns, "none");
      assert.notEqual(BLACKFACE_EWE.horns, SHEEP.horns);
      assert.deepEqual(differ(FINN_DORSET), [
        "earColor",
        "faceColor",
        "horns",
        "legColor",
      ]);
      assert.equal(FINN_DORSET.horns, "none");
      assert.equal(FINN_DORSET.faceColor, FINN_DORSET.legColor);
    });

    void test("the egg's own chromosomes, the one thing taken out, are a color unlike its mitochondria's and the udder cell's nucleus", () => {
      const f = draw("Cloning", { course: 1 });
      const one = (end: string, fill: boolean): readonly number[] => {
        const m = f.marks.find((k) => k.key.endsWith(end));
        assert.ok(m !== undefined, end);
        return (fill ? m.fill : m.stroke)!;
      };
      const hue = ([r, g, b]: readonly number[]): number => {
        const hi = Math.max(r!, g!, b!);
        const d = hi - Math.min(r!, g!, b!);
        const h =
          hi === r
            ? ((g! - b!) / d) % 6
            : hi === g
              ? (b! - r!) / d + 2
              : (r! - g!) / d + 4;
        return (60 * h + 360) % 360;
      };
      const apart = (a: number, b: number): number =>
        Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
      const own = hue(one("/eggNucleus/c0", false));
      const mito = hue(one("/egg/mitochondria/m0", true));
      const gold = hue(one("/udderCell/nucleus", true));
      assert.ok(apart(own, mito) > 60, `${own} ${mito}`);
      assert.ok(apart(own, gold) > 60, `${own} ${gold}`);
    });

    void test("each egg lies inside its lens, and at the pulse the egg is centered between the electrodes, clear of both", () => {
      const box = (ms: readonly Mark[]) => ({
        x0: Math.min(...ms.map((m) => markBox(m).x0)),
        x1: Math.max(...ms.map((m) => markBox(m).x1)),
        y0: Math.min(...ms.map((m) => markBox(m).y0)),
        y1: Math.max(...ms.map((m) => markBox(m).y1)),
      });
      for (const course of [1, 2, 4, 7]) {
        const f = draw("Cloning", { course });
        for (const [lens, egg] of [
          ["eggLens", "egg"],
          ["cellLens", "emptyEgg"],
          ["pulseLens", "joinedEgg"],
        ] as const) {
          const glass = f.marks.filter((m) => m.key.includes(`/${lens}/glass`));
          const inner = f.marks.filter((m) =>
            m.key.includes(`/${lens}/view/group0/${egg}/zona`),
          );
          if (glass.length === 0 || inner.length === 0) {
            continue;
          }
          const g = box(glass);
          const e = box(inner);
          const r = (g.x1 - g.x0) / 2;
          const at = [(g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2];
          const far = Math.hypot(
            (e.x0 + e.x1) / 2 - at[0]!,
            (e.y0 + e.y1) / 2 - at[1]!,
          );
          assert.ok(far + (e.x1 - e.x0) / 2 < r - 0.05, `${course} ${egg}`);
        }
      }
      const f = draw("Cloning", { course: 4 });
      const lefts = box(within(f, "electrode0"));
      const rights = box(within(f, "electrode1"));
      const egg = box(f.marks.filter((m) => m.key.includes("/joinedEgg/zona")));
      assert.ok(
        Math.abs((egg.x0 + egg.x1) / 2 - (lefts.x1 + rights.x0) / 2) < 1e-6,
      );
      assert.ok(egg.x0 - lefts.x1 > 0.1 && rights.x0 - egg.x1 > 0.1);
    });

    void test("draws at every quarter count within its bounds", () => {
      for (const course of counts(LAST, 4)) {
        const f = draw("Cloning", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= CLONING_BOUNDS[0] - 1e-6 &&
              b.x1 <= CLONING_BOUNDS[2] + 1e-6 &&
              b.y0 >= CLONING_BOUNDS[1] - 1e-6 &&
              b.y1 <= CLONING_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Cloning", course), []);
      }
    });

    void test("a count outside its course is refused by name, and each later part says which count draws it", () => {
      assert.deepEqual(refusalsAstray("Cloning", LAST), []);
    });

    void test("the egg's own nucleus is in it at 1 and in the pipette from 2; the udder cell's is in the egg from 4", () => {
      const first = draw("Cloning", { course: 1 });
      assert.ok(
        within(first, "egg").some((m) => m.key.includes("/eggNucleus/")),
      );
      assert.equal(within(first, "pipette").length, 0);
      const second = draw("Cloning", { course: 2 });
      assert.equal(
        within(second, "egg").some((m) => m.key.includes("/eggNucleus/")),
        false,
      );
      assert.ok(
        within(second, "pipette").some((m) => m.key.includes("/eggNucleus/")),
      );
      const joined = draw("Cloning", { course: 4 });
      assert.ok(
        within(joined, "joinedEgg").some((m) =>
          m.key.endsWith("/joinedNucleus"),
        ),
      );
      assert.equal(
        within(joined, "pulseLens").some((m) => m.key.includes("/udderCell/")),
        false,
      );
      // Before the pulse the cell lies beside the egg, still whole.
      const beside = draw("Cloning", { course: 3 });
      assert.ok(
        within(beside, "cellLens").some((m) => m.key.includes("/udderCell/")),
      );
    });

    void test("her mitochondria are the egg's: in the egg, the embryo and her own cell, and none in the udder cell", () => {
      const f = draw("Cloning", { course: 7 });
      for (const part of ["egg", "embryo", "dnaCell"]) {
        assert.ok(
          within(f, part).some((m) => m.key.includes("/mitochondria/")),
          part,
        );
      }
      assert.equal(
        within(f, "udderCell").some((m) => m.key.includes("/mitochondria/")),
        false,
      );
    });

    void test("the count is the paper's: a dot for each of 277 eggs joined, 29 that grew, and one lamb", () => {
      assert.equal(JOINED, 277);
      assert.equal(GREW.size, EMBRYOS);
      assert.equal(EMBRYOS, 29);
      assert.ok(GREW.has(DOLLY));
      assert.equal(within(draw("Cloning", { course: 3 }), "count").length, 0);
      const at = (course: number): number[] => {
        const f = draw("Cloning", { course });
        return Array.from({ length: JOINED }, (_, i) =>
          opacityOf(f, `count/dots/dot${i}`),
        );
      };
      const full = (o: number[]): number => o.filter((v) => v > 0.99).length;
      assert.equal(full(at(4)), JOINED);
      assert.equal(full(at(5)), EMBRYOS);
      assert.equal(full(at(6)), EMBRYOS);
      const last = at(7);
      assert.equal(full(last), 1);
      assert.ok(last[DOLLY]! > 0.99);
    });

    void test("Dolly is drawn at 7 only, white-faced as the Finn Dorset, beside the black-faced ewe that carried her", () => {
      assert.equal(within(draw("Cloning", { course: 6 }), "lamb").length, 0);
      const f = draw("Cloning", { course: 7 });
      const key = (c: readonly number[] | null): string =>
        c === null
          ? ""
          : c
              .slice(0, 3)
              .map((v) => v.toFixed(3))
              .join(" ");
      const fills = (part: string): Set<string> =>
        new Set(within(f, part).map((m) => key(m.fill)));
      // Her colors are the Finn Dorset's, and none of the dark ones of
      // the Blackface's face and legs.
      assert.deepEqual(fills("lamb"), fills("cellDonor"));
      const dark = [...fills("surrogate")].filter(
        (c) => !fills("cellDonor").has(c),
      );
      assert.ok(dark.length > 0);
      assert.ok(dark.every((c) => !fills("lamb").has(c)));
      // The Blackface's face and legs are dark, and the Finn Dorset's
      // white.
      const light = (c: string): number =>
        c === "" ? 0 : c.split(" ").reduce((a, v) => a + Number(v), 0) / 3;
      assert.ok(dark.some((c) => light(c) < 0.3));
      assert.ok(light(key(parseColor(FINN_DORSET.faceColor))) > 0.85);
      // She stands on a ground line of her own, as each ewe does.
      for (const part of ["lamb", "surrogate"]) {
        const ground = within(f, part).find((m) => m.key.endsWith("/ground"));
        assert.ok(ground !== undefined, part);
        const feet = Math.min(
          ...within(f, part)
            .filter((m) => m !== ground)
            .map((m) => markBox(m).y0),
        );
        assert.ok(Math.abs(feet - markBox(ground).y1) < 0.05, part);
      }
    });
  },
);
