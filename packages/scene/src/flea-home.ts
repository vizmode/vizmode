/**
 * A flea's home, cut through: a cat standing on a carpet, seen from the
 * side, low down, between its foreleg and its hind leg, with an adult
 * flea in the fur of its belly, head to the skin; the carpet under it,
 * where the flea's eggs fall and its larvae and pupae live; and under
 * them, how long each stage lasts. None is to scale: a flea is about
 * 2 mm long.
 *
 * Of the twenty fleas drawn, one is an adult on the pet and nineteen are
 * eggs, larvae and pupae, as the adults on the pet are about 5% of a
 * home's fleas (Little and Starkey, Today's Veterinary Practice, 2012).
 * How the nineteen divide among eggs, larvae and pupae is judged.
 *
 * "treat" counts what treating only the pet does: by 1 the adult on it
 * is killed and the eggs it had laid have reached the carpet, where
 * nothing is touched, and by 1.5 it has dropped off; from 1 warmth and
 * a step's pressure bring adults out of three cocoons, which no
 * treatment reached, and by 2 they have jumped into the cat's fur (UC IPM
 * Pest Notes 7419: warmth and the pressure of walking or vacuuming bring
 * them out, and they go on emerging for about two weeks after a spray,
 * which doesn't kill pupae).
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, line, path, polygon, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import {
  CARPET,
  drawBristled,
  drawCocoon,
  FLEA_DIRT,
  type Young,
} from "./insect-stages.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** How long each stage lasts, in days, shortest (warm and damp) to longest. */
export interface StageDays {
  readonly egg: readonly [number, number];
  readonly larva: readonly [number, number];
  readonly pupa: readonly [number, number];
  readonly adult: readonly [number, number];
}

/**
 * An adult drawn at a length, its center at [0, 0] and its back up,
 * facing right, turned by `turn` degrees counterclockwise.
 */
export type AdultOf = (key: string, length: number, turn: number) => Element[];

/** The box: the cat, the carpet and the stages' days under them. */
export const HOME_BOUNDS = [-7.7, -4.55, 7.7, 3.95] as const;
const [X0, , X1, Y1] = HOME_BOUNDS;
const W = X1 - X0;

/** The carpet's backing; the cat's paws stand on it. */
export const HOME_FLOOR = -1.75;
const FLOOR = HOME_FLOOR;
const PILE = 0.85;
/**
 * The cat, the library's: its coat, its belly, its stripes. Its legs
 * stand 8.6 apart and its belly is 3.6 over the carpet at its lowest, as
 * the library's cat stands (its belly a little under half the gap
 * between its legs), its belly sagging a little between them.
 */
const COAT = "#9a8b78";
const BELLY = "#d9cfc0";
const STRIPE = "#4a3f35";
const FORE = 4.3;
const HIND = -4.3;
/** How long the fur of its belly hangs. */
export const FUR = 0.65;

/** The cat's skin along its underside, at x: its belly between its legs. */
export function bellyAt(x: number): number {
  const u = (x - 0.6) / 4.6;
  // Behind the hind leg it curves up into the rump.
  const r = Math.max(0, (HIND - 1.1 - x) / 2.1);
  return 2.3 - 0.4 * Math.max(0, 1 - u * u) + 1.3 * r * r;
}

const INK = "#c9d1da";
const AXIS_COLOR = "#8a8f98";
/** A stage's bar, solid while warm and damp and pale on to its longest. */
const BAR = "#b9c3cd";
const PALE = 0.35;
/** The adult's bar, in its own color. */
const ADULT_COLOR = "#a0582a";
/** An adult's length, a larva's and a cocoon's. */
const ADULT = 0.8;
const LARVA = 0.95;
const COCOON = 0.8;
/** The timeline: its axis, its first row, and a day's width. */
const AXIS_Y = -4.05;
const AXIS_X = -5.2;
const DAYS_SHOWN = 42;
const DAY = 8 / DAYS_SHOWN;
const ROW = 0.4;

type Kind = "egg" | "larva" | "pupa";

/**
 * The young in the carpet, from the left, in three runs, behind the hind
 * paw, between the paws and before the forepaw: sixteen, with the three
 * eggs falling from the cat nineteen.
 */
const RUNS: readonly (readonly [number, number, readonly Kind[]])[] = [
  [X0 + 0.2, HIND - 0.75, ["larva", "egg", "larva"]],
  [
    HIND + 0.75,
    FORE - 0.75,
    [
      "egg",
      "pupa",
      "larva",
      "egg",
      "pupa",
      "larva",
      "egg",
      "pupa",
      "larva",
      "egg",
    ],
  ],
  [FORE + 0.75, X1 - 0.2, ["egg", "pupa", "larva"]],
];

const widthOf = (k: Kind): number =>
  k === "egg" ? 0.26 : k === "larva" ? LARVA : COCOON;

/** Each one's kind and x, spread evenly along its run. */
const IN_CARPET: readonly (readonly [Kind, number])[] = RUNS.flatMap(
  ([from, to, kinds]) => {
    const total = kinds.reduce((s, k) => s + widthOf(k), 0);
    const gap = (to - from - total) / (kinds.length + 1);
    let x = from + gap;
    return kinds.map((k): [Kind, number] => {
      const at = x + widthOf(k) / 2;
      x += widthOf(k) + gap;
      return [k, at];
    });
  },
);

/** The cocoons whose adults come out by treat 2, and where in the fur each lands. */
const EMERGING: readonly (readonly [number, number])[] = [
  [4, -2.4],
  [7, 0.7],
  [10, 2.5],
];

/** Where the adult on the cat clings, before it is treated. */
const ON_PET_X = -0.8;

/**
 * The eggs falling from the cat's fur: where each starts, how far it has
 * already fallen at treat 0, and where in the carpet it lands.
 */
const FALLING: readonly (readonly [number, number, number])[] = [
  [-1.5, 0, -1.9],
  [1.6, 0.4, 1.35],
  [-0.1, 0.75, -0.35],
];

/** A clinging flea's center, in the fur at x, its head just under the skin. */
const inFur = (x: number): Vec => [x, bellyAt(x) - 0.2 - ADULT / 2];

const egg = (key: string, at: Vec, color: string): Element =>
  ellipse(0.13, 0.08, {
    key,
    at: [at[0], at[1] + 0.08],
    fill: color,
    stroke: toned(color, -0.25),
    width: 0.012,
  });

/** A row of fibers of the carpet, standing up from its backing. */
function pile(
  key: string,
  n: number,
  height: number,
  color: string,
  phase: number,
): Element {
  return group(
    { key },
    Array.from({ length: n }, (_, i) => {
      const x = X0 + ((i + phase) / n) * W;
      const h = height * (1 + 0.15 * libm.sin(i * 2.7 + phase));
      const sway = 0.25 * height * libm.sin(i * 1.3 + 3 * phase);
      return path(
        P.smooth([
          [x, FLOOR],
          [x + 0.3 * sway, FLOOR + 0.5 * h],
          [x + sway, FLOOR + h],
        ]),
        {
          key: `${key}${i}`,
          color: toned(color, 0.1 * libm.sin(i * 3.3 + phase)),
          width: 0.035,
          cap: "round",
        },
      );
    }),
  );
}

/** The carpet, cut through, with the flea dirt among its fibers. */
const carpetOf = (): Element[] => [
  group({ key: "carpet" }, [
    polygon(
      [
        [X0, FLOOR - 0.2],
        [X1, FLOOR - 0.2],
        [X1, FLOOR],
        [X0, FLOOR],
      ],
      { key: "backing", fill: toned(CARPET, -0.3), stroke: null },
    ),
    pile("pile", 60, PILE, toned(CARPET, -0.12), 0),
  ]),
  group(
    { key: "fleaDirt" },
    Array.from({ length: 18 }, (_, i) =>
      ellipse(0.05, 0.03, {
        key: `d${i}`,
        at: [
          X0 + ((i + 0.5) / 18) * W + 0.2 * libm.sin(i * 5.1),
          FLOOR + 0.035,
        ],
        rotate: 30 * libm.sin(i * 2.2),
        fill: FLEA_DIRT,
        stroke: null,
      }),
    ),
  ),
];

/** A leg, a thick stroke down its middle, and its paw on the carpet. */
function legOf(key: string, bones: readonly Vec[], width: number): Element {
  const foot = bones[bones.length - 1]!;
  return group({ key }, [
    path(P.smooth(bones), {
      key: "leg",
      color: COAT,
      width,
      cap: "round",
      join: "round",
      fill: null,
    }),
    ...[0.35, 0.55, 0.75].map((t, i) => {
      // A stripe across the leg, where it is a share of the way down.
      const k = Math.min(bones.length - 2, Math.floor(t * (bones.length - 1)));
      const a = bones[k]!;
      const b = bones[k + 1]!;
      const f = t * (bones.length - 1) - k;
      const c: Vec = [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
      return line(
        [c[0] - 0.42 * width, c[1] + 0.06],
        [c[0] + 0.42 * width, c[1] - 0.06],
        {
          key: `stripe${i}`,
          color: STRIPE,
          width: 0.14,
          cap: "round",
        },
      );
    }),
    ellipse(0.62, 0.27, {
      key: "paw",
      at: [foot[0] + 0.12, FLOOR + 0.27],
      fill: COAT,
      stroke: null,
    }),
    ...[-0.25, 0.05, 0.35].map((dx, i) =>
      line(
        [foot[0] + 0.12 + dx, FLOOR + 0.1],
        [foot[0] + 0.12 + dx, FLOOR + 0.26],
        {
          key: `toe${i}`,
          color: toned(COAT, -0.25),
          width: 0.03,
          cap: "round",
        },
      ),
    ),
  ]);
}

/**
 * The cat, cropped by the drawing's edges: its body above its belly's
 * curve, striped, its belly pale, a foreleg and a hind leg down to their
 * paws on the carpet, and the fur of its belly hanging down.
 */
function catOf(behind: readonly Element[], front: readonly Element[]): Element {
  const n = 60;
  const under = Array.from({ length: n + 1 }, (_, i): Vec => {
    const x = X0 - 0.2 + ((W + 0.4) * i) / n;
    return [x, bellyAt(x)];
  });
  const top = Y1 + 0.3;
  const body = polygon([...under, [X1 + 0.2, top], [X0 - 0.2, top]], {
    key: "body",
    fill: COAT,
    stroke: null,
  });
  const between = under.filter(([x]) => x > HIND + 0.2 && x < FORE - 0.2);
  const pale = polygon(
    [
      ...between,
      ...between
        .map(([x, y]): Vec => {
          // Thinning to nothing at the legs.
          const u = (2 * (x - HIND - 0.2)) / (FORE - HIND - 0.4) - 1;
          return [x, y + 0.42 * (1 - u * u * u * u)];
        })
        .reverse(),
    ],
    { key: "bellyFur", fill: BELLY, stroke: null },
  );
  const stripes = [-6.2, -2.6, -0.9, 0.8, 2.5, 5.6].map((x, i) =>
    path(
      P.smooth([
        [x - 0.3, top],
        [x, (top + bellyAt(x)) / 2 + 0.3],
        [x + 0.25, bellyAt(x) + 0.75],
      ]),
      {
        key: `stripe${i}`,
        color: STRIPE,
        width: 0.3,
        cap: "round",
        fill: null,
      },
    ),
  );
  const hair = (x: number, i: number, front: boolean) => {
    const y0 = bellyAt(x) + 0.05;
    const h = FUR * (front ? 0.7 : 1) * (1 + 0.12 * libm.sin(i * 2.3));
    const sway = 0.12 * libm.sin(i * 1.7 + (front ? 1 : 0));
    return path(
      P.smooth([
        [x, y0],
        [x + 0.4 * sway, y0 - 0.5 * h],
        [x + sway, y0 - h],
      ]),
      {
        key: `h${i}`,
        color: toned(BELLY, front ? 0.04 : -0.1 + 0.06 * libm.sin(i * 3.1)),
        width: 0.035,
        cap: "round",
      },
    );
  };
  const span = (n: number, phase: number) =>
    Array.from(
      { length: n },
      (_, i) => HIND + 0.75 + ((FORE - HIND - 1.5) * (i + phase)) / n,
    );
  return group({ key: "cat", clip: HOME_BOUNDS }, [
    // The thigh, broad where it meets the body, over the hind leg's top.
    path(
      P.smooth([
        [HIND - 0.5, bellyAt(HIND) + 0.5],
        [HIND - 0.1, 1.9],
        [HIND + 0.3, 1.15],
      ]),
      { key: "thigh", color: COAT, width: 1.7, cap: "round", fill: null },
    ),
    legOf(
      "catHindLeg",
      [
        [HIND + 0.2, 1.6],
        [HIND + 0.35, 1.1],
        [HIND - 0.55, -0.05],
        [HIND - 0.1, FLOOR + 0.35],
      ],
      0.95,
    ),
    legOf(
      "catForeleg",
      [
        [FORE, bellyAt(FORE) + 0.6],
        [FORE + 0.05, 0.6],
        [FORE + 0.05, FLOOR + 0.35],
      ],
      0.95,
    ),
    path(
      P.smooth([
        // Its root is inside the rump, which is drawn over it.
        [X0 + 0.25, 3.9],
        [X0 + 0.5, 2.0],
        [X0 + 0.45, 0.4],
        [X0 + 0.95, -0.35],
      ]),
      { key: "tail", color: COAT, width: 0.5, cap: "round", fill: null },
    ),
    ...[1.6, 0.9, 0.2].map((ty, i) =>
      line([X0 + 0.2, ty + 0.1], [X0 + 0.75, ty - 0.1], {
        key: `tailStripe${i}`,
        color: STRIPE,
        width: 0.13,
        cap: "round",
      }),
    ),
    group({ key: "petCoat" }, [body, pale, ...stripes]),
    group(
      { key: "fur" },
      span(46, 0).map((x, i) => hair(x, i, false)),
    ),
    ...behind,
    group(
      { key: "furFront" },
      span(12, 0.4).map((x, i) => hair(x, i, true)),
    ),
    ...front,
  ]);
}

const word = (
  key: string,
  s: string,
  at: Vec,
  align: "left" | "center" | "right" = "left",
): Element =>
  text(s, { key, at, size: 0.27, fill: INK, align, valign: "middle" });

/** How long a stage lasts, in words. */
function daysSaid([lo, hi]: readonly [number, number]): string {
  if (hi >= 60) {
    return `${lo} days to ${Math.round(hi / 30.4)} months`;
  }
  return `${lo} to ${hi} days`;
}

const ROWS: readonly ("egg" | "larva" | "pupa" | "adult")[] = [
  "egg",
  "larva",
  "pupa",
  "adult",
];

const rowY = (i: number): number => AXIS_Y + 0.42 + (ROWS.length - 1 - i) * ROW;

/**
 * How long each stage lasts, a row a stage on one scale of days: solid
 * as far as the shortest time, when it is warm and damp, and pale on to
 * the longest; the pupa's runs off the end, as it can wait months in its
 * cocoon. The adult's, on the pet, is in its own color, outside the key.
 */
function timelineOf(y: Young, days: StageDays, adult: AdultOf): Element[] {
  const x = (d: number) => AXIS_X + Math.min(d, DAYS_SHOWN) * DAY;
  const end = x(DAYS_SHOWN);
  const icon = (stage: (typeof ROWS)[number]): Element[] =>
    stage === "egg"
      ? [egg("e", [0, -0.06], y.eggColor)]
      : stage === "larva"
        ? drawBristled(y, 0.6, 0, undefined)
        : stage === "pupa"
          ? drawCocoon(y, 0.5, undefined)
          : adult("adult", 0.55, 0);
  const h = 0.24;
  const bar = (a: number, b: number, pale: boolean, key: string, fill = BAR) =>
    polygon(
      [
        [x(a), -h / 2],
        [x(b), -h / 2],
        [x(b), h / 2],
        [x(a), h / 2],
      ],
      { key, fill, stroke: null, opacity: pale ? PALE : 1 },
    );
  const bars = group(
    { key: "bars" },
    ROWS.map((stage, i) => {
      const [lo, hi] = days[stage];
      return group({ key: `${stage}Days`, at: [0, rowY(i)] }, [
        group(
          { key: "icon", at: [AXIS_X - 0.55, -0.1], trueColor: true },
          icon(stage),
        ),
        // An adult lives on the pet, always warm: its days are its own,
        // in its own color, and not the key's.
        ...(stage === "adult"
          ? [
              group({ key: "own", trueColor: true }, [
                bar(0, lo, false, "warm", ADULT_COLOR),
                bar(lo, hi, true, "cool", ADULT_COLOR),
              ]),
            ]
          : [bar(0, lo, false, "warm"), bar(lo, hi, true, "cool")]),
        ...(hi > DAYS_SHOWN
          ? [
              polygon(
                [
                  [end, 0.2],
                  [end + 0.28, 0],
                  [end, -0.2],
                ],
                { key: "months", fill: BAR, stroke: null, opacity: PALE },
              ),
            ]
          : []),
      ]);
    }),
  );
  const swatch = (key: string, y0: number, opacity: number) =>
    polygon(
      [
        [0, y0 - 0.1],
        [0.4, y0 - 0.1],
        [0.4, y0 + 0.1],
        [0, y0 + 0.1],
      ],
      { key, fill: BAR, stroke: null, opacity },
    );
  const legend = group({ key: "legend", at: [3.4, rowY(0)] }, [
    swatch("warmSwatch", 0, 1),
    swatch("coolSwatch", -0.4, PALE),
    word("warmWord", "warm and damp", [0.55, 0]),
    word("coolWord", "cooler or drier", [0.55, -0.4]),
  ]);
  const tick = (d: number, said: string) => [
    line([x(d), AXIS_Y], [x(d), AXIS_Y - 0.1], {
      key: `t${d}`,
      color: AXIS_COLOR,
      width: 0.02,
    }),
    word(`w${d}`, said, [x(d), AXIS_Y - 0.3], "center"),
  ];
  return [
    group({ key: "timeline" }, [
      line([AXIS_X, AXIS_Y], [end, AXIS_Y], {
        key: "axis",
        color: AXIS_COLOR,
        width: 0.025,
      }),
      ...tick(0, "0"),
      ...tick(14, "2 weeks"),
      ...tick(28, "4 weeks"),
      ...tick(42, "6 weeks"),
      bars,
      group(
        { key: "ranges" },
        ROWS.map((stage, i) => {
          const hi = days[stage][1];
          const said = daysSaid(days[stage]);
          return word(
            `${stage}Range`,
            stage === "adult" ? `${said}, on the pet` : said,
            [x(hi) + (hi > DAYS_SHOWN ? 0.45 : 0.15), rowY(i)],
          );
        }),
      ),
      legend,
    ]),
  ];
}

/** Where an adult out of its cocoon is, its center, as it leaps to the cat. */
export function leaping(k: number, out: number): Vec {
  const [i, landX] = EMERGING[k]!;
  const [landed, landY] = inFur(landX);
  return [
    lerp(IN_CARPET[i]![1], landed, out),
    lerp(FLOOR + 0.25, landY, out) + 0.6 * libm.sin(Math.PI * out),
  ];
}

/**
 * Where the adult on the pet is: in the fur, and dropped, 0 to 1, onto
 * what lies in the carpet under it.
 */
function onPetAt(drop: number): Vec {
  const [x, y] = inFur(ON_PET_X);
  return [lerp(x, ON_PET_X + 0.3, drop), lerp(y, FLOOR + 0.26, drop)];
}

/** Where each egg falling from the fur is at a count. */
export function fallingAt(i: number, treat: number): Vec {
  const [x0, done, to] = FALLING[i]!;
  const t = done + (1 - done) * smoothstep(clamp(treat));
  const top = bellyAt(x0) - 0.35;
  return [lerp(x0, to, t), lerp(top, FLOOR + 0.02, t)];
}

/**
 * The home, the cat over the carpet, with "treat" from 0 to 2, and the
 * stages' days under them when the species gives them.
 */
export function drawHome(
  y: Young,
  treat: number,
  adult: AdultOf,
  days: StageDays | undefined,
): Element[] {
  const killed = smoothstep(clamp(treat));
  const drop = smoothstep(clamp(2 * (treat - 1)));
  const out = smoothstep(clamp(treat - 1));
  // The adult in the cat's fur, head to its skin; treated, it dies, and
  // between 1 and 1.5 drops off onto the carpet, on its back.
  const onPet = group({ key: "onPet" }, [
    group(
      {
        key: "biting",
        at: onPetAt(drop),
        opacity: lerp(1, 0.55, killed),
      },
      adult("flea", ADULT, lerp(90, 180, drop)),
    ),
  ]);
  const falling = group(
    { key: "falling" },
    FALLING.map((_, i) => egg(`e${i}`, fallingAt(i, treat), y.eggColor)),
  );
  const young = IN_CARPET.map(([kind, x0], i) => {
    if (kind === "egg") {
      return egg(`egg${i}`, [x0, FLOOR + 0.02], y.eggColor);
    }
    const opened = EMERGING.some(([k]) => k === i) ? out : 0;
    return group(
      {
        key: `${kind}${i}`,
        at: [x0, FLOOR + 0.02],
        ...(i % 3 === 0 ? { scale: [-1, 1] as Vec } : {}),
        opacity: lerp(1, 0.5, opened),
      },
      kind === "larva"
        ? drawBristled(y, LARVA, 0, undefined)
        : drawCocoon(y, COCOON, undefined),
    );
  });
  // Warmth and a step's pressure, felt through the carpet over the cocoons.
  const stirring = clamp(4 * out) * (1 - smoothstep(clamp((treat - 1.7) * 4)));
  const stir = group(
    { key: "stir", opacity: stirring },
    EMERGING.map(([i], k) =>
      path(
        P.smooth(
          Array.from({ length: 9 }, (_, j): Vec => [
            IN_CARPET[i]![1] - 0.4 + j * 0.1,
            FLOOR + PILE + 0.3 + 0.06 * libm.sin(j * 1.9),
          ]),
        ),
        { key: `w${k}`, color: "#d08a3a", width: 0.035, fill: null },
      ),
    ),
  );
  // The adults that come out, each leaping from its cocoon into the fur,
  // turning head up as it lands.
  const emerging = group(
    { key: "emerging", opacity: out > 0 ? 1 : 0 },
    EMERGING.map((_, k) =>
      group(
        { key: `new${k}`, at: leaping(k, out) },
        adult("flea", ADULT, 90 * out),
      ),
    ),
  );
  return [
    group({ key: "fleaHome", trueColor: true }, [
      ...carpetOf(),
      group({ key: "young" }, young),
      pile("pileFront", 16, 0.3, toned(CARPET, 0.1), 0.3),
      stir,
      catOf([onPet, emerging], []),
      falling,
    ]),
    ...(days === undefined ? [] : timelineOf(y, days, adult)),
  ];
}

/** Where to point a label, in the home's coordinates. */
export function homeAnchors(
  treat: number,
  days: StageDays | undefined,
): Record<string, Vec> {
  const first = (k: Kind) => IN_CARPET.find(([kind]) => kind === k)![1];
  const drop = smoothstep(clamp(2 * (treat - 1)));
  return {
    petCoat: [-1.6, bellyAt(-1.6) + 1.2],
    onPet: onPetAt(drop),
    ...(treat < 1 ? { falling: fallingAt(0, treat) } : {}),
    carpet: [X0 + 0.1, FLOOR + 0.6],
    egg: [first("egg"), FLOOR + 0.12],
    larvaBody: [first("larva"), FLOOR + 0.12],
    cocoon: [first("pupa"), FLOOR + 0.3],
    ...(treat > 1
      ? { emerging: leaping(1, smoothstep(clamp(treat - 1))) }
      : {}),
    ...(treat > 1 && treat < 1.9
      ? { stir: [IN_CARPET[EMERGING[1]![0]]![1], FLOOR + PILE + 0.3] as Vec }
      : {}),
    ...(days === undefined
      ? {}
      : {
          timeline: [AXIS_X + 4, AXIS_Y] as Vec,
          ...Object.fromEntries(
            ROWS.map((stage, i): [string, Vec] => [
              `${stage}Days`,
              [AXIS_X + Math.min(days[stage][0], DAYS_SHOWN) * DAY, rowY(i)],
            ]),
          ),
        }),
  };
}
