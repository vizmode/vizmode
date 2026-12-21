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
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const WHALES = [
  "bottlenose_dolphin",
  "orca",
  "humpback_whale",
  "sperm_whale",
  "blue_whale",
];

const PINS: AssetTable = Object.fromEntries(
  [...WHALES, "galapagos_tortoise"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Cetacean"): Frame {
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
  use = "Cetacean",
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

const box = (f: Frame): readonly number[] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

/** Whether a point lies in the box of the marks under a keyed part. */
function within(f: Frame, part: string, p: Vec, pad = 0): boolean {
  return f.marks
    .filter((m) => m.key.split("/").includes(part))
    .map(markBox)
    .some(
      (b) =>
        p[0] >= b.x0 - pad &&
        p[0] <= b.x1 + pad &&
        p[1] >= b.y0 - pad &&
        p[1] <= b.y1 + pad,
    );
}

void suite("Cetacean", () => {
  void test("its eye and mouth anchors sit on the near side, where they are drawn", () => {
    for (const asset of WHALES) {
      for (const facing of ["right", "left"]) {
        for (const mood of ["calm", "diving", "feeding"]) {
          const f = draw({ asset, facing, mood });
          const what = `${asset} ${facing} ${mood}`;
          // On the near eye as drawn, not the far one behind the head.
          assert.ok(within(f, "eye", anchor(f, "eye")), what);
          // The mouth on the near lips or the jaw, where it is drawn.
          const mouth = anchor(f, "mouth");
          assert.ok(
            within(f, "head", mouth, 0.02) || within(f, "jaw", mouth, 0.02),
            what,
          );
          // The blowhole on top of the head, above the eye, where it is
          // drawn: the sperm whale's is not, from the side.
          const blowhole = f.nodes.get("n")!.anchors["blowhole"];
          assert.equal(blowhole !== undefined, keys(f).has("blowhole"), what);
          if (blowhole !== undefined) {
            assert.ok(blowhole[1] > anchor(f, "eye")[1], what);
          }
        }
      }
    }
  });

  void test("draws a whale's parts, each keyed by its plain name", () => {
    const builds = [
      {
        head: "beak",
        mouth: "teeth",
        eyePatch: true,
        saddle: true,
        flank: true,
        mood: "feeding",
        blow: 0.4,
      },
      {
        head: "broad",
        mouth: "baleen",
        grooves: true,
        knobs: true,
        flippers: "long",
        mood: "feeding",
      },
      {
        head: "block",
        teeth: "lower",
        wrinkles: true,
        dorsal: "hump",
        markings: "mottled",
        marks: 12,
      },
      { view: "above" },
      { melon: true, call: 0.3, prey: 0.6 },
      { melon: true, call: 0.75, prey: 0.6 },
      {
        head: "block",
        bones: true,
        skeleton: {
          thoracic: 11,
          lumbar: 8,
          caudal: 23,
          ribs: 10,
          chevrons: 10,
        },
      },
    ];
    const k = new Set(builds.flatMap((b) => [...keys(draw(b))]));
    for (const [part] of PLAN_PARTS.Cetacean!) {
      assert.ok(k.has(part), part);
    }
    const f = draw(builds[0]!);
    assert.deepEqual(errors(f), []);
    for (const a of [
      "nose",
      "mouth",
      "eye",
      "head",
      "blowhole",
      "dorsal",
      "flipper",
      "fluke",
      "belly",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("its options draw what varies across whales", () => {
    const plain = keys(draw({}));
    for (const k of [
      "baleen",
      "grooves",
      "knobs",
      "wrinkles",
      "eyePatch",
      "saddle",
      "flank",
      "spout",
    ]) {
      assert.ok(!plain.has(k), k);
    }
    assert.ok(plain.has("dorsalFin") && plain.has("blowhole"));
    assert.ok(!keys(draw({ dorsal: "none" })).has("dorsalFin"));
    // Teeth or baleen, shown when the mouth opens.
    assert.ok(keys(draw({ mood: "feeding" })).has("teeth"));
    const rorqual = keys(draw({ mouth: "baleen", mood: "feeding" }));
    assert.ok(rorqual.has("baleen") && !rorqual.has("teeth"));
    // A blow rises from the blowhole, and is gone between breaths.
    assert.ok(keys(draw({ blow: 0.3 })).has("spout"));
    assert.ok(!keys(draw({ blow: 2 })).has("spout"));
    // A bushy blow is a spray: a jet breaking into arcs and drops; a
    // puff is mist alone.
    assert.ok(keys(draw({ blow: 0.3, spout: "bushy" })).has("spray"));
    assert.ok(!keys(draw({ blow: 0.3, spout: "puff" })).has("spray"));
    // Mottling counted, each spot keyed apart, over the back and the
    // flanks: each one shows from the side or from above.
    const spots = new Set(
      ["side", "above"]
        .flatMap((view) => [
          ...keys(draw({ markings: "mottled", marks: 9, view })),
        ])
        .filter((k) => /^spot\d+$/.test(k)),
    );
    assert.equal(spots.size, 9);
    // From above, both flippers show; from the side the far one lies
    // behind the body, and is left out.
    assert.ok(keys(draw({ view: "above" })).has("flipperFar"));
    assert.ok(!keys(draw({})).has("flipperFar"));
    // A long flipper is longer: a humpback's, nearly a third of its length.
    const reach = (f: Frame) => anchor(f, "flipper")[1];
    assert.ok(
      reach(draw({ flippers: "long" })) <
        reach(draw({ flippers: "pointed" })) - 0.1,
    );
  });

  void test("its flukes beat up and down, never side to side, at rest on whole counts", () => {
    const rest = draw({});
    assert.deepEqual(draw({ swim: 3 }).marks, rest.marks);
    const up = draw({ swim: 3.25 });
    const down = draw({ swim: 3.75 });
    const fy = (f: Frame) => anchor(f, "fluke")[1] - anchor(rest, "fluke")[1];
    assert.ok(fy(up) > 0.05 && fy(down) < -0.05, `${fy(up)} ${fy(down)}`);
    // From above, the beat is up and down, so the flukes stay on the
    // midline: a fish's tail would swing across it.
    const above = draw({ view: "above" });
    const fx = (f: Frame) => anchor(f, "fluke")[1] - anchor(above, "fluke")[1];
    assert.ok(Math.abs(fx(draw({ view: "above", swim: 3.25 }))) < 1e-9);
    assert.deepEqual(marks(up), marks(rest));
    // Breaths, counted: a spout rises and fades in each.
    const blowing = draw({ blow: 1.3 });
    assert.ok(keys(blowing).has("spout"));
    assert.deepEqual(draw({ blow: 2 }).marks, rest.marks);
  });

  void test("each mood changes the body as a whale's does, and a number given wins", () => {
    const opts = { mouth: "baleen", head: "broad", grooves: true };
    const calm = draw(opts);
    const diving = draw({ ...opts, mood: "diving" });
    const feeding = draw({ ...opts, mood: "feeding" });
    const resting = draw({ ...opts, mood: "resting" });
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Diving pitches the head down and the flukes up.
    assert.ok(y(diving, "nose") < y(calm, "nose") - 0.1);
    assert.ok(y(diving, "fluke") > y(calm, "fluke") + 0.1);
    // Feeding opens the mouth on its baleen, the throat filled.
    assert.ok(keys(feeding).has("baleen"));
    assert.ok(y(feeding, "belly") < y(calm, "belly"));
    // Resting lets the tail hang.
    assert.ok(y(resting, "fluke") < y(calm, "fluke") - 0.05);
    // The layout box holds whatever the mood, so a mood never moves it.
    for (const f of [diving, feeding, resting, draw({ ...opts, blow: 0.4 })]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's.
    assert.deepEqual(
      anchor(draw({ ...opts, mood: "diving", pitch: 0, arch: 0 }), "nose"),
      anchor(calm, "nose"),
    );
    assert.ok(keys(draw({ ...opts, gape: 1 })).has("baleen"));
  });

  void test("facing left mirrors it", () => {
    const right = draw({ mood: "diving" });
    const left = draw({ mood: "diving", facing: "left" });
    for (const k of [
      "nose",
      "eye",
      "mouth",
      "blowhole",
      "dorsal",
      "flipper",
      "fluke",
    ]) {
      const a = anchor(right, k);
      const b = anchor(left, k);
      assert.ok(
        Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
        k,
      );
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "angry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "angry".*a Cetacean's moods are calm, diving, feeding, resting/,
    );
    [e] = errors(draw({ mood: "divin" }));
    assert.match(e!, /did you mean "diving"/);
    [e] = errors(draw({ mouth: "baleen", teeth: "lower" }));
    assert.match(
      e!,
      /prop "teeth": "teeth" says which jaws hold teeth, and this whale has baleen/,
    );
    [e] = errors(draw({ throat: 1 }));
    assert.match(
      e!,
      /prop "throat": "throat" fills a pleated throat, and this whale has no throat grooves/,
    );
    [e] = errors(draw({ marks: 4 }));
    assert.match(
      e!,
      /prop "marks": "marks" counts a mottled whale's pale spots/,
    );
    [e] = errors(draw({ head: "round" }));
    assert.match(e!, /prop "head"/);
  });

  void test("a sperm whale's head is a square block, as deep just behind its tip as farther back", async () => {
    for (const props of [{}, { mood: "feeding" }, { swim: 0.25 }]) {
      const f = await drawn({ asset: "sperm_whale", ...props });
      const { pts } = f.marks.find((m) => m.key.endsWith("head/shape"))!
        .path[0]!;
      const ring: Vec[] = [];
      for (let i = 0; i + 1 < pts.length; i += 6) {
        ring.push([pts[i]!, pts[i + 1]!]);
      }
      const xs = ring.map((p) => p[0]);
      const [neck, tip] = [Math.min(...xs), Math.max(...xs)];
      const depth = (back: number): number => {
        const x = tip - back * (tip - neck);
        const ys: number[] = [];
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length]!;
          if (p[0] <= x !== q[0] <= x) {
            ys.push(p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]));
          }
        });
        // Its top and its underside, and no fold between them.
        assert.equal(ys.length, 2, `${JSON.stringify(props)} ${back}`);
        return Math.abs(ys[0]! - ys[1]!);
      };
      for (const back of [0.1, 0.15, 0.25]) {
        const share = depth(back) / depth(0.5);
        assert.ok(share > 0.7, `${JSON.stringify(props)} ${back} ${share}`);
      }
    }
  });

  void test("a sperm whale's skeleton has the bones its source counts, inside its outline, bending as it swims", async () => {
    const bones = { asset: "sperm_whale", bones: true };
    const f = await drawn(bones);
    assert.deepEqual(errors(f), []);
    const count = (part: RegExp): number =>
      new Set(f.marks.flatMap((m) => m.key.match(part)?.[0] ?? [])).size;
    assert.equal(count(/cervical\/(fused\/)?c\d+/), 7);
    assert.equal(count(/cervical\/fused\/c\d+/), 6);
    assert.equal(count(/thoracic\/t\d+/), 11);
    assert.equal(count(/lumbar\/l\d+/), 8);
    assert.equal(count(/caudal\/ca\d+/), 23);
    assert.equal(count(/ribs\/rib\d+/), 10);
    assert.equal(count(/chevrons\/chevron\d+/), 10);
    assert.equal(count(/fingers\/finger\d+/), 5);
    const k = keys(f);
    for (const p of ["skull", "jaw", "pelvis", "scapula", "humerus"]) {
      assert.ok(k.has(p), p);
    }
    assert.ok(!k.has("eye") && !k.has("wrinkles"));
    // One box with the living animal's, and every bone in it.
    const plain = await drawn({ asset: "sperm_whale" });
    assert.deepEqual(box(f), box(plain));
    const [x0, y0, x1, y1] = box(f);
    for (const m of f.marks) {
      const b = markBox(m);
      assert.ok(
        b.x0 >= x0! && b.x1 <= x1! && b.y0 >= y0! && b.y1 <= y1!,
        m.key,
      );
    }
    const tail = async (swim: number): Promise<number> =>
      markBox(
        (await drawn({ ...bones, swim })).marks.find((m) =>
          m.key.includes("caudal/ca20/"),
        )!,
      ).y0;
    assert.ok(Math.abs((await tail(0.25)) - (await tail(0.75))) > 0.05);

    for (const [props, prop, words] of [
      [{ asset: "blue_whale", bones: true }, "bones", /"asset": "sperm_whale"/],
      [{ ...bones, view: "above" }, "view", /leave "view" out/],
      [{ ...bones, blow: 0.4 }, "blow", /leave "blow" out/],
      [{ ...bones, mood: "feeding" }, "mood", /mouth shut/],
      [{ ...bones, melon: true }, "melon", /leave "melon" out/],
    ] as const) {
      const [e = ""] = errors(await drawn(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });

  void test("its species round-trip: pinned, drawn by Cetacean alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Cetacean, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "c", use: "Cetacean", props: { asset: "orca" } }],
      }),
      ["orca"],
    );
    for (const name of WHALES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Cetacean");
      assert.deepEqual(s.views, ["lateral", "top"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      for (const mood of ["calm", "diving", "feeding", "resting"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({
            asset: name,
            mood,
            view,
            swim: 0.4,
            blow: 0.3,
          });
          assert.deepEqual(errors(f), [], `${name} ${mood} ${view}`);
        }
      }
      // What the species says it has, it draws, at rest or in a pose
      // that shows it.
      const k = new Set(
        (
          await Promise.all(
            [{}, { mood: "feeding" }, { blow: 0.4 }].map((p) =>
              drawn({ asset: name, ...p }),
            ),
          )
        ).flatMap((f) => [...keys(f)]),
      );
      for (const shown of PLAN_SHOWS.Cetacean!) {
        const f = await drawn({ asset: name, ...shown });
        if (errors(f).length === 0) {
          keys(f).forEach((key) => k.add(key));
        }
      }
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    // The tests the species are known by: the humpback's long flippers,
    // the sperm whale's block head a third of its length.
    const flipper = (f: Frame) =>
      anchor(f, "belly")[1] - anchor(f, "flipper")[1];
    assert.ok(
      flipper(await drawn({ asset: "humpback_whale" })) >
        1.6 * flipper(await drawn({ asset: "blue_whale" })),
    );
    const orca = (JSON.parse(text("orca")) as Asset<SpeciesBody>).body.build;
    const longer = await drawn({
      asset: "orca",
      proportions: { flippers: 1.3 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(orca, { proportions: { flippers: 1.3 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "galapagos_tortoise" }));
    assert.match(
      e!,
      /prop "asset": "galapagos_tortoise" is drawn by Chelonian, not Cetacean/,
    );
    [e] = errors(await drawn({ asset: "orca" }, "Chelonian"));
    assert.match(e!, /"orca" is drawn by Cetacean, not Chelonian/);
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "swim",
      "blow",
      "pitch",
      "arch",
      "gape",
      "throat",
      "droop",
      "gait",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Cetacean!.includes(k), k);
    }
  });
});
