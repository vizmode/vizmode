/**
 * A flagellate (cell.ts), as Euglena is: a spindle drawn along by the
 * one flagellum that comes out of the pocket at its front, green with
 * chloroplasts, and with an eyespot beside the sensor that light falls
 * on. It is drawn cut along its length, its front to the right.
 *
 * `dark` takes it from the light, 0, where it makes its own food as a
 * plant does, to days in the dark, 1, where its chloroplasts have shrunk
 * and paled and it takes in food from the water. The light and the food
 * are drawn only while it is given.
 */

import { mix } from "./draw.ts";
import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, seeded } from "./plant-geom.ts";
import {
  TAU,
  around,
  darker,
  dots,
  facets,
  inset,
  inside,
  lighter,
  normals,
  put,
  ribbon,
  rings,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { hueOf, part, under, unnamed } from "./cell-draw.ts";
import { filling, smoothly } from "./cell-motile.ts";
import { Room } from "./cell-layout.ts";
import { contractile, golgi, mitochondria } from "./cell-organelles.ts";
import type { Place } from "./cell-organelles.ts";
import type { CellBuild, Drawing } from "./cell-types.ts";

/** Half the spindle's width at `x` along it, over its greatest: blunt in front, drawn out behind. */
const wideAt = (x: number): number =>
  Math.sqrt(Math.max(0, 1 - x * x)) *
  (x < 0 ? 1 - 0.55 * libm.pow(-x, 1.5) : 1 - 0.1 * x * x);

/** How thick its skin is drawn. */
const SKIN = 0.045;

/** The spindle's outline, or one `less` within it, drawn in further at its fine rear. */
const spindle = (w: number, less = 0): Vec[] =>
  Array.from({ length: 96 }, (_, i): Vec => {
    const a = (i / 96) * TAU;
    const x = libm.cos(a);
    return [
      x * (1 - less * (x < 0 ? 2.2 : 1)),
      Math.sign(libm.sin(a)) * (w - less) * wideAt(x),
    ];
  });

const NUCLEUS: Vec = [-0.17, 0];
/** The pocket's middle, and where the contractile vacuole empties into it. */
const POCKET: Vec = [0.7, 0];
const PUMP: Vec = [0.655, -0.115];
const STACK: Vec = [0.47, -0.02];

/** How much less than its own size a fixture is drawn in a cell too thin for it. */
const slim = (w: number): number => Math.min(1, w / 0.3);

interface Held {
  readonly chloroplasts: readonly Place[];
  readonly mitochondria: readonly Place[];
  readonly paramylon: readonly Place[];
}

const HELD_IN = new Map<string, Held>();

/**
 * Where what it holds lies, in the light: its chloroplasts along either
 * side and one across the middle, and the rest in the room left. They
 * stay there as it goes into the dark.
 */
function heldIn(b: CellBuild): Held {
  const { has, sizes, width: w, seed } = b;
  const key = JSON.stringify([has, sizes, w, seed]);
  const hit = HELD_IN.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const k = slim(w);
  const room = new Room(spindle(w, SKIN + 0.008), seed + 3);
  if (has.nucleus > 0) {
    room.bar(NUCLEUS, sizes.nucleus * 1.06 * k);
  }
  room.bar(POCKET, 0.1 * k);
  room.along([POCKET, [1, 0]], 0.045);
  room.bar([PUMP[0], PUMP[1] * k], sizes.contractileVacuoles * k + 0.01);
  room.bar([0.775, 0.085 * k], 0.06);
  if (has.golgi > 0) {
    room.bar(STACK, sizes.golgi * k + 0.01);
  }
  // Along the sides, above first, as many as leave one for the middle.
  const n = has.chloroplasts;
  const sides = n > 2 ? n - 1 : n;
  const above = Math.ceil(sides / 2);
  const chloroplasts: Place[] = [];
  const put1 = (at: Vec, turn: number, size: number): void => {
    chloroplasts.push({ at, turn, size, seed: chloroplasts.length + 1 });
    for (const u of [-0.75, 0, 0.75]) {
      const across = size * DEEP * (1 - 0.3 * Math.abs(u));
      room.bar(put([(u * size) / 2, 0], at, turn), across);
    }
  };
  for (const [side, m] of [
    [1, above],
    [-1, sides - above],
  ] as const) {
    const step = 0.92 / Math.max(1, m);
    const size = Math.min(sizes.chloroplasts * 2 * k, step * 0.94);
    for (let i = 0; i < m; i++) {
      const x = 0.41 - step * (i + 0.5);
      const y = (w - SKIN) * wideAt(x) - size * DEEP - 0.012;
      const lean = ((w - SKIN) * (wideAt(x + 0.05) - wideAt(x - 0.05))) / 0.1;
      put1([x, side * y], side * libm.atan2(lean, 1), size);
    }
  }
  if (n > sides) {
    put1([0.2, 0], 0.16 * k, sizes.chloroplasts * 2 * k);
  }
  const held: Held = {
    chloroplasts,
    mitochondria: room.place(has.mitochondria, sizes.mitochondria * 2, 0.5),
    paramylon: room.place(has.paramylon, sizes.paramylon * 2, 0.62),
  };
  if (HELD_IN.size > 24) {
    HELD_IN.clear();
  }
  HELD_IN.set(key, held);
  return held;
}

/** Half a chloroplast's depth, over its length. */
const DEEP = 0.21;

export function flagellate(b: CellBuild): Drawing {
  const c = b.colors;
  const w = b.width;
  const dark = clamp(b.dark ?? 0);
  const k = slim(w);
  const loop = spindle(w);
  const inner = spindle(w, SKIN);

  // ----- Its skin: strips of protein that wind round it.
  const teeth = around(loop, 120);
  const out = normals(teeth);
  const strips = teeth.map((p, i): Vec[] => {
    const q = out[i]!;
    // Each crosses the skin aslant, as a strip that winds does.
    return [
      [p[0] - q[0] * 0.003, p[1] - q[1] * 0.003],
      [p[0] - q[0] * 0.026 + 0.02, p[1] - q[1] * 0.026],
    ];
  });
  const skin: Element[] = [
    ...part("pellicle", [
      soft([under(loop, 0.09)], darker(c.membrane, 0.1), { key: "outside" }),
      soft([loop], c.membrane),
      strokes(strips, darker(c.membrane, 0.16), 0.007),
      rings([spindle(w, 0.034)], lighter(c.membrane, 0.2), 0.006),
    ]),
    ...part("cytoplasm", [soft([inner], c.cytoplasm)]),
  ];
  const rnd = seeded(b.seed);
  const specks: [number, number, number][] = [];
  const within = spindle(w, 0.07);
  for (let i = 0; i < 130; i++) {
    const p: Vec = [rnd() * 2 - 1, (rnd() * 2 - 1) * w];
    if (inside(within, p)) {
      specks.push([p[0], p[1], 0.0035 + 0.0035 * rnd()]);
    }
  }

  // ----- The pocket at its front, and what stands in it.
  const floor: Vec = [0.63, 0];
  const pocket = smoothly([
    floor,
    [0.7, 0.002],
    [0.79, 0.003],
    [0.9, 0.005],
    [0.965, 0.006],
  ]);
  const deep = (less: number): Vec[] =>
    ribbon(pocket, (u) => {
      const bulb = 0.062 * libm.sin(Math.PI * clamp(u / 0.62 + 0.12));
      return Math.max(0.02, bulb * k) - less;
    });
  const root: Vec = [0.645, -0.018];
  // The long flagellum: out by the pocket's mouth, round, and back
  // beside the body, a wave running along it.
  const long = b.sizes.flagella * 2;
  const down = w - 0.3;
  const way = smoothly([
    root,
    [0.74, -0.006],
    [0.88, 0.008],
    [1.02, -0.014],
    [1.16, -0.06 - down * 0.2],
    [1.23, -0.17 - down * 0.5],
    [1.17, -0.29 - down * 0.8],
    [1.02, -0.36 - down],
    [0.8, -0.4 - down],
    [0.55, -0.43 - down],
    [0.28, -0.45 - down],
    [0.0, -0.455 - down],
    [-0.3, -0.45 - down],
  ]);
  let run = 0;
  const line: Vec[] = [way[0]!];
  for (let i = 1; i < way.length; i++) {
    const [p, q] = [way[i - 1]!, way[i]!];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (run + d > long) {
      break;
    }
    run += d;
    const n = [-(q[1] - p[1]) / (d || 1), (q[0] - p[0]) / (d || 1)];
    const high = 0.034 * smoothstep(clamp((run - 0.75) / 0.5));
    const a = high * libm.sin(TAU * (run / 0.42 - b.swim * 2));
    line.push([q[0] + n[0]! * a, q[1] + n[1]! * a]);
  }
  const short: Vec[] = [
    [0.645, 0.02],
    [0.69, 0.03],
    [0.735, 0.022],
  ];
  const swelling: Vec = [0.775, 0.0];

  // ----- What it lives by.
  const held = heldIn(b);
  const green = mix(c.chloroplasts, c.paramylon, 0.62 * dark);
  const plastids = held.chloroplasts.map((p) => ({
    ...p,
    size: p.size * lerp(1, 0.5, dark),
  }));
  const disc = (p: Place, k: number): Vec[] =>
    Array.from({ length: 22 }, (_, i): Vec => {
      const a = (i / 22) * TAU;
      return put(
        [(p.size / 2 - k) * libm.cos(a), (p.size * DEEP - k) * libm.sin(a)],
        p.at,
        p.turn,
      );
    });
  const grains = held.paramylon.map((p) =>
    Array.from({ length: 16 }, (_, j): Vec => {
      const a = (j / 16) * TAU;
      return put(
        [(p.size / 2) * libm.cos(a), p.size * 0.3 * libm.sin(a)],
        p.at,
        p.turn,
      );
    }),
  );
  const N = NUCLEUS;
  const nr = b.sizes.nucleus * k;
  const nHue = hueOf(c, "nucleus");
  const egg = (r: number): Vec[] =>
    Array.from({ length: 28 }, (_, i): Vec => {
      const a = (i / 28) * TAU;
      return [N[0] + r * 1.06 * libm.cos(a), N[1] + r * 0.9 * libm.sin(a)];
    });
  const full = filling(b.pump + 0.6);

  // ----- The light on it, or the food it takes in without.
  const rays = [-0.42, -0.14, 0.14, 0.42].map((x): Vec[] => [
    [x - 0.16, 0.84],
    [x, 0.47],
  ]);
  const heads = rays.map(([a, z]): Vec[] => {
    const turn = libm.atan2(z![1] - a![1], z![0] - a![0]);
    return [
      put([0.05, 0], z!, turn),
      put([-0.04, 0.036], z!, turn),
      put([-0.04, -0.036], z!, turn),
    ];
  });
  const food: [number, number, number][] = [];
  const ways = 26;
  let outside: Vec | undefined;
  for (let i = 0; b.dark !== undefined && i < ways; i++) {
    const j = Math.floor(((i + 0.5) / ways) * loop.length);
    const p = loop[j]!;
    const n = normals(loop)[j]!;
    // Over the dark each comes from the water and goes in.
    const t = clamp((dark - 0.45) * 2.7 - 0.485 * hashed(i, 21));
    const far = lerp(
      0.26,
      i % 3 === 0 ? -0.075 : i % 3 === 1 ? 0.045 : 0.13,
      t,
    );
    const r = 0.017 * smoothstep(clamp((dark - 0.4) * 5));
    if (r > 0.001 && Math.abs(p[0]) < 0.97) {
      const at: Vec = [
        p[0] + n[0] * far + 0.03 * (hashed(i, 22) - 0.5),
        p[1] + n[1] * far + 0.03 * (hashed(i, 23) - 0.5),
      ];
      food.push([at[0], at[1], r]);
      if (i === 8) {
        // Of those that stay in the water, the one its label points to.
        outside = at;
      }
    }
  }

  return {
    els: [
      ...part(
        "sunlight",
        b.dark === undefined
          ? []
          : [strokes(rays, c.sunlight, 0.03), facets(heads, c.sunlight)],
        clamp(1 - dark * 1.8),
      ),
      ...skin,
      // Behind what the cell holds, where it has gone in.
      ...(food.length === 0
        ? []
        : part("nutrients", [dots(food, c.foodVacuoles)])),
      dots(specks, darker(c.cytoplasm, 0.09), { key: "grains" }),
      ...(b.has.mitochondria === 0
        ? []
        : part(
            "mitochondria",
            unnamed(mitochondria(held.mitochondria, hueOf(c, "mitochondria"))),
          )),
      ...(plastids.length === 0
        ? []
        : part("chloroplasts", [
            soft(
              plastids.map((p) => disc(p, 0)),
              darker(green, 0.1),
            ),
            soft(
              plastids.map((p) => disc(p, 0.008)),
              lighter(green, 0.06),
            ),
            // Its thylakoids lie in threes along it.
            strokes(
              plastids.flatMap((p) =>
                [-0.5, 0, 0.5].map((v): Vec[] =>
                  [-0.72, 0, 0.72].map((u) =>
                    put(
                      [
                        (p.size / 2) * u * (1 - 0.18 * Math.abs(v)),
                        p.size * DEEP * v * (1 - 0.35 * u * u),
                      ],
                      p.at,
                      p.turn,
                    ),
                  ),
                ),
              ),
              darker(green, 0.06),
              0.008,
            ),
          ])),
      ...(plastids.length === 0
        ? []
        : part("pyrenoids", [
            dots(
              plastids.map((p) => [p.at[0], p.at[1], p.size * 0.1]),
              lighter(c.paramylon, 0.02),
            ),
          ])),
      ...(grains.length === 0
        ? []
        : part("paramylon", [
            soft(grains, darker(c.paramylon, 0.14)),
            soft(
              grains.map((g) => inset(g, 0.006)),
              c.paramylon,
            ),
          ])),
      ...(b.has.golgi === 0
        ? []
        : part(
            "golgi",
            unnamed(
              golgi(
                [
                  {
                    at: STACK,
                    turn: 1.4,
                    size: b.sizes.golgi * 2 * k,
                    seed: 2,
                  },
                ],
                b.has.golgi,
                hueOf(c, "golgi"),
              ),
            ),
          )),
      ...(b.has.nucleus === 0
        ? []
        : [
            ...part("nucleus", [
              soft([egg(nr)], nHue.line),
              soft([egg(nr - 0.012)], mix(c.nucleus, "#ffffff", 0.56)),
              // Its chromatin, in short threads.
              strokes(
                Array.from({ length: 15 }, (_, i): Vec[] => {
                  const at = spoke(
                    N,
                    nr * (0.47 + 0.15 * hashed(i, 1)),
                    i * 2.4,
                  );
                  const a = TAU * hashed(i, 2);
                  return [spoke(at, 0.02, a), spoke(at, 0.02, a + Math.PI)];
                }),
                c.chromatin,
                0.015,
              ),
            ]),
            ...part("nucleolus", [
              dots([[N[0], N[1], nr * 0.28]], c.nucleolus),
            ]),
          ]),
      ...part("reservoir", [
        soft([deep(0)], c.membrane),
        soft([deep(0.01)], c.reservoir),
      ]),
      ...(b.has.contractileVacuoles === 0
        ? []
        : part(
            "contractileVacuoles",
            contractile(
              [
                {
                  at: [PUMP[0], PUMP[1] * k],
                  turn: 0,
                  size: b.sizes.contractileVacuoles * 2 * k,
                  seed: 4,
                  full,
                },
              ],
              0,
              hueOf(c, "contractileVacuoles"),
            ),
          )),
      ...(b.has.flagella === 0
        ? []
        : [
            ...part("flagellum", [
              strokes([line], darker(c.surface, 0.06), 0.026),
              strokes([line], lighter(c.surface, 0.08), 0.013),
            ]),
            ...(b.has.flagella < 2
              ? []
              : part("shortFlagellum", [strokes([short], c.surface, 0.018)])),
            ...part("lightSensor", [
              dots([[swelling[0], swelling[1], 0.024]], c.lightSensor),
            ]),
          ]),
      ...(b.has.eyespot === 0
        ? []
        : part("eyespot", [
            dots(
              Array.from({ length: 11 }, (_, i) => {
                const p = spoke(
                  [0.775, 0.077 * k],
                  0.036 * Math.sqrt((i + 0.4) / 11),
                  i * 2.4,
                );
                return [p[0], p[1], 0.0135] as const;
              }),
              c.eyespot,
            ),
          ])),
    ],
    anchors: {
      front: [1, 0],
      back: [-1, 0],
      ...(outside === undefined ? {} : { nutrients: outside }),
      // Within the pocket, clear of both flagella.
      reservoir: [0.7, -0.042 * k],
      ...(b.has.nucleus === 0
        ? {}
        : {
            nucleus: [N[0] - nr * 0.2, N[1] + nr * 0.66] as Vec,
          }),
    },
    reach: [
      ...under(loop, 0.09),
      ...stretch(way, 0, 1),
      ...way.map(([x, y]): Vec => [x, y - 0.05]),
      // The light above it, and the food in the water round it.
      ...(b.dark === undefined
        ? []
        : ([
            [-0.62, 0.84],
            [-1.1, 0],
            [1.1, -0.66],
          ] as const)),
    ],
  };
}
