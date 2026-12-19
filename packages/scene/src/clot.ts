/**
 * Clot: how a cut in a small blood vessel stops bleeding
 * (notebooks/assets.md, "how a cut stops bleeding"). The vessel is cut
 * along its length, to one scale in micrometers by `UM`, with the red
 * cells, plasma and colors of GasExchange.
 *
 * `clot` counts it: opened, plugged with platelets, netted with fibrin,
 * healed, and the clot gone. Blood goes by as it counts. With hemophilia
 * the threads are not made, so nothing after the plug happens and the
 * bleeding goes on. In a vessel whose wall is unbroken the same steps
 * fill the vessel instead.
 */

import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  lighter,
  put,
  rings,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { HUES as BLOOD, UM } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { along, eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const WALLS = ["cut", "unbroken"] as const;

/** The places `clot` rests at. */
export const CLOT_STEPS = [
  "a whole vessel, its platelets smooth and loose",
  "its wall opened, and blood leaking out",
  "platelets stuck in the gap, spiky, as a plug",
  "fibrin threads netting the plug and red cells; the bleeding stopped",
  "the wall healed under what is left of the clot",
  "the clot dissolved",
] as const;
const LAST = CLOT_STEPS.length - 1;

export interface ClotBuild {
  readonly clot: number;
  readonly wall: (typeof WALLS)[number];
  readonly hemophilia: boolean;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

export const HUES = {
  platelet: "#8d6cc2",
  fibrin: "#7c5a1e",
  tissue: BLOOD.fibers,
  fiber: BLOOD.fiber,
  collagen: "#d9b08a",
  lining: BLOOD.capillary,
  plasma: BLOOD.plasma,
  red: BLOOD.rich,
  bar: BLOOD.bar,
} as const;

// ----- Where things are -------------------------------------------------------------

const HALF = 3.8;
/** The bore, 15 micrometers: a small vessel. */
const TOP = 1.95;
export const FLOOR = -0.5;
const LINING = 0.17;
const COLLAGEN = 0.3;
const ROOF = TOP + LINING + 0.28;
const BOTTOM = -2.55;
/** Half the gap the cut leaves in the wall, 11 micrometers across the lumen. */
export const GAP = 0.95;
/** Half the patch of lining lost where the wall is not cut through. */
const PATCH = 1.15;

/** Half the gap, `y` up, narrower away from the blood. */
const gapAt = (y: number): number =>
  lerp(GAP, 0.74, clamp((FLOOR - y) / (FLOOR - BOTTOM)));

/** What the count stands at: with no threads made, nothing after the plug. */
const stands = (b: ClotBuild): number =>
  b.hemophilia ? Math.min(b.clot, 2) : b.clot;

/**
 * How far the blood has gone by at a count. In a vessel the clot fills it
 * slows to a stop as the threads come, and goes again as the clot does.
 */
export function flowAt(b: ClotBuild): number {
  const t = b.clot;
  if (b.wall === "cut" || b.hemophilia || t < 2) {
    return t;
  }
  const slow = Math.min(t, 3) - 2;
  const again = Math.max(t, 4) - 4;
  return 2 + slow - (slow * slow) / 2 + (again * again) / 2;
}

// ----- Red cells ----------------------------------------------------------------------

/** A red cell, 7.5 micrometers across, `face` on (1) or edge on (0), turned by `a`. */
export interface Red {
  readonly at: Vec;
  readonly a: number;
  readonly face: number;
}
const WIDE = (7.5 / 2) * UM;
const THICK = (2.5 / 2) * UM;
function redLoop({ at, a, face }: Red, k = 1): Vec[] {
  return Array.from({ length: 28 }, (_, i): Vec => {
    const u = (2 * Math.PI * i) / 28;
    const x = libm.cos(u);
    const thin = 1 - 0.36 * (1 - face) * libm.exp(-(x * x) / 0.2);
    return put(
      [k * WIDE * x, k * lerp(THICK, WIDE, face) * thin * libm.sin(u)],
      at,
      a,
    );
  });
}
/** Red cells, `k` times the size they are in this vessel. */
export const redCells = (all: readonly Red[], k = 1): Element[] =>
  all.flatMap((c, i) => [
    soft([redLoop(c, k)], HUES.red, { key: `cell${i}` }),
    rings([redLoop(c, k)], darker(HUES.red, 0.17), 0.022 * k, {
      key: `edge${i}`,
    }),
    ...(c.face < 0.35
      ? []
      : [
          soft([redLoop(c, 0.42 * k)], darker(HUES.red, 0.07), {
            key: `dip${i}`,
          }),
        ]),
  ]);

const PERIOD = 2 * HALF + 2;
const SPEED = 2.6;
const LANE = 5;
/** The clot's height over the floor of the vessel. */
const heapAt = (b: ClotBuild): number => {
  const t = stands(b);
  const up = eased(t, 1.2, 2.2) * (1 - eased(t, 4.1, 5));
  return up * (b.wall === "cut" ? 0.55 : TOP - FLOOR);
};

/** The red cells in the stream, which go over a clot that leaves them room. */
function stream(b: ClotBuild): Red[] {
  const gone = SPEED * flowAt(b);
  const heap = heapAt(b);
  const shut =
    b.wall === "unbroken" && !b.hemophilia
      ? eased(b.clot, 2, 3) * (1 - eased(b.clot, 4, 4.8))
      : 0;
  return [0, 1]
    .flatMap((lane) =>
      Array.from({ length: LANE }, (_, i): Red => {
        const n = lane * LANE + i;
        const x =
          ((((i + 0.5 * lane + 0.3 * (hashed(n, 2) - 0.5)) * PERIOD) / LANE +
            gone) %
            PERIOD) -
          PERIOD / 2;
        const over = heap * libm.exp(-(x * x) / 1.5);
        const y = lane === 0 ? 1.32 : 0.22;
        const low = Math.min(
          y + (lane === 1 ? 0.55 * over : 0.12 * over),
          1.45,
        );
        return {
          at: [x, low + 0.1 * (hashed(n, 3) - 0.5)],
          a: 0.5 * (hashed(n, 4) - 0.5) + 0.3 * gone * (hashed(n, 5) - 0.5),
          face:
            lane === 1 ? 0.1 + 0.4 * hashed(n, 6) : 0.25 + 0.5 * hashed(n, 6),
        };
      }),
    )
    .filter(({ at: [x] }) => shut === 0 || Math.abs(x) > 2.1 * shut);
}

/** When each red cell that leaks sets off, and how long it takes. */
const LEAKS = Array.from({ length: 18 }, (_, i) => 0.5 + 0.26 * i);
const OUT = 0.85;
/** The red cells on their way out of the gap, none once the threads hold. */
export function leaking(b: ClotBuild): Red[] {
  const until = b.hemophilia ? Infinity : 1.75;
  return b.wall === "unbroken"
    ? []
    : LEAKS.flatMap((from, i): Red[] => {
        const u = (b.clot - from) / OUT;
        if (u <= 0 || u >= 1 || from > until) {
          return [];
        }
        // Past a plug, it squeezes by on the side that gave way.
        const side = from > 1.6 ? 0.42 : 0.5 * (hashed(i, 8) - 0.5);
        return [
          {
            at: along(
              [
                [-1.5, 0.2],
                [side * 0.6, -0.2],
                [side, -1.4],
                [side * 0.8, BOTTOM - 0.7],
              ],
              u,
            ),
            a: 1.2 * u + hashed(i, 9),
            face: 0.15,
          },
        ];
      });
}

/** The red cells the threads hold, where they come to rest. */
const HELD: Readonly<
  Record<
    ClotBuild["wall"],
    readonly (readonly [number, number, number, number])[]
  >
> = {
  cut: [
    [-0.28, -1.72, 0.5, 0.2],
    [0.3, -2.12, -0.4, 0.3],
    [-0.62, 0.06, 0.25, 0.1],
    [0.52, 0.12, -0.35, 0.2],
  ],
  unbroken: [
    [-1.2, 0.62, 1, 0.2],
    [-0.75, 1.42, 0.5, 0.3],
    [0.15, 1.5, -0.2, 0.25],
    [0.95, 1.15, -0.9, 0.2],
    [-1.75, 1.35, 1.3, 0.2],
    [-1.8, 0.25, 0.3, 0.3],
  ],
};
function held(b: ClotBuild): Red[] {
  if (b.hemophilia) {
    return [];
  }
  const t = stands(b);
  const d = eased(t, 4.05, 4.9);
  return HELD[b.wall].flatMap(([x, y, a, face], i): Red[] => {
    const from = y < FLOOR ? 1.5 + 0.12 * i : 1.9 + 0.12 * i;
    const u = eased(t, from, from + 0.75);
    // What is under the healed wall has gone into it.
    const healed = y < FLOOR && t > 3.1 ? eased(t, 3.15, 3.8) : 0;
    if (u === 0 || healed === 1 || d === 1) {
      return [];
    }
    const start: Vec = [-HALF - 0.7, clamp(y, 0.2, 1.4)];
    const way =
      y < FLOOR
        ? [start, [-1.1, 0.1] as Vec, [0, -0.5] as Vec, [x, y] as Vec]
        : [start, [x, y] as Vec];
    const at = along(way, u);
    return [
      {
        at: [at[0] + 5.2 * d, at[1] + 0.3 * d] as Vec,
        a: a + 2 * (1 - u) + d,
        face,
      },
    ].filter(() => healed < 0.6);
  });
}

// ----- Platelets ------------------------------------------------------------------------

/** A platelet, 2.5 micrometers across: a smooth disc, or spread out in spikes. */
export interface Plate {
  readonly at: Vec;
  readonly a: number;
  /** 0 a smooth disc, 1 spread and spiky. */
  readonly spiky: number;
  readonly k: number;
}
const DISC = (2.5 / 2) * UM;
function plateLoop({ at, a, spiky, k }: Plate): Vec[] {
  const n = 42;
  return Array.from({ length: n }, (_, i): Vec => {
    const u = (2 * Math.PI * i) / n;
    const smooth: Vec = [DISC * libm.cos(u), 0.52 * DISC * libm.sin(u)];
    const arm = libm.pow(0.5 + 0.5 * libm.cos(7 * u), 3);
    const r = DISC * (0.74 + 0.72 * arm);
    const star: Vec = [r * libm.cos(u), r * libm.sin(u)];
    return put(
      [
        k * lerp(smooth[0], star[0], spiky),
        k * lerp(smooth[1], star[1], spiky),
      ],
      at,
      a,
    );
  });
}

/** Platelets, each `k` times the size it has come to in this vessel. */
export const platelets = (all: readonly Plate[], k = 1): Element[] => {
  const loops = all.map((p) => plateLoop(k === 1 ? p : { ...p, k: k * p.k }));
  return [
    soft(loops, HUES.platelet, { key: "plates" }),
    rings(loops, darker(HUES.platelet, 0.16), 0.016 * k),
    dots(
      all.filter((p) => p.k > 0.5).map(({ at }) => [...at, 0.045 * k] as const),
      lighter(HUES.platelet, 0.16),
      { key: "granules" },
    ),
  ];
};

/** Where platelets come to rest, those on the bare collagen first. */
const sitesOf = (wall: ClotBuild["wall"]): Vec[] => {
  const step = 0.4;
  const rows = wall === "cut" ? 5 : 7;
  const low = wall === "cut" ? FLOOR - 0.92 : FLOOR + 0.14;
  const sites: Vec[] = [];
  for (let j = 0; j < rows; j++) {
    const y = low + j * step * 0.87;
    const half =
      wall === "cut"
        ? y < FLOOR
          ? gapAt(y) - 0.12
          : GAP - 0.5 * (y - FLOOR)
        : 1.25 - 0.08 * j;
    for (let x = -half + (j % 2) * 0.2; x <= half + 0.01; x += step) {
      sites.push([x, y + 0.06 * (hashed(sites.length, 5) - 0.5)]);
    }
  }
  const far = ([x, y]: Vec): number =>
    wall === "cut" ? gapAt(y) - Math.abs(x) + 0.3 * Math.max(0, y - FLOOR) : y;
  return sites.toSorted((p, q) => far(p) - far(q));
};
const SITES = { cut: sitesOf("cut"), unbroken: sitesOf("unbroken") } as const;

/** The platelets of the plug that have set off, and how far each has come. */
export function plug(b: ClotBuild): (Plate & { readonly stuck: boolean })[] {
  const t = stands(b);
  const sites = SITES[b.wall];
  const d = eased(t, 4.05, 4.95);
  const heal = eased(t, 3.15, 4);
  // With no threads to hold it, the plug gives way on one side.
  const lost = b.hemophilia ? eased(b.clot, 2.05, 2.7) : 0;
  return sites.flatMap((site, k) => {
    const from = lerp(0.85, 1.3, k / (sites.length - 1));
    const u = eased(t, from, from + 0.42);
    const [x, y] = site;
    // What is under the wall as it heals goes into it, from the edges in.
    const covered =
      b.wall === "cut" && y < FLOOR + 0.02
        ? eased(
            heal,
            0.6 * (1 - Math.abs(x) / GAP),
            1 - (0.4 * Math.abs(x)) / GAP,
          )
        : 0;
    const gives = x > 0.12 ? lost : 0;
    const size = (1 - covered) * (1 - 0.5 * d);
    if (u === 0 || size < 0.05 || d === 1 || gives === 1) {
      return [];
    }
    const start: Vec = [
      -HALF - 0.5,
      lerp(FLOOR + 0.35, FLOOR + 0.9, hashed(k, 3)),
    ];
    const at = along([start, [-1.15, FLOOR + 0.42], site], u);
    const away: Vec = b.hemophilia
      ? [0.1 * gives, -3.2 * gives]
      : [5.4 * d * lerp(0.8, 1.2, hashed(k, 4)), 0.5 * d];
    return [
      {
        at: [at[0] + away[0], at[1] + away[1]] as Vec,
        a: 3 * hashed(k, 6) + 2.5 * (1 - u) + 2 * (d + gives),
        spiky: eased(t, from + 0.3, from + 0.55) * (1 - d),
        k: size,
        stuck: u === 1 && d === 0 && gives === 0,
      },
    ];
  });
}

/** The platelets going by, one to each ten or twenty red cells in life, and more here. */
function loose(b: ClotBuild): Plate[] {
  const gone = SPEED * flowAt(b);
  const shut =
    b.wall === "unbroken" && !b.hemophilia
      ? eased(b.clot, 2, 3) * (1 - eased(b.clot, 4, 4.8))
      : 0;
  return Array.from({ length: 6 }, (_, n): Plate => {
    const x =
      ((((n + 0.4 * hashed(n, 12)) * PERIOD) / 6 + 1.04 * gone) % PERIOD) -
      PERIOD / 2;
    const y = n % 2 === 0 ? TOP - 0.2 : 0.78 + 0.1 * hashed(n, 13);
    return {
      at: [x, y],
      a: 0.6 * (hashed(n, 14) - 0.5) + 0.5 * gone * (hashed(n, 15) - 0.5),
      spiky: 0,
      k: 1,
    };
  }).filter(({ at: [x] }) => shut === 0 || Math.abs(x) > 2 * shut);
}

// ----- Fibrin ------------------------------------------------------------------------------

/** The threads, each through the points it is strung on. */
const THREADS: Readonly<
  Record<ClotBuild["wall"], readonly (readonly Vec[])[]>
> = (() => {
  const wave = (a: Vec, b: Vec, n: number): Vec[] =>
    Array.from({ length: 13 }, (_, i): Vec => {
      const u = i / 12;
      const off =
        0.07 * libm.sin(9 * u + 2.1 * n) +
        (hashed(n, 21) - 0.5) * 0.35 * libm.sin(Math.PI * u);
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dx, dy);
      return [a[0] + dx * u - (dy / l) * off, a[1] + dy * u + (dx / l) * off];
    });
  const cut: Vec[][] = [];
  for (let n = 0; n < 18; n++) {
    const y0 = lerp(FLOOR + 0.02, -2.2, (n % 9) / 8);
    const y1 = lerp(FLOOR + 0.02, -2.2, hashed(n, 22));
    const s = n % 2 === 0 ? 1 : -1;
    cut.push(
      wave([-s * (gapAt(y0) + 0.05), y0], [s * (gapAt(y1) + 0.05), y1], n),
    );
  }
  for (let n = 0; n < 8; n++) {
    const s = n % 2 === 0 ? 1 : -1;
    cut.push(
      wave(
        [-s * lerp(1.15, 0.8, hashed(n, 23)), FLOOR + 0.05],
        [
          s * lerp(0.1, 0.85, hashed(n, 24)),
          lerp(FLOOR + 0.5, 0.42, hashed(n, 25)),
        ],
        n + 30,
      ),
    );
  }
  const unbroken: Vec[][] = [];
  for (let n = 0; n < 26; n++) {
    const u = (n % 13) / 12;
    const s = n % 2 === 0 ? 1 : -1;
    unbroken.push(
      wave(
        [-s * lerp(1.35, 1.9, hashed(n, 26)), lerp(FLOOR + 0.05, TOP - 0.1, u)],
        [
          s * lerp(0.7, 1.35, hashed(n, 27)),
          lerp(FLOOR + 0.05, TOP - 0.1, hashed(n, 28)),
        ],
        n + 50,
      ),
    );
  }
  return { cut, unbroken };
})();

const piece = (line: readonly Vec[], a: number, b: number): Vec[] =>
  Array.from({ length: 7 }, (_, i): Vec => {
    const v = lerp(a, b, i / 6) * (line.length - 1);
    const k = Math.min(Math.floor(v), line.length - 2);
    const [p, q] = [line[k]!, line[k + 1]!];
    return [lerp(p[0], q[0], v - k), lerp(p[1], q[1], v - k)];
  });

/** The threads as far as each is spun, or cut in pieces and going. */
export function threads(b: ClotBuild): Vec[][] {
  const t = stands(b);
  const all = THREADS[b.wall];
  const heal = eased(t, 3.15, 3.95);
  const d = eased(t, 4, 4.95);
  return all.flatMap((line, n): Vec[][] => {
    const from = lerp(2.05, 2.62, n / (all.length - 1));
    const u = eased(t, from, from + 0.36);
    const deep = b.wall === "cut" && n < 18;
    if (u === 0 || d === 1 || (deep && heal === 1)) {
      return [];
    }
    if (deep) {
      // As the wall closes it is shorter, from both ends.
      return [piece(line, 0.5 * heal, u - 0.5 * heal * u)].filter(
        () => heal < 0.96,
      );
    }
    return d === 0
      ? [piece(line, 0, u)]
      : [0, 1, 2].map((k) =>
          piece(
            line,
            (k + 0.5 - 0.42 * (1 - d)) / 3,
            (k + 0.5 + 0.42 * (1 - d)) / 3,
          ).map(([x, y]): Vec => [
            x + d * (2.5 + 1.6 * k),
            y + 0.5 * d * hashed(n, 30 + k),
          ]),
        );
  });
}

// ----- The wall ------------------------------------------------------------------------------

const slab = (x0: number, x1: number, y0: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** How far the gap or the bare patch is open, 0 to 1. */
export function openAt(b: ClotBuild): number {
  const t = stands(b);
  return eased(t, 0.05, 0.75) * (1 - eased(t, 3.15, 4));
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: ClotBuild): Drawing {
  const open = openAt(b);
  const cut = b.wall === "cut";
  const bare = open * (cut ? GAP : PATCH);
  const fibers = [0.28, 0.5, 0.72, 0.94].map((v, n) =>
    Array.from({ length: 15 }, (_, i): Vec => {
      const x = lerp(-HALF, HALF, i / 14);
      return [
        x,
        lerp(FLOOR - LINING - COLLAGEN, BOTTOM, v) +
          0.05 * libm.sin(1.7 * x + 2 * n),
      ];
    }),
  );
  const strands = [0.3, 0.7].map((v, n) =>
    Array.from({ length: 29 }, (_, i): Vec => [
      lerp(-HALF, HALF, i / 28),
      lerp(FLOOR - LINING, FLOOR - LINING - COLLAGEN, v) +
        0.03 * libm.sin(0.9 * i + 2 * n),
    ]),
  );
  // The cells of the lining, end to end, each with its nucleus.
  const ends = [-HALF, -bare, bare, HALF];
  const floor =
    open === 0
      ? [[-HALF, HALF]]
      : [
          [ends[0]!, ends[1]!],
          [ends[2]!, ends[3]!],
        ];
  const nuclei: Vec[] = [-3, -1.75, 1.75, 3].map((x) => [
    x,
    FLOOR - LINING / 2,
  ]);
  const roof: Vec[] = [-2.4, -0.6, 1.2, 3].map((x) => [x, TOP + LINING / 2]);
  const within = (key: string, els: readonly Element[]): Element =>
    group({ key, clip: slab(-HALF, HALF, BOTTOM, TOP) }, els);
  const going = stream(b);
  const out = leaking(b);
  const caught = held(b);
  const plates = plug(b);
  const free = loose(b);
  const net = threads(b);
  const wound = [BOTTOM, -1.9, -1.2, FLOOR - 0.2, FLOOR + 0.01];
  const bar = 10 * UM;
  const left = -HALF + 0.3;
  const low = BOTTOM - 0.18;
  const inView = (p: Vec): boolean => Math.abs(p[0]) < HALF - 0.3;
  const first = <T extends { readonly at: Vec }>(
    all: readonly T[],
  ): Vec | undefined => (all.find(({ at }) => inView(at)) ?? all[0])?.at;
  const stuck = plates.filter((p) => p.stuck);
  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined || !inView(p) ? {} : { [key]: p };
  const mesh = net.at(-3);
  return {
    els: [
      ...part("tissue", [
        facets(
          [
            slab(-HALF, HALF, BOTTOM, FLOOR - LINING - COLLAGEN),
            slab(-HALF, HALF, TOP + LINING, ROOF),
          ],
          HUES.tissue,
          { key: "bed" },
        ),
        strokes(fibers, HUES.fiber, 0.025),
      ]),
      ...part("collagen", [
        facets(
          [slab(-HALF, HALF, FLOOR - LINING - COLLAGEN, FLOOR - LINING / 2)],
          HUES.collagen,
        ),
        strokes(strands, darker(HUES.collagen, 0.14), 0.03),
      ]),
      ...part("plasma", [
        facets(
          [slab(-HALF, HALF, FLOOR - (cut ? 0 : LINING * open), TOP)],
          HUES.plasma,
          { key: "stream" },
        ),
      ]),
      ...part("lining", [
        facets(
          [
            ...floor.map(([a, z]) => slab(a!, z!, FLOOR - LINING, FLOOR)),
            slab(-HALF, HALF, TOP, TOP + LINING),
          ],
          HUES.lining,
        ),
        dots(
          [...nuclei, ...roof].map((p) => [...p, 0.062] as const),
          darker(HUES.lining, 0.24),
          { key: "nuclei" },
        ),
      ]),
      ...(cut && open > 0
        ? part("wound", [
            facets(
              [
                [
                  ...wound.map((y): Vec => [-gapAt(y) * open, y]),
                  ...wound.toReversed().map((y): Vec => [gapAt(y) * open, y]),
                ],
              ],
              HUES.plasma,
            ),
          ])
        : []),
      ...part("redCells", [within("passing", redCells(going))]),
      ...(out.length === 0
        ? []
        : part("leak", [within("leaving", redCells(out))])),
      ...part("platelets", [within("loose", platelets(free))]),
      ...(caught.length === 0
        ? []
        : part("trappedCells", [within("caught", redCells(caught))])),
      ...(plates.length === 0
        ? []
        : part("plug", [within("stuck", platelets(plates))])),
      ...(net.length === 0
        ? []
        : part("fibrin", [
            within("net", [
              strokes(net, HUES.fibrin, 0.034, { key: "threads" }),
            ]),
          ])),
      ...(b.scaleBar
        ? part("scaleBar", [
            strokes(
              [
                [
                  [left, low],
                  [left + bar / 2, low],
                  [left + bar, low],
                ],
              ],
              HUES.bar,
              0.04,
            ),
            text("10 µm", {
              at: [left + bar / 2, low - 0.2],
              size: 0.22,
              fill: HUES.bar,
              align: "center",
            }),
          ])
        : []),
    ],
    anchors: {
      blood: [0, 1],
      gap: [0, FLOOR],
      lining: [-2.4, FLOOR - LINING / 2],
      collagen: [-2, FLOOR - LINING - COLLAGEN / 2],
      tissue: [2.6, -1.7],
      ...anchorOf("redCells", first(going)),
      ...anchorOf("platelets", first(free)),
      ...anchorOf(
        "plug",
        (stuck.at(-1) ?? plates.find((p) => inView(p.at)))?.at,
      ),
      ...anchorOf("leak", out[0]?.at),
      ...(cut && open > 0 ? { wound: [0.35 * GAP * open, -1.9] as Vec } : {}),
      ...anchorOf(
        "trappedCells",
        caught
          .filter((c) => inView(c.at))
          .toSorted((p, q) => p.at[1] - q.at[1])[0]?.at,
      ),
      ...anchorOf(
        "fibrin",
        [mesh?.[3], ...net.flat()].find((p) => p !== undefined && inView(p)),
      ),
    },
  };
}

// ----- The component ----------------------------------------------------------------------------

const props = z.object({
  /** A clot by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 opened, 2 plugged, 3 netted, 4 healed, 5 the clot gone. */
  clot: z.number().default(0),
  /** "unbroken": the same steps in a vessel that is not cut, which they fill. */
  wall: z.enum(WALLS).default("cut"),
  /** No fibrin is made: the plug forms, and the bleeding goes on. */
  hemophilia: z.boolean().default(false),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ClotBuild {
  if (p.clot < 0 || p.clot > LAST) {
    throw new RenderError(
      `"clot" counts the steps from a whole vessel to a clot dissolved, from 0 to ${LAST}, not ${p.clot}`,
      "clot",
    );
  }
  return {
    clot: p.clot,
    wall: p.wall,
    hemophilia: p.hemophilia,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const clotBuild = (given: Record<string, unknown>): ClotBuild =>
  buildOf(props.parse(given));
export const drawClot = (b: ClotBuild): Element[] => drawing(b).els;
export const clotAnchors = (b: ClotBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: ClotBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    wound:
      b.wall === "unbroken"
        ? `this vessel is not cut through: give "wall": "cut"`
        : `the wall is whole at this count: it is open from "clot" 1 to 3`,
    leak:
      b.wall === "unbroken"
        ? `nothing leaks from an unbroken vessel: give "wall": "cut"`
        : `nothing leaks at this count: blood does at "clot" 1, and goes on with "hemophilia"`,
    plug: `there is no plug at this count: it is drawn from "clot" 2 to 4`,
    trappedCells: b.hemophilia
      ? `with no threads few red cells are held: leave out "hemophilia"`
      : `no red cell is held at this count: they are at "clot" 3`,
    fibrin: b.hemophilia
      ? `with "hemophilia" no threads are made`
      : `there are no threads at this count: they are drawn from "clot" 3`,
    scaleBar: `it is left out: give "scaleBar": true`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Clot = component({
  describe:
    "How a cut in a small vessel stops bleeding: platelets plug it, fibrin threads net the plug, the wall heals and the clot is dissolved; with hemophilia, or in a vessel not cut.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "clot", trueColor: true, scaleWidth: true },
        lined(
          drawClot(b),
          b.outline,
          ["tissue", "plasma", "lining"],
          ["bed", "stream"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => clotAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-HALF - 0.02, BOTTOM - 0.5, HALF + 0.02, ROOF] as const,
});
