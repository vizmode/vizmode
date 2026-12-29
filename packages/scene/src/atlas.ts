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
import type { Pose } from "./figure-motion.ts";
import { comeTo, flowed, posed, posesAt } from "./figure-motion.ts";
import type {
  Figure,
  FigureDrawing,
  FigurePart,
  MotionProp,
  MovingPiece,
} from "./figure.ts";
import { FIGURE_MOTIONS, MOTION_SEARCH, decodeLoop } from "./figure.ts";

export type {
  Figure,
  FigureBody,
  FigureDrawing,
  FigurePart,
} from "./figure.ts";
export { decodeLoop, partShares } from "./figure.ts";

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
  // A space with bone round it, as the canal in a vertebra: a tint the
  // page shows through in either theme, since nothing is there (SPACE).
  space: PALETTE.teal!,
  // Enamel, whiter than bone.
  tooth: TOOTH,
  // The teeth by kind, where a figure tells them apart.
  incisor: TOOTH,
  canine: "#f0cfa0",
  premolar: "#b9d8c2",
  molar: "#a9c4e4",
  cartilage: CARTILAGE,
  nerve: PALETTE.yellow!,
  organ: PALETTE.pink!,
  gland: PALETTE.gold!,
  fat: PALETTE.gold!,
  // Valves are pale fibrous tissue, seen against the heart's own red,
  // never against the page.
  valve: VALVE,
  // The wall between the ventricles, told apart from either's.
  ventricular_septum: PALETTE.purple!,
  // A spinal disk's soft center, in its ring of cartilage.
  disk_center: PALETTE.gold!,
  turbinate: PALETTE["pink-light"]!,
  // The nasal septum's bone, told from the skull behind it.
  vomer: PALETTE["orange-light"]!,
  lung: PALETTE["red-light"]!,
  airway: PALETTE["blue-light"]!,
  // The pleura round a lung, told from the lung and the page.
  lining: PALETTE.teal!,
  kidney: PALETTE["red-dark"]!,
  urinary: URINARY,
  // The renal pelvis, against the fat of the kidney's sinus.
  renal_pelvis: PALETTE.teal!,
  gut: PALETTE["pink-light"]!,
  colon: PALETTE["orange-light"]!,
  // What is swallowed, against the gut's pink.
  food: PALETTE.gold!,
  // The stomach's acid, and what an antacid has made of it, neutral.
  acid: PALETTE.yellow!,
  antacid: PALETTE["blue-light"]!,
  // Hormones the brain calls for: what each gland sends, its own color.
  crh: PALETTE.purple!,
  acth: PALETTE.blue!,
  cortisol: PALETTE.orange!,
  trh: PALETTE.purple!,
  tsh: PALETTE.blue!,
  t4: PALETTE.green!,
  t4_pill: PALETTE["green-light"]!,
  // A clot from the leg, and the blood that gets to each lung.
  clot: PALETTE["red-dark"]!,
  blood_to_left_lung: PALETTE["blue-light"]!,
  blood_to_right_lung: PALETTE["blue-light"]!,
  // The gut's microbes, what comes to them and what they make of it, and
  // what the gut and the brain say to each other.
  gut_microbes: PALETTE.green!,
  fiber: PALETTE["yellow-dark"]!,
  fatty_acids: PALETTE.red!,
  vitamins: PALETTE.blue!,
  gut_signals: PALETTE.purple!,
  brain_signals: PALETTE.teal!,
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
  pupil: "#14161a",
  // The fibers that hold the lens, where they are what is shown.
  zonule: "#7d4fb0",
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
  // A joint's fluid, as the brain's is drawn.
  joint_fluid: "#9fc9e3",
  choroid_plexus: "#c4626a",
  // The deep structures, each its own color, as textbooks draw them.
  caudate: PALETTE["blue-light"]!,
  putamen: PALETTE["pink-light"]!,
  pallidus: PALETTE["purple-light"]!,
  thalamus: PALETTE["green-light"]!,
  hippocampus: PALETTE["yellow-light"]!,
  // Dark, as its name says, and still told from a dark background.
  substantia_nigra: "#85708c",
  red_nucleus: PALETTE.red!,
  subthalamic: PALETTE.orange!,
  // The brain's areas, by what each does.
  movement: PALETTE.red!,
  touch: PALETTE.orange!,
  speech: PALETTE["purple-dark"]!,
  language: PALETTE.purple!,
  hearing: PALETTE.teal!,
  sight: PALETTE.pink!,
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
  // What runs through it, pale enough to show on every one of them.
  water: "#d8f0ff",
  salt: "#ffb52e",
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
  /**
   * Counts a beating heart's beats, four counts to each: 0 filling,
   * 1 the atria have squeezed, 2 every valve shut, 3 the ventricles have
   * squeezed, 4 as at 0.
   */
  heartbeat: z.number().default(0),
  breath: z.number().default(0),
  swallow: z.number().default(0),
  bend: z.number().default(0),
  focus: z.number().default(0),
  pupil: z.number().default(0),
  urine: z.number().default(0),
  digest: z.number().default(0),
  reflux: z.number().default(0),
  stress: z.number().default(0),
  thyroid: z.number().default(0),
  microbes: z.number().default(0),
  embolism: z.number().default(0),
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

/** How faint a space is, unless highlighted: the page shows through it. */
const SPACE = 0.3;

/** The systems drawn faintly, which a highlight draws in full. */
const FAINT: Readonly<Record<string, number>> = {
  context: CONTEXT,
  space: SPACE,
};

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

/** The props that move a figure, each its own figures'. */
const MOTION_PROPS = Object.keys(FIGURE_MOTIONS) as MotionProp[];

/** A drawing's loops by the layer they are painted in. */
type Loops = Pick<FigurePart, "d" | "section"> &
  Partial<Pick<FigurePart, "shadow" | "light">>;
/** And its paths. */
type Paths = Readonly<Record<(typeof LAYERS)[number], P.Path>>;

/** Each moving piece's paths, while its pose is what it was. */
const moved = new WeakMap<
  MovingPiece,
  {
    readonly pose: Pose;
    readonly size: number;
    readonly at: Vec;
    readonly paths: Paths;
  }
>();

/** No loops, for a layer a drawing hasn't. */
const NONE: readonly string[] = [];

const LAYERS = ["d", "shadow", "light", "section"] as const;

function draw(p: Props, ctx: RenderContext): Element[] {
  const whole = figureOf(p.figure, ctx);
  const fig = sideOf(whole, p.side, p.figure);
  // What a motion carries is drawn as a part is, and named like one.
  const carries = fig.motion?.carries ?? [];
  const all = [...fig.parts, ...carries];
  const flows = fig.motion?.flows ?? [];
  const keys = [...new Set([...all, ...flows].map((part) => part.key))];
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
  const { motion } = fig;
  for (const prop of MOTION_PROPS) {
    if (p[prop] !== 0 && motion?.prop !== prop) {
      throw new RenderError(
        `${p.figure} has no ${prop}${motion === undefined ? "" : `; what moves it is "${motion.prop}"`}; scene_library {"assets": "${MOTION_SEARCH[prop]}"} finds a figure that does`,
        prop,
      );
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
  const count = motion === undefined ? 0 : p[motion.prop];
  const going = motion !== undefined && comeTo(motion, count) !== 0;
  const poses = going ? posesAt(motion, count) : [];
  const layered = (
    of: (loops: readonly string[]) => P.Path,
    q: Loops,
  ): Paths => ({
    d: of(q.d),
    shadow: of(q.shadow ?? NONE),
    light: of(q.light ?? NONE),
    section: of(q.section ?? NONE),
  });
  /** A moving piece's paths where its warp has taken it. */
  const posedOf = (q: MovingPiece): Paths => {
    const pose = poses[q.warp]!;
    const made = moved.get(q);
    if (
      made?.pose === pose &&
      made.size === p.size &&
      made.at[0] === ax &&
      made.at[1] === ay
    ) {
      return made.paths;
    }
    const paths = layered(
      (loops) =>
        loops.flatMap((enc) =>
          P.polyline(smoothLoop(posed(pose, enc)).map(place), true),
        ),
      q,
    );
    moved.set(q, { pose, size: p.size, at: [ax, ay], paths });
    return paths;
  };
  /** The parts from the back forward, and the paths of each one's pieces. */
  const drawn: {
    key: string;
    pieces: () => readonly Paths[];
    fine?: true;
  }[] = going
    ? motion.parts.map(({ key, pieces }) => ({
        key,
        pieces: () =>
          pieces?.map(posedOf) ?? [
            layered(
              shape,
              all.find((part) => part.key === key)!,
            ),
          ],
      }))
    : all.map((part) => ({
        key: part.key,
        pieces: () => [layered(shape, part)],
      }));
  if (going) {
    // What goes several ways, as a hormone to two glands, is one part.
    for (const key of new Set(flows.map((flow) => flow.key))) {
      drawn.push({
        key,
        fine: true,
        pieces: () => [
          {
            d: flows
              .filter((flow) => flow.key === key)
              .flatMap((flow) => flowed(motion, flow, count))
              .flatMap((l) => P.polyline(l.map(place), true)),
            shadow: [],
            light: [],
            section: [],
          },
        ],
      });
    }
  }
  const hidden = new Set(p.hide ?? []);
  const lit = p.highlight === undefined ? null : new Set(p.highlight);
  const width = Math.max(0.012, p.size * 0.0028);
  const out: Element[] = [];
  for (const part of drawn) {
    if (hidden.has(part.key)) {
      continue;
    }
    const system =
      systemOf(whole, part.key) ??
      [...carries, ...flows].find((c) => c.key === part.key)?.system ??
      "";
    const asked = p.colors?.[part.key];
    const base =
      asked !== undefined
        ? (PALETTE[asked] ?? asked)
        : (SYSTEMS[system] ?? PALETTE.red!);
    const faded = lit !== null && !lit.has(part.key);
    const opacity =
      (lit?.has(part.key) === true ? undefined : FAINT[system]) ??
      (faded ? FADED : 1);
    const tones = tonesOf(base);
    // A body's colors are its own, as skin's are: every part keeps them
    // in every theme, its dark outline holding its edge on a light page.
    // Restated, pale tissue turns dark (bone olive, a valve black).
    const own = { trueColor: true };
    out.push(
      group(
        { key: part.key, ...(opacity < 1 ? { opacity } : {}) },
        part.pieces().flatMap(({ d, shadow, light, section }, i) => {
          const key = (name: string) => (i === 0 ? name : `${name}_${i + 1}`);
          return [
            path(d, {
              key: key("fill"),
              ...own,
              fill: tones.base,
              stroke: null,
            }),
            ...(shadow.length === 0
              ? []
              : [
                  path(shadow, {
                    key: key("shadow"),
                    ...own,
                    fill: tones.shade,
                    stroke: null,
                  }),
                ]),
            ...(light.length === 0
              ? []
              : [
                  path(light, {
                    key: key("light"),
                    ...own,
                    fill: tones.lit,
                    stroke: null,
                  }),
                ]),
            ...(section.length === 0
              ? []
              : [
                  path(section, {
                    key: key("section"),
                    ...own,
                    fill: SECTIONS[system] ?? tones.lit,
                    stroke: edgeOf(tones.base),
                    width: width * 0.6,
                  }),
                ]),
            path(d, {
              key: key("outline"),
              ...own,
              fill: null,
              stroke: edgeOf(tones.base),
              width: part.fine === true ? width * 0.5 : width,
            }),
          ];
        }),
      ),
    );
  }
  return out;
}

export const Anatomy = component({
  describe: `The body, from real anatomy. Each part is shaded and outlined in its system's color (muscle and arteries red, veins blue, coronary arteries orange), size units wide, its middle at "at". figure names a figure by its name, as scene_library {"assets": "…"} finds them, with their parts. highlight draws the parts it names in full and fades the rest; hide leaves parts out; colors gives a part another color. Its parts are keyed, so "heart.left_coronary_artery" can be labeled with Callouts, focused and pulsed. side, "right" or "left", picks the body's side of a figure drawn for each, as a knee, a hand or a foot, each from that side's own anatomy; the right unless said. heartbeat moves a heart that beats ("heart_chambers", "heart_left_side"), four counts a beat: 0 filling, 1 the atria have squeezed, 2 every valve shut, 3 the ventricles have squeezed, 4 as at 0. breath moves the chest ("chest_inside"), two counts a breath: 0 out, 1 the deepest breath in, 2 out again. swallow sends food down the gullet ("esophagus", "digestive_system"), four counts a swallow: 1 in at the top, 2 halfway, 3 at the stomach, 4 in it. bend bends a joint ("knee_hinge", "elbow_hinge", and "elbow_muscles" with the muscles that pull it): 0 hanging, 1 at a right angle, 2 as far as it goes. focus turns an eye from far to near ("eye_focus"): 0 far, 1 the ciliary muscle tight and the fibers slack, 2 near, the lens round. pupil opens one ("eye_pupil"): 0 in bright light, 1 in the dark. urine follows a day's water through a kidney's tubule ("nephron"), six counts: 1 filtered, 2 past the proximal tubule, 3 at the bottom of the loop, 4 up out of it, 5 in the collecting duct, 6 what is left, as urine. digest follows a meal in the stomach ("stomach"), seven counts: 1 in, 2, 3 and 4 a wave each that lets one spoonful through and throws the rest back, 5 and 6 the duodenum shoves it on and back, 7 a wave takes it to the duodenum's end. reflux sends the stomach's acid up the gullet ("acid_reflux"), six counts: 1 the ring at the stomach's door open and acid up, 2 down again, 3 an antacid has neutralized it, 4 it has worn off, 5 a proton pump inhibitor has stopped most of it being made, 6 the ring open again, and little acid up. stress follows the stress hormones ("stress_hormones"), four counts: 1 CRH on its way from the hypothalamus to the pituitary, 2 ACTH from there to both adrenal glands, 3 cortisol up the blood to the brain, 4 with cortisol there, little CRH and ACTH. thyroid follows the thyroid's ("thyroid_hormones"), six counts: 1 TRH, 2 TSH, 3 T4 up the blood, 4 with T4 there, little TRH and TSH, 5 the thyroid underactive, little T4 and much TSH, 6 thyroid hormone taken as a pill, TSH down. microbes shows the gut's ("gut_microbiome"), six counts: 1 living in the colon, 2 fiber comes, 3 they ferment it, 4 what they made goes out through the wall, 5 signals up the vagus nerve to the brain, 6 its answer down. embolism follows a clot from the leg to the lung ("pulmonary_embolism"), six counts: 1 grown in the thigh's deep vein, 2 part of it broken off and up the great vein, 3 in the heart's right side, 4 lodged in the right lung's artery, 5 blood reaching the left lung and not past the clot, 6 the clot dissolved. A story that draws a figure credits its sources (BodyParts3D, © DBCLS, or the Human Reference Atlas; CC BY 4.0) by itself.`,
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
