import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { tempDirSync } from "../../host-local/test/temp.ts";
import {
  aboveOf,
  bandMesh,
  halfOf,
  liningOf,
  pieceOf,
  shifted,
  transformOf,
} from "../scripts/anatomy.ts";
import type { Lists } from "../scripts/bodyparts3d.ts";
import { nodeTerm, structuresUnder } from "../scripts/body/common.ts";
import { wholeOf } from "../scripts/body/muscles.ts";
import { cordLevel } from "../scripts/body/nervous.ts";
import type { Figure, FigureDrawing } from "../src/atlas.ts";
import { decodeLoop } from "../src/atlas.ts";

const DIR = new URL("../anatomy/figures/", import.meta.url);

/** A figure's asset. */
function asset(name: string): Figure {
  return JSON.parse(
    fs.readFileSync(new URL(`${name}.json`, DIR), "utf8"),
  ) as Figure;
}

/** A figure's drawing. */
function read(name: string): FigureDrawing {
  return asset(name).body;
}

/** The figures whose parts scripts/body/'s systems list; keyed.test.ts has the others. */
const FIGURES = {
  nervous: [
    "brain_lobes",
    "brain_top",
    "brain_base",
    "brain_inside",
    "brain_deep",
    "brain_deep_top",
    "ventricles",
    "ventricles_top",
    "ventricles_front",
    "visual_pathway",
    "spinal_cord",
    "spinal_cord_side",
  ],
  eye: [
    "eye_inside",
    "eye_muscles",
    "eye_muscles_side",
    "eye_nerves",
    "tear_system",
    "eye_front_inside",
    "eye_angle",
    "retina",
  ],
  ear: ["ear"],
  reproductive: [
    "male_reproductive",
    "male_reproductive_side",
    "prostate",
    "prostate_side",
    "prostate_inside",
    "female_reproductive",
    "female_reproductive_side",
    "uterus_inside",
    "breast",
    "breast_inside",
  ],
  muscles: [
    "muscles",
    "muscles_back",
    "muscles_side",
    "shoulder_muscles",
    "shoulder_muscles_back",
    "arm_muscles",
    "arm_muscles_back",
    "forearm_muscles",
    "forearm_muscles_back",
    "hand_muscles",
    "hip_muscles",
    "hip_muscles_side",
    "thigh_muscles",
    "thigh_muscles_back",
    "leg_muscles",
    "leg_muscles_back",
    "foot_muscles",
    "neck_muscles",
    "back_muscles",
    "trunk_muscles",
    "pelvic_floor_muscles",
  ],
  knee: ["knee_joint", "knee_joint_side", "knee_menisci", "knee_cruciates"],
};

/** A part's middle, in its figure's pixels: x to the viewer's right, y down. */
function middle(side: FigureDrawing, key: string): [number, number] {
  const part = side.parts.find((p) => p.key === key);
  assert.ok(part !== undefined, `no part ${key}`);
  const pts = part.d.flatMap((l) => decodeLoop(l));
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
}

void suite("the systems' figures", () => {
  void test("a brain seen from the left has its front on the viewer's left", () => {
    for (const name of ["brain_lobes", "brain_inside"]) {
      const f = read(name);
      assert.ok(
        middle(f, "frontal_lobe")[0] < middle(f, "occipital_lobe")[0],
        name,
      );
      assert.ok(
        middle(f, "frontal_lobe")[1] < middle(f, "cerebellum")[1],
        `${name}: the cerebellum lies below`,
      );
    }
    const deep = read("brain_deep");
    assert.ok(middle(deep, "amygdala")[0] < middle(deep, "thalamus")[0]);
  });

  void test("the spinal cord runs top to bottom, C1 to S5, behind its disks", () => {
    for (const name of ["spinal_cord", "spinal_cord_side"]) {
      const f = read(name);
      const ys = ["c1", "c8", "t1", "t12", "l1", "s5"].map(
        (l) => middle(f, `${l}_segment`)[1],
      );
      assert.deepEqual(
        ys,
        [...ys].sort((a, b) => a - b),
        name,
      );
    }
    // From the left side, the disks lie in front: toward the viewer's left.
    const side = read("spinal_cord_side");
    assert.ok(middle(side, "disk_t6_t7")[0] < middle(side, "t8_segment")[0]);
  });

  void test("the left eye from the front has its tear gland outward and its optic disc toward the nose", () => {
    // From the front, the body's left is the viewer's right: the left
    // eye's outer side is on the right, its nose side on the left.
    const tears = read("tear_system");
    assert.ok(middle(tears, "lacrimal_gland")[0] > middle(tears, "cornea")[0]);
    assert.ok(middle(tears, "lacrimal_sac")[0] < middle(tears, "cornea")[0]);
    const retina = read("retina");
    assert.ok(middle(retina, "optic_disc")[0] < middle(retina, "macula")[0]);
    // A node beneath another, drawn as its own part, leaves the other's:
    // the macula is not also the retina's.
    assert.ok(retina.parts.some((p) => p.key === "macula"));
    assert.ok(retina.parts.some((p) => p.key === "fovea"));
  });

  void test("the left ear seen from the left sits behind the cheekbone", () => {
    const ear = read("ear");
    assert.ok(middle(ear, "auricle")[0] > middle(ear, "zygomatic_bone")[0]);
    assert.ok(middle(ear, "auricle")[1] < middle(ear, "mandible")[1]);
  });

  void test("the reproductive organs lie on the sides their views put them", () => {
    // From the front, the body's right is on the viewer's left.
    const male = read("male_reproductive");
    assert.ok(middle(male, "right_testis")[0] < middle(male, "left_testis")[0]);
    assert.ok(middle(male, "prostate")[1] < middle(male, "glans")[1]);
    const female = read("female_reproductive");
    assert.ok(middle(female, "right_ovary")[0] < middle(female, "uterus")[0]);
    assert.ok(middle(female, "left_ovary")[0] > middle(female, "uterus")[0]);
    assert.ok(middle(female, "uterus")[1] < middle(female, "cervix")[1]);
    // From above, front up and the right on the viewer's right: the
    // stroma lies in front, the peripheral zone behind it.
    const zones = read("prostate_inside");
    assert.ok(
      middle(zones, "right_anterior_stroma")[1] <
        middle(zones, "right_central_zone")[1],
    );
    assert.ok(
      middle(zones, "right_peripheral_zone")[0] >
        middle(zones, "left_peripheral_zone")[0],
    );
  });

  void test("the muscles are the right's, each muscle one part, on the bones it lies on", () => {
    for (const name of FIGURES.muscles) {
      const a = asset(name);
      assert.ok(a.title.includes("right"), `${name}: says it is the right`);
      assert.ok(a.systems?.includes("muscular") === true, name);
      assert.ok(
        a.parts.every((p) => !/^(left|right)_/.test(p.key)),
        `${name}: one side, unkeyed by side`,
      );
    }
    const arm = asset("arm_muscles");
    const keys = arm.parts.map((p) => p.key);
    assert.ok(keys.includes("biceps_brachii"));
    assert.ok(!keys.some((k) => /head_of_biceps/.test(k)));
    // From the front, the right arm is on the viewer's left of its chest;
    // the biceps lies in front of the arm bone, above the forearm's.
    const front = read("arm_muscles");
    assert.ok(middle(front, "biceps_brachii")[1] < middle(front, "radius")[1]);
    // A region's figure draws no bone of a region it does not show: the
    // arm's, only the arm's bones and the girdle its muscles attach to.
    for (const name of ["arm_muscles", "arm_muscles_back"]) {
      const bones = asset(name)
        .parts.filter((p) => p.system !== "muscle")
        .map((p) => p.key)
        .sort();
      assert.deepEqual(
        bones,
        ["clavicle", "humerus", "radius", "scapula", "ulna"],
        name,
      );
    }
    const foot = asset("foot_muscles").parts.map((p) => p.key);
    assert.ok(!foot.includes("humerus") && !foot.includes("scapula"));
    assert.ok(!foot.some((k) => /^(rib_|disk_|[tcl]\d)/.test(k)));
  });

  void test("the knee's soft parts lie where each side's view puts them", () => {
    for (const side of ["right", "left"] as const) {
      const of = (name: string) => {
        const a = asset(name).body;
        const d = side === "right" ? a : a.left;
        assert.ok(d !== undefined, `${name} has no ${side}`);
        return d;
      };
      // From the front, the patient's right is on the viewer's left: the
      // right knee's outer side, its lateral meniscus and LCL, too.
      const front = of("knee_joint");
      const outer = side === "right" ? -1 : 1;
      const lateral = middle(front, "lateral_meniscus")[0];
      const medial = middle(front, "medial_meniscus")[0];
      assert.ok(
        (lateral - medial) * outer > 0,
        `${side}: menisci from the front`,
      );
      assert.ok(
        (middle(front, "lateral_collateral_ligament")[0] -
          middle(front, "medial_collateral_ligament")[0]) *
          outer >
          0,
        `${side}: collaterals from the front`,
      );
      // The menisci lie at the joint line, between femur and tibia.
      assert.ok(
        middle(front, "femur")[1] < middle(front, "medial_meniscus")[1],
      );
      assert.ok(
        middle(front, "medial_meniscus")[1] < middle(front, "tibia")[1],
      );
      // From above, front up and the patient's right on the viewer's
      // right: the right knee's lateral meniscus is on the right, and the
      // ACL in front of the PCL.
      const top = of("knee_menisci");
      assert.ok(
        (middle(top, "lateral_meniscus")[0] -
          middle(top, "medial_meniscus")[0]) *
          -outer >
          0,
        `${side}: menisci from above`,
      );
      assert.ok(
        middle(top, "anterior_cruciate_ligament")[1] <
          middle(top, "posterior_cruciate_ligament")[1],
      );
      assert.ok(
        middle(top, "patellar_tendon")[1] < middle(top, "tibial_cartilage")[1],
      );
      // From the outer side, the right knee's front faces the viewer's
      // right: the kneecap lies that way of the femur, and seated in its
      // groove, its cartilage meeting the femur's, never floating off it.
      const s = of("knee_joint_side");
      assert.ok(
        (middle(s, "patella")[0] - middle(s, "femur")[0]) * -outer > 0,
        `${side}: the kneecap from the side`,
      );
      const loops = (key: string) =>
        s.parts.find((p) => p.key === key)!.d.flatMap((l) => decodeLoop(l));
      const kneecap = loops("patellar_cartilage");
      const groove = [...loops("femoral_cartilage"), ...loops("femur")];
      const gap = Math.min(
        ...kneecap.map(([x, y]) =>
          Math.min(...groove.map(([u, v]) => Math.hypot(x - u, y - v))),
        ),
      );
      assert.ok(gap < 4, `${side}: the kneecap ${gap} px off its groove`);
      // Cut down the notch, which passes the kneecap's inner edge, the
      // kneecap and its tendons would be slivers standing off the femur.
      const cut = of("knee_cruciates");
      assert.ok(
        cut.parts.every((p) => !/patella|tendon/.test(p.key)),
        `${side}: the cut leaves out the kneecap and its tendons`,
      );
    }
  });

  void test("the systems' figures each name their source, and an Atlas figure its parts' FMA concepts where FMA has them", () => {
    for (const name of [
      "spinal_cord",
      "spinal_cord_side",
      "eye_front_inside",
      "eye_angle",
      "retina",
      "prostate",
      "female_reproductive",
      "uterus_inside",
      "breast_inside",
      ...FIGURES.knee,
    ]) {
      assert.equal(asset(name).sources[0]!.id, "hra");
      const f = read(name);
      assert.ok(f.parts.every((p) => p.fma.every((id) => /^FMA\d+$/.test(id))));
      assert.ok(
        f.parts.filter((p) => p.fma.length > 0).length >= f.parts.length * 0.8,
        name,
      );
    }
    for (const name of [
      "brain_lobes",
      "brain_inside",
      "visual_pathway",
      "eye_muscles",
      "tear_system",
      "male_reproductive",
      "muscles",
    ]) {
      assert.equal(asset(name).sources[0]!.id, "bodyparts3d");
    }
  });

  void test("each is filed by its region and system for search, and was checked", () => {
    for (const name of Object.values(FIGURES).flat()) {
      const a = asset(name);
      assert.ok(a.regions !== undefined && a.regions.length > 0, name);
      assert.ok(a.systems !== undefined && a.systems.length > 0, name);
      assert.equal(a.standing, "checked", name);
    }
    for (const name of FIGURES.nervous) {
      assert.ok(asset(name).systems?.includes("nervous") === true, name);
    }
    for (const name of [...FIGURES.eye, ...FIGURES.ear]) {
      assert.ok(asset(name).systems?.includes("sensory") === true, name);
    }
    for (const name of FIGURES.reproductive) {
      assert.ok(asset(name).systems?.includes("reproductive") === true, name);
    }
  });
});

void suite("the systems' generator", () => {
  void test("an Atlas node's term and side come from its name", () => {
    assert.deepEqual(nodeTerm("VH_M_peripheral_zone_of_prostate_R"), {
      kind: "peripheral zone of prostate",
      side: "right",
    });
    assert.deepEqual(nodeTerm("VH_F_left_ovary"), {
      kind: "left ovary",
      side: null,
    });
    assert.deepEqual(nodeTerm("Allen_putamen_L"), {
      kind: "putamen",
      side: "left",
    });
  });

  void test("a muscle's heads and parts are the muscle; its named zones stay their own", () => {
    assert.equal(wholeOf("long head of biceps brachii"), "biceps brachii");
    assert.equal(wholeOf("acromial part of deltoid"), "deltoid");
    assert.equal(wholeOf("ascending part of trapezius"), "trapezius");
    assert.equal(wholeOf("lateral head of gastrocnemius"), "gastrocnemius");
    assert.equal(wholeOf("vastus lateralis"), "vastus lateralis");
    assert.equal(wholeOf("puborectalis"), "puborectalis");
  });

  void test("a cord segment's level is said as clinicians say it", () => {
    assert.equal(cordLevel("C5 segment of cervical spinal cord"), "C5");
    assert.equal(cordLevel("twelfth thoracic spinal cord segment"), "T12");
    assert.equal(cordLevel("first sacral spinal cord segment"), "S1");
    assert.throws(() => cordLevel("cervical spinal cord"), /not a segment/);
  });

  void test("a node's translation, rotation and scale place its mesh", () => {
    // A quarter turn about x, then ×100: y goes to z.
    const m = transformOf({
      rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
      scale: [100, 100, 100],
      translation: [1, 2, 3],
    })!;
    const apply = (p: number[]) =>
      [0, 1, 2].map(
        (r) =>
          m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!,
      );
    const out = apply([0, 0.01, 0]);
    assert.deepEqual(
      out.map((v) => Math.round(v * 1000) / 1000),
      [1, 2, 4],
    );
    assert.equal(transformOf({}), null);
  });

  void test("half a mesh keeps the triangles on its side of the midline", () => {
    // The body's right is −x.
    const pos = Float64Array.from([
      -5, 0, 0, -4, 1, 0, -4, 0, 1, 4, 0, 0, 5, 1, 0, 5, 0, 1,
    ]);
    const mesh = { pos, idx: Uint32Array.from([0, 1, 2, 3, 4, 5]) };
    assert.deepEqual([...halfOf(mesh, "right", 0).idx], [0, 1, 2]);
    assert.deepEqual([...halfOf(mesh, "left", 0).idx], [3, 4, 5]);
  });

  void test("a piece of meshes in two is the one nearer the midline, or the farther", () => {
    // Two triangles apart, at x −10 and −40; the body's right is −x.
    const pos = Float64Array.from([
      -10, 0, 0, -9, 1, 0, -9, 0, 1, -40, 0, 0, -39, 1, 0, -39, 0, 1,
    ]);
    const mesh = { pos, idx: Uint32Array.from([0, 1, 2, 3, 4, 5]) };
    const medial = pieceOf([mesh], "medial", 0);
    const lateral = pieceOf([mesh], "lateral", 0);
    assert.equal(medial.idx.length, 3);
    const xs = (m: { pos: Float64Array }) =>
      [...m.pos].filter((_, i) => i % 3 === 0);
    assert.deepEqual(xs(medial), [-10, -9, -9]);
    assert.deepEqual(xs(lateral), [-40, -39, -39]);
    assert.throws(() =>
      pieceOf([{ pos, idx: Uint32Array.from([0, 1, 2]) }], "medial", 0),
    );
  });

  void test("a band is a closed solid along its path, narrowing to its end", () => {
    const band = bandMesh({
      path: [
        [0, 0, 0],
        [0, 0, 40],
      ],
      width: 20,
      end: 10,
      thickness: 4,
      across: [1, 0, 0],
    });
    // Every edge is shared by two triangles: closed.
    const edges = new Map<string, number>();
    for (let t = 0; t < band.idx.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = band.idx[t + k]!;
        const b = band.idx[t + ((k + 1) % 3)]!;
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    assert.ok([...edges.values()].every((n) => n === 2));
    const at = (z: number) => {
      const xs: number[] = [];
      for (let i = 0; i < band.pos.length; i += 3) {
        if (Math.abs(band.pos[i + 2]! - z) < 1e-6) {
          xs.push(band.pos[i]!);
        }
      }
      return Math.max(...xs) - Math.min(...xs);
    };
    assert.ok(Math.abs(at(0) - 20) < 1e-6);
    assert.ok(Math.abs(at(40) - 10) < 1e-6);
  });

  void test("a lining keeps the triangles facing the joint, lifted off the bone", () => {
    // A unit box's top and bottom faces, as two triangles each.
    const pos = Float64Array.from([
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ]);
    const box = {
      pos,
      idx: Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]),
    };
    const up = liningOf(box, null, 0, [0, 0, 1], 0.5, 0.5);
    assert.equal(up.idx.length, 6);
    for (let i = 2; i < up.pos.length; i += 3) {
      assert.equal(up.pos[i], 1.5);
    }
    // By nearness: only the bottom lies within reach of z = −0.2.
    const near = liningOf(
      box,
      (p) => Math.abs(p[2]! + 0.2),
      0.5,
      undefined,
      0.5,
    );
    assert.equal(near.idx.length, 6);
    assert.ok([...near.pos].filter((_, i) => i % 3 === 2).every((z) => z < 0));
    // Cut above a height, a mesh keeps only the vertices it still uses.
    const top = aboveOf(box, 0.5);
    assert.equal(top.idx.length, 6);
    assert.equal(top.pos.length, 12);
    // Moved, a mesh keeps its triangles, every vertex moved alike.
    const moved = shifted(box, [0, 6.8, -1]);
    assert.equal(moved.idx, box.idx);
    assert.deepEqual(
      [...moved.pos].map((v, i) => Math.round((v - box.pos[i]!) * 10) / 10),
      [...box.pos].map((_, i) => [0, 6.8, -1][i % 3]),
    );
  });

  void test("a system's structures are its meshes, each named by its header and sided by where it lies", () => {
    const data = tempDirSync("systems-");
    const dir = path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99");
    fs.mkdirSync(dir, { recursive: true });
    const obj = (el: string, name: string, lo: number, hi: number) =>
      fs.writeFileSync(
        path.join(dir, `${el}.obj`),
        `# English name : ${name}\n# Bounds(mm): (${lo},0,0)-(${hi},1,1)\n`,
      );
    obj("E1", "Cerebellum", -0.65, 50);
    obj("E2", "Cerebellum", -50, -0.66);
    obj("E3", "Pons", -20, -0.66);
    obj("E4", "Left putamen", 10, 30);
    // Its header says left; it lies on the right.
    obj("E5", "Left putamen", -30, -10);
    // No header name: the most specific concept, by the fewest meshes.
    obj("E6", "", -0.9, 0.9);
    // Two meshes, one across the middle: one structure, unpaired.
    obj("E7", "Vein", 5, 9);
    obj("E8", "Vein", -4, 9);
    const names: [string, string][] = [
      ["F1", "segment of neuraxis"],
      ["F2", "cerebellum"],
      ["F3", "pons"],
      ["F4", "segment of metencephalon"],
      ["F5", "left putamen"],
      ["F6", "right putamen"],
      ["F7", "pineal body"],
      ["F8", "vein"],
    ];
    const lists: Lists = {
      name: new Map(names),
      id: new Map(names.map(([a, b]) => [b, a])),
      kids: new Map([["F1", ["F2", "F4", "F5", "F6"]]]),
      wholes: new Map(),
      isa: new Map([
        ["F1", new Set(["E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8"])],
        ["F2", new Set(["E1", "E2"])],
        // A tie on "most specific": the header names the pons.
        ["F4", new Set(["E3"])],
        ["F3", new Set(["E3"])],
        ["F5", new Set(["E4", "E5"])],
        ["F6", new Set()],
        ["F7", new Set(["E6"])],
        ["F8", new Set(["E7", "E8"])],
      ]),
      partof: new Map(),
    };
    const got = structuresUnder({ lists, data }, ["segment of neuraxis"]);
    assert.deepEqual(
      got.map((s) => [s.term, s.side, s.lies, s.fma, s.els]),
      [
        ["cerebellum", "left", "left", "F2", ["E1"]],
        ["cerebellum", "right", "right", "F2", ["E2"]],
        ["pons", null, "right", "F3", ["E3"]],
        ["left putamen", "left", "left", "F5", ["E4"]],
        ["right putamen", "right", "right", "F6", ["E5"]],
        ["pineal body", null, null, "F7", ["E6"]],
        ["vein", null, null, "F8", ["E7", "E8"]],
      ],
    );
  });
});
