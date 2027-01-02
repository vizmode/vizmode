/**
 * The things Magnetism is drawn with (magnetism.ts), as they look: a bar
 * magnet, iron filings, a compass, a coil and the bolt inside it, iron seen
 * close with its patches, and the machine that is a motor or a generator.
 * Lines and filings come worked out from magnet-model.ts; nothing here
 * decides where a field goes. All is lit from the upper left.
 */

import { dots, facets, strokes } from "./cell-geom.ts";
import { lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { TINT, beads, battery, wire } from "./electric-art.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import { cos, sin } from "./libm.ts";
import type { Bar, Filing } from "./magnet-model.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { patch } from "./storm-cloud.ts";

export const POLE = {
  north: "#c8453b",
  northLit: "#e88a7c",
  northDark: "#8f2a24",
  south: "#3b6fa8",
  southLit: "#8db4dc",
  southDark: "#264a74",
  iron: "#8d97a1",
  ironLit: "#c9d1d8",
  ironDark: "#5a646e",
  push: "#d9822b",
  other: "#3f8f86",
  otherLit: "#a6dad3",
  otherDark: "#235a54",
} as const;
const TAU = 2 * Math.PI;

/** A shape given a rim, as two: the rim's line, and the shape over it. */
export const rimmed = (e: Element, color: string, width: number): Element[] => [
  {
    ...e,
    key: `${e.key}Rim`,
    fill: null,
    stroke: color,
    width: 2 * width,
    join: "round",
  } as Element,
  e,
];

// ----- Magnets --------------------------------------------------------------------------------------------

/** A bar magnet on its axis, its poles painted and lettered. */
export const barMagnet = (
  key: string,
  { x, long, half, way }: Bar,
  y = 0,
  k = 1,
  letters = true,
): Element[] => {
  const [a, b] = [(x - long / 2) * k, (x + long / 2) * k];
  const h = half * k;
  const mid = (a + b) / 2;
  const side = (p: number, q: number, north: boolean, name: string): Element =>
    path(P.rect(p, y - h, q - p, 2 * h), {
      fill: linear(
        [0, y + h],
        [0, y - h],
        north
          ? [
              [0, POLE.northLit],
              [0.18, POLE.north],
              [0.72, POLE.north],
              [1, POLE.northDark],
            ]
          : [
              [0, POLE.southLit],
              [0.18, POLE.south],
              [0.72, POLE.south],
              [1, POLE.southDark],
            ],
      ),
      stroke: null,
      key: name,
    });
  const size = Math.max(0.24, Math.min(1.05 * h, 0.52));
  const inset = Math.min(0.22 * (b - a), 0.5);
  return [
    group({ key }, [
      side(a, mid, way === -1, "leftHalf"),
      side(mid, b, way === 1, "rightHalf"),
      path(
        P.polyline([
          [a + 0.04, y + 0.84 * h],
          [b - 0.04, y + 0.84 * h],
        ]),
        {
          fill: null,
          stroke: "#ffffff",
          width: 0.07 * h,
          cap: "round",
          opacity: 0.5,
          key: "shine",
        },
      ),
      ...(letters
        ? [
            word(
              "leftIs",
              way === 1 ? "S" : "N",
              [a + inset, y - 0.35 * size],
              size,
              "center",
              "#ffffff",
            ),
            word(
              "rightIs",
              way === 1 ? "N" : "S",
              [b - inset, y - 0.35 * size],
              size,
              "center",
              "#ffffff",
            ),
          ]
        : []),
    ]),
  ];
};

// ----- A field --------------------------------------------------------------------------------------------

/** Iron filings, each turned so far from how it fell to how the field runs. */
export const filings = (
  key: string,
  all: readonly Filing[],
  turned: number,
  at: (p: Vec) => Vec,
  long = 0.17,
): Element =>
  strokes(
    all.map((f) => {
      const [x, y] = at(f.at);
      const a = lerp(f.lay, f.turned, clamp(turned));
      const [dx, dy] = [(long / 2) * cos(a), (long / 2) * sin(a)];
      return [
        [x - dx, y - dy],
        [x + dx, y + dy],
      ];
    }),
    "#4b535b",
    0.036,
    { key },
  );
/** A head that points along a line at one of its points. */
const headAt = ([x, y]: Vec, [dx, dy]: Vec, r: number): Vec[] => {
  const long = Math.max(1e-9, Math.hypot(dx, dy));
  const [ux, uy] = [dx / long, dy / long];
  return [
    [x + r * ux, y + r * uy],
    [x - 0.8 * r * ux - 0.62 * r * uy, y - 0.8 * r * uy + 0.62 * r * ux],
    [x - 0.45 * r * ux, y - 0.45 * r * uy],
    [x - 0.8 * r * ux + 0.62 * r * uy, y - 0.8 * r * uy - 0.62 * r * ux],
  ];
};
type Box4 = readonly [x0: number, y0: number, x1: number, y1: number];
/** What of some lines is inside a box, each cut where it crosses the box's edge. */
export function cutTo(
  all: readonly (readonly Vec[])[],
  [x0, y0, x1, y1]: Box4,
): Vec[][] {
  const out: Vec[][] = [];
  for (const l of all) {
    let run: Vec[] = [];
    for (let i = 1; i < l.length; i++) {
      const [[ax, ay], [bx, by]] = [l[i - 1]!, l[i]!];
      // The share of this piece that is inside, from where to where.
      let [from, to] = [0, 1];
      for (const [a, b, low, high] of [
        [ax, bx, x0, x1],
        [ay, by, y0, y1],
      ] as const) {
        const d = b - a;
        if (Math.abs(d) < 1e-12) {
          if (a < low || a > high) {
            to = -1;
          }
          continue;
        }
        const [p, q] = [(low - a) / d, (high - a) / d];
        from = Math.max(from, Math.min(p, q));
        to = Math.min(to, Math.max(p, q));
      }
      if (to <= from) {
        continue;
      }
      const at = (t: number): Vec => [lerp(ax, bx, t), lerp(ay, by, t)];
      if (run.length === 0 || from > 0) {
        run = [at(from)];
        out.push(run);
      }
      run.push(at(to));
      if (to < 1) {
        run = [];
      }
    }
  }
  return out.filter((l) => l.length > 2);
}
/** Field lines, with heads that say which way a compass's north end would point. `plain` says where no head goes. */
export const fieldLines = (
  key: string,
  whole: readonly (readonly Vec[])[],
  color: string,
  {
    within,
    width = 0.035,
    head = 0.12,
    apart = 2.3,
    plain = () => false,
  }: {
    /** The box they are cut to. */
    readonly within?: Box4;
    readonly width?: number;
    readonly head?: number;
    readonly apart?: number;
    readonly plain?: (p: Vec) => boolean;
  } = {},
): Element[] => {
  const all = within === undefined ? whole : cutTo(whole, within);
  const edge = ([x, y]: Vec): boolean =>
    within !== undefined &&
    Math.min(x - within[0], y - within[1], within[2] - x, within[3] - y) <
      1.2 * head;
  const heads: Vec[][] = [];
  for (const l of all) {
    const sums = [0];
    for (let i = 1; i < l.length; i++) {
      sums.push(
        sums[i - 1]! +
          Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]),
      );
    }
    const far = sums.at(-1)!;
    const n = Math.max(1, Math.round(far / apart));
    for (let j = 0; j < n; j++) {
      const i = sums.findIndex((s) => s >= (far * (j + 0.5)) / n);
      if (i > 0 && !plain(l[i]!) && !edge(l[i]!)) {
        heads.push(
          headAt(
            l[i]!,
            [l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]],
            head,
          ),
        );
      }
    }
  }
  return [
    group({ key }, [
      path(
        all.flatMap((l) => {
          // Every third point is enough for a smooth one; both ends stay.
          const some = l.filter((_, i) => i % 3 === 0 || i === l.length - 1);
          return some.length < 3 ? P.polyline(some) : P.smooth(some);
        }),
        {
          fill: null,
          stroke: color,
          width,
          cap: "round",
          join: "round",
          key: "lines",
        },
      ),
      ...(heads.length === 0 ? [] : [facets(heads, color, { key: "heads" })]),
    ]),
  ];
};

// ----- A compass ------------------------------------------------------------------------------------------

/** A compass lying flat, its needle so many degrees to the left of the top. */
export const compass = (
  key: string,
  [x, y]: Vec,
  r: number,
  turn: number,
  /** The letters it has. */
  letters = "NESW",
): Element[] => {
  const a = ((90 + turn) * Math.PI) / 180;
  const at = (along: number, across: number): Vec => [
    x + r * (along * cos(a) - across * sin(a)),
    y + r * (along * sin(a) + across * cos(a)),
  ];
  // Longer where no letter is in its way.
  const long = letters.includes("N") ? 0.46 : 0.66;
  return [
    group({ key }, [
      path(P.circle(x, y, r), {
        fill: linear(
          [x - r, y + r],
          [x + r, y - r],
          ["#f3dfa6", "#c09a4c", "#7d5f27"],
        ),
        stroke: null,
        key: "case",
      }),
      path(P.circle(x, y, 0.86 * r), {
        fill: radial([x, y], 0.9 * r, ["#fffdf6", "#f4eee0", "#d9cfb9"]),
        stroke: null,
        key: "card",
      }),
      path(
        Array.from({ length: 24 }, (_, i) => {
          const t = (TAU * i) / 24;
          const far = i % 6 === 0 ? 0.74 : 0.77;
          return P.polyline([
            [x + far * r * cos(t), y + far * r * sin(t)],
            [x + 0.82 * r * cos(t), y + 0.82 * r * sin(t)],
          ]);
        }).flat(),
        {
          fill: null,
          stroke: "#6d6250",
          width: 0.02 * r,
          cap: "round",
          key: "ticks",
        },
      ),
      ...(
        [
          ["N", 0, 0.58],
          ["E", 0.58, 0],
          ["S", 0, -0.58],
          ["W", -0.58, 0],
        ] as const
      )
        .filter(([s]) => letters.includes(s))
        .map(([s, dx, dy]) =>
          word(
            `mark${s}`,
            s,
            [x + dx * r, y + dy * r - 0.09 * r],
            Math.max(0.24, 0.22 * r),
            "center",
            "#4a4438",
          ),
        ),
      patch([[at(long, 0), at(0, 0.09), at(0, -0.09)]], POLE.north, {
        key: "northEnd",
      }),
      patch([[at(long, 0), at(0, 0.09), at(0, 0)]], POLE.northLit, {
        key: "northLit",
      }),
      patch([[at(-long, 0), at(0, 0.09), at(0, -0.09)]], POLE.ironLit, {
        key: "southEnd",
      }),
      patch([[at(-long, 0), at(0, 0), at(0, -0.09)]], POLE.ironDark, {
        key: "southDark",
      }),
      dots([[x, y, 0.06 * r]], "#4a4438", { key: "pin" }),
    ]),
  ];
};

// ----- A coil ---------------------------------------------------------------------------------------------

export interface Wound {
  readonly at: Vec;
  readonly long: number;
  readonly r: number;
  readonly turns: number;
}
/** Halves of a coil's turns: those behind what is inside it, and those in front. */
const halves = (
  { at: [x, y], long, r, turns }: Wound,
  front: boolean,
): Vec[][] =>
  Array.from({ length: turns }, (_, i) => {
    const pitch = long / turns;
    const x0 = x - long / 2 + pitch * (i + (front ? 0 : 0.5));
    return Array.from({ length: 13 }, (_, k): Vec => {
      const t = k / 12;
      const up = front ? t : 1 - t;
      return [
        x0 + 0.5 * pitch * t + (front ? -1 : 1) * 0.16 * r * sin(Math.PI * t),
        y - r * cos(Math.PI * up),
      ];
    });
  });
export const coilBehind = (key: string, c: Wound, wide: number): Element =>
  strokes(halves(c, false), TINT.copperDark, wide, { key });
export const coilInFront = (key: string, c: Wound, wide: number): Element[] =>
  wire(key, halves(c, true), wide);
/** Where a coil's wire begins and ends, at its bottom. */
export const coilEnds = ({
  at: [x, y],
  long,
  r,
}: Wound): readonly [Vec, Vec] => [
  [x - long / 2, y - r],
  [x + long / 2, y - r],
];
/** An iron bolt lying along a coil, its head at the left. */
export const bolt = (
  key: string,
  [x, y]: Vec,
  long: number,
  thick: number,
): Element[] => {
  const h = thick / 2;
  const metal = (k: number) =>
    linear(
      [0, y + k * h],
      [0, y - k * h],
      [
        [0, POLE.ironLit],
        [0.3, "#aeb7c0"],
        [1, POLE.ironDark],
      ],
    );
  const [a, b] = [x - long / 2, x + long / 2];
  return [
    group({ key }, [
      path(P.rect(a, y - h, long, thick, 0.06), {
        fill: metal(1),
        stroke: null,
        key: "shank",
      }),
      path(
        Array.from({ length: 9 }, (_, i) =>
          P.polyline([
            [b - 0.08 - 0.09 * i, y - h],
            [b - 0.12 - 0.09 * i, y + h],
          ]),
        ).flat(),
        { fill: null, stroke: POLE.ironDark, width: 0.022, key: "thread" },
      ),
      path(P.rect(a - 0.26, y - 1.75 * h, 0.3, 1.75 * thick, 0.05), {
        fill: metal(1.75),
        stroke: null,
        key: "boltHead",
      }),
    ]),
  ];
};
/** Paper clips hanging from a point, one from the next. */
export const clips = (
  key: string,
  [x, y]: Vec,
  many: number,
  k = 0.55,
): Element =>
  strokes(
    Array.from({ length: many }, (_, i) => {
      const lean = 0.12 * (hashed(i, 4) - 0.5);
      const put = ([u, v]: Vec): Vec => [
        x + k * (u + lean * v),
        y - k * (0.84 * i + v),
      ];
      const turn = (cx: number, cy: number, r: number, down: boolean): Vec[] =>
        Array.from({ length: 7 }, (_, j): Vec => {
          const a = (Math.PI * j) / 6;
          return [cx - r * cos(a), cy + (down ? 1 : -1) * r * sin(a)];
        });
      return [
        ...turn(0.02, 0.84, 0.15, true).toReversed(),
        ...turn(0.0, 0.16, 0.13, false),
        ...turn(0.03, 0.7, 0.1, true).toReversed(),
        [-0.07, 0.3] as Vec,
      ].map(put);
    }),
    "#8d97a1",
    0.05,
    { key },
  );

// ----- Inside iron ----------------------------------------------------------------------------------------

const WAYS = ["#e8b65c", "#8fbf8a", "#7fa9d6", "#c79bc4"] as const;
/** A slim arrow through a point, `long` from tail to tip, pointing `a` radians from the right. */
export const needleArrow = (
  [x, y]: Vec,
  long: number,
  a: number,
  wide = 0.07,
): Vec[] => {
  const h = wide / 2;
  const head = Math.min(0.5 * long, 3 * wide);
  return (
    [
      [-long / 2, h],
      [long / 2 - head, h],
      [long / 2 - head, 2.6 * h],
      [long / 2, 0],
      [long / 2 - head, -2.6 * h],
      [long / 2 - head, -h],
      [-long / 2, -h],
    ] as const
  ).map(([u, v]): Vec => [
    x + u * cos(a) - v * sin(a),
    y + u * sin(a) + v * cos(a),
  ]);
};
/** Iron in its patches: rows of them, each as wide as it is given, tinted by the way it points and with an arrow that says so. */
export const ironPatches = (
  key: string,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  rows: readonly {
    readonly ways: readonly number[];
    readonly widths: readonly number[];
  }[],
): Element[] => {
  const tall = (y1 - y0) / rows.length;
  const tiles: Vec[][][] = [[], [], [], []];
  const arrows: Vec[][] = [];
  for (const [r, { ways, widths }] of rows.entries()) {
    const top = y1 - r * tall;
    let x = x0;
    for (const [i, w] of widths.entries()) {
      const wide = w * (x1 - x0);
      // Walls lean, one way and then the other, and meet row to row.
      const lean = (k: number): number =>
        k === 0 || k === widths.length
          ? 0
          : Math.min(
              0.13,
              0.4 * (x1 - x0) * Math.min(widths[k - 1]!, widths[k]!),
            ) * ((k + r) % 2 === 0 ? 1 : -1);
      tiles[ways[i]!]!.push([
        [x - lean(i), top - tall],
        [x + wide - lean(i + 1), top - tall],
        [x + wide + lean(i + 1), top],
        [x + lean(i), top],
      ]);
      const upright = ways[i]! % 2 === 1;
      const long = upright ? 0.62 * tall : Math.min(0.72 * wide, 1.3 * tall);
      if (wide > 0.2) {
        arrows.push(
          needleArrow(
            [x + wide / 2, top - tall / 2],
            long,
            (ways[i]! * Math.PI) / 2,
            Math.min(0.09, 0.3 * wide, 0.3 * long),
          ),
        );
      }
      x += wide;
    }
  }
  return [
    group({ key }, [
      ...tiles.flatMap((t, i) =>
        t.length === 0 ? [] : [patch(t, WAYS[i]!, { key: `patches${i}` })],
      ),
      lines(
        tiles.flat().map((t) => [...t, t[0]!]),
        0.025,
        { key: "domainWalls", stroke: "#6f6658" },
      ),
      facets(arrows, "#2f2a26", { key: "ways" }),
    ]),
  ];
};
/** Atoms in rows, each with an arrow through it: its own small magnet. */
export const atoms = (
  key: string,
  at: readonly Vec[],
  r: number,
  ways: readonly (number | null)[],
  tint: readonly [dark: string, mid: string, light: string],
): Element[] => [
  group({ key }, [
    ...beads(
      "beads",
      at.map(([x, y]) => [x, y, r] as const),
      ...tint,
    ),
    ...(ways.every((w) => w === null)
      ? []
      : [
          facets(
            at.flatMap((p, i) =>
              ways[i] === null || ways[i] === undefined
                ? []
                : [needleArrow(p, 2.5 * r, ways[i], 0.3 * r)],
            ),
            "#2f2a26",
            { key: "ways" },
          ),
        ]),
  ]),
];
/** A hammer coming down from the right, its face's middle at a point. */
export const hammer = (key: string, [x, y]: Vec, k: number): Element[] => {
  const at = (u: number, v: number): Vec => {
    const a = 0.3;
    return [
      x + k * (u * cos(a) - v * sin(a)),
      y + k * (u * sin(a) + v * cos(a)),
    ];
  };
  return [
    group({ key }, [
      patch(
        [[at(0.2, 0.42), at(1.9, 0.36), at(1.9, 0.6), at(0.2, 0.62)]],
        linear(at(1, 0.62), at(1, 0.38), ["#d8b27a", "#9a713d"]),
        { key: "handle" },
      ),
      patch(
        [
          [
            at(-0.24, 0),
            at(0.24, 0),
            at(0.24, 0.2),
            at(0.18, 0.28),
            at(0.18, 0.8),
            at(0.06, 1.06),
            at(-0.06, 1.06),
            at(-0.18, 0.8),
            at(-0.18, 0.28),
            at(-0.24, 0.2),
          ],
        ],
        linear(at(-0.24, 0.5), at(0.24, 0.5), [
          [0, POLE.ironLit],
          [0.4, POLE.iron],
          [1, POLE.ironDark],
        ]),
        { key: "hammerHead" },
      ),
    ]),
  ];
};
/** A gas flame under something, its foot's middle at a point. */
export const flames = (
  key: string,
  [x, y]: Vec,
  wide: number,
  tall: number,
): Element[] => {
  const tongue = (cx: number, w: number, h: number): Vec[] => [
    [cx - w / 2, y],
    [cx - 0.52 * w, y + 0.3 * h],
    [cx - 0.16 * w, y + 0.66 * h],
    [cx, y + h],
    [cx + 0.16 * w, y + 0.66 * h],
    [cx + 0.52 * w, y + 0.3 * h],
    [cx + w / 2, y],
  ];
  const row = (k: number, color: string, name: string): Element =>
    path(
      Array.from({ length: 5 }, (_, i) =>
        P.smooth(
          tongue(
            x + wide * ((i + 0.5) / 5 - 0.5),
            (k * wide) / 5,
            k * tall * (0.82 + 0.18 * ((i * 2) % 3)),
          ),
          true,
        ),
      ).flat(),
      { fill: color, stroke: null, key: name },
    );
  return [
    group({ key }, [
      row(1, "#f08a2c", "outerFlame"),
      row(0.66, "#f9c84a", "midFlame"),
      row(0.34, "#fff3c4", "innerFlame"),
    ]),
  ];
};

// ----- The machine ----------------------------------------------------------------------------------------

/** What turns between two poles: a loop on a shaft that comes toward you. */
export interface Machine {
  readonly at: Vec;
  readonly k: number;
  /** How far the loop's plane is from the field, in radians, to the left. */
  readonly angle: number;
  /** The current in the loop, from -1 to 1: above 0 is the way the battery sends it at first. */
  readonly current: number;
  /** How clear the pushes on its two sides are. */
  readonly pushes: number;
  /** A ring cut in two, or two whole rings. */
  readonly rings: "split" | "whole";
  /** What its brushes lead to. */
  readonly ends: "battery" | "none";
  /** A handle on the shaft. */
  readonly crank: boolean;
}
/** Half the loop's width, half the gap, half a pole's height, and how far a pole goes back. */
const M = { loop: 1.14, gap: 1.96, tall: 1.0, out: 3.05, deep: 1 } as const;
const RING = { r: 0.3, from: 1.42, to: 1.86 } as const;
/** From the machine's own frame, x right, y up and z toward you, to the page. */
export const onPage =
  ({ at: [x, y], k }: Pick<Machine, "at" | "k">) =>
  ([u, v, w]: readonly [number, number, number]): Vec => [
    x + k * (u - 0.38 * w),
    y + k * (v - 0.3 * w),
  ];
/** A pole: a block lit from above, its face toward the loop hollowed by shading. */
const poleBlock = (key: string, m: Machine, north: boolean): Element => {
  const p = onPage(m);
  const s = north ? 1 : -1;
  const [near, far] = [s * M.gap, s * M.out];
  const [l, r] = [Math.min(near, far), Math.max(near, far)];
  const { tall: h, deep: d } = M;
  const [lit, hue, dark] = north
    ? [POLE.northLit, POLE.north, POLE.northDark]
    : [POLE.southLit, POLE.south, POLE.southDark];
  const middle = p([(l + r) / 2, 0, d]);
  return group({ key }, [
    patch([[p([l, h, d]), p([r, h, d]), p([r, h, -d]), p([l, h, -d])]], lit, {
      key: "blockTop",
    }),
    patch(
      [[p([r, -h, d]), p([r, -h, -d]), p([r, h, -d]), p([r, h, d])]],
      linear(p([r, h, 0]), p([r, -h, 0]), [mix(hue, dark, 0.35), dark]),
      { key: "blockSide" },
    ),
    patch(
      [[p([l, -h, d]), p([r, -h, d]), p([r, h, d]), p([l, h, d])]],
      linear(p([l, h, d]), p([l, -h, d]), [
        [0, hue],
        [1, mix(hue, dark, 0.55)],
      ]),
      { key: "blockFace" },
    ),
    word(
      "letter",
      north ? "N" : "S",
      [middle[0], middle[1] - 0.2 * m.k],
      0.58 * m.k,
      "center",
      "#ffffff",
    ),
  ]);
};
/** A round part of the shaft, from `z0` to `z1`, `r` thick. */
const drum = (
  m: Machine,
  key: string,
  z0: number,
  z1: number,
  r: number,
  colors: readonly [body: string, face: string],
): Element[] => {
  const p = onPage(m);
  const [a, b] = [p([0, 0, z0]), p([0, 0, z1])];
  return [
    path(P.polyline([a, b]), {
      fill: null,
      stroke: colors[0],
      width: 2 * r * m.k * 0.985,
      cap: "round",
      key,
    }),
    dots([[b[0], b[1], r * m.k]], colors[1], { key: `${key}Face` }),
  ];
};
/** Half of a ring's round face, its middle at an angle. */
const halfFace = (c: Vec, r: number, a: number): Vec[] => [
  ...Array.from({ length: 15 }, (_, i): Vec => {
    const t = a - 1.42 + (2.84 * i) / 14;
    return [c[0] + r * cos(t), c[1] + r * sin(t)];
  }),
  ...Array.from({ length: 9 }, (_, i): Vec => {
    const t = a + 1.2 - (2.4 * i) / 8;
    return [c[0] + 0.45 * r * cos(t), c[1] + 0.45 * r * sin(t)];
  }),
];
/** Where the brushes' wires leave them. */
export const brushesOf = (
  m: Pick<Machine, "at" | "k" | "rings">,
): readonly [left: Vec, right: Vec] => {
  const p = onPage(m);
  const split = m.rings === "split";
  return [
    p([-RING.r - 0.16, 0, split ? 1.68 : 1.28]),
    p([RING.r + 0.16, 0, split ? 1.68 : 1.72]),
  ];
};
/** The machine: poles, loop, ring and brushes, from back to front. */
export const machine = (key: string, m: Machine): Element[] => {
  const p = onPage(m);
  const { k } = m;
  const [c, s] = [cos(m.angle), sin(m.angle)];
  const d = M.deep;
  const w = M.loop;
  // Each half of the loop: along its side, from the back's middle to its lead at the ring.
  const half = (t: 1 | -1): Vec[] => [
    p([0, 0, -d]),
    p([t * w * c, t * w * s, -d]),
    p([t * w * c, t * w * s, d]),
    p([t * 0.15 * c, t * 0.15 * s, d + 0.06]),
    p([t * 0.15 * c, t * 0.15 * s, RING.from]),
  ];
  const side = (name: string, t: 1 | -1): Element[] => {
    const [dark, mid, lit] =
      t === 1
        ? [TINT.copperDark, TINT.copper, TINT.copperLit]
        : [POLE.otherDark, POLE.other, POLE.otherLit];
    const pen = (color: string, wide: number, part: string, up = 0): Element =>
      path(P.polyline(half(t).map(([x, y]): Vec => [x - 0.4 * up, y + up])), {
        fill: null,
        stroke: color,
        width: wide * k,
        cap: "round",
        join: "round",
        key: part,
      });
    return [
      group({ key: name }, [
        pen(dark, 0.17, "under"),
        pen(mid, 0.126, "metal", 0.01 * k),
        pen(lit, 0.03, "shine", 0.034 * k),
      ]),
    ];
  };
  // The current's heads, on both sides: away from you on the first side if above 0.
  // Small as it swaps, and never nothing, so that none comes at once.
  const size = Math.max(0.02, 0.2 * k * Math.sqrt(Math.abs(m.current)));
  const along = p([0, 0, -1]);
  const back: Vec = [along[0] - m.at[0], along[1] - m.at[1]];
  const sign = m.current < 0 ? -1 : 1;
  const heads = (t: 1 | -1): Vec[][] =>
    [-0.45, 0.5].map((z) =>
      headAt(
        p([t * w * c, t * w * s, z]),
        [t * sign * back[0], t * sign * back[1]],
        size,
      ),
    );
  // The push on a side is straight up or down, whatever the angle.
  const push = (t: 1 | -1): Vec[] => {
    const at = p([t * w * c, t * w * s, 0.02]);
    const up = t * m.current;
    const strong = Math.max(0.05, Math.abs(up));
    const long = 0.58 * k * strong;
    const tip = 0.12 * k * Math.sign(up);
    return needleArrow(
      [at[0], at[1] + tip + (Math.sign(up) * long) / 2],
      long,
      (Math.sign(up) * Math.PI) / 2,
      0.13 * k * Math.min(1, 2 * strong),
    );
  };
  const face = p([0, 0, RING.to]);
  const [bl, br] = brushesOf(m);
  const brush = (name: string, [x, y]: Vec, right: boolean): Element =>
    path(P.rect(x - 0.12 * k, y - 0.1 * k, 0.24 * k, 0.2 * k, 0.03), {
      fill: linear(
        [0, y + 0.1 * k],
        [0, y - 0.1 * k],
        right ? ["#6b7682", "#353c43"] : ["#7e8b98", "#434b53"],
      ),
      stroke: null,
      key: name,
    });
  const cellAt: Vec = [face[0], m.at[1] - 2.66 * k];
  // The lower side is drawn before the upper one where they'd cross.
  const order: (1 | -1)[] = s >= 0 ? [-1, 1] : [1, -1];
  return [
    group({ key }, [
      poleBlock("southPole", m, false),
      ...drum(m, "axle", -1.25, -1.0, 0.07, ["#6b7682", "#8d97a1"]),
      ...order.flatMap((t) => side(t === 1 ? "oneSide" : "otherSide", t)),
      ...rimmed(
        facets([...heads(1), ...heads(-1)], "#fff6d6", { key: "currentHeads" }),
        "#5a3a1a",
        0.012,
      ),
      poleBlock("northPole", m, true),
      ...(m.ends === "battery"
        ? [
            ...wire(
              "feeds",
              [
                [
                  bl,
                  [cellAt[0] - 1.35 * k, bl[1]],
                  [cellAt[0] - 1.35 * k, cellAt[1]],
                  cellAt,
                ],
                [
                  br,
                  [cellAt[0] + 1.35 * k, br[1]],
                  [cellAt[0] + 1.35 * k, cellAt[1]],
                  cellAt,
                ],
              ],
              0.1,
            ),
            ...battery("cell", cellAt, 1.75 * k, 0.62 * k),
          ]
        : []),
      ...(m.rings === "split"
        ? [
            ...drum(m, "ring", RING.from, RING.to, RING.r, [
              "#8a6a3a",
              "#3a3f45",
            ]),
            patch([halfFace(face, RING.r * k, m.angle)], TINT.copper, {
              key: "halfRing",
            }),
            patch([halfFace(face, RING.r * k, m.angle + Math.PI)], POLE.other, {
              key: "otherHalf",
            }),
          ]
        : [
            ...drum(m, "farRing", 1.2, 1.34, RING.r, [
              POLE.otherDark,
              POLE.other,
            ]),
            ...drum(m, "nearRing", 1.64, 1.78, RING.r, [
              TINT.copperDark,
              TINT.copper,
            ]),
          ]),
      brush("leftBrush", bl, false),
      brush("rightBrush", br, true),
      ...(m.crank
        ? [
            ...drum(m, "shaftEnd", 1.78, 2.2, 0.07, ["#6b7682", "#8d97a1"]),
            path(P.polyline([p([0, 0, 2.2]), p([0.62 * c, 0.62 * s, 2.2])]), {
              fill: null,
              stroke: POLE.ironDark,
              width: 0.13 * k,
              cap: "round",
              key: "arm",
            }),
            ...drum(m, "grip", 2.2, 2.75, 0.09, ["#b98d4f", "#d8b27a"]).map(
              (e) =>
                group({ key: `${e.key}At`, at: [0.62 * c * k, 0.62 * s * k] }, [
                  e,
                ]),
            ),
          ]
        : []),
      ...(m.pushes > 0.01
        ? [
            group(
              { key: "pushes", opacity: clamp(m.pushes) },
              rimmed(
                patch([push(1), push(-1)], POLE.push, { key: "pushArrows" }),
                "#7a430f",
                0.012,
              ),
            ),
          ]
        : []),
    ]),
  ];
};
/** A plain chart frame: a line up the left and one across at zero. */
export const frame = (
  key: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  zero: number,
): Element =>
  lines(
    [
      [
        [x0, y0],
        [x0, y1],
      ],
      [
        [x0, zero],
        [x1, zero],
      ],
    ],
    0.025,
    { key },
  );
