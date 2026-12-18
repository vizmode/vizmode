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
import { keepRenders } from "../src/memo.ts";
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

const TURTLES = [
  "galapagos_tortoise",
  "green_sea_turtle",
  "red_eared_slider",
  "eastern_box_turtle",
];

const PINS: AssetTable = Object.fromEntries(
  [...TURTLES, "orca"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Chelonian"): Frame {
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
  use = "Chelonian",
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

void suite("Chelonian", () => {
  void test("its eye and mouth anchors sit on the near side, where they are drawn", () => {
    for (const asset of TURTLES) {
      for (const facing of ["right", "left"]) {
        for (const mood of ["calm", "alert", "basking"]) {
          const f = draw({ asset, facing, mood });
          const what = `${asset} ${facing} ${mood}`;
          // On the near eye as drawn, not the far one behind the head.
          assert.ok(within(f, "eye", anchor(f, "eye")), what);
          assert.ok(within(f, "head", anchor(f, "mouth"), 0.01), what);
          // The head anchor is the head's top: above the mouth.
          assert.ok(anchor(f, "head")[1] > anchor(f, "mouth")[1], what);
        }
      }
    }
  });

  void test("draws a turtle's parts, each keyed by its plain name", async () => {
    const builds = [
      {
        shell: "flat",
        feet: "webbed",
        scutes: "lines",
        headMarks: "stripes",
        ear: "red",
        beak: "#d8c890",
        mood: "alert",
      },
      { shell: "sea", headMarks: "plates", scutes: "rays", view: "above" },
      {
        shell: "domed",
        feet: "claws",
        hinge: true,
        scutes: "spots",
        mood: "withdrawn",
      },
      { shell: "domed", view: "above" },
      { asset: "green_sea_turtle", stage: "egg" },
      { asset: "green_sea_turtle", stage: "hatching" },
    ];
    await Promise.all(builds.map((b) => drawn(b)));
    const k = new Set(builds.flatMap((b) => [...keys(draw(b))]));
    for (const [part] of PLAN_PARTS.Chelonian!) {
      assert.ok(k.has(part), part);
    }
    const f = draw(builds[0]!);
    assert.deepEqual(errors(f), []);
    for (const a of ["nose", "mouth", "eye", "head", "shell", "foot", "tail"]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("its options draw what varies across turtles", () => {
    // Its feet follow its shell when not given: a tortoise's columns, a
    // pond turtle's webbed feet, a sea turtle's flippers.
    assert.ok(keys(draw({ shell: "domed" })).has("foreleg"));
    const sea = keys(draw({ shell: "sea" }));
    assert.ok(sea.has("flipper") && !sea.has("foreleg"));
    const plain = keys(draw({}));
    for (const k of ["pattern", "ear", "beak", "hinge"]) {
      assert.ok(!plain.has(k), k);
    }
    // Scutes: five vertebrals, four costals a side, the marginals round
    // the rim, every one of them from above.
    const above = [...keys(draw({ view: "above" }))];
    assert.equal(above.filter((k) => /^v\d$/.test(k)).length, 5);
    assert.equal(above.filter((k) => /^[lr]\d$/.test(k)).length, 8);
    assert.ok(above.filter((k) => /^m\d+$/.test(k)).length >= 20);
    // A box turtle's hinge closes its shell only when it withdraws.
    assert.ok(!keys(draw({ hinge: true, feet: "claws" })).has("hinge"));
    assert.ok(
      keys(draw({ hinge: true, feet: "claws", mood: "withdrawn" })).has(
        "hinge",
      ),
    );
    // Withdrawn, a hidden-necked turtle's neck is out of sight; a
    // side-necked one's head folds under the rim, still in view.
    assert.ok(!keys(draw({ mood: "withdrawn" })).has("neck"));
    assert.ok(
      keys(draw({ neck: "side", feet: "claws", mood: "withdrawn" })).has("eye"),
    );
    // A domed shell stands higher than a flat one.
    const top = (f: Frame) => anchor(f, "shell")[1];
    assert.ok(
      top(draw({ shell: "domed" })) > top(draw({ shell: "flat" })) + 0.2,
    );
  });

  void test("it walks on diagonal pairs and strokes its flippers, at rest on whole counts", () => {
    const rest = draw({});
    assert.deepEqual(draw({ stride: 3 }).marks, rest.marks);
    const quarter = draw({ stride: 3.25 });
    const half = draw({ stride: 3.5 });
    const late = draw({ stride: 3.75 });
    // The near forefoot swings ahead, lifted, then pushes back on the ground.
    const ahead = (f: Frame) => anchor(f, "foot")[0] - anchor(rest, "foot")[0];
    const lift = (f: Frame) => anchor(f, "foot")[1] - anchor(rest, "foot")[1];
    assert.ok(ahead(quarter) > 0.01 && lift(quarter) > 0.01);
    assert.ok(ahead(half) > ahead(quarter) && Math.abs(lift(half)) < 1e-9);
    assert.ok(ahead(late) < ahead(half) - 0.01 && Math.abs(lift(late)) < 1e-9);
    assert.deepEqual(marks(quarter), marks(rest));
    // A sea turtle's fore flippers beat together, down and then up.
    const swim = { shell: "sea", mood: "swimming" };
    const still = draw(swim);
    assert.deepEqual(draw({ ...swim, stroke: 2 }).marks, still.marks);
    const fy = (f: Frame) => anchor(f, "foot")[1] - anchor(still, "foot")[1];
    const down = draw({ ...swim, stroke: 2.25 });
    const up = draw({ ...swim, stroke: 2.75 });
    assert.ok(fy(down) < -0.05 && fy(up) > 0.05, `${fy(down)} ${fy(up)}`);
    // Raised higher than lowered, as a sea turtle flies: the near
    // flipper's tip clears the shell, never lying edge-on across it.
    assert.ok(fy(up) > -fy(down) * 1.3, `${fy(down)} ${fy(up)}`);
  });

  void test("each mood changes the body as a turtle's does, and a number given wins", () => {
    const opts = { shell: "flat", feet: "webbed" };
    const calm = draw(opts);
    const alert = draw({ ...opts, mood: "alert" });
    const withdrawn = draw({ ...opts, mood: "withdrawn" });
    const basking = draw({ ...opts, mood: "basking" });
    const swimming = draw({ ...opts, mood: "swimming" });
    const x = (f: Frame, a: string) => anchor(f, a)[0];
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Alert stands taller, the head raised.
    assert.ok(y(alert, "shell") > y(calm, "shell") + 0.02);
    assert.ok(y(alert, "head") > y(calm, "head") + 0.05);
    // Withdrawn draws the head into the shell, out of sight, and sets it
    // down; part way, the head is drawn back.
    assert.equal(withdrawn.nodes.get("n")!.anchors["nose"], undefined);
    assert.ok(
      x(draw({ ...opts, neckOut: 0.3 }), "nose") < x(calm, "nose") - 0.1,
    );
    assert.ok(y(withdrawn, "shell") < y(calm, "shell"));
    // Basking lies on the plastron, its legs stretched out behind.
    assert.ok(y(basking, "shell") < y(calm, "shell"));
    // Swimming reaches the forefeet forward.
    assert.ok(x(swimming, "foot") > x(calm, "foot") + 0.05);
    // The layout box holds whatever the mood, so a mood never moves it.
    for (const f of [alert, withdrawn, basking, swimming]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's.
    assert.deepEqual(
      anchor(
        draw({ ...opts, mood: "alert", neckOut: 0.6, lift: 0.2, stand: 0.45 }),
        "nose",
      ),
      anchor(calm, "nose"),
    );
  });

  void test("names the head and the tail only while they show out of the shell", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Chelonian", props },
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
      assert.equal(
        (await drawn(props)).nodes.get("n")!.anchors[part],
        undefined,
      );
    };
    const turtle = { asset: "eastern_box_turtle" };
    for (const part of ["head", "eye", "mouth", "nose"]) {
      await refused({ ...turtle, mood: "withdrawn" }, part, /raise "neckOut"/);
      assert.deepEqual(await named(turtle, part), []);
    }
    await refused({ ...turtle, neckOut: 0 }, "head", /drawn into the shell/);
    // From above, withdrawn, the tail is under the shell too.
    await refused(
      { ...turtle, mood: "withdrawn", view: "above" },
      "tail",
      /raise "legs"/,
    );
    assert.deepEqual(await named({ ...turtle, mood: "withdrawn" }, "tail"), []);
  });

  void test("facing left mirrors it", () => {
    const right = draw({ mood: "alert" });
    const left = draw({ mood: "alert", facing: "left" });
    for (const k of ["nose", "eye", "mouth", "head", "shell", "foot", "tail"]) {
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
      /^node "n": prop "mood": there is no mood "angry".*a Chelonian's moods are calm, alert, withdrawn, basking, swimming/,
    );
    [e] = errors(draw({ mood: "withdrwn" }));
    assert.match(e!, /did you mean "withdrawn"/);
    [e] = errors(draw({ shell: "domed", mood: "swimming" }));
    assert.match(
      e!,
      /prop "mood": a tortoise's column legs walk and never swim/,
    );
    [e] = errors(draw({ shell: "sea", mood: "withdrawn" }));
    assert.match(
      e!,
      /prop "mood": a sea turtle cannot draw its head or flippers into its shell/,
    );
    [e] = errors(draw({ shell: "sea", stride: 1 }));
    assert.match(
      e!,
      /prop "stride": "stride" counts steps of a walk, and flippers stroke/,
    );
    [e] = errors(draw({ shell: "domed", stroke: 1 }));
    assert.match(
      e!,
      /prop "stroke": "stroke" counts swimming strokes, and a tortoise's column legs only walk/,
    );
    [e] = errors(draw({ shell: "sea", hinge: true }));
    assert.match(e!, /prop "hinge": "hinge" closes a box turtle's shell/);
    [e] = errors(draw({ shell: "round" }));
    assert.match(e!, /prop "shell"/);
  });

  void test("its species round-trip: pinned, drawn by Chelonian alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Chelonian, "asset");
    assert.deepEqual(
      assetNames({
        add: [
          { id: "c", use: "Chelonian", props: { asset: "red_eared_slider" } },
        ],
      }),
      ["red_eared_slider"],
    );
    for (const name of TURTLES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Chelonian");
      assert.deepEqual(s.views, ["lateral", "top"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      const flippers = s.body.build.feet === "flippers";
      for (const mood of [
        "calm",
        "alert",
        "withdrawn",
        "basking",
        "swimming",
      ]) {
        if (
          (mood === "withdrawn" && flippers) ||
          (mood === "swimming" && s.body.build.feet === "columns")
        ) {
          continue;
        }
        for (const view of ["side", "above"]) {
          const f = await drawn({
            asset: name,
            mood,
            view,
            ...(flippers ? { stroke: 0.4 } : { stride: 0.4 }),
          });
          assert.deepEqual(errors(f), [], `${name} ${mood} ${view}`);
        }
      }
      // What the species says it has, it draws: at rest, in a mood that
      // shows it, or, for one with young, at a stage before it is grown.
      const k = new Set(
        (
          await Promise.all(
            [
              { mood: "calm" },
              { mood: "alert" },
              ...(flippers ? [] : [{ mood: "withdrawn" }]),
              ...(s.body.build.young === undefined
                ? []
                : [{ stage: "egg" }, { stage: "hatching" }]),
            ].map((state) => drawn({ asset: name, ...state })),
          )
        ).flatMap((f) => [...keys(f)]),
      );
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const slider = (JSON.parse(text("red_eared_slider")) as Asset<SpeciesBody>)
      .body.build;
    const longer = await drawn({
      asset: "red_eared_slider",
      proportions: { neck: 1.3 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(slider, { proportions: { neck: 1.3 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "orca" }));
    assert.match(
      e!,
      /prop "asset": "orca" is drawn by Cetacean, not Chelonian/,
    );
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "stride",
      "stroke",
      "neckOut",
      "lift",
      "legs",
      "stand",
      "splay",
      "swim",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Chelonian!.includes(k), k);
    }
  });

  void test("a frame of a walk, a stroke or a drive that moves no shell is the turtle drawn alone", async () => {
    // These move the head, the legs or the tail, so the carapace is kept
    // apart from them: a frame drawn after another is the frame drawn
    // with nothing kept. Standing and splaying move the shell, and are
    // drawn anew.
    for (const [asset, prop] of [
      ["galapagos_tortoise", "stride"],
      ["green_sea_turtle", "stroke"],
      ["galapagos_tortoise", "neckOut"],
      ["galapagos_tortoise", "legs"],
      ["galapagos_tortoise", "stand"],
    ] as const) {
      const props = { asset };
      await drawn({ ...props, [prop]: 0.8 });
      const after = draw({ ...props, [prop]: 0.3 });
      assert.deepEqual(errors(after), [], prop);
      keepRenders(false);
      const alone = await drawn({ ...props, [prop]: 0.3 });
      keepRenders(true);
      assert.deepEqual(after.marks, alone.marks, prop);
    }
  });
});
