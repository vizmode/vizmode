/**
 * Pinniped: its species' contract, the parts each choice draws, its two
 * ways over the ground and its two strokes, counted to rest on whole
 * counts, its feet on the ground, and its refusals.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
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

const SPECIES = ["harbor_seal", "california_sea_lion", "walrus"];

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
    nodes: [{ id: "n", use: "Pinniped", props }],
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

const anchor = (f: Frame, name: string): readonly [number, number] =>
  f.nodes.get("n")!.anchors[name]!;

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

const drawing = (f: Frame): string =>
  drawingDigest([f.marks, f.nodes.get("n")!.box, f.nodes.get("n")!.anchors]);

void suite("pinniped", () => {
  void test("each species is an asset that keeps the contract, its body all build", async () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Pinniped");
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Pinniped!.includes(key), `${name} ${key}`);
      }
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      assert.deepEqual(errors(await drawn({ asset: name })), [], name);
    }
  });

  void test("a part is drawn, and named, only where the kind has it", async () => {
    for (const [name, has, not] of [
      [
        "harbor_seal",
        ["earOpening", "spots", "claws", "whiskers"],
        ["ear", "tusks", "crest", "folds"],
      ],
      [
        "california_sea_lion",
        ["ear", "crest", "whiskers"],
        ["earOpening", "tusks", "spots", "claws"],
      ],
      ["walrus", ["earOpening", "tusks", "folds"], ["ear", "spots", "crest"]],
    ] as const) {
      const k = keys(await drawn({ asset: name }));
      const named = (JSON.parse(text(name)) as Asset).parts.map((p) => p.key);
      for (const part of has) {
        assert.ok(k.has(part) && named.includes(part), `${name}.${part}`);
      }
      for (const part of not) {
        assert.ok(!k.has(part) && !named.includes(part), `${name}.${part}`);
      }
    }
  });

  void test("it lies, hauls out and swims without sinking into the ground", async () => {
    for (const asset of SPECIES) {
      for (const pose of ["haul", "lie"]) {
        for (const stride of pose === "haul" ? [0, 0.2, 0.45, 0.7, 0.9] : [0]) {
          for (const mood of ["calm", "alert", "calling", "resting"]) {
            const f = await drawn({ asset, pose, stride, mood });
            assert.deepEqual(errors(f), [], `${asset} ${pose} ${mood}`);
            for (const part of ["body", "head", "foreflipper"]) {
              const low = partBox(f, part).y0;
              assert.ok(
                low > -1.02,
                `${asset} ${pose} ${stride} ${part} ${low}`,
              );
            }
          }
        }
      }
    }
  });

  void test("a true seal hitches on its belly, its back arching, its hips down", async () => {
    const rest = await drawn({ asset: "harbor_seal" });
    const arched = await drawn({ asset: "harbor_seal", stride: 0.3 });
    assert.ok(anchor(arched, "back")[1] > anchor(rest, "back")[1] + 0.1);
    for (const stride of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const f = await drawn({ asset: "harbor_seal", stride });
      const moved = anchor(f, "tail")[1] - anchor(rest, "tail")[1];
      assert.ok(Math.abs(moved) < 0.06, `${stride} ${moved}`);
    }
    // Trailing: behind the body, where a turned one's are under it.
    assert.ok(anchor(rest, "hindflipper")[0] < partBox(rest, "body").x0 + 0.1);
  });

  void test("a sea lion and a walrus turn the hind flippers forward and step on all four", async () => {
    for (const asset of ["california_sea_lion", "walrus"]) {
      const f = await drawn({ asset });
      assert.ok(anchor(f, "hindflipper")[0] > partBox(f, "body").x0 + 0.3);
      // Up on its foreflippers, its chest clear of the ground.
      assert.ok(anchor(f, "nose")[1] > anchor(f, "tail")[1] + 0.8, asset);
      const a = await drawn({ asset, stride: 0.25 });
      const b = await drawn({ asset, stride: 0.75 });
      assert.notDeepEqual(anchor(a, "foreflipper"), anchor(b, "foreflipper"));
    }
  });

  void test("it swims by the flippers its kind swims by", async () => {
    const above = { pose: "swim", view: "above" };
    for (const [asset, fore] of [
      ["harbor_seal", false],
      ["walrus", false],
      ["california_sea_lion", true],
    ] as const) {
      const still = await drawn({ asset, ...above });
      const mid = await drawn({ asset, ...above, swim: 0.25 });
      const span = (f: Frame): number => {
        const b = partBox(f, "foreflipper");
        return b.y1 - b.y0;
      };
      const swung = Math.abs(anchor(mid, "tail")[1] - anchor(still, "tail")[1]);
      // Side to side from the hips, or both foreflippers out.
      assert.ok(fore ? swung < 0.01 : swung > 0.1, `${asset} ${swung}`);
      assert.equal(span(mid) > span(still) + 0.2, fore, asset);
    }
  });

  void test("hitches and strokes come back to rest at a whole number", async () => {
    assert.equal(
      drawing(await drawn({ asset: "harbor_seal", stride: 3 })),
      drawing(await drawn({ asset: "harbor_seal" })),
    );
    for (const asset of SPECIES) {
      for (const view of ["side", "above"]) {
        const p = { asset, pose: "swim", view };
        assert.equal(
          drawing(await drawn({ ...p, swim: 2 })),
          drawing(await drawn(p)),
        );
      }
    }
  });

  void test("calling opens its mouth, resting shuts its eyes, and a number wins", async () => {
    const calm = keys(await drawn({}));
    const calling = keys(await drawn({ mood: "calling" }));
    assert.ok(calm.has("mouth") && !calm.has("tongue"));
    assert.ok(calling.has("tongue") && calling.has("mouthOpen"));
    assert.ok(keys(await drawn({ mood: "resting" })).has("lid"));
    assert.ok(!keys(await drawn({ mood: "calling", mouth: 0 })).has("tongue"));
    assert.ok(!keys(await drawn({ mood: "resting", eyes: 1 })).has("lid"));
  });

  void test("facing left mirrors its anchors and its box", async () => {
    const r = await drawn({ asset: "walrus" });
    const l = await drawn({ asset: "walrus", facing: "left" });
    for (const name of ["nose", "tusks", "foreflipper", "tail"]) {
      assert.ok(Math.abs(anchor(r, name)[0] + anchor(l, name)[0]) < 1e-9, name);
      assert.equal(anchor(r, name)[1], anchor(l, name)[1], name);
    }
  });

  void test("a pose comes in by degrees", async () => {
    const y = async (amount: number): Promise<number> =>
      anchor(await drawn({ asset: "walrus", pose: "lie", amount }), "nose")[1];
    const [up, half, down] = [await y(0), await y(0.5), await y(1)];
    assert.ok(up > half && half > down, `${up} ${half} ${down}`);
  });

  void test("refuses in words, naming the prop", () => {
    for (const [props, prop, says] of [
      [{ pose: "stand" }, "pose", /a Pinniped's poses are haul, lie, swim/],
      [{ mood: "angry" }, "mood", /a Pinniped's moods are calm, alert/],
      [{ pose: "swim", stride: 0.5 }, "stride", /count strokes with "swim"/],
      [{ swim: 0.5 }, "swim", /give "pose": "swim"/],
      [{ view: "above" }, "view", /give "pose": "swim" or "lie"/],
    ] as const) {
      const said = errors(draw(props));
      assert.equal(said.length, 1, JSON.stringify(props));
      assert.match(said[0]!, says);
      assert.ok(said[0]!.includes(prop), said[0]);
    }
  });
});
