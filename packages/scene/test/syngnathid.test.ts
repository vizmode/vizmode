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
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  SYNGNATHID_MOODS,
  syngnathidAnchors,
  syngnathidBounds,
  syngnathidBuild,
  syngnathidFinTilts,
  syngnathidMeasures,
} from "../src/syngnathid.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["lined_seahorse", "leafy_seadragon"];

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
  const nodes = [{ id: "n", use: "Syngnathid", props }];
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
    { id: "n", use: "Syngnathid", props },
    {
      id: "c",
      use: "Callouts",
      props: { labels: [{ to: `n.${part}`, text: part }] },
    },
  ];
  await draw(nodes).pending;
  return errors(draw(nodes));
}

void suite("syngnathid", () => {
  void test("each species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Syngnathid");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Syngnathid!.includes(key), `${name} ${key}`);
      }
    }
  });

  void test("its rings and snout are the species' as counted", () => {
    // The lined seahorse's 11 trunk rings and 34 to 39 tail rings, its
    // snout about half its head's length; the leafy seadragon's 18 and
    // 41 to 44.
    const horse = syngnathidMeasures(syngnathidBuild(build("lined_seahorse")));
    assert.equal(horse["trunkRings"], 11);
    assert.ok(horse["tailRings"]! >= 34 && horse["tailRings"]! <= 39);
    assert.ok(Math.abs(horse["snoutOverHead"]! - 0.5) < 0.03);
    const dragon = syngnathidMeasures(
      syngnathidBuild(build("leafy_seadragon")),
    );
    assert.equal(dragon["trunkRings"], 18);
    assert.ok(dragon["tailRings"]! >= 41 && dragon["tailRings"]! <= 44);
    // Its trunk 25 to 42% of its length, its tail 45 to 69%.
    assert.ok(dragon["tail"]! >= 0.45 && dragon["tail"]! <= 0.69);
  });

  void test("each species draws its own parts in every mood", async () => {
    for (const asset of SPECIES) {
      const seahorse = asset === "lined_seahorse";
      for (const mood of Object.keys(
        SYNGNATHID_MOODS[seahorse ? "seahorse" : "seadragon"],
      )) {
        const f = await drawn({ asset, mood });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        const k = keys(f);
        for (const part of [
          "snout",
          "head",
          "eye",
          "body",
          "tail",
          "rings",
          "dorsalFin",
          "pectoralFin",
          "pectoralFinFar",
          "analFin",
        ]) {
          assert.ok(k.has(part), `${asset} ${mood} ${part}`);
        }
        assert.equal(k.has("coronet"), seahorse, `${asset} coronet`);
        assert.equal(k.has("pouch"), seahorse, `${asset} pouch`);
        assert.equal(k.has("leaves"), !seahorse, `${asset} leaves`);
        assert.equal(k.has("holdfast"), mood === "holding", `${asset} stem`);
        assert.ok(!k.has("eggs") && !k.has("young") && !k.has("prey"));
      }
    }
  });

  void test("the box holds still through a fin beat, a strike and every mood", async () => {
    for (const asset of SPECIES) {
      const still = box(await drawn({ asset, swim: 1, strike: 1 }));
      const moods =
        asset === "lined_seahorse" ? ["calm", "courting"] : ["calm"];
      for (const props of [
        { swim: 1.25, strike: 1.1 },
        { swim: 1.6, strike: 1.2 },
        ...moods.map((mood) => ({ mood, swim: 1, strike: 1 })),
      ]) {
        assert.deepEqual(
          box(await drawn({ asset, ...props })),
          still,
          `${asset} ${JSON.stringify(props)}`,
        );
      }
    }
  });

  void test("the box is what it draws: the stem, the eggs and the young only while drawn", () => {
    const horse = build("lined_seahorse");
    const rest = syngnathidBounds(syngnathidBuild(horse));
    const holding = syngnathidBounds(
      syngnathidBuild({ ...horse, mood: "holding" }),
    );
    // The stem reaches below the tail.
    assert.ok(holding[1] < rest[1], "the stem in the box when held");
    const born = syngnathidBounds(syngnathidBuild({ ...horse, brood: 2 }));
    assert.ok(born[2] > rest[2], "the young in the box once born");
    const full = syngnathidBounds(syngnathidBuild({ ...horse, brood: 1 }));
    assert.ok(full[2] <= born[2]);
  });

  void test("the male broods: eggs into a seahorse's pouch, under a seadragon's tail, then the young", async () => {
    for (const asset of SPECIES) {
      const seahorse = asset === "lined_seahorse";
      const going = keys(await drawn({ asset, brood: 0.5 }));
      assert.ok(going.has("eggs"), `${asset} eggs going`);
      const carried = keys(await drawn({ asset, brood: 1 }));
      // Inside the seahorse's pouch, out of sight; on the seadragon's tail.
      assert.equal(carried.has("eggs"), !seahorse, `${asset} eggs carried`);
      assert.ok(!carried.has("young"));
      const born = keys(await drawn({ asset, brood: 1.8 }));
      assert.ok(born.has("young"), `${asset} young`);
    }
  });

  void test("a part not drawn is named nowhere, saying why and when it shows", async () => {
    const eggs = await labelErrors(
      { asset: "lined_seahorse", brood: 1 },
      "eggs",
    );
    assert.equal(eggs.length, 1, eggs.join(" "));
    assert.match(eggs[0]!, /"n\.eggs" is not drawn now/);
    assert.match(eggs[0]!, /inside the pouch/);
    const pouch = await labelErrors({ asset: "leafy_seadragon" }, "pouch");
    assert.match(pouch[0]!, /glued under his tail/);
    const female = await labelErrors(
      { asset: "lined_seahorse", sex: "female" },
      "pouch",
    );
    assert.match(female[0]!, /a female seahorse has no brood pouch/);
    const prey = await labelErrors({ asset: "lined_seahorse" }, "prey");
    assert.match(prey[0]!, /"strike" counts strikes/);
    assert.deepEqual(
      await labelErrors({ asset: "lined_seahorse", strike: 0.1 }, "prey"),
      [],
    );
  });

  void test("what is not its form's is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(
      await refusal({ asset: "leafy_seadragon", mood: "holding" }),
      /a seadragon has no mood "holding": its tail does not wind round a stem/,
    );
    assert.match(
      await refusal({ form: "seadragon", grip: 1 }),
      /"grip".*seadragon's tail does not wind round one/,
    );
    assert.match(
      await refusal({ form: "seahorse", sex: "female", brood: 1 }),
      /"brood".*give "sex": "male"/,
    );
    assert.match(await refusal({ brood: 3 }), /"brood" runs from 0/);
    assert.match(
      await refusal({ proportions: { leaves: 1 } }),
      /"leaves".*a seahorse has none/,
    );
  });

  void test("a strike flicks the head up, and the dorsal fin's wave runs back down it", () => {
    const horse = build("lined_seahorse");
    const mouth = (strike: number) =>
      syngnathidAnchors(syngnathidBuild({ ...horse, strike }))["mouth"]!;
    // At the top of a strike, the mouth is raised.
    assert.ok(mouth(1.3)[1] > mouth(0)[1] + 0.05);
    // The ray leaning furthest toward the viewer lies further back a
    // moment later (Ashley-Ross 2002: front to back).
    const crest = (swim: number): number => {
      const t = syngnathidFinTilts(syngnathidBuild({ ...horse, swim }));
      return t.indexOf(Math.max(...t));
    };
    assert.ok(crest(1.15) > crest(1.1), `${crest(1.1)} ${crest(1.15)}`);
  });

  void test("facing left mirrors it", async () => {
    const r = box(await drawn({ asset: "lined_seahorse" }));
    const l = box(await drawn({ asset: "lined_seahorse", facing: "left" }));
    assert.ok(Math.abs(r[2] - r[0] - (l[2] - l[0])) < 1e-6);
  });
});
