/**
 * Retired standard components, kept under their old names so that the
 * stories that used them still draw, as their forms now draw: Dog,
 * Rodent and Bird flat, as Quadruped and Avian are (anatomy.ts).
 *
 * Dog, Rodent and Bird drew one species each, and Pour and Heap one
 * use of a liquid and of particles; the standard set keeps forms, not
 * subjects (PLAN.md, "What belongs in the standard library"). Each is
 * now its old props read into the general form's build: a dog is a
 * Quadruped with long legs, a round head and a brush tail, a mouse one
 * with short legs and a pointed head, a bird an Avian, a pour a
 * Liquid's stream, a heap a pile of Particles. Their old layout boxes,
 * anchors, part keys and error messages are kept too, so a scene
 * placed and checked against them is placed and checked the same.
 *
 * They resolve like any component, but `aliasOf` keeps them out of
 * every list and guide Claude reads, so new stories use the forms.
 */

import { mirrored } from "./anatomy.ts";
import type { AvianBuild, Plumage } from "./avian.ts";
import { avianAnchors, drawAvian, plumageFrom } from "./avian.ts";
import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import { mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { pilePieces, pour, pourBounds } from "./matter.ts";
import type { Build } from "./quadruped.ts";
import {
  AT_REST,
  checkJoints,
  drawQuadruped,
  feelingOf,
  quadrupedAnchors,
  quadrupedBounds,
} from "./quadruped.ts";
import { suggest } from "./suggest.ts";

const vec = z.tuple([z.number(), z.number()]);

/** The anchors a retired component named, from the form's. */
function picked(
  all: Readonly<Record<string, Vec>>,
  names: readonly string[],
): Record<string, Vec> {
  return Object.fromEntries(names.map((n) => [n, all[n]!]));
}

// ----- Dog --------------------------------------------------------------------

/** A dog's coats, which are also the Quadruped's. */
const FUR: Readonly<Record<string, string>> = {
  tan: "#d9a066",
  golden: "#e6b45c",
  cream: "#efdcb8",
  brown: "#8a5a36",
  black: "#3a3330",
  gray: "#9a9590",
  white: "#f2eee6",
};

const DOG_POSES = ["stand", "sit", "lie", "bow"];
const DOG_MOODS = ["relaxed", "happy", "alert", "anxious", "afraid"];

const dogProps = z.object({
  mood: z.string().default("relaxed"),
  unease: z.number().optional(),
  alert: z.number().optional(),
  pant: z.number().optional(),
  pose: z.string().default("stand"),
  wag: z.number().default(0),
  lick: z.number().default(0),
  joints: z.record(z.string(), z.number()).default({}),
  ears: z.enum(["floppy", "pointy"]).default("floppy"),
  color: z.string().default("tan"),
  facing: z.enum(["right", "left"]).default("right"),
});

type DogProps = z.infer<typeof dogProps>;

/** A dog: long legs, a round head, a brush tail, at a dog's proportions. */
export function dogBuild(p: DogProps): Build {
  // In the order Dog checked them, so a bad beat reads as it did.
  if (!DOG_POSES.includes(p.pose)) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, DOG_POSES)}; a Dog's poses are ${DOG_POSES.join(", ")}`,
      "pose",
    );
  }
  checkJoints(p.joints, "Dog");
  const feeling = feelingOf(p.mood, p, "Dog", DOG_MOODS);
  const coat = named(p.color, FUR);
  return {
    legs: "long",
    head: "round",
    ears: p.ears,
    tail: "brush",
    feet: "paws",
    whiskers: false,
    mane: "none",
    horns: "none",
    markings: "none",
    height: 1,
    length: 1,
    girth: 1,
    neck: 1,
    headSize: 1,
    snout: 1,
    ear: 1,
    tailLength: 1,
    tailWidth: 1,
    limbs: 1,
    neckWidth: 1,
    jaw: 1,
    muzzle: 1,
    boxy: 0,
    hock: 0,
    udder: false,
    muzzleColor: null,
    coat,
    belly: null,
    accent: coat,
    skin: "#e9a8a4",
    feeling,
    pose: p.pose,
    ...AT_REST,
    wag: p.wag,
    lick: p.lick,
    sniff: 0,
    eyes: 1,
    joints: p.joints,
    facing: p.facing,
  };
}

export const Dog: Component = component({
  aliasOf: "Quadruped",
  held: true,
  describe: "A dog in profile: a Quadruped with a dog's build.",
  props: dogProps,
  render: (p: DogProps) => drawQuadruped(dogBuild(p), "dog"),
  anchors: (p: DogProps) =>
    picked(quadrupedAnchors(dogBuild(p)), [
      "mouth",
      "nose",
      "eye",
      "ear",
      "head",
      "tail",
      "paw",
    ]),
  bounds: () => [-1.6, -0.95, 1.6, 1.0],
});

// ----- Rodent -----------------------------------------------------------------

const RODENT_COATS: Readonly<Record<string, string>> = {
  gray: "#8f867c",
  brown: "#8a6a4e",
  tan: "#c49d72",
  white: "#efe9e0",
  black: "#3c3735",
};

/** A rat against a mouse, whose proportions are the short build's own. */
const RODENT_KINDS: Readonly<
  Record<
    string,
    {
      head: number;
      snout: number;
      ear: number;
      tail: number;
      tailWidth: number;
      coat: string;
    }
  >
> = {
  mouse: {
    head: 1,
    snout: 1,
    ear: 1,
    tail: 1,
    tailWidth: 1,
    coat: "gray",
  },
  // A rat's ear, tail and tail width were 0.13, 1.45 and 0.085 against
  // a mouse's 0.19, 1.25 and 0.06: these factors give exactly those.
  rat: {
    head: 1.05,
    snout: 1.3,
    ear: 0.13 / 0.19,
    tail: 1.45 / 1.25,
    tailWidth: 0.085 / 0.06,
    coat: "brown",
  },
};

const RODENT_POSES = ["stand", "sit", "run"];

const rodentProps = z.object({
  kind: z.string().default("mouse"),
  pose: z.string().default("stand"),
  sniff: z.number().default(0),
  eyes: z.number().default(1),
  tail: z.number().default(0),
  color: z.string().optional(),
  facing: z.enum(["right", "left"]).default("right"),
});

type RodentProps = z.infer<typeof rodentProps>;

/** A mouse or a rat: short legs, a pointed head, round ears, a bare tail. */
export function rodentBuild(p: RodentProps): Build {
  const k = RODENT_KINDS[p.kind];
  if (k === undefined) {
    const kinds = Object.keys(RODENT_KINDS);
    throw new RenderError(
      `there is no rodent "${p.kind}"${suggest(p.kind, kinds)}; a Rodent's kinds are ${kinds.join(", ")}`,
      "kind",
    );
  }
  if (!RODENT_POSES.includes(p.pose)) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, RODENT_POSES)}; a Rodent's poses are ${RODENT_POSES.join(", ")}`,
      "pose",
    );
  }
  const coat = named(p.color ?? k.coat, RODENT_COATS);
  return {
    legs: "short",
    head: "pointed",
    ears: "round",
    tail: "thin",
    feet: "paws",
    whiskers: true,
    mane: "none",
    horns: "none",
    markings: "none",
    height: 1,
    length: 1,
    girth: 1,
    neck: 1,
    headSize: k.head,
    snout: k.snout,
    ear: k.ear,
    tailLength: k.tail,
    tailWidth: k.tailWidth,
    limbs: 1,
    neckWidth: 1,
    jaw: 1,
    muzzle: 1,
    boxy: 0,
    hock: 0,
    udder: false,
    muzzleColor: null,
    coat,
    belly: mix(coat, "#fbf6ee", 0.55),
    accent: coat,
    skin: "#e9a8a4",
    feeling: { unease: 0, alert: 0, pant: 0 },
    pose: p.pose,
    ...AT_REST,
    wag: 0,
    lick: 0,
    sniff: p.sniff,
    eyes: p.eyes,
    joints: { tail: p.tail },
    facing: p.facing,
  };
}

export const Rodent: Component = component({
  aliasOf: "Quadruped",
  held: true,
  describe: "A mouse or a rat in profile: a Quadruped with a rodent's build.",
  props: rodentProps,
  render: (p: RodentProps) => drawQuadruped(rodentBuild(p), "rodent"),
  anchors: (p: RodentProps) =>
    picked(quadrupedAnchors(rodentBuild(p)), [
      "nose",
      "mouth",
      "eye",
      "ear",
      "head",
      "tail",
      "rump",
      "paw",
    ]),
  // Its form's box for its build, tail tip and whiskers in, as a
  // Quadruped of that build is laid out: the same in every pose.
  bounds: (p: RodentProps) => quadrupedBounds(rodentBuild(p)),
});

// ----- Bird -------------------------------------------------------------------

const BIRD_PLUMAGE: Readonly<Record<string, Plumage>> = {
  robin: {
    back: "#7a6858",
    breast: "#e07b3e",
    face: "#5e5046",
    legs: "#a58670",
    beak: "#e2b24a",
  },
  sparrow: {
    back: "#8b6542",
    breast: "#dccbb0",
    face: "#a68866",
    legs: "#b39279",
    beak: "#6b5a4a",
  },
  bluebird: {
    back: "#4f7fc4",
    breast: "#d98b50",
    face: "#4f7fc4",
    legs: "#5a5552",
    beak: "#3a3533",
  },
  cardinal: {
    back: "#c3382f",
    breast: "#d8483c",
    face: "#c3382f",
    legs: "#a27c6c",
    beak: "#ef8a3a",
  },
  canary: {
    back: "#e7c43c",
    breast: "#f2d75a",
    face: "#e7c43c",
    legs: "#c6a689",
    beak: "#e8a874",
  },
  crow: {
    back: "#2f2b2c",
    breast: "#3a3536",
    face: "#2f2b2c",
    legs: "#3a3536",
    beak: "#2a2627",
  },
  tawny: {
    back: "#a5764a",
    breast: "#e3cfa6",
    face: "#efe2c6",
    legs: "#c9a56e",
    beak: "#4f4843",
  },
  barn: {
    back: "#d1a25e",
    breast: "#f6efe2",
    face: "#fbf6ec",
    legs: "#e8dcc4",
    beak: "#d9c8a8",
  },
  snowy: {
    back: "#eeebe4",
    breast: "#f8f6f1",
    face: "#fbfaf6",
    legs: "#eeebe4",
    beak: "#3a3533",
  },
  redtail: {
    back: "#7b5434",
    breast: "#efe3cc",
    face: "#8c6442",
    legs: "#e8c140",
    beak: "#3b3430",
  },
};

/** The three birds Bird drew, as Avian builds less what the props say. */
const BIRD_KINDS: Readonly<
  Record<
    string,
    Pick<
      AvianBuild,
      | "along"
      | "across"
      | "tilt"
      | "head"
      | "rise"
      | "beak"
      | "bill"
      | "face"
      | "wing"
      | "tail"
      | "tailTip"
      | "tufts"
      | "iris"
      | "brow"
      | "talons"
      | "markings"
    > & {
      readonly plumage: string;
      readonly bounds: readonly [number, number, number, number];
    }
  >
> = {
  songbird: {
    along: 0.6,
    across: 0.42,
    tilt: 26,
    head: 0.29,
    rise: 0.84,
    beak: "short",
    bill: 0.26,
    face: "side",
    wing: 0.86,
    tail: 0.66,
    tailTip: "notched",
    tufts: false,
    iris: null,
    brow: false,
    talons: false,
    markings: "none",
    plumage: "robin",
    bounds: [-1.15, -0.95, 1.05, 0.8],
  },
  owl: {
    along: 0.78,
    across: 0.56,
    tilt: 82,
    head: 0.47,
    rise: 0.86,
    beak: "hook",
    bill: 0.16,
    face: "front",
    wing: 1.08,
    tail: 0.26,
    tailTip: "square",
    tufts: true,
    iris: "#f2b52a",
    brow: false,
    talons: true,
    markings: "bars",
    plumage: "tawny",
    bounds: [-0.8, -0.95, 0.85, 1.45],
  },
  hawk: {
    along: 0.74,
    across: 0.46,
    tilt: 58,
    head: 0.3,
    rise: 1.0,
    beak: "hook",
    bill: 0.24,
    face: "side",
    wing: 1.12,
    tail: 0.78,
    tailTip: "square",
    tufts: false,
    iris: null,
    brow: true,
    talons: true,
    markings: "none",
    plumage: "redtail",
    bounds: [-1.0, -0.95, 0.95, 1.15],
  },
};

const birdProps = z.object({
  kind: z.string().default("songbird"),
  pose: z.string().default("perch"),
  wings: z.number().optional(),
  flap: z.number().default(0),
  beak: z.number().default(0),
  eyes: z.number().default(1),
  head: z.number().default(0),
  neck: z.number().default(0),
  color: z.string().optional(),
  perch: z.boolean().default(false),
  facing: z.enum(["right", "left"]).default("right"),
});

type BirdProps = z.infer<typeof birdProps>;

function birdKind(p: BirdProps) {
  const k = BIRD_KINDS[p.kind];
  if (k === undefined) {
    const kinds = Object.keys(BIRD_KINDS);
    throw new RenderError(
      `there is no bird "${p.kind}"${suggest(p.kind, kinds)}; a Bird's kinds are ${kinds.join(", ")}`,
      "kind",
    );
  }
  return k;
}

/** A songbird, an owl or a hawk, as the build Bird drew it with. */
export function birdBuild(p: BirdProps): AvianBuild {
  const { plumage: plumageName, bounds: _box, ...k } = birdKind(p);
  const name = p.color ?? plumageName;
  return {
    ...k,
    // A plumage by name, or a back of any color over a paler breast.
    plumage: BIRD_PLUMAGE[name] ?? plumageFrom(name),
    pose: p.pose,
    amount: 1,
    from: null,
    wings: p.wings,
    flap: p.flap,
    mouth: p.beak,
    eyes: p.eyes,
    headTip: p.head,
    neck: p.neck,
    perch: p.perch,
    facing: p.facing,
  };
}

export const Bird: Component = component({
  aliasOf: "Avian",
  held: true,
  describe: "A songbird, an owl or a hawk: an Avian with that bird's build.",
  props: birdProps,
  render: (p: BirdProps) => drawAvian(birdBuild(p), "bird", "Bird"),
  anchors: (p: BirdProps) => avianAnchors(birdBuild(p), "Bird"),
  bounds: (p: BirdProps) => {
    const b = birdKind(p).bounds;
    return p.facing === "left" ? mirrored(b) : b;
  },
});

// ----- Pour and Heap ----------------------------------------------------------

const pourProps = z.object({
  from: vec,
  to: vec,
  t: z.number(),
  color: z.string().default("#e8d9a0"),
  width: z.number().positive().default(0.16),
  splash: z.boolean().default(true),
  seed: z.number().int().default(1),
});

export const Pour: Component = component({
  aliasOf: "Liquid",
  describe: 'A poured stream: a Liquid falling from "from" onto "to".',
  props: pourProps,
  render: (p) => pour(p),
  bounds: (p) => pourBounds(p.from, p.to),
});

const heapProps = z.object({
  n: z.number().int().min(1).max(400).default(40),
  size: z.number().positive().default(0.16),
  width: z.number().positive().default(2.4),
  height: z.number().positive().default(1),
  shape: z.enum(["pebble", "grain", "cube", "coin"]).default("pebble"),
  colors: z.array(z.string()).min(1).default(["#c9b89a", "#b5a283", "#d8cbb0"]),
  outline: z.string().default("#00000055"),
  fill: z.number().min(0).max(1).default(1),
  seed: z.number().int().default(1),
});

export const Heap: Component = component({
  aliasOf: "Particles",
  describe: "A heap of pieces: a pile of Particles on 0,0.",
  props: heapProps,
  render: (p) =>
    pilePieces({
      count: p.n,
      size: p.size,
      width: p.width,
      height: p.height,
      shape: p.shape,
      colors: p.colors,
      outline: p.outline,
      fill: p.fill,
      seed: p.seed,
    }),
  bounds: (p) => [-p.width / 2, 0, p.width / 2, p.height + p.size],
});

/** The retired names, each resolving to the form it was folded into. */
export const ALIASES: ReadonlyMap<string, Component> = new Map([
  ["Dog", Dog],
  ["Rodent", Rodent],
  ["Bird", Bird],
  ["Pour", Pour],
  ["Heap", Heap],
]);
