import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { builtAcross, builtByCount, testShaper } from "./fixtures.ts";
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

const ARACHNIDS = [
  "mexican_red_knee_tarantula",
  "european_garden_spider",
  "bold_jumping_spider",
  "emperor_scorpion",
];

const PINS: AssetTable = Object.fromEntries(
  [...ARACHNIDS, "red_wood_ant"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Arachnid"): Frame {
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
  use = "Arachnid",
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

const SCORPION = {
  palps: "pincers",
  abdomen: "segmented",
  tail: true,
  eyes: "scorpion",
};

void suite("Arachnid", () => {
  void test("its eye and fang anchors sit on the near side, where they are drawn", () => {
    for (const asset of ARACHNIDS) {
      for (const facing of ["right", "left"]) {
        for (const mood of ["calm", "alert", "threat"]) {
          const f = draw({ asset, facing, mood });
          const what = `${asset} ${facing} ${mood}`;
          // On an eye as drawn, which faces the camera.
          assert.ok(within(f, "eyes", anchor(f, "eye")), what);
          // The fangs anchor on the near chelicera, below the eyes.
          assert.ok(within(f, "chelicera", anchor(f, "fangs"), 0.02), what);
          assert.ok(anchor(f, "fangs")[1] < anchor(f, "eye")[1], what);
        }
      }
    }
  });

  void test("draws a spider's and a scorpion's parts, each keyed by its plain name", () => {
    const builds = [
      { markings: "cross", spinnerets: true, mood: "threat" },
      { ...SCORPION, mood: "threat" },
    ];
    const k = new Set(builds.flatMap((b) => [...keys(draw(b))]));
    for (const [part] of PLAN_PARTS.Arachnid!) {
      assert.ok(k.has(part), part);
    }
    for (const b of builds) {
      const f = draw(b);
      assert.deepEqual(errors(f), []);
      for (const a of [
        "carapace",
        "eye",
        "fangs",
        "palp",
        "abdomen",
        "tail",
        "foot",
      ]) {
        assert.ok(anchor(f, a) !== undefined, a);
      }
    }
  });

  void test("its options draw what varies across spiders and scorpions", () => {
    const plain = keys(draw({}));
    for (const k of ["pincer", "tail", "sting", "spinnerets", "pattern"]) {
      assert.ok(!plain.has(k), k);
    }
    for (const k of ["cephalothorax", "pedicel", "abdomen", "pedipalp"]) {
      assert.ok(plain.has(k), k);
    }
    // Eight legs, four a side, each in six segments.
    const above = keys(draw({ view: "above" }));
    for (const i of [1, 2, 3, 4]) {
      assert.ok(above.has(`leg${i}`) && above.has(`leg${i}Far`), `leg${i}`);
    }
    for (const s of [
      "coxa",
      "femur",
      "patella",
      "tibia",
      "metatarsus",
      "tarsus",
    ]) {
      assert.ok(plain.has(s), s);
    }
    // A scorpion: pincers, a segmented body and its tail and sting, no
    // pedicel or spinnerets.
    const scorpion = keys(draw(SCORPION));
    for (const k of ["pincer", "tail", "sting"]) {
      assert.ok(scorpion.has(k), k);
    }
    assert.ok(!scorpion.has("pedicel"));
    // Each eye arrangement keys its eyes apart, eight of them.
    for (const eyes of ["cluster", "rows", "jumping"]) {
      const n = [...keys(draw({ eyes, view: "above" }))].filter((k) =>
        /^eye\d$/.test(k),
      ).length;
      assert.equal(n, 8, eyes);
    }
    // Each marking keys its pieces apart.
    assert.ok(keys(draw({ markings: "cross", view: "above" })).has("folium"));
    assert.ok(keys(draw({ markings: "spots", view: "above" })).has("spot0"));
    // A widow's red spots down the back; its hourglass lies beneath.
    const widow = keys(draw({ markings: "hourglass" }));
    assert.ok(widow.has("dorsal0") && widow.has("dorsal1"));
    // Knees and rings color the legs' joints.
    assert.ok(keys(draw({ rings: "#e8e0d0" })).has("band"));
  });

  void test("it walks four legs at a time, at rest on whole strides", () => {
    for (const props of [{}, SCORPION]) {
      const rest = draw(props);
      assert.deepEqual(draw({ ...props, stride: 3 }).marks, rest.marks);
      const quarter = draw({ ...props, stride: 3.25 });
      const half = draw({ ...props, stride: 3.5 });
      // The near first leg swings ahead, lifted, then pushes back down.
      const ahead = (f: Frame) =>
        anchor(f, "foot")[0] - anchor(rest, "foot")[0];
      const lift = (f: Frame) => anchor(f, "foot")[1] - anchor(rest, "foot")[1];
      const set = ahead(quarter) > 0 ? 1 : -1;
      assert.ok(Math.abs(ahead(quarter)) > 0.01);
      // One set swings while the other pushes: whichever the first leg
      // is in, it is off the ground in one half and on it in the other.
      assert.ok(
        set > 0
          ? lift(quarter) > 0.01 && Math.abs(lift(half)) < 1e-9
          : Math.abs(lift(quarter)) < 1e-9,
      );
      assert.deepEqual(marks(quarter), marks(rest));
    }
  });

  void test("each mood changes the body as an arachnid's does, and a number given wins", () => {
    const calm = draw({});
    const alert = draw({ mood: "alert" });
    const threat = draw({ mood: "threat" });
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Alert stands taller; a threat rears, the first legs raised and
    // the fangs out.
    assert.ok(y(alert, "carapace") > y(calm, "carapace") + 0.01);
    assert.ok(y(threat, "foot") > y(calm, "foot") + 0.1);
    assert.notDeepEqual(anchor(threat, "fangs"), anchor(calm, "fangs"));
    // A scorpion's threat raises its sting forward and opens its pincers.
    const sCalm = draw(SCORPION);
    const sThreat = draw({ ...SCORPION, mood: "threat" });
    assert.ok(anchor(sThreat, "tail")[0] > anchor(sCalm, "tail")[0] + 0.05);
    assert.notDeepEqual(anchor(sThreat, "palp"), anchor(sCalm, "palp"));
    // The layout box holds whatever the mood, so a mood never moves it.
    for (const f of [alert, threat]) {
      assert.deepEqual(box(f), box(calm));
    }
    assert.deepEqual(box(sThreat), box(sCalm));
    // A number given wins over the mood's. The body drawn at the
    // threat's height is then moved down to the one given, its legs
    // drawn reaching from it, so each mark lies where calm's does but
    // for rounding.
    const given = draw({
      ...SCORPION,
      mood: "threat",
      raise: 0.4,
      rear: 0,
      fangs: 0,
      sting: 0,
      open: 0,
    }).marks;
    assert.deepEqual(
      given.map((m) => m.key),
      sCalm.marks.map((m) => m.key),
    );
    for (const [i, m] of given.entries()) {
      const a = markBox(m);
      const b = markBox(sCalm.marks[i]!);
      const off = Math.max(
        Math.abs(a.x0 - b.x0),
        Math.abs(a.y0 - b.y0),
        Math.abs(a.x1 - b.x1),
        Math.abs(a.y1 - b.y1),
      );
      assert.ok(off < 1e-9, `${m.key}: ${off}`);
    }
  });

  void test("facing left mirrors it", () => {
    const props = { ...SCORPION, mood: "threat" };
    const right = draw(props);
    const left = draw({ ...props, facing: "left" });
    for (const k of ["carapace", "eye", "fangs", "palp", "tail", "foot"]) {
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
      /^node "n": prop "mood": there is no mood "angry".*an Arachnid's moods are calm, alert, threat/,
    );
    [e] = errors(draw({ mood: "thret" }));
    assert.match(e!, /did you mean "threat"/);
    [e] = errors(draw({ tail: true }));
    assert.match(
      e!,
      /prop "tail": a scorpion's tail grows from a segmented abdomen: give "abdomen": "segmented"/,
    );
    [e] = errors(draw({ sting: 1 }));
    assert.match(
      e!,
      /prop "sting": "sting" raises a scorpion's tail, and this arachnid has none/,
    );
    [e] = errors(draw({ open: 1 }));
    assert.match(
      e!,
      /prop "open": "open" opens a scorpion's pincers, and this arachnid's pedipalps are short/,
    );
    [e] = errors(draw({ ...SCORPION, spinnerets: true }));
    assert.match(
      e!,
      /prop "spinnerets": spinnerets are a spider's, at the end of an unsegmented abdomen/,
    );
    [e] = errors(draw({ eyes: "compound" }));
    assert.match(e!, /prop "eyes"/);
    assert.match(e!, /jumping/);
  });

  void test("its species round-trip: pinned, drawn by Arachnid alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Arachnid, "asset");
    assert.deepEqual(
      assetNames({
        add: [
          { id: "c", use: "Arachnid", props: { asset: "emperor_scorpion" } },
        ],
      }),
      ["emperor_scorpion"],
    );
    for (const name of ARACHNIDS) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Arachnid");
      assert.deepEqual(s.views, ["lateral", "top"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      for (const mood of ["calm", "alert", "threat"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({ asset: name, mood, view, stride: 0.4 });
          assert.deepEqual(errors(f), [], `${name} ${mood} ${view}`);
        }
      }
      // What the species says it has, it draws, at rest or in a threat.
      const k = new Set([
        ...keys(await drawn({ asset: name })),
        ...keys(await drawn({ asset: name, mood: "threat" })),
      ]);
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const spider = (
      JSON.parse(text("european_garden_spider")) as Asset<SpeciesBody>
    ).body.build;
    const longer = await drawn({
      asset: "european_garden_spider",
      proportions: { legs: 1.4 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(spider, { proportions: { legs: 1.4 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "red_wood_ant" }));
    assert.match(
      e!,
      /prop "asset": "red_wood_ant" is drawn by Insect, not Arachnid/,
    );
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "stride",
      "raise",
      "rear",
      "fangs",
      "sting",
      "open",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Arachnid!.includes(k), k);
    }
  });

  void test("a frame of a walk builds the legs, the body kept", async () => {
    // A walk moves only the legs: the body is kept apart from the stride
    // and a frame builds the eight legs, under a phone's 12,500.
    for (const asset of ARACHNIDS) {
      for (const view of ["side", "above"]) {
        const { made, errors } = await builtByCount(
          "Arachnid",
          { asset, view },
          "stride",
          PINS,
        );
        const name = `${asset} ${view}`;
        assert.deepEqual(errors, [], name);
        assert.ok(made < 12500, `${name}: ${made}`);
      }
    }
  });

  void test("a scorpion's rear played over a second carries its plates", async () => {
    // Rearing pitches the whole body, so a frame draws the legs, eyes and
    // pincers; the plates are carried from the body kept at the nearest
    // of eight points of the rear (tube.ts's Waves), and a shadow cast
    // over them is cut to where it falls. Seen from above, the tail's
    // shadows over the back each built the whole back's outline, 66,000
    // numbers a frame. A frame that lands on a point draws its shadows
    // exactly, as at rest, and builds them.
    for (const view of ["side", "above"]) {
      const { each, errors } = await builtAcross(
        "Arachnid",
        { asset: "emperor_scorpion", view },
        "rear",
        PINS,
        1,
        60,
      );
      assert.deepEqual(errors, [], view);
      const median = [...each].sort((a, b) => a - b)[each.length >> 1]!;
      assert.ok(median < 12500, `${view}: ${median}`);
    }
  });

  void test("a frame of rising or baring the fangs builds the legs or the chelicerae, the body moved", async () => {
    // Rising moves the body up whole, the drawing kept and moved, the
    // legs and palps drawn reaching from it; the fangs are a slot.
    for (const asset of ARACHNIDS) {
      for (const view of ["side", "above"]) {
        for (const drive of ["raise", "fangs"]) {
          const { made, errors } = await builtByCount(
            "Arachnid",
            { asset, view },
            drive,
            PINS,
          );
          const name = `${asset} ${view} ${drive}`;
          assert.deepEqual(errors, [], name);
          assert.ok(made < 12500, `${name}: ${made}`);
        }
      }
    }
  });
});
