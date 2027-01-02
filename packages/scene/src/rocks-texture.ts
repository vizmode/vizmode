/**
 * What rocks look like up close, drawn from fixed seeds: crystals that
 * grew until they met, grains with cement between them, bits of shell,
 * and minerals in sheets (rocks.ts). A tile is the same every time.
 */

import { dots, facets, hoops, soft } from "./cell-geom.ts";
import { random } from "./component.ts";
import { box, lines } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";

export type Square = readonly [x0: number, y0: number, x1: number, y1: number];
export const ROCKS = [
  "granite",
  "basalt",
  "sand",
  "sandstone",
  "limestone",
  "slate",
  "marble",
  "quartzite",
  "melt",
] as const;
export type Rock = (typeof ROCKS)[number];

export const TINT = {
  quartz: "#bab6b2",
  feldspar: "#dca791",
  paleFeldspar: "#eee4d6",
  mica: "#413c39",
  basalt: "#4d4e53",
  basaltLight: "#64656b",
  basaltDark: "#3b3c41",
  cement: "#b07c4c",
  grain: "#e2c28d",
  grainToo: "#d2a468",
  lime: "#cbc5b3",
  shell: "#f2eddf",
  shellToo: "#a49b85",
  slate: "#59626f",
  slateLight: "#717b88",
  slateDark: "#464e5a",
  marble: "#f0eeea",
  marbleToo: "#e1ded8",
  vein: "#b5b4b6",
  quartzite: "#e6d3b6",
  quartziteToo: "#d8bd97",
  seam: "#9a8a72",
  melt: "#d8432b",
  loose: "#8cc0dd",
} as const;
const BEHIND = { container: false } as const;

/** What of a loop is on the near side of a line through `a`, across `n`. */
export function cut(loop: readonly Vec[], a: Vec, n: Vec): Vec[] {
  const far = (p: Vec): number => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
  const out: Vec[] = [];
  for (const [i, p] of loop.entries()) {
    const q = loop[(i + 1) % loop.length]!;
    const [d, e] = [far(p), far(q)];
    if (d <= 0) {
      out.push(p);
    }
    if (d < 0 !== e < 0 && d !== e) {
      const t = d / (d - e);
      if (t > 0 && t < 1) {
        out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
      }
    }
  }
  return out;
}
/** Places for `n` crystals to begin in a square, none crowding another. */
export function seeds(
  seed: number,
  n: number,
  [x0, y0, x1, y1]: Square,
): Vec[] {
  const next = random(seed);
  const apart = 0.72 * Math.sqrt(((x1 - x0) * (y1 - y0)) / n);
  const out: Vec[] = [];
  for (let tries = 0; out.length < n && tries < n * 60; tries++) {
    const p: Vec = [lerp(x0, x1, next()), lerp(y0, y1, next())];
    const ease = 1 - tries / (n * 60);
    if (out.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > apart * ease)) {
      out.push(p);
    }
  }
  return out;
}
/** The room each crystal has in the end: what is nearer to it than to any other. */
export const rooms = (at: readonly Vec[], sq: Square): Vec[][] =>
  at.map((p) =>
    at.reduce<Vec[]>(
      (room, q) =>
        q === p
          ? room
          : cut(
              room,
              [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
              [q[0] - p[0], q[1] - p[1]],
            ),
      box(...sq),
    ),
  );
/** A crystal `r` across its faces so far, with six sides at its own turn, in the room it has. */
export const grown = (
  room: readonly Vec[],
  at: Vec,
  r: number,
  turn: number,
): Vec[] =>
  Array.from({ length: 6 }, (_, i) => turn + (i * Math.PI) / 3).reduce<Vec[]>(
    (loop, a) => {
      const n: Vec = [libm.cos(a), libm.sin(a)];
      return cut(loop, [at[0] + n[0] * r, at[1] + n[1] * r], n);
    },
    [...room],
  );
const middle = (loop: readonly Vec[]): Vec => [
  loop.reduce((a, p) => a + p[0], 0) / loop.length,
  loop.reduce((a, p) => a + p[1], 0) / loop.length,
];
const shrunk = (loop: readonly Vec[], by: number): Vec[] => {
  const m = middle(loop);
  return loop.map((p): Vec => [lerp(m[0], p[0], by), lerp(m[1], p[1], by)]);
};
/** Loops by the color a fixed chance gives each. */
function tinted(
  loops: readonly (readonly Vec[])[],
  seed: number,
  shares: readonly (readonly [string, number])[],
  draw: (loops: Vec[][], tint: string, key: string) => Element,
): Element[] {
  const next = random(seed);
  const by = new Map<string, Vec[][]>(shares.map(([t]) => [t, []]));
  for (const loop of loops) {
    let c = next();
    const [tint] = shares.find(([, s]) => (c -= s) <= 0) ?? shares.at(-1)!;
    by.get(tint)!.push([...loop]);
  }
  return [...by]
    .filter(([, l]) => l.length > 0)
    .map(([tint, l], i) => draw(l, tint, `mineral${i}`));
}
const flat = (l: Vec[][], tint: string, key: string): Element =>
  facets(l, tint, { key, ...BEHIND });
/** Granite's minerals, and how much of it each is. */
export const GRANITE = [
  [TINT.quartz, 0.3],
  [TINT.feldspar, 0.36],
  [TINT.paleFeldspar, 0.24],
  [TINT.mica, 0.1],
] as const;
/** The square a texture is made in, which is then moved. */
const UNIT: Square = [0, 0, 1, 1];
const made = new Map<Rock, (at: (p: Vec) => Vec, k: number) => Element[]>();
function make(rock: Rock): (at: (p: Vec) => Vec, k: number) => Element[] {
  const ground =
    (tint: string) =>
    (at: (p: Vec) => Vec): Element =>
      facets([box(...UNIT).map(at)], tint, { key: "rockFace", ...BEHIND });
  const moved = (l: readonly (readonly Vec[])[], at: (p: Vec) => Vec) =>
    l.map((o) => o.map(at));
  const specks = (
    seed: number,
    n: number,
    tint: string,
    r: number,
    key: string,
  ) => {
    const next = random(seed);
    const ps = Array.from({ length: n }, () => [
      0.01 + 0.98 * next(),
      0.01 + 0.98 * next(),
      r * (0.6 + 0.8 * next()),
    ]);
    return (at: (p: Vec) => Vec, k: number): Element =>
      dots(
        ps.map(([x, y, s]) => [...at([x!, y!]), s! * k] as const),
        tint,
        { key, ...BEHIND },
      );
  };
  switch (rock) {
    case "granite": {
      const l = rooms(seeds(11, 95, UNIT), UNIT).map((o) => shrunk(o, 0.965));
      return (at) => [
        ground(TINT.seam)(at),
        ...tinted(moved(l, at), 12, GRANITE, flat),
      ];
    }
    case "basalt": {
      const light = specks(21, 210, TINT.basaltLight, 0.006, "fineLight");
      const dark = specks(22, 210, TINT.basaltDark, 0.006, "fineDark");
      return (at, k) => [ground(TINT.basalt)(at), light(at, k), dark(at, k)];
    }
    case "sand":
    case "sandstone": {
      const loose = rock === "sand";
      const l = rooms(seeds(31, 150, UNIT), UNIT).map((o) =>
        shrunk(o, loose ? 0.7 : 0.86),
      );
      return (at) => [
        ground(loose ? TINT.loose : TINT.cement)(at),
        ...tinted(
          moved(l, at),
          32,
          [
            [TINT.grain, 0.6],
            [TINT.grainToo, 0.4],
          ],
          (o, tint, key) => soft(o, tint, { key, ...BEHIND }),
        ),
      ];
    }
    case "limestone": {
      const next = random(41);
      const at0 = seeds(42, 32, [0.1, 0.1, 0.9, 0.9]);
      const fans: Vec[][] = [];
      const ribs: Vec[][] = [];
      const rings: (readonly [number, number, number])[] = [];
      const bits: Vec[][] = [];
      for (const [i, [x, y]] of at0.entries()) {
        const turn = next() * 2 * Math.PI;
        const r = 0.045 + 0.04 * next();
        const on = (a: number, d: number): Vec => [
          x + d * libm.cos(turn + a),
          y + d * libm.sin(turn + a),
        ];
        if (i % 3 === 0) {
          fans.push([
            on(Math.PI, r * 0.7),
            ...Array.from({ length: 13 }, (_, j) => on(-1.25 + j * 0.208, r)),
          ]);
          ribs.push(
            ...[-0.75, -0.25, 0.25, 0.75].map((a) => [
              on(Math.PI, r * 0.5),
              on(a, r * 0.92),
            ]),
          );
        } else if (i % 3 === 1) {
          rings.push([x, y, r * 0.62]);
        } else {
          bits.push(
            Array.from({ length: 9 }, (_, j) => on(-0.9 + j * 0.225, r * 1.1)),
          );
        }
      }
      const powder = specks(43, 160, TINT.shellToo, 0.0045, "powder");
      return (at, k) => [
        ground(TINT.lime)(at),
        powder(at, k),
        facets(moved(fans, at), TINT.shell, { key: "shells", ...BEHIND }),
        lines(moved(ribs, at), 0.007 * k, {
          key: "ribs",
          stroke: TINT.shellToo,
        }),
        lines(moved(bits, at), 0.02 * k, {
          key: "shellBits",
          stroke: TINT.shell,
        }),
        hoops(
          rings.map(([x, y, r]) => [...at([x, y]), r * k] as const),
          TINT.shell,
          0.016 * k,
          { key: "stems" },
        ),
      ];
    }
    case "slate": {
      const next = random(51);
      const sheet = (n: number): Vec[][] =>
        Array.from({ length: n }, () => {
          const [y, x, w, p] = [
            next(),
            next() * 0.7,
            0.25 + 0.6 * next(),
            next(),
          ];
          return Array.from({ length: 9 }, (_, i): Vec => {
            const u = Math.min(0.995, x + (w * i) / 8);
            return [
              Math.max(0.005, u),
              0.02 + 0.93 * y + 0.006 * libm.sin(9 * u + 6 * p) + 0.02 * u,
            ];
          });
        });
      const [light, dark] = [sheet(46), sheet(46)];
      return (at, k) => [
        ground(TINT.slate)(at),
        lines(moved(light, at), 0.006 * k, {
          key: "sheetsLight",
          stroke: TINT.slateLight,
        }),
        lines(moved(dark, at), 0.007 * k, {
          key: "sheetsDark",
          stroke: TINT.slateDark,
        }),
      ];
    }
    case "marble":
    case "quartzite": {
      const pure = rock === "marble";
      const l = rooms(seeds(pure ? 61 : 71, pure ? 120 : 150, UNIT), UNIT).map(
        (o) => shrunk(o, 0.955),
      );
      const veined = (o: readonly Vec[]): boolean => {
        const [x, y] = middle(o);
        const d = y - 0.35 - 0.5 * x - 0.06 * libm.sin(8 * x);
        return pure && d * d < 0.0022;
      };
      return (at) => [
        ground(pure ? TINT.vein : TINT.seam)(at),
        ...tinted(
          moved(
            l.filter((o) => !veined(o)),
            at,
          ),
          62,
          pure
            ? [
                [TINT.marble, 0.6],
                [TINT.marbleToo, 0.4],
              ]
            : [
                [TINT.quartzite, 0.6],
                [TINT.quartziteToo, 0.4],
              ],
          flat,
        ),
      ];
    }
    default:
      return (at) => [ground(TINT.melt)(at)];
  }
}
/** A piece of rock up close, in a square. */
export function rockTile(rock: Rock, [x0, y0, x1, y1]: Square): Element[] {
  const draw = made.get(rock) ?? make(rock);
  made.set(rock, draw);
  return draw(
    ([x, y]) => [lerp(x0, x1, x), lerp(y0, y1, y)],
    (x1 - x0 + y1 - y0) / 2,
  );
}
