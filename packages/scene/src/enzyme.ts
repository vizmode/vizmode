/**
 * Enzyme: one enzyme and what it works on (notebooks/assets.md, "an
 * enzyme, used and not used up"). It is lactase, which cuts milk's sugar
 * in two with a water.
 *
 * The enzyme is drawn as what it is, one chain folded up. Folded, the
 * chain leaves a pocket its sugar fits; heated, the same chain comes
 * loose and the pocket is gone, though the chain is not cut. So the fit,
 * the loss of it, and what an inhibitor does to it are all the one
 * chain's places.
 *
 * `react` counts three steps to a sugar and comes back to the enzyme as
 * it was, with the next sugar waiting. Nothing can be in a pocket that is
 * lost or taken: a whole sugar is kept out of it and a cut one let go,
 * whatever `react` counts, so no mix of the props draws what can't be.
 */

import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  add,
  darker,
  dots,
  facets,
  hoops,
  lighter,
  mid,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { HUES as LEAF, IN_WATER, R, along, eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const INHIBITORS = ["competitive", "other site"] as const;
type Inhibitor = (typeof INHIBITORS)[number];

/** How many sugars it is shown to cut, and the steps to each. */
export const SUGARS = 3;
export const STEPS = [
  "a lactose on its way to the pocket",
  "the lactose in, the enzyme closed round it",
  "cut in two, with a water",
  "the two sugars let go, the enzyme as it was",
] as const;
const PER = STEPS.length - 1;
export const LAST = SUGARS * PER;

export interface EnzymeBuild {
  readonly react: number;
  readonly heat: number;
  readonly inhibitor?: Inhibitor | undefined;
  readonly inhibit: number;
  readonly color: string;
  readonly outline?: string | undefined;
}

const HUES = {
  glucose: "#e8a33a",
  galactose: "#58a66b",
  joint: LEAF.carbons,
  water: LEAF.waters,
  hydrogen: LEAF.hydrogen,
  rim: LEAF.rim,
  acid: "#c2406b",
  inhibitor: "#8d63c8",
} as const;

// ----- The chain ---------------------------------------------------------------------

/** The pocket's middle, and the bead that stands for a stretch of the chain. */
export const POCKET: Vec = [0, 0.5];
const BEAD = 0.25;
const INNER = 19;
const OUTER = 27;
const BEADS = INNER + OUTER;

/** How far the pocket is shut round what is in it, and how far it is pulled out of shape. */
interface Fold {
  readonly shut: number;
  readonly askew: number;
  readonly loose: number;
}

function folded(i: number, f: Fold): Vec {
  const inner = i < INNER;
  const t = inner ? i / (INNER - 1) : 1 - (i - INNER) / (OUTER - 1);
  // From one lip down under the pocket to the other, and back outside it.
  const lip = lerp(8, 34, f.shut) - 14 * f.askew;
  const a = lerp(180 - lip, 360 + lip, t) * DEG;
  const [rx, ry] = inner
    ? [lerp(0.93, 0.88, f.shut), lerp(0.66, 0.6, f.shut)]
    : [1.3, lerp(1.1, 1.02, f.shut)];
  // Pulled, it is dented from below on one side, inside and out, so the floor rises there.
  const low = Math.max(0, -libm.sin(a));
  const dent = f.askew * low * clamp(0.35 + libm.cos(a));
  return [
    POCKET[0] + rx * libm.cos(a) + f.askew * 0.08 * Math.max(0, libm.cos(a)),
    POCKET[1] + ry * libm.sin(a) + dent * (inner ? 0.5 : 0.44),
  ];
}

/** The same chain come loose. */
function loosened(i: number): Vec {
  const t = i / (BEADS - 1);
  return [
    lerp(-1.95, 1.95, t) + 0.34 * libm.sin(t * 31),
    -0.1 +
      0.5 * libm.sin(t * 19 + 0.6) +
      0.22 * libm.sin(t * 43 + 2) -
      0.2 * libm.cos(t * 7),
  ];
}

const chainOf = (f: Fold): Vec[] =>
  Array.from({ length: BEADS }, (_, i) =>
    mid(folded(i, f), loosened(i), f.loose),
  );

/** The two acids that do the cutting, by the beads they stand on. */
const ACIDS = [7, 11] as const;

// ----- What it works on ------------------------------------------------------------------

const RING = 0.225;
/** The two rings' middles, either side of the oxygen that joins them. */
const APART = 0.27;

/** A sugar's ring of six, flat side out, with its oxygen's corner marked. */
const ring = (c: Vec, size = RING): Vec[] =>
  Array.from({ length: 6 }, (_, i): Vec => {
    const a = 60 * i * DEG;
    return [c[0] + size * libm.cos(a), c[1] + size * libm.sin(a)];
  });

const WAITS: readonly Vec[] = [
  [-0.95, 1.82],
  [0.35, 2.05],
  [1.6, 1.75],
];
const GLUCOSE_HOME: readonly Vec[] = [
  [-2.15, 0.95],
  [-2.3, 0.35],
  [-2.1, -0.25],
];
const GALACTOSE_HOME: readonly Vec[] = [
  [2.15, 0.95],
  [2.3, 0.35],
  [2.1, -0.25],
];
const WATERS: readonly Vec[] = [
  [-1.75, 1.5],
  [-0.3, 2.3],
  [0.95, 2.3],
];
const IN_POCKET: Vec = [POCKET[0], POCKET[1] + 0.09];

interface Sugar {
  /** Its two rings, glucose and galactose, the oxygen between, and the water. */
  readonly glucose: Vec;
  readonly galactose: Vec;
  readonly joint: Vec;
  readonly water: Vec;
  readonly hydrogens: readonly [Vec, Vec];
  /** How far it is cut. */
  readonly cut: number;
}

/** A sugar, `barred` as far as the pocket is lost or taken. */
function sugarAt(b: EnzymeBuild, i: number, barred: number): Sugar {
  const t = b.react - PER * i;
  const cut = eased(t, 1.25, 1.9);
  const admitted = 1 - barred * (1 - cut);
  const come = eased(t, 0, 0.9) * admitted;
  const go = 1 - (1 - eased(t, 2.1, 3)) * (1 - barred * cut);
  const at = along([WAITS[i]!, [0, 1.42], IN_POCKET], come);
  const spread = 0.085 * cut;
  // From the pocket, or from as near it as the sugar was let.
  const short: Vec = [
    (at[0] - IN_POCKET[0]) * (1 - go),
    (at[1] - IN_POCKET[1]) * (1 - go),
  ];
  const out = (home: Vec, side: number): Vec =>
    add(
      along(
        [
          add(IN_POCKET, [side * (APART + spread), 0]),
          [side * 0.5, 1.45],
          [side * 1.5, 1.5],
          home,
        ],
        go,
      ),
      short,
    );
  const glucose = out(GLUCOSE_HOME[i]!, -1);
  const galactose = out(GALACTOSE_HOME[i]!, 1);
  // The oxygen between stays with the glucose, and the water's goes on the other.
  const joint = add(glucose, [lerp(APART, RING + 0.06, cut), 0]);
  const wait = WATERS[i]!;
  const near = along(
    [wait, [0.16, 1.5], add(IN_POCKET, [0.02, 0.3])],
    eased(t, 0.75, 1.2) * admitted,
  );
  const held = add(galactose, [-(RING + 0.06), 0]);
  const water = mid(near, held, cut);
  return {
    glucose,
    galactose,
    joint,
    water,
    hydrogens: [
      // One goes to the oxygen that stays with the glucose.
      mid(add(near, IN_WATER[0]!), add(joint, [0.03, 0.1]), cut),
      mid(add(near, IN_WATER[1]!), add(held, [-0.03, -0.1]), cut),
    ],
    cut,
  };
}

/** How many sugars are cut at a moment, for its tests. */
export const cutBy = (react: number): number =>
  Array.from({ length: SUGARS }, (_, i) => i).filter(
    (i) => eased(react - PER * i, 1.25, 1.9) > 0.5,
  ).length;

// ----- The drawing --------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** Rings of six, all one color. */
const hexes = (all: readonly Vec[], fill: string, key: string): Element =>
  facets(
    all.map((c) => ring(c)),
    fill,
    { key },
  );

const rings = (key: string, all: readonly Vec[], fill: string): Element[] =>
  all.length === 0 ? [] : part(key, [hexes(all, fill, "ring")]);

function draw(b: EnzymeBuild): Drawing {
  const t = b.react % PER;
  const loose = eased(b.heat, 0.15, 1);
  // What comes loose holds no inhibitor either.
  const bound =
    b.inhibitor === undefined ? 0 : eased(b.inhibit, 0, 1) * (1 - loose);
  const barred = Math.max(loose, bound);
  const shut = eased(t, 0.55, 1) * (1 - eased(t, 1.95, 2.3)) * (1 - barred);
  const competes = b.inhibitor === "competitive";
  const f: Fold = {
    shut: competes ? Math.max(shut, eased(bound, 0.6, 1)) : shut,
    askew: b.inhibitor === "other site" ? eased(bound, 0.5, 1) : 0,
    loose,
  };
  const chain = chainOf(f);
  const thick = lerp(BEAD, 0.085, f.loose);
  const inner = chain.slice(0, INNER);
  // Where it is open to the sugar: the side of the chain the pocket shows.
  const lining = inner.map((p, i): Vec => {
    // In from the chain by its own thickness, square to it.
    const q = inner[Math.min(i + 1, INNER - 1)]!;
    const o = inner[Math.max(i - 1, 0)]!;
    const d = [q[0] - o[0], q[1] - o[1]] as const;
    const n = Math.hypot(d[0], d[1]) || 1;
    return [
      p[0] - (d[1] / n) * (thick - 0.02),
      p[1] + (d[0] / n) * (thick - 0.02),
    ];
  });
  const sugars = WAITS.map((_, i) => sugarAt(b, i, barred));
  const whole = sugars.filter((s) => s.cut <= 0.5);
  const halves = sugars.filter((s) => s.cut > 0.5);
  const oxygen = (key: string, at: readonly Vec[], fill: string): Element[] =>
    at.length === 0
      ? []
      : [
          dots(
            at.map(([x, y]) => [x, y, R.oxygen] as const),
            fill,
            { key },
          ),
          hoops(
            at.map(([x, y]) => [x, y, R.oxygen] as const),
            darker(fill, 0.12),
            0.014,
          ),
        ];
  const small = (at: readonly Vec[]): Element[] => [
    dots(
      at.map(([x, y]) => [x, y, R.hydrogen] as const),
      HUES.hydrogen,
      { key: "hydrogens" },
    ),
    hoops(
      at.map(([x, y]) => [x, y, R.hydrogen] as const),
      HUES.rim,
      0.014,
    ),
  ];
  const acids = ACIDS.map((i): [Vec, Vec] => {
    const from = chain[i]!;
    const tip = mid(add(from, [0, 0.33]), add(from, [0.1, 0.2]), f.loose);
    return [from, tip];
  });
  // Its inhibitor comes from beside it: into the pocket, or to a hollow low on its right.
  const mimic = along([[-1.9, 1.75], [-0.4, 1.6], IN_POCKET], bound);
  const site = add(chain[INNER + 7]!, [0.17, -0.1]);
  const other = along([[2.35, -1.05], site], bound);
  const els: Element[] = [
    ...part("enzyme", [
      dots(
        chain.map(([x, y]) => [x, y, thick] as const),
        b.color,
        { key: "fold" },
      ),
      strokes(
        [chain],
        mix(b.color, darker(b.color, 0.3), lerp(0.5, 1, f.loose)),
        lerp(0.05, 0.035, f.loose),
        { key: "chain" },
      ),
    ]),
    ...(f.loose > 0.5
      ? []
      : part(
          "activeSite",
          [strokes([lining], lighter(b.color, 0.2), 0.06, { key: "pocket" })],
          1 - eased(f.loose, 0, 0.5),
        )),
    ...part("catalyticSite", [
      strokes(
        acids.map(([p, q]) => [p, q]),
        darker(HUES.acid, 0.1),
        0.05,
      ),
      dots(
        acids.map(([, q]) => [...q, 0.06] as const),
        HUES.acid,
        { key: "acid" },
      ),
    ]),
    ...part("substrate", [
      ...(whole.length === 0
        ? []
        : [
            hexes(
              whole.map((s) => s.glucose),
              HUES.glucose,
              "glucoseHalf",
            ),
            hexes(
              whole.map((s) => s.galactose),
              HUES.galactose,
              "galactoseHalf",
            ),
            ...oxygen(
              "joint",
              whole.map((s) => s.joint),
              HUES.joint,
            ),
          ]),
    ]),
    ...rings(
      "glucose",
      halves.map((s) => s.glucose),
      HUES.glucose,
    ),
    ...rings(
      "galactose",
      halves.map((s) => s.galactose),
      HUES.galactose,
    ),
    ...(halves.length === 0
      ? []
      : [
          group({ key: "cutEnds" }, [
            ...oxygen(
              "joint",
              halves.map((s) => s.joint),
              HUES.joint,
            ),
            ...oxygen(
              "fromWater",
              halves.map((s) => s.water),
              HUES.water,
            ),
            ...small(halves.flatMap((s) => s.hydrogens)),
          ]),
        ]),
    ...(whole.length === 0
      ? []
      : part("water", [
          ...oxygen(
            "fromWater",
            whole.map((s) => s.water),
            HUES.water,
          ),
          ...small(whole.flatMap((s) => s.hydrogens)),
        ])),
    ...(b.inhibitor === undefined
      ? []
      : part("inhibitor", [
          ...(competes
            ? [
                hexes(
                  [add(mimic, [-APART, 0]), add(mimic, [APART, 0])],
                  HUES.inhibitor,
                  "blocker",
                ),
                // What joins its halves is not what the enzyme cuts.
                strokes(
                  [[add(mimic, [-0.07, 0]), add(mimic, [0.07, 0])]],
                  darker(HUES.inhibitor, 0.24),
                  0.09,
                ),
              ]
            : [facets([wedge(other)], HUES.inhibitor, { key: "blocker" })]),
        ])),
  ];
  const first = whole[0];
  const last = halves.at(-1);
  return {
    els,
    anchors: {
      enzyme: chain[INNER + 20]!,
      ...(f.loose > 0.5 ? {} : { activeSite: lining[ACIDS[0] - 2]! }),
      catalyticSite: acids[0]![1],
      pocket: POCKET,
      ...(first === undefined
        ? {}
        : { substrate: first.glucose, water: first.water }),
      ...(last === undefined
        ? {}
        : { glucose: last.glucose, galactose: last.galactose }),
      ...(b.inhibitor === undefined
        ? {}
        : { inhibitor: competes ? add(mimic, [-APART, 0]) : other }),
    },
  };
}

const wedge = ([x, y]: Vec): Vec[] => [
  [x - 0.26, y + 0.02],
  [x - 0.02, y + 0.2],
  [x + 0.24, y + 0.06],
  [x + 0.16, y - 0.2],
  [x - 0.12, y - 0.18],
];

// ----- The component ----------------------------------------------------------------------

const NAMES: Readonly<Record<string, string>> = {
  enzyme: "the enzyme",
  activeSite: "the active site",
  catalyticSite: "the two acids that cut",
  substrate: "the lactose",
  water: "the water",
  glucose: "the glucose let go",
  galactose: "the galactose let go",
  inhibitor: "the inhibitor",
};

function absentOf(b: EnzymeBuild): Record<string, string> {
  const here = drawnKeys(draw(b).els);
  const out: Record<string, string> = {};
  for (const [key, name] of Object.entries(NAMES)) {
    if (here.has(key)) {
      continue;
    }
    out[key] =
      key === "inhibitor"
        ? `${name} is drawn when one is named: give "inhibitor" "competitive" or "other site"`
        : key === "activeSite"
          ? `${name} is lost in the heat: it is drawn while "heat" is low`
          : key === "substrate" || key === "water"
            ? `${name} is used up at this count: it is drawn before "react" ${LAST - 1}`
            : `${name} is not there yet: it is drawn from "react" 2`;
  }
  return out;
}

const props = z.object({
  /** An enzyme by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** Three steps to a sugar: 1 in the pocket, 2 cut, 3 let go; on to 9 for three. */
  react: z.number().default(0),
  /** 0 folded, 1 come loose. */
  heat: z.number().default(0),
  inhibitor: z.enum(INHIBITORS).optional(),
  /** 0 beside the enzyme, 1 on it. */
  inhibit: z.number().optional(),
  color: z.string().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

const refuse = (message: string, prop: string): never => {
  throw new RenderError(message, prop);
};

function buildOf(p: Props): EnzymeBuild {
  if (p.react < 0 || p.react > LAST) {
    refuse(
      `"react" runs from 0 to ${LAST}, three steps for each of ${SUGARS} sugars, not ${p.react}`,
      "react",
    );
  }
  for (const k of ["heat", "inhibit"] as const) {
    const v = p[k];
    if (v !== undefined && (v < 0 || v > 1)) {
      refuse(`"${k}" runs from 0 to 1, not ${v}`, k);
    }
  }
  if (p.inhibit !== undefined && p.inhibitor === undefined) {
    refuse(
      `"inhibit" brings an inhibitor to the enzyme: say which with "inhibitor", "competitive" or "other site"`,
      "inhibit",
    );
  }
  const inhibit = p.inhibit ?? 0;
  return {
    react: p.react,
    heat: clamp(p.heat),
    inhibitor: p.inhibitor,
    inhibit,
    color: p.color === undefined ? "#7f9fd0" : named(p.color, {}),
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const enzymeBuild = (given: Record<string, unknown>): EnzymeBuild =>
  buildOf(props.parse(given));
export const drawEnzyme = (b: EnzymeBuild): Element[] => draw(b).els;
export const enzymeAnchors = (b: EnzymeBuild): Readonly<Record<string, Vec>> =>
  draw(b).anchors;
/** How long the chain is, folded and loose, for its tests: it is not cut. */
export const chainAt = (b: EnzymeBuild): Vec[] =>
  chainOf({ shut: 0, askew: 0, loose: eased(b.heat, 0.15, 1) });

const BOX = [-2.62, -1.4, 2.62, 2.48] as const;

export const Enzyme = component({
  describe:
    "One enzyme, lactase, and the sugar it cuts: the fit, the cut, the enzyme as it was; heat and inhibitors.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "reaction", trueColor: true, scaleWidth: true },
        lined(
          drawEnzyme(b),
          b.outline,
          ["enzyme"],
          ["fold", "ring", "glucoseHalf", "galactoseHalf", "blocker"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => enzymeAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => BOX,
});
