import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { tempDirSync } from "../../host-local/test/temp.ts";
import type { Edge, FigureSpec, Mesh } from "../scripts/anatomy.ts";
import {
  aboveOf,
  bandMesh,
  halfOf,
  liningOf,
  pieceOf,
  strandOf,
  shifted,
  transformOf,
} from "../scripts/anatomy.ts";
import {
  coreOf,
  gapIn,
  partedAt,
  rimOf,
  sleeveOf,
  textsOf,
} from "../scripts/bounded.ts";
import { ballOf } from "../scripts/body/courses-shoulder.ts";
import type { Lists } from "../scripts/bodyparts3d.ts";
import { checkTerms, fmaByLabel, fmaLabels } from "../scripts/bodyparts3d.ts";
import { nodeTerm, structuresUnder } from "../scripts/body/common.ts";
import { wholeOf } from "../scripts/body/muscles.ts";
import { cordLevel } from "../scripts/body/nervous.ts";
import { CONDITIONS, namesOf } from "../scripts/conditions.ts";
import type { Course, CourseRun, JoinedRun, V } from "../scripts/course.ts";
import {
  DOME_RINGS,
  ROUND,
  curveOf,
  joined,
  ringsOf,
  stopped,
  tubeOf,
} from "../scripts/course.ts";
import { readSpecs } from "../scripts/specs.ts";
import { LAID, assetProblems } from "../src/catalog.ts";
import type { Figure, FigureDrawing } from "../src/atlas.ts";
import { decodeLoop } from "../src/atlas.ts";
import { CONDITIONS_AT, CONDITION_NAMES } from "../src/conditions.ts";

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

/** Whether a point lies on what is drawn of a part. */
function within(part: FigureDrawing["parts"][0], x: number, y: number) {
  let inside = false;
  for (const d of part.d) {
    const loop = decodeLoop(d);
    loop.forEach(([x1, y1], i) => {
      const [x2, y2] = loop[(i + 1) % loop.length]!;
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
        inside = !inside;
      }
    });
  }
  return inside;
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
    "eye_focus",
    "eye_pupil",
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
    "torso_muscles",
    "pelvic_floor_muscles",
    "pelvic_floor_muscles_top",
  ],
  knee: ["knee_joint", "knee_joint_side", "knee_menisci", "knee_cruciates"],
  throat: [
    "throat_inside",
    "throat_side",
    "throat_back",
    "throat_open",
    "vocal_folds",
    "mouth_floor",
    "mouth_floor_below",
  ],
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

  void test("the pelvic floor is drawn on both sides, and the tailbone at the sacrum's end", () => {
    const floor = ["iliococcygeus", "pubococcygeus", "puborectalis"];
    for (const name of ["pelvic_floor_muscles", "pelvic_floor_muscles_top"]) {
      const f = read(name);
      for (const key of [...floor, "coccygeus", "hip_bone"]) {
        const [x] = middle(f, key);
        assert.ok(Math.abs(x - f.width / 2) < 0.01 * f.width, `${name} ${key}`);
      }
    }
    for (const name of ["tailbone", "tailbone_side"]) {
      const f = read(name);
      const [sacrum, joint, coccyx] = ["sacrum", "joint", "coccyx"].map(
        (k) => middle(f, k)[1],
      ) as [number, number, number];
      assert.ok(sacrum < joint && joint < coccyx, name);
    }
  });

  void test("a finger's pulleys run down its palm side, and the extensor down its back", () => {
    const f = read("finger_tendons");
    const at = (key: string) => middle(f, key);
    const pulleys = [1, 2, 3, 4, 5].map((n) => at(`a${n}_pulley`));
    assert.deepEqual(
      pulleys,
      [...pulleys].sort((a, b) => a[1] - b[1]),
    );
    // Seen from the body's right, the palm is on the viewer's right, and
    // the finger leans to it: its back lies to the left of it and below.
    const [extensor, end] = [
      at("extensor_digitorum"),
      at("terminal_extensor_tendon"),
    ];
    assert.ok(extensor[0] < at("a2_pulley")[0]);
    assert.ok(end[0] < at("a4_pulley")[0] && end[1] > at("a4_pulley")[1]);
  });

  void test("the body's arteries and veins are one color each, but for the lungs' artery", () => {
    for (const p of asset("arteries_veins").parts) {
      if (/_(artery|vein)$/.test(p.key)) {
        const red = p.key.endsWith("_artery") && p.key !== "pulmonary_artery";
        assert.equal(p.system, red ? "oxygenated" : "deoxygenated", p.key);
      }
    }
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
      // The pelvic floor is a floor only whole, so it has the right's
      // mirrored beside them, and says so.
      assert.ok(
        name.startsWith("pelvic_floor")
          ? a.lacks?.some((l) => /left.*right's, mirrored/.test(l)) === true
          : a.title.includes("right"),
        `${name}: says it is the right`,
      );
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
      "eye_focus",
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

  void test("a strand is the piece nearest a point, of what a mesh parts into below a height", () => {
    // A palm above, and two tendons hanging from it, at x = 0 and x = 10.
    const pos = Float64Array.from(
      [
        [0, 0, 9],
        [10, 0, 9],
        [5, 0, 12],
        [0, 0, 0],
        [1, 0, 0],
        [10, 0, 0],
        [11, 0, 0],
      ].flat(),
    );
    const idx = Uint32Array.from([0, 1, 2, 0, 3, 4, 1, 5, 6]);
    const mesh = { pos, idx };
    const second = strandOf(mesh, { below: 8, by: [12, 0, 0] });
    assert.deepEqual([...second.pos], [10, 0, 9, 10, 0, 0, 11, 0, 0]);
    // Above the fork they are one.
    assert.equal(strandOf(mesh, { below: 20, by: [12, 0, 0] }).idx.length, 9);
    assert.throws(
      () => strandOf(mesh, { below: -1, by: [0, 0, 0] }),
      /nothing below/,
    );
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

  void test("a part's space is the widest gap it closes round, never one open to the side", () => {
    const rows = [
      "#########..",
      "#.#...#....",
      "###...###..",
      "..#####.#..",
      "..#.....#..",
    ];
    const W = rows[0]!.length;
    const mask = Uint8Array.from(
      rows.flatMap((r) => r.split("").map((c) => +(c === "#"))),
    );
    const at = (x: number, y: number) => y * W + x;
    assert.deepEqual(
      gapIn(mask, W, rows.length).sort((a, b) => a - b),
      [at(3, 1), at(4, 1), at(5, 1), at(3, 2), at(4, 2), at(5, 2)],
    );
    assert.deepEqual(gapIn(new Uint8Array(12), 4, 3), []);
  });

  void test("a part's middle is the share of it farthest from its edge, and its lining goes round it", () => {
    // Nine by nine, with a pixel free all round.
    const W = 11;
    const at = (k: number): [number, number] => [k % W, Math.floor(k / W)];
    const mask = Uint8Array.from({ length: W * W }, (_, k) =>
      at(k).every((c) => c > 0 && c < W - 1) ? 1 : 0,
    );
    const core = coreOf(mask, W, W, 25 / 81);
    assert.deepEqual(
      core,
      [...mask.keys()].filter((k) => at(k).every((c) => c > 2 && c < 8)),
    );
    const rim = rimOf(mask, W, W, 1);
    assert.equal(rim.length, 4 * 9);
    assert.ok(rim.every((k) => mask[k] === 0));
  });

  void test("a mesh parted at a height is two, and neither has the other's", () => {
    const m = {
      pos: Float64Array.from([0, 0, 0, 2, 0, 0, 0, 0, 2]),
      idx: Uint32Array.from([0, 1, 2]),
    };
    const area = ({ pos, idx }: Mesh) => {
      let sum = 0;
      for (let t = 0; t < idx.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => idx[t + k]! * 3) as [
          number,
          number,
          number,
        ];
        sum +=
          Math.abs(
            (pos[b]! - pos[a]!) * (pos[c + 2]! - pos[a + 2]!) -
              (pos[c]! - pos[a]!) * (pos[b + 2]! - pos[a + 2]!),
          ) / 2;
      }
      return sum;
    };
    const [over, under] = [partedAt(m, 1, "above"), partedAt(m, 1, "below")];
    const heights = (x: Mesh) => [...x.pos].filter((_, i) => i % 3 === 2);
    assert.ok(heights(over).every((z) => z >= 1));
    assert.ok(heights(under).every((z) => z <= 1));
    assert.equal(area(over), 0.5);
    assert.equal(area(under), 1.5);
  });

  void test("a sleeve joins each ring to the next and is open at both ends", () => {
    const ring = (z: number): V[] => [
      [0, 0, z],
      [1, 0, z],
      [0, 1, z],
    ];
    const { pos, idx } = sleeveOf([ring(0), ring(1), ring(2)]);
    assert.equal(pos.length, 27);
    const edges = new Map<string, number>();
    for (let t = 0; t < idx.length; t += 3) {
      for (const k of [0, 1, 2]) {
        const e = [idx[t + k]!, idx[t + ((k + 1) % 3)]!]
          .sort((a, b) => a - b)
          .join();
        edges.set(e, (edges.get(e) ?? 0) + 1);
      }
    }
    const open = [...edges].filter(([, n]) => n === 1).map(([e]) => e);
    assert.deepEqual(open.sort(), ["0,1", "0,2", "1,2", "6,7", "6,8", "7,8"]);
  });

  void test("the ball some points lie on is found from a part of it", () => {
    const points = [0, 0.3, 0.6, 0.9].flatMap((up) =>
      [0, 1, 2, 3].map((round): V => [
        120 + 24 * Math.cos(up) * Math.cos(round),
        -80 + 24 * Math.cos(up) * Math.sin(round),
        1300 + 24 * Math.sin(up),
      ]),
    );
    const { at, radius } = ballOf(points);
    assert.ok(Math.abs(radius - 24) < 1e-6);
    assert.ok(Math.hypot(at[0] - 120, at[1] + 80, at[2] - 1300) < 1e-6);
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
    // No header name, and a tie: the concept beneath the other, though
    // its term is the shorter.
    obj("E9", "", -14, -3);
    const names: [string, string][] = [
      ["F1", "segment of neuraxis"],
      ["F2", "cerebellum"],
      ["F3", "pons"],
      ["F4", "segment of metencephalon"],
      ["F5", "left putamen"],
      ["F6", "right putamen"],
      ["F7", "pineal body"],
      ["F8", "vein"],
      ["F9", "superficial perineal muscle"],
      ["F10", "external anal sphincter"],
    ];
    const lists: Lists = {
      name: new Map(names),
      id: new Map(names.map(([a, b]) => [b, a])),
      kids: new Map([
        ["F1", ["F2", "F4", "F5", "F6"]],
        ["F9", ["F10"]],
      ]),
      wholes: new Map(),
      isa: new Map([
        ["F1", new Set(["E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8", "E9"])],
        ["F2", new Set(["E1", "E2"])],
        // A tie on "most specific": the header names the pons.
        ["F4", new Set(["E3"])],
        ["F3", new Set(["E3"])],
        ["F5", new Set(["E4", "E5"])],
        ["F6", new Set()],
        ["F7", new Set(["E6"])],
        ["F8", new Set(["E7", "E8"])],
        ["F9", new Set(["E9"])],
        ["F10", new Set(["E9"])],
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
        ["external anal sphincter", null, "right", "F10", ["E9"]],
      ],
    );
  });

  void test("the external anal sphincter is one part, named as it is, and drawn once", () => {
    for (const [name, key] of [
      ["muscles", "perineal"],
      ["muscles_back", "perineal"],
      ["torso_muscles", "external_anal_sphincter"],
    ] as const) {
      const parts = asset(name).parts.filter((p) =>
        (p.terms?.["fma"] ?? []).includes("FMA21930"),
      );
      assert.deepEqual(
        parts.map((p) => p.key),
        [key],
        name,
      );
      assert.match(parts[0]!.name, /^External anal sphincter/);
    }
    // The one it replaces drew it twice, once as the perineal muscles.
    assert.equal(asset("trunk_muscles").standing, "retired");
  });

  void test("the hyoid is the larynx's own bone, before the epiglottis and behind it", () => {
    const area = (name: string, key: string) => {
      const part = asset(name).body.parts.find((p) => p.key === key)!;
      let a = 0;
      for (const enc of part.d) {
        const q = decodeLoop(enc);
        for (const [i, u] of q.entries()) {
          const v = q[(i + 1) % q.length]!;
          a += (u[0] * v[1] - v[0] * u[1]) / 2;
        }
      }
      return Math.abs(a);
    };
    for (const name of ["larynx", "larynx_back"]) {
      const bone = asset(name).parts.find((p) => p.key === "skeleton")!;
      assert.equal(bone.name, "Hyoid bone");
      assert.equal(bone.system, "bone");
      assert.deepEqual(bone.terms, { fma: ["FMA52749"] });
    }
    assert.ok(area("larynx", "skeleton") > area("larynx_back", "skeleton"));
    assert.ok(area("larynx", "epiglottis") < area("larynx_back", "epiglottis"));
  });

  void test("a swallow's way and the airway's are told apart, cut down the middle", () => {
    const f = read("throat_inside");
    const at = (key: string) => middle(f, key);
    // Seen from the left, the face on the viewer's left: the windpipe
    // runs down before the esophagus, and the spine behind both.
    assert.ok(at("tongue")[0] < at("epiglottis")[0]);
    assert.ok(at("trachea")[0] < at("esophagus")[0]);
    assert.ok(at("esophagus")[0] < at("cervical_spine")[0]);
    // Down: the tongue, the lid, the folds it keeps dry, the windpipe.
    const down = ["tongue", "epiglottis", "vocal_folds", "trachea"];
    const ys = down.map((key) => at(key)[1]);
    assert.deepEqual(
      ys,
      [...ys].sort((a, b) => a - b),
      down.join(", "),
    );
    // The skin is its cut edge alone, so it hides no space it holds.
    const skin = f.parts.find((p) => p.key === "skin")!;
    assert.ok((skin.section?.length ?? 0) > 0);
    assert.equal(skin.shadow.length + skin.light.length, 0);
    // The windpipe is seen beyond the cut: its mesh is solid, and would
    // be cut as if it had no bore.
    assert.equal(f.parts.find((p) => p.key === "trachea")!.section, undefined);
  });

  void test("each figure of the mouth and throat says what it lacks", () => {
    for (const name of FIGURES.throat) {
      const { lacks, parts } = asset(name);
      assert.ok((lacks?.length ?? 0) > 0, name);
      for (const p of parts) {
        assert.ok(!lacks!.includes(p.name.toLowerCase()), `${name}.${p.key}`);
      }
    }
    for (const name of ["throat_side", "throat_back", "mouth_floor"]) {
      assert.match(asset(name).lacks!.join("; "), /parotid/, name);
    }
    for (const name of ["throat_inside", "throat_open"]) {
      assert.match(asset(name).lacks!.join("; "), /tonsils/, name);
    }
  });

  void test("an edge a figure clears cuts through no part", () => {
    const at = new URL("../anatomy/specs/", import.meta.url);
    let cleared = 0;
    for (const f of fs.readdirSync(at)) {
      const spec = JSON.parse(
        fs.readFileSync(new URL(f, at), "utf8"),
      ) as FigureSpec;
      const clear = spec.clip?.clear ?? [];
      const { body } = asset(f.replace(/\.json$/, ""));
      for (const half of [
        body,
        ...(body.left === undefined ? [] : [body.left]),
      ]) {
        const edges = {
          left: [0, 0],
          right: [0, half.width],
          top: [1, 0],
          bottom: [1, half.height],
        } satisfies Record<Edge, [0 | 1, number]>;
        for (const edge of clear) {
          const [axis, line] = edges[edge];
          for (const p of half.parts) {
            const points = p.d.flatMap((enc) => [...decodeLoop(enc)]);
            assert.ok(
              points.every(
                (q) => Math.abs((axis === 0 ? q[0] : q[1]) - line) > 2,
              ),
              `${f}: ${p.key} is cut by the ${edge} edge`,
            );
          }
          cleared++;
        }
      }
    }
    assert.ok(cleared > 0);
  });

  void test("the conditions the search reads are the table's, each at a part drawn", () => {
    assert.deepEqual(
      CONDITION_NAMES,
      CONDITIONS.map((c) => namesOf(c)),
    );
    for (const c of CONDITIONS) {
      for (const source of Object.values(c.called ?? {})) {
        assert.match(source, /^https:\/\//, c.names[0]);
      }
      assert.match(c.term, /^(DOID|HP|MONDO|NCIT):C?\d+$/);
      assert.ok(c.at.length > 0, c.names[0]);
    }
    const drawn = new Set(
      [DIR, new URL("../rigs/species/", import.meta.url)].flatMap((dir) =>
        fs.readdirSync(dir).flatMap((f) => {
          const a = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")) as {
            parts: { terms?: { fma?: string[] } }[];
          };
          return a.parts.flatMap((p) => p.terms?.fma ?? []);
        }),
      ),
    );
    for (const [id, at] of Object.entries(CONDITIONS_AT)) {
      assert.ok(drawn.has(id), id);
      assert.ok(at.every((i) => i < CONDITIONS.length));
    }
  });

  void test("only FMA's own answer is kept as none; a failed lookup fails, saying so", async () => {
    const data = tempDirSync("vizmode-fma-");
    const file = path.join(data, "fma-labels.json");
    const answers = new Map<string, [number, unknown]>([
      ["fma1", [200, { _embedded: { terms: [{ label: "Heart" }] } }]],
      ["fma2", [404, { status: 404 }]],
      ["fma3", [503, { status: 503 }]],
    ]);
    const asked: string[] = [];
    const ask = ((url: string) => {
      const id = /fma\d+$/.exec(decodeURIComponent(url))![0];
      asked.push(id);
      const [status, body] = answers.get(id)!;
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    }) as typeof fetch;
    await assert.rejects(
      fmaLabels(data, ["FMA1", "FMA2", "FMA3"], ask),
      /FMA3 could not be looked up in FMA \(EBI's OLS: status 503\)/,
    );
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
      FMA1: "Heart",
      FMA2: null,
    });
    // A page with no JSON, as a proxy's, and no network say nothing either.
    await assert.rejects(
      fmaLabels(data, ["FMA3"], () =>
        Promise.resolve(new Response("<html>", { status: 404 })),
      ),
      /could not be looked up/,
    );
    await assert.rejects(
      fmaByLabel(data, ["Heart"], () => Promise.reject(new Error("offline"))),
      /"Heart" could not be looked up in FMA \(EBI's OLS: offline\)/,
    );
    const none = await fmaByLabel(data, ["Left fovea"], () =>
      Promise.resolve(Response.json({ response: { docs: [] } })),
    );
    assert.equal(none.get("Left fovea"), null);
    // What is kept is not asked again.
    assert.deepEqual(await checkTerms(data, new Map([["FMA2", "coccyx"]])), [
      'FMA2 ("coccyx") is not in FMA',
    ]);
    assert.deepEqual(asked, ["fma1", "fma2", "fma3"]);
  });
});

/** A run through these points, its landmarks' words left bare. */
function run(...at: V[]): CourseRun {
  return { through: at.map((p) => ({ is: "a point", at: p })), width: 4 };
}

void suite("the nerves laid by landmark", () => {
  const laid = readSpecs().flatMap(({ name, spec }) =>
    spec.parts.flatMap((part) =>
      part.course === undefined ? [] : [{ name, part, course: part.course }],
    ),
  );

  void test("a course passes each landmark exactly, in order", () => {
    const points: V[] = [
      [0, 0, 100],
      [4, -3, 80],
      [5, 2, 78],
      [-20, 10, 30],
    ];
    const line = curveOf(run(...points));
    const at = points.map((p) =>
      line.findIndex((q) => Math.hypot(...p.map((c, i) => c - q[i]!)) < 1e-6),
    );
    assert.ok(at.every((i) => i >= 0));
    assert.deepEqual(
      at,
      [...at].sort((a, b) => a - b),
    );
    // No step of it is long, so a thin bone in its way is met.
    assert.ok(
      line
        .slice(1)
        .every((q, i) => Math.hypot(...q.map((c, k) => c - line[i]![k]!)) < 3),
    );
    assert.throws(() => curveOf(run([0, 0, 0])), /two landmarks/);
  });

  void test("runs that meet share a line, and lie side by side in the one they make", () => {
    const fork: V = [0, 0, 50];
    const course = (r: CourseRun): Course => ({ after: [], runs: [r] });
    const [[nerve], [left], [right]] = joined([
      course({ ...run([0, 0, 100], fork), width: 8 }),
      course(run(fork, [-30, 0, 10])),
      course(run(fork, [30, 0, 10])),
    ]) as [JoinedRun[], JoinedRun[], JoinedRun[]];
    const way = (line: readonly V[]) => {
      const d = line[1]!.map((c, i) => c - line[0]![i]!);
      return d.map((c) => c / Math.hypot(...d));
    };
    const on = way(curveOf(nerve!).slice(-2));
    for (const branch of [left!, right!]) {
      const out = way(curveOf(branch));
      const cos = on.reduce((sum, c, i) => sum + c * out[i]!, 0);
      assert.ok(cos > 0.99, `cos ${cos}`);
    }
    // Four wide each in a nerve eight wide: one fills each half.
    assert.ok(Math.abs(curveOf(left!)[0]![0] + 2) < 1e-6);
    assert.ok(Math.abs(curveOf(right!)[0]![0] - 2) < 1e-6);
    // A nerve drawn without what it divides into ends in a cut.
    const [[alone]] = joined([course(run([0, 0, 100], fork))]) as [JoinedRun[]];
    assert.equal(alone!.start ?? alone!.finish, undefined);
    assert.ok(tubeOf(alone!).pos.every((c, i) => i % 3 !== 2 || c >= 50));
  });

  void test("an end that shows is a nerve's end, and one the frame cuts is a cut", () => {
    // Down from 100 to 0, four wide, narrowing to three.
    const nerve: JoinedRun = {
      ...run([0, 0, 100], [0, 0, 50], [0, 0, 0]),
      width: 4,
      end: 3,
    };
    const wide = (r: JoinedRun, z: number) => {
      const { pos } = tubeOf(r);
      const near = [...pos].flatMap((x, i) =>
        i % 3 === 0 && Math.abs(pos[i + 2]! - z) < 0.2 ? [Math.abs(x)] : [],
      );
      return 2 * Math.max(0, ...near);
    };
    const low = (r: JoinedRun) =>
      Math.min(...[...tubeOf(r).pos].filter((_, i) => i % 3 === 2));
    // The frame above its lower end: a square cut, as wide as it is there.
    const cut = stopped(nerve, ([, , z]) => z > 20);
    assert.deepEqual(cut.stops, { start: true, finish: false });
    assert.ok(Math.abs(low(cut)) < 1e-6);
    assert.ok(Math.abs(wide(cut, 0) - 3) < 1e-6);
    // All of it in the picture: it narrows on, to a tip past the point.
    const whole = stopped(nerve, () => true);
    assert.deepEqual(whole.stops, { start: true, finish: true });
    assert.ok(low(whole) < 0);
    assert.ok(wide(whole, 0) < 1.5, `${wide(whole, 0)}`);
    assert.ok(wide(whole, 50) > 3);
    // One that keeps its width ends in a dome as wide.
    const even = stopped({ ...nerve, end: 4 }, () => true);
    assert.ok(Math.abs(wide(even, 0) - 4) < 0.1);
    assert.ok(Math.abs(low(even) + 2) < 1e-6);
    // An end that barely shows, its dome cut by the frame, is a cut too.
    const edge = stopped({ ...nerve, end: 4 }, ([, , z]) => z > -1);
    assert.equal(edge.stops!.finish, false);
    // And one that meets another is neither: it goes on into it.
    const [[met]] = joined([
      { after: [], runs: [nerve] },
      { after: [], runs: [run([0, 0, 0], [30, 0, -30])] },
    ]) as [JoinedRun[], JoinedRun[]];
    assert.equal(stopped(met!, () => true).stops!.finish, false);
  });

  void test("each side of a pair's part is laid on its own side", () => {
    const { spec } = readSpecs().find((s) => s.name === "nervous_system")!;
    for (const key of ["sciatic_nerve", "median_nerve", "vagus_nerve"]) {
      const xs = spec.parts
        .find((p) => p.key === key)!
        .course!.runs.map((r) => r.through[0]!.at[0]);
      assert.ok(xs.some((x) => x > 0) && xs.some((x) => x < 0), key);
    }
  });

  void test("every nerve of the whole system reaches the cord or the brainstem", () => {
    const { spec } = readSpecs().find((s) => s.name === "nervous_system")!;
    const parts = spec.parts.filter((p) => p.course !== undefined);
    const runs = parts.flatMap((p) =>
      p.course!.runs.map((run) => ({ key: p.key, run })),
    );
    const met = joined(parts.map((p) => p.course!)).flat();
    // What each meets at its ends, both ways.
    const beside = new Map<CourseRun, Set<CourseRun>>(
      runs.map(({ run }) => [run, new Set()]),
    );
    met.forEach((m, i) => {
      for (const other of [m.start, m.finish].flatMap((e) => e?.with ?? [])) {
        beside.get(runs[i]!.run)!.add(other);
        beside.get(other)!.add(runs[i]!.run);
      }
    });
    const reached = new Set(
      runs
        .filter(
          ({ key, run }) =>
            key === "spinal_cord" ||
            /from the side of the medulla/.test(run.through[0]!.is),
        )
        .map(({ run }) => run),
    );
    for (const run of reached) {
      for (const other of beside.get(run)!) {
        reached.add(other);
      }
    }
    assert.deepEqual(
      runs
        .filter(({ run }) => !reached.has(run))
        .map(({ key, run }) => `${key}, ${run.through[0]!.is}`),
      [],
    );
    assert.ok(runs.length > 100);
  });

  void test("a band fastens spread, thin and flat on the bone", () => {
    // Down 60 mm, its upper end held on a bone that falls away 1 mm at
    // each of its edges, facing forward there.
    const band: CourseRun = {
      ...run([0, 0, 60], [0, 0, 0]),
      width: 6,
      flat: 0.3,
      band: true,
    };
    const held: CourseRun = {
      ...band,
      through: [
        {
          ...band.through[0]!,
          edges: [
            [-3, 1, 60],
            [3, 1, 60],
          ],
        },
        band.through[1]!,
      ],
    };
    const size = (r: CourseRun, z: number) => {
      const { pos } = tubeOf(stopped(r, () => true));
      const at = Array.from({ length: pos.length / 3 }, (_, i) => i).filter(
        (i) => Math.abs(pos[3 * i + 2]! - z) < 0.13,
      );
      const over = (k: 0 | 1) => {
        const on = at.map((i) => pos[3 * i + k]!);
        return Math.max(...on) - Math.min(...on);
      };
      return { wide: over(0), thick: over(1) };
    };
    const middle = size(band, 30);
    assert.ok(Math.abs(middle.wide - 6) < 1e-6);
    assert.ok(Math.abs(middle.thick - 1.8) < 1e-6);
    for (const z of [57, 3]) {
      const end = size(band, z);
      assert.ok(end.wide > 1.4 * middle.wide, `${end.wide}`);
      assert.ok(end.thick < 0.7 * middle.thick, `${end.thick}`);
    }
    // And has no face at its very end to stand on the bone.
    assert.ok(size(band, 0).thick < 0.3);
    // On a bone that curves, it curves.
    assert.ok(size(held, 57).thick > 1.5);
    assert.ok(Math.abs(size(held, 1).thick - size(band, 1).thick) < 0.01);
    // A nerve that stops is as it was: it does not spread.
    const { band: _, ...nerve } = band;
    assert.ok(size(nerve, 57).wide <= 6);
  });

  void test("every ligament, fascia and tendon laid is a band", () => {
    let bands = 0;
    for (const { name, part, course } of laid) {
      for (const r of course.runs) {
        assert.equal(
          r.band === true,
          part.system === "ligament" || part.system === "tendon",
          `${name}.${part.key}`,
        );
        if (r.band === true) {
          bands++;
          assert.ok(r.flat! <= 0.3, `${name}.${part.key}`);
        }
      }
    }
    assert.ok(bands > 5);
  });

  void test("a root leaves the cord from within it", () => {
    const [, [root]] = joined([
      { after: [], runs: [{ ...run([0, 0, 100], [0, 0, 0]), width: 10 }] },
      { after: [], runs: [run([3, 0, 50], [30, 0, 10])] },
    ]) as [JoinedRun[], JoinedRun[]];
    // Its outer edge is the cord's, where it starts.
    assert.ok(Math.abs(curveOf(root!)[0]![0] - 3) < 1e-6);
    assert.deepEqual(root!.start!.away.map(Math.round), [0, 0, -1]);
  });

  void test("a bone cut to an end is drawn and kept, and not offered", () => {
    const { parts, body } = asset("hand_muscles");
    const held = parts.filter((p) => p.offered === false);
    assert.deepEqual(held.map((p) => p.key).sort(), [
      "proximal_phalanx_of_index_finger",
      "proximal_phalanx_of_middle_finger",
      "proximal_phalanx_of_ring_finger",
    ]);
    for (const { key } of held) {
      assert.ok(body.parts.some((p) => p.key === key && p.d.length > 0));
    }
  });

  /**
   * The most a join's width may step, as a share of it: what is left
   * between a flat nerve's outline and that of the round ones it divides
   * into, and less than a third of what it was where each kept its own
   * width.
   */
  const STEP = 1 / 8;
  /** The most a run's width may change in a millimeter, as a share of it. */
  const EASE = 0.1;

  void test("nerves widen where they meet with no step", () => {
    const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let joins = 0;
    for (const { name, spec } of readSpecs()) {
      const runs = joined(spec.parts.flatMap((p) => p.course ?? [])).flat();
      const tubes = runs.map((r) => {
        const { pos, idx: all } = tubeOf(r);
        // Without its domes, which lie in what it meets and would hide a
        // step there.
        const n = pos.length / 3 - 2;
        const dome = [r.start, r.finish].map((m) =>
          m === undefined ? 0 : DOME_RINGS,
        );
        const per = n / (ringsOf(r).length + dome[0]! + dome[1]!);
        assert.equal(per, ROUND);
        const own = (v: number) =>
          v >= dome[0]! * per && v < n - dome[1]! * per;
        const idx = [...all].filter((_, e) => {
          const t = e - (e % 3);
          return [0, 1, 2].every((k) => own(all[t + k]!));
        });
        const at = (i: number): V => [
          pos[3 * i]!,
          pos[3 * i + 1]!,
          pos[3 * i + 2]!,
        ];
        return { at, idx };
      });
      const met = new Set<string>();
      for (const r of runs) {
        for (const [m, p] of [
          [r.start, r.through[0]!.at],
          [r.finish, r.through.at(-1)!.at],
        ] as const) {
          if (m === undefined || met.has(p.join())) {
            continue;
          }
          met.add(p.join());
          joins++;
          // What meets there: what has the point, or that it lies in.
          const here = runs.flatMap((q, i) =>
            q.through.some((l) => l.at.join() === p.join()) ||
            (q.width >= 2 * r.width &&
              curveOf(q).some(
                (c) => Math.hypot(...sub(c, p)) < (q.width + r.width) / 2,
              ))
              ? [i]
              : [],
          );
          const reach = 1.2 * Math.max(...here.map((i) => runs[i]!.width));
          const [t, a] = [m.away, m.across];
          const b: V = [
            t[1] * a[2] - t[2] * a[1],
            t[2] * a[0] - t[0] * a[2],
            t[0] * a[1] - t[1] * a[0],
          ];
          // Their outline's width just short of it and just past it, seen
          // from each of six sides.
          const widths = (z: number) => {
            const cut: V[] = [];
            for (const i of here) {
              const { at, idx } = tubes[i]!;
              for (let e = 0; e < idx.length; e++) {
                const u = sub(at(idx[e]!), p);
                const v = sub(at(idx[e % 3 === 2 ? e - 2 : e + 1]!), p);
                const [du, dv] = [dot(u, t) - z, dot(v, t) - z];
                if (Math.hypot(...u) < reach && du * dv <= 0 && du !== dv) {
                  const k = du / (du - dv);
                  cut.push([
                    u[0] + (v[0] - u[0]) * k,
                    u[1] + (v[1] - u[1]) * k,
                    u[2] + (v[2] - u[2]) * k,
                  ]);
                }
              }
            }
            return [0, 1, 2, 3, 4, 5].map((g) => {
              const th = (g * Math.PI) / 6;
              const on = cut.map(
                (c) => Math.cos(th) * dot(c, a) + Math.sin(th) * dot(c, b),
              );
              return Math.max(...on) - Math.min(...on);
            });
          };
          const past = widths(0.05);
          for (const [g, w] of widths(-0.05).entries()) {
            const step = Math.abs(w - past[g]!) / Math.max(w, past[g]!);
            assert.ok(
              step <= STEP,
              `${name}, at ${p.map(Math.round).join()}: ${w} to ${past[g]}`,
            );
          }
        }
      }
      // And each comes to its own width a little at a time.
      for (const r of runs) {
        const { pos } = tubeOf(r);
        const line = ringsOf(r);
        const per = ROUND;
        const wide = line.map((_, i) => {
          const o = (i + (r.start ? DOME_RINGS : 0)) * per;
          const at = (k: number): V => [
            pos[3 * (o + k)]!,
            pos[3 * (o + k) + 1]!,
            pos[3 * (o + k) + 2]!,
          ];
          return Math.hypot(...sub(at(0), at(per / 2)));
        });
        for (let i = 1; i < line.length; i++) {
          const by = Math.abs(wide[i]! - wide[i - 1]!) / wide[i]!;
          const far = Math.hypot(...sub(line[i]!, line[i - 1]!));
          assert.ok(
            by <= EASE * Math.max(far, 0.2),
            `${name}: ${by} in ${far}`,
          );
        }
      }
    }
    assert.ok(joins > 50, `${joins} joins`);
  });

  void test("every nerve drawn shows as more than a chip", () => {
    const area = (loop: readonly (readonly [number, number])[]) =>
      loop.reduce((sum, [x, y], i) => {
        const [u, v] = loop[(i + 1) % loop.length]!;
        return sum + (x * v - u * y) / 2;
      }, 0);
    for (const { name, spec } of readSpecs()) {
      if (!laid.some((l) => l.name === name)) {
        continue;
      }
      const f = read(name);
      const least = (f.width * f.height) / 64 ** 2;
      const specOf = (key: string) => spec.parts.find((p) => p.key === key)!;
      const nerves = f.parts.filter((p) => specOf(p.key).course !== undefined);
      for (const part of f.parts) {
        // The gap between two nerves shows what is drawn behind them all.
        if (specOf(part.key).behind === true) {
          continue;
        }
        // A loop round a piece turns one way, and round a hole the other.
        const loops = part.d.map((d) => decodeLoop(d));
        const most = loops
          .map(area)
          .reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
        const pieces = loops.filter((l) => area(l) * most > 0);
        // What a nerve crosses is one piece with what it is past it.
        const crossed = (a: (typeof pieces)[0], b: (typeof pieces)[0]) =>
          a.some(([x, y]) =>
            b.some(
              ([u, v]) =>
                Math.hypot(u - x, v - y) < 1.2 * Math.sqrt(least) &&
                nerves.some(
                  (n) => n !== part && within(n, (x + u) / 2, (y + v) / 2),
                ),
            ),
          );
        const all = pieces.reduce((sum, l) => sum + Math.abs(area(l)), 0);
        for (const piece of pieces) {
          const one = new Set([piece]);
          for (const a of one) {
            pieces.filter((b) => crossed(a, b)).forEach((b) => one.add(b));
          }
          const size = [...one].reduce((sum, l) => sum + Math.abs(area(l)), 0);
          // Tracing smooths a little off an edge.
          assert.ok(
            size > 0.7 * Math.min(least, 0.2 * all),
            `${name}.${part.key} shows a chip of ${size} px`,
          );
        }
      }
    }
  });

  void test("the arm's five roots are drawn up to the cord, each side", () => {
    const f = read("nervous_system");
    const loops = (key: string) =>
      f.parts.find((p) => p.key === key)!.d.map((d) => decodeLoop(d));
    const xs = loops("spinal_cord").flatMap((l) => l.map(([x]) => x));
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    for (const side of [-1, 1]) {
      const roots = loops("brachial_plexus").filter((l) =>
        l.some(([x]) => (x - middle) * side > 0 && (x - middle) * side < 12),
      );
      assert.equal(roots.length, 5, side < 0 ? "its right" : "its left");
    }
  });

  void test("its tube is closed, as wide as it says", () => {
    const { pos, idx } = tubeOf({ ...run([0, 0, 0], [0, 0, 40]), end: 2 });
    const edges = new Map<string, number>();
    for (let t = 0; t < idx.length; t += 3) {
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ] as const) {
        const e = [idx[t + a]!, idx[t + b]!].sort((x, y) => x - y).join();
        edges.set(e, (edges.get(e) ?? 0) + 1);
      }
    }
    assert.ok([...edges.values()].every((n) => n === 2));
    const across = (z: number) => {
      const xs = [...pos].filter((_, i) => i % 3 === 0 && pos[i + 2] === z);
      return Math.max(...xs) - Math.min(...xs);
    };
    assert.ok(Math.abs(across(0) - 4) < 1e-6);
    assert.ok(Math.abs(across(40) - 2) < 1e-6);
  });

  void test("a band that ends on a muscle fastens, and isn't turned down its length", () => {
    const muscle = { ...run([0, 0, 0], [0, 0, 100]), width: 40, flat: 0.2 };
    const across: CourseRun = {
      ...run([-15, -6, 50], [15, -6, 50]),
      width: 5,
      flat: 0.3,
      across: [0, 0, 1],
    };
    const of = (band: boolean) =>
      joined([
        { after: [], runs: [muscle] },
        { after: [], runs: [band ? { ...across, band } : across] },
      ])[1]![0]!;
    assert.equal(of(true).start, undefined);
    assert.equal(of(true).finish, undefined);
    assert.notEqual(of(false).start, undefined);
  });

  void test("what is found from what bounds it rests on two texts or more too", () => {
    const found = readSpecs().flatMap(({ name, spec }) =>
      spec.parts.flatMap((p) => {
        const texts = p.course === undefined ? textsOf(p) : undefined;
        return texts === undefined ? [] : [{ is: `${name}.${p.key}`, texts }];
      }),
    );
    assert.ok(found.length > 0);
    for (const { is, texts } of found) {
      const hosts = new Set(texts.map((url) => new URL(url).host));
      assert.ok(hosts.size >= 2, `${is}: ${[...hosts].join()}`);
    }
  });

  void test("a part cut from its mesh at a height texts give rests on two of them", () => {
    const cut = readSpecs().flatMap(({ name, spec }) =>
      spec.parts.flatMap((p) =>
        p.parted?.after === undefined
          ? []
          : [{ is: `${name}.${p.key}`, texts: p.parted.after }],
      ),
    );
    assert.ok(cut.length > 0);
    for (const { is, texts } of cut) {
      const hosts = new Set(texts.map((url) => new URL(url).host));
      assert.ok(hosts.size >= 2, `${is}: ${[...hosts].join()}`);
    }
    // The ring at the stomach's door is the gullet's last 2 to 4
    // centimeters, and the gullet the rest of it, at the same height.
    const parts = readSpecs().find((s) => s.name === "acid_reflux")!.spec.parts;
    const [gullet, ring] = ["esophagus", "les"].map(
      (k) => parts.find((p) => p.key === k)!.parted!,
    );
    assert.deepEqual([gullet!.keep, ring!.keep], ["above", "below"]);
    assert.equal(gullet!.at, ring!.at);
  });

  void test("each rests on two texts or more, and names its landmarks", () => {
    assert.ok(laid.length > 0);
    for (const { name, part, course } of laid) {
      const hosts = new Set(course.after.map((url) => new URL(url).host));
      assert.ok(hosts.size >= 2, `${name}.${part.key}: ${[...hosts].join()}`);
      assert.ok(part.elements === undefined, `${name}.${part.key}`);
      for (const l of course.runs.flatMap((r) => r.through)) {
        assert.ok(l.is.length > 0 && l.at.every(Number.isFinite));
      }
    }
  });

  void test("each says it is laid, in its asset and its credit, and no other part does", () => {
    for (const { name, spec } of readSpecs()) {
      const a = asset(name);
      const keys = spec.parts
        .filter((p) => textsOf(p) !== undefined)
        .map((p) => p.key);
      assert.deepEqual(
        a.parts
          .filter((p) => p.laid === true)
          .map((p) => p.key)
          .sort(),
        keys.sort(),
        name,
      );
      const credit = a.sources.find((s) => s.id === LAID);
      assert.equal(credit !== undefined, keys.length > 0, name);
      if (credit !== undefined) {
        assert.match(credit.title, /not modeled from a body/);
        assert.match(credit.note ?? "", /not a scan/);
      }
    }
  });

  void test("an asset that hides it is refused", () => {
    const a = asset("sciatic_nerve");
    assert.deepEqual(assetProblems(a), []);
    assert.match(
      assetProblems({
        ...a,
        sources: a.sources.filter((s) => s.id !== LAID),
      }).join(),
      /"sources" credits "nerve_courses" where a part is "laid"/,
    );
    assert.match(
      assetProblems({
        ...a,
        parts: a.parts.map(({ laid: _, ...p }) => p),
      }).join(),
      /"sources" credits "nerve_courses"/,
    );
  });

  void test("each runs on the side of things the texts put it", () => {
    const lies = (key: string, is: RegExp) => {
      const found = laid
        .find(({ part }) => part.key === key)!
        .course.runs.flatMap((r) => r.through)
        .find((l) => is.test(l.is));
      assert.ok(found !== undefined, `${key} has no landmark ${is}`);
      return found.lies ?? {};
    };
    assert.deepEqual(lies("sciatic_nerve", /greater sciatic foramen/), {
      below: ["right piriformis"],
      above: ["right gemellus superior"],
    });
    assert.deepEqual(lies("median_nerve", /carpal tunnel/), {
      behind: ["flexor retinaculum of right wrist"],
      before: ["right capitate"],
    });
    assert.deepEqual(lies("ulnar_nerve", /medial epicondyle/), {
      behind: ["right humerus"],
    });
    assert.deepEqual(lies("left_vagus_nerve", /root of the left lung/), {
      behind: ["left main bronchus"],
    });
    assert.deepEqual(lies("right_l5_root", /under the fourth lumbar/), {
      behind: ["intervertebral disk of fourth lumbar vertebra"],
    });
  });

  void test("what lies over a nerve covers it", () => {
    // Whether a point of a figure is drawn as this part.
    const on = (f: FigureDrawing, key: string, x: number, y: number) =>
      within(
        f.parts.find((p) => p.key === key)!,
        x,
        y,
      );
    // The median nerve passes under the retinaculum: seen above it and
    // below it, and nowhere on it.
    const wrist = read("carpal_tunnel");
    const [x, y] = middle(wrist, "flexor_retinaculum");
    const rows = Array.from({ length: wrist.height }, (_, i) => i + 0.5);
    const shows = rows.map((r) =>
      Array.from({ length: 41 }, (_, i) => x - 100 + i * 5).some((c) =>
        on(wrist, "median_nerve", c, r),
      ),
    );
    const roof = Math.floor(y);
    assert.ok(shows.slice(0, roof).some(Boolean), "above the wrist");
    assert.equal(shows[roof], false, "under the roof");
    assert.ok(shows.slice(roof).some(Boolean), "in the palm");
    // The sciatic nerve comes out below the piriformis, over the muscles
    // beneath it.
    const hip = read("hip_muscles_deep");
    const top = (key: string) =>
      Math.min(
        ...hip.parts
          .find((p) => p.key === key)!
          .d.flatMap((d) => decodeLoop(d).map(([, v]) => v)),
      );
    assert.ok(top("sciatic_nerve") > middle(hip, "piriformis")[1]);
    assert.ok(middle(hip, "sciatic_nerve")[1] > top("gemellus_superior"));
  });

  void test("the L5 root lies behind the L4-L5 disk's corner, and the L4 root outside it", () => {
    // From above: front up, the body's right on the viewer's right.
    const f = read("disk_nerves");
    const [dx, dy] = middle(f, "disk_l4_l5");
    for (const [side, way] of [
      ["right", 1],
      ["left", -1],
    ] as const) {
      const l5 = middle(f, `${side}_l5_root`);
      const l4 = middle(f, `${side}_l4_root`);
      assert.ok(l5[1] > dy && l4[1] > dy, side);
      assert.ok((l5[0] - dx) * way > 0 && (l4[0] - l5[0]) * way > 0, side);
    }
    // From behind, the body's right is the viewer's right, and the roots
    // leave in order down the spine.
    const back = read("lumbar_nerve_roots");
    for (const side of ["right", "left"]) {
      const low = [1, 2, 3, 4, 5].map((n) =>
        Math.max(
          ...back.parts
            .find((p) => p.key === `${side}_l${n}_root`)!
            .d.flatMap((d) => decodeLoop(d).map(([, v]) => v)),
        ),
      );
      assert.deepEqual(
        low,
        [...low].sort((a, b) => a - b),
        side,
      );
    }
    assert.ok(
      middle(back, "right_l4_root")[0] > middle(back, "left_l4_root")[0],
    );
  });
});
