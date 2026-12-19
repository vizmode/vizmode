/**
 * LooseCrystals: why a room can spin when someone lies down
 * (notebooks/anatomy.md, "loose crystals in the ear"). The posterior
 * semicircular canal of a right ear, opened up, beside the head it is in,
 * both seen from the right. The head is turned halfway toward us, which
 * lays this canal flat on the page. It lies back and sits up again, and
 * each time crystals loose in the canal fall to its lowest place, drag
 * the fluid with them, and bend the jelly while the head is still.
 *
 * The canal, its jelly and its nerve are Balance's (balance.ts), at this
 * canal's own size. How the crystals fall and how hard they push are
 * worked out from published numbers, not posed.
 */

import {
  AROUND,
  FASTEST,
  HUES as CANAL_HUES,
  MM,
  PEAK,
  R,
  SPRING,
  halfAt,
  openCanal,
  scatter,
  turner,
} from "./balance.ts";
import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  darker,
  dots,
  facets,
  ramp,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured -----------------------------------------------------------

/**
 * How many average crystals an attack takes; how fast one falls through
 * the fluid, in millimeters a second; and the turn of the head, in degrees
 * a second, that would bend the jelly as one falling does.
 */
export const CRYSTALS = 20;
export const FALLS = 0.2;
export const FEELS = 2;
/**
 * How far from its middle the posterior canal runs, in millimeters: in a
 * right ear scanned by micro-CT, its middle line is a circle this size to
 * within a quarter of a millimeter all round.
 */
export const AROUND_BACK = 3.4;

// ----- Lying down and sitting up ----------------------------------------------------

/** What each count is. */
export const LIE_STEPS: readonly string[] = [
  "sitting up: the loose crystals rest at the canal's lowest place, beside the jelly",
  "the head has lain back, and the crystals are left high on one side",
  "the head is still, the crystals fall and bend the jelly: the room spins",
  "the crystals have come to rest, and the jelly stands up again",
  "sitting up again, and the crystals are left high on the other side",
  "they fall back and bend the jelly the other way: the room spins again",
  "at rest",
];
/** How many seconds each takes, and how far the head lies back, in degrees. */
const LASTS = [4, 10, 80, 4, 10, 80] as const;
const BACK = 90;
/**
 * How the canal stands when the head is up, in degrees to the left of how
 * Balance draws its own: its lowest place 30 degrees round from the
 * jelly, as in the scanned ear with its lateral canal level, and the
 * vestibule in front.
 */
const STANDS = 182;

/** One moment: the head, the crystals and the jelly. */
export interface Lying {
  /** How far back the head has lain, in degrees, and how fast, of its fastest. */
  readonly back: number;
  readonly speed: number;
  /** The crystals' angle round the canal, in the head's own frame. */
  readonly crystals: number;
  /** How far the jelly bends: above 0 toward the vestibule, below 0 away. */
  readonly lag: number;
}
const EVERY = 0.05;
let worked: readonly Lying[] | undefined;
/**
 * The whole of it, a twentieth of a second at a time, worked out once.
 * Down stays down, so the crystals fall round the canal as steeply as it
 * stands where they are, and push the fluid as hard. The jelly bends by
 * that push and by the head's own gain in speed, and springs back.
 */
function course(): readonly Lying[] {
  if (worked !== undefined) {
    return worked;
  }
  const [down] = LASTS;
  const up = LASTS[0] + LASTS[1] + LASTS[2];
  const gain = (4 * BACK) / (down * down);
  const out: Lying[] = [];
  let [back, lag] = [0, 0];
  let crystals = -90 - STANDS + 360;
  const steps = Math.round(LASTS.reduce((s, x) => s + x, 0) / EVERY);
  for (let i = 0; i <= steps; i++) {
    const t = i * EVERY;
    const [way, since] = t < up ? [1, t] : [-1, t - up];
    const speed = way * Math.max(0, gain * Math.min(since, down - since));
    const faster =
      since < down / 2 ? way * gain : since < down ? -way * gain : 0;
    out.push({
      back,
      crystals,
      speed: Math.abs(speed) / FASTEST,
      lag: lag / PEAK,
    });
    // How much of straight down is along the canal there, toward the jelly.
    const steep = -libm.cos((crystals + STANDS + back) * DEG);
    back = clamp((back + speed * EVERY) / BACK) * BACK;
    crystals += ((FALLS * steep) / (AROUND_BACK * DEG)) * EVERY;
    lag +=
      (-faster / FASTEST +
        (((CRYSTALS * FEELS) / FASTEST) * steep - lag) / SPRING) *
      EVERY;
  }
  worked = out;
  return out;
}
export function lieAt(lie: number): Lying {
  const all = course();
  const t = LASTS.reduce((s, lasts, k) => s + clamp(lie - k) * lasts, 0);
  const i = Math.min(all.length - 2, Math.floor(t / EVERY));
  const [a, b, f] = [all[i]!, all[i + 1]!, t / EVERY - i];
  return {
    back: lerp(a.back, b.back, f),
    speed: lerp(a.speed, b.speed, f),
    crystals: lerp(a.crystals, b.crystals, f),
    lag: lerp(a.lag, b.lag, f),
  };
}

// ----- The drawing -----------------------------------------------------------------

const HUES = {
  skin: CANAL_HUES.skin,
  hair: "#7d5a44",
  eye: "#3d3540",
  shirt: "#6f8fae",
  pillow: "#b9c4de",
  crystal: "#ffffff",
  edge: "#4c5069",
} as const;

/** This canal is the larger: drawn smaller, to fill the same piece of bone. */
const BED = R + AROUND_BACK - AROUND;
const SMALL = (MM * R) / BED;

/** Where the head is, in Balance's units, which are not this bar's. */
const HEAD: Vec = [-11, 0.1];
/** From its middle, facing right and turned halfway toward us. */
const FACE: readonly Vec[] = [
  [-0.2, 2.75],
  [1.1, 2.5],
  [1.95, 1.6],
  [2.1, 0.7],
  [2.02, 0.35],
  [2.5, -0.35],
  [2.05, -0.6],
  [2.0, -1.2],
  [1.7, -2.1],
  [0.95, -2.35],
  [-0.2, -1.75],
  [-1.2, -1.1],
  [-2.2, -0.6],
  [-2.55, 0.6],
  [-2.2, 1.8],
  [-1.3, 2.6],
];
const NECK: readonly Vec[] = [
  [-1.75, -0.6],
  [-1.6, -2],
  [-1.8, -3.1],
  [0.75, -3.1],
  [0.5, -2.2],
  [0.6, -1.4],
];
/**
 * The shoulders and the body below them, longer than is shown: the
 * picture of the head cuts it off (FRAME), below when sitting and beside
 * the head when lying, where it lies along the bed.
 */
const SHIRT: readonly Vec[] = [
  [-1.7, -2.75],
  [-2.5, -3.15],
  [-2.75, -4.0],
  [-2.75, -8],
  [1.65, -8],
  [1.6, -4.0],
  [1.5, -3.2],
  [0.65, -2.75],
];
/** The picture of the head's lower and right edges, from its middle. */
const FRAME = { below: -4.05, right: 5.2 } as const;
/** How far the body lies lower than the head on its pillow. */
const BED_BELOW = 0.9;
const HAIR: readonly Vec[] = [
  [-0.2, 2.85],
  [1.15, 2.6],
  [1.95, 1.65],
  [1.2, 1.75],
  [0.2, 1.75],
  [-0.65, 1.2],
  [-0.9, 0.3],
  [-1.5, -0.3],
  [-1.75, -1.2],
  [-2.35, -0.65],
  [-2.68, 0.6],
  [-2.3, 1.9],
  [-1.35, 2.72],
];
const EAR: readonly Vec[] = [
  [-0.75, 0.45],
  [-0.2, 0.5],
  [0, 0.05],
  [-0.3, -0.45],
  [-0.6, -0.75],
  [-0.85, -0.3],
];

export interface CrystalsBuild {
  readonly lie: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

function drawing(b: CrystalsBuild): {
  els: Element[];
  anchors: Record<string, Vec>;
} {
  const { back, speed, crystals, lag } = lieAt(b.lie);
  const canal = openCanal({
    around: AROUND_BACK,
    bed: BED,
    mm: SMALL,
    turned: -STANDS - back,
    lag,
    speeds: -1,
  });
  const turn = turner(-back);
  const head = (p: Vec): Vec => {
    const [x, y] = turn(p);
    return [(HEAD[0] + x) * MM, (HEAD[1] + y) * MM];
  };
  const loose = Array.from({ length: CRYSTALS }, (_, i): Vec => {
    const a = crystals + 12 * (2 * scatter(i, 9) - 1);
    // Along the side of the tube that is down.
    const down = -libm.sin((a + STANDS + back) * DEG);
    const across = 0.7 * down + 0.3 * (2 * scatter(i, 10) - 1);
    return canal.on(canal.at(a, across * (halfAt(a) - 0.1)));
  });
  const grains = (r: number) =>
    loose.map(([x, y]) => [x, y, r * SMALL] as const);
  const lain = ramp(back, 20, 80);
  const pillow = Array.from({ length: 28 }, (_, i): Vec => {
    const a = (i / 28) * 2 * Math.PI;
    const square = (v: number): number => Math.sign(v) * Math.sqrt(Math.abs(v));
    return [
      (HEAD[0] - 0.2 + 3.1 * square(libm.cos(a))) * MM,
      (HEAD[1] - 2.95 + 0.75 * square(libm.sin(a))) * MM,
    ];
  });
  // An arrow over the head, the way it goes.
  const going = ramp(speed, 0.02, 0.3);
  const way = b.lie < 3 ? 1 : -1;
  const over = (deg: number, r: number): Vec => {
    const [x, y] = spoke([0, 0], r, (90 + way * deg) * DEG);
    return [(HEAD[0] + x) * MM, (HEAD[1] + y) * MM];
  };
  const arc = Array.from({ length: 13 }, (_, i) =>
    over(-34 + 68 * (i / 12), 4.15),
  );
  const ring = Array.from({ length: 16 }, (_, i): Vec =>
    spoke([-0.55, 0], 1, (i / 16) * 2 * Math.PI),
  );
  const sized = (r: number): Vec[] =>
    ring.map(([x, y]) => head([-0.55 + (x + 0.55) * r, y * r]));
  return {
    els: [
      ...canal.els.bone,
      ...canal.els.tube,
      ...part("crystals", [
        dots(grains(0.13), HUES.edge, { key: "edge" }),
        dots(grains(0.09), HUES.crystal, { key: "face" }),
      ]),
      ...canal.els.jelly,
      ...part(
        "pillow",
        lain <= 0.01 ? [] : [soft([pillow], HUES.pillow)],
        lain,
      ),
      ...part("head", [
        soft([NECK.map(head)], darker(HUES.skin, 0.1), { key: "neck" }),
        group(
          {
            clip: [
              -1e3,
              (HEAD[1] + FRAME.below) * MM,
              (HEAD[0] + FRAME.right) * MM,
              1e3,
            ],
          },
          [
            soft(
              [
                SHIRT.map((p): Vec => {
                  const [x, y] = head(p);
                  return [x, y - lain * BED_BELOW * MM];
                }),
              ],
              HUES.shirt,
              { key: "shirt" },
            ),
          ],
        ),
        soft([FACE.map(head)], HUES.skin, { key: "face" }),
        soft([HAIR.map(head)], HUES.hair, { key: "hair" }),
        dots(
          [head([1.72, 0.55]), head([0.75, 0.55])].map(
            ([x, y]) => [x, y, 0.15 * MM] as const,
          ),
          HUES.eye,
          { key: "eyes" },
        ),
        strokes(
          [
            (
              [
                [0.95, -1.35],
                [1.35, -1.45],
                [1.75, -1.35],
              ] satisfies Vec[]
            ).map(head),
          ],
          darker(HUES.skin, 0.3),
          0.1 * MM,
          { key: "mouth" },
        ),
        soft([EAR.map(head)], darker(HUES.skin, 0.1), { key: "ear" }),
        // Where the canal opened up beside it is, behind the ear.
        soft([sized(0.6)], CANAL_HUES.bone, { key: "which" }),
        rings([sized(0.36)], CANAL_HUES.wall, 0.12 * MM, { key: "canal" }),
      ]),
      ...part(
        "turning",
        [
          strokes([arc], CANAL_HUES.turn, 0.16 * MM, { key: "arc" }),
          facets(
            [[over(42, 4.15), over(33, 4.53), over(33, 3.77)]],
            CANAL_HUES.turn,
            {
              key: "tip",
            },
          ),
        ],
        going,
      ),
      ...(b.scaleBar
        ? part("scaleBar", [
            strokes(
              [[-1, 0, 1].map((x): Vec => [x * SMALL, 0.3 * SMALL])],
              CANAL_HUES.ink,
              0.05,
            ),
            text("2 mm", {
              at: [0, -0.45 * SMALL],
              size: 0.22,
              fill: CANAL_HUES.ink,
              align: "center",
            }),
          ])
        : []),
    ],
    anchors: {
      bend: canal.bend,
      noseTip: head([2.5, -0.35]),
    },
  };
}

export const drawCrystals = (b: CrystalsBuild): Element[] => [
  group(
    { key: "crystalsView", trueColor: true, scaleWidth: true },
    lined(drawing(b).els, b.outline, ["bone", "head"], ["jelly"]),
  ),
];

/** The layout box: the same however far the head has lain back. */
export const CRYSTALS_BOUNDS: readonly [number, number, number, number] = [
  (HEAD[0] - 4.4) * MM,
  -R * MM,
  R * MM,
  R * MM,
];

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** A canal by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** Lying down and sitting up, counted from 0, sitting, to 6, at rest again (LIE_STEPS). */
  lie: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CrystalsBuild {
  if (p.lie < 0 || p.lie > LASTS.length) {
    throw new RenderError(
      `"lie" counts lying down and sitting up, from 0, sitting, to ${LASTS.length}, sitting again and at rest, not ${p.lie}`,
      "lie",
    );
  }
  return {
    lie: p.lie,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const crystalsBuild = (given: Record<string, unknown>): CrystalsBuild =>
  buildOf(props.parse(given));

export const LooseCrystals = component({
  describe:
    "Why a room can spin when someone lies down: the ear's posterior canal opened up, beside the head it is in, composed from measurements. The head lies back and sits up, and crystals loose in the canal fall, drag the fluid and bend the jelly.",
  props,
  presets: "asset",
  render: (p: Props) => drawCrystals(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      turning: `the head is still: give "lie" between 0 and 1, or 3 and 4`,
      pillow: `the head is up: give "lie": 1, 2 or 3`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => CRYSTALS_BOUNDS,
});
