/**
 * Cell: one cell, cut open so its inside shows (notebooks/assets.md,
 * "a cell form"). It is drawn from its form, the architecture of its
 * body and envelope, and from what it holds:
 *
 * - round: an animal cell's, a membrane round its organelles;
 * - walled: a plant cell's, a wall with plasmodesmata round a thin
 *   cytoplasm and a large vacuole;
 * - rod: a bacterium's, its envelope in layers, a nucleoid and no
 *   organelle with a membrane;
 * - budding: a yeast's, walled, its daughter growing from its side;
 * - ciliate: a slipper rowed by its cilia, an oral groove down one side;
 * - amoeboid: a body flowing into its pseudopods;
 * - flagellate: a spindle drawn along by one flagellum, with a plant's
 *   chloroplasts and no wall;
 * - neuron: a cell body with its dendrites, and an axon in its myelin
 *   out to its terminals;
 * - synapse: no whole cell, but the place two meet, an axon's terminal
 *   over the next cell's dendrite, up close;
 * - disk: a red blood cell's, hollowed on both faces and holding no
 *   organelle, tilted to show its section, or whole.
 *
 * Which organelles it holds, how many, how large and in what colors are
 * data, so a particular cell is an asset and never code here. Their
 * places are found for them (cell-layout.ts).
 *
 * Its motion is counted, at rest on whole numbers: `divide` steps
 * through a round cell's mitosis, a rod's binary fission or a bud's
 * growth; `swim`, `crawl`, `pump` and `feed` are cycles; and `signal`
 * takes a neuron's signal along its axon, `release` takes one across a
 * synapse, and `engulf` takes an amoeboid cell's prey into it, each
 * coming round to rest. `osmosis` runs either way from the normal cell:
 * a red blood cell and a plant cell lose water below 0, and a red blood
 * cell takes it in above. `dark` takes a flagellate from the light to
 * days without it.
 *
 * It is 2 long whatever its size; `size` is its length in micrometers.
 * Membranes and ribosomes are drawn far larger than they are, since at
 * a cell's own scale neither could be seen.
 */

import { mirrored } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { boxOf } from "./cell-geom.ts";
import {
  buddingCell,
  rodCell,
  roundCell,
  walledCell,
  lined,
} from "./cell-draw.ts";
import { disk } from "./cell-disk.ts";
import { ENGULF_STEPS } from "./cell-engulf.ts";
import { flagellate } from "./cell-flagellate.ts";
import { meiosis } from "./cell-meiosis.ts";
import { amoeboid, ciliate } from "./cell-motile.ts";
import { OSMOSIS } from "./cell-osmosis.ts";
import { RELEASE_STEPS, neuron, signalSteps, synapse } from "./cell-nerve.ts";
import type {
  CellBuild,
  CellColors,
  CellForm,
  CellSizes,
  Division,
  Drawing,
  Holding,
  Holdings,
} from "./cell-types.ts";
import {
  CALLED,
  CELL_FORMS,
  COLORED,
  DIVISIONS,
  HELD,
  HOLDINGS,
  IN_MEIOSIS,
  LINEUPS,
  MOST,
  NAMES,
  PAINTED,
  PREY,
  PREY_MOST,
  SHAPED,
  SIZED,
  mayHold,
} from "./cell-types.ts";
import { turning } from "./posing.ts";
import { drawnKeys } from "./unseen.ts";

/**
 * Each form's division: what it divides by, what each step is, and the
 * words the division is looked for by. A yeast's nucleus goes through
 * mitosis within its envelope as the cell buds.
 */
export const DIVISION: Readonly<
  Partial<
    Record<
      CellForm,
      {
        readonly by: string;
        readonly steps: string[];
        readonly called: string;
      }
    >
  >
> = {
  round: {
    by: "mitosis",
    called:
      "mitosis mitotic prophase prometaphase metaphase anaphase telophase cytokinesis",
    steps: [
      "interphase",
      "prophase",
      "prometaphase",
      "metaphase",
      "anaphase",
      "telophase",
      "two cells",
    ],
  },
  rod: {
    by: "binary fission",
    called: "binary fission",
    steps: [
      "one cell",
      "its DNA copied",
      "two nucleoids in a longer cell",
      "pinching at its septum",
      "two cells",
    ],
  },
  budding: {
    by: "budding",
    called: "budding mitosis mitotic cytokinesis",
    steps: [
      "one cell",
      "a bud",
      "the nucleus at the neck",
      "a nucleus in each",
      "two cells",
    ],
  },
};

/** A round cell's other division, where its build asks for it. */
export const MEIOSIS = {
  by: "meiosis",
  called:
    "meiosis meiotic crossing over crossover recombination homologous pairs pairing independent assortment gamete gametes sperm egg eggs haploid inherit siblings brothers sisters",
  steps: [
    "interphase, its DNA copied",
    "prophase I, the pairs joined and pieces exchanged",
    "metaphase I, the pairs lined up",
    "anaphase I, the pairs parted",
    "two cells, one of each pair in each",
    "metaphase II, lined up one by one",
    "anaphase II, the copies parted",
    "four cells, no two alike",
  ],
};

const divisionOf = (form: CellForm, division: Division) =>
  form === "round" && division === "meiosis" ? MEIOSIS : DIVISION[form];

/**
 * The course a cell's parts come and go through: the prop that counts
 * it, its rests in words, and whether it comes round to the first.
 */
interface Course {
  readonly prop:
    | "divide"
    | "signal"
    | "release"
    | "engulf"
    | "osmosis"
    | "dark";
  /** The count of the first, where it isn't 0. */
  readonly from?: number;
  readonly steps: readonly string[];
  readonly round: boolean;
}

function courseOf(b: CellBuild): Course | undefined {
  switch (b.form) {
    case "neuron":
      return { prop: "signal", steps: signalSteps(b.has.myelin), round: true };
    case "synapse":
      return { prop: "release", steps: RELEASE_STEPS, round: true };
    case "amoeboid":
      return { prop: "engulf", steps: ENGULF_STEPS, round: true };
    case "disk":
    case "walled":
      return { prop: "osmosis", ...OSMOSIS[b.form]!, round: false };
    case "flagellate":
      return {
        prop: "dark",
        steps: ["in the light", "in the dark"],
        round: false,
      };
    default: {
      const way = divisionOf(b.form, b.division);
      return way && { prop: "divide", steps: way.steps, round: false };
    }
  }
}

// ----- The drawing --------------------------------------------------------------------

const DRAW: Readonly<Record<CellForm, (b: CellBuild) => Drawing>> = {
  round: (b) => (b.division === "meiosis" ? meiosis(b) : roundCell(b)),
  walled: walledCell,
  rod: rodCell,
  budding: buddingCell,
  ciliate,
  amoeboid,
  flagellate,
  neuron,
  synapse,
  disk,
};

const KEPT = new Map<string, Drawing>();

/** The drawing of a build facing right, kept while its anchors, box and absent parts are asked. */
function drawingOf(b: CellBuild): Drawing {
  const { facing: _f, turn: _t, outline: _o, ...rest } = b;
  const key = JSON.stringify(rest);
  const hit = KEPT.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const made = DRAW[b.form](b);
  if (KEPT.size > 24) {
    KEPT.clear();
  }
  KEPT.set(key, made);
  return made;
}

function placed(b: CellBuild, p: Vec): Vec {
  const x = b.facing === "left" ? -p[0] : p[0];
  return [
    b.turn === undefined
      ? x
      : b.turn.about + b.turn.squash * (x + b.turn.shift - b.turn.about),
    p[1],
  ];
}

export function drawCell(b: CellBuild): Element[] {
  const { els } = drawingOf(b);
  const sx = (b.facing === "left" ? -1 : 1) * (b.turn?.squash ?? 1);
  return [
    group(
      {
        key: "cell",
        trueColor: true,
        scaleWidth: true,
        ...(sx === 1 ? {} : { scale: [sx, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: placed(b, [0, 0]) }),
      },
      lined(els, b.outline, SOLID, INKED),
    ),
  ];
}

/** What a cell's silhouette goes round: its body, not the hairs on it. */
const SOLID = ["membrane", "wall", "capsule", "outerMembrane"];
const INKED = ["bilayer", "mitochondrialMatrix", "outside"];

export function cellAnchors(b: CellBuild): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  for (const [k, p] of Object.entries(drawingOf(b).anchors)) {
    out[k] = placed(b, p);
  }
  return out;
}

/**
 * The layout box: what is drawn, held still through a beat, a crawl and
 * a pump, and growing with a cell as it divides. A meal comes to one side
 * of a cell that stays where it is, and a node is centered on its box, so
 * the room a meal takes is taken on both sides of the cell's own middle,
 * and so is what a red blood cell takes as it swells and bursts.
 */
export function cellBounds(
  b: CellBuild,
): readonly [number, number, number, number] {
  const same = b.engulf === 0 && b.osmosis === 0;
  const held = reachOf(same ? b : { ...b, engulf: 0, osmosis: 0 });
  const box = same ? held : about(middleOf(held), held, reachOf(b));
  const pad = 0.04;
  const out: [number, number, number, number] = [
    box[0] - pad,
    box[1] - pad,
    box[2] + pad,
    box[3] + pad,
  ];
  return b.facing === "left" ? mirrored(out) : out;
}

type Box = readonly [number, number, number, number];

const middleOf = (b: Box): Vec => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

/** What is drawn of a cell, over the whole of a crawl or a beat. */
const reachOf = (b: CellBuild): Box =>
  boxOf(
    (b.form === "amoeboid"
      ? [0, 0.25, 0.5, 0.75, b.crawl].map((crawl) => ({ ...b, crawl }))
      : b.has.flagella > 0
        ? [0, 1.2, 1.3, 1.4, 1.5].map((swim) => ({ ...b, swim }))
        : [b]
    ).flatMap((s) => drawingOf(s).reach),
  );

/** The least box about a middle that holds each of these. */
function about([x, y]: Vec, ...boxes: readonly Box[]): Box {
  const w = Math.max(...boxes.flatMap((b) => [x - b[0], b[2] - x]));
  const h = Math.max(...boxes.flatMap((b) => [y - b[1], b[3] - y]));
  return [x - w, y - h, x + w, y + h];
}

// ----- Parts not drawn -------------------------------------------------------------------

/** What else a form never has, beside its holdings, in words. */
const LACKS: Readonly<Record<string, string>> = {
  pellicle: "a pellicle",
  flagellum: "a flagellum told apart",
  shortFlagellum: "a second, short flagellum",
  reservoir: "a pocket its flagella stand in",
  lightSensor: "a light sensor",
  pyrenoids: "pyrenoids",
  sunlight: "sunlight",
  nutrients: "food dissolved in the water",
  nucleolus: "a nucleolus",
  nuclearEnvelope: "a nuclear envelope",
  nuclearPores: "nuclear pores",
  chromatin: "chromatin in a nucleus",
  boundRibosomes: "ribosomes on rough ER",
  wall: "a cell wall",
  outerMembrane: "an outer membrane",
  capsule: "a capsule",
  oralGroove: "an oral groove",
  gullet: "a gullet",
  cytoproct: "a cytoproct",
  macronucleus: "a macronucleus",
  micronucleus: "a micronucleus",
  ectoplasm: "an ectoplasm told apart",
  endoplasm: "an endoplasm told apart",
  centrioles: "centrioles",
  spindlePoleBody: "a spindle pole body",
  zRing: "a Z ring",
  septum: "a septum",
  bud: "a bud",
  spindle: "a spindle",
  chromosomes: "condensed chromosomes",
  maternal: "one parent's chromosomes told apart",
  paternal: "the other parent's chromosomes told apart",
  kinetochores: "kinetochores",
  contractileRing: "a contractile ring",
  endoplasmicVesicles: "its ER in vesicles",
  cellBody: "a cell body told apart",
  axon: "an axon",
  axonHillock: "an axon hillock",
  nodes: "nodes of Ranvier",
  schwannNuclei: "Schwann cells' nuclei",
  signal: "a signal",
  cleft: "a synaptic cleft",
  presynapticMembrane: "a presynaptic membrane",
  postsynapticMembrane: "a postsynaptic membrane",
  postsynapticDensity: "a postsynaptic density",
  activeZone: "an active zone",
  neurotransmitter: "neurotransmitter",
  calcium: "calcium ions",
  sodium: "sodium ions",
  dimple: "a hollow in its middle",
  spikes: "spikes on it",
  gap: "a gap between its wall and its membrane",
  solutes: "what is dissolved in the water in that gap",
  threads: "threads from its wall to its membrane",
  phagocyticCup: "a cup round its prey",
  phagosome: "a vacuole round its prey",
  prey: "prey",
};

function absentOf(b: CellBuild): Record<string, string> {
  const here = drawnKeys(drawingOf(b).els);
  const out: Record<string, string> = {};
  const names: Record<string, string> = { ...NAMES, ...LACKS };
  for (const key of Object.keys(names)) {
    if (here.has(key)) {
      continue;
    }
    Object.defineProperty(out, key, {
      enumerable: true,
      configurable: true,
      get: () => whyAbsent(b, key, names[key]!),
    });
  }
  return out;
}

/** What a holding is drawn as where a form has its own name for it. */
const DRAWN_AS: Readonly<Record<string, string>> = {
  flagella: "flagellum",
  nucleus: "macronucleus",
};

function whyAbsent(b: CellBuild, key: string, name: string): string {
  const own = DRAWN_AS[key];
  if (own !== undefined && drawnKeys(drawingOf(b).els).has(own)) {
    return `${CALLED[b.form]} draws it as "${own}"`;
  }
  if (b.whole) {
    const cut = drawnKeys(DRAW[b.form]({ ...b, whole: false }).els);
    if (cut.has(key)) {
      return `it is inside, and this cell is drawn "whole": leave "whole" out to cut it open`;
    }
  }
  const way = courseOf(b);
  if (way !== undefined) {
    const last = way.steps.length - (way.round ? 0.5 : 1);
    const { from = 0 } = way;
    const at = Array.from(
      { length: 2 * last + 1 },
      (_, i) => from + i / 2,
    ).filter((d) =>
      drawnKeys(DRAW[b.form]({ ...b, [way.prop]: d }).els).has(key),
    );
    if (at.length > 0) {
      const a = at[0]!;
      const z = at.at(-1)!;
      const now = b[way.prop];
      if (now === undefined) {
        return `this cell draws it only while "${way.prop}" is given: give "${way.prop}" from 0, ${way.steps[0]}, to 1, ${way.steps[1]}`;
      }
      return `this cell draws it ${a === z ? `at "${way.prop}" ${a}` : `from "${way.prop}" ${a} to ${z}`} (${way.steps[Math.floor(a - from)]}), and "${way.prop}" is ${Math.round(now * 100) / 100} here`;
    }
  }
  if ((HOLDINGS as readonly string[]).includes(key)) {
    const k = key as Holding;
    if (mayHold(b.form, k)) {
      return `this cell is drawn with none: give "organelles": {"${k}": ${Math.max(1, HELD[b.form][k])}}`;
    }
  }
  return `${CALLED[b.form]} has no part drawn as ${name}`;
}

// ----- Props ----------------------------------------------------------------------------------

const held = z.union([z.boolean(), z.number()]).optional();

const props = z.object({
  /** A cell by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(CELL_FORMS).default("round"),
  size: z.number().positive().optional(),
  width: z.number().min(0.2).max(1).optional(),
  wall: z.number().min(0).max(0.06).optional(),
  outerMembrane: z.boolean().optional(),
  capsule: z.number().min(0).max(0.08).optional(),
  organelles: z
    .strictObject(
      Object.fromEntries(HOLDINGS.map((k) => [k, held])) as Record<
        Holding,
        typeof held
      >,
    )
    .prefault({}),
  sizes: z
    .strictObject(
      Object.fromEntries(
        Object.keys(SIZED.round).map((k) => [
          k,
          z.number().positive().optional(),
        ]),
      ) as Record<keyof CellSizes, z.ZodOptional<z.ZodNumber>>,
    )
    .prefault({}),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<keyof CellColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  seed: z.number().int().default(1),
  outline: z.string().optional(),
  divide: z.number().optional(),
  /** A round cell's: two like it, or four with half its chromosomes. */
  division: z.enum(DIVISIONS).optional(),
  /** In meiosis, whether one parent's chromosomes line up on both sides or on one. */
  lineup: z.enum(LINEUPS).optional(),
  swim: z.number().default(0),
  crawl: z.number().default(0),
  pump: z.number().default(0),
  feed: z.number().default(0),
  signal: z.number().default(0),
  release: z.number().default(0),
  engulf: z.number().default(0),
  osmosis: z.number().default(0),
  dark: z.number().optional(),
  prey: z.enum(["ciliate", "bacterium"]).optional(),
  whole: z.boolean().default(false),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const refuse = (message: string, prop: string): never => {
  throw new RenderError(message, prop);
};

/** Which forms draw a thing, as a refusal offers them. */
const formsWith = (k: Holding): string =>
  CELL_FORMS.filter((f) => mayHold(f, k))
    .map((f) => `"${f}"`)
    .join(", ");

function holdingsOf(p: Props): Holdings {
  const { form } = p;
  return Object.fromEntries(
    HOLDINGS.map((k) => {
      const given = p.organelles[k];
      const left = p.division === "meiosis" && !IN_MEIOSIS.includes(k);
      if (left && given !== undefined && given !== false && given !== 0) {
        refuse(
          `a cell in meiosis is drawn with its chromosomes, its centrosome and its mitochondria, and without ${NAMES[k].replace(/^an? /, "")}: leave "${k}" out, or give "division": "mitosis"`,
          "organelles",
        );
      }
      const usual = left ? 0 : HELD[form][k];
      if (given === undefined) {
        return [k, usual];
      }
      const n =
        given === true ? Math.max(1, usual) : given === false ? 0 : given;
      if (n === 0) {
        return [k, 0];
      }
      if (!mayHold(form, k)) {
        refuse(
          `${CALLED[form]} holds no ${NAMES[k].replace(/^an? /, "")}: they are drawn in "form": ${formsWith(k)}; leave "${k}" out`,
          "organelles",
        );
      }
      if (n < 0 || n > MOST[k] || (k !== "vacuole" && !Number.isInteger(n))) {
        refuse(
          k === "vacuole"
            ? `"vacuole" is how full the cell is of its large vacuole, from 0 to ${MOST.vacuole}, a grown leaf cell's, not ${n}`
            : `"${k}" counts up to ${MOST[k]}, not ${n}`,
          "organelles",
        );
      }
      return [k, n];
    }),
  ) as unknown as Holdings;
}

/** The division a cell is asked for, where its form has the choice. */
function divisionGiven(p: Props): Division {
  if (p.division !== undefined && p.form !== "round") {
    refuse(
      `"division" chooses between a round cell's mitosis and its meiosis, and ${CALLED[p.form]} has neither drawn so: leave "division" out`,
      "division",
    );
  }
  if (p.lineup !== undefined && p.division !== "meiosis") {
    refuse(
      `"lineup" is which way round the pairs line up in meiosis: give "division": "meiosis", or leave "lineup" out`,
      "lineup",
    );
  }
  const n = p.organelles.chromosomes;
  if (p.division === "meiosis" && typeof n === "number" && n % 2 === 1) {
    refuse(
      `"chromosomes" come in pairs in a cell that goes into meiosis: give an even number, not ${n}`,
      "organelles",
    );
  }
  return p.division ?? "mitosis";
}

function buildOf(p: Props): CellBuild {
  const { form } = p;
  const shape = SHAPED[form];
  const has = holdingsOf(p);
  const division = divisionGiven(p);
  const way = divisionOf(form, division);
  const divide = p.divide ?? (form === "budding" ? 1 : 0);
  if (way === undefined) {
    if (p.divide !== undefined && p.divide !== 0) {
      refuse(
        form === "walled"
          ? `"divide" draws a round cell's mitosis, a rod's binary fission and a budding cell's bud; a walled cell divides by building a cell plate across its middle, which is not drawn: leave "divide" out`
          : `"divide" draws a round cell's mitosis, a rod's binary fission and a budding cell's bud, and ${CALLED[form]}'s division is not drawn: leave "divide" out`,
        "divide",
      );
    }
  } else if (divide < 0 || divide > way.steps.length - 1) {
    refuse(
      `"divide" runs from 0 to ${way.steps.length - 1} through ${way.by} (${way.steps.map((s, i) => `${i} ${s}`).join(", ")}), not ${divide}`,
      "divide",
    );
  }
  if (p.swim !== 0 && has.cilia === 0 && has.flagella === 0) {
    refuse(
      `"swim" beats a ciliate's cilia or a flagellate's flagellum, or turns a rod's flagella, and this cell has neither; leave "swim" out`,
      "swim",
    );
  }
  if (p.crawl !== 0 && form !== "amoeboid") {
    refuse(
      `"crawl" moves an amoeboid cell on its pseudopods, and ${CALLED[form]} has none; give "form": "amoeboid", or leave "crawl" out`,
      "crawl",
    );
  }
  if (p.pump !== 0 && has.contractileVacuoles === 0) {
    refuse(
      `"pump" fills and empties a contractile vacuole, and this cell has none; leave "pump" out`,
      "pump",
    );
  }
  if (p.feed !== 0 && (form !== "ciliate" || has.foodVacuoles === 0)) {
    refuse(
      `"feed" carries a ciliate's food vacuoles round from its gullet, and ${form === "ciliate" ? "this one is drawn with none" : `${CALLED[form]} has no gullet`}; leave "feed" out`,
      "feed",
    );
  }
  if (p.signal !== 0 && form !== "neuron") {
    refuse(
      `"signal" runs along a neuron's axon, and ${CALLED[form]} has none; ${form === "synapse" ? `a synapse hands its signal on by "release"` : `give "form": "neuron", or leave "signal" out`}`,
      "signal",
    );
  }
  if (p.release !== 0 && form !== "synapse") {
    refuse(
      `"release" empties a synapse's vesicles into its cleft, and ${CALLED[form]} is not one; ${form === "neuron" ? `a neuron's signal runs by "signal", and its synapse up close is "form": "synapse"` : `give "form": "synapse", or leave "release" out`}`,
      "release",
    );
  }
  const size = p.size ?? shape.size;
  for (const k of ["engulf", "prey"] as const) {
    if (p[k] !== undefined && p[k] !== 0 && form !== "amoeboid") {
      refuse(
        `"${k}" is an amoeboid cell's, which closes its pseudopods round what it eats, and ${CALLED[form]} has none; ${form === "ciliate" ? `a ciliate feeds by "feed"` : `give "form": "amoeboid", or leave "${k}" out`}`,
        k,
      );
    }
  }
  const wet = OSMOSIS[form];
  if (p.osmosis !== 0 && wet === undefined) {
    refuse(
      `"osmosis" shrinks a red blood cell in salt water and bursts it in fresh, and draws a plant cell in from its wall; ${CALLED[form]}'s is not drawn: give "form": "disk" or "walled", or leave "osmosis" out`,
      "osmosis",
    );
  }
  if (wet !== undefined) {
    const last = wet.from + wet.steps.length - 1;
    if (p.osmosis < wet.from || p.osmosis > last) {
      refuse(
        `"osmosis" runs from ${wet.from} to ${last} in ${CALLED[form]} (${wet.steps.map((s, i) => `${wet.from + i} ${s}`).join(", ")}), not ${p.osmosis}${form === "walled" && p.osmosis > 0 ? `; in fresh water its wall holds it, so it is never fuller than at 0` : ""}`,
        "osmosis",
      );
    }
  }
  if (p.dark !== undefined) {
    if (form !== "flagellate") {
      refuse(
        `"dark" takes a flagellate from the light, where it makes its own food, to the dark, where it takes food in, and ${CALLED[form]}'s change is not drawn: give "form": "flagellate", or leave "dark" out`,
        "dark",
      );
    }
    if (p.dark < 0 || p.dark > 1) {
      refuse(
        `"dark" runs from 0, in the light, to 1, days in the dark, not ${p.dark}`,
        "dark",
      );
    }
  }
  const prey = p.prey ?? "ciliate";
  if (form === "amoeboid" && p.engulf !== 0) {
    const { long } = PREY[prey];
    if (long > PREY_MOST * size) {
      refuse(
        `a ${prey} ${long} micrometers long is too large for a cell of ${size} to close round; ${prey === "ciliate" ? `give "prey": "bacterium", or ` : ""}leave "engulf" out`,
        p.prey === undefined ? "engulf" : "prey",
      );
    }
  }
  if (p.whole && form !== "disk") {
    refuse(
      `"whole" draws a disk-shaped blood cell uncut; ${CALLED[form]} is always drawn cut open, as its inside is what there is to see: leave "whole" out`,
      "whole",
    );
  }
  for (const k of [
    "swim",
    "crawl",
    "pump",
    "feed",
    "signal",
    "release",
    "engulf",
  ] as const) {
    if (p[k] < 0) {
      refuse(`"${k}" counts from 0, not ${p[k]}`, k);
    }
  }
  const wall = p.wall ?? shape.wall;
  if (wall > 0 && shape.wall === 0) {
    refuse(
      `${CALLED[form]} has no cell wall: "wall" is for "form": "walled", "rod" or "budding"`,
      "wall",
    );
  }
  for (const k of ["outerMembrane", "capsule"] as const) {
    if (p[k] !== undefined && p[k] !== false && p[k] !== 0 && form !== "rod") {
      refuse(
        `"${k}" is a layer of a bacterium's envelope: give "form": "rod", or leave it out`,
        k,
      );
    }
  }
  const over = <T extends object>(base: T, given: object): T => ({
    ...base,
    ...Object.fromEntries(
      Object.entries(given).filter(([, v]) => v !== undefined),
    ),
  });
  return {
    form,
    size,
    width: p.width ?? shape.width,
    envelope: {
      wall,
      outerMembrane: p.outerMembrane ?? shape.outerMembrane,
      capsule: p.capsule ?? shape.capsule,
    },
    has,
    sizes: over(SIZED[form], p.sizes),
    seed: p.seed,
    colors: over(
      COLORED[form],
      Object.fromEntries(
        Object.entries(p.colors).map(([k, v]) => [
          k,
          v === undefined ? undefined : named(v, {}),
        ]),
      ),
    ),
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    divide,
    division,
    lineup: p.lineup ?? "mixed",
    swim: p.swim,
    crawl: p.crawl,
    pump: p.pump,
    feed: p.feed,
    signal: p.signal,
    release: p.release,
    engulf: p.engulf,
    osmosis: p.osmosis,
    ...(p.dark === undefined ? {} : { dark: p.dark }),
    prey,
    whole: p.whole,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): CellBuild {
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
  const still = middleOf(cellBounds(buildOf(p)))[0];
  return {
    ...b,
    turn: {
      squash,
      about: still,
      shift: still - middleOf(cellBounds(b))[0],
    },
  };
}

/** The build a cell's props make, for its tests. */
export function cellBuild(given: Record<string, unknown>): CellBuild {
  return buildOf(props.parse(given));
}

export const Cell = component({
  describe: "A cell.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawCell(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => cellAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => cellBounds(buildOf(p)),
});
