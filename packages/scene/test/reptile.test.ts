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

const REPTILES = [
  "green_iguana",
  "nile_crocodile",
  "komodo_dragon",
  "tokay_gecko",
  "saltwater_crocodile",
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
    // A crocodilian's heart and head are drawn up close.
    const k = new Set([
      ...keys(f),
      ...keys(draw({ head: "crocodile", organ: "heart" })),
      ...keys(draw({ head: "crocodile", organ: "palate" })),
    ]);
    for (const [part] of PLAN_PARTS.Reptile!) {
      if (part === "tongue") {
        continue;
      }
      assert.ok(k.has(part), part);
    }
    const out = draw({ head: "monitor", mood: "alert" });
    assert.ok(keys(out).has("tongue"));
    assert.ok(anchor(out, "tongue") !== undefined);
    for (const a of [
      "nose",
      "mouth",
      "eye",
      "head",
      "back",
      "belly",
      "foot",
      "tail",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("the tongue is named only while it is out, and the mouth only from the side", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Reptile", props },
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
    const refused = async (
      props: Record<string, unknown>,
      part: string,
      says: RegExp,
    ) => {
      const e = await named(props, part);
      assert.equal(
        e.length,
        1,
        `${part} ${JSON.stringify(props)} ${e.join(" ")}`,
      );
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says);
      // A part not drawn has no anchor for a label to end on.
      assert.equal(draw(props).nodes.get("n")!.anchors[part], undefined);
    };
    const croc = { asset: "nile_crocodile" };
    // A gaping mouth shows its lining, not a tongue.
    await refused(croc, "tongue", /give "organ": "palate"/);
    await refused({ ...croc, mood: "threatening" }, "tongue", /organ/);
    await refused(
      { asset: "green_iguana" },
      "tongue",
      /give "head": "monitor"/,
    );
    const komodo = { asset: "komodo_dragon" };
    await refused(komodo, "tongue", /"flick", or give "mood": "alert"/);
    await refused({ ...komodo, flick: 2 }, "tongue", /flick is 2 here/);
    assert.deepEqual(await named({ ...komodo, mood: "alert" }, "tongue"), []);
    assert.deepEqual(await named({ ...komodo, flick: 2.5 }, "tongue"), []);
    assert.deepEqual(await named({ ...croc, organ: "palate" }, "tongue"), []);
    // The mouth is the lips' line, shut or open, which only the side shows.
    assert.deepEqual(await named(croc, "mouth"), []);
    assert.deepEqual(
      await named({ ...croc, mood: "threatening" }, "mouth"),
      [],
    );
    await refused({ ...croc, view: "above" }, "mouth", /give "view": "side"/);
    await refused(
      { ...croc, view: "above", mood: "threatening" },
      "mouth",
      /seen from above, .*nothing of it is drawn; it shows from the side/,
    );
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
    // A number given wins over the mood's.
    assert.deepEqual(
      draw({
        ...opts,
        mood: "alert",
        raise: 0.35,
        lift: 0.15,
        display: 0,
      }).marks.filter((m) => !/tongue/.test(m.key)),
      calm.marks,
    );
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
    const croc = { head: "crocodile" };
    for (const [props, said] of [
      [
        { gait: "high" },
        /prop "gait": "gait": "high" is a crocodilian's walk, and a lizard's legs sprawl/,
      ],
      [
        { ...croc, gait: "belly", raise: 0.5 },
        /prop "raise": "raise" lifts a sprawling reptile's belly, and "gait": "belly" holds it on the ground/,
      ],
      [
        { head: "gecko", organ: "heart" },
        /prop "organ": "organ": "heart" draws a crocodilian's heart, four-chambered with two aortas, and a gecko's has one ventricle/,
      ],
      [
        { organ: "palate" },
        /prop "organ": "organ": "palate" cuts a crocodilian's head down its middle through its secondary palate, which a lizard lacks/,
      ],
      [
        { ...croc, organ: "heart", stride: 1.5 },
        /prop "stride": "stride" poses the whole animal, and "organ": "heart" draws its heart up close/,
      ],
      [{ ...croc, organ: "palate", view: "above" }, /prop "view": "view"/],
      [{ ...croc, organ: "heart", gait: "high" }, /prop "gait": "gait"/],
      [
        { ...croc, shunt: 1 },
        /prop "shunt": "shunt" turns a crocodilian's blood past its lungs, which its heart shows up close: give "organ": "heart"/,
      ],
      [
        { ...croc, organ: "palate", shunt: 1 },
        /prop "shunt": "shunt" turns the heart's blood past the lungs/,
      ],
    ] as const) {
      [e] = errors(draw(props));
      assert.match(e!, said, JSON.stringify(props));
    }
  });

  void test("a crocodilian walks high on legs under it, or runs on its belly", async () => {
    const croc = { asset: "nile_crocodile" };
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    const sprawl = await drawn({ ...croc, stride: 0.25 });
    const high = await drawn({ ...croc, gait: "high", stride: 0.25 });
    const belly = await drawn({ ...croc, gait: "belly", stride: 0.25 });
    for (const f of [high, belly]) {
      assert.deepEqual(errors(f), []);
      assert.deepEqual(marks(f), marks(sprawl));
    }
    // High, the belly is well off the ground; on the belly, lower than
    // a calm sprawl's.
    assert.ok(y(high, "belly") > y(sprawl, "belly") + 0.05);
    assert.ok(y(belly, "belly") < y(sprawl, "belly") - 0.02);
    // From above, the feet are under the body's edge standing high and
    // wide of it on the belly.
    const out = (f: Frame) => Math.abs(y(f, "foot") - y(f, "back"));
    const above = { ...croc, view: "above", stride: 0.25 };
    const wide = out(await drawn(above));
    assert.ok(out(await drawn({ ...above, gait: "high" })) < 0.6 * wide);
    assert.ok(out(await drawn({ ...above, gait: "belly" })) > wide);
    // At rest on whole strides, as the sprawl is.
    for (const gait of ["high", "belly"]) {
      assert.deepEqual(
        (await drawn({ ...croc, gait, stride: 2 })).marks,
        (await drawn({ ...croc, gait })).marks,
      );
    }
  });

  void test("up close, a crocodilian's heart shunts its blood past the lungs", async () => {
    const croc = { asset: "saltwater_crocodile", organ: "heart" };
    const breathing = await drawn(croc);
    const diving = await drawn({ ...croc, shunt: 1 });
    assert.deepEqual(errors(breathing), []);
    const k = keys(breathing);
    for (const part of [
      "rightAtrium",
      "leftAtrium",
      "rightVentricle",
      "leftVentricle",
      "septum",
      "pulmonaryArtery",
      "leftAorta",
      "rightAorta",
      "foramenOfPanizza",
      "cogToothValve",
      "celiacArtery",
      "dorsalAorta",
    ]) {
      assert.ok(k.has(part), part);
    }
    // No body: the heart alone.
    assert.ok(!k.has("tail") && !k.has("foreleg"));
    // The same marks either way, so a shunt animates; the box holds.
    assert.deepEqual(marks(diving), marks(breathing));
    assert.deepEqual(box(diving), box(breathing));
    const at = (f: Frame, key: string) =>
      f.marks.find((m) => m.key.endsWith(`/${key}`))!;
    // The left aorta carries the lungs' blood breathing, and the right
    // ventricle's shunted: as red as the right aorta, then as blue as
    // the pulmonary artery.
    const fill = (f: Frame, key: string) => at(f, key).fill;
    assert.deepEqual(
      fill(breathing, "leftAorta"),
      fill(breathing, "rightAorta"),
    );
    assert.deepEqual(
      fill(diving, "leftAorta"),
      fill(diving, "pulmonaryArtery"),
    );
    // The cog-tooth valve's nodules reach across the artery's mouth.
    const reach = (f: Frame) => {
      const b = markBox(at(f, "tooth0"));
      return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    };
    assert.ok(reach(diving) > 1.5 * reach(breathing));
    // Breathing, blood flows to the lungs; shunted, it does not.
    assert.ok(at(breathing, "pulmonaryFlow").opacity > 0.5);
    assert.equal(at(diving, "pulmonaryFlow").opacity, 0);
    for (const a of ["heart", "lungs", "gut", "body", "foramen", "valve"]) {
      assert.ok(anchor(breathing, a) !== undefined, a);
    }
    const left = await drawn({ ...croc, facing: "left" });
    const [r, l] = [anchor(breathing, "lungs"), anchor(left, "lungs")];
    assert.ok(Math.abs(r[0] + l[0]) < 1e-9 && Math.abs(r[1] - l[1]) < 1e-9);
  });

  void test("up close, a crocodilian's head cut through its palate keeps its throat shut with the jaws open", async () => {
    const croc = { asset: "saltwater_crocodile", organ: "palate" };
    const shut = await drawn(croc);
    const open = await drawn({ ...croc, gape: 1 });
    assert.deepEqual(errors(shut), []);
    const k = keys(shut);
    for (const part of [
      "nostrils",
      "nasalPassage",
      "secondaryPalate",
      "choana",
      "palatalValve",
      "velumPalati",
      "gularValve",
      "glottis",
      "trachea",
      "tongue",
      "teeth",
    ]) {
      assert.ok(k.has(part), part);
    }
    assert.deepEqual(marks(open), marks(shut));
    assert.deepEqual(box(open), box(shut));
    // The jaws open, and the gular valve still meets the velum.
    assert.ok(anchor(open, "mouth")[1] < anchor(shut, "mouth")[1] - 0.2);
    const top = (f: Frame, key: string) =>
      markBox(f.marks.find((m) => m.key.endsWith(`/${key}`))!).y1;
    const bottom = (f: Frame, key: string) =>
      markBox(f.marks.find((m) => m.key.endsWith(`/${key}`))!).y0;
    for (const f of [shut, open]) {
      assert.ok(top(f, "gularValve") > bottom(f, "velumPalati"));
    }
    // A threatening mood's gape opens it too.
    assert.ok(
      anchor(await drawn({ ...croc, mood: "threatening" }), "mouth")[1] <
        anchor(shut, "mouth")[1] - 0.2,
    );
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
      // A crocodilian's head is cut open too, through its palate.
      assert.deepEqual(
        s.views,
        s.body.build.head === "crocodile" || s.body.build.head === "alligator"
          ? ["lateral", "top", "section"]
          : ["lateral", "top"],
      );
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
      // What the species says it has, it draws, at rest or in a show:
      // a mood, or a crocodilian's organs up close.
      const k = new Set(keys(await drawn({ asset: name })));
      for (const show of PLAN_SHOWS.Reptile!) {
        const f = await drawn({ asset: name, ...show });
        if (errors(f).length === 0) {
          for (const key of keys(f)) {
            k.add(key);
          }
        }
      }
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
      "gait",
      "organ",
      "shunt",
    ]) {
      assert.ok(!BUILD_PROPS.Reptile!.includes(k), k);
    }
  });
});
