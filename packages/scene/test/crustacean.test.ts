import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import type { Leg } from "../src/crustacean.ts";
import {
  CRUSTACEAN_MOODS,
  crustaceanBuild,
  moltOf,
  solve,
} from "../src/crustacean.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import type { RGBA } from "../src/color.ts";
import { parseColor } from "../src/color.ts";
import type { Subpath } from "../src/path.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import {
  BUILD_PROPS,
  PLAN_PARTS,
  overBuild,
  speciesProblems,
} from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import type { V3 } from "../src/tube.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const CRABS = ["blue_crab", "dungeness_crab", "atlantic_sand_fiddler_crab"];
const LOBSTERS = ["american_lobster", "red_swamp_crayfish"];
const LONG = [...LOBSTERS, "giant_tiger_prawn"];
const SPECIES = [...CRABS, ...LONG];

const PINS: AssetTable = Object.fromEntries(
  [...SPECIES, "orca"].map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

setAssetLoader((name, version) => {
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Crustacean", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** Every key a drawing holds, at any depth. */
function keys(f: Frame): Set<string> {
  return new Set(f.marks.flatMap((m) => m.key.split("/")));
}

function anchor(f: Frame, name: string): Vec {
  return f.nodes.get("n")!.anchors[name]!;
}

const box = (f: Frame): readonly number[] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

/** Whether a point lies in the box of the marks under a keyed part. */
function within(f: Frame, part: string, p: Vec, pad = 0.03): boolean {
  return f.marks
    .filter((m) => m.key.split("/").includes(part))
    .map(markBox)
    .some(
      (b) =>
        p[0] >= b.x0 - pad &&
        p[0] <= b.x1 + pad &&
        p[1] >= b.y0 - pad &&
        p[1] <= b.y1 + pad,
    );
}

/** Where a subpath's segments begin and end. */
const corners = (sub: Subpath): Vec[] =>
  Array.from({ length: sub.pts.length / 2 }, (_, i): Vec => [
    sub.pts[2 * i]!,
    sub.pts[2 * i + 1]!,
  ]).filter((_, i) => i % 3 === 0);

/** Whether a point lies in a polygon, by the sides a ray crosses. */
const inside = (polygon: readonly Vec[], [x, y]: Vec): boolean =>
  polygon.filter((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    return (
      a[1] > y !== b[1] > y &&
      x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    );
  }).length %
    2 ===
  1;

const same = (a: Frame, b: Frame): boolean =>
  JSON.stringify(a.marks) === JSON.stringify(b.marks);

/** A species' build, under props given beside it. */
function buildOf(name: string, props: Record<string, unknown> = {}) {
  const s = JSON.parse(text(name)) as Asset<SpeciesBody>;
  return crustaceanBuild(overBuild(s.body.build, props));
}

const apart = (a: V3, b: V3): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const toe = (l: Leg): V3 => l.joints[l.joints.length - 1]!;

/** The counts each species takes. */
const countsOf = (asset: string): string[] => [
  "stride",
  ...(CRABS.includes(asset) ? ["sidle"] : ["flip"]),
  ...(asset === "giant_tiger_prawn" ? [] : ["pinch"]),
  ...(asset === "giant_tiger_prawn" || asset === "blue_crab" ? ["swim"] : []),
  ...(asset === "atlantic_sand_fiddler_crab" ? ["wave"] : []),
];

/** The moods each species takes. */
const moodsOf = (asset: string): string[] =>
  CRUSTACEAN_MOODS.filter(
    (m) =>
      (m !== "threatened" || asset !== "giant_tiger_prawn") &&
      (m !== "swimming" ||
        asset === "giant_tiger_prawn" ||
        asset === "blue_crab"),
  );

const viewsOf = (asset: string): Record<string, unknown>[] =>
  CRABS.includes(asset)
    ? ["front", "right", "left"].flatMap((facing) =>
        ["side", "above", "below"].map((view) => ({ facing, view })),
      )
    : ["right", "left"].flatMap((facing) =>
        ["side", "above"].map((view) => ({ facing, view })),
      );

void suite("Crustacean", () => {
  void test("its anchors sit on the parts they name, whichever way it faces", async () => {
    for (const asset of SPECIES) {
      for (const at of viewsOf(asset)) {
        const f = await drawn({ asset, ...at });
        const what = `${asset} ${JSON.stringify(at)}`;
        assert.deepEqual(errors(f), [], what);
        const on: Record<string, string> = {
          carapace: "carapace",
          eye: "eye",
          foot: "leg1",
          ...(CRABS.includes(asset)
            ? {}
            : { rostrum: "rostrum", tail: "tail" }),
          ...(CRABS.includes(asset) && at.view !== "below"
            ? {}
            : { abdomen: "abdomen" }),
        };
        for (const [name, part] of Object.entries(on)) {
          assert.ok(within(f, part, anchor(f, name)), `${what} ${name}`);
        }
        // From below, a crab's mouth is named on the third maxillipeds
        // closed over it, as a pair of doors.
        if (CRABS.includes(asset) && at.view === "below") {
          const k = keys(f);
          for (const part of [
            "mouthparts",
            "buccalFrame",
            "maxilliped",
            "maxillipedFar",
            "ischium",
            "merus",
            "palp",
            "exopod",
          ]) {
            assert.ok(k.has(part), `${what} draws ${part}`);
          }
          assert.ok(
            within(f, "mouthparts", anchor(f, "mouth"), 0),
            `${what} mouth`,
          );
        }
        if (asset !== "giant_tiger_prawn") {
          const claw =
            asset === "american_lobster"
              ? "crusher"
              : asset === "atlantic_sand_fiddler_crab"
                ? "majorClaw"
                : "claw";
          assert.ok(within(f, claw, anchor(f, "claw")), `${what} claw`);
        }
      }
    }
  });

  void test("draws each form's parts, each keyed by its plain name", async () => {
    const parts = new Set(PLAN_PARTS.Crustacean!.map(([key]) => key));
    const has = async (
      props: Record<string, unknown>,
      want: readonly string[],
    ): Promise<void> => {
      const f = await drawn(props);
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      const k = keys(f);
      for (const w of want) {
        assert.ok(parts.has(w), `${w} has a plain name`);
        assert.ok(k.has(w), `${JSON.stringify(props)} draws ${w}`);
      }
    };
    const body = ["carapace", "eye", "antenna", "maxilliped"];
    const legs = ["leg1", "leg2", "leg3", "leg4"];
    const fingers = ["movableFinger", "fixedFinger"];
    const tail = ["abdomen", "pleopods", "tail", "telson", "uropod"];
    await has({ asset: "blue_crab" }, [
      ...body,
      ...legs,
      ...fingers,
      "claw",
      "paddle",
    ]);
    await has({ asset: "blue_crab", view: "below" }, [
      "sternum",
      "abdomen",
      "telson",
    ]);
    await has({ asset: "atlantic_sand_fiddler_crab" }, [
      ...body,
      ...legs,
      ...fingers,
      "majorClaw",
      "minorClaw",
      "pattern",
    ]);
    await has({ asset: "american_lobster" }, [
      ...body,
      ...legs,
      ...fingers,
      ...tail,
      "rostrum",
      "antennule",
      "crusher",
      "cutter",
    ]);
    await has({ asset: "red_swamp_crayfish" }, ["claw", "stripe"]);
    await has({ asset: "giant_tiger_prawn" }, [
      ...body,
      ...legs,
      ...tail,
      "leg5",
      "rostrum",
      "antennule",
      "antennalScale",
    ]);
    // Six segments to an abdomen, and five pairs of pleopods under it.
    for (const asset of LONG) {
      const k = keys(await drawn({ asset }));
      for (let i = 1; i <= 6; i++) {
        assert.ok(k.has(`segment${i}`), `${asset} segment ${i}`);
        assert.equal(k.has(`pleopod${i}`), i < 6, `${asset} pleopod ${i}`);
      }
    }
    // Ten legs, the claws among them.
    for (const asset of SPECIES) {
      const g = solve(buildOf(asset));
      assert.equal(g.legs.length + g.claws.length, 10, asset);
    }
  });

  void test("a lobster's two claws differ, and keep to their sides of the animal whichever way it faces", () => {
    const side = (asset: string, key: string, props: object): number => {
      const b = buildOf(asset, props as Record<string, unknown>);
      const c = solve(b).claws.find((x) => x.key === key)!;
      // The animal's left is the drawing's far side facing right, and its
      // near one facing left, whose drawing is the mirror.
      return c.side * (b.facing === "left" ? -1 : 1);
    };
    for (const [asset, key] of [
      ["american_lobster", "crusher"],
      ["atlantic_sand_fiddler_crab", "majorClaw"],
    ] as const) {
      for (const facing of ["right", "left"]) {
        assert.equal(side(asset, key, { facing, major: "right" }), -1);
        assert.equal(side(asset, key, { facing, major: "left" }), 1);
      }
    }
    const lobster = solve(buildOf("american_lobster"));
    const names = lobster.claws.map((c) => c.name).sort();
    assert.deepEqual(names, ["crusher", "cutter"]);
    // A female fiddler's claws are the male's small one, twice.
    const len = (sex: string, key: string): number =>
      solve(buildOf("atlantic_sand_fiddler_crab", { sex })).claws.find(
        (c) => c.key === key,
      )!.len;
    assert.ok(len("male", "majorClaw") > 3 * len("male", "minorClaw"));
    assert.equal(len("female", "claw"), len("male", "minorClaw"));
    assert.equal(len("female", "clawFar"), len("male", "minorClaw"));
  });

  void test("every segment keeps its length in every mood and count", () => {
    for (const asset of SPECIES) {
      const want = new Map<string, number>();
      const check = (key: string, d: number, what: string): void => {
        const was = want.get(key) ?? d;
        want.set(key, was);
        assert.ok(Math.abs(d - was) < 1e-6, `${what} ${key}: ${d} not ${was}`);
      };
      for (const mood of moodsOf(asset)) {
        for (const count of countsOf(asset)) {
          for (const t of [0, 0.2, 0.45, 0.7, 0.9]) {
            const what = `${asset} ${mood} ${count} ${t}`;
            const g = solve(buildOf(asset, { mood, [count]: t }));
            for (const l of g.legs) {
              for (let i = 1; i < l.joints.length; i++) {
                check(
                  `${l.key} ${l.segments[i - 1]}`,
                  apart(l.joints[i - 1]!, l.joints[i]!),
                  what,
                );
              }
            }
            for (const c of g.claws) {
              check(`${c.key} merus`, apart(c.joints[0], c.joints[1]), what);
              check(`${c.key} carpus`, apart(c.joints[1], c.joints[2]), what);
              check(`${c.key} hand`, c.len, what);
            }
            for (const p of g.long?.abd ?? []) {
              check(p.plate.part, p.plate.len, what);
            }
          }
        }
      }
    }
  });

  void test("planted feet do not slide: each slips back as far as the body goes on", () => {
    for (const asset of SPECIES) {
      for (const count of CRABS.includes(asset)
        ? ["stride", "sidle"]
        : ["stride"]) {
        // One count carries the body one stride: the foot's whole travel.
        const at = (t: number): readonly Leg[] =>
          solve(buildOf(asset, { [count]: t })).legs;
        const axis = count === "stride" ? 0 : 1;
        const dt = 0.01;
        let speed: number | undefined;
        let planted = 0;
        for (let i = 1; i < 49; i++) {
          const t = i / 50 + 0.003;
          const before = at(t);
          const after = at(t + dt);
          before.forEach((l, j) => {
            const m = after[j]!;
            if (!l.planted || !m.planted) {
              return;
            }
            planted++;
            const v = (toe(m)[axis] - toe(l)[axis]) / dt;
            speed ??= v;
            assert.ok(
              Math.abs(v - speed) < 1e-6,
              `${asset} ${count} ${t} ${l.key}: ${v} not ${speed}`,
            );
            assert.ok(Math.abs(toe(l)[1 - axis]! - toe(m)[1 - axis]!) < 1e-9);
            assert.ok(Math.abs(toe(l)[2]) < 1e-9, `${l.key} on the ground`);
          });
        }
        assert.ok(planted > 100 && speed !== undefined && speed !== 0);
      }
    }
  });

  void test("it walks, sidles, swims, flips, pinches and waves by counts, at rest on whole counts", () => {
    for (const asset of SPECIES) {
      const rest = draw({ asset });
      for (const count of countsOf(asset)) {
        for (const n of [1, 2, 3]) {
          assert.ok(
            same(draw({ asset, [count]: n }), rest),
            `${asset} ${count} ${n}`,
          );
        }
        assert.ok(
          !same(draw({ asset, [count]: 0.4 }), rest),
          `${asset} ${count} moves`,
        );
      }
    }
  });

  void test("the tail flip curls the abdomen under, and the tail never goes through the ground", () => {
    for (const asset of LONG) {
      const end = (props: Record<string, unknown>): V3 => {
        const l = solve(buildOf(asset, props)).long!;
        const p = l.fan;
        return [
          p.front[0] + p.dir[0] * p.plate.len,
          0,
          p.front[2] + p.dir[2] * p.plate.len,
        ];
      };
      const rest = end({});
      const flexed = end({ flip: 0.48 });
      assert.ok(flexed[0] > rest[0] + 0.5, `${asset} ${flexed[0]}`);
      for (const mood of moodsOf(asset)) {
        for (let i = 0; i < 20; i++) {
          const [, , z] = end({ mood, flip: i / 20 });
          assert.ok(z > 0, `${asset} ${mood} flip ${i / 20}: ${z}`);
        }
      }
    }
  });

  void test("a fiddler's wave lifts its great claw over its carapace and brings it back", () => {
    const tip = (wave: number): V3 => {
      const c = solve(
        buildOf("atlantic_sand_fiddler_crab", { wave }),
      ).claws.find((x) => x.key === "majorClaw")!;
      return c.joints[2].map((x, i) => x + c.len * c.A[i]!) as unknown as V3;
    };
    const rest = tip(0);
    const out = tip(0.4);
    const up = tip(0.65);
    // At rest it lies across the front, past the midline; then out to
    // its own side; then up.
    assert.ok(rest[1] > 0 && out[1] < -1, `${rest[1]} ${out[1]}`);
    assert.ok(up[2] > rest[2] + 1, `${up[2]}`);
  });

  void test("each mood changes the body, and a number given wins", () => {
    for (const asset of SPECIES) {
      const calm = draw({ asset });
      for (const mood of moodsOf(asset)) {
        if (mood !== "calm") {
          assert.ok(!same(draw({ asset, mood }), calm), `${asset} ${mood}`);
        }
      }
      const f = buildOf(asset, { mood: "alert", rise: 0.1, sense: 0 }).feeling;
      assert.equal(f.rise, 0.1);
      assert.equal(f.sense, 0);
      assert.equal(f.eyes, 1);
    }
    // Threatened, a crab lifts its claws above its carapace.
    const g = solve(buildOf("blue_crab", { mood: "threatened" }));
    const c = g.claws[0]!;
    assert.ok(c.joints[2][2] + c.len * c.A[2] > g.crab!.z + g.crab!.H);
    // Feeding, a claw's tips come to the mouth.
    const eats = solve(buildOf("dungeness_crab", { mood: "feeding" }));
    const claw = eats.claws.find((x) => x.key === "claw")!;
    const tip = claw.joints[2].map(
      (x, i) => x + claw.len * claw.A[i]!,
    ) as unknown as V3;
    assert.ok(apart(tip, eats.mouth) < 0.35 * eats.crab!.L);
  });

  void test("facing left mirrors it, anchors and box, its sides exchanged", async () => {
    for (const asset of [
      "red_swamp_crayfish",
      "giant_tiger_prawn",
      "blue_crab",
    ]) {
      for (const view of ["side", "above"]) {
        const r = await drawn({ asset, view, facing: "right" });
        const l = await drawn({ asset, view, facing: "left" });
        const [x0, y0, x1, y1] = box(r);
        const [lx0, ly0, lx1, ly1] = box(l);
        assert.ok(Math.abs(x1! - x0! - (lx1! - lx0!)) < 1e-6, asset);
        assert.ok(Math.abs(y0! - ly0!) + Math.abs(y1! - ly1!) < 1e-6, asset);
        const mid = (x0! + x1!) / 2;
        const lmid = (lx0! + lx1!) / 2;
        for (const k of ["eye", "carapace", "foot"]) {
          const a = anchor(r, k);
          const b = anchor(l, k);
          assert.ok(Math.abs(a[0] - mid + (b[0] - lmid)) < 1e-6, k);
          assert.ok(Math.abs(a[1] - b[1]) < 1e-6, k);
        }
      }
    }
  });

  void test("every species stays inside its box in every mood, count and view", async () => {
    for (const asset of SPECIES) {
      await drawn({ asset });
      for (const at of viewsOf(asset)) {
        for (const mood of moodsOf(asset)) {
          for (const count of countsOf(asset)) {
            for (const t of [0, 0.33, 0.62]) {
              const f = draw({ asset, mood, ...at, [count]: t });
              const what = `${asset} ${mood} ${JSON.stringify(at)} ${count} ${t}`;
              assert.deepEqual(errors(f), [], what);
              const [x0, y0, x1, y1] = box(f);
              for (const m of f.marks) {
                const b = exactMarkBox(m);
                assert.ok(
                  b.x0 >= x0! - 0.02 &&
                    b.y0 >= y0! - 0.02 &&
                    b.x1 <= x1! + 0.02 &&
                    b.y1 <= y1! + 0.02,
                  `${what}: ${m.key}`,
                );
              }
            }
          }
        }
      }
    }
  });

  /** A molting animal's props, in the view that shows its way out. */
  const molting = (asset: string, molt: number): Record<string, unknown> => ({
    asset,
    molt,
    ...(CRABS.includes(asset) ? { view: "above" } : {}),
  });
  const partBox = (
    f: Frame,
    part: string,
  ): readonly [number, number, number, number] => {
    const b = f.marks
      .filter((m) => m.key.split("/").includes(part))
      .map(exactMarkBox);
    assert.ok(b.length > 0, part);
    return [
      Math.min(...b.map((x) => x.x0)),
      Math.min(...b.map((x) => x.y0)),
      Math.max(...b.map((x) => x.x1)),
      Math.max(...b.map((x) => x.y1)),
    ];
  };

  void test("a molt leaves the old shell where it was, and the animal out of it, larger by what its sources give", async () => {
    for (const asset of [...CRABS, ...LOBSTERS]) {
      const crab = CRABS.includes(asset);
      const before = await drawn(molting(asset, 0));
      const after = draw(molting(asset, 1));
      assert.deepEqual([...errors(before), ...errors(after)], [], asset);
      const [a, b] = [partBox(before, "carapace"), partBox(after, "carapace")];
      const grown = (b[2] - b[0]) / (a[2] - a[0]);
      assert.ok(Math.abs(grown - (crab ? 1.3 : 1.14)) < 0.01, asset);
      const shed = crab ? "oldLimbs" : "oldShell";
      const [o, n] = [partBox(before, shed), partBox(after, shed)];
      assert.ok(Math.abs(o[0] - n[0]) < 0.35 && Math.abs(o[1] - n[1]) < 0.01);
      // Clear of it: above it on the page.
      assert.ok(b[1] > n[1] + 0.5, asset);
      assert.ok(anchor(after, "carapace")[1] > anchor(after, "oldShell")[1]);
    }
  });

  void test("a molting limb lies along its old one until it is out: no joint leaves the sheath but by its root", () => {
    for (const asset of [...CRABS, ...LOBSTERS]) {
      const was = solve(buildOf(asset, molting(asset, 0)));
      for (const m of [0.2, 0.3, 0.4, 0.5]) {
        const g = moltOf(buildOf(asset, molting(asset, m)), m);
        for (const [i, l] of g.limbs.entries()) {
          const old = was.legs[i]!.joints;
          const line = [l[0]!, ...old];
          for (const p of l) {
            const off = Math.min(
              ...line.slice(1).map((q, k) => {
                const o = line[k]!;
                const d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]] as const;
                const n = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
                const t =
                  n === 0
                    ? 0
                    : Math.min(
                        1,
                        Math.max(
                          0,
                          ((p[0] - o[0]) * d[0] +
                            (p[1] - o[1]) * d[1] +
                            (p[2] - o[2]) * d[2]) /
                            n,
                        ),
                      );
                return Math.hypot(
                  p[0] - o[0] - t * d[0],
                  p[1] - o[1] - t * d[1],
                  p[2] - o[2] - t * d[2],
                );
              }),
            );
            assert.ok(off < 1e-6, `${asset} ${m} limb ${i}: ${off}`);
          }
        }
      }
    }
  });

  void test("a crab backs out behind it and a lobster folds up out of the joint, its tail the last to leave", () => {
    const crab = (m: number): Frame => draw(molting("blue_crab", m));
    assert.ok(
      anchor(crab(0.4), "carapace")[1] > anchor(crab(0), "carapace")[1] + 0.5,
    );
    const lobster = (m: number): Frame => draw(molting("american_lobster", m));
    const [x0, y0] = anchor(lobster(0), "carapace");
    const [x1, y1] = anchor(lobster(0.46), "carapace");
    assert.ok(y1 > y0 + 0.2 && x1 < x0);
    const tail = (m: number): Vec => anchor(lobster(m), "tail");
    const folded = Math.hypot(tail(0.46)[0] - x1, tail(0.46)[1] - y1);
    const straight = Math.hypot(tail(0)[0] - x0, tail(0)[1] - y0);
    assert.ok(folded < 0.75 * straight, `${folded} of ${straight}`);
  });

  void test("a molting animal stays inside its room, whatever it has come to", async () => {
    for (const asset of [...CRABS, ...LOBSTERS]) {
      for (const facing of CRABS.includes(asset)
        ? ["front", "right", "left"]
        : ["right", "left"]) {
        await drawn({ ...molting(asset, 0), facing });
        for (const m of [0, 0.13, 0.31, 0.47, 0.57, 0.63, 0.71, 0.83, 1]) {
          const f = draw({ ...molting(asset, m), facing });
          const [x0, y0, x1, y1] = box(f);
          for (const k of f.marks) {
            const b = exactMarkBox(k);
            assert.ok(
              b.x0 >= x0! - 0.03 &&
                b.y0 >= y0! - 0.03 &&
                b.x1 <= x1! + 0.03 &&
                b.y1 <= y1! + 0.03,
              `${asset} ${facing} ${m}: ${k.key}`,
            );
          }
        }
      }
    }
  });

  void test("refuses what an animal has not, in words that name the prop", () => {
    const cases: [Record<string, unknown>, string, RegExp][] = [
      [{ mood: "thretened" }, "mood", /did you mean "threatened"/],
      [{ form: "lobster", shell: "oval" }, "shell", /crab's carapace/],
      [{ form: "shrimp", paddles: true }, "paddles", /swimming crab/],
      [{ form: "crab", claws: "crusher" }, "claws", /"stout" or/],
      [{ form: "shrimp", claws: "long" }, "claws", /"small"/],
      [{ form: "crab", major: "left" }, "major", /alike/],
      [{ claws: "fiddler", sex: "female", major: "left" }, "major", /female/],
      [{ form: "lobster", view: "below" }, "view", /only a crab/],
      [{ form: "shrimp", facing: "front" }, "facing", /hides its abdomen/],
      [{ form: "lobster", sidle: 1 }, "sidle", /"stride"/],
      [{ form: "crab", flip: 0.5 }, "flip", /"sidle"/],
      [{ form: "crab", swim: 0.5 }, "swim", /"paddles"/],
      [{ form: "lobster", mood: "swimming" }, "mood", /"flip"/],
      [{ form: "crab", wave: 0.5 }, "wave", /fiddler/],
      [{ claws: "fiddler", sex: "female", wave: 0.5 }, "wave", /female/],
      [{ form: "shrimp", mood: "threatened" }, "mood", /"flip"/],
      [{ form: "shrimp", pinch: 0.5 }, "pinch", /small pincers/],
      [{ form: "crab", curl: 1 }, "curl", /folded/],
      [{ form: "crab", markings: "bands" }, "markings", /"mottled"/],
      [{ form: "lobster", markings: "mottled" }, "markings", /"bands"/],
      [{ molt: 2, view: "above" }, "molt", /goes from/],
      [{ molt: 0.5 }, "molt", /"view": "above"/],
      [{ form: "lobster", molt: 0.5, view: "above" }, "molt", /"side"/],
      [{ form: "shrimp", molt: 0.5 }, "molt", /not drawn/],
      [{ molt: 0.5, view: "above", pinch: 1 }, "pinch", /nothing else/],
      [{ molt: 0.5, view: "above", mood: "alert" }, "mood", /no "mood"/],
    ];
    for (const [props, prop, why] of cases) {
      const said = errors(draw(props)).join("\n");
      assert.match(said, new RegExp(`node "n": prop "${prop}": `), said);
      assert.match(said, why, JSON.stringify(props));
      assert.doesNotMatch(said, /undefined|\.ts|\bat \w+ \(/);
    }
  });

  void test("a female blue crab's fingers are red and a male's blue with red tips, unless a story colors them", async () => {
    const RED = parseColor("#c9452f");
    // The hue says whose color it is, whatever light the part is in.
    const red = (c: RGBA): boolean => c[0] > 2 * c[2];
    const fills = async (
      props: Record<string, unknown>,
      part: string,
      key: string,
    ): Promise<RGBA[]> => {
      const f = await drawn({ asset: "blue_crab", ...props });
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      return f.marks
        .filter((m) => {
          const k = m.key.split("/");
          return k.includes(part) && k.includes(key);
        })
        .map((m) => m.fill!);
    };
    assert.ok(red(RED));
    const fingers = [
      "movableFinger",
      "fixedFinger",
      "movableFingerFar",
      "fixedFingerFar",
    ];
    for (const finger of fingers) {
      for (const [props, shell, tip] of [
        [{}, false, true],
        [{ sex: "male" }, false, true],
        [{ sex: "female" }, true, true],
        // A story's own color wins over the species', for either sex.
        [{ sex: "female", fingers: "#4f86b8" }, false, true],
        [{ sex: "female", tips: "#4f86b8" }, true, false],
        [{ sex: "male", fingers: "#c9452f" }, true, true],
        [{ sex: "female", clawColor: "#888888" }, true, true],
      ] as const) {
        const what = `${finger} ${JSON.stringify(props)}`;
        const s = await fills(props, finger, "shell");
        const t = await fills(props, finger, "tip");
        assert.ok(s.length > 0 && t.length > 0, what);
        assert.ok(
          s.every((c) => red(c) === shell),
          `${what} finger`,
        );
        assert.ok(
          t.every((c) => red(c) === tip),
          `${what} tip`,
        );
      }
    }
    // The palm is blue in both.
    for (const sex of ["male", "female"]) {
      for (const c of await fills({ sex }, "palm", "shell")) {
        assert.ok(!red(c), sex);
      }
    }
    // What a sex changes keeps the build's rules.
    const a = JSON.parse(text("blue_crab")) as Asset<SpeciesBody>;
    const bad = (sexes: unknown): string =>
      speciesProblems(
        { ...a, body: { ...a.body, sexes } },
        STANDARD_COMPONENTS,
      ).join("\n");
    assert.match(bad({ female: { mood: "alert" } }), /"mood" is not one of/);
    assert.match(bad({ female: { fingers: 3 } }), /sexes\.female: .*fingers/);
    assert.match(bad({ worker: {} }), /"worker" is not that/);
  });

  void test("a swimming crab's last leg is named for swimming, any other's for walking", () => {
    for (const name of CRABS) {
      const a = JSON.parse(text(name)) as Asset<SpeciesBody>;
      const said = new Map(a.parts.map((p) => [p.key, p.name]));
      const swims = name === "blue_crab";
      assert.equal(
        said.get("leg4"),
        swims ? "swimming leg" : "fourth walking leg",
        name,
      );
      assert.equal(said.get("leg3"), "third walking leg", name);
      assert.equal(said.has("paddle"), swims, name);
    }
  });

  void test("every tooth grows from its finger, in each pinch and with either claw the crusher", async () => {
    for (const major of ["right", "left"]) {
      for (const view of ["side", "above"]) {
        for (const pinch of [0, 0.15, 0.3, 0.45, 0.6, 0.8]) {
          const what = `${major} ${view} ${pinch}`;
          const f = await drawn({
            asset: "american_lobster",
            major,
            view,
            pinch,
          });
          assert.deepEqual(errors(f), [], what);
          const at = (part: string, key: string): number =>
            f.marks.findIndex((m) => {
              const k = m.key.split("/");
              return k.includes(part) && k.includes(key);
            });
          for (const part of [
            "movableFinger",
            "fixedFinger",
            "movableFingerMinor",
            "fixedFingerMinor",
          ]) {
            const teeth = at(part, "teeth");
            const shell = at(part, "shell");
            assert.ok(teeth >= 0 && shell > teeth, `${what} ${part}`);
            const finger = corners(f.marks[shell]!.path[0]!);
            for (const [i, tooth] of f.marks[teeth]!.path.entries()) {
              const rooted = corners(tooth).filter((p) => inside(finger, p));
              assert.ok(rooted.length >= 2, `${what} ${part} tooth ${i}`);
            }
          }
        }
      }
    }
  });

  void test("every species is a whole asset the plan draws: its group, its sources and its build", () => {
    assert.equal(ASSET_PROPS.Crustacean, "asset");
    for (const name of SPECIES) {
      const a = JSON.parse(text(name)) as Asset<SpeciesBody>;
      assert.equal(a.body.plan, "Crustacean", name);
      assert.equal(a.standing, "checked", name);
      assert.deepEqual(speciesProblems(a, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(a), text(name), name);
      const [id] = a.terms?.ncbitaxon ?? [];
      assert.ok(id !== undefined && TAXA[id.slice("NCBITaxon:".length)], name);
      assert.ok((a.body.cites ?? []).length >= 2, name);
    }
    // A build says what the animal is, never what it does.
    for (const p of ["mood", "view", "facing", "stride", "rise", "outline"]) {
      assert.ok(!BUILD_PROPS.Crustacean!.includes(p), p);
    }
    // Every name a story's nodes draw is found.
    assert.deepEqual(
      assetNames([
        { add: { id: "c", use: "Crustacean", props: { asset: "blue_crab" } } },
      ]),
      ["blue_crab"],
    );
    // Another plan's species is refused in words.
    const said = errors(draw({ asset: "orca" })).join("\n");
    assert.match(said, /Cetacean/);
  });
});
