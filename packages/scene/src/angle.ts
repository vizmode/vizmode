/**
 * Angle: Dimension's sibling for angles. An arc about a vertex between
 * two sides, or a square mark for a right angle, with a label and a
 * readout of the angle the points make, in degrees.
 *
 * Its three points are points or names of points, "knee.center", so an
 * angle between parts of a drawing follows them as they move, and the
 * readout follows with it. It measures the angle between the sides, up
 * to 180°, and takes no place.
 *
 * The angle is always drawn true. A small one is made legible by its
 * arc's radius alone: the radius grows as the angle shrinks, so the arc
 * keeps a length the eye can find, but never past nine tenths of the
 * shorter side, where the arc would leave the sides it measures.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { end, resolve } from "./dimension.ts";
import type { Element } from "./draw.ts";
import { line, path, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

const props = z.object({
  /** A point on one side: [x, y], or a node, its anchor or its part. */
  from: end,
  /** The corner the angle is measured at. */
  vertex: end,
  /** A point on the other side. */
  to: end,
  label: z.string().optional(),
  /** Sets the angle the points make, in degrees, after the label. */
  readout: z.boolean().default(false),
  /** A square mark in the corner instead of an arc. */
  right: z.boolean().default(false),
  /** Draws the two sides, from the vertex out to each point. */
  sides: z.boolean().default(false),
  /**
   * The arc's radius, or a right mark's side; by default chosen from the
   * angle and its sides.
   */
  radius: z.number().positive().optional(),
  size: z.number().positive().default(0.3),
  color: z.string().default("gray-light"),
  width: z.number().positive().default(0.03),
});

type Props = z.infer<typeof props>;

/** The arc's radius for an angle that is not small, at most. */
const RADIUS = 0.6;

/** The least length of arc a small angle's radius grows to show. */
const ARC_LENGTH = 0.3;

/** The farthest along the shorter side the arc or mark may reach. */
const REACH = 0.9;

/** A right-angle mark's side, at most. */
const SQUARE = 0.28;

/** Room between the label and the arc or the sides. */
const LABEL_GAP = 0.1;

/** How far from 90° a right angle's points may make before it warns. */
const RIGHT_TOLERANCE = 0.5;

/**
 * An angle in degrees as the readout sets it: whole degrees from 10°
 * up, and to a tenth below 10°, where a degree is a tenth of the angle
 * and more, unless the tenth is 0: 42°, 6.5°, 3°.
 */
export function formatDegrees(deg: number): string {
  if (deg >= 9.95) {
    return `${Math.round(deg)}°`;
  }
  const tenth = Math.round(deg * 10) / 10;
  return `${Number.isInteger(tenth) ? tenth.toFixed(0) : tenth.toFixed(1)}°`;
}

/** An angle's geometry: its sides' directions and the sweep between. */
export interface AngleGeometry {
  /** The directions of the sides, in radians counterclockwise from +x. */
  readonly a0: number;
  readonly a1: number;
  /** From the first side to the second, within ±π: positive counterclockwise. */
  readonly sweep: number;
  /** The angle in degrees, from 0 to 180. */
  readonly degrees: number;
  /** The shorter side's length. */
  readonly shorter: number;
}

export function angleGeometry(
  from: Vec,
  vertex: Vec,
  to: Vec,
): AngleGeometry | undefined {
  const ax = from[0] - vertex[0];
  const ay = from[1] - vertex[1];
  const bx = to[0] - vertex[0];
  const by = to[1] - vertex[1];
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la < 1e-9 || lb < 1e-9) {
    return undefined;
  }
  const a0 = libm.atan2(ay, ax);
  const a1 = libm.atan2(by, bx);
  // The signed angle from one side to the other, the cross and dot
  // products' arctangent: exact at 0 and 180°, where acos is not.
  const sweep = libm.atan2(ax * by - ay * bx, ax * bx + ay * by);
  return {
    a0,
    a1,
    sweep,
    degrees: (Math.abs(sweep) * 180) / Math.PI,
    shorter: Math.min(la, lb),
  };
}

/**
 * The arc's radius: RADIUS, or less where a side is short; for a small
 * angle, larger, until the arc is ARC_LENGTH long or reaches REACH of
 * the shorter side. The angle itself is never changed.
 */
export function arcRadius(g: AngleGeometry): number {
  const cap = REACH * g.shorter;
  const base = Math.min(RADIUS, 0.5 * g.shorter);
  const theta = Math.abs(g.sweep);
  const long = theta < 1e-9 ? cap : ARC_LENGTH / theta;
  return Math.max(base, Math.min(long, cap));
}

/**
 * A right-angle mark's two sides from the vertex, along the angle's
 * sides: SQUARE long, or "radius", but no more than 0.4 of the shorter
 * side, so the mark stays in the corner.
 */
function squareSides(p: Props, g: AngleGeometry): [Vec, Vec] {
  const side = Math.min(p.radius ?? SQUARE, 0.4 * g.shorter);
  return [
    [libm.cos(g.a0) * side, libm.sin(g.a0) * side],
    [libm.cos(g.a1) * side, libm.sin(g.a1) * side],
  ];
}

/** How far a box w by h reaches from its middle toward a line with unit normal n. */
function reach(w: number, h: number, n: Vec): number {
  return (Math.abs(n[0]) * w) / 2 + (Math.abs(n[1]) * h) / 2;
}

/** The places a label may take; see `labelPlaces`. */
interface LabelPlaces {
  /** On the bisector, just beyond the arc or mark. */
  readonly inside: Vec;
  /** Whether the label's box fits between the sides there. */
  readonly fits: boolean;
  /** Beyond each side, level with the arc's end on it: `from`'s, `to`'s. */
  readonly outside: readonly [Vec, Vec];
  /** The side the label sits above, 0 or 1, or the higher one. */
  readonly above: 0 | 1;
}

/**
 * Where the label's middle may go: on the bisector, just beyond the arc
 * or mark, where its box fits between the sides; otherwise beside the
 * end of the arc on one side, outside the angle and clear of that side.
 * Outside, it takes the side it would sit above, since a label over a
 * line reads before one under it.
 */
function labelPlaces(
  vertex: Vec,
  g: AngleGeometry,
  out: number,
  w: number,
  h: number,
): LabelPlaces {
  const mid = g.a0 + g.sweep / 2;
  const u: Vec = [libm.cos(mid), libm.sin(mid)];
  const d = out + LABEL_GAP + reach(w, h, u);
  const c: Vec = [vertex[0] + u[0] * d, vertex[1] + u[1] * d];
  // Each side's normal pointing into the angle.
  const s = Math.sign(g.sweep) || 1;
  const inward = (a: number, toward: number): Vec => [
    -libm.sin(a) * toward,
    libm.cos(a) * toward,
  ];
  const n0 = inward(g.a0, s);
  const n1 = inward(g.a1, -s);
  const clear = (n: Vec) =>
    (c[0] - vertex[0]) * n[0] + (c[1] - vertex[1]) * n[1] >=
    reach(w, h, n) + LABEL_GAP / 2;
  const beyond = (a: number, n: Vec): Vec => {
    const off = reach(w, h, n) + LABEL_GAP;
    return [
      vertex[0] + libm.cos(a) * out + n[0] * off,
      vertex[1] + libm.sin(a) * out + n[1] * off,
    ];
  };
  return {
    inside: c,
    fits: clear(n0) && clear(n1),
    outside: [beyond(g.a0, [-n0[0], -n0[1]]), beyond(g.a1, [-n1[0], -n1[1]])],
    above: -n0[1] >= -n1[1] ? 0 : 1,
  };
}

/**
 * The point `t` of the way from `a` to `b` round `c`: its direction
 * turning the shorter way and its distance changing evenly, so a label
 * moving between places circles the vertex rather than cutting across.
 */
function around(c: Vec, a: Vec, b: Vec, t: number): Vec {
  if (t <= 0) {
    return a;
  }
  if (t >= 1) {
    return b;
  }
  const ra = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const rb = Math.hypot(b[0] - c[0], b[1] - c[1]);
  const fa = libm.atan2(a[1] - c[1], a[0] - c[0]);
  const fb = libm.atan2(b[1] - c[1], b[0] - c[0]);
  const turn = libm.atan2(libm.sin(fb - fa), libm.cos(fb - fa));
  const f = fa + turn * t;
  const r = ra + (rb - ra) * t;
  return [c[0] + r * libm.cos(f), c[1] + r * libm.sin(f)];
}

export const Angle = component({
  describe:
    'An angle marked at a corner. It is an arc about "vertex" between the sides out to "from" and "to", or a square mark with "right": true, and a label beside it. Each point is [x, y] or a named point, "knee.center", "femur.top", and it follows them as they move. "readout": true sets the angle the points make, in degrees, after any label, and keeps it true as they move: whole degrees, or tenths below 10°. It marks the angle between the sides, up to 180°. The arc\'s radius suits the angle: larger for a small one, so a 3° arc can be found, never past the shorter side; "radius" sets it, or a right mark\'s side. "sides": true draws the sides too, for bare points. The label sits inside the angle beyond the arc, or outside beside it where the angle is too narrow to hold it. Keyed parts: arc (or square), label, sideFrom, sideTo. It takes no place.',
  props,
  nodeProps: ["from", "vertex", "to"],
  steady: (props) =>
    typeof props === "object" &&
    props !== null &&
    ("label" in props || (props as { readout?: unknown }).readout === true),
  render: (p: Props, ctx) => {
    const a = resolve(p.from, ctx);
    const v = resolve(p.vertex, ctx);
    const b = resolve(p.to, ctx);
    if (a === undefined || v === undefined || b === undefined) {
      return [];
    }
    const g = angleGeometry(a, v, b);
    if (g === undefined) {
      const prop = Math.hypot(a[0] - v[0], a[1] - v[1]) < 1e-9 ? "from" : "to";
      ctx.warn(
        `"${prop}" is at the vertex, so that side has no direction and there is no angle to mark; name a point along the side`,
        prop,
      );
      return [];
    }
    const style = { color: p.color, width: p.width };
    const out: Element[] = [];
    if (p.sides) {
      out.push(
        line(v, a, { key: "sideFrom", ...style }),
        line(v, b, { key: "sideTo", ...style }),
      );
    }
    // How far out from the vertex the arc or mark reaches.
    let extent: number;
    if (p.right) {
      if (Math.abs(g.degrees - 90) > RIGHT_TOLERANCE) {
        ctx.warn(
          `"right" marks a right angle, but the points make ${formatDegrees(g.degrees)}; a square mark there would say 90°. Move the points, or take "right" off for an arc`,
          "right",
        );
      }
      const [ua, ub] = squareSides(p, g);
      out.push(
        path(
          P.polyline([
            [v[0] + ua[0], v[1] + ua[1]],
            [v[0] + ua[0] + ub[0], v[1] + ua[1] + ub[1]],
            [v[0] + ub[0], v[1] + ub[1]],
          ]),
          { key: "square", ...style, fill: null, join: "miter", cap: "butt" },
        ),
      );
      extent = Math.hypot(ua[0] + ub[0], ua[1] + ub[1]);
    } else {
      const r = p.radius ?? arcRadius(g);
      if (Math.abs(g.sweep) > 1e-9) {
        out.push(
          path(P.arc(v[0], v[1], r, g.a0, g.a0 + g.sweep), {
            key: "arc",
            ...style,
            fill: null,
            cap: "butt",
          }),
        );
      }
      extent = r;
    }
    const words = [
      ...(p.label === undefined ? [] : [p.label]),
      ...(p.readout ? [formatDegrees(g.degrees)] : []),
    ].join(" ");
    if (words !== "") {
      const label = text(words, {
        key: "label",
        size: p.size,
        align: "center",
        valign: "middle",
        color: p.color,
      });
      const box = ctx.measure(label);
      const places = labelPlaces(
        v,
        g,
        extent,
        box.x1 - box.x0,
        box.y1 - box.y0,
      );
      // Where it sits is chosen at rest and held while the points move,
      // gliding round the vertex from one place to the other, so a
      // label never jumps across a side as an animated angle opens or
      // closes past what holds it. Inside, the side it would take
      // outside does not matter, so it keeps the other end's.
      const [inside, side] = ctx.steady(
        "label",
        (): [number, number] => [places.fits ? 1 : 0, places.above],
        (from, to, t) => [
          from[0] + (to[0] - from[0]) * t,
          from[0] === 1
            ? to[1]
            : to[0] === 1
              ? from[1]
              : from[1] + (to[1] - from[1]) * t,
        ],
      );
      const at = around(
        v,
        around(v, places.outside[0], places.outside[1], side),
        places.inside,
        inside,
      );
      out.push({ ...label, at });
    }
    return out;
  },
  anchors: (p: Props, ctx: RenderContext) => {
    const a = resolve(p.from, ctx);
    const v = resolve(p.vertex, ctx);
    const b = resolve(p.to, ctx);
    if (a === undefined || v === undefined || b === undefined) {
      return {};
    }
    const g = angleGeometry(a, v, b);
    if (g === undefined) {
      return { vertex: v };
    }
    if (p.right) {
      const [ua, ub] = squareSides(p, g);
      return { vertex: v, mid: [v[0] + ua[0] + ub[0], v[1] + ua[1] + ub[1]] };
    }
    const r = p.radius ?? arcRadius(g);
    const mid = g.a0 + g.sweep / 2;
    return {
      vertex: v,
      mid: [v[0] + libm.cos(mid) * r, v[1] + libm.sin(mid) * r],
    };
  },
});
