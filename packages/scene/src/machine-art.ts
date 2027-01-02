/**
 * The things Machines is drawn with (machines.ts), as they look: planks,
 * stone, crates, tools, an arm, rope and pulleys, a bicycle with its real
 * teeth, a roller coaster and stairs. Each is lit from the upper left, in
 * tones that show on a dark ground and on white. Where a thing is and how
 * far it has moved comes from machine-model.ts.
 */

import { dots, facets, strokes } from "./cell-geom.ts";
import { unnamed } from "./cell-draw.ts";
import { lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { beads } from "./electric-art.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import { cos, sin } from "./libm.ts";
import { needleArrow } from "./magnet-art.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { hashed } from "./plant-geom.ts";
import { patch } from "./storm-cloud.ts";

export const STUFF = {
  wood: "#c99a5f",
  woodLit: "#e9c891",
  woodDark: "#8a6236",
  stone: "#9aa0a3",
  stoneLit: "#cfd4d6",
  stoneDark: "#686f73",
  steel: "#a3adb7",
  steelLit: "#e3e9ee",
  steelDark: "#66717c",
  rope: "#d8bd86",
  ropeDark: "#94763f",
  load: "#3f86b5",
  loadLit: "#9cc9e6",
  effort: "#d9822b",
  heat: "#c9503c",
  paper: "#f2ece0",
} as const;
const TAU = 2 * Math.PI;
type Two = readonly [Vec, Vec];

/** A point put through a turn about the origin and then moved. */
export const placed =
  ([x, y]: Vec, a: number, k = 1) =>
  ([u, v]: Vec): Vec => [
    x + k * (u * cos(a) - v * sin(a)),
    y + k * (u * sin(a) + v * cos(a)),
  ];
/** A straight arrow for a force or a way to go, from a point to another. */
export const arrowTo = (
  key: string,
  [ax, ay]: Vec,
  [bx, by]: Vec,
  wide: number,
  fill: string,
): Element => {
  const long = Math.hypot(bx - ax, by - ay);
  const [c, s] = long < 1e-9 ? [1, 0] : [(bx - ax) / long, (by - ay) / long];
  // Drawn level, then turned by its own sine and cosine.
  const flat = needleArrow([0, 0], Math.max(0.02, long), 0, wide);
  return facets(
    [
      flat.map(([u, v]): Vec => [
        (ax + bx) / 2 + u * c - v * s,
        (ay + by) / 2 + u * s + v * c,
      ]),
    ],
    fill,
    { key },
  );
};
/** A distance: a line with a stop at each end. */
export const spanOf = (
  key: string,
  [ax, ay]: Vec,
  [bx, by]: Vec,
  color: string,
): Element => {
  const long = Math.max(1e-9, Math.hypot(bx - ax, by - ay));
  const [nx, ny] = [(-0.1 * (by - ay)) / long, (0.1 * (bx - ax)) / long];
  return lines(
    [
      [
        [ax, ay],
        [bx, by],
      ],
      [
        [ax - nx, ay - ny],
        [ax + nx, ay + ny],
      ],
      [
        [bx - nx, by - ny],
        [bx + nx, by + ny],
      ],
    ],
    0.035,
    { key, stroke: color },
  );
};

// ----- Wood, stone and people -----------------------------------------------------------------------------

/** A plank between two points, `thick` deep, its top edge lit. */
export const plank = (key: string, [a, b]: Two, thick: number): Element => {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [c, s] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  const at = (u: number, v: number): Vec => [
    a[0] + u * c - v * s,
    a[1] + u * s + v * c,
  ];
  const t = thick / 2;
  return group({ key }, [
    patch(
      [[at(0, -t), at(long, -t), at(long, t), at(0, t)]],
      linear(at(0, t), at(0, -t), [STUFF.woodLit, STUFF.wood, STUFF.woodDark]),
      { key: "board" },
    ),
    strokes(
      [0.1, -0.45].map((v): Vec[] => [
        at(0.04 * long, v * t),
        at(0.4 * long, (v + 0.12) * t),
        at(0.96 * long, v * t),
      ]),
      STUFF.woodDark,
      0.1 * thick,
      { key: "grain", opacity: 0.55 },
    ),
  ]);
};
/** A rough stone that stands on a point. */
export const stone = (
  key: string,
  at: Vec,
  wide: number,
  turn = 0,
): Element => {
  const put = placed(at, turn, wide);
  const rim: Vec[] = [
    [-0.5, 0.02],
    [0.48, 0],
    [0.53, 0.28],
    [0.36, 0.58],
    [0.05, 0.7],
    [-0.3, 0.6],
    [-0.52, 0.34],
  ];
  return group({ key }, [
    patch(
      [rim.map(put)],
      linear(put([-0.4, 0.6]), put([0.4, 0]), [
        STUFF.stoneLit,
        STUFF.stone,
        STUFF.stoneDark,
      ]),
      { key: "bulk" },
    ),
    facets(
      [
        (
          [
            [-0.3, 0.6],
            [0.05, 0.7],
            [0.36, 0.58],
            [0.06, 0.48],
          ] as const
        ).map(put),
      ],
      "#dfe3e4",
      { key: "topFace" },
    ),
    facets(
      [
        (
          [
            [0.06, 0.48],
            [0.36, 0.58],
            [0.53, 0.28],
            [0.48, 0],
            [0.16, 0.14],
          ] as const
        ).map(put),
      ],
      STUFF.stoneDark,
      { key: "shadeFace", opacity: 0.6 },
    ),
  ]);
};
/** A wooden crate, `wide` by `tall`, its bottom's middle at a point. */
export const crate = (
  key: string,
  at: Vec,
  wide: number,
  tall: number,
  turn = 0,
): Element => {
  const put = placed(at, turn);
  const w = wide / 2;
  const slab = (x0: number, y0: number, x1: number, y1: number): Vec[] =>
    (
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ] as const
    ).map(put);
  const b = 0.13 * Math.min(wide, tall);
  return group({ key }, [
    patch(
      [slab(-w, 0, w, tall)],
      linear(put([0, tall]), put([0, 0]), ["#c4935a", "#a87743"]),
      { key: "box" },
    ),
    strokes(
      [1, 2, 3].map((i) => [
        put([-w + b, (i * tall) / 4]),
        put([w - b, (i * tall) / 4]),
      ]),
      STUFF.woodDark,
      0.028,
      { key: "gaps" },
    ),
    patch(
      [
        slab(-w, 0, w, b),
        slab(-w, tall - b, w, tall),
        slab(-w, 0, -w + b, tall),
        slab(w - b, 0, w, tall),
      ],
      linear(put([-w, tall]), put([w, 0]), [STUFF.woodLit, STUFF.wood]),
      { key: "boards" },
    ),
  ]);
};
/** The library's person, `tall` high, standing on a point, in a pose. */
export const someone = (
  key: string,
  [x, y]: Vec,
  tall: number,
  build: Readonly<Record<string, unknown>>,
  turn = 0,
): Element => {
  const drawn = Person.render(
    Person.props.parse({ skin: "tan", hairColor: "brown", ...build }),
    undefined as never,
  );
  const k = tall / 3.2;
  return group(
    {
      key,
      at: [x - 1.6 * k * sin(turn), y + 1.6 * k * cos(turn)],
      rotate: (turn * 180) / Math.PI,
      scale: k,
    },
    unnamed([drawn].flat() as Element[]),
  );
};
/** A pivot: a wedge of steel whose point is at a place, its foot on the ground. */
export const pivot = (
  key: string,
  [x, y]: Vec,
  foot: number,
  wide: number,
): Element =>
  patch(
    [
      [
        [x, y],
        [x + wide / 2, foot],
        [x - wide / 2, foot],
      ],
    ],
    linear(
      [x - wide / 2, y],
      [x + wide / 2, foot],
      [STUFF.steelLit, STUFF.steel, STUFF.steelDark],
    ),
    { key },
  );
/** Level ground, as a thin slab. */
export const floor = (
  key: string,
  x0: number,
  x1: number,
  y: number,
): Element =>
  path(P.rect(x0, y - 0.1, x1 - x0, 0.1, 0.03), {
    fill: linear([0, y], [0, y - 0.1], ["#a5ab9a", "#7c8272"]),
    stroke: null,
    key,
  });

// ----- Tools ----------------------------------------------------------------------------------------------

/** A bar of steel along points, round, lit from above. */
export const rod = (
  key: string,
  ways: readonly (readonly Vec[])[],
  wide: number,
  [dark, mid, lit]: readonly [string, string, string] = [
    STUFF.steelDark,
    STUFF.steel,
    STUFF.steelLit,
  ],
): Element => {
  const pen = (color: string, w: number, name: string, up: number): Element =>
    strokes(
      ways.map((l) => l.map(([x, y]): Vec => [x - 0.5 * up, y + up])),
      color,
      w,
      { key: name },
    );
  return group({ key }, [
    pen(dark, wide, "under", 0),
    pen(mid, 0.72 * wide, "middle", 0.07 * wide),
    pen(lit, 0.18 * wide, "shine", 0.22 * wide),
  ]);
};
/** Half of a pair of scissors: a blade to the right and its handle to the left, about a pivot, turned. */
export const scissorHalf = (
  key: string,
  at: Vec,
  turn: number,
  k: number,
  up: 1 | -1,
  color: readonly [string, string],
): Element => {
  const put = (p: Vec): Vec => placed(at, turn, k)([p[0], up * p[1]]);
  const ring = Array.from({ length: 24 }, (_, i): Vec => {
    const a = (TAU * i) / 24;
    return put([-8.4 + 1.75 * cos(a), -2.1 + 1.25 * sin(a)]);
  });
  return group({ key }, [
    patch(
      [
        (
          [
            [-0.9, -0.5],
            [0.2, -0.42],
            [0.9, 0.02],
            [10, 0],
            [10, 0.1],
            [5, 0.62],
            [0.9, 0.95],
            [-0.9, 0.5],
          ] as const
        ).map(put),
      ],
      linear(put([0, 0.8]), put([0, -0.6]), [
        STUFF.steelLit,
        STUFF.steel,
        STUFF.steelDark,
      ]),
      { key: "blade" },
    ),
    strokes(
      [[put([-0.3, 0]), put([-3.4, -0.7]), put([-6.8, -1.7])]],
      color[1],
      0.95 * k,
      {
        key: "shankDark",
      },
    ),
    strokes(
      [[put([-0.3, 0.06]), put([-3.4, -0.64]), put([-6.8, -1.64])]],
      color[0],
      0.72 * k,
      {
        key: "shank",
      },
    ),
    path(P.smooth(ring, true), {
      fill: null,
      stroke: color[1],
      width: 0.95 * k,
      key: "gripDark",
    }),
    path(P.smooth(ring, true), {
      fill: null,
      stroke: color[0],
      width: 0.68 * k,
      key: "grip",
    }),
  ]);
};
/**
 * An arm from the side: the upper arm hangs from above the elbow and the
 * forearm reaches right, raised by `turn`. The muscle pulls on the forearm
 * `pull` along it, and the hand is `hand` along.
 */
export const arm = (
  key: string,
  elbow: Vec,
  turn: number,
  {
    upper,
    hand,
    pull,
  }: { readonly upper: number; readonly hand: number; readonly pull: number },
): Element => {
  const put = placed(elbow, turn);
  const skin = "#d9a27c";
  const skinDark = "#a8704f";
  const shoulder: Vec = [elbow[0], elbow[1] + upper];
  const onto = put([pull, 0.06]);
  const belly: Vec = [(elbow[0] + onto[0]) / 2 + 0.24, elbow[1] + 0.58 * upper];
  // Shorter and thicker as the forearm comes up.
  const fat = 0.3 + 0.16 * clamp(turn / 0.6, -1, 1);
  const bone = (l: readonly Vec[], name: string): Element[] => [
    strokes([l], "#b9ad8e", 0.19, { key: `${name}Dark` }),
    strokes([l], "#f0e8d2", 0.13, { key: name }),
  ];
  return group({ key }, [
    strokes(
      [
        [
          [shoulder[0] + 0.08, shoulder[1]],
          [elbow[0] + 0.08, elbow[1]],
        ],
      ],
      skinDark,
      1.06,
      { key: "upperSkinDark", opacity: 0.9 },
    ),
    strokes(
      [[put([0, 0]), put([0.55 * hand, 0]), put([hand, 0.02])]],
      skinDark,
      0.74,
      {
        key: "foreSkinDark",
      },
    ),
    strokes(
      [
        [
          [shoulder[0] + 0.08, shoulder[1]],
          [elbow[0] + 0.08, elbow[1]],
        ],
      ],
      skin,
      0.96,
      { key: "upperSkin" },
    ),
    strokes(
      [[put([0, 0]), put([0.55 * hand, 0]), put([hand, 0.02])]],
      skin,
      0.64,
      {
        key: "foreSkin",
      },
    ),
    ...bone([shoulder, [elbow[0], elbow[1] + 0.06]], "upperBone"),
    ...bone([put([0, 0]), put([0.86 * hand, 0])], "foreBone"),
    dots([[elbow[0], elbow[1], 0.17]], "#f0e8d2", { key: "joint" }),
    strokes(
      [[[shoulder[0] + 0.1, shoulder[1]], belly, onto]],
      "#efe3d0",
      0.08,
      {
        key: "tendon",
      },
    ),
    patch(
      [
        [
          [belly[0] - 0.02, belly[1] + 0.31 * upper],
          [belly[0] + 0.72 * fat, belly[1] + 0.1 * upper],
          [belly[0] + 0.72 * fat, belly[1] - 0.1 * upper],
          [belly[0] + 0.02, belly[1] - 0.3 * upper],
          [belly[0] - 0.62 * fat, belly[1] - 0.08 * upper],
          [belly[0] - 0.62 * fat, belly[1] + 0.1 * upper],
        ],
      ].map((l) => smoothLoop(l as unknown as Vec[])),
      linear(
        [belly[0] - 0.3, 0],
        [belly[0] + 0.3, 0],
        ["#e08878", "#c05a4c", "#963e35"],
      ),
      { key: "biceps" },
    ),
  ]);
};
/** A closed curve through points, as many short pieces. */
const smoothLoop = (l: readonly Vec[]): Vec[] =>
  l.flatMap((p, i) => {
    const [a, q, r] = [
      l.at(i - 1)!,
      l[(i + 1) % l.length]!,
      l[(i + 2) % l.length]!,
    ];
    return [0, 0.25, 0.5, 0.75].map((t): Vec => {
      const c = (k: 0 | 1): number =>
        0.5 *
        (2 * p[k] +
          (q[k] - a[k]) * t +
          (2 * a[k] - 5 * p[k] + 4 * q[k] - r[k]) * t * t +
          (3 * p[k] - a[k] - 3 * q[k] + r[k]) * t * t * t);
      return [c(0), c(1)];
    });
  });

// ----- Rope and wheels ------------------------------------------------------------------------------------

/** Rope along lines, twisted, its twist moved along by `slid`. */
export const rope = (
  key: string,
  ways: readonly (readonly Vec[])[],
  slid = 0,
  wide = 0.1,
): Element => {
  const twist: Vec[][] = [];
  for (const l of ways) {
    let done = 0;
    for (let i = 1; i < l.length; i++) {
      const [[ax, ay], [bx, by]] = [l[i - 1]!, l[i]!];
      const long = Math.hypot(bx - ax, by - ay);
      if (long < 1e-6) {
        continue;
      }
      const [c, s] = [(bx - ax) / long, (by - ay) / long];
      const gap = 1.5 * wide;
      const first = gap - ((((done - slid) % gap) + gap) % gap);
      for (let u = first; u < long; u += gap) {
        const at = (v: number, w: number): Vec => [
          ax + (u + v) * c - w * s,
          ay + (u + v) * s + w * c,
        ];
        twist.push([
          at(-0.3 * wide, -0.32 * wide),
          at(0.3 * wide, 0.32 * wide),
        ]);
      }
      done += long;
    }
  }
  return group({ key }, [
    strokes(ways, STUFF.ropeDark, wide, { key: "under" }),
    strokes(ways, STUFF.rope, 0.74 * wide, { key: "strand" }),
    ...(twist.length === 0
      ? []
      : [strokes(twist, STUFF.ropeDark, 0.16 * wide, { key: "twist" })]),
  ]);
};
/** A pulley's wheel, turned so far, with its holes. */
export const sheave = (
  key: string,
  [x, y]: Vec,
  r: number,
  turn: number,
): Element =>
  group({ key }, [
    path(P.circle(x, y, r), {
      fill: linear(
        [x - r, y + r],
        [x + r, y - r],
        [STUFF.steelLit, STUFF.steel, STUFF.steelDark],
      ),
      stroke: null,
      key: "disk",
    }),
    path(P.circle(x, y, 0.74 * r), {
      fill: linear([x - r, y - r], [x + r, y + r], ["#8b96a1", "#b9c2ca"]),
      stroke: null,
      key: "web",
    }),
    dots(
      Array.from({ length: 5 }, (_, i) => {
        const a = turn + (TAU * i) / 5;
        return [
          x + 0.46 * r * cos(a),
          y + 0.46 * r * sin(a),
          0.13 * r,
        ] as const;
      }),
      "#5b6670",
      { key: "holes" },
    ),
    dots([[x, y, 0.16 * r]], "#e3e9ee", { key: "pin" }),
  ]);

// ----- A bicycle ------------------------------------------------------------------------------------------

/** A toothed wheel: as many teeth as it says, each one where it should be. */
export const cog = (
  key: string,
  [x, y]: Vec,
  teeth: number,
  r: number,
  turn: number,
  fill: readonly [string, string],
): Element => {
  const deep = (TAU * r) / teeth;
  const rim: Vec[] = [];
  for (let i = 0; i < teeth; i++) {
    for (const [u, v] of [
      [-0.32, -0.3],
      [-0.12, 0.3],
      [0.12, 0.3],
      [0.32, -0.3],
    ] as const) {
      const a = turn + (TAU * (i + u)) / teeth;
      rim.push([x + (r + v * deep) * cos(a), y + (r + v * deep) * sin(a)]);
    }
  }
  const spokes = teeth > 20 ? 5 : 0;
  return group({ key }, [
    patch([rim], linear([x - r, y + r], [x + r, y - r], [...fill]), {
      key: "teeth",
    }),
    ...(spokes === 0
      ? [dots([[x, y, 0.45 * r]], "#5b6670", { key: "hub" })]
      : [
          dots([[x, y, 0.78 * r]], "#5b6670", { key: "open" }),
          strokes(
            Array.from({ length: spokes }, (_, i) => {
              const a = turn + (TAU * i) / spokes;
              return [
                [x, y],
                [x + 0.82 * r * cos(a), y + 0.82 * r * sin(a)],
              ] as Vec[];
            }),
            fill[0],
            0.14 * r,
            { key: "arms" },
          ),
        ]),
  ]);
};
/** A chain around two toothed wheels, its links moved along by `slid`. */
export const chainAround = (
  key: string,
  a: Vec,
  ra: number,
  b: Vec,
  rb: number,
  slid: number,
  link: number,
): Element => {
  // The outer tangents: `a` at the left, `b` at the right.
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const far = Math.hypot(dx, dy);
  const [c, s] = [dx / far, dy / far];
  // The tangent's normal, turned from the line between them by the two radii's difference.
  const k = (ra - rb) / far;
  const q = Math.sqrt(1 - k * k);
  const n = (up: 1 | -1): Vec => [k * c - up * q * s, k * s + up * q * c];
  const line: Vec[] = [];
  const arc = (o: Vec, r: number, from: Vec, to: Vec, way: 1 | -1): void => {
    // Steps along the arc by halving, from one unit vector to the other, the long way if need be.
    const m = 24;
    const a0 = angleOf(from);
    let a1 = angleOf(to);
    while (way * (a1 - a0) <= 0) {
      a1 += way * TAU;
    }
    for (let i = 0; i <= m; i++) {
      const t = lerp(a0, a1, i / m);
      line.push([o[0] + r * cos(t), o[1] + r * sin(t)]);
    }
  };
  arc(a, ra, n(1), n(-1), 1);
  arc(b, rb, n(-1), n(1), 1);
  line.push(line[0]!);
  const sums = [0];
  for (let i = 1; i < line.length; i++) {
    sums.push(
      sums[i - 1]! +
        Math.hypot(
          line[i]![0] - line[i - 1]![0],
          line[i]![1] - line[i - 1]![1],
        ),
    );
  }
  const whole = sums.at(-1)!;
  const many = Math.round(whole / link);
  const gap = whole / many;
  const at = (u: number): Vec => {
    const v = ((u % whole) + whole) % whole;
    const i = Math.max(
      1,
      sums.findIndex((x) => x >= v),
    );
    const t = (v - sums[i - 1]!) / Math.max(1e-9, sums[i]! - sums[i - 1]!);
    return [
      lerp(line[i - 1]![0], line[i]![0], t),
      lerp(line[i - 1]![1], line[i]![1], t),
    ];
  };
  return group({ key }, [
    strokes([line], "#77818b", 0.62 * link, { key: "plates" }),
    dots(
      Array.from({ length: many }, (_, i) => {
        const [x, y] = at(slid + i * gap);
        return [x, y, 0.24 * link] as const;
      }),
      "#dfe5ea",
      { key: "pins" },
    ),
  ]);
};
/** A direction's angle, by halving, from -π to π. */
export const angleOf = ([x, y]: Vec): number => {
  let [low, high] = [0, Math.PI];
  for (let i = 0; i < 40; i++) {
    const a = (low + high) / 2;
    if (cos(a) > x / Math.hypot(x, y)) {
      low = a;
    } else {
      high = a;
    }
  }
  return y < 0 ? -low : low;
};
/** A spoked wheel with its tire. */
export const spoked = (
  key: string,
  [x, y]: Vec,
  r: number,
  turn: number,
): Element =>
  group({ key }, [
    path(P.circle(x, y, 0.965 * r), {
      fill: null,
      stroke: "#616a72",
      width: 0.075 * r,
      key: "tire",
    }),
    path(P.circle(x, y, 0.895 * r), {
      fill: null,
      stroke: "#c9d0d6",
      width: 0.05 * r,
      key: "rim",
    }),
    strokes(
      Array.from({ length: 18 }, (_, i) => {
        const a = turn + (TAU * i) / 18;
        return [
          [x, y],
          [x + 0.88 * r * cos(a), y + 0.88 * r * sin(a)],
        ] as Vec[];
      }),
      "#98a2ab",
      0.014,
      { key: "spokes" },
    ),
    // One marked spoke, to count turns by.
    strokes(
      [
        [
          [x, y],
          [x + 0.88 * r * cos(turn), y + 0.88 * r * sin(turn)],
        ],
      ],
      STUFF.effort,
      0.05,
      { key: "marked" },
    ),
    dots([[x, y, 0.07 * r]], "#aab3bc", { key: "hubOf" }),
  ]);

// ----- A roller coaster -----------------------------------------------------------------------------------

/** One car on its track: its middle on the rail, its slope as a level and an upright part. */
export const coasterCar = (
  key: string,
  at: Vec,
  [c, s]: Vec,
  k: number,
): Element => {
  const put = ([u, v]: Vec): Vec => [
    at[0] + k * (u * c - v * s),
    at[1] + k * (u * s + v * c),
  ];
  return group({ key }, [
    dots(
      [-0.32, 0.32].map((u) => [...put([u, 0.1]), 0.1 * k] as const),
      "#69737d",
      { key: "wheels" },
    ),
    // Two riders' heads.
    dots(
      [-0.2, 0.16].map((u) => [...put([u, 0.66]), 0.13 * k] as const),
      "#d9a27c",
      { key: "riders" },
    ),
    patch(
      [
        (
          [
            [-0.5, 0.14],
            [0.5, 0.14],
            [0.62, 0.3],
            [0.5, 0.5],
            [0.34, 0.42],
            [-0.36, 0.42],
            [-0.5, 0.62],
          ] as const
        ).map(put),
      ],
      linear(put([0, 0.6]), put([0, 0.14]), ["#e5665a", "#b3352f"]),
      { key: "body" },
    ),
  ]);
};

// ----- Small things -------------------------------------------------------------------------------------

/** A bar of milk chocolate, half out of its wrapper. */
export const candy = (key: string, [x, y]: Vec, k: number): Element =>
  group({ key }, [
    patch(
      [
        [
          [x - 0.2 * k, y - 0.3 * k],
          [x + 0.95 * k, y - 0.3 * k],
          [x + 0.95 * k, y + 0.3 * k],
          [x - 0.2 * k, y + 0.3 * k],
        ],
      ],
      linear([0, y + 0.3 * k], [0, y - 0.3 * k], ["#a2663d", "#7a4526"]),
      { key: "chocolate" },
    ),
    facets(
      [0, 1, 2].flatMap((i) =>
        [0, 1].map((j): Vec[] => {
          const [a, b] = [x + (0.02 + 0.3 * i) * k, y + (-0.25 + 0.27 * j) * k];
          return [
            [a, b],
            [a + 0.24 * k, b],
            [a + 0.24 * k, b + 0.21 * k],
            [a, b + 0.21 * k],
          ];
        }),
      ),
      "#b57a4c",
      { key: "squares" },
    ),
    patch(
      [
        [
          [x - 0.95 * k, y - 0.34 * k],
          [x - 0.04 * k, y - 0.34 * k],
          [x + 0.06 * k, y - 0.17 * k],
          [x - 0.06 * k, y],
          [x + 0.06 * k, y + 0.17 * k],
          [x - 0.04 * k, y + 0.34 * k],
          [x - 0.95 * k, y + 0.34 * k],
        ],
      ],
      linear([0, y + 0.34 * k], [0, y - 0.34 * k], ["#d6687c", "#a23a50"]),
      { key: "wrapper" },
    ),
  ]);
/** A can of gasoline. */
export const fuel = (key: string, [x, y]: Vec, k: number): Element =>
  group({ key }, [
    strokes(
      [
        [
          [x + 0.24 * k, y + 0.5 * k],
          [x + 0.5 * k, y + 0.78 * k],
        ],
      ],
      "#8d97a1",
      0.1 * k,
      { key: "spout" },
    ),
    path(P.rect(x - 0.4 * k, y - 0.5 * k, 0.8 * k, k, 0.08 * k), {
      fill: linear([x - 0.4 * k, 0], [x + 0.4 * k, 0], ["#e0685c", "#b83b34"]),
      stroke: null,
      key: "canBody",
    }),
    strokes(
      [
        [
          [x - 0.24 * k, y + 0.5 * k],
          [x - 0.2 * k, y + 0.66 * k],
          [x + 0.02 * k, y + 0.66 * k],
          [x + 0.06 * k, y + 0.5 * k],
        ],
      ],
      "#b83b34",
      0.07 * k,
      { key: "handleOf" },
    ),
    strokes(
      [
        [
          [x - 0.24 * k, y - 0.32 * k],
          [x + 0.24 * k, y + 0.28 * k],
        ],
        [
          [x - 0.24 * k, y + 0.28 * k],
          [x + 0.24 * k, y - 0.32 * k],
        ],
      ],
      "#f0a79f",
      0.05 * k,
      { key: "pressed" },
    ),
  ]);
/** A bolt of lightning, drawn and still. */
export const strike = (key: string, [x, y]: Vec, k: number): Element =>
  patch(
    [
      (
        [
          [0.16, 1],
          [-0.3, 0.02],
          [-0.02, 0.06],
          [-0.2, -0.9],
          [0.34, 0.24],
          [0.06, 0.2],
          [0.4, 1],
        ] as const
      ).map(([u, v]): Vec => [x + u * k, y + 0.6 * v * k]),
    ],
    linear([x, y + 0.6 * k], [x, y - 0.6 * k], ["#f4d35e", "#dd9f2c"]),
    { key },
  );
/** The Sun, with soft short rays. */
export const sunDisk = (key: string, [x, y]: Vec, r: number): Element =>
  group({ key }, [
    strokes(
      Array.from({ length: 12 }, (_, i) => {
        const a = (TAU * i) / 12;
        return [
          [x + 1.22 * r * cos(a), y + 1.22 * r * sin(a)],
          [x + 1.5 * r * cos(a), y + 1.5 * r * sin(a)],
        ] as Vec[];
      }),
      "#e3a22f",
      0.12 * r,
      { key: "rays" },
    ),
    path(P.circle(x, y, r), {
      fill: radial([x - 0.3 * r, y + 0.3 * r], 1.3 * r, [
        "#ffe48a",
        "#f2b53a",
        "#e0922a",
      ]),
      stroke: null,
      key: "disk",
    }),
  ]);
/** A nucleus: protons and neutrons in a ball. */
export const nucleus = (key: string, [x, y]: Vec, r: number): Element => {
  const at = Array.from({ length: 13 }, (_, i) => {
    const a = i * 2.39996;
    const far = 0.72 * r * Math.sqrt((i + 0.4) / 13);
    return [x + far * cos(a), y + far * sin(a), 0.32 * r] as const;
  });
  return group({ key }, [
    ...beads(
      "protons",
      at.filter((_, i) => i % 2 === 0),
      "#a8392f",
      "#d9604f",
      "#f2b0a5",
    ),
    ...beads(
      "neutrons",
      at.filter((_, i) => i % 2 === 1),
      "#5f6b77",
      "#98a5b1",
      "#dbe2e8",
    ),
  ]);
};
/** A spring pressed to a share of its length, its foot at a point. */
export const spring = (
  key: string,
  [x, y]: Vec,
  tall: number,
  wide: number,
): Element =>
  rod(
    key,
    [
      Array.from({ length: 41 }, (_, i): Vec => {
        const t = i / 40;
        return [x + (wide / 2) * sin(TAU * 5 * t), y + tall * t];
      }),
    ],
    0.08,
  );
/** Stairs going up to the right from a point, `many` of them, with a landing. */
export const stairs = (
  key: string,
  [x, y]: Vec,
  many: number,
  tread: number,
  rise: number,
  landing: number,
): Element => {
  const top: Vec[] = [[x, y]];
  for (let i = 0; i < many; i++) {
    top.push(
      [x + i * tread, y + (i + 1) * rise],
      [x + (i + 1) * tread, y + (i + 1) * rise],
    );
  }
  const end: Vec = [x + many * tread + landing, y + many * rise];
  top.push(end);
  return group({ key }, [
    patch(
      [[...top, [end[0], y]]],
      linear([0, end[1]], [0, y], ["#b9a68a", "#8b7b64"]),
      { key: "flight" },
    ),
    strokes(
      Array.from({ length: many }, (_, i) => [
        [x + i * tread, y + (i + 1) * rise - 0.02],
        [
          x + (i + 1) * tread + (i === many - 1 ? landing : 0),
          y + (i + 1) * rise - 0.02,
        ],
      ]),
      "#e3d5bb",
      0.045,
      { key: "treads" },
    ),
  ]);
};
/** A log standing on end, split from its top by so much. */
export const splitLog = (
  key: string,
  [x, y]: Vec,
  wide: number,
  tall: number,
  open: number,
  deep: number,
): Element => {
  const half = (s: 1 | -1): Vec[] => [
    [x + s * (wide / 2 + 0.4 * open), y + tall],
    [x + s * (wide / 2), y],
    [x, y],
    [x, y + tall - deep],
    [x + s * (open / 2), y + tall],
  ];
  return group({ key }, [
    patch(
      [half(-1), half(1)],
      linear(
        [x - wide / 2, 0],
        [x + wide / 2, 0],
        ["#b78a5c", "#a0764a", "#7d5a36"],
      ),
      { key: "bark" },
    ),
    strokes(
      ([-1, 1] as const).flatMap((s) =>
        [0.28, 0.4].map((u, i): Vec[] => [
          [x + s * (u * wide + 0.3 * open), y + tall - 0.1],
          [x + s * (u * wide + 0.05 * hashed(i, 9)), y + 0.5 * tall],
          [x + s * u * wide, y + 0.08],
        ]),
      ),
      "#6c4c2c",
      0.035,
      { key: "barkLines" },
    ),
  ]);
};
/** A color between what a thing is cold and hot. */
export const warmed = (t: number): string =>
  mix(STUFF.steel, STUFF.heat, clamp(t));
/** A force's or an energy's name, in its own color. */
export const tagged = (
  key: string,
  s: string,
  at: Vec,
  color: string,
  align: "left" | "center" | "right" = "center",
  size = 0.28,
): Element => word(key, s, at, size, align, color);
