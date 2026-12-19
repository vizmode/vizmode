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
  "veiled_chameleon",
  "leopard_gecko",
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
      ...keys(draw({ head: "chameleon", casque: true })),
      ...keys(draw({ head: "gecko", autotomy: true, dropTail: 0.5 })),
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
      /prop "display": "display" lowers a dewlap, spreads a frill or turns the skin to its display colors, and this reptile has none of them/,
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
      "coil",
      "branch",
      "gaze",
      "gazeFar",
      "scan",
      "shoot",
      "dropTail",
    ]) {
      assert.ok(!BUILD_PROPS.Reptile!.includes(k), k);
    }
  });
  void suite("a chameleon", () => {
    const cham = { asset: "veiled_chameleon" };
    const at = (f: Frame, key: string): Frame["marks"] =>
      f.marks.filter((m) => m.key.split("/").includes(key));
    const digest = (ms: Frame["marks"]): string => JSON.stringify(ms);

    void test("its casque stands as tall as an adult male's, over the jaw's joint and clear of the back", async () => {
      const f = await drawn(cham);
      assert.deepEqual(errors(f), []);
      assert.ok(keys(f).has("casque"));
      const [casque, head, eye, mouth] = ["casque", "head", "eye", "mouth"].map(
        (a) => anchor(f, a),
      );
      // Behind the eye, toward the nape.
      assert.ok(casque![0] < eye![0]);
      // An adult male's head stands 1.46 mandible lengths from the jaw's
      // lower edge to the casque's tip (notebooks/assets.md); the head here
      // 4 × 0.085 × 1.4 long, its heights seen from 26 degrees up.
      const long = 4 * 0.085 * 1.4;
      const tall = Math.cos((26 * Math.PI) / 180);
      const jaw = Math.min(...at(f, "jaw").map((m) => markBox(m).y0));
      const total = (casque![1] - jaw) / tall / long;
      assert.ok(Math.abs(total - 1.46) < 0.05, String(total));
      // Most of it above the eye.
      assert.ok(casque![1] - eye![1] > 2 * (eye![1] - jaw));
      assert.ok(eye![1] > mouth![1]);
      // The head's own anchor is on its face, not on the casque.
      assert.ok(head![0] > eye![0] + 0.05 && head![1] < eye![1] + 0.05);
      // However it holds its head, the casque tops the back and the box
      // holds it.
      for (const pose of [
        { mood: "calm" },
        { mood: "alert" },
        { mood: "basking" },
        { mood: "threatening" },
        { branch: true },
        { facing: "left" },
      ]) {
        const g = await drawn({ ...cham, ...pose });
        const why = JSON.stringify(pose);
        assert.ok(anchor(g, "casque")[1] > anchor(g, "back")[1] + 0.1, why);
        const [x0, y0, x1, y1] = box(g);
        for (const m of at(g, "casque")) {
          const c = markBox(m);
          assert.ok(
            c.x0 >= x0! && c.y0 >= y0! && c.x1 <= x1! && c.y1 <= y1!,
            why,
          );
        }
      }
      // A lizard has none, and a casque asks for a chameleon's head.
      assert.ok(!keys(await drawn({ asset: "green_iguana" })).has("casque"));
      const [e] = errors(draw({ casque: true }));
      assert.match(
        e!,
        /prop "casque": "casque" is the helmet over a chameleon's head, which a lizard's head has not: give "head": "chameleon"/,
      );
    });

    void test("its crest's cones stand on the edge of the back", async () => {
      for (const mood of ["calm", "threatening"]) {
        const f = await drawn({ ...cham, mood });
        const cones = at(f, "crest").map((m) => markBox(m));
        const back = anchor(f, "back");
        // Edge to edge along the trunk, so no cone stands alone.
        for (const [i, c] of cones.slice(1, 20).entries()) {
          const gap = cones[i]!.x0 - c.x1;
          assert.ok(Math.abs(gap) < 0.02, `${mood} ${i}: ${gap}`);
        }
        // The cone at the back's middle: its foot on it, its tip above.
        const mid = cones.find((c) => c.x0 <= back[0] && c.x1 >= back[0])!;
        assert.ok(Math.abs(mid.y0 - back[1]) < 0.015, mood);
        assert.ok(mid.y1 > back[1] + 0.02, mood);
      }
    });

    void test("each turret eye turns its own way", async () => {
      const rest = await drawn(cham);
      const near = await drawn({ ...cham, gaze: 60 });
      const far = await drawn({ ...cham, gazeFar: -40 });
      // From the side the near eye shows; turning it moves only it.
      assert.notEqual(digest(at(near, "eye")), digest(at(rest, "eye")));
      assert.equal(digest(at(far, "eye")), digest(at(rest, "eye")));
      for (const f of [near, far]) {
        assert.equal(digest(at(f, "body")), digest(at(rest, "body")));
      }
      // From above both show, and turn apart.
      const above = { ...cham, view: "above" };
      const top = await drawn(above);
      const one = await drawn({ ...above, gazeFar: -40 });
      assert.equal(digest(at(one, "eye")), digest(at(top, "eye")));
      assert.notEqual(digest(at(one, "eyeFar")), digest(at(top, "eyeFar")));
      // Looking round, each on its own, and at rest on whole counts.
      const scan = await drawn({ ...above, scan: 0.3 });
      assert.notEqual(digest(at(scan, "eye")), digest(at(top, "eye")));
      assert.notEqual(digest(at(scan, "eyeFar")), digest(at(top, "eyeFar")));
      assert.deepEqual((await drawn({ ...above, scan: 2 })).marks, top.marks);
      const [e] = errors(draw({ asset: "green_iguana", gaze: 30 }));
      assert.match(
        e!,
        /prop "gaze": "gaze" turns a chameleon's turret eyes, each its own way, and a lizard's eyes do not turn so: give "head": "chameleon"/,
      );
      // A chameleon has no ear opening.
      assert.ok(!keys(rest).has("ear"));
    });

    void test("on a branch its grasping feet close round it, and from the side its far legs show between the near", async () => {
      const ground = await drawn(cham);
      const f = await drawn({ ...cham, branch: true });
      assert.deepEqual(errors(f), []);
      assert.ok(!keys(ground).has("branch"));
      const k = keys(f);
      for (const part of [
        "branch",
        "inner",
        "outer",
        "forelegFar",
        "hindlegFar",
      ]) {
        assert.ok(k.has(part), part);
      }
      // The branch's top is at the feet; its box holds the branch.
      const wood = markBox(at(f, "branch")[0]!);
      const foot = anchor(f, "foot");
      assert.ok(Math.abs(wood.y1 - foot[1]) < 0.05);
      const b = box(f);
      assert.ok(b[0]! <= wood.x0 + 1e-9 && b[2]! >= wood.x1 - 1e-9);
      assert.ok(b[1]! <= wood.y0 + 1e-9);
      // Each leg's foot set off its pair's along the branch, so the far
      // legs are not hidden behind the near.
      const end = (leg: string): number =>
        markBox(f.marks.find((m) => m.key.endsWith(`/${leg}/lower`))!).x1;
      assert.ok(Math.abs(end("foreleg") - end("forelegFar")) > 0.1);
      assert.ok(Math.abs(end("hindleg") - end("hindlegFar")) > 0.1);
      // A forefoot binds three toes on its inner side and two outside,
      // a hind foot the other way: the bundles differ in width. A near
      // foot's inner bundle closes round the branch's far side, behind it.
      const width = (leg: string, side: string): number =>
        f.marks.find((m) =>
          new RegExp(`/${leg}(Grip|/foot)/${side}/toes$`).test(m.key),
        )!.width;
      assert.ok(
        f.marks.findIndex((m) => m.key.includes("/forelegGrip/inner/")) <
          f.marks.findIndex((m) => m.key.includes("/branch/")),
      );
      assert.ok(width("foreleg", "inner") > width("foreleg", "outer"));
      assert.ok(width("hindleg", "inner") < width("hindleg", "outer"));
      const [e] = errors(
        draw({ head: "crocodile", gait: "high", branch: true }),
      );
      assert.match(
        e!,
        /prop "branch": "branch" stands it on a branch, and "gait": "high"/,
      );
    });

    void test("its prehensile tail coils by mood or by coil, inside one box", async () => {
      const out = await drawn({ ...cham, coil: 0 });
      const rolled = await drawn({ ...cham, coil: 1 });
      const tip = (f: Frame) => anchor(f, "tail");
      const back = anchor(out, "back");
      const reach = (f: Frame) =>
        Math.hypot(tip(f)[0] - back[0], tip(f)[1] - back[1]);
      assert.ok(reach(rolled) < 0.6 * reach(out));
      // The trunk and head stay put.
      assert.equal(digest(at(rolled, "skull")), digest(at(out, "skull")));
      assert.deepEqual(box(rolled), box(out));
      // Calm, it is rolled up; basking, half out.
      assert.deepEqual((await drawn(cham)).marks, rolled.marks);
      assert.ok(
        reach(await drawn({ ...cham, mood: "basking" })) > reach(rolled),
      );
      const [e] = errors(draw({ asset: "green_iguana", coil: 1 }));
      assert.match(
        e!,
        /prop "coil": "coil" rolls up a prehensile tail, and this reptile's tail is not one: give "prehensile": true/,
      );
    });

    void test("its tongue shoots out to reach snout-vent lengths and back, named only while out", async () => {
      const rest = await drawn(cham);
      const peak = await drawn({ ...cham, shoot: 0.35 });
      assert.deepEqual(errors(peak), []);
      assert.ok(keys(peak).has("club"));
      const svl = 4 * (1 - 0.56 * 0.9);
      const out = (anchor(peak, "tongue")[0] - anchor(peak, "nose")[0]) / svl;
      // Anderson 2016: 195.8 mm on 140 mm snout to vent, 1.4 times.
      assert.ok(out > 1.3 && out < 1.45, String(out));
      const half = await drawn({ ...cham, shoot: 0.35, reach: 0.7 });
      const out2 = (anchor(half, "tongue")[0] - anchor(half, "nose")[0]) / svl;
      assert.ok(Math.abs(out2 - 0.7) < 0.08, String(out2));
      // Drawn back more slowly than it went out.
      const going = anchor(await drawn({ ...cham, shoot: 0.15 }), "tongue")[0];
      const coming = anchor(await drawn({ ...cham, shoot: 0.55 }), "tongue")[0];
      assert.ok(coming > going);
      // The box holds the whole shot whenever it shoots.
      for (const s of [0.05, 0.35, 0.9]) {
        const f = await drawn({ ...cham, shoot: s });
        assert.ok(box(f)[2]! >= anchor(peak, "tongue")[0], String(s));
        assert.deepEqual(box(f), box(peak));
      }
      assert.ok(box(rest)[2]! < anchor(peak, "tongue")[0] - 1);
      // On whole counts it is in, and not named.
      const whole = await drawn({ ...cham, shoot: 1 });
      assert.deepEqual(whole.marks, rest.marks);
      assert.equal(whole.nodes.get("n")!.anchors["tongue"], undefined);
      assert.equal(rest.nodes.get("n")!.anchors["tongue"], undefined);
      const [e] = errors(draw({ asset: "green_iguana", shoot: 0.3 }));
      assert.match(
        e!,
        /prop "shoot": "shoot" counts shots of a chameleon's tongue, and a lizard's tongue does not shoot/,
      );
    });

    void test("it changes color as it displays", async () => {
      const skin = (f: Frame) => at(f, "skin")[0]!.fill;
      const calm = await drawn(cham);
      const threat = await drawn({ ...cham, mood: "threatening" });
      const alert = await drawn({ ...cham, mood: "alert" });
      const lum = (f: Frame) => {
        const c = skin(f) as readonly number[];
        return c[0]! + c[1]! + c[2]!;
      };
      // Stressed, it darkens: the more, the more it displays.
      assert.ok(lum(threat) < lum(alert) && lum(alert) < lum(calm));
      // Its display drive wins over the mood.
      assert.ok(
        lum(await drawn({ ...cham, mood: "threatening", display: 0 })) >
          lum(threat),
      );
      // Display colors are enough for display to show.
      const own = await drawn({
        head: "lizard",
        displayColor: "#202020",
        display: 1,
      });
      assert.deepEqual(errors(own), []);
      assert.ok(lum(own) < lum(await drawn({ head: "lizard" })));
    });

    void test("it draws facing either way, from the side and above, walking", async () => {
      for (const facing of ["right", "left"]) {
        for (const view of ["side", "above"]) {
          for (const props of [
            { stride: 0.4 },
            { branch: true, stride: 0.6 },
            { shoot: 0.3, scan: 0.4 },
          ]) {
            const f = await drawn({ ...cham, facing, view, ...props });
            assert.deepEqual(
              errors(f),
              [],
              `${facing} ${view} ${JSON.stringify(props)}`,
            );
          }
        }
      }
      const right = anchor(await drawn({ ...cham, shoot: 0.35 }), "tongue")[0];
      const left = anchor(
        await drawn({ ...cham, shoot: 0.35, facing: "left" }),
        "tongue",
      )[0];
      assert.ok(right > 0 && left < 0);
    });
  });

  void suite("a leopard gecko", () => {
    const gecko = { asset: "leopard_gecko" };
    const part = (f: Frame, key: string): Frame["marks"] =>
      f.marks.filter((m) => m.key.split("/").includes(key));
    const extent = (ms: Frame["marks"]): [number, number] => {
      const b = ms.map(markBox);
      return [Math.min(...b.map((x) => x.x0)), Math.max(...b.map((x) => x.x1))];
    };

    void test("its tail breaks off halfway along, a gap between the stump and the piece", async () => {
      const whole = await drawn(gecko);
      assert.equal(part(whole, "droppedTail").length, 0);
      assert.equal(whole.nodes.get("n")!.anchors["breakPoint"], undefined);
      for (const d of [0.1, 0.5, 1]) {
        const f = await drawn({ ...gecko, dropTail: d });
        assert.deepEqual(errors(f), [], `${d}`);
        const [, piece] = extent(part(f, "droppedTail"));
        const [stump] = extent(part(f, "tail"));
        // Facing right, the piece lies wholly behind the stump.
        assert.ok(piece < stump, `${d}: ${piece} ${stump}`);
        // It breaks halfway between the vent and the tip, where its
        // source broke it, the tail being 41% of the whole.
        const nose = anchor(whole, "nose")[0];
        const tip = anchor(whole, "tail")[0];
        const hip = tip + 0.41 * (nose - tip);
        const at = anchor(f, "breakPoint")[0];
        const u = (hip - at) / (hip - tip);
        assert.ok(u > 0.45 && u < 0.55, `${d}: ${u}`);
      }
      // The trunk and head stay put, and so does the box.
      const broken = await drawn({ ...gecko, dropTail: 0.5 });
      assert.deepEqual(
        part(broken, "head").map((m) => m.key),
        part(whole, "head").map((m) => m.key),
      );
      assert.deepEqual(box(broken), box(whole));
    });

    void test("the dropped tail wriggles, then lies still", async () => {
      const tip = async (d: number): Promise<number> =>
        anchor(
          await drawn({ ...gecko, view: "above", dropTail: d }),
          "tail",
        )[1];
      const swings = await Promise.all(
        [0.3, 0.35, 0.4, 0.45, 0.5, 0.55].map(tip),
      );
      assert.ok(Math.max(...swings) - Math.min(...swings) > 0.2, `${swings}`);
      assert.ok(Math.abs((await tip(1)) - (await tip(0.98))) < 0.02);
    });

    void test("its tail is thick where it stores fat, and a tail drops only where its sources say", async () => {
      const g = await drawn(gecko);
      const thin = await drawn({ ...gecko, proportions: { tailGirth: 1 } });
      const tall = (f: Frame): number => {
        const b = part(f, "tail").map(markBox);
        return (
          Math.max(...b.map((x) => x.y1)) - Math.min(...b.map((x) => x.y0))
        );
      };
      assert.ok(tall(g) > tall(thin));
      let [e] = errors(draw({ asset: "green_iguana", dropTail: 0.5 }));
      assert.match(
        e!,
        /prop "dropTail": "dropTail" breaks a tail off across its fracture planes, and this reptile is not given them: give "autotomy": true/,
      );
      [e] = errors(draw({ ...gecko, dropTail: 2 }));
      assert.match(e!, /prop "dropTail": "dropTail" goes from a whole tail, 0/);
      [e] = errors(
        draw({
          ...gecko,
          autotomy: true,
          prehensile: true,
          dropTail: 0.5,
          coil: 0.5,
        }),
      );
      assert.match(e!, /leave one of them out/);
    });

    void test("it draws facing either way, from the side and above, as its tail drops", async () => {
      for (const facing of ["right", "left"]) {
        for (const view of ["side", "above"]) {
          for (const d of [0, 0.25, 0.6, 1]) {
            const f = await drawn({
              ...gecko,
              facing,
              view,
              dropTail: d,
              stride: 0.3,
            });
            assert.deepEqual(errors(f), [], `${facing} ${view} ${d}`);
          }
        }
      }
    });
  });
});
