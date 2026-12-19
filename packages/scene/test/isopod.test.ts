/**
 * Isopod (isopod.ts): that a pill bug has its head, the seven plates of
 * its pereon over seven pairs of legs, the five of its pleon and its
 * pleotelson with uropods, and two pairs of antennae, one long and one
 * tiny; that it rolls into a ball, its plates outside, its legs folded
 * in and its antennae drawn in, as its sources describe it; and what is
 * refused.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import type { Asset } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import type { Element } from "../src/draw.ts";
import {
  PLATES,
  sideOf,
  drawIsopod,
  isopodBounds,
  isopodBuild,
} from "../src/isopod.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
const B = {
  ...(JSON.parse(text("common_pill_woodlouse")) as Asset<SpeciesBody>).body
    .build,
};

const draw = (props: Record<string, unknown>, labels: string[] = []): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "b", use: "Isopod", props: { ...B, ...props } },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `b.${l}`, text: l })),
                },
              },
            ]),
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const boxOf = (marks: readonly Mark[]): number[] => {
  const all = marks.map((m) => exactMarkBox(m));
  return [
    Math.min(...all.map((b) => b.x0)),
    Math.min(...all.map((b) => b.y0)),
    Math.max(...all.map((b) => b.x1)),
    Math.max(...all.map((b) => b.y1)),
  ];
};
const partBox = (f: Frame, key: string): number[] =>
  boxOf(f.marks.filter((m) => m.key.split("/").includes(key)));
/** How many lines or loops a part's first path, or its path keyed `key`, draws. */
function subpaths(els: readonly Element[], part: string, key?: string): number {
  for (const e of els) {
    const g = e as { key?: string; children?: readonly Element[] };
    if (g.key === part && g.children !== undefined) {
      const p = g.children.find(
        (c) => c.kind === "path" && (key === undefined || c.key === key),
      ) as { d: readonly unknown[] } | undefined;
      return p?.d.length ?? 0;
    }
    if (g.children !== undefined) {
      const n = subpaths(g.children, part, key);
      if (n > 0) {
        return n;
      }
    }
  }
  return 0;
}
const keysOf = (props: Record<string, unknown>): Set<string> =>
  drawnKeys(drawIsopod(isopodBuild({ ...B, ...props })).els);

void test("the pill bug is an asset that keeps the contract, its body all build", () => {
  const t = text("common_pill_woodlouse");
  const s = JSON.parse(t) as Asset<SpeciesBody>;
  assert.equal(s.body.plan, "Isopod");
  assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), []);
  assert.equal(encodeAsset(s), t);
  for (const key of Object.keys(s.body.build)) {
    assert.ok(BUILD_PROPS.Isopod!.includes(key), key);
  }
  const [taxon] = s.terms?.ncbitaxon ?? [];
  assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined);
});

void test("from above: a head, thirteen plates behind it and the pleotelson, seven pairs of legs, long antennae and tiny ones", () => {
  const d = drawIsopod(isopodBuild(B));
  const keys = drawnKeys(d.els);
  for (const k of [
    "head",
    "eyes",
    "antennae",
    "antennules",
    "tergites",
    "pleotelson",
    "uropods",
    "legs",
  ]) {
    assert.ok(keys.has(k), k);
  }
  // From its tail: the pleotelson, five plates of the pleon, seven of
  // the pereon, the head; the pereon's the longer.
  assert.equal(
    PLATES.map(([k]) => k).join(" "),
    "pleotelson pleon pleon pleon pleon pleon pereon pereon pereon pereon pereon pereon pereon head",
  );
  const least = (k: string): number =>
    Math.min(...PLATES.filter(([j]) => j === k).map(([, l]) => l));
  assert.ok(least("pereon") > 2 * least("pleon"));
  // Its tergites drawn: the twelve plates of pereon and pleon.
  assert.equal(subpaths(d.els, "tergites", "plate"), 12);
  // A pair of legs under each of the pereon's seven plates.
  assert.equal(subpaths(d.els, "legs"), 14);
  const f = draw({});
  // The antennules are far shorter than the antennae.
  const long = (k: string): number => {
    const b = partBox(f, k);
    return b[2]! - b[0]!;
  };
  assert.ok(long("antennules") < long("antennae") / 4);
});

void test("rolled up it is a ball: its back a circle, legs and antennae inside", () => {
  const walking = draw({ view: "side" });
  const rolled = draw({ curl: 1 });
  assert.equal(errors(rolled), "");
  const box = partBox(rolled, "tergites");
  const wide = box[2]! - box[0]!;
  const high = box[3]! - box[1]!;
  assert.ok(Math.abs(wide / high - 1) < 0.1, `${wide} ${high}`);
  const flat = partBox(walking, "tergites");
  assert.ok(flat[2]! - flat[0]! > 2.5 * (flat[3]! - flat[1]!));
  // Its back keeps its length: the ball's round is about it.
  assert.ok(Math.abs(Math.PI * wide - 1.12) < 0.15, `${Math.PI * wide}`);
  for (const k of ["legs", "legsFar", "antennae"]) {
    assert.ok(!keysOf({ curl: 1 }).has(k), k);
    assert.ok(keysOf({ view: "side" }).has(k), k);
  }
  // It rolls steadily: the gap between its head and tail closes.
  let was = Infinity;
  for (const curl of [0, 0.25, 0.5, 0.75, 1]) {
    const f = draw({ view: "side", curl });
    const head = f.nodes.get("b")!.anchors["head"]!;
    const tail = f.nodes.get("b")!.anchors["pleotelson"]!;
    const gap = Math.hypot(head[0] - tail[0], head[1] - tail[1]);
    assert.ok(gap < was, `${curl}`);
    was = gap;
  }
  // Rolled, it rests on the ground and its antennae are drawn in first.
  assert.ok(Math.abs(boxOf(rolled.marks)[1]!) < 0.02);
  assert.ok(!keysOf({ curl: 0.8 }).has("antennae"));
  assert.ok(keysOf({ curl: 0.8 }).has("legs"));
});

void test("it keeps its depth as it rolls, and rolled its radius is its back's length over its turn, which is that depth", () => {
  const depthAt = (curl: number, s: number): number => {
    const side = sideOf(curl);
    const [bx, by] = side.back(s);
    const [ix, iy] = side.belly(s);
    return Math.hypot(bx - ix, by - iy);
  };
  const deep = 1.12 / (2 * Math.PI * 0.985);
  for (const curl of [0.5, 0.75, 1]) {
    for (const s of [0.05, 0.3, 0.5, 0.7, 0.95]) {
      assert.ok(Math.abs(depthAt(curl, s) - deep) < 0.003, `${curl} ${s}`);
    }
  }
  // Walking, it is deepest in its middle, its belly flat.
  assert.ok(depthAt(0, 0.5) > 1.2 * depthAt(0, 0.1));
  const flat = sideOf(0);
  assert.ok(Math.abs(flat.belly(0.2)[1] - flat.belly(0.8)[1]) < 0.003);
  // Rolled, every point of its back is the depth from the ball's middle,
  // where its belly meets.
  const ball = sideOf(1);
  const mid = ball.belly(0.5);
  for (const s of [0, 0.25, 0.5, 0.75, 1]) {
    const [x, y] = ball.back(s);
    assert.ok(Math.abs(Math.hypot(x - mid[0], y - mid[1]) - deep) < 0.003);
  }
});

void test("from above its plates hide its legs but for their tips", () => {
  const f = draw({});
  const legs = partBox(f, "legs");
  const plates = partBox(f, "tergites");
  assert.ok(legs[3]! - plates[3]! < 0.03);
  assert.ok(plates[1]! - legs[1]! < 0.03);
});

void test("a pill bug stays within its room, either way round, however far it rolls", () => {
  for (const facing of ["right", "left"]) {
    for (const props of [
      {},
      { view: "side" },
      { curl: 0.3 },
      { curl: 0.6 },
      { curl: 0.9 },
      { curl: 1 },
    ]) {
      const f = draw({ ...props, facing });
      assert.equal(errors(f), "");
      const room = isopodBounds(isopodBuild({ ...B, ...props, facing }));
      const box = boxOf(f.marks);
      assert.ok(
        box[0]! >= room[0] - 0.01 && box[2]! <= room[2] + 0.01,
        JSON.stringify(props),
      );
      assert.ok(
        box[1]! >= room[1] - 0.01 && box[3]! <= room[3] + 0.01,
        JSON.stringify(props),
      );
    }
  }
});

void test("what is refused is refused in words", () => {
  assert.match(errors(draw({ curl: 1.5 })), /"curl" goes from/);
  assert.match(
    errors(draw({ curl: 0.5, view: "above" })),
    /drawn from the side: give "view": "side"/,
  );
  assert.match(errors(draw({ curl: 1 }, ["legs"])), /folded inside the ball/);
  assert.match(
    errors(draw({ curl: 0.8 }, ["antennae"])),
    /draws its antennae in/,
  );
  assert.match(
    errors(draw({ view: "side" }, ["uropods"])),
    /give "view": "above"/,
  );
  assert.equal(errors(draw({ curl: 0.4 }, ["legs", "tergites"])), "");
});
