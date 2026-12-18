/**
 * A digging animal's forelimb and the earth it works in (quadruped.ts,
 * `feet: "spades"`, `tunnel` and `dig`): a mole's. Its hands are broad,
 * turned out from the body for good, and it swims through the earth
 * with them, one and then the other, back past its shoulders. What it
 * loosens goes back along the tunnel and up a shaft, and is the
 * molehill (notebooks/assets.md, "Five mammals").
 */

import { add, painted, tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, path, turn } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { capsule } from "./limb.ts";
import * as P from "./path.ts";

const CLAW = "#f1e3cf";

/** Where a hand is: from the shoulder or the ground, its turn, and how near it looks. */
interface Hand {
  readonly at: Vec;
  readonly turn: number;
  readonly near: number;
}

/** How far its stroke a hand has gone at which it is out ahead, then back. */
const [AHEAD, BACK] = [0.3, 0.8];

/**
 * A hand `t` of the way through its stroke, 0 to 1: up off the ground and
 * out ahead, then out and back past the shoulder, then down where it was.
 */
function strokeAt(t: number, rest: Hand, shoulder: Vec, size: number): Hand {
  const ahead = add(shoulder, [0.46 * size, 0.03 * size]);
  const back = add(shoulder, [0, -0.1 * size]);
  const between = (p: Hand, q: Hand, s: number, out: number): Hand => ({
    at: [
      lerp(p.at[0], q.at[0], s),
      lerp(p.at[1], q.at[1], s) + 0.02 * out * size,
    ],
    turn: lerp(p.turn, q.turn, s) - 10 * out,
    near: 1 + 0.12 * out,
  });
  const front: Hand = { at: ahead, turn: 10, near: 1 };
  const behind: Hand = { at: back, turn: -28, near: 1 };
  if (t < AHEAD) {
    return between(rest, front, smoothstep(clamp(t / AHEAD)), 0);
  }
  if (t < BACK) {
    const s = smoothstep((t - AHEAD) / (BACK - AHEAD));
    return between(front, behind, s, libm.sin(Math.PI * s));
  }
  return between(behind, rest, smoothstep(clamp((t - BACK) / (1 - BACK))), 0);
}

/** The ends of its claws and the heel of its palm, as far as it goes. */
const CORNERS: readonly Vec[] = [
  [0.3, 0.21],
  [0.34, 0.07],
  [0.34, -0.07],
  [0.3, -0.21],
  [0.06, -0.16],
  [-0.14, 0],
  [0.1, 0.15],
];

/** How a hand stands: tipped up, so that thumb and first claw are both down. */
const STANDS = 12;

/**
 * One spade: a short arm and a broad hand, its palm out, so its thumb is
 * below, and five claws ahead. It stands on the thumb's edge.
 */
export function drawSpade(
  key: string,
  shoulder: Vec,
  /** Where it stands: ahead of the shoulder, and how far off the ground. */
  foot: { readonly x: number; readonly lift: number },
  /** How much of its stroke it has gone, 0 to 1: standing at both. */
  stroke: number,
  size: number,
  fur: string,
  skin: string,
  far: boolean,
  /** What it stands on and digs over, and not into. */
  floor: number,
  outline: string | undefined,
): Element {
  const filled = painted(outline);
  /** The lowest of a hand turned so, below the middle of it. */
  const under = (turned: number, k: number): number =>
    Math.min(...CORNERS.map((v) => turn([v[0] * k, v[1] * k], turned)[1]));
  const rest: Hand = {
    at: [foot.x, floor + foot.lift - under(STANDS, size)],
    turn: STANDS,
    near: 1,
  };
  const s = strokeAt(stroke, rest, shoulder, size);
  const flesh = tonesOf(skin);
  const tone = far ? flesh.shade : flesh.base;
  const k = size * s.near;
  const hand: Vec = [s.at[0], Math.max(s.at[1], floor - under(s.turn, k))];
  const on = (v: Vec): Vec => add(hand, turn([v[0] * k, v[1] * k], s.turn));
  const palm: Vec[] = [
    [-0.13, 0.05],
    [-0.04, 0.135],
    [0.1, 0.15],
    [0.18, 0.11],
    [0.2, 0.0],
    [0.17, -0.11],
    [0.06, -0.155],
    [-0.08, -0.12],
    [-0.14, -0.04],
  ];
  const claws = [0.115, 0.06, 0.0, -0.06, -0.115].map((y, i) => {
    const long = [0.12, 0.15, 0.16, 0.145, 0.11][i]!;
    const fan = 1.35 * y;
    return path(
      P.polyline(
        [
          on([0.15, y + 0.026]),
          on([0.18 + 0.6 * long, y + fan * 0.35 + 0.02]),
          on([0.18 + long, y + fan * 0.6]),
          on([0.18 + 0.55 * long, y + fan * 0.3 - 0.022]),
          on([0.15, y - 0.026]),
        ],
        true,
      ),
      { key: `claw${i}`, fill: far ? toned(CLAW, -0.1) : CLAW, stroke: null },
    );
  });
  return group({ key }, [
    path(
      capsule(
        add(shoulder, [-0.06 * size, 0.02]),
        on([-0.06, 0]),
        0.16 * size,
        0.1 * size,
      ),
      {
        key: "upper",
        ...filled(fur),
      },
    ),
    group({ key: "claws" }, claws),
    group({ key: "spade" }, [
      path(P.smooth(palm.map(on), true), { key: "palm", ...filled(tone) }),
      // The sickle bone beside the thumb, which makes it wider still, and
      // on which it stands.
      path(
        P.smooth(
          [
            on([-0.07, -0.085]),
            on([0.05, -0.125]),
            on([0.12, -0.118]),
            on([0.02, -0.085]),
          ],
          true,
        ),
        {
          key: "sickle",
          fill: far ? flesh.base : flesh.lit,
          stroke: null,
        },
      ),
      ...[0.07, 0.022, -0.026, -0.074].map((y, i) =>
        path(
          P.polyline(
            [
              on([0.1, y + 0.004]),
              on([0.19, y * 1.12 + 0.004]),
              on([0.19, y * 1.12 - 0.004]),
              on([0.1, y - 0.004]),
            ],
            true,
          ),
          {
            key: `part${i}`,
            fill: toned(tone, -0.12),
            stroke: null,
          },
        ),
      ),
    ]),
  ]);
}

// ----- The earth --------------------------------------------------------------

const EARTH = "#7b5a41";
const DEEP = "#5f4432";
const HOLLOW = "#2f231b";
const GRASS = "#6b9a4a";

export interface Earth {
  /** The floor of the tunnel, its roof, and where it ends ahead. */
  readonly floor: number;
  readonly roof: number;
  readonly face: number;
  /** The animal's tail end, behind which the shaft goes up. */
  readonly behind: number;
  readonly dig: number;
}

/** The earth's box, the surface and the shaft, from the tunnel's. */
function layOf(e: Earth) {
  const tall = e.roof - e.floor;
  const top = e.roof + 0.62 * tall;
  return {
    tall,
    top,
    bottom: e.floor - 0.42 * tall,
    left: e.behind - 1.6 * tall,
    right: e.face + 0.75 * tall,
    shaft: e.behind - 0.52 * tall,
    hill: 0.62 * tall,
    half: 0.95 * tall,
  };
}

export function earthBounds(
  e: Earth,
): readonly [number, number, number, number] {
  const l = layOf(e);
  return [l.left, l.bottom, l.right, l.top + l.hill + 0.06];
}

const lump = (c: Vec, r: number, seed: number): P.Path =>
  P.smooth(
    Array.from({ length: 7 }, (_, i): Vec => {
      const a = (2 * Math.PI * i) / 7 + seed;
      const q = r * (1 + 0.22 * libm.sin(3.1 * i + 5 * seed));
      return [c[0] + q * libm.cos(a), c[1] + 0.84 * q * libm.sin(a)];
    }),
    true,
  );

/** What is behind the animal: the earth, its surface, and the hollow in it. */
export function drawEarth(e: Earth): Element[] {
  const l = layOf(e);
  const w = 0.2 * l.tall;
  const out: Element[] = [];
  const hill: Vec[] = Array.from({ length: 25 }, (_, i): Vec => {
    const u = i / 12 - 1;
    const bump = 0.035 * l.tall * libm.sin(17 * u) * (1 - u * u);
    return [
      l.shaft + u * l.half,
      l.top - 0.02 + l.hill * libm.pow(Math.max(0, 1 - u * u), 1.25) + bump,
    ];
  });
  out.push(
    group({ key: "molehill" }, [
      path(
        P.smooth(
          [
            [l.shaft - l.half, l.top - 0.1],
            ...hill,
            [l.shaft + l.half, l.top - 0.1],
          ],
          true,
        ),
        {
          key: "heap",
          fill: toned(EARTH, 0.05),
          stroke: null,
        },
      ),
      ...Array.from({ length: 13 }, (_, i) => {
        const u = ((i * 0.618) % 1) * 1.5 - 0.75;
        const h = l.hill * libm.pow(1 - u * u, 1.25);
        return path(
          lump(
            [
              l.shaft + u * l.half,
              l.top + h * (0.15 + 0.75 * ((i * 0.37) % 1)),
            ],
            0.055 * l.tall,
            i,
          ),
          {
            key: `lump${i}`,
            fill: toned(EARTH, i % 2 === 0 ? -0.03 : 0.1),
            stroke: null,
          },
        );
      }),
    ]),
  );
  // The earth, in two layers, its top under grass but for the hill.
  const wave = (x: number): number => l.top + 0.012 * libm.sin(5 * x);
  const top = Array.from({ length: 31 }, (_, i): Vec => {
    const x = lerp(l.left, l.right, i / 30);
    return [x, wave(x)];
  });
  const under = l.bottom;
  const stones = Array.from({ length: 26 }, (_, i) => {
    const x = lerp(l.left + 0.1, l.right - 0.1, (i * 0.618034 + 0.13) % 1);
    const y = lerp(under + 0.08, l.top - 0.12, (i * 0.381966 + 0.4) % 1);
    return { x, y, i };
  }).filter(
    ({ x, y }) =>
      !(x < e.face + 0.16 && y > e.floor - 0.1 && y < e.roof + 0.1) &&
      Math.abs(x - l.shaft) > w + 0.1,
  );
  out.push(
    group({ key: "soil" }, [
      path(P.polyline([...top, [l.right, under], [l.left, under]], true), {
        key: "earth",
        fill: EARTH,
        stroke: null,
      }),
      path(
        P.polyline(
          [
            ...Array.from({ length: 31 }, (_, i): Vec => {
              const x = lerp(l.left, l.right, i / 30);
              return [x, e.floor + 0.1 * l.tall + 0.03 * libm.sin(3 * x)];
            }),
            [l.right, under],
            [l.left, under],
          ],
          true,
        ),
        { key: "deep", fill: DEEP, stroke: null },
      ),
      ...stones.map(({ x, y, i }) =>
        path(lump([x, y], (0.022 + 0.018 * ((i * 0.27) % 1)) * l.tall, i), {
          key: `stone${i}`,
          fill: toned(EARTH, i % 3 === 0 ? 0.13 : -0.09),
          stroke: null,
        }),
      ),
    ]),
    group(
      { key: "grass" },
      Array.from({ length: 34 }, (_, i) => {
        const x = lerp(l.left + 0.03, l.right - 0.03, i / 33);
        const high = 0.1 * l.tall * (0.8 + 0.4 * ((i * 0.618) % 1));
        return Math.abs(x - l.shaft) < l.half * 0.93
          ? null
          : path(
              P.polyline(
                [
                  [x - 0.05, wave(x) - 0.03],
                  [x - 0.045, wave(x) + 0.7 * high],
                  [x - 0.015, wave(x) + 0.02],
                  [x + 0.005, wave(x) + high],
                  [x + 0.02, wave(x) + 0.02],
                  [x + 0.055, wave(x) + 0.75 * high],
                  [x + 0.05, wave(x) - 0.03],
                ],
                true,
              ),
              { key: `tuft${i}`, fill: GRASS, stroke: null },
            );
      }).filter((x) => x !== null),
    ),
  );
  // The tunnel, its end a round face, and the shaft up into the hill.
  const mid = (e.floor + e.roof) / 2;
  const h = (e.roof - e.floor) / 2;
  const face = Array.from({ length: 13 }, (_, i): Vec => {
    const a = -Math.PI / 2 + (Math.PI * i) / 12;
    return [e.face - 0.55 * h + 0.55 * h * libm.cos(a), mid + h * libm.sin(a)];
  });
  out.push(
    group({ key: "tunnel" }, [
      path(
        P.polyline(
          [
            [l.left, e.floor + 0.06 * l.tall],
            ...face,
            [l.shaft + w + 0.12 * l.tall, e.roof],
            [l.shaft + w, e.roof + 0.14 * l.tall],
            [l.shaft + 0.9 * w, l.top + 0.35 * l.hill],
            [l.shaft - 0.9 * w, l.top + 0.35 * l.hill],
            [l.shaft - w, e.roof + 0.14 * l.tall],
            [l.shaft - w - 0.12 * l.tall, e.roof],
            [l.left, e.roof - 0.06 * l.tall],
          ],
          true,
        ),
        { key: "hollow", fill: HOLLOW, stroke: null },
      ),
    ]),
  );
  return out;
}

/**
 * The loosened earth on its way back, in clods evenly along it, each
 * come to where the next one was by a whole count.
 */
export function drawSpoil(e: Earth): Element {
  const l = layOf(e);
  const low = e.floor + 0.05 * l.tall;
  const way: Vec[] = [
    [e.face - 0.1 * l.tall, low + 0.12 * l.tall],
    [e.face - 0.35 * l.tall, low],
    [l.shaft + 0.16 * l.tall, low],
    [l.shaft, low + 0.22 * l.tall],
    [l.shaft, l.top + 0.5 * l.hill],
  ];
  const run = [0];
  for (let i = 1; i < way.length; i++) {
    run.push(
      run[i - 1]! +
        Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]),
    );
  }
  const total = run.at(-1)!;
  const on = (t: number): Vec => {
    const s = t * total;
    const i = Math.min(
      way.length - 2,
      Math.max(0, run.findIndex((r) => r > s) - 1),
    );
    const u = (s - run[i]!) / (run[i + 1]! - run[i]!);
    return [
      lerp(way[i]![0], way[i + 1]![0], u),
      lerp(way[i]![1], way[i + 1]![1], u),
    ];
  };
  const N = 11;
  const { phase } = cycle(e.dig);
  return group(
    { key: "spoil" },
    Array.from({ length: N }, (_, i) => {
      const t = (i + phase) / N;
      const at = on(Math.min(t, 0.9999));
      const size = 0.07 * l.tall * clamp(t * 12) * clamp((1 - t) * 8);
      // The clod after the last is the one before the first: alike.
      return path(lump(at, Math.max(1e-4, size), 1.7), {
        key: `clod${i}`,
        fill: toned(EARTH, 0.09),
        stroke: null,
      });
    }),
  );
}
