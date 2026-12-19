/**
 * Transfusion: blood of one type given to a person of another
 * (notebooks/assets.md, "blood types, and giving blood"). Above, the bag
 * and the one it is given to, each with its type; below, a vessel of the
 * receiver's. What is given is red cells or plasma.
 *
 * One rule decides it: an antibody holds to a cell that has its sugar.
 * With red cells given, the antibodies are the receiver's and the cells
 * the donor's; with plasma given, the other way about. So who can give to
 * whom follows from `bloodOf` and `plasmaOf`, and is written nowhere.
 */

import type { Blood, BloodType, Disk, Placing } from "./blood-group.ts";
import {
  HUES,
  REACH,
  TYPES,
  igms,
  bloodOf,
  disks,
  lastSugars,
  plasmaOf,
  rhD,
  sharedSugars,
} from "./blood-group.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  darker,
  dots,
  facets,
  lighter,
  mid,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const GIVEN = ["redCells", "plasma"] as const;

/** The places `transfuse` rests at. */
export const TRANSFUSE_STEPS = [
  "the receiver's own blood",
  "what is given has come in",
  "the antibodies that fit hold to the cells with their sugar, if any do",
  "those cells are pulled into a clump",
  "they have burst, and what was in them is loose in the plasma",
] as const;
const LAST = TRANSFUSE_STEPS.length - 1;

export interface TransfusionBuild {
  readonly transfuse: number;
  readonly donor: BloodType;
  readonly receiver: BloodType;
  readonly give: (typeof GIVEN)[number];
  readonly outline?: string | undefined;
}

// ----- Who can give to whom ---------------------------------------------------------------

/** The cells in danger, and the antibodies that could hold to them. */
const sides = (b: TransfusionBuild): { cells: Blood; plasma: Blood } => {
  const donor = bloodOf(b.donor);
  const receiver = bloodOf(b.receiver);
  return b.give === "redCells"
    ? { cells: donor, plasma: receiver }
    : { cells: receiver, plasma: donor };
};
/** The antibodies that hold to the cells: none where the two match. */
export const holding = (b: TransfusionBuild): ("A" | "B")[] => {
  const { cells, plasma } = sides(b);
  return plasmaOf(plasma).filter((s) => cells.sugars.includes(s));
};

// ----- Where things are ------------------------------------------------------------------

const HALF = 4.35;
const TOP = 1.95;
const WALL = 0.16;
const R = 0.42;
/** From an antibody's middle to its tips. */
export const IGM = 0.34;
/** The middle of the bag, and where its tube opens into the vessel. */
const BAG: Vec = [-2.9, 3.55];
const MOUTH: Vec = [-2.9, TOP - 0.25];
const PERSON: Vec = [2.9, 3.3];

/** The cells always the receiver's, either side of the rest. */
const OWN: readonly Vec[] = [
  [-3.6, -1.15],
  [-3.6, 0.45],
  [-2.4, -0.35],
  [3.62, 1.15],
  [3.62, -0.7],
];
/** Where the cells between them float, the first in the middle. */
const APART: readonly Vec[] = [
  [0.5, 0.05],
  [-1.05, 1.3],
  [-0.95, -1.3],
  [2.1, -1.32],
  [2.15, 1.28],
];
/**
 * Where each antibody floats until it finds its sugar, if it does: the
 * first eight by the cells in the middle, and the last two clear of every
 * clump, where the receiver's own are when plasma is given.
 */
const FREE: readonly Vec[] = [
  [-0.08, 1.55],
  [1.18, 1.51],
  [-0.75, -0.32],
  [1.22, -0.85],
  [-0.61, 0.41],
  [1.79, 0.35],
  [0.63, -1.55],
  [3.15, 0.27],
  [-1.98, -1.28],
  [-2.53, 1.39],
  [3.93, 0.23],
  [-3.93, 1.52],
];

/** An antibody's place in a clump, the cell it holds first, and the next. */
interface Hold extends Placing {
  readonly cell: number;
  readonly and?: number;
}
/** Where the cells and the first eight antibodies are in a clump. */
interface Clump {
  readonly cells: readonly Placing[];
  readonly holds: readonly Hold[];
}
/**
 * A clump where one kind of antibody holds, and one where both do, in
 * turn. The places in each were solved for together, so that each of the
 * first seven antibodies has a tip on a sugar of two cells, by two of its
 * Ys, and nothing overlaps. On a cell with both sugars, the ones held in
 * the first are all A.
 */
const ONE_KIND: Clump = {
  cells: [
    { at: [0.67, 0.222], turn: 0.609 },
    { at: [-0.798, 0.458], turn: 0.378 },
    { at: [-0.227, -1.13], turn: 0.808 },
    { at: [1.48, -1.103], turn: 0.838 },
    { at: [2.236, 0.565], turn: 0.038 },
  ],
  holds: [
    { cell: 1, and: 0, at: [-0.013, 0.724], turn: 0.129 },
    { cell: 4, and: 0, at: [1.345, 0.803], turn: 0.756 },
    { cell: 2, and: 0, at: [-0.035, -0.265], turn: 0.812 },
    { cell: 3, and: 0, at: [0.701, -0.698], turn: 0.167 },
    { cell: 1, and: 2, at: [-0.798, -0.421], turn: 0.431 },
    { cell: 4, and: 3, at: [1.835, -0.252], turn: 0.321 },
    { cell: 2, and: 3, at: [0.633, -1.402], turn: 1.058 },
    { cell: 4, at: [2.856, -0.113], turn: 0.904 },
  ],
};
const BOTH_KINDS: Clump = {
  cells: [
    { at: [0.525, 0.418], turn: 1.077 },
    { at: [-1.142, 0.474], turn: 0.77 },
    { at: [-0.282, -1.012], turn: 0.955 },
    { at: [1.416, -0.825], turn: 0.63 },
    { at: [1.963, 0.839], turn: 0.466 },
  ],
  holds: [
    { cell: 1, and: 0, at: [-0.328, 0.633], turn: 1.123 },
    { cell: 4, and: 0, at: [1.103, 1.124], turn: 0.177 },
    { cell: 2, and: 0, at: [-0.207, -0.126], turn: 0.192 },
    { cell: 3, and: 0, at: [0.572, -0.465], turn: 0.982 },
    { cell: 1, and: 2, at: [-0.999, -0.437], turn: 0.228 },
    { cell: 4, and: 3, at: [1.512, 0.085], turn: 0.417 },
    { cell: 2, and: 3, at: [0.584, -1.202], turn: 0.329 },
    { cell: 4, at: [2.362, 0.007], turn: 0.995 },
  ],
};
/** A turn of one chain, which puts B sugars where the A sugars were. */
const ONE_CHAIN = TAU / 10;

/** The clump the cells would come to, by the antibodies that hold them. */
export function clumpOf(b: TransfusionBuild): Clump {
  const fits = holding(b);
  if (fits.length === 2) {
    return BOTH_KINDS;
  }
  return fits[0] === "B"
    ? {
        cells: ONE_KIND.cells.map((c) => ({ ...c, turn: c.turn + ONE_CHAIN })),
        holds: ONE_KIND.holds,
      }
    : ONE_KIND;
}

/** Of one kind there are eight; of two, five and five. */
interface Held extends Placing {
  readonly against: "A" | "B";
  readonly held: boolean;
}

/** How far the cells in the middle are into their clump. */
const gathered = (b: TransfusionBuild): number =>
  holding(b).length === 0 ? 0 : eased(b.transfuse, 2.08, 2.9);
/** How far one of them has burst. */
export const burst = (b: TransfusionBuild, k: number): number =>
  holding(b).length === 0
    ? 0
    : eased(b.transfuse, 3.06 + 0.1 * k, 3.5 + 0.1 * k);

/** The cells in the middle: the donor's, or with plasma given the receiver's. */
export function middle(b: TransfusionBuild): Disk[] {
  const g = gathered(b);
  const { cells } = clumpOf(b);
  return APART.map((p, k) => {
    const { at: to, turn } = cells[k]!;
    const at = mid(p, to, g);
    const u =
      b.give === "plasma" ? 1 : eased(b.transfuse, 0.08 * k, 0.6 + 0.08 * k);
    return { at: mid(MOUTH, at, u), r: R, turn };
  });
}

/** Antibodies that were in the vessel, or came in the donor's plasma. */
export function plasmaIn(
  b: TransfusionBuild,
  whose: "receiver" | "donor",
): Held[] {
  if (whose === "donor" && (b.give === "redCells" || b.transfuse < 0.02)) {
    return [];
  }
  const kinds = plasmaOf(bloodOf(b[whose]));
  const fits = holding(b);
  // Those that will hold are first, so they are the ones near the cells.
  const acts = (whose === "receiver") === (b.give === "redCells");
  const order = acts
    ? [...fits, ...kinds.filter((k) => !fits.includes(k))]
    : kinds;
  if (order.length === 0) {
    return [];
  }
  const at = middle(b);
  const { cells, holds } = clumpOf(b);
  // With plasma given the receiver's own keep to the ends of the vessel.
  const places = acts
    ? FREE.map((_, k) => k).slice(0, order.length === 2 ? 10 : 8)
    : [10, 11];
  return places.map((k, n): Held => {
    const against =
      order.length === 1
        ? order[0]!
        : acts
          ? fits.length === 1
            ? order[k < 6 ? 0 : 1]!
            : order[k % 2]!
          : order[n % 2]!;
    const rest = add(FREE[k]!, [
      0.05 * sway(b.transfuse, k),
      0.05 * sway(b.transfuse + 2, k),
    ]);
    const u = eased(b.transfuse, 0.1 + 0.05 * k, 0.7 + 0.05 * k);
    const free = whose === "donor" ? mid(MOUTH, rest, u) : rest;
    const turn = TAU * hashed(k, 91);
    const spot = acts && fits.includes(against) ? holds[k] : undefined;
    if (spot === undefined) {
      return { at: free, turn, against, held: false };
    }
    // It keeps its hold on the first as the cells come together.
    const from = cells[spot.cell]!.at;
    const hold = add(at[spot.cell]!.at, [
      spot.at[0] - from[0],
      spot.at[1] - from[1],
    ]);
    const v = eased(b.transfuse, 1.12 + 0.04 * k, 1.6 + 0.04 * k);
    return {
      at: mid(free, hold, v),
      turn: lerp(turn, spot.turn, v),
      against,
      held: v === 1,
    };
  });
}
/** A slow drift, so that what floats is seen to. */
const sway = (t: number, k: number): number =>
  Math.abs(((t / 2 + hashed(k, 92)) % 2) - 1) * 2 - 1;

// ----- Drawn --------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The donor's red cells, a lighter red so they can be told apart. */
export const DONOR_CELL = mix(lighter(HUES.cell, 0.1), "#ffb27a", 0.28);

/** Plasma by the bagful, its own straw yellow. */
const STRAW = "#e6c45e";

/** A burst cell's membrane, open, and what was in it round about. */
function remains(
  at: Vec,
  k: number,
  u: number,
): { skin: Vec[]; out: [number, number, number][] } {
  const from = TAU * hashed(k, 93);
  return {
    skin: Array.from({ length: 22 }, (_, i) => {
      const a = from + (i / 21) * TAU * lerp(1, 0.8, u);
      return spoke(at, R * (1 + 0.07 * sway(2 * hashed(i, 94 + k), i)), a);
    }),
    out: Array.from({ length: 26 }, (_, i): [number, number, number] => {
      const far = lerp(0.9 * R, R * 1.95, u) * Math.sqrt(hashed(i, 95 + k));
      return [...spoke(at, far, TAU * hashed(i, 99 + k)), 0.034];
    }),
  };
}

function drawing(b: TransfusionBuild): Drawing {
  const t = b.transfuse;
  const donor = bloodOf(b.donor);
  const receiver = bloodOf(b.receiver);
  const cells = b.give === "redCells";
  const at = middle(b);
  const bursts = at.map((_, k) => burst(b, k));
  const disk = (p: Vec): Disk => ({ at: p, r: R });
  const here = cells && t < 0.02 ? [] : at;
  const whole = here.filter((_, k) => bursts[k]! < 0.5);
  const broken = here.flatMap((c, k) =>
    bursts[k]! < 0.5 ? [] : [{ p: c.at, k }],
  );
  const mine = [...OWN.map(disk), ...(cells ? [] : whole)];
  const theirs = cells ? whole : [];
  const own = plasmaIn(b, "receiver");
  const came = plasmaIn(b, "donor");
  const spilled = Math.max(...bursts);
  const gone = broken.map(({ p, k }) => remains(p, k, (bursts[k]! - 0.5) * 2));

  const coat = (all: readonly Disk[], blood: Blood): Element[] => {
    const keyed = (key: string, els: readonly Element[]): Element[] =>
      els.map((e): Element => ({ ...e, key }));
    return [
      ...keyed("stubs", sharedSugars(all)),
      ...keyed("A", lastSugars(all, blood, "A")),
      ...keyed("B", lastSugars(all, blood, "B")),
    ];
  };
  const bodies = (all: readonly Held[], stem: string): Element[] =>
    (["A", "B"] as const).flatMap((s) => {
      const some = all.filter((a) => a.against === s);
      return some.length === 0
        ? []
        : [group({ key: `anti${s}` }, igms(some, s, { reach: IGM, stem }))];
    });

  const level = cells ? DONOR_CELL : STRAW;
  const bag = (k: number): Vec[] =>
    (
      [
        [-0.62, 0.75],
        [0.62, 0.75],
        [0.66, 0.1],
        [0.56, -0.6],
        [0.16, -0.8],
        [-0.16, -0.8],
        [-0.56, -0.6],
        [-0.66, 0.1],
      ] as const
    ).map(([x, y]): Vec => [BAG[0] + k * x, BAG[1] + k * y]);
  // What is in the bag goes down as it is given.
  const full = lerp(0.42, -0.35, eased(t, 0, 1));
  const inBag = bag(0.86).map(([x, y]): Vec => [x, Math.min(y, BAG[1] + full)]);
  const skin = darker(HUES.wall, 0.14);
  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  // Labels are beside the vessel, so each names what is nearest its end.
  const low = theirs.at(-2) ?? theirs[0];
  const last = (all: readonly Held[]): Held | undefined => {
    const some = all.filter((a) => a.held);
    return (some.length > 0 ? some : all).toSorted(
      (p, q) => q.at[0] - p.at[0],
    )[0];
  };
  const clumped = gathered(b) > 0.5 && broken.length < at.length;
  return {
    els: [
      ...part("plasma", [
        facets(
          [
            [
              [-HALF, -TOP],
              [HALF, -TOP],
              [HALF, TOP],
              [-HALF, TOP],
            ],
          ],
          mix(HUES.plasma, HUES.cell, 0.16 * spilled),
          { key: "body" },
        ),
      ]),
      ...part("vesselWall", [
        facets(
          [TOP, -TOP - WALL].map((y): Vec[] => [
            [-HALF, y],
            [HALF, y],
            [HALF, y + WALL],
            [-HALF, y + WALL],
          ]),
          HUES.wall,
          { key: "body" },
        ),
      ]),
      ...part("bag", [
        strokes(
          [
            [
              [BAG[0], BAG[1] - 0.8],
              [BAG[0], MOUTH[1] + 0.3],
            ],
          ],
          "#9aa7b4",
          0.13,
          { key: "tube", cap: "round" },
        ),
        strokes(
          [
            [
              [BAG[0], BAG[1] - 0.8],
              [BAG[0], MOUTH[1] + 0.1],
            ],
          ],
          level,
          0.06,
          { key: "in", cap: "round" },
        ),
        facets([bag(1)], "#dfe6ec", { key: "body" }),
        facets([inBag], level, { key: "full" }),
        facets(
          [
            [
              [BAG[0] - 0.46, BAG[1] - 0.22],
              [BAG[0] + 0.46, BAG[1] - 0.22],
              [BAG[0] + 0.46, BAG[1] + 0.28],
              [BAG[0] - 0.46, BAG[1] + 0.28],
            ],
          ],
          "#ffffff",
          { key: "tag" },
        ),
        text(b.donor.replace("-", "−"), {
          at: [BAG[0], BAG[1] - 0.1],
          size: 0.36,
          fill: "#23262c",
          align: "center",
          key: "type",
        }),
      ]),
      ...part("receiver", [
        soft(
          [
            [
              [PERSON[0] - 0.82, TOP + WALL + 0.12],
              [PERSON[0] - 0.74, PERSON[1] - 0.28],
              [PERSON[0] - 0.3, PERSON[1] + 0.02],
              [PERSON[0] + 0.3, PERSON[1] + 0.02],
              [PERSON[0] + 0.74, PERSON[1] - 0.28],
              [PERSON[0] + 0.82, TOP + WALL + 0.12],
            ],
          ],
          skin,
          { key: "body" },
        ),
        dots([[PERSON[0], PERSON[1] + 0.48, 0.4]], skin, { key: "head" }),
        facets(
          [
            [
              [PERSON[0] - 0.46, PERSON[1] - 0.78],
              [PERSON[0] + 0.46, PERSON[1] - 0.78],
              [PERSON[0] + 0.46, PERSON[1] - 0.28],
              [PERSON[0] - 0.46, PERSON[1] - 0.28],
            ],
          ],
          "#ffffff",
          { key: "tag" },
        ),
        text(b.receiver.replace("-", "−"), {
          at: [PERSON[0], PERSON[1] - 0.66],
          size: 0.36,
          fill: "#23262c",
          align: "center",
          key: "type",
        }),
      ]),
      ...(gone.length === 0
        ? []
        : [
            ...part("hemoglobin", [
              dots(
                gone.flatMap((g) => g.out),
                mix(HUES.cell, "#7a1020", 0.25),
              ),
            ]),
            ...part("burstCells", [
              strokes(
                gone.map((g) => g.skin),
                cells ? DONOR_CELL : HUES.cell,
                0.055,
              ),
            ]),
          ]),
      ...part("ownSugars", coat(mine, receiver)),
      ...part("ownCells", disks(mine)),
      ...part("donorSugars", coat(theirs, donor)),
      ...part("donorCells", disks(theirs, DONOR_CELL)),
      ...part(
        "rhD",
        [
          ...(receiver.rhD ? rhD(mine) : []),
          ...(donor.rhD ? rhD(theirs) : []),
        ].map((e, i): Element => ({ ...e, key: `on${i}` })),
      ),
      ...part("antibodies", bodies(own, HUES.antibody)),
      ...part("donorAntibodies", bodies(came, HUES.given)),
    ],
    anchors: {
      bag: [BAG[0], BAG[1] + 0.58],
      receiver: [PERSON[0], PERSON[1] + 0.48],
      plasma: [-4.05, -0.35],
      vesselWall: [0, TOP + WALL / 2],
      ownCells: OWN[0]!,
      ...anchorOf("donorCells", low?.at),
      ...(clumped ? { clump: at[0]!.at } : {}),
      ...anchorOf("burstCells", broken[0]?.p),
      ...anchorOf(
        "hemoglobin",
        gone[0]?.out.toSorted((p, q) => q[0] - p[0])[0]?.slice(0, 2) as
          | Vec
          | undefined,
      ),
      ...anchorOf("antibodies", last(own)?.at),
      ...anchorOf("donorAntibodies", last(came)?.at),
      ownSugars: spoke(OWN[0]!, R + 0.6 * REACH, (9 / 20) * TAU),
      ...anchorOf(
        "donorSugars",
        // One at its foot, so that its label is below the cell's.
        low === undefined
          ? undefined
          : spoke(
              low.at,
              R + 0.6 * REACH,
              ((TAU / 20 + (low.turn ?? 0)) % ONE_CHAIN) - 3 * ONE_CHAIN,
            ),
      ),
    },
  };
}

// ----- The component ----------------------------------------------------------------------------

const props = z.object({
  /** A transfusion by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 given, 2 held by antibodies, 3 clumped, 4 burst; or 1 and no more, where they match. */
  transfuse: z.number().default(0),
  donor: z.enum(TYPES).default("B+"),
  receiver: z.enum(TYPES).default("A+"),
  /** What is given: red cells, or plasma, whose rule is the other way about. */
  give: z.enum(GIVEN).default("redCells"),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): TransfusionBuild {
  if (p.transfuse < 0 || p.transfuse > LAST) {
    throw new RenderError(
      `"transfuse" counts the steps from the receiver's own blood to the cells burst, from 0 to ${LAST}, not ${p.transfuse}`,
      "transfuse",
    );
  }
  return {
    transfuse: p.transfuse,
    donor: p.donor,
    receiver: p.receiver,
    give: p.give,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const transfusionBuild = (
  given: Record<string, unknown>,
): TransfusionBuild => buildOf(props.parse(given));
export const drawTransfusion = (b: TransfusionBuild): Element[] =>
  drawing(b).els;
export const transfusionAnchors = (
  b: TransfusionBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function absentOf(b: TransfusionBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const rh =
    b.give === "redCells" && bloodOf(b.donor).rhD && !bloodOf(b.receiver).rhD;
  const match = `no antibody here fits these cells, so none are held, clumped or burst: ${b.give === "redCells" ? `type ${b.donor} red cells` : `type ${b.donor} plasma`} can be given to type ${b.receiver}${rh ? `, but for its RhD, which an Rh negative person may come to make antibodies to` : ""}`;
  const after =
    holding(b).length === 0 ? match : `it is drawn at "transfuse" 4`;
  const why: Readonly<Record<string, string>> = {
    donorCells:
      b.give === "plasma"
        ? `with "give": "plasma" no red cells are given`
        : b.transfuse < 1
          ? `they come in from "transfuse" 0 to 1`
          : `they have burst at this count`,
    donorSugars:
      b.give === "plasma"
        ? `with "give": "plasma" no red cells are given`
        : b.transfuse < 1
          ? `they come in, on the donor's red cells, from "transfuse" 0 to 1`
          : `they go with the donor's red cells, which have burst at this count`,
    antibodies: `type AB plasma has no antibodies against A or B`,
    donorAntibodies:
      b.give === "redCells"
        ? `red cells are given without their plasma: "give": "plasma"`
        : plasmaOf(bloodOf(b.donor)).length === 0
          ? `type AB plasma has no antibodies against A or B`
          : `they come in from "transfuse" 0 to 1`,
    rhD: `no cell drawn here is Rh positive`,
    hemoglobin: after,
    burstCells: after,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Transfusion = component({
  describe:
    "Blood of one type given to a person of another: matched, or clumped and burst by antibodies.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "transfusion", trueColor: true, scaleWidth: true },
        lined(
          drawTransfusion(b),
          b.outline,
          ["plasma", "vesselWall", "bag", "receiver"],
          ["body"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => transfusionAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-HALF, -TOP - WALL, HALF, BAG[1] + 0.8] as const,
});
