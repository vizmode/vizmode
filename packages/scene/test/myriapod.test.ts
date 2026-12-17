import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  MYRIAPOD_MOODS,
  myriapodBuild,
  myriapodMeasures,
  myriapodSwinging,
} from "../src/myriapod.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["brown_centipede", "white_legged_snake_millipede"];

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

const scene = (nodes: Scene["nodes"]): Scene => ({
  name: "t",
  nodes,
  params: {},
  camera: {},
});

function draw(nodes: Scene["nodes"]): Frame {
  return evaluateScene(scene(nodes), STANDARD_COMPONENTS, shaper, {
    assets: PINS,
  });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  const nodes = [{ id: "n", use: "Myriapod", props }];
  await draw(nodes).pending;
  return draw(nodes);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const build = (name: string): Record<string, unknown> =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body.build;

async function labelErrors(
  props: Record<string, unknown>,
  part: string,
): Promise<string[]> {
  const nodes = [
    { id: "n", use: "Myriapod", props },
    {
      id: "c",
      use: "Callouts",
      props: { labels: [{ to: `n.${part}`, text: part }] },
    },
  ];
  await draw(nodes).pending;
  return errors(draw(nodes));
}

void suite("myriapod", () => {
  void test("each species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Myriapod");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Myriapod!.includes(key), `${name} ${key}`);
      }
    }
  });

  void test("a centipede has a pair of legs a ring, a millipede two, as counted", () => {
    // The brown centipede's 15 pairs; the snake millipede's 50 rings:
    // the collum without legs, three with one pair, 44 with two, the
    // last two without, 91 pairs (Wikipedia: around 100 pairs).
    const legs = (name: string) =>
      myriapodMeasures(myriapodBuild(build(name)))["legs"]! / 2;
    assert.equal(legs("brown_centipede"), 15);
    assert.equal(legs("white_legged_snake_millipede"), 91);
    // Width over length, as given: the centipede's 4 mm over 30.
    const m = myriapodMeasures(myriapodBuild(build("brown_centipede")));
    assert.ok(Math.abs(m["width"]! / 0.13 - 1) < 0.05, `${m["width"]}`);
  });

  void test("each species draws its own parts in every mood and view", async () => {
    for (const asset of SPECIES) {
      const centipede = asset === "brown_centipede";
      for (const view of ["above", "side"]) {
        for (const mood of Object.keys(
          MYRIAPOD_MOODS[centipede ? "centipede" : "millipede"],
        )) {
          const f = await drawn({ asset, view, mood });
          assert.deepEqual(errors(f), [], `${asset} ${view} ${mood}`);
          const k = keys(f);
          for (const part of ["head", "antennae", "body"]) {
            assert.ok(k.has(part), `${asset} ${view} ${mood} ${part}`);
          }
          assert.equal(k.has("forcipules"), centipede, `${asset} claws`);
          assert.equal(k.has("ultimateLegs"), centipede, `${asset} last legs`);
          assert.equal(k.has("telson"), !centipede, `${asset} telson`);
          // A coiled millipede's legs are inside the coil.
          assert.equal(
            k.has("legs"),
            mood !== "coiled",
            `${asset} ${mood} legs`,
          );
        }
      }
    }
  });

  void test("the box holds still through a step and every mood", async () => {
    for (const asset of SPECIES) {
      const still = box(await drawn({ asset }));
      const moods =
        asset === "brown_centipede"
          ? ["alert", "striking"]
          : ["alert", "coiled"];
      for (const props of [
        { crawl: 0.25 },
        { crawl: 1.6 },
        ...moods.map((mood) => ({ mood })),
      ]) {
        assert.deepEqual(
          box(await drawn({ asset, ...props })),
          still,
          `${asset} ${JSON.stringify(props)}`,
        );
      }
    }
  });

  void test("a centipede's wave of steps runs back along it, a millipede's forward", () => {
    // When each of the first legs on the left lifts into its swing: a
    // centipede's each after the one in front (Yasui and others 2017;
    // Ambe and others 2021), a millipede's each before it.
    const lifts = (form: string): number[] => {
      const at: number[] = [];
      for (let k = 0; k < 3; k++) {
        let c = 0;
        while (
          c < 1 &&
          !(
            myriapodSwinging(myriapodBuild({ form, crawl: 1 + c + 0.005 }))[
              k
            ]! &&
            !myriapodSwinging(myriapodBuild({ form, crawl: 1 + c - 0.005 }))[k]!
          )
        ) {
          c += 0.01;
        }
        at.push(c);
      }
      return at;
    };
    const c = lifts("centipede");
    assert.ok(c[0]! < c[1]! && c[1]! < c[2]!, `centipede ${c.join(" ")}`);
    const m = lifts("millipede");
    assert.ok(m[0]! > m[1]! && m[1]! > m[2]!, `millipede ${m.join(" ")}`);
  });

  void test("a centipede's left and right legs step half a step apart, a millipede's together", () => {
    const at = (form: string, crawl: number, side: 1 | -1) =>
      myriapodSwinging(myriapodBuild({ form, crawl }), side);
    assert.notDeepEqual(at("centipede", 1.3, 1), at("centipede", 1.3, -1));
    assert.deepEqual(at("centipede", 1.3, -1), at("centipede", 1.8, 1));
    assert.deepEqual(at("millipede", 1.3, -1), at("millipede", 1.3, 1));
  });

  void test("a coiled millipede's legs are named nowhere, saying when they show", async () => {
    const e = await labelErrors(
      { asset: "white_legged_snake_millipede", mood: "coiled" },
      "legs",
    );
    assert.equal(e.length, 1, e.join(" "));
    assert.match(e[0]!, /"n\.legs" is not drawn now/);
    assert.match(e[0]!, /inside the coil/);
    const far = await labelErrors({ asset: "brown_centipede" }, "legsFar");
    assert.match(far[0]!, /from above there is no near or far/);
    assert.deepEqual(
      await labelErrors({ asset: "brown_centipede", view: "side" }, "legsFar"),
      [],
    );
  });

  void test("what is not its form's is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(
      await refusal({ form: "millipede", open: 1 }),
      /"open".*venom claws.*millipede has none/,
    );
    assert.match(await refusal({ form: "centipede", coil: 1 }), /"coil"/);
    assert.match(
      await refusal({ form: "centipede", segments: 16 }),
      /always an odd number/,
    );
    assert.match(
      await refusal({ form: "millipede", mood: "coiled", crawl: 1 }),
      /"crawl".*does not walk/,
    );
    assert.match(
      await refusal({ form: "centipede", mood: "coiled" }),
      /a centipede has no mood "coiled", a millipede's/,
    );
  });

  void test("facing left mirrors it", async () => {
    const r = box(await drawn({ asset: "brown_centipede" }));
    const l = box(await drawn({ asset: "brown_centipede", facing: "left" }));
    assert.ok(Math.abs(r[2] - r[0] - (l[2] - l[0])) < 1e-6);
  });
});
