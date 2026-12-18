/**
 * A helical virus (virus.ts): one protein, over and over, in a helix
 * round its RNA.
 *
 * A rod is far longer than it is wide, so it is drawn three ways at once:
 * the whole of it, a stretch of it close up, and one turn of it from
 * above, the last two to one scale. The stretch is cut open for most of
 * its length, so that the RNA is seen to lie in the helix, between one
 * turn and the next.
 *
 * `assemble` builds it. The helix grows at its top. The RNA is drawn up
 * through the channel, loops over and is laid into the next turn, and
 * both its ends hang from the bottom until they are drawn in.
 */

import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { TAU, darker, lighter, ramp, spoke } from "./cell-geom.ts";
import type { VirusBuild } from "./virus-types.ts";
import type { Layer } from "./virus-draw.ts";

/** How many turns the stretch up close has, and how many of them are whole. */
const TURNS = 17;
const UNCUT = 6;
/** How many it starts from. */
const FIRST = 2;

/** Which protein of the turn from above is picked out. */
const MARKED = 2;

/** Where each of the three stands, and how wide the stretch is drawn. */
const ROD = -1.36;
const CLOSE = 0;
const ABOVE = 1.24;
const WIDE = 0.9;
const FOOT = -1;

/** The stretch's scale: how far a nanometer is in it. */
const scaleOf = (b: VirusBuild): number => WIDE / b.helix.width;

/** How high the stretch is when it is finished. */
const tallOf = (b: VirusBuild): number => TURNS * b.helix.pitch * scaleOf(b);

/** How far along its helix it has been built, in turns. */
export const turnsAt = (b: VirusBuild): number =>
  lerp(FIRST, TURNS, b.assemble ?? 1);

/** Its layout box, with room for the loose RNA while it is built. */
export const helixBounds = (
  b: VirusBuild,
): readonly [number, number, number, number] =>
  b.assemble === undefined
    ? [-1.5, -1.04, 1.74, 1.04]
    : [-1.5, -1.5, 1.74, 1.2];

/** Places on it to point at. */
export function helixAnchors(b: VirusBuild): Record<string, Vec> {
  const k = scaleOf(b);
  return {
    rod: [ROD, FOOT + share(b)],
    end: [CLOSE, FOOT + turnsAt(b) * b.helix.pitch * k],
    // Well within the gold one, seen from above.
    coatProtein: spoke(
      [ABOVE, 0],
      WIDE * 0.36,
      ((MARKED + 0.5) * TAU) / b.helix.perTurn,
    ),
  };
}

/** How much of the whole rod there is: from its first turns to all of it. */
const share = (b: VirusBuild): number =>
  lerp((FIRST * b.helix.pitch) / b.size, 1, b.assemble ?? 1);

/** A loose end of RNA, hanging from [x, y] in waves and let out by `long`. */
function tail(
  x: number,
  y: number,
  to: number,
  wave: number,
  long: number,
): Vec[] {
  const n = 48;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const u = (i / n) * long;
    return [
      x + to * u,
      y -
        wave * (2 * u + 1.2 * Math.min(1, 12 * u)) -
        wave * libm.sin(3.5 * TAU * u) * Math.min(1, 6 * u),
    ];
  });
}

/** One protein of a turn from above: a wedge between two angles. */
function wedge(at: Vec, r0: number, r1: number, a0: number, a1: number): Vec[] {
  const arc = (r: number, from: number, to: number): Vec[] =>
    [0, 0.25, 0.5, 0.75, 1].map((u) => spoke(at, r, lerp(from, to, u)));
  return [...arc(r1, a0, a1), ...arc(r0, a1, a0)];
}

export function helical(b: VirusBuild, cut: boolean): Layer[] {
  const { pitch, perTurn, channel, rna } = b.helix;
  const c = b.colors;
  const k = scaleOf(b);
  const half = WIDE / 2;
  const turns = turnsAt(b);
  const building = b.assemble ?? 1;
  const uncut = cut ? UNCUT : TURNS;
  const out: Layer[] = [];

  // ----- The whole of it.
  const rodK = 2 / b.size;
  const rodHalf = (b.helix.width * rodK) / 2;
  const rodTop = FOOT + 2 * share(b);
  out.push({
    key: "rod",
    color: mix(c.capsid, c.hexons, 0.45),
    facets: [
      [
        [ROD - rodHalf, FOOT],
        [ROD + rodHalf, FOOT],
        [ROD + rodHalf, rodTop],
        [ROD - rodHalf, rodTop],
      ],
    ],
  });
  // Each turn's groove across the front, rising from left to right.
  const step = pitch * rodK;
  const grooves = Math.floor((rodTop - FOOT) / step);
  out.push({
    key: "rod",
    color: darker(c.capsid, 0.1),
    lines: Array.from({ length: grooves }, (_, i): Vec[] => [
      [ROD - rodHalf, FOOT + i * step],
      [ROD + rodHalf, FOOT + (i + 0.5) * step],
    ]),
    width: 0.003,
  });
  if (b.assemble === undefined) {
    // What of it is seen up close.
    const foot = rodTop - TURNS * pitch * rodK;
    out.unshift({
      key: "zoom",
      color: c.capsid,
      opacity: 0.16,
      facets: [
        [
          [ROD + rodHalf, foot],
          [CLOSE - half, FOOT],
          [CLOSE - half, FOOT + tallOf(b)],
          [ROD + rodHalf, rodTop],
        ],
      ],
    });
  }

  // ----- A stretch of it, up close.
  const y = (turn: number): number => FOOT + turn * pitch * k;
  const top = y(turns);
  /** How far each place along the helix has been built, the last still coming. */
  const come = (turn: number): number =>
    clamp((lerp(FIRST, TURNS + 0.3, building) - turn) / 0.3);
  if (turns > uncut) {
    out.push({
      key: "channel",
      color: darker(c.capsid, 0.45),
      facets: [
        [
          [CLOSE - (channel / 2) * k, y(uncut)],
          [CLOSE + (channel / 2) * k, y(uncut)],
          [CLOSE + (channel / 2) * k, top],
          [CLOSE - (channel / 2) * k, top],
        ],
      ],
    });
  }
  // Cut through: each turn's protein to the left and to the right of it.
  const slabs: Vec[][] = [];
  const thick = pitch * k * 0.43;
  for (let turn = uncut; turn < TURNS; turn += 0.5) {
    const side = turn % 1 === 0 ? 1 : -1;
    const g = come(turn);
    if (g > 0) {
      const [r0, r1] = [(channel / 2) * k, half];
      const r = (u: number): number =>
        CLOSE + side * lerp(r1, lerp(r1, r0, u), g);
      const mid = y(turn + 0.25);
      slabs.push([
        [r(1), mid - thick * 0.75 * g],
        [r(0.5), mid - thick * 1.02 * g],
        [r(0), mid - thick * 0.8 * g],
        [r(0), mid + thick * 0.8 * g],
        [r(0.5), mid + thick * 0.98 * g],
        [r(1), mid + thick * 0.75 * g],
      ]);
    }
  }
  if (slabs.length > 0) {
    out.push({ key: "capsid", color: c.hexons, facets: slabs });
  }
  if (turns > uncut) {
    out.push({
      key: "seams",
      color: mix(c.hexons, c.capsid, 0.75),
      facets: [-1, 1].map((side): Vec[] => {
        const [near, far] = [(channel / 2) * k, half * 0.985];
        const up = Math.max(y(uncut), y(turns - (side < 0 ? 0.35 : 0.85)));
        return [
          [CLOSE + side * near, y(uncut)],
          [CLOSE + side * far, y(uncut)],
          [CLOSE + side * far, up],
          [CLOSE + side * near, up],
        ];
      }),
    });
  }
  // Uncut: the proteins that face us, paler the more they do.
  const bands: Vec[][][] = [[], [], []];
  const one: Vec[][] = [];
  const marked = Math.round((Math.min(uncut, 8) / 2 + 0.75) * perTurn);
  const count = Math.round(uncut * perTurn);
  for (let i = 0; i < count; i++) {
    const turn = (i + 0.5) / perTurn;
    const facing = -libm.sin(turn * TAU);
    const g = come(turn);
    if (facing < 0.08 || g <= 0) {
      continue;
    }
    const w = (0.5 * TAU * 0.9 * g) / perTurn;
    const h = pitch * k * 0.45 * g;
    // One comes from outside to its place.
    const off = 1 + 0.25 * (1 - g);
    const at = (d: number, up: number): Vec => [
      CLOSE + half * off * libm.cos(turn * TAU + d),
      y(turn + d / TAU) + up,
    ];
    const quad = [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
    if (i === marked) {
      one.push(quad);
    } else {
      bands[facing > 0.85 ? 0 : facing > 0.5 ? 1 : 2]!.push(quad);
    }
  }
  bands.forEach((facets, i) => {
    out.push({
      key: "capsid",
      color: mix(lighter(c.capsid, 0.28), darker(c.capsid, 0.12), i / 2),
      facets,
    });
  });
  // Under them, the dark between one and the next.
  const front = Math.min(uncut, turns);
  // While its top turn is still coming, they stop a turn short of it.
  const short = b.assemble === undefined ? 0 : 1 - clamp(turns - uncut);
  out.push({
    key: "seams",
    color: darker(c.capsid, 0.4),
    facets: [
      [
        [CLOSE - half * 0.99, y(0.08)],
        [CLOSE + half * 0.99, y(0.58)],
        [CLOSE + half * 0.99, y(front + 0.42 - short)],
        [CLOSE - half * 0.99, y(front - 0.08 - short)],
      ],
    ],
  });

  // ----- Its RNA.
  const strand = c.genome;
  const thin = 0.9 * k;
  const groove = (t: number): Vec => [
    CLOSE + rna * k * libm.cos(t * TAU),
    y(t - 0.2),
  ];
  if (cut) {
    const coil: Vec[][] = [];
    const ends: [number, number, number][] = [];
    for (let turn = uncut; turn < TURNS; turn++) {
      const to = Math.min(turn + 1, turns);
      const from = turn + 0.5;
      if (to > from) {
        coil.push(
          Array.from({ length: 13 }, (_, i) => groove(lerp(from, to, i / 12))),
        );
        ends.push([...groove(from), thin * 0.72]);
      }
    }
    if (building < 1) {
      // Drawn up the channel, over the top, and into the newest turn. Its
      // end comes up last.
      const up = ramp(building, 0.82, 1);
      const bottom = lerp(Math.max(y(uncut), y(0)), top, up);
      const loop = 0.15 * (1 - up);
      const from = turns <= uncut ? top : Math.min(bottom, top);
      const side = 0.8 * rna * k;
      out.push({
        key: "rnaLoop",
        color: lighter(strand, 0.15),
        lines: [
          [
            [CLOSE, from],
            [CLOSE, top],
            ...[0.25, 0.5, 0.75].map((u): Vec => [
              CLOSE + side * u * 0.5,
              top + loop * libm.sin((u * TAU) / 2),
            ]),
            [CLOSE + side * 0.5, top],
          ],
        ],
        width: thin,
      });
      // Both ends hang from the bottom until they are drawn in.
      const long = 1 - ramp(building, 0, 0.82);
      if (long > 0.01) {
        out.push({
          key: "looseRna",
          color: strand,
          lines: [
            tail(CLOSE + 0.04, FOOT + 0.02, 1.45, 0.08, long),
            tail(CLOSE - 0.04, FOOT + 0.02, -0.8, 0.08, long),
          ],
          width: thin,
        });
      }
    }
    out.push({ key: "rna", color: strand, lines: coil, width: thin });
    out.push({ key: "rna", color: darker(strand, 0.15), dots: ends });
  }

  // ----- One turn of it, from above.
  const at: Vec = [ABOVE, 0];
  const each = TAU / perTurn;
  const wedges = Array.from({ length: Math.ceil(perTurn) }, (_, i) =>
    wedge(at, (channel / 2) * k, half, (i + 0.04) * each, (i + 0.96) * each),
  );
  const last = wedges.length - 1;
  out.push({
    key: "turn",
    color: c.hexons,
    facets: wedges.filter((_, i) => i !== MARKED && i !== last),
  });
  // The next turn has begun, over the first of this one.
  out.push({
    key: "turn",
    color: mix(c.hexons, "#ffffff", 0.35),
    facets: [wedges[last]!],
  });
  one.push(wedges[MARKED]!);
  if (cut) {
    const letters = Math.round(perTurn * b.helix.letters);
    out.push({
      key: "rna",
      color: strand,
      dots: Array.from({ length: letters }, (_, i) => {
        const p = spoke(at, rna * k, ((i + 0.5) / b.helix.letters) * each);
        return [p[0], p[1], 0.0115] as const;
      }),
    });
  }
  out.push({ key: "coatProtein", color: c.pentonBases, facets: one });
  return ordered(out);
}

/** The order the parts are laid in, from the back. */
const ORDER = [
  "zoom",
  "rod",
  "channel",
  "seams",
  "capsid",
  "turn",
  "coatProtein",
  "looseRna",
  "rnaLoop",
  "rna",
];
const ordered = (layers: readonly Layer[]): Layer[] =>
  ORDER.flatMap((key) => layers.filter((l) => l.key === key));
