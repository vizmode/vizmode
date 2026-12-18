/**
 * A virus shaped as a bullet (virus.ts): an envelope round at one end and
 * flat at the other, spikes over all of it but the flat end, and inside,
 * its RNA and protein wound in one coil that fills it.
 *
 * It lies on its side, its round end to the right, 2 long. Cut, the
 * envelope is drawn as a section and the coil as it stands within, seen
 * from outside. The coil's proteins are as many as the genome's letters
 * need, and so as wide as they come.
 */

import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { TAU, darker, dist, lighter, mid } from "./cell-geom.ts";
import type { Foot, Layer, State } from "./virus-draw.ts";
import { BILAYER, spikesAt } from "./virus-draw.ts";
import type { VirusBuild } from "./virus-types.ts";

/** How long its round end is, for half its width, and its flat end's corner. */
const NOSE = 1.15;
const CORNER = 0.17;
/** From the envelope's outside to the coil's, in nanometers. */
const CLEAR = 11.5;
/** How many of its polymerases and phosphoproteins are drawn. */
const ENZYMES = 7;

const halfOf = (b: VirusBuild): number => b.bullet.width / b.size;

/**
 * Its upper edge drawn in by `d`, from the flat end's corner to the tip:
 * the side first, then the round end.
 */
function flank(b: VirusBuild, d: number): Vec[] {
  const half = halfOf(b);
  const nose = half * NOSE;
  const corner = Math.max(0.01, half * CORNER - d);
  const left = -1 + d + corner;
  const right = 1 - nose;
  return [
    ...Array.from({ length: 5 }, (_, i): Vec => {
      const a = Math.PI - (i / 4) * (Math.PI / 2);
      return [
        left + corner * libm.cos(a),
        half - d - corner + corner * libm.sin(a),
      ];
    }),
    ...Array.from({ length: 16 }, (_, i): Vec => [
      lerp(left, right, (i + 1) / 16),
      half - d,
    ]),
    ...Array.from({ length: 16 }, (_, i): Vec => {
      const a = ((i + 1) / 16) * (Math.PI / 2);
      return [
        right + (nose - d) * libm.sin(a),
        i === 15 ? 0 : (half - d) * libm.cos(a),
      ];
    }),
  ];
}

/** Its outline drawn in by `d`, counter-clockwise from the tip. */
export function bulletOutline(b: VirusBuild, d = 0): Vec[] {
  const up = flank(b, d);
  const x = -1 + d;
  return [
    ...up.toReversed(),
    ...[0.5, 0, -0.5].map((u): Vec => [x, u * up[0]![1]]),
    ...up.slice(0, -1).map(([p, q]): Vec => [p, -q]),
  ];
}

/** Places along a line, `n` of them, evenly by length, each with its way out. */
function feet(line: readonly Vec[], n: number, shift = 0.5): Foot[] {
  const far = [0];
  for (let i = 1; i < line.length; i++) {
    far.push(far[i - 1]! + dist(line[i - 1]!, line[i]!));
  }
  return Array.from({ length: n }, (_, k): Foot => {
    const s = ((k + shift) / n) * far.at(-1)!;
    let i = 0;
    while (i < line.length - 2 && far[i + 1]! < s) {
      i++;
    }
    const [a, c] = [line[i]!, line[i + 1]!];
    return {
      at: mid(a, c, (s - far[i]!) / (far[i + 1]! - far[i]!)),
      turn: libm.atan2(a[0] - c[0], c[1] - a[1]),
      k: 1,
    };
  });
}

/** The edge that bears spikes: one side, the round end and the other side. */
const bearing = (b: VirusBuild): Vec[] => {
  // From the bottom's flat corner round the tip to the top's, its out to
  // the right of the way along it.
  const up = flank(b, 0).slice(4);
  return [...up.map(([x, y]): Vec => [x, -y]), ...up.toReversed().slice(1)];
};

/** How wide and how broad round its surface is, at each share of its length. */
function surface(b: VirusBuild): { line: Vec[]; area: number[] } {
  const line = flank(b, 0).slice(4);
  const area = [0];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    area.push(area[i - 1]! + (TAU * (p[1] + q[1]) * dist(p, q)) / 2);
  }
  return { line, area };
}

/** How far apart its spikes stand, spread evenly over all that bears them. */
export const spacingOf = (b: VirusBuild): number =>
  Math.sqrt(
    surface(b).area.at(-1)! / b.spikes.reduce((n, t) => n + t.count, 0),
  );

/** The spikes along the cut: as many as their spacing has room for. */
function rimFeet(b: VirusBuild): Foot[] {
  const line = bearing(b);
  const long = line.reduce((s, p, i) => s + (i ? dist(line[i - 1]!, p) : 0), 0);
  return feet(line, Math.round(long / spacingOf(b)));
}

/** The kind each of `n` spikes is, dealt out at random by their counts. */
const kindsOf = (b: VirusBuild, n: number): number[] => {
  const all = b.spikes.reduce((s, t) => s + t.count, 0);
  return Array.from({ length: n }, (_, i) => {
    let left = hashed(i, b.seed + 11) * all;
    const k = b.spikes.findIndex((t) => (left -= t.count) < 0);
    return Math.max(0, k);
  });
};

// ----- Its coil ---------------------------------------------------------------------------

interface Coil {
  /** Along it, in turns: where it is, and how far out. */
  readonly x: (turn: number) => number;
  readonly r: (turn: number) => number;
  /** Where each protein is along it, in turns, and how wide each is. */
  readonly proteins: readonly number[];
  readonly wide: number;
}

/** Its nucleocapsid: a coil that narrows into the round end. */
export function coilOf(b: VirusBuild): Coil {
  const nm = 2 / b.size;
  const { turns, letters, bases } = b.bullet;
  const edge = flank(b, CLEAR * nm);
  const from = -1 + CLEAR * nm;
  const to = 1 - (CLEAR + 1) * nm;
  const x = (turn: number): number => lerp(from, to, clamp(turn / turns));
  const r = (turn: number): number => {
    const at = x(turn);
    const i = edge.findIndex((p, j) => j > 4 && p[0] >= at);
    if (at <= edge[4]![0] || i < 1) {
      return edge[4]![1];
    }
    const [p, q] = [edge[i - 1]!, edge[i]!];
    return lerp(p[1], q[1], clamp((at - p[0]) / (q[0] - p[0])));
  };
  // Its length, and so how much of it each protein takes.
  const steps = turns * 40;
  const far = [0];
  for (let i = 0; i < steps; i++) {
    far.push(far[i]! + (TAU * r(((i + 0.5) / steps) * turns)) / 40);
  }
  const count = Math.round(bases / letters);
  const wide = far.at(-1)! / count;
  const proteins: number[] = [];
  let i = 0;
  for (let k = 0; k < count; k++) {
    const s = (k + 0.5) * wide;
    while (far[i + 1]! < s) {
      i++;
    }
    proteins.push(
      ((i + (s - far[i]!) / (far[i + 1]! - far[i]!)) / steps) * turns,
    );
  }
  return { x, r, proteins, wide };
}

/** Where a place on the coil is seen, and how much it faces us. */
const seen = (c: Coil, turn: number): { p: Vec; facing: number } => ({
  p: [c.x(turn), c.r(turn) * libm.cos(turn * TAU)],
  facing: libm.sin(turn * TAU),
});

/** The protein picked out: near the middle of the coil's front. */
function markedOf(b: VirusBuild, c: Coil): number {
  const near = Math.round(b.bullet.turns * 0.66) + 0.24;
  return c.proteins.reduce((a, t) =>
    Math.abs(t - near) < Math.abs(a - near) ? t : a,
  );
}

function coilLayers(b: VirusBuild): Layer[] {
  const c = b.colors;
  const nm = 2 / b.size;
  const coil = coilOf(b);
  const { turns } = b.bullet;
  const pitch = coil.x(1) - coil.x(0);
  const marked = markedOf(b, coil);
  const bands: Vec[][][] = [[], [], []];
  const one: Vec[][] = [];
  for (const t of coil.proteins) {
    const { facing } = seen(coil, t);
    if (facing < 0.06) {
      continue;
    }
    const a = (0.46 * coil.wide) / coil.r(t) / TAU;
    const h = pitch * 0.42;
    const at = (d: number, side: number): Vec => {
      const { p } = seen(coil, clamp(t + d, 0, turns));
      return [p[0] + side * h, p[1]];
    };
    const quad = [at(-a, -1), at(-a, 1), at(a, 1), at(a, -1)];
    if (t === marked) {
      one.push(quad);
    } else {
      bands[facing > 0.85 ? 0 : facing > 0.5 ? 1 : 2]!.push(quad);
    }
  }
  const turn = Array.from({ length: turns }, (_, i) => i);
  const strands = turn.map((i) =>
    Array.from({ length: 13 }, (_, k) => seen(coil, i + 0.02 + k * 0.04).p),
  );
  // What copies it sits on the coil, each polymerase with two of the
  // protein that holds it there, clear of the one picked out.
  const sits = Array.from({ length: ENZYMES }, (_, i): Vec => {
    const t = Math.floor(((i + 0.45) / ENZYMES) * turns * 0.94) + 0.25;
    const x = coil.x(t);
    return [x, coil.r(t) * (i % 2 === 0 ? 0.55 : -0.5)];
  });
  return [
    {
      key: "nucleocapsid",
      color: darker(c.coreProteins, 0.22),
      loops: [
        [
          ...turn.map((i) => seen(coil, i).p),
          ...turn.toReversed().map((i) => seen(coil, i + 0.5).p),
        ],
      ],
    },
    ...bands.map((facets, i) => ({
      key: "nucleocapsid",
      color: mix(
        lighter(c.coreProteins, 0.1),
        darker(c.coreProteins, 0.1),
        i / 2,
      ),
      facets,
    })),
    { key: "rna", color: c.genome, width: 1.3 * nm, lines: strands },
    {
      key: "phosphoprotein",
      color: c.fibers,
      dots: sits.flatMap(([x, y]) =>
        [-1, 1].map((s) => [x + s * 5.2 * nm, y - 3.4 * nm, 2.7 * nm] as const),
      ),
    },
    {
      key: "polymerase",
      color: c.enzymes,
      dots: sits.map(([x, y]) => [x, y, 4.4 * nm] as const),
    },
    {
      key: "polymerase",
      color: lighter(c.enzymes, 0.16),
      dots: sits.map(
        ([x, y]) => [x - 1.2 * nm, y + 1.3 * nm, 1.5 * nm] as const,
      ),
    },
    { key: "nucleoprotein", color: c.pentonBases, facets: one },
  ];
}

// ----- All of it --------------------------------------------------------------------------

/** Its spikes seen from outside: those that face us, by where they stand. */
function facing(b: VirusBuild, nm: number): Layer[] {
  const { line, area } = surface(b);
  const all = b.spikes.reduce((n, t) => n + t.count, 0);
  const kinds = kindsOf(b, all);
  const at: { kind: number; foot: Vec; tip: Vec }[] = [];
  let i = 0;
  for (let k = 0; k < all; k++) {
    const s = ((k + 0.5) / all) * area.at(-1)!;
    while (area[i + 1]! < s) {
      i++;
    }
    const [p, q] = [line[i]!, line[i + 1]!];
    const on = mid(p, q, (s - area[i]!) / (area[i + 1]! - area[i]!));
    const l = dist(p, q);
    const out: Vec = [(p[1] - q[1]) / l, (q[0] - p[0]) / l];
    const a = k * 2.39996;
    // Those at the edge are drawn from the side, and each is seen once.
    if (libm.cos(a) < 0.3) {
      continue;
    }
    const kind = kinds[k]!;
    const long = b.spikes[kind]!.length * nm * 0.9;
    at.push({
      kind,
      foot: [on[0], on[1] * libm.sin(a)],
      tip: [on[0] + out[0] * long, (on[1] + out[1] * long) * libm.sin(a)],
    });
  }
  const r = 3.6 * nm;
  return b.spikes.flatMap((t, kind): Layer[] => {
    const mine = at.filter((s) => s.kind === kind);
    return [
      {
        key: t.part,
        color: mix(t.color, "#23202b", 0.32),
        width: r * 0.8,
        lines: mine.map(({ foot, tip }) => [foot, mid(foot, tip), tip]),
      },
      {
        key: t.part,
        color: t.color,
        dots: mine.map(({ tip }) => [tip[0], tip[1], r] as const),
      },
      {
        key: t.part,
        color: lighter(t.color, 0.14),
        dots: mine.map(
          ({ tip }) => [tip[0] - r * 0.25, tip[1] + r * 0.28, r * 0.4] as const,
        ),
      },
    ];
  });
}

export function bullet(b: VirusBuild, s: State, cut: boolean): Layer[] {
  const c = b.colors;
  const nm = 2 / b.size;
  const rim = rimFeet(b);
  const kinds = kindsOf(b, rim.length);
  const edge = b.spikes.flatMap((t, k) =>
    spikesAt(
      t,
      rim.filter((_, i) => kinds[i] === k),
      nm,
      s.detail,
    ),
  );
  if (!cut) {
    /** Lit along its length, as a round body lying on its side is. */
    const lit = (d: number, share: number, up: number): Vec[] =>
      bulletOutline(b, d).map(([x, y]): Vec => [x, y * share + up]);
    return [
      ...edge,
      {
        key: "envelope",
        color: darker(c.envelope, 0.06),
        loops: [bulletOutline(b)],
      },
      { key: "envelope", color: c.envelope, loops: [lit(0.02, 0.8, 0.05)] },
      {
        key: "envelope",
        color: lighter(c.envelope, 0.035),
        loops: [lit(0.06, 0.36, 0.14)],
      },
      ...facing(b, nm),
    ];
  }
  const thick = BILAYER * nm;
  const heads = (d: number): (readonly [number, number, number])[] => {
    const line = bulletOutline(b, d);
    const long = line.reduce(
      (n, p, i) => n + dist(p, line[(i + 1) % line.length]!),
      0,
    );
    const r = thick * 0.2;
    return feet([...line, line[0]!], Math.floor(long / (r * 2.1))).map(
      ({ at }) => [at[0], at[1], r] as const,
    );
  };
  const within = bulletOutline(b, thick + 3.4 * nm);
  return [
    ...edge,
    { key: "envelope", color: c.interior, loops: [bulletOutline(b)] },
    {
      key: "envelope",
      color: mix(c.envelope, "#ffffff", 0.62),
      width: thick,
      rings: [bulletOutline(b, thick / 2)],
    },
    {
      key: "envelope",
      color: c.envelope,
      dots: [...heads(thick * 0.2), ...heads(thick * 0.8)],
    },
    {
      key: "matrix",
      color: c.matrix,
      dots: feet(
        [...within, within[0]!],
        Math.round(
          within.reduce(
            (n, p, i) => n + dist(p, within[(i + 1) % within.length]!),
            0,
          ) /
            (4.8 * nm),
        ),
      ).map(({ at }) => [at[0], at[1], 2.1 * nm] as const),
    },
    ...coilLayers(b),
  ];
}

const far = (b: VirusBuild): number =>
  (Math.max(0, ...b.spikes.map((t) => t.length)) * 2) / b.size + 0.04;

/** Its layout box, the same cut and whole. */
export const bulletBounds = (
  b: VirusBuild,
): readonly [number, number, number, number] => {
  const h = halfOf(b) + far(b);
  return [-1.04, -h, 1 + far(b), h];
};

/** Places on it to point at. */
export const bulletAnchors = (b: VirusBuild): Record<string, Vec> => ({
  center: [0, 0],
  flatEnd: [-1, 0],
  roundEnd: [1, 0],
  ...(b.whole
    ? {}
    : {
        envelope: [-1 + BILAYER / b.size, -halfOf(b) * 0.62],
        nucleoprotein: seen(coilOf(b), markedOf(b, coilOf(b))).p,
      }),
});
