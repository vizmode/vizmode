/**
 * A beaver's work (quadruped.ts, `tail: "paddle"` and `work`): a tree
 * gnawed through until it falls, and the dam it is for, cut down its
 * middle, with the pond that rises behind it and the lodge that stands
 * in the pond (notebooks/assets.md, "Five mammals").
 *
 * `done` runs each from 0, not begun, to 1.
 */

import { painted, tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path, turn } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { bent } from "./quadruped-coat.ts";

export const WORKS = ["tree", "dam"] as const;
export type Work = (typeof WORKS)[number];

const BARK = "#8c7a63";
const WOOD = "#ecd6a8";
const LEAF = "#6aa15a";

// ----- The tail ---------------------------------------------------------------

/**
 * A flat scaly tail, laid out along a line from the rump and turned a
 * little, so its breadth shows.
 */
export function drawPaddle(
  line: readonly Vec[],
  width: number,
  color: string,
  coat: string,
  outline: string | undefined,
): Element {
  const filled = painted(outline);
  const own = tonesOf(color);
  const shape = P.smooth(
    ribbon(
      line,
      [0.75, 0.85, 1.4, 1.85, 1.95, 1.85, 1.35, 0.3].map((w) => w * width),
    ),
    true,
  );
  const n = line.length - 1;
  const at = (t: number): { p: Vec; d: Vec } => {
    const x = clamp(t) * n;
    const i = Math.min(n - 1, Math.floor(x));
    const [a, b] = [line[i]!, line[i + 1]!];
    const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return {
      p: [lerp(a[0], b[0], x - i), lerp(a[1], b[1], x - i)],
      d: [(b[0] - a[0]) / m, (b[1] - a[1]) / m],
    };
  };
  // Scales in rows across it, each row set half a scale from the last.
  const scales: Element[] = [];
  for (let i = 0; i < 13; i++) {
    const { p, d } = at(0.34 + 0.052 * i);
    for (let j = -3; j <= 3; j++) {
      const y = (j + (i % 2) / 2) * 0.3 * width;
      const c: Vec = [p[0] - d[1] * y, p[1] + d[0] * y];
      const s = 0.13 * width;
      const on = (u: number, v: number): Vec => [
        c[0] + d[0] * u * s - d[1] * v * s,
        c[1] + d[1] * u * s + d[0] * v * s,
      ];
      scales.push(
        path(
          P.polyline(
            [on(-1.1, 0), on(0, 0.95), on(1.1, 0), on(0, -0.95)],
            true,
          ),
          {
            key: `scale${i}x${j + 3}`,
            fill: toned(own.base, 0.07),
            stroke: null,
          },
        ),
      );
    }
  }
  return group({ key: "tail" }, [
    path(shape, { key: "paddle", ...filled(own.base) }),
    group({ key: "scales", clip: shape }, scales),
    // Furred at its root, as the rest of it isn't.
    path(
      P.smooth(
        ribbon(line.slice(0, Math.max(2, Math.round(0.36 * n))), [
          1.5 * width,
          1.15 * width,
          0.5 * width,
        ]),
        true,
      ),
      { key: "root", fill: coat, stroke: null },
    ),
  ]);
}

// ----- The tree ---------------------------------------------------------------

/** How much of the work is gnawing; the rest is the tree coming down. */
const GNAWED = 0.82;

/** How wide its jaw opens as it bites, over and over, until it's through. */
export function biting(done: number): number {
  if (done <= 0 || done >= GNAWED) {
    return 0;
  }
  const s = libm.sin(Math.PI * 14 * (done / GNAWED));
  return s * s;
}

export interface Tree {
  /** Where its teeth meet the bark, the ground, and how thick the trunk is. */
  readonly bite: Vec;
  readonly ground: number;
  readonly thick: number;
  readonly done: number;
}

const TALL = 2.15;

/** The room the tree takes, standing and fallen. */
export function treeBounds(t: Tree): readonly [number, number, number, number] {
  const x = t.bite[0] + t.thick / 2;
  return [
    x - 0.75,
    t.ground - 0.02,
    t.bite[0] + TALL + 0.75,
    t.bite[1] + TALL + 0.1,
  ];
}

/** The stump, the rest of the tree over it, and the chips on the ground. */
export function drawTree(t: Tree): Element[] {
  const { bite, ground, thick, done } = t;
  const bark = tonesOf(BARK);
  const gnaw = clamp(done / GNAWED);
  const fall = clamp((done - GNAWED) / (1 - GNAWED));
  const down = fall * fall;
  const mid = bite[0] + thick / 2;
  const half = thick / 2;
  // It goes round the trunk, so the cut closes from both sides on a waist.
  const waist = half * lerp(1, 0.1, smoothstep(gnaw));
  const high = 0.3 * (0.25 + 0.75 * gnaw);
  const y = bite[1] - 0.02;
  const cone = (up: 1 | -1): P.Path =>
    P.polyline(
      [
        [-half, up * high],
        [-waist, up * 0.012],
        [waist, up * 0.012],
        [half, up * high],
      ].map(([a, b]): Vec => [mid + a!, y + b!]),
      true,
    );
  const hinge: Vec = [mid + waist, y];
  // It comes to rest on its branches, not flat along the ground.
  const spin = -72 * down;
  const over = (v: Vec): Vec => {
    const q = turn([v[0] - hinge[0], v[1] - hinge[1]], spin);
    // It slides off the stump as it goes, down to the ground.
    return [
      hinge[0] + q[0] + 0.1 * down,
      hinge[1] + q[1] - down * (hinge[1] - ground - half),
    ];
  };
  const map = (pts: readonly Vec[], closed = true): P.Path =>
    P.polyline(pts.map(over), closed);
  const topY = y + TALL;
  const leafy = (c: Vec, r: number, key: string, color: string): Element =>
    path(
      P.smooth(
        Array.from({ length: 22 }, (_, i): Vec => {
          const a = (2 * Math.PI * i) / 22;
          const q = r * (i % 2 === 0 ? 1.06 : 0.93);
          return over([c[0] + q * libm.cos(a), c[1] + 0.92 * q * libm.sin(a)]);
        }),
        true,
      ),
      { key, fill: color, stroke: null },
    );
  const limb = (from: Vec, to: Vec, w: number, key: string): Element =>
    path(
      P.smooth(
        ribbon(
          bent(
            from,
            [lerp(from[0], to[0], 0.7), lerp(from[1], to[1], 0.4)],
            to,
            8,
          ).map(over),
          [w, 0.7 * w, 0.4 * w],
        ),
        true,
      ),
      { key, fill: bark.shade, stroke: null },
    );
  const chips = Array.from({ length: 16 }, (_, i) => {
    const shown = clamp(gnaw * 17 - i);
    const a = (i * 0.618) % 1;
    const at: Vec = [
      mid + (a - 0.5) * 3.4 * thick,
      ground + 0.02 + 0.05 * ((i * 0.37) % 1),
    ];
    return path(
      P.polyline(
        [
          [-0.05, -0.012],
          [-0.02, 0.024],
          [0.05, 0.014],
          [0.026, -0.02],
        ].map(([u, v]): Vec => {
          const q = turn([u! * shown, v! * shown], 360 * a);
          return [at[0] + q[0], at[1] + q[1]];
        }),
        true,
      ),
      {
        key: `chip${i}`,
        fill: toned(WOOD, i % 2 === 0 ? 0 : -0.06),
        stroke: null,
      },
    );
  });
  return [
    group({ key: "tree" }, [
      group({ key: "stump" }, [
        path(
          P.polyline(
            [
              [mid - 1.25 * half, ground],
              [mid - 1.02 * half, ground + 0.14],
              [mid - half, y - high],
              [mid + half, y - high],
              [mid + 1.02 * half, ground + 0.14],
              [mid + 1.25 * half, ground],
            ],
            true,
          ),
          { key: "bark", fill: bark.base, stroke: null },
        ),
        path(cone(-1), { key: "cut", fill: WOOD, stroke: null }),
      ]),
      group({ key: "fallen" }, [
        limb(
          [mid, y + 0.62 * TALL],
          [mid - 0.42, y + 0.84 * TALL],
          0.09,
          "limb0",
        ),
        limb(
          [mid, y + 0.66 * TALL],
          [mid + 0.44, y + 0.86 * TALL],
          0.09,
          "limb1",
        ),
        path(
          map([
            [mid - half, y + high],
            [mid - 0.8 * half, y + 0.55 * TALL],
            [mid - 0.3 * half, topY - 0.2],
            [mid + 0.3 * half, topY - 0.2],
            [mid + 0.8 * half, y + 0.55 * TALL],
            [mid + half, y + high],
          ]),
          { key: "bole", fill: bark.base, stroke: null },
        ),
        path(
          P.polyline(
            [
              [-half, high],
              [-waist, 0.012],
              [waist, 0.012],
              [half, high],
            ].map(([a, b]): Vec => over([mid + a!, y + b!])),
            true,
          ),
          { key: "cut", fill: WOOD, stroke: null },
        ),
        leafy(
          [mid - 0.36, y + 0.83 * TALL],
          0.27,
          "leaves0",
          toned(LEAF, -0.06),
        ),
        leafy(
          [mid + 0.4, y + 0.85 * TALL],
          0.28,
          "leaves1",
          toned(LEAF, -0.03),
        ),
        leafy([mid, topY - 0.22], 0.35, "leaves2", LEAF),
      ]),
    ]),
    group({ key: "chips" }, chips),
  ];
}

// ----- The dam ----------------------------------------------------------------

const WATER = "#6fa9c9";
const GROUND = "#a08562";
const STICK = "#8b6b4b";
const MUD = "#6b543e";

/** The stream's bed, downhill to the right, and its banks' middle height. */
const bed = (x: number): number => -0.95 - 0.06 * x + 0.02 * libm.sin(4.2 * x);
/** Where the dam stands, its crest at full height, and where the lodge is. */
const DAM_X = 1.0;
const CREST = 0.78;
const LODGE_X = -1.15;

export const DAM_BOUNDS = [-3, -1.45, 3, 1.2] as const;

/** The level the dam holds when it is `done` of the way up: just over it. */
export function waterAt(done: number): number {
  return bed(DAM_X) + RUNS + CREST * smoothstep(clamp(done / 0.8));
}

/** How deep the stream runs where nothing holds it. */
const RUNS = 0.12;

/** A stick from `a` to `c`, its cut ends pale. */
function stick(key: string, a: Vec, c: Vec, w: number, color: string): Element {
  return group({ key }, [
    path(P.smooth(ribbon([a, c], [w, 0.85 * w]), true), {
      key: "bark",
      fill: color,
      stroke: null,
    }),
  ]);
}

/**
 * The dam, its pond and the lodge, cut down their middle along the
 * stream, which runs to the right. `builder` is the animal itself, drawn
 * small, its feet at the origin.
 */
export function drawDam(
  done: number,
  builder: (scale: number) => Element[],
): Element[] {
  const level = waterAt(done);
  const up = smoothstep(clamp(done / 0.8));
  const out: Element[] = [];
  const xs = (a: number, b: number, n: number): number[] =>
    Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const crestY = bed(DAM_X) + 0.1 + CREST * up;
  // The pond behind the dam, and the stream's thin water past it.
  const pond = xs(-3, DAM_X, 40);
  // Upstream of where the level reaches it runs down its bed, as before.
  const top = pond.map((x): Vec => [x, Math.max(level, bed(x) + RUNS)]);
  const past = xs(DAM_X, 3, 24);
  out.push(
    group({ key: "pond" }, [
      path(
        P.polyline(
          [...top, ...pond.map((x): Vec => [x, bed(x) - 0.01]).reverse()],
          true,
        ),
        { key: "water", fill: WATER, stroke: null },
      ),
      path(
        P.polyline(
          [...top, ...top.map(([x, y]): Vec => [x, y - 0.035]).reverse()],
          true,
        ),
        { key: "surface", fill: toned(WATER, 0.1), stroke: null },
      ),
    ]),
    path(
      P.polyline(
        [
          ...past.map((x): Vec => [x, bed(x) + lerp(RUNS, 0.075, up)]),
          ...past.map((x): Vec => [x, bed(x) - 0.01]).reverse(),
        ],
        true,
      ),
      { key: "stream", fill: WATER, stroke: null },
    ),
  );
  // The lodge: a heap of sticks and mud, hollow over the water, its ways in under it.
  const built = smoothstep(clamp((done - 0.2) / 0.55));
  if (built > 0) {
    out.push(lodge(built, waterAt(1)));
  }
  // The dam: sticks across one another, mud and stones on the pond's side.
  const base = bed(DAM_X);
  const foot = 0.78 * (0.35 + 0.65 * up);
  const lean = 0.36 * (0.35 + 0.65 * up);
  const heap: Vec[] = [
    [DAM_X - foot, bed(DAM_X - foot) - 0.03],
    [DAM_X - 0.5 * foot, lerp(base, crestY, 0.56)],
    [DAM_X - 0.12, crestY],
    [DAM_X + 0.1, crestY],
    [DAM_X + 0.62 * lean, lerp(base, crestY, 0.5)],
    [DAM_X + lean, bed(DAM_X + lean) - 0.03],
  ];
  const sticks: Element[] = [];
  const COUNT = 34;
  for (let i = 0; i < COUNT; i++) {
    // Laid from the bottom up, each in its place once the dam is that high.
    const rise = (i + 0.5) / COUNT;
    const laid = clamp(up * (COUNT + 1) - i);
    if (laid <= 0) {
      continue;
    }
    const wide = lerp(1, 0.2, rise);
    const r = (i * 0.618) % 1;
    const x = DAM_X + lerp(-0.6, 0.32, r) * wide;
    const y = base + 0.03 + rise * (CREST + 0.06);
    const tilt = ((i * 47) % 60) - 30;
    const long = lerp(0.3, 0.17, rise) * (0.8 + 0.5 * ((i * 0.37) % 1));
    const d = turn([long, 0], tilt);
    const drop = 0.25 * (1 - laid);
    sticks.push(
      stick(
        `stick${i}`,
        [x - d[0], y - d[1] + drop],
        [x + d[0], y + d[1] + drop],
        0.05 + 0.014 * ((i * 0.27) % 1),
        toned(STICK, [0, 0.08, -0.07, 0.04][i % 4]!),
      ),
    );
  }
  const face: Vec[] = [
    [DAM_X - foot - 0.1, bed(DAM_X - foot) - 0.03],
    [DAM_X - 0.6 * foot, lerp(base, crestY, 0.5)],
    [DAM_X - 0.16, crestY - 0.05],
    [DAM_X - 0.06, crestY - 0.06],
    [DAM_X - 0.3 * foot, lerp(base, crestY, 0.4)],
    [DAM_X - 0.5 * foot, bed(DAM_X) - 0.03],
  ];
  out.push(
    group({ key: "dam" }, [
      path(P.polyline(heap, true), {
        key: "heap",
        fill: toned(STICK, -0.14),
        stroke: null,
      }),
      group({ key: "sticks" }, sticks),
      path(P.smooth(face, true), { key: "mud", fill: MUD, stroke: null }),
    ]),
    path(
      P.polyline(
        [
          ...xs(-3, 3, 60).map((x): Vec => [x, bed(x)]),
          [3, DAM_BOUNDS[1]],
          [-3, DAM_BOUNDS[1]],
        ],
        true,
      ),
      { key: "bank", fill: GROUND, stroke: null },
    ),
  );
  // It stands where it works, on the crest, a stick in its teeth.
  out.push(
    group(
      { key: "builder", at: [DAM_X + 0.02, crestY - 0.01] as Vec },
      builder(0.36),
    ),
  );
  return out;
}

/** The lodge `t` of the way built, in a pond that will stand at `level`. */
function lodge(t: number, level: number): Element {
  const x = LODGE_X;
  const floor = bed(x);
  const high = (level + 0.62 - floor) * t;
  const half = 0.98 * (0.5 + 0.5 * t);
  const dome = (k: number): Vec[] =>
    Array.from({ length: 25 }, (_, i): Vec => {
      const a = Math.PI * (1 - i / 24);
      return [
        x + k * half * libm.cos(a),
        floor - 0.12 + k * (high + 0.1) * libm.pow(libm.sin(a), 0.82),
      ];
    });
  const sticks = Array.from({ length: 64 }, (_, i) => {
    const a = Math.PI * ((i * 0.618034) % 1);
    const k = 0.5 + 0.48 * ((i * 0.381966) % 1);
    const c: Vec = [
      x + k * half * libm.cos(a),
      floor + k * high * libm.pow(Math.max(0, libm.sin(a)), 0.82),
    ];
    const along = (a * 180) / Math.PI - 90 + (((i * 53) % 50) - 25);
    const d = turn([0.15 * (0.5 + 0.5 * t), 0], along);
    return stick(
      `stick${i}`,
      [c[0] - d[0], Math.max(floor, c[1] - d[1])],
      [c[0] + d[0], Math.max(floor, c[1] + d[1])],
      0.045,
      toned(STICK, [0.02, 0.09, -0.05][i % 3]!),
    );
  });
  const shape = P.polyline(dome(1), true);
  const open = smoothstep(clamp((t - 0.55) / 0.45));
  const shelf = level + 0.07;
  // Its room, on a shelf over the water, and two ways down out of it.
  const room: Vec[] = [
    [x - 0.4, shelf],
    [x - 0.34, shelf + 0.2],
    [x, shelf + 0.3],
    [x + 0.34, shelf + 0.2],
    [x + 0.4, shelf],
  ];
  const way = (dir: 1 | -1): Vec[] => [
    [x + dir * 0.26, level],
    [x + dir * 0.4, lerp(level, floor, 0.45)],
    [x + dir * 0.72, lerp(level, floor, 0.62)],
    [x + dir * 1.1, lerp(level, floor, 0.6)],
  ];
  return group({ key: "lodge" }, [
    path(shape, { key: "heap", fill: mix(STICK, MUD, 0.6), stroke: null }),
    group({ key: "sticks" }, sticks),
    ...(open <= 0
      ? []
      : [
          group({ key: "entrances", opacity: open, clip: shape }, [
            ...([-1, 1] as const).map((dir, i) =>
              path(
                P.smooth(
                  ribbon(
                    bent(way(dir)[0]!, way(dir)[1]!, way(dir)[2]!, 10).concat([
                      way(dir)[3]!,
                    ]),
                    [0.15, 0.15, 0.16, 0.2],
                  ),
                  true,
                ),
                {
                  key: `way${i}`,
                  fill: WATER,
                  stroke: null,
                },
              ),
            ),
          ]),
          group({ key: "chamber", opacity: open }, [
            path(P.smooth(room, true), {
              key: "room",
              fill: "#3b2d22",
              stroke: null,
            }),
          ]),
        ]),
  ]);
}
