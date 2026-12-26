/**
 * How the loop of Henle concentrates urine (notebooks/assets.md, "The loop
 * of Henle"): the whole of it in one picture, the gradient built up round
 * by round, the collecting duct that uses it, with ADH and without, and
 * the blood vessels that don't wash it away.
 *
 * Nothing is lost and nothing is typed in. In "rounds" every tube and the
 * tissue at every level hold so much water and so much dissolved in it, and
 * a round only moves some from one place to another (`worked`). In "duct"
 * each water dot is one of `WATER`. In "vessels" what the blood gains is
 * what the tissue gives (`bloodPast`). Every number shown is one of these.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, spoke } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import type { LinearGradient } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const LOOP_VIEWS = ["whole", "rounds", "duct", "vessels"] as const;
export type LoopView = (typeof LOOP_VIEWS)[number];
/** The last step of each view that goes by steps, which is where it is drawn unless told. */
export const LAST_OF: Readonly<Record<LoopView, number>> = {
  whole: 5,
  rounds: 0,
  duct: 3,
  vessels: 2,
};

export interface LoopBuild {
  readonly shows: LoopView;
  readonly step: number;
  readonly rounds: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -----------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  // The tubes, as in the figure "nephron".
  proximal: "#5aa5e8",
  thin: "#b9a2e6",
  thick: "#4a8a3f",
  distal: "#9fcf98",
  duct: "#b98f68",
  // Blood, on its way down and on its way back.
  down: "#c9545c",
  up: "#8d6a9c",
  water: "#2272b8",
  salt: "#8a3d12",
  urea: "#6b5a1c",
  bar: "#5d6470",
} as const;
const BEHIND = { container: false } as const;

/** How concentrated blood is, near enough, in mOsm/kg. */
export const BLOOD = 300;
/** At the bottom of the outer medulla, and at the tip of the inner one. */
export const OUTER = 600;
export const INNER = 1200;

/** The color of something by how concentrated it is: watery, as blood is, and on to the strongest. */
const SCALE = [
  [100, 0xd8, 0xec, 0xf6],
  [300, 0xfa, 0xee, 0xd8],
  [600, 0xf3, 0xc6, 0x8c],
  [1200, 0xe0, 0x8d, 0x50],
] as const;
export function tint(c: number): string {
  const at = clamp(c, SCALE[0][0], SCALE[3][0]);
  const i = Math.min(
    2,
    SCALE.findLastIndex(([k]) => k <= at),
  );
  const [a, b] = [SCALE[i]!, SCALE[i + 1]!];
  const t = (at - a[0]) / (b[0] - a[0]);
  return `#${[1, 2, 3]
    .map((k) =>
      Math.round(lerp(a[k]!, b[k]!, t))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** A number as it is read: "1,200". */
export const said = (n: number): string => {
  const s = String(Math.round(n));
  return s.length > 3 ? `${s.slice(0, -3)},${s.slice(-3)}` : s;
};

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of small print, one under another. */
const small = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [at[0], at[1] - i * size * 1.42], size, align, fill),
  );
/** Words on the tissue, which is pale in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "center",
  size = 0.24,
): Element[] => small(key, says, at, align, size, INK);
const mix2 = (p: Vec, q: Vec, t: number): Vec => [
  lerp(p[0], q[0], t),
  lerp(p[1], q[1], t),
];
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);

// ----- What the pictures share --------------------------------------------------------------------------------------

/** An arrow, of one line and its head. */
const arrow = (
  key: string,
  from: Vec,
  to: Vec,
  stroke: string,
  width = 0.06,
): Element => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const d = Math.hypot(dx, dy);
  const head = 0.1 + width;
  const [u, v] = [(dx / d) * head, (dy / d) * head];
  return lines(
    [
      [from, to],
      [
        [to[0] - u - v * 0.75, to[1] - v + u * 0.75],
        to,
        [to[0] - u + v * 0.75, to[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};

/** From one height down to another, the color of how concentrated it is there. */
const byDepth = (
  top: number,
  foot: number,
  at: (y: number) => number,
): LinearGradient =>
  linear(
    [0, top],
    [0, foot],
    Array.from({ length: 13 }, (_, i): [number, string] => [
      i / 12,
      tint(at(lerp(top, foot, i / 12))),
    ]),
  );

/** A block shaded from its top to its bottom. */
const shaded = (
  key: string,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  at: (y: number) => number,
): Element =>
  path(P.polyline(box(x0, y0, x1, y1), true), {
    fill: byDepth(y1, y0, at),
    stroke: null,
    key,
    ...BEHIND,
  });

/** Squares, which are what is dissolved, as dots are water. */
const squares = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element =>
  facets(
    at.map(([x, y]) => box(x - r, y - r, x + r, y + r)),
    fill,
    { key, ...BEHIND },
  );
const drops = (key: string, at: readonly Vec[], r: number): Element =>
  dots(
    at.map(([x, y]): [number, number, number] => [x, y, r]),
    HUE.water,
    { key },
  );

// ----- The whole of it ------------------------------------------------------------------------------------------------

/** How deep each part of the kidney goes, from its outside in. */
export const DEEP = {
  top: 2.72,
  cortex: 1.62,
  outer: -0.28,
  tip: -2.5,
} as const;
/** How concentrated the tissue is at a depth, in "whole", "duct" and "vessels". */
export function tissueAt(y: number): number {
  if (y >= DEEP.cortex) {
    return BLOOD;
  }
  return y >= DEEP.outer
    ? lerp(BLOOD, OUTER, (DEEP.cortex - y) / (DEEP.cortex - DEEP.outer))
    : lerp(OUTER, INNER, clamp((DEEP.outer - y) / (DEEP.outer - DEEP.tip)));
}
const FIELD = { x0: -5.75, x1: 7.45 } as const;
const LIMB = { down: -3.1, up: -1.2, bend: -2.02 } as const;
const DUCT_X = 2.35;
const VESSEL = { down: 4.85, up: 5.75, bend: -1.85 } as const;
/** Down round and up again, from one limb to the other, by two round corners. The middle point is halfway. */
const bend = (x0: number, x1: number, y: number, deep: number): Vec[] => {
  const corner = (cx: number, from: number): Vec[] =>
    Array.from({ length: 9 }, (_, i) =>
      spoke([cx, y], deep, TAU * (from + i / 32)),
    );
  return [
    ...corner(x0 + deep, 0.5),
    [(x0 + x1) / 2, y - deep],
    ...corner(x1 - deep, 0.75),
  ];
};
const HALF = 9;
/** A tube along a way: its wall in one color, and what is in it by how concentrated that is. */
const tube = (
  key: string,
  pts: readonly Vec[],
  wall: string,
  wide: number,
  bore: number,
  inside: (y: number) => number,
): Element[] => {
  const ys = pts.map(([, y]) => y);
  return part(key, [
    lines([pts], wide, { key: "wall", stroke: wall, cap: "butt" }),
    lines([pts], bore, {
      key: "bore",
      stroke: byDepth(Math.max(...ys), Math.min(...ys), inside),
      cap: "butt",
    }),
  ]);
};

const WHOLE_SAID = [
  "The puzzle: urine can be four times as concentrated as blood, and no cell pumps water.",
  "The thick limb, going up, pumps salt out into the tissue. Its wall lets no water follow.",
  "So the tissue is saltier than the fluid coming down, and draws water out of that limb.",
  "Because the two run opposite ways, small steps add up: the deeper, the more concentrated.",
  "The duct goes back down through it all. Where ADH has opened its wall, water leaves.",
  "Blood, in a loop of its own, takes that water away, and leaves most of the salt behind.",
] as const;

/** The heights at which water leaves the descending limb, and salt the thick one. */
const WATER_OUT = [1.1, 0.35, -0.75, -1.45] as const;
const SALT_OUT = [1.2, 0.62, 0.04] as const;
/** How concentrated the outer medulla is drawn when salt has only begun to be pumped into it: as after a round. */
export const SALTED = 367;
const DUCT_OUT = [1.79, 0.9, -0.05, -1.0, -1.75] as const;

function whole(b: LoopBuild): Element[] {
  const { step } = b;
  const salt = eased(step, 0.15, 0.9);
  const water = eased(step, 1.15, 1.9);
  const built = eased(step, 2.1, 2.9);
  const duct = eased(step, 3.15, 3.9);
  const blood = eased(step, 4.15, 4.9);
  const pale = tint(BLOOD);
  const mid: Vec[] = bend(LIMB.down, LIMB.up, LIMB.bend, 0.3);
  // Over the top, from the thick limb to the duct.
  const arch: Vec[] = bend(LIMB.up, DUCT_X, 0, 0.36).map(([x, y]) => [
    x,
    2.02 - y,
  ]);
  const MIDDLE = (LIMB.down + LIMB.up) / 2;
  const scaleX = FIELD.x0 - 0.14;
  const turn = bend(VESSEL.down, VESSEL.up, VESSEL.bend, 0.3);
  return [
    ...part("tissue", [
      facets([box(FIELD.x0, DEEP.tip, FIELD.x1, DEEP.top)], pale, {
        key: "even",
        ...BEHIND,
      }),
      // What the pump has put there, before it adds up.
      ...(salt > 0.01 && built < 0.99
        ? [
            group({ key: "salted", opacity: salt }, [
              facets(
                [box(FIELD.x0, DEEP.outer, FIELD.x1, DEEP.cortex)],
                tint(SALTED),
              ),
            ]),
          ]
        : []),
      ...(built > 0.01
        ? [
            group({ key: "graded", opacity: built }, [
              shaded(
                "deeper",
                [FIELD.x0, DEEP.tip, FIELD.x1, DEEP.cortex],
                tissueAt,
              ),
            ]),
          ]
        : []),
      ...[DEEP.cortex, DEEP.outer].map((y, i) =>
        lines(
          [
            [
              [FIELD.x0, y],
              [FIELD.x1, y],
            ],
          ],
          0.025,
          { key: `edge${i}`, stroke: "#b08a62", cap: "butt" },
        ),
      ),
    ]),
    ...on("cortexSaid", ["cortex"], [4.48, 2.42], "right", 0.22),
    ...on("outerSaid", ["outer", "medulla"], [4.48, 1.32], "right", 0.22),
    ...on("innerSaid", ["inner", "medulla"], [4.48, -0.6], "right", 0.22),
    // How concentrated the tissue is, down the side.
    ...part("numbers", [
      word("n300", said(BLOOD), [scaleX, DEEP.cortex - 0.09], 0.27, "right"),
      ...(built > 0.01
        ? [
            group({ key: "deeper", opacity: built }, [
              word(
                "n600",
                said(OUTER),
                [scaleX, DEEP.outer - 0.09],
                0.27,
                "right",
              ),
              word("n1200", said(INNER), [scaleX, DEEP.tip], 0.27, "right"),
            ]),
          ]
        : []),
      ...small("unit", ["mOsm/kg", "in tissue"], [scaleX, 2.5], "right", 0.2),
    ]),
    // The tubes, in the order the fluid takes them.
    ...tube(
      "descendingLimb",
      [
        [LIMB.down, DEEP.top],
        ...mid.slice(0, HALF + 1),
        [MIDDLE + 0.02, mid[HALF]![1]],
      ],
      HUE.thin,
      0.36,
      0.2,
      (y) => lerp(BLOOD, tissueAt(y), built),
    ),
    ...tube(
      "thinLimb",
      [...mid.slice(HALF), [LIMB.up, DEEP.outer]],
      HUE.thin,
      0.36,
      0.2,
      (y) =>
        lerp(BLOOD, tissueAt(y) - 100 * clamp((y - LIMB.bend) / 0.6), built),
    ),
    ...tube(
      "thickLimb",
      [
        [LIMB.up, DEEP.outer],
        [LIMB.up, 1.95],
      ],
      HUE.thick,
      0.54,
      0.2,
      (y) =>
        lerp(
          BLOOD,
          lerp(500, 110, clamp((y - DEEP.outer) / (1.95 - DEEP.outer))),
          Math.max(salt * 0.5, built),
        ),
    ),
    ...tube(
      "distalTubule",
      [[LIMB.up, 1.95], ...arch, [DUCT_X, 1.95]],
      HUE.distal,
      0.4,
      0.2,
      () => lerp(BLOOD, 110, Math.max(salt * 0.5, built)),
    ),
    ...tube(
      "collectingDuct",
      [
        [DUCT_X, 1.95],
        [DUCT_X, DEEP.tip],
      ],
      HUE.duct,
      0.56,
      0.32,
      (y) =>
        lerp(
          lerp(BLOOD, 110, Math.max(salt * 0.5, built)),
          y > DEEP.cortex ? 200 : tissueAt(y),
          duct,
        ),
    ),
    ...part("flow", [
      arrow("in", [LIMB.down, 2.55], [LIMB.down, 2.2], HUE.bar, 0.05),
      arrow("back", [LIMB.up, -1.35], [LIMB.up, -0.95], HUE.bar, 0.05),
      arrow("on", [DUCT_X, 1.75], [DUCT_X, 1.4], HUE.bar, 0.05),
      arrow("away", [DUCT_X, DEEP.tip - 0.08], [DUCT_X, -2.72], HUE.duct, 0.08),
    ]),
    ...part(
      "salt",
      SALT_OUT.map((y, i) =>
        arrow(
          `s${i}`,
          [LIMB.up - 0.3, y],
          [LIMB.up - lerp(0.42, 0.85, salt), y],
          HUE.salt,
          0.07,
        ),
      ),
      salt,
    ),
    ...part(
      "water",
      // Deeper, only once the tissue there is concentrated.
      WATER_OUT.filter((y) => y > DEEP.outer || built > 0.01).map((y, i) => {
        const out = y > DEEP.outer ? water : built;
        return group({ key: `out${i}`, opacity: out }, [
          arrow(
            `w${i}`,
            [LIMB.down + 0.2, y],
            [LIMB.down + lerp(0.32, 0.75, out), y],
            HUE.water,
            0.07,
          ),
        ]);
      }),
      water,
    ),
    ...part(
      "ductWater",
      DUCT_OUT.map((y, i) =>
        arrow(
          `w${i}`,
          [DUCT_X + 0.31, y],
          [DUCT_X + lerp(0.43, 0.95, duct), y],
          HUE.water,
          0.07,
        ),
      ),
      duct,
    ),
    ...part(
      "urea",
      [
        arrow(
          "u",
          [DUCT_X - 0.31, -2.2],
          [DUCT_X - lerp(0.43, 0.95, duct), -2.2],
          HUE.urea,
          0.07,
        ),
      ],
      duct,
    ),
    ...part("vessel", [
      lines([[[VESSEL.down, DEEP.top], ...turn.slice(0, HALF + 2)]], 0.32, {
        key: "down",
        stroke: HUE.down,
        cap: "butt",
      }),
      lines([[...turn.slice(HALF), [VESSEL.up, DEEP.top]]], 0.32, {
        key: "up",
        stroke: HUE.up,
        cap: "butt",
      }),
    ]),
    ...part(
      "bloodFlow",
      [
        arrow("down", [VESSEL.down, 1.4], [VESSEL.down, 0.95], "#f7f2ea", 0.06),
        ...[1.0, -0.8].map((y, i) =>
          arrow(
            `up${i}`,
            [VESSEL.up, y - 0.45],
            [VESSEL.up, y],
            "#f7f2ea",
            0.06,
          ),
        ),
      ],
      blood,
    ),
    ...on(
      "downSaid",
      ["descending", "limb"],
      [LIMB.down - 0.3, 1.32],
      "right",
      0.22,
    ),
    ...(water > 0.5
      ? on(
          "downDoes",
          ["lets water", "out"],
          [LIMB.down - 0.3, 0.55],
          "right",
          0.22,
        )
      : []),
    ...on("upSaid", ["thick limb"], [LIMB.up + 0.4, 1.32], "left", 0.22),
    ...(salt > 0.5
      ? on(
          "upDoes",
          ["pumps salt out,", "lets no water out"],
          [LIMB.up + 0.4, 0.86],
          "left",
          0.22,
        )
      : []),
    ...on(
      "thinSaid",
      built > 0.5
        ? [
            "thin limb: no pump.",
            "How the tissue here",
            "gets so concentrated",
            "is still unsolved.",
          ]
        : ["thin limb: no pump"],
      [LIMB.up + 0.3, -0.7],
      "left",
      0.22,
    ),
    ...on("ductSaid", ["collecting", "duct"], [2.0, 1.32], "right", 0.22),
    ...(duct > 0.5
      ? on("ureaSaid", ["urea"], [1.3, -2.28], "right", 0.22)
      : []),
    ...on(
      "bloodSaid",
      ["blood", `(${said(BLOOD)}), in`, "the vasa", "recta"],
      [VESSEL.up + 0.28, 1.32],
      "left",
      0.22,
    ),
    word(
      "urine",
      `urine: up to ${said(INNER)}`,
      [DUCT_X + 0.3, -2.84],
      0.27,
      "left",
    ),
    ...small(
      "note",
      [
        `About ${said(INNER)} is the most a person's urine reaches; a rat's, about 3,000. Blood is about ${said(BLOOD)}.`,
        "Not to scale. Most human loops are shorter, and turn back before the inner medulla.",
      ],
      [-7.45, -3.04],
      "left",
      0.22,
    ),
    ...titles(
      "How the loop of Henle concentrates urine",
      WHOLE_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- The gradient, round by round -----------------------------------------------------------------------------------

/** So much water, and so much dissolved in it: `salt / water` is how concentrated it is. */
export interface Held {
  readonly water: number;
  readonly salt: number;
}
export const strength = (h: Held): number => h.salt / h.water;
/** How many levels the outer medulla is cut into. */
export const LEVELS = 5;
/** How much weaker than the tissue the pump can make the fluid beside it: the one number given. */
export const STEP = 200;
export const ROUNDS = 24;

/** Everything there is, after so many rounds. */
export interface Medulla {
  readonly down: readonly Held[];
  readonly tissue: readonly Held[];
  readonly up: readonly Held[];
  /** What has come in at the top so far, what has gone out there, and what the blood has taken. */
  readonly came: Held;
  readonly left: Held;
  readonly blood: Held;
}
/** What one level gives in a round: salt from the limb going up, water from the one going down, and to the blood what the tissue has over. */
export interface Given {
  readonly salt: number;
  readonly water: number;
  readonly toBlood: Held;
}
const NONE: Held = { water: 0, salt: 0 };
const plus = (h: Held, water: number, salt: number): Held => ({
  water: h.water + water,
  salt: h.salt + salt,
});
/** What each parcel and each level of tissue holds at the start: as blood does, everywhere. */
const UNIT: Held = { water: 1, salt: BLOOD };

export const EVEN: Medulla = {
  down: Array.from({ length: LEVELS }, () => UNIT),
  tissue: Array.from({ length: LEVELS }, () => UNIT),
  up: Array.from({ length: LEVELS }, () => UNIT),
  came: NONE,
  left: NONE,
  blood: NONE,
};

/** The fluid a step on: a new parcel in at the top, the lowest round the bend, and the topmost out. */
export const movedOn = (m: Medulla): Medulla => ({
  ...m,
  down: [UNIT, ...m.down.slice(0, -1)],
  up: [...m.up.slice(1), m.down.at(-1)!],
  came: plus(m.came, UNIT.water, UNIT.salt),
  left: plus(m.left, m.up[0]!.water, m.up[0]!.salt),
});

/**
 * What a level gives: the pump works until the fluid beside it is `STEP`
 * weaker than the tissue, and water leaves the limb going down until that
 * is as concentrated as the tissue. The tissue keeps its size, so the
 * blood takes what it has over, as concentrated as it is there.
 */
export function givenAt(down: Held, tissue: Held, up: Held): Given {
  const drawn = (salt: number): number => {
    const s = tissue.salt + salt;
    return Math.max(
      0,
      (s * down.water - down.salt * tissue.water) / (down.salt + s),
    );
  };
  const over = (salt: number): number =>
    (tissue.salt + salt) / (tissue.water + drawn(salt)) -
    (up.salt - salt) / up.water;
  let [lo, hi] = [0, up.salt];
  if (over(0) >= STEP) {
    hi = 0;
  }
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (over(m) < STEP) {
      lo = m;
    } else {
      hi = m;
    }
  }
  const water = drawn(hi);
  const c = (tissue.salt + hi) / (tissue.water + water);
  return { salt: hi, water, toBlood: { water, salt: water * c } };
}

/** All of it with a share of what the levels give given: from one place to another, and none lost. */
export const worked = (
  m: Medulla,
  given: readonly Given[],
  share: number,
): Medulla => ({
  ...m,
  down: m.down.map((h, i) => plus(h, -given[i]!.water * share, 0)),
  up: m.up.map((h, i) => plus(h, 0, -given[i]!.salt * share)),
  tissue: m.tissue.map((h, i) => {
    const { salt, water, toBlood } = given[i]!;
    return plus(
      h,
      (water - toBlood.water) * share,
      (salt - toBlood.salt) * share,
    );
  }),
  blood: given.reduce(
    (h, g) => plus(h, g.toBlood.water * share, g.toBlood.salt * share),
    m.blood,
  ),
});

interface Round {
  readonly before: Medulla;
  readonly given: readonly Given[];
  readonly after: Medulla;
}
let kept: readonly Round[] | undefined;
/** Every round, worked out once. */
export function allRounds(): readonly Round[] {
  if (kept === undefined) {
    const all: Round[] = [];
    let m = EVEN;
    for (let k = 0; k < ROUNDS; k++) {
      const before = movedOn(m);
      const given = before.down.map((h, i) =>
        givenAt(h, before.tissue[i]!, before.up[i]!),
      );
      m = worked(before, given, 1);
      all.push({ before, given, after: m });
    }
    kept = all;
  }
  return kept;
}

export interface Shown {
  readonly state: Medulla;
  /** How far the fluid has still to go to its places, from a step back. */
  readonly behind: number;
  /** What each level has given in the round so far. */
  readonly given: readonly Given[];
  readonly share: number;
}
/** What is drawn at a count of rounds: the first of a round the fluid moves on, and then the limbs work. */
export function roundsAt(count: number): Shown {
  const k = Math.min(ROUNDS, Math.ceil(count - 1e-9));
  if (k <= 0) {
    return { state: EVEN, behind: 0, given: [], share: 0 };
  }
  const { before, given } = allRounds()[k - 1]!;
  const t = count - (k - 1);
  const share = eased(t, 0.5, 0.96);
  return {
    state: worked(before, given, share),
    behind: 1 - eased(t, 0.04, 0.44),
    given,
    share,
  };
}
/** The tissue at the top and at the bottom after so many whole rounds. */
export const endsAfter = (k: number): readonly [number, number] => {
  const { tissue } = k === 0 ? EVEN : allRounds()[k - 1]!.after;
  return [strength(tissue[0]!), strength(tissue.at(-1)!)];
};
/** Whether a round changes nothing any more that a reader could see. */
export const settled = (k: number): boolean =>
  k > 1 &&
  allRounds()[k - 1]!.after.tissue.every(
    (h, i) =>
      Math.abs(strength(h) - strength(allRounds()[k - 2]!.after.tissue[i]!)) <
      1,
  );

/** The line said over a round: at a whole one, always of the numbers under it. */
export function roundSaid(count: number): string {
  const k = Math.round(count);
  if (Math.abs(count - k) > 1e-6) {
    return `The fluid moves on. Then salt is pumped out, and water drawn out, to ${STEP} from side to side.`;
  }
  if (k === 0) {
    return `An even start: ${said(BLOOD)} everywhere, as in blood. Then one rule, over and over.`;
  }
  const [top, bottom] = endsAfter(k);
  const long = Math.round(bottom) - Math.round(top);
  if (k === 1) {
    return `Pumping has made ${STEP} from side to side, but nothing yet from top to bottom.`;
  }
  const deep = `${long} from top to bottom`;
  if (settled(k)) {
    return `It has settled: still ${STEP} from side to side, and ${deep}.`;
  }
  return long < STEP
    ? `Again ${STEP} from side to side. But the fluid has moved on, so now there is ${deep} too.`
    : `Still only ${STEP} from side to side, but by now ${deep}.`;
}

const ROW = { top: 1.95, high: 0.83 } as const;
const COL = {
  down: [-6.35, -5.25],
  tissue: [-5.25, -2.35],
  up: [-2.35, -1.25],
} as const;
const rowAt = (i: number): number => ROW.top - (i + 0.5) * ROW.high;
const FOOT = ROW.top - LEVELS * ROW.high;
const CHART = { x0: 1.35, x1: 6.7, y0: -1.75, y1: 1.45 } as const;
const chartAt = (k: number, c: number): Vec => [
  lerp(CHART.x0, CHART.x1, k / ROUNDS),
  lerp(CHART.y0, CHART.y1, (c - 300) / 400),
];
/** Where a parcel of fluid is, for how far along the loop it is: down one limb, round, and up the other. */
export function parcelAt(along: number): Vec {
  const [xd, xu] = [
    (COL.down[0] + COL.down[1]) / 2,
    (COL.up[0] + COL.up[1]) / 2,
  ];
  if (along <= LEVELS - 1) {
    return [xd, rowAt(along)];
  }
  if (along >= LEVELS) {
    return [xu, rowAt(2 * LEVELS - 1 - along)];
  }
  const t = along - (LEVELS - 1);
  const low = rowAt(LEVELS - 1) - 0.62;
  return t < 0.25
    ? [xd, lerp(rowAt(LEVELS - 1), low, t / 0.25)]
    : t > 0.75
      ? [xu, lerp(low, rowAt(LEVELS - 1), (t - 0.75) / 0.25)]
      : [lerp(xd, xu, (t - 0.25) / 0.5), low];
}

function rounds(b: LoopBuild): Element[] {
  const s = roundsAt(b.rounds);
  const k = Math.min(ROUNDS, Math.ceil(b.rounds - 1e-9));
  const done = Math.floor(b.rounds + 1e-9);
  const { down, tissue, up } = s.state;
  const parcels = [...down, ...[...up].reverse()];
  const rowBox = (i: number, [x0, x1]: readonly [number, number]): Vec[] =>
    box(x0, rowAt(i) - ROW.high / 2, x1, rowAt(i) + ROW.high / 2);
  const shows = (h: Held, key: string, at: Vec, size = 0.29): Element =>
    word(key, said(strength(h)), [at[0], at[1] - 0.1], size, "center", INK);
  const low = FOOT - 0.5;
  const wall = (x: number, stroke: string, wide: number, key: string) =>
    lines(
      [
        [
          [x, ROW.top],
          [x, FOOT],
        ],
      ],
      wide,
      { key, stroke, cap: "butt" },
    );
  return [
    ...part("tissue", [
      ...tissue.map((h, i) =>
        facets([rowBox(i, COL.tissue)], tint(strength(h)), {
          key: `t${i}`,
          ...BEHIND,
        }),
      ),
    ]),
    // The fluid's color is the limb's at each level, and round the bend.
    ...part("descendingLimb", [
      ...down.map((h, i) =>
        facets([rowBox(i, COL.down)], tint(strength(h)), {
          key: `d${i}`,
          ...BEHIND,
        }),
      ),
      wall(COL.down[1], HUE.thin, 0.12, "inner"),
      wall(COL.down[0], HUE.thin, 0.12, "outer"),
    ]),
    ...part("bend", [
      facets(
        [box(COL.down[0], low, COL.up[1], FOOT)],
        tint(strength(down.at(-1)!)),
        {
          key: "round",
          ...BEHIND,
        },
      ),
      lines(
        [
          [
            [COL.down[0], FOOT],
            [COL.down[0], low],
            [COL.up[1], low],
            [COL.up[1], FOOT],
          ],
          [
            [COL.down[1], FOOT],
            [COL.up[0], FOOT],
          ],
        ],
        0.12,
        { key: "wall", stroke: HUE.thin },
      ),
    ]),
    ...part("thickLimb", [
      ...up.map((h, i) =>
        facets([rowBox(i, COL.up)], tint(strength(h)), {
          key: `u${i}`,
          ...BEHIND,
        }),
      ),
      wall(COL.up[0], HUE.thick, 0.22, "inner"),
      wall(COL.up[1], HUE.thick, 0.22, "outer"),
    ]),
    ...part(
      "water",
      s.given.flatMap(({ water }, i) =>
        water * s.share > 0.004
          ? [
              arrow(
                `w${i}`,
                [COL.down[1] - 0.12, rowAt(i)],
                [COL.down[1] + 0.62, rowAt(i)],
                HUE.water,
                0.03 + 0.5 * water * s.share,
              ),
            ]
          : [],
      ),
    ),
    ...part(
      "salt",
      s.given.flatMap(({ salt }, i) =>
        salt * s.share > 1
          ? [
              arrow(
                `s${i}`,
                [COL.up[0] + 0.16, rowAt(i)],
                [COL.up[0] - 0.62, rowAt(i)],
                HUE.salt,
                0.03 + 0.0007 * salt * s.share,
              ),
            ]
          : [],
      ),
    ),
    group({ key: "numbers" }, [
      ...parcels.map((h, i) => {
        const at = parcelAt(i - s.behind);
        return i - s.behind < -0.4
          ? group({ key: `p${i}` }, [])
          : shows(h, `p${i}`, at);
      }),
      ...tissue.map((h, i) =>
        shows(
          h,
          `t${i}`,
          [(COL.tissue[0] + COL.tissue[1]) / 2, rowAt(i)],
          0.32,
        ),
      ),
    ]),
    // The fluid's way: in on one side, and out on the other.
    ...part("flow", [
      arrow("in", [-5.8, 2.24], [-5.8, 1.86], HUE.bar, 0.05),
      arrow("out", [-1.8, 1.86], [-1.8, 2.24], HUE.bar, 0.05),
    ]),
    ...small("downSaid", ["descending limb"], [-5.8, 2.4], "center", 0.22),
    ...small("tissueSaid", ["tissue between"], [-3.8, 2.4], "center", 0.22),
    ...small("upSaid", ["thick limb"], [-1.8, 2.4], "center", 0.22),
    ...small("inSaid", [`in: ${said(BLOOD)}`], [-6.6, 1.62], "right", 0.22),
    ...small(
      "outSaid",
      done > 0
        ? [`out: ${said(strength(allRounds()[done - 1]!.after.up[0]!))}`]
        : [],
      [-1.0, 1.62],
      "left",
      0.22,
    ),
    ...part("key", [
      arrow("water", [-0.95, 0.12], [-0.45, 0.12], HUE.water, 0.07),
      word("waterSaid", "water", [-0.32, 0.04], 0.22, "left"),
      arrow("salt", [-0.45, -0.28], [-0.95, -0.28], HUE.salt, 0.07),
      word("saltSaid", "salt", [-0.32, -0.36], 0.22, "left"),
    ]),
    // How far the ends of the tissue have come apart, round by round.
    ...part("chart", [
      lines(
        [
          [
            [CHART.x0, CHART.y1],
            [CHART.x0, CHART.y0],
            [CHART.x1, CHART.y0],
          ],
        ],
        0.035,
        { key: "axes", stroke: HUE.said },
      ),
      ...[300, 400, 500, 600].map((c) =>
        word(
          `y${c}`,
          said(c),
          [CHART.x0 - 0.14, chartAt(0, c)[1] - 0.08],
          0.22,
          "right",
        ),
      ),
      ...[0, 6, 12, 18, 24].map((n) =>
        word(
          `x${n}`,
          String(n),
          [chartAt(n, 300)[0], CHART.y0 - 0.32],
          0.22,
          "center",
        ),
      ),
      word(
        "xSaid",
        "rounds",
        [(CHART.x0 + CHART.x1) / 2, CHART.y0 - 0.66],
        0.24,
        "center",
      ),
      dots(
        Array.from({ length: done + 1 }, (_, n): [number, number, number] => [
          ...chartAt(n, endsAfter(n)[1]),
          0.075,
        ]),
        "#d1743a",
        { key: "bottoms" },
      ),
      dots(
        Array.from({ length: done + 1 }, (_, n): [number, number, number] => [
          ...chartAt(n, endsAfter(n)[0]),
          0.075,
        ]),
        "#c9a266",
        { key: "tops" },
      ),
      word(
        "chartSaid",
        "The tissue at its ends (mOsm/kg)",
        [CHART.x0 - 0.62, 1.95],
        0.27,
        "left",
      ),
      ...(done >= 2
        ? (["bottom", "top"] as const).map((end, i) => {
            const c = endsAfter(done)[1 - i]!;
            const [x, y] = chartAt(done, c);
            // Beside its last dot, or over it where there is no more room.
            return done < 18
              ? word(
                  `${end}Said`,
                  `${end}: ${said(c)}`,
                  [x + 0.2, y - 0.08],
                  0.25,
                  "left",
                )
              : word(
                  `${end}Said`,
                  `${end}: ${said(c)}`,
                  [6.95, y + 0.2],
                  0.25,
                  "right",
                );
          })
        : []),
    ]),
    ...small(
      "note",
      [
        `A model: the ${STEP} is an example, and the rest is worked out from it. Blood takes off what the tissue gains.`,
        "A kidney does it all at once, not in rounds. Only the outer medulla, where the pump is; some doubt this is the whole story.",
      ],
      [-7.45, -3.04],
      "left",
      0.22,
    ),
    ...titles(
      k === 0
        ? "How a small step becomes a large one"
        : `How a small step becomes a large one: round ${k}`,
      roundSaid(b.rounds),
    ),
  ];
}

// ----- The collecting duct ---------------------------------------------------------------------------------------------

/** How many dots of water come into each duct, and how many squares of what is dissolved. */
export const WATER = 24;
export const SOLUTE = 8;
/** How concentrated fluid is that holds so many dots of water and all the squares. */
export const ductStrength = (dotsLeft: number): number =>
  (BLOOD * SOLUTE) / dotsLeft;
/** The depth a batch has come to at each step, and how concentrated the tissue is there. */
const STOPS = [2.36, 1.75, -0.12, -1.72] as const;
export const AROUND = [BLOOD, BLOOD, OUTER, INNER] as const;
/** How many are left at a step: with ADH, as many as leave it as concentrated as the tissue around. */
export const leftAt = (stop: number, adh: boolean): number =>
  !adh || stop === 0 ? WATER : (BLOOD * SOLUTE) / AROUND[stop]!;
const PANELS = [
  { id: "withADH", adh: true, x: -7.45, name: "With ADH" },
  { id: "withoutADH", adh: false, x: 0.25, name: "Without ADH" },
] as const;
const WIDE = 7.2;
const DUCT_IN = 2.5;
const BLOOD_IN = 4.7;
const BORE = 0.92;

/** What the two panels of "duct" and "vessels" stand on. */
const ground = group(
  { key: "ground" },
  PANELS.map((p) =>
    facets([box(p.x, DEEP.tip, p.x + WIDE, DEEP.top - 0.1)], tint(BLOOD), {
      key: p.adh ? "one" : "two",
      ...BEHIND,
    }),
  ),
);

/** Where a dot of water is in the batch: rows of six, the last to leave the lowest. */
const seatIn = (i: number, many: number, y: number): Vec => {
  const across = many > 12 ? 6 : 4;
  const rows = Math.ceil(many / across);
  const row = Math.floor(i / across);
  const inRow = Math.min(across, many - row * across);
  return [
    ((i % across) - (inRow - 1) / 2) * (many > 12 ? 0.125 : 0.18),
    y + ((rows - 1) / 2 - row) * 0.15,
  ];
};
/** Where one is that has gone into the blood: by the depth it left at. */
const takenTo = (i: number, stop: number): Vec => {
  const from = leftAt(stop, true);
  const n = i - from;
  return [
    (n % 4) * 0.17 - 0.255,
    lerp(STOPS[stop - 1]!, STOPS[stop]!, 0.72) -
      Math.floor(n / 4) * 0.17 +
      0.15,
  ];
};
/** Every dot of water in a panel at a step, from the panel's own middle lines, and whether it is in the blood. */
export function dotsAt(
  step: number,
  adh: boolean,
): readonly { readonly at: Vec; readonly out: number }[] {
  const now = Math.min(STOPS.length - 1, Math.floor(step + 1e-9));
  const next = Math.min(STOPS.length - 1, now + 1);
  const t = step - now;
  const y = lerp(STOPS[now]!, STOPS[next]!, eased(t, 0.02, 0.6));
  return Array.from({ length: WATER }, (_, i) => {
    // The step at which this one leaves, if it does.
    const goes = [1, 2, 3].find((s) => i >= leftAt(s, adh));
    if (goes !== undefined && goes <= now) {
      const [dx, dy] = takenTo(i, goes);
      return { at: [BLOOD_IN + dx, dy], out: 1 };
    }
    const seats = mix2(
      seatIn(i, leftAt(now, adh), y),
      i < leftAt(next, adh)
        ? seatIn(i, leftAt(next, adh), y)
        : seatIn(i, leftAt(now, adh), y),
      eased(t, 0.6, 0.95),
    );
    const at: Vec = [DUCT_IN + seats[0], seats[1]];
    if (goes === next && now !== next) {
      const out = eased(t, 0.5, 0.95);
      const [dx, dy] = takenTo(i, goes);
      return { at: mix2(at, [BLOOD_IN + dx, dy], out), out };
    }
    return { at, out: 0 };
  });
}
/** Those still in the duct. */
export const inDuct = (step: number, adh: boolean): number =>
  dotsAt(step, adh).filter((d) => d.out < 0.5).length;

const DUCT_SAID = [
  "Fluid leaves the loop weaker than blood. What happens next is up to the duct's wall.",
  "ADH opens water channels in the wall, and water leaves until the inside matches the outside.",
  "Deeper, the tissue is more concentrated, so with ADH still more water leaves.",
  "The same salty tissue both times. What differs is how much water the wall lets out.",
] as const;

function ductPanel(p: (typeof PANELS)[number], step: number): Element[] {
  const { x, adh } = p;
  const all = dotsAt(step, adh);
  const inside = all.filter((d) => d.out < 0.5);
  const now = Math.min(3, Math.floor(step + 1e-9));
  const t = step - now;
  const y = lerp(
    STOPS[now]!,
    STOPS[Math.min(3, now + 1)]!,
    eased(t, 0.02, 0.6),
  );
  const [xd, xb] = [x + DUCT_IN, x + BLOOD_IN];
  const [w0, w1] = [xd - BORE / 2, xd + BORE / 2];
  // Channels in the wall: in rows down both sides, and only with ADH.
  const gates = adh
    ? Array.from({ length: 9 }, (_, i) => lerp(2.2, -2.2, i / 8))
    : [];
  const left = inside.length;
  return [
    ...part("tissue", [
      shaded("graded", [x, DEEP.tip, x + WIDE, DEEP.top - 0.1], tissueAt),
      ...[DEEP.cortex, DEEP.outer].map((e, i) =>
        lines(
          [
            [
              [x, e],
              [x + WIDE, e],
            ],
          ],
          0.025,
          { key: `edge${i}`, stroke: "#b08a62", cap: "butt" },
        ),
      ),
    ]),
    ...on("t300", ["300"], [x + 0.2, 1.98], "left", 0.25),
    ...on("t600", ["600"], [x + 0.2, -0.2], "left", 0.25),
    ...on("t1200", ["1,200"], [x + 0.2, -2.32], "left", 0.25),
    ...part("vessel", [
      facets([box(xb - 0.42, DEEP.tip, xb + 0.42, DEEP.top - 0.1)], "#e2bdb9", {
        key: "blood",
        ...BEHIND,
      }),
      lines(
        [xb - 0.42, xb + 0.42].map((v): Vec[] => [
          [v, DEEP.tip],
          [v, DEEP.top - 0.1],
        ]),
        0.06,
        { key: "wall", stroke: HUE.up, cap: "butt" },
      ),
    ]),
    ...part("collectingDuct", [
      facets([box(w0, DEEP.tip, w1, DEEP.top - 0.1)], tint(100), {
        key: "bore",
        ...BEHIND,
      }),
      // What the fluid is like at each depth it has come to.
      ...(adh
        ? [
            group({ key: "passed" }, [
              shaded(
                "fluid",
                [w0, step > 2.6 ? DEEP.tip : y - 0.35, w1, 2.05],
                (v) => Math.max(100, Math.min(tissueAt(v), INNER)),
              ),
            ]),
          ].filter(() => step > 0.3)
        : []),
      lines(
        [w0, w1].map((v): Vec[] => [
          [v, DEEP.tip],
          [v, DEEP.top - 0.1],
        ]),
        0.17,
        { key: "wall", stroke: HUE.duct, cap: "butt" },
      ),
    ]),
    ...part(
      "channels",
      gates.length === 0
        ? []
        : [
            lines(
              gates.flatMap((g) =>
                [w0, w1].map((v): Vec[] => [
                  [v - 0.13, g],
                  [v + 0.13, g],
                ]),
              ),
              0.09,
              { key: "open", stroke: "#cfe6f5", cap: "butt" },
            ),
          ],
    ),
    ...part("dissolved", [
      squares(
        "all",
        Array.from({ length: SOLUTE }, (_, i): Vec => [
          xd + ((i % 4) - 1.5) * 0.2,
          y - (left > 12 ? 0.45 : 0.36) - Math.floor(i / 4) * 0.17,
        ]),
        0.055,
        HUE.salt,
      ),
    ]),
    ...part("water", [
      drops(
        "all",
        all.map(({ at }): Vec => [x + at[0], at[1]]),
        0.058,
      ),
    ]),
    ...on("ductSaid", ["duct"], [w0 - 0.2, 1.98], "right", 0.22),
    ...on("bloodSaid", ["blood"], [xb + 0.55, 1.98], "left", 0.22),
    ...on(
      "wallSaid",
      adh ? ["water", "channels", "open"] : ["few", "channels", "open"],
      [w0 - 0.24, 0.95],
      "right",
      0.22,
    ),
    word(
      "count",
      `${left} left, ${WATER - left} in the blood: ${said(ductStrength(left))} mOsm/kg`,
      [x + WIDE / 2, -2.86],
      0.29,
      "center",
    ),
  ];
}

function duct(b: LoopBuild): Element[] {
  return [
    ground,
    ...PANELS.map((p) => group({ key: p.id }, ductPanel(p, b.step))),
    ...PANELS.map((p) =>
      word(`${p.id}Said`, p.name, [p.x + WIDE / 2, 2.78], 0.3, "center"),
    ),
    ...small(
      "note",
      [
        "Dots are water, and squares what is dissolved in it, as examples; urea isn't counted. Human urine: about 50 to 1,200 mOsm/kg.",
      ],
      [-7.45, -3.3],
      "left",
      0.22,
    ),
    ...titles(
      "The collecting duct decides: strong urine, or weak",
      DUCT_SAID[saidAt(b.step)]!,
    ),
  ];
}

// ----- The blood beside it ----------------------------------------------------------------------------------------------

/** How many levels the blood passes, and how much of the way to the tissue's concentration it comes at each. */
export const PASSES = 6;
export const SHARE = 0.5;
export const outsideAt = (i: number): number =>
  lerp(BLOOD, INNER, i / (PASSES - 1));
export interface Passed {
  /** How concentrated the blood is as it leaves each level it has passed. */
  readonly after: readonly number[];
  /** What it took from the tissue at each, less what it gave back. */
  readonly took: readonly number[];
}
/** Blood going past levels in turn, each trade with the tissue put down as it is made. */
export function bloodPast(levels: readonly number[]): Passed {
  let c = BLOOD;
  const [after, took]: [number[], number[]] = [[], []];
  for (const i of levels) {
    const trade = SHARE * (outsideAt(i) - c);
    c += trade;
    took.push(trade);
    after.push(c);
  }
  return { after, took };
}
const DOWN = Array.from({ length: PASSES }, (_, i) => i);
/** Down and back up the way it came, as the vessels go; and straight through, as they don't. */
export const HAIRPIN = bloodPast([...DOWN, ...[...DOWN].reverse()]);
export const STRAIGHT = bloodPast(DOWN);
const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);
/** What a vessel picks up in all, what it gives back, and what it carries off. */
export const tally = (p: Passed) => {
  const picked = sum(p.took.filter((t) => t > 0));
  const back = -sum(p.took.filter((t) => t < 0));
  return { picked, back, off: p.after.at(-1)! - BLOOD };
};

const VESSEL_ROW = (i: number): number => lerp(1.95, -1.65, i / (PASSES - 1));
const VESSEL_SAID = [
  "Blood has to go through this tissue, to feed it. Why doesn't it carry the salt away?",
  "Going down, it picks up salt from the tissue around, until it is nearly as concentrated.",
  "Going back up, it gives most of that back. Straight through, it would have kept it all.",
] as const;
const RUNS = [
  {
    id: "hairpin",
    x: -7.45,
    name: "Down and back up, as it goes",
    run: HAIRPIN,
  },
  {
    id: "straight",
    x: 0.25,
    name: "If it went straight through",
    run: STRAIGHT,
  },
] as const;

/** How many levels the blood has passed at a step: down by step 1, and back up by step 2. */
export const passedAt = (step: number, turns: boolean): number =>
  Math.min(
    turns ? 2 * PASSES : PASSES,
    Math.floor(
      step <= 1 ? step * PASSES + 1e-9 : PASSES + (step - 1) * PASSES + 1e-9,
    ),
  );

function vesselPanel(r: (typeof RUNS)[number], step: number): Element[] {
  const { x, run } = r;
  const turns = r.id === "hairpin";
  const n = passedAt(step, turns);
  const xd = x + (turns ? 2.35 : 3.6);
  const xu = x + 4.65;
  const half = 0.46;
  const cell = (i: number): readonly [Vec, number] => {
    const up = i >= PASSES;
    return [
      [up ? xu : xd, VESSEL_ROW(up ? 2 * PASSES - 1 - i : i)],
      run.after[i]!,
    ];
  };
  const [top, foot] = [DEEP.top - 0.1, -2.12];
  const pale = tint(BLOOD);
  const { picked, back, off } = tally(run);
  const wentDown = n >= PASSES;
  const shape: Vec[][] = turns
    ? [
        box(xd - half, foot, xd + half, top),
        box(xd - half, foot - 0.3, xu + half, foot),
        box(xu - half, foot, xu + half, top),
      ]
    : [box(xd - half, DEEP.tip, xd + half, top)];
  const walls: Vec[][] = turns
    ? [
        [
          [xd - half, top],
          [xd - half, foot - 0.3],
          [xu + half, foot - 0.3],
          [xu + half, top],
        ],
        [
          [xd + half, top],
          [xd + half, foot],
          [xu - half, foot],
          [xu - half, top],
        ],
      ]
    : [
        [
          [xd - half, top],
          [xd - half, DEEP.tip],
        ],
        [
          [xd + half, top],
          [xd + half, DEEP.tip],
        ],
      ];
  const finished = turns ? n >= 2 * PASSES : n >= PASSES;
  return [
    ...part("tissue", [
      shaded("graded", [x, DEEP.tip, x + WIDE, top], (y) =>
        lerp(
          BLOOD,
          INNER,
          clamp((VESSEL_ROW(0) - y) / (VESSEL_ROW(0) - VESSEL_ROW(PASSES - 1))),
        ),
      ),
    ]),
    ...DOWN.map((i) =>
      word(
        `t${i}`,
        said(outsideAt(i)),
        [x + 0.2, VESSEL_ROW(i) - 0.09],
        0.25,
        "left",
        INK,
      ),
    ),
    ...part("vessel", [
      facets(shape, pale, { key: "blood", ...BEHIND }),
      ...(turns && wentDown
        ? [
            facets([shape[1]!], tint(run.after[PASSES - 1]!), {
              key: "round",
              ...BEHIND,
            }),
          ]
        : []),
      ...Array.from({ length: n }, (_, i) => {
        const [[cx, cy], c] = cell(i);
        return facets(
          [
            box(
              cx - half,
              i % PASSES === (i < PASSES ? PASSES - 1 : 0)
                ? turns
                  ? foot
                  : DEEP.tip
                : cy - 0.36,
              cx + half,
              i === 0 || i === 2 * PASSES - 1 ? top : cy + 0.36,
            ),
          ],
          tint(c),
          { key: `c${i}`, ...BEHIND },
        );
      }),
      lines(walls, 0.1, { key: "wall", stroke: HUE.down, cap: "butt" }),
      ...Array.from({ length: n }, (_, i) => {
        const [[cx, cy], c] = cell(i);
        return word(`n${i}`, said(c), [cx, cy - 0.1], 0.28, "center", INK);
      }),
    ]),
    // Salt going in, or back out, at each level passed.
    ...part(
      "salt",
      Array.from({ length: n }, (_, i): Element[] => {
        const [[cx, cy]] = cell(i);
        const trade = run.took[i]!;
        if (Math.abs(trade) < 5) {
          return [];
        }
        const side = i >= PASSES ? 1 : -1;
        const [near, far] = [
          cx + side * (half + 0.1),
          cx + side * (half + 0.66),
        ];
        return [
          arrow(
            `s${i}`,
            [trade > 0 ? far : near, cy],
            [trade > 0 ? near : far, cy],
            HUE.salt,
            0.03 + 0.0003 * Math.abs(trade),
          ),
        ];
      }).flat(),
    ),
    ...(n > 1
      ? on(
          "saltSaid",
          ["salt"],
          [xd - half - 0.38, VESSEL_ROW(1) + 0.2],
          "center",
          0.22,
        )
      : []),
    word(
      "tally",
      finished
        ? turns
          ? `picked up ${said(picked)}, gave back ${said(back)}: carries off ${said(off)}`
          : `picked up ${said(picked)}, gave back none: carries off ${said(off)}`
        : wentDown
          ? `at the bottom: ${said(run.after[PASSES - 1]!)}`
          : `comes in at ${said(BLOOD)}`,
      [x + WIDE / 2, -2.86],
      0.29,
      "center",
    ),
  ];
}

function vessels(b: LoopBuild): Element[] {
  return [
    ground,
    ...RUNS.map((r) => group({ key: r.id }, vesselPanel(r, b.step))),
    ...RUNS.map((r) =>
      word(`${r.id}Said`, r.name, [r.x + WIDE / 2, 2.78], 0.3, "center"),
    ),
    ...small(
      "note",
      [
        "A model, in mOsm/kg: at each level blood comes halfway to the tissue. Water crosses too, and isn't counted here.",
      ],
      [-7.45, -3.3],
      "left",
      0.22,
    ),
    ...titles(
      "Why the blood doesn't wash the salt away",
      VESSEL_SAID[saidAt(b.step)]!,
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<LoopView, (b: LoopBuild) => Element[]>> = {
  whole,
  rounds,
  duct,
  vessels,
};
export const drawLoop = (b: LoopBuild): Element[] => [
  group(
    { key: "loopOfHenle", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      b.shows === "rounds"
        ? ["tissue", "descendingLimb", "thickLimb", "bend"]
        : ["tissue", "ground"],
      ["even", "round", "blood"],
    ),
  ),
];
export const LOOP_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function loopAnchors(b: LoopBuild): Record<string, Vec> {
  const there = (seen: boolean, key: string, at: Vec): Record<string, Vec> =>
    seen ? { [key]: at } : {};
  if (b.shows === "whole") {
    return {
      tissue: [-2.15, 0.33],
      descendingLimb: [LIMB.down, 0.6],
      thinLimb: [LIMB.up, -1.2],
      thickLimb: [LIMB.up, 0.6],
      distalTubule: [0.4, 2.38],
      collectingDuct: [DUCT_X, 0.2],
      ...there(b.step > 0.5, "salt", [LIMB.up - 0.36, SALT_OUT[1]]),
      ...there(b.step > 1.5, "water", [LIMB.down + 0.26, WATER_OUT[1]]),
      ...there(b.step > 3.5, "ductWater", [DUCT_X + 0.37, DUCT_OUT[2]]),
      ...there(b.step > 3.5, "urea", [DUCT_X - 0.37, -2.2]),
      ...there(b.step > 4.5, "vessel", [VESSEL.down, 0.4]),
    };
  }
  if (b.shows === "rounds") {
    return {
      tissue: [-3.8, rowAt(2)],
      descendingLimb: [-5.8, rowAt(2)],
      bend: [-3.8, FOOT - 0.25],
      thickLimb: [-1.8, rowAt(2)],
      chart: [CHART.x0, CHART.y0],
    };
  }
  if (b.shows === "duct") {
    const [a, c] = PANELS;
    return {
      withADH: [a.x + DUCT_IN - BORE / 2, 0.6],
      withoutADH: [c.x + DUCT_IN - BORE / 2, 0.6],
    };
  }
  return {
    hairpin: [RUNS[0].x + 2.35 - 0.46, 0.2],
    straight: [RUNS[1].x + 3.6 - 0.46, 0.2],
  };
}

const IN = (shows: string): string => `is drawn with "shows": "${shows}"`;
const DRAWN: Readonly<Record<string, string>> = {
  tissue: `${IN("whole")} or "rounds"; in the others it is each panel's`,
  descendingLimb: `${IN("whole")} or "rounds"`,
  thickLimb: `${IN("whole")} or "rounds"`,
  thinLimb: IN("whole"),
  distalTubule: IN("whole"),
  collectingDuct: `${IN("whole")}; in "duct" it is each panel's`,
  salt: `is drawn in "whole" from step 1, and in "rounds" from round 1`,
  water: `is drawn in "whole" from step 2, and in "rounds" from round 1`,
  ductWater: `is drawn in "whole" from step 4`,
  urea: `is drawn in "whole" from step 4`,
  vessel: `is drawn in "whole" at step 5; in "duct" and "vessels" it is each panel's`,
  bend: IN("rounds"),
  chart: IN("rounds"),
  withADH: IN("duct"),
  withoutADH: IN("duct"),
  hairpin: IN("vessels"),
  straight: IN("vessels"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "whole" the loop, the duct and the vessels in one picture; "rounds" the gradient built up from an even start; "duct" the collecting duct, with ADH and without; "vessels" why blood doesn't wash the salt away. */
  shows: z.enum(LOOP_VIEWS).default("whole"),
  /** "whole": 0 the puzzle, 1 salt pumped out, 2 water drawn out, 3 the gradient, 4 the duct, 5 the blood. "duct": 0 in, 1 past the cortex, 2 the outer medulla, 3 the tip. "vessels": 0 in, 1 the bottom, 2 out. The last unless given. */
  step: z.number().optional(),
  /** "rounds": how many, 0 to 24. A round's first half moves the fluid on, and its second is the limbs at work. */
  rounds: z.number().default(ROUNDS),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): LoopBuild {
  const last = LAST_OF[p.shows];
  const step = p.step ?? last;
  if (p.shows === "rounds" && p.step !== undefined) {
    throw new RenderError(
      `"shows": "rounds" goes by "rounds", from 0 to ${ROUNDS}, and has no "step"`,
      "step",
    );
  }
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  if (p.rounds < 0 || p.rounds > ROUNDS) {
    throw new RenderError(
      `"rounds" goes from 0 to ${ROUNDS}, and not ${p.rounds}`,
      "rounds",
    );
  }
  return {
    shows: p.shows,
    step,
    rounds: p.rounds,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const LoopOfHenle = component({
  describe:
    "How the kidney concentrates urine: the loop of Henle, the gradient it builds round by round (the countercurrent multiplier), the collecting duct with ADH and without, and the vasa recta.",
  props,
  presets: "asset",
  render: (p: Props) => drawLoop(buildOf(p)),
  anchors: (p: Props) => loopAnchors(buildOf(p)),
  bounds: () => LOOP_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawLoop(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
