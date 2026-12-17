import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { builtAcross, testShaper } from "./fixtures.ts";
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

const REPTILES = [
  "green_iguana",
  "nile_crocodile",
  "komodo_dragon",
  "tokay_gecko",
];

const PINS: AssetTable = Object.fromEntries(
  [...REPTILES, "king_cobra"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Reptile"): Frame {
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
  use = "Reptile",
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

const EVERYTHING = {
  crest: true,
  scutes: true,
  dewlap: true,
  frill: true,
  teeth: true,
  markings: "spots",
  mood: "threatening",
};

void suite("Reptile", () => {
  void test("its mouth is on the side the camera sees, below the eye", () => {
    for (const facing of ["right", "left"]) {
      for (const mood of ["calm", "alert", "basking"]) {
        const f = draw({ asset: "green_iguana", facing, mood });
        const [mouth, eye, head] = ["mouth", "eye", "head"].map((a) =>
          anchor(f, a),
        );
        // The head anchor is the head's top: the mouth lies across the
        // eye from it.
        assert.ok(
          (mouth![1] - eye![1]) * (head![1] - eye![1]) < 0,
          `${facing} ${mood}`,
        );
      }
    }
  });

  void test("draws a sprawling reptile's parts, each keyed by its plain name", () => {
    const f = draw(EVERYTHING);
    assert.deepEqual(errors(f), []);
    const k = keys(f);
    for (const [part] of PLAN_PARTS.Reptile!) {
      if (part === "tongue") {
        continue;
      }
      assert.ok(k.has(part), part);
    }
    assert.ok(keys(draw({ head: "monitor", mood: "alert" })).has("tongue"));
    for (const a of [
      "nose",
      "mouth",
      "eye",
      "head",
      "tongue",
      "back",
      "belly",
      "foot",
      "tail",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("its options draw what varies across lizards and crocodilians", () => {
    const plain = keys(draw({}));
    for (const k of [
      "crest",
      "scutes",
      "dewlap",
      "frill",
      "teeth",
      "pattern",
      "shield",
    ]) {
      assert.ok(!plain.has(k), k);
    }
    // A crocodile's teeth show with its mouth shut; a lizard's do not.
    assert.ok(keys(draw({ head: "crocodile", teeth: true })).has("teeth"));
    assert.ok(!keys(draw({ teeth: true })).has("teeth"));
    // An alligator's broad snout shows only the upper row shut: its
    // lower teeth fit inside the upper jaw.
    const teeth = (head: string) =>
      [...keys(draw({ head, teeth: true }))].filter((k) => /^tooth\d+$/.test(k))
        .length;
    assert.ok(
      teeth("alligator") > 0 && teeth("alligator") < teeth("crocodile"),
    );
    assert.ok(keys(draw({ teeth: true, gape: 0.6 })).has("teeth"));
    // A gecko's toes end in pads, a crocodile's hind feet are webbed.
    assert.ok([...keys(draw({ feet: "pads" }))].some((k) => /^pad\d$/.test(k)));
    assert.ok(keys(draw({ feet: "webbed" })).has("web"));
    assert.ok([...keys(draw({}))].some((k) => /^claw\d$/.test(k)));
    // Each marking keys its pieces apart.
    assert.ok(
      [...keys(draw({ markings: "spots" }))].some((k) =>
        /^spot\d_\d+$/.test(k),
      ),
    );
    assert.ok(
      [...keys(draw({ markings: "bands" }))].some((k) => /^band\d+L$/.test(k)),
    );
    // From above, every leg shows; from the side, the far ones lie behind.
    const above = keys(draw({ view: "above" }));
    for (const leg of ["foreleg", "hindleg", "forelegFar", "hindlegFar"]) {
      assert.ok(above.has(leg), leg);
    }
  });

  void test("walking steps the feet in diagonal pairs and bends the trunk, at rest on whole strides", () => {
    const rest = draw({ markings: "bands" });
    assert.deepEqual(draw({ markings: "bands", stride: 3 }).marks, rest.marks);
    const quarter = draw({ markings: "bands", stride: 3.25 });
    assert.notDeepEqual(anchor(quarter, "foot"), anchor(rest, "foot"));
    assert.notDeepEqual(anchor(quarter, "tail"), anchor(rest, "tail"));
    // The near forefoot leads at a quarter, trails at three quarters.
    const ahead = (f: Frame) => anchor(f, "foot")[0] - anchor(rest, "foot")[0];
    assert.ok(ahead(quarter) > 0.02);
    assert.ok(ahead(draw({ markings: "bands", stride: 3.75 })) < -0.02);
    // Its keys, which transitions match on, hold through a stride.
    assert.deepEqual(marks(quarter), marks(rest));
    // A monitor's tongue flicks, at rest on whole flicks.
    const monitor = draw({ head: "monitor", mood: "alert" });
    assert.deepEqual(
      draw({ head: "monitor", mood: "alert", flick: 2 }).marks,
      monitor.marks,
    );
    assert.notDeepEqual(
      draw({ head: "monitor", mood: "alert", flick: 2.125 }).marks,
      monitor.marks,
    );
  });

  void test("each mood changes the body as a reptile's does, and a number given wins", () => {
    const opts = { dewlap: true };
    const calm = draw(opts);
    const alert = draw({ ...opts, mood: "alert" });
    const basking = draw({ ...opts, mood: "basking" });
    const threatening = draw({ ...opts, mood: "threatening" });
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Basking lies on its belly; alert stands up, head raised.
    assert.ok(y(basking, "belly") < y(calm, "belly") - 0.02);
    assert.ok(y(alert, "belly") > y(calm, "belly") + 0.02);
    assert.ok(
      y(alert, "head") - y(alert, "back") > y(calm, "head") - y(calm, "back"),
    );
    // Threatening opens the mouth.
    assert.ok(!keys(calm).has("gape") && keys(threatening).has("gape"));
    // The layout box holds whatever the mood, so a mood never moves it.
    for (const f of [alert, basking, threatening]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's. The trunk and tail are then
    // carried from the bodies the alert lizard keeps (tube.ts's Waves),
    // within a thousandth of the length, and each outline is drawn to a
    // thousandth: each mark lies where calm's does within three.
    const given = draw({
      ...opts,
      mood: "alert",
      raise: 0.35,
      lift: 0.15,
      display: 0,
    }).marks.filter((m) => !/tongue/.test(m.key));
    assert.deepEqual(
      given.map((m) => m.key),
      calm.marks.map((m) => m.key),
    );
    for (const [i, m] of given.entries()) {
      const a = markBox(m);
      const b = markBox(calm.marks[i]!);
      const off = Math.max(
        Math.abs(a.x0 - b.x0),
        Math.abs(a.y0 - b.y0),
        Math.abs(a.x1 - b.x1),
        Math.abs(a.y1 - b.y1),
      );
      // The lizard is 4 long (reptile.ts LENGTH).
      assert.ok(off <= (3 * 4) / 1000, `${m.key}: ${off}`);
    }
  });

  void test("facing left mirrors it", () => {
    const right = draw(EVERYTHING);
    const left = draw({ ...EVERYTHING, facing: "left" });
    for (const k of ["nose", "eye", "tail", "foot"]) {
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
      /^node "n": prop "mood": there is no mood "angry".*a Reptile's moods are calm, alert, basking, threatening/,
    );
    [e] = errors(draw({ mood: "baskin" }));
    assert.match(e!, /did you mean "basking"/);
    [e] = errors(draw({ marks: 4 }));
    assert.match(
      e!,
      /prop "marks": "marks" counts spots or bands, and this reptile has none: give "markings" too/,
    );
    [e] = errors(draw({ display: 1 }));
    assert.match(
      e!,
      /prop "display": "display" lowers a dewlap or spreads a frill, and this reptile has neither/,
    );
    [e] = errors(draw({ flick: 2 }));
    assert.match(
      e!,
      /prop "flick": "flick" counts flicks of a forked tongue, which a monitor's head has and a lizard's does not/,
    );
    [e] = errors(draw({ head: "snake" }));
    assert.match(e!, /prop "head"/);
    assert.match(e!, /crocodile/);
  });

  void test("its species round-trip: pinned, drawn by Reptile alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Reptile, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "c", use: "Reptile", props: { asset: "nile_crocodile" } }],
      }),
      ["nile_crocodile"],
    );
    for (const name of REPTILES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Reptile");
      assert.deepEqual(s.views, ["lateral", "top"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      for (const mood of ["calm", "alert", "basking", "threatening"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({ asset: name, mood, view, stride: 0.4 });
          assert.deepEqual(errors(f), [], `${name} ${mood} ${view}`);
        }
      }
      // What the species says it has, it draws, at rest or in a mood
      // that shows it.
      const k = new Set([
        ...keys(await drawn({ asset: name })),
        ...keys(await drawn({ asset: name, mood: "alert" })),
        ...keys(await drawn({ asset: name, mood: "threatening" })),
      ]);
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const croc = (JSON.parse(text("nile_crocodile")) as Asset<SpeciesBody>).body
      .build;
    const longer = await drawn({
      asset: "nile_crocodile",
      proportions: { snout: 1.3 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(croc, { proportions: { snout: 1.3 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "king_cobra" }));
    assert.match(
      e!,
      /prop "asset": "king_cobra" is drawn by Serpent, not Reptile/,
    );
    [e] = errors(await drawn({ asset: "green_iguana" }, "Serpent"));
    assert.match(e!, /"green_iguana" is drawn by Reptile, not Serpent/);
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "stride",
      "flick",
      "raise",
      "lift",
      "gape",
      "display",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Reptile!.includes(k), k);
    }
  });

  void test("a walk played over six seconds builds a few segments a frame", async () => {
    // The trunk and tail carried as a snake's crawl is (serpent.test.ts).
    const { each, errors } = await builtAcross(
      "Reptile",
      { asset: "nile_crocodile", mood: "alert" },
      "stride",
      PINS,
      3,
      360,
    );
    assert.deepEqual(errors, []);
    const over = each.flatMap((n, i) =>
      n > 12500 ? [`frame ${i + 1}: ${n}`] : [],
    );
    assert.ok(over.length <= 1, over.join(", "));
  });
});
