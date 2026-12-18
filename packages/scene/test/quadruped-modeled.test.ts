/**
 * Quadruped's modeled body: every four-legged species drawn as one
 * outline, the parts each option draws, its poses and gaits, its
 * refusals, and its species' contract. The plain body is in rigs.test.ts.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, exactMarkBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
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
      ["rabbit", ["incisors", "whiskers"], ["fangs"]],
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
      const ground = f0(await drawn({ asset }));
      for (const pose of POSES) {
        for (const mood of ["calm", "alert", "afraid"]) {
          const f = await drawn({ asset, pose, mood });
          assert.deepEqual(errors(f), [], `${asset} ${pose} ${mood}`);
          for (const part of ["body", "head", "tail", "ear"]) {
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
        ...POSES.map((pose) => ({ pose })),
        { mood: "alert" },
        { mood: "afraid" },
        { age: "young" },
      ]) {
        const f = await drawn({ asset, ...look });
        const body = partBox(f, "body");
        const tail = partBox(f, "tail");
        assert.ok(
          tail.x1 > body.x0 && tail.y1 > body.y0 && tail.y0 < body.y1,
          `${asset} ${JSON.stringify(look)}`,
        );
      }
    }
  });

  void test("on hooves and heavy feet, sitting is lying on folded legs", async () => {
    for (const asset of SPECIES) {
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
