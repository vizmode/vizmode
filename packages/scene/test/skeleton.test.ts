import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { encode } from "../scripts/anatomy.ts";
import type { Lists } from "../scripts/bodyparts3d.ts";
import { sided } from "../scripts/bodyparts3d.ts";
import type { FigureDef } from "../scripts/skeleton.ts";
import { census, naming, specOf } from "../scripts/skeleton.ts";
import type { Figure, FigureDrawing, FigurePart } from "../src/atlas.ts";
import { decodeLoop } from "../src/atlas.ts";

const DIR = new URL("../anatomy/figures/", import.meta.url);

/** One side's drawing, each part with its plain name from the head. */
interface FigureSide {
  readonly width: number;
  readonly height: number;
  readonly parts: readonly (FigurePart & { readonly name: string })[];
}

/** A figure as these checks read it: its view, source and sides. */
interface Read extends FigureSide {
  readonly view: string;
  readonly source: string;
  readonly left?: FigureSide;
}

function read(name: string): Read {
  const a = JSON.parse(
    fs.readFileSync(new URL(`${name}.json`, DIR), "utf8"),
  ) as Figure;
  const names = new Map(a.parts.map((p) => [p.key, p.name]));
  const side = (d: FigureDrawing): FigureSide => ({
    width: d.width,
    height: d.height,
    parts: d.parts.map((p) => ({ ...p, name: names.get(p.key) ?? "" })),
  });
  return {
    ...side(a.body),
    view: a.views[0]!,
    source: a.sources[0]!.id,
    ...(a.body.left === undefined ? {} : { left: side(a.body.left) }),
  };
}

/** Every figure there is, by name, as read. */
const FIGURES: readonly (readonly [string, Read])[] = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => [f.slice(0, -".json".length), read(f.slice(0, -".json".length))]);

/** A part's middle across, in its figure's pixels, x to the viewer's right. */
function across(side: FigureSide, key: string): number {
  const part = side.parts.find((p) => p.key === key);
  assert.ok(part !== undefined, `no part ${key}`);
  const xs = part.d.flatMap((l) => decodeLoop(l).map(([x]) => x));
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}

const sidesOf = (f: Read): [string, FigureSide][] =>
  f.left === undefined
    ? [["", f]]
    : [
        ["right", f],
        ["left", f.left],
      ];

void suite("the skeleton's figures", () => {
  void test("a figure of both sides puts the patient's right where its view does", () => {
    // From the front and from below, the patient's right is on the
    // viewer's left; from behind and from above, on the viewer's right.
    const toTheLeft: Record<string, boolean> = {
      front: true,
      bottom: true,
      back: false,
      top: false,
    };
    let pairs = 0;
    for (const [name, entry] of FIGURES) {
      const rightLeft = toTheLeft[entry.view];
      if (rightLeft === undefined) {
        continue;
      }
      const f = read(name);
      for (const p of f.parts.filter((q) => q.key.startsWith("right_"))) {
        const twin = `left_${p.key.slice("right_".length)}`;
        if (!f.parts.some((q) => q.key === twin)) {
          continue;
        }
        pairs++;
        assert.equal(
          across(f, p.key) < across(f, twin),
          rightLeft,
          `${name}: ${p.key} beside ${twin}`,
        );
      }
    }
    assert.ok(pairs > 200, `${pairs} pairs`);
  });

  void test("a limb's outer bones lie on its outer side, right and left", () => {
    // [figure, the outer part, the inner, outer on the viewer's left for the right]
    const checks: [string, string, string, boolean][] = [
      ["forearm", "radius", "ulna", true],
      ["elbow", "radius", "ulna", true],
      ["hand", "metacarpal_1", "metacarpal_5", true],
      ["upper_limb", "radius", "ulna", true],
      ["lower_leg", "fibula", "tibia", true],
      ["lower_limb", "fibula", "tibia", true],
      ["ankle", "fibula", "tibia", true],
      // From above, the big toe is the inner side: the right foot's on
      // the viewer's left.
      ["foot", "metatarsal_5", "metatarsal_1", false],
      // From the outer side, the right foot's toes point to the viewer's
      // right; from the inner side, to the left.
      ["foot_side", "calcaneus", "metatarsal_1", true],
      ["foot_inner", "calcaneus", "metatarsal_1", false],
      ["shoulder", "humerus", "clavicle", true],
      ["shoulder_back", "humerus", "clavicle", false],
    ];
    for (const [name, outer, inner, onLeft] of checks) {
      const f = read(name);
      assert.ok(f.left !== undefined, `${name} has a left`);
      assert.equal(
        across(f, outer) < across(f, inner),
        onLeft,
        `${name}, right: ${outer} beside ${inner}`,
      );
      assert.equal(
        across(f.left, outer) < across(f.left, inner),
        !onLeft,
        `${name}, left: ${outer} beside ${inner}`,
      );
    }
  });

  void test("no figure's left is its right mirrored", () => {
    const mirrored = (p: FigurePart, width: number) =>
      p.d.map((enc) =>
        encode(
          decodeLoop(enc).map(([x, y]) => [width - x, y] as [number, number]),
        ),
      );
    for (const [name, entry] of FIGURES) {
      if (entry.left === undefined) {
        continue;
      }
      const f = read(name);
      for (const p of f.parts) {
        const l = f.left!.parts.find((q) => q.key === p.key);
        assert.ok(l !== undefined, `${name}: the left has ${p.key}`);
        assert.notDeepEqual(l.d, mirrored(p, f.width), `${name}: ${p.key}`);
      }
    }
  });

  void test("every part of every figure is keyed and named, each with its FMA concepts", () => {
    for (const [name] of FIGURES) {
      const f = read(name);
      for (const [side, s] of sidesOf(f)) {
        const keys = s.parts.map((p) => p.key);
        assert.equal(new Set(keys).size, keys.length, `${name} ${side}`);
        for (const p of s.parts) {
          assert.match(p.key, /^[a-z][a-z0-9_]*$/, `${name}: ${p.key}`);
          assert.ok(p.name.length > 0, `${name}: ${p.key}`);
          if (f.source === "bodyparts3d") {
            assert.ok(p.fma.length > 0, `${name}: ${p.key} has no FMA`);
            for (const id of p.fma) {
              assert.match(id, /^FMA\d+$/, `${name}: ${p.key}`);
            }
          }
        }
      }
    }
  });
});

/** A small tree in BodyParts3D's shape, for the generator. */
function lists(): Lists {
  const names: [string, string][] = [
    ["FMA1", "bone organ"],
    ["FMA2", "femur"],
    ["FMA3", "right femur"],
    ["FMA4", "left femur"],
    ["FMA5", "zone of bone organ"],
    ["FMA6", "manubrium"],
    ["FMA7", "sternum"],
    ["FMA8", "intervertebral disk"],
    ["FMA9", "intervertebral disk of fifth lumbar vertebra"],
    ["FMA10", "costal cartilage"],
    ["FMA11", "tooth"],
    ["FMA12", "right thigh"],
    ["FMA13", "left thigh"],
    ["FMA14", "fifth lumbar vertebra"],
    ["FMA15", "sacrum"],
    ["FMA16", "right first costal cartilage"],
    ["FMA17", "right upper canine tooth"],
  ];
  const els: [string, string][] = [
    ["FMA3", "E1"],
    ["FMA4", "E2"],
    ["FMA6", "E3"],
    ["FMA9", "E4"],
    ["FMA14", "E5"],
    ["FMA15", "E6"],
    ["FMA16", "E7"],
    ["FMA17", "E8"],
  ];
  const isa = new Map(els.map(([c, e]) => [c, new Set([e])]));
  for (const [cls, kids] of [
    ["FMA1", ["FMA3", "FMA4", "FMA14", "FMA15"]],
    ["FMA2", ["FMA3", "FMA4"]],
    ["FMA8", ["FMA9"]],
  ] as const) {
    isa.set(cls, new Set(kids.map((k) => isa.get(k)!).flatMap((s) => [...s])));
  }
  return {
    name: new Map(names),
    id: new Map(names.map(([a, b]) => [b, a])),
    kids: new Map([
      ["FMA1", ["FMA2", "FMA14", "FMA15"]],
      ["FMA2", ["FMA3", "FMA4"]],
      ["FMA5", ["FMA6"]],
      ["FMA8", ["FMA9"]],
      ["FMA10", ["FMA16"]],
      ["FMA11", ["FMA17"]],
    ]),
    wholes: new Map([["FMA6", ["FMA7"]]]),
    isa,
    partof: new Map([
      ["FMA12", new Set(["E1"])],
      ["FMA13", new Set(["E2"])],
      ["FMA7", new Set(["E3"])],
    ]),
  };
}

void suite("the skeleton's specs, from BodyParts3D's trees", () => {
  void test("the bones are the is-a leaves under bone organ, and the wholes of bone zones", () => {
    const bones = census(lists(), "/nowhere");
    const of = (t: string) =>
      bones
        .filter((b) => b.tissue === t)
        .map((b) => b.term)
        .sort();
    assert.deepEqual(of("bone"), [
      "fifth lumbar vertebra",
      "left femur",
      "right femur",
      "sacrum",
      "sternum",
    ]);
    assert.deepEqual(
      bones.find((b) => b.term === "sternum")!.zones!.map((z) => z.term),
      ["manubrium"],
    );
    assert.deepEqual(of("cartilage"), [
      "intervertebral disk of fifth lumbar vertebra",
      "right first costal cartilage",
    ]);
    assert.deepEqual(of("tooth"), ["right upper canine tooth"]);
  });

  void test("a term's side is found where it stands", () => {
    assert.deepEqual(sided("right femur"), { side: "right", kind: "femur" });
    assert.deepEqual(sided("distal phalanx of left index finger"), {
      side: "left",
      kind: "distal phalanx of index finger",
    });
    assert.deepEqual(sided("sacrum"), { side: null, kind: "sacrum" });
  });

  void test("a key is the FMA term in snake case, and a numbered series as clinicians number it", () => {
    const key = (k: string) => naming(k).key;
    assert.equal(key("hip bone"), "hip_bone");
    assert.equal(key("navicular bone of foot"), "navicular_bone_of_foot");
    assert.equal(
      key("proximal phalanx of index finger"),
      "proximal_phalanx_of_index_finger",
    );
    assert.equal(key("atlas"), "c1");
    assert.equal(key("twelfth thoracic vertebra"), "t12");
    assert.equal(key("fourth lumbar vertebra"), "l4");
    assert.equal(key("intervertebral disk of axis"), "disk_c2_c3");
    assert.equal(
      key("intervertebral disk of seventh cervical vertebra"),
      "disk_c7_t1",
    );
    assert.equal(
      key("intervertebral disk of fifth lumbar vertebra"),
      "disk_l5_s1",
    );
    assert.equal(key("third rib"), "rib_3");
    assert.equal(key("seventh costal cartilage"), "costal_cartilage_7");
    assert.equal(key("fifth metacarpal bone"), "metacarpal_5");
    assert.equal(key("first metatarsal bone"), "metatarsal_1");
    assert.equal(
      naming("fifth metacarpal bone").name,
      "Little finger's hand bone (fifth metacarpal)",
    );
    assert.equal(
      naming("intervertebral disk of fourth lumbar vertebra").name,
      "Disk between L4 and L5",
    );
    assert.equal(naming("femur").name, "Thigh bone (femur)");
    // A phalanx by where it sits: "base bone of the thumb" would read as
    // the thumb's base, its joint at the wrist.
    assert.equal(
      naming("proximal phalanx of thumb").name,
      "Thumb's bone nearest the hand (proximal phalanx)",
    );
    assert.equal(
      naming("middle phalanx of ring finger").name,
      "Ring finger's middle bone (middle phalanx)",
    );
    assert.equal(
      naming("distal phalanx of ring finger").name,
      "Ring finger's tip bone (distal phalanx)",
    );
    assert.equal(
      naming("proximal phalanx of big toe").name,
      "Big toe's bone nearest the foot (proximal phalanx)",
    );
    assert.throws(
      () => naming("unheard-of bone"),
      /no lay name for "unheard-of bone"/,
    );
  });

  void test("a vertebra's canal is the space in its ring, behind the body, on the middle", () => {
    for (const [name, bone] of [
      ["cervical_vertebra", "c5"],
      ["thoracic_vertebra", "t7"],
      ["lumbar_vertebra", "l5"],
      ["disk_nerves", "l5"],
    ] as const) {
      const fig = read(name);
      const box = (key: string) => {
        const pts = fig.parts
          .find((p) => p.key === key)!
          .d.flatMap((l) => decodeLoop(l));
        const [xs, ys] = [pts.map(([x]) => x), pts.map(([, y]) => y)];
        return {
          left: Math.min(...xs),
          right: Math.max(...xs),
          top: Math.min(...ys),
          bottom: Math.max(...ys),
        };
      };
      const [canal, ring] = [box("spinal_canal"), box(bone)];
      assert.ok(canal.left > ring.left && canal.right < ring.right, name);
      assert.ok(canal.top > ring.top && canal.bottom < ring.bottom, name);
      const middle = (b: typeof canal) => (b.left + b.right) / 2;
      assert.ok(
        Math.abs(middle(canal) - middle(ring)) < 0.03 * fig.width,
        `${name}: never the hole in its side process`,
      );
      // Seen from above, the front is up.
      const disk = fig.parts.find((p) => p.key.startsWith("disk_"))!.key;
      assert.ok(canal.bottom > box(disk).bottom, name);
      assert.match(
        fig.parts.find((p) => p.key === "spinal_canal")!.name,
        /a space/,
      );
    }
  });

  void test("a figure for each side names its side's bones by {side}, and both sides' by their side", () => {
    const l = lists();
    const bones = census(l, "/nowhere");
    const thigh: FigureDef = {
      name: "t",
      title: "t",
      view: "front",
      sides: true,
      regions: ["{side} thigh"],
      margin: 5,
    };
    const spec = specOf(thigh, l, bones);
    assert.equal(spec.sides, true);
    assert.deepEqual(
      spec.parts.map((p) => [p.key, p.concepts]),
      [["femur", ["{side} femur"]]],
    );
    assert.deepEqual(spec.clip, { concepts: ["{side} femur"], margin: 5 });
    const whole: FigureDef = {
      name: "w",
      title: "w",
      view: "front",
      regions: ["*"],
      margin: 5,
      cartilage: true,
      teeth: true,
    };
    assert.deepEqual(
      specOf(whole, l, bones)
        .parts.map((p) => p.key)
        .sort(),
      [
        // Beside L5; the first rib's cartilage has no rib here.
        "disk_l5_s1",
        "l5",
        "left_femur",
        "manubrium",
        "right_femur",
        "sacrum",
        "upper_teeth",
      ],
    );
  });
});
