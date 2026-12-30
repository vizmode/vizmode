/**
 * Quadruped's modeled body: every four-legged species drawn as one
 * outline, the parts each option draws, its poses and gaits, its
 * refusals, and its species' contract. The plain body is in rigs.test.ts.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper, topAt } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, exactMarkBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import type { Walk } from "../src/quadruped-gaits.ts";
import {
  FAST_GAITS,
  footfalls,
  strideCovers,
  walkFalls,
} from "../src/quadruped-gaits.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

/** Every species Quadruped draws. */
const SPECIES = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""))
  .filter(
    (n) =>
      (JSON.parse(text(n)) as Asset<SpeciesBody>).body.plan === "Quadruped",
  )
  .sort();

const buildOf = (name: string): Record<string, unknown> =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body.build;

const PINS: AssetTable = Object.fromEntries(
  SPECIES.map((n) => [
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
    nodes: [{ id: "n", use: "Quadruped", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

interface Edges {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The box round the marks keyed with `part` somewhere in their path. */
function partBox(f: Frame, part: string): Edges {
  const bs = f.marks
    .filter((m) => m.key.split("/").includes(part))
    .map(exactMarkBox);
  assert.ok(bs.length > 0, part);
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

const POSES = ["stand", "sit", "lie", "bow", "run", "graze"];

/**
 * Whether a species hangs from a branch, as a sloth does. It has no pose
 * but that, so it is measured against its branch as the others are
 * against the ground.
 */
const hangs = (name: string): boolean => buildOf(name).hang === true;

void suite("quadruped, modeled", () => {
  void test("each species is an asset that keeps the contract, its body all build", async () => {
    assert.ok(SPECIES.length >= 22, `${SPECIES.length}`);
    for (const name of SPECIES) {
      assert.equal(buildOf(name).modeled, true, name);
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Quadruped");
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Quadruped!.includes(key), `${name} ${key}`);
      }
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      assert.deepEqual(errors(await drawn({ asset: name })), [], name);
    }
  });

  void test("each option draws the part it names, and a build without it draws none", async () => {
    const plain = keys(await drawn({ modeled: true }));
    for (const [props, parts] of [
      [{ muzzleEnd: "disc" }, ["disc"]],
      [{ humps: 1 }, ["hump"]],
      [{ fleece: "#eeeeee" }, ["fleece"]],
      [{ beard: true }, ["beard"]],
      [{ lashes: true }, ["lashes"]],
      [{ folds: true }, ["folds"]],
      [{ feet: "cloven" }, ["cloven", "dewclaw"]],
      [{ feet: "pads" }, ["footPad"]],
      [{ feet: "toes" }, ["toes"]],
      [{ mane: "throat" }, ["throatHair"]],
      [{ markings: "dorsal" }, ["dorsal"]],
      [{ horns: "spiral" }, ["horns"]],
      [{ horns: "scimitar" }, ["horns"]],
      [{ horns: "nasal" }, ["hornNose"]],
      [{ horns: "nasals" }, ["hornFront", "hornRear"]],
      [{ tusks: true, mouth: 1 }, ["tusks"]],
      [{ muzzleEnd: "pad", mouth: 1 }, ["fangs"]],
      [{ muzzleEnd: "pad", teeth: "incisors", mouth: 1 }, ["incisors"]],
      [{ trunk: true }, ["trunk"]],
      [{ mane: "crest" }, ["mane"]],
      [{ mane: "upright" }, ["mane"]],
      [{ mane: "ruff" }, ["mane"]],
      [{ horns: "short" }, ["horns"]],
      [{ horns: "curved" }, ["horns"]],
      [{ horns: "ossicones" }, ["horns"]],
      [{ whiskers: true }, ["whiskers"]],
      [{ muzzleEnd: "pad", tears: true }, ["tears"]],
      [{ udder: true }, ["udder"]],
      [{ markings: "stripes" }, ["markings"]],
    ] as const) {
      const f = await drawn({ modeled: true, ...props });
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      for (const part of parts) {
        assert.ok(keys(f).has(part), `${JSON.stringify(props)} ${part}`);
        assert.ok(!plain.has(part), part);
      }
    }
  });

  void test("each species names its own features", async () => {
    for (const [name, has, not] of [
      ["pig", ["disc", "cloven"], ["horns", "fleece", "hump"]],
      ["sheep", ["fleece", "horns", "cloven"], ["beard", "disc"]],
      ["goat", ["beard", "horns", "dorsal"], ["fleece", "hump"]],
      ["dromedary", ["hump", "footPad", "lashes", "throatHair"], ["cloven"]],
      ["hippopotamus", ["toes", "folds", "tusks"], ["hornFront", "cloven"]],
      ["white_rhinoceros", ["hornFront", "hornRear", "toes"], ["hornNose"]],
      ["horse", ["mane"], ["horns", "cloven"]],
      ["cow", ["horns", "udder", "cloven"], ["mane", "fleece"]],
      ["lion", ["mane", "whiskers", "nose"], ["horns"]],
      ["african_bush_elephant", ["trunk", "tusks", "toes"], ["horns"]],
      ["giraffe", ["horns", "cloven"], ["udder"]],
      ["cheetah", ["tears", "whiskers", "fangs"], ["mane"]],
      ["house_mouse", ["incisors", "whiskers"], ["fangs"]],
      ["rabbit", ["incisors", "whiskers"], ["fangs", "earTip"]],
      ["snowshoe_hare", ["incisors", "earTip"], ["fangs", "earTuft"]],
      ["canada_lynx", ["earTip", "earTuft", "cheekRuff", "fangs"], ["mane"]],
    ] as const) {
      const named = (JSON.parse(text(name)) as Asset).parts.map((p) => p.key);
      for (const part of has) {
        assert.ok(named.includes(part), `${name}.${part}`);
      }
      for (const part of not) {
        assert.ok(!named.includes(part), `${name}.${part}`);
      }
    }
  });

  void test("every species stands, sits, lies, bows, runs and grazes above the ground", async () => {
    for (const asset of SPECIES) {
      if (hangs(asset)) {
        for (const pose of POSES.slice(1)) {
          const said = errors(await drawn({ asset, pose }));
          assert.match(said.join(), /"hang" holds/, `${asset} ${pose}`);
        }
        for (const mood of ["calm", "alert", "afraid"]) {
          const f = await drawn({ asset, mood });
          assert.deepEqual(errors(f), [], `${asset} ${mood}`);
          const branch = partBox(f, "bark").y0;
          for (const part of ["body", "head", "tail", "ear"]) {
            const high = partBox(f, part).y1;
            assert.ok(high < branch, `${asset} ${mood} ${part} ${high}`);
          }
        }
        continue;
      }
      const ground = f0(await drawn({ asset }));
      for (const pose of POSES) {
        for (const mood of ["calm", "alert", "afraid"]) {
          const f = await drawn({ asset, pose, mood });
          assert.deepEqual(errors(f), [], `${asset} ${pose} ${mood}`);
          for (const part of ["body", "head", "tail", "ear"]) {
            if (part === "tail" && buildOf(asset).tail === "none") {
              continue;
            }
            const low = partBox(f, part).y0;
            assert.ok(
              low > ground - 0.06,
              `${asset} ${pose} ${mood} ${part} ${low} ${ground}`,
            );
          }
        }
      }
      // Grazing brings the mouth down to the ground, or a trunk.
      const down = partBox(
        await drawn({ asset, pose: "graze" }),
        buildOf(asset).trunk === true ? "trunk" : "head",
      ).y0;
      assert.ok(down < ground + 0.2, `${asset} ${down} ${ground}`);
    }
  });

  void test("a tail grows out of the body in every pose and mood", async () => {
    for (const asset of SPECIES) {
      for (const look of [
        ...(hangs(asset) ? [{}] : POSES.map((pose) => ({ pose }))),
        { mood: "alert" },
        { mood: "afraid" },
        { age: "young" },
      ]) {
        const f = await drawn({ asset, ...look });
        const body = partBox(f, "body");
        if (buildOf(asset).tail === "none") {
          assert.ok(!keys(f).has("tail"), asset);
          continue;
        }
        const tail = partBox(f, "tail");
        assert.ok(
          tail.x1 > body.x0 && tail.y1 > body.y0 && tail.y0 < body.y1,
          `${asset} ${JSON.stringify(look)}`,
        );
      }
    }
  });

  void test("on hooves and heavy feet, sitting is lying on folded legs", async () => {
    for (const asset of SPECIES.filter((n) => !hangs(n))) {
      const folds = buildOf(asset).feet !== "paws";
      const tops = [];
      for (const pose of ["stand", "sit", "lie"]) {
        tops.push(partBox(await drawn({ asset, pose }), "head").y1);
      }
      const [stand, sit, lie] = tops as [number, number, number];
      assert.ok(lie < stand, `${asset} lies lower than it stands`);
      assert.equal(Math.abs(sit - lie) < 1e-6, folds, `${asset} ${sit} ${lie}`);
    }
  });

  void test("a pace moves a side's two legs together, a trot and a walk do not", async () => {
    // How far each near foot has moved from standing.
    const moved = async (gait: string): Promise<readonly [number, number]> => {
      const at = async (stride: number, part: string): Promise<number> => {
        const b = partBox(
          await drawn({ asset: "dromedary", gait, stride }),
          part,
        );
        return b.x0 + b.x1;
      };
      return [
        (await at(0.75, "legFront")) - (await at(0.25, "legFront")),
        (await at(0.75, "legBack")) - (await at(0.25, "legBack")),
      ];
    };
    const [pf, pb] = await moved("pace");
    assert.ok(pf * pb > 0, `${pf} ${pb}`);
    const [tf, tb] = await moved("trot");
    assert.ok(tf * tb < 0, `${tf} ${tb}`);
  });

  /** The lowest point of each foot over a stride of a gait in a run. */
  const FEET = ["legFront", "legFrontFar", "legBack", "legBackFar"] as const;
  const PAWS = {
    legFront: "pawFront",
    legFrontFar: "pawFrontFar",
    legBack: "pawBack",
    legBackFar: "pawBackFar",
  } as const;

  /** What runs in each fast gait. */
  const RUNNERS = {
    gallop: ["horse", "plains_zebra", "polar_bear"],
    rotary: [
      "canada_lynx",
      "cat",
      "cheetah",
      "dog",
      "giraffe",
      "gray_wolf",
      "lion",
      "red_fox",
      "tiger",
    ],
    bound: ["house_mouse"],
    hop: ["rabbit", "snowshoe_hare"],
    singlefoot: ["african_bush_elephant"],
  } as const;

  void test("a whole count of a fast gait is what none is, standing and running", async () => {
    const shape = (f: Frame): string =>
      JSON.stringify(f.marks.map((m) => [m.key, exactMarkBox(m)]));
    for (const gait of FAST_GAITS) {
      for (const asset of RUNNERS[gait]) {
        for (const pose of ["stand", "run", "sit"]) {
          const at = async (stride: number): Promise<string> =>
            shape(await drawn({ asset, gait, pose, stride }));
          const rest = await at(0);
          assert.equal(await at(1), rest, `${asset} ${gait} ${pose} 1`);
          assert.equal(await at(3), rest, `${asset} ${gait} ${pose} 3`);
          assert.notEqual(await at(0.5), rest, `${asset} ${gait} ${pose}`);
        }
        // A leap begins and ends at rest, the fast gait not seen in it.
        assert.equal(
          shape(await drawn({ asset, gait })),
          shape(await drawn({ asset })),
          `${asset} ${gait}`,
        );
      }
    }
  });

  void test("each species runs in its own gait, all feet off the ground when they should be", async () => {
    // How many flights a stride has.
    const flights = { gallop: 1, rotary: 2, bound: 1, hop: 2, singlefoot: 0 };
    const n = 48;
    for (const gait of FAST_GAITS) {
      for (const asset of RUNNERS[gait]) {
        const ground = f0(await drawn({ asset }));
        const air: boolean[] = [];
        const down = new Map<string, boolean[]>();
        for (let i = 0; i < n; i += 1) {
          const f = await drawn({ asset, pose: "run", stride: i / n });
          assert.deepEqual(errors(f), [], asset);
          let any = false;
          for (const leg of FEET) {
            const { y0 } = partBox(f, leg);
            assert.ok(
              y0 > ground - 0.015,
              `${asset} ${leg} ${i}: ${ground - y0} under the ground`,
            );
            const on = y0 < ground + 0.004;
            any ||= on;
            down.set(leg, [...(down.get(leg) ?? []), on]);
          }
          air.push(!any);
        }
        const leaves = air.filter(
          (a, i) => a && air.at(i - 1) === false,
        ).length;
        assert.equal(leaves, flights[gait], `${asset} ${gait} flights`);
        // The feet come down in the order and for the time the gait says.
        for (const leg of FEET) {
          const { duty } = footfalls(gait)[PAWS[leg]];
          const on = down.get(leg)!.filter(Boolean).length / n;
          assert.ok(
            Math.abs(on - duty) < 0.08,
            `${asset} ${leg} ${on} ${duty}`,
          );
        }
        const fell = (leg: string): number =>
          down.get(leg)!.findIndex((d, i, all) => d && all.at(i - 1) === false);
        const lag = (a: string, b: string): number =>
          ((((fell(b) - fell(a)) / n) % 1) + 1) % 1;
        for (const leg of FEET) {
          const want =
            footfalls(gait)[PAWS[leg]].down - footfalls(gait).pawFront.down;
          const off = lag("legFront", leg) - (want - Math.floor(want));
          assert.ok(
            Math.abs(off - Math.round(off)) < 0.07,
            `${asset} ${leg} comes down ${off} of a stride from its time`,
          );
        }
      }
    }
  });

  void test("each species walks in the true order, hind then the fore of its side, two feet or more down", async () => {
    const n = 40;
    for (const asset of SPECIES) {
      const walk = buildOf(asset).walks as Walk | undefined;
      if (walk === undefined) {
        // It hops, or trots, at every speed.
        assert.ok(buildOf(asset).gait !== undefined, asset);
        continue;
      }
      // Hung, a foot is down when it is up at the branch.
      const hung = hangs(asset);
      const still = await drawn({ asset });
      const ground = hung ? -partBox(still, "legFront").y1 : f0(still);
      const down = new Map<string, boolean[]>();
      for (let i = 0; i < n; i += 1) {
        const f = await drawn(
          hung
            ? { asset, stride: 1 + i / n }
            : { asset, pose: "walk", stride: i / n },
        );
        assert.deepEqual(errors(f), [], asset);
        let on = 0;
        for (const leg of FEET) {
          const box = partBox(f, leg);
          const y0 = hung ? -box.y1 : box.y0;
          assert.ok(
            y0 > ground - 0.02,
            `${asset} ${leg} ${i}: ${ground - y0} under the ground`,
          );
          const stands = y0 < ground + 0.004;
          on += stands ? 1 : 0;
          down.set(leg, [...(down.get(leg) ?? []), stands]);
        }
        assert.ok(on >= 2, `${asset} ${i}: ${on} feet down`);
      }
      const fell = (leg: string): number =>
        down.get(leg)!.findIndex((d, i, all) => d && all.at(i - 1) === false);
      const falls = walkFalls(walk);
      for (const leg of FEET) {
        const { down: at, duty } = falls[PAWS[leg]];
        const on = down.get(leg)!.filter(Boolean).length / n;
        assert.ok(Math.abs(on - duty) < 0.12, `${asset} ${leg} ${on} ${duty}`);
        const off = (fell(leg) - fell("legBack")) / n - at;
        assert.ok(
          Math.abs(off - Math.round(off)) < 0.07,
          `${asset} ${leg} comes down ${off} of a stride from its time`,
        );
      }
    }
  });

  void test("a whole count of a walk is what none is, and a body without one walks as it did", async () => {
    const shape = (f: Frame): string =>
      JSON.stringify(f.marks.map((m) => [m.key, exactMarkBox(m)]));
    for (const asset of SPECIES.filter((n) => buildOf(n).walks !== undefined)) {
      const at = async (stride: number, pose: string): Promise<string> =>
        shape(await drawn({ asset, pose, stride }));
      if (hangs(asset)) {
        // It has one pose, walks on from it, and rests where it began.
        assert.equal(await at(1, "stand"), await at(2, "stand"), asset);
        assert.notEqual(await at(1.5, "stand"), await at(1, "stand"), asset);
        continue;
      }
      const held = await at(0, "walk");
      assert.equal(await at(1, "walk"), held, asset);
      assert.equal(await at(3, "walk"), held, asset);
      assert.notEqual(await at(0.5, "walk"), held, asset);
      // From standing it is eased into, and is the same walk after.
      assert.equal(await at(1, "stand"), await at(2, "stand"), asset);
      // A count left from a walk moves nothing of a body lying down.
      assert.equal(await at(2, "lie"), await at(0, "lie"), asset);
    }
    const build = { ...buildOf("dog") };
    delete build.walks;
    const plain = shape(await drawn({ ...build, stride: 0.6 }));
    assert.notEqual(plain, shape(await drawn({ asset: "dog", stride: 0.6 })));
  });

  void test("a hop lands the hind feet ahead of the fore", () => {
    const falls = footfalls("hop");
    // Where a foot prints, over the height of the legs: the middle of its
    // time down is when it is under its root, the hind a trunk behind.
    const print = (paw: "pawFront" | "pawFrontFar" | "pawBack"): number =>
      (falls[paw].down + falls[paw].duty / 2) * strideCovers("hop", true);
    const build = buildOf("rabbit");
    assert.equal(build.gait, "hop");
    const c = STANDARD_COMPONENTS.get("Quadruped")!;
    const a = c.anchors!(c.props.parse(build), {} as never);
    const [front, back] = [a.paw as Vec, a.rump as Vec];
    const tall = (a.saddle as Vec)[1] - front[1];
    assert.ok(
      print("pawBack") - (front[0] - back[0]) / tall > print("pawFront"),
    );
  });

  void test("a supple back bends through its run, and a heavy one does not", async () => {
    // How much the length of the body changes in a stride.
    const range = async (asset: string): Promise<number> => {
      const long = [];
      for (let i = 0; i < 12; i += 1) {
        const f = await drawn({ asset, pose: "run", stride: i / 12 });
        const b = partBox(f, "body");
        long.push(b.x1 - b.x0);
      }
      return Math.max(...long) / Math.min(...long) - 1;
    };
    const supple = await range("cheetah");
    assert.ok(supple > 0.1, `${supple}`);
    assert.ok((await range("horse")) < supple / 2);
    assert.ok((await range("african_bush_elephant")) < 0.02);
  });

  void test("what an ear or an older name stands for is pointed at where it shows, and not offered", () => {
    const c = STANDARD_COMPONENTS.get("Quadruped")!;
    for (const [asset, key, anchor] of [
      ["house_mouse", "legsFar", "legsFar"],
      ["brown_rat", "legsFar", "legsFar"],
      ["african_bush_elephant", "neck", "neck"],
    ] as const) {
      const s = JSON.parse(text(asset)) as Asset<SpeciesBody> & {
        parts: readonly { key: string; offered?: false }[];
      };
      const part = s.parts.find((p) => p.key === key);
      assert.equal(part?.offered, false, `${asset} keeps ${key}, unoffered`);
      const at = c.anchors!(c.props.parse(buildOf(asset)), {} as never)[anchor];
      assert.ok(at !== undefined, `${asset} ${anchor}`);
      const top = topAt(draw({ asset }), at);
      const shows = key === "legsFar" ? /legFrontFar|legsFar/ : /body|neck/;
      assert.match(top ?? "", shows, `${asset} ${key} ends on ${top}`);
    }
  });

  void test("what an animal sat up eats lies in its forepaws", () => {
    const c = STANDARD_COMPONENTS.get("Quadruped")!;
    for (const asset of [
      "brown_bear",
      "eastern_gray_squirrel",
      "giant_panda",
      "golden_hamster",
      "house_mouse",
    ]) {
      const props = { ...buildOf(asset), pose: "upright" };
      const at = c.anchors!(c.props.parse(props), {} as never)["held"];
      assert.ok(at !== undefined, asset);
      const top = topAt(draw({ asset, pose: "upright" }), at);
      assert.match(top ?? "", /legFront\/paw/, `${asset} holds on ${top}`);
    }
  });

  void test("forelegs splay to graze and lie ahead to bow", async () => {
    const spread = async (p: object): Promise<number> => {
      const f = await drawn({ modeled: true, feet: "hooves", ...p });
      const [a, b] = [partBox(f, "legFront"), partBox(f, "legFrontFar")];
      return Math.max(a.x1, b.x1) - Math.min(a.x0, b.x0);
    };
    const graze = { pose: "graze" };
    assert.ok(
      (await spread({ ...graze, forelegs: "splayed" })) >
        1.5 * (await spread(graze)),
    );
    const stands = await drawn({ asset: "hippopotamus" });
    const bows = await drawn({ asset: "hippopotamus", pose: "bow" });
    const foot = partBox(bows, "legFront");
    assert.ok(Math.abs(foot.y0 - f0(stands)) < 0.03);
    assert.ok(foot.x1 > partBox(stands, "legFront").x1, "its feet lie ahead");
  });

  void test("mouth opens the jaw as wide as gape, a hippopotamus's the widest", async () => {
    const open = async (asset: string): Promise<number> => {
      // How far the jaw turns about its hinge, in degrees.
      const at = async (mouth: number): Promise<number> => {
        const f = await drawn({ asset, mouth });
        const jaw = f.marks.find((m) => m.key.endsWith("/lowerJaw/jaw"))!;
        return (Math.atan2(jaw.matrix[1], jaw.matrix[0]) * 180) / Math.PI;
      };
      return (await at(0)) - (await at(1));
    };
    const hippo = await open("hippopotamus");
    for (const asset of ["pig", "sheep", "goat", "white_rhinoceros"]) {
      assert.ok(hippo > (await open(asset)), asset);
    }
  });

  void test("a young one has no beard and a small hump", async () => {
    assert.ok(!keys(await drawn({ asset: "goat", age: "young" })).has("beard"));
    const tall = async (p: object): Promise<number> => {
      const f = await drawn({ asset: "dromedary", ...p });
      const b = partBox(f, "body");
      return b.y1 - b.y0;
    };
    assert.ok((await tall({ age: "young" })) < (await tall({})));
  });

  void test("refuses in words, naming the prop", () => {
    for (const [props, prop, says] of [
      [{ humps: 1 }, "humps", /drawn on a modeled body: give "modeled": true/],
      [{ feet: "cloven" }, "feet", /give "modeled": true too/],
      [{ noseColor: "pink" }, "noseColor", /give "modeled": true too/],
      [{ modeled: true, head: "pointed" }, "head", /has a round head/],
      [{ pose: "graze" }, "pose", /modeled/],
      [{ gait: "gallop" }, "gait", /modeled/],
      [{ runs: "rotary" }, "runs", /give "modeled": true too/],
      [{ walks: { lag: 0.2, down: 0.6 } }, "walks", /give "modeled": true too/],
      [{ forelegs: "splayed" }, "forelegs", /give "modeled": true too/],
    ] as const) {
      const said = errors(draw(props));
      assert.equal(said.length, 1, JSON.stringify(props));
      assert.match(said[0]!, says);
      assert.ok(said[0]!.includes(prop), said[0]);
    }
  });
});

/** How low the legs reach: the ground. */
function f0(f: Frame): number {
  return Math.min(partBox(f, "legFront").y0, partBox(f, "legBack").y0);
}
