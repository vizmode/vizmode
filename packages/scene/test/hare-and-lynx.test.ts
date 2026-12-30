/**
 * The snowshoe hare and the Canada lynx (rigs/specs), on Quadruped's
 * modeled body, and what each has that no animal before it had: a coat
 * that turns white for the winter when real hares' do, ears tipped in
 * black, hairs standing on the lynx's, the ruff of its cheeks and the
 * hare's long hind feet.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { draw, issues, marksOf, outlines } from "./drawn.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { winterAt } from "../src/quadruped-antlers.ts";

const buildOf = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: Record<string, unknown> }
  ).build;
const HARE = buildOf("snowshoe_hare");
const LYNX = buildOf("canada_lynx");
const RABBIT = buildOf("rabbit");
const frame = (
  build: Record<string, unknown>,
  also: Record<string, unknown> = {},
): ReturnType<typeof draw> => draw("Quadruped", { ...build, ...also });
const points = (ms: readonly Mark[]): Vec[] => ms.flatMap(outlines).flat();
const top = (ms: readonly Mark[]): number =>
  Math.max(...points(ms).map((p) => p[1]));
const wide = (ms: readonly Mark[]): number => {
  const xs = points(ms).map((p) => p[0]);
  return Math.max(...xs) - Math.min(...xs);
};
const light = (m: Mark): number => {
  const [r, g, b] = m.fill as unknown as readonly number[];
  return (r! + g! + b!) / 3;
};

void suite("the snowshoe hare and the Canada lynx", () => {
  void test("each draws with no issues, standing, going and sitting, through the year", () => {
    for (const f of [
      ...[0, 0.12, 0.35, 0.67].map((year) => frame(HARE, { year })),
      ...[{ stride: 0.4 }, { pose: "sit" }, { pose: "run" }].flatMap((also) => [
        frame(HARE, also),
        frame(LYNX, also),
      ]),
      frame(LYNX),
    ]) {
      assert.deepEqual(issues(f), []);
    }
  });

  void test("the hare turns white and brown again when Kluane's hares do, its ears' tips black all year", () => {
    // Days from September 1, as Ghimirey and others (2025) have them.
    const at = (day: number): number => winterAt(day / 365);
    assert.ok(at(27) < 0.01, "brown until September 28 at the earliest");
    assert.ok(at(71) > 0.99, "white by November 11");
    assert.ok(at(223) > 0.99, "white until April 12");
    assert.ok(at(268) < 0.01, "brown by May 27");
    const body = (year: number): number =>
      light(marksOf(frame(HARE, { year }), "body")[0]!);
    assert.ok(body(0.35) > body(0) + 0.25);
    assert.ok(body(0.145) > body(0) && body(0.145) < body(0.35));
    assert.equal(body(1), body(0));
    for (const year of [0, 0.35]) {
      const tips = marksOf(frame(HARE, { year }), "earTip");
      assert.equal(tips.length, 2);
      assert.ok(tips.every((m) => light(m) < 0.3));
    }
    // No other animal without antlers has a year.
    assert.match(
      issues(frame(RABBIT, { year: 0.4 })).join(" "),
      /snowshoe_hare/,
    );
  });

  void test("the hare's hind feet are longer than a rabbit's for its size", () => {
    const foot = (b: Record<string, unknown>): number => {
      const f = frame(b);
      const feet = marksOf(f, "legBack").filter((m) => /\/paw\//.test(m.key));
      return wide(feet) / wide(marksOf(f, "body"));
    };
    assert.ok(foot(HARE) > 1.15 * foot(RABBIT));
  });

  void test("the lynx has tufts over its ears, a ruff under its cheek and a short tail with a black end", () => {
    const f = frame(LYNX);
    const tufts = marksOf(f, "earTuft");
    assert.equal(tufts.length, 2);
    for (const side of ["ear", "earFar"]) {
      const all = marksOf(f, side);
      const hairs = all.filter((m) => m.key.includes("earTuft"));
      const outer = all.filter((m) => m.key.endsWith("outer"));
      assert.ok(top(hairs) > top(outer) + 0.05, side);
    }
    const ruff = points(marksOf(f, "cheekRuff"));
    const eye = points(marksOf(f, "eye"));
    const low = (p: Vec[]): number => Math.min(...p.map((q) => q[1]));
    assert.ok(low(ruff) < low(eye) - 0.2);
    // What shows of the tail behind the body: a stub, a tenth or
    // so of the head and body.
    const least = (part: string): number =>
      Math.min(...points(marksOf(f, part)).map((p) => p[0]));
    const shows =
      (least("body") - least("tail")) /
      wide(["body", "eye", "snout"].flatMap((part) => marksOf(f, part)));
    assert.ok(shows > 0.02 && shows < 0.15, String(shows));
    assert.ok(light(marksOf(f, "tailTip")[0]!) < 0.3);
    // Neither is on a cat that wasn't given it.
    const cat = frame(buildOf("cat"));
    for (const part of ["earTip", "earTuft", "cheekRuff"]) {
      assert.equal(marksOf(cat, part).length, 0, part);
    }
  });
});
