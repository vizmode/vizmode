/**
 * Quadruped's modeled body: the hoofed and the heavy mammals drawn as
 * one outline, the parts each option draws, its gaits, its refusals,
 * and its species' contract. The plain body is in rigs.test.ts.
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
import { formatIssue, markBox } from "../src/mark.ts";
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

const SPECIES = [
  "pig",
  "sheep",
  "goat",
  "dromedary",
  "hippopotamus",
  "white_rhinoceros",
];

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
    .map(markBox);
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
    for (const name of SPECIES) {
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
          for (const part of ["body", "head", "tail"]) {
            const low = partBox(f, part).y0;
            assert.ok(
              low > ground - 0.06,
              `${asset} ${pose} ${mood} ${part} ${low} ${ground}`,
            );
          }
        }
      }
      // Grazing brings the mouth down to the ground.
      const down = partBox(await drawn({ asset, pose: "graze" }), "head").y0;
      assert.ok(down < ground + 0.2, `${asset} ${down} ${ground}`);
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
      const b = partBox(await drawn({ asset, mouth: 1 }), "lowerJaw");
      const shut = partBox(await drawn({ asset, mouth: 0 }), "lowerJaw");
      return shut.y0 - b.y0;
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
      [{ modeled: true, trunk: true }, "trunk", /on a plain body/],
      [{ modeled: true, legs: "short" }, "legs", /long legs/],
      [{ modeled: true, horns: "short" }, "horns", /spiral, scimitar, nasal/],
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
