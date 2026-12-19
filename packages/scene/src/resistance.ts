/**
 * AntibioticResistance: how a course of an antibiotic leaves the bacteria
 * that can live through it (notebooks/assets.md, "why antibiotics kill
 * bacteria and not viruses"). An infection of E. coli, drawn small in
 * E. coli's colors as Cell draws it: most easily killed, some hardier, a
 * few carrying a gene that lets them live through the drug, on a plasmid.
 * The drug kills the easily killed first and the hardier later; those
 * with the gene live, and their offspring have it too. The resistance is
 * the bacteria's, never the person's.
 */

import { cellBuild } from "./cell.ts";
import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  putAll,
  rodOutline,
  roundOutline,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `course` rests at. */
export const COURSE_STEPS = [
  "an infection: most easily killed, some hardier, a few with a resistance gene",
  "the first days of a course: the easily killed die",
  "its last days: the hardier die too, and only those with the gene are left",
  "those left multiply, their offspring like them",
  "the same antibiotic again: those with the gene live through it, and it fails",
] as const;
const LAST = COURSE_STEPS.length - 1;

export type Kind = "susceptible" | "hardier" | "resistant";

export interface ResistanceBuild {
  readonly course: number;
  /** The first course stopped after its first days. */
  readonly stopped: boolean;
  readonly outline?: string | undefined;
}

const COLS = 9;
const ROWS = 5;
const DX = 0.52;
const DY = 0.33;
const TOP = 1.05;
/** Where each bacterium stands, by row from the top. */
export const SLOTS: readonly Vec[] = Array.from(
  { length: COLS * ROWS },
  (_, k): Vec => {
    const c = k % COLS;
    const r = Math.floor(k / COLS);
    return [
      (c - (COLS - 1) / 2) * DX + (hashed(k, 3) - 0.5) * 0.12,
      TOP - r * DY + (hashed(k, 5) - 0.5) * 0.08,
    ];
  },
);
/** Those that carry the resistance gene at the start, and the hardier. */
export const RESISTANT: readonly number[] = [12, 29];
export const HARDIER: readonly number[] = [3, 10, 16, 20, 25, 33, 38, 42];
const FIRST_KIND = (k: number): Kind =>
  RESISTANT.includes(k)
    ? "resistant"
    : HARDIER.includes(k)
      ? "hardier"
      : "susceptible";

/** When the first course ends, and when the second begins. */
const STOPS_AT = 1.3;
const ENDS_AT = 2.1;
const AGAIN = 3.3;

/**
 * When an easily killed one dies, and a hardier one, in a course from
 * `from`: the second course is drawn at a faster pace, to end by the
 * last step.
 */
const dieAt = (kind: Kind, k: number, from: number, pace = 1): number =>
  kind === "susceptible"
    ? from + pace * (0.25 + 0.6 * hashed(k, 7))
    : kind === "hardier"
      ? from + pace * (1.2 + 0.45 * hashed(k, 9))
      : Infinity;
const SECOND = 0.4;

/** How far it has died by `t`, dying at `at`: never, for one with the gene. */
const dying = (t: number, at: number): number =>
  at === Infinity ? 0 : eased(t, at - 0.1, at);

/** One bacterium as it is at a moment: its kind, and how alive. */
export interface Living {
  readonly kind: Kind;
  /** 1 alive, 0 dead; between, dying or being born. */
  readonly alive: number;
  /** Born after the first course, of a parent that lived through it. */
  readonly offspring: boolean;
}

/** Each bacterium's state at a moment of the story. */
export function populationAt(t: number, stopped: boolean): Living[] {
  const end = stopped ? STOPS_AT : ENDS_AT;
  // Through the first course: each dies at its time, if the course lasts.
  const first = SLOTS.map((_, k) => {
    const kind = FIRST_KIND(k);
    const at = dieAt(kind, k, 0);
    return { kind, dies: at <= end ? at : Infinity };
  });
  const left = first
    .map((f, k) => ({ ...f, k }))
    .filter((f) => f.dies === Infinity);
  // Then those left multiply: each empty place takes the nearest's kind.
  const parentOf = (k: number): Kind => {
    let best: Kind = "susceptible";
    let far = Infinity;
    for (const f of left) {
      const d = Math.hypot(
        SLOTS[f.k]![0] - SLOTS[k]![0],
        SLOTS[f.k]![1] - SLOTS[k]![1],
      );
      if (d < far) {
        far = d;
        best = f.kind;
      }
    }
    return best;
  };
  return SLOTS.map((_, k): Living => {
    const f = first[k]!;
    if (f.dies === Infinity) {
      // A survivor of the first course, met by the second.
      const again = dieAt(f.kind, k, AGAIN, SECOND);
      return {
        kind: f.kind,
        alive: 1 - dying(t, again),
        offspring: false,
      };
    }
    const dead = eased(t, f.dies - 0.12, f.dies);
    if (left.length === 0) {
      return { kind: f.kind, alive: 1 - dead, offspring: false };
    }
    // Its place is taken by a survivor's offspring.
    const kind = parentOf(k);
    const born = 2.2 + 0.5 * hashed(k, 11);
    const grown = eased(t, born, born + 0.25);
    const again = dieAt(kind, k + 100, AGAIN, SECOND);
    return t < born
      ? { kind: f.kind, alive: 1 - dead, offspring: false }
      : {
          kind,
          alive: grown * (1 - dying(t, again)),
          offspring: true,
        };
  });
}

/** Whether the antibiotic is in the body at a moment. */
export const dosedAt = (t: number, stopped: boolean): number =>
  eased(t, 0.1, 0.3) *
    (1 -
      eased(
        t,
        stopped ? STOPS_AT : ENDS_AT,
        (stopped ? STOPS_AT : ENDS_AT) + 0.15,
      )) +
  eased(t, AGAIN - 0.2, AGAIN);

// ----- The drawing ------------------------------------------------------------------------

const C = cellBuild({ form: "rod", size: 2, width: 0.42 }).colors;
const GENE = "#d1495b";
const DRUG = "#2a9d8f";
const BODY = rodOutline(0.15, 0.065, 0)[0]!;
const INNER = rodOutline(0.15, 0.065, 0, 0, 0.018)[0]!;
const PLASMID = roundOutline(0.026, 0.026, 0, 12);
const FIELD = { left: -2.45, right: 2.45, low: -0.95, high: 1.3 } as const;
/** The course's days, drawn as pills under the bacteria: two courses of seven. */
const DAYS = 7;
const PILL = rodOutline(0.07, 0.035, 0)[0]!;
const pillAt = (course: number, day: number): Vec => [
  -1.7 + day * 0.24 + course * 2.1,
  -0.62,
];

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: ResistanceBuild): Drawing {
  const t = b.course;
  const pop = populationAt(t, b.stopped);
  const turnOf = (k: number): number => (hashed(k, 13) - 0.5) * 2.4;
  const placed = (k: number, shape: readonly Vec[], s = 1): Vec[] =>
    putAll(shape, SLOTS[k]!, turnOf(k), s);
  const of = (kind: Kind) =>
    pop
      .map((p, k) => ({ ...p, k }))
      .filter((p) => p.kind === kind && p.alive > 0.05);
  const fills: Readonly<Record<Kind, string>> = {
    susceptible: C.cytoplasm,
    hardier: mix(C.cytoplasm, C.wall, 0.75),
    resistant: C.cytoplasm,
  };
  const bodies = (kind: Kind): Element[] => {
    const all = of(kind);
    return all.length === 0
      ? []
      : part(kind, [
          soft(
            all.map((p) => placed(p.k, BODY, lerp(0.55, 1, p.alive))),
            C.wall,
            { key: "body" },
          ),
          soft(
            all.map((p) => placed(p.k, INNER, lerp(0.55, 1, p.alive))),
            fills[kind],
            { key: "inside" },
          ),
        ]);
  };
  // The dead: a pale husk where each was, until another takes its place.
  const dead = pop
    .map((p, k) => ({ ...p, k }))
    .filter((p) => p.alive <= 0.95 && !(p.offspring && p.alive > 0.05))
    .filter((p) => !p.offspring || t > AGAIN);
  const husks =
    dead.length === 0
      ? []
      : part("dead", [
          strokes(
            dead.map((p) => [...placed(p.k, BODY), placed(p.k, BODY)[0]!]),
            mix(C.wall, C.cytoplasm, 0.5),
            0.012,
            { key: "husks", dash: [0.06, 0.06] },
          ),
        ]);
  const genes = of("resistant");
  const dose = dosedAt(t, b.stopped);
  const molecules = Array.from({ length: 26 }, (_, k): Vec => {
    const r = Math.floor(k / 6);
    return [
      lerp(FIELD.left + 0.15, FIELD.right - 0.15, hashed(k, 21)) +
        0.04 * libm.sin(t * 2 + k),
      TOP - (r + 0.5) * DY * 1.1 + (hashed(k, 23) - 0.5) * 0.2,
    ];
  });
  // The pills: taken on each day of a course, left in the pack if stopped.
  const day = (course: number, i: number): number =>
    course === 0
      ? 0.15 + (i / DAYS) * (ENDS_AT - 0.15)
      : AGAIN - 0.2 + (i / DAYS) * (LAST - AGAIN + 0.2);
  const pillsOf = (course: number) =>
    course === 1 && t < AGAIN - 0.4
      ? []
      : Array.from({ length: DAYS }, (_, i) => ({
          at: pillAt(course, i),
          taken:
            t >= day(course, i) &&
            !(course === 0 && b.stopped && day(0, i) > STOPS_AT),
        }));
  /** One course's pills: those left in the pack, and those taken. */
  const pack = (key: string, course: number): Element[] => {
    const pills = pillsOf(course);
    const pill = (taken: boolean) =>
      pills.filter((p) => p.taken === taken).map((p) => putAll(PILL, p.at, 0));
    return part(key, [
      ...(pill(false).length === 0
        ? []
        : [soft(pill(false), DRUG, { key: "left" })]),
      ...(pill(true).length === 0
        ? []
        : [
            strokes(
              pill(true).map((l) => [...l, l[0]!]),
              darker(DRUG, 0.05),
              0.01,
              { key: "taken" },
            ),
          ]),
    ]);
  };
  return {
    els: [
      ...husks,
      ...bodies("susceptible"),
      ...bodies("hardier"),
      ...bodies("resistant"),
      ...(genes.length === 0
        ? []
        : part("resistanceGenes", [
            strokes(
              genes.map((p) => [
                ...placed(p.k, PLASMID),
                placed(p.k, PLASMID)[0]!,
              ]),
              GENE,
              0.014,
            ),
          ])),
      ...(dose > 0.05
        ? part(
            "drug",
            [
              dots(
                molecules.map((p): [number, number, number] => [
                  p[0],
                  p[1],
                  0.026,
                ]),
                DRUG,
              ),
            ],
            dose,
          )
        : []),
      ...pack("course", 0),
      ...pack("nextCourse", 1),
    ],
    anchors: anchorsOf(pop, dead, b, t),
  };
}

function anchorsOf(
  pop: readonly Living[],
  dead: readonly { k: number }[],
  b: ResistanceBuild,
  t: number,
): Record<string, Vec> {
  const first = (kind: Kind): Vec | undefined => {
    const k = pop.findIndex((p) => p.kind === kind && p.alive > 0.5);
    return k < 0 ? undefined : SLOTS[k];
  };
  const out: Record<string, Vec> = {};
  for (const kind of ["susceptible", "hardier", "resistant"] as const) {
    const at = first(kind);
    if (at !== undefined) {
      out[kind] = at;
    }
  }
  if (out["resistant"] !== undefined) {
    out["resistanceGenes"] = out["resistant"];
  }
  if (dead.length > 0) {
    out["dead"] = SLOTS[dead[dead.length - 1]!.k]!;
  }
  out["course"] = pillAt(0, b.stopped && t > STOPS_AT ? DAYS - 1 : 0);
  if (t >= AGAIN - 0.4) {
    out["nextCourse"] = pillAt(1, 0);
  }
  return out;
}

// ----- The component ----------------------------------------------------------------------

const resistanceProps = z.object({
  /** Antibiotic resistance by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 the first days of a course, 2 its end, 3 those left multiply, 4 the drug again. */
  course: z.number().default(0),
  /** True for a course stopped after its first days: the hardier are left too. */
  stopped: z.boolean().default(false),
  outline: z.string().optional(),
});
type ResistanceProps = z.infer<typeof resistanceProps>;

function resistanceOf(p: ResistanceProps): ResistanceBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts the steps from the infection to the antibiotic given again, from 0 to ${LAST}, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    stopped: p.stopped,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const resistanceBuild = (
  given: Record<string, unknown>,
): ResistanceBuild => resistanceOf(resistanceProps.parse(given));
export const drawResistance = (b: ResistanceBuild): Element[] => drawing(b).els;
export const resistanceAnchors = (
  b: ResistanceBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function resistanceAbsent(b: ResistanceBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    susceptible: `the easily killed are gone by "course" 1.3; with "stopped": true some come back from 3`,
    hardier: b.stopped
      ? `the hardier are killed only by the second course, at "course" 4`
      : `a whole course kills the hardier by "course" 2; with "stopped": true they are left`,
    dead: `none has died yet: the first die after "course" 0.25`,
    nextCourse: `the next course is given from "course" 3.1`,
    drug: b.stopped
      ? `the antibiotic is given from "course" 0.1 to 1.3, and again from 3.1`
      : `the antibiotic is given from "course" 0.1 to 2.1, and again from 3.1`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const AntibioticResistance = component({
  describe:
    "How antibiotic resistance arises: an infection of bacteria under a course of an antibiotic, the easily killed dying first and the hardier later, those with a resistance gene living through it and multiplying, so the next course fails; or a course stopped early, which leaves the hardier too.",
  props: resistanceProps,
  presets: "asset",
  render: (p: ResistanceProps): Element[] => {
    const b = resistanceOf(p);
    return [
      group(
        { key: "antibioticResistance", trueColor: true, scaleWidth: true },
        lined(
          drawResistance(b),
          b.outline,
          ["susceptible", "hardier", "resistant"],
          ["inside"],
        ),
      ),
    ];
  },
  anchors: (p: ResistanceProps) => resistanceAnchors(resistanceOf(p)),
  absent: (p: ResistanceProps) => resistanceAbsent(resistanceOf(p)),
  bounds: () =>
    [
      FIELD.left - 0.1,
      FIELD.low - 0.1,
      FIELD.right + 0.1,
      FIELD.high + 0.1,
    ] as const,
});
