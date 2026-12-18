/**
 * Virus: one virus, cut open to its genome or whole, and how it infects a
 * cell (notebooks/assets.md, "viruses").
 *
 * A virus is no cell, and no form of Cell's: it has no organelles, only a
 * genome in a shell of protein, bare or in an envelope taken from a cell.
 * Its forms are the five ways that shell is built: an icosahedron, a ball
 * of envelope with spikes, a phage's head on a tail, a helix, and an
 * envelope shaped as a bullet round a coil. What tells
 * one virus of a form from another is data.
 *
 * Alone it is drawn 2 across its capsid or envelope, or 2 long, its
 * measures to scale; `infect` draws it small beside the cell it infects,
 * and takes it through its life there.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lined } from "./cell-draw.ts";
import { WHOLE, laid, layersOf, neckOf, stood } from "./virus-draw.ts";
import { bulletAnchors, bulletBounds } from "./virus-bullet.ts";
import { helixAnchors, helixBounds } from "./virus-helix.ts";
import type { Infection } from "./virus-infect.ts";
import {
  drawInfection,
  infectBounds,
  largerBy,
  longOf,
} from "./virus-infect.ts";
import { drawLysogeny } from "./virus-lysogeny.ts";
import type {
  Bullet,
  Helical,
  Host,
  Life,
  Spikes,
  Studs,
  Tailed,
  VirusBuild,
  VirusForm,
} from "./virus-types.ts";
import {
  COPIES,
  CORES,
  ENTERS,
  FORMED,
  HOST_FORMS,
  LEAVES,
  PAINTED,
  PALETTE,
  SPIKE_SHAPES,
  TAILS,
  VIRUS_FORMS,
  stepsOf,
} from "./virus-types.ts";

/** What a form is drawn with until its build says otherwise. */
const SHAPED: Readonly<
  Record<
    VirusForm,
    {
      readonly size: number;
      readonly genome: "DNA" | "RNA";
      readonly life: Life;
      readonly host: Host;
      readonly spikes: readonly Spikes[];
      readonly studs: readonly Studs[];
    }
  >
> = {
  icosahedral: {
    size: 95,
    genome: "DNA",
    life: {
      enter: "endocytosis",
      copy: "nucleus",
      leave: "bursting",
      reverse: false,
      lysogenic: false,
    },
    host: { form: "round", size: 15, width: 0.93, nucleus: 0.44 },
    spikes: [],
    studs: [],
  },
  enveloped: {
    size: 90,
    genome: "RNA",
    life: {
      enter: "fusion",
      copy: "cytoplasm",
      leave: "exocytosis",
      reverse: false,
      lysogenic: false,
    },
    host: { form: "round", size: 15, width: 0.93, nucleus: 0.44 },
    spikes: [
      {
        part: "spikes",
        shape: "club",
        count: 26,
        length: 20,
        color: "#b8434f",
      },
    ],
    studs: [],
  },
  phage: {
    size: 85,
    genome: "DNA",
    life: {
      enter: "injected",
      copy: "cytoplasm",
      leave: "bursting",
      reverse: false,
      lysogenic: false,
    },
    host: { form: "rod", size: 2, width: 0.42, nucleus: 0 },
    spikes: [],
    studs: [],
  },
  // Its life in a plant's cell isn't drawn, so this one is never read.
  helical: {
    size: 300,
    genome: "RNA",
    life: {
      enter: "endocytosis",
      copy: "cytoplasm",
      leave: "bursting",
      reverse: false,
      lysogenic: false,
    },
    host: { form: "round", size: 50, width: 0.93, nucleus: 0.3 },
    spikes: [],
    studs: [],
  },
  // Nor is this one's: it is drawn only alone.
  bullet: {
    size: 180,
    genome: "RNA",
    life: {
      enter: "endocytosis",
      copy: "cytoplasm",
      leave: "budding",
      reverse: false,
      lysogenic: false,
    },
    host: { form: "round", size: 15, width: 0.93, nucleus: 0.44 },
    spikes: [
      {
        part: "spikes",
        shape: "mushroom",
        count: 400,
        length: 9,
        color: "#4a78b8",
      },
    ],
    studs: [],
  },
};

const HELICAL: Helical = {
  width: 18,
  channel: 4,
  pitch: 2.3,
  rna: 4,
  perTurn: 49 / 3,
  letters: 3,
};

const BULLET: Bullet = {
  width: 75,
  turns: 32,
  bases: 11900,
  letters: 9,
};

const TAILED: Tailed = {
  head: 115,
  tail: 92.5,
  sheath: 24,
  contracted: 42,
  swollen: 33,
  tube: 9,
  baseplate: 52,
  plate: 27,
  fibers: 6,
  fiber: 145,
  short: 34,
};

/** The same of a tail that bends, and has no sheath to contract. */
const FLEXIBLE: Tailed = {
  head: 66,
  tail: 135,
  sheath: 10,
  contracted: 135,
  swollen: 10,
  tube: 4,
  baseplate: 15,
  plate: 41,
  fibers: 4,
  fiber: 85,
  short: 20,
};

/** The most spikes or studs of a kind a virus may have. */
const MOST = 2000;

const numbers = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(
    keys.map((k) => [k, z.number().positive().optional()]),
  ) as Record<K, z.ZodOptional<z.ZodNumber>>;

const props = z.object({
  /** A virus by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(VIRUS_FORMS).default("enveloped"),
  size: z.number().positive().optional(),
  genome: z.enum(["DNA", "RNA"]).optional(),
  edge: z.number().optional(),
  fiber: z.number().positive().optional(),
  spikes: z
    .array(
      z.strictObject({
        part: z.string(),
        shape: z.enum(SPIKE_SHAPES),
        count: z.number(),
        length: z.number().positive(),
        color: z.string(),
      }),
    )
    .optional(),
  studs: z
    .array(
      z.strictObject({
        part: z.string(),
        count: z.number(),
        color: z.string(),
      }),
    )
    .optional(),
  matrix: z.boolean().default(false),
  core: z.enum(CORES).optional(),
  segments: z.array(z.number().positive()).optional(),
  cone: z.tuple([z.number().positive(), z.number().positive()]).optional(),
  tail: z.enum(TAILS).optional(),
  tailed: z
    .strictObject(numbers(Object.keys(TAILED) as (keyof Tailed)[]))
    .prefault({}),
  helix: z
    .strictObject(numbers(Object.keys(HELICAL) as (keyof Helical)[]))
    .optional(),
  bullet: z
    .strictObject(numbers(Object.keys(BULLET) as (keyof Bullet)[]))
    .optional(),
  life: z
    .strictObject({
      enter: z.enum(ENTERS).optional(),
      copy: z.enum(COPIES).optional(),
      leave: z.enum(LEAVES).optional(),
      reverse: z.boolean().optional(),
      lysogenic: z.boolean().optional(),
    })
    .prefault({}),
  host: z
    .strictObject({
      form: z.enum(HOST_FORMS).optional(),
      size: z.number().positive().optional(),
      width: z.number().min(0.3).max(1).optional(),
      nucleus: z.number().min(0.2).max(0.62).optional(),
    })
    .prefault({}),
  whole: z.boolean().default(false),
  infect: z.number().optional(),
  assemble: z.number().optional(),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<(typeof PAINTED)[number], z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  seed: z.number().int().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

const refuse = (message: string, prop: string): never => {
  throw new RenderError(message, prop);
};

const given = <T extends object>(base: T, over: object): T => ({
  ...base,
  ...Object.fromEntries(
    Object.entries(over).filter(([, v]) => v !== undefined),
  ),
});

/** Which forms each prop that not all of them have is for. */
const ONLY: readonly (readonly [
  keyof Props,
  VirusForm | readonly VirusForm[],
  string,
])[] = [
  ["edge", "icosahedral", "its capsid's"],
  ["fiber", "icosahedral", "its fibers'"],
  ["spikes", ["enveloped", "bullet"], "its envelope's"],
  ["studs", "enveloped", "its envelope's"],
  ["core", "enveloped", "its core's"],
  ["segments", "enveloped", "its genome's"],
  ["cone", "enveloped", "its capsid's"],
  ["tail", "phage", "a phage's"],
  ["helix", "helical", "a helical capsid's"],
  ["bullet", "bullet", "a bullet-shaped virus's"],
  ["assemble", "helical", "a helical capsid's, built round its RNA"],
];

/** The forms whose life in a cell isn't drawn. */
const ALONE: readonly VirusForm[] = ["helical", "bullet"];

function buildOf(p: Props): VirusBuild {
  const { form } = p;
  const shape = SHAPED[form];
  for (const [k, forms, whose] of ONLY) {
    const of = [forms].flat();
    if (p[k] !== undefined && !of.includes(form)) {
      refuse(
        `"${k}" is ${whose}, where the form is "${of.join('" or "')}", and ${FORMED[form]} has none: leave it out`,
        k,
      );
    }
  }
  const infect = p.infect;
  if (form === "bullet") {
    const { turns } = p.bullet ?? {};
    if (
      turns !== undefined &&
      (!Number.isInteger(turns) || turns < 4 || turns > 60)
    ) {
      refuse(
        `"bullet" counts the "turns" of its coil, 4 to 60, not ${turns}`,
        "bullet",
      );
    }
  }
  if (ALONE.includes(form)) {
    for (const k of ["infect", "life", "host"] as const) {
      const v = p[k];
      if (typeof v === "object" ? Object.keys(v).length > 0 : v !== undefined) {
        refuse(
          `"${k}" is for a virus drawn in the cell it infects, and ${FORMED[form]} is drawn only alone: leave it out${form === "helical" ? ', and for how it is put together give "assemble", 0 to 1' : ""}`,
          k,
        );
      }
    }
  }
  if (form === "helical") {
    if (p.assemble !== undefined && (p.assemble < 0 || p.assemble > 1)) {
      refuse(
        `"assemble" runs from 0, its first turns on its RNA, to 1, the whole of it, not ${p.assemble}`,
        "assemble",
      );
    }
    if (p.assemble !== undefined && p.whole) {
      refuse(
        `"whole" draws it uncut, and "assemble" draws it cut, to show its RNA go in: give one or the other`,
        "whole",
      );
    }
  }
  const life = given(shape.life, p.life);
  if (life.lysogenic && form !== "phage") {
    refuse(
      `"lysogenic" is a phage's life, whose DNA joins a bacterium's and is copied with it, and this is ${FORMED[form]}: leave it out`,
      "life",
    );
  }
  const steps = stepsOf(life);
  const last = steps.length - 1;
  if (infect !== undefined && (infect < 0 || infect > last)) {
    refuse(
      `"infect" runs from 0 to ${last} (${steps.map((s, i) => `${i} ${s}`).join(", ")}), not ${infect}`,
      "infect",
    );
  }
  if (infect !== undefined && p.whole) {
    refuse(
      `"whole" draws a virus alone, uncut, and "infect" draws it small beside its cell, cut to show where its genome goes: give one or the other`,
      "whole",
    );
  }
  const edge = p.edge ?? 5;
  if (!Number.isInteger(edge) || edge < 1 || edge > 8) {
    refuse(
      `"edge" counts the steps from one corner of the capsid to the next, 1 to 8, an adenovirus's 5, not ${edge}`,
      "edge",
    );
  }
  const spikes = p.spikes ?? shape.spikes;
  const studs = p.studs ?? shape.studs;
  for (const [k, all] of [
    ["spikes", spikes],
    ["studs", studs],
  ] as const) {
    for (const s of all) {
      if (!Number.isInteger(s.count) || s.count < 1 || s.count > MOST) {
        refuse(
          `"${k}" gives each kind's "count" over a whole virus, 1 to ${MOST}, not ${s.count} of "${s.part}"`,
          k,
        );
      }
    }
  }
  const core = p.core ?? "beads";
  const segments = p.segments ?? [];
  if (core === "segments" && (segments.length < 1 || segments.length > 10)) {
    refuse(
      `"segments" lists the bases of each piece of the genome, 1 to 10 of them, for "core": "segments"`,
      "segments",
    );
  }
  const host = given(shape.host, p.host);
  const rod = host.form === "rod";
  if (
    (life.enter === "injected") !== (form === "phage") ||
    rod !== (form === "phage")
  ) {
    refuse(
      form === "phage"
        ? `a phage injects its DNA into a bacterium: give "life" {"enter": "injected"} and "host" {"form": "rod"}, or leave them out`
        : `only a phage injects its genome, and only into a bacterium: give "life" {"enter": "${form === "enveloped" ? "fusion" : "endocytosis"}"} and "host" {"form": "round"}, or leave them out`,
      (life.enter === "injected") === (form === "phage") ? "host" : "life",
    );
  }
  if (
    form !== "enveloped" &&
    !ALONE.includes(form) &&
    (life.enter === "fusion" || life.leave !== "bursting")
  ) {
    refuse(
      `to fuse with a membrane, bud from one or be carried out takes an envelope, and ${FORMED[form]} has none: its "life" leaves by "bursting"${form === "icosahedral" ? ` and enters by "endocytosis"` : ""}`,
      "life",
    );
  }
  return {
    form,
    size: p.size ?? shape.size,
    genome: p.genome ?? shape.genome,
    edge,
    fiber: p.fiber ?? 30,
    spikes: spikes.map((s) => ({ ...s, color: named(s.color, {}) })),
    studs: studs.map((s) => ({ ...s, color: named(s.color, {}) })),
    matrix: p.matrix,
    core,
    segments,
    cone: p.cone ?? [119, 60],
    tail: p.tail ?? "contractile",
    tailed: given(p.tail === "flexible" ? FLEXIBLE : TAILED, p.tailed),
    helix: given(HELICAL, p.helix ?? {}),
    bullet: given(BULLET, p.bullet ?? {}),
    assemble: p.assemble,
    life,
    host,
    whole: p.whole,
    infect,
    seed: p.seed,
    colors: given(
      PALETTE,
      Object.fromEntries(
        Object.entries(p.colors).map(([k, v]) => [
          k,
          v === undefined ? undefined : named(v, {}),
        ]),
      ),
    ),
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
  };
}

/** The build a virus's props make, for its tests. */
export const virusBuild = (props_: Record<string, unknown>): VirusBuild =>
  buildOf(props.parse(props_));

export { largerBy };

/** Its cell, and what it has done in it. */
const infection = (b: VirusBuild): Infection =>
  b.life.lysogenic ? drawLysogeny(b) : drawInfection(b);

/** Where a virus alone stands in its own drawing. */
const stand = (b: VirusBuild) =>
  b.form === "phage"
    ? { at: [0, -1] as Vec, turn: 0, k: 2 / longOf(b) }
    : { at: [0, 0] as Vec, turn: 0, k: 1 };

/** What the line round it goes round, alone and with its cell. */
const SOLID = [
  "capsid",
  "envelope",
  "tail",
  "hostMembrane",
  "hostWall",
  "hostCytoplasm",
  "virus",
  "copies",
];
const INKED = ["outside"];

export function drawVirus(b: VirusBuild): Element[] {
  const els =
    b.infect === undefined
      ? laid(stood(layersOf(b, WHOLE, !b.whole), stand(b)))
      : infection(b).els;
  return [
    group(
      { key: "virion", trueColor: true, scaleWidth: true },
      lined(els, b.outline, SOLID, INKED),
    ),
  ];
}

export function virusAnchors(b: VirusBuild): Record<string, Vec> {
  if (b.infect !== undefined) {
    return { ...infection(b).anchors };
  }
  if (b.form === "helical") {
    return helixAnchors(b);
  }
  if (b.form === "bullet") {
    return bulletAnchors(b);
  }
  if (b.form !== "phage") {
    return { center: [0, 0] };
  }
  const { at, k } = stand(b);
  const neck = at[1] + neckOf(b, 0) * k;
  return {
    head: [0, neck + (b.tailed.head * k) / 2],
    foot: [0, at[1]],
  };
}

/** The layout box, the same cut or whole and through all of `infect`. */
export function virusBounds(
  b: VirusBuild,
): readonly [number, number, number, number] {
  if (b.infect !== undefined) {
    return infectBounds(b);
  }
  if (b.form === "helical") {
    return helixBounds(b);
  }
  if (b.form === "bullet") {
    return bulletBounds(b);
  }
  const pad = 0.04;
  if (b.form === "phage") {
    const { k } = stand(b);
    const { baseplate, fiber } = b.tailed;
    const w = Math.max(b.size / 2, baseplate / 2 + fiber * 0.5) * k + pad;
    return [-w, -1 - pad, w, 1 + pad];
  }
  const far =
    b.form === "icosahedral"
      ? b.fiber
      : Math.max(0, ...b.spikes.map((s) => s.length));
  const r = 1 + (far * 2) / b.size + pad;
  return [-r, -r, r, r];
}

/** Every key a tree draws. */
function keysOf(els: readonly Element[], out = new Set<string>()): Set<string> {
  for (const e of els) {
    if (e.key !== undefined) {
      out.add(e.key);
    }
    if (e.kind === "group") {
      keysOf(e.children, out);
    }
  }
  return out;
}

/** The parts not drawn now that another look at the same virus draws. */
function absentOf(b: VirusBuild): Record<string, string> {
  const here = keysOf(drawVirus(b));
  const out: Record<string, string> = {};
  const { infect: _, ...alone } = b;
  const steps = stepsOf(b.life);
  const looks: readonly (readonly [VirusBuild, string])[] = [
    [
      { ...alone, infect: undefined, whole: false },
      b.infect === undefined
        ? `is inside it, and this one is whole: leave "whole" out`
        : `is too small to draw beside the cell: leave "infect" out, for the virus alone`,
    ],
    ...(b.form === "helical"
      ? [
          [
            { ...alone, infect: undefined, whole: false, assemble: 0.5 },
            `is drawn while it is put together: give "assemble", between 0 and 1`,
          ] as const,
        ]
      : []),
    ...(ALONE.includes(b.form) ? [] : steps)
      .slice(0, -1)
      .flatMap((_s, i) =>
        [i, i + 0.5].map(
          (at) =>
            [
              { ...b, whole: false, infect: at },
              `is drawn ${at === i ? "at" : "near"} "infect" ${at}, ${at === i ? steps[i]! : `on the way to ${steps[i + 1]!}`}, and ${b.infect === undefined ? "this is the virus alone" : `"infect" is ${b.infect}`}`,
            ] as const,
        ),
      ),
    ...(ALONE.includes(b.form)
      ? []
      : [
          [
            { ...b, whole: false, infect: steps.length - 1 },
            `is drawn at "infect" ${steps.length - 1}, ${steps.at(-1)!}, and ${b.infect === undefined ? "this is the virus alone" : `"infect" is ${b.infect}`}`,
          ] as const,
        ]),
  ];
  for (const [look, why] of looks) {
    for (const k of keysOf(drawVirus(look))) {
      if (!here.has(k) && out[k] === undefined) {
        out[k] = `"${k}" ${why}`;
      }
    }
  }
  return out;
}

export const Virus = component({
  describe: "A virus.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props) => drawVirus(buildOf(p)),
  anchors: (p: Props) => virusAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => virusBounds(buildOf(p)),
});
