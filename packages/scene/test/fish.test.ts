import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { intersects } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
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

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const FISH = [
  "goldfish",
  "atlantic_salmon",
  "clownfish",
  "great_white_shark",
  "european_plaice",
];

const PINS: AssetTable = Object.fromEntries(
  [...FISH, "red_fox"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Fish"): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use, props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(
  props: Record<string, unknown>,
  use = "Fish",
): Promise<Frame> {
  await draw(props, use).pending;
  return draw(props, use);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** Every key a drawing holds, at any depth. */
function keys(f: Frame): Set<string> {
  return new Set(f.marks.flatMap((m) => m.key.split("/")));
}

/** A node's mark keys: what transitions match on. */
function marks(f: Frame): Set<string> {
  return new Set(f.marks.map((m) => m.key));
}

function anchor(f: Frame, name: string): Vec {
  return f.nodes.get("n")!.anchors[name]!;
}

const SHARK = {
  rays: false,
  gills: "slits",
  mouthAt: "under",
  tail: "lunate",
  dorsal: "double",
  teeth: true,
};

void suite("Fish", () => {
  void test("draws a bony fish's parts, each keyed by its plain name", () => {
    const f = draw({});
    assert.deepEqual(errors(f), []);
    const k = keys(f);
    for (const part of [
      "body",
      "head",
      "eye",
      "mouth",
      "gillCover",
      "lateralLine",
      "dorsalFin",
      "pectoralFin",
      "pelvicFin",
      "analFin",
      "tailFin",
    ]) {
      assert.ok(k.has(part), part);
    }
    for (const part of ["gillSlits", "dorsalFin2", "adiposeFin", "barbels"]) {
      assert.ok(!k.has(part), part);
    }
    // Every part it lists for a species is one of these.
    const listed = new Set(PLAN_PARTS.Fish!.map(([key]) => key));
    for (const part of ["gillCover", "dorsalFin", "tailFin"]) {
      assert.ok(listed.has(part));
    }
  });

  void test("its options draw what varies across fish", () => {
    const shark = keys(draw(SHARK));
    assert.ok(shark.has("gillSlits") && !shark.has("gillCover"));
    assert.ok(shark.has("dorsalFin2"));
    // Stiff fins carry no rays.
    assert.ok(![...shark].some((k) => /^ray\d+$/.test(k)));
    assert.ok([...keys(draw({}))].some((k) => /^ray\d+$/.test(k)));
    assert.ok(keys(draw({ adipose: true })).has("adiposeFin"));
    assert.ok(keys(draw({ barbels: true })).has("barbels"));
    assert.ok(!keys(draw({ pelvic: "none" })).has("pelvicFin"));
    assert.ok(!keys(draw({ lateralLine: false })).has("lateralLine"));
    // A tuna's finlets, counted, above and below before the tail.
    const tuna = keys(draw({ finlets: 7 }));
    assert.ok(tuna.has("top6") && tuna.has("bottom6") && !tuna.has("top7"));
    assert.ok(!keys(draw({})).has("finlets"));
    // A flatfish shows both eyes on its upper side.
    const flat = keys(draw({ body: "flat", dorsal: "long", anal: "long" }));
    assert.ok(flat.has("eye") && flat.has("eyeUpper"));
    for (const [markings, mark] of [
      ["bars", "bar2"],
      ["stripes", "stripe2"],
      ["spots", "spot19"],
    ] as const) {
      assert.ok(keys(draw({ markings })).has(mark), markings);
    }
    assert.ok(keys(draw({ markings: "spots", marks: 5 })).has("spot4"));
    assert.ok(!keys(draw({ markings: "spots", marks: 5 })).has("spot5"));
    // Each body and tail draws, and changes the drawing.
    const seen = new Set<string>();
    for (const body of ["fusiform", "deep", "elongate", "flat"]) {
      for (const tail of [
        "forked",
        "rounded",
        "truncate",
        "lunate",
        "heterocercal",
      ]) {
        const f = draw({ body, tail });
        assert.deepEqual(errors(f), [], `${body} ${tail}`);
        seen.add(
          JSON.stringify(f.marks.find((m) => m.key.endsWith("tailFin/fin"))),
        );
      }
    }
    assert.equal(seen.size, 20);
  });

  void test("swimming beats the tail, at rest on whole tailbeats", () => {
    const rest = draw({});
    const tip = (f: Frame) => anchor(f, "tail");
    assert.deepEqual(draw({ swim: 3 }).marks, rest.marks);
    // A quarter beat swings the tail toward you: seen from the side it
    // is foreshortened, its tip nearer the body, never raised or lowered.
    const swung = draw({ swim: 3.25 });
    assert.ok(tip(swung)[0] > tip(rest)[0] + 0.1);
    assert.ok(Math.abs(tip(swung)[1] - tip(rest)[1]) < 1e-9);
    // The pectoral fin rows as it swims.
    assert.notDeepEqual(anchor(swung, "pectoral"), anchor(rest, "pectoral"));
    // Its keys, which transitions match on, hold through a beat.
    assert.deepEqual(marks(swung), marks(rest));
  });

  void test("each mood changes the body as a fish's does, and a number given wins", () => {
    const calm = draw({});
    const alert = draw({ mood: "alert" });
    const feeding = draw({ mood: "feeding" });
    const fleeing = draw({ mood: "fleeing" });
    for (const f of [alert, feeding, fleeing]) {
      assert.deepEqual(errors(f), []);
      // Nothing calm draws goes missing in a mood.
      for (const k of marks(calm)) {
        assert.ok(marks(f).has(k), k);
      }
    }
    // Alert raises the dorsal fin; fleeing clamps it down.
    const dorsal = (f: Frame) => anchor(f, "dorsal")[1];
    assert.ok(dorsal(alert) > dorsal(calm));
    assert.ok(dorsal(fleeing) < dorsal(calm));
    // Feeding opens the mouth and flares the gill covers; fleeing leaves a wake.
    assert.ok(keys(feeding).has("gape") && keys(feeding).has("gills"));
    assert.ok(!keys(calm).has("gape"));
    assert.ok(keys(fleeing).has("wake"));
    // A number given wins over the mood's.
    assert.ok(!keys(draw({ mood: "feeding", feed: 0 })).has("gape"));
    assert.ok(keys(draw({ mouth: 1 })).has("gape"));
    // A shark's teeth show when it opens its mouth, and its stiff fins
    // neither fold nor rise.
    assert.ok(keys(draw({ ...SHARK, mood: "feeding" })).has("teeth"));
    assert.deepEqual(
      anchor(draw({ ...SHARK, mood: "fleeing" }), "dorsal"),
      anchor(draw(SHARK), "dorsal"),
    );
    // The layout box is the calm fish's, whatever it does.
    const box = calm.nodes.get("n")!.box;
    for (const f of [alert, feeding, fleeing, draw({ swim: 0.3 })]) {
      assert.deepEqual(f.nodes.get("n")!.box, box);
    }
  });

  void test("its wake is drawn, so labels keep off it", async () => {
    // Not light spilling past the drawing, which labels may cover: water
    // the fish disturbed, as much its drawing as its fins.
    const scene: Scene = {
      name: "t",
      nodes: [
        {
          id: "n",
          use: "Fish",
          props: { asset: "goldfish", mood: "fleeing", swim: 0.6 },
          place: [{ center: [0, 0.6] }, { width: 6 }],
        },
        {
          id: "c",
          use: "Callouts",
          props: {
            labels: PLAN_PARTS.Fish!.filter(([k]) =>
              keys(draw({ asset: "goldfish" })).has(k),
            ).map(([k, name]) => ({ to: `n.${k}`, text: name })),
            around: "n",
          },
        },
      ],
      params: {},
      camera: {},
    };
    const run = () =>
      evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
    await run().pending;
    const f = run();
    const wake = f.marks.filter((m) => m.key.includes("/wake/"));
    assert.equal(wake.length, 3);
    assert.ok(wake.every((m) => m.spill !== true));
    const words = f.marks.filter(
      (m) => m.node === "c" && m.glyph !== undefined,
    );
    assert.ok(words.length > 0);
    for (const w of words) {
      for (const m of wake) {
        assert.ok(!intersects(markBox(w), markBox(m)), m.key);
      }
    }
  });

  void test("facing left mirrors it", () => {
    const right = draw({});
    const left = draw({ facing: "left" });
    for (const k of ["nose", "eye", "tail", "dorsal"]) {
      const a = anchor(right, k);
      const b = anchor(left, k);
      assert.ok(
        Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
        k,
      );
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "hungry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "hungry".*a Fish's moods are calm, alert, fleeing, feeding/,
    );
    [e] = errors(draw({ mood: "feedin" }));
    assert.match(e!, /did you mean "feeding"/);
    [e] = errors(draw({ marks: 4 }));
    assert.match(
      e!,
      /prop "marks": "marks" counts bars, stripes or spots, and this fish has none: give "markings" too/,
    );
    [e] = errors(draw({ adipose: true, dorsal: "long" }));
    assert.match(
      e!,
      /prop "adipose": an adipose fin sits between the dorsal fin and the tail/,
    );
    [e] = errors(draw({ tail: "fan" }));
    assert.match(e!, /prop "tail"/);
    assert.match(e!, /forked/);
  });

  void test("its species round-trip: pinned, drawn by Fish alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Fish, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "g", use: "Fish", props: { asset: "goldfish" } }],
      }),
      ["goldfish"],
    );
    for (const name of FISH) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Fish");
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      const f = await drawn({ asset: name, mood: "feeding", swim: 0.4 });
      assert.deepEqual(errors(f), [], name);
      // What the species says it has, it draws.
      const k = keys(await drawn({ asset: name }));
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const shark = (JSON.parse(text("great_white_shark")) as Asset<SpeciesBody>)
      .body.build;
    const bigger = await drawn({
      asset: "great_white_shark",
      proportions: { dorsal: 2 },
    });
    assert.deepEqual(
      bigger.marks,
      draw(overBuild(shark, { proportions: { dorsal: 2 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "red_fox" }));
    assert.match(
      e!,
      /prop "asset": "red_fox" is drawn by Quadruped, not Fish: \{"use": "Quadruped", "props": \{"asset": "red_fox"\}\}/,
    );
    [e] = errors(await drawn({ asset: "goldfish" }, "Quadruped"));
    assert.match(e!, /"goldfish" is drawn by Fish, not Quadruped/);
    // A build holds what the fish is, never what it does.
    for (const k of ["mood", "swim", "facing", "tilt"]) {
      assert.ok(!BUILD_PROPS.Fish!.includes(k), k);
    }
    const good = JSON.parse(text("goldfish")) as Asset<SpeciesBody>;
    assert.match(
      speciesProblems(
        {
          ...good,
          body: { ...good.body, build: { ...good.body.build, mood: "alert" } },
        },
        STANDARD_COMPONENTS,
      ).join("\n"),
      /"mood" is not one of Fish's/,
    );
  });
});
