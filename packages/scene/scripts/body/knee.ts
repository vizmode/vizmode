/**
 * The knee joint's soft parts (scripts/body.ts), from the Human Reference
 * Atlas's male knees (notebooks/anatomy.md, 2026-12-14).
 *
 * BodyParts3D has no joint tissue at all. The Atlas's knees, one model a
 * side, hold the femur, tibia, fibula and patella, the femur's articular
 * cartilage, both menisci as one mesh of two pieces, and landmarks: the
 * condyles, the trochlea, the notch, and where the cruciate and
 * collateral ligaments attach to the femur. They hold no ligament, no
 * tendon, no cartilage on the tibia or the patella, and no bursa.
 *
 * So each figure is drawn wholly from the Atlas's knee, its own bones
 * under its own cartilage and menisci; BodyParts3D's bones are another
 * man's, and the Atlas's menisci set on them sink into bone (the
 * notebook measures it). What the Atlas lacks is made from what it
 * holds, by the rules below, and said so in the guide:
 *
 * - the tibia's and the patella's cartilage line the bone where it faces
 *   the joint (`lines`);
 * - the four ligaments and two tendons are bands (`band`) between their
 *   attachments: on the femur, the Atlas's own attachment sites; on the
 *   tibia, fibula and patella, points found on the Atlas's bones.
 */

import path from "node:path";
import type { Band, FigureSpec, Mesh, PartSpec } from "../anatomy.ts";
import { liningOf, readGlb, shifted, toTriangle } from "../anatomy.ts";
import type { Side } from "../bodyparts3d.ts";
import { fmaByLabel } from "../bodyparts3d.ts";
import type { Context, System } from "./common.ts";
import { modelStructures } from "./common.ts";

type V = [number, number, number];

/** Each side's model, under the data directory. */
export const KNEE: Readonly<Record<Side, string>> = {
  right: "hra-knee-male-right/3d-vh-m-knee-r.glb",
  left: "hra-knee-male-left/3d-vh-m-knee-l.glb",
};

/** A node of a side's model: "femur" is VH_M_femur_R on the right. */
function node(kind: string, side: Side): string {
  return `VH_M_${kind}_${side === "right" ? "R" : "L"}`;
}

/** The Atlas's own FMA concepts for its nodes, from its crosswalk. */
const CROSSWALK: Readonly<Record<string, Readonly<Record<Side, string>>>> = {
  femur: { right: "FMA24474", left: "FMA24475" },
  tibia: { right: "FMA24477", left: "FMA24478" },
  fibula: { right: "FMA24480", left: "FMA24481" },
  patella: { right: "FMA24486", left: "FMA24487" },
  articular_cartilage_of_knee: { right: "FMA33189", left: "FMA33190" },
};

/**
 * FMA's labels for the parts the crosswalk does not name or names too
 * broadly (the menisci are one "Articular disk of knee joint" there),
 * each found by its exact label ({side} is "right" or "left").
 */
const LABELS: Readonly<Record<string, string>> = {
  medial_meniscus: "{Side} medial meniscus",
  lateral_meniscus: "{Side} lateral meniscus",
  anterior_cruciate_ligament: "{Side} anterior cruciate ligament",
  posterior_cruciate_ligament: "{Side} posterior cruciate ligament",
  medial_collateral_ligament: "{Side} tibial collateral ligament",
  lateral_collateral_ligament: "{Side} fibular collateral ligament",
  patellar_tendon: "{Side} patellar ligament",
  quadriceps_tendon: "Common tendon of {side} quadriceps femoris",
  tibial_cartilage: "Articular cartilage of proximal epiphysis of {side} tibia",
  patellar_cartilage: "Articular cartilage of {side} patella",
};

/** The FMA labels of the crosswalk's ids, for the check. */
const CROSSWALK_LABELS: Readonly<Record<string, string>> = {
  FMA24474: "Right femur",
  FMA24475: "Left femur",
  FMA24477: "Right tibia",
  FMA24478: "Left tibia",
  FMA24480: "Right fibula",
  FMA24481: "Left fibula",
  FMA24486: "Right patella",
  FMA24487: "Left patella",
  FMA33189: "Articular cartilage of distal epiphysis of right femur",
  FMA33190: "Articular cartilage of distal epiphysis of left femur",
};

function labelOf(key: string, side: Side): string {
  return LABELS[key]!.replace(
    "{Side}",
    side === "right" ? "Right" : "Left",
  ).replace("{side}", side);
}

// ----- Where the ligaments run -------------------------------------------------------

/** A side's model, its bones' own meshes apart from the landmarks beneath them. */
interface Knee {
  readonly side: Side;
  /** +1 where the knee's outer side is +x (the left knee), −1 for the right. */
  readonly out: number;
  readonly mesh: (kind: string) => Mesh[];
}

function kneeOf(data: string, side: Side): Knee {
  const g = readGlb(path.join(data, KNEE[side]));
  // A node holds every mesh beneath it; a bone's own are those no node
  // beneath it holds.
  const femur = node("femur", side);
  const beneath = new Set<Mesh>();
  for (const [n, ms] of g) {
    if (n !== femur && !/_knee_[RL]$|_knee_joint_[RL]$/.test(n)) {
      for (const m of ms) {
        beneath.add(m);
      }
    }
  }
  return {
    side,
    out: side === "right" ? -1 : 1,
    mesh: (kind) => {
      const ms = g.get(node(kind, side));
      if (ms === undefined) {
        throw new Error(`the ${side} knee has no ${kind}`);
      }
      return kind === "femur" ? ms.filter((m) => !beneath.has(m)) : ms;
    },
  };
}

function points(ms: readonly Mesh[]): V[] {
  const out: V[] = [];
  for (const m of ms) {
    for (let i = 0; i < m.pos.length; i += 3) {
      out.push([m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!]);
    }
  }
  return out;
}

function mean(ps: readonly V[]): V {
  const s: V = [0, 0, 0];
  for (const p of ps) {
    s[0] += p[0] / ps.length;
    s[1] += p[1] / ps.length;
    s[2] += p[2] / ps.length;
  }
  return s;
}

const lerp = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** How far a point is from meshes' surfaces. */
function distanceTo(ms: readonly Mesh[]): (p: V) => number {
  const tris: number[][][] = [];
  for (const m of ms) {
    for (let t = 0; t < m.idx.length; t += 3) {
      tris.push(
        [0, 1, 2].map((k) => {
          const i = m.idx[t + k]! * 3;
          return [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!];
        }),
      );
    }
  }
  return (p) => {
    let best = Infinity;
    for (const [a, b, c] of tris) {
      // A triangle's nearest point is no nearer than its box.
      const lo = (k: number) => Math.min(a![k]!, b![k]!, c![k]!);
      const hi = (k: number) => Math.max(a![k]!, b![k]!, c![k]!);
      const gap = Math.hypot(
        Math.max(0, lo(0) - p[0], p[0] - hi(0)),
        Math.max(0, lo(1) - p[1], p[1] - hi(1)),
        Math.max(0, lo(2) - p[2], p[2] - hi(2)),
      );
      if (gap < best) {
        best = Math.min(best, toTriangle(p, a!, b!, c!));
      }
    }
    return best;
  };
}

/** Whether a point lies inside closed meshes: a ray's crossings, odd. */
function insideOf(ms: readonly Mesh[]): (p: V) => boolean {
  return (p) => {
    // A ray along a slant no edge of a mesh is likely to lie along.
    const d: V = [0.57735, 0.57736, 0.57734];
    let n = 0;
    for (const m of ms) {
      for (let t = 0; t < m.idx.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => {
          const i = m.idx[t + k]! * 3;
          return [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!] as V;
        }) as [V, V, V];
        const e1: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const h: V = [
          d[1] * e2[2] - d[2] * e2[1],
          d[2] * e2[0] - d[0] * e2[2],
          d[0] * e2[1] - d[1] * e2[0],
        ];
        const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
        if (Math.abs(det) < 1e-12) {
          continue;
        }
        const s: V = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
        const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
        if (u < 0 || u > 1) {
          continue;
        }
        const q: V = [
          s[1] * e1[2] - s[2] * e1[1],
          s[2] * e1[0] - s[0] * e1[2],
          s[0] * e1[1] - s[1] * e1[0],
        ];
        const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        if (v < 0 || u + v > 1) {
          continue;
        }
        if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 0) {
          n++;
        }
      }
    }
    return n % 2 === 1;
  };
}

/**
 * A path between two attachments, pushed off the bones and menisci it
 * would pass through or graze, along `out` (outward from the knee, a
 * unit direction), till it lies outside them and clears them by `clear`
 * mm. Each point's push is found alone, then every point takes the
 * largest of its neighbors' pushes, tapered with distance along the
 * path, so the band bows smoothly round what it passes instead of
 * kinking at each point. `solid` are closed meshes, tested for inside;
 * `near` are kept clear of by distance alone (an open mesh has no
 * inside to test).
 */
function clearPath(
  from: V,
  to: V,
  steps: number,
  out: V,
  solid: readonly Mesh[],
  near: readonly Mesh[],
  clear: number,
): V[] {
  const around = distanceTo([...solid, ...near]);
  const inside = insideOf(solid);
  const t = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  const push = t.map((ti, i) => {
    if (i === 0 || i === steps) {
      return 0;
    }
    const base = lerp(from, to, ti);
    let a = 0;
    const at = (d: number): V => [
      base[0] + out[0] * d,
      base[1] + out[1] * d,
      base[2] + out[2] * d,
    ];
    while (a < 40 && (inside(at(a)) || around(at(a)) < clear)) {
      a += 0.5;
    }
    return a;
  });
  return t.map((ti, i) => {
    const d =
      i === 0 || i === steps
        ? 0
        : Math.max(
            ...push.map(
              (a, j) => a * Math.max(0, 1 - Math.abs(ti - t[j]!) / 0.4),
            ),
          );
    const p = lerp(from, to, ti);
    return [p[0] + out[0] * d, p[1] + out[1] * d, p[2] + out[2] * d];
  });
}

/**
 * How far a ray from p along d first meets meshes' surfaces: Infinity
 * where it meets none (Möller–Trumbore).
 */
function rayTo(ms: readonly Mesh[]): (p: V, d: V) => number {
  return (p, d) => {
    let best = Infinity;
    for (const m of ms) {
      for (let t = 0; t < m.idx.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => {
          const i = m.idx[t + k]! * 3;
          return [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!] as V;
        }) as [V, V, V];
        const e1: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const h: V = [
          d[1] * e2[2] - d[2] * e2[1],
          d[2] * e2[0] - d[0] * e2[2],
          d[0] * e2[1] - d[1] * e2[0],
        ];
        const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
        if (Math.abs(det) < 1e-12) {
          continue;
        }
        const s: V = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
        const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
        if (u < 0 || u > 1) {
          continue;
        }
        const q: V = [
          s[1] * e1[2] - s[2] * e1[1],
          s[2] * e1[0] - s[0] * e1[2],
          s[0] * e1[1] - s[1] * e1[0],
        ];
        const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        if (v < 0 || u + v > 1) {
          continue;
        }
        const at = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
        if (at > 0 && at < best) {
          best = at;
        }
      }
    }
    return best;
  };
}

/** The kneecap's joint surface, as its cartilage part lines it. */
export const PATELLAR_FACING = { toward: [0, 1, 0] as V, cos: 0.55 };

/**
 * How far back the kneecap moves to sit in its groove: till its
 * cartilage, as drawn, meets the femur's, as drawn (lifted 2 mm), or
 * the femur, along the straight line back (+y). The Atlas's kneecap
 * stands forward of its femur; drawn there, a patient reads it as
 * dislocated (notebooks/anatomy.md).
 */
export function seatOf(data: string, side: Side): V {
  const k = kneeOf(data, side);
  const back: V = [0, 1, 0];
  const forward: V = [0, -1, 0];
  const lining = k
    .mesh("patella")
    .map((m) =>
      liningOf(m, null, 5, PATELLAR_FACING.toward, PATELLAR_FACING.cos),
    );
  const cartilage = k
    .mesh("articular_cartilage_of_knee")
    .map((m) => liningOf(m, null, 0, undefined, 0, FEMORAL_LIFT));
  const toFemur = rayTo([...cartilage, ...k.mesh("femur")]);
  const toLining = rayTo(lining);
  const by = Math.min(
    ...points(lining).map((p) => toFemur(p, back)),
    ...points(cartilage).map((p) => toLining(p, forward)),
  );
  if (!Number.isFinite(by)) {
    throw new Error(`the ${side} kneecap meets nothing behind it`);
  }
  // To a tenth of a millimeter, down, so the two surfaces touch and
  // never pass through each other.
  return [0, Math.floor(by * 10) / 10, 0];
}

/** How far the femur's cartilage is lifted off the bone (mm). */
const FEMORAL_LIFT = 2;

/** A point moved `by` mm along the way from `a` to it, into its bone. */
function sunk(p: V, a: V, by: number): V {
  const d: V = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const n = Math.hypot(...d) || 1;
  return [
    p[0] + (d[0] / n) * by,
    p[1] + (d[1] / n) * by,
    p[2] + (d[2] / n) * by,
  ];
}

/**
 * How far the quadriceps tendon's middle stands off what lies behind it
 * (mm), judged: its half thickness, the capsule's wall and a little room.
 */
const TENDON_OFF = 6;

/** A point of the femur's front (`frontAt`), stood `by` mm off the bone, if more than it is. */
function over(p: V, by: number): V {
  return [p[0], Math.min(p[1], p[1] + 8 - by), p[2]];
}

/** Where each band runs on a side's knee, and the cut planes, by rule. */
export function ligaments(data: string, side: Side, seat: V, pouch?: Pouch) {
  const k = kneeOf(data, side);
  const femur = k.mesh("femur");
  const tibia = k.mesh("tibia");
  const fibula = k.mesh("fibula");
  // The kneecap where it is drawn, seated in its groove (seatOf).
  const patella = k.mesh("patella").map((m) => shifted(m, seat));
  const meniscus = k.mesh("meniscus");
  const enthesis = (kind: string) => mean(points(k.mesh(kind)));
  const tp = points(tibia);
  const top = Math.max(...tp.map((p) => p[2]));
  const mp = points(meniscus);
  // The menisci's two pieces, by which side of their middle they lie.
  const mx = mean(mp)[0];
  const inner = mp.filter((p) => (p[0] - mx) * k.out > 0);
  const outer = mp.filter((p) => (p[0] - mx) * k.out <= 0);
  // The notch between them: midway between their inner rims.
  const rim = (ps: V[], toward: number) =>
    ps.reduce((b, p) => (p[0] * toward > b[0] * toward ? p : b))[0];
  const notchX = (rim(inner, -k.out) + rim(outer, k.out)) / 2;
  const front = Math.min(...mp.map((p) => p[1]));
  const back = Math.max(...mp.map((p) => p[1]));
  // The tibia's top at a point (x, y): its highest vertex within 4 mm.
  const topAt = (x: number, y: number) =>
    Math.max(
      ...tp.filter((p) => Math.hypot(p[0] - x, p[1] - y) < 4).map((p) => p[2]),
    );
  // Closed, so a point inside them is found; the femur's surface is open
  // where its cartilage was cut from it, so it is kept clear of by
  // distance alone.
  const solid = [...tibia, ...fibula, ...patella, ...meniscus];
  const joint = mean(mp)[2];

  // ACL: from its femoral attachment (the lateral condyle's inner wall)
  // to the front of the intercondylar area, a third of the way back
  // between the menisci's front and back.
  const aclF = enthesis("anterior_cruciate_enthesis");
  const aclY = front + (back - front) / 3;
  const aclT: V = [notchX, aclY, topAt(notchX, aclY)];
  // PCL: from the medial condyle's inner wall to the back of the
  // intercondylar area, on the tibia's back a centimeter below its top.
  const pclF = enthesis("posterior_cruciate_enthesis");
  const backOf = tp.filter(
    (p) => Math.abs(p[0] - notchX) < 6 && p[2] < top - 6 && p[2] > top - 16,
  );
  const pclT = backOf.reduce((b, p) => (p[1] > b[1] ? p : b));
  // LCL: the lateral epicondyle to the fibula's head, its outer side.
  const lclF = enthesis("lateral_epicondylar_enthesis");
  const fp = points(fibula);
  const fTop = Math.max(...fp.map((p) => p[2]));
  const lclT = fp
    .filter((p) => p[2] > fTop - 12)
    .reduce((b, p) => (p[0] * k.out > b[0] * k.out ? p : b));
  // MCL: the medial epicondyle to the tibia's inner face, 55 mm below
  // the joint line.
  const mclF = enthesis("medial_epicondylar_enthesis");
  const mclBand = tp.filter((p) => Math.abs(p[2] - (joint - 55)) < 4);
  const mclT = mclBand.reduce((b, p) =>
    p[0] * -k.out > b[0] * -k.out ? p : b,
  );
  // The patellar tendon: the kneecap's lower pole to the tibia's
  // tuberosity, its foremost point 20 to 50 mm below the joint line.
  const pp = points(patella);
  const pLow = Math.min(...pp.map((p) => p[2]));
  const pHigh = Math.max(...pp.map((p) => p[2]));
  const apex = mean(pp.filter((p) => p[2] < pLow + 8));
  const tub = tp
    .filter((p) => p[2] < joint - 20 && p[2] > joint - 50)
    .reduce((b, p) => (p[1] < b[1] ? p : b));
  // The quadriceps tendon: from the kneecap's upper edge, up the thigh's
  // front, 8 mm before the femur, past the figure's frame.
  const base = mean(pp.filter((p) => p[2] > pHigh - 8));
  // The femur's front at a height: its foremost points there, x as their
  // middle across the shaft.
  const fp2 = points(femur);
  const frontAt = (z: number): V => {
    const slab = fp2.filter((p) => Math.abs(p[2] - z) < 4);
    const y = Math.min(...slab.map((p) => p[1]));
    const fore = slab.filter((p) => p[1] < y + 6);
    return [mean(fore)[0], y - 8, z];
  };
  const quadTop = frontAt(pHigh + 110);
  const quadMid = frontAt(pHigh + 40);

  const X: V = [1, 0, 0];
  const Y: V = [0, 1, 0];
  const bands: Record<string, Band> = {
    anterior_cruciate_ligament: {
      ends: [
        ["femur", "femoral_cartilage"],
        ["tibia", "tibial_cartilage"],
      ],
      path: [sunk(aclF, aclT, 2), sunk(aclT, aclF, 2)],
      width: 10,
      thickness: 6,
      across: X,
    },
    posterior_cruciate_ligament: {
      ends: [
        ["femur", "femoral_cartilage"],
        ["tibia", "tibial_cartilage"],
      ],
      path: [sunk(pclF, pclT, 2), sunk(pclT, pclF, 2)],
      width: 12,
      thickness: 7,
      across: X,
    },
    lateral_collateral_ligament: {
      ends: [["femur", "femoral_cartilage"], ["fibula"]],
      path: clearPath(
        sunk(lclF, lclT, 1.5),
        sunk(lclT, lclF, 1.5),
        16,
        [k.out, 0, 0],
        solid,
        femur,
        3,
      ),
      width: 5,
      thickness: 4,
      across: Y,
    },
    medial_collateral_ligament: {
      ends: [["femur", "femoral_cartilage"], ["tibia"]],
      path: clearPath(
        sunk(mclF, mclT, 1),
        sunk(mclT, mclF, 1),
        16,
        [-k.out, 0, 0],
        solid,
        femur,
        2,
      ),
      width: 12,
      thickness: 3,
      across: Y,
    },
    patellar_tendon: {
      ends: [["patella"], ["tibia"]],
      path: clearPath(
        sunk(apex, tub, 1),
        sunk(tub, apex, 2),
        16,
        [0, -1, 0],
        [...tibia, ...meniscus],
        femur,
        3,
      ),
      width: 26,
      end: 16,
      thickness: 5,
      across: X,
    },
    quadriceps_tendon: {
      ends: [["patella"], []],
      // Over the pouch above the kneecap, where one is drawn, which a
      // pouch full of fluid pushes forward.
      path: [
        sunk(base, quadMid, 3),
        ...(pouch === undefined
          ? []
          : Array.from({ length: 8 }, (_, i) => base[2] + 8 + i * 8)
              .filter(
                (z) => z < quadMid[2] - 4 && depthOf(pouch, z) + TENDON_OFF > 8,
              )
              .map((z) => {
                // Across, on the line it runs on without the pouch, so it
                // doesn't turn its broad side to the view.
                const [, y] = over(frontAt(z), depthOf(pouch, z) + TENDON_OFF);
                const s = (z - base[2]) / (quadMid[2] - base[2]);
                return [base[0] + (quadMid[0] - base[0]) * s, y, z] as V;
              })),
        over(
          quadMid,
          pouch === undefined ? 0 : depthOf(pouch, quadMid[2]) + TENDON_OFF,
        ),
        quadTop,
      ],
      width: 30,
      thickness: 6,
      across: X,
    },
  };
  const round = (p: readonly number[]) =>
    p.map((v) => Math.round(v * 10) / 10) as unknown as V;
  return {
    bands: Object.fromEntries(
      Object.entries(bands).map(([key, b]) => [
        key,
        { ...b, path: b.path.map(round) },
      ]),
    ) as Record<string, Band>,
    /** The notch's middle, x, where the cut down the knee's middle lies. */
    notchX: Math.round(enthesis("intercondylar_fossa")[0] * 10) / 10,
    /** The tibia's top, z. */
    top: Math.round(top * 10) / 10,
  };
}

// ----- The capsule, healthy and full of fluid -------------------------------------------

const CAPSULE_AFTER = [
  "https://www.mdpi.com/2075-4418/11/11/1965",
  "https://en.wikipedia.org/wiki/Suprapatellar_bursa",
  "https://en.wikipedia.org/wiki/Patellar_tap",
];

/**
 * Where the capsule folds back onto the bones, as measured in twenty knees
 * filled with fluid (Zibis and others, 2021, cadavers): how far above the
 * thigh bone's lower end and below the shin bone's top (mm), at the front,
 * the middle and the back of each side of the knee. Full, the capsule
 * reaches these; the pouch at the front, highest, is the bursa above the
 * kneecap, open to the joint in most people.
 */
const FASTENS = {
  femur: { outer: [64.7, 29.2, 20.7], inner: [52.1, 16.2, 20.8] },
  tibia: { outer: [14.5, 9.1, 9.6], inner: [9.2, 9.4, 9.8] },
} as const;

/**
 * How far the capsule stands off what it lies on (mm), judged: hardly, or,
 * full of fluid, most in the pouch above the kneecap, where the fluid
 * gathers; the recesses behind are much smaller, and the side ligaments
 * hold it in, so there it stands off little. The fluid lifts the kneecap off its
 * groove, which the patellar tap feels for; by how much is judged too.
 * A large effusion fills the pouch more than 5 cm above the kneecap's
 * upper pole (the same study's measure of one), and reaches more than
 * 1 cm behind it: `above` (mm), past the capsule's edge where that is
 * lower.
 */
const HEALTHY = { pouch: 1, beside: 1, behind: 1, lift: 0, above: 0 };
const SWOLLEN = { pouch: 16, beside: 3, behind: 3, lift: 7, above: 50 };

/** How thick the capsule's wall is drawn (mm), judged. */
const CAPSULE_WALL = 1.5;

/**
 * The pouch above the kneecap: the heights it rises between (mm, the
 * source's z), and how far it stands off the thigh bone at most.
 */
interface Pouch {
  readonly from: number;
  readonly to: number;
  readonly by: number;
}

/** How far the pouch stands off the bone at a height: most halfway up it. */
function depthOf(pouch: Pouch, z: number): number {
  const s = (z - pouch.from) / (pouch.to - pouch.from);
  return s <= 0 || s >= 1 ? 0 : pouch.by * Math.sqrt(Math.sin(Math.PI * s));
}

/**
 * Where the pouch rises, from behind the kneecap's middle, where it opens
 * from the joint, to the capsule's edge at the front (FASTENS), or as far
 * past the kneecap as its fluid fills it: the source's z. And the
 * kneecap's lower tip, below which no fluid lifts it.
 */
function pouchSpan(
  data: string,
  side: Side,
  full: typeof HEALTHY,
): { tip: number; from: number; to: number } {
  const k = kneeOf(data, side);
  const low = Math.min(
    ...[
      ...points(k.mesh("femur")),
      ...points(k.mesh("articular_cartilage_of_knee")),
    ].map((p) => p[2]),
  );
  const pz = points(k.mesh("patella")).map((p) => p[2]);
  const { inner, outer } = FASTENS.femur;
  return {
    tip: Math.min(...pz),
    from: (Math.min(...pz) + Math.max(...pz)) / 2,
    to: Math.max(
      low + inner[0] + (outer[0] - inner[0]) * 0.5,
      Math.max(...pz) + full.above,
    ),
  };
}

/** The pouch at the front, for the tendon over it. */
function pouchOf(data: string, side: Side, full: typeof HEALTHY): Pouch {
  return { ...pouchSpan(data, side, full), by: full.pouch + 0.4 };
}

const ROUND = 72;
const DOWN = 28;

/** The smallest convex outline round some points, seen from above. */
function hullOf(ps: readonly V[]): (readonly [number, number])[] {
  const sorted = ps
    .map((p) => [p[0], p[1]] as const)
    .toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: typeof sorted) => {
    const out: (readonly [number, number])[] = [];
    for (const c of from) {
      while (out.length > 1) {
        const [a, b] = [out.at(-2)!, out.at(-1)!];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) {
          break;
        }
        out.pop();
      }
      out.push(c);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

/**
 * A side's capsule: a sheet drawn tight round the bones' ends and the
 * menisci from its edge on the thigh bone to its edge on the shin bone,
 * and stood off them by what is in it. Behind the kneecap, which fills
 * the gap in its front, it runs as far forward as beside it.
 */
function capsuleOf(data: string, side: Side, full: typeof HEALTHY): V[][] {
  const k = kneeOf(data, side);
  const femur = [
    ...points(k.mesh("femur")),
    ...points(k.mesh("articular_cartilage_of_knee")),
  ];
  const tibia = points(k.mesh("tibia"));
  const all = [...femur, ...tibia, ...points(k.mesh("meniscus"))];
  const low = Math.min(...femur.map((p) => p[2]));
  const top = mean(points(k.mesh("meniscus")))[2] - 3;
  const span = pouchSpan(data, side, full);
  const ease = (t: number) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };
  // The bones' outline at each height, every 2 mm, its middle smoothed.
  const STEP = 2;
  const lowest = top - 24;
  const slices = Array.from({ length: 90 }, (_, i) => {
    const z = lowest + i * STEP;
    const hull = hullOf(all.filter((p) => Math.abs(p[2] - z) < 4));
    const n = hull.length;
    return {
      hull,
      at: [
        hull.reduce((s, p) => s + p[0], 0) / n,
        hull.reduce((s, p) => s + p[1], 0) / n,
      ] as const,
    };
  });
  const middles = slices.map((_, i) => {
    const around = slices.slice(Math.max(0, i - 5), i + 6);
    return [0, 1].map(
      (a) => around.reduce((s, q) => s + q.at[a]!, 0) / around.length,
    ) as [number, number];
  });
  const way = (a: number): [number, number] => [
    Math.sin(a) * k.out,
    -Math.cos(a),
  ];
  const reach = (i: number, a: number): number => {
    const { hull } = slices[i]!;
    const [cx, cy] = middles[i]!;
    const [dx, dy] = way(a);
    let far = 0;
    for (const [j, p] of hull.entries()) {
      const q = hull[(j + 1) % hull.length]!;
      const sp = (p[0] - cx) * dy - (p[1] - cy) * dx;
      const sq = (q[0] - cx) * dy - (q[1] - cy) * dx;
      if (sp > 0 !== sq > 0) {
        const t = sp / (sp - sq);
        const x = p[0] + (q[0] - p[0]) * t - cx;
        const y = p[1] + (q[1] - p[1]) * t - cy;
        far = Math.max(far, x * dx + y * dy);
      }
    }
    return far;
  };
  const columns = Array.from({ length: ROUND }, (_, c) => {
    const a = (2 * Math.PI * c) / ROUND; // 0 is straight ahead, then outward.
    const outward = ease((Math.sin(a) + 0.5) / 1);
    const ahead = Math.cos(a);
    const level = (of: {
      outer: readonly number[];
      inner: readonly number[];
    }) => {
      const on = (v: readonly number[]) => {
        // The front's and back's planes lie halfway from the middle's.
        const at = Math.min(1, Math.abs(ahead) / 0.5);
        return v[1]! + ((ahead > 0 ? v[0]! : v[2]!) - v[1]!) * ease(at);
      };
      return on(of.inner) + (on(of.outer) - on(of.inner)) * outward;
    };
    const pouch = ease((ahead - 0.55) / 0.4);
    const edge = low + level(FASTENS.femur);
    // The pouch rises past the capsule's edge as it fills.
    const hi = edge + Math.max(0, span.to - edge) * pouch;
    const lo = top - level(FASTENS.tibia);
    // Off the bones by as much as beside or behind them, and, at the
    // front, by the pouch's depth between the kneecap and its edge.
    const off =
      ahead > 0
        ? full.beside
        : full.beside + (full.behind - full.beside) * ease(-ahead / 0.6);
    const under = full.lift === 0 ? 0 : full.lift + HEALTHY.beside;
    const rise = (z: number) => {
      const s = (z - span.from) / (hi - span.from);
      return s <= 0 || s >= 1 ? 0 : Math.sqrt(Math.sin(Math.PI * s));
    };
    return Array.from({ length: DOWN + 1 }, (__, d): V => {
      const t = d / DOWN;
      const z = hi + (lo - hi) * t;
      const f = Math.min(88, Math.max(0, (z - lowest) / STEP));
      const i = Math.floor(f);
      const u = f - i;
      const bulge =
        Math.max(
          off * Math.sqrt(Math.sin(Math.PI * t)),
          full.pouch * pouch * rise(z),
          // Behind the kneecap, as far forward as the fluid lifts it.
          under *
            pouch *
            ease((z - span.tip) / 12) *
            ease((span.from + 12 - z) / 6),
        ) + 0.4;
      const out =
        reach(i, a) * (1 - u) +
        reach(i + 1, a) * u +
        (t % 1 === 0 ? 0.4 : bulge);
      const [m, n] = [middles[i]!, middles[i + 1]!];
      const [dx, dy] = way(a);
      return [
        m[0] * (1 - u) + n[0] * u + dx * out,
        m[1] * (1 - u) + n[1] * u + dy * out,
        z,
      ];
    });
  });
  return Array.from({ length: DOWN + 1 }, (_, d) =>
    columns.map((c) => c[d]!.map((x) => Math.round(x * 10) / 10) as V),
  );
}

// ----- The figures -------------------------------------------------------------------

const BONES = [
  ["femur", "Thigh bone (femur)"],
  ["patella", "Kneecap (patella)"],
  ["tibia", "Shin bone (tibia)"],
  ["fibula", "Fibula"],
] as const;

/** The parts, in the order they are drawn; keys as a story names them. */
const SOFT: readonly (readonly [string, string, string])[] = [
  ["femoral_cartilage", "Cartilage of the thigh bone (femur)", "cartilage"],
  ["tibial_cartilage", "Cartilage of the shin bone (tibia)", "cartilage"],
  ["patellar_cartilage", "Cartilage of the kneecap (patella)", "cartilage"],
  ["medial_meniscus", "Medial meniscus", "meniscus"],
  ["lateral_meniscus", "Lateral meniscus", "meniscus"],
  ["anterior_cruciate_ligament", "Anterior cruciate ligament (ACL)", "tendon"],
  [
    "posterior_cruciate_ligament",
    "Posterior cruciate ligament (PCL)",
    "tendon",
  ],
  ["medial_collateral_ligament", "Medial collateral ligament (MCL)", "tendon"],
  [
    "lateral_collateral_ligament",
    "Lateral collateral ligament (LCL)",
    "tendon",
  ],
  ["patellar_tendon", "Patellar tendon", "tendon"],
  ["quadriceps_tendon", "Quadriceps tendon", "tendon"],
];

/** What the capsule leaves in sight, outside it. */
const SHOWN = [
  "femur",
  "patella",
  "tibia",
  "fibula",
  "lateral_collateral_ligament",
  "patellar_tendon",
  "quadriceps_tendon",
];

const capsuleLabel = (side: "Right" | "Left") =>
  `Articular capsule of ${side.toLowerCase()} knee joint`;

const BY_SIDE = <T>(f: (side: Side) => T): { right: T; left: T } => ({
  right: f("right"),
  left: f("left"),
});

/** The knee's parts; `lift` is how far the kneecap floats off its groove (mm). */
async function parts(
  ctx: Context,
  omit: readonly string[] = [],
  lift = 0,
  full?: typeof HEALTHY,
) {
  const labels = SOFT.flatMap(([key]) =>
    key in LABELS ? [labelOf(key, "right"), labelOf(key, "left")] : [],
  );
  const ids = await fmaByLabel(ctx.data, labels);
  const fma = (key: string) =>
    BY_SIDE((side) => {
      const id = ids.get(labelOf(key, side));
      if (id === null || id === undefined) {
        throw new Error(`FMA has no "${labelOf(key, side)}"`);
      }
      return [id];
    });
  const seat = BY_SIDE((side): V => {
    const [x, y, z] = seatOf(ctx.data, side);
    return [x, y - lift, z];
  });
  const run = BY_SIDE((side) =>
    ligaments(
      ctx.data,
      side,
      seat[side],
      full === undefined ? undefined : pouchOf(ctx.data, side, full),
    ),
  );
  const out: PartSpec[] = [
    ...BONES.map(([key, name]): PartSpec => ({
      key,
      name,
      system: "bone",
      nodes: BY_SIDE((side) => [node(key, side)]),
      ...(key === "patella" ? { shift: seat } : {}),
      fma: BY_SIDE((side) => [CROSSWALK[key]![side]]),
    })),
    {
      key: "femoral_cartilage",
      name: SOFT[0]![1],
      system: "cartilage",
      nodes: BY_SIDE((side) => [node("articular_cartilage_of_knee", side)]),
      lift: FEMORAL_LIFT,
      fma: BY_SIDE((side) => [CROSSWALK.articular_cartilage_of_knee![side]]),
    },
    {
      key: "tibial_cartilage",
      name: SOFT[1]![1],
      system: "cartilage",
      lines: {
        of: "tibia",
        nodes: BY_SIDE((side) => [node("femur", side), node("meniscus", side)]),
        within: 7,
      },
      fma: fma("tibial_cartilage"),
    },
    {
      key: "patellar_cartilage",
      name: SOFT[2]![1],
      system: "cartilage",
      lines: { of: "patella", ...PATELLAR_FACING },
      fma: fma("patellar_cartilage"),
    },
    ...(["medial", "lateral"] as const).map((piece): PartSpec => ({
      key: `${piece}_meniscus`,
      name: piece === "medial" ? "Medial meniscus" : "Lateral meniscus",
      system: "meniscus",
      nodes: BY_SIDE((side) => [node("meniscus", side)]),
      piece,
      fma: fma(`${piece}_meniscus`),
    })),
    ...SOFT.slice(5).map(([key, name, system]): PartSpec => ({
      key,
      name,
      system,
      band: BY_SIDE((side) => run[side].bands[key]!),
      fma: fma(key),
    })),
  ];
  return {
    parts: out.filter((p) => !omit.includes(p.key)),
    run,
  };
}

const glb = BY_SIDE((side) => KNEE[side]);

export const SYSTEM: System = {
  name: "knee",
  title: "The knee joint's soft parts",
  regions: ["lower limb"],
  systems: ["skeletal", "muscular"],
  census(ctx) {
    return [
      ...modelStructures(ctx.data, KNEE.right),
      ...modelStructures(ctx.data, KNEE.left),
    ];
  },
  async figures(ctx) {
    const all = await parts(ctx);
    const base = {
      sides: true,
      glb,
      width: 1000,
    } as const;
    const front: FigureSpec = {
      ...base,
      title:
        "The knee joint, from the front: cartilage, menisci, ligaments and tendons",
      view: "front",
      clip: {
        parts: ["patella", "medial_meniscus", "lateral_meniscus"],
        margin: 55,
      },
      parts: all.parts,
    };
    const side: FigureSpec = {
      ...base,
      title:
        "The knee joint, from the outer side: cartilage, menisci, ligaments and tendons",
      view: "lateral",
      clip: {
        parts: ["patella", "medial_meniscus", "lateral_meniscus"],
        margin: 55,
      },
      parts: all.parts,
    };
    // From above, the femur and kneecap taken away, the ligaments and
    // tendons cut just above the tibia's top, as the menisci are drawn.
    const above = await parts(ctx, [
      "femur",
      "patella",
      "femoral_cartilage",
      "patellar_cartilage",
      "quadriceps_tendon",
    ]);
    // The tibia and fibula without their shafts, which lean back in the
    // model and would show beyond the plateau.
    const ends = above.parts.map((p) =>
      p.key === "tibia" || p.key === "fibula"
        ? { ...p, above: BY_SIDE((s) => above.run[s].top - 30) }
        : p,
    );
    const menisci: FigureSpec = {
      ...base,
      title:
        "The menisci on the top of the shin bone (tibial plateau), from above",
      view: "top",
      clip: {
        parts: ["medial_meniscus", "lateral_meniscus", "tibial_cartilage"],
        margin: 14,
      },
      cut: {
        parts: [],
        at: 0,
        plane: BY_SIDE((s) => above.run[s].top + 7),
        drop: SOFT.slice(5)
          .map(([key]) => key)
          .filter((k) => k !== "quadriceps_tendon"),
      },
      parts: ends,
    };
    // Down the knee's middle, through the notch, the outer half taken
    // away: the cruciates cross in the notch.
    const cruciates: FigureSpec = {
      ...base,
      title:
        "Inside the knee: the cruciate ligaments (ACL and PCL), cut down the middle and seen from the outer side",
      view: "lateral",
      clip: {
        parts: ["medial_meniscus", "lateral_meniscus"],
        margin: 45,
      },
      cut: {
        // The femur's mesh is open where its cartilage was cut from it,
        // so it has no inside to show: its outer half is taken away
        // with no cut face, the inner condyle's wall seen beyond.
        parts: ["tibia"],
        at: 0,
        // The view's depth toward the viewer: −x for the right knee
        // seen from its right, +x for the left.
        plane: BY_SIDE((s) =>
          s === "right" ? -all.run.right.notchX : all.run.left.notchX,
        ),
        drop: [
          "femur",
          "fibula",
          "lateral_meniscus",
          "lateral_collateral_ligament",
        ],
      },
      // The cartilages are sheets, with no inside to cut: past the plane
      // they showed only as flecks at the femur's edge.
      // The MCL lies beyond the inner condyle, and showed only as a
      // fleck at the notch's top. The kneecap lies to the outer side of
      // the notch, and its tendons with it: the cut leaves of the kneecap
      // only its inner 10 mm, standing 15 mm off the femur's inner half
      // (the whole kneecap's outline comes within 1.4 mm), as if
      // dislocated; it takes the patellar tendon away whole, and leaves
      // of the quadriceps tendon a sliver short of the kneecap.
      parts: all.parts.filter(
        (p) =>
          !p.key.endsWith("_cartilage") &&
          ![
            "patella",
            "medial_collateral_ligament",
            "patellar_tendon",
            "quadriceps_tendon",
          ].includes(p.key),
      ),
    };
    // The capsule over the joint, healthy and full of fluid, in
    // knee_joint_side's frame but with the pouch's height above.
    const capsuleId = await fmaByLabel(
      ctx.data,
      (["Right", "Left"] as const).map((s) => capsuleLabel(s)),
    );
    const fluidLabel = (s: Side) => `Synovial fluid of ${s} knee joint`;
    const fluidId = await fmaByLabel(ctx.data, [
      fluidLabel("right"),
      fluidLabel("left"),
    ]);
    const capsuled = async (
      full: typeof HEALTHY,
      name: string,
      fluid: string,
      title: string,
      lacks: readonly string[],
    ): Promise<FigureSpec> => {
      const made = await parts(ctx, [], full.lift, full);
      return {
        ...base,
        title,
        view: "lateral",
        clip: {
          // Framed by what the fluid doesn't move, so both share a frame:
          // the side ligament, with room above for the pouch and in front
          // for the kneecap, lifted.
          parts: ["lateral_collateral_ligament"],
          margin: 40,
          room: { top: 50, front: 40 },
        },
        parts: [
          ...made.parts.filter((p) => SHOWN.includes(p.key)),
          // The fluid the capsule holds, seen where nothing lies over it;
          // the capsule its thin wall round it, drawn over the bones it
          // fastens on, which show within it.
          {
            key: "joint_fluid",
            name: fluid,
            system: "joint_fluid",
            behind: true,
            fma: BY_SIDE((s) => [fluidId.get(fluidLabel(s))!]),
            sleeve: {
              after: CAPSULE_AFTER,
              rings: BY_SIDE((s) => capsuleOf(ctx.data, s, full)),
            },
          },
          {
            key: "joint_capsule",
            name,
            system: "ligament",
            fma: BY_SIDE((s) => [
              capsuleId.get(capsuleLabel(s === "right" ? "Right" : "Left"))!,
            ]),
            round: {
              of: ["joint_fluid"],
              by: CAPSULE_WALL,
              over: ["femur", "tibia"],
              after: CAPSULE_AFTER,
            },
          },
        ],
        lacks,
      };
    };
    return [
      {
        name: "knee_capsule",
        spec: await capsuled(
          HEALTHY,
          "Joint capsule, the sleeve that holds the joint's fluid",
          "Fluid in the joint (synovial fluid), a thin film",
          "The knee joint's capsule, from the outer side: the sleeve round the joint, and its pouch above the kneecap",
          [
            "the cartilage, menisci and cruciate ligaments, which are inside it (knee_joint_side draws them)",
            "the muscles, the skin, and the knee's other fluid sacs (bursae)",
          ],
        ),
      },
      {
        name: "knee_effusion",
        spec: await capsuled(
          SWOLLEN,
          "Joint capsule, stretched by the fluid",
          "Fluid filling the joint and the pouch above the kneecap",
          "Water on the knee: the joint's capsule swollen with fluid, from the outer side",
          [
            "the cartilage, menisci and cruciate ligaments, which are inside it (knee_joint_side draws them)",
            "the muscles, the skin, and the knee's other fluid sacs (bursae), which can swell on their own",
          ],
        ),
      },
      { name: "knee_joint", spec: front },
      { name: "knee_joint_side", spec: side },
      { name: "knee_menisci", spec: menisci },
      { name: "knee_cruciates", spec: cruciates },
    ];
  },
  // The femur's landmarks (condyles, trochlea, notch, attachments) are
  // nodes beneath it, drawn as the femur; nothing is left out.
  leftOut: [],
  terms: CROSSWALK_LABELS,
};
