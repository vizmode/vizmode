/**
 * A temperate phage in its bacterium (virus.ts), as lambda is: near it,
 * attached, its DNA in; then that joined to the cell's own and copied
 * with it as the cell divides, until damage to a cell's DNA wakes it
 * there, and it is copied and bursts that cell.
 *
 * The cell starts as long as one is when it is new and grows to twice
 * that, in a frame that holds both of the cells it becomes. The left one
 * is woken; in the right one the phage's DNA stays as it is.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  TAU,
  add,
  dots,
  mid,
  ramp,
  rings,
  rodOutline,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { COLORED } from "./cell-types.ts";
import { WHOLE, layersOf, scattered, stood } from "./virus-draw.ts";
import type { Gap, Infection, Seat } from "./virus-infect.ts";
import {
  NEWBORN,
  broken,
  crowd,
  longOf,
  named,
  newPhages,
  scaleOf,
  spilled,
  unjoined,
} from "./virus-infect.ts";
import type { VirusBuild } from "./virus-types.ts";

/** Half the length of a new cell, and the room between two that have parted. */
const A = NEWBORN / 2;
const APART = 0.09;

/** Where along the cell it lands. */
const LANDS = -0.4;
/** Where its DNA lies as a ring, free in the cell, and how large. */
const FREE: Vec = [-0.52, 0];
const RING = 0.085;
/** How many points its DNA has, as a ring and as a stretch of the cell's. */
const RUN = 28;

/** The chromosome's own points, and those of it that are the phage's. */
const FROM = 56;
const TO = 94;

/** Where each new phage is put together in the cell, and where it goes. */
const SEATS: readonly Seat[] = [
  {
    at: [-0.42, 0.125],
    turn: 1.6,
    by: [-0.3, 0.34],
    out: [-0.66, 0.74],
    then: 0.5,
  },
  {
    at: [0, 0.15],
    turn: 1.52,
    by: [-0.06, 0.34],
    out: [-0.1, 0.82],
    then: -0.2,
  },
  {
    at: [0.42, 0.12],
    turn: -1.55,
    by: [0.18, 0.36],
    out: [0.44, 0.76],
    then: -0.7,
  },
  {
    at: [-0.4, -0.12],
    turn: -1.5,
    by: [-0.28, -0.36],
    out: [-0.62, -0.74],
    then: 2.5,
  },
  {
    at: [0.02, -0.15],
    turn: -1.62,
    by: [0, -0.36],
    out: [-0.02, -0.82],
    then: 3.3,
  },
  {
    at: [0.43, -0.12],
    turn: 1.55,
    by: [0.2, -0.36],
    out: [0.5, -0.74],
    then: 3.9,
  },
];

/** Where its wall gives way. */
const BREACHES: readonly Gap[] = [
  { at: [-0.08, A * 0.42], half: 0.3 },
  { at: [-0.04, -A * 0.42], half: 0.3 },
  { at: [-A, 0], half: 0.2 },
];

/**
 * The cell's chromosome: a circle, drawn as a plain one, though in life
 * it is folded up a thousand times over, so that what joins it can be
 * followed.
 */
const CHROMOSOME: readonly Vec[] = Array.from({ length: 150 }, (_, i): Vec => {
  const t = (i / 150) * TAU;
  const wave = 1 + 0.06 * libm.sin(9 * t + 0.6);
  return [0.12 + 0.42 * wave * libm.cos(t), 0.165 * wave * libm.sin(t)];
});

/** A chromosome, and the phage's DNA in it or beside it. */
interface Genomes {
  readonly own: readonly (readonly Vec[])[];
  /** The phage's, where it is joined, and where it is a ring. */
  readonly joined: readonly (readonly Vec[])[];
  readonly ring?: readonly Vec[];
}

/**
 * The cell's chromosome and the phage's ring, `u` of the way from apart
 * to joined. Each is a circle: where they touch both are cut, and each
 * end is joined to one of the other's, so the two become one circle, the
 * phage's DNA a stretch of it.
 */
function joining(loop: readonly Vec[], u: number): Genomes {
  const meet = mid(loop[FROM]!, loop[TO]!);
  const near = ramp(u, 0, 0.4);
  const opened = ramp(u, 0.45, 1);
  // It comes to the chromosome by its right side.
  const c = mid(FREE, add(meet, [-RING, 0]), near);
  const round = Array.from({ length: RUN + 1 }, (_, i): Vec =>
    spoke(
      c,
      RING * (1 + 0.1 * libm.sin(5 * ((i / RUN) * TAU)) * (1 - near)),
      (i / RUN) * TAU,
    ),
  );
  const n = loop.length;
  const rest = Array.from(
    { length: n - (TO - FROM) + 1 },
    (_, i) => loop[(TO + i) % n]!,
  );
  if (u < 0.4) {
    return {
      own: [[meet, ...rest, meet]],
      joined: [],
      ring: round,
    };
  }
  const seat = stretch(loop.slice(FROM, TO + 1), 0, 1);
  const along = (k: number): Vec => {
    const at = k * (seat.length - 1);
    const i = Math.min(seat.length - 2, Math.floor(at));
    return mid(seat[i]!, seat[i + 1]!, at - i);
  };
  const run = round.map((p, i) => mid(p, along(i / RUN), opened));
  return {
    own: [[run.at(-1)!, ...rest, run[0]!]],
    joined: [run],
  };
}

/** How much of a chromosome is copied, both ways round from opposite the phage's. */
function copiedTo(loop: readonly Vec[], k: number): Genomes {
  const n = loop.length;
  const upTo = Math.round(k * (n / 2));
  if (upTo < 2) {
    return { own: [], joined: [] };
  }
  if (2 * upTo >= n) {
    return joining(loop, 1);
  }
  const at = (i: number): Vec => loop[(i + n) % n]!;
  const span = (a: number, b: number): Vec[] =>
    Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => at(a + i));
  return {
    own: [span(-Math.min(upTo, n - TO), Math.min(upTo, FROM))],
    joined: [span(FROM, upTo), span(n - upTo, TO)].filter((l) => l.length > 1),
  };
}

const moved = (g: Genomes, by: Vec): Genomes => {
  const go = (ls: readonly (readonly Vec[])[]) =>
    ls.map((l) => l.map((p) => add(p, by)));
  return {
    own: go(g.own),
    joined: go(g.joined),
    ...(g.ring === undefined ? {} : { ring: go([g.ring])[0]! }),
  };
};

/** Where the damage is, as a point of the woken cell's chromosome. */
const HURT = 14;

export function drawLysogeny(b: VirusBuild): Infection {
  const t = b.infect ?? 0;
  const h = COLORED.rod;
  const c = b.colors;
  const r = (b.host.width * NEWBORN) / 2;
  const k = scaleOf(b);
  // Once it wakes it does as a phage that never slept does, from when
  // its DNA is in the cell.
  const lytic = t - 3;
  const burst = ramp(lytic, 3.05, 3.5);
  const spent = ramp(lytic, 3.1, 3.9);

  // ----- The cell, growing to twice its length and pinched into two.
  const grown = ramp(t, 3.05, 3.7);
  const pinch = ramp(t, 3.5, 3.9);
  const gap = APART * ramp(t, 3.86, 4);
  const a = lerp(A, 2 * A, grown);
  const parted = ramp(t, 3.3, 3.8);
  const apart = lerp(0, A, parted) + gap / 2;
  const home: Vec = [-apart, 0];
  const away: Vec = [apart, 0];
  const layer = (d: number): Vec[][] => rodOutline(a, r, pinch, gap, d);
  const gaps = BREACHES.map((g) => ({
    at: add(g.at, home),
    half: g.half * burst,
  }));
  const skin = (d: number): Vec[][] => {
    const all = layer(d);
    return all.length === 1 || burst <= 0
      ? all.map((l) => [...l, l[0]!])
      : [...broken(all[0]!, gaps), [...all[1]!, all[1]![0]!]];
  };

  // ----- The phage that infects it. Its empty shell falls away in time.
  const high = lerp(0.36, 0, ramp(t, 0.1, 1));
  const given = ramp(t, 1.4, 1.95);
  const foot: Vec = [LANDS, r + high + 0.004];
  const shell = 1 - ramp(t, 2.6, 2.95);

  // ----- Its DNA: down its tail, and round into a ring; set in the
  // cell's own, copied with it, and cut out of it in the cell that wakes.
  const loop = CHROMOSOME;
  const joins = ramp(t, 2.08, 2.9);
  const leaves = ramp(t, 4.4, 4.95);
  const first =
    t < 2
      ? { own: joining(loop, 0).own, joined: [] }
      : joining(loop, t < 3 ? joins : 1 - leaves);
  const free = joining(loop, 0).ring!;
  const top = Math.round(RUN / 4);
  const way = [
    foot,
    add(foot, [0, -0.1]),
    mid(add(foot, [0, -0.1]), free[top]!),
    ...free.slice(top),
    ...free.slice(1, top + 1),
  ];
  const neck = longOf(b) * k * 0.6;
  const entering: Vec[][] =
    t >= 2 || given <= 0.01
      ? []
      : [stretch([add(foot, [0, neck]), ...way], 0.02, given)];
  const second = copiedTo(loop, ramp(t, 3.06, 3.6));
  const left = moved(first, home);
  const right = moved(second, add(away, [0, lerp(-0.035, 0, parted)]));

  // ----- What keeps it asleep, until the damage has it cut.
  const seat = loop.slice(FROM, TO + 1);
  const held = (
    at: Vec,
    size: number,
    off: number,
  ): [number, number, number][] =>
    size <= 0.03
      ? []
      : [9, 19, 29].map((i, j) => {
          const p = add(add(seat[i]!, at), [
            off * 0.12 * (j - 1),
            off * (0.08 + 0.04 * j),
          ]);
          return [p[0], p[1], 0.021 * size];
        });
  const loosed = ramp(t, 4.26, 4.5);
  const repressors = [
    ...held(home, ramp(t, 2.82, 3) * (1 - loosed), loosed),
    ...held(away, ramp(t, 3.6, 3.85), 0),
  ];

  // ----- The damage: a break in its DNA.
  const hurt = ramp(t, 4.08, 4.22);
  const healed = ramp(t, 5.15, 5.5);
  const spot = add(loop[HURT]!, home);
  const cutAt = Math.max(0, hurt) * (1 - healed);
  const own = left.own.flatMap((l): (readonly Vec[])[] =>
    cutAt <= 0 ? [l] : apartAt(l, spot, 0.045 * cutAt),
  );
  const spark = Array.from({ length: 17 }, (_, i) =>
    spoke(spot, (i % 2 === 0 ? 0.1 : 0.045) * cutAt, (i / 16) * TAU + 0.2),
  );

  // ----- Copies of its DNA, in the cell that is woken, and what is
  // built of them.
  const strands: Vec[][] = [];
  const copied = ramp(lytic, 2.1, 2.5);
  (
    [
      [-0.1, 0.13],
      [0.4, 0.12],
      [0.3, -0.13],
      [-0.14, -0.13],
      [0.04, 0],
    ] as const
  ).forEach((at, i) => {
    const size =
      copied * (i > 3 ? 1 : 1 - ramp(lytic, 2.5 + 0.04 * i, 2.8 + 0.04 * i));
    if (size > 0.03) {
      const l = Array.from({ length: 20 }, (_, j): Vec => {
        const a0 = (j / 20) * TAU;
        const q = 0.06 * size * (1 + 0.12 * libm.sin(5 * a0 + i));
        return add(spoke([at[0], at[1]], q, a0), home);
      });
      strands.push([...l, l[0]!]);
    }
  });
  const packed = 1 - ramp(lytic, 2.6, 2.85);
  if (left.ring !== undefined && packed > 0.03) {
    const into = add(SEATS[0]!.at, home);
    strands.push(left.ring.map((p) => mid(into, p, packed)));
  }
  const copies = newPhages(b, lytic, SEATS, k).map((ls) =>
    stood(ls, { at: home, turn: 0, k: 1 }),
  );
  const loose = unjoined(
    b,
    lytic,
    k,
    [
      [0.3, 0, 1.45],
      [-0.22, 0, 1.7],
    ],
    [
      [0.52, 0, 1.5],
      [-0.5, 0, 1.55],
    ],
  ).map((ls) => stood(ls, { at: home, turn: 0, k: 1 }));

  // ----- What else is in the cell.
  const one = rodOutline(A, r, 0, 0, 0.09)[0]!;
  const grains = (at: Vec, size: number, n: number) =>
    size <= 0.03
      ? []
      : scattered(one, 46, 0.0095, n).map(
          ([x, y, q]): [number, number, number] => [
            x + at[0],
            y + at[1],
            q * size,
          ],
        );
  // The pores it holds by, each a cell's own.
  const pores = [home, away].flatMap((at, cell) => {
    const size = cell === 0 ? 1 - ramp(burst, 0, 0.2) : ramp(t, 3.75, 3.95);
    return size <= 0.03
      ? []
      : [LANDS, -0.12, 0.2].flatMap((x) =>
          [-0.016, 0.016].map((d): Vec[] => [
            [x + d + at[0], r + 0.006],
            [x + d + at[0], r + 0.006 - 0.056 * size],
          ]),
        );
  });
  const outer = mix(h.membrane, "#8a4fa0", 0.45);
  const strandsOf = (
    ls: readonly (readonly Vec[])[],
    color: string,
    w: number,
  ): Element[] =>
    ls.length === 0
      ? []
      : [
          strokes(ls, color, w),
          strokes(ls, mix(color, "#ffffff", 0.6), w * 0.35),
        ];
  const inside = layer(0.06);
  const spill = spilled(
    inside[0]!,
    BREACHES.map((g) => ({ at: add(g.at, home), half: g.half })),
    spent,
    home,
  );
  const stand = { at: foot, turn: 0, k };
  return {
    els: [
      ...part("hostCytoplasm", [
        soft([...spill.pool, ...inside.slice(1)], h.cytoplasm, {
          key: "outside",
        }),
      ]),
      ...part("hostWall", [
        strokes(skin(0.01), outer, 0.021),
        strokes(skin(0.03), h.wall, 0.021),
      ]),
      ...part("hostMembrane", [strokes(skin(0.051), h.membrane, 0.023)]),
      ...part(
        "receptors",
        pores.length === 0 ? [] : [strokes(pores, c.receptors, 0.014)],
      ),
      ...part("hostRibosomes", [
        dots(
          [
            ...grains(home, 1, 8).map(([x, y, q]): [number, number, number] => [
              ...spill.flow([x, y]),
              q,
            ]),
            ...grains(away, grown, 11),
          ],
          h.ribosomes,
        ),
      ]),
      ...part("hostDna", [
        ...part(
          "first",
          strandsOf(
            own.map((l) => l.map(spill.flow)),
            h.nucleoid,
            0.018,
          ),
          1 - 0.75 * ramp(lytic, 2.4, 3.1),
        ),
        ...strandsOf(right.own, h.nucleoid, 0.018),
      ]),
      ...part(
        "prophage",
        strandsOf([...left.joined, ...right.joined], c.genome, 0.026),
      ),
      ...part(
        "repressor",
        repressors.length === 0 ? [] : [dots(repressors, c.enzymes)],
      ),
      ...part(
        "damage",
        cutAt <= 0.03 ? [] : [rings([spark.slice(0, -1)], "#e8a21a", 0.016)],
      ),
      ...part(
        "genomeCopies",
        strands.length + entering.length === 0
          ? []
          : [strokes([...entering, ...strands], c.genome, 0.018)],
        1 - spent,
      ),
      ...crowd("proteins", loose),
      ...crowd("copies", copies),
      ...part(
        "virus",
        shell <= 0.01
          ? []
          : named(
              "shell",
              stood(
                layersOf(b, { ...WHOLE, detail: false, full: 1 - given }),
                stand,
              ),
            ),
        shell,
      ),
    ],
    anchors: {
      virus: add(foot, [0, (longOf(b) / 2) * k]),
      contact: [LANDS, r],
    },
  };
}

/** A line with the stretch of it within `half` of a place left out. */
function apartAt(
  line: readonly Vec[],
  at: Vec,
  half: number,
): (readonly Vec[])[] {
  const out: Vec[][] = [[]];
  for (const p of line) {
    if (Math.hypot(p[0] - at[0], p[1] - at[1]) < half) {
      if (out.at(-1)!.length > 0) {
        out.push([]);
      }
    } else {
      out.at(-1)!.push(p);
    }
  }
  return out.filter((l) => l.length > 1);
}
