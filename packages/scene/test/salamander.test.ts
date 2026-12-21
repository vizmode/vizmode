import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import {
  SALAMANDER_MOODS,
  salamanderBuild,
  salamanderMeasures,
} from "../src/salamander.ts";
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

const SPECIES = ["fire_salamander", "smooth_newt", "axolotl"];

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

function draw(props: Record<string, unknown>): Frame {
  return evaluateScene(
    scene([{ id: "n", use: "Salamander", props }]),
    STANDARD_COMPONENTS,
    shaper,
    { assets: PINS },
  );
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const anchor = (f: Frame, name: string): readonly [number, number] =>
  f.nodes.get("n")!.anchors[name]!;

const build = (name: string): Record<string, unknown> =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body.build;

void suite("salamander", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Salamander");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Salamander!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "s", use: "Salamander", props: { asset: "axolotl" } }],
      }),
      ["axolotl"],
    );
  });

  void test("the drawing measures what was measured, over the snout-vent length", () => {
    // Fire salamander, females from Despotovac (Kalezić and others
    // 2000): tail 73.10 and head width 21.56 over a snout-vent length
    // of 116.86 mm. Smooth newt, metamorphic males (Djorović and
    // Kalezić 1996): tail 41.92 and head width 5.92 over 39.15 mm.
    for (const [name, tail, head] of [
      ["fire_salamander", 73.1 / 116.86, 21.56 / 116.86],
      ["smooth_newt", 41.92 / 39.15, 5.92 / 39.15],
    ] as const) {
      const m = salamanderMeasures(salamanderBuild(build(name)));
      const t = m.tail / m.svl;
      const w = m.headWidth / m.svl;
      assert.ok(Math.abs(t / tail - 1) < 0.03, `${name} tail ${t}`);
      assert.ok(Math.abs(w / head - 1) < 0.05, `${name} head ${w}`);
    }
  });

  void test("each species draws its own parts, from the side and above, in every mood", async () => {
    for (const asset of SPECIES) {
      for (const view of ["side", "above"]) {
        for (const mood of SALAMANDER_MOODS) {
          const f = await drawn({ asset, view, mood });
          assert.deepEqual(errors(f), [], `${asset} ${view} ${mood}`);
          const k = keys(f);
          for (const part of [
            "head",
            "body",
            "tail",
            "foreleg",
            "hindleg",
            "forelegFar",
            "hindlegFar",
            "toes",
            "eye",
          ]) {
            assert.ok(k.has(part), `${asset} ${view} ${mood} ${part}`);
          }
          assert.equal(k.has("gills"), asset === "axolotl", `${asset} gills`);
          assert.equal(
            k.has("parotoids"),
            asset === "fire_salamander",
            `${asset} parotoids`,
          );
          assert.equal(
            k.has("fin"),
            asset !== "fire_salamander" && view === "side",
            `${asset} ${view} fin`,
          );
        }
      }
    }
  });

  void test("the box holds still through a walk and a swim", async () => {
    for (const asset of SPECIES) {
      const still = box(await drawn({ asset }));
      for (const props of [
        { stride: 0.25 },
        { stride: 1.6 },
        { mood: "alert", stride: 0.75 },
        { mood: "swimming" },
        { mood: "swimming", swim: 0.4 },
      ]) {
        assert.deepEqual(
          box(await drawn({ asset, ...props })),
          still,
          `${asset} ${JSON.stringify(props)}`,
        );
      }
    }
  });

  void test("walking, the trunk bends as a standing wave; swimming, a wave runs down the tail", async () => {
    const at = async (props: Record<string, unknown>) => {
      const f = await drawn({
        asset: "fire_salamander",
        view: "above",
        ...props,
      });
      const nose = anchor(f, "nose");
      const tail = anchor(f, "tail");
      const back = anchor(f, "back");
      // How far the middle of the trunk stands off the line from the
      // snout to the vent, to one side or the other.
      const vent = anchor(f, "vent");
      const side = (p: readonly [number, number]) =>
        ((vent[0] - nose[0]) * (p[1] - nose[1]) -
          (vent[1] - nose[1]) * (p[0] - nose[0])) /
        Math.hypot(vent[0] - nose[0], vent[1] - nose[1]);
      return { back: side(back), tail: side(tail) };
    };
    const a = await at({ stride: 0.25 });
    const b = await at({ stride: 0.75 });
    assert.ok(Math.abs(a.back) > 0.02, `bent ${a.back}`);
    assert.ok(Math.sign(a.back) === -Math.sign(b.back), `${a.back} ${b.back}`);
    // Through a tail beat the tip swings from side to side.
    const s0 = await at({ mood: "swimming", swim: 0.25 });
    const s1 = await at({ mood: "swimming", swim: 0.75 });
    assert.ok(
      Math.sign(s0.tail) === -Math.sign(s1.tail),
      `${s0.tail} ${s1.tail}`,
    );
  });

  void test("the near forefoot and the far hind foot step together", async () => {
    const feet = async (stride: number) => {
      const f = await drawn({ asset: "fire_salamander", stride });
      return anchor(f, "foot")[0];
    };
    // The near forefoot is ahead at a quarter step and behind at three.
    assert.ok((await feet(0.25)) > (await feet(0.75)));
  });

  void test("a gilled salamander's gills and fin shrink away through metamorphosis, then are not named", async () => {
    const label = (props: Record<string, unknown>, part: string) =>
      evaluateScene(
        scene([
          { id: "n", use: "Salamander", props },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: `n.${part}`, text: part }] },
          },
        ]),
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const errs = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      return errors(label(props, part));
    };
    const ax = { asset: "axolotl" };
    assert.deepEqual(await errs(ax, "gills"), []);
    assert.deepEqual(await errs({ ...ax, metamorphose: 0.5 }, "gills"), []);
    for (const part of ["gills", "fin"]) {
      const e = await errs({ ...ax, metamorphose: 1 }, part);
      assert.equal(e.length, 1, `${part} ${e.join(" ")}`);
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, /"metamorphose"/);
    }
    const fin = await errs({ ...ax, view: "above" }, "fin");
    assert.match(fin[0]!, /seen from above, .*it shows from the side/);
    const half = keys(await drawn({ ...ax, metamorphose: 1 }));
    assert.ok(!half.has("gills") && !half.has("fin"));
    assert.ok(half.has("grooves"));
  });

  void test("what a salamander cannot do is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn({ asset: "fire_salamander", ...props })).join(" ");
    assert.match(await refusal({ swim: 1 }), /"swim".*"mood": "swimming"/);
    assert.match(
      await refusal({ mood: "swimming", stride: 1 }),
      /"stride".*count "swim"/,
    );
    assert.match(
      await refusal({ metamorphose: 0.5 }),
      /"metamorphose".*"gills": true/,
    );
    assert.match(await refusal({ wavy: true }), /"wavy".*"fin": "back"/);
    assert.match(await refusal({ mood: "swim" }), /no mood "swim".*swimming/);
  });

  void test("facing left mirrors the salamander", async () => {
    const r = await drawn({ asset: "axolotl" });
    const l = await drawn({ asset: "axolotl", facing: "left" });
    const [x0, y0, x1, y1] = box(r);
    const [lx0, ly0, lx1, ly1] = box(l);
    assert.ok(Math.abs(lx0 + x1) < 1e-6 && Math.abs(lx1 + x0) < 1e-6);
    assert.ok(Math.abs(ly0 - y0) < 1e-6 && Math.abs(ly1 - y1) < 1e-6);
    const m = anchor(r, "gills");
    const ml = anchor(l, "gills");
    assert.ok(Math.abs(m[0] + ml[0]) < 1e-6 && Math.abs(m[1] - ml[1]) < 1e-6);
  });

  void test("a newt's life: an egg in its leaf, a gilled larva whose forelegs grow first, an eft, an adult", async () => {
    const at = async (stage: number | string) =>
      drawn({ asset: "smooth_newt", stage });
    const egg = await at("egg");
    assert.deepEqual(errors(egg), []);
    for (const k of ["egg", "embryo", "leaf"]) {
      assert.ok(keys(egg).has(k), k);
    }
    assert.ok(!keys(egg).has("head"));
    const larva = keys(await at("larva"));
    assert.ok(larva.has("gills") && larva.has("fin") && larva.has("balancers"));
    assert.ok(!larva.has("foreleg") && !larva.has("hindleg"));
    const growing = keys(await at(1.25));
    assert.ok(growing.has("foreleg") && !growing.has("hindleg"));
    assert.ok(!growing.has("balancers"));
    const eft = keys(await at("eft"));
    assert.ok(eft.has("foreleg") && eft.has("hindleg"));
    assert.ok(!eft.has("gills") && !eft.has("fin"));
    // Grown is the newt as it is drawn with no stage, and one box holds all.
    const grown = await at("adult");
    const plain = await drawn({ asset: "smooth_newt" });
    assert.deepEqual(grown.marks, plain.marks);
    for (const f of [egg, await at(1.5), await at("eft"), grown]) {
      assert.deepEqual(box(f), box(plain));
      const [x0, y0, x1, y1] = box(f);
      for (const m of f.marks) {
        const b = exactMarkBox(m);
        assert.ok(
          b.x0 >= x0 - 0.02 &&
            b.x1 <= x1 + 0.02 &&
            b.y0 >= y0 - 0.02 &&
            b.y1 <= y1 + 0.02,
          m.key,
        );
      }
    }
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(
      await refusal({ asset: "axolotl", stage: "egg" }),
      /"stage": .*"young"/,
    );
    assert.match(
      await refusal({ asset: "smooth_newt", stage: 1.2, stride: 0.5 }),
      /"stride": .*legs are still growing until "stage" 1.6/,
    );
    assert.match(
      await refusal({ asset: "smooth_newt", stage: 0, mood: "alert" }),
      /"mood": an egg lies still/,
    );
  });

  void test("an axolotl's foreleg grows back by the study's days, from a cut to a whole leg", async () => {
    const at = async (regrow: number, more: Record<string, unknown> = {}) =>
      drawn({ asset: "axolotl", regrow, ...more });
    for (const view of [{}, { view: "above" }, { close: "leg" }]) {
      // Open, closed over, no growth to day 10; then a bud, and at day 28
      // of 35 the fingers.
      for (const [g, part] of [
        [0, "wound"],
        [0.1, "woundEpidermis"],
        [0.27, "woundEpidermis"],
        [0.3, "blastema"],
        [0.7, "blastema"],
        [0.9, "newArm"],
      ] as const) {
        const f = await at(g, view);
        assert.deepEqual(errors(f), [], `${g}`);
        const k = keys(f);
        for (const p of ["wound", "woundEpidermis", "blastema", "newArm"]) {
          assert.equal(k.has(p), p === part, `${g} ${p}`);
        }
      }
    }
    // The new tissue only lengthens, and whole it is the leg never cut.
    const reach = async (g: number): Promise<number> =>
      Math.max(
        ...(await at(g, { close: "leg" })).marks
          .filter((m) => m.key.split("/").includes("foreleg"))
          .map((m) => exactMarkBox(m).x1),
      );
    let last = -Infinity;
    for (const g of [0.3, 0.45, 0.6, 0.75, 0.85, 0.95, 1]) {
      const now = await reach(g);
      assert.ok(now > last, `${g}`);
      last = now;
    }
    assert.deepEqual(
      (await at(1)).marks,
      (await drawn({ asset: "axolotl" })).marks,
    );
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(
      await refusal({ asset: "fire_salamander", regrow: 0.5 }),
      /"regrow": .*has no gills/,
    );
    assert.match(
      await refusal({ asset: "axolotl", regrow: 0.5, metamorphose: 1 }),
      /"metamorphose": .*regrows far less well/,
    );
    assert.match(
      await refusal({ asset: "axolotl", close: "leg" }),
      /"close": .*give "regrow"/,
    );
  });
});
