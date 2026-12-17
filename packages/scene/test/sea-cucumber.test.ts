import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  ECHINODERM_MOODS,
  echinodermBounds,
  echinodermBuild,
  echinodermMeasures,
} from "../src/echinoderm.ts";
import { evaluateScene } from "../src/evaluate.ts";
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

const SPECIES = ["japanese_sea_cucumber", "orange_footed_sea_cucumber"];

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
  const nodes = [{ id: "n", use: "Echinoderm", props }];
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
    { id: "n", use: "Echinoderm", props },
    {
      id: "c",
      use: "Callouts",
      props: { labels: [{ to: `n.${part}`, text: part }] },
    },
  ];
  await draw(nodes).pending;
  return errors(draw(nodes));
}

void suite("sea cucumber", () => {
  void test("each species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Echinoderm");
      assert.equal(s.body.build["form"], "cucumber");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Echinoderm!.includes(key), `${name} ${key}`);
      }
    }
  });

  void test("the drawing keeps the proportions it was given", () => {
    for (const name of SPECIES) {
      const p = build(name)["proportions"] as Record<string, number>;
      const m = echinodermMeasures(echinodermBuild(build(name)));
      assert.ok(
        Math.abs(m["width"]! / p["width"]! - 1) < 0.03,
        `${name} width`,
      );
      assert.ok(
        Math.abs(m["height"]! / p["height"]! - 1) < 0.03,
        `${name} height`,
      );
    }
  });

  void test("each species draws its own parts in every mood and view", async () => {
    for (const asset of SPECIES) {
      for (const view of ["side", "above", "below"]) {
        for (const mood of Object.keys(ECHINODERM_MOODS.cucumber)) {
          const f = await drawn({ asset, view, mood });
          assert.deepEqual(errors(f), [], `${asset} ${view} ${mood}`);
          const k = keys(f);
          // A sole's feet are under it, out of sight from above.
          assert.equal(
            k.has("tubeFeet"),
            asset !== "japanese_sea_cucumber" || view !== "above",
            `${asset} ${view} ${mood} feet`,
          );
          assert.equal(
            k.has("tentacles"),
            mood !== "contracted",
            `${asset} ${view} ${mood} tentacles`,
          );
          assert.equal(
            k.has("papillae"),
            asset === "japanese_sea_cucumber",
            `${asset} papillae`,
          );
          assert.ok(!k.has("gut") && !k.has("arms"), `${asset} ${view}`);
        }
      }
      const cut = await drawn({ asset, section: "along" });
      assert.deepEqual(errors(cut), [], `${asset} cut`);
      for (const part of [
        "bodyWall",
        "calcareousRing",
        "polianVesicle",
        "intestine",
        "cloaca",
        "respiratoryTrees",
        "gonad",
      ]) {
        assert.ok(keys(cut).has(part), `${asset} cut ${part}`);
      }
    }
  });

  void test("the box holds still as it crawls, feeds, draws in and eviscerates", async () => {
    for (const asset of SPECIES) {
      const still = box(await drawn({ asset }));
      for (const props of [
        { crawl: 0.3 },
        { crawl: 1.7 },
        { mood: "feeding", feed: 2.5 },
        { mood: "contracted" },
      ]) {
        assert.deepEqual(
          box(await drawn({ asset, ...props })),
          still,
          `${asset} ${JSON.stringify(props)}`,
        );
      }
    }
  });

  void test("the box is what it draws: the gut only once thrown out", async () => {
    // At eviscerate 0 the box is the body's and tentacles' alone, as a
    // sea cucumber's that never eviscerates; thrown out, it takes the
    // gut in.
    const jp = { asset: "japanese_sea_cucumber" };
    const still = box(await drawn(jp));
    assert.deepEqual(box(await drawn({ ...jp, eviscerates: "none" })), still);
    for (const props of [{ mood: "feeding" }, { crawl: 0.4 }]) {
      assert.deepEqual(box(await drawn({ ...jp, ...props })), still);
    }
    const bounds = (props: Record<string, unknown>) =>
      echinodermBounds(echinodermBuild({ ...build(jp.asset), ...props }));
    const rest = bounds({});
    const out = bounds({ eviscerate: 1 });
    assert.ok(out[0] < rest[0] - 0.5, `${out[0]} ${rest[0]}`);
    // Drawn in as it throws the gut out behind, it reaches no further forward.
    assert.ok(out[2] <= rest[2] + 1e-9);
  });

  void test("the gut is thrown out through the end the species uses, and named only then", async () => {
    const jp = { asset: "japanese_sea_cucumber" };
    for (const part of ["gut", "respiratoryTrees"]) {
      const e = await labelErrors(jp, part);
      assert.equal(e.length, 1, `${part} ${e.join(" ")}`);
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, /"eviscerate"/);
      assert.deepEqual(await labelErrors({ ...jp, eviscerate: 0.8 }, part), []);
    }
    // Through the anus, behind: the gut lies to the left of a sea
    // cucumber facing right; through the torn front, to the right, and
    // its tentacles go with it.
    const at = async (props: Record<string, unknown>) =>
      (await drawn({ form: "cucumber", eviscerate: 1, ...props })).nodes.get(
        "n",
      )!.anchors;
    const back = await at({ eviscerates: "back" });
    const front = await at({ eviscerates: "front" });
    // Its body's middle, as the anus, facing away, is not drawn.
    assert.ok(back["gut"]![0] < back["center"]![0]);
    assert.ok(front["gut"]![0] > front["center"]![0]);
    assert.ok(back["anus"] === undefined && front["anus"] === undefined);
    assert.ok(front["tentacles"] === undefined);
    const tentacles = await labelErrors(
      { form: "cucumber", eviscerates: "front", eviscerate: 1 },
      "tentacles",
    );
    assert.match(tentacles[0]!, /torn front/);
  });

  void test("a sole and its feet are not named from above, saying where they show", async () => {
    for (const part of ["sole", "tubeFeet"]) {
      const e = await labelErrors(
        { asset: "japanese_sea_cucumber", view: "above" },
        part,
      );
      assert.match(
        e[0]!,
        /seen from above, .*it shows from the side and from below/,
        part,
      );
    }
  });

  void test("a species no source saw eviscerating is refused it in words", async () => {
    const e = errors(
      await drawn({ asset: "orange_footed_sea_cucumber", eviscerate: 1 }),
    ).join(" ");
    assert.match(e, /"eviscerate".*"eviscerates": "none".*a source/);
    const gut = await labelErrors(
      { asset: "orange_footed_sea_cucumber" },
      "gut",
    );
    assert.match(gut[0]!, /"eviscerates": "none".*"section": "along"/);
  });

  void test("feeding pushes one tentacle at a time into the mouth", async () => {
    const tip = async (feed: number) =>
      (
        await drawn({
          asset: "orange_footed_sea_cucumber",
          mood: "feeding",
          feed,
        })
      ).marks
        .filter((m) => m.key.includes("tentacles/t0/stalk"))
        .map((m) => JSON.stringify(m))
        .join();
    // Tentacle 0 is pushed in through the first count, still through
    // the second, when the next one is.
    assert.notEqual(await tip(0.5), await tip(0));
    assert.equal(await tip(1.5), await tip(0));
  });

  void test("what is not a sea cucumber's is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(await refusal({ form: "star", tentacles: 10 }), /"tentacles"/);
    assert.match(
      await refusal({ form: "urchin", eviscerate: 1 }),
      /"eviscerate"/,
    );
    assert.match(await refusal({ form: "cucumber", chew: 1 }), /"chew"/);
  });
});
