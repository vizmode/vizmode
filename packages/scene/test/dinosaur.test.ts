import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  lerpColor,
  parseColor,
} from "../src/color.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  DINOSAUR_FORMS,
  dinosaurAnchors,
  dinosaurBounds,
  dinosaurBuild,
  dinosaurFeet,
  dinosaurMeasures,
  dinosaurMoods,
  dinosaurNeck,
} from "../src/dinosaur.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA, TAXON_NAMES } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);
const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = [
  "brachiosaurus",
  "stegosaurus",
  "triceratops",
  "tyrannosaurus_rex",
  "velociraptor",
];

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

function draw(nodes: Scene["nodes"]): Frame {
  return evaluateScene(scene(nodes), STANDARD_COMPONENTS, shaper, {
    assets: PINS,
  });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  const nodes = [{ id: "n", use: "Dinosaur", props }];
  await draw(nodes).pending;
  return draw(nodes);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);
const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));
const asset = (name: string): Asset<SpeciesBody> =>
  JSON.parse(text(name)) as Asset<SpeciesBody>;
const build = (name: string): Record<string, unknown> => asset(name).body.build;
const q = (name: string) => dinosaurBuild(build(name)).q;
const near = (got: number, want: number, by: number, what: string): void =>
  assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);

void suite("dinosaur", () => {
  void test("each species is an asset that keeps the contract, and says what is inferred", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = asset(name);
      assert.equal(s.body.plan, "Dinosaur");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Dinosaur!.includes(key), `${name} ${key}`);
      }
      // Extinct, what is known and inferred, and its living relatives, in
      // what a search answers with and in its cites.
      const notes = (s.notes ?? []).join(". ");
      for (const said of [/Extinct/, /Known from/, /[Ii]nferred/, /Birds/]) {
        assert.match(notes, said, name);
      }
      assert.ok(
        (s.body.cites ?? []).some((c) => /Extinct\..*Inferred: /.test(c.facts)),
        name,
      );
      // The index files it under the dinosaurs, as it files the birds.
      const groups = (id: string): string[] =>
        TAXA[id]!.map((i) => TAXON_NAMES[i]!);
      const id = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(groups(id).includes("dinosaurs"), name);
    }
    const chicken = JSON.parse(text("chicken")) as Asset;
    const hen = chicken.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
    assert.ok(TAXA[hen]!.some((i) => TAXON_NAMES[i] === "avian dinosaurs"));
  });

  void test("the skeletons are the species' as measured", () => {
    // Sue: shoulder to hip 0.225 of 12.29 m, femur 1.312 m, skull 1.394 m,
    // leg 3.300 m, and 3.66 to 3.96 m tall at the hips.
    const rex = q("tyrannosaurus_rex");
    near(rex.trunk, 0.225, 0.004, "trunk");
    near(rex.femur, 1.312 / 12.29, 0.002, "femur");
    near(rex.head, 1.394 / 12.29, 0.002, "skull");
    near(rex.femur + rex.tibia + rex.metatarsus, 3.3 / 12.29, 0.004, "leg");
    assert.ok(rex.tail > 0.5);
    const tall = dinosaurMeasures(dinosaurBuild(build("tyrannosaurus_rex")))[
      "hip"
    ]!;
    assert.ok(tall > 0.22 && tall < 3.96 / 12.29, `${tall}`);
    // Arms near 1 m long.
    near(rex.humerus + rex.radius + rex.hand, 1 / 12.29, 0.006, "arms");
    // Velociraptor, 2 m long, 0.5 m at the hips, a skull up to 23 cm.
    const raptor = dinosaurBuild(build("velociraptor"));
    near(raptor.q.head, 0.23 / 2, 0.005, "its skull");
    near(dinosaurMeasures(raptor)["hip"]!, 0.25, 0.03, "its hips");
    // Brachiosaurus: the humerus as long as the femur, so the shoulders
    // stand over the hips; Stegosaurus: short arms, the hips over them.
    const tallest = dinosaurMeasures(dinosaurBuild(build("brachiosaurus")));
    near(q("brachiosaurus").humerus / q("brachiosaurus").femur, 1, 0.02, "arm");
    assert.ok(tallest["shoulder"]! > tallest["hip"]! * 1.1);
    const low = dinosaurMeasures(dinosaurBuild(build("stegosaurus")));
    assert.ok(low["shoulder"]! < low["hip"]!);
    // Its bones as Maidment and others measured them, on a body of 5.8 m.
    const stego = q("stegosaurus");
    for (const [got, mm] of [
      [stego.femur, 868],
      [stego.tibia, 498],
      [stego.metatarsus, 100],
      [stego.humerus, 450],
      [stego.radius, 312],
      [stego.plates, 785],
      // Twelve neck vertebrae, 953 mm, and the one not measured.
      [stego.neck, 953],
    ] as const) {
      near(got, mm / 5800, 0.002, `${mm} mm`);
    }
    // Its head under 1 m up on a body 6.5 m long.
    assert.ok(low["head"]! < 0.2, `${low["head"]}`);
    // Triceratops: a skull near a third of its length, horns near 1 m.
    assert.ok(q("triceratops").head > 0.27);
    near(q("triceratops").horns, 1 / 8.5, 0.01, "horns");
  });

  void test("the tail is held clear of the ground, and every foot that is down is on it", () => {
    for (const name of SPECIES) {
      for (const mood of Object.keys(
        dinosaurMoods(dinosaurBuild(build(name)).form),
      )) {
        const b = dinosaurBuild({ ...build(name), mood });
        const m = dinosaurMeasures(b);
        assert.ok(m["tailTip"]! > 0.04, `${name} ${mood} tail ${m["tailTip"]}`);
        near(m["feet"]!, 0, 1e-9, `${name} ${mood} feet`);
      }
    }
  });

  void test("strides, each foot down for its share and still on the ground while the body passes", () => {
    for (const name of SPECIES) {
      const b = (stride: number) => dinosaurBuild({ ...build(name), stride });
      const { down } = b(0).walks;
      const steps = 40;
      const feet = Object.keys(dinosaurFeet(b(0)));
      assert.equal(feet.length, b(0).form === "theropod" ? 2 : 4);
      for (const foot of feet) {
        const at = Array.from(
          { length: steps },
          (_, i) => dinosaurFeet(b(1 + i / steps))[foot]!,
        );
        const on = at.filter((f) => f.down);
        near(on.length / steps, down, 0.03, `${name} ${foot}`);
        assert.ok(on.every((f) => Math.abs(f.y) < 1e-9));
        assert.ok(at.some((f) => f.y > 0.02));
        // Planted, it slips back under the body at one speed.
        const slips = at
          .map((f, i) => [f, at[(i + 1) % steps]!] as const)
          .filter(([f, g]) => f.down && g.down)
          .map(([f, g]) => g.x - f.x);
        near(Math.max(...slips), Math.min(...slips), 1e-6, `${name} ${foot}`);
        assert.ok(slips[0]! < 0);
      }
      // A whole count draws what any other does.
      const [one, three] = [dinosaurFeet(b(1)), dinosaurFeet(b(3))];
      for (const foot of feet) {
        near(three[foot]!.x, one[foot]!.x, 1e-9, `${name} ${foot}`);
        near(three[foot]!.y, one[foot]!.y, 1e-9, `${name} ${foot}`);
      }
    }
  });

  void test("a sauropod's forefoot lands before the hind foot across from it lifts", () => {
    // Lallensack and Falkingham 2022: a lateral-sequence walk in diagonal
    // couplets, held up across the diagonal through each step.
    const { lag, down } = dinosaurBuild(build("brachiosaurus")).walks;
    assert.ok(lag > 0.25 && lag < 0.5);
    assert.ok(lag < down - 0.5);
  });

  void test("every key it offers is drawn, in the pose that shows it", async () => {
    for (const name of SPECIES) {
      const all = new Set<string>();
      for (const props of [{}, { mouth: 1 }, { bones: true }]) {
        const f = await drawn({ asset: name, ...props });
        assert.deepEqual(errors(f), [], name);
        for (const k of keys(f)) {
          all.add(k);
        }
      }
      for (const p of asset(name).parts) {
        assert.ok(all.has(p.key), `${name} ${p.key}`);
      }
    }
    const has = async (name: string, key: string, props = {}) =>
      keys(await drawn({ asset: name, ...props })).has(key);
    assert.ok(await has("triceratops", "frill"));
    assert.ok(await has("triceratops", "browHorn"));
    assert.ok(await has("velociraptor", "sickleClaw"));
    assert.ok(await has("velociraptor", "wing"));
    assert.ok(!(await has("tyrannosaurus_rex", "wing")));
    assert.ok(!(await has("tyrannosaurus_rex", "teeth")));
    assert.ok(!(await has("tyrannosaurus_rex", "femur")));
    // Nineteen plates, and four spikes.
    const plates = [...keys(await drawn({ asset: "stegosaurus" }))];
    assert.equal(plates.filter((k) => /^plate\d+$/.test(k)).length, 19);
    const spikes = (await drawn({ asset: "stegosaurus" })).marks.filter((m) =>
      /\/spike\d$/.test(m.key),
    );
    assert.equal(spikes.length, 4);
  });

  void test("a limb's part is named on the near limb alone", async () => {
    for (const name of SPECIES) {
      const { marks } = await drawn({ asset: name, bones: true });
      for (const part of ["thigh", "shin", "foot", "femur", "humerus"]) {
        const named = marks.filter((m) => m.key.split("/").includes(part));
        assert.ok(named.length > 0, `${name} ${part}`);
        assert.ok(!named.some((m) => /Far\//.test(m.key)), `${name} ${part}`);
      }
    }
  });

  void test("bone stands out of the flesh on either page", async () => {
    for (const name of SPECIES) {
      const { marks } = await drawn({ asset: name, bones: true });
      for (const page of [BACKGROUND, LIGHT_BACKGROUND].map(parseColor)) {
        // As it shows: a see-through fill takes the page's color.
        const shown = (m: Mark) => {
          const [r, g, b, a] = (m.fill ?? m.stroke)!;
          return lerpColor(page, [r, g, b, 1], a * m.opacity);
        };
        const flesh = marks.filter((m) => m.key.includes("/flesh/"));
        // Its openings and grooves are not bone.
        const bone = marks.filter(
          (m) =>
            m.key.includes("/bones/") && !/orbit|opening|groove/.test(m.key),
        );
        assert.ok(flesh.length > 20 && bone.length > 100, name);
        const least = Math.min(
          ...flesh.flatMap((f) =>
            bone.map((b) => contrast(shown(f), shown(b))),
          ),
        );
        assert.ok(least >= 3, `${name}: ${least.toFixed(2)}`);
      }
    }
  });

  void test("a head stands out from its neck, which has a thickness of its own", () => {
    for (const name of SPECIES) {
      const { neck, nape, skull } = dinosaurNeck(dinosaurBuild(build(name)));
      assert.ok(skull > 1.12 * nape, `${name}: skull ${skull}, nape ${nape}`);
      // Thinner than a cone from chest to skull would be there, but for the
      // one whose short neck lies under its frill.
      const cone = (neck.at(0)! + nape) / 2;
      if (name !== "triceratops") {
        assert.ok(neck.at(1)! < 0.93 * cone, `${name}: ${neck.at(1)} ${cone}`);
      }
    }
  });

  // On the body. With its bones shown, a leader off the neck must cross
  // vertebrae or flesh, and the label to give is the vertebrae's; a horned
  // head lowered to feed covers the neck. Callouts says so of both.
  void test("a label on the neck leaves it clear of the rest", () => {
    for (const name of SPECIES) {
      for (const props of [
        {},
        { facing: "left" },
        { mood: "walking" },
        ...(name === "triceratops" ? [] : [{ mood: "feeding" }]),
      ]) {
        const { issues } = draw([
          {
            id: "n",
            use: "Dinosaur",
            props: { asset: name, ...props },
            place: [{ scale: 2 }, { center: [0, 0] }],
          },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: "n.neck", text: "neck" }] },
          },
        ]);
        assert.deepEqual(
          issues.map(formatIssue),
          [],
          `${name} ${JSON.stringify(props)}`,
        );
      }
    }
  });

  void test("a bone's label ends where that bone shows, whatever lies over it", () => {
    const bones = [
      "skull",
      "vertebrae",
      "ribs",
      "scapula",
      "pelvis",
      "ilium",
      "pubis",
      "ischium",
      "humerus",
      "radius",
      "femur",
      "tibia",
      "metatarsals",
    ];
    const sides = ["left", "right", "above", "below"];
    const found: string[] = [];
    for (const name of SPECIES) {
      for (const [k, look] of [{}, { mood: "walking" }].entries()) {
        for (const [j, facing] of ["right", "left"].entries()) {
          // Together, as a story labels them, then each alone, where its
          // label goes of itself and on a side asked for.
          const sets: [readonly string[], string | undefined][] = [
            [
              ["skull", "vertebrae", "ribs", "pelvis", "femur", "tibia"],
              undefined,
            ],
            ...bones.flatMap((bone, i): [string[], string | undefined][] => [
              [[bone], undefined],
              [[bone], sides[(i + j + 2 * k) % 4]],
            ]),
          ];
          for (const [parts, side] of sets) {
            const f = draw([
              {
                id: "n",
                use: "Dinosaur",
                props: { asset: name, bones: true, facing, ...look },
                place: [{ scale: 1.9 }, { center: [0, 0] }],
              },
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: parts.map((p) => ({
                    to: `n.${p}`,
                    text: p,
                    ...(side === undefined ? {} : { side }),
                  })),
                },
              },
            ]);
            assert.deepEqual(errors(f), [], `${name} ${parts.join()}`);
            found.push(
              ...misnamed(f, "c", "n", parts).map(
                (m) =>
                  `${name} ${JSON.stringify(look)} ${facing} ${side ?? ""} ${m}`,
              ),
            );
          }
        }
      }
    }
    assert.deepEqual(found, []);
  });

  void test("feeding takes every mouth to its food", () => {
    for (const name of SPECIES) {
      const mouth = (mood: string) =>
        dinosaurAnchors(dinosaurBuild({ ...build(name), mood }))["mouth"]!;
      const [calm, feeding] = [mouth("calm"), mouth("feeding")];
      assert.ok(calm[1] - feeding[1] > 0.1 * 4, name);
      if (name === "brachiosaurus") {
        // Reached out before it, over 5 m up on a body 22 m long.
        assert.ok(feeding[0] - calm[0] > 0.1 * 4);
        assert.ok((feeding[1] / 4) * 22 > 5);
      } else {
        assert.ok(feeding[1] / 4 < 0.11, name);
      }
    }
  });

  void test("a part that is not there says why", async () => {
    const labeled = async (
      props: Record<string, unknown>,
      part: string,
    ): Promise<string> => {
      const nodes = [
        { id: "n", use: "Dinosaur", props },
        {
          id: "c",
          use: "Callouts",
          props: { labels: [{ to: `n.${part}`, text: part }] },
        },
      ];
      await draw(nodes).pending;
      return errors(draw(nodes)).join("\n");
    };
    assert.match(await labeled({}, "teeth"), /mouth is shut/);
    assert.match(await labeled({}, "femur"), /"bones": true shows it/);
    assert.match(await labeled({}, "legFront"), /walks on two legs/);
    assert.match(await labeled({ form: "sauropod" }, "frill"), /horned skull/);
    assert.equal(await labeled({ mouth: 1 }, "teeth"), "");
  });

  void test("holds its box still through a stride, and fits what it draws", async () => {
    for (const name of SPECIES) {
      const boxes = [1, 1.3, 1.7, 2].map((stride) =>
        JSON.stringify(
          dinosaurBounds(dinosaurBuild({ ...build(name), stride })),
        ),
      );
      assert.equal(new Set(boxes).size, 1, name);
      for (const props of [
        {},
        { mood: "feeding" },
        { mood: "defensive" },
        { facing: "left" },
        { bones: true },
      ]) {
        const given = { ...build(name), ...props };
        const [x0, y0, x1, y1] = dinosaurBounds(dinosaurBuild(given));
        for (const m of (await drawn(given)).marks) {
          const b = markBox(m);
          const at = `${name} ${JSON.stringify(props)} ${m.key}`;
          assert.ok(b.x0 >= x0 - 0.06 && b.x1 <= x1 + 0.06, `${at} across`);
          assert.ok(b.y0 >= y0 - 0.06 && b.y1 <= y1 + 0.06, `${at} up`);
        }
      }
    }
  });

  void test("faces either way, its anchors mirrored", () => {
    for (const form of DINOSAUR_FORMS) {
      const right = dinosaurAnchors(dinosaurBuild({ form }));
      const left = dinosaurAnchors(dinosaurBuild({ form, facing: "left" }));
      assert.deepEqual(Object.keys(left), Object.keys(right));
      for (const [k, v] of Object.entries(right)) {
        near(left[k]![0], -v[0], 1e-9, `${form} ${k}`);
      }
    }
  });

  void test("refuses what it can't draw, in words that say what to give", async () => {
    const says = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join("\n");
    assert.match(await says({ mood: "angry" }), /no mood "angry"/);
    assert.match(await says({ stride: -1 }), /counts from 0/);
    assert.match(
      await says({ form: "sauropod", feathers: "wings" }),
      /drawn on a theropod/,
    );
    assert.match(await says({ fingers: 5 }), /1 to 3 fingers/);
    assert.match(
      await says({ proportions: { horns: 0.1 } }),
      /"skull": "horned"/,
    );
  });
});
