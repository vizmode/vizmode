/**
 * HerdImmunity: a vaccine at the scale of a crowd (notebooks/assets.md,
 * "how a vaccine trains the body"). The germ passes from one person to
 * those beside them, and only to those it can reach: with most of the
 * crowd vaccinated it never comes to the babies too young for a vaccine.
 * The colors are ImmuneResponse's, as Vaccination's are.
 */

import { lined, part } from "./cell-draw.ts";
import { darker, putAll, roundOutline, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import { PALETTE as C } from "./immune-response.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** What one drawing gives: its elements and where its labels point. */
interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The places `spread` rests at: the germ passed on that many times. */
export const SPREAD_STEPS = [
  "one person ill",
  "passed to those beside them it can reach",
  "passed on again",
  "and again",
  "and again",
  "and a fifth time",
] as const;
const SPREAD_LAST = SPREAD_STEPS.length - 1;

export interface HerdBuild {
  readonly spread: number;
  /** The share of the crowd vaccinated, 0 to 1. */
  readonly vaccinated: number;
  readonly outline?: string | undefined;
}

const COLS = 7;
const ROWS = 5;
const GAP = 0.75;
/** Where each person stands, by row from the top. */
export const PEOPLE: readonly Vec[] = Array.from(
  { length: COLS * ROWS },
  (_, k): Vec => [
    (k % COLS) * GAP - ((COLS - 1) * GAP) / 2 + 0.08 * (hashed(k, 91) - 0.5),
    ((ROWS - 1) * GAP) / 2 -
      Math.floor(k / COLS) * GAP +
      0.08 * (hashed(k, 92) - 0.5),
  ],
);
/** The one already ill, in the middle. */
export const FIRST = Math.floor(ROWS / 2) * COLS + Math.floor(COLS / 2);
/** Babies, too young to be vaccinated, at two corners. */
export const BABIES: readonly number[] = [COLS - 1, (ROWS - 1) * COLS];
/** Who meets whom: each beside the next in a row and a column. */
export const CONTACTS: readonly (readonly [number, number])[] = Array.from(
  { length: COLS * ROWS },
  (_, k) => [
    ...(k % COLS < COLS - 1 ? [[k, k + 1] as const] : []),
    ...(k + COLS < COLS * ROWS ? [[k, k + COLS] as const] : []),
  ],
).flat();

/** Who is vaccinated, for a share: those who can be, in one fixed order. */
export function vaccinatedOf(share: number): ReadonlySet<number> {
  const can = PEOPLE.map((_, k) => k)
    .filter((k) => k !== FIRST && !BABIES.includes(k))
    .toSorted((a, b) => hashed(a, 93) - hashed(b, 93));
  return new Set(can.slice(0, Math.round(share * PEOPLE.length)));
}

/** When the germ reaches each person, by how many passes; none if never. */
export function reachOf(share: number): readonly (number | undefined)[] {
  const immune = vaccinatedOf(share);
  const when: (number | undefined)[] = PEOPLE.map(() => undefined);
  when[FIRST] = 0;
  let front = [FIRST];
  for (let pass = 1; front.length > 0; pass++) {
    const next: number[] = [];
    for (const [a, b] of CONTACTS) {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        if (front.includes(from) && when[to] === undefined && !immune.has(to)) {
          when[to] = pass;
          next.push(to);
        }
      }
    }
    front = next;
  }
  return when;
}

const HEAD = 0.1;
const person = (at: Vec, s: number): Vec[][] => [
  putAll(roundOutline(HEAD, HEAD, 0, 20), [at[0], at[1] + 0.1 * s], 0, s),
  // Shoulders: the top of an oval, its bottom cut flat.
  putAll(
    roundOutline(0.16, 0.15, 0, 32).filter((p) => p[1] >= -0.01),
    [at[0], at[1] - 0.17 * s],
    0,
    s,
  ),
];

function herd(b: HerdBuild): Drawing {
  const t = b.spread;
  const immune = vaccinatedOf(b.vaccinated);
  const when = reachOf(b.vaccinated);
  const ill = (k: number): number =>
    when[k] === undefined
      ? 0
      : when[k] === 0
        ? 1
        : eased(t, when[k] - 0.6, when[k]);
  const pen = { cap: "round", join: "round" } as const;

  const sizeOf = (k: number): number => (BABIES.includes(k) ? 0.66 : 1);
  const by = (pick: (k: number) => boolean): number[] =>
    PEOPLE.map((_, k) => k).filter(pick);
  const shapes = (ks: readonly number[]): Vec[][] =>
    ks.flatMap((k) => person(PEOPLE[k]!, sizeOf(k)));
  const ofColor = (
    ks: readonly number[],
    fill: string,
    key = "body",
  ): Element[] => (ks.length === 0 ? [] : [soft(shapes(ks), fill, { key })]);

  const grown = by((k) => !BABIES.includes(k));
  const immuneNow = grown.filter((k) => immune.has(k));
  const illNow = grown.filter((k) => k !== FIRST && ill(k) > 0.5);
  const well = grown.filter(
    (k) => k !== FIRST && !immune.has(k) && ill(k) <= 0.5,
  );
  const babiesIll = BABIES.filter((k) => ill(k) > 0.5);
  const babiesWell = BABIES.filter((k) => ill(k) <= 0.5);

  // ----- The germ's way from one to the next, drawn as it goes.
  const passed = CONTACTS.flatMap(([a, c]) => {
    const [from, to] =
      when[a] !== undefined && when[c] === when[a] + 1
        ? [a, c]
        : when[c] !== undefined && when[a] === when[c] + 1
          ? [c, a]
          : [undefined, undefined];
    if (from === undefined || to === undefined) {
      return [];
    }
    const u = eased(t, when[to]! - 1, when[to]! - 0.4);
    return u < 0.02
      ? []
      : [[PEOPLE[from]!, lerpVec(PEOPLE[from]!, PEOPLE[to]!, u)]];
  });
  // Where it came to someone immune, and went no further.
  const blocked = CONTACTS.flatMap(([a, c]) =>
    [
      [a, c],
      [c, a],
    ].flatMap(([from, to]) => {
      if (when[from!] === undefined || !immune.has(to!)) {
        return [];
      }
      const u = eased(t, when[from!]! + 0.1, when[from!]! + 0.6);
      return u < 0.02
        ? []
        : [[PEOPLE[from!]!, lerpVec(PEOPLE[from!]!, PEOPLE[to!]!, 0.62 * u)]];
    }),
  );

  const els = [
    ...part("contacts", [
      strokes(
        CONTACTS.map(([a, c]) => [PEOPLE[a]!, PEOPLE[c]!]),
        C.others,
        0.018,
        { ...pen, opacity: 0.55 },
      ),
    ]),
    ...part(
      "passed",
      passed.length === 0 ? [] : [strokes(passed, C.antigens, 0.04, pen)],
    ),
    ...part(
      "blocked",
      blocked.length === 0
        ? []
        : [strokes(blocked, C.antigens, 0.03, { ...pen, dash: [0.05, 0.05] })],
    ),
    ...part("susceptible", ofColor(well, C.bCells)),
    ...part("immune", ofColor(immuneNow, C.memoryCells)),
    ...part("infected", ofColor(illNow, C.antigens)),
    ...part("babies", [
      ...ofColor(babiesWell, C.bCells),
      ...ofColor(babiesIll, C.antigens, "ill"),
    ]),
    ...part("firstCase", [...ofColor([FIRST], darker(C.antigens, 0.15))]),
  ];
  const anchorOf = (key: string, k: number | undefined): Record<string, Vec> =>
    k === undefined ? {} : { [key]: [...PEOPLE[k]!] };
  return {
    els,
    anchors: {
      ...anchorOf("firstCase", FIRST),
      ...anchorOf("immune", immuneNow[0]),
      ...anchorOf("susceptible", well.at(-1)),
      ...anchorOf("infected", illNow[0]),
      ...anchorOf("babies", BABIES[0]),
    },
  };
}

const lerpVec = (a: Vec, b: Vec, u: number): Vec => [
  lerp(a[0], b[0], u),
  lerp(a[1], b[1], u),
];

const herdProps = z.object({
  /** A crowd by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** How many times the germ has been passed on: 0 one ill, to 5. */
  spread: z.number().default(0),
  /** The share of the crowd vaccinated, 0 to 1. */
  vaccinated: z.number().default(0.8),
  outline: z.string().optional(),
});
type HerdProps = z.infer<typeof herdProps>;

function herdOf(p: HerdProps): HerdBuild {
  if (p.spread < 0 || p.spread > SPREAD_LAST) {
    throw new RenderError(
      `"spread" counts the times the germ is passed on, from 0 to ${SPREAD_LAST}, not ${p.spread}`,
      "spread",
    );
  }
  if (p.vaccinated < 0 || p.vaccinated > 1) {
    throw new RenderError(
      `"vaccinated" is the share of the crowd vaccinated, from 0 to 1, not ${p.vaccinated}`,
      "vaccinated",
    );
  }
  return {
    spread: p.spread,
    vaccinated: p.vaccinated,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const herdBuild = (given: Record<string, unknown>): HerdBuild =>
  herdOf(herdProps.parse(given));
export const drawHerd = (b: HerdBuild): Element[] => herd(b).els;
export const herdAnchors = (b: HerdBuild): Readonly<Record<string, Vec>> =>
  herd(b).anchors;

function herdAbsent(b: HerdBuild): Record<string, string> {
  const here = drawnKeys(herd(b).els);
  const why: Readonly<Record<string, string>> = {
    passed: `the germ hasn't been passed on at this count: it is from "spread" 1`,
    blocked: `the germ hasn't come to anyone vaccinated at this count`,
    susceptible: `everyone who can be is vaccinated, with "vaccinated" ${b.vaccinated}`,
    immune: `no one is vaccinated, with "vaccinated" ${b.vaccinated}`,
    infected: `no one but the first is ill at this count`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const HerdImmunity = component({
  describe:
    "Herd immunity: a crowd with one person ill, the germ passed on to those beside them it can reach, and stopped by those who are vaccinated, so that babies too young for a vaccine are kept from it.",
  props: herdProps,
  presets: "asset",
  render: (p: HerdProps): Element[] => {
    const b = herdOf(p);
    return [
      group(
        { key: "herd", trueColor: true, scaleWidth: true },
        lined(
          drawHerd(b),
          b.outline,
          ["susceptible", "immune", "infected", "babies", "firstCase"],
          ["body", "ill"],
        ),
      ),
    ];
  },
  anchors: (p: HerdProps) => herdAnchors(herdOf(p)),
  absent: (p: HerdProps) => herdAbsent(herdOf(p)),
  bounds: () =>
    [
      -((COLS - 1) * GAP) / 2 - 0.35,
      -((ROWS - 1) * GAP) / 2 - 0.35,
      ((COLS - 1) * GAP) / 2 + 0.35,
      ((ROWS - 1) * GAP) / 2 + 0.4,
    ] as const,
});
