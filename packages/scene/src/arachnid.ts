/**
 * Arachnid: an eight-legged arachnid built from its parts, a spider or a
 * scorpion, seen from the side and a little above or from straight
 * above (notebooks/assets.md, "Insect and Arachnid").
 *
 * Its body is rigid plates (arthropod.ts): a spider's cephalothorax and
 * its abdomen on a narrow stalk; a scorpion's cephalothorax, the seven
 * broad rings of its abdomen and the five narrow rings of its tail,
 * which turns up over its back, with the sting at its end. Eight legs
 * radiate from the cephalothorax, each a coxa, a femur rising to the
 * knee, a patella, a tibia, a metatarsus and a tarsus down to the
 * ground. In front are the chelicerae with their fangs and the
 * pedipalps, short and leglike or a scorpion's pincers. The eyes are
 * ellipsoids on the carapace, in the arrangement of the family.
 *
 * Its walk is the alternating tetrapod: the first and third legs of one
 * side step with the second and fourth of the other. stride counts
 * strides, at rest on whole counts.
 */

import {
  isDark,
  lightnessOf,
  mirrored,
  painted,
  silhouette,
  toned,
} from "./anatomy.ts";
import type { Limb, Placed, Plate } from "./arthropod.ts";
import {
  chain,
  chainStyles,
  drawChain,
  drawLimb,
  ellipsoid,
  onPlate,
  patch,
  radiiAt,
  spotOn,
  stepOf,
  toneBy,
  rounded,
} from "./arthropod.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { keptPart } from "./memo.ts";
import { Slots, lastOf } from "./slots.ts";
import { suggest } from "./suggest.ts";
import type { Camera, Piece, Station, V3, Waves } from "./tube.ts";
import {
  VIEWS,
  add3,
  cameraOf,
  cross3,
  dot3,
  drawAhead,
  keepWaves,
  norm3,
  project,
  scale3,
  sub3,
  toViewer,
  tonerOf,
  waveAt,
  wavesOf,
} from "./tube.ts";
import * as libm from "./libm.ts";

const LENGTH = 2;
const SCLERA = "#fbfaf7";

// ----- The build ------------------------------------------------------------

export const ARACHNID_EYES = [
  "cluster",
  "rows",
  "jumping",
  "scorpion",
] as const;
export const PALPS = ["short", "pincers"] as const;
export const ARACHNID_ABDOMENS = ["oval", "round", "segmented"] as const;
export const ARACHNID_MARKINGS = [
  "none",
  "cross",
  "spots",
  "chevrons",
  "hourglass",
] as const;
export const ARACHNID_GAITS = ["tetrapod"] as const;

/** A mood, as the numbers that make it. */
export interface ArachnidFeeling {
  /** The body lifted on straighter legs. */
  readonly raise: number;
  /** The front reared, the first legs (or a scorpion's pincers) lifted. */
  readonly rear: number;
  /** The fangs swung out. */
  readonly fangs: number;
  /** A scorpion's tail raised, its sting forward over its back. */
  readonly sting: number;
  /** A scorpion's pincers opened. */
  readonly open: number;
}

export const ARACHNID_MOOD_TABLE: Readonly<Record<string, ArachnidFeeling>> = {
  calm: { raise: 0.4, rear: 0, fangs: 0, sting: 0, open: 0 },
  alert: { raise: 0.8, rear: 0.3, fangs: 0, sting: 0.45, open: 0.4 },
  threat: { raise: 1, rear: 1, fangs: 1, sting: 1, open: 1 },
};
export const ARACHNID_MOODS = Object.keys(ARACHNID_MOOD_TABLE);

interface Proportions {
  readonly length: number;
  readonly girth: number;
  readonly cephalothorax: number;
  readonly abdomen: number;
  readonly legs: number;
  readonly leg1: number;
  readonly leg2: number;
  readonly leg3: number;
  readonly leg4: number;
  readonly thick: number;
  readonly eye: number;
  readonly chelicerae: number;
  readonly palps: number;
  readonly tail: number;
  readonly marks: number;
}

export interface ArachnidColors {
  readonly carapace: string;
  readonly abdomen: string;
  readonly legs: string;
  readonly knees: string | undefined;
  readonly rings: string | undefined;
  readonly accent: string;
  readonly chelicerae: string;
  readonly pedipalps: string;
  readonly eye: string;
  readonly hair: string;
  readonly border: string | undefined;
}

export interface ArachnidBuild {
  readonly eyes: (typeof ARACHNID_EYES)[number];
  readonly palps: (typeof PALPS)[number];
  readonly abdomen: (typeof ARACHNID_ABDOMENS)[number];
  readonly tail: boolean;
  readonly spinnerets: boolean;
  readonly hairs: boolean;
  readonly markings: (typeof ARACHNID_MARKINGS)[number];
  readonly q: Proportions;
  readonly colors: ArachnidColors;
  readonly outline?: string;
  readonly feeling: ArachnidFeeling;
  readonly stride: number;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The body -----------------------------------------------------------------

interface Plan {
  readonly L: number;
  readonly pro: number;
  readonly abd: number;
  readonly R: number;
  readonly leg: number;
}

function planOf(b: ArachnidBuild): Plan {
  const L = LENGTH * b.q.length;
  const scorp = b.abdomen === "segmented";
  const pro = (scorp ? 0.36 : 0.44) * b.q.cephalothorax;
  const abd = (scorp ? 0.64 : 0.56) * b.q.abdomen;
  const sum = pro + abd;
  return {
    L,
    pro: (L * pro) / sum,
    abd: (L * abd) / sum,
    R: 0.1 * L * b.q.girth,
    leg: L * (scorp ? 0.62 : 0.9) * b.q.legs,
  };
}

/** The plates head first: the cephalothorax, a stalk or not, the abdomen, a tail. */
function platesOf(b: ArachnidBuild, pl: Plan): Plate[] {
  const f = b.feeling;
  const g = b.q.girth;
  const scorp = b.abdomen === "segmented";
  const jumping = b.eyes === "jumping";
  const out: Plate[] = [
    {
      part: "cephalothorax",
      len: pl.pro,
      rx: pl.L * (scorp ? 0.13 : 0.15) * g,
      ry: pl.L * (jumping ? 0.12 : scorp ? 0.065 : 0.085) * g,
      bend: 0,
      // A carapace blunt in front, widest behind its middle; a jumping
      // spider's a high box with a flat face.
      shape: rounded(
        jumping
          ? [
              [0, 0.72],
              [0.12, 0.92],
              [0.5, 1],
              [0.85, 0.9],
              [1, 0.45],
            ]
          : scorp
            ? [
                [0, 0.62],
                [0.3, 0.85],
                [1, 1],
              ]
            : [
                [0, 0.45],
                [0.15, 0.72],
                [0.55, 1],
                [0.88, 0.85],
                [1, 0.35],
              ],
      ),
      ...(jumping
        ? {
            deep: rounded([
              [0, 0.8],
              [0.1, 0.98],
              [0.45, 1],
              [0.8, 0.85],
              [1, 0.4],
            ]),
          }
        : {}),
      n: 10,
    },
  ];
  if (!scorp) {
    out.push({
      part: "pedicel",
      len: pl.L * 0.03,
      rx: pl.L * 0.03 * g,
      ry: pl.L * 0.03 * g,
      bend: 6,
      shape: () => 1,
      n: 3,
    });
    const round = b.abdomen === "round";
    out.push({
      part: "abdomen",
      len: pl.abd - pl.L * 0.03,
      rx: pl.L * (round ? 0.25 : 0.17) * g,
      ry: pl.L * (round ? 0.24 : 0.15) * g,
      bend: round ? 8 : 4,
      shape: rounded(
        round
          ? [
              [0, 0.3],
              [0.1, 0.72],
              [0.38, 1],
              [0.75, 0.88],
              [0.94, 0.45],
              [1, 0.08],
            ]
          : [
              [0, 0.3],
              [0.1, 0.72],
              [0.45, 1],
              [0.82, 0.82],
              [0.96, 0.4],
              [1, 0.06],
            ],
      ),
      n: 20,
    });
    return out;
  }
  // A scorpion's seven broad rings, then five narrow ones to the sting.
  const meso = rounded([
    [0, 0.85],
    [0.3, 1],
    [0.75, 0.92],
    [1, 0.55],
  ]);
  for (let i = 0; i < 7; i++) {
    const u0 = i / 7;
    const u1 = (i + 1) / 7;
    out.push({
      part: "abdomen",
      len: pl.abd / 7,
      rx: pl.L * 0.15 * g,
      ry: pl.L * 0.07 * g,
      bend: 0,
      shape: (u) => meso(lerp(u0, u1, u)) * (1 - 0.06 * libm.pow(2 * u - 1, 8)),
      n: 4,
    });
  }
  if (!b.tail) {
    return out;
  }
  const T = pl.L * 0.95 * b.q.tail;
  // Carried curled over the back; raised further, the sting forward,
  // in a threat.
  const turn = -lerp(24, 30, f.sting);
  for (let i = 0; i < 5; i++) {
    out.push({
      part: "tail",
      len: (T * (0.16 + 0.015 * i)) / 0.88,
      rx: pl.L * 0.055 * g * (1 - 0.04 * i),
      ry: pl.L * 0.05 * g * (1 - 0.04 * i),
      bend: i === 0 ? -lerp(62, 72, f.sting) : turn,
      shape: rounded([
        [0, 0.72],
        [0.2, 0.95],
        [0.75, 1],
        [1, 0.72],
      ]),
      n: 4,
    });
  }
  out.push({
    part: "sting",
    len: T * 0.2,
    rx: pl.L * 0.055 * g,
    ry: pl.L * 0.06 * g,
    bend: lerp(-30, -45, f.sting),
    shape: rounded([
      [0, 0.6],
      [0.3, 1],
      [0.65, 0.75],
      [1, 0.12],
    ]),
    n: 6,
  });
  return out;
}

interface Body {
  readonly pl: Plan;
  readonly ch: ReturnType<typeof chain>;
  readonly pro: Placed;
  readonly abd: Placed[];
  readonly legs: Limb[];
}

/** Each leg's heading from straight ahead, its share of the span, and its segments as shares: coxa, femur, patella, tibia, metatarsus, tarsus. */
const LEGS = [
  { yaw: 32, segs: [0.06, 0.28, 0.1, 0.22, 0.22, 0.12] },
  { yaw: 66, segs: [0.06, 0.27, 0.1, 0.21, 0.22, 0.12] },
  { yaw: 112, segs: [0.06, 0.26, 0.1, 0.2, 0.22, 0.12] },
  { yaw: 146, segs: [0.06, 0.28, 0.1, 0.22, 0.24, 0.12] },
] as const;

function bodyOf(b: ArachnidBuild): Body {
  const pl = planOf(b);
  const f = b.feeling;
  const plates = platesOf(b, pl);
  const proPlate = plates[0]!;
  const height = proPlate.ry * 0.6 + pl.leg * (0.08 + 0.12 * f.raise);
  // Reared in a threat, the front up, a spider on its hind legs.
  const pitch = b.palps === "pincers" ? -4 * f.rear : -24 * f.rear;
  const front: V3 = [
    pl.pro * 0.55,
    0,
    height + 0.3 * pl.pro * libm.sin((-pitch * Math.PI) / 180),
  ];
  const ch = chain(plates, 0, front, pitch);
  const pro = ch.plates[0]!;
  const abd = ch.plates.filter((p) => p.plate.part === "abdomen");
  return { pl, ch, pro, abd, legs: legsOf(b, pl, pro) };
}

/**
 * The eight legs from the cephalothorax's sides, each radiating to its
 * foot: the femur up to a high knee, the rest down to the ground. In the
 * walk the first and third legs of one side step with the second and
 * fourth of the other; in a threat a spider lifts its first two pairs.
 */
function legsOf(b: ArachnidBuild, pl: Plan, pro: Placed): Limb[] {
  const f = b.feeling;
  const out: Limb[] = [];
  const share = [b.q.leg1, b.q.leg2, b.q.leg3, b.q.leg4];
  const scorp = b.palps === "pincers";
  for (const [i, leg] of LEGS.entries()) {
    for (const side of [-1, 1] as const) {
      const key = `leg${i + 1}${side === 1 ? "Far" : ""}`;
      const u = 0.22 + 0.17 * i;
      const [rx, ry] = radiiAt(pro, u);
      const root = onPlate(pro, u, -0.3 * ry, side * 0.82 * rx);
      const len = pl.leg * share[i]!;
      const seg = leg.segs.map((s) => s * len);
      const yaw = ((leg.yaw * Math.PI) / 180) * 1;
      const outward: V3 = [libm.cos(yaw), side * libm.sin(yaw), 0];
      const set: 0 | 1 = (i % 2 === 0) === (side === -1) ? 0 : 1;
      const st = stepOf(b.stride, set);
      const S = 0.32 * pl.leg;
      const spread = (0.62 + 0.1 * (1 - f.raise)) * len;
      let foot: V3 = [
        root[0] + outward[0] * spread + st.along * S,
        root[1] + outward[1] * spread,
        st.lift * 0.1 * pl.leg,
      ];
      const lifted = !scorp && i < 2 ? f.rear * (i === 0 ? 1 : 0.75) : 0;
      if (lifted > 0) {
        // Raised high and forward, as a spider threatening does.
        const up: V3 = [
          root[0] + len * (0.35 + 0.1 * i),
          root[1] + side * len * 0.3,
          root[2] + len * (0.55 - 0.1 * i),
        ];
        foot = [
          lerp(foot[0], up[0], lifted),
          lerp(foot[1], up[1], lifted),
          lerp(foot[2], up[2], lifted),
        ];
      }
      const coxa = add3(
        root,
        scale3(norm3([outward[0], outward[1], -0.4]), seg[0]!),
      );
      const a = seg[1]! + seg[2]! * 0.5;
      const c = seg[3]! + seg[4]! + seg[5]! + seg[2]! * 0.5;
      const d = sub3(foot, coxa);
      const reach = Math.min(Math.hypot(d[0], d[1], d[2]), (a + c) * 0.995);
      const dir = norm3(d);
      const x = (a * a - c * c + reach * reach) / (2 * reach);
      const h = Math.sqrt(Math.max(0, a * a - x * x));
      // Long legs arch high over the body; short ones less.
      const high = lerp(0.6, 1.6, clamp((b.q.legs * share[i]! - 0.6) / 0.7));
      const pole = norm3(add3([0, 0, high], scale3(outward, 0.3)));
      const sd = norm3(sub3(pole, scale3(dir, dot3(pole, dir))), [0, 0, 1]);
      const mid = add3(coxa, add3(scale3(dir, x), scale3(sd, h)));
      const end = add3(coxa, scale3(dir, reach));
      // The knee, then the lower leg in its segments to the foot.
      const down = norm3(sub3(end, mid));
      const knee = add3(coxa, scale3(norm3(sub3(mid, coxa)), seg[1]!));
      const patella = add3(
        knee,
        scale3(norm3(add3(sub3(mid, coxa), scale3(down, a))), seg[2]!),
      );
      const lower = sub3(end, patella);
      const L2 = Math.hypot(lower[0], lower[1], lower[2]) || 1;
      const k3 = seg[3]! / (seg[3]! + seg[4]! + seg[5]!);
      const k4 = (seg[3]! + seg[4]!) / (seg[3]! + seg[4]! + seg[5]!);
      const tibia = add3(patella, scale3(lower, k3));
      const meta = add3(patella, add3(scale3(lower, k4), [0, 0, 0.04 * L2]));
      const r =
        pl.R *
        (scorp ? 0.2 : 0.15) *
        b.q.thick *
        (i === 0 && b.eyes === "jumping" ? 1.25 : 1);
      const c0 = b.colors;
      out.push({
        key,
        side,
        joints: [root, coxa, knee, patella, tibia, meta, end],
        segments: ["coxa", "femur", "patella", "tibia", "metatarsus", "tarsus"],
        radii: [
          r * 1.15,
          r * 1.05,
          r * 0.95,
          r * 0.9,
          r * 0.75,
          r * 0.55,
          r * 0.4,
        ],
        colors: [
          undefined,
          undefined,
          c0.knees,
          undefined,
          undefined,
          undefined,
        ],
      });
    }
  }
  return out;
}

// ----- Markings -----------------------------------------------------------------

function piecesOf(b: ArachnidBuild, body: Body) {
  const c = b.colors;
  const q = b.q.marks;
  return (j: number, p: Placed): Piece[] => {
    const out: Piece[] = [];
    if (p === body.pro && c.border !== undefined) {
      // A pale margin round the carapace.
      for (const sd of [-1, 1] as const) {
        const x = patch(
          p,
          j,
          "pattern",
          `border${sd > 0 ? "L" : "R"}`,
          c.border,
          0.08,
          0.95,
          sd * 62,
          sd * 100,
        );
        if (x !== null) {
          out.push(x);
        }
      }
    }
    if (!body.abd.includes(p)) {
      return out;
    }
    const spot = (
      id: string,
      at: number,
      theta: number,
      half: number,
      wide: number,
      color = c.accent,
    ): void => {
      const x = spotOn(
        body.abd,
        j,
        p,
        "pattern",
        id,
        color,
        at,
        theta,
        half * q,
        wide * q,
      );
      if (x !== null) {
        out.push(x);
      }
    };
    if (b.markings === "cross") {
      // A garden spider's: a darker leaf down the back, and white dots
      // down its midline and across it, a cross.
      const leaf = patch(
        p,
        j,
        "pattern",
        "folium",
        toned(c.abdomen, -0.12),
        0.08,
        0.92,
        -46,
        46,
      );
      if (leaf !== null) {
        out.push(leaf);
      }
      for (const [i, at] of [0.14, 0.24, 0.34, 0.46, 0.58].entries()) {
        spot(`cross${i}`, at, 0, 0.035, 7, c.accent);
      }
      for (const [i, th] of [-26, -14, 14, 26].entries()) {
        spot(`arm${i}`, 0.3, th, 0.03, 5.5, c.accent);
      }
    }
    if (b.markings === "spots") {
      // A jumping spider's: a large pale spot in the middle of the back,
      // two smaller behind it, and a pale band round the front.
      spot("spot0", 0.42, 0, 0.09, 13);
      spot("spot1", 0.66, -22, 0.05, 8);
      spot("spot2", 0.66, 22, 0.05, 8);
      const front = patch(
        p,
        j,
        "pattern",
        "band",
        c.accent,
        0,
        0.12,
        -100,
        100,
      );
      if (front !== null) {
        out.push(front);
      }
    }
    if (b.markings === "hourglass") {
      // A widow's: an hourglass on the underside, which neither view
      // shows, and a spot or two above the spinnerets, which both do.
      spot("hourglass0", 0.4, 180, 0.075, 20);
      spot("hourglass1", 0.6, 180, 0.075, 20);
      spot("dorsal0", 0.86, 0, 0.045, 11);
      spot("dorsal1", 0.72, 0, 0.03, 8);
    }
    if (b.markings === "chevrons") {
      for (let k = 0; k < 4; k++) {
        const x = patch(
          p,
          j,
          "pattern",
          `chevron${k}`,
          c.accent,
          0.18 + 0.18 * k,
          0.24 + 0.18 * k,
          -70,
          70,
        );
        if (x !== null) {
          out.push(x);
        }
      }
    }
    return out;
  };
}

// ----- The front: eyes, chelicerae, pedipalps --------------------------------------

interface Eye {
  readonly key: string;
  readonly center: V3;
  readonly axes: [V3, V3, V3];
  readonly out: V3;
}

/** The eyes in the family's arrangement, each by where it sits and how large. */
function eyesOf(b: ArachnidBuild, body: Body): Eye[] {
  const p = body.pro;
  const [rx0, ry0] = radiiAt(p, 0);
  const fwd = scale3(p.dir, -1);
  const out: Eye[] = [];
  const add = (key: string, center: V3, out0: V3, r: number): void => {
    const o = norm3(out0);
    const a = norm3(cross3(o, [0, 0, 1]), [0, 1, 0]);
    const bb = norm3(cross3(o, a));
    out.push({
      key,
      center,
      out: o,
      axes: [scale3(o, r * 0.8), scale3(a, r), scale3(bb, r)],
    });
  };
  const top = (u: number, theta: number): { at: V3; n: V3 } => {
    const [rx, ry] = radiiAt(p, u);
    const t = (theta * Math.PI) / 180;
    const n = norm3(
      add3(scale3(p.up, libm.cos(t) / ry), [0, libm.sin(t) / rx, 0]),
    );
    return { at: onPlate(p, u, ry * libm.cos(t), rx * libm.sin(t)), n };
  };
  const E = p.plate.rx * b.q.eye;
  const place = (
    key: string,
    u: number,
    theta: number,
    r: number,
    lean = 0.4,
  ): void => {
    const s = top(u, theta);
    add(key, s.at, add3(s.n, scale3(fwd, lean)), r * E);
  };
  switch (b.eyes) {
    case "cluster":
      // A tight group on a mound near the front of the carapace.
      for (const [i, [u, th]] of (
        [
          [0.12, 8],
          [0.12, -8],
          [0.15, 22],
          [0.15, -22],
          [0.19, 12],
          [0.19, -12],
          [0.2, 30],
          [0.2, -30],
        ] as const
      ).entries()) {
        place(`eye${i}`, u, th, 0.055);
      }
      break;
    case "rows":
      for (const [i, [u, th, r]] of (
        [
          [0.05, 12, 0.07],
          [0.05, -12, 0.07],
          [0.06, 34, 0.055],
          [0.06, -34, 0.055],
          [0.12, 16, 0.06],
          [0.12, -16, 0.06],
          [0.13, 42, 0.055],
          [0.13, -42, 0.055],
        ] as const
      ).entries()) {
        place(`eye${i}`, u, th, r, 0.9);
      }
      break;
    case "jumping": {
      // Two great eyes on the flat face, looking ahead, smaller ones
      // beside them, and the rest set back on the top corners.
      for (const sd of [-1, 1] as const) {
        add(
          `eye${sd < 0 ? 0 : 1}`,
          add3(
            p.front,
            add3(
              add3(scale3(p.up, ry0 * 0.4), [0, sd * rx0 * 0.34, 0]),
              scale3(fwd, 0.12 * E),
            ),
          ),
          fwd,
          0.34 * E,
        );
        add(
          `eye${sd < 0 ? 2 : 3}`,
          add3(
            p.front,
            add3(
              add3(scale3(p.up, ry0 * 0.42), [0, sd * rx0 * 0.72, 0]),
              scale3(p.dir, rx0 * 0.06),
            ),
          ),
          add3(fwd, [0, sd * 0.5, 0.2]),
          0.13 * E,
        );
      }
      place("eye4", 0.28, 46, 0.05, 0.2);
      place("eye5", 0.28, -46, 0.05, 0.2);
      place("eye6", 0.45, 58, 0.1, 0);
      place("eye7", 0.45, -58, 0.1, 0);
      break;
    }
    case "scorpion":
      place("eye0", 0.42, 9, 0.07, 0);
      place("eye1", 0.42, -9, 0.07, 0);
      for (const [i, th] of [66, 74, -66, -74].entries()) {
        place(`eye${i + 2}`, 0.06, th, 0.04, 0.8);
      }
      break;
  }
  return out;
}

function drawEye(
  b: ArachnidBuild,
  cam: Camera,
  e: Eye,
  tone: (c: string, k: number) => string,
): Element {
  const c = b.colors.eye;
  const close =
    Math.abs(lightnessOf(c) - lightnessOf(b.colors.carapace)) < 0.14;
  const o = ellipsoid(cam, e.center, e.axes, 18);
  const glint = ellipsoid(
    cam,
    add3(
      e.center,
      add3(
        scale3(e.axes[0], 0.7),
        add3(scale3(e.axes[1], 0.3), scale3(e.axes[2], 0.3)),
      ),
    ),
    [scale3(e.axes[0], 0.2), scale3(e.axes[1], 0.25), scale3(e.axes[2], 0.25)],
    10,
  );
  return group({ key: e.key }, [
    ...(close
      ? [
          polygon(
            ellipsoid(
              cam,
              e.center,
              [
                scale3(e.axes[0], 1.25),
                scale3(e.axes[1], 1.25),
                scale3(e.axes[2], 1.25),
              ],
              18,
            ),
            {
              key: "rim",
              fill: tone(
                toned(
                  b.colors.carapace,
                  isDark(b.colors.carapace) ? 0.18 : -0.18,
                ),
                0,
              ),
              stroke: null,
            },
          ),
        ]
      : []),
    polygon(o, { key: "lens", ...painted(b.outline)(tone(c, 0)) }),
    polygon(glint, {
      key: "glint",
      fill: mix(tone(c, 0.6), SCLERA, 0.55),
      stroke: null,
      opacity: 0.85,
    }),
  ]);
}

interface Front {
  readonly chelicerae: {
    readonly side: -1 | 1;
    readonly center: V3;
    readonly axes: [V3, V3, V3];
    readonly tip: V3;
    readonly fang: V3;
  }[];
  readonly palps: Limb[];
  /** A scorpion's pincers: each hand and its two fingers. */
  readonly hands: {
    readonly side: -1 | 1;
    readonly center: V3;
    readonly axes: [V3, V3, V3];
    readonly fixed: V3[];
    readonly moving: V3[];
  }[];
}

function frontOf(b: ArachnidBuild, body: Body): Front {
  const p = body.pro;
  const f = b.feeling;
  const [rx0, ry0] = radiiAt(p, 0.02);
  const fwd = scale3(p.dir, -1);
  const scorp = b.palps === "pincers";
  const chelicerae: Front["chelicerae"] = [];
  const C = p.plate.rx * 0.42 * b.q.chelicerae * (scorp ? 0.5 : 1);
  for (const side of [-1, 1] as const) {
    const center = add3(
      p.front,
      add3(
        scale3(p.up, -ry0 * 0.35),
        add3([0, side * rx0 * 0.28, 0], scale3(fwd, C * 0.25)),
      ),
    );
    // Pointing down and forward under the face.
    const along = norm3(add3(scale3(fwd, 0.55), scale3(p.up, -1)));
    const across: V3 = [0, 1, 0];
    const third = norm3(cross3(along, across));
    const tip = add3(center, scale3(along, C * 0.85));
    // The fang folded in under the tip, swung out and forward to bite.
    const fold = norm3(
      add3(
        scale3([0, -side, 0], 1 - f.fangs),
        add3(scale3(fwd, 0.4 + 0.8 * f.fangs), scale3(p.up, -0.3)),
      ),
    );
    chelicerae.push({
      side,
      center,
      axes: [
        scale3(along, C),
        scale3(across, C * 0.42),
        scale3(third, C * 0.48),
      ],
      tip,
      fang: add3(tip, scale3(fold, C * 0.55)),
    });
  }
  const palps: Limb[] = [];
  const hands: Front["hands"] = [];
  for (const side of [-1, 1] as const) {
    const root = add3(
      p.front,
      add3(
        scale3(p.up, -ry0 * 0.55),
        add3([0, side * rx0 * 0.55, 0], scale3(p.dir, rx0 * 0.1)),
      ),
    );
    if (!scorp) {
      // Short and leglike, reaching ahead to the ground; raised in a threat.
      const P0 = body.pl.L * 0.32 * b.q.palps;
      const lift = Math.max(f.rear, 0.3 * f.raise);
      const knee = add3(root, [
        P0 * 0.32,
        side * P0 * 0.18,
        P0 * (0.18 + 0.25 * lift),
      ]);
      const end = add3(knee, [
        P0 * (0.4 + 0.15 * lift),
        side * P0 * 0.08,
        -P0 * (0.55 - 0.7 * lift),
      ]);
      const tipz = Math.max(end[2], 0.01);
      const tip: V3 = [end[0], end[1], tipz];
      const r = body.pl.R * 0.11 * b.q.thick;
      palps.push({
        key: `pedipalp${side === 1 ? "Far" : ""}`,
        side,
        joints: [root, knee, add3(knee, scale3(sub3(tip, knee), 0.55)), tip],
        segments: ["femur", "tibia", "tarsus"],
        radii: [r, r * 0.9, r * 0.85, r * (b.eyes === "jumping" ? 1.1 : 0.7)],
      });
      continue;
    }
    // A scorpion's pedipalp: the arm out and forward, bent at the elbow,
    // and the hand ahead of the head, its fingers opening.
    const P0 = body.pl.L * 0.55 * b.q.palps;
    const raise = f.rear;
    const elbow = add3(root, [
      P0 * 0.12,
      side * P0 * 0.42,
      P0 * (0.06 + 0.25 * raise),
    ]);
    const wrist = add3(elbow, [
      P0 * 0.4,
      -side * P0 * 0.08,
      P0 * (0.02 + 0.12 * raise),
    ]);
    const r = body.pl.R * 0.2 * b.q.thick;
    palps.push({
      key: `pedipalp${side === 1 ? "Far" : ""}`,
      side,
      joints: [root, elbow, wrist],
      segments: ["femur", "patella"],
      radii: [r, r * 1.05, r * 1.2],
    });
    const hd = norm3([1, -side * 0.12, 0.05 + 0.1 * raise]);
    const H = P0 * 0.42;
    const center = add3(wrist, scale3(hd, H * 0.55));
    const across = norm3(cross3([0, 0, 1], hd));
    const up = norm3(cross3(hd, across));
    const base = add3(center, scale3(hd, H * 0.5));
    const open = (12 + 28 * f.open) * (Math.PI / 180);
    const finger = (sgn: number, fixed: boolean): V3[] => {
      const d0 = norm3(
        add3(
          scale3(hd, libm.cos(fixed ? 0.08 : open)),
          scale3(across, -side * sgn * libm.sin(fixed ? 0.08 : open)),
        ),
      );
      const m = add3(base, scale3(d0, H * 0.45));
      const d1 = norm3(add3(d0, scale3(across, side * sgn * 0.35)));
      return [base, m, add3(m, scale3(d1, H * 0.4))];
    };
    hands.push({
      side,
      center,
      axes: [scale3(hd, H * 0.6), scale3(across, H * 0.4), scale3(up, H * 0.3)],
      fixed: finger(-1, true),
      moving: finger(1, false),
    });
  }
  return { chelicerae, palps, hands };
}

// ----- Drawing ------------------------------------------------------------------

function solve(b: ArachnidBuild) {
  const cam = cameraOf(b.view);
  const body = bodyOf(b);
  const eyes = eyesOf(b, body);
  const front = frontOf(b, body);
  return { cam, body, eyes, front };
}

function fuzz(
  cam: Camera,
  st: readonly Station[],
  color: string,
  len: number,
  key: string,
): Element {
  const lines: Vec[][] = [];
  const ctr = project(cam, st[Math.floor(st.length / 2)]!.p);
  const v = toViewer(cam);
  for (const [i, x] of st.entries()) {
    if (i === 0 || i === st.length - 1) {
      continue;
    }
    const a = libm.atan2(dot3(x.l, v) / x.rx, dot3(x.u, v) / x.ry);
    for (const sd of [-1, 1] as const) {
      for (const d of [-0.18, 0.18]) {
        const th = a + sd * (Math.PI / 2) + d;
        const p = project(
          cam,
          add3(
            x.p,
            add3(
              scale3(x.l, x.rx * libm.sin(th)),
              scale3(x.u, x.ry * libm.cos(th)),
            ),
          ),
        );
        const dx = p[0] - ctr[0];
        const dy = p[1] - ctr[1];
        const m = Math.hypot(dx, dy) || 1;
        lines.push([
          [p[0] - (dx / m) * len * 0.3, p[1] - (dy / m) * len * 0.3],
          [p[0] + (dx / m) * len, p[1] + (dy / m) * len],
        ]);
      }
    }
  }
  return path(
    lines.flatMap((l) => P.polyline(l)),
    { key, color, width: len * 0.25, cap: "round" },
  );
}

/** What moves only the legs, the palps or the fangs, or the body whole. */
interface Counts {
  readonly stride: number;
  readonly raise: number;
  readonly fangs: number;
}

function countsOf(b: ArachnidBuild): Counts {
  return { stride: b.stride, raise: b.feeling.raise, fangs: b.feeling.fangs };
}

/** A build at other counts. */
function atCounts(b: ArachnidBuild, at: Counts): ArachnidBuild {
  return {
    ...b,
    stride: at.stride,
    feeling: { ...b.feeling, raise: at.raise, fangs: at.fangs },
  };
}

/** A drawing with what the counts move left as slots. */
interface Drawn {
  readonly els: Element[];
  readonly slots: Slots<Counts>;
  /** How high the body stands, raised as it was drawn. */
  readonly height: number;
}

/** How high the body stands: where its chain begins. */
function heightOf(body: Body): number {
  return body.ch.plates[0]!.front[2];
}

/** Each plate's color. */
function skinOf(b: ArachnidBuild): (p: Placed) => string {
  const c = b.colors;
  return (p) =>
    p.plate.part === "cephalothorax" || p.plate.part === "pedicel"
      ? c.carapace
      : c.abdomen;
}

/**
 * An arachnid's elements at rest, with each leg, the palps and the
 * chelicerae as slots drawn at the counts: a walk moves only the legs
 * and baring the fangs only the chelicerae. Raised, the body moves up
 * whole, the feet on the ground: the drawing is moved up (`drawPosed`)
 * and the legs and palps are drawn from where it was. Reared, the
 * plates are carried from points of the rear (`waves`).
 */
function drawnOf(b: ArachnidBuild, waves?: Waves): Drawn {
  const { cam, body, eyes, front } = solve(b);
  const slots = new Slots<Counts>();
  const f = b.feeling;
  const c = b.colors;
  const toner = tonerOf();
  const above = cam.sin > 0.9;
  const mid = onPlate(body.pro, 0.9);
  const tone = toneBy(cam, mid, 0.45 * body.pl.L);
  const skin = skinOf(b);
  const chainEls = drawChain(
    cam,
    body.ch,
    piecesOf(b, body),
    skin,
    tone,
    toner,
    b.outline,
    {
      keep: true,
      ...(waves === undefined ? {} : { rest: waveAt(waves, [f.rear]) }),
    },
  );
  if (waves !== undefined) {
    drawAhead(waves, [f.rear]);
  }
  const hairs = b.hairs ? { color: c.hair, len: body.pl.R * 0.16 } : undefined;
  const far = (side: -1 | 1): boolean => !above && side === 1;
  const legEl = (l: Limb): Element =>
    drawLimb(
      cam,
      ringed(b, l),
      c.legs,
      toner,
      (far(l.side) ? -0.55 : 0.12) + 0.15 * tone(l.joints[2]!),
      b.outline,
      hairs,
    );
  // The body at other counts, and how far down to take what is drawn
  // from it to the body as drawn.
  const bodyAt = lastOf(
    (raise: number) => {
      if (raise === f.raise) {
        return { now: body, down: [0, 0, 0] as V3 };
      }
      const now = bodyOf(atCounts(b, { ...countsOf(b), raise }));
      return { now, down: [0, 0, heightOf(now) - heightOf(body)] as V3 };
    },
    (x, y) => x === y,
  );
  const lowered = (l: Limb, down: V3): Limb =>
    down[2] === 0 ? l : { ...l, joints: l.joints.map((j) => sub3(j, down)) };
  const back: Element[] = [];
  const fore: Element[] = [];
  const legsAt = lastOf(
    (at: Counts) => {
      if (at.stride === b.stride && at.raise === f.raise) {
        return body.legs.map(legEl);
      }
      const { now, down } = bodyAt(at.raise);
      return legsOf(atCounts(b, at), now.pl, now.pro).map((l) =>
        legEl(lowered(l, down)),
      );
    },
    (x, y) => x.stride === y.stride && x.raise === y.raise,
  );
  for (const [i, l] of body.legs.entries()) {
    (above || far(l.side) ? back : fore).push(
      slots.slot((at) => legsAt(at)[i], [legsAt(countsOf(b))[i]!]),
    );
  }
  const frontAt = lastOf(
    (at: Counts) => {
      if (at.raise === f.raise && at.fangs === f.fangs) {
        return { front, down: [0, 0, 0] as V3 };
      }
      const { now, down } = bodyAt(at.raise);
      return { front: frontOf(atCounts(b, at), now), down };
    },
    (x, y) => x.raise === y.raise && x.fangs === y.fangs,
  );
  // The chelicerae at the fangs, the palps and pincers at the raise,
  // each list a slot, far and near.
  const headAt = lastOf(
    (at: Counts) => {
      const { front: fr, down } = frontAt(at);
      const headBack: Element[] = [];
      const headFore: Element[] = [];
      for (const ch of fr.chelicerae) {
        const k = far(ch.side) ? -0.4 : 0.05;
        const fill = toner(c.chelicerae, k);
        const fang = toner(
          toned(c.chelicerae, isDark(c.chelicerae) ? 0.2 : -0.35),
          k,
        );
        const r = radiiAt(body.pro, 0)[0] * 0.07 * b.q.chelicerae;
        const at3 = (p: V3): Vec => project(cam, sub3(p, down));
        (far(ch.side) ? headBack : headFore).push(
          group({ key: `chelicera${ch.side === 1 ? "Far" : ""}` }, [
            polygon(ellipsoid(cam, sub3(ch.center, down), ch.axes, 18), {
              key: "base",
              ...painted(b.outline)(fill),
            }),
            path(P.polyline([at3(ch.tip), at3(ch.fang)]), {
              key: "fang",
              color: fang,
              width: Math.max(0.012, r),
              cap: "round",
            }),
          ]),
        );
      }
      for (const l of fr.palps) {
        (above || !far(l.side) ? headFore : headBack).push(
          drawLimb(
            cam,
            lowered(l, down),
            c.pedipalps,
            toner,
            far(l.side) ? -0.45 : 0.1,
            b.outline,
            hairs,
          ),
        );
      }
      for (const h of fr.hands) {
        const k = far(h.side) ? -0.45 : 0.1;
        const fill = toner(c.pedipalps, k);
        const finger = (pts: V3[], key: string): Element => {
          const q = pts.map((p) => project(cam, sub3(p, down)));
          const r = body.pl.R * 0.11 * b.q.thick;
          return path(P.polyline(q), {
            key,
            color: fill,
            width: 2 * r,
            cap: "round",
            join: "round",
          });
        };
        (far(h.side) ? headBack : headFore).push(
          group({ key: `pincer${h.side === 1 ? "Far" : ""}` }, [
            finger(h.fixed, "finger"),
            finger(h.moving, "movingFinger"),
            polygon(ellipsoid(cam, sub3(h.center, down), h.axes, 20), {
              key: "hand",
              ...painted(b.outline)(fill),
            }),
          ]),
        );
      }
      return { headBack, headFore };
    },
    (x, y) => x.raise === y.raise && x.fangs === y.fangs,
  );
  const head = headAt(countsOf(b));
  const headBack = [slots.slot((at) => headAt(at).headBack, head.headBack)];
  const headFore = [slots.slot((at) => headAt(at).headFore, head.headFore)];
  const eyeEls = [
    group(
      { key: "eyes" },
      eyes
        .filter((e) => dot3(e.out, toViewer(cam)) > -0.25)
        .map((e) => drawEye(b, cam, e, toner)),
    ),
  ];
  const extra: Element[] = [];
  if (b.spinnerets && b.abdomen !== "segmented") {
    const last = body.abd[body.abd.length - 1]!;
    const [, ry] = radiiAt(last, 0.95);
    const els: Element[] = [];
    for (const side of [-1, 1] as const) {
      const a = onPlate(last, 0.97, -ry * 0.3, side * 0.012 * body.pl.L);
      const z = add3(
        a,
        add3(
          scale3(last.dir, body.pl.L * 0.045),
          scale3(last.up, -body.pl.L * 0.01),
        ),
      );
      els.push(
        path(P.polyline([project(cam, a), project(cam, z)]), {
          key: `spinneret${side === 1 ? "Far" : ""}`,
          color: toner(toned(c.abdomen, 0.1), far(side) ? -0.3 : 0.1),
          width: body.pl.R * 0.12,
          cap: "round",
        }),
      );
    }
    extra.push(group({ key: "spinnerets" }, els));
  }
  const fuzzEls = b.hairs
    ? [
        group({ key: "abdomen" }, [
          fuzz(
            cam,
            body.ch.st.slice(
              body.abd[0]!.from,
              body.abd[body.abd.length - 1]!.to + 1,
            ),
            toned(c.hair, 0.02),
            body.pl.R * 0.14,
            "hair",
          ),
        ]),
      ]
    : [];
  return {
    els: [
      ...back,
      ...headBack,
      ...fuzzEls,
      ...chainEls,
      ...eyeEls,
      ...extra,
      ...headFore,
      ...fore,
    ],
    slots,
    height: heightOf(body),
  };
}

export function drawArachnid(
  b: ArachnidBuild,
  rootKey = "arachnid",
): Element[] {
  return drawPosed(b, drawnOf(b), rootKey);
}

/**
 * A drawing at rest posed at the build's counts, in its root group,
 * moved up by as much as the body stands higher than it was drawn.
 */
function drawPosed(
  b: ArachnidBuild,
  d: Drawn,
  rootKey = "arachnid",
): Element[] {
  const out = d.slots.posed(d.els, countsOf(b));
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  const rise = heightOf(bodyOf(b)) - d.height;
  let up: Vec = [0, 0];
  if (rise !== 0) {
    const cam = cameraOf(b.view);
    const [x0, y0] = project(cam, [0, 0, 0]);
    const [x1, y1] = project(cam, [0, 0, rise]);
    up = [flip * q * (x1 - x0), y1 - y0];
  }
  const x = (b.turn === undefined ? 0 : turnedX(b.turn, 0)) + up[0];
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(x === 0 && up[1] === 0 ? {} : { at: [x, up[1]] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

/** A leg in the build's colors: a red knee, pale bands at the ends of its tibia and metatarsus. */
function ringed(b: ArachnidBuild, l: Limb): Limb {
  const r = b.colors.rings;
  return r === undefined
    ? l
    : { ...l, bands: [undefined, undefined, undefined, r, r, undefined] };
}

function turnedX(turn: NonNullable<ArachnidBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

export function arachnidAnchors(b: ArachnidBuild): Record<string, Vec> {
  const { cam, body, eyes, front } = solve(b);
  const p = body.pro;
  const [, ry] = radiiAt(p, 0.5);
  const last = body.ch.plates[body.ch.plates.length - 1]!;
  const abd = body.abd[Math.floor(body.abd.length / 2)]!;
  const [, ay] = radiiAt(abd, 0.5);
  // The near eye that faces the camera most, as drawn.
  const v = toViewer(cam);
  const eye = eyes.reduce((best, e) =>
    dot3(e.out, v) - e.center[1] * 0.01 >
    dot3(best.out, v) - best.center[1] * 0.01
      ? e
      : best,
  );
  const cheli = front.chelicerae.find((x) => x.side === -1)!;
  const leg = body.legs.find((l) => l.key === "leg1")!;
  const palp = front.palps.find((l) => l.side === -1)!;
  const hand = front.hands.find((h) => h.side === -1);
  const out: Record<string, Vec> = {
    carapace: project(cam, onPlate(p, 0.55, ry)),
    eye: project(cam, add3(eye.center, scale3(eye.axes[0], 0.5))),
    fangs: project(cam, cheli.fang),
    palp: project(cam, hand?.moving[2] ?? palp.joints[palp.joints.length - 1]!),
    abdomen: project(cam, onPlate(abd, 0.5, ay)),
    tail: project(cam, onPlate(last, 1)),
    foot: project(cam, leg.joints[leg.joints.length - 1]!),
  };
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(out).map(([k, v2]) => {
      const fx = flip * v2[0] * q;
      return [
        k,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v2[1]] as Vec,
      ];
    }),
  );
}

function reach(b: ArachnidBuild): Vec[] {
  const { cam, body, front } = solve(b);
  const pts: Vec[] = [];
  const add = (p: V3, r: number): void => {
    const c = project(cam, p);
    pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
  };
  for (const x of body.ch.st) {
    add(x.p, Math.max(x.rx, x.ry));
  }
  for (const l of [...body.legs, ...front.palps]) {
    for (const [i, p] of l.joints.entries()) {
      add(p, (l.radii[i] ?? 0) + (b.hairs ? body.pl.R * 0.16 : 0));
    }
  }
  for (const h of front.hands) {
    for (const p of [...h.fixed, ...h.moving, h.center]) {
      add(p, body.pl.R * 0.2);
    }
  }
  for (const ch of front.chelicerae) {
    add(ch.fang, body.pl.R * 0.05);
  }
  return pts;
}

/** The layout box: calm, alert and threatening, mid-stride both ways, so a mood or a step never moves it. */
export function arachnidBounds(
  b: ArachnidBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  for (const feeling of Object.values(ARACHNID_MOOD_TABLE)) {
    for (const stride of [0, 0.25, 0.75]) {
      pts.push(...reach({ ...b, feeling, stride }));
    }
  }
  const pad = 0.03;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    length: z.number().positive().max(3).default(1),
    girth: z.number().positive().max(3).default(1),
    cephalothorax: z.number().positive().max(3).default(1),
    abdomen: z.number().positive().max(3).default(1),
    legs: z.number().positive().max(3).default(1),
    leg1: z.number().positive().max(3).default(1),
    leg2: z.number().positive().max(3).default(1),
    leg3: z.number().positive().max(3).default(1),
    leg4: z.number().positive().max(3).default(1),
    thick: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    chelicerae: z.number().positive().max(3).default(1),
    palps: z.number().positive().max(3).default(1),
    tail: z.number().positive().max(3).default(1),
    marks: z.number().positive().max(3).default(1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  eyes: z.enum(ARACHNID_EYES).default("rows"),
  palps: z.enum(PALPS).default("short"),
  abdomen: z.enum(ARACHNID_ABDOMENS).default("oval"),
  tail: z.boolean().default(false),
  spinnerets: z.boolean().default(false),
  hairs: z.boolean().default(false),
  markings: z.enum(ARACHNID_MARKINGS).default("none"),
  proportions,
  color: z.string().default("#4a3a2c"),
  carapace: z.string().optional(),
  abdomenColor: z.string().optional(),
  legs: z.string().optional(),
  knees: z.string().optional(),
  rings: z.string().optional(),
  accent: z.string().optional(),
  chelicerae: z.string().optional(),
  pedipalps: z.string().optional(),
  eye: z.string().optional(),
  hair: z.string().optional(),
  border: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  raise: z.number().optional(),
  rear: z.number().optional(),
  fangs: z.number().optional(),
  sting: z.number().optional(),
  open: z.number().optional(),
  gait: z.enum(ARACHNID_GAITS).default("tetrapod"),
  stride: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function arachnidFeeling(p: Props): ArachnidFeeling {
  const m = ARACHNID_MOOD_TABLE[p.mood];
  if (m === undefined || !ARACHNID_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, ARACHNID_MOODS)}; an Arachnid's moods are ${ARACHNID_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    raise: clamp(p.raise ?? m.raise),
    rear: clamp(p.rear ?? m.rear),
    fangs: clamp(p.fangs ?? m.fangs),
    sting: clamp(p.sting ?? m.sting),
    open: clamp(p.open ?? m.open),
  };
}

function buildOf(p: Props): ArachnidBuild {
  if (p.tail && p.abdomen !== "segmented") {
    throw new RenderError(
      `a scorpion's tail grows from a segmented abdomen: give "abdomen": "segmented" with "tail": true, or leave "tail" out`,
      "tail",
    );
  }
  if (p.sting !== undefined && !p.tail) {
    throw new RenderError(
      `"sting" raises a scorpion's tail, and this arachnid has none: give "tail": true, or leave "sting" out`,
      "sting",
    );
  }
  if (p.open !== undefined && p.palps !== "pincers") {
    throw new RenderError(
      `"open" opens a scorpion's pincers, and this arachnid's pedipalps are short: give "palps": "pincers", or leave "open" out`,
      "open",
    );
  }
  if (p.spinnerets && p.abdomen === "segmented") {
    throw new RenderError(
      `spinnerets are a spider's, at the end of an unsegmented abdomen: leave "spinnerets" out, or give "abdomen": "oval" or "round"`,
      "spinnerets",
    );
  }
  const body = named(p.color, {});
  const legs = p.legs === undefined ? toned(body, -0.04) : named(p.legs, {});
  return {
    eyes: p.eyes,
    palps: p.palps,
    abdomen: p.abdomen,
    tail: p.tail,
    spinnerets: p.spinnerets,
    hairs: p.hairs,
    markings: p.markings,
    q: p.proportions,
    colors: {
      carapace: p.carapace === undefined ? body : named(p.carapace, {}),
      abdomen: p.abdomenColor === undefined ? body : named(p.abdomenColor, {}),
      legs,
      knees: p.knees === undefined ? undefined : named(p.knees, {}),
      rings: p.rings === undefined ? undefined : named(p.rings, {}),
      accent: p.accent === undefined ? "#efe8d8" : named(p.accent, {}),
      chelicerae:
        p.chelicerae === undefined
          ? toned(body, -0.06)
          : named(p.chelicerae, {}),
      pedipalps: p.pedipalps === undefined ? legs : named(p.pedipalps, {}),
      eye: p.eye === undefined ? "#121010" : named(p.eye, {}),
      hair: p.hair === undefined ? toned(body, 0.14) : named(p.hair, {}),
      border: p.border === undefined ? undefined : named(p.border, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: arachnidFeeling(p),
    stride: p.stride,
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): ArachnidBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p);
  }
  const b = buildOf({ ...p, facing });
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(arachnidBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(arachnidBounds(b)) },
  };
}

/** The drawings a render keeps apart from the stride, by their elements. */
const KEPT = new WeakMap<readonly Element[], Drawn>();

/**
 * The body's plates kept at points of the rear (`Waves`), apart from it
 * and the counts. Rearing pitches the whole body, which no map in the
 * plane draws exactly, so each frame carries each plate's segments from
 * the nearest point wherever they land within a thousandth of the
 * length, and draws the rest anew.
 */
function chainWaves(rb: ArachnidBuild): Waves {
  return {
    waves: [{ per: 8 }],
    props: ["rear"],
    from: [rb.feeling.rear],
    body: ([rear]) => {
      const nb = { ...rb, feeling: { ...rb.feeling, rear: rear! } };
      const { cam, body } = solve(nb);
      const tone = toneBy(cam, onPlate(body.pro, 0.9), 0.45 * body.pl.L);
      return {
        c: cam,
        st: body.ch.st,
        styles: chainStyles(body.ch, piecesOf(nb, body), skinOf(nb), tone),
      };
    },
    tone: tonerOf(),
    outline: rb.outline,
    tol: 0,
    fit: planOf(rb).L / 1000,
    at: new Map(),
    els: [],
    spent: 0,
  };
}

/**
 * An arachnid's render. A walk moves only its legs, so it is drawn at
 * rest, kept apart from the stride, and posed at it.
 */
function renderArachnid(p: Props, ctx: RenderContext): Element[] {
  const b = buildIn(p, ctx);
  const plates = keptPart(
    "plates",
    { ...p, stride: 0, raise: undefined, fangs: undefined, rear: undefined },
    ctx,
    (q, c) => keepWaves(chainWaves(buildIn(q, c))),
  );
  const waves = wavesOf(plates);
  const kept = keptPart(
    "arachnid",
    { ...p, stride: 0, raise: undefined, fangs: undefined },
    ctx,
    (q, c) => {
      const d = drawnOf(buildIn(q, c), waves);
      KEPT.set(d.els, d);
      return d.els;
    },
  );
  return drawPosed(b, KEPT.get(kept) ?? drawnOf(b, waves));
}

export const Arachnid = component({
  describe:
    "A spider or scorpion. Built from its parts, its body jointed plates: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. view: side (the default) or above. eyes: cluster (a tarantula's), rows (an orb weaver's), jumping (two great eyes ahead) or scorpion; palps: short or pincers; abdomen: oval, round or segmented (a scorpion's), with tail: true for its tail and sting; spinnerets, hairs: true. markings: none, cross (a garden spider's), spots, chevrons or hourglass (a widow's, under the abdomen, with red spots on top), in accent. proportions scales length, girth, cephalothorax, abdomen, legs, leg1 to leg4 (each pair's length), thick (the legs), eye, chelicerae, palps, tail and marks from 1. color, carapace, abdomenColor, legs, knees, rings (pale bands at the joints), chelicerae, pedipalps, eye, hair, border (the carapace's margin). mood: calm, alert (raised), threat (reared, first legs or pincers up, fangs out, sting forward); or drive raise, rear, fangs, sting and open (a scorpion's pincers) from 0 to 1, each winning over the mood. stride counts strides of the walk, four legs stepping at a time: animate a param from 0 to 3 for three. facing: right or left. Anchors: carapace, eye, fangs, palp, abdomen, tail, foot. Keyed parts: cephalothorax, pedicel, abdomen, pattern, eyes, chelicera, fang, pedipalp, pincer, leg1 to leg4 (each with Far), femur, patella, tibia, metatarsus, tarsus, spinnerets, tail, sting.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: renderArachnid,
  anchors: (p: Props, ctx) => arachnidAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => arachnidBounds(buildOf(p)),
});
