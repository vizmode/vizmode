/**
 * How heartworm infects a dog (heartworm.ts): each step drawn from its
 * count, the library's dog and mosquito drawn as the library has them,
 * the stages in your dog where their days put them, and what a
 * preventive kills.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { suite, test } from "node:test";
import { counts, draw, issues, labelsAstray, refusalsAstray } from "./drawn.ts";
import { apply } from "../src/geometry.ts";
import type { Vec } from "../src/geometry.ts";
import { markBox } from "../src/mark.ts";
import {
  DOG,
  HEARTWORM_BOUNDS,
  IN_DOG,
  IN_MOSQUITO,
  MOSQUITO,
  OUT_OF_REACH,
} from "../src/heartworm.ts";

const LAST = 6;
const spec = (name: string): unknown =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: unknown }
  ).build;

void suite(
  "how heartworm infects a dog: a dog's blood, a mosquito, a bite, and six months in your dog",
  () => {
    void test("the dog and the mosquito are the library's, as it builds them", () => {
      assert.deepEqual(DOG, spec("dog"));
      assert.deepEqual(MOSQUITO, spec("yellow_fever_mosquito"));
    });

    void test("the times are the sources', in order", () => {
      assert.deepEqual(IN_MOSQUITO, [10, 14]);
      const stages = Object.values(IN_DOG);
      for (let i = 1; i < stages.length; i++) {
        assert.ok(stages[i]![0] >= stages[i - 1]![1]);
      }
      // Past the larvae's last molt, beyond a preventive's reach.
      assert.ok(IN_DOG.larva[1] < OUT_OF_REACH);
      assert.ok(IN_DOG.young[0] < OUT_OF_REACH + 10);
    });

    void test("draws at every quarter count within its bounds", () => {
      for (const course of counts(LAST, 4)) {
        const f = draw("Heartworm", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= HEARTWORM_BOUNDS[0] - 1e-6 &&
              b.x1 <= HEARTWORM_BOUNDS[2] + 1e-6 &&
              b.y0 >= HEARTWORM_BOUNDS[1] - 1e-6 &&
              b.y1 <= HEARTWORM_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Heartworm", course), []);
      }
    });

    void test("a count outside its course is refused by name, and each later part says which count draws it", () => {
      assert.deepEqual(refusalsAstray("Heartworm", LAST), []);
    });

    void test("each arrow's head sits on its line's end and points along it, to the bitten dog's back or the mosquito", () => {
      const f = draw("Heartworm", { course: 3 });
      const pts = (key: string): Vec[] => {
        const m = f.marks.find((k) => k.key.endsWith(key))!;
        const xs = m.path.flatMap((sub) => [...sub.pts]);
        return Array.from({ length: xs.length / 2 }, (_, i) =>
          apply(m.matrix, xs[2 * i]!, xs[2 * i + 1]!),
        );
      };
      const unit = ([x, y]: Vec): Vec => {
        const d = Math.hypot(x, y);
        return [x / d, y / d];
      };
      for (const arrow of ["takenUp", "bite"]) {
        const shaft = pts(`/${arrow}/shaft`);
        const end = shaft[shaft.length - 1]!;
        const before = shaft[shaft.length - 2]!;
        // The head's tip, then its two back corners, each a segment's end.
        const head = pts(`/${arrow}/point`);
        const tip = head[0]!;
        const [a, b] = [head[3]!, head[6]!];
        const base: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        assert.ok(Math.hypot(end[0] - base[0], end[1] - base[1]) < 1e-6, arrow);
        const along = unit([end[0] - before[0], end[1] - before[1]]);
        const points = unit([tip[0] - base[0], tip[1] - base[1]]);
        assert.ok(along[0] * points[0] + along[1] * points[1] > 0.995, arrow);
      }
      // Each reaches what it is about: the bite is on your dog, and the
      // first bite's arrow ends at the mosquito.
      const box = (part: string) => {
        const ms = f.marks.filter((m) => m.key.includes(`/${part}/`));
        return {
          x0: Math.min(...ms.map((m) => markBox(m).x0)),
          x1: Math.max(...ms.map((m) => markBox(m).x1)),
          y0: Math.min(...ms.map((m) => markBox(m).y0)),
          y1: Math.max(...ms.map((m) => markBox(m).y1)),
        };
      };
      const near = ([x, y]: Vec, q: ReturnType<typeof box>, by: number) =>
        x >= q.x0 - by && x <= q.x1 + by && y >= q.y0 - by && y <= q.y1 + by;
      assert.ok(near(pts("/takenUp/point")[0]!, box("mosquito"), 0.12));
      assert.ok(near(pts("/bite/point")[0]!, box("yourDog"), 0.05));
    });

    void test("each stage's bar begins where its days put it, the infective at the bite", () => {
      const f = draw("Heartworm", { course: 5 });
      const x = (stage: string): number =>
        markBox(f.marks.find((m) => m.key.endsWith(`/${stage}/begins`))!).x0;
      const order = Object.keys(IN_DOG).map(x);
      for (let i = 1; i < order.length; i++) {
        assert.ok(order[i]! > order[i - 1]!);
      }
      // The months scale is even: the young adults' start lies as far
      // past the next larva's as their days say.
      const per =
        (x("arteries") - x("young")) / (IN_DOG.arteries[0] - IN_DOG.young[0]);
      assert.ok(
        Math.abs(
          x("young") - x("larva") - per * (IN_DOG.young[0] - IN_DOG.larva[0]),
        ) < 1e-9,
      );
      // The infective larvae begin at the bite, the axis's start.
      const axis = markBox(
        f.marks.find((m) => m.key.endsWith("/inYourDog/axis"))!,
      );
      assert.ok(Math.abs(x("infective") - axis.x0) < 1e-9);
    });

    void test("a preventive's reach ends at 51 days and takes in the larvae, not the young adults", () => {
      const f = draw("Heartworm", { course: 6 });
      const reach = markBox(
        f.marks.find((m) => m.key.endsWith("/prevention/reach"))!,
      );
      const start = (stage: string): number =>
        markBox(f.marks.find((m) => m.key.endsWith(`/${stage}/begins`))!).x1;
      assert.ok(start("larva") < reach.x1);
      assert.ok(start("young") > reach.x1);
      assert.equal(
        draw("Heartworm", { course: 5 }).marks.some((m) =>
          m.key.includes("/prevention/"),
        ),
        false,
      );
    });
  },
);
