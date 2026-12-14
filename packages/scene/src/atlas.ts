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
 * Figures are data, loaded only when a story draws one: each host says
 * once how a figure reaches it (setFigureLoader), as it does a script's
 * fonts, and a figure asked for before it has come makes the picture
 * wait (PendingError), never draw without it.
 *
 * The figures are CC BY 4.0 (anatomy/NOTICE): BodyParts3D, © The
 * Database Center for Life Science. A story that draws one carries the
 * credit (CREDITS), by its source.
 *
 * Part keys and figure names are identity: a committed story names
 * them, and transitions match on them, so they never change.
 */

import { tonesOf } from "./anatomy.ts";
import { FIGURES, FIGURE_NAMES } from "./atlas-index.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { edgeOf, group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { PendingError, onRetryFailed } from "./shape.ts";
import { suggest } from "./suggest.ts";

export { FIGURES, FIGURE_NAMES };

/** A figure, as scripts/anatomy.ts writes it. */
export interface Figure extends FigureSide {
  readonly name: string;
  readonly title: string;
  readonly view: string;
  /** Whose meshes it was drawn from (CREDITS). */
  readonly source: "bodyparts3d" | "hra";
  /**
   * A figure drawn for each side of the body, as a knee: the left, from
   * the left's own meshes, with the same parts by key. The figure's own
   * size and parts are the right's.
   */
  readonly left?: FigureSide;
}

/** One side's drawing of a figure, or a figure's only one. */
export interface FigureSide {
  /** Its image's size, in the pixels its loops are drawn in, y down. */
  readonly width: number;
  readonly height: number;
  readonly parts: readonly FigurePart[];
}

export interface FigurePart {
  readonly key: string;
  /** What a patient calls it. */
  readonly name: string;
  /** Which color it takes (SYSTEMS). */
  readonly system: string;
  /** Its FMA concepts, for whoever wants the anatomist's term. */
  readonly fma: readonly string[];
  /** Its outline's loops, encoded; holes are loops wound the other way. */
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
  /** In a cutaway, where its plane cuts the part: its cut face. */
  readonly section?: readonly string[];
}

/**
 * What a story that draws a figure credits, by CC BY 4.0's terms, as a
 * source of its own (core's SourceEntry), by the source the figure was
 * drawn from: the player lists it among the story's sources, by its id
 * here, whether or not the story cites it.
 */
export const CREDITS = {
  bodyparts3d: {
    title: "BodyParts3D",
    by: "The Database Center for Life Science",
    url: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/",
    note: "the anatomy figures, adapted; CC BY 4.0",
  },
  hra: {
    title: "Human Reference Atlas, 3D reference organs",
    by: "HuBMAP, NIH Common Fund",
    url: "https://humanatlas.io/3d-reference-library",
    note: "the anatomy figures, adapted; CC BY 4.0",
  },
} as const;

/**
 * The credits a story's beats owe, by source id: one for each source of
 * a figure they name. A name with no figure owes nothing.
 */
export function anatomyCredits(
  beats: readonly unknown[],
): [keyof typeof CREDITS, (typeof CREDITS)[keyof typeof CREDITS]][] {
  const json = JSON.stringify(beats);
  if (!json.includes('"use":"Anatomy"')) {
    return [];
  }
  const owed = new Set<keyof typeof CREDITS>();
  for (const m of json.matchAll(/"figure":"([^"]+)"/g)) {
    const source = FIGURES[m[1]!]?.source;
    if (source !== undefined) {
      owed.add(source);
    }
  }
  return [...owed].sort().map((id) => [id, CREDITS[id]]);
}

// ----- Loading -----------------------------------------------------------------

/** How a host gets a figure by its name: undefined for none by that name. */
export type FigureLoader = (
  name: string,
) => Figure | undefined | Promise<Figure | undefined>;

type FigureState =
  | { readonly figure: Figure }
  | { readonly loading: Promise<unknown> }
  | { readonly missing: true }
  | { readonly failed: string };

let loader: FigureLoader | null = null;
const figures = new Map<string, FigureState>();

/** Says how this host gets figures, and forgets what came before. */
export function setFigureLoader(load: FigureLoader): void {
  loader = load;
  figures.clear();
}

// A figure that failed to come is asked for again at the next real need
// for it, as a font is (Shaper's retryFailed): until then the story
// says it could not be loaded.
onRetryFailed(() => {
  let any = false;
  for (const [name, state] of figures) {
    if ("failed" in state) {
      figures.delete(name);
      any = true;
    }
  }
  return any;
});

/**
 * The figure by its name, if it has come; throws PendingError while it
 * comes, and a RenderError, in words, for a name with no figure or one
 * that failed to come.
 */
export function figureOf(name: string): Figure {
  let state = figures.get(name);
  if (state === undefined) {
    if (!FIGURE_NAMES.includes(name)) {
      throw new RenderError(
        `no figure is named "${name}"${suggest(name, FIGURE_NAMES)}; the figures are ${FIGURE_NAMES.join(", ")}`,
        "figure",
      );
    }
    if (loader === null) {
      throw new RenderError("this host draws no anatomy figures", "figure");
    }
    try {
      const got = loader(name);
      if (got instanceof Promise) {
        const loading = got.then(
          (figure) =>
            figures.set(
              name,
              figure === undefined ? { missing: true } : { figure },
            ),
          (err: unknown) =>
            figures.set(name, {
              failed: err instanceof Error ? err.message : String(err),
            }),
        );
        state = { loading };
      } else {
        state = got === undefined ? { missing: true } : { figure: got };
      }
    } catch (err) {
      state = { failed: err instanceof Error ? err.message : String(err) };
    }
    figures.set(name, state);
  }
  if ("figure" in state) {
    return state.figure;
  }
  if ("loading" in state) {
    throw new PendingError(state.loading, `the figure "${name}"`);
  }
  if ("missing" in state) {
    throw new RenderError(`the figure "${name}" could not be found`, "figure");
  }
  throw new RenderError(
    `the figure "${name}" could not be loaded: ${state.failed}`,
    "figure",
  );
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
  // The eye's tissues, as an eye's section is drawn.
  sclera: "#f1ece4",
  cornea: "#cfe6f2",
  humor: "#e3eff4",
  iris: "#5f86b5",
  lens: "#f3e7bd",
  choroid: "#7d3b34",
  retina: "#e8907a",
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

/** How far a part that isn't highlighted fades toward the background. */
const FADE = 0.62;

/** The figures drawn for each side, by name, for an error to list. */
const SIDED = FIGURE_NAMES.filter((n) => FIGURES[n]!.left !== undefined);

/**
 * The side of a figure a node draws: the left's own drawing, or the
 * figure's, which is the right's or its only one.
 */
function sideOf(fig: Figure, side: Props["side"], name: string): FigureSide {
  if (side !== undefined && fig.left === undefined) {
    throw new RenderError(
      `${name} is drawn one way only, so it takes no side; the figures drawn for each side are ${SIDED.join(", ")}`,
      "side",
    );
  }
  return side === "left" ? fig.left! : fig;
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

function draw(p: Props): Element[] {
  const whole = figureOf(p.figure);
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
  const bg = PALETTE.background!;
  const hidden = new Set(p.hide ?? []);
  const lit = p.highlight === undefined ? null : new Set(p.highlight);
  const width = Math.max(0.012, p.size * 0.0028);
  const out: Element[] = [];
  for (const part of fig.parts) {
    if (hidden.has(part.key)) {
      continue;
    }
    const asked = p.colors?.[part.key];
    const base =
      asked !== undefined
        ? (PALETTE[asked] ?? asked)
        : (SYSTEMS[part.system] ?? PALETTE.red!);
    const faded = lit !== null && !lit.has(part.key);
    const tones = tonesOf(faded ? mix(base, bg, FADE) : base);
    const outline = shape(part.d);
    // A body's colors are its own, as skin's are: every part keeps them
    // in every theme, its dark outline holding its edge on a light page.
    // Restated, pale tissue turns dark (bone olive, a valve black).
    const own = { trueColor: true };
    out.push(
      group({ key: part.key }, [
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
                fill: faded
                  ? mix(SECTIONS[part.system] ?? tones.lit, bg, FADE)
                  : (SECTIONS[part.system] ?? tones.lit),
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
  describe: `The body, from real anatomy. Each part is shaded and outlined in its system's color (muscle and arteries red, veins blue, coronary arteries orange), size units wide, its middle at "at". figure names one of the figures the anatomy guide lists, with its parts. highlight draws the parts it names in full and fades the rest; hide leaves parts out; colors gives a part another color. Its parts are keyed, so "heart.left_coronary_artery" can be labeled with Callouts, focused and pulsed. side, "right" or "left", picks the body's side of a figure drawn for each, as a knee, a hand or a foot, each from that side's own anatomy; the right unless said. A story that draws a figure credits BodyParts3D, © DBCLS, CC BY 4.0, by itself.`,
  props,
  render: (p: Props) => draw(p),
  bounds: (p: Props) => {
    const figure = FIGURES[p.figure];
    const entry = p.side === "left" ? (figure?.left ?? figure) : figure;
    const h =
      entry === undefined ? p.size : (p.size * entry.height) / entry.width;
    const [x, y] = p.at;
    return [x - p.size / 2, y - h / 2, x + p.size / 2, y + h / 2];
  },
});
