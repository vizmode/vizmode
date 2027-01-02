/**
 * Atoms, elements and the periodic table (notebooks/assets.md, "Atoms,
 * elements and the periodic table"): an atom at one true scale; how the
 * picture of it changed, and what forced each change; protons, neutrons
 * and electrons, counted; all 118 elements, set down in order as shells
 * fill; what runs up and down along them; the gaps Mendeleev left; three
 * ways atoms hold together; and where the elements were made.
 *
 * "shows" picks the picture, and "step" goes through it. With "count",
 * "protons", "neutrons" and "electrons" draw any atom up to calcium.
 *
 * `zoomAt` is the one scale of the first view: the cloud, the proton and
 * the width told are drawn from it, so that how empty an atom is isn't
 * only said. The table's shape is `periodic-table.ts`'s, from NIST.
 */

import type { Puff, Tones } from "./atom-art.ts";
import {
  ATOM,
  cloud,
  glow,
  signs,
  sparks,
  sphere,
  spheres,
  windowOn,
  windowRim,
} from "./atom-art.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, ramp } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { electrons, insideWire } from "./electric-art.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import type { Block, PeriodicElement } from "./periodic-table.ts";
import { PERIODIC, ROW_ENDS, elementOf } from "./periodic-table.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const ATOM_VIEWS = [
  "atom",
  "models",
  "count",
  "table",
  "trends",
  "gaps",
  "bonds",
  "origins",
] as const;
export type AtomView = (typeof ATOM_VIEWS)[number];
export const LAST: Readonly<Record<AtomView, number>> = {
  atom: 5,
  models: 3,
  count: 3,
  table: 6,
  trends: 2,
  gaps: 2,
  bonds: 2,
  origins: 4,
};
export interface AtomsBuild {
  readonly shows: AtomView;
  readonly step: number;
  /** Any atom, in "count", in place of the step's. */
  readonly counts?: Counts | undefined;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** In meters: the Bohr radius, where hydrogen's electron is likeliest, and the proton's radius (CODATA 2022). */
export const SIZES = {
  electron: 5.29177210544e-11,
  proton: 8.4075e-16,
} as const;
/** How many times as heavy a proton is as an electron (CODATA 2022). */
export const HEAVIER = 1836.152673;
/** The lines of light hydrogen gives off that an eye can see, in nanometers (NIST). */
export const HYDROGEN_LINES = [
  { nm: 410.2, hue: "#7a4fd0" },
  { nm: 434.0, hue: "#4a5fe0" },
  { nm: 486.1, hue: "#1f9fb5" },
  { nm: 656.3, hue: "#d8402f" },
] as const;
/** What Mendeleev said of elements nobody had seen, and what was found. */
export const PREDICTED = [
  {
    key: "gallium",
    z: 31,
    called: "eka-aluminum",
    found: "gallium, 1875",
    weight: [68, 69.7],
    density: [5.9, 5.94],
  },
  {
    key: "germanium",
    z: 32,
    called: "eka-silicon",
    found: "germanium, 1886",
    weight: [72, 72.6],
    density: [5.5, 5.47],
  },
] as const;
/** The elements NIST marks as artificially prepared. */
export const PREPARED: readonly number[] = [
  43,
  61,
  ...Array.from({ length: 26 }, (_, i) => 93 + i),
];
/** Cubic centimeters that the same number of atoms of each takes up, and 12 grams of carbon holds: its weight over its density. */
export const roomOf = (e: PeriodicElement): number | undefined =>
  e.density === null
    ? undefined
    : Number(e.weight.replace(/[()]/g, "")) / e.density;

// ----- An atom at its own scale ---------------------------------------------------------------------

/** How wide a Bohr radius is drawn before coming closer. */
const WIDE = 0.9;
const LENS = { at: [-4.75, 0.2] as Vec, r: 2.3 } as const;
/** Each step is ten times closer. */
export const zoomAt = (step: number): number =>
  libm.exp(step * 2.302585092994046);
/** How large the proton is drawn, and how many meters the view is across. */
export const seenAt = (
  step: number,
): { readonly proton: number; readonly across: number } => {
  const per = (WIDE * zoomAt(step)) / SIZES.electron;
  return { proton: SIZES.proton * per, across: (2 * LENS.r) / per };
};
/** How likely the electron is to be within `r` Bohr radii: hydrogen's own cloud. */
export const within = (r: number): number =>
  1 - libm.exp(-2 * r) * (1 + 2 * r + 2 * r * r);
/** Where the electron was found, over and over, seen flat, in Bohr radii. */
const FOUND: readonly Vec[] = Array.from({ length: 1100 }, (_, i): Vec => {
  const u = (i + 0.5) / 1100;
  let [lo, hi] = [0, 12];
  for (let n = 0; n < 40; n++) {
    const mid = (lo + hi) / 2;
    if (within(mid) < u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const up = 2 * hashed(i, 3) - 1;
  const a = hashed(i, 7) * TAU;
  const flat = lo * Math.sqrt(1 - up * up);
  return [flat * libm.cos(a), flat * libm.sin(a)];
});

// ----- An atom, counted --------------------------------------------------------------------------------

export interface Counts {
  readonly protons: number;
  readonly neutrons: number;
  readonly electrons: number;
}
/** Carbon-12, carbon-14, nitrogen-14, and that with an electron gone. */
export const COUNTED: readonly Counts[] = [
  { protons: 6, neutrons: 6, electrons: 6 },
  { protons: 6, neutrons: 8, electrons: 6 },
  { protons: 7, neutrons: 7, electrons: 7 },
  { protons: 7, neutrons: 7, electrons: 6 },
];
export const MOST: Counts = { protons: 20, neutrons: 28, electrons: 20 };
export const countsAt = (step: number): Counts => {
  const i = Math.min(COUNTED.length - 2, Math.floor(step));
  const t = ramp(step - i, 0.15, 0.85);
  const [a, b] = [COUNTED[i]!, COUNTED[i + 1]!];
  return {
    protons: lerp(a.protons, b.protons, t),
    neutrons: lerp(a.neutrons, b.neutrons, t),
    electrons: lerp(a.electrons, b.electrons, t),
  };
};
/** How many electrons each shell has, filled as NIST gives the first twenty: 2, 8, 8, then 2. */
export const shellsOf = (electrons: number): number[] => {
  const out: number[] = [];
  let left = electrons;
  for (const most of [2, 8, 8, 2]) {
    if (left > 1e-6) {
      out.push(Math.min(most, left));
      left -= most;
    }
  }
  return out;
};
/** The whole particles of a count on its way: one that turns into another adds none. */
export const wholeOf = (c: Counts): Counts => {
  const protons = Math.round(c.protons);
  return {
    protons,
    neutrons: Math.round(c.protons + c.neutrons) - protons,
    electrons: Math.round(c.electrons),
  };
};
/** What an atom is called: by its protons, its mass number and its charge. */
export const calledOf = (c: Counts): string => {
  const n = wholeOf(c);
  const e = elementOf(Math.max(1, n.protons));
  const charge = n.protons - n.electrons;
  const sign =
    charge === 0 ? "" : `, charge ${charge > 0 ? "+" : "−"}${Math.abs(charge)}`;
  return `${e.name}-${n.protons + n.neutrons}${sign}`;
};

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  track: "#d7dce2",
  lens: "#e4eef6",
  lensRim: "#7f9db5",
  cloud: "#3f78c2",
  /** The cloud, and where the electron was found in it, on the dark. */
  haze: "#74b2ff",
  spark: "#d3e6ff",
  dark: "#1a2331",
  darkRim: "#56657a",
  gilt: "#f2c14b",
  proton: "#d1483f",
  neutron: "#8b929c",
  electron: "#2f73c4",
  ring: "#8fb0d6",
  pudding: "#eab08a",
  puddingRim: "#b9744c",
  gold: "#d3a233",
  alpha: "#1c8f86",
  turned: "#d1483f",
  field: "#8dbb7c",
  fieldToo: "#7fb06d",
  s: "#f2b5a7",
  p: "#f3d68c",
  d: "#a9cfe0",
  f: "#c3b2e2",
  sInk: "#c2513c",
  pInk: "#a97a14",
  dInk: "#2f7fa3",
  fInk: "#7d5cb8",
  room: "#1c8f86",
  holds: "#b8701d",
  hoped: "#8a63b8",
  found: "#1c8f86",
  oxygen: "#f4c6c0",
  oxygenRim: "#c2513c",
  hydrogen: "#dfe3e8",
  hydrogenRim: "#7c8794",
  sodium: "#d9c5ef",
  sodiumRim: "#7d5cb8",
  chlorine: "#c9e6bd",
  chlorineRim: "#4f8740",
  copper: "#e9b98d",
  copperRim: "#a9652a",
  bang: "#8a63b8",
  stars: "#d08a1f",
  burst: "#d1483f",
  merge: "#a97a14",
  made: "#2f7fa3",
} as const;
const BLOCK: Readonly<Record<Block, readonly [string, string]>> = {
  s: [HUE.s, HUE.sInk],
  p: [HUE.p, HUE.pInk],
  d: [HUE.d, HUE.dInk],
  f: [HUE.f, HUE.fInk],
};

const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  color: string = HUE.said,
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.38], size, align, color),
  );
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n`. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.1);
/** How plain something is that is there only at step `n`. */
const turn = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15)) *
  (1 - ramp(step, n + 0.05, n + 0.42));
/** The same for what takes another's place: one has gone just as the next comes. */
const swapped = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.8, n - 0.45)) *
  (1 - ramp(step, n + 0.03, n + 0.2));
const bar = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element => facets([box(x0, y0, x1, y1)], fill, { key, ...extra });
const paper = (
  [x0, y0, x1, y1]: Box,
  rim: string = HUE.cardRim,
  width = 0.03,
): Element[] => [
  bar("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  lines([[...box(x0, y0, x1, y1), [x0, y0]]], width, {
    key: "paperRim",
    stroke: rim,
  }),
];
const rim = (
  key: string,
  loop: readonly Vec[],
  stroke: string,
  width = 0.025,
): Element =>
  path(P.polyline(loop, true), {
    key,
    fill: null,
    stroke,
    width,
    join: "round",
  });
const curve = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.polyline(line), {
    key,
    fill: null,
    stroke,
    width,
    cap: "round",
    join: "round",
    ...extra,
  });
const on = (c: Vec, r: number, turn: number): Vec => [
  c[0] + r * libm.cos(turn * TAU),
  c[1] + r * libm.sin(turn * TAU),
];

// ----- "atom" ----------------------------------------------------------------------------------------------

const ATOM_SAID = [
  "A hydrogen atom. Its one electron is a cloud of where it may be. In the middle is a proton, too small to see here.",
  "Ten times closer. The cloud is all around, and there is still nothing to see in the middle.",
  "A hundred times closer. Still nothing.",
  "A thousand times closer. Still less than a speck.",
  "Ten thousand times closer, and there it is: a proton, the whole nucleus of this atom.",
  "A hundred thousand times closer. Nearly all the atom's weight is in here, and the edge of its cloud is far away.",
] as const;
const acrossSaid = (m: number): string => {
  const [n, unit] =
    m > 1e-10
      ? [m * 1e9, "nanometers"]
      : m > 1e-13
        ? [m * 1e12, "picometers"]
        : [m * 1e15, "femtometers"];
  return `${n >= 10 ? Math.round(n) : n.toFixed(n < 1 ? 2 : 1)} ${unit}`;
};
/** Meters, if the proton were a pea 8 millimeters across. */
export const PEA = 0.008;
export const AWAY = (SIZES.electron * PEA) / (2 * SIZES.proton);
/** A football field, goal line to goal line, in meters: 100 yards. */
export const FIELD = 91.44;
function atom({ step }: AtomsBuild): Element[] {
  const { at, r } = LENS;
  const k = WIDE * zoomAt(step);
  const seen = seenAt(step);
  const found = FOUND.flatMap(([x, y]): Puff[] => {
    const [u, v] = [x * k, y * k];
    return Math.hypot(u, v) < r - 0.05 ? [[at[0] + u, at[1] + v, 0.022]] : [];
  });
  const [x0, per] = [0.35, 6.6 / AWAY];
  const fields = [0, 1, 2];
  const y = -0.35;
  const tall = 48.8 * per;
  return [
    group({ key: "zoomedIn" }, [
      ...windowOn(at, r),
      cloud("cloud", at, r, k, HUE.haze, 0.92),
      ...sparks("found", found, HUE.spark, 0.55),
      windowRim(at, r),
    ]),
    ...part(
      "proton",
      seen.proton > 0.004
        ? [
            ...(seen.proton > 0.02
              ? [
                  glow(
                    "glow",
                    at,
                    Math.min(r - 0.05, 1.9 * seen.proton),
                    "#ffd9a8",
                    0.5,
                  ),
                ]
              : []),
            sphere("ball", at, seen.proton, ATOM.proton, BEHIND),
          ]
        : [],
    ),
    ...part(
      "hidden",
      seen.proton > 0.03
        ? []
        : [
            lines(
              [0, 0.25, 0.5, 0.75].map((t) => [
                on(at, 0.16, t),
                on(at, 0.34, t),
              ]),
              0.03,
              { key: "marks", stroke: "#ffe0da" },
            ),
          ],
    ),
    group({ key: "howWide" }, [
      lines(
        [
          [
            [at[0] - r, -2.35],
            [at[0] + r, -2.35],
          ],
          [
            [at[0] - r, -2.27],
            [at[0] - r, -2.43],
          ],
          [
            [at[0] + r, -2.27],
            [at[0] + r, -2.43],
          ],
        ],
        0.03,
        { key: "bar", stroke: HUE.said },
      ),
      word("across", acrossSaid(seen.across), [at[0], -2.75], 0.27, "center"),
    ]),
    group({ key: "pea" }, [
      word(
        "name",
        "If the proton were a pea, 8 millimeters across",
        [-1.7, 2.45],
        0.29,
        "left",
        HUE.proton,
      ),
      word(
        "away",
        `the electron would most likely be ${Math.round(AWAY / 10) * 10} meters away.`,
        [-1.7, 1.98],
        0.29,
        "left",
        HUE.cloud,
      ),
      ...fields.flatMap((i) => {
        const a = x0 + i * FIELD * per;
        return [
          ...[0, 1, 2, 3].map((n) =>
            facets(
              [
                box(
                  a + (n / 4) * FIELD * per,
                  y - tall / 2,
                  a + ((n + 1) / 4) * FIELD * per,
                  y + tall / 2,
                ),
              ],
              n % 2 === 0 ? HUE.field : HUE.fieldToo,
              { key: `field${i}Strip${n}`, ...BEHIND },
            ),
          ),
          lines(
            [0, 0.25, 0.5, 0.75, 1].map((t) => [
              [a + t * FIELD * per, y - tall / 2 + 0.06],
              [a + t * FIELD * per, y + tall / 2 - 0.06],
            ]),
            0.025,
            { key: `yards${i}`, stroke: "#eef5e6" },
          ),
        ];
      }),
      sphere("here", [x0, y], 0.1, ATOM.proton),
      curve(
        "likely",
        Array.from({ length: 21 }, (_, i) =>
          on([x0, y], AWAY * per, lerp(-0.035, 0.035, i / 20)),
        ),
        HUE.cloud,
        0.06,
      ),
      lines(
        [
          [
            [x0, y - tall / 2 - 0.28],
            [x0 + AWAY * per, y - tall / 2 - 0.28],
          ],
        ],
        0.025,
        { key: "way", stroke: HUE.said },
      ),
      word(
        "hereName",
        "the pea",
        [x0 - 0.15, y + 0.12],
        0.26,
        "right",
        HUE.proton,
      ),
      word(
        "fieldName",
        "football fields, 100 yards each",
        [x0 + 2.4, y + tall / 2 + 0.16],
        0.25,
        "left",
      ),
      word(
        "wayName",
        "2¾ fields",
        [x0 + 3.3, y - tall / 2 - 0.66],
        0.26,
        "center",
      ),
    ]),
    ...small(
      "weight",
      [
        "The proton has 99.95 of every 100 parts of the atom's weight. So most of an",
        "atom is empty of anything solid. What fills it is the electron's cloud.",
      ],
      [-1.7, -2.15],
      "left",
      HUE.said,
      0.25,
    ),
    ...titles("How empty is an atom?", ATOM_SAID[saidAt(step)]!),
  ];
}

// ----- "models" --------------------------------------------------------------------------------------------

const MODELS = [
  { key: "thomson", year: "1904", name: "a pudding" },
  { key: "rutherford", year: "1911", name: "a nucleus" },
  { key: "bohrRings", year: "1913", name: "rings" },
  { key: "cloudy", year: "1926", name: "a cloud" },
] as const;
const MODELS_SAID = [
  "J. J. Thomson found the electron, smaller than any atom. So atoms have parts, and he pictured how they sit.",
  "Ernest Rutherford's group shot particles at thin gold. A few came back, so something small and heavy is there.",
  "Niels Bohr: an electron may have only certain energies. Drawn as rings, they give hydrogen's colors.",
  "Erwin Schrödinger: an electron is a wave as well, with no track. All there is to draw is where it may be found.",
] as const;
const SHOWN = { at: [-4.75, 0.5] as Vec, r: 2.15, atom: 1.75 } as const;
/** Where Thomson's eleven electrons sat, and where Rutherford's might be. */
const SEATS: readonly (readonly [Vec, Vec])[] = (() => {
  // Each goes to the place nearest its own way around, the middle one last.
  const inner = [0, 1, 2, 3].map((j) => [j / 4, 0.42] as const);
  const outer = [0, 1, 2, 3, 4, 5].map((j) => [j / 6, 0.78] as const);
  const before = [...inner, ...outer].toSorted((a, b) => a[0] - b[0]);
  return [...before, [0, 0] as const].map(([t, r], j) => [
    on(SHOWN.at, SHOWN.atom * r, t),
    on(
      SHOWN.at,
      SHOWN.atom * (0.4 + 0.56 * hashed(j, 5)),
      (j + 0.5 * hashed(j, 9)) / 11,
    ),
  ]);
})();
const ORBIT = on(SHOWN.at, 0.7 * SHOWN.atom, 0.12);
/**
 * The picture of the atom, which is one picture that changes: the plus
 * charge draws in to the nucleus and stays, the electrons leave their
 * seats, one of them takes a ring, and then it spreads into a cloud.
 */
function pictured(step: number): Element[] {
  const { at, r, atom: a } = SHOWN;
  const drawnIn = ramp(step, 0.12, 0.72);
  const between = ramp(step, 0.1, 0.85);
  const one = ramp(step, 1.15, 1.8);
  const electron = (j: number): Vec => {
    const [p, q] = SEATS[j]!;
    const now: Vec = [lerp(p[0], q[0], between), lerp(p[1], q[1], between)];
    return j === 1
      ? [lerp(now[0], ORBIT[0], one), lerp(now[1], ORBIT[1], one)]
      : now;
  };
  const rest = 1 - ramp(step, 1.15, 1.6);
  const last = 1 - ramp(step, 2.3, 2.8);
  const haze = ramp(step, 2.15, 2.8);
  return [
    group({ key: "seenIn" }, [...windowOn(at, r), windowRim(at, r)]),
    ...part(
      "thomson",
      step < 0.8
        ? [sphere("positive", at, lerp(a, 0.1, drawnIn), ATOM.pudding, BEHIND)]
        : [],
      1 - ramp(step, 0.62, 0.8),
    ),
    ...part(
      "cloudy",
      haze <= 0.01
        ? []
        : [
            cloud("haze", at, r - 0.03, 0.36 * a, HUE.haze, 0.92),
            ...sparks(
              "found",
              FOUND.flatMap(([x, y]): Puff[] =>
                Math.hypot(x, y) * 0.36 * a < r - 0.05
                  ? [[at[0] + x * 0.36 * a, at[1] + y * 0.36 * a, 0.02]]
                  : [],
              ),
              HUE.spark,
              0.55,
            ),
          ],
      haze,
    ),
    ...part(
      "bohrRings",
      step > 1.2 && step < 2.8
        ? [0.4, 0.7, 1].map((q, j) =>
            rim(`ring${j}`, oval(at, a * q, a * q, 56), HUE.ring, 0.03),
          )
        : [],
      Math.min(ramp(step, 1.25, 1.75), 1 - ramp(step, 2.2, 2.75)),
    ),
    ...part(
      "rutherford",
      step > 0.5
        ? [
            glow("glow", at, 0.34, "#ffb48f", 0.6),
            sphere("middle", at, 0.11, ATOM.proton, BEHIND),
          ]
        : [],
      ramp(step, 0.55, 0.75),
    ),
    ...part("electrons", [
      ...(rest > 0.01
        ? [
            group(
              { key: "others", ...(rest < 0.99 ? { opacity: rest } : {}) },
              electrons(
                "balls",
                SEATS.flatMap((_, j) => (j === 1 ? [] : [electron(j)])),
                0.12,
                true,
              ),
            ),
          ]
        : []),
      ...(last > 0.01
        ? [
            group(
              { key: "one", ...(last < 0.99 ? { opacity: last } : {}) },
              electrons("balls", [electron(1)], 0.12 + 0.02 * one, true),
            ),
          ]
        : []),
    ]),
  ];
}
/** What was seen that forced each picture. */
function evidence(i: number, step: number): Element[] {
  const [x, top] = [-1.9, 2.5];
  const end = 7.4;
  const [lo, hi] = [0.45, 2.3];
  const mid = (lo + hi) / 2;
  const head = (s: string): Element =>
    word("name", s, [x, top], 0.3, "left", HUE.turned);
  const says = (all: readonly string[], y = 0, key = "says", hue?: string) =>
    small(key, all, [x, y], "left", hue ?? HUE.said, 0.27);
  /** A bright line: its light, and the line in it. */
  const ray = (
    key: string,
    ways: readonly (readonly Vec[])[],
    color: string,
    width: number,
  ): Element[] => [
    lines(ways, 4 * width, {
      key: `${key}Light`,
      stroke: color,
      opacity: 0.22,
      container: false,
    }),
    lines(ways, width, { key, stroke: color }),
  ];
  if (i === 0) {
    const way = through(
      [
        [x + 0.35, mid - 0.12],
        [1.2, mid - 0.12],
        [2.6, mid - 0.04],
        [4.0, mid + 0.18],
        [end - 0.42, mid + 0.55],
      ],
      8,
    );
    return [
      head("What forced it: the electron, 1897"),
      path(P.rect(x + 0.2, lo + 0.2, end - x - 0.4, hi - lo - 0.4, 0.3), {
        key: "tube",
        fill: linear(
          [0, hi],
          [0, lo],
          [
            [0, "#c5dcf055"],
            [0.3, "#c5dcf018"],
            [1, "#c5dcf038"],
          ],
        ),
        stroke: null,
        ...BEHIND,
      }),
      path(P.rect(1.3, hi - 0.52, 2.5, 0.16, 0.06), {
        key: "plateUp",
        fill: linear([0, hi - 0.36], [0, hi - 0.52], ["#ff9d90", "#c33f35"]),
        stroke: null,
        ...BEHIND,
      }),
      path(P.rect(1.3, lo + 0.36, 2.5, 0.16, 0.06), {
        key: "plateDown",
        fill: linear([0, lo + 0.52], [0, lo + 0.36], ["#9cc6ee", "#2f6fb8"]),
        stroke: null,
        ...BEHIND,
      }),
      ...ray("ray", [way], "#8fd3ff", 0.055),
      glow("spot", way.at(-1)!, 0.32, "#d9f2ff", 0.95),
      ...signs("plus", [[4.1, hi - 0.44, 0.25]], true, "#ff9d90"),
      ...signs("minus", [[4.1, lo + 0.44, 0.25]], false, "#9cc6ee"),
      ...says([
        "A ray in an empty glass tube bends toward the plus side, so it carries a",
        "minus charge. Thomson found it was a stream of particles smaller than",
        "atoms: electrons. An atom has no charge, so the rest must be plus: a ball",
        "of it, with the electrons in it like raisins in a pudding.",
      ]),
    ];
  }
  if (i === 1) {
    const rows = [-3, -2, -1, 0, 1, 2, 3].map((j) => mid + j * 0.24 - 0.06);
    const go = ramp(step, 0.3, 0.95);
    const foil = 3.2;
    const tracks: readonly (readonly [boolean, readonly Vec[]])[] = rows.map(
      (y, j) =>
        j === 2
          ? [
              true,
              through(
                [
                  [x + 0.15, y],
                  [foil - 0.5, y],
                  [foil - 0.16, y + 0.04],
                  [foil - 0.5, y + 0.12],
                  [x + 0.9, y + 0.12],
                ],
                8,
              ),
            ]
          : j === 4
            ? [
                true,
                through(
                  [
                    [x + 0.15, y],
                    [foil - 0.3, y],
                    [foil + 0.05, y + 0.03],
                    [foil + 0.9, y + 0.3],
                    [foil + 1.7, y + 0.62],
                  ],
                  8,
                ),
              ]
            : [
                false,
                [
                  [x + 0.15, y],
                  [end - 0.15, y],
                ],
              ],
    );
    // All keep one pace, each along its own way.
    const upTo = (l: readonly Vec[]): readonly Vec[] => {
      let left = go * (end - x - 0.3);
      const gone: Vec[] = [l[0]!];
      for (let n = 1; n < l.length && left > 0; n++) {
        const [a, b] = [l[n - 1]!, l[n]!];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const t = Math.min(1, left / d);
        gone.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
        left -= d;
      }
      return gone.length > 1 ? gone : [l[0]!, l[0]!];
    };
    return [
      head("What forced it: gold foil, 1909"),
      facets([box(foil - 0.17, lo + 0.04, foil + 0.17, hi - 0.04)], HUE.gold, {
        key: "foil",
        opacity: 0.45,
        ...BEHIND,
      }),
      ...ray(
        "through",
        tracks.filter(([t]) => !t).map(([, l]) => upTo(l)),
        "#5fd6c4",
        0.035,
      ),
      ...ray(
        "turnedBack",
        tracks.filter(([t]) => t).map(([, l]) => upTo(l)),
        "#ff8674",
        0.045,
      ),
      ...spheres(
        "nuclei",
        rows.map((y) => [foil, y + 0.05, 0.05] as const),
        ATOM.proton,
      ),
      ...says([
        "Most went straight through. One in every few thousand came back, “as if",
        "you fired a 15-inch shell at a piece of tissue paper and it came back and",
        "hit you,” Rutherford said. A cloud of charge can't do that. Something",
        "very small must hold all the plus charge, and nearly all the weight.",
      ]),
    ];
  }
  if (i === 2) {
    const at = (nm: number): number =>
      lerp(x + 0.5, end - 0.5, (nm - 390) / 310);
    return [
      head("What forced it: hydrogen's own colors"),
      ...HYDROGEN_LINES.flatMap((l) => [
        path(P.rect(at(l.nm) - 0.3, lo + 0.48, 0.6, hi - lo - 0.56, 0.02), {
          key: `light${Math.round(l.nm)}`,
          fill: linear(
            [at(l.nm) - 0.3, 0],
            [at(l.nm) + 0.3, 0],
            [
              [0, `${l.hue}00`],
              [0.5, `${l.hue}88`],
              [1, `${l.hue}00`],
            ],
          ),
          stroke: null,
          ...BEHIND,
        }),
        bar(
          `line${Math.round(l.nm)}`,
          [at(l.nm) - 0.045, lo + 0.48, at(l.nm) + 0.045, hi - 0.08],
          mix(l.hue, "#ffffff", 0.3),
          BEHIND,
        ),
        word(
          `nm${Math.round(l.nm)}`,
          l.nm.toFixed(0),
          [at(l.nm), lo + 0.14],
          0.25,
          "center",
          "#c3ccd8",
        ),
      ]),
      ...says([
        "Glowing hydrogen gives only certain colors (in nanometers), and always",
        "the same. An electron that drops from ring to ring gives one of them.",
      ]),
      ...says(
        [
          "The rings are a useful fiction. Electrons don't circle like planets. But",
          "the rings rightly count how many electrons are near and how many far, so",
          "chemists, and schools, still draw them.",
        ],
        -0.85,
        "fiction",
        HUE.turned,
      ),
    ];
  }
  const screen: Vec = [5.9, mid];
  return [
    head("What forced it: electrons are waves, too"),
    ...[0.3, 0.55, 0.78].map((q, n) =>
      rim(
        `wave${n}`,
        oval(screen, q, q, 44),
        mix("#8fd3ff", HUE.dark, 0.2 + 0.2 * n),
        0.09,
      ),
    ),
    glow("spot", screen, 0.3, "#d9f2ff", 1),
    ...ray(
      "beam",
      [
        [
          [x + 0.2, mid],
          [0.85, mid],
        ],
      ],
      "#8fd3ff",
      0.06,
    ),
    facets(
      [-0.78, -0.55, -0.3, 0, 0.3, 0.55, 0.78].map((q) => [
        [1.0, mid],
        [screen[0] - 0.9, mid + q - 0.03],
        [screen[0] - 0.9, mid + q + 0.03],
      ]),
      "#8fd3ff",
      { key: "spread", opacity: 0.45, ...BEHIND },
    ),
    path(P.rect(0.83, mid - 0.6, 0.2, 1.2, 0.03), {
      key: "crystal",
      fill: linear([0.83, 0], [1.03, 0], ["#f6dc96", "#a97a14"]),
      stroke: null,
      ...BEHIND,
    }),
    ...says([
      "Electrons sent at a crystal spread into rings, as only waves do. Schrödinger",
      "wrote how such a wave fits around a nucleus. It gives hydrogen's colors, as",
      "the rings did, and can be carried on to larger atoms. Each dot is a place",
      "where the electron might be found. It is most often near the middle.",
    ]),
  ];
}
function models({ step }: AtomsBuild): Element[] {
  const now = saidAt(step);
  return [
    ...pictured(step),
    group({ key: "evidence" }, [
      bar("dark", [-1.9, 0.45, 7.4, 2.3], HUE.dark),
      rim("darkRim", box(-1.9, 0.45, 7.4, 2.3), HUE.darkRim, 0.03),
    ]),
    ...MODELS.flatMap((_, i) =>
      part(`forced${i}`, evidence(i, step), swapped(step, i)),
    ),
    group({ key: "whenEach" }, [
      lines(
        [
          [
            [-6.6, -2.35],
            [6.6, -2.35],
          ],
        ],
        0.03,
        { key: "line", stroke: HUE.said },
      ),
      ...MODELS.flatMap((m, i) => {
        const at: Vec = [-5.4 + i * 3.6, -2.35];
        const lit = now === i;
        return [
          dots(
            [[at[0], at[1], lit ? 0.14 : 0.08]],
            lit ? HUE.turned : HUE.said,
            { key: `dot${i}` },
          ),
          word(
            `year${i}`,
            `${m.year}: ${m.name}`,
            [at[0], at[1] - 0.52],
            0.27,
            "center",
            lit ? HUE.turned : HUE.said,
          ),
        ];
      }),
    ]),
    ...titles("How the picture of the atom changed", MODELS_SAID[now]!),
  ];
}

// ----- "count" -----------------------------------------------------------------------------------------------

const COUNT_SAID = [
  "Six protons make it carbon. With six neutrons as well it is carbon-12, as about 99 of 100 carbon atoms are.",
  "Two neutrons more, and it is still carbon: carbon-14, a heavier kind. Kinds of one element are its isotopes.",
  "One neutron turned into a proton, as happens by itself in carbon-14, and now it is another element: nitrogen.",
  "One electron fewer. It is still nitrogen, and now it has a charge. An atom with a charge is an ion.",
] as const;
/** Places for the nucleus's particles, packed from the middle. */
const PACKED: readonly Vec[] = (() => {
  const all: Vec[] = [];
  for (let r = -5; r <= 5; r++) {
    for (let c = -5; c <= 5; c++) {
      all.push([c + (Math.abs(r) % 2) / 2 - 0.12, r * 0.87 + 0.07]);
    }
  }
  return all.toSorted((a, b) => Math.hypot(...a) - Math.hypot(...b));
})();
const shown = (n: number, i: number): number => clamp(n - i);
/** Whether each place holds a proton: in turn, until one kind runs out. */
const kinds = (protons: number, neutrons: number): boolean[] => {
  const all: boolean[] = [];
  let [p, n] = [0, 0];
  for (let i = 0; i < protons + neutrons; i++) {
    const proton = n >= neutrons || (i % 2 === 0 && p < protons);
    all.push(proton);
    p += proton ? 1 : 0;
    n += proton ? 0 : 1;
  }
  return all;
};
/**
 * The nucleus's particles: where each is, how large, and how far it is a
 * proton. A neutron that turns into a proton does so in its place.
 */
export const nucleons = (
  c: Counts,
): { readonly at: Vec; readonly size: number; readonly proton: number }[] => {
  const [p, n] = [Math.floor(c.protons + 1e-6), Math.floor(c.neutrons + 1e-6)];
  const turned = c.protons - p;
  const total = c.protons + c.neutrons;
  const turns = turned > 1e-6 && Math.abs(total - Math.round(total)) < 1e-6;
  const now = turns
    ? kinds(p, n + 1)
    : kinds(Math.ceil(c.protons - 1e-6), Math.ceil(c.neutrons - 1e-6));
  const next = turns ? kinds(p + 1, n) : now;
  let [ps, ns] = [0, 0];
  const all = now.map((proton, i) => {
    const size = turns
      ? 1
      : proton
        ? shown(c.protons, ps++)
        : shown(c.neutrons, ns++);
    const to = next[i]!;
    return {
      at: PACKED[i]!,
      size,
      proton: proton === to ? Number(proton) : proton ? 1 - turned : turned,
    };
  });
  // The whole is set about the middle.
  const weight = all.reduce((sum, q) => sum + q.size, 0);
  const mid = [0, 1].map(
    (d) =>
      all.reduce((sum, q) => sum + q.size * q.at[d as 0 | 1], 0) /
      Math.max(1e-6, weight),
  );
  return all.map((q) => ({ ...q, at: [q.at[0] - mid[0]!, q.at[1] - mid[1]!] }));
};
function counted(c: Counts, at: Vec): Element[] {
  const all = nucleons(c).filter((q) => q.size > 0.01);
  const r = Math.min(0.27, 0.92 / Math.sqrt(c.protons + c.neutrons + 1));
  const puff = (q: (typeof all)[number]): Puff => [
    at[0] + q.at[0] * r * 2,
    at[1] + q.at[1] * r * 2,
    r * q.size,
  ];
  const [protons, neutrons] = [
    all.filter((q) => q.proton >= 0.5),
    all.filter((q) => q.proton < 0.5),
  ];
  const balls = (some: typeof all): Element[] => [
    group(
      { key: "balls" },
      some.map((q, i) => {
        const [x, y, size] = puff(q);
        return sphere(
          `${i}`,
          [x, y],
          size,
          [0, 1, 2].map((n) =>
            mix(
              ATOM.neutron[n as 0 | 1 | 2],
              ATOM.proton[n as 0 | 1 | 2],
              q.proton,
            ),
          ) as unknown as Tones,
          BEHIND,
        );
      }),
    ),
  ];
  const shells = shellsOf(c.electrons);
  const radii = [1.35, 1.72, 2.08, 2.42];
  const places = shells.flatMap((n, i) =>
    Array.from({ length: Math.ceil(n - 1e-6) }, (_, j) => ({
      at: on(
        at,
        radii[i]!,
        0.25 + j / Math.max(1, Math.ceil(n - 1e-6)) + i * 0.06,
      ),
      size: shown(n, j),
    })),
  );
  return [
    ...part(
      "countRings",
      shells.map((_, i) =>
        rim(`ring${i}`, oval(at, radii[i]!, radii[i]!, 64), HUE.ring, 0.03),
      ),
    ),
    ...part("neutrons", neutrons.length === 0 ? [] : balls(neutrons)),
    group({ key: "protons" }, [
      ...balls(protons),
      ...signs("plus", protons.map(puff)),
    ]),
    ...part(
      "electrons",
      [1, 0].flatMap((whole) => {
        const some = places.filter((q) => (q.size > 0.99 ? 1 : 0) === whole);
        return some.length === 0
          ? []
          : whole === 1
            ? electrons(
                "balls",
                some.map((q) => q.at),
                0.14,
                true,
              )
            : electrons(
                "coming",
                some.map((q) => q.at),
                0.14 * Math.max(0.05, some[0]!.size),
                true,
              );
      }),
    ),
  ];
}
function count({ step, counts }: AtomsBuild): Element[] {
  const c = counts ?? countsAt(step);
  const at: Vec = [-4.7, 0.15];
  const n = wholeOf(c);
  const e = elementOf(Math.max(1, n.protons));
  const charge = n.protons - n.electrons;
  const rows = [
    {
      key: "protons",
      hue: HUE.proton,
      name: "protons",
      tones: ATOM.proton,
      says: `make it ${e.name}`,
    },
    {
      key: "neutrons",
      hue: HUE.neutron,
      name: "neutrons",
      tones: ATOM.neutron,
      says: `make it ${e.name}-${n.protons + n.neutrons}`,
    },
    {
      key: "electrons",
      hue: HUE.electron,
      name: "electrons",
      tones: ["#c4dcf5", "#3c7fcb", "#1f4f8a"] as const,
      says:
        charge === 0
          ? "as many as protons: no charge"
          : `a charge of ${charge > 0 ? "+" : "−"}${Math.abs(charge)}: an ion`,
    },
  ] as const;
  return [
    ...counted(c, at),
    group({ key: "counters" }, [
      ...rows.flatMap((r, i) => {
        const y = 1.95 - i * 1.15;
        return [
          word(
            `${r.key}N`,
            `${n[r.key]} ${n[r.key] === 1 ? r.name.slice(0, -1) : r.name}`,
            [-1.45, y],
            0.34,
            "left",
            r.hue,
          ),
          word(`${r.key}Says`, r.says, [1.15, y], 0.28, "left"),
          ...spheres(
            `${r.key}Dots`,
            Array.from({ length: Math.ceil(c[r.key] - 1e-6) }, (_, j): Puff => [
              -1.32 + j * 0.29,
              y - 0.38,
              0.12 * shown(c[r.key], j) + 0.001,
            ]),
            r.tones,
          ),
        ];
      }),
    ]),
    group({ key: "itsCard" }, [
      ...paper([-1.5, -2.9, 0.75, -1.35], HUE.cardRim, 0.04),
      word("number", `${n.protons}`, [-1.35, -1.73], 0.27, "left", INK),
      word("symbol", e.symbol, [-0.38, -2.36], 0.62, "center", HUE.proton),
      word("called", e.name, [-0.38, -2.76], 0.26, "center", INK),
    ]),
    word("whole", calledOf(c), [1.15, -1.75], 0.42, "left", HUE.proton),
    ...small(
      "note",
      [
        "The rings are for counting, and no paths. The nucleus is",
        "drawn far too large. Atoms that change by themselves,",
        "as carbon-14 does, are radioactive.",
      ],
      [1.15, -2.22],
    ),
    ...titles(
      counts === undefined
        ? "What makes it that element"
        : `An atom of ${e.name}`,
      counts === undefined
        ? COUNT_SAID[saidAt(step)]!
        : "Protons say which element it is, neutrons which isotope, and electrons whether it has a charge.",
    ),
  ];
}

// ----- "table" --------------------------------------------------------------------------------------------------

const CELL = { x: -7.4, y: 3.0, w: 0.822, h: 0.56 } as const;
/** Where an element's box is: in its row and column, or in the two rows set below. */
export const boxFor = (e: PeriodicElement): Box => {
  const first = e.period === 6 ? 57 : 89;
  const col = e.group === 0 ? 2 + (e.z - first) : e.group - 1;
  const row = e.group === 0 ? e.period + 1.3 : e.period - 1;
  const x = CELL.x + col * CELL.w;
  const y = CELL.y - row * CELL.h;
  return [x, y - CELL.h + 0.04, x + CELL.w - 0.04, y];
};
/** How many of each kind of place a row has: the kinds are filled in this order. */
export const ROOMS: Readonly<Record<Block, number>> = {
  s: 2,
  f: 14,
  d: 10,
  p: 6,
};
export const KINDS_OF_ROW: readonly (readonly Block[])[] = [
  ["s"],
  ["s", "p"],
  ["s", "p"],
  ["s", "d", "p"],
  ["s", "d", "p"],
  ["s", "f", "d", "p"],
  ["s", "f", "d", "p"],
];
/** How many elements are set down at a step: each step fills a row. */
export const setDown = (step: number): number => {
  const i = Math.min(ROW_ENDS.length - 2, Math.floor(step));
  return Math.round(lerp(ROW_ENDS[i]!, ROW_ENDS[i + 1]!, step - i));
};
const TABLE_SAID = [
  "Every element has one proton more than the one before. Two fill the first shell of electrons, and the row ends.",
  "The next shell has room for eight. When it is full, the row ends, with neon.",
  "Eight more, to argon. Each element sits under one with the same number of electrons outermost.",
  "Ten more places open, further in, so this row is eighteen long. That is the block in the middle.",
  "Eighteen again. In each column the outermost electrons are alike, and so is what the element does.",
  "Fourteen more places open, deeper still. That row would be 32 long, so part of it is set below.",
  "The last row known. Four of its elements were named in 2016. NIST marks all past 92 as made by people.",
] as const;
function cells(
  upTo: number,
  fill: (e: PeriodicElement) => string,
  key = "set",
): Element[] {
  const byFill = new Map<string, Vec[][]>();
  for (const e of PERIODIC.slice(0, upTo)) {
    const hue = fill(e);
    byFill.set(hue, [...(byFill.get(hue) ?? []), box(...boxFor(e))]);
  }
  return [...byFill].map(([hue, boxes], i) =>
    facets(boxes, hue, { key: `${key}${i}` }),
  );
}
function table({ step }: AtomsBuild): Element[] {
  const n = setDown(step);
  const last = elementOf(n);
  const row = KINDS_OF_ROW[last.period - 1]!;
  const long = row.reduce((sum, b) => sum + ROOMS[b], 0);
  let x = -4.15;
  return [
    ...part(
      "toCome",
      n >= 118
        ? []
        : [
            lines(
              PERIODIC.slice(n).map((e): Vec[] => {
                const b = box(...boxFor(e));
                return [...b, b[0]!];
              }),
              0.016,
              { key: "boxes", stroke: HUE.ring },
            ),
          ],
    ),
    group({ key: "elements" }, [
      ...cells(n, (e) => BLOCK[e.block][0]),
      ...PERIODIC.slice(0, n).flatMap((e) => {
        const [x0, y0, x1, y1] = boxFor(e);
        return [
          word(
            `${e.symbol}N`,
            `${e.z}`,
            [x0 + 0.05, y1 - 0.22],
            0.24,
            "left",
            BLOCK[e.block][1],
          ),
          word(e.symbol, e.symbol, [x1 - 0.07, y0 + 0.07], 0.27, "right", INK),
        ];
      }),
    ]),
    rim("newest", box(...boxFor(last)), HUE.proton, 0.05),
    group({ key: "rowLong" }, [
      word(
        "name",
        `Row ${last.period} is ${long} long`,
        [-5.5, 2.62],
        0.29,
        "left",
      ),
      ...row.flatMap((b, i) => {
        const at = x;
        x += 0.62 + 0.38;
        return [
          facets([box(at - 1.35, 1.95, at - 0.73, 2.35)], BLOCK[b][0], {
            key: `kind${b}`,
            ...BEHIND,
          }),
          word(
            `kind${b}N`,
            `${ROOMS[b]}`,
            [at - 1.04, 2.05],
            0.26,
            "center",
            INK,
          ),
          ...(i < row.length - 1
            ? [word(`plus${b}`, "+", [at - 0.54, 2.05], 0.26, "center")]
            : []),
        ];
      }),
      word(
        "shellsNow",
        last.shells === null
          ? `${last.name}: shells not measured yet`
          : `${last.name}, by shell: ${last.shells.join(", ")}`,
        [-5.5, 1.5],
        0.26,
        "left",
        HUE.electron,
      ),
    ]),
    ...small(
      "note",
      [
        "The colors are the four kinds of place an electron can fill, called s (2), p (6), d (10) and f (14), and not what the elements look like.",
        "The order is NIST's, and so are the electrons. A few atoms put one or two elsewhere, such as copper and chromium.",
      ],
      [-7.45, -2.72],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles(
      "Why the periodic table has its shape",
      TABLE_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "trends" -----------------------------------------------------------------------------------------------------

const TRENDS_SAID = [
  "How much room the same number of atoms takes up. It peaks each time a new shell begins, and then falls.",
  "Under it, how hard the outermost electron is held. It climbs along each row, and drops at each new shell.",
  "The same turn, twice: a new shell is farther out, so the atom is large, and its outer electron comes off easily.",
] as const;
export const CHART = { x0: -6.7, x1: 7.2 } as const;
export const zAt = (n: number): number =>
  lerp(CHART.x0, CHART.x1, (n - 0.5) / 118);
function chart(
  key: "room" | "holds",
  [y0, y1]: readonly [number, number],
  top: number,
  name: string,
  marks: readonly string[],
  ticks: readonly number[],
  above = 0.12,
): Element[] {
  const hue = HUE[key];
  const Y = (v: number): number => lerp(y0, y1, v / top);
  const of = (e: PeriodicElement): number | undefined =>
    key === "room" ? roomOf(e) : (e.holds ?? undefined);
  const runs: Vec[][] = [[]];
  for (const e of PERIODIC) {
    const v = of(e);
    if (v === undefined) {
      runs.push([]);
    } else {
      runs.at(-1)!.push([zAt(e.z), Y(v)]);
    }
  }
  const long = runs.filter((r) => r.length > 1);
  // Every other tick goes as the chart gets lower.
  const roomy = ramp(y1 - y0, 1.8, 2.3);
  return [
    group({ key }, [
      facets(
        ROW_ENDS.flatMap((end, i) =>
          i % 2 === 0
            ? [box(zAt((ROW_ENDS[i - 1] ?? 0) + 0.5), y0, zAt(end + 0.5), y1)]
            : [],
        ),
        HUE.said,
        { key: "rows", opacity: 0.16, ...BEHIND },
      ),
      path(
        long.flatMap((r) =>
          P.polyline([[r[0]![0], y0], ...r, [r.at(-1)![0], y0]], true),
        ),
        {
          key: "under",
          fill: linear(
            [0, y1],
            [0, y0],
            [
              [0, `${hue}88`],
              [1, `${hue}18`],
            ],
          ),
          stroke: null,
          ...BEHIND,
        },
      ),
      lines(
        [
          [
            [CHART.x0, y1],
            [CHART.x0, y0],
            [CHART.x1, y0],
          ],
        ],
        0.025,
        { key: "axis", stroke: HUE.said },
      ),
      ...ticks.flatMap((t, i) => {
        const seen = i % 2 === 0 ? 1 : roomy;
        return seen <= 0.01
          ? []
          : [
              group(
                { key: `tick${t}`, ...(seen < 0.99 ? { opacity: seen } : {}) },
                [
                  word(
                    "n",
                    `${t}`,
                    [CHART.x0 - 0.1, Y(t) - 0.08],
                    0.24,
                    "right",
                  ),
                ],
              ),
            ];
      }),
      lines(long, 0.04, { key: "line", stroke: hue }),
      dots(
        runs.flat().map(([x, y]) => [x, y, 0.05] as const),
        hue,
        { key: "each" },
      ),
      word("name", name, [CHART.x0 + 0.1, y1 + 0.1], 0.27, "left", hue),
      ...marks.map((s) => {
        const e = PERIODIC.find((q) => q.symbol === s)!;
        return word(
          `at${s}`,
          s,
          [zAt(e.z), Y(of(e)!) + above],
          0.27,
          "center",
          hue,
        );
      }),
    ]),
  ];
}
const ROOM_MARKS = ["Li", "Na", "K", "Rb", "Cs"] as const;
const HOLD_MARKS = ["He", "Ne", "Ar", "Kr", "Xe", "Rn"] as const;
/** What each chart's top stands for. */
const ROOM_TOP = 80;
const HOLD_TOP = 29;
/** How high each chart stands: the first draws up to let the second in under it. */
export const heights = (
  step: number,
): Record<"room" | "holds", readonly [number, number]> => {
  const [u, v] = [ramp(step, 0.02, 0.45), ramp(step, 1.1, 1.9)];
  return {
    room: [lerp(lerp(-1.75, 1.2, u), 0.55, v), lerp(2.35, 2.3, v)],
    holds: [-1.75, lerp(0.68, 0, v)],
  };
};
function trends({ step }: AtomsBuild): Element[] {
  const at = heights(step);
  const firsts = PERIODIC.filter((e) => e.group === 1 && e.z > 1);
  return [
    ...part(
      "roomChart",
      chart(
        "room",
        at.room,
        ROOM_TOP,
        "cubic centimeters for as many atoms",
        ROOM_MARKS,
        [0, 20, 40, 60],
        lerp(0.12, 0.2, ramp(step, 1.1, 1.6)),
      ),
    ),
    ...part(
      "holdChart",
      chart(
        "holds",
        at.holds,
        HOLD_TOP,
        "electronvolts to pull off one electron",
        HOLD_MARKS,
        [0, 5, 10, 15, 20, 25],
      ),
      ramp(step, 0.4, 0.6),
    ),
    ...part(
      "bothCharts",
      [
        hoops(
          firsts.flatMap((e): Puff[] => [
            [zAt(e.z), lerp(...at.holds, e.holds! / HOLD_TOP), 0.13],
            ...(roomOf(e) === undefined
              ? []
              : [
                  [
                    zAt(e.z),
                    lerp(...at.room, roomOf(e)! / ROOM_TOP),
                    0.13,
                  ] as const,
                ]),
          ]),
          HUE.turned,
          0.045,
          { key: "turns" },
        ),
        word(
          "says",
          "circled: the first of each row, where a new shell begins",
          [CHART.x1, 0.14],
          0.27,
          "right",
          HUE.turned,
        ),
      ],
      turn(step, 2),
    ),
    group(
      { key: "rowNames" },
      ROW_ENDS.slice(1).map((end, i) =>
        word(
          `row${i + 2}`,
          `row ${i + 2}`,
          [zAt((ROW_ENDS[i]! + end + 1) / 2), -2.1],
          0.24,
          "center",
        ),
      ),
    ),
    ...small(
      "note",
      [
        "Room: weight over density, for as many atoms as 12 grams of carbon has. Lothar Meyer drew this curve in 1870. Gases are",
        "left out, for their atoms are far apart. All the numbers are NIST's, and it has none for a dot that is missing.",
      ],
      [-7.45, -2.6],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles(
      "What goes up and down along the table",
      TRENDS_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "gaps" ---------------------------------------------------------------------------------------------------------

const GAPS_SAID = [
  "In 1871 Dmitri Mendeleev left gaps in his table, and said what the missing elements would be like.",
  "Four years later gallium was found, and it was what he had said.",
  "Then scandium in 1879, and germanium in 1886. These three did much to win the table its place.",
] as const;
/** The neighborhood of the gaps, where the elements are today. */
const NEAR = [13, 14, 15, 20, 21, 22, 30, 31, 32, 33] as const;
const MISSING: Readonly<Record<number, readonly [number, string, number]>> = {
  21: [2, "1879", 44],
  31: [1, "1875", 68],
  32: [2, "1886", 72],
};
function gaps({ step }: AtomsBuild): Element[] {
  const spot = (n: number): Box => {
    const e = elementOf(n);
    const col = e.group < 5 ? e.group - 2 : e.group - 9 + 0.35;
    const x = -7.45 + col * 1.02;
    const y = e.period === 3 ? 1.9 : 0.65;
    return [x, y - 1.1, x + 0.96, y];
  };
  const who = PREDICTED.map((p, i) => ({
    ...p,
    on: comes(step, i + 1),
    y: 1.72 - i * 2.3,
  }));
  return [
    group({ key: "theGaps" }, [
      word("name", "A part of the table", [-7.45, 2.45], 0.29, "left"),
      ...NEAR.flatMap((n) => {
        const e = elementOf(n);
        const b = spot(n);
        const m = MISSING[n];
        const there = m === undefined ? 1 : comes(step, m[0]);
        const mid = (b[0] + b[2]) / 2;
        return [
          ...(there > 0.02
            ? [
                group({ key: `box${e.symbol}`, opacity: there }, [
                  facets(
                    [box(...b)],
                    m === undefined
                      ? HUE.track
                      : mix(HUE.found, HUE.card, 0.65),
                    { key: "body" },
                  ),
                  word(
                    "symbol",
                    e.symbol,
                    [mid, b[1] + 0.48],
                    0.36,
                    "center",
                    INK,
                  ),
                  word(
                    "number",
                    m === undefined ? `${n}` : m[1],
                    [mid, b[1] + 0.13],
                    0.25,
                    "center",
                    INK,
                  ),
                ]),
              ]
            : []),
          ...(m !== undefined && there < 0.98
            ? [
                group({ key: `gap${e.symbol}`, opacity: 1 - there }, [
                  rim("hole", box(...b), HUE.hoped, 0.04),
                  word(
                    "guess",
                    "?",
                    [mid, b[1] + 0.48],
                    0.36,
                    "center",
                    HUE.hoped,
                  ),
                  word(
                    "weight",
                    `= ${m[2]}`,
                    [mid, b[1] + 0.13],
                    0.25,
                    "center",
                    HUE.hoped,
                  ),
                ]),
              ]
            : []),
        ];
      }),
      ...small(
        "says",
        [
          "He put the elements known then in order of weight, so that",
          "alike ones fell in a column. Where none fit, he left a place",
          "and gave its weight: 44, 68, 72. What really orders them is",
          "the number of protons, which no one knew of yet.",
        ],
        [-7.45, -1.1],
        "left",
        HUE.said,
        0.26,
      ),
    ]),
    ...who.flatMap((p) => {
      const [x, per] = [2.6, 0.052];
      const dens = per * 10;
      const row = (
        key: string,
        name: string,
        [said, found]: readonly [number, number],
        y: number,
        scale: number,
        digits: number,
      ): Element[] => [
        word(`${key}Name`, name, [0.5, y - 0.28], 0.26, "left"),
        bar(`${key}Said`, [x, y - 0.17, x + said * scale, y + 0.05], HUE.hoped),
        word(
          `${key}SaidN`,
          `${said}`,
          [x + said * scale + 0.12, y - 0.14],
          0.25,
          "left",
          HUE.hoped,
        ),
        ...(p.on > 0.02
          ? [
              group({ key: `${key}Real`, opacity: p.on }, [
                bar(
                  "found",
                  [x, y - 0.47, x + found * scale, y - 0.25],
                  HUE.found,
                ),
                word(
                  "n",
                  found.toFixed(digits),
                  [x + found * scale + 0.12, y - 0.44],
                  0.25,
                  "left",
                  HUE.found,
                ),
              ]),
            ]
          : []),
      ];
      return [
        group({ key: p.key }, [
          word(
            "called",
            `“${p.called}”`,
            [0.5, p.y + 0.55],
            0.31,
            "left",
            HUE.hoped,
          ),
          ...(p.on > 0.02
            ? [
                group({ key: "foundAs", opacity: p.on }, [
                  word(
                    "name",
                    `found: ${p.found}`,
                    [3.7, p.y + 0.55],
                    0.29,
                    "left",
                    HUE.found,
                  ),
                ]),
              ]
            : []),
          ...row("weight", "atomic weight", p.weight, p.y, per, 1),
          ...row("density", "density", p.density, p.y - 0.78, dens, 2),
        ]),
      ];
    }),
    ...small(
      "note",
      [
        "Purple is what he said, green what was found. Density is in grams per cubic centimeter. He put “eka” before the name of",
        "the element above the gap.",
      ],
      [-7.45, -2.7],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles("The gaps Mendeleev left", GAPS_SAID[saidAt(step)]!),
  ];
}

// ----- "bonds" -----------------------------------------------------------------------------------------------------------

const BONDS_SAID = [
  "Sharing. In water, oxygen shares a pair of electrons with each hydrogen, and the pairs hold them together.",
  "Giving. Sodium's one outer electron goes to chlorine. Now one is plus and one minus, and they pull together.",
  "A sea. In a metal the outer electrons belong to no one atom. They move among all, and hold them together.",
] as const;
/** Where two circles overlap, as one shape. */
const overlap = (a: Vec, ra: number, b: Vec, rb: number): Vec[] => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  const m = (d * d + ra * ra - rb * rb) / (2 * d);
  const h = Math.sqrt(Math.max(0, ra * ra - m * m));
  const side = (n: number): number => -h + (2 * h * n) / 24;
  const put = (along: number, across: number): Vec => [
    a[0] + along * ux - across * uy,
    a[1] + along * uy + across * ux,
  ];
  return [
    ...Array.from({ length: 25 }, (_, n) =>
      put(Math.sqrt(Math.max(0, ra * ra - side(n) * side(n))), side(n)),
    ),
    ...Array.from({ length: 25 }, (_, n) =>
      put(
        d - Math.sqrt(Math.max(0, rb * rb - side(24 - n) * side(24 - n))),
        side(24 - n),
      ),
    ),
  ];
};
function water(): Element[] {
  const o: Vec = [-3.45, 1.05];
  const [ro, rh, far] = [1.75, 1.22, 2.42];
  const half = 104.5 / 2 / 360;
  const ways = [-1, 1].map((d) => 0.75 + d * half);
  const hs = ways.map((t) => on(o, far, t));
  const held = (far - rh + ro) / 2;
  return [
    sphere("oxygen", o, ro, ATOM.oxygen),
    group(
      { key: "hydrogens" },
      hs.map((h, i) => sphere(`${i}`, h, rh, ATOM.hydrogen)),
    ),
    facets(
      hs.map((h) => overlap(o, ro, h, rh)),
      HUE.gilt,
      { key: "sharedRoom", ...BEHIND },
    ),
    word("o", "O", [o[0], o[1] - 0.2], 0.8, "center", "#ffffff"),
    ...hs.map((h, i) =>
      word(
        `h${i}`,
        "H",
        [h[0] + (i === 0 ? -0.25 : 0.25), h[1] - 0.45],
        0.62,
        "center",
        INK,
      ),
    ),
    // The shared pairs lie where the two overlap, and oxygen keeps two pairs.
    ...electrons(
      "shared",
      ways.flatMap((t) => [-0.025, 0.025].map((w) => on(o, held, t + w))),
      0.17,
      true,
    ),
    ...electrons(
      "own",
      [0.145, 0.185, 0.315, 0.355].map((t) => on(o, 1.42, t)),
      0.17,
      true,
    ),
  ];
}
const shaded = ([light, own, dark]: Tones, by: number): Tones => [
  mix(light, own, by),
  mix(own, dark, by),
  mix(dark, "#101418", by),
];
/** Four ions to an edge, turn about, as rock salt's crystal is. */
const EDGE = 4;
function crystal([x, y]: Vec, a: number): Element[] {
  const all: { at: Vec; near: number; sodium: boolean; shade: number }[] = [];
  for (let i = 0; i < EDGE; i++) {
    for (let j = 0; j < EDGE; j++) {
      for (let k = 0; k < EDGE; k++) {
        // Only the three faces that show.
        if (Math.max(i, j, k) === EDGE - 1) {
          all.push({
            at: [x + (i - j) * 0.9 * a, y + (k - 0.34 * (i + j)) * a],
            near: i + j + k,
            sodium: (i + j + k) % 2 === 0,
            // The top is in the light, and the right side away from it.
            shade: k === EDGE - 1 ? 0 : j === EDGE - 1 ? 0.12 : 0.32,
          });
        }
      }
    }
  }
  return [
    group(
      { key: "crystal" },
      all
        .toSorted((p, q) => p.near - q.near)
        .map((q, n) =>
          sphere(
            `${q.sodium ? "na" : "cl"}${n}`,
            q.at,
            (q.sodium ? 0.38 : 0.57) * a,
            shaded(q.sodium ? ATOM.sodium : ATOM.chlorine, q.shade),
          ),
        ),
    ),
  ];
}
function salt(t: number): Element[] {
  const [na, cl]: readonly [Vec, Vec] = [
    [-0.72, 1.75],
    [-0.72, -0.72],
  ];
  const [rn, rc] = [lerp(0.86, 0.66, t), lerp(0.96, 1.05, t)];
  const from = on(na, 0.7, 0.75);
  const to = on(cl, 0.8, 0.25);
  const given: Vec = [
    lerp(from[0], to[0], t) + 0.45 * 4 * t * (1 - t),
    lerp(from[1], to[1], t),
  ];
  return [
    ...crystal([-4.62, 0.12], 0.81),
    sphere("sodium", na, rn, ATOM.sodium),
    sphere("chlorine", cl, rc, ATOM.chlorine),
    word(
      "na",
      t > 0.5 ? "Na+" : "Na",
      [na[0], na[1] - 0.12],
      0.46,
      "center",
      INK,
    ),
    word(
      "cl",
      t > 0.5 ? "Cl−" : "Cl",
      [cl[0], cl[1] - 0.16],
      0.46,
      "center",
      INK,
    ),
    ...electrons(
      "its",
      Array.from({ length: 7 }, (_, i) => on(cl, 0.8, 0.25 + (i + 1) / 8)),
      0.13,
      true,
    ),
    dots([[...given, 0.2]], HUE.gilt, { key: "givenRing", ...BEHIND }),
    ...electrons("given", [given], 0.14, true),
  ];
}
const COPPER = { x0: -7.4, x1: 0.62, y: 0.35, tall: 4.7, r: 0.36 } as const;
const COPPER_ATOMS: readonly Vec[] = [0, 1, 2, 3, 4].flatMap((row) =>
  Array.from({ length: row % 2 === 0 ? 7 : 6 }, (_, i): Vec => [
    -6.87 + (i + (row % 2) / 2) * 1.16,
    COPPER.y + 1.82 - row * 0.91,
  ]),
);
function metal(step: number): Element[] {
  const { x0, x1, y, tall } = COPPER;
  const sea = COPPER_ATOMS.map((_, i): Vec => {
    const at: Vec = [
      x0 + 0.2 + (x1 - x0 - 0.4) * ((hashed(i, 3) + 0.14 * step) % 1),
      y - tall / 2 + 0.2 + (tall - 0.4) * hashed(i, 8),
    ];
    // None lies over an atom's sign.
    const near = COPPER_ATOMS.find(
      (g) => Math.hypot(at[0] - g[0], at[1] - g[1]) < 0.36,
    );
    if (near === undefined) {
      return at;
    }
    const [dx, dy] = [at[0] - near[0] + 1e-3, at[1] - near[1]];
    const d = Math.hypot(dx, dy);
    return [near[0] + (dx / d) * 0.36, near[1] + (dy / d) * 0.36];
  });
  return [
    ...insideWire("copper", x0, x1, y, tall, COPPER_ATOMS, COPPER.r),
    ...electrons("loose", sea, 0.14, true),
  ];
}
const BOND_TEXT = [
  {
    key: "sharing",
    name: "A covalent bond",
    says: [
      "Each shared pair has one electron from each",
      "atom. Shared, oxygen has eight around it, and",
      "each hydrogen two: full shells for all three.",
      "",
      "Inside a molecule these bonds are strong.",
      "Between one molecule and the next the pull is",
      "much weaker, so water melts and boils easily,",
      "and comes apart only with far more energy.",
    ],
    pull: [
      "Oxygen pulls harder (3.44) than hydrogen",
      "(2.20), so the sharing is uneven.",
    ],
  },
  {
    key: "giving",
    name: "An ionic bond",
    says: [
      "Sodium has one electron outermost, and",
      "chlorine seven, one short of eight. One moves",
      "over, and both shells are full.",
      "",
      "No pair of them is a molecule. In a grain of",
      "salt each sits among neighbors of the other",
      "charge on every side, row after row. They hold",
      "on strongly, so it takes great heat to melt.",
    ],
    pull: [
      "Chlorine pulls harder than sodium by more",
      "than 2, so the electron goes over.",
    ],
  },
  {
    key: "electronSea",
    name: "A metallic bond",
    says: [
      "Copper has one electron outermost, and lets it",
      "go among all the atoms. The plus charges left",
      "behind sit in that sea of minus.",
      "",
      "Loose electrons can flow, and that is why",
      "metals carry electricity so well.",
    ],
    pull: [
      "Copper, like gold and silver, has one electron",
      "in its outermost shell.",
    ],
  },
] as const;
function bonds({ step }: AtomsBuild): Element[] {
  // The next picture comes up over the last one.
  const seen = (n: number): number =>
    (n === 0 ? 1 : ramp(step, n - 0.75, n - 0.4)) *
    (1 - ramp(step, n + 0.3, n + 0.6));
  return [
    ...part("waterDrawn", water(), seen(0)),
    ...part("saltDrawn", salt(ramp(step, 0.65, 0.97)), seen(1)),
    ...part("metalDrawn", metal(step), seen(2)),
    ...BOND_TEXT.flatMap((b, i) =>
      part(
        b.key,
        [
          word("name", b.name, [1.1, 2.4], 0.36, "left", HUE.proton),
          ...b.says.flatMap((s, j) =>
            s === ""
              ? []
              : [word(`says${j}`, s, [1.1, 1.85 - j * 0.38], 0.28, "left")],
          ),
          ...small("pull", b.pull, [1.1, -1.5], "left", HUE.electron, 0.28),
        ],
        swapped(step, i),
      ),
    ),
    ...small(
      "note",
      [
        "Gold marks electrons shared or given. The numbers are how hard an atom pulls on shared electrons, its electronegativity.",
        "Most bonds lie somewhere between sharing evenly and giving. Sizes aren't to scale, and colors only tell the atoms apart.",
      ],
      [-7.45, -2.7],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles("Three ways atoms hold together", BONDS_SAID[saidAt(step)]!),
  ];
}

// ----- "origins" ------------------------------------------------------------------------------------------------------------

const MADE = [
  {
    key: "bang",
    zs: [1, 2],
    name: "The Big Bang",
    says: [
      "Hydrogen and helium, in the first minutes.",
      "The hydrogen in all water is that old.",
    ],
  },
  {
    key: "stars",
    zs: [6],
    name: "Inside stars",
    says: [
      "Carbon, made from helium as stars burn,",
      "and let go when they die.",
    ],
  },
  {
    key: "burst",
    zs: [8, 20, 26],
    name: "Stars that explode",
    says: [
      "All the oxygen here, and much of the",
      "calcium in bones and the iron in blood.",
    ],
  },
  {
    key: "merge",
    zs: [79],
    name: "Neutron stars that collide",
    says: ["Gold, most likely.", "This is still being worked out."],
  },
  {
    key: "made",
    zs: PREPARED,
    name: "People",
    says: [
      "28 that NIST marks as made in laboratories,",
      "from technetium to oganesson.",
    ],
  },
] as const;
const ORIGINS_SAID = [
  "The first came from the Big Bang, about 14 billion years ago: hydrogen and helium, and almost nothing else.",
  "Stars press small nuclei together into larger ones. That is what makes them shine.",
  "The largest stars end in an explosion, which makes more, and throws it all out into space.",
  "The heaviest need something more violent still.",
  "And the last ones, people made. All of those are radioactive: they turn into others by themselves.",
] as const;
function origins({ step }: AtomsBuild): Element[] {
  const now = saidAt(step);
  const [x0, y0, w, h] = [-7.4, 2.9, 0.494, 0.43];
  const cell = (e: PeriodicElement): Box => {
    const [a, b] = boxFor(e);
    const col = (a - CELL.x) / CELL.w;
    const row = (CELL.y - (b + CELL.h - 0.04)) / CELL.h;
    return [
      x0 + col * w,
      y0 - (row + 1) * h + 0.035,
      x0 + (col + 1) * w - 0.035,
      y0 - row * h,
    ];
  };
  const lit = MADE.slice(0, now + 1);
  const known = new Set<number>(lit.flatMap((m) => [...m.zs]));
  const symbols = (all: readonly PeriodicElement[], color: string): Element[] =>
    all.map((e) => {
      const [a, b, c] = cell(e);
      return word(
        e.symbol,
        e.symbol,
        [(a + c) / 2, b + 0.11],
        0.24,
        "center",
        color,
      );
    });
  return [
    group({ key: "smallTable" }, [
      facets(
        PERIODIC.filter((e) => !known.has(e.z)).map((e) => box(...cell(e))),
        HUE.track,
        { key: "rest" },
      ),
      ...symbols(
        PERIODIC.filter((e) => !known.has(e.z)),
        "#5a6472",
      ),
      ...lit.map((m, i) => {
        const all = m.zs.map((n) => elementOf(n));
        const seen = i === now ? comes(step, i) : 1;
        return group(
          { key: m.key, ...(seen < 0.99 ? { opacity: seen } : {}) },
          [
            facets(
              all.map((e) => box(...cell(e))),
              HUE[m.key],
              { key: "cells" },
            ),
            ...symbols(all, "#ffffff"),
          ],
        );
      }),
    ]),
    ...small(
      "says",
      [
        "Colored: the ones named at the right, and no others. Most of the rest",
        "were made in stars and explosions too, many in more than one way.",
        "For some, such as copper, it isn't well known which.",
      ],
      [-7.4, -1.6],
      "left",
      HUE.said,
      0.26,
    ),
    word(
      "body",
      "You are about 65 parts in 100 oxygen, by weight.",
      [-7.4, -2.85],
      0.3,
      "left",
      HUE.burst,
    ),
    ...MADE.map((m, i) => {
      const y = 2.9 - i * 1.13;
      const here = clamp(1 - Math.abs(step - i));
      return group({ key: `${m.key}Card` }, [
        ...paper(
          [1.75, y - 1.05, 7.45, y],
          mix(HUE.cardRim, HUE[m.key], here),
          lerp(0.03, 0.08, here),
        ),
        bar("stripe", [1.75, y - 1.05, 1.93, y], HUE[m.key], BEHIND),
        word("name", m.name, [2.08, y - 0.36], 0.3, "left", HUE[m.key]),
        ...m.says.map((s, j) =>
          word(`says${j}`, s, [2.08, y - 0.65 - j * 0.28], 0.25, "left", INK),
        ),
      ]);
    }),
    ...titles("Where the elements came from", ORIGINS_SAID[now]!),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<AtomView, (b: AtomsBuild) => readonly Element[]>> =
  {
    atom,
    models,
    count,
    table,
    trends,
    gaps,
    bonds,
    origins,
  };
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<AtomView, readonly string[]>> = {
  atom: ["zoomedIn"],
  models: ["seenIn", "evidence", "whenEach"],
  count: ["itsCard", "counters"],
  table: ["elements"],
  trends: ["roomChart", "holdChart", "bothCharts"],
  gaps: ["theGaps", ...PREDICTED.map((p) => p.key)],
  bonds: ["waterDrawn", "saltDrawn", "metalDrawn"],
  origins: ["smallTable", ...MADE.map((m) => `${m.key}Card`)],
};
const INKED = [
  "body",
  "dark",
  "paper",
  "positive",
  "each",
  "rest",
  "cells",
  "oxygen",
  "sodium",
  "chlorine",
  "metal",
  ...MODELS.map((_, i) => `dot${i}`),
  ...Array.from({ length: 4 }, (_, i) => `set${i}`),
];
export const drawAtoms = (b: AtomsBuild): Element[] => [
  group(
    { key: "atomsDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const ATOMS_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function atomsAnchors(b: AtomsBuild): Record<string, Vec> {
  const c = b.counts ?? countsAt(Math.min(b.step, LAST.count));
  const all: Readonly<Record<AtomView, Record<string, Vec>>> = {
    atom: {
      zoomedIn: LENS.at,
      proton: LENS.at,
      hidden: LENS.at,
      howWide: [LENS.at[0], -2.35],
      pea: [0.35, -0.35],
    },
    models: {
      electrons:
        b.step < 0.5 ? SEATS[1]![0] : b.step < 1.5 ? SEATS[1]![1] : ORBIT,
      ...Object.fromEntries(
        MODELS.flatMap((m, i): [string, Vec][] => [
          [m.key, SHOWN.at],
          [`forced${i}`, [-1.9, 2.6]],
        ]),
      ),
    },
    count: {
      protons: [-4.7, 0.15],
      neutrons: [-4.6, 0.15],
      electrons: on([-4.7, 0.15], 1.35, 0.25),
      countRings: [-4.7 + 1.35, 0.15],
      counters: [-1.4, 2.05],
      itsCard: [-0.4, -1.45],
      ...(c.electrons < 0.01 ? { electrons: [-4.7, 0.15] as Vec } : {}),
    },
    table: {
      elements: [CELL.x + 0.4, CELL.y - 0.2],
      toCome: [CELL.x + 0.4, CELL.y - 3],
      newest: (() => {
        const [x0, y0, x1, y1] = boxFor(
          elementOf(setDown(Math.min(b.step, LAST.table))),
        );
        return [(x0 + x1) / 2, (y0 + y1) / 2] as Vec;
      })(),
      rowLong: [-5.5, 2.75],
    },
    trends: {
      roomChart: [zAt(55), 2.2],
      holdChart: [zAt(2), heights(b.step).holds[1] - 0.2],
      bothCharts: [CHART.x1, 0.2],
    },
    gaps: {
      theGaps: [-7.4, 1.4],
      gallium: [2.6, 1.7],
      germanium: [2.6, -0.5],
    },
    bonds: {
      waterDrawn: [-3.45, 1.05],
      saltDrawn: [-4.62, 0.12],
      metalDrawn: [-3.4, 0.35],
      sharing: [1.1, 2.5],
      giving: [1.1, 2.5],
      electronSea: [1.1, 2.5],
    },
    origins: {
      smallTable: [-7.2, 2.2],
      ...Object.fromEntries(
        MADE.map((m, i): [string, Vec] => [
          `${m.key}Card`,
          [1.84, 2.4 - i * 1.13],
        ]),
      ),
    },
  };
  const here = drawnKeys(drawAtoms({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: AtomView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  zoomedIn: `${IN("atom")}, the default`,
  proton: `${IN("atom")} at step 5`,
  hidden: `${IN("atom")} at step 0`,
  howWide: `${IN("atom")}, the default`,
  pea: `${IN("atom")}, the default`,
  ...Object.fromEntries(
    MODELS.flatMap((m, i) => [
      [m.key, `${IN("models")} at step ${i}`],
      [`forced${i}`, `${IN("models")} at step ${i}`],
    ]),
  ),
  whenEach: IN("models"),
  protons: IN("count"),
  neutrons: IN("count"),
  electrons: IN("count"),
  countRings: IN("count"),
  counters: IN("count"),
  itsCard: IN("count"),
  elements: IN("table"),
  newest: IN("table"),
  toCome: `${IN("table")} at step 0`,
  rowLong: IN("table"),
  roomChart: `${IN("trends")} at step 0`,
  holdChart: `${IN("trends")} at step 1`,
  bothCharts: `${IN("trends")} at step 2`,
  rowNames: IN("trends"),
  theGaps: IN("gaps"),
  gallium: IN("gaps"),
  germanium: IN("gaps"),
  waterDrawn: `${IN("bonds")} at step 0`,
  sharing: `${IN("bonds")} at step 0`,
  saltDrawn: `${IN("bonds")} at step 1`,
  giving: `${IN("bonds")} at step 1`,
  metalDrawn: `${IN("bonds")} at step 2`,
  electronSea: `${IN("bonds")} at step 2`,
  smallTable: IN("origins"),
  ...Object.fromEntries(MADE.map((m) => [`${m.key}Card`, IN("origins")])),
};

const props = z.object({
  asset: z.string().optional(),
  /** "atom" one hydrogen atom, ten times closer at each step, to one true scale; "models" how the picture of it changed, and what forced each change; "count" protons, neutrons and electrons; "table" all 118 elements, set down in order as shells fill; "trends" the room atoms take up, and how hard they hold an electron; "gaps" what Mendeleev foretold, and what was found; "bonds" sharing, giving and a sea of electrons; "origins" where the elements were made. */
  shows: z.enum(ATOM_VIEWS).default("atom"),
  /** "atom": 0 to 5, each ten times closer. "models": 0 the pudding, 1 the nucleus, 2 the rings, 3 the cloud. "count": 0 carbon-12, 1 carbon-14, 2 nitrogen-14, 3 an ion of it. "table": 0 to 6, a row more at each. "trends": 0 the room, 1 the hold under it, 2 where both turn. "gaps": 0 the gaps, 1 gallium, 2 germanium. "bonds": 0 water, 1 salt, 2 copper. "origins": 0 the Big Bang, 1 inside stars, 2 stars that explode, 3 neutron stars, 4 people. The last unless given. */
  step: z.number().optional(),
  /** With "count", any atom in place of the step's: 1 to 20 protons, to 28 neutrons and to 20 electrons. Neutrons and electrons are as many as the protons unless given. */
  protons: z.number().optional(),
  neutrons: z.number().optional(),
  electrons: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): AtomsBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  const given = (["protons", "neutrons", "electrons"] as const).filter(
    (k) => p[k] !== undefined,
  );
  if (given.length > 0 && p.shows !== "count") {
    throw new RenderError(
      `"${given[0]}" is for "shows": "count", which draws any atom up to calcium`,
      given[0],
    );
  }
  for (const k of given) {
    const least = k === "protons" ? 1 : 0;
    if (p[k]! < least || p[k]! > MOST[k]) {
      throw new RenderError(
        `"${k}" goes from ${least} to ${MOST[k]}, and not ${p[k]}`,
        k,
      );
    }
  }
  const protons = p.protons ?? 6;
  return {
    shows: p.shows,
    step,
    counts:
      given.length === 0
        ? undefined
        : {
            protons,
            neutrons: p.neutrons ?? protons,
            electrons: p.electrons ?? protons,
          },
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Atoms = component({
  describe:
    "Atoms, elements and the periodic table: what an atom is made of, and how atoms bond.",
  props,
  presets: "asset",
  render: (p: Props) => drawAtoms(buildOf(p)),
  anchors: (p: Props) => atomsAnchors(buildOf(p)),
  bounds: () => ATOMS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawAtoms(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
