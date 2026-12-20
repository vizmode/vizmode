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
  PLAN_SHOWS,
  overBuild,
  speciesProblems,
} from "../src/species.ts";
import { exactMarkBox } from "../src/mark.ts";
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
  "spiny_dogfish",
  "southern_stingray",
];

const PINS: AssetTable = Object.fromEntries(
  [...FISH, "zebrafish", "red_fox"].map((n) => [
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

/** A ray's build: a disc, its gills slits, no fins on its back. */
const RAY = { body: "disc", gills: "slits", rays: false, dorsal: "none" };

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
    for (const [props, said] of [
      [
        { section: true },
        /prop "section": this fish's insides are not drawn: .*"insides"/,
      ],
      [
        { ...SHARK, insides: { stomach: true, chambers: 1 } },
        /prop "insides": .*a shark or a ray has its own/,
      ],
      [
        { ...SHARK, body: "disc", section: true },
        /prop "section": the cut is drawn for a shark in profile, not a ray's disc/,
      ],
      [
        { view: "above" },
        /prop "view": only a ray's disc and a hammerhead are drawn from above; this fish's body is fusiform/,
      ],
      [
        { ...RAY, view: "side" },
        /prop "view": a ray's disc is drawn from above or below/,
      ],
      [
        { ...RAY, gills: "cover" },
        /prop "gills": a ray's gills are five pairs of slits under its disc/,
      ],
      [
        { ...RAY, dorsal: "long" },
        /prop "dorsal": a ray's dorsal fins are small ones on its tail/,
      ],
      [
        { ...RAY, markings: "bars" },
        /prop "markings": a ray's disc takes "markings": "spots"/,
      ],
      [{ sting: true }, /prop "sting": a sting is a ray's/],
      [
        { spines: true, dorsal: "none" },
        /prop "spines": "spines" stand before the dorsal fins, and this fish has none/,
      ],
    ] as const) {
      [e] = errors(draw(props));
      assert.match(e!, said, JSON.stringify(props));
    }
    [e] = errors(draw({ tail: "fan" }));
    assert.match(e!, /prop "tail"/);
    assert.match(e!, /forked/);
  });

  void test("a shark's spines, pores and second dorsal fin, and fins it lacks", () => {
    const dogfish = { ...SHARK, tail: "heterocercal", anal: "none" };
    const plain = draw(dogfish);
    const k = keys(draw({ ...dogfish, spines: true, ampullae: true }));
    assert.ok(k.has("spines") && k.has("spine0") && k.has("spine1"));
    assert.ok(k.has("ampullae") && k.has("pore0"));
    assert.ok(!keys(plain).has("spines") && !keys(plain).has("ampullae"));
    assert.ok(!keys(plain).has("analFin") && keys(draw(SHARK)).has("analFin"));
    // The second dorsal fin grows with its own proportion, alone.
    const tall = (f: Frame) => {
      const b = markBox(f.marks.find((m) => m.key.endsWith("dorsalFin2/fin"))!);
      return b.y1 - b.y0;
    };
    const bigger = draw({ ...dogfish, proportions: { dorsal2: 2.4 } });
    assert.ok(tall(bigger) > 2 * tall(plain));
    assert.deepEqual(anchor(bigger, "dorsal"), anchor(plain, "dorsal"));
    // No dorsal fin, no dorsal anchor.
    const bare = draw({ dorsal: "none" });
    assert.deepEqual(errors(bare), []);
    assert.ok(!keys(bare).has("dorsalFin"));
    assert.equal(bare.nodes.get("n")!.anchors.dorsal, undefined);
  });

  void test("a shark cut down its middle shows its cartilage and organs", () => {
    const whole = draw(SHARK);
    const cut = draw({ ...SHARK, section: true });
    assert.deepEqual(errors(cut), []);
    const k = keys(cut);
    for (const part of [
      "chondrocranium",
      "brain",
      "olfactorySac",
      "jaws",
      "pharynx",
      "gillArches",
      "gillFilaments",
      "heart",
      "sinusVenosus",
      "atrium",
      "ventricle",
      "conusArteriosus",
      "ventralAorta",
      "dorsalAorta",
      "vertebralColumn",
      "tailColumn",
      "spinalCord",
      "esophagus",
      "stomach",
      "liver",
      "spleen",
      "spiralValve",
      "rectalGland",
      "colon",
      "cloaca",
      "kidney",
      "ampullae",
    ]) {
      assert.ok(k.has(part), part);
    }
    // The slits' insides show in place of the slits, and the near
    // paired fins are cut away: the far ones show behind the body.
    assert.ok(!k.has("gillSlits"));
    const order = cut.marks.map((m) => m.key);
    const at = (end: string) => order.findIndex((key) => key.endsWith(end));
    assert.ok(at("pectoralFin/fin") < at("body/shape"));
    assert.ok(at("pelvicFin/fin") < at("body/shape"));
    // Its box and anchors are the whole fish's, so a story can cut it
    // open where it stands.
    assert.deepEqual(cut.nodes.get("n")!.box, whole.nodes.get("n")!.box);
    assert.deepEqual(
      cut.nodes.get("n")!.anchors,
      whole.nodes.get("n")!.anchors,
    );
    // Swimming and feeding, it keeps its parts.
    const moving = draw({
      ...SHARK,
      section: true,
      swim: 0.3,
      mood: "feeding",
    });
    assert.deepEqual(errors(moving), []);
    for (const key of marks(cut)) {
      if (!key.includes("/teeth/") && !key.includes("/mouth/")) {
        assert.ok(marks(moving).has(key), key);
      }
    }
  });

  void test("a bony fish cut down its middle shows its own organs, each in its place", async () => {
    const cutOpen = async (name: string): Promise<Frame> => {
      const props = { asset: name, section: true };
      await draw(props).pending;
      return draw(props);
    };
    const box = (f: Frame, part: string) => {
      const bs = f.marks
        .filter((m) => m.key.split("/").includes(part))
        .map((m) => exactMarkBox(m));
      assert.ok(bs.length > 0, part);
      return {
        x0: Math.min(...bs.map((b) => b.x0)),
        x1: Math.max(...bs.map((b) => b.x1)),
        y0: Math.min(...bs.map((b) => b.y0)),
        y1: Math.max(...bs.map((b) => b.y1)),
      };
    };
    const mid = (b: { y0: number; y1: number }): number => (b.y0 + b.y1) / 2;
    for (const name of ["atlantic_salmon", "goldfish", "zebrafish"]) {
      const f = await cutOpen(name);
      assert.deepEqual(errors(f), [], name);
      const k = keys(f);
      for (const part of [
        "skull",
        "brain",
        "vertebralColumn",
        "spinalCord",
        "gillArches",
        "gillFilaments",
        "heart",
        "liver",
        "intestine",
        "kidney",
        "swimBladder",
        "pneumaticDuct",
        "gonad",
      ]) {
        assert.ok(k.has(part), `${name}.${part}`);
      }
      // Nothing a shark has and it has not.
      for (const part of ["spiralValve", "rectalGland", "chondrocranium"]) {
        assert.ok(!k.has(part), `${name}.${part}`);
      }
      // Down from the back: the column, the kidney, the swim bladder,
      // the gut. The heart is below the gills and behind their middle;
      // a fish here faces right.
      const [column, kidney, sac, gut, gills, heart] = [
        "vertebralColumn",
        "kidney",
        "swimBladder",
        "intestine",
        "gillFilaments",
        "heart",
      ].map<ReturnType<typeof box>>((p) => box(f, p));
      assert.ok(mid(column!) > mid(sac!), name);
      assert.ok(mid(kidney!) > sac!.y1 - 0.02, name);
      assert.ok(mid(sac!) > mid(gut!), name);
      assert.ok(mid(heart!) < mid(gills!), name);
      assert.ok(heart!.x0 < (gills!.x0 + gills!.x1) / 2, name);
    }
    // The duct runs from the gullet into the salmon's one bladder near
    // its front, and into the rear of a carp's two chambers.
    for (const [name, sac] of [
      ["atlantic_salmon", "sac0"],
      ["goldfish", "sac1"],
      ["zebrafish", "sac1"],
    ] as const) {
      const f = await cutOpen(name);
      const [duct, gullet, into] = ["pneumaticDuct", "esophagus", sac].map<
        ReturnType<typeof box>
      >((p) => box(f, p));
      const meet = (a: typeof duct, b: typeof duct): boolean =>
        a!.x0 < b!.x1 && b!.x0 < a!.x1 && a!.y0 < b!.y1 && b!.y0 < a!.y1;
      assert.ok(meet(duct, gullet) && meet(duct, into), name);
      assert.ok(duct!.x0 > (into!.x0 + into!.x1) / 2, name);
    }
    // A salmon has a stomach and caeca, and one swim bladder; the carp
    // family has neither, and two chambers to its own.
    const salmon = keys(await cutOpen("atlantic_salmon"));
    const gold = keys(await cutOpen("goldfish"));
    for (const part of ["stomach", "pyloricCaeca"]) {
      assert.ok(salmon.has(part) && !gold.has(part), part);
    }
    assert.ok(!salmon.has("sac1") && gold.has("sac1"));
    // Grown: a parr is not cut open.
    const parr = { asset: "atlantic_salmon", section: true, stage: "parr" };
    await draw(parr).pending;
    assert.match(errors(draw(parr))[0]!, /prop "section": .*grown fish/);
  });

  void test("a shark's gill filaments are named only while it is cut open", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Fish", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${part}`, text: part }] },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const named = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      return errors(label(props, part));
    };
    const shark = { asset: "great_white_shark" };
    const e = await named(shark, "gillFilaments");
    assert.equal(e.length, 1, e.join(" "));
    assert.match(
      e[0]!,
      /"n\.gillFilaments" is not drawn now: .*give "section": true/,
    );
    assert.deepEqual(
      await named({ ...shark, section: true }, "gillFilaments"),
      [],
    );
    const salmon = { asset: "atlantic_salmon" };
    assert.match(
      (await named(salmon, "swimBladder"))[0]!,
      /"n\.swimBladder" is not drawn now: .*give "section": true/,
    );
    // The gills' place is a point on any fish, whole or cut.
    assert.deepEqual(await named(shark, "gills"), []);
    assert.deepEqual(await named({ ...shark, section: true }, "gills"), []);
  });

  void test("a ray's disc, from above and below", () => {
    const above = draw({ ...RAY, sting: true });
    const below = draw({ ...RAY, sting: true, ampullae: true, view: "below" });
    assert.deepEqual([...errors(above), ...errors(below)], []);
    const a = keys(above);
    const b = keys(below);
    for (const part of [
      "body",
      "head",
      "eye",
      "spiracle",
      "pectoralFin",
      "pelvicFin",
      "tail",
      "sting",
    ]) {
      assert.ok(a.has(part), part);
    }
    for (const part of [
      "body",
      "mouth",
      "nostril",
      "gillSlits",
      "cloaca",
      "ampullae",
      "pectoralFin",
      "pelvicFin",
      "tail",
    ]) {
      assert.ok(b.has(part), part);
    }
    // Each side shows only what is on it.
    for (const part of ["mouth", "gillSlits", "nostril", "cloaca"]) {
      assert.ok(!a.has(part), part);
    }
    for (const part of ["eye", "spiracle", "sting"]) {
      assert.ok(!b.has(part), part);
    }
    assert.ok(!keys(draw(RAY)).has("sting"));
    // Broader than long, as a southern stingray's disc is.
    const box = markBox(above.marks.find((m) => m.key.endsWith("body/shape"))!);
    const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
    assert.ok(h > 1.1 * w && h < 1.3 * w, `${w} ${h}`);
    // Its anchors: the wingtip is the pectoral fin's, the sting on the
    // tail, behind the belly; the belly, the underside, is named from
    // below only.
    const an = above.nodes.get("n")!.anchors;
    const under = below.nodes.get("n")!.anchors;
    assert.ok(
      Math.abs(an.pectoral![1]) > 0.6 && an.sting![0] < under.belly![0],
    );
    assert.ok(an.belly === undefined && under.sting === undefined);
    // Of each pair, the key without a number is the ray's right one from
    // above and from below alike, so turned over it lies across the
    // middle, and its anchors with it.
    const middle = (f: Frame, key: string): number => {
      const box = markBox(
        f.marks.find(
          (m) => m.key.includes(`/${key}/`) || m.key.endsWith(`/${key}`),
        )!,
      );
      return (box.y0 + box.y1) / 2;
    };
    const across = (key: string): void => {
      const [ya, yb] = [middle(above, key), middle(below, key)];
      assert.ok(
        Math.sign(ya - middle(above, "body/shape")) ===
          -Math.sign(yb - middle(below, "body/shape")),
        key,
      );
    };
    for (const key of [
      "pelvicFin",
      "pelvicFin2",
      "pectoralFin",
      "pectoralFin2",
    ]) {
      across(key);
    }
    const bn = below.nodes.get("n")!.anchors;
    assert.ok(Math.sign(an.pectoral![1]) === -Math.sign(bn.pectoral![1]));
    // The eye's twins and the spiracle's from above, the nostril's and
    // the gill slits' from below: each unnumbered one on the right side.
    const right = (f: Frame, key: string): boolean =>
      middle(f, key) < middle(f, `${key}2`) ===
      middle(f, "pelvicFin") < middle(f, "pelvicFin2");
    for (const key of ["eye", "spiracle"]) {
      assert.ok(right(above, key), key);
    }
    for (const key of ["nostril", "gillSlits"]) {
      assert.ok(right(below, key), key);
    }
    // Swimming, waves run back along the wings; flat on whole waves,
    // and its parts the same from one moment to the next.
    assert.deepEqual(draw({ ...RAY, swim: 2 }).marks, draw(RAY).marks);
    const w1 = draw({ ...RAY, swim: 0.3 });
    const w2 = draw({ ...RAY, swim: 0.55 });
    assert.notDeepEqual(w1.marks, draw(RAY).marks);
    assert.deepEqual(marks(w1), marks(w2));
    // Alert, its tail rises over its back, shorter seen from above.
    const alert = draw({ ...RAY, mood: "alert" });
    assert.ok(anchor(alert, "tail")[0] > anchor(draw(RAY), "tail")[0] + 0.3);
    // Facing left mirrors it.
    const left = draw({ ...RAY, sting: true, facing: "left" });
    for (const key of ["nose", "eye", "tail", "pectoral", "sting"]) {
      const p = anchor(above, key);
      const q = anchor(left, key);
      assert.ok(
        Math.abs(p[0] + q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9,
        key,
      );
    }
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
      // What the species says it has, it draws, at rest or in a show:
      // a ray's underside, a shark cut open.
      const k = new Set<string>();
      for (const shown of [{}, ...PLAN_SHOWS.Fish!]) {
        const f = await drawn({ asset: name, ...shown });
        if (errors(f).length === 0) {
          keys(f).forEach((key) => k.add(key));
        }
      }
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
