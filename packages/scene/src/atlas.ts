/**
 * Anatomy: a figure of the body, drawn from BodyParts3D's meshes by
 * scripts/anatomy.ts (notebooks/anatomy.md), each of its parts a keyed
 * group, so "heart.left_coronary_artery" can be focused, pulsed and
 * labeled. A part is painted in its system's color, in the tones the
 * house's figures take (anatomy.ts's tonesOf): its body in the base
 * tone, its shadow band in the shade and its light band in the lit, and
 * an outline in the same hue, darker; all palette colors and their
 * mixes, so a light theme restates them as it does a Box.
 *
 * Figures are assets (catalog.ts), the anatomy family's: data in the
 * catalog, never in the build, each version immutable and named by its
 * digest. A story draws the version it pinned, loaded only when it
 * draws it (catalog-load.ts), and a figure asked for before it has come
 * makes the picture wait (PendingError), never draw without it.
 *
 * The figures are CC BY 4.0 (anatomy/NOTICE): BodyParts3D, © The
 * Database Center for Life Science, and the Human Reference Atlas. A
 * story that draws one credits its source by the figure's pin
 * (catalog.ts's assetCredits).
 *
 * Part keys and figure names are identity: a committed story names
 * them, and transitions match on them, so they never change.
 */

import { tonesOf } from "./anatomy.ts";
import type { Asset } from "./catalog.ts";
import { assetOf } from "./catalog-load.ts";
import { PALETTE } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { edgeOf, group, path } from "./draw.ts";
import { RenderError } from "./render-error.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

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
}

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

/**
 * The figure a node names, in the version its story draws (its pin, or
 * the migration's for a story made before pins); throws PendingError
 * while it comes, and a RenderError, in words, for a name the story has
 * no figure by, or one that could not be loaded.
 */
export function figureOf(name: string, ctx: RenderContext): Figure {
  const pin = ctx.asset(name);
  if (pin === undefined) {
    const known = ctx.assetNames();
    throw new RenderError(
      `no figure is named "${name}"${suggest(name, known)}; scene_library {"assets": "${name.replace(/_/g, " ")}"} finds figures by what they show`,
      "figure",
    );
  }
  return assetOf(name, pin.version, `the figure "${name}"`, "figure") as Figure;
}

/** Each figure's systems, by part key, from its head. */
const systemsOf = new WeakMap<Figure, ReadonlyMap<string, string>>();

function systemOf(fig: Figure, key: string): string | undefined {
  let systems = systemsOf.get(fig);
  if (systems === undefined) {
    systems = new Map(fig.parts.map((p) => [p.key, p.system ?? ""]));
    systemsOf.set(fig, systems);
  }
  return systems.get(key);
}

// ----- Drawing -------------------------------------------------------------------

const VALVE = "#ece0bf";
const VALVE_CUT = "#f8f1de";
const LUNG_CUT = "#f8d2cd";
const URINARY = "#ecd9a8";
// A joint's cartilage, pearly blue-white, as anatomy plates paint it.
const CARTILAGE = "#c9dfe6";
const TOOTH = "#f4f0e4";

/** Each system's color, from the palette. */
export const SYSTEMS: Readonly<Record<string, string>> = {
  muscle: PALETTE.red!,
  oxygenated: PALETTE.red!,
  deoxygenated: PALETTE.blue!,
  coronary: PALETTE.orange!,
  vein: PALETTE["blue-dark"]!,
  bone: PALETTE["gold-light"]!,
  // The skeleton behind an organ system, to place it by, drawn faint
  // (CONTEXT): a neutral gray, never bone's cream, which at low opacity
  // over a dark page reads olive. A neutral shows the page through it in
  // either theme.
  context: PALETTE["gray-light"]!,
  // Enamel, whiter than bone.
  tooth: TOOTH,
  cartilage: CARTILAGE,
  nerve: PALETTE.yellow!,
  organ: PALETTE.pink!,
  gland: PALETTE.gold!,
  fat: PALETTE.gold!,
  // Valves are pale fibrous tissue, seen against the heart's own red,
  // never against the page.
  valve: VALVE,
  lung: PALETTE["red-light"]!,
  airway: PALETTE["blue-light"]!,
  kidney: PALETTE["red-dark"]!,
  urinary: URINARY,
  gut: PALETTE["pink-light"]!,
  colon: PALETTE["orange-light"]!,
  bile: PALETTE.green!,
  spleen: PALETTE["purple-dark"]!,
  // The brain's lobes, each its own color, as textbooks draw them.
  frontal: PALETTE["blue-light"]!,
  parietal: PALETTE["yellow-light"]!,
  temporal: PALETTE["green-light"]!,
  occipital: PALETTE["pink-light"]!,
  cerebellum: PALETTE["purple-light"]!,
  brainstem: PALETTE["orange-light"]!,
  white_matter: "#efe7dc",
  liver: "#a8513f",
  ligament: "#efe3d0",
  // The knee's menisci, fibrocartilage, a deeper blue-gray than the
  // joint's cartilage; its ligaments and tendons silver-white.
  meniscus: "#8fb4c6",
  tendon: "#dde1e8",
  // The eye's tissues, as an eye's section is drawn.
  sclera: "#f1ece4",
  cornea: "#cfe6f2",
  humor: "#e3eff4",
  iris: "#5f86b5",
  lens: "#f3e7bd",
  choroid: "#7d3b34",
  retina: "#e8907a",
  // The reproductive organs.
  gonad: PALETTE["purple-light"]!,
  duct: PALETTE["yellow-light"]!,
  prostate: PALETTE["pink-light"]!,
  erectile: PALETTE["red-light"]!,
  erectile_spongy: PALETTE["pink"]!,
  zone_peripheral: PALETTE["blue-light"]!,
  zone_transition: PALETTE["green-light"]!,
  zone_central: PALETTE["orange-light"]!,
  uterus: PALETTE["pink-light"]!,
  uterus_lower: PALETTE.pink!,
  cervix: PALETTE["pink-dark"]!,
  os: PALETTE["purple-dark"]!,
  tube: PALETTE["orange-light"]!,
  breast_lobe: PALETTE["pink-light"]!,
  milk_duct: PALETTE.orange!,
  areola: "#b9786a",
  nipple: "#9c5a4e",
  // Skin, as the outer ear is.
  skin: "#e7b49c",
  // The front of the eye and the back, as the Atlas parts them.
  ciliary: PALETTE["orange-dark"]!,
  drain: PALETTE.teal!,
  conjunctiva: "#f2d4cf",
  macula: PALETTE.gold!,
  fovea: PALETTE["orange-dark"]!,
  disc: "#f6e6bd",
  // The brain inside: gray matter, the fluid spaces, and the plexus
  // that makes the fluid.
  gray_matter: "#c9a7a3",
  csf: "#9fc9e3",
  choroid_plexus: "#c4626a",
  // The deep structures, each its own color, as textbooks draw them.
  caudate: PALETTE["blue-light"]!,
  putamen: PALETTE["pink-light"]!,
  pallidus: PALETTE["purple-light"]!,
  thalamus: PALETTE["green-light"]!,
  hippocampus: PALETTE["yellow-light"]!,
  amygdala: PALETTE["orange-light"]!,
  // The nephron's segments, in the hues the Human Reference Atlas
  // gives them, so a figure and its source read alike.
  corpuscle: "#e59aa8",
  proximal_tubule: PALETTE.blue!,
  thin_limb: PALETTE["purple-light"]!,
  thick_limb: PALETTE["green-dark"]!,
  macula_densa: PALETTE["orange-dark"]!,
  distal_tubule: PALETTE["green-light"]!,
  connecting_tubule: "#d9e3a5",
  collecting_duct: "#c4a888",
  // Inside the renal corpuscle.
  filtrate: "#efe6cf",
  blood: "#f0c4c4",
  red_cell: "#c8453f",
  arteriole: PALETTE.pink!,
  mesangium: PALETTE["yellow-light"]!,
  capsule: "#e7a0b8",
  podocyte: PALETTE.teal!,
  endothelium: "#e88f9a",
  granular: PALETTE["orange-light"]!,
  // Inside a liver lobule.
  hepatocyte: "#dcb6dc",
  sinusoid: "#f0c4c4",
  disse: "#f3ecd0",
  kupffer: "#6cc3d9",
  stellate: "#b874b5",
  stroma: "#ece3c8",
  portal: "#a9c8e8",
  artery_wall: PALETTE["red-light"]!,
  bile_duct: PALETTE.green!,
  progenitor: PALETTE["green-light"]!,
  smooth_muscle: "#e5866f",
  fibroblast: PALETTE["yellow-light"]!,
  // Inside a pulmonary alveolus.
  septum: "#f5e6de",
  capillary: "#e39a86",
  pneumocyte_1: "#efc6ba",
  pneumocyte_2: PALETTE.teal!,
  myofibroblast: PALETTE.gold!,
  pericyte: PALETTE.green!,
  // Inside a villus of the small intestine.
  enterocyte: PALETTE["teal-dark"]!,
  goblet: "#f1ead2",
  tuft: PALETTE["blue-light"]!,
  endocrine: PALETTE.purple!,
  immune: "#bfe3df",
};

/** A cut face's color, by system: paler than the part, as cut tissue is. */
const SECTIONS: Readonly<Record<string, string>> = {
  muscle: PALETTE["red-light"]!,
  oxygenated: PALETTE["red-light"]!,
  deoxygenated: PALETTE["blue-light"]!,
  vein: PALETTE["blue-light"]!,
  valve: VALVE_CUT,
  // A paler shade of the lung's own pink, as cut lung is.
  lung: LUNG_CUT,
  airway: PALETTE.white!,
};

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

/** Chaikin's corner cutting on a closed loop, twice. */
function smoothLoop(pts: readonly Vec[]): Vec[] {
  let p: readonly Vec[] = pts;
  for (let r = 0; r < 2; r++) {
    const q: Vec[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      q.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    p = q;
  }
  return p as Vec[];
}

/**
 * Each figure's loops decoded and smoothed, in its pixels, by their
 * encoding: a figure is drawn every frame, and its loops never change.
 */
const loops = new WeakMap<Figure, Map<string, readonly Vec[]>>();

function loopOf(fig: Figure, enc: string): readonly Vec[] {
  let byEnc = loops.get(fig);
  if (byEnc === undefined) {
    byEnc = new Map();
    loops.set(fig, byEnc);
  }
  let pts = byEnc.get(enc);
  if (pts === undefined) {
    pts = smoothLoop(decodeLoop(enc));
    byEnc.set(enc, pts);
  }
  return pts;
}

/**
 * Each part's paths at the size last drawn, by its loops: a figure is
 * drawn every frame, mostly at one size.
 */
const shapes = new WeakMap<
  readonly string[],
  { readonly size: number; readonly at: Vec; readonly path: P.Path }
>();

const props = z.object({
  /** A figure's name: "heart". */
  figure: z.string(),
  /** The figure's width, in scene units; its height follows. */
  size: z.number().positive().default(6),
  /** Where its middle is, in scene units. */
  at: z.tuple([z.number(), z.number()]).default([0, 0]),
  /**
   * Which of the body's sides, for a figure drawn for each (a knee, a
   * hand, a foot): the right unless said. A figure there is one of refuses it.
   */
  side: z.enum(["right", "left"]).optional(),
  /** Parts drawn in full while the rest fade back, by key. */
  highlight: z.array(z.string()).optional(),
  /** Parts left out, by key. */
  hide: z.array(z.string()).optional(),
  /** A part's color in place of its system's, by key. */
  colors: z.record(z.string(), z.string()).optional(),
});

type Props = z.infer<typeof props>;

/**
 * How far a part that isn't highlighted fades: it is drawn at this
 * opacity, so the page shows through it in either theme. Mixed toward
 * the dark background, as it once was, a faded part went darker on a
 * light page, not paler.
 */
const FADED = 0.38;

/**
 * How faint a figure's context is, the skeleton behind an organ system:
 * there to place the organs by, never to be read for itself, unless
 * highlighted.
 */
const CONTEXT = 0.22;

/**
 * The side of a figure a node draws: the left's own drawing, or the
 * figure's, which is the right's or its only one.
 */
function sideOf(fig: Figure, side: Props["side"], name: string): FigureDrawing {
  if (side !== undefined && fig.body.left === undefined) {
    throw new RenderError(
      `${name} is drawn one way only, so it takes no side; scene_library {"assets": "${name.replace(/_/g, " ")} left"} finds the figures drawn for each side, which say "sides right, left"`,
      "side",
    );
  }
  return side === "left" ? fig.body.left! : fig.body;
}

/**
 * A figure's parts for an error: all of them where they are few, and
 * those sharing a word with the key asked for where they are many, as
 * the skeleton's 220.
 */
function partsLike(key: string, keys: readonly string[]): string {
  if (keys.length <= 30) {
    return `its parts are ${keys.join(", ")}`;
  }
  const common = new Set(["right", "left", "of", "bone"]);
  const words = key.split("_").filter((w) => !common.has(w));
  const like = keys
    .filter((k) => words.some((w) => k.split("_").includes(w)))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const count = `its ${keys.length} parts are too many to list here; the anatomy guide says how they are keyed`;
  return like.length === 0
    ? count
    : `${count}; those like it are ${like.slice(0, 16).join(", ")}${like.length > 16 ? `, and ${like.length - 16} more` : ""}`;
}

function draw(p: Props, ctx: RenderContext): Element[] {
  const whole = figureOf(p.figure, ctx);
  const fig = sideOf(whole, p.side, p.figure);
  const keys = fig.parts.map((part) => part.key);
  const named: [string, readonly string[] | undefined][] = [
    ["highlight", p.highlight],
    ["hide", p.hide],
    ["colors", p.colors === undefined ? undefined : Object.keys(p.colors)],
  ];
  for (const [prop, list] of named) {
    for (const key of list ?? []) {
      if (!keys.includes(key)) {
        throw new RenderError(
          `${p.figure} has no part "${key}"${suggest(key, keys)}; ${partsLike(key, keys)}`,
          prop,
        );
      }
    }
  }
  const s = p.size / fig.width;
  const [ax, ay] = p.at;
  const place = (pt: Vec): Vec => [
    ax + (pt[0] - fig.width / 2) * s,
    ay + (fig.height / 2 - pt[1]) * s,
  ];
  const shape = (loops: readonly string[]): P.Path => {
    const made = shapes.get(loops);
    if (
      made !== undefined &&
      made.size === p.size &&
      made.at[0] === ax &&
      made.at[1] === ay
    ) {
      return made.path;
    }
    const path = loops.flatMap((enc) =>
      P.polyline(loopOf(whole, enc).map(place), true),
    );
    shapes.set(loops, { size: p.size, at: [ax, ay], path });
    return path;
  };
  const hidden = new Set(p.hide ?? []);
  const lit = p.highlight === undefined ? null : new Set(p.highlight);
  const width = Math.max(0.012, p.size * 0.0028);
  const out: Element[] = [];
  for (const part of fig.parts) {
    if (hidden.has(part.key)) {
      continue;
    }
    const system = systemOf(whole, part.key) ?? "";
    const asked = p.colors?.[part.key];
    const base =
      asked !== undefined
        ? (PALETTE[asked] ?? asked)
        : (SYSTEMS[system] ?? PALETTE.red!);
    const faded = lit !== null && !lit.has(part.key);
    const opacity =
      system === "context" && lit?.has(part.key) !== true
        ? CONTEXT
        : faded
          ? FADED
          : 1;
    const tones = tonesOf(base);
    const outline = shape(part.d);
    // A body's colors are its own, as skin's are: every part keeps them
    // in every theme, its dark outline holding its edge on a light page.
    // Restated, pale tissue turns dark (bone olive, a valve black).
    const own = { trueColor: true };
    out.push(
      group({ key: part.key, ...(opacity < 1 ? { opacity } : {}) }, [
        path(outline, { key: "fill", ...own, fill: tones.base, stroke: null }),
        ...(part.shadow.length === 0
          ? []
          : [
              path(shape(part.shadow), {
                key: "shadow",
                ...own,
                fill: tones.shade,
                stroke: null,
              }),
            ]),
        ...(part.light.length === 0
          ? []
          : [
              path(shape(part.light), {
                key: "light",
                ...own,
                fill: tones.lit,
                stroke: null,
              }),
            ]),
        ...(part.section === undefined || part.section.length === 0
          ? []
          : [
              path(shape(part.section), {
                key: "section",
                ...own,
                fill: SECTIONS[system] ?? tones.lit,
                stroke: edgeOf(tones.base),
                width: width * 0.6,
              }),
            ]),
        path(outline, {
          key: "outline",
          ...own,
          fill: null,
          stroke: edgeOf(tones.base),
          width,
        }),
      ]),
    );
  }
  return out;
}

export const Anatomy = component({
  describe: `The body, from real anatomy. Each part is shaded and outlined in its system's color (muscle and arteries red, veins blue, coronary arteries orange), size units wide, its middle at "at". figure names a figure by its name, as scene_library {"assets": "…"} finds them, with their parts. highlight draws the parts it names in full and fades the rest; hide leaves parts out; colors gives a part another color. Its parts are keyed, so "heart.left_coronary_artery" can be labeled with Callouts, focused and pulsed. side, "right" or "left", picks the body's side of a figure drawn for each, as a knee, a hand or a foot, each from that side's own anatomy; the right unless said. A story that draws a figure credits its sources (BodyParts3D, © DBCLS, or the Human Reference Atlas; CC BY 4.0) by itself.`,
  props,
  render: (p: Props, ctx) => draw(p, ctx),
  // Asked only once the figure has drawn, so it has come; a figure that
  // could not be drawn holds a square.
  bounds: (p: Props, ctx) => {
    let entry: FigureDrawing | undefined;
    try {
      const body = figureOf(p.figure, ctx).body;
      entry = p.side === "left" ? (body.left ?? body) : body;
    } catch {
      entry = undefined;
    }
    const h =
      entry === undefined ? p.size : (p.size * entry.height) / entry.width;
    const [x, y] = p.at;
    return [x - p.size / 2, y - h / 2, x + p.size / 2, y + h / 2];
  },
});
