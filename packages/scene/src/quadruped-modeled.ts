/**
 * Quadruped's modeled body (quadruped.ts, `modeled: true`): the same
 * skeleton, poses, moods and gaits as its plain one, drawn as a heavier
 * animal needs: the trunk and neck one smooth outline that rises at
 * the withers and the croup, legs that taper from shoulder and haunch
 * to the foot, and a long head whose jaw opens.
 *
 * Each feature is a choice or a number of the build, named for what it
 * is and never for an animal: how a muzzle ends (a snout's disc, a
 * square grazing lip, a split lip, a broad swollen muzzle with the eyes
 * set high), horns by shape, humps, a fleece, feet by their toes. What
 * a species is made of is its data (rigs/specs/).
 *
 * The head's frame has the skull's middle at the origin, the face along
 * +x and the crown up, in shares of the head's size, as the round
 * head's has, so a build's proportions mean the same on both.
 */

import type { Tones } from "./anatomy.ts";
import {
  add,
  apart,
  inkOn,
  isDark,
  litBand,
  painted,
  scaled,
  stepOn,
  toned,
  tonesOf,
} from "./anatomy.ts";
import type { Element } from "./draw.ts";
import {
  circle,
  curve,
  ellipse,
  group,
  mix,
  path,
  polygon,
  turn,
} from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import type { TrunkFrame } from "./quadruped-coat.ts";
import {
  bent,
  bodyMarks,
  crestMane,
  faceMarks,
  limbMarks,
  markedAllOver,
  neckMarks,
  ruffMane,
  uprightMane,
} from "./quadruped-coat.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { capsule, dense, tube, woolly } from "./limb.ts";
import type { Antlers } from "./quadruped-antlers.ts";
import { drawAntlers } from "./quadruped-antlers.ts";
import { drawSpade } from "./quadruped-dig.ts";
import { hooks } from "./quadruped-hang.ts";
import { spineColors, spineGroup } from "./quadruped-spines.ts";
import type { StomachFrame } from "./quadruped-stomachs.ts";
import { stomachsOf } from "./quadruped-stomachs.ts";
import { twoBone } from "./skeleton.ts";
import * as libm from "./libm.ts";

const DARK = "#231a16";
const MOUTH = "#6d2f33";
const TONGUE = "#d9737f";
const SCLERA = "#fbfaf7";
const HORN = "#b9a98a";
const NOSE = "#2a201c";
const IVORY = "#efe6cf";
const HOOF = "#3b302a";

/** How the end of a modeled muzzle is shaped. */
export const MUZZLE_ENDS = [
  "soft",
  "disc",
  "square",
  "split",
  "broad",
  "pad",
] as const;
/**
 * The teeth that show in a pad muzzle's open mouth: the long canines of
 * a hunter, the front pair of a gnawer, which has no canines, or upper
 * canines so long they hang past the chin with the mouth shut.
 */
export const TEETH = ["canines", "incisors", "sabers", "none"] as const;
/**
 * A pupil: round, a level bar, as a goat's or a sheep's, or an upright
 * slit, as a cat's or a fox's.
 */
export const PUPILS = ["round", "bar", "slit"] as const;

/**
 * Where the forelegs go as the front comes down: folded under it to
 * kneel; out ahead along the ground, where a body too deep for its legs
 * would hide them; or splayed, to bring down a head its neck cannot.
 */
export const FORELEGS = ["folded", "ahead", "splayed"] as const;

/**
 * How a pale underside meets the coat: as a band of one depth from the
 * forelegs to the hind, or tapered, deepest under the middle and narrowing
 * to nothing as it goes in behind the legs.
 */
export const UNDERSIDES = ["band", "tapered"] as const;

/** What a modeled build adds to a plain one, resolved. */
export interface Modeled {
  readonly muzzleEnd: (typeof MUZZLE_ENDS)[number];
  /** The nose line: 0 straight, toward 1 convex, toward -1 dished. */
  readonly profile: number;
  /** Rises of the back at the shoulders and the hips, as shares of its depth. */
  readonly withers: number;
  readonly croup: number;
  /** How a pale underside meets the coat; a band unless given. */
  readonly underside?: "tapered";
  /** How far the haunch stands out over the thigh, from 1. */
  readonly haunch?: number;
  /** How far the back dips between them, and the belly hangs. */
  readonly sway: number;
  readonly belly: number;
  /** The neck's bow: up toward 1, down toward -1, as a camel's. */
  readonly arch: number;
  /** Humps of fat on the back, and how high they stand. */
  readonly humps: number;
  readonly hump: number;
  /** A coat of wool, in this color. */
  readonly fleece: string | null;
  /** The face's and ears' own color. */
  readonly face: string | null;
  /** The ears', a ring round the eyes' and the whole legs' own colors. */
  readonly ears?: string;
  /** The ears' ends, and whether long hairs stand on them, as a lynx's. */
  readonly earTips?: string;
  readonly earTufts?: boolean;
  /** Long fur hanging from the cheek to a point, as a lynx's. */
  readonly cheekRuff?: string;
  readonly eyePatch?: string;
  /** A dark stripe from before the eye back over the cheek. */
  readonly eyeStripe?: string;
  readonly legs?: string;
  /** A band over the shoulders, joining the forelegs. */
  readonly yoke?: string;
  /** Long hair hanging from the flanks and the belly. */
  readonly shag?: string;
  /** How full its cheek pouches are, 0 to 1. */
  readonly cheeks?: number;
  /** The tusks' length beside a trunk, as a factor. */
  readonly tusk?: number;
  readonly beard: boolean;
  readonly lashes: boolean;
  /** Folds in thick skin, at the neck, shoulder and haunch. */
  readonly folds: boolean;
  /** The horns' length, and the eyes' size, as factors. */
  readonly horn: number;
  readonly eyeSize: number;
  readonly iris: string | null;
  readonly pupil: (typeof PUPILS)[number];
  /** The toes of a foot that stands on several. */
  readonly toes: number;
  /** 1 a leg slim below the knee, 0 a column. */
  readonly taper: number;
  /** Degrees the neck rises above level, and the face tips below it. */
  readonly rise: number;
  readonly tilt: number;
  /** Short legs tucked under it, its far ones drawn as one part. */
  readonly low: boolean;
  /** The color of a pad nose; null for near black. */
  readonly nose: string | null;
  /** The teeth a pad muzzle shows as its mouth opens. */
  readonly teeth: (typeof TEETH)[number];
  /** Degrees a furred tail is carried above hanging. */
  readonly carriage: number;
  /** How far the jaw is open, in degrees. */
  readonly open: number;
  /** How the forelegs come down; folded, or for paws ahead, unless given. */
  readonly forelegs?: (typeof FORELEGS)[number];
  /** Its right flank laid open on its four stomachs, and how far feed has gone. */
  readonly stomachs?: { readonly digest: number };
  /** A deer's antlers as they are at this time of its year. */
  readonly antlers?: Antlers;
  /** A coat of spines, the color of their tips, and how far it's curled. */
  readonly spines?: { readonly tip: string; readonly curl: number };
  /** How far through its strokes a digger is, counted. */
  readonly dig?: number;
  /** The hind feet's length, as a factor: a snowshoe hare's. */
  readonly hindFoot?: number;
  /** Its hind feet webbed. */
  readonly webbed?: boolean;
  /** A gnawer's incisors, in their own color. */
  readonly tooth?: string;
}

/** What of a Quadruped's build the modeled body reads. */
export interface ModeledBuild {
  readonly modeled: Modeled;
  readonly ears: string;
  readonly horns: string;
  readonly feet: string;
  readonly mane: string;
  /** A trunk in place of the muzzle, and tusks: beside it, or in the jaw. */
  readonly trunk?: boolean;
  readonly tusks?: boolean;
  readonly tears?: boolean;
  readonly tail?: string;
  readonly tailTip?: string;
  readonly whiskers: boolean;
  readonly udder: boolean;
  readonly neckWidth: number;
  readonly neck: number;
  readonly headSize: number;
  readonly snout: number;
  readonly jaw: number;
  readonly muzzle: number;
  readonly ear: number;
  readonly limbs: number;
  readonly girth: number;
  readonly coat: string;
  readonly belly: string | null;
  readonly accent: string;
  readonly skin: string;
  readonly socks?: string;
  readonly muzzleColor: string | null;
  readonly outline?: string;
  readonly eyes: number;
  readonly content?: number;
  readonly feeling: { readonly pant: number };
  readonly lick: number;
  readonly markings: string;
}

/** The skeleton it is drawn on, solved by quadruped.ts. */
export interface ModeledRig {
  readonly ground: number;
  readonly shoulder: Vec;
  readonly hip: Vec;
  readonly head: Vec;
  readonly look: number;
  readonly u: number;
  readonly al: number;
  readonly earsBack: number;
  readonly twitch: number;
  readonly tail: readonly Vec[];
  readonly tailRoot: Vec;
  /** The trunk's middle, half length, half depth and tilt. */
  readonly trunk: {
    readonly mid: Vec;
    readonly rx: number;
    readonly ry: number;
    readonly tilt: number;
    /**
     * How far the back bends, in radians from its middle to each end:
     * above 0 arched, below 0 hollowed; straight unless given.
     */
    readonly bend?: number;
  };
  /** A fore and a hind leg's length from its root to the foot, standing. */
  readonly fore: number;
  readonly hind: number;
  /** Under way in a fast gait, its feet swinging clear of the ground. */
  readonly airborne?: boolean;
  /** How far the fore and hind legs are folded under, lying or sitting. */
  readonly foldFore: number;
  readonly foldHind: number;
  /** Each foot, and where it stands when it is not stepping. */
  readonly paws: Readonly<Record<string, { at: Vec; home: Vec }>>;
}

// ----- The trunk and neck ---------------------------------------------------

/** A point of the trunk, in shares of its half length and half depth. */
function onTrunk(r: ModeledRig, x: number, y: number): Vec {
  return trunkPoint(r.trunk, x, y);
}

/** The same, of the trunk alone: bent, its middle line is an arc. */
export function trunkPoint(
  trunk: ModeledRig["trunk"],
  x: number,
  y: number,
): Vec {
  const { mid, rx, ry, tilt, bend = 0 } = trunk;
  if (bend === 0) {
    return add(mid, turn([x * rx, y * ry], tilt));
  }
  const a = bend * x;
  const [s, c] = [libm.sin(a), libm.cos(a)];
  return add(
    mid,
    turn(
      [(rx * s) / bend + y * ry * s, (-rx * (1 - c)) / bend + y * ry * c],
      tilt,
    ),
  );
}

/** How the trunk tilts at a share of its half length, in degrees. */
export function trunkTilt(trunk: ModeledRig["trunk"], x: number): number {
  const { tilt, bend = 0 } = trunk;
  return bend === 0 ? tilt : tilt - (bend * x * 180) / Math.PI;
}

/** The top of the back, from the tail to the shoulders, in trunk shares. */
function backLine(m: Modeled): Vec[] {
  return [
    [-0.97, 0.46],
    [-0.86, 0.82 + 0.6 * m.croup],
    [-0.58, 1 + m.croup],
    [-0.1, 0.98 - m.sway],
    [0.34, 1 + 0.55 * m.withers - 0.4 * m.sway],
    [0.64, 1 + m.withers],
    [0.9, 0.7 + 0.7 * m.withers],
  ];
}

function trunkPoints(b: ModeledBuild, r: ModeledRig): Vec[] {
  const m = b.modeled;
  const g = m.belly;
  const shares: Vec[] = [
    ...backLine(m),
    [1.03, 0.12],
    [0.95, -0.5],
    [0.66, -0.86],
    [0.14, -0.97 - g],
    [-0.36, -0.92 - 0.8 * g],
    [-0.72, -0.72 - 0.3 * g],
    [-0.97, -0.16],
  ];
  return shares.map(([x, y]) => onTrunk(r, x, y));
}

/** The neck's middle line, from inside the chest to the back of the skull. */
function neckLine(b: ModeledBuild, r: ModeledRig): Vec[] {
  const m = b.modeled;
  const h = headFrame(b, r);
  const base = onTrunk(
    r,
    0.6,
    0.02 + 0.3 * Math.min(0, m.arch) + 0.3 * Math.max(0, m.arch - 0.2),
  );
  const end = headPoint(h, [-0.1, -0.02]);
  const dx = end[0] - base[0];
  const dy = end[1] - base[1];
  const d = Math.hypot(dx, dy) || 1;
  const bow = 0.42 * m.arch * d;
  const mid: Vec = [
    (base[0] + end[0]) / 2 - (dy / d) * bow,
    (base[1] + end[1]) / 2 + (dx / d) * bow,
  ];
  return bent(base, mid, end);
}

/** The neck's width at its base, its middle and the throat. */
function neckWidths(b: ModeledBuild, r: ModeledRig): number[] {
  const k = b.headSize;
  const base = Math.min(0.78 * b.neckWidth, 1.7 * r.trunk.ry);
  const throat =
    k * Math.min(0.54, 0.46 * Math.sqrt(b.neckWidth) * (0.7 + 0.3 * b.jaw));
  // Narrow at its root, inside the chest, so no corner of it shows.
  return [0.55 * base, base, lerp(base, throat, 0.55), throat, 0.6 * throat];
}

// ----- The head -------------------------------------------------------------

interface HeadFrame {
  readonly at: Vec;
  readonly look: number;
  readonly k: number;
}

/** How far the whole head tips back as the jaw gapes wide. */
function raised(m: Modeled): number {
  return 0.7 * Math.max(0, m.open - 30);
}

function headFrame(b: ModeledBuild, r: ModeledRig): HeadFrame {
  return { at: r.head, look: r.look + raised(b.modeled), k: b.headSize };
}

function headPoint(h: HeadFrame, v: Vec): Vec {
  return add(h.at, turn(scaled(v, h.k), h.look));
}

/** The face's measures, in the head's frame. */
interface Face {
  /** The muzzle's end along the face, its middle's height and half depth. */
  readonly F: number;
  readonly c: number;
  readonly m: number;
  /** The jaw's depth below the eye. */
  readonly J: number;
  readonly high: boolean;
}

function faceOf(b: ModeledBuild): Face {
  const high = b.modeled.muzzleEnd === "broad";
  return {
    // Under a trunk the face is short, and "snout" is the trunk's.
    F: b.trunk === true ? 0.36 : 0.14 + 0.5 * b.snout,
    c: high ? -0.04 : -0.07,
    m: 0.14 * b.muzzle,
    J: b.jaw,
    high,
  };
}

/** The nose line's height at `x` along the face. */
function noseAt(b: ModeledBuild, f: Face, x: number): number {
  const t = clamp((x - 0.14) / (f.F - 0.14));
  const brow = f.high ? 0.2 : 0.25;
  const dip = f.high ? -0.05 * libm.sin(Math.PI * t) : 0;
  return (
    lerp(brow, f.c + f.m, t) +
    0.11 * b.modeled.profile * libm.sin(Math.PI * t) +
    dip
  );
}

/** The line the lips meet along, at `x`. */
function lipAt(f: Face, x: number): number {
  return lerp(-0.13, f.c - 0.34 * f.m, clamp(x / f.F));
}

/** The skull and upper jaw, the mouth's line its lower edge. */
function skullPoints(b: ModeledBuild, f: Face): Vec[] {
  const { F, c, m, J } = f;
  if (b.trunk === true) {
    // A high domed skull, its brow running down into the trunk.
    return [
      [-0.31, -0.02],
      [-0.29, 0.2],
      [-0.13, 0.35],
      [0.07, 0.35],
      [0.22, 0.22],
      [0.33, 0.06],
      [0.4, -0.12],
      [0.3, -0.22],
      [0.12, -0.2],
      [-0.14, -0.2 - 0.08 * J],
    ];
  }
  const end = b.modeled.muzzleEnd;
  const top = (x: number): Vec => [x, noseAt(b, f, x)];
  const tip: Vec[] =
    end === "disc"
      ? [
          [F, c + m],
          [F + 0.03, c + 0.3 * m],
          [F + 0.02, c - 0.5 * m],
        ]
      : end === "square"
        ? [
            [F - 0.03, c + m],
            [F + 0.06, c + 0.62 * m],
            [F + 0.1, c - 0.3 * m],
            [F + 0.08, c - 0.86 * m],
            [F - 0.02, c - 0.92 * m],
          ]
        : end === "split"
          ? [
              [F - 0.05, c + 0.96 * m],
              [F + 0.05, c + 0.45 * m],
              [F + 0.1, c - 0.25 * m],
              [F + 0.05, c - 0.72 * m],
              [F - 0.03, c - 0.56 * m],
            ]
          : end === "broad"
            ? [
                [F - 0.1, c + 1.04 * m],
                [F + 0.02, c + 0.82 * m],
                [F + 0.1, c + 0.1 * m],
                [F + 0.07, c - 0.62 * m],
                [F - 0.04, c - 0.74 * m],
              ]
            : end === "pad"
              ? [
                  [F - 0.05, c + 0.98 * m],
                  [F + 0.04, c + 0.86 * m],
                  [F + 0.065, c + 0.4 * m],
                  [F + 0.05, c - 0.2 * m],
                  [F + 0.005, c - 0.56 * m],
                ]
              : [
                  [F - 0.03, c + 0.94 * m],
                  [F + 0.05, c + 0.42 * m],
                  [F + 0.06, c - 0.1 * m],
                  [F + 0.02, c - 0.42 * m],
                ];
  return [
    [-0.29, 0.02],
    [-0.23, 0.2],
    [-0.06, 0.3],
    [0.1, f.high ? 0.23 : 0.275],
    top(0.14 + 0.28 * (F - 0.14)),
    top(0.14 + 0.62 * (F - 0.14)),
    ...tip,
    [0.6 * F, lipAt(f, 0.6 * F) - (f.high ? 0.02 : 0)],
    [0.28 * F, lipAt(f, 0.28 * F)],
    [0.02, -0.17 - 0.04 * J],
    [-0.16, -0.12 - 0.08 * J],
  ];
}

/** Where the jaw hinges, in the head's frame. */
const HINGE: Vec = [-0.06, -0.08];

/** The lower jaw, shut, its upper edge the mouth's line. */
function jawPoints(b: ModeledBuild, f: Face): Vec[] {
  const { F, c, m, J } = f;
  if (b.trunk === true) {
    // Short and pointed, hanging behind the trunk.
    return [
      [-0.16, -0.06],
      [0.1, -0.12],
      [0.24, -0.2],
      [0.31, -0.34],
      [0.24, -0.4],
      [0.1, -0.34],
      [-0.04, -0.25 - 0.06 * J],
      [-0.18, -0.14],
    ];
  }
  const end = b.modeled.muzzleEnd;
  // The lower lip stops short of the upper one; a camel's hangs.
  const L = end === "disc" ? F - 0.1 : end === "split" ? F + 0.02 : F - 0.01;
  const hang = end === "split" ? 0.2 * m : 0;
  return [
    [-0.16, -0.02],
    [0.24 * F, lipAt(f, 0.24 * F) + 0.03],
    [0.7 * F, lipAt(f, 0.7 * F) + 0.03],
    [L - 0.04, lipAt(f, L) + 0.02],
    [L + 0.01, c - 0.62 * m - hang],
    [L - 0.05, c - (f.high ? 1.16 : 1.02) * m - hang],
    [0.62 * F, lerp(-0.2 * J, c - m, 0.66)],
    [0.28 * F, -0.21 - 0.07 * J],
    [0.0, -0.19 - 0.1 * J],
    [-0.2, -0.1 - 0.06 * J],
  ];
}

interface Tone {
  readonly fur: string;
  readonly near: string;
  readonly far: string;
}

function eyePlace(f: Face): Vec {
  return f.high ? [0.1, 0.23] : [0.13, 0.1];
}

/** The eye: its lids, what shows between them, and the brow's line. */
function drawEye(
  b: ModeledBuild,
  r: ModeledRig,
  h: HeadFrame,
  f: Face,
  fur: string,
): Element[] {
  const m = b.modeled;
  const s = h.k * m.eyeSize;
  const at = headPoint(h, eyePlace(f));
  const soft = (b.content ?? 0) * (1 - r.u);
  const open = clamp(b.eyes) * (1 - 0.75 * soft);
  const beaming = soft > 0.7 && b.eyes > 0.3;
  const ink = inkOn(fur);
  const out: Element[] = [];
  if (f.high) {
    // The eye's own mound, standing out of the skull.
    out.push(
      ellipse(0.12 * s, 0.1 * s, {
        key: "eyeMound",
        at,
        rotate: h.look,
        fill: mix(fur, b.muzzleColor ?? toned(fur, -0.05), 0.75),
        stroke: null,
      }),
    );
  }
  const place = { at, rotate: h.look };
  const parts: Element[] = [];
  if (beaming) {
    parts.push(
      curve(
        [
          [-0.07 * s, -0.012 * s],
          [0, 0.03 * s],
          [0.07 * s, -0.012 * s],
        ],
        { key: "lid", color: ink, width: 0.026 * s },
      ),
    );
  } else {
    const white = clamp((r.u - 0.35) * 2.2);
    const tall = Math.max(0.1, open);
    if (white > 0.02) {
      parts.push(
        ellipse(0.082 * s, 0.064 * s * tall, {
          key: "white",
          fill: SCLERA,
          stroke: null,
          opacity: white,
        }),
      );
    }
    const away = -0.02 * white * s;
    if (m.iris !== null) {
      parts.push(
        ellipse(0.062 * s, 0.056 * s * tall, {
          key: "iris",
          at: [away, 0],
          fill: m.iris,
          stroke: null,
        }),
      );
    }
    const bar = m.pupil === "bar";
    const slit = m.pupil === "slit";
    parts.push(
      ellipse(
        // A slit opens round as the animal is alert or afraid.
        (bar
          ? 0.042
          : slit
            ? lerp(0.014, 0.034, Math.max(r.al, r.u))
            : m.iris === null
              ? 0.054
              : 0.034) * s,
        (bar ? 0.017 : slit ? 0.05 : m.iris === null ? 0.054 : 0.034) *
          s *
          tall,
        {
          key: "ball",
          at: [away, 0],
          // A bar stays level however the head is held.
          rotate: bar ? -h.look : 0,
          fill: DARK,
          stroke: null,
        },
      ),
    );
    if (open > 0.4) {
      parts.push(
        circle(0.014 * s, {
          key: "glint",
          at: [away + 0.02 * s, 0.022 * s * open],
          fill: SCLERA,
          stroke: null,
        }),
      );
    }
    // The upper lid follows the eye's top; fear lifts it, alert a little.
    const lift = (0.056 * tall + 0.012 + 0.014 * r.u) * s;
    parts.push(
      curve(
        [
          [-0.084 * s, 0.002 * s],
          [-0.04 * s, lift],
          [0.03 * s, lift],
          [0.082 * s, -0.006 * s],
        ],
        { key: "lid", color: apart(ink, DARK), width: 0.02 * s },
      ),
    );
    if (m.lashes) {
      parts.push(
        group(
          { key: "lashes" },
          [0, 0.035, 0.07].map((x, i) =>
            curve(
              [
                [x * s, lift * (1 - i * 0.28)],
                [(x + 0.04) * s, lift * (1.15 - i * 0.28)],
                [(x + 0.085) * s, lift * (1.05 - i * 0.28)],
              ],
              { key: `lash${i}`, color: ink, width: 0.012 * s },
            ),
          ),
        ),
      );
    }
  }
  out.push(group({ key: "eye", ...place }, parts));
  return out;
}

/** Whether horns stand where ears would, which then point out under them. */
function underHorns(b: ModeledBuild): boolean {
  return ["spiral", "scimitar", "short", "curved", "antlers"].includes(b.horns);
}

/** An ear's root in the figure's frame, and the way it points from upright. */
function earPlace(
  b: ModeledBuild,
  r: ModeledRig,
  h: HeadFrame,
  f: Face,
  far: boolean,
): { at: Vec; angle: number } {
  const root: Vec = f.high
    ? far
      ? [-0.02, 0.27]
      : [-0.14, 0.24]
    : far
      ? [-0.03, 0.26]
      : b.horns === "spiral"
        ? [-0.12, 0.1]
        : [-0.15, 0.2];
  // Upright ears lean back a little; hanging ones fall before the cheek.
  const under = underHorns(b);
  const angle =
    b.ears === "floppy"
      ? -(168 - (far ? 14 : 0)) + 12 * r.al - 0.2 * r.earsBack + 0.4 * h.look
      : b.ears === "long"
        ? // Tall ears lean back over the neck, the far one ahead of it.
          (far ? 2 : 16) + 0.7 * r.earsBack + 0.6 * h.look
        : (far ? -4 : 14) +
          (under ? (b.horns === "short" ? 58 : 44) : 0) +
          (under ? 0.4 : 0.8) * r.earsBack +
          (b.ears === "round" ? 4 : 0) +
          h.look;
  return { at: headPoint(h, root), angle };
}

/** The end of an upright ear in its own color, with the hairs that stand on it. */
function earTip(b: ModeledBuild, e: number, far: boolean): Element[] {
  const { earTips, earTufts } = b.modeled;
  if (earTips === undefined || !["long", "pointy"].includes(b.ears)) {
    return [];
  }
  const tone = tonesOf(earTips);
  const fill = far ? tone.shade : tone.base;
  const end: Vec[] =
    b.ears === "long"
      ? [
          [-0.17, 1.36],
          [-0.14, 1.62],
          [-0.02, 1.83],
          [0.1, 1.6],
          [0.14, 1.34],
          [-0.02, 1.4],
        ]
      : [
          [-0.14, 0.66],
          [-0.07, 0.88],
          [0.02, 0.96],
          [0.12, 0.68],
          [0, 0.72],
        ];
  const at = (x: number, y: number): Vec => [x * e, y * e];
  return [
    path(
      P.smooth(
        end.map(([x, y]) => at(x, y)),
        true,
      ),
      { key: "earTip", fill, stroke: null },
    ),
    ...(earTufts === true
      ? [
          path(
            P.smooth(
              [
                at(-0.11, 0.8),
                at(-0.09, 1.2),
                at(-0.13, 1.62),
                at(0.03, 1.28),
                at(0.07, 0.82),
              ],
              true,
            ),
            { key: "earTuft", fill, stroke: null },
          ),
        ]
      : []),
  ];
}

/** An ear of a modeled head, from its root: a leaf, hanging or a small round one. */
function drawEar(
  b: ModeledBuild,
  r: ModeledRig,
  h: HeadFrame,
  f: Face,
  key: "ear" | "earFar",
  fur: string,
): Element {
  const far = key === "earFar";
  const filled = painted(b.outline);
  const e = 0.34 * h.k * b.ear * (far ? 0.92 : 1);
  const hangs = b.ears === "floppy";
  const round = b.ears === "round";
  if (b.ears === "fan") {
    return fanEar(b, r, h, key, fur);
  }
  const shape: Vec[] =
    b.ears === "long"
      ? [
          [-0.12, 0],
          [-0.21, 0.5],
          [-0.2, 1.2],
          [-0.02, 1.82],
          [0.16, 1.25],
          [0.2, 0.55],
          [0.12, 0],
        ]
      : b.modeled.muzzleEnd === "pad" && !round && !hangs
        ? // A hunter's: an upright triangle, broad at the base.
          [
            [-0.26, 0],
            [-0.24, 0.34],
            [-0.06, 0.9],
            [0.02, 0.95],
            [0.18, 0.5],
            [0.25, 0],
          ]
        : round
          ? [
              [-0.14, 0],
              [-0.36, 0.42],
              [-0.28, 0.86],
              [0.04, 1],
              [0.32, 0.78],
              [0.34, 0.36],
              [0.13, 0],
            ]
          : [
              [-0.15, 0],
              [-0.27, 0.36],
              [-0.17, 0.76],
              [0.02, 1.02],
              [0.2, 0.72],
              [0.27, 0.34],
              [0.14, 0],
            ];
  const pts = shape.map(([x, y]): Vec => [x * e, y * e]);
  const { at, angle } = earPlace(b, r, h, f, far);
  const tone = tonesOf(fur);
  return group({ key, at, rotate: angle }, [
    path(P.smooth(pts, true), {
      key: "outer",
      ...filled(
        far || hangs
          ? tone.shade
          : round && b.modeled.muzzleEnd === "pad"
            ? mix(tone.base, tone.shade, 0.55)
            : round
              ? tone.shade
              : tone.base,
      ),
    }),
    ...(far || hangs
      ? []
      : [
          path(
            P.smooth(
              pts.map(([x, y]): Vec => [
                0.56 * x + 0.02 * e,
                0.16 * e + 0.68 * y,
              ]),
              true,
            ),
            {
              key: "inner",
              fill: mix(b.skin, tone.shade, 0.3),
              stroke: null,
            },
          ),
        ]),
    ...earTip(b, e, far),
  ]);
}

/**
 * A great flap of an ear over the neck and shoulder, as an elephant's:
 * its front edge behind the eye, its top folded over, coming to a point
 * below; pressed back when afraid, held out wider when alert. Of the far
 * one, what shows past the brow when it is held out.
 */
function fanEar(
  b: ModeledBuild,
  r: ModeledRig,
  h: HeadFrame,
  key: "ear" | "earFar",
  fur: string,
): Element {
  const far = key === "earFar";
  const filled = painted(b.outline);
  const e = h.k * b.ear;
  const tone = tonesOf(fur);
  const wide = 1 + 0.16 * r.al - 0.14 * r.u;
  const shape: Vec[] = [
    [0.06, 0.04],
    [-0.1, 0.17],
    [-0.4, 0.2],
    [-0.72, 0.04],
    [-0.86, -0.28],
    [-0.76, -0.62],
    [-0.52, -0.94],
    [-0.36, -1.12],
    [-0.22, -0.98],
    [-0.12, -0.62],
    [0.04, -0.26],
  ];
  const at = headPoint(h, far ? [0.14, 0.2] : [-0.06, 0.16]);
  // It hangs, however far the face is tipped.
  const rotate = 0.3 * h.look - 0.14 * r.earsBack;
  // What reaches the ground lies along it.
  const lain = (v: Vec): Vec => {
    const p = add(at, turn(v, rotate));
    const under = Math.max(0, r.ground + 0.02 - p[1]);
    return under === 0
      ? v
      : turn([p[0] - 0.4 * under - at[0], p[1] + under - at[1]], -rotate);
  };
  const pts = shape.map(([x, y]): Vec => [x * e * wide, y * e]);
  if (far) {
    return group({ key, at, rotate: -12 - rotate }, [
      path(
        P.smooth(
          pts.map(([x, y]): Vec => [-0.5 * r.al * x, 0.8 * y]),
          true,
        ),
        { key: "outer", ...filled(tone.shade) },
      ),
    ]);
  }
  return group({ key, at, rotate }, [
    path(P.smooth(pts.map(lain), true), {
      key: "outer",
      ...filled(tone.shade),
    }),
    path(
      P.smooth(
        pts.map((v): Vec => {
          const [x, y] = lain(v);
          return [0.86 * x - 0.03 * e, 0.87 * y - 0.02 * e];
        }),
        true,
      ),
      { key: "inner", fill: mix(tone.shade, tone.base, 0.55), stroke: null },
    ),
    // The fold along its top, and veins running down it.
    curve(
      [
        [-0.08 * e * wide, 0.08 * e],
        [-0.4 * e * wide, 0.1 * e],
        [-0.68 * e * wide, -0.04 * e],
      ],
      { key: "fold", color: tone.lit, width: 0.035 * e },
    ),
  ]);
}

/** A trunk's middle line from the brow to its tip. */
function trunkLine(b: ModeledBuild, r: ModeledRig, h: HeadFrame): Vec[] {
  const k = h.k;
  const from = headPoint(h, [0.14, 0.04]);
  const root = headPoint(h, [0.3, -0.12]);
  // At 1 its tip hangs a little above the ground.
  const drop = Math.max(0.2 * k, (h.at[1] - r.ground) * 0.9 * b.snout - 0.08);
  const fall = Math.max(0.1, drop - (h.at[1] - root[1]));
  const swing = 58 * r.al - 24 * r.u + 6 * r.twitch;
  const floor = r.ground + 0.07 * k;
  const hang = (
    [
      [0.1, 0.22],
      [0.12, 0.5],
      [0.08, 0.78],
      [0.16, 0.98],
    ] as const
  ).map(([x, y], i): Vec => {
    // Alert, it curls up at the end as it reaches forward.
    const v = add(root, turn([x * k, -y * fall], swing * (0.7 + 0.2 * i)));
    const under = Math.max(0, floor - v[1]);
    return [v[0] + 1.2 * under, v[1] + under];
  });
  return alongCurve([from, root, ...hang]);
}

/** Points along a smooth curve through a few. */
function alongCurve(pts: readonly Vec[]): Vec[] {
  return [...dense(pts, 6).slice(0, (pts.length - 1) * 6), pts.at(-1)!];
}

/** A trunk over the face, and the tusks that stand beside its root. */
function trunkOver(
  b: ModeledBuild,
  r: ModeledRig,
  h: HeadFrame,
  fur: string,
): { behind: Element[]; over: Element[] } {
  const filled = painted(b.outline);
  const k = h.k;
  const tone = tonesOf(fur);
  const line = trunkLine(b, r, h);
  const widths = [0.36, 0.33, 0.25, 0.19, 0.15, 0.115].map((w) => w * k);
  const at = (t: number): number => {
    const x = t * (widths.length - 1);
    const i = Math.min(Math.floor(x), widths.length - 2);
    return lerp(widths[i]!, widths[i + 1]!, x - i);
  };
  const long = b.modeled.tusk ?? 1;
  const tusk = (key: string, dx: number, color: string): Element => {
    const hp = (v: Vec): Vec => headPoint(h, v);
    const base: Vec = [0.2 + dx, -0.2];
    if (long > 1) {
      // Down and out, then round and up, its tip turned back in.
      const line = P.smooth(
        (
          [
            [0, 0],
            [0.1, -0.34],
            [0.38, -0.56],
            [0.7, -0.42],
            [0.8, -0.08],
            [0.66, 0.18],
          ] as const
        ).map(([x, y]) => hp([base[0] + long * x, base[1] + long * y])),
      );
      return path(
        P.smooth(
          ribbon(
            Array.from({ length: 20 }, (_, i) => P.pointAt(line, i / 19)!),
            [0.13 * k, 0.125 * k, 0.1 * k, 0.014 * k],
          ),
          true,
        ),
        { key, ...filled(color) },
      );
    }
    return path(
      P.smooth(
        ribbon(
          bent(
            hp(base),
            hp([base[0] + 0.22, base[1] - 0.36]),
            hp([base[0] + 0.5, base[1] - 0.22]),
            12,
          ),
          [0.1 * k, 0.092 * k, 0.07 * k, 0.012 * k],
        ),
        true,
      ),
      { key, ...filled(color) },
    );
  };
  const creases: P.Path[number][] = [];
  const n = line.length - 1;
  for (let i = 9; i < n; i += 2) {
    const a = line[i - 1]!;
    const z = line[i + 1]!;
    const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    const w = 0.4 * at(i / n);
    const nx = -(z[1] - a[1]) / d;
    const ny = (z[0] - a[0]) / d;
    const c = line[i]!;
    creases.push(
      ...P.smooth([
        [c[0] + nx * w, c[1] + ny * w],
        [c[0] + (0.02 * k * (z[0] - a[0])) / d, c[1] - 0.02 * k],
        [c[0] - nx * 0.3 * w, c[1] - ny * 0.3 * w],
      ]),
    );
  }
  return {
    behind:
      b.tusks === true ? [tusk("tuskFar", 0.12, tonesOf(IVORY).shade)] : [],
    over: [
      path(tube(line, widths), { key: "trunk", ...filled(fur) }),
      path(creases, {
        key: "trunkCreases",
        color: mix(tone.base, tone.shade, 0.85),
        width: 0.018 * k,
        cap: "round",
      }),
      ...(b.tusks === true
        ? [group({ key: "tusks" }, [tusk("tusk", 0, IVORY)])]
        : []),
    ],
  };
}

/** Rings across a horn, following its line and width. */
function rings(
  line: readonly Vec[],
  width: (t: number) => number,
  count: number,
  color: string,
  key: string,
): Element {
  const d: P.Path[number][] = [];
  for (let i = 1; i <= count; i++) {
    const t = (i / (count + 1)) * 0.86;
    const j = Math.max(1, Math.round(t * (line.length - 1)));
    const a = line[j - 1]!;
    const c = line[j]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const w = 0.4 * width(t);
    const n: Vec = [(-(c[1] - a[1]) / l) * w, ((c[0] - a[0]) / l) * w];
    d.push(...P.polyline([add(c, n), add(c, scaled(n, -1))]));
  }
  return path(d, {
    key,
    color,
    width: 0.15 * width(0.3),
    cap: "butt",
  });
}

/**
 * The horns a build may take on either head, `hp` taking a point of the
 * head's frame to the figure's: "spiral", a ram's, back from the crown,
 * down and round beside the cheek; "scimitar", a goat's, up and swept
 * back; "nasal" and "nasals", one or two in a line on the nose, a
 * rhinoceros's, the front one the longer; "short", a cow's, out from the
 * poll and up, dark at the tip; "curved", wound once round beside the
 * ear; "ossicones", a giraffe's two blunt columns of the coat's own
 * skin, `skin`, each tufted in `tuft`.
 */
export function drawHorns(
  kind: string,
  hp: (v: Vec) => Vec,
  k: number,
  length: number,
  nose: (t: number) => Vec,
  outline: string | undefined,
  skin = HORN,
  tuft = DARK,
): { behind: Element[]; over: Element[] } {
  const filled = painted(outline);
  const horn = tonesOf(HORN);
  const one = (
    key: string,
    line: Vec[],
    widths: number[],
    color: string,
    ringed: number,
  ): Element => {
    const at = (t: number): number => {
      const x = clamp(t) * (widths.length - 1);
      const i = Math.min(Math.floor(x), widths.length - 2);
      return lerp(widths[i]!, widths[i + 1]!, x - i);
    };
    return group({ key }, [
      path(P.smooth(ribbon(line, widths), true), {
        key: "sheath",
        ...filled(color),
      }),
      ...(ringed > 0
        ? [rings(line, at, ringed, toned(color, -0.09, 0.005), "rings")]
        : []),
    ]);
  };
  if (kind === "spiral") {
    const coil = (c: Vec, size: number): Vec[] =>
      Array.from({ length: 41 }, (_, i) => {
        const t = i / 40;
        const a = ((62 + 400 * t) * Math.PI) / 180;
        const rad = size * length * lerp(0.35, 0.2, smoothstep(t));
        return hp([
          c[0] + rad * libm.cos(a) - 0.04 * t,
          c[1] + rad * libm.sin(a) - 0.06 * t,
        ]);
      });
    return {
      behind: [
        one(
          "hornFar",
          coil([-0.06, 0.1], 0.92),
          [0.17 * k, 0.15 * k, 0.1 * k, 0.02 * k],
          horn.shade,
          0,
        ),
      ],
      over: [
        one(
          "horn",
          coil([-0.2, 0.04], 1),
          [0.2 * k, 0.18 * k, 0.12 * k, 0.02 * k],
          horn.base,
          15,
        ),
      ],
    };
  }
  if (kind === "scimitar") {
    const sweep = (base: Vec, l: number): Vec[] =>
      bent(
        hp(base),
        hp([base[0] - 0.08 * l, base[1] + 0.56 * l]),
        hp([base[0] - 0.72 * l, base[1] + 0.62 * l]),
        20,
      );
    const widths = [0.15 * k, 0.13 * k, 0.085 * k, 0.015 * k];
    const dark = tonesOf(mix(HORN, "#4a3f34", 0.55));
    return {
      behind: [
        one("hornFar", sweep([0.06, 0.24], length), widths, dark.shade, 0),
      ],
      over: [one("horn", sweep([-0.02, 0.24], length), widths, dark.base, 9)],
    };
  }
  if (kind === "short") {
    const pale = tonesOf(mix(HORN, IVORY, 0.6));
    const up = (key: string, base: Vec, color: string, l: number): Element => {
      const line = bent(
        hp(base),
        hp([base[0] - 0.12 * l, base[1] + 0.2 * l]),
        hp([base[0] + 0.1 * l, base[1] + 0.38 * l]),
        14,
      );
      const widths = [0.11 * k, 0.1 * k, 0.07 * k, 0.014 * k];
      return group({ key }, [
        path(P.smooth(ribbon(line, widths), true), {
          key: "sheath",
          ...filled(color),
        }),
        path(
          P.smooth(
            ribbon(line.slice(9), [0.064 * k, 0.045 * k, 0.014 * k]),
            true,
          ),
          { key: "point", fill: mix(color, DARK, 0.62), stroke: null },
        ),
      ]);
    };
    return {
      behind: [up("hornFar", [0.06, 0.25], pale.shade, 0.95 * length)],
      over: [up("horn", [-0.07, 0.25], pale.base, length)],
    };
  }
  if (kind === "curved") {
    const wound = (c: Vec, size: number): Vec[] =>
      Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        const a = ((100 + 330 * t) * Math.PI) / 180;
        const rad = 0.24 * size * length * (1 - 0.55 * t);
        return hp([c[0] + rad * libm.cos(a), c[1] + rad * libm.sin(a)]);
      });
    const widths = [0.14 * k, 0.11 * k, 0.03 * k];
    return {
      behind: [one("hornFar", wound([0, 0.08], 0.9), widths, horn.shade, 0)],
      over: [one("horn", wound([-0.12, 0.06], 1), widths, horn.base, 7)],
    };
  }
  if (kind === "ossicones") {
    const column = (key: string, base: Vec, lean: number, far: boolean) => {
      const l = 0.3 * length;
      const top: Vec = [base[0] + lean * l, base[1] + l];
      const own = tonesOf(skin);
      const tip = tonesOf(tuft);
      return group({ key }, [
        path(
          P.smooth(ribbon([hp(base), hp(top)], [0.095 * k, 0.075 * k]), true),
          { key: "column", ...filled(far ? own.shade : own.base) },
        ),
        ellipse(0.055 * k, 0.05 * k, {
          key: "tuft",
          at: hp(top),
          ...filled(far ? tip.shade : tip.base),
        }),
      ]);
    };
    return {
      behind: [column("hornFar", [0.05, 0.24], -0.1, true)],
      over: [column("horn", [-0.05, 0.25], -0.28, false)],
    };
  }
  // On the nose: the front one over the nostrils, curving back.
  const stand = (t: number, l: number, w: number, key: string): Element => {
    const base = nose(t);
    const line = bent(
      hp([base[0], base[1] - 0.07]),
      hp([base[0] + 0.02 * l, base[1] + 0.52 * l]),
      hp([base[0] - 0.34 * l, base[1] + 0.96 * l]),
      14,
    );
    return one(
      key,
      line,
      [w * k, 0.66 * w * k, 0.4 * w * k, 0.02 * k],
      key === "hornRear" ? horn.shade : horn.base,
      0,
    );
  };
  return {
    behind: [],
    over: [
      ...(kind === "nasals"
        ? [stand(0.46, 0.26 * length, 0.2, "hornRear")]
        : []),
      stand(
        0.86,
        0.54 * length,
        0.25,
        kind === "nasals" ? "hornFront" : "hornNose",
      ),
    ],
  };
}

/** Where horns sit on a modeled head's nose, `t` of the way down it. */
function noseOf(b: ModeledBuild): (t: number) => Vec {
  const f = faceOf(b);
  return (t) => {
    const x = lerp(0.14, f.F, t);
    return [x, noseAt(b, f, x)];
  };
}

/** The muzzle's end: its own color, its nostrils, its disc or its cleft. */
function muzzleMarks(
  b: ModeledBuild,
  h: HeadFrame,
  f: Face,
  fur: string,
  skull: P.Path,
  twitch: number,
): Element[] {
  const { F, c, m } = f;
  const end = b.modeled.muzzleEnd;
  const hp = (v: Vec): Vec => headPoint(h, v);
  const k = h.k;
  const own = b.muzzleColor ?? fur;
  const out: Element[] = [];
  const start = end === "disc" ? F - 0.06 : F - (end === "broad" ? 0.3 : 0.22);
  if (end === "pad") {
    // The lips and cheeks in the muzzle's color, under the nose's line.
    const back = 0.3 * F;
    const up = (x: number, v: number): Vec =>
      hp([x, lerp(lipAt(f, x), noseAt(b, f, x), v)]);
    const nose = add([F, c], [0, 0.012 * twitch]);
    // The pad sits at the top of the muzzle's end, however deep that is.
    const pad = (x: number, y: number): Vec => [
      nose[0] + x,
      nose[1] + 1.04 * m - (1.04 - y) * Math.min(m, 0.155),
    ];
    out.push(
      ...(b.muzzleColor === null
        ? []
        : [
            group({ key: "snout", clip: skull }, [
              path(
                P.smooth(
                  [
                    hp([-0.2, -0.16]),
                    up(back, 0.12),
                    up(lerp(back, F, 0.4), 0.5),
                    up(F - 0.04, 0.72),
                    hp([F + 0.2, c + 0.4 * m]),
                    hp([F + 0.2, -0.5]),
                    hp([0, -0.5]),
                  ],
                  true,
                ),
                { key: "muzzle", fill: own, stroke: null },
              ),
            ]),
          ]),
      ...(b.muzzleColor === null
        ? [
            group({ key: "snout", clip: skull }, [
              ellipse(0.2 * k, 0.13 * k, {
                key: "muzzle",
                at: hp([F - 0.06, c - 0.1 * m]),
                rotate: h.look,
                fill: tonesOf(fur).lit,
                stroke: null,
              }),
            ]),
          ]
        : []),
      // The bare pad of the nose, its nostril, and the line from it that
      // parts the lip.
      path(
        P.smooth(
          [
            hp(pad(-0.055, 1.04)),
            hp(pad(0.035, 1.02)),
            hp(pad(0.088, 0.66)),
            hp(pad(0.07, 0.24)),
            hp(pad(0.01, 0.3)),
            hp(pad(-0.035, 0.68)),
          ],
          true,
        ),
        {
          key: "nose",
          ...painted(b.outline)(
            apart(b.modeled.nose ?? tonesOf(NOSE).base, own),
          ),
        },
      ),
      curve(
        [
          hp(pad(0.052, 0.26)),
          hp(pad(0.044, -0.12)),
          hp([F + 0.0, lipAt(f, F)]),
        ],
        {
          key: "philtrum",
          color: apart(mix(own, DARK, 0.72), own),
          width: 0.014 * k,
        },
      ),
    );
    return out;
  }
  out.push(
    group({ key: "snout", clip: skull }, [
      path(
        P.smooth(
          [
            hp([start, c + 2 * m]),
            hp([start + (end === "broad" ? -0.06 : 0.07), c]),
            hp([start, c - 2 * m]),
            hp([F + 0.4, c - 2 * m]),
            hp([F + 0.4, c + 2 * m]),
          ],
          true,
        ),
        { key: "muzzle", fill: own, stroke: null },
      ),
    ]),
  );
  const ink = apart(mix(own, DARK, 0.72), own);
  const slit = (key: string, at: Vec, rx: number, ry: number, a: number) =>
    ellipse(rx * k, ry * k, {
      key,
      at: hp([at[0], at[1] + 0.008 * twitch]),
      rotate: h.look + a,
      fill: ink,
      stroke: null,
    });
  if (end === "disc") {
    // The disc of cartilage at the snout's end, seen a little from its
    // side, its two nostrils open to the front.
    const disc = tonesOf(b.muzzleColor ?? mix(fur, "#d98a86", 0.5));
    const at = hp([F + 0.025, c + 0.12 * m + 0.01 * twitch]);
    out.push(
      group({ key: "disc", at, rotate: h.look - 7 }, [
        ellipse(0.062 * k, 1.08 * m * k, {
          key: "rim",
          fill: disc.shade,
          stroke: null,
        }),
        ellipse(0.05 * k, 0.98 * m * k, {
          key: "face",
          at: [0.018 * k, 0],
          fill: disc.base,
          stroke: null,
        }),
        ellipse(0.012 * k, 0.26 * m * k, {
          key: "nostril",
          at: [0.004 * k, 0.16 * m * k],
          fill: mix(disc.base, DARK, 0.7),
          stroke: null,
        }),
        ellipse(0.01 * k, 0.24 * m * k, {
          key: "nostrilFar",
          at: [0.042 * k, 0.16 * m * k],
          fill: mix(disc.base, DARK, 0.7),
          stroke: null,
        }),
      ]),
    );
  } else if (end === "broad") {
    // Nostrils on top of the muzzle, each on its own rise, and the
    // bristles' pits along the lip.
    const rise = tonesOf(own);
    out.push(
      ellipse(0.075 * k, 0.05 * k, {
        key: "nostrilRise",
        at: hp([F - 0.06, c + 0.98 * m]),
        rotate: h.look - 8,
        fill: rise.base,
        stroke: null,
      }),
      slit("nose", [F - 0.045, c + 1.02 * m], 0.036, 0.018, -14),
      ...[0, 1, 2, 3, 4].map((i) =>
        circle(0.009 * k, {
          key: `pit${i}`,
          at: hp([
            F - 0.02 - 0.06 * (i % 3),
            c - 0.12 * m - 0.22 * m * (i >> 1),
          ]),
          fill: mix(own, DARK, 0.45),
          stroke: null,
        }),
      ),
    );
  } else if (end === "square") {
    out.push(slit("nose", [F + 0.015, c + 0.34 * m], 0.04, 0.022, 35));
  } else if (end === "split") {
    out.push(
      slit("nose", [F + 0.012, c + 0.42 * m], 0.05, 0.013, 32),
      // The cleft of the upper lip, from the nostril down to its edge.
      curve(
        [
          hp([F + 0.07, c + 0.2 * m]),
          hp([F + 0.062, c - 0.2 * m]),
          hp([F + 0.03, c - 0.62 * m]),
        ],
        { key: "cleft", color: ink, width: 0.016 * k },
      ),
    );
  } else {
    out.push(
      slit("nose", [F + 0.018, c + 0.3 * m], 0.032, 0.015, 40),
      curve(
        [
          hp([F + 0.035, c + 0.12 * m]),
          hp([F + 0.045, c - 0.14 * m]),
          hp([F + 0.03, c - 0.4 * m]),
        ],
        { key: "philtrum", color: ink, width: 0.012 * k },
      ),
    );
  }
  return out;
}

/** The whole head, what lies behind the skull first. */
function drawHead(
  b: ModeledBuild,
  r: ModeledRig,
  c: Tone,
): { behind: Element[]; face: Element[]; over: Element[]; ear: Element } {
  const m = b.modeled;
  const h = headFrame(b, r);
  const f = faceOf(b);
  const k = h.k;
  const filled = painted(b.outline);
  const hp = (v: Vec): Vec => headPoint(h, v);
  const fur = m.face === null ? c.fur : tonesOf(m.face).base;
  const horned =
    b.horns === "none"
      ? { behind: [], over: [] }
      : b.horns === "antlers"
        ? m.antlers === undefined
          ? { behind: [], over: [] }
          : drawAntlers(hp, k, m.horn, r.ground, m.antlers, fur, b.outline)
        : drawHorns(
            b.horns,
            hp,
            k,
            m.horn,
            noseOf(b),
            b.outline,
            fur,
            b.accent,
          );
  const proboscis =
    b.trunk === true
      ? trunkOver(b, r, h, fur)
      : { behind: [] as Element[], over: [] as Element[] };
  const behind: Element[] = [
    ...horned.behind,
    drawEar(b, r, h, f, "earFar", b.modeled.ears ?? fur),
  ];
  const face: Element[] = [...proboscis.behind];
  let sabers: Element | undefined;
  const pad = m.muzzleEnd === "pad" && b.trunk !== true;
  // The lower jaw, turned down about its hinge, and what the open mouth
  // shows between it and the skull.
  const hinge = hp(HINGE);
  const drop = -m.open;
  const jaw = jawPoints(b, f);
  if (m.open > 2) {
    // Held between the jaws by the cheeks, its front edge drawn back.
    const inLower = (v: Vec): Vec =>
      add(
        hinge,
        turn(scaled([v[0] - HINGE[0], v[1] - HINGE[1]], k), h.look + drop),
      );
    const wide = clamp((m.open - 30) / 50);
    const far = lerp(0.94, 0.72, wide) * f.F;
    const upper = [0.2, 0.5, 0.8, 1].map((t) =>
      hp([t * far, lipAt(f, t * far) + 0.05]),
    );
    const lower = [1, 0.8, 0.5, 0.2].map((t) =>
      inLower([t * 0.9 * far, lipAt(f, t * 0.9 * far) - 0.02]),
    );
    const corner = hp([0.2 * f.F, lipAt(f, 0.2 * f.F)]);
    const front = bent(
      upper[3]!,
      lerpVec(lerpVec(upper[3]!, lower[0]!, 0.5), corner, lerp(0.5, 0.3, wide)),
      lower[0]!,
      8,
    );
    face.push(
      polygon([hp([-0.02, -0.04]), ...upper, ...front, ...lower], {
        key: "mouthOpen",
        fill: mix(MOUTH, "#c98083", 0.8 * wide),
        stroke: null,
        join: "round",
      }),
    );
  }
  const inJaw: Element[] = [];
  const own = (v: Vec): Vec => scaled([v[0] - HINGE[0], v[1] - HINGE[1]], k);
  if (m.open > 2) {
    const lolls = b.feeling.pant > 0.05 && m.open < 40;
    inJaw.push(
      path(
        P.smooth(
          ribbon(
            [
              own([0.1, lipAt(f, 0.1)]),
              own([0.5 * f.F, lipAt(f, 0.5 * f.F) + 0.05]),
              own([0.86 * f.F, lipAt(f, 0.86 * f.F) + 0.03]),
              own([
                (lolls ? 1.08 : 0.84) * f.F,
                lipAt(f, f.F) + (lolls ? -0.08 : 0.02),
              ]),
            ],
            [0.06 * k, 0.13 * k, 0.12 * k, 0.03 * k],
          ),
          true,
        ),
        { key: "tongue", fill: TONGUE, stroke: null },
      ),
    );
  }
  const jawTusks = b.tusks === true && b.trunk !== true;
  if (pad && m.teeth === "incisors" && m.open > 6) {
    inJaw.push(
      polygon(
        [
          own([0.86 * f.F, lipAt(f, 0.86 * f.F) - 0.02]),
          own([0.94 * f.F, lipAt(f, 0.94 * f.F) - 0.02]),
          own([0.95 * f.F, lipAt(f, 0.95 * f.F) + 0.12]),
          own([0.9 * f.F, lipAt(f, 0.9 * f.F) + 0.11]),
        ],
        {
          key: "incisorLow",
          fill: m.tooth ?? IVORY,
          stroke: null,
          join: "round",
        },
      ),
    );
  }
  if (pad && m.teeth === "canines" && m.open > 6) {
    // The lower canine, behind the upper as the jaws close.
    inJaw.push(
      polygon(
        [
          own([0.8 * f.F, lipAt(f, 0.8 * f.F) - 0.01]),
          own([0.9 * f.F, lipAt(f, 0.9 * f.F) - 0.01]),
          own([0.87 * f.F, lipAt(f, 0.87 * f.F) + 0.1]),
        ],
        { key: "fangLow", fill: IVORY, stroke: null, join: "round" },
      ),
    );
  }
  if (jawTusks && m.open > 2) {
    // Tusks of the lower jaw: the great curved canine at its corner,
    // and an incisor lying forward before it.
    const base: Vec = [0.8 * f.F, lipAt(f, 0.8 * f.F) - 0.03];
    inJaw.push(
      group({ key: "tusks" }, [
        path(
          P.smooth(
            ribbon(
              bent(
                own([0.95 * f.F, lipAt(f, f.F) - 0.02]),
                own([1.04 * f.F, lipAt(f, f.F) + 0.05]),
                own([1.14 * f.F, lipAt(f, f.F) + 0.07]),
                6,
              ),
              [0.05 * k, 0.042 * k, 0.015 * k],
            ),
            true,
          ),
          { key: "incisor", ...filled(tonesOf(IVORY).shade) },
        ),
        path(
          P.smooth(
            ribbon(
              bent(
                own(base),
                own([base[0] + 0.07, base[1] + 0.2]),
                own([base[0] - 0.03, base[1] + 0.31]),
                8,
              ),
              [0.085 * k, 0.07 * k, 0.015 * k],
            ),
            true,
          ),
          { key: "canine", ...filled(IVORY) },
        ),
      ]),
    );
  }
  if (b.modeled.beard) {
    const root: Vec = [0.66 * f.F, f.c - 0.9 * f.m];
    // It hangs straight down however the jaw is held.
    const hang = (v: Vec): Vec =>
      add(own(root), turn(scaled(v, k), -(h.look + drop)));
    inJaw.unshift(
      path(
        P.smooth(
          [
            hang([-0.1, 0.06]),
            hang([0.09, 0.08]),
            hang([0.07, -0.14]),
            hang([0.0, -0.34]),
            hang([-0.07, -0.16]),
          ],
          true,
        ),
        { key: "beard", ...filled(tonesOf(b.accent).base) },
      ),
    );
  }
  inJaw.push(
    path(P.smooth(jaw.map(own), true), {
      key: "jaw",
      ...filled(
        pad && b.muzzleColor !== null ? tonesOf(b.muzzleColor).base : fur,
      ),
    }),
  );
  face.push(
    group({ key: "lowerJaw", at: hinge, rotate: h.look + drop }, inJaw),
  );
  const skull = P.smooth(skullPoints(b, f).map(hp), true);
  if (pad && m.teeth === "incisors" && m.open > 6) {
    // Long and square-ended, at the very front.
    face.push(
      group({ key: "incisors" }, [
        polygon(
          [
            hp([0.9 * f.F, lipAt(f, 0.9 * f.F) + 0.04]),
            hp([0.99 * f.F, lipAt(f, 0.99 * f.F) + 0.04]),
            hp([0.97 * f.F, lipAt(f, 0.97 * f.F) - 0.15]),
            hp([0.91 * f.F, lipAt(f, 0.91 * f.F) - 0.16]),
          ],
          {
            key: "incisor",
            fill: m.tooth ?? IVORY,
            stroke: null,
            join: "round",
          },
        ),
      ]),
    );
  }
  // Sabers hang past the jaw, shut or open.
  if (pad && m.teeth === "sabers") {
    const saber = (key: string, x: number, color: string): Element =>
      path(
        P.smooth(
          ribbon(
            bent(
              hp([x, lipAt(f, x) + 0.05]),
              hp([x + 0.035, lipAt(f, x) - 0.22]),
              hp([x - 0.06, lipAt(f, x) - 0.52]),
              10,
            ),
            [0.115 * k, 0.1 * k, 0.07 * k, 0.012 * k],
          ),
          true,
        ),
        { key, ...filled(color) },
      );
    sabers = group({ key: "sabers" }, [
      saber("saberFar", 0.95 * f.F, tonesOf(IVORY).shade),
      saber("saber", 0.85 * f.F, IVORY),
    ]);
  }
  if (pad && m.teeth === "canines" && m.open > 6) {
    face.push(
      group({ key: "fangs" }, [
        polygon(
          [
            hp([0.86 * f.F, lipAt(f, 0.86 * f.F) + 0.04]),
            hp([0.98 * f.F, lipAt(f, 0.98 * f.F) + 0.04]),
            hp([0.93 * f.F, lipAt(f, 0.93 * f.F) - 0.12]),
          ],
          { key: "fang", fill: IVORY, stroke: null, join: "round" },
        ),
      ]),
    );
  }
  if (jawTusks && m.open > 2) {
    // The shorter upper canines, down from the skull's edge.
    face.push(
      path(
        P.smooth(
          ribbon(
            bent(
              hp([0.9 * f.F, lipAt(f, 0.9 * f.F) + 0.05]),
              hp([0.92 * f.F, lipAt(f, 0.9 * f.F) - 0.05]),
              hp([0.87 * f.F, lipAt(f, 0.9 * f.F) - 0.1]),
              6,
            ),
            [0.07 * k, 0.055 * k, 0.012 * k],
          ),
          true,
        ),
        { key: "tuskUpper", ...filled(tonesOf(IVORY).shade) },
      ),
    );
  }
  // A horn on the nose stands out of the skin, its root under it.
  const nasal = b.horns === "nasal" || b.horns === "nasals";
  face.push(
    ...(nasal ? horned.over : []),
    path(skull, { key: "head", ...filled(fur) }),
  );
  if (markedAllOver(b)) {
    const marks = faceMarks(b, hp, f.F);
    if (marks.length > 0) {
      face.push(group({ key: "faceMarkings", clip: skull }, marks));
    }
  }
  face.push(
    ...(b.trunk === true
      ? proboscis.over
      : muzzleMarks(b, h, f, fur, skull, r.twitch)),
  );
  if (b.tears === true && pad) {
    // From the eye's front corner down beside the muzzle to the mouth.
    const eye = eyePlace(f);
    face.push(
      path(
        P.smooth(
          ribbon(
            [
              hp([eye[0] + 0.05, eye[1] - 0.02]),
              hp([lerp(eye[0], f.F, 0.5), lerp(eye[1], f.c, 0.5) - 0.02]),
              hp([0.66 * f.F, lipAt(f, 0.66 * f.F)]),
            ],
            [0.035 * k, 0.045 * k, 0.025 * k],
          ),
          true,
        ),
        { key: "tears", fill: tonesOf(b.accent).base, stroke: null },
      ),
    );
  } else if (b.tears === true) {
    // A dark band from over the eye down to the muzzle.
    face.push(
      group({ key: "faceStripe", clip: skull }, [
        path(
          P.smooth(
            ribbon(
              [
                hp([-0.02, 0.2]),
                hp([0.13, 0.1]),
                hp([0.5 * f.F, 0.02]),
                hp([0.88 * f.F, f.c + 0.2 * f.m]),
              ],
              [0.04 * k, 0.15 * k, 0.1 * k, 0.07 * k],
            ),
            true,
          ),
          { key: "band", fill: tonesOf(b.accent).base, stroke: null },
        ),
      ]),
    );
  }
  if (m.open <= 2) {
    // The lips' line, its corner turned up at ease.
    const soft = (b.content ?? 0) * (1 - r.u);
    const back = f.high ? 0.28 : pad ? 0.36 : b.trunk === true ? 0.2 : 0.58;
    const tip = b.modeled.muzzleEnd === "disc" ? f.F - 0.08 : f.F - 0.01;
    face.push(
      curve(
        [
          hp([tip, lipAt(f, tip) + 0.002]),
          hp([lerp(back * f.F, tip, 0.5), lipAt(f, 0.8 * f.F) - 0.012]),
          hp([
            back * f.F,
            lipAt(f, back * f.F) + 0.012 + 0.05 * soft - 0.02 * r.u,
          ]),
        ],
        {
          key: "mouth",
          color: isDark(fur) ? inkOn(fur) : mix(fur, DARK, 0.72),
          width: 0.02 * k,
        },
      ),
    );
  }
  if (sabers !== undefined) {
    face.push(sabers);
  }
  const { phase } = cycle(b.lick);
  const flick =
    b.lick > 0 && phase < 0.4 ? libm.sin((Math.PI * phase) / 0.4) : 0;
  if (flick > 0.03 && b.trunk !== true) {
    // The tongue out over the upper lip and back.
    const tip = f.F + 0.02;
    face.push(
      curve(
        [
          hp([tip - 0.06, lipAt(f, f.F)]),
          hp([tip + 0.1 * flick, lipAt(f, f.F) + 0.02 * flick]),
          hp([tip + 0.13 * flick, lipAt(f, f.F) + 0.22 * flick]),
        ],
        { key: "lickTongue", color: TONGUE, width: 0.08 * k },
      ),
    );
  }
  if (b.whiskers) {
    const root = hp([f.F - (pad ? 0.1 : 0.06), f.c - 0.1 * f.m]);
    face.push(
      group(
        { key: "whiskers" },
        [14, -2, -18].map((a, i) =>
          curve(
            [
              root,
              add(
                root,
                turn([(pad ? 0.17 : 0.14) * k, 0], h.look + a + 6 * r.twitch),
              ),
              add(
                root,
                turn([(pad ? 0.34 : 0.26) * k, -0.015 * k], h.look + a),
              ),
            ],
            {
              key: `w${i}`,
              color: isDark(fur)
                ? mix(fur, "#e8e0d4", 0.6)
                : mix(fur, "#7d7672", 0.6),
              width: 0,
              pen: 0.014,
            },
          ),
        ),
      ),
    );
  }
  const full = m.cheeks ?? 0;
  if (full > 0.02) {
    // A pouch along the cheek, from the mouth's corner back to the shoulder.
    face.push(
      ellipse(lerp(0.16, 0.34, full) * k, lerp(0.1, 0.25, full) * k, {
        key: "cheekPouch",
        at: hp([lerp(0.3, 0.08, full), lipAt(f, 0.4 * f.F) - 0.02]),
        rotate: h.look + 14,
        fill: mix(b.muzzleColor ?? fur, fur, 0.25),
        stroke: mix(fur, DARK, 0.25),
        width: 0.012 * k,
      }),
    );
  }
  if (m.eyeStripe !== undefined) {
    const [ex, ey] = eyePlace(f);
    face.push(
      path(
        P.smooth(
          ribbon(
            bent(
              hp([ex + 0.08, ey + 0.02]),
              hp([ex - 0.05, ey - 0.01]),
              hp([ex - 0.3, ey - 0.13]),
              10,
            ),
            [0.08 * k, 0.14 * k, 0.13 * k, 0.03 * k],
          ),
          true,
        ),
        { key: "eyeStripe", fill: tonesOf(m.eyeStripe).base, stroke: null },
      ),
    );
  }
  if (m.eyePatch !== undefined) {
    const eye = eyePlace(f);
    face.push(
      ellipse(0.17 * k, 0.115 * k, {
        key: "eyePatch",
        at: hp([eye[0] - 0.035, eye[1] - 0.035]),
        rotate: h.look + 42,
        fill: tonesOf(m.eyePatch).base,
        stroke: null,
      }),
    );
  }
  face.push(...drawEye(b, r, h, f, b.tears === true && !pad ? b.accent : fur));
  const over: Element[] = [];
  if (b.modeled.fleece !== null) {
    // The wool comes over the crown, between the ears, to the brow.
    const wool = tonesOf(b.modeled.fleece);
    over.push(
      path(
        woolly(
          (
            [
              [-0.34, -0.06],
              [-0.28, 0.2],
              [-0.08, 0.33],
              [0.09, 0.3],
              [0.02, 0.19],
              [-0.12, 0.08],
              [-0.16, -0.14],
            ] as Vec[]
          ).map(hp),
          0.12 * k,
          0.035 * k,
        ),
        { key: "topknot", ...filled(wool.base) },
      ),
    );
  }
  if (m.cheekRuff !== undefined) {
    const t = tonesOf(m.cheekRuff);
    over.push(
      path(
        P.smooth(
          (
            [
              [-0.2, 0.0],
              [-0.36, -0.16],
              [-0.5, -0.38],
              [-0.44, -0.72],
              [-0.42, -0.74],
              [-0.33, -0.56],
              [-0.27, -0.66],
              [-0.25, -0.66],
              [-0.15, -0.46],
              [-0.02, -0.34],
              [-0.02, -0.2],
            ] as Vec[]
          ).map(hp),
          true,
        ),
        { key: "cheekRuff", ...filled(t.base) },
      ),
      path(
        P.smooth(
          (
            [
              [-0.24, -0.1],
              [-0.37, -0.28],
              [-0.42, -0.5],
              [-0.4, -0.6],
              [-0.33, -0.42],
              [-0.27, -0.24],
            ] as Vec[]
          ).map(hp),
          true,
        ),
        { key: "ruffMark", fill: tonesOf(b.accent).base, stroke: null },
      ),
    );
  }
  const ear = drawEar(b, r, h, f, "ear", b.modeled.ears ?? fur);
  over.push(
    ...(nasal || horned.over.length === 0
      ? []
      : b.horns === "antlers"
        ? horned.over
        : [group({ key: "horns" }, horned.over)]),
    ear,
  );
  return { behind, face, over, ear };
}

// ----- Legs -----------------------------------------------------------------

/** The foot at a leg's end, its middle at the origin, its sole 0.065 below. */
function drawFoot(
  b: ModeledBuild,
  key: string,
  at: Vec,
  rotate: number,
  radius: number,
  fur: string,
  hoof: Tones,
  shaded: boolean,
  /** How far it is folded back under the leg, its sole turned away. */
  folded = 0,
  /** How long a paw is, against a forepaw. */
  long = 1,
): Element {
  const filled = painted(b.outline);
  const w = Math.max(0.62, radius / 0.075);
  const horn = shaded ? hoof.shade : hoof.base;
  const out: Element[] = [];
  const toe = (dx: number): Vec[] => [
    [(-0.07 + dx) * w, 0.062],
    [(0.05 + dx) * w, 0.07],
    [(0.115 + dx) * w, -0.065],
    [(-0.075 + dx) * w, -0.065],
  ];
  if (b.feet === "cloven") {
    // Two hooved toes side by side, the far one a little ahead, and the
    // two small ones held off the ground behind.
    out.push(
      ellipse(0.026 * w, 0.034, {
        key: "dewclaw",
        at: [-0.07 * w, 0.105],
        rotate: 20,
        ...filled(horn),
      }),
      polygon(toe(0.05), {
        key: "toeFar",
        ...filled(stepOn(horn, 0.06)),
        join: "round",
      }),
      polygon(toe(-0.012), { key: "toe", ...filled(horn), join: "round" }),
      curve(
        [
          [0.046 * w, 0.062],
          [0.075 * w, 0],
          [0.1 * w, -0.062],
        ],
        { key: "cleft", color: toned(horn, 0.16), width: 0.01 },
      ),
    );
    return group({ key: "cloven", at, rotate }, out);
  }
  if (b.feet === "pads") {
    // Two broad toes on one soft pad, a nail at the front of each.
    const pad = (dx: number): P.Path =>
      P.smooth(
        [
          [(-0.15 + dx) * w, -0.05],
          [(-0.12 + dx) * w, 0.02],
          [(-0.05 + dx) * w, 0.075],
          [(0.05 + dx) * w, 0.075],
          [(0.15 + dx) * w, 0.01],
          [(0.19 + dx) * w, -0.045],
          [(0.12 + dx) * w, -0.066],
          [(-0.1 + dx) * w, -0.066],
        ],
        true,
      );
    out.push(
      path(pad(0.055), { key: "toeFar", ...filled(toned(fur, -0.08, 0.01)) }),
      path(pad(0), { key: "toe", ...filled(fur) }),
      ...[0.055, 0].map((dx, i) =>
        ellipse(0.03 * w, 0.019, {
          key: `nail${i}`,
          at: [(0.158 + dx) * w, -0.026],
          rotate: -32,
          fill: horn,
          stroke: null,
        }),
      ),
    );
    return group({ key: "footPad", at, rotate }, out);
  }
  if (b.feet === "toes" || b.feet === "columns") {
    // A broad foot standing on several toes, each ending in a nail.
    const R = radius;
    if (folded > 0.6) {
      // Folded under, its toes are beneath it, out of sight.
      return group({ key: "toes", at, rotate }, [
        ellipse(R, 0.9 * R, {
          key: "sole",
          at: [-0.1 * R, 0.5 * R],
          ...filled(fur),
        }),
      ]);
    }
    const n = Math.max(2, Math.min(5, b.modeled.toes));
    out.push(
      path(
        P.smooth(
          [
            [-0.7 * R, -0.065],
            [-1.1 * R, -0.063],
            [-1.14 * R, 0.0],
            [-0.98 * R, 0.1],
            [0.96 * R, 0.1],
            [1.36 * R, 0.0],
            [1.42 * R, -0.063],
            [1.1 * R, -0.065],
          ],
          true,
        ),
        { key: "sole", ...filled(fur) },
      ),
      ...Array.from({ length: n }, (_, i) => {
        // Seen from the side, the toes crowd toward the front.
        const t = n === 1 ? 1 : i / (n - 1);
        const x = lerp(-0.3, 1.22, libm.sin((t * Math.PI) / 2)) * R;
        return ellipse(lerp(0.2, 0.13, t) * R + 0.012, 0.036, {
          key: `nail${i}`,
          at: [x, -0.036],
          fill: mix(fur, "#e9e0cf", 0.5),
          stroke: null,
        });
      }),
    );
    return group({ key: "toes", at, rotate }, out);
  }
  if (b.feet === "hooks") {
    // A mitt of fur with no toes to see, but for the claws out of it.
    return group({ key: "foot", at, rotate }, [
      hooks([0, 0], w, shaded),
      path(
        P.smooth(
          [
            [-0.09 * w, -0.03],
            [-0.085 * w, 0.06],
            [0, 0.1],
            [0.09 * w, 0.07],
            [0.115 * w, -0.02],
            [0.06 * w, -0.06],
            [-0.04 * w, -0.065],
          ],
          true,
        ),
        { key: "mitt", ...filled(fur) },
      ),
    ]);
  }
  if (b.feet === "paws" || b.feet === "spades") {
    // Four toes side by side over their pads, the near two parted.
    const cleft = mix(fur, DARK, 0.42);
    const ahead = 0.12 * (long - 1);
    const part = (x: number, key: string): Element =>
      curve(
        [
          [(x + ahead - 0.012) * w, 0.018 / long],
          [(x + ahead + 0.012) * w, -0.014],
          [(x + ahead + 0.008) * w, -0.052],
        ],
        { key, color: cleft, width: 0.012 * Math.sqrt(w) },
      );
    return group({ key: "paw", at, rotate }, [
      ...(long > 1 && b.modeled.webbed === true
        ? [
            // Spread flat, the skin between its toes reaching their ends.
            path(
              P.smooth(
                [
                  [-0.02 * w, 0.01],
                  [(0.16 + ahead) * w, 0.02],
                  [(0.27 + ahead) * w, -0.012],
                  [(0.29 + ahead) * w, -0.034],
                  [(0.2 + ahead) * w, -0.054],
                  [(0.1 + ahead) * w, -0.058],
                ],
                true,
              ),
              { key: "web", ...filled(toned(fur, -0.08)) },
            ),
          ]
        : []),
      path(
        P.smooth(
          [
            [-0.075 * w, -0.05],
            [-0.078 * w, 0.02],
            [-0.04 * w, 0.072],
            [0.045 * w, 0.075],
            [(0.13 + ahead) * w, 0.046 / long],
            [(0.182 + ahead) * w, -0.006],
            [(0.17 + ahead) * w, -0.052],
            [(0.12 + ahead) * w, -0.065],
            [-0.04 * w, -0.065],
          ],
          true,
        ),
        { key: "pad", ...filled(fur) },
      ),
      part(0.075, "toe0"),
      part(0.128, "toe1"),
    ]);
  }
  return group({ key: "hoof", at, rotate }, [
    polygon(toe(0), { key: "toe", ...filled(horn), join: "round" }),
  ]);
}

/** A point held at least `rad` above the ground. */
function above(r: ModeledRig, v: Vec, rad: number): Vec {
  return [v[0], Math.max(v[1], r.ground + rad)];
}

/** The degrees from +x of the way from `a` to `c`. */
function angleTo(a: Vec, c: Vec): number {
  return (libm.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI;
}

/** The coat's marks over the muscles a near leg is drawn with. */
interface MarkedBy {
  readonly body: TrunkFrame;
}

/**
 * How far past a muscle's edge its marks run, over the trunk's own, so
 * no line of bare coat shows where the two meet.
 */
const OVERLAP = 0.008;

/**
 * A pale underside that follows the belly's own line: deepest under its
 * middle, and run out to nothing behind the elbow and before the thigh,
 * so no end of it shows beside a leg.
 */
function taperedUnderside(r: ModeledRig, m: Modeled, fill: string): Element {
  const n = 14;
  const [back, front] = [-0.52, 0.62];
  const top = Array.from({ length: n + 1 }, (_, i): Vec => {
    const x = lerp(front, back, i / n);
    const u = 2 * (i / n) - 1;
    // The trunk's own lower edge there (trunkPoints), and the pale part's
    // depth over it.
    const edge = -0.97 + 0.22 * x * x - m.belly * (1 - x * x);
    return onTrunk(r, x, edge + 0.44 * libm.pow(1 - u * u, 1.4));
  });
  return path(
    P.smooth([...top, onTrunk(r, back, -1.6), onTrunk(r, front, -1.6)], true),
    { key: "underside", fill, stroke: null },
  );
}

/** Coarse hair lying from the belly round to the back: locks of it past the back, as it hangs. */
function coarseHair(r: ModeledRig, m: Modeled, t: Tones): Element {
  const line = dense(backLine(m), 8).slice(0, -8);
  const lock = (
    key: string,
    x: number,
    y: number,
    long: number,
    color: string,
  ) => {
    // Bent over at its end, as a lock hangs from a slope.
    const a = onTrunk(r, x - 0.05, y - 0.12);
    const c = onTrunk(r, x + 0.055, y - 0.1);
    const p = onTrunk(r, x - 0.1, y + long);
    const q = onTrunk(r, x - 0.1, y + 0.45 * long);
    const z = onTrunk(r, x + 0.025, y + 0.5 * long);
    return path(P.smooth([a, q, p, z, c], true), {
      key,
      fill: color,
      stroke: null,
    });
  };
  return group({ key: "hair" }, [
    ...line.map(([x, y], i) =>
      lock(`edge${i}`, x, y, 0.17 + 0.07 * (i % 3), t.base),
    ),
    ...[0.5, 0.05, -0.4].flatMap((y, row) =>
      Array.from({ length: 9 }, (_, i) =>
        lock(
          `lock${row}x${i}`,
          -0.82 + 0.19 * i + 0.09 * (row % 2),
          y + 0.09 * libm.sin(2.4 * i + row),
          0.2,
          mix(t.base, t.shade, 0.55),
        ),
      ),
    ),
  ]);
}

/**
 * Long hair: locks hanging over the flank, and a ragged fringe of them
 * along the belly, from the chest back to the haunch, over the tops of
 * the legs.
 */
function shagOf(r: ModeledRig, m: Modeled): Element {
  const tone = tonesOf(m.shag!);
  const n = 22;
  const low = (x: number): Vec => onTrunk(r, x, -0.92 - m.belly);
  const edge: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(-0.94, 0.94, i / n);
    const p = low(x);
    const hang = 0.26 + 0.1 * Math.abs(libm.sin(i * 2.4));
    const ends = Math.min(1, (1 - Math.abs(x)) / 0.2 + 0.2);
    edge.push([p[0], p[1] - hang * ends]);
    if (i < n) {
      const q = low(lerp(-0.94, 0.94, (i + 0.5) / n));
      edge.push([q[0], q[1] - 0.12 * ends]);
    }
  }
  const top = Array.from({ length: 12 }, (_, i): Vec =>
    onTrunk(r, lerp(0.94, -0.94, i / 11), -0.3),
  );
  const locks: P.Path[number][] = [];
  for (const [row, y] of [0.62, 0.2, -0.22, -0.62].entries()) {
    for (let i = 0; i < 9; i++) {
      const x = lerp(-0.84, 0.84, (i + (row % 2) * 0.5) / 8.5);
      const a = onTrunk(r, x, y);
      locks.push(
        ...P.smooth([
          a,
          [a[0] - 0.02, a[1] - 0.11],
          [a[0] - 0.07, a[1] - 0.22],
        ]),
      );
    }
  }
  return group({ key: "shag" }, [
    path(P.polyline([...edge, ...top], true), {
      key: "fringe",
      fill: tone.base,
      stroke: null,
      join: "round",
    }),
    path(locks, {
      key: "locks",
      color: mix(tone.base, tone.shade, 0.85),
      width: 0.022,
      cap: "round",
    }),
  ]);
}

/** The trunk's own marks again where a leg's muscle lies over them. */
function muscleMarks(
  b: ModeledBuild,
  by: MarkedBy,
  key: string,
  clip: P.Path,
  from: number,
  to: number,
): Element[] {
  const marks = bodyMarks(b, by.body, from, to);
  return marks.length === 0 ? [] : [group({ key, clip }, marks)];
}

interface LegTone {
  readonly fur: string;
  readonly sock: string | undefined;
  readonly shaded: boolean;
}

/** How far a foot reaches forward of its leg, lying on its front. */
function toeReach(b: ModeledBuild, near: number): number {
  const w = Math.max(0.62, near / 0.075);
  return b.feet === "toes"
    ? 1.42 * near
    : b.feet === "pads"
      ? 0.19 * w
      : 0.13 * w;
}

/**
 * A foot's turn, toes down less than 0, held to what its height over the
 * ground leaves room for: it rolls off its toes as it leaves.
 */
function rolled(
  b: ModeledBuild,
  r: ModeledRig,
  paw: { at: Vec; home: Vec },
  near: number,
  long: number,
  turned: number,
): number {
  if (r.airborne !== true || turned >= 0) {
    return turned;
  }
  const toe = 1.3 * long * toeReach(b, near);
  const room = clamp((paw.at[1] - paw.home[1]) / toe);
  return Math.max(turned, (-libm.asin(room) * 180) / Math.PI);
}

/** How far above its foot a lower leg of radius `near` ends. */
function ankleOf(near: number): number {
  return Math.max(0.05, near - 0.055);
}

/** How long a hind foot is, against a forefoot: a low animal stands on the whole of it. */
function hindFootOf(b: ModeledBuild): number {
  return (b.modeled.low ? 1.75 : 1) * (b.modeled.hindFoot ?? 1);
}

/** The thickness of a lower leg, as a radius. */
function shankOf(b: ModeledBuild): number {
  return 0.1 * b.limbs * lerp(1, 0.66, b.modeled.taper);
}

/** A foreleg: the upper arm to the knee, the cannon on to the foot. */
function foreleg(
  b: ModeledBuild,
  r: ModeledRig,
  key: string,
  root: Vec,
  paw: { at: Vec; home: Vec },
  t: LegTone,
  hoof: Tones,
  muscle: boolean,
  by: MarkedBy | null,
): Element {
  const filled = painted(b.outline);
  const near = shankOf(b);
  const knee = Math.max(near * 1.18, 0.1 * b.limbs * 0.84);
  const upper = 0.45 * r.fore;
  const lower = 0.556 * r.fore;
  // Folded under, the knee and the foot's front lie on the ground.
  const bones = twoBone(root, paw.at, upper, lower, 1);
  const down = r.foldFore > 0;
  // Stretched out along the ground, as a lying cat's, or a dog's in its
  // bow, the forearm lies on it.
  const laid = b.modeled.forelegs === "ahead" ? 1 : 0.5;
  const flat =
    !down && r.airborne !== true && root[1] - r.ground < laid * r.fore;
  const leg = flat
    ? {
        joint: above(r, bones.joint, knee),
        // Laid ahead, the foot is on the ground however deep the chest is.
        end: b.modeled.forelegs === "ahead" ? paw.at : bones.end,
      }
    : down
      ? {
          joint: above(r, bones.joint, knee),
          end: above(r, bones.end, toeReach(b, near) * r.foldFore),
        }
      : r.airborne === true
        ? { joint: above(r, bones.joint, knee), end: bones.end }
        : bones;
  const lift = clamp((paw.at[1] - paw.home[1]) / (0.1 * r.fore + 0.02));
  const turned = angleTo(leg.joint, leg.end) + 90;
  // A thick leg's end is round, and stops short of the ground it would
  // swell into.
  const end = lerpVec(leg.joint, leg.end, 1 - ankleOf(near) / lower);
  const ankle =
    r.airborne === true
      ? above(r, end, Math.min(near, paw.home[1] - r.ground + ankleOf(near)))
      : end;
  const top = add(
    root,
    turn([0.02, 0.3 * r.trunk.ry], trunkTilt(r.trunk, 0.6)),
  );
  const shoulderBy = (o: number): P.Path =>
    capsule(
      top,
      lerpVec(root, leg.joint, 0.45),
      0.4 * r.trunk.ry + o,
      1.25 * knee + o,
    );
  const high = 0.125 * b.limbs + 0.02;
  const upperBy = (o: number): P.Path =>
    capsule(root, leg.joint, high + o, knee + o);
  const marked = markedAllOver(b);
  return group({ key }, [
    ...(muscle
      ? [path(shoulderBy(0), { key: "shoulder", ...filled(t.fur) })]
      : []),
    path(upperBy(0), { key: "upper", ...filled(t.fur) }),
    ...(by === null
      ? []
      : muscleMarks(
          b,
          by,
          "shoulderMarkings",
          [...shoulderBy(OVERLAP), ...upperBy(OVERLAP)],
          0.05,
          1.1,
        )),
    ...(marked
      ? limbMarks(b, root, leg.joint, high, knee, "upperMark", t.shaded, 0.6)
      : []),
    path(capsule(leg.joint, ankle, knee, near), {
      key: "cannon",
      ...filled(t.fur),
    }),
    ...(t.sock === undefined || b.modeled.low
      ? marked && b.markings !== "patches"
        ? limbMarks(b, leg.joint, ankle, knee, near, "lowerMark", t.shaded)
        : []
      : [
          path(
            capsule(lerpVec(leg.joint, ankle, 0.16), ankle, knee * 0.98, near),
            { key: "sock", ...filled(t.sock) },
          ),
        ]),
    drawFoot(
      b,
      key,
      leg.end,
      rolled(b, r, paw, near, 1, turned * Math.max(r.foldFore, 0.75 * lift)),
      near,
      t.sock ?? t.fur,
      hoof,
      t.shaded,
      r.foldFore,
    ),
  ]);
}

function lerpVec(a: Vec, c: Vec, t: number): Vec {
  return [lerp(a[0], c[0], t), lerp(a[1], c[1], t)];
}

/** A hind leg: thigh to the stifle, forward; gaskin back to the hock; cannon. */
function hindleg(
  b: ModeledBuild,
  r: ModeledRig,
  key: string,
  root: Vec,
  paw: { at: Vec; home: Vec },
  t: LegTone,
  hoof: Tones,
  muscle: boolean,
  by: MarkedBy | null,
): Element {
  const filled = painted(b.outline);
  const near = shankOf(b);
  const hockR = Math.max(near * 1.12, 0.1 * b.limbs * 0.78);
  const cannon = lerp(0.22, 0.36, b.modeled.taper) * r.hind;
  // The hock stands behind the foot, swings with it through a step, and
  // comes down along the ground as the leg folds.
  const dx = (paw.at[0] - paw.home[0]) / r.hind;
  const up = clamp((paw.at[1] - paw.home[1]) / (0.1 * r.hind + 0.02));
  const standing = -80 + 62 * dx - 26 * up;
  const a = lerp(standing, 2, r.foldHind);
  const short = Math.min(ankleOf(near), 0.8 * cannon);
  const foldedUnder = r.foldHind > 0;
  const end: Vec = [
    paw.at[0] - short * libm.cos((a * Math.PI) / 180),
    paw.at[1] - short * libm.sin((a * Math.PI) / 180),
  ];
  // As far off the ground as it stands, however the leg leans.
  const stood = paw.home[1] - r.ground + short * libm.sin((80 * Math.PI) / 180);
  const ankle = foldedUnder
    ? above(r, end, near)
    : r.airborne === true
      ? above(r, end, Math.min(near, stood))
      : end;
  const heel: Vec = [
    paw.at[0] - cannon * libm.cos((a * Math.PI) / 180),
    paw.at[1] - cannon * libm.sin((a * Math.PI) / 180),
  ];
  const hock = foldedUnder ? above(r, heel, hockR) : heel;
  // Thigh and gaskin as long as the standing leg needs, the stifle a
  // little forward of the line between them.
  const reach = r.hind - cannon * libm.sin((80 * Math.PI) / 180);
  const thigh = 0.53 * reach;
  const gaskin = 0.53 * reach;
  const bones = twoBone(root, hock, thigh, gaskin, 1);
  const stifle = 0.14 * Math.sqrt(b.limbs);
  const leg = foldedUnder
    ? {
        joint: above(r, bones.joint, stifle + 0.02),
        end: above(r, bones.end, hockR),
      }
    : r.airborne === true
      ? { joint: above(r, bones.joint, stifle + 0.02), end: bones.end }
      : bones;
  const top = add(
    root,
    turn([0.0, 0.26 * r.trunk.ry], trunkTilt(r.trunk, -0.6)),
  );
  const wide = Math.sqrt(b.limbs);
  const big = b.modeled.haunch ?? 1;
  // A haunch built larger stands higher, never into the ground.
  const over =
    big === 1
      ? 0
      : Math.max(0, r.ground + 0.6 * r.trunk.ry * big + 0.02 - top[1]);
  const haunchBy = (o: number): P.Path =>
    capsule(
      [top[0], top[1] + over],
      big === 1
        ? lerpVec(root, leg.joint, 0.8)
        : above(r, lerpVec(root, leg.joint, 0.8), (0.15 * wide + 0.02) * big),
      0.6 * r.trunk.ry * big + o,
      (0.15 * wide + 0.02) * big + o,
    );
  const thighBy = (o: number): P.Path =>
    capsule(
      root,
      big === 1 ? leg.joint : above(r, leg.joint, 0.14 * wide + 0.02),
      0.19 * wide + o,
      0.14 * wide + o,
    );
  const marked = markedAllOver(b);
  return group({ key }, [
    ...(muscle ? [path(haunchBy(0), { key: "haunch", ...filled(t.fur) })] : []),
    path(thighBy(0), { key: "thigh", ...filled(t.fur) }),
    ...(by === null
      ? []
      : muscleMarks(
          b,
          by,
          "haunchMarkings",
          [...haunchBy(OVERLAP), ...thighBy(OVERLAP)],
          -1.6,
          -0.1,
        )),
    path(capsule(leg.joint, leg.end, 0.135 * wide, hockR), {
      key: "gaskin",
      ...filled(t.fur),
    }),
    ...(marked
      ? limbMarks(
          b,
          leg.joint,
          leg.end,
          0.135 * wide,
          hockR,
          "gaskinMark",
          t.shaded,
          b.markings === "patches" ? 0.2 : undefined,
        )
      : []),
    path(capsule(leg.end, ankle, hockR, near), {
      key: "cannon",
      ...filled(t.fur),
    }),
    ...(t.sock === undefined || b.modeled.low
      ? marked && b.markings !== "patches"
        ? limbMarks(b, leg.end, ankle, hockR, near, "lowerMark", t.shaded)
        : []
      : [
          path(
            capsule(lerpVec(leg.end, ankle, 0.1), ankle, hockR * 0.98, near),
            {
              key: "sock",
              ...filled(t.sock),
            },
          ),
        ]),
    drawFoot(
      b,
      key,
      paw.at,
      rolled(
        b,
        r,
        paw,
        near,
        hindFootOf(b),
        lerp((standing + 80) * up, 3, r.foldHind),
      ),
      near,
      t.sock ?? t.fur,
      hoof,
      t.shaded,
      0,
      // A low animal stands on the whole length of its hind feet.
      hindFootOf(b),
    ),
  ]);
}

// ----- The whole ------------------------------------------------------------

/** What quadruped.ts draws for it: the tail. */
export interface ModeledDrawn {
  readonly tail: Element;
}

/** An animal back to front, and which of its elements are its head's. */
export interface ModeledParts {
  readonly elements: readonly Element[];
  readonly head: ReadonlySet<Element>;
}

/**
 * Each forelimb of a digger. It stands and walks on its hands; digging,
 * one and then the other leaves the ground for its stroke, and both are
 * down at each whole count.
 */
function spadeOf(
  b: ModeledBuild,
  r: ModeledRig,
  key: "legFront" | "legFrontFar",
  fur: string,
): Element {
  const far = key === "legFrontFar";
  const { phase } = cycle(b.modeled.dig ?? 0);
  const root = onTrunk(r, far ? 0.8 : 0.66, far ? 0.0 : -0.3);
  const paw = r.paws[far ? "pawFrontFar" : "pawFront"]!;
  return drawSpade(
    key,
    root,
    {
      x: paw.at[0] + (far ? 0.26 : 0.14),
      lift: Math.max(0, paw.at[1] - paw.home[1]),
    },
    clamp((phase - (far ? 0.44 : 0)) / 0.56),
    1.5 * b.limbs,
    fur,
    b.skin,
    far,
    r.ground,
    b.outline,
  );
}

/** Where a spiny coat lies at rest, and the ball it makes. */
function spinyCoat(b: ModeledBuild, r: ModeledRig) {
  const on = (x: number, y: number): Vec => onTrunk(r, x, y);
  const h = headFrame(b, r);
  const { rx } = r.trunk;
  const radius = 0.74 * rx;
  const spine = 0.2 * rx;
  return {
    rest: [
      on(-1.03, -0.3),
      on(-1.05, 0.35),
      on(-0.8, 0.94),
      on(-0.35, 1.13),
      on(0.15, 1.13),
      on(0.6, 1.16),
      headPoint(h, [-0.14, 0.47]),
      headPoint(h, [0.09, 0.37]),
      headPoint(h, [-0.1, 0.0]),
      on(0.78, -0.2),
      on(0.45, -0.42),
      on(-0.1, -0.5),
      on(-0.65, -0.5),
    ],
    ball: [r.trunk.mid[0] + 0.12 * rx, r.ground + radius + 0.45 * spine] as Vec,
    radius,
    spine,
    ground: r.ground,
  };
}

/** A spiny animal, its skin drawn down over the rest of it as it curls. */
function inSpines(
  b: ModeledBuild,
  r: ModeledRig,
  s: NonNullable<Modeled["spines"]>,
  drawn: readonly Element[],
  ear: Element,
): Element[] {
  const lay = spinyCoat(b, r);
  const t = smoothstep(clamp(1.15 * s.curl));
  const k = lerp(1, 0.46, t);
  const rest = drawn.filter((e) => e !== ear);
  // Its ear stands before the coat's edge, until the coat is drawn over it.
  const shown = 1 - smoothstep(clamp(s.curl / 0.3));
  return [
    // All of it is inside the ball by the end, and none of it shows.
    ...(s.curl >= 0.98
      ? []
      : [
          group(
            {
              key: "tucked",
              at: [(1 - k) * lay.ball[0], (1 - k) * lay.ball[1]] as Vec,
              scale: [k, k] as Vec,
            },
            rest,
          ),
        ]),
    spineGroup({
      ...lay,
      ...spineColors(b.coat, s.tip),
      curl: s.curl,
      outline: b.outline,
    }),
    ...(shown <= 0
      ? []
      : [
          group(
            {
              key: "tuckedEar",
              at: [(1 - k) * lay.ball[0], (1 - k) * lay.ball[1]] as Vec,
              scale: [k, k] as Vec,
              opacity: shown,
            },
            [ear],
          ),
        ]),
  ];
}

/** The animal, back to front, in the figure's frame facing right. */
export function drawModeled(
  b: ModeledBuild,
  r: ModeledRig,
  drawn: ModeledDrawn,
): ModeledParts {
  const m = b.modeled;
  const filled = painted(b.outline);
  const bodyFill = m.fleece ?? b.coat;
  const coat = tonesOf(b.coat);
  const trunk = tonesOf(bodyFill);
  const socks = b.socks === undefined ? undefined : tonesOf(b.socks);
  const limb =
    m.legs !== undefined
      ? tonesOf(m.legs)
      : m.fleece !== null && m.face !== null
        ? tonesOf(m.face)
        : coat;
  const nearLeg = mix(limb.base, limb.lit, 0.4);
  // Horn takes after the skin it grows from: pale on a pale leg.
  const hoof = tonesOf(mix(HOOF, b.socks ?? limb.base, 0.45));
  const tone: Tone = { fur: coat.base, near: nearLeg, far: coat.shade };
  const out: Element[] = [drawn.tail];
  const head = drawHead(b, r, tone);
  const farTone: LegTone = {
    fur: limb.shade,
    sock: socks?.shade,
    shaded: true,
  };
  const nearTone: LegTone = { fur: nearLeg, sock: socks?.lit, shaded: false };
  const far = [
    hindleg(
      b,
      r,
      "legBackFar",
      add(r.hip, [0.04, 0]),
      r.paws.pawBackFar!,
      farTone,
      hoof,
      false,
      null,
    ),
    b.feet === "spades"
      ? spadeOf(b, r, "legFrontFar", farTone.fur)
      : foreleg(
          b,
          r,
          "legFrontFar",
          add(r.shoulder, [0.1, 0]),
          r.paws.pawFrontFar!,
          farTone,
          hoof,
          false,
          null,
        ),
  ];
  out.push(...(m.low ? [group({ key: "legsFar" }, far)] : far));
  if (m.humps > 0) {
    out.push(drawHumps(b, r, trunk));
  }
  out.push(...head.behind);
  // The neck, then the trunk over its root, in one color, so the two
  // read as one outline.
  const line = neckLine(b, r);
  const widths = neckWidths(b, r);
  const neckShape = ribbon(line, widths);
  if (b.mane === "throat") {
    out.push(throatHair(b, r.ground, line, widths));
  }
  const onHead = (v: Vec): Vec => headPoint(headFrame(b, r), v);
  if (b.mane === "upright") {
    out.push(uprightMane(b, line, widths, onHead));
  }
  const marked = !["none", "dorsal"].includes(b.markings);
  const onNeck = marked ? neckMarks(b, line, widths) : [];
  const wool = m.fleece !== null;
  const neckPath = tube(line, widths);
  const puff = 0.15;
  const trunkPts = trunkPoints(b, r);
  const trunkPath = wool
    ? woolly(trunkPts, puff, 0.055)
    : P.smooth(trunkPts, true);
  out.push(
    path(
      wool
        ? woolly(
            neckShape.filter((_, i) => i % 3 === 0),
            puff,
            0.05,
          )
        : neckPath,
      { key: "neck", fill: trunk.base, stroke: null },
    ),
    ...(onNeck.length === 0
      ? []
      : [group({ key: "neckMarkings", clip: neckPath }, onNeck)]),
    path(trunkPath, { key: "body", ...filled(trunk.base) }),
  );
  if (b.outline === undefined && isDark(bodyFill)) {
    out.push(
      litBand("bodyLight", "body", trunkPath, {}, trunk, 0.34 * r.trunk.ry),
    );
  }
  const inside: Element[] = [];
  const { mid, rx, ry, tilt, bend = 0 } = r.trunk;
  const body: TrunkFrame = { on: (x, y) => onTrunk(r, x, y), rx, ry, tilt };
  if (marked) {
    inside.push(group({ key: "marks" }, bodyMarks(b, body)));
  }
  if (m.yoke !== undefined) {
    // From the withers down over the shoulder to the forelegs.
    inside.push(
      path(
        P.smooth(
          ribbon(
            [1.25, 0.7, 0.1, -0.5, -1.2].map((y) =>
              onTrunk(r, 0.62 + 0.06 * (1 - y), y),
            ),
            [0.3, 0.34, 0.42, 0.5].map((w) => w * rx),
          ),
          true,
        ),
        { key: "yoke", fill: tonesOf(m.yoke).base, stroke: null },
      ),
    );
  }
  if (b.belly !== null) {
    const fill = tonesOf(b.belly).base;
    inside.push(
      m.underside === "tapered"
        ? taperedUnderside(r, m, fill)
        : bend === 0
          ? ellipse(rx * 0.86, ry * 0.46, {
              key: "underside",
              at: add(mid, turn([-0.02 * rx, -(0.98 + m.belly) * ry], tilt)),
              rotate: tilt,
              fill,
              stroke: null,
            })
          : // The same, following the bend of the back.
            path(
              P.smooth(
                Array.from({ length: 16 }, (_, i): Vec => {
                  const a = (2 * Math.PI * i) / 16;
                  return onTrunk(
                    r,
                    -0.02 + 0.86 * libm.cos(a),
                    -(0.98 + m.belly) + 0.46 * libm.sin(a),
                  );
                }),
                true,
              ),
              { key: "underside", fill, stroke: null },
            ),
    );
  }
  if (b.markings === "dorsal") {
    // A stripe down the middle of the back, its near edge in view.
    const top = backLine(m).map(([x, y]) => onTrunk(r, x, y - 0.02));
    inside.push(
      path(
        P.smooth(
          ribbon(dense(top, 6).slice(0, -16), [0.13, 0.13, 0.12, 0.02]),
          true,
        ),
        {
          key: "dorsal",
          fill: tonesOf(b.accent).base,
          stroke: null,
        },
      ),
    );
  }
  if (inside.length > 0) {
    out.push(group({ key: "markings", clip: trunkPath }, inside));
  }
  if (m.shag !== undefined) {
    out.push(shagOf(r, m));
  }
  if (b.feet === "hooks") {
    out.push(coarseHair(r, m, trunk));
  }
  if (b.udder) {
    const under = onTrunk(r, -0.44, -0.98 - 0.8 * m.belly);
    // Lying, it rests on the ground beside the flank.
    const at: Vec = [under[0], Math.max(under[1], r.ground + 0.2)];
    out.push(
      group({ key: "udder", at, rotate: tilt }, [
        ...[-0.05, 0.06].map((x, i) =>
          path(capsule([x, -0.08], [x + 0.01, -0.17], 0.03, 0.022), {
            key: `teat${i}`,
            fill: mix(b.skin, DARK, 0.12),
            stroke: null,
          }),
        ),
        ellipse(0.17, 0.12, { key: "bag", at: [0, -0.02], ...filled(b.skin) }),
      ]),
    );
  }
  if (m.folds) {
    out.push(skinFolds(r, line, widths, trunk));
  }
  const by = marked && !wool ? { body } : null;
  out.push(
    hindleg(b, r, "legBack", r.hip, r.paws.pawBack!, nearTone, hoof, !wool, by),
    ...(b.feet === "spades"
      ? []
      : [
          foreleg(
            b,
            r,
            "legFront",
            r.shoulder,
            r.paws.pawFront!,
            nearTone,
            hoof,
            !wool,
            by,
          ),
        ]),
  );
  if (wool) {
    // The fleece hangs over the tops of the legs.
    out.push(
      ...[-0.5, 0.52].map((x, i) =>
        path(
          woolly(
            (
              [
                [-0.3, 0.5],
                [0.3, 0.5],
                [0.36, -0.3],
                [0.2, -1.02],
                [-0.14, -1.06],
                [-0.36, -0.4],
              ] as Vec[]
            ).map(([px, py]) => onTrunk(r, x + px * (i === 0 ? 0.9 : 0.7), py)),
            puff,
            0.05,
          ),
          {
            key: `fleece${i}`,
            fill: trunk.base,
            stroke: null,
          },
        ),
      ),
    );
  }
  if (wool) {
    out.push(woolCurls(r, trunk));
  }
  if (b.mane === "ruff") {
    out.push(ruffMane(b, onHead, body.on, r.ground));
  }
  const cut =
    m.stomachs === undefined
      ? null
      : stomachsOf(stomachFrame(b, r, line, trunkPts), m.stomachs.digest);
  if (cut !== null) {
    out.push(...cut.inside);
  }
  out.push(...head.face, ...head.over);
  if (b.mane === "crest") {
    out.push(crestMane(b, line, widths, onHead));
  }
  if (cut !== null) {
    out.push(...cut.over);
  }
  if (b.feet === "spades") {
    // A digger's hands are beside its face, over its neck.
    out.push(spadeOf(b, r, "legFront", nearTone.fur));
  }
  return {
    elements:
      m.spines === undefined ? out : inSpines(b, r, m.spines, out, head.ear),
    head: new Set([...head.behind, ...head.face, ...head.over]),
  };
}

/** The body its stomachs lie in, as quadruped-stomachs.ts reads it. */
function stomachFrame(
  b: ModeledBuild,
  r: ModeledRig,
  neck: readonly Vec[],
  trunk: readonly Vec[],
): StomachFrame {
  const h = headFrame(b, r);
  const f = faceOf(b);
  const { rx, ry } = r.trunk;
  const x = 0.5 * f.F;
  return {
    at: (along, up) => onTrunk(r, (along * ry) / rx, up),
    D: ry,
    trunk,
    neck,
    lips: headPoint(h, [0.94 * f.F, lipAt(f, 0.94 * f.F)]),
    molars: headPoint(h, [x, lipAt(f, x)]),
    throat: headPoint(h, [0.08, -0.16]),
  };
}

/** Humps of fat standing on the back, one in the middle or two. */
function drawHumps(b: ModeledBuild, r: ModeledRig, t: Tones): Element {
  const m = b.modeled;
  const filled = painted(b.outline);
  const spots = m.humps === 1 ? [-0.06] : [0.36, -0.42];
  const wide = m.humps === 1 ? 0.56 : 0.34;
  return group(
    { key: "hump" },
    spots.map((x, i) => {
      const y = 0.9;
      const h = 0.95 * m.hump;
      return path(
        P.smooth(
          (
            [
              [x - 1.15 * wide, y - 0.06],
              [x - 0.66 * wide, y + 0.34 * h],
              [x - 0.24 * wide, y + 0.86 * h],
              [x + 0.06 * wide, y + h],
              [x + 0.34 * wide, y + 0.82 * h],
              [x + 0.74 * wide, y + 0.3 * h],
              [x + 1.25 * wide, y - 0.06],
              [x, y - 0.5],
            ] as Vec[]
          ).map(([px, py]) => onTrunk(r, px, py)),
          true,
        ),
        { key: `fat${i}`, ...filled(t.base) },
      );
    }),
  );
}

/** Long hair hanging from the underside of the neck. */
function throatHair(
  b: ModeledBuild,
  ground: number,
  line: readonly Vec[],
  widths: readonly number[],
): Element {
  const under: Vec[] = [];
  const edge: Vec[] = [];
  const n = line.length - 1;
  for (let i = 1; i <= n; i++) {
    const a = line[i - 1]!;
    const c = line[i]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const t = i / n;
    const w = 0.5 * lerp(widths[1]!, widths[3]!, t);
    const nx = (c[1] - a[1]) / d;
    const ny = -(c[0] - a[0]) / d;
    under.push([c[0] + nx * w * 0.4, c[1] + ny * w * 0.4]);
    const hang = (i % 2 === 0 ? 0.2 : 0.09) * b.headSize;
    edge.push([
      c[0] + nx * w + 0.1 * nx * hang,
      Math.max(ground + 0.02, c[1] + ny * w - hang),
    ]);
  }
  return path(P.smooth([...under, ...edge.reverse()], true), {
    key: "throatHair",
    ...painted(b.outline)(tonesOf(b.accent).base),
  });
}

/** Curls of wool over the trunk, in its shade. */
function woolCurls(r: ModeledRig, t: Tones): Element {
  const marks: P.Path[number][] = [];
  const s = 0.05;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 8; col++) {
      const x = -0.82 + ((col + (row % 2) * 0.5) / 7.6) * 1.6;
      const y = 0.72 - row * 0.34;
      if ((x * x) / 0.86 + (y * y) / 0.9 > 0.86) {
        continue;
      }
      const c = onTrunk(r, x, y);
      marks.push(
        ...P.smooth([
          [c[0] - s, c[1] + 0.2 * s],
          [c[0] - 0.4 * s, c[1] - 0.6 * s],
          [c[0] + 0.5 * s, c[1] - 0.5 * s],
          [c[0] + s, c[1] + 0.3 * s],
        ]),
      );
    }
  }
  return path(marks, {
    key: "fleece",
    color: mix(t.base, t.shade, 0.7),
    width: 0.022,
    cap: "round",
  });
}

/** Creases where thick skin folds: round the neck, at the shoulder and haunch. */
function skinFolds(
  r: ModeledRig,
  neck: readonly Vec[],
  widths: readonly number[],
  t: Tones,
): Element {
  const color = mix(t.base, t.shade, 0.9);
  const across = (t0: number, key: string): Element => {
    const i = Math.max(1, Math.round(t0 * (neck.length - 1)));
    const a = neck[i - 1]!;
    const c = neck[i]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const w = 0.46 * lerp(widths[1]!, widths[3]!, t0);
    const n: Vec = [-(c[1] - a[1]) / d, (c[0] - a[0]) / d];
    return curve(
      [
        add(c, scaled(n, 0.35 * w)),
        add(c, [n[0] * -0.14 * w - 0.03, n[1] * -0.14 * w]),
        add(c, scaled(n, -0.62 * w)),
      ],
      { key, color, width: 0.022 },
    );
  };
  const down = (pts: Vec[], key: string): Element =>
    curve(
      pts.map(([x, y]) => onTrunk(r, x, y)),
      { key, color, width: 0.024 },
    );
  return group({ key: "folds" }, [
    across(0.6, "neck0"),
    across(0.8, "neck1"),
    down(
      [
        [0.3, 0.5],
        [0.2, 0.06],
        [0.22, -0.42],
      ],
      "shoulder",
    ),
    down(
      [
        [-0.34, 0.34],
        [-0.2, -0.06],
        [-0.22, -0.56],
      ],
      "flank",
    ),
  ]);
}

/**
 * The lowest point of the head below its middle, its face tipped `look`,
 * its jaw as open as it is: what a head held low clears the ground by.
 */
export function headDepth(b: ModeledBuild, look: number): number {
  const f = faceOf(b);
  const held = look + raised(b.modeled);
  const low = (v: Vec, a: number): number => turn(scaled(v, b.headSize), a)[1];
  const chin: Vec = [f.F - 0.05, f.c - 1.1 * f.m];
  if (b.trunk === true) {
    // Its tusks are lowest, or its chin, and its trunk bends out ahead.
    return Math.min(
      low([0.26, -0.44], held),
      b.tusks === true ? low([0.5, -0.5], held) : 0,
    );
  }
  return Math.min(
    low([f.F + 0.08, f.c - 0.6 * f.m], held),
    low([0.05, -0.22 - 0.1 * f.J], held),
    low(HINGE, held) +
      low([chin[0] - HINGE[0], chin[1] - HINGE[1]], held - b.modeled.open),
  );
}

function trunkMiddle(b: ModeledBuild, r: ModeledRig, h: HeadFrame): Vec {
  const line = trunkLine(b, r, h);
  return line[Math.round(0.66 * (line.length - 1))]!;
}

/** The points a lesson points at that the modeled head moves. */
export function modeledAnchors(
  b: ModeledBuild,
  r: ModeledRig,
): Record<string, Vec> {
  const h = headFrame(b, r);
  const f = faceOf(b);
  const hp = (v: Vec): Vec => headPoint(h, v);
  const ear = earPlace(b, r, h, f, false);
  const m = b.modeled;
  const jaw = add(
    hp(HINGE),
    turn(
      scaled([0.5 * f.F - HINGE[0], -0.17 - HINGE[1]], h.k),
      h.look - m.open,
    ),
  );
  const neck = neckLine(b, r);
  return {
    mouth: hp([0.86 * f.F, lipAt(f, 0.86 * f.F)]),
    nose:
      b.trunk === true
        ? trunkLine(b, r, h).at(-1)!
        : hp(
            m.muzzleEnd === "broad"
              ? [f.F - 0.045, f.c + 1.02 * f.m]
              : m.muzzleEnd === "pad"
                ? [f.F + 0.03, f.c + 0.66 * f.m]
                : [
                    f.F + (m.muzzleEnd === "disc" ? 0.05 : 0.015),
                    f.c + 0.34 * f.m,
                  ],
          ),
    eye: hp(eyePlace(f)),
    ear:
      b.ears === "fan"
        ? add(
            headPoint(h, [-0.06, 0.16]),
            turn(
              [-0.42 * h.k * b.ear, -0.4 * h.k * b.ear],
              0.3 * h.look - 0.14 * r.earsBack,
            ),
          )
        : add(
            ear.at,
            turn(
              [0, (b.ears === "long" ? 0.3 : 0.17) * h.k * b.ear],
              ear.angle,
            ),
          ),
    head: hp([-0.02, 0.28]),
    snout: hp([
      lerp(0.14, f.F, m.muzzleEnd === "disc" ? 0.6 : 0.78),
      f.c + 0.3 * f.m,
    ]),
    lowerJaw: jaw,
    // Partway down the trunk, past the tusks' roots.
    ...(b.trunk === true ? { trunk: trunkMiddle(b, r, h) } : {}),
    ...(b.feet === "paws"
      ? {
          held: add(
            lerpVec(r.paws.pawFront!.at, r.paws.pawFrontFar!.at, 0.5),
            // On the toes, where food drawn over them is in its grasp.
            [0.6 * toeReach(b, shankOf(b)), -0.02],
          ),
        }
      : {}),
    neck:
      b.ears === "fan"
        ? // Under a fan ear only the throat shows, where it meets the chest.
          onTrunk(r, 0.945, -0.57)
        : neck[Math.round(0.72 * (neck.length - 1))]!,
    // On the crease before the haunch, which no ear hangs over.
    ...(m.folds ? { folds: onTrunk(r, -0.215, -0.34) } : {}),
    // The toes of the far forefoot, ahead of the near one.
    ...(m.low
      ? {
          legsFar: add(r.paws.pawFrontFar!.at, [
            toeReach(b, shankOf(b)) * 0.8,
            0,
          ]),
        }
      : {}),
    // Where a rider sits: behind the withers, or on a hump.
    saddle:
      m.humps === 1
        ? onTrunk(r, -0.04, 0.9 + 0.9 * m.hump)
        : onTrunk(r, 0.1, 0.97),
  };
}
