/**
 * Planet: a sphere lit from one side, for day and night, the seasons,
 * the phases of the moon, and a world gone dark when its sun goes out.
 *
 * The light comes from a direction in the picture, or from another
 * node: given "light": "sun", the lit side faces the sun from wherever
 * the planet has been placed, so a planet riding an orbit turns its day
 * side to the sun all the way round. That needs to know where the node
 * itself landed, which the evaluator measures on a first layout and
 * gives back through `ctx.placement()`; the box is fixed, so drawing
 * the light again does not move the planet.
 *
 * The terminator is where the light's great circle meets the visible
 * hemisphere. Seen from the side of the light it is a diameter, half
 * day and half night; with the light toward the viewer (`elevation`) it
 * bows into the night half, a gibbous moon, and away from the viewer
 * it bows into the day half, a crescent. It is drawn soft, as twilight
 * is.
 *
 * Earth's continents are Natural Earth's coastlines (the Map's own),
 * simplified for a globe and projected orthographically about the
 * point that faces the viewer, so `spin` turns real continents into the
 * night. Outlines that pass behind are clipped at the limb and closed
 * along it, as d3's clipping does, rather than squashed onto it.
 *
 * Like a figure, it keeps its own colors in a light theme.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, line, path, text } from "./draw.ts";
import { LAND } from "./earth.ts";
import type { Vec } from "./geometry.ts";
import { apply, invert } from "./geometry.ts";
import { along, radial } from "./gradient.ts";
import { clamp } from "./kit.ts";
import { decode } from "./map.ts";
import * as P from "./path.ts";
import { splitPart } from "./scene.ts";

const RAD = Math.PI / 180;

// ----- Surfaces -------------------------------------------------------------

/** Rings of longitude, latitude pairs: an outline, then any holes. */
type Polygon = readonly Float64Array[];

/** Features of one color on a surface, such as all of Earth's ice. */
interface Layer {
  readonly key: string;
  readonly color: string;
  readonly polygons: readonly Polygon[];
}

interface Surface {
  /** The sphere's own color: Earth's ocean, the Moon's highlands. */
  readonly base: string;
  readonly layers: () => readonly Layer[];
  /** Whether a thin bright air shows along the lit limb. */
  readonly atmosphere: boolean;
  /** The point that faces the viewer, before any spin. */
  readonly longitude: number;
  readonly latitude: number;
}

/**
 * Douglas–Peucker over a closed ring of longitude, latitude pairs, in
 * degrees: a globe is drawn far smaller than the coastlines' detail.
 */
function simplify(ring: Float64Array, tolerance: number): Float64Array {
  const n = ring.length / 2;
  if (n <= 4) {
    return ring;
  }
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const ax = ring[2 * a]!;
    const ay = ring[2 * a + 1]!;
    const dx = ring[2 * b]! - ax;
    const dy = ring[2 * b + 1]! - ay;
    const len = Math.hypot(dx, dy);
    let far = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = ring[2 * i]! - ax;
      const py = ring[2 * i + 1]! - ay;
      const d =
        len < 1e-12 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / len;
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (far > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i] === 1) {
      out.push(ring[2 * i]!, ring[2 * i + 1]!);
    }
  }
  return Float64Array.from(out);
}

/** A ring's area in square degrees, its longitudes shrunk by latitude. */
function ringArea(ring: Float64Array): number {
  let sum = 0;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const k = Math.cos(((ring[2 * i + 1]! + ring[2 * j + 1]!) / 2) * RAD);
    sum +=
      (ring[2 * i]! * ring[2 * j + 1]! - ring[2 * j]! * ring[2 * i + 1]!) * k;
  }
  return Math.abs(sum) / 2;
}

/** Degrees a globe's coastlines are simplified to. */
const COAST_TOLERANCE = 0.45;

/** Land smaller than this, in square degrees, is too small for a globe. */
const SMALLEST_LAND = 1.2;

let earthLayers: readonly Layer[] | undefined;

/**
 * Earth's land and ice, decoded and simplified the first time a globe
 * needs them: Antarctica and Greenland are ice, the rest is land.
 */
function earth(): readonly Layer[] {
  if (earthLayers !== undefined) {
    return earthLayers;
  }
  const land: Polygon[] = [];
  const ice: Polygon[] = [];
  for (const entry of LAND) {
    const lines = entry.split(" ").map(decode);
    const rings = lines
      .map((l) => simplify(l.pts, COAST_TOLERANCE))
      .filter((r, i) => r.length >= 8 && (i === 0 || ringArea(r) > 0.5));
    const outline = rings[0];
    const line = lines[0]!;
    if (outline === undefined || ringArea(outline) < SMALLEST_LAND) {
      continue;
    }
    const greenland =
      line.west > -75 && line.east < -10 && line.south > 58 && line.north > 75;
    (line.north < -60 || greenland ? ice : land).push(rings);
  }
  earthLayers = [
    { key: "land", color: "#5f9b4c", polygons: land },
    { key: "ice", color: "#e8eef2", polygons: ice },
  ];
  return earthLayers;
}

/**
 * A patch on a sphere: an outline round a center at angular radii
 * east-west and north-south, wobbling a little by its seed so it reads
 * as ground, not a stamp. Counterclockwise, as outlines are.
 */
function patch(
  lon: number,
  lat: number,
  rx: number,
  ry: number,
  seed: number,
  turn = 0,
): Float64Array {
  const out: number[] = [];
  const n = 36;
  const c = Math.cos(turn * RAD);
  const s = Math.sin(turn * RAD);
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    const w =
      1 +
      0.12 * Math.sin(3 * t + seed) +
      0.07 * Math.sin(5 * t + 2.3 * seed) +
      0.04 * Math.sin(9 * t + 0.7 * seed);
    const e = rx * w * Math.cos(t);
    const nn = ry * w * Math.sin(t);
    const east = e * c - nn * s;
    const north = e * s + nn * c;
    // East degrees widen toward the poles; a patch past a pole is not
    // needed by any surface here.
    out.push(lon + east / Math.max(0.2, Math.cos(lat * RAD)), lat + north);
  }
  return Float64Array.from(out);
}

/** A cap round the north pole, down to about a latitude, its edge ragged. */
function northCap(down: number, seed: number): Float64Array {
  const out: number[] = [];
  const n = 48;
  for (let i = 0; i < n; i++) {
    const lon = -180 + (360 * i) / n;
    out.push(lon, down + 1.6 * Math.sin(3 * lon * RAD + seed));
  }
  return Float64Array.from(out);
}

const SURFACES: Readonly<Record<string, Surface>> = {
  earth: {
    base: "#1f5d9e",
    layers: earth,
    atmosphere: true,
    longitude: 15,
    latitude: 18,
  },
  moon: {
    base: "#b8b4ab",
    // The near side's dark seas, roughly where they are.
    layers: () => [
      {
        key: "maria",
        color: "#837f78",
        polygons: [
          [patch(-17, 33, 11, 9, 1)],
          [patch(-55, 15, 12, 20, 2, 15)],
          [patch(17, 27, 7, 6, 3)],
          [patch(30, 8, 9, 6, 4)],
          [patch(58, 16, 5, 4, 5)],
          [patch(50, -6, 6, 7, 6)],
          [patch(34, -15, 4, 3.5, 7)],
          [patch(-16, -20, 7, 6, 8)],
          [patch(-39, -24, 4, 4, 9)],
          [patch(5, 56, 22, 3.5, 10)],
        ],
      },
      {
        key: "craters",
        color: "#d6d2ca",
        polygons: [
          [patch(-11, -43, 2.2, 2.2, 11)],
          [patch(-20, 10, 2, 2, 12)],
          [patch(-38, 8, 1.6, 1.6, 13)],
        ],
      },
    ],
    atmosphere: false,
    longitude: 0,
    latitude: 0,
  },
  mars: {
    base: "#c2683d",
    layers: () => [
      {
        key: "dark",
        color: "#8a4a2e",
        polygons: [
          [patch(70, 9, 9, 14, 1, -15)],
          [patch(-30, 46, 16, 9, 2)],
          [patch(0, -4, 14, 5, 3)],
          [patch(-45, -22, 18, 8, 4, 10)],
          [patch(110, -15, 22, 7, 5)],
        ],
      },
      { key: "ice", color: "#f1ece6", polygons: [[northCap(80, 1)]] },
    ],
    atmosphere: false,
    longitude: 20,
    latitude: 15,
  },
  plain: {
    base: "#58a6e8",
    layers: () => [],
    atmosphere: false,
    longitude: 0,
    latitude: 0,
  },
};

export const PLANET_KINDS = Object.keys(SURFACES);

// ----- Projecting and clipping ----------------------------------------------

/** A point on the unit sphere, x right, y up, z toward the viewer. */
type Point3 = readonly [number, number, number];

/** The orthographic view of a sphere centered on a longitude and latitude. */
function viewFrom(
  lon0: number,
  lat0: number,
): (lon: number, lat: number) => Point3 {
  const s0 = Math.sin(lat0 * RAD);
  const c0 = Math.cos(lat0 * RAD);
  return (lon, lat) => {
    const dl = (lon - lon0) * RAD;
    const cl = Math.cos(lat * RAD);
    const sl = Math.sin(lat * RAD);
    return [
      cl * Math.sin(dl),
      c0 * sl - s0 * cl * Math.cos(dl),
      s0 * sl + c0 * cl * Math.cos(dl),
    ];
  };
}

/** Where an edge from a seen point to a hidden one crosses the limb. */
function limbCrossing(a: Point3, b: Point3): Vec {
  const t = a[2] / (a[2] - b[2]);
  const x = a[0] + t * (b[0] - a[0]);
  const y = a[1] + t * (b[1] - a[1]);
  const n = Math.hypot(x, y) || 1;
  return [x / n, y / n];
}

/** A run of a ring across the seen side, from the limb back to it. */
interface Run {
  readonly pts: Vec[];
  readonly enter: number;
  readonly exit: number;
}

/** Points along the limb, counterclockwise from one angle by a turn. */
function limbArc(from: number, turn: number, out: Vec[]): void {
  const steps = Math.ceil(turn / (4 * RAD));
  for (let i = 1; i < steps; i++) {
    const a = from + (turn * i) / steps;
    out.push([Math.cos(a), Math.sin(a)]);
  }
}

/**
 * A polygon on the sphere as seen: closed loops on the unit disc. Each
 * ring is cut where it passes behind the limb, and the pieces in front
 * are joined along the limb, counterclockwise from where one leaves to
 * where the next enters, which keeps the inside on the left for
 * outlines (counterclockwise) and holes (clockwise) alike. A ring
 * wholly behind is dropped: no outline here is large enough to hold
 * the whole seen side inside it.
 */
export function clipToDisc(
  rings: Polygon,
  view: (lon: number, lat: number) => Point3,
): Vec[][] {
  const loops: Vec[][] = [];
  const runs: Run[] = [];
  for (const ring of rings) {
    const n = ring.length / 2;
    const pts: Point3[] = [];
    for (let i = 0; i < n; i++) {
      pts.push(view(ring[2 * i]!, ring[2 * i + 1]!));
    }
    const seen = (i: number): boolean => pts[i]![2] > 0;
    if (pts.every((p) => p[2] > 0)) {
      loops.push(pts.map((p) => [p[0], p[1]]));
      continue;
    }
    const start = pts.findIndex((_, i) => seen(i) && !seen((i - 1 + n) % n));
    if (start < 0) {
      continue;
    }
    let cur: Vec[] | undefined;
    let enter = 0;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (!seen(i)) {
        continue;
      }
      const prev = (i - 1 + n) % n;
      const next = (i + 1) % n;
      if (!seen(prev)) {
        const c = limbCrossing(pts[i]!, pts[prev]!);
        cur = [c];
        enter = Math.atan2(c[1], c[0]);
      }
      cur!.push([pts[i]![0], pts[i]![1]]);
      if (!seen(next)) {
        const c = limbCrossing(pts[i]!, pts[next]!);
        cur!.push(c);
        runs.push({ pts: cur!, enter, exit: Math.atan2(c[1], c[0]) });
        cur = undefined;
      }
    }
  }
  const ccw = (a: number, b: number) =>
    (((b - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const used = new Set<number>();
  for (let i = 0; i < runs.length; i++) {
    if (used.has(i)) {
      continue;
    }
    const loop: Vec[] = [];
    let j = i;
    for (let guard = 0; guard <= runs.length; guard++) {
      used.add(j);
      const run = runs[j]!;
      loop.push(...run.pts);
      let best = j;
      let gap = Infinity;
      for (const [k, other] of runs.entries()) {
        const d = ccw(run.exit, other.enter);
        if (d < gap && (k === i || !used.has(k))) {
          gap = d;
          best = k;
        }
      }
      limbArc(run.exit, gap, loop);
      if (best === i) {
        break;
      }
      j = best;
    }
    loops.push(loop);
  }
  return loops;
}

// ----- The light ------------------------------------------------------------

/**
 * Where the light comes from, in the component's own frame: its angle
 * in the picture, in degrees counterclockwise from the right, and how
 * far it comes from in front of the planet (90) or behind it (-90).
 */
interface Light {
  readonly angle: number;
  readonly elevation: number;
}

/** A light from up and to the left, mostly in front: a globe at rest. */
const STUDIO: Light = { angle: 135, elevation: 50 };

function lightOf(p: Props, ctx: RenderContext): Light {
  if (p.light === undefined) {
    return { ...STUDIO, elevation: p.elevation ?? STUDIO.elevation };
  }
  const elevation = p.elevation ?? 0;
  if (typeof p.light === "number") {
    return { angle: p.light, elevation };
  }
  const { node, part } = splitPart(p.light);
  const info = ctx.nodeInfo(node);
  const placed = ctx.placement();
  if (info === undefined || placed === undefined) {
    // The first layout, before the planet is placed: any angle will
    // do, since this drawing is measured, never shown.
    return { angle: 0, elevation };
  }
  const box = part === undefined ? info.box : (info.parts[part] ?? info.box);
  const at: Vec =
    part !== undefined && info.anchors[part] !== undefined
      ? info.anchors[part]
      : [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
  const local = apply(invert(placed), at[0], at[1]);
  if (Math.hypot(local[0], local[1]) < 1e-9) {
    return { angle: 0, elevation: 90 };
  }
  return {
    angle: (Math.atan2(local[1], local[0]) * 180) / Math.PI,
    elevation:
      p.elevation === undefined
        ? (orbitElevation(
            ctx,
            p.orbit ?? ctx.riding()?.node,
            apply(placed, 0, 0),
            at,
          ) ?? elevation)
        : elevation,
  };
}

/**
 * How far in front of the planet (above 0) or behind it (below) its light
 * is, in degrees, for a planet riding a squashed Orbit seen from above
 * its plane: the orbit's at0 and at90 anchors give the plane, the light
 * lies in it, and the far side, at90, is the farther from the viewer. So
 * the light is level at the orbit's ends, in front on its far side and
 * behind on its near side. Undefined for an orbit seen edge on, or a
 * light where the planet is.
 */
function orbitElevation(
  ctx: RenderContext,
  orbit: string | undefined,
  planet: Vec,
  light: Vec,
): number | undefined {
  if (orbit === undefined) {
    return undefined;
  }
  const anchors = ctx.nodeInfo(orbit)?.anchors;
  const a0 = anchors?.["at0"];
  const a90 = anchors?.["at90"];
  const a180 = anchors?.["at180"];
  if (a0 === undefined || a90 === undefined || a180 === undefined) {
    return undefined;
  }
  const c: Vec = [(a0[0] + a180[0]) / 2, (a0[1] + a180[1]) / 2];
  const ex: Vec = [a0[0] - c[0], a0[1] - c[1]];
  const ey: Vec = [a90[0] - c[0], a90[1] - c[1]];
  const squash = Math.min(
    1,
    Math.hypot(ey[0], ey[1]) / Math.hypot(ex[0], ex[1]),
  );
  const det = ex[0] * ey[1] - ex[1] * ey[0];
  if (Math.abs(det) < 1e-12) {
    return undefined;
  }
  // The way to the light, in the orbit's own axes: along at0 and at90.
  const d: Vec = [light[0] - planet[0], light[1] - planet[1]];
  const across = (d[0] * ey[1] - d[1] * ey[0]) / det;
  const deep = (ex[0] * d[1] - ex[1] * d[0]) / det;
  const n = Math.hypot(across, deep);
  if (n < 1e-9) {
    return undefined;
  }
  return (
    (Math.asin((-deep * Math.sqrt(1 - squash * squash)) / n) * 180) / Math.PI
  );
}

// ----- The component --------------------------------------------------------

/** The dark of the night side, laid over the surface. */
const NIGHT = "#04070f";

/**
 * The sphere's roundness, out from the point under the light: a faint
 * highlight, then a darkening toward the far limb. Sampled densely and
 * eased, since a gradient's slope breaking at a few stops shows as a
 * crease across a large globe.
 */
const SHADE: readonly (readonly [number, string])[] = Array.from(
  { length: 13 },
  (_, i) => {
    const t = i / 12;
    const light = 0.14 * Math.max(0, 1 - t / 0.3) ** 2;
    const u = Math.min(1, Math.max(0, (t - 0.2) / 0.8));
    const dark = 0.5 * u * u * (3 - 2 * u);
    return [
      t,
      light > dark
        ? `rgba(255,255,255,${light.toFixed(3)})`
        : `rgba(2,6,16,${dark.toFixed(3)})`,
    ] as const;
  },
);

/** The faint edge round the whole sphere. */
const LIMB = "rgba(150,168,200,0.28)";

/** The air along the lit limb. */
const AIR = "#9fd2ff";

const props = z.object({
  /** The sphere's radius. */
  r: z.number().positive().default(0.6),
  kind: z.enum(["earth", "moon", "mars", "plain"]).default("earth"),
  /** A plain sphere's color. */
  color: z.string().optional(),
  /**
   * Where the light comes from: a node, such as a Sun, or degrees in
   * the picture (0 from the right, 90 from above).
   */
  light: z.union([z.string(), z.number()]).optional(),
  /** Degrees the light comes from in front (90) or behind (-90). */
  elevation: z.number().min(-90).max(90).optional(),
  /** 0 to 1: how much light falls; 0 is night all over. */
  lit: z.number().default(1),
  /** 0 to 1: how dark the night side is. */
  night: z.number().default(0.82),
  /** Degrees the planet has turned on its axis, eastward. */
  spin: z.number().default(0),
  /** The longitude and latitude facing the viewer, before any spin. */
  longitude: z.number().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  /**
   * Degrees the axis leans from upright in the picture, counterclockwise:
   * 23.4 leans the north pole to the left, -23.4 to the right.
   */
  tilt: z.number().default(0),
  /**
   * The axis drawn through the poles and past them: true, or its whole
   * length (default 2.8 r) and color.
   */
  axis: z
    .union([
      z.boolean(),
      z.object({
        length: z.number().positive().optional(),
        color: z.string().optional(),
      }),
    ])
    .optional(),
  /** N and S beside the poles, and a dot on each pole facing you. */
  poles: z.boolean().optional(),
  /**
   * The Orbit it is on, when it sits at a point of it rather than riding
   * its path (one ridden is read from the placement): on a squashed
   * orbit, the light comes from in front on its far side and from behind
   * on its near side, as an orbit seen from above its plane is lit.
   */
  orbit: z.string().optional(),
  atmosphere: z.boolean().optional(),
});

type Props = z.infer<typeof props>;

/** A closed polyline path from points on the unit disc, scaled by r. */
function loopsPath(loops: readonly Vec[][], r: number): P.Path {
  const b = new P.PathBuilder();
  for (const loop of loops) {
    if (loop.length < 3) {
      continue;
    }
    loop.forEach(([x, y], i) =>
      i === 0 ? b.moveTo(x * r, y * r) : b.lineTo(x * r, y * r),
    );
    b.close();
  }
  return b.build();
}

/**
 * How far the night's shape reaches past the limb, in radii. It is
 * clipped to the disc, so its softened edge falls outside and the dark
 * limb stays dark to its edge rather than fading into a pale rim.
 */
const NIGHT_REACH = 1.6;

/**
 * The night side in the light's own frame, the light along +x: the
 * dark half, reaching past the limb, then back along the terminator,
 * which bows toward the night when the light comes from in front and
 * toward the day when it comes from behind.
 */
function nightPath(r: number, elevation: number): P.Path {
  const far = r * NIGHT_REACH;
  const b = new P.PathBuilder();
  b.moveTo(0, r);
  b.lineTo(0, far);
  P.arcSegments(b, 0, 0, far, far, Math.PI / 2, (3 * Math.PI) / 2, false);
  b.lineTo(0, -r);
  const bow = -r * Math.sin(elevation * RAD);
  P.arcSegments(b, 0, 0, bow, r, -Math.PI / 2, Math.PI / 2, false);
  return b.close().build();
}

/** The poles as the surface draws them, in the component's frame. */
interface Poles {
  readonly north: Vec;
  readonly south: Vec;
  /** Up the axis, a unit vector: north lies along it. */
  readonly up: Vec;
  /** 1 when the north pole faces you, -1 the south, 0 both on the limb. */
  readonly facing: number;
}

/**
 * Where the poles land: up the axis, leaned by tilt, and foreshortened
 * by the latitude facing you, as viewFrom puts the surface's own poles.
 */
function polesOf(p: Props, latitude: number): Poles {
  const lat = (p.latitude ?? latitude) * RAD;
  const t = p.tilt * RAD;
  const up: Vec = [-Math.sin(t), Math.cos(t)];
  const k = p.r * Math.cos(lat);
  return {
    north: [up[0] * k, up[1] * k],
    south: [-up[0] * k, -up[1] * k],
    up,
    facing: Math.abs(lat) < 1e-9 ? 0 : Math.sign(lat),
  };
}

interface Axis {
  /** Its ends, past the north pole and past the south. */
  readonly north: Vec;
  readonly south: Vec;
  readonly style: {
    readonly stroke: string;
    readonly fill: null;
    readonly width: number;
    readonly cap: "round";
  };
}

function axisOf(p: Props, poles: Poles): Axis | undefined {
  if (p.axis === undefined || p.axis === false) {
    return undefined;
  }
  const o = p.axis === true ? {} : p.axis;
  const half = (o.length ?? 2.8 * p.r) / 2;
  return {
    north: [poles.up[0] * half, poles.up[1] * half],
    south: [-poles.up[0] * half, -poles.up[1] * half],
    style: {
      stroke: o.color ?? "ink",
      fill: null,
      width: Math.min(0.04, Math.max(0.012, 0.035 * p.r)),
      cap: "round",
    },
  };
}

/**
 * A dot on each pole facing you (both, on the limb, when neither does),
 * and N and S past the poles, or past the axis's ends where it is drawn.
 */
function poleMarks(poles: Poles, axis: Axis | undefined, r: number): Element[] {
  const out: Element[] = [];
  const dot = (key: string, at: Vec): Element =>
    path(P.circle(at[0], at[1], Math.max(0.02, 0.05 * r)), {
      key,
      fill: "ink",
      stroke: null,
    });
  if (poles.facing >= 0) {
    out.push(dot("northPole", poles.north));
  }
  if (poles.facing <= 0) {
    out.push(dot("southPole", poles.south));
  }
  const reach =
    Math.max(r, axis === undefined ? 0 : Math.hypot(...axis.north)) + 0.06;
  for (const [key, letter, sign] of [
    ["north", "N", 1],
    ["south", "S", -1],
  ] as const) {
    const u: Vec = [sign * poles.up[0], sign * poles.up[1]];
    out.push(
      text(letter, {
        key: `${key}Label`,
        at: [u[0] * reach, u[1] * reach],
        size: 0.26,
        color: "gray-light",
        // Set past the end along the axis, whichever way it leans.
        align: u[0] > 0.38 ? "left" : u[0] < -0.38 ? "right" : "center",
        valign: u[1] > 0.38 ? "bottom" : u[1] < -0.38 ? "top" : "middle",
      }),
    );
  }
  return out;
}

function drawPlanet(p: Props, ctx: RenderContext): Element[] {
  const surface = SURFACES[p.kind]!;
  const r = p.r;
  const light = lightOf(p, ctx);
  const lit = clamp(p.lit);
  const dark = clamp(p.night);
  const base = p.kind === "plain" ? (p.color ?? surface.base) : surface.base;
  const view = viewFrom(
    (p.longitude ?? surface.longitude) - p.spin,
    p.latitude ?? surface.latitude,
  );
  const disc = P.circle(0, 0, r);
  const poles = polesOf(p, surface.latitude);
  const axis = axisOf(p, poles);
  // The axis and the poles' marks are ink, which follows the page's
  // theme, so they are drawn round the planet's true-color group rather
  // than in it. The axis passes behind the body, so only what is past the
  // limb shows; its end at a pole facing you is drawn over the body.
  const before: Element[] = [];
  const after: Element[] = [];
  if (axis !== undefined) {
    before.push(line(axis.south, axis.north, { key: "axis", ...axis.style }));
  }
  const out: Element[] = [circle(r, { key: "body", fill: base, stroke: null })];
  // The surface, turned by the axis's lean.
  const layers = surface.layers().map((layer) =>
    path(
      loopsPath(
        layer.polygons.flatMap((poly) => clipToDisc(poly, view)),
        r,
      ),
      {
        key: layer.key,
        fill: layer.color,
        stroke: null,
      },
    ),
  );
  if (layers.length > 0) {
    out.push(group({ key: "surface", rotate: p.tilt, clip: disc }, layers));
  }
  // Roundness: brighter toward the point under the light, darker toward
  // the limb, whatever the surface.
  const a = light.angle * RAD;
  const toward = Math.cos(light.elevation * RAD);
  const under: Vec = [r * toward * Math.cos(a), r * toward * Math.sin(a)];
  out.push(
    circle(r, {
      key: "shade",
      fill: radial(under, 2 * r, SHADE),
      stroke: null,
    }),
  );
  // The night side, soft at the terminator as twilight is, kept to the
  // disc so its softness does not spill past the limb.
  const shadows: Element[] = [];
  if (light.elevation < 89.5) {
    shadows.push(
      path(nightPath(r, light.elevation), {
        key: "night",
        rotate: light.angle,
        fill: NIGHT,
        stroke: null,
        opacity: dark,
        blur: 0.16 * r,
      }),
    );
  }
  // As the light fails, night falls on the day side too.
  if (lit < 0.999) {
    shadows.push(
      circle(r, {
        key: "dusk",
        fill: NIGHT,
        stroke: null,
        opacity: dark * (1 - lit),
      }),
    );
  }
  if (shadows.length > 0) {
    out.push(group({ key: "shadow", clip: disc }, shadows));
  }
  // A faint edge all round, so a night side still shows its outline
  // against the dark of the scene rather than vanishing into it.
  out.push(
    circle(r, {
      key: "limb",
      fill: null,
      stroke: LIMB,
      width: Math.min(0.03, 0.03 * r),
    }),
  );
  // Air: a thin bright edge on the day side, fading round to the night.
  if ((p.atmosphere ?? surface.atmosphere) && lit > 0.01) {
    const b = new P.PathBuilder();
    P.arcSegments(b, 0, 0, r, r, a - 1.45, a + 1.45, true);
    out.push(
      path(b.build(), {
        key: "atmosphere",
        stroke: along(["transparent", AIR, AIR, "transparent"]),
        fill: null,
        width: 0.035 * r,
        cap: "butt",
        opacity: 0.9 * lit,
        glow: 0.1 * r,
      }),
    );
  }
  if (axis !== undefined && poles.facing !== 0) {
    const [from, to] =
      poles.facing > 0 ? [poles.north, axis.north] : [poles.south, axis.south];
    after.push(line(from, to, { key: "axisFront", ...axis.style }));
  }
  if (p.poles === true) {
    after.push(...poleMarks(poles, axis, r));
  }
  return [...before, group({ key: "planet", trueColor: true }, out), ...after];
}

export const Planet = component({
  describe:
    'A sphere lit from one side: day and night on Earth, the phases of the moon, a world gone dark. kind: earth (real continents and ice, and air along its lit edge), moon, mars or plain (with color). light names the node the light comes from, such as a Sun, and the lit side faces it from wherever the planet is, so a planet riding an Orbit turns its day side to the sun all the way round; or give degrees in the picture (0 from the right, 90 from above). Without light, it is lit softly from the upper left, a globe at rest. elevation (degrees, -90 to 90) brings the light round in front (a full moon at 90) or behind (a crescent below 0); 0, the default with a light, is half day, half night. lit (0 to 1) is how much light falls: 0 is night all over, for a sun gone dark. night (0 to 1) is how dark the night side is. spin turns it on its axis, eastward: animate it by 360 for a day. longitude and latitude are the point facing you; tilt leans its axis from upright, in degrees counterclockwise (23.4 leans the north pole left, -23.4 right); axis: true draws it through the poles and past them ({"length", "color"} to set them), and poles: true marks N and S. Riding a squashed Orbit (placed along its path), it is lit from in front on the far side and from behind on the near side; orbit names the Orbit for a planet set at a point of one without riding it. r is its radius; its layout box is the sphere. Keyed parts: body, surface (land, ice, maria), night, dusk, atmosphere, axis. Anchors: day and night, the points of its limb toward and away from the light; north and south, its poles.',
  props,
  nodeProps: ["light", "orbit"],
  render: (p: Props, ctx: RenderContext) => drawPlanet(p, ctx),
  anchors: (p: Props, ctx: RenderContext) => {
    const a = lightOf(p, ctx).angle * RAD;
    const poles = polesOf(p, SURFACES[p.kind]!.latitude);
    return {
      day: [p.r * Math.cos(a), p.r * Math.sin(a)],
      night: [-p.r * Math.cos(a), -p.r * Math.sin(a)],
      north: poles.north,
      south: poles.south,
    };
  },
  bounds: (p: Props) => [-p.r, -p.r, p.r, p.r],
});
