/**
 * What osteoporosis is: a person standing, and beside them the inside of
 * the top of the thigh bone, at the hip, up close, a sponge of struts of
 * bone with marrow between them, and one strut closer still. "course"
 * takes the healthy struts, one place on that strut where a cell takes
 * old bone away and others build it back, the same place built back
 * less than was taken, the whole patch thinner with some struts parted,
 * the usual places a thin bone breaks, how bone changes with age, and
 * the scan that measures it (notebooks/assets.md, "What osteoporosis
 * is").
 *
 * The bone drawn is the bone said: the share the words give is the area
 * inside the outlines of the struts drawn, against the same patch
 * healthy, and a strut that parts stays parted.
 */

import { lined } from "./cell-draw.ts";
import { facets, ramp, strokes } from "./cell-geom.ts";
import { arrows, shown } from "./child-side.ts";
import { borrowed } from "./cycle-place.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { hashed, oval } from "./plant-geom.ts";
import { contourLoops } from "./sessile.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 7;

export const HUE = {
  marrow: "#c98476",
  bone: "#f7eed9",
  newBone: "#fffbf2",
  lamella: "#d6bf8f",
  frame: "#b99f93",
  osteoclast: "#8c78b4",
  nucleus: "#4f4170",
  osteoblast: "#4f9c93",
  cycle: "#6f7f8a",
  zoom: "#98a2aa",
  site: "#3f97a3",
  scan: "#7fb7c9",
  women: "#5b7fa6",
  men: "#5b7fa6",
} as const;

// ----- When things happen --------------------------------------------------------------------------------

/** From when each count's words are said: as its change to the drawing begins. */
export const WORDS_FROM = [0, 0.1, 1.1, 2.1, 3.1, 4.1, 5.1, 6.1] as const;
/** How far the patch has thinned, from the healthy struts (0) to a third less bone (1), over the count to 4. */
export const thinned = (c: number): number => ramp(c, 3.1, 3.9);
/** The share of the healthy patch's bone left when it has thinned the whole way: a third less. */
export const LEFT = 2 / 3;
const nearIn = (c: number): number => 1 - ramp(c, 3.1, 3.3);
const insetIn = (c: number): number => ramp(c, 3.1, 3.5);
const sitesIn = (c: number): number => ramp(c, 4.1, 4.5);
const curveIn = (c: number): number => ramp(c, 5.1, 5.5);
const scanIn = (c: number): number => ramp(c, 6.1, 6.5);

/**
 * The one place on the strut, through its two turns: how deep the pit
 * is dug (0 to 1 of its full depth) and how much of it is built back
 * (0 to 1 of what was dug), and which cells are at work. Each cell has
 * gone by the end of its turn, so at 1 the pit is open, at 2 it is
 * filled level, and at 3 the dent is left bare.
 */
export function siteAt(c: number): {
  readonly dug: number;
  readonly built: number;
  readonly taking: number;
  readonly building: number;
} {
  // The first turn, built back as much as was taken.
  if (c < 2.1) {
    return {
      dug: ramp(c, 0.2, 0.9),
      built: ramp(c, 1.2, 1.85),
      taking: ramp(c, 0.1, 0.25) * (1 - ramp(c, 1, 1.12)),
      building: ramp(c, 1.12, 1.25) * (1 - ramp(c, 2, 2.1)),
    };
  }
  // The second, built back less: a dent is left.
  return {
    dug: ramp(c, 2.15, 2.45),
    built: SHORT * ramp(c, 2.55, 2.85),
    taking: ramp(c, 2.12, 2.2) * (1 - ramp(c, 2.45, 2.55)),
    building: ramp(c, 2.55, 2.62) * (1 - ramp(c, 2.88, 2.98)),
  };
}
/** How much of the second pit is built back. */
const SHORT = 0.45;
/** How deep the pit still open is, of its full depth, once what is built back is bone like the rest. */
function openOf(c: number): number {
  const s = siteAt(c);
  return c >= 3.1 ? 1 - SHORT : s.dug * (1 - s.built);
}
/** The first turn's new bone, settling into bone like the rest as the second turn begins. */
const settling = (c: number): number => 1 - ramp(c, 2.02, 2.12);

// ----- The person ------------------------------------------------------------------------------------------

/** The person's own drawing with the brows thin, so the face at rest reads calm rather than stern. */
const softBrows = (els: readonly Element[]): Element[] =>
  els.map((e): Element => {
    if (e.kind === "group") {
      return { ...e, children: softBrows(e.children) };
    }
    return e.kind === "path" && (e.key === "browL" || e.key === "browR")
      ? { ...e, width: 0.022 }
      : e;
  });

export const PERSON = {
  pose: "stand",
  facing: "front",
  joints: { armL: 14, armR: 14 },
  mood: "calm",
  face: { smile: 0.7, eyes: 0.8 },
  skin: "tan",
  hair: "short",
  hairColor: "gray",
  color: "#8fae9a",
  pants: "#5d6b7a",
};
const PERSON_AT: Vec = [-5.55, -0.84];
const PERSON_K = 1.45;
const fromPerson = ([x, y]: Vec): Vec => [
  PERSON_AT[0] + PERSON_K * x,
  PERSON_AT[1] + PERSON_K * y,
];
const onPerson = (name: string): Vec =>
  fromPerson(
    Person.anchors!(Person.props.parse(PERSON), undefined as never)[name]!,
  );
/** The usual places a thin bone breaks: the top of the thigh bone at the hip, where the leg meets the body; the spine low in the back, seen through the body; and the wrist. */
const HIP: Vec = fromPerson([0.15, -0.3]);
const SPINE: Vec = fromPerson([0, 0.05]);
const WRIST: Vec = (() => {
  const [h, e] = [onPerson("handL"), onPerson("elbowL")];
  return [lerp(h[0], e[0], 0.18), lerp(h[1], e[1], 0.18)];
})();
const RING = 0.17;
/** Where the spine is named, left of the body, a line in to it. */
const SPINE_TAG: Vec = [PERSON_AT[0] - 1.35, SPINE[1] + 0.35];

// ----- Spongy bone as outlines -----------------------------------------------------------------------------

/** A rod between two points, its radius running from one end's to the other's, rounded at both. */
interface Piece {
  readonly a: Vec;
  readonly b: Vec;
  readonly ra: number;
  readonly rb: number;
}
/** One limb of bone: a strut, or one end of a parted one, as pieces along it. */
type Limb = readonly Piece[];
interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
/** A pit dug into the top of a straight strut: its middle on the strut's line, the way along and out, the strut's half-thickness there, and the pit's half-width and depth. */
interface Pit {
  readonly at: Vec;
  readonly along: Vec;
  readonly out: Vec;
  readonly half: number;
  readonly wide: number;
  readonly deep: number;
}

/** How far a point is outside a piece. */
function outside(p: Vec, s: Piece): number {
  const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  const f = clamp(
    ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / (dx * dx + dy * dy),
  );
  return (
    Math.hypot(p[0] - s.a[0] - f * dx, p[1] - s.a[1] - f * dy) -
    lerp(s.ra, s.rb, f)
  );
}
/** The smooth union of two limbs: where they meet, a fillet about `k` across, so struts flare into their joins and the spaces between are rounded. */
function joinedSoftly(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}
/** How deep a pit's floor is below the strut's top, a fraction `u` of its half-width from its middle. */
const floorOf = (u: number): number => Math.sqrt(Math.max(0, 1 - u * u));

/**
 * The outlines of bone made of limbs joined softly, cut to a box, with a
 * pit dug in one strut: where the field of how far each point is outside
 * the bone is below zero, traced on a grid (marching squares) and closed
 * along the box's edge. Each outline runs counterclockwise round bone
 * and each space within clockwise, so they fill as they are.
 */
function outlinesOf(
  limbs: readonly Limb[],
  k: number,
  frame: Box,
  step: number,
  pit?: Pit,
): Vec[][] {
  // Each piece is asked only where it can reach: the pieces as numbers, each with its limb.
  const BIN = 0.12;
  const nx = Math.ceil((frame.x1 - frame.x0) / BIN) + 1;
  const ny = Math.ceil((frame.y1 - frame.y0) / BIN) + 1;
  const bins: number[][] = Array.from({ length: nx * ny }, () => []);
  const all = limbs.flatMap((l, i) => l.map((s) => ({ s, i })));
  const num = new Float64Array(all.length * 7);
  all.forEach(({ s }, n) => {
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    num.set(
      [s.a[0], s.a[1], dx, dy, 1 / (dx * dx + dy * dy), s.ra, s.rb - s.ra],
      n * 7,
    );
    const r = Math.max(s.ra, s.rb) + 2 * k;
    const [i0, i1] = [
      Math.min(s.a[0], s.b[0]) - r,
      Math.max(s.a[0], s.b[0]) + r,
    ].map((x) => clamp(Math.floor((x - frame.x0) / BIN), 0, nx - 1));
    const [j0, j1] = [
      Math.min(s.a[1], s.b[1]) - r,
      Math.max(s.a[1], s.b[1]) + r,
    ].map((y) => clamp(Math.floor((y - frame.y0) / BIN), 0, ny - 1));
    for (let j = j0!; j <= j1!; j++) {
      for (let q = i0!; q <= i1!; q++) {
        bins[j * nx + q]!.push(n);
      }
    }
  });
  const limbOf = all.map(({ i }) => i);
  const field = (x: number, y: number): number => {
    const bin =
      clamp(Math.floor((y - frame.y0) / BIN), 0, ny - 1) * nx +
      clamp(Math.floor((x - frame.x0) / BIN), 0, nx - 1);
    let f = 1;
    let first = true;
    let limb = -1;
    let d = Infinity;
    // Within a limb the nearest piece; between limbs, joined softly, in the limbs' order.
    for (const n of bins[bin]!) {
      if (limbOf[n] !== limb) {
        if (limb >= 0) {
          f = first ? d : joinedSoftly(f, d, k);
          first = false;
        }
        limb = limbOf[n]!;
        d = Infinity;
      }
      const o = n * 7;
      const px = x - num[o]!;
      const py = y - num[o + 1]!;
      const dx = num[o + 2]!;
      const dy = num[o + 3]!;
      const t = clamp((px * dx + py * dy) * num[o + 4]!);
      const [ex, ey] = [px - t * dx, py - t * dy];
      const here = Math.sqrt(ex * ex + ey * ey) - num[o + 5]! - t * num[o + 6]!;
      if (here < d) {
        d = here;
      }
    }
    if (limb >= 0) {
      f = first ? d : joinedSoftly(f, d, k);
    }
    if (pit !== undefined && pit.deep > 0) {
      const [dx, dy] = [x - pit.at[0], y - pit.at[1]];
      const a = dx * pit.along[0] + dy * pit.along[1];
      const w = dx * pit.out[0] + dy * pit.out[1];
      if (Math.abs(a) < pit.wide && w > -pit.half && w < pit.half + 0.06) {
        f = Math.max(f, w - pit.half + pit.deep * floorOf(a / pit.wide));
      }
    }
    return f;
  };
  const cols = Math.round((frame.x1 - frame.x0) / step);
  const rows = Math.round((frame.y1 - frame.y0) / step);
  const xy = (i: number, j: number): Vec => [
    frame.x0 + (i * (frame.x1 - frame.x0)) / cols,
    frame.y0 + (j * (frame.y1 - frame.y0)) / rows,
  ];
  return (
    contourLoops(
      cols,
      rows,
      (i, j) =>
        -field(
          frame.x0 + (i * (frame.x1 - frame.x0)) / cols,
          frame.y0 + (j * (frame.y1 - frame.y0)) / rows,
        ),
    )
      .map((l) =>
        P.simplifiedLoop(
          l.map(([i, j]) => xy(i, j)),
          0.002,
        ),
      )
      // A space within too small to see is bone.
      .filter((l) => {
        const a = turning(l);
        return l.length > 2 && !(a < 0 && a > -2 * SPECK);
      })
  );
}
/** The smallest space within the bone that is drawn. */
const SPECK = 0.006;
/** Twice a loop's area, positive when it runs counterclockwise. */
function turning(loop: readonly Vec[]): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const [p, q] = [loop[i]!, loop[(i + 1) % loop.length]!];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a;
}

// ----- The patch up close ----------------------------------------------------------------------------------

const X0 = -2.9;
const X1 = 1.9;
const Y0 = -1.6;
const Y1 = 1.9;
const PATCH: Box = { x0: X0, y0: Y0, x1: X1, y1: Y1 };

interface Node {
  readonly at: Vec;
}
interface Strut {
  readonly a: number;
  readonly b: number;
  /** Its half-width at its middle, healthy. */
  readonly half: number;
  /** How much faster than the rest it thins, 0.5 to 1. */
  readonly pace: number;
  /** How far the patch has thinned when it parts, if it does. */
  readonly breaks: number | undefined;
  /** How far its middle bows to one side, of its length. */
  readonly bow: number;
}

const COLS = 7;
const ROWS = 5;
/** How much wider a strut is where it meets another than at its middle. */
const FLARE = 0.7;
/** How wide the fillets are where struts meet. */
const FILLET = 0.12;
/** How wide the gap in a parted strut opens. */
const GAP = 0.34;

/** The nodes: a grid shaken well out of its rows and columns, the outer ones on the patch's edge so the sponge runs on past it. */
export const NODES: readonly Node[] = (() => {
  const out: Node[] = [];
  const [dx, dy] = [(X1 - X0) / (COLS - 1), (Y1 - Y0) / (ROWS - 1)];
  for (let r = 0; r < ROWS; r++) {
    for (let k = 0; k < COLS; k++) {
      const i = out.length;
      const [edgeX, edgeY] = [
        k === 0 || k === COLS - 1,
        r === 0 || r === ROWS - 1,
      ];
      out.push({
        at: [
          X0 + k * dx + (edgeX ? 0 : (hashed(i, 3) - 0.5) * 0.42 * dx),
          Y0 + r * dy + (edgeY ? 0 : (hashed(i, 4) - 0.5) * 0.42 * dy),
        ],
      });
    }
  }
  return out;
})();
/** Whether two struts cross between their ends. */
function crosses(a: number, b: number, c: number, d: number): boolean {
  if (a === c || a === d || b === c || b === d) {
    return false;
  }
  const [p, q, r, t] = [NODES[a]!.at, NODES[b]!.at, NODES[c]!.at, NODES[d]!.at];
  const side = (o: Vec, u: Vec, v: Vec): number =>
    (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]);
  return side(p, q, r) * side(p, q, t) < 0 && side(r, t, p) * side(r, t, q) < 0;
}
const strutOf = (a: number, b: number, j: number): Strut => ({
  a,
  b,
  half: 0.06 + 0.035 * hashed(j, 7),
  pace: 0.5 + 0.5 * hashed(j, 8),
  breaks: hashed(j, 9) < 0.22 ? 0.45 + 0.45 * hashed(j, 10) : undefined,
  bow: (hashed(j, 12) - 0.5) * 0.16,
});
/** The struts before the one place is chosen: each node joined to its two or three nearest, never along the patch's edge, so the sponge is a web of rods and the marrow between is open. */
export const LINKS: readonly Strut[] = (() => {
  const out: Strut[] = [];
  const seen = new Set<string>();
  const onEdge = (a: number, b: number): boolean => {
    const [p, q] = [NODES[a]!.at, NODES[b]!.at];
    return (
      (Math.abs(p[0] - q[0]) < 1e-9 && (p[0] === X0 || p[0] === X1)) ||
      (Math.abs(p[1] - q[1]) < 1e-9 && (p[1] === Y0 || p[1] === Y1))
    );
  };
  NODES.forEach((n, a) => {
    const near = NODES.map((m, b) => ({
      b,
      d: Math.hypot(m.at[0] - n.at[0], m.at[1] - n.at[1]),
    }))
      .filter(({ b }) => b !== a && !onEdge(a, b))
      .sort((x, y) => x.d - y.d)
      .slice(0, hashed(a, 11) < 0.5 ? 2 : 3);
    for (const { b } of near) {
      const id = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (seen.has(id) || out.some((s) => crosses(a, b, s.a, s.b))) {
        continue;
      }
      seen.add(id);
      out.push(strutOf(a, b, out.length));
    }
  });
  return out;
})();
const inPatch = (p: Vec): boolean =>
  p[0] > X0 && p[0] < X1 && p[1] > Y0 && p[1] < Y1;
/** The strut the one place is on: a long one that runs nearest level, right of the middle so the way to it closer still is short, and long enough that its pit is clear of its joins. It is drawn straight, and never parts. */
const SITE_LINK = (() => {
  let best = LINKS[0]!;
  let score = -Infinity;
  for (const s of LINKS) {
    const [p, q] = [NODES[s.a]!.at, NODES[s.b]!.at];
    const mid: Vec = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const slope = Math.abs(q[1] - p[1]) / Math.max(0.01, Math.abs(q[0] - p[0]));
    const here =
      1.5 * len -
      3 * slope -
      0.8 * Math.abs(mid[0] - 0.5) -
      0.6 * Math.abs(mid[1] - (Y0 + Y1) / 2) +
      4 * s.half -
      (inPatch(p) && inPatch(q) ? 0 : 10);
    if (here > score) {
      score = here;
      best = s;
    }
  }
  return best;
})();
/** The struts: the links, the one place's made straight and whole, and every node inside the patch joined at least twice. */
export const STRUTS: readonly Strut[] = joined(
  LINKS.map((s) => (s === SITE_LINK ? { ...s, breaks: undefined, bow: 0 } : s)),
);
export const SITE = STRUTS.findIndex(
  (s) => s.a === SITE_LINK.a && s.b === SITE_LINK.b,
);

/** The struts with every node inside the patch joined at least twice: one left with a single strut is joined to its nearest node that the new strut reaches without crossing another. */
function joined(kept: readonly Strut[]): Strut[] {
  const out = [...kept];
  const degree = (n: number): number =>
    out.filter((s) => s.a === n || s.b === n).length;
  NODES.forEach((node, a) => {
    if (degree(a) !== 1 || !inPatch(node.at)) {
      return;
    }
    const linked = (b: number): boolean =>
      out.some((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));
    const near = NODES.map((m, b) => ({
      b,
      d: Math.hypot(m.at[0] - node.at[0], m.at[1] - node.at[1]),
    }))
      .filter(
        ({ b }) =>
          b !== a &&
          degree(b) > 0 &&
          !linked(b) &&
          !out.some((s) => crosses(a, b, s.a, s.b)),
      )
      .sort((x, y) => x.d - y.d)[0];
    if (near !== undefined) {
      out.push({ ...strutOf(a, near.b, out.length), breaks: undefined });
    }
  });
  return out;
}

/** A point along a strut, `f` of the way from its first node, and the way along it there: a gentle bow, none for the one place's. */
function alongStrut(s: Strut, f: number): { at: Vec; way: Vec } {
  const [p, q] = [NODES[s.a]!.at, NODES[s.b]!.at];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const n: Vec = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
  // A quadratic curve whose middle is `bow` of the length aside.
  const c: Vec = [
    (p[0] + q[0]) / 2 + n[0] * 2 * s.bow * len,
    (p[1] + q[1]) / 2 + n[1] * 2 * s.bow * len,
  ];
  const g = 1 - f;
  const at: Vec = [
    g * g * p[0] + 2 * g * f * c[0] + f * f * q[0],
    g * g * p[1] + 2 * g * f * c[1] + f * f * q[1],
  ];
  const d: Vec = [
    2 * g * (c[0] - p[0]) + 2 * f * (q[0] - c[0]),
    2 * g * (c[1] - p[1]) + 2 * f * (q[1] - c[1]),
  ];
  const dl = Math.hypot(d[0], d[1]);
  return { at, way: [d[0] / dl, d[1] / dl] };
}
/** A strut's half-width once the patch has thinned by `t`, at its middle. */
const halfOf = (s: Strut, t: number, speed: number): number =>
  s.half * (1 - speed * s.pace * t);
/** How wide a strut is `f` of the way along, of its middle's width: wider toward its ends, where it flares into its joins. */
const flareAt = (f: number): number => {
  const e = Math.abs(2 * f - 1);
  return 1 + FLARE * e * e * e;
};
/** How far the gap in a parted strut has opened, 0 until it parts. */
const gapOf = (s: Strut, t: number): number =>
  s.breaks === undefined ? 0 : GAP * ramp(t, s.breaks, s.breaks + 0.06);

const PIECES = 8;
/** A strut's limbs: one from node to node, or, parted, one from each node to its end, which narrows to a rounded tip. */
function limbsOf(s: Strut, t: number, speed: number): Limb[] {
  const [p, q] = [NODES[s.a]!.at, NODES[s.b]!.at];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const h = halfOf(s, t, speed);
  const gap = gapOf(s, t);
  const limb = (from: number, to: number, tip: number | undefined): Limb => {
    const fs = Array.from(
      { length: PIECES + 1 },
      (_, i) => from + ((to - from) * i) / PIECES,
    );
    const r = (f: number): number =>
      h *
      flareAt(f) *
      (tip === undefined
        ? 1
        : 1 - 0.45 * ramp(1 - Math.abs(f - tip) / 0.22, 0, 1));
    return fs.slice(1).map((f, i) => ({
      a: alongStrut(s, fs[i]!).at,
      b: alongStrut(s, f).at,
      ra: r(fs[i]!),
      rb: r(f),
    }));
  };
  if (gap <= 0) {
    return [limb(0, 1, undefined)];
  }
  const [fa, fb] = [0.5 - gap / (2 * len), 0.5 + gap / (2 * len)];
  return [limb(0, fa, fa), limb(fb, 1, fb)];
}

/** How wide and deep the pit is, of the strut's thickness: the same at both sizes. */
const PIT_WIDE = 0.85 / 1.1;
const PIT_DEEP = 0.56 / 1.1;

/** The one place's pit on its strut in the patch, as deep as it is still open. */
function patchPit(c: number, t: number, speed: number): Pit & { top: Vec } {
  const s = STRUTS[SITE]!;
  const [p, q] = [NODES[s.a]!.at, NODES[s.b]!.at];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const u: Vec = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  // The side away from the patch's floor, so the pit opens into the marrow above.
  const v: Vec = u[0] >= 0 ? [-u[1], u[0]] : [u[1], -u[0]];
  const h = halfOf(s, t, speed);
  const at: Vec = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  return {
    at,
    along: u,
    out: v,
    half: h,
    wide: PIT_WIDE * 2 * h,
    deep: PIT_DEEP * 2 * h * openOf(c),
    top: [at[0] + v[0] * h, at[1] + v[1] * h],
  };
}

/** The bone of the patch at a count: all of it, the parted struts' ends alone, and the pit. */
interface Bone {
  readonly struts: readonly (readonly Vec[])[];
  readonly parted: readonly (readonly Vec[])[];
  readonly pit: Pit & { readonly top: Vec };
  /** A point in the first parted end, near its tip, if any strut has parted. */
  readonly tip: Vec | undefined;
}
const BONES = new Map<string, Bone>();
const STEP = 0.02;
function boneAt(c: number, t: number, speed: number): Bone {
  // Kept by what is drawn, not the count: many counts draw the same bone.
  const id = `${openOf(c)} ${t} ${speed}`;
  const known = BONES.get(id);
  if (known !== undefined) {
    return known;
  }
  const pit = patchPit(c, t, speed);
  const all = STRUTS.map((s) => limbsOf(s, t, speed));
  const broken = STRUTS.flatMap((s, j) =>
    gapOf(s, t) > 0 ? all[j]!.map((l) => ({ s, l })) : [],
  );
  const parted =
    broken.length === 0
      ? []
      : outlinesOf(
          broken.map((b) => b.l),
          FILLET,
          PATCH,
          STEP,
        );
  // Near the tip of the first parted strut's first end, inside it.
  const first = broken[0];
  const end = first?.l.at(-1);
  const way = first === undefined ? undefined : alongStrut(first.s, 0.5).way;
  const tip =
    end === undefined || way === undefined
      ? undefined
      : ([
          end.b[0] - way[0] * end.rb * 0.6,
          end.b[1] - way[1] * end.rb * 0.6,
        ] as Vec);
  const bone: Bone = {
    struts: outlinesOf(all.flat(), FILLET, PATCH, STEP, pit),
    parted,
    pit,
    tip,
  };
  if (BONES.size > 256) {
    BONES.clear();
  }
  BONES.set(id, bone);
  return bone;
}
/** The area of bone in the patch: inside its outlines, each space within taken away. */
const areaOf = (b: Bone): number =>
  b.struts.reduce((sum, l) => sum + turning(l), 0) / 2;

/**
 * How much faster every strut thins, so that the patch thinned the whole way
 * keeps LEFT of its bone. Found by halving, and written here because finding
 * it traces the bone a dozen times, which would stall the first thinned frame;
 * a test holds it to LEFT, so a change to the struts asks for it again.
 */
const SPEED = 0.46421508789062504;
/** The bone of the patch as drawn at a count. */
const boneNow = (c: number): Bone => {
  const t = thinned(c);
  return boneAt(c, t, t > 0 ? SPEED : 0);
};
/** The share of the healthy patch's bone that is left at a count. */
export function boneLeft(c: number): number {
  return areaOf(boneNow(c)) / areaOf(boneAt(0, 0, 0));
}

/** The open marrow a label points to: in the right half of the patch, healthy, open to its edge, the place farthest from the bone's outlines, and clear of the ring and lines out to the view closer still. Found once, when first asked. */
let marrowFound: Vec | undefined;
function marrowAt(): Vec {
  if (marrowFound !== undefined) {
    return marrowFound;
  }
  const loops = boneAt(0, 0, 0).struts;
  const top = patchPit(0, 0, 0).top;
  const toSegment = (p: Vec, a: Vec, b: Vec): number =>
    outside(p, { a, b, ra: 0, rb: 0 });
  // Inside no outline at all, so in marrow open to the patch's edge, not a space within the bone.
  const within = (p: Vec): boolean =>
    loops.some((l) => {
      let odd = false;
      for (let i = 0; i < l.length; i++) {
        const [a, b] = [l[i]!, l[(i + 1) % l.length]!];
        if (
          a[1] <= p[1] !== b[1] <= p[1] &&
          a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) > p[0]
        ) {
          odd = !odd;
        }
      }
      return odd;
    });
  let best: Vec = [X1, 0];
  let room = -Infinity;
  for (let x = (X0 + X1) / 2; x <= X1 - 0.3; x += 0.05) {
    for (let y = Y0 + 0.3; y <= Y1 - 0.3; y += 0.05) {
      const p: Vec = [x, y];
      const clear = Math.min(
        Math.abs(Math.hypot(x - top[0], y - top[1]) - 0.3),
        toSegment(p, top, [NEAR.x0, NEAR.y1]),
        toSegment(p, top, [NEAR.x0, NEAR.y0]),
      );
      if (clear < 0.15 || within(p)) {
        continue;
      }
      let here = Infinity;
      for (const l of loops) {
        for (const q of l) {
          here = Math.min(here, Math.hypot(q[0] - x, q[1] - y));
        }
      }
      if (here > room) {
        room = here;
        best = p;
      }
    }
  }
  marrowFound = best;
  return best;
}

// ----- The one place, closer still -------------------------------------------------------------------------

/** The view closer still: one length of the strut, large, marrow above and below it. */
const NEAR: Box = { x0: 2.75, y0: -1.6, x1: 7.3, y1: 1.9 };
/** The strut's middle line and half-thickness. */
const NEAR_MID = -0.75;
const NEAR_HALF = 0.55;
/** Where the strut's top runs, before any of it is taken away. */
export const NEAR_TOP = NEAR_MID + NEAR_HALF;
/** The pit's middle, how far it reaches each way, and how deep it is dug. */
export const PIT_X = 5.25;
const PIT_W = PIT_WIDE * 2 * NEAR_HALF;
export const PIT_D = PIT_DEEP * 2 * NEAR_HALF;
/** How far below where it began the strut's top is left at 3: the pit, less what is built back in it. */
export const DENT = PIT_D * (1 - SHORT);
/** The strut, and the two it joins at either side, running on past the view. */
const NEAR_LIMBS: readonly Limb[] = [
  [
    {
      a: [NEAR.x0 - 0.8, NEAR_MID],
      b: [NEAR.x1 + 0.8, NEAR_MID],
      ra: NEAR_HALF,
      rb: NEAR_HALF,
    },
  ],
  [
    { a: [3.5, NEAR_MID], b: [3.15, 0.9], ra: 0.3, rb: 0.24 },
    { a: [3.15, 0.9], b: [2.65, 2.6], ra: 0.24, rb: 0.22 },
  ],
  [
    { a: [6.6, NEAR_MID], b: [7.2, -1.7], ra: 0.32, rb: 0.26 },
    { a: [7.2, -1.7], b: [7.9, -2.4], ra: 0.26, rb: 0.24 },
  ],
];
const NEAR_FILLET = 0.35;

/** The one place up close at a count: how deep the pit is dug, how much is built back and how clearly, and the outlines of the strut. */
function nearAt(c: number): {
  readonly deep: number;
  readonly built: number;
  /** How clearly the new bone is drawn: 1 while it is new, fading as it becomes bone like the rest. */
  readonly fresh: number;
  readonly bone: readonly (readonly Vec[])[];
} {
  const s = siteAt(c);
  // After the first turn its new bone settles into the strut, so the pit is drawn shut beneath it.
  const [dug, built, fresh] =
    c < 2.1
      ? [s.dug, s.built, settling(c)]
      : s.dug > 0
        ? [s.dug, s.built, 1]
        : [1, 1, settling(c)];
  const deep = dug * PIT_D;
  const open = fresh < 1 ? deep * (1 - built) : deep;
  const id = `near ${open}`;
  let bone = NEAR_BONES.get(id);
  if (bone === undefined) {
    bone = outlinesOf(NEAR_LIMBS, NEAR_FILLET, NEAR, STEP, {
      at: [PIT_X, NEAR_MID],
      along: [1, 0],
      out: [0, 1],
      half: NEAR_HALF,
      wide: PIT_W,
      deep: open,
    });
    if (NEAR_BONES.size > 256) {
      NEAR_BONES.clear();
    }
    NEAR_BONES.set(id, bone);
  }
  return { deep, built, fresh: fresh > 0.03 && built > 0 ? fresh : 0, bone };
}
const NEAR_BONES = new Map<string, Vec[][]>();
/** The pit's floor, or a surface within it, `share` of its depth below the strut's top, from one side of the pit to the other. */
const acrossPit = (share: number, deep: number, n = 32): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const u = -1 + (2 * i) / n;
    return [PIT_X + u * PIT_W, NEAR_TOP - share * deep * floorOf(u)];
  });
/** The osteoclast's place: low in the pit it digs, its underside on the pit's floor. */
const OSTEOCLAST_REACH = 0.92;
const osteoclastOutline = (deep: number): Vec[] => {
  const n = 24;
  const under = Array.from({ length: n + 1 }, (_, i): Vec => {
    const u = OSTEOCLAST_REACH * (1 - (2 * i) / n);
    return [PIT_X + u * PIT_W, NEAR_TOP - deep * floorOf(u) + 0.015];
  });
  const over = Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = (i / n) * Math.PI;
    return [
      PIT_X - OSTEOCLAST_REACH * PIT_W * libm.cos(a),
      NEAR_TOP + 0.015 + 0.42 * libm.sin(a),
    ];
  });
  return [...under.reverse(), ...over.reverse()];
};
/** Where each bone-building cell sits: on the new bone as it rises in the pit, or on the pit's floor. */
const BUILDERS = [-0.6, -0.3, 0, 0.3, 0.6];
const builderAt = (dx: number, deep: number, built: number): number =>
  NEAR_TOP - deep * (1 - built) * floorOf(dx / PIT_W) + 0.012;

const near = (c: number): Element[] =>
  shown("closer", nearIn(c), () => {
    const s = siteAt(c);
    const n = nearAt(c);
    const frame = box(NEAR.x0, NEAR.y0, NEAR.x1, NEAR.y1);
    const pit = patchPit(c, 0, 0);
    const ring = oval(pit.top, 0.3, 0.3, 28);
    const newBone = [
      ...acrossPit(1, n.deep),
      ...acrossPit(1 - n.built, n.deep).reverse(),
    ];
    // Laid down one on another, each an earlier surface of the new bone.
    const layers =
      n.built * n.deep >= 0.15
        ? [1 / 3, 2 / 3].map((f) => acrossPit(1 - f * n.built, n.deep))
        : [];
    const loop = Array.from({ length: 22 }, (_, i): Vec => {
      const a = 0.5 + (i / 21) * 1.6 * Math.PI;
      return [PIT_X + 0.6 * libm.cos(a), NEAR_TOP + 1.05 + 0.26 * libm.sin(a)];
    });
    return [
      // From the one place on its strut in the patch, out to the view.
      strokes([[...ring, ring[0]!]], HUE.cycle, 0.035, { key: "ring" }),
      group({ key: "reach", opacity: 0.6 }, [
        strokes(
          [
            [
              [pit.top[0] + 0.1, pit.top[1] + 0.28],
              [NEAR.x0, NEAR.y1],
            ],
            [
              [pit.top[0] + 0.1, pit.top[1] - 0.28],
              [NEAR.x0, NEAR.y0],
            ],
          ],
          HUE.zoom,
          0.025,
          { key: "lines" },
        ),
      ]),
      facets([frame], HUE.marrow, { key: "ground" }),
      facets(n.bone, HUE.bone, { key: "bone" }),
      ...(n.fresh > 0
        ? [
            group({ key: "newBone", opacity: n.fresh }, [
              facets([newBone], HUE.newBone, { key: "fill" }),
              lines([acrossPit(1, n.deep)], 0.025, {
                key: "cement",
                stroke: HUE.lamella,
              }),
              ...(layers.length > 0
                ? [lines(layers, 0.016, { key: "layers", stroke: HUE.lamella })]
                : []),
            ]),
          ]
        : []),
      ...shown("osteoclast", s.taking, () => [
        facets([osteoclastOutline(n.deep)], HUE.osteoclast, { key: "cell" }),
        facets(
          [-0.5, -0.25, 0].map((dx) =>
            oval([PIT_X + dx, NEAR_TOP + 0.2], 0.075, 0.07, 14),
          ),
          HUE.nucleus,
          { key: "nuclei" },
        ),
      ]),
      ...shown("osteoblasts", s.building, () => [
        facets(
          BUILDERS.map((dx) => {
            const y = builderAt(dx, n.deep, n.built);
            return box(PIT_X + dx - 0.12, y, PIT_X + dx + 0.12, y + 0.22);
          }),
          HUE.osteoblast,
          { key: "cells" },
        ),
      ]),
      ...shown("cycle", ramp(c, 0.1, 0.3), () =>
        arrows([loop], HUE.cycle, 0.04).map((e, i): Element => ({
          ...e,
          key: ["loop", "loopHead"][i]!,
        })),
      ),
      lines([[...frame, frame[0]!]], 0.025, {
        key: "frame",
        stroke: HUE.frame,
      }),
    ];
  });

// ----- How bone changes with age ---------------------------------------------------------------------

/**
 * The bone a woman and a man have at each age, each against the most
 * they had: it grows to its most around 30 and holds to about 35; then
 * a little is lost each year, much faster in the five years after
 * menopause, at 50 here (it is usually between 45 and 55), faster still
 * for some years, and slowly after. A man loses it slowly, and with no
 * such fall. The two are each a share of their own most, which in life
 * are not the same.
 */
export function boneByAge(age: number, who: "women" | "men"): number {
  const grown = 0.15 + 0.85 * ramp(age, 0, 30);
  if (age <= 38) {
    return grown;
  }
  if (who === "men") {
    return 1 - 0.0035 * (age - 38);
  }
  const before = 1 - 0.003 * (Math.min(age, 50) - 38);
  if (age <= 50) {
    return before;
  }
  // In the five years after menopause, up to a tenth of what there was: a tenth is drawn.
  const fall = 0.1 * before * clamp((age - 50) / 5);
  const after = 0.009 * clamp((age - 55) / 5) * 5;
  const late = 0.005 * Math.max(0, age - 60);
  return before - fall - after - late;
}
const CURVE = { x0: 3.9, x1: 7.1, y0: -2.85, y1: -0.95 } as const;
const AGES = 90;
const onCurve = (age: number, bone: number): Vec => [
  lerp(CURVE.x0, CURVE.x1, age / AGES),
  lerp(CURVE.y0, CURVE.y1, bone),
];

// ----- The drawing -----------------------------------------------------------------------------------------

const person = (c: number): Element[] => [
  group(
    { key: "person", at: PERSON_AT, scale: PERSON_K },
    borrowed("osteoporosis person", Person, PERSON, softBrows),
  ),
  ...shown("scan", 0.55 * scanIn(c), () => [
    facets(
      [
        box(HIP[0] - 0.69, HIP[1] - 0.22, HIP[0] + 0.31, HIP[1] + 0.2),
        box(SPINE[0] - 0.3, SPINE[1] - 0.3, SPINE[0] + 0.3, SPINE[1] + 0.32),
      ],
      HUE.scan,
      { key: "bands" },
    ),
  ]),
  ...shown("sites", sitesIn(c), () =>
    (
      [
        ["hip", HIP],
        ["spine", SPINE],
        ["wrist", WRIST],
      ] as const
    ).map(([key, at]) => {
      const ring = oval(at, RING, RING, 28);
      return strokes([[...ring, ring[0]!]], HUE.site, 0.05, { key });
    }),
  ),
];

/** The ring at the top of the thigh bone the patch is seen from, and its lines out to the patch. */
const zoom = (): Element[] => {
  const ring = oval(HIP, 0.11, 0.11, 20);
  return [
    group({ key: "zoom", opacity: 0.6 }, [
      strokes(
        [
          [
            [HIP[0] + 0.03, HIP[1] + 0.11],
            [X0, Y1],
          ],
          [
            [HIP[0] + 0.03, HIP[1] - 0.11],
            [X0, Y0],
          ],
        ],
        HUE.zoom,
        0.025,
        { key: "lines" },
      ),
      strokes([[...ring, ring[0]!]], HUE.zoom, 0.025, { key: "spot" }),
    ]),
  ];
};

/** The bone of a patch, healthy or at a count, in a frame. */
const patch = (key: string, b: Bone, place: (p: Vec) => Vec): Element => {
  const moved = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    ls.map((l) => l.map(place));
  const k = place([1, 0])[0] - place([0, 0])[0];
  return group({ key }, [
    facets(moved([box(X0, Y0, X1, Y1)]), HUE.marrow, { key: "marrow" }),
    facets(moved(b.struts), HUE.bone, { key: "struts" }),
    ...(b.parted.length > 0
      ? [facets(moved(b.parted), HUE.bone, { key: "parted" })]
      : []),
    lines(
      [moved([box(X0, Y0, X1, Y1)])[0]!.concat([place([X0, Y0])])],
      0.025 * Math.max(k, 0.7),
      { key: "frame", stroke: HUE.frame },
    ),
  ]);
};

/** The healthy patch beside the one that thins, smaller: the same struts. */
const INSET = { x0: 4.15, y0: 0.15, k: 0.55 } as const;
const inInset = ([x, y]: Vec): Vec => [
  INSET.x0 + (x - X0) * INSET.k,
  INSET.y0 + (y - Y0) * INSET.k,
];
const INSET_X1 = inInset([X1, Y1])[0];
const INSET_Y1 = inInset([X1, Y1])[1];

const curve = (c: number): Element[] =>
  shown("curve", curveIn(c), () => {
    const line = (who: "women" | "men"): Vec[] =>
      Array.from({ length: AGES + 1 }, (_, a) => onCurve(a, boneByAge(a, who)));
    return [
      lines(
        [
          [
            [CURVE.x0, CURVE.y1 + 0.1],
            [CURVE.x0, CURVE.y0],
            [CURVE.x1 + 0.05, CURVE.y0],
          ],
        ],
        0.025,
        { key: "axes" },
      ),
      ...[0, 30, 50, 80].map((a) =>
        word(`age${a}`, `${a}`, [onCurve(a, 0)[0], CURVE.y0 - 0.25], 0.24),
      ),
      word("ageSaid", "age", [CURVE.x1 + 0.12, CURVE.y0 - 0.25], 0.24, "left"),
      word(
        "boneAxis",
        "bone",
        [CURVE.x0 - 0.1, CURVE.y1 + 0.15],
        0.24,
        "right",
      ),
      lines([line("men")], 0.04, {
        key: "menCurve",
        stroke: HUE.men,
        dash: [0.1, 0.08],
      }),
      lines([line("women")], 0.05, { key: "womenCurve", stroke: HUE.women }),
      word(
        "womenSaid",
        "women",
        [onCurve(84, 0)[0], onCurve(82, boneByAge(82, "women"))[1] - 0.38],
        0.24,
      ),
      word(
        "menSaid",
        "men",
        [onCurve(76, 0)[0], onCurve(76, boneByAge(76, "men"))[1] + 0.2],
        0.24,
      ),
      lines(
        [
          [
            onCurve(50, boneByAge(50, "women") - 0.16),
            onCurve(50, boneByAge(50, "women") + 0.06),
          ],
        ],
        0.02,
        { key: "menopause" },
      ),
      word(
        "menopauseSaid",
        "menopause",
        [onCurve(47, 0)[0], onCurve(50, boneByAge(50, "women") - 0.3)[1]],
        0.24,
      ),
      word(
        "mostSaid",
        "most, around 30",
        [onCurve(30, 0)[0], onCurve(30, 1.12)[1]],
        0.24,
      ),
    ];
  });

const SAID: readonly (readonly [string, string, string])[] = [
  [
    "inside a bone",
    "Inside the end of a bone is a sponge: thin struts of bone joined",
    "to one another, with soft marrow between them.",
  ],
  [
    "bone is alive",
    "Bone is alive. All your life, some cells take old bone away,",
    "and others build new bone in its place.",
  ],
  [
    "built back",
    "Here as much is built back as was taken,",
    "so the bone stays as strong as it was.",
  ],
  [
    "more taken than built",
    "When more is taken than is built back, a little bone",
    "is lost each time, and the inside gets thinner.",
  ],
  [
    "thinner inside",
    "Over years the struts get thinner, and some break and are no longer",
    "joined. A strut that breaks doesn't grow back.",
  ],
  [
    "why it matters",
    "A thinner bone can break from a small fall or bump.",
    "The usual places are the hip, the spine and the wrist.",
  ],
  [
    "when",
    "Bone is at its most around 30, then slowly lessens, faster for some",
    "years after menopause. Men get osteoporosis too.",
  ],
  [
    "no sign",
    "There is usually no sign until a bone breaks. A bone density scan,",
    "called DXA, measures the bone in the hip and the spine.",
  ],
];

/** The row under the patch that names its two colors. */
const KEY_ROW = Y0 - 0.38;
/** A swatch of a color the patch is drawn in, edged as the patch is, beside the word for it. */
const swatch = (key: string, color: string, x: number): Element[] => {
  const square = box(x, KEY_ROW - 0.02, x + 0.28, KEY_ROW + 0.18);
  return [
    group({ key }, [
      facets([square], color, { key: "fill" }),
      lines([[...square, square[0]!]], 0.02, {
        key: "edge",
        stroke: HUE.frame,
      }),
    ]),
  ];
};
const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  return [
    word("title", title, [-7.3, 3.95], 0.36, "left"),
    word("said", one, [-7.3, 3.52], 0.28, "left"),
    word("saidToo", two, [-7.3, 3.17], 0.28, "left"),
    word(
      "closeSaid",
      "inside the top of the thigh bone, at the hip",
      [X0, 2.25],
      0.24,
      "left",
    ),
    ...(nearIn(c) > 0.5
      ? [word("nearSaid", "one strut, closer", [NEAR.x0, 2.25], 0.24, "left")]
      : []),
    ...swatch("strutsSwatch", HUE.bone, X0),
    word("strutsSaid", "struts of bone", [X0 + 0.38, KEY_ROW], 0.24, "left"),
    ...swatch("marrowSwatch", HUE.marrow, X0 + 2.45),
    word("marrowSaid", "marrow", [X0 + 2.83, KEY_ROW], 0.24, "left"),
    ...(insetIn(c) > 0.5
      ? [
          word(
            "leftSaid",
            `bone in this patch: ${Math.round(100 * boneLeft(c))}% of before`,
            [X0, Y0 - 0.8],
            0.24,
            "left",
          ),
          word(
            "insetSaid",
            "the same patch, healthy",
            [(INSET.x0 + INSET_X1) / 2, INSET_Y1 + 0.3],
            0.24,
          ),
        ]
      : []),
    ...(sitesIn(c) > 0.5
      ? [
          word("hipSaid", "hip", [HIP[0] + 0.3, HIP[1] - 0.45], 0.24, "left"),
          word(
            "spineSaid",
            "spine",
            [SPINE_TAG[0], SPINE_TAG[1] - 0.08],
            0.24,
            "right",
          ),
          word(
            "wristSaid",
            "wrist",
            [WRIST[0] - 0.25, WRIST[1] - 0.4],
            0.24,
            "right",
          ),
          strokes(
            [
              [
                [SPINE_TAG[0] + 0.08, SPINE_TAG[1]],
                [SPINE[0] - RING, SPINE[1]],
              ],
            ],
            HUE.zoom,
            0.025,
            { key: "spineLeader" },
          ),
        ]
      : []),
  ];
};

/** The key to the two cells, under the view closer still, each shown while its cell is: never both at once, so in one place. */
const KEY_Y = NEAR.y0 - 0.42;
const key = (c: number): Element[] => {
  const s = siteAt(c);
  const fade = nearIn(c);
  return [
    ...shown("keyTaker", s.taking * fade, () => [
      facets(
        [oval([NEAR.x0 + 0.14, KEY_Y + 0.08], 0.14, 0.075, 20)],
        HUE.osteoclast,
        { key: "swatch" },
      ),
      word(
        "keyTakerSaid",
        "takes bone away",
        [NEAR.x0 + 0.36, KEY_Y],
        0.24,
        "left",
      ),
    ]),
    ...shown("keyBuilder", s.building * fade, () => [
      facets(
        [box(NEAR.x0 + 0.08, KEY_Y + 0.02, NEAR.x0 + 0.2, KEY_Y + 0.14)],
        HUE.osteoblast,
        { key: "swatch" },
      ),
      word(
        "keyBuilderSaid",
        "builds bone",
        [NEAR.x0 + 0.36, KEY_Y],
        0.24,
        "left",
      ),
    ]),
  ];
};

const drawing = (c: number): Element[] => [
  ...person(c),
  ...zoom(),
  patch("closeUp", boneNow(c), (p) => p),
  ...near(c),
  ...shown("healthy", insetIn(c), () => [
    patch("inset", boneAt(0, 0, 0), inInset),
  ]),
  ...curve(c),
  ...key(c),
  ...written(c),
];

export interface OsteoporosisBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["person"];
/** Inked inside, as a line where one part lies on another: the patches, edged. */
const INKED = ["marrow", "ground"];
export const drawOsteoporosis = (b: OsteoporosisBuild): Element[] => [
  group(
    { key: "osteoporosis", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const OSTEOPOROSIS_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.3, 7.5, 4.25,
];

/** Where a label for each part ends. */
export function osteoporosisAnchors(b: OsteoporosisBuild): Record<string, Vec> {
  const c = b.course;
  const bone = boneNow(c);
  const site = siteAt(c);
  const n = nearIn(c) > 0.5 ? nearAt(c) : undefined;
  const pit = bone.pit;
  return {
    person: onPerson("chest"),
    closeUp: [X1, Y1],
    // In the strut the one place is on, under its pit.
    struts: [
      pit.at[0] - pit.out[0] * pit.half * 0.4,
      pit.at[1] - pit.out[1] * pit.half * 0.4,
    ],
    marrow: marrowAt(),
    site: n === undefined ? pit.top : [PIT_X, NEAR_TOP],
    ...(n !== undefined && site.taking > 0.5
      ? { osteoclast: [PIT_X + 0.45, NEAR_TOP + 0.12] as Vec }
      : {}),
    ...(n !== undefined && site.building > 0.5
      ? {
          osteoblasts: [PIT_X, builderAt(0, n.deep, n.built) + 0.11] as Vec,
        }
      : {}),
    // Between the floor of the pit and the new bone's surface, and between its layers.
    ...(n !== undefined && n.fresh > 0.5
      ? {
          newBone: [PIT_X + 0.02, NEAR_TOP - n.deep * (1 - n.built / 2)] as Vec,
        }
      : {}),
    ...(bone.tip !== undefined ? { parted: bone.tip } : {}),
    ...(insetIn(c) > 0.5 ? { healthy: [INSET_X1, INSET_Y1] } : {}),
    // On each ring: the hip's and the wrist's on the side their words are; the spine's below its leader.
    ...(sitesIn(c) > 0.5
      ? {
          hip: [HIP[0] + RING, HIP[1]] as Vec,
          spine: [SPINE[0], SPINE[1] - RING] as Vec,
          wrist: [WRIST[0] - RING, WRIST[1]] as Vec,
        }
      : {}),
    ...(curveIn(c) > 0.5
      ? {
          curve: onCurve(30, 1),
          womenCurve: onCurve(60, boneByAge(60, "women")),
          menCurve: onCurve(60, boneByAge(60, "men")),
        }
      : {}),
    ...(scanIn(c) > 0.5 ? { scan: SPINE } : {}),
  };
}
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  osteoclast:
    'is drawn at "course" 1, in the pit it digs (from 0.1 to 1.1, and again from 2.1 to 2.55)',
  osteoblasts:
    'are drawn at "course" 2, on the new bone they build (from 1.1 to 2.1, and again from 2.55 to 3)',
  newBone:
    'is drawn at "course" 2, as the pit is built back (from 1.2 to 2.1, and again from 2.55 until the patch thins)',
  parted: 'is drawn once the patch has thinned on the way to "course" 4',
  healthy:
    'is drawn from "course" 4, beside the patch as it thins (from 3.1 on)',
  hip: 'is drawn from "course" 5, where a thin bone breaks',
  spine: 'is drawn from "course" 5, where a thin bone breaks',
  wrist: 'is drawn from "course" 5, where a thin bone breaks',
  curve: 'is drawn from "course" 6, bone with age',
  womenCurve: 'is drawn from "course" 6, bone with age',
  menCurve: 'is drawn from "course" 6, bone with age',
  scan: 'is drawn at "course" 7, the scan',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): OsteoporosisBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the inside of a healthy bone, to ${LAST}, the scan, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Osteoporosis = component({
  describe:
    "What osteoporosis is: bone taken away and built back all life, and when more is taken than built, the struts inside thinner and some broken; where a thin bone breaks, bone with age, and the scan.",
  props,
  presets: "asset",
  render: (p: Props) => drawOsteoporosis(buildOf(p)),
  anchors: (p: Props) => osteoporosisAnchors(buildOf(p)),
  bounds: () => OSTEOPOROSIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawOsteoporosis({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
