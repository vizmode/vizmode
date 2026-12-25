/**
 * The steps of IVF, for someone who may be hoping hard or may have been
 * through it before (notebooks/assets.md, "The steps of IVF"). On the
 * left, in the body: the uterus from the front, its tubes and both
 * ovaries, named. On the right, in the lab: a dish of clear drops that
 * comes with the first egg, each egg in its own, and one of them up
 * close, as a microscope shows it. Under both, one line of days that
 * every step sits on, the body's above it and the lab's below, the day
 * drawn marked with what happens on it.
 *
 * "course" takes the steps in order: a usual month, one egg ripening
 * (0); injections each day for about 12 days, several ripening (1); the
 * eggs collected with a fine needle, each going down it and on to the
 * dish, 36 hours after a last injection, on day 0 (2); egg and sperm
 * together in a dish, and the next morning, day 1, which are fertilized
 * (3); the embryos growing, two to four cells on day 2, six to
 * eight on day 3, a ball on day 4 and a hollow one on day 5 (4); one put
 * into the womb through a thin, soft tube (5); and the wait, about two
 * weeks, for a test, the others that grew well frozen for later (6).
 *
 * Not every egg is fertilized and not every embryo keeps growing, and
 * the dish shows it without a word of chance: eight eggs, six
 * fertilized, three reaching day 5, an example inside what sources give.
 * No one in it is drawn, so no couple is assumed, and no result of the
 * test is drawn.
 */

import { lined } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  hoops,
  ramp,
  rings,
  soft,
  strokes,
} from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 6;

export const HUE = {
  // The womb's and the ovary's, as MenstrualCycle draws them.
  wall: "#f0b2d1",
  canal: "#e79bbf",
  lining: "#e58f96",
  cavity: "#8a4256",
  tube: "#f5c194",
  ovary: "#cab8f0",
  follicle: "#f4e3ee",
  granulosa: "#c58fb0",
  egg: "#f6d58a",
  eggEdge: "#b07a1e",
  nucleus: "#9a7440",
  zona: "#eadbb4",
  cavityFluid: "#fdf6e2",
  sperm: "#6f86b8",
  needle: "#8a96a0",
  catheter: "#b9c3cb",
  glass: "#dbe6ee",
  rim: "#9fb3c2",
  // A drop of clear fluid: paler than the glass, its edge and a glint.
  drop: "#eef5fa",
  dropEdge: "#a9bfce",
  glint: "#ffffff",
  field: "#f7f1e4",
  lens: "#98a2aa",
  frozen: "#d3e6f4",
  frozenEdge: "#7fa6c9",
  plug: "#7fa6c9",
  stick: "#e9ecef",
  stickEdge: "#9aa3ab",
  window: "#fbfcfd",
  body: "#d98cb3",
  testFill: "#f7dce9",
  lab: "#7fa6c9",
} as const;

// ----- The days ------------------------------------------------------------------------------------------

/** Days are counted from the eggs' collection, day 0, as a clinic counts the embryo's. */
export const COLLECTED = 0;
/** Injections each day for 10 to 14 days, usually 12 (GSTT). */
export const INJECTION_DAYS = 12;
/** The last injection, the trigger, late at night 36 hours before the eggs are collected (GSTT). */
export const TRIGGER = COLLECTED - 36 / 24;
export const INJECTIONS_FROM = TRIGGER - INJECTION_DAYS;
/** Fertilization is looked for the next morning (GSTT). */
export const FERTILIZED = 1;
/** Back in the womb on day 5; some clinics put embryos back on day 2 or 3 (GSTT; HFEA). */
export const TRANSFER = 5;
/** The test: 16 days after the eggs are collected (GSTT), or about 16 after the transfer (NHS). */
export const TEST: readonly [number, number] = [16, TRANSFER + 16];

/** The line of days, and where a day is on it. */
export const LINE = { t0: -15, t1: 22, x0: -7.0, x1: 7.0 } as const;
export const xOfDay = (t: number): number =>
  lerp(LINE.x0, LINE.x1, (t - LINE.t0) / (LINE.t1 - LINE.t0));

/** The day each count stands at; between, the day runs on with the step. */
const KNOTS: readonly (readonly [number, number])[] = [
  [0, LINE.t0],
  [0.1, LINE.t0],
  [0.3, INJECTIONS_FROM],
  [1, TRIGGER - 0.5],
  [1.25, TRIGGER],
  [1.4, COLLECTED],
  [2.5, COLLECTED],
  [3, FERTILIZED],
  [4, TRANSFER],
  [5.4, TRANSFER],
  [5.7, TRANSFER + 1],
  [6, TEST[0]],
];
export const dayOf = (c: number): number => {
  const i = Math.max(
    0,
    KNOTS.findLastIndex(([k]) => k <= c),
  );
  const [k0, t0] = KNOTS[i]!;
  const next = KNOTS[i + 1];
  if (next === undefined) {
    return t0;
  }
  const [k1, t1] = next;
  return lerp(t0, t1, clamp((c - k0) / (k1 - k0)));
};

/** From when each count's words are said: as its change to the drawing begins. */
export const WORDS_FROM = [0, 0.1, 1.1, 2.45, 3.05, 4.4, 5.4] as const;

// ----- The body ------------------------------------------------------------------------------------------

/** Millimeters to the drawing's units, for the uterus, the ovaries and the follicles. */
export const MM = 0.035;
export const UX = -4.25;
/** The uterus's half widths from its top down to the cervix, 76 mm long and 45 broad. */
export const HALF: readonly Vec[] = [
  [0.02, 2.05],
  [0.42, 2.01],
  [0.68, 1.88],
  [0.79, 1.6],
  [0.76, 1.2],
  [0.62, 0.7],
  [0.44, 0.2],
  [0.3, -0.15],
  [0.31, -0.42],
  [0.25, -0.62],
];
/** The space inside, narrowing to the cervix's canal. */
export const CAVITY: readonly Vec[] = [
  [0.02, 1.64],
  [0.36, 1.6],
  [0.43, 1.5],
  [0.22, 0.95],
  [0.07, 0.35],
  [0.035, -0.05],
  [0.03, -0.66],
];
export const both = (half: readonly Vec[]): Vec[] => [
  ...half.map(([w, y]): Vec => [UX + w, y]),
  ...half.toReversed().map(([w, y]): Vec => [UX - w, y]),
];
/** The vagina, below the cervix, which the needle and the tube go by. */
const VAGINA = { y0: -1.4, y1: -0.55, w: 0.2 } as const;

/** Where the embryo rests in the womb once put back, drawn far larger than it is. */
export const WOMB_SPOT: Vec = [UX, 1.2];

const TUBE_L: readonly Vec[] = [
  [UX - 0.72, 1.84],
  [UX - 1.15, 2.14],
  [UX - 1.75, 2.24],
  [UX - 2.35, 2.04],
  [UX - 2.7, 1.68],
];
const TUBE_R: readonly Vec[] = TUBE_L.map(([x, y]): Vec => [2 * UX - x, y]);

export const OVARIES: readonly Vec[] = [
  [UX - 2.05, 0.95],
  [UX + 2.2, 0.95],
];
/** An ovary's own size, about 30 by 15 mm, before it is stretched by follicles. */
const OVARY_HALF: Vec = [0.55, 0.3];

/**
 * The follicles that grow with the injections: which ovary, where in it,
 * and how wide each gets, in mm. Most are 18 to 20 mm when the last
 * injection is given (GSTT); their places and the smaller ones are
 * judged. One holds no egg, as not every follicle does (GSTT): eggs come
 * from 80 to 95% of follicles in a lab working well (Vienna consensus).
 */
export const FOLLICLES: readonly {
  readonly ovary: 0 | 1;
  readonly at: Vec;
  readonly mm: number;
  readonly egg: number;
}[] = [
  { ovary: 0, at: [-0.36, 0.2], mm: 20, egg: 0 },
  { ovary: 0, at: [0.36, 0.22], mm: 18, egg: 1 },
  { ovary: 0, at: [0.0, -0.42], mm: 19, egg: 2 },
  { ovary: 0, at: [0.66, -0.34], mm: 15, egg: 3 },
  { ovary: 0, at: [-0.72, -0.3], mm: 14, egg: 4 },
  { ovary: 1, at: [-0.33, 0.18], mm: 19, egg: 5 },
  { ovary: 1, at: [0.35, 0.2], mm: 18, egg: 6 },
  { ovary: 1, at: [-0.15, -0.44], mm: 17, egg: 7 },
  { ovary: 1, at: [0.5, -0.38], mm: 14, egg: -1 },
];
export const EGGS = 8;
/** A follicle's size at the start of a month, in mm. */
const RESTING_MM = 5;
/** In a usual month one follicle ripens, 22 to 30 mm the day before its egg goes (Usala and others, 2024). */
const USUAL_MM = 22;

/** The follicle that ripens in the usual month, in the right ovary, where its label is. */
export const USUAL = 6;
/** The usual month, drawn at "course" 0, gives way to the injections' month. */
const usualIn = (c: number): number => 1 - ramp(c, 0.05, 0.3);
/** How far the follicles have grown with the injections, from the day. */
const grownBy = (t: number): number =>
  clamp((t - INJECTIONS_FROM) / (TRIGGER - INJECTIONS_FROM));

/**
 * When the needle is in each ovary. It goes to each follicle in turn
 * (GSTT), and stays while the follicle's egg goes down it and out of
 * the body, then moves to the next.
 */
export const NEEDLE_IN: readonly (readonly [number, number])[] = [
  [1.48, 1.9],
  [1.92, 2.3],
];
const SLOT = 0.07;
const GATHER = 0.012;
/** How long an egg takes down the needle, along the way to the dish, and into its drop. */
export const DOWN = 0.045;
export const ACROSS = 0.12;
const INTO = 0.04;
const orderIn = (k: number): number =>
  FOLLICLES.slice(0, k).filter((g) => g.ovary === FOLLICLES[k]!.ovary).length;
/** When the needle's tip reaches a follicle, and when its egg leaves it. */
const reaches = (k: number): number =>
  NEEDLE_IN[FOLLICLES[k]!.ovary]![0] + 0.04 + SLOT * orderIn(k);
export const eggLeaves = (k: number): number => reaches(k) + GATHER;

const follicleOf = (egg: number): number =>
  FOLLICLES.findIndex((f) => f.egg === egg);

/** A follicle's middle and radius at "course" `c`. */
export function follicleAt(k: number, c: number): [Vec, number] {
  const f = FOLLICLES[k]!;
  const o = OVARIES[f.ovary]!;
  const t = dayOf(c);
  const usual = k === USUAL ? usualIn(c) : 0;
  const mm =
    lerp(RESTING_MM, f.mm, grownBy(t)) * (1 - usual) + USUAL_MM * usual;
  const emptied = ramp(c, eggLeaves(k) - 0.005, eggLeaves(k) + 0.06);
  const now = mm * (1 - 0.65 * emptied);
  const r = (now / 2) * MM;
  // Small ones sit nearer the middle, as the ovary is smaller round them.
  const spread = lerp(0.55, 1, clamp((now - RESTING_MM) / 8));
  const at: Vec = [o[0] + f.at[0] * spread, o[1] + f.at[1] * spread];
  // In the usual month the ripe one's sisters are pushed aside by it.
  if (f.ovary === FOLLICLES[USUAL]!.ovary && k !== USUAL && usualIn(c) > 0) {
    const [big, rb] = follicleAt(USUAL, c);
    const [dx, dy] = [at[0] - big[0], at[1] - big[1]];
    const d = Math.hypot(dx, dy);
    const room = rb + r + 0.03;
    if (d < room) {
      return [[big[0] + (dx / d) * room, big[1] + (dy / d) * room], r];
    }
  }
  return [at, r];
}

/** The ovary's edge: its own, pushed out by the follicles in it. */
export function ovaryEdge(which: 0 | 1, c: number): Vec[] {
  const o = OVARIES[which]!;
  const [a, b] = OVARY_HALF;
  const inIt = FOLLICLES.flatMap((f, k) =>
    f.ovary === which ? [follicleAt(k, c)] : [],
  );
  return Array.from({ length: 72 }, (_, i): Vec => {
    const t = (i / 72) * TAU;
    const [co, si] = [libm.cos(t), libm.sin(t)];
    const own = (a * b) / Math.hypot(b * co, a * si);
    const pushed = Math.max(
      0,
      ...inIt.map(([at, r]) => {
        const [dx, dy] = [at[0] - o[0], at[1] - o[1]];
        const along = dx * co + dy * si;
        const under =
          (r + 0.05) * (r + 0.05) - (dx * dx + dy * dy - along * along);
        return under <= 0 ? 0 : along + Math.sqrt(under);
      }),
    );
    const d = Math.max(own, pushed);
    return [o[0] + d * co, o[1] + d * si];
  });
}

/** How thick the lining is drawn: it thickens as the follicles grow, judged. */
const liningAt = (c: number): number => lerp(0.08, 0.13, ramp(c, 0.3, 1));

const body = (c: number): Element[] => {
  const th = liningAt(c);
  const lining = CAVITY.map(([w, y]): Vec => {
    const k = ramp(y, -0.15, 0.35);
    return [w + th * k * 1.1, y + (y > 1.2 ? th : 0)];
  });
  return [
    group({ key: "body" }, [
      group({ key: "vagina" }, [
        facets(
          [
            [
              [UX - VAGINA.w, VAGINA.y0],
              [UX + VAGINA.w, VAGINA.y0],
              [UX + VAGINA.w * 0.8, VAGINA.y1],
              [UX - VAGINA.w * 0.8, VAGINA.y1],
            ],
          ],
          HUE.canal,
          { key: "fill" },
        ),
      ]),
      group({ key: "tubes" }, [
        strokes([TUBE_L, TUBE_R], HUE.tube, 0.1, { key: "fill" }),
        dots(
          [TUBE_L.at(-1)!, TUBE_R.at(-1)!].map(
            ([x, y]) => [x, y, 0.1] as const,
          ),
          HUE.tube,
          { key: "ends" },
        ),
      ]),
      group({ key: "uterus" }, [soft([both(HALF)], HUE.wall, { key: "wall" })]),
      group({ key: "lining" }, [
        soft([both(lining)], HUE.lining, { key: "fill" }),
      ]),
      group({ key: "cavity" }, [
        soft([both(CAVITY)], HUE.cavity, { key: "fill" }),
      ]),
      group({ key: "ovaries" }, [
        soft([ovaryEdge(0, c), ovaryEdge(1, c)], HUE.ovary, { key: "wall" }),
      ]),
      group({ key: "follicles" }, [
        dots(
          FOLLICLES.map((_, k) => {
            const [[x, y], r] = follicleAt(k, c);
            return [x, y, r] as const;
          }),
          HUE.granulosa,
          { key: "walls" },
        ),
        dots(
          FOLLICLES.flatMap((f, k) => {
            const [[x, y], r] = follicleAt(k, c);
            const emptied = ramp(c, eggLeaves(k) - 0.005, eggLeaves(k) + 0.06);
            const fluid = (r - Math.max(0.025, 0.12 * r)) * (1 - emptied);
            return fluid > 0.01 ? [[x, y, fluid] as const] : [];
          }),
          HUE.follicle,
          { key: "fluid" },
        ),
      ]),
    ]),
  ];
};

// ----- The needle, the tube and the ways between -------------------------------------------------------

/** Where the needle goes through the vagina's wall, on the side of the ovary it goes to. */
export const NEEDLE_BASE: readonly Vec[] = [
  [UX - 0.14, -1.05],
  [UX + 0.14, -1.05],
];
/** Out of the body: below the vagina. */
const OUTSIDE = -1.5;
/** Where each needle ends outside the body, on from its ovary through the vagina's wall. */
export const NEEDLE_END: readonly Vec[] = NEEDLE_BASE.map((b, i): Vec => {
  const o = OVARIES[i]!;
  const k = (b[1] - OUTSIDE) / (o[1] - b[1]);
  return [b[0] - (o[0] - b[0]) * k, OUTSIDE];
});

export const DISH: Vec = [1.9, 0.75];
export const DISH_R = 1.15;
/** Where the way from the body comes to the dish's rim. */
const RIM_AT = (215 * Math.PI) / 180;
export const RIM: Vec = [
  DISH[0] + DISH_R * libm.cos(RIM_AT),
  DISH[1] + DISH_R * libm.sin(RIM_AT),
];

const lerpV = (a: Vec, b: Vec, u: number): Vec => [
  lerp(a[0], b[0], u),
  lerp(a[1], b[1], u),
];
const cubic = (a: Vec, b: Vec, c: Vec, d: Vec, n = 16): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const [t, u] = [i / n, 1 - i / n];
    const [wa, wb, wc, wd] = [
      u * u * u,
      3 * u * u * t,
      3 * u * t * t,
      t * t * t,
    ];
    return [
      wa * a[0] + wb * b[0] + wc * c[0] + wd * d[0],
      wa * a[1] + wb * b[1] + wc * c[1] + wd * d[1],
    ];
  });

/**
 * The way each egg goes from where its needle ends to the dish: one path
 * carrying straight on from the needle, then round to the rim.
 */
const MID: Vec = [-1.6, -1.55];
const MID_DIR: Vec = [0.958, 0.287];
export const WAYS: readonly (readonly Vec[])[] = NEEDLE_END.map((e, i) => {
  const o = OVARIES[i]!;
  const d = Math.hypot(e[0] - o[0], e[1] - o[1]);
  const dir: Vec = [(e[0] - o[0]) / d, (e[1] - o[1]) / d];
  const inward: Vec = [
    (DISH[0] - RIM[0]) / DISH_R,
    (DISH[1] - RIM[1]) / DISH_R,
  ];
  const [reach, lead] = i === 0 ? [0.3, 0.9] : [0.25, 1.2];
  const on: Vec = [e[0] + dir[0] * 0.15, e[1] + dir[1] * 0.15];
  return [
    e,
    ...cubic(
      on,
      [on[0] + dir[0] * reach, on[1] + dir[1] * reach],
      [MID[0] - MID_DIR[0] * lead, MID[1] - MID_DIR[1] * lead],
      MID,
    ),
    ...cubic(
      MID,
      [MID[0] + MID_DIR[0] * 0.9, MID[1] + MID_DIR[1] * 0.9],
      [RIM[0] - inward[0] * 0.7, RIM[1] - inward[1] * 0.7],
      RIM,
    ).slice(1),
  ];
});
/** The way the embryo comes back. */
export const BACK: readonly Vec[] = [
  [0.72, 0.12],
  [0.0, -0.72],
  [-1.4, -1.3],
  [-2.9, -1.55],
  [UX + 0.32, -1.42],
];

/** A point the share `u` of the way along a broken line. */
export function along(l: readonly Vec[], u: number): Vec {
  const legs = l
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - l[i]![0], p[1] - l[i]![1]));
  let left = clamp(u) * legs.reduce((s, x) => s + x, 0);
  for (const [i, leg] of legs.entries()) {
    if (left <= leg || i === legs.length - 1) {
      const k = leg === 0 ? 0 : Math.min(1, left / leg);
      return [lerp(l[i]![0], l[i + 1]![0], k), lerp(l[i]![1], l[i + 1]![1], k)];
    }
    left -= leg;
  }
  return l.at(-1)!;
}

const arrowHead = (end: Vec, before: Vec, size: number): Vec[] => {
  const a = libm.atan2(end[1] - before[1], end[0] - before[0]);
  const [co, si] = [libm.cos(a), libm.sin(a)];
  return [
    [end[0], end[1]],
    [
      end[0] - size * co + 0.55 * size * si,
      end[1] - size * si - 0.55 * size * co,
    ],
    [
      end[0] - size * co - 0.55 * size * si,
      end[1] - size * si + 0.55 * size * co,
    ],
  ];
};

/** Each way is drawn from when its needle goes in until its last egg is at the dish. */
const wayIn = (i: number, c: number): number => {
  const last = Math.max(
    ...FOLLICLES.flatMap((f, k) =>
      f.ovary === i && f.egg >= 0 ? [eggLeaves(k) + DOWN + ACROSS] : [],
    ),
  );
  const [a] = NEEDLE_IN[i]!;
  return ramp(c, a, a + 0.04) * (1 - ramp(c, last, last + 0.04));
};
const backIn = (c: number): number =>
  ramp(c, 4.4, 4.55) * (1 - ramp(c, 5.2, 5.4));

/**
 * The needle at "course" `c`: from its tip, at the follicle it is in,
 * through the vagina's wall to its end outside the body. It goes in to
 * the first follicle, moves to each in turn once its egg is out, and
 * comes out after the last.
 */
export function needleAt(
  c: number,
): { base: Vec; tip: Vec; end: Vec; out: number } | undefined {
  for (const [i, [a, b]] of NEEDLE_IN.entries()) {
    if (c > a && c < b) {
      const ks = FOLLICLES.flatMap((f, k) => (f.ovary === i ? [k] : []));
      const base = NEEDLE_BASE[i]!;
      const move = SLOT - GATHER - DOWN;
      const j = Math.max(
        0,
        ks.findLastIndex((k) => c >= reaches(k) - move),
      );
      const here = follicleAt(ks[j]!, c)[0];
      const going =
        j === 0
          ? lerpV(base, here, ramp(c, a, reaches(ks[0]!)))
          : lerpV(
              follicleAt(ks[j - 1]!, c)[0],
              here,
              ramp(c, reaches(ks[j]!) - move, reaches(ks[j]!)),
            );
      const out = 1 - ramp(c, b - 0.04, b);
      return {
        base,
        tip: lerpV(base, going, out),
        end: NEEDLE_END[i]!,
        out: Math.min(ramp(c, a, a + 0.04), out),
      };
    }
  }
  return undefined;
}

export const CATHETER = { x: UX, y0: -1.38, y1: 1.0 } as const;
const catheterTip = (c: number): number =>
  ramp(c, 4.6, 4.8) * (1 - ramp(c, 5.2, 5.35));

/** A straight line through evenly spaced points, so a label finds it anywhere along it. */
const straight = (a: Vec, b: Vec, n = 24): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => [
    lerp(a[0], b[0], i / n),
    lerp(a[1], b[1], i / n),
  ]);

const ways = (c: number): Element[] => {
  const n = needleAt(c);
  const tip = catheterTip(c);
  const ins = WAYS.map((_, i) => wayIn(i, c));
  const most = Math.max(...ins);
  return [
    ...shown("collecting", most, () => [
      ...WAYS.flatMap((w, i) =>
        ins[i]! > 0.01
          ? [
              strokes([w], AXIS, 0.03, {
                key: `line${i}`,
                dash: [0.12, 0.1],
                opacity: ins[i]! / most,
              }),
              facets([arrowHead(w.at(-1)!, w.at(-3)!, 0.18)], AXIS, {
                key: `head${i}`,
                opacity: ins[i]! / most,
              }),
            ]
          : [],
      ),
      word("needleSaid", "a fine needle", [-5.55, -1.28], 0.24, "right"),
    ]),
    ...(n === undefined
      ? []
      : [
          group({ key: "needle" }, [
            strokes([straight(n.tip, n.end)], HUE.needle, 0.03, {
              key: "line",
            }),
          ]),
        ]),
    ...shown("returning", backIn(c), () => [
      strokes([BACK], AXIS, 0.03, { key: "line", dash: [0.12, 0.1] }),
      facets([arrowHead(BACK.at(-1)!, BACK.at(-2)!, 0.18)], AXIS, {
        key: "head",
      }),
      word("tubeSaid", "a thin, soft tube", [-0.15, -1.45], 0.24),
    ]),
    ...(tip <= 0.01
      ? []
      : [
          group({ key: "catheter" }, [
            strokes(
              [
                straight(
                  [CATHETER.x, CATHETER.y0],
                  [CATHETER.x, lerp(CATHETER.y0, CATHETER.y1, tip)],
                ),
              ],
              HUE.catheter,
              0.04,
              { key: "line" },
            ),
          ]),
        ]),
  ];
};

// ----- The embryo ---------------------------------------------------------------------------------------

type Cell = readonly [number, number, number, number];

const rotate = ([x, y]: Vec, a: number): Vec => [
  x * libm.cos(a) - y * libm.sin(a),
  x * libm.sin(a) + y * libm.cos(a),
];

/**
 * Each halving's cells, in a zona of inner radius 1: their middles,
 * radius and layer, 0 behind and 1 in front. The cells of each come two
 * from each of the last's, so one becomes two in place.
 */
const L0: readonly Cell[] = [[0, 0, 0.88, 1]];
const L1: readonly Cell[] = [
  [-0.46, 0.04, 0.5, 1],
  [0.46, -0.04, 0.5, 1],
];
const L2: readonly Cell[] = [
  [-0.4, 0.4, 0.41, 1],
  [-0.4, -0.4, 0.41, 1],
  [0.4, 0.4, 0.41, 1],
  [0.4, -0.4, 0.41, 1],
];
const L3: readonly Cell[] = L2.flatMap(([x, y]): Cell[] => {
  const back = rotate([x, y], Math.PI / 4);
  return [
    [back[0] * 0.95, back[1] * 0.95, 0.36, 0],
    [x * 0.93, y * 0.93, 0.36, 1],
  ];
});
const L4: readonly Cell[] = L3.flatMap(([x, y, , layer]): Cell[] => {
  const d = Math.hypot(x, y);
  const [tx, ty] = [-y / d, x / d];
  return [
    [(x + 0.17 * tx) * 0.95, (y + 0.17 * ty) * 0.95, 0.27, layer],
    [(x - 0.17 * tx) * 0.95, (y - 0.17 * ty) * 0.95, 0.27, layer],
  ];
});
export const LEVELS = [L0, L1, L2, L3, L4] as const;
/**
 * When each halving happens, in days after the eggs are collected: 2 to
 * 4 cells by day 2, 6 to 8 by day 3 (GSTT). Each day's cells are there by
 * its morning, when the lab looks, and the next change comes later in
 * the day, so the day the lens names is the day the line marks.
 */
export const HALVINGS: readonly (readonly [number, number])[] = [
  [1.45, 1.7],
  [1.72, 1.97],
  [2.6, 2.97],
  [3.35, 3.62],
];
/** A morula, compacted, about day 4; a blastocyst from day 5 (ASRM's glossary; GSTT). */
export const COMPACTS: readonly [number, number] = [3.65, 3.97];
export const HOLLOWS: readonly [number, number] = [4.5, 4.97];

/** The cells drawn at day `t`: how many halvings are done, and the cells mid-halving. */
export function cellsAt(t: number): Cell[] {
  const done = HALVINGS.filter(([, b]) => t >= b).length;
  const going = HALVINGS[done];
  if (going === undefined || t <= going[0]) {
    return [...LEVELS[done]!];
  }
  const u = ramp(t, going[0], going[1]);
  const from = LEVELS[done]!;
  return LEVELS[done + 1]!.map(([x, y, r, layer], j): Cell => {
    const [px, py, pr] = from[Math.floor(j / 2)]!;
    return [lerp(px, x, u), lerp(py, y, u), lerp(pr * 0.9, r, u), layer];
  });
}

/** How many cells the embryo has at day `t`, once a halving is half done. */
export const cellCount = (t: number): number =>
  1 << HALVINGS.filter(([a, b]) => t >= (a + b) / 2).length;

/** The day the line marks, whole: the day reached. */
export const dayReached = (t: number): number =>
  Math.floor(Math.max(0, t) + 1e-9);

/** What the lens says of the day reached. */
export function stageSaid(t: number): string {
  return [
    "day 0: an egg, and sperm",
    "day 1: fertilized",
    "day 2: four cells",
    "day 3: eight cells",
    "day 4: a ball of cells",
    "day 5: a hollow ball, a blastocyst",
  ][Math.min(5, dayReached(t))]!;
}

/**
 * The inner cells of the blastocyst, in a zona of inner radius 1: a
 * cluster on one side of the hollow, against its wall, packed with none
 * over another. A test holds them apart.
 */
const deg = (
  d: number,
  at: number,
  r: number,
): readonly [number, number, number] => [
  at * libm.cos((d * Math.PI) / 180),
  at * libm.sin((d * Math.PI) / 180),
  r,
];
export const INNER: readonly (readonly [number, number, number])[] = [
  deg(95, 0.745, 0.15),
  deg(120, 0.745, 0.15),
  deg(145, 0.745, 0.15),
  deg(170, 0.745, 0.15),
  deg(110, 0.45, 0.14),
  deg(150, 0.45, 0.14),
];

/** The embryo of day `t` at `at`, its zona's inner radius `s`. */
function embryo(t: number, at: Vec, s: number, close: boolean): Element[] {
  const [ax, ay] = at;
  const p = (
    x: number,
    y: number,
    r: number,
  ): readonly [number, number, number] => [ax + x * s, ay + y * s, r * s];
  const hollow = ramp(t, HOLLOWS[0], HOLLOWS[1]);
  const compact = ramp(t, COMPACTS[0], COMPACTS[1]);
  const cells = cellsAt(t).map(([x, y, r, layer]): Cell => [
    x * (1 - 0.1 * compact),
    y * (1 - 0.1 * compact),
    r * (1 + 0.15 * compact),
    layer,
  ]);
  const edge = Math.max(0.006, (close ? 0.022 : 0.12) * s);
  const zonaIn = 1 + 0.1 * hollow;
  const ball = lerp(0.9, 1.06, hollow);
  const behind = cells.filter((x) => x[3] === 0);
  const front = cells.filter((x) => x[3] === 1);
  const pronuclei =
    ramp(t, 0.6, 0.95) *
    (1 - ramp(t, HALVINGS[0]![0] - 0.05, HALVINGS[0]![0] + 0.05));
  const polar = 1 - ramp(t, 2.4, 2.8);
  const ring = Array.from({ length: 22 }, (_, i) => (i / 22) * TAU);
  const icm = INNER.map(([x, y, r]) => p(x, y, r));
  return [
    group({ key: "zona" }, [
      rings(
        [circle(ax, ay, ((zonaIn + 1.17) / 2) * s)],
        HUE.zona,
        (1.17 - zonaIn) * s,
        {
          key: "fill",
        },
      ),
    ]),
    ...shown("polarBodies", polar, () => [
      dots(
        [p(0.22, 0.9, 0.065), ...(t > 0.3 ? [p(-0.08, 0.93, 0.055)] : [])],
        HUE.egg,
        {
          key: "fill",
        },
      ),
    ]),
    ...shown("cells", 1 - hollow, () => [
      ...(compact > 0.01
        ? [dots([p(0, 0, 0.9)], HUE.egg, { key: "ball", opacity: compact })]
        : []),
      dots(
        behind.map(([x, y, r]) => p(x, y, r)),
        HUE.egg,
        { key: "behind" },
      ),
      hoops(
        behind.map(([x, y, r]) => p(x, y, r)),
        HUE.eggEdge,
        edge,
        {
          key: "behindLines",
          opacity: 0.6 * (1 - 0.75 * compact),
        },
      ),
      dots(
        front.map(([x, y, r]) => p(x, y, r)),
        HUE.egg,
        { key: "front" },
      ),
      hoops(
        front.map(([x, y, r]) => p(x, y, r)),
        HUE.eggEdge,
        edge,
        {
          key: "frontLines",
          opacity: 1 - 0.7 * compact,
        },
      ),
      ...(close && t > HALVINGS[0]![0] && pronuclei < 0.5
        ? [
            dots(
              front.map(([x, y, r]) => p(x, y, Math.max(0.05, r * 0.24))),
              HUE.nucleus,
              { key: "nuclei", opacity: 0.8 * (1 - compact) },
            ),
          ]
        : []),
      ...(pronuclei > 0.01
        ? [
            dots([p(-0.19, 0.04, 0.16), p(0.19, -0.04, 0.16)], HUE.nucleus, {
              key: "pronuclei",
              opacity: pronuclei,
            }),
          ]
        : []),
      rings([circle(ax, ay, 0.9 * s)], HUE.eggEdge, edge, {
        key: "ballLine",
        opacity: compact,
      }),
    ]),
    ...shown("blastocyst", hollow, () => [
      dots([p(0, 0, ball)], HUE.egg, { key: "outerLayer" }),
      dots([p(0.06, -0.04, ball - 0.14)], HUE.cavityFluid, { key: "hollow" }),
      dots(icm, HUE.egg, { key: "innerCells" }),
      hoops(
        icm.map(([x, y, r]) => [x, y, r - edge * 0.4] as const),
        HUE.eggEdge,
        edge * 0.8,
        { key: "innerLines", opacity: 0.7 },
      ),
      rings([circle(ax, ay, ball * s)], HUE.eggEdge, edge, { key: "edge" }),
      strokes(
        ring.map((a) => [
          [
            ax + (ball - 0.15) * s * libm.cos(a),
            ay + (ball - 0.15) * s * libm.sin(a),
          ],
          [ax + ball * s * libm.cos(a), ay + ball * s * libm.sin(a)],
        ]),
        HUE.eggEdge,
        edge * 0.8,
        { key: "outerLines" },
      ),
    ]),
  ];
}

const circle = (x: number, y: number, r: number, n = 40): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + r * libm.cos((i / n) * TAU),
    y + r * libm.sin((i / n) * TAU),
  ]);

// ----- The lab ------------------------------------------------------------------------------------------

const DROP_R = 0.19;
/** Each egg's drop in the dish. */
export const DROPS: readonly Vec[] = [
  [2.56, 1.05],
  [1.68, 1.05],
  [2.12, 1.05],
  [1.24, 1.05],
  [2.56, 0.45],
  [2.12, 0.45],
  [1.68, 0.45],
  [1.24, 0.45],
];
/** The eggs' zona, drawn in their drops, far larger than an egg's tenth of a millimeter. */
const SMALL = 0.12;

/**
 * Which eggs are fertilized and how far each embryo grows: eight eggs,
 * six fertilized and three reaching day 5, inside what a lab working
 * well reaches, three in four eggs fertilized and 40 to 60% of those a
 * blastocyst by day 5 (Vienna consensus). The day each stops is judged.
 */
export const FATES: readonly {
  readonly fertilized: boolean;
  readonly stops: number;
}[] = [
  { fertilized: true, stops: Infinity },
  { fertilized: true, stops: 1.71 },
  { fertilized: true, stops: Infinity },
  { fertilized: false, stops: 0.4 },
  { fertilized: true, stops: 3.0 },
  { fertilized: true, stops: Infinity },
  { fertilized: false, stops: 0.4 },
  { fertilized: true, stops: 4.0 },
];
/** The one put back, and those frozen for later. */
export const PUT_BACK = 0;
export const FROZEN = [2, 5] as const;

/** The dish is drawn from when the first egg comes to it. */
export const dishIn = (c: number): number => ramp(c, 1.58, 1.68);

const arc = (x: number, y: number, r: number, a0: number, a1: number): Vec[] =>
  Array.from({ length: 9 }, (_, i): Vec => {
    const a = lerp(a0, a1, i / 8);
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });

export const LENS: Vec = [5.3, 0.75];
export const LENS_R = 1.7;
export const lensIn = (c: number): number =>
  ramp(c, 2.4, 2.55) * (1 - ramp(c, 4.45, 4.6));

/** A straw, thin and long, that the embryos are frozen in. */
export const STRAW: Vec = [1.9, -0.95];
export const STRAW_HALF: Vec = [1.05, 0.075];
const strawIn = (c: number): number => ramp(c, 5.35, 5.45);
export const frozenSpot = (i: number): Vec => [
  STRAW[0] + (i === FROZEN[0] ? -0.3 : 0.1),
  STRAW[1],
];
/** How small an embryo is drawn in the straw, to fit inside it. */
const IN_STRAW = 0.45;

/** How far along its way the embryo put back is, from the drop to the womb. */
const backBy = (c: number): number => ramp(c, 4.5, 5.0);
const BACK_WAY: readonly Vec[] = [
  DROPS[PUT_BACK]!,
  ...BACK,
  [CATHETER.x, CATHETER.y0 + 0.2],
  WOMB_SPOT,
];

/** Where an egg is at "course" `c`, and the day it has grown to. */
export function eggAt(
  i: number,
  c: number,
): { at: Vec; t: number; dim: number } | undefined {
  const k = follicleOf(i);
  const leaves = eggLeaves(k);
  const ovary = FOLLICLES[k]!.ovary;
  const t = Math.max(0, dayOf(c));
  const fate = FATES[i]!;
  const grown = fate.fertilized ? Math.min(t, fate.stops) : Math.min(t, 0.3);
  const dim = ramp(t, fate.stops, fate.stops + 0.4);
  if (c < leaves) {
    const [at, r] = follicleAt(k, c);
    const seen = ramp((2 * r) / MM, 9, 12);
    if (seen <= 0) {
      return undefined;
    }
    const a = -2.2;
    const spot: Vec = [
      at[0] + 0.55 * r * libm.cos(a),
      at[1] + 0.55 * r * libm.sin(a),
    ];
    // As the needle's tip comes, the egg is drawn to it with the fluid.
    return {
      at: lerpV(spot, at, ramp(c, reaches(k), leaves)),
      t: -1,
      dim: 0,
    };
  }
  // Down the needle, out of the body, along the way and into its drop.
  if (c < leaves + DOWN) {
    const n = needleAt(c)!;
    return {
      at: lerpV(n.tip, n.end, ramp(c, leaves, leaves + DOWN)),
      t: -1,
      dim: 0,
    };
  }
  if (c < leaves + DOWN + ACROSS) {
    const u = ramp(c, leaves + DOWN, leaves + DOWN + ACROSS);
    return { at: along(WAYS[ovary]!, u), t: -1, dim: 0 };
  }
  if (c < leaves + DOWN + ACROSS + INTO) {
    const u = ramp(c, leaves + DOWN + ACROSS, leaves + DOWN + ACROSS + INTO);
    return { at: lerpV(RIM, DROPS[i]!, u), t: -1, dim: 0 };
  }
  if (i === PUT_BACK && backBy(c) > 0) {
    return { at: along(BACK_WAY, backBy(c)), t: grown, dim: 0 };
  }
  const frozen = FROZEN.includes(i as 2 | 5) ? ramp(c, 5.45, 5.7) : 0;
  if (frozen > 0) {
    const [a, b] = [DROPS[i]!, frozenSpot(i)];
    return {
      at: [lerp(a[0], b[0], frozen), lerp(a[1], b[1], frozen)],
      t: grown,
      dim: 0,
    };
  }
  return { at: DROPS[i]!, t: grown, dim };
}

const eggs = (c: number): Element[] => [
  group(
    { key: "eggs" },
    Array.from({ length: EGGS }, (_, i) => {
      const e = eggAt(i, c);
      if (e === undefined) {
        return [];
      }
      return [
        group(
          {
            key: `egg${i}`,
            ...(e.dim > 0 ? { opacity: 1 - 0.6 * e.dim } : {}),
          },
          e.t < 0
            ? [
                dots([[e.at[0], e.at[1], 0.05]], HUE.egg, { key: "fill" }),
                hoops([[e.at[0], e.at[1], 0.05]], HUE.eggEdge, 0.012, {
                  key: "edge",
                }),
              ]
            : embryo(
                e.t,
                e.at,
                SMALL *
                  (i === PUT_BACK && backBy(c) > 0.85 ? 0.8 : 1) *
                  (FROZEN.includes(i as 2 | 5)
                    ? lerp(1, IN_STRAW, ramp(c, 5.45, 5.7))
                    : 1),
                false,
              ),
        ),
      ];
    }).flat(),
  ),
];

const SPERM: readonly number[] = [0.3, 1.2, 2.0, 2.9, 3.8, 4.7, 5.6];

const lab = (c: number): Element[] => {
  const t = Math.max(0, dayOf(c));
  const [lx, ly] = LENS;
  const d0 = DROPS[0]!;
  // The lines from the drop to the lens, tangent to both.
  const a = libm.atan2(ly - d0[1], lx - d0[0]);
  const dist = Math.hypot(lx - d0[0], ly - d0[1]);
  const spread = libm.asin((LENS_R - DROP_R) / dist);
  const side = (k: 1 | -1): Vec[] => {
    const n = a + k * (Math.PI / 2 + spread);
    return [
      [d0[0] + DROP_R * libm.cos(n), d0[1] + DROP_R * libm.sin(n)],
      [lx + LENS_R * libm.cos(n), ly + LENS_R * libm.sin(n)],
    ];
  };
  return [
    ...shown("dish", dishIn(c), () => [
      dots([[DISH[0], DISH[1], DISH_R]], HUE.glass, { key: "glass" }),
      hoops([[DISH[0], DISH[1], DISH_R]], HUE.rim, 0.05, { key: "rim" }),
      dots(
        DROPS.map(([x, y]) => [x, y, DROP_R] as const),
        HUE.drop,
        { key: "drops" },
      ),
      hoops(
        DROPS.map(([x, y]) => [x, y, DROP_R] as const),
        HUE.dropEdge,
        0.012,
        { key: "dropLines" },
      ),
      strokes(
        DROPS.map(([x, y]) => arc(x, y, DROP_R * 0.68, 2.0, 2.9)),
        HUE.glint,
        0.022,
        { key: "glints" },
      ),
      word(
        "dishSaid",
        "a dish: one example, and each differs",
        [DISH[0], 2.08],
        0.24,
      ),
    ]),
    ...shown("lens", lensIn(c), () => [
      lines([side(1), side(-1)], 0.02, { key: "zoom", stroke: HUE.lens }),
      dots([[lx, ly, LENS_R]], HUE.field, { key: "field" }),
      group({ key: "embryo" }, embryo(t, LENS, 1, true)),
      ...shown("sperm", 1 - ramp(t, 1.05, 1.3), () => {
        // One goes in, and is gone inside the egg; the rest stay outside
        // until the next morning's look.
        const swim = SPERM.filter((_, i) => i !== 0 || t < 0.45);
        const heads = swim.map((s): Vec => {
          const r =
            lerp(1.4, 1.22, ramp(t, 0, 0.3)) -
            (s === SPERM[0] ? 0.4 * ramp(t, 0.25, 0.45) : 0);
          return [lx + r * libm.cos(s), ly + r * libm.sin(s)];
        });
        return [
          strokes(
            heads.map(([x, y], i) => {
              const s = swim[i]!;
              const [ox, oy] = [libm.cos(s), libm.sin(s)];
              const wag = 0.05 * libm.sin(6 * t + i);
              return [
                [x + 0.07 * ox, y + 0.07 * oy],
                [x + 0.15 * ox - wag * oy, y + 0.15 * oy + wag * ox],
                [x + 0.27 * ox + wag * oy, y + 0.27 * oy - wag * ox],
              ];
            }),
            HUE.sperm,
            0.018,
            { key: "tails" },
          ),
          dots(
            heads.map(([x, y]) => [x, y, 0.05] as const),
            HUE.sperm,
            { key: "heads" },
          ),
        ];
      }),
      hoops([[lx, ly, LENS_R]], HUE.lens, 0.04, { key: "rim" }),
      word("stageSaid", stageSaid(t), [lx, ly - LENS_R - 0.32], 0.24),
    ]),
    ...shown("frozen", strawIn(c), () => [
      facets(
        [
          [
            [STRAW[0] - STRAW_HALF[0], STRAW[1] - STRAW_HALF[1]],
            [STRAW[0] + STRAW_HALF[0], STRAW[1] - STRAW_HALF[1]],
            [STRAW[0] + STRAW_HALF[0], STRAW[1] + STRAW_HALF[1]],
            [STRAW[0] - STRAW_HALF[0], STRAW[1] + STRAW_HALF[1]],
          ],
        ],
        HUE.frozen,
        { key: "straw" },
      ),
      facets(
        [
          [
            [STRAW[0] + STRAW_HALF[0] - 0.28, STRAW[1] - STRAW_HALF[1]],
            [STRAW[0] + STRAW_HALF[0], STRAW[1] - STRAW_HALF[1]],
            [STRAW[0] + STRAW_HALF[0], STRAW[1] + STRAW_HALF[1]],
            [STRAW[0] + STRAW_HALF[0] - 0.28, STRAW[1] + STRAW_HALF[1]],
          ],
        ],
        HUE.plug,
        { key: "plug" },
      ),
      word(
        "frozenSaid",
        "frozen in a straw, for later",
        [STRAW[0], STRAW[1] - 0.4],
        0.24,
      ),
    ]),
  ];
};

// ----- The test ------------------------------------------------------------------------------------------

export const STICK: Vec = [-2.05, -0.72];
const testIn = (c: number): number => ramp(c, 5.7, 5.95);

const test = (c: number): Element[] =>
  shown("test", testIn(c), () => [
    facets(
      [
        [
          [STICK[0] - 0.62, STICK[1] - 0.1],
          [STICK[0] + 0.62, STICK[1] - 0.1],
          [STICK[0] + 0.62, STICK[1] + 0.1],
          [STICK[0] - 0.62, STICK[1] + 0.1],
        ],
      ],
      HUE.stick,
      { key: "fill" },
    ),
    facets(
      [
        [
          [STICK[0] - 0.05, STICK[1] - 0.055],
          [STICK[0] + 0.3, STICK[1] - 0.055],
          [STICK[0] + 0.3, STICK[1] + 0.055],
          [STICK[0] - 0.05, STICK[1] + 0.055],
        ],
      ],
      HUE.window,
      { key: "window" },
    ),
    lines(
      [
        [
          [STICK[0] - 0.62, STICK[1] - 0.1],
          [STICK[0] + 0.62, STICK[1] - 0.1],
          [STICK[0] + 0.62, STICK[1] + 0.1],
          [STICK[0] - 0.62, STICK[1] + 0.1],
          [STICK[0] - 0.62, STICK[1] - 0.1],
        ],
      ],
      0.02,
      { key: "edge", stroke: HUE.stickEdge },
    ),
    word("testSaid", "a pregnancy test", [STICK[0], STICK[1] - 0.42], 0.24),
  ]);

// ----- The line of days ---------------------------------------------------------------------------------

export const AXIS_Y = -2.33;
const BODY_Y = -2.12;
const LAB_Y = -2.54;
const BAR = 0.08;
/** The size of every word on the line, as of the drawing's other words. */
const WORD = 0.24;
const NUMBER_Y = LAB_Y - 0.33;
const SPAN_Y = LAB_Y - 0.7;

const bar = (
  key: string,
  t0: number,
  t1: number,
  y: number,
  hue: string,
  lit: number,
): Element =>
  facets(
    [
      [
        [xOfDay(t0), y - BAR],
        [xOfDay(t1), y - BAR],
        [xOfDay(t1), y + BAR],
        [xOfDay(t0), y + BAR],
      ],
    ],
    hue,
    { key, opacity: lerp(0.4, 1, lit) },
  );

/**
 * What happens on the day the line marks, said beside the mark. The day
 * is the day reached, as the lens says it.
 */
export function todaySaid(c: number): string {
  const t = dayOf(c);
  if (t < TRIGGER - 1e-9) {
    return "injections each day";
  }
  if (t < COLLECTED - 1e-9) {
    return "a last injection";
  }
  const d = dayReached(t);
  if (c < 2.45) {
    return "day 0: eggs collected";
  }
  if (d === 0) {
    return "day 0: egg and sperm";
  }
  if (d === 1) {
    return "day 1: fertilized";
  }
  if (d < TRANSFER) {
    return `day ${d}: growing`;
  }
  if (c < WORDS_FROM[5]) {
    return "day 5: blastocysts";
  }
  if (c < WORDS_FROM[6]) {
    return "day 5: one put into the womb";
  }
  if (t < TEST[0] - 1e-9) {
    return "the wait";
  }
  return `day ${TEST[0]}: the test`;
}

/** The test's span, its own look from the start: pale, striped and edged. */
const testSpan = (lit: number): Element[] => {
  const [x0, x1] = [xOfDay(TEST[0]), xOfDay(TEST[1])];
  const [y0, y1] = [BODY_Y - BAR, BODY_Y + BAR];
  const step = 0.11;
  const n = Math.floor((x1 - x0) / step);
  return [
    facets(
      [
        [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ],
      ],
      HUE.testFill,
      { key: "testDays", opacity: lerp(0.4, 1, lit) },
    ),
    strokes(
      Array.from({ length: n }, (_, i): Vec[] => {
        const x = x0 + step * (i + 0.5);
        return [
          [x - 0.05, y0 + 0.01],
          [x + 0.05, y1 - 0.01],
        ];
      }),
      HUE.body,
      0.022,
      { key: "testStripes", opacity: lerp(0.55, 1, lit) },
    ),
    lines(
      [
        [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
          [x0, y0],
        ],
      ],
      0.018,
      { key: "testLine", stroke: HUE.body },
    ),
  ];
};

const timeline = (c: number): Element[] => {
  const t = dayOf(c);
  const x = xOfDay(t);
  const injecting = ramp(c, 0.2, 0.4) * (1 - ramp(c, 1.3, 1.45));
  const inLab = ramp(c, 1.35, 1.5) * (1 - ramp(c, 4.4, 4.7));
  const waiting = ramp(c, 5.2, 5.5);
  const right = t < 8;
  return [
    group({ key: "timeline" }, [
      lines(
        [
          [
            [LINE.x0, AXIS_Y],
            [LINE.x1, AXIS_Y],
          ],
          ...Array.from({ length: LINE.t1 - LINE.t0 + 1 }, (_, i): Vec[] => {
            const d = LINE.t0 + i;
            const tall = d === COLLECTED || d === TRANSFER ? 0.07 : 0.035;
            return [
              [xOfDay(d), AXIS_Y - tall],
              [xOfDay(d), AXIS_Y + tall],
            ];
          }),
        ],
        0.015,
        { key: "axis" },
      ),
      bar("injections", INJECTIONS_FROM, TRIGGER, BODY_Y, HUE.body, injecting),
      dots([[xOfDay(TRIGGER), BODY_Y, 0.07]], HUE.body, {
        key: "trigger",
        opacity: lerp(0.4, 1, ramp(c, 1.1, 1.25) * (1 - ramp(c, 1.4, 1.5))),
      }),
      bar("days", COLLECTED, TRANSFER, LAB_Y, HUE.lab, inLab),
      lines(
        [COLLECTED, TRANSFER].map((d): Vec[] => [
          [xOfDay(d), BODY_Y],
          [xOfDay(d), LAB_Y],
        ]),
        0.02,
        { key: "between", stroke: AXIS },
      ),
      bar("wait", TRANSFER, TEST[0], BODY_Y, HUE.body, 0.4 * waiting),
      ...testSpan(waiting),
      ...[
        ...Array.from({ length: TRANSFER - COLLECTED + 1 }, (_, d) => d),
        ...Array.from({ length: TEST[1] - TEST[0] + 1 }, (_, d) => TEST[0] + d),
      ].map((d) => word(`day${d}`, `${d}`, [xOfDay(d), NUMBER_Y], WORD)),
      word(
        "injectionsSaid",
        "injections, about 12 days",
        [xOfDay((INJECTIONS_FROM + TRIGGER) / 2), SPAN_Y],
        WORD,
      ),
      word(
        "labDaysSaid",
        "days in the lab",
        [xOfDay((COLLECTED + TRANSFER) / 2), SPAN_Y],
        WORD,
      ),
      word(
        "waitSaid",
        "about 2 weeks",
        [xOfDay((TRANSFER + TEST[0]) / 2), SPAN_Y],
        WORD,
      ),
      word(
        "testDaysSaid",
        "the test",
        [xOfDay((TEST[0] + TEST[1]) / 2), SPAN_Y],
        WORD,
      ),
    ]),
    ...shown("today", ramp(c, 0.1, 0.3), () => [
      lines(
        [
          [
            [x, BODY_Y + 0.15],
            [x, LAB_Y - 0.08],
          ],
        ],
        0.025,
        { key: "line" },
      ),
      facets([arrowHead([x, BODY_Y + 0.13], [x, BODY_Y + 0.4], 0.14)], AXIS, {
        key: "head",
      }),
      word(
        "todaySaid",
        todaySaid(c),
        [x + (right ? 0.14 : -0.14), BODY_Y + 0.32],
        WORD,
        right ? "left" : "right",
      ),
    ]),
  ];
};

// ----- Words --------------------------------------------------------------------------------------------

export const SAID: readonly (readonly [string, string, string])[] = [
  [
    "A usual month",
    "In a usual month, one follicle in an ovary ripens one egg.",
    "IVF brings eggs and sperm together outside the body, then puts an embryo back.",
  ],
  [
    "1. Several eggs ripen",
    "Injections each day for about 12 days, 10 to 14, help the ovaries ripen",
    "several eggs in place of the usual one. Scans watch the follicles grow.",
  ],
  [
    "2. The eggs are collected",
    "36 hours after a last injection, a fine needle, guided by ultrasound, draws",
    "the fluid from each follicle, with sedation, in about 20 minutes.",
  ],
  [
    "3. Egg and sperm in a dish",
    "In the lab sperm are put with each egg, or one sperm into each (ICSI).",
    "The next morning shows which are fertilized. Not every egg is.",
  ],
  [
    "4. The embryos grow",
    "Cell by cell: 2 to 4 cells on day 2, 6 to 8 on day 3, a ball on day 4,",
    "and on day 5 a hollow ball, a blastocyst. Some stop growing on the way.",
  ],
  [
    "5. One is put into the womb",
    "Often on day 5, some on day 2 or 3, through a thin, soft tube",
    "guided by an ultrasound scan, usually with no anesthetic.",
  ],
  [
    "6. The wait, and a test",
    "About two weeks on comes a pregnancy test, on the day the clinic gives.",
    "Not every embryo becomes a baby, and many need more than one try.",
  ],
];

const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  return [
    word("title", title, [-7.3, 3.95], 0.36, "left"),
    word("said", one, [-7.3, 3.52], 0.28, "left"),
    word("saidToo", two, [-7.3, 3.17], 0.28, "left"),
    word("bodySaid", "in the body", [UX, 2.78], 0.24),
    lines(
      [
        [
          [UX - 0.7, 2.63],
          [UX + 0.7, 2.63],
        ],
      ],
      0.05,
      { key: "bodyMark", stroke: HUE.body },
    ),
    word("labSaid", "in the lab", [3.6, 2.78], 0.24),
    lines(
      [
        [
          [3.0, 2.63],
          [4.2, 2.63],
        ],
      ],
      0.05,
      { key: "labMark", stroke: HUE.lab },
    ),
    ...inTheBody(c),
  ];
};

/** What is in the body, named for someone new to it: the womb, an ovary, a follicle and its egg. */
const FOLLICLE_SAID: Vec = [-1.1, 1.72];
const inTheBody = (c: number): Element[] => {
  const [[fx, fy], fr] = follicleAt(USUAL, c);
  const a = (40 * Math.PI) / 180;
  return [
    word("wombSaid", "the womb", [UX, 2.3], 0.24),
    word("ovarySaid", "an ovary", [-1.1, 0.95], 0.24, "left"),
    ...shown("follicleNamed", 1 - ramp(c, 1.38, 1.48), () => [
      word(
        "follicleSaid",
        "a follicle with its egg",
        FOLLICLE_SAID,
        0.24,
        "left",
      ),
      lines(
        [
          [
            [FOLLICLE_SAID[0] - 0.06, FOLLICLE_SAID[1] - 0.06],
            [fx + (fr + 0.03) * libm.cos(a), fy + (fr + 0.03) * libm.sin(a)],
          ],
        ],
        0.015,
        { key: "follicleLead" },
      ),
    ]),
  ];
};

// ----- The whole ----------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  ...body(c),
  ...lab(c),
  ...ways(c),
  ...eggs(c),
  ...test(c),
  ...timeline(c),
  ...written(c),
];

export interface IvfBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["body", "dish"];
const INKED = ["wall", "glass", "field", "straw"];
export const drawIvf = (b: IvfBuild): Element[] => [
  group(
    { key: "ivf", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const IVF_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.45, 7.5, 4.25,
];

/**
 * Where the ovaries' label ends: on the left ovary's edge, a little in,
 * at a place found clear of its follicles at every count. A test holds it
 * there.
 */
export function ovaryClear(c: number): Vec {
  const o = OVARIES[0]!;
  const [x, y] = ovaryEdge(0, c)[17]!;
  const d = Math.hypot(x - o[0], y - o[1]);
  return [x - (0.06 * (x - o[0])) / d, y - (0.06 * (y - o[1])) / d];
}

/** Where a label for each part ends. */
export function ivfAnchors(b: IvfBuild): Record<string, Vec> {
  const c = b.course;
  const t = dayOf(c);
  const n = needleAt(c);
  const put = c < 2.4 ? eggAt(PUT_BACK, c) : eggAt(3, c);
  const tt = Math.max(0, t);
  const hollow = ramp(tt, HOLLOWS[0], HOLLOWS[1]);
  const compact = ramp(tt, COMPACTS[0], COMPACTS[1]);
  // On a cell in front, or on the outer layer once it is hollow.
  const [fx, fy] = cellsAt(tt)
    .filter((x) => x[3] === 1)
    .at(-1)!;
  const onEmbryo: Vec =
    hollow > 0.5
      ? [LENS[0] + 0.98 * libm.cos(-1), LENS[1] + 0.98 * libm.sin(-1)]
      : [
          LENS[0] + fx * (1 - 0.1 * compact),
          LENS[1] + fy * (1 - 0.1 * compact),
        ];
  return {
    uterus: [UX + 0.55, 1.0],
    lining: [UX + 0.15, 1.68],
    cavity: [UX - 0.18, 1.3],
    vagina: [UX + 0.1, -0.75],
    tubes: TUBE_L[2]!,
    ovaries: ovaryClear(c),
    follicles: follicleAt(USUAL, c)[0],
    ...(put !== undefined ? { eggs: put.at } : {}),
    ...(dishIn(c) >= 0.5
      ? { dish: [DISH[0] - DISH_R * 0.7, DISH[1] - DISH_R * 0.7] as Vec }
      : {}),
    ...(lensIn(c) >= 0.5 ? { embryo: onEmbryo } : {}),
    ...(lensIn(c) >= 0.5 && t < 1
      ? {
          sperm: [
            LENS[0] + lerp(1.4, 1.22, ramp(t, 0, 0.3)) * libm.cos(SPERM[1]!),
            LENS[1] + lerp(1.4, 1.22, ramp(t, 0, 0.3)) * libm.sin(SPERM[1]!),
          ] as Vec,
        }
      : {}),
    ...(n !== undefined
      ? {
          needle: [(n.end[0] + n.tip[0]) / 2, (n.end[1] + n.tip[1]) / 2] as Vec,
        }
      : {}),
    ...(catheterTip(c) > 0.3 ? { catheter: [CATHETER.x, -1.0] as Vec } : {}),
    ...(strawIn(c) >= 0.5 ? { frozen: STRAW } : {}),
    ...(testIn(c) >= 0.5 ? { test: STICK } : {}),
    timeline: [xOfDay(-8), AXIS_Y],
    ...(c >= 0.2 ? { today: [xOfDay(t), BODY_Y + 0.22] as Vec } : {}),
  };
}

/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  needle: 'is drawn at "course" 2, as the eggs are collected (1.48 to 2.3)',
  collecting:
    'is drawn at "course" 2, the eggs on their way to the lab (1.48 to 2.4)',
  dish: 'is drawn from "course" 2, as the first egg comes to it (from 1.58)',
  lens: 'is drawn at "course" 3 and 4, one embryo up close (2.4 to 4.6)',
  embryo: 'is drawn at "course" 3 and 4, up close (2.4 to 4.6)',
  sperm:
    'is drawn at "course" 3, round the egg up close, to the next morning (2.4 to about 3.1)',
  returning: 'is drawn at "course" 5, the embryo on its way back (4.4 to 5.4)',
  catheter: 'is drawn at "course" 5, as the embryo is put back (4.6 to 5.35)',
  frozen: 'is drawn at "course" 6, the embryos frozen for later (from 5.35)',
  test: 'is drawn at "course" 6, the test (from 5.7)',
  today: 'is drawn from "course" 1, the day drawn (from 0.1)',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): IvfBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a usual month, to ${LAST}, the wait and the test, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Ivf = component({
  describe:
    "The steps of IVF on one line of days: eggs ripened and collected, joined with sperm in a dish, embryos grown to day 5, one put into the womb, and the wait for a test.",
  props,
  presets: "asset",
  render: (p: Props) => drawIvf(buildOf(p)),
  anchors: (p: Props) => ivfAnchors(buildOf(p)),
  bounds: () => IVF_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawIvf({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
