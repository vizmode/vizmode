/**
 * A figure's data, apart from Anatomy, the component that draws it
 * (atlas.ts): its shape as an asset of the anatomy family, its loops'
 * decoding, and each part's share of it, which the catalog's search
 * reads. A host that keeps sessions imports it through
 * `@vizmode/scene/fold` without loading the component.
 */

import type { Asset } from "./catalog.ts";
import type { Vec } from "./geometry.ts";

/**
 * A figure: an asset of the anatomy family (catalog.ts), whose head
 * names its parts, their plain names and systems and FMA concepts, and
 * whose body is its drawing, as scripts/anatomy.ts writes it.
 */
export type Figure = Asset<FigureBody>;

/** A figure's drawing: the right's or its only one, and the left's. */
export interface FigureBody extends FigureDrawing {
  /**
   * A figure drawn for each side of the body, as a knee: the left, from
   * the left's own meshes, with the same parts by key. The body's own
   * size and parts are the right's.
   */
  readonly left?: FigureDrawing;
}

/** One side's drawing of a figure, or a figure's only one. */
export interface FigureDrawing {
  /** Its image's size, in the pixels its loops are drawn in, y down. */
  readonly width: number;
  readonly height: number;
  readonly parts: readonly FigurePart[];
  /** How it moves, for one that does (figure-motion.ts). */
  readonly motion?: FigureMotion;
}

/** What drives a figure that moves: the prop that counts it. */
export type MotionProp =
  | "heartbeat"
  | "breath"
  | "swallow"
  | "bend"
  | "focus"
  | "pupil"
  | "urine"
  | "digest"
  | "reflux"
  | "stress"
  | "thyroid"
  | "microbes"
  | "embolism";

/**
 * How each motion is asked for, and the words that find it, each in its
 * forms, as a species' are (species-motions.ts).
 */
export const FIGURE_MOTIONS: Readonly<
  Record<MotionProp, readonly [string, string]>
> = {
  heartbeat: [
    "heartbeat",
    "beat beats beating heartbeat pump pumps pumping cardiac cycle systole diastole",
  ],
  breath: [
    "breath",
    "breath breaths breathe breathes breathing inhale inhales inhaling exhale exhales exhaling respiration ventilation",
  ],
  swallow: ["swallow", "swallow swallows swallowed swallowing peristalsis"],
  bend: [
    "bend",
    "bend bends bending bent flex flexes flexing flexion straighten straightens straightening",
  ],
  focus: [
    "focus",
    "focus focuses focused focusing accommodate accommodates accommodation near far",
  ],
  pupil: [
    "pupil",
    "dilate dilates dilated dilating dilation constrict constricts constricted constricting constriction",
  ],
  urine: [
    "urine",
    "urine urination filter filters filtered filtering filtration filtrate reabsorb reabsorbs reabsorbed reabsorbing reabsorption",
  ],
  digest: [
    "digest",
    "digest digests digested digesting digestion churn churns churned churning empty empties emptying peristalsis segmentation",
  ],
  reflux: [
    "reflux",
    "reflux refluxes refluxing heartburn antacid antacids neutralize neutralizes neutralized neutralizing PPI PPIs",
  ],
  stress: [
    "stress",
    "stress stressed cortisol ACTH CRH corticotropin release releases released releasing feedback",
  ],
  thyroid: [
    "thyroid",
    "TSH TRH T4 thyroxine release releases released releasing hypothyroidism underactive feedback",
  ],
  microbes: [
    "microbes",
    "microbes microbiome bacteria flora ferment fermentation fiber short-chain fatty acids vitamins gut-brain signals",
  ],
  embolism: [
    "embolism",
    "embolism embolus thromboembolism VTE deep vein thrombosis DVT clot clots breaks off travels lodges blocks blocked dangerous life-threatening deadly kill kills thrombolytic clot-busting dissolves",
  ],
};

/** What to search for, to find the figures each moves. */
export const MOTION_SEARCH: Readonly<Record<MotionProp, string>> = {
  heartbeat: "heart chambers beat",
  breath: "breathing",
  swallow: "peristalsis",
  bend: "knee bends",
  focus: "eye focuses",
  pupil: "pupil dilates",
  urine: "urine filtration",
  digest: "stomach churns",
  reflux: "acid reflux",
  stress: "stress hormones",
  thyroid: "thyroid hormones",
  microbes: "gut microbes",
  embolism: "clot leg lung",
};

/** What moves a figure, if anything does: every side of it alike. */
export function motionOf(asset: Asset): MotionProp | undefined {
  return asset.family === "anatomy" && asset.kind === "figure"
    ? (asset.body as FigureDrawing).motion?.prop
    : undefined;
}

/**
 * How a drawing moves. Between its places it is drawn in pieces, each
 * whole, so that what one uncovers is there; each piece follows a warp,
 * said by where a few handles go. At rest the figure's own parts are
 * drawn, and none of this.
 */
export interface FigureMotion {
  readonly prop: MotionProp;
  /** Where the count ends: at rest again, for one that comes round. */
  readonly to: number;
  readonly round?: true;
  /** What is drawn while it moves, from the back forward. */
  readonly parts: readonly MovingPart[];
  readonly warps: readonly FigureWarp[];
  /** What it takes through the body and is no part of it, as at rest. */
  readonly carries?: readonly Carried[];
  /**
   * What runs through it, drawn over its parts, and not there at rest.
   * What goes by several courses is a flow of each, by one key.
   */
  readonly flows?: readonly FigureFlow[];
}

/**
 * Things alike that run along a course and go out of it, each its own
 * way, as water does a kidney's tubule: so many that each has a few
 * numbers and not a warp. They go in two files side by side, or between.
 */
export interface FigureFlow {
  readonly key: string;
  readonly system: string;
  /** One's outline, round [0, 0], in eighths of a pixel, as a warp's. */
  readonly d: string;
  /** The two files' ways, point beside point, as a warp's are. */
  readonly sides: readonly [string, string];
  /** How far along one is on the course, from where it came in. */
  readonly from: number;
  /** And how much farther on it is once it has gone out and is at rest. */
  readonly goes: number;
  /** Which of the motion's warps takes them with it, as a wall squeezes food. */
  readonly warp?: number;
  readonly each: readonly Flowing[];
}

/** One of the things that run along a course. */
export interface Flowing {
  /** Where it comes in, off the course. */
  readonly seat: Vec;
  /**
   * Where it is at each of as many moments, evenly apart from the count's
   * start to its end, encoded as a loop's points are: how far along the
   * course, under 0 for not in yet, and how far across it, from 0 in the
   * one file to 100 in the other.
   */
  readonly way: string;
  /** For one that goes out: how far along, and where it comes to rest. */
  readonly at?: number;
  readonly to?: Vec;
  /**
   * For one used where it arrives, as a hormone is by the gland it acts
   * on: how far along that is. Going on past it, it stays there and
   * shrinks away as it came in.
   */
  readonly used?: number;
}

/** Something no part of the body, drawn over it at rest, as food is. */
export interface Carried {
  readonly key: string;
  readonly system: string;
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
}

/** A part while the figure moves, by the key it has at rest. */
export interface MovingPart {
  readonly key: string;
  /** None for one that stays as it is at rest. */
  readonly pieces?: readonly MovingPiece[];
}

/** A piece of a part that moves as one, its loops as at rest. */
export interface MovingPiece {
  /** Which of the motion's warps it follows. */
  readonly warp: number;
  readonly d: readonly string[];
  readonly shadow?: readonly string[];
  readonly light?: readonly string[];
  readonly section?: readonly string[];
}

/**
 * A few handles and where each goes: `at` at rest, and `to` at each of as
 * many moments, evenly apart from the count's start to its end. Both are
 * lists of points as a loop is encoded, in eighths of a pixel (`FINE`).
 */
export interface FigureWarp {
  readonly at: string;
  readonly to: readonly string[];
}

/** How much finer than a loop's points a warp's are. */
export const FINE = 4;

/** A part as one side draws it, by the key the figure's head names it by. */
export interface FigurePart {
  readonly key: string;
  /** This side's FMA concepts for it. */
  readonly fma: readonly string[];
  /** Its outline's loops, encoded; holes are loops wound the other way. */
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
  /** In a cutaway, where its plane cuts the part: its cut face. */
  readonly section?: readonly string[];
}

/** Google's polyline decoding, in half pixels (scripts/anatomy.ts's encode). */
export function decodeLoop(s: string): Vec[] {
  const out: Vec[] = [];
  let i = 0;
  let x = 0;
  let y = 0;
  const next = () => {
    let shift = 0;
    let n = 0;
    let c: number;
    do {
      c = s.charCodeAt(i++) - 63;
      n |= (c & 0x1f) << shift;
      shift += 5;
    } while (c >= 0x20);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  while (i < s.length) {
    x += next();
    y += next();
    out.push([x / 2, y / 2]);
  }
  return out;
}

/**
 * How much of a figure each part is: its outline's area over all its
 * parts', by key, so a search can tell the figure a part is the subject
 * of from one it is only in. The skeleton drawn faintly behind an organ
 * figure (system "context") is no part of what the figure shows, and
 * counts for none. Undefined for an asset that is not an anatomy figure.
 */
export function partShares(asset: Asset): Record<string, number> | undefined {
  if (asset.family !== "anatomy" || asset.kind !== "figure") {
    return undefined;
  }
  const body = asset.body as FigureDrawing;
  const context = new Set(
    asset.parts.filter((p) => p.system === "context").map((p) => p.key),
  );
  const areas = new Map<string, number>();
  for (const part of body.parts) {
    if (context.has(part.key)) {
      continue;
    }
    // Holes are wound the other way, so the signed areas' sum is the
    // part's own, whichever way its outer loops go.
    let signed = 0;
    for (const loop of part.d) {
      const pts = decodeLoop(loop);
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i]!;
        const [x1, y1] = pts[(i + 1) % pts.length]!;
        signed += x0 * y1 - x1 * y0;
      }
    }
    areas.set(part.key, (areas.get(part.key) ?? 0) + Math.abs(signed) / 2);
  }
  const total = [...areas.values()].reduce((a, b) => a + b, 0);
  if (total === 0) {
    return undefined;
  }
  return Object.fromEntries(
    [...areas].map(([key, area]) => [
      key,
      Math.round((area / total) * 1000) / 1000,
    ]),
  );
}
