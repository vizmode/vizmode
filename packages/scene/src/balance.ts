/**
 * Balance: the level semicircular canal of a right ear, opened up and seen
 * from above, with the head it is in, as the head turns to the right and
 * stops (notebooks/anatomy.md, "how we keep our balance"). The canal turns
 * with the head, the fluid in it lags, and the jelly across the canal's
 * swelling bends. Turning steadily, the fluid comes along and the jelly
 * stands up again. When the head stops, the fluid runs on and the jelly
 * bends the other way.
 *
 * Composed from published measurements, in millimeters by `MM`, and from
 * no scan. How far the fluid lags and the jelly bends is not to scale,
 * since in life it is too little to see; the two are in proportion, by
 * the canal's width and the swelling's.
 */

import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  add,
  darker,
  dots,
  facets,
  ramp,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { CANALS } from "./ear.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured, in millimeters and seconds -------------------------------

/** Scene units to a millimeter. */
export const MM = 0.5;
/** The duct's width, and its swelling's (the ampulla), across. */
export const DUCT = 0.45;
export const SWELLING = 1.32;
/** How thick the jelly is, and how high the mound it stands on. */
export const JELLY = 0.4;
export const MOUND = 0.2;
/** How long the bent jelly takes to spring back most of the way, seconds. */
export const SPRING = 4;

// ----- The turn --------------------------------------------------------------------

/** What each count is. */
export const SPIN_STEPS: readonly string[] = [
  "the head still",
  "the head has begun to turn: the fluid lags, and the jelly bends",
  "still turning, and steadily: the fluid has caught up, and the jelly stands up again",
  "the head has stopped: the fluid runs on, and the jelly bends the other way",
  "still: the jelly stands up again",
];
/** How many seconds of the turn each count takes, and how fast it gets. */
const LASTS = [2, 14, 2, 14] as const;
export const FASTEST = 45;

/** One moment of the turn. */
export interface Moment {
  /** How far round the head has gone, in degrees to the right. */
  readonly turned: number;
  /** How fast it turns, of its fastest. */
  readonly speed: number;
  /** How far the fluid lags, and the jelly bends: 1 the most, below 0 ahead. */
  readonly lag: number;
}
/**
 * The head gets up to speed evenly, turns steadily, stops evenly and is
 * still: two whole turns in all. The fluid's lag grows as the head gains
 * speed and dies away by the jelly's spring, so its rate of change is the
 * head's gain in speed less the lag over SPRING.
 */
export function momentAt(spin: number): Moment {
  let turned = 0;
  let speed = 0;
  let lag = 0;
  for (const [k, lasts] of LASTS.entries()) {
    const t = clamp(spin - k) * lasts;
    const gain = k === 0 ? 1 / lasts : k === 2 ? -1 / lasts : 0;
    const left = libm.exp(-t / SPRING);
    turned += FASTEST * (speed * t + (gain * t * t) / 2);
    speed += gain * t;
    lag = lag * left + gain * SPRING * (1 - left);
  }
  return { turned, speed: clamp(speed), lag: lag / PEAK };
}
export const PEAK = (SPRING / LASTS[0]) * (1 - libm.exp(-LASTS[0] / SPRING));

// ----- Where things are ------------------------------------------------------------
// From the canal's middle, seen from above, the face up the page, before the
// head has turned: a place is an angle round the loop and a distance across.

/** How far from a canal's middle its tube runs: a loop of two thirds of a circle. */
export const aroundOf = (long: number): number => long / (240 * DEG);
export const AROUND = aroundOf(CANALS.lateral);
/** The middle of the swelling, at the front, and the loop's two ends. */
export const JELLY_AT = 118;
const LOOP_END = -122;
/** Half the width of what holds the fluid, at an angle from LOOP_END on. */
export function halfAt(deg: number): number {
  const a = ((((deg - LOOP_END) % 360) + 360) % 360) + LOOP_END;
  const swell =
    ramp(a, JELLY_AT - 22, JELLY_AT - 5) - ramp(a, JELLY_AT + 5, 142);
  const sac = ramp(a, JELLY_AT + 12, 168) - ramp(a, 204, 360 + LOOP_END);
  return (
    DUCT / 2 +
    Math.max(((SWELLING - DUCT) / 2) * swell, (1.05 - DUCT / 2) * sac)
  );
}
const STEP = 3;
const ROUND: readonly number[] = Array.from(
  { length: 360 / STEP },
  (_, i) => LOOP_END + i * STEP,
);
/**
 * How much fluid lies between the loop's end and each angle, the ducts
 * taken as round: what passes one place passes every other.
 */
const FILL: readonly number[] = (() => {
  let sum = 0;
  const out = [0];
  for (const a of ROUND) {
    const h = halfAt(a + STEP / 2);
    sum += (h * h * STEP) / ((DUCT / 2) * (DUCT / 2));
    out.push(sum);
  }
  return out;
})();
const WHOLE = FILL.at(-1)!;
/** The angle that much fluid comes to, its measure a degree of the duct's. */
function angleOf(fill: number): number {
  const f = ((fill % WHOLE) + WHOLE) % WHOLE;
  let i = 0;
  while (FILL[i + 1]! < f) {
    i += 1;
  }
  return LOOP_END + STEP * (i + (f - FILL[i]!) / (FILL[i + 1]! - FILL[i]!));
}
function fillOf(deg: number): number {
  const u = (deg - LOOP_END) / STEP;
  const i = Math.floor(u);
  return lerp(FILL[i]!, FILL[i + 1]!, u - i);
}
/** The most the fluid lags, drawn: in degrees round the duct. */
export const LAG = 40;
/**
 * How far the jelly's middle bends with that much fluid pushing it: the
 * fluid's own measure over the swelling's, and twice its mean, since it is
 * held at its edge and bulges as a drum does.
 */
export const BEND =
  2 * LAG * DEG * AROUND * ((DUCT / SWELLING) * (DUCT / SWELLING));

// ----- The drawing -----------------------------------------------------------------

export const HUES = {
  bone: "#e8dcc2",
  grain: "#cdbb97",
  wall: "#7b86c9",
  fluid: "#bfe1f2",
  fleck: "#3f86b8",
  drop: "#ff5d8f",
  jelly: "#f0a94b",
  mound: "#c9655a",
  hair: "#7a3f98",
  nerve: "#f2d35c",
  signal: "#8a5a00",
  skin: "#e9b79b",
  turn: PALETTE.blue!,
  ink: "#4a3f2c",
} as const;

export interface BalanceBuild {
  readonly spin: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

/** How far the piece of bone reaches from the canal's middle. */
export const R = 5.3;
/** Where the head is drawn, and how long it is from nose to back. */
const HEAD: Vec = [-9.4, 0.2];
const LONG = 5.6;

/** Any number, the same for the same one: where a fleck lies. */
export const scatter = (i: number, k: number): number => {
  const x = libm.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** A semicircular canal opened up, and how it stands. */
export interface OpenCanal {
  /** How far from its middle its tube runs, and the bone round it, in millimeters. */
  readonly around: number;
  readonly bed: number;
  /** Scene units to a millimeter. */
  readonly mm: number;
  /** How far it is turned on the page, in degrees to the right. */
  readonly turned: number;
  /** How far its fluid lags, and its jelly bends (Moment). */
  readonly lag: number;
  /** Which way speeds its nerve: 1 toward the vestibule, -1 away from it. */
  readonly speeds: 1 | -1;
}

/** Turning the page by some degrees to the right. */
export const turner = (deg: number): ((p: Vec) => Vec) => {
  const [co, si] = [libm.cos(-deg * DEG), libm.sin(-deg * DEG)];
  return ([x, y]) => [x * co - y * si, x * si + y * co];
};

/**
 * The canal in its piece of bone, its fluid, its jelly and its nerve, and
 * where a place in it is: an angle round it and a distance across, and
 * that place on the page.
 */
export function openCanal(c: OpenCanal): {
  readonly els: Readonly<Record<"bone" | "tube" | "drop" | "jelly", Element[]>>;
  readonly at: (deg: number, across: number) => Vec;
  readonly on: (p: Vec) => Vec;
  readonly bend: Vec;
} {
  const { around, bed: reach, mm, lag } = c;
  const turn = turner(c.turned);
  const on = (p: Vec): Vec => {
    const [x, y] = turn(p);
    return [x * mm, y * mm];
  };
  const at = (deg: number, across: number): Vec =>
    spoke([0, 0], around + across, deg * DEG);
  const all = (pts: readonly Vec[]): Vec[] => pts.map(on);

  const side = (s: number, more: number): Vec[] =>
    ROUND.map((a) => at(a, s * (halfAt(a) + more)));
  const tube = (more: number): Vec[][] => [
    all(side(1, more)),
    all(side(-1, more).toReversed()),
  ];

  // ----- The bone the canal runs in, a piece of it, so that its turning shows
  const bed = Array.from({ length: 28 }, (_, i): Vec => {
    const a = (i / 28) * 360;
    return spoke([0, 0], reach - 0.1 - 0.32 * scatter(i, 1), a * DEG);
  });
  const grains = Array.from({ length: 150 }, (_, i) => {
    const r = reach * 0.88 * Math.sqrt(lerp(0.08, 1, scatter(i, 2)));
    const a = 360 * scatter(i, 3) - 180;
    return { r, a, size: 0.05 + 0.06 * scatter(i, 4) };
  }).filter(({ r, a }) => Math.abs(r - around) > halfAt(a) + 0.3);

  // ----- The fluid: flecks in it, and one drop of it to follow
  // As far along, whatever the loop's size.
  const pushed = (-lag * LAG * AROUND) / around;
  const fleck = (from: number, across: number): Vec => {
    // Turning to the right is clockwise here; what lags goes the other way.
    const a = angleOf(fillOf(from) - pushed);
    return at(a, across * (halfAt(a) - 0.09));
  };
  const flecks = Array.from({ length: 96 }, (_, i) => ({
    a: LOOP_END + 360 * ((i + 0.6 * scatter(i, 5)) / 96),
    v: 1.7 * scatter(i, 6) - 0.85,
  }))
    .filter(({ a }) => Math.abs(a - JELLY_AT) > 12)
    .map(({ a, v }) => fleck(a, v));
  // A wide place has room for more.
  const pool = Array.from({ length: 46 }, (_, i) => ({
    a: lerp(146, 226, scatter(i, 7)),
    v: 1.8 * scatter(i, 8) - 0.9,
  })).map(({ a, v }) => fleck(a, v));
  const HOME = 8;
  const drop = fleck(HOME, 0);

  // ----- The jelly, from its mound on the outer wall across to the inner
  const bend = lag * BEND;
  const span = SWELLING / 2;
  /** A place in the jelly: v from the mound, 0, to the far wall, 1. */
  const inJelly = (v: number, along: number): Vec => {
    const across = lerp(span, -span, v);
    const bulge = 1 - (2 * v - 1) * (2 * v - 1);
    const off = along + bend * bulge;
    return at(JELLY_AT + off / ((around + across) * DEG), across);
  };
  const rows = Array.from({ length: 13 }, (_, i) => i / 12);
  const thick = (v: number): number =>
    (JELLY / 2) * (1 + 0.5 * (1 - smoothstep(clamp(v / 0.3))));
  const jelly = [
    ...rows.map((v) => inJelly(v, -thick(v))),
    ...rows.toReversed().map((v) => inJelly(v, thick(v))),
  ];
  const along = Array.from({ length: 13 }, (_, i) => lerp(-1, 1, i / 12));
  const moundTop = (u: number): number => MOUND * (1 - u * u);
  const mound = [
    ...along.map((u) => inJelly(moundTop(u) / SWELLING, u * 0.46)),
    ...along
      .toReversed()
      .map((u) =>
        at(JELLY_AT + (u * 0.5) / (around * DEG), span + 0.16 * (1 - u * u)),
      ),
  ];
  const hairs = [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].map((u) => {
    const foot = moundTop(u) / SWELLING;
    return [0, 0.5, 1].map((k) => inJelly(foot + 0.34 * k, u * 0.3));
  });

  // ----- The nerve from the mound, and the signals in it
  const root = at(JELLY_AT, span + 0.1);
  const NERVE: readonly Vec[] = [
    root,
    add(root, [-0.25, 0.5]),
    add(root, [-0.7, 0.62]),
    add(root, [-1.3, 0.46]),
  ];
  const curve = Array.from({ length: 25 }, (_, i): Vec => {
    const t = i / 24;
    const m = 1 - t;
    const w = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t];
    return [
      NERVE.reduce((s, p, k) => s + p[0] * w[k]!, 0),
      NERVE.reduce((s, p, k) => s + p[1] * w[k]!, 0),
    ];
  });
  const gap = 0.2 * libm.exp(-0.9 * lag * c.speeds);
  const signals = Array.from({ length: 30 }, (_, i) => 0.12 + i * gap)
    .filter((u) => u < 0.95)
    .map((u): readonly [number, number, number] => {
      const k = Math.min(23, Math.floor(u * 24));
      const p = curve[k]!;
      const q = curve[k + 1]!;
      const f = u * 24 - k;
      const [x, y] = on([lerp(p[0], q[0], f), lerp(p[1], q[1], f)]);
      return [x, y, 0.05 * mm];
    });

  const [dx, dy] = on(drop);
  return {
    els: {
      bone: [
        ...part("bone", [
          soft([all(bed)], HUES.bone, { key: "bed" }),
          dots(
            grains.map(({ r, a, size }) => {
              const [x, y] = on(spoke([0, 0], r, a * DEG));
              return [x, y, size * mm] as const;
            }),
            HUES.grain,
            { key: "grain" },
          ),
        ]),
      ],
      tube: [
        ...part("nerve", [
          facets([all(ribbon(curve, (u) => lerp(0.28, 0.22, u)))], HUES.nerve),
        ]),
        ...part("signals", [dots(signals, HUES.signal)]),
        ...part("canal", [
          soft(tube(0.1), HUES.wall, { key: "wall" }),
          soft(tube(0), HUES.fluid, { key: "inside" }),
        ]),
        ...part("fluid", [
          dots(
            [...flecks, ...pool].map((p) => {
              const [x, y] = on(p);
              return [x, y, 0.045 * mm] as const;
            }),
            HUES.fleck,
          ),
        ]),
      ],
      drop: [
        ...part("markedDrop", [
          strokes(
            [
              all([
                at(HOME, DUCT / 2 + 0.16),
                at(HOME, DUCT / 2 + 0.36),
                at(HOME, DUCT / 2 + 0.56),
              ]),
            ],
            HUES.drop,
            0.09 * mm,
            { key: "start" },
          ),
          dots([[dx, dy, 0.17 * mm]], HUES.drop, { key: "drop" }),
        ]),
      ],
      jelly: [
        ...part("jelly", [
          facets([all(jelly)], HUES.jelly, { key: "jelly", opacity: 0.92 }),
        ]),
        ...part("hairs", [strokes(hairs.map(all), HUES.hair, 0.05 * mm)]),
        ...part("hairCells", [facets([all(mound)], HUES.mound)]),
      ],
    },
    at,
    on,
    bend: on(inJelly(0.5, 0)),
  };
}

function drawing(b: BalanceBuild): {
  els: Element[];
  anchors: Record<string, Vec>;
} {
  const { turned, speed, lag } = momentAt(b.spin);
  const canal = openCanal({
    around: AROUND,
    bed: R,
    mm: MM,
    turned,
    lag,
    speeds: 1,
  });
  const turn = turner(turned);
  const head = (p: Vec): Vec => {
    const [x, y] = turn(p);
    return [(HEAD[0] + x) * MM, (HEAD[1] + y) * MM];
  };
  // ----- The head, from above
  const oval = Array.from({ length: 36 }, (_, i): Vec => {
    const a = (i / 36) * 2 * Math.PI;
    const y = libm.sin(a);
    return [LONG * (0.375 - 0.035 * y) * libm.cos(a), (LONG / 2) * y];
  });
  const nose: Vec[] = [
    [-0.42, LONG / 2 - 0.12],
    [-0.2, LONG / 2 + 0.36],
    [0, LONG / 2 + 0.46],
    [0.2, LONG / 2 + 0.36],
    [0.42, LONG / 2 - 0.12],
  ];
  const earOf = (s: number): Vec[] => [
    [s * 2.02, 0.4],
    [s * 2.42, 0.42],
    [s * 2.56, 0.05],
    [s * 2.36, -0.5],
    [s * 2.04, -0.42],
  ];
  const little = (s: number, r: number): Vec[] =>
    Array.from({ length: 16 }, (_, i) =>
      spoke([s * 1.2, 0.1], r, (i / 16) * 2 * Math.PI),
    );
  const going = ramp(speed, 0.02, 0.3);
  const arc = Array.from({ length: 17 }, (_, i): Vec => {
    const a = (128 - 76 * (i / 16)) * DEG;
    return add(HEAD, spoke([0, 0], 4.1, a));
  });
  const far = add(HEAD, spoke([0, 0], 4.1, 44 * DEG));
  const barb = (d: number): Vec => add(HEAD, spoke([0, 0], 4.1 + d, 53 * DEG));
  const flat = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]): Vec => [x * MM, y * MM]);

  const barAt: Vec = [-0.5, 0.15];
  return {
    els: [
      ...canal.els.bone,
      ...canal.els.tube,
      ...canal.els.drop,
      ...canal.els.jelly,
      ...part("head", [
        soft(
          [earOf(1).map(head), earOf(-1).map(head)],
          darker(HUES.skin, 0.1),
          {
            key: "ears",
          },
        ),
        soft([nose.map(head)], darker(HUES.skin, 0.1), { key: "nose" }),
        soft([oval.map(head)], HUES.skin, { key: "skull" }),
        // The right ear's canal, the one opened up beside it.
        soft([little(1, 0.62).map(head)], HUES.bone, { key: "which" }),
        rings(
          [little(1, 0.36).map(head), little(-1, 0.36).map(head)],
          HUES.wall,
          0.12 * MM,
          { key: "canals" },
        ),
      ]),
      ...part(
        "turning",
        [
          strokes([flat(arc)], HUES.turn, 0.16 * MM, { key: "arc" }),
          facets([flat([far, barb(0.38), barb(-0.38)])], HUES.turn, {
            key: "tip",
          }),
        ],
        going,
      ),
      ...(b.scaleBar
        ? part("scaleBar", [
            strokes(
              [flat([barAt, add(barAt, [0.5, 0]), add(barAt, [1, 0])])],
              HUES.ink,
              0.05,
            ),
            text("1 mm", {
              at: [0, -0.42 * MM],
              size: 0.22,
              fill: HUES.ink,
              align: "center",
            }),
          ])
        : []),
    ],
    anchors: {
      bend: canal.bend,
      duct: canal.on(canal.at(-60, 0)),
      noseTip: head([0, LONG / 2 + 0.46]),
    },
  };
}

export const drawBalance = (b: BalanceBuild): Element[] => [
  group(
    { key: "balance", trueColor: true, scaleWidth: true },
    lined(drawing(b).els, b.outline, ["bone", "head"], ["jelly"]),
  ),
];

/** The layout box: the same however far the head has turned. */
export const BALANCE_BOUNDS: readonly [number, number, number, number] = [
  (HEAD[0] - 3.6) * MM,
  -R * MM,
  R * MM,
  R * MM,
];

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** A canal by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The head's turn, counted from 0, still, to 4, still again (SPIN_STEPS). */
  spin: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): BalanceBuild {
  if (p.spin < 0 || p.spin > LASTS.length) {
    throw new RenderError(
      `"spin" counts a turn of the head, from 0, still, to ${LASTS.length}, still again, not ${p.spin}`,
      "spin",
    );
  }
  return {
    spin: p.spin,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const balanceBuild = (given: Record<string, unknown>): BalanceBuild =>
  buildOf(props.parse(given));

export const Balance = component({
  describe:
    "One semicircular canal of the inner ear opened up, with the head it is in seen from above, composed from measurements: the head turns and stops, the fluid lags and runs on, and the jelly across the canal bends.",
  props,
  presets: "asset",
  render: (p: Props) => drawBalance(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      turning: `the head is still: give "spin": 1 or 2`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => BALANCE_BOUNDS,
});
