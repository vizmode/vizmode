/**
 * Map: a piece of the world in a frame, drawn from bundled coastlines,
 * with the author's territories, routes and places on it in longitude
 * and latitude.
 *
 * A history or a geography is told on a map whose regions change: the
 * tribes that join a side, the land a treaty moves. So territories are
 * keyed polygons whose colors a set changes, and which a focus or a
 * pulse picks out, and places are anchors that Dots, Arrows and
 * Callouts reach by name, so a place is written once, in degrees, and
 * everything that points at it follows the map wherever it is placed.
 *
 * The coastlines, lakes and rivers are Natural Earth's 1:50m, public
 * domain, simplified to 0.05 degrees (src/earth.ts): detailed enough
 * for a country, coarse for a city. Three projections cover what
 * explainers draw: equirectangular, true to scale at the map's middle
 * latitude, for a region; Mercator, which keeps shapes, for a continent
 * or the world; and the globe, the sphere seen from afar
 * (orthographic), whose center a param turns.
 *
 * A territory may be turned about a pole on the sphere, as a plate
 * moves: each point is rotated before it is projected, so the motion is
 * true in every projection. On a flat map, a territory that comes to
 * cross the map's edge at 180° from its middle is drawn on both sides,
 * and one that comes to hold a pole is closed along the map's top or
 * bottom; on the globe it is cut at the limb like the coasts.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { group, path, rect, text } from "./draw.ts";
import type { Element, PathElement } from "./element.ts";
import { LAKES, LAND, RIVERS } from "./earth.ts";
import { RenderError } from "./flatten.ts";
import { keptPart } from "./memo.ts";
import type { Box, Vec } from "./geometry.ts";
import { overlapArea } from "./geometry.ts";
import * as P from "./path.ts";
import type { Rect } from "./plotting.ts";
import { centroid, clipPolyline } from "./plotting.ts";
import type { Point3 } from "./sphere.ts";
import {
  RAD,
  aroundSmaller,
  clipLineToDisc,
  clipToDisc,
  fromUnit,
  ringArea,
  rotationAbout,
  simplify,
  sphericalMiddle,
  toUnit,
  unviewFrom,
  viewFrom,
} from "./sphere.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

// ----- The bundled world ----------------------------------------------------

/** A line or ring of the world, in degrees, and the box around it. */
export interface Line {
  /** Longitude, latitude, longitude, latitude, … */
  readonly pts: Float64Array;
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}

/** Google's polyline decoding, in hundredths of a degree. */
export function decode(s: string): Line {
  const out: number[] = [];
  let i = 0;
  let x = 0;
  let y = 0;
  const next = () => {
    let shift = 0;
    let n = 0;
    let c: number;
    do {
      c = s.charCodeAt(i++) - 63;
      n |= (c & 0x1f) << shift;
      shift += 5;
    } while (c >= 0x20);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  while (i < s.length) {
    x += next();
    y += next();
    const lon = x / 100;
    const lat = y / 100;
    out.push(lon, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return { pts: Float64Array.from(out), west, east, south, north };
}

interface World {
  /** Each polygon's rings, its outline first. */
  readonly land: readonly (readonly Line[])[];
  readonly lakes: readonly Line[];
  readonly rivers: readonly {
    readonly names: readonly string[];
    readonly rank: number;
    readonly line: Line;
  }[];
}

let world: World | undefined;

/** The bundled world, decoded the first time a map needs it. */
function theWorld(): World {
  world ??= {
    land: LAND.map((p) => p.split(" ").map(decode)),
    lakes: LAKES.map(decode),
    rivers: RIVERS.map(([names, rank, line]) => ({
      names: names.split("|"),
      rank,
      line: decode(line),
    })),
  };
  return world;
}

/** A name as compared: case and accents ignored, so "Rhone" is "Rhône". */
function fold(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

// ----- Projections ----------------------------------------------------------

type Projection = "equirect" | "mercator";

/** Mercator's northing of a latitude, in radians of the equator. */
function mercatorY(lat: number): number {
  const phi = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return libm.log(libm.tan(Math.PI / 4 + phi / 2));
}

/** The latitude at a Mercator northing. */
function mercatorLat(y: number): number {
  return ((2 * libm.atan(libm.exp(y)) - Math.PI / 2) * 180) / Math.PI;
}

/**
 * Longitude and latitude to the map's own units, centered on 0,0: one
 * degree of latitude at the center is `scale` long, and a degree of
 * longitude is shortened by the center's cosine, as on the ground.
 */
interface Projector {
  readonly center: Vec;
  readonly scale: number;
  project(lon: number, lat: number): Vec;
}

function projector(kind: Projection, center: Vec, scale: number): Projector {
  const [lon0, lat0] = center;
  const kx = scale * libm.cos((lat0 * Math.PI) / 180);
  if (kind === "equirect") {
    return {
      center,
      scale,
      project: (lon, lat) => [(lon - lon0) * kx, (lat - lat0) * scale],
    };
  }
  const y0 = mercatorY(lat0);
  const ky = (kx * 180) / Math.PI;
  return {
    center,
    scale,
    project: (lon, lat) => [(lon - lon0) * kx, (mercatorY(lat) - y0) * ky],
  };
}

/**
 * A longitude moved by whole turns to lie within half a turn of the
 * map's center, so a map of the Pacific draws both sides of 180°.
 */
function nearLon(lon: number, lon0: number): number {
  return lon - 360 * Math.round((lon - lon0) / 360);
}

// ----- Clipping -------------------------------------------------------------

/**
 * A polygon clipped to a rectangle, by Sutherland-Hodgman: what of it
 * lies inside, its edges along the rectangle's where it was cut. Its
 * winding is kept, so a hole stays a hole.
 */
function clipPolygon(points: readonly Vec[], r: Rect): Vec[] {
  let out: Vec[] = [...points];
  const edges: [(p: Vec) => boolean, (a: Vec, b: Vec) => Vec][] = [
    [(p) => p[0] >= r.u0, (a, b) => cross(a, b, 0, r.u0)],
    [(p) => p[0] <= r.u1, (a, b) => cross(a, b, 0, r.u1)],
    [(p) => p[1] >= r.v0, (a, b) => cross(a, b, 1, r.v0)],
    [(p) => p[1] <= r.v1, (a, b) => cross(a, b, 1, r.v1)],
  ];
  for (const [inside, at] of edges) {
    const input = out;
    out = [];
    input.forEach((p, i) => {
      const q = input[(i + 1) % input.length]!;
      if (inside(q)) {
        if (!inside(p)) {
          out.push(at(p, q));
        }
        out.push(q);
      } else if (inside(p)) {
        out.push(at(p, q));
      }
    });
    if (out.length === 0) {
      break;
    }
  }
  return out;
}

function cross(a: Vec, b: Vec, axis: 0 | 1, v: number): Vec {
  const t = (v - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// ----- The component --------------------------------------------------------

const lonLat = z.tuple([z.number(), z.number()]);
const ring = z.array(lonLat).min(3);

const territorySchema = z.object({
  /** The outline in [lon, lat], or several outlines for islands. */
  points: z.union([ring, z.array(ring).min(1)]),
  color: z.string().default("gray"),
  /** How strongly the fill shows; the edge is always drawn whole. */
  opacity: z.number().min(0).max(1).default(0.45),
  label: z.string().optional(),
  /** Where the label and the anchor go; else the middle of the outline. */
  labelAt: lonLat.optional(),
  /**
   * The territory turned on the sphere about the axis through a pole, by
   * degrees counterclockwise seen from above the pole, as a plate moves.
   */
  rotate: z
    .object(
      {
        pole: z.tuple([z.number(), z.number()], {
          error: `"pole" is the [lon, lat] the territory turns about, such as [30, 0]`,
        }),
        angle: z.number({
          error: `"angle" is degrees, counterclockwise seen from above the pole, such as 30, or {"$": "t"} to follow a param`,
        }),
      },
      {
        error: `a territory's "rotate" is {"pole": [lon, lat], "angle": degrees}: it turns on the globe about the axis through that pole`,
      },
    )
    .strict()
    .optional(),
});

const lineSchema = z.object({
  /** Its points, each [lon, lat] or the name of one of the map's places. */
  points: z.array(z.union([lonLat, z.string()])).min(2),
  color: z.string().default("yellow"),
  width: z.number().positive().default(0.05),
  dash: z.array(z.number().positive()).optional(),
  smooth: z.boolean().default(false),
  /** Each leg the shortest way over the globe, a great circle. */
  geodesic: z.boolean().default(false),
  /** How much of it is drawn, from its start: 0 to 1 of its length. */
  drawn: z.number().optional(),
});

/** The default paint: a dark land on a darker, bluer sea. */
const LAND_COLOR = "#2b2e2a";
const SEA_COLOR = "#16202a";
const COAST_COLOR = "#6d736c";
const RIVER_COLOR = "#3d6f8f";
const GRID_COLOR = "#2a3946";

/**
 * How near the globe's edge a place fades, in its depth toward you as a
 * share of the radius: 0.1 is the last 6 degrees before the limb, where
 * a place is drawn within half a percent of the edge anyway.
 */
const EDGE_FADE = 0.1;

/** The world, when no view or center is given. */
const WORLD: readonly [number, number, number, number] = [-180, -58, 180, 84];

const mapProps = z.object({
  /** The region shown, [west, south, east, north] in degrees. */
  view: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  /**
   * The map's middle, [lon, lat], with "scale"; instead of "view". On a
   * globe, the point facing you, and "scale" may be left out.
   */
  center: lonLat.optional(),
  /** How long a degree of latitude is at the center, in scene units. */
  scale: z.number().positive().optional(),
  width: z.number().positive().default(8),
  height: z.number().positive().optional(),
  projection: z
    .enum(["equirect", "mercator", "globe"], {
      error: `"projection" is "equirect" (the default), "mercator", or "globe", the sphere seen from afar with "center" facing you`,
    })
    .default("equirect"),
  /** The land's fill, or false for none. */
  land: z.union([z.boolean(), z.string()]).default(true),
  coast: z.union([z.boolean(), z.string()]).default(true),
  sea: z.union([z.boolean(), z.string()]).default(true),
  lakes: z.boolean().default(true),
  /** True for the rivers the map's scale shows, or a list of their names. */
  rivers: z.union([z.boolean(), z.array(z.string())]).default(false),
  /** Lines of longitude and latitude every so many degrees. */
  grid: z.number().positive().optional(),
  territories: z.record(z.string(), territorySchema).default({}),
  /** Territories' colors by name, over their own: what a set changes. */
  colors: z.record(z.string(), z.string()).default({}),
  lines: z.record(z.string(), lineSchema).default({}),
  places: z.record(z.string(), lonLat).default({}),
});

type MapProps = z.infer<typeof mapProps>;

/** A globe: the sphere's radius, and how it is turned to face you. */
interface Globe {
  readonly r: number;
  /** Each lon/lat to the unit sphere, z toward you. */
  readonly view: (lon: number, lat: number) => Point3;
}

/** How the map frames the world: its projection, and its size. */
interface Frame {
  readonly proj: Projector;
  readonly width: number;
  readonly height: number;
  /** The frame in the map's own units. */
  readonly rect: Rect;
  /** Each lon/lat to the map's units, near the center's longitude. */
  at(lon: number, lat: number): Vec;
  /** Set on a globe, whose far side is hidden. */
  readonly globe?: Globe;
}

function frameOf(p: MapProps): Frame {
  if (p.projection === "globe") {
    return globeFrame(p);
  }
  if (p.center !== undefined && p.view !== undefined) {
    throw new RenderError(
      'give "view": [west, south, east, north] or "center" with "scale", not both',
      "center",
    );
  }
  if (p.view !== undefined && p.scale !== undefined) {
    throw new RenderError(
      '"scale" goes with "center"; a "view" is scaled to fit "width" and "height"',
      "scale",
    );
  }
  if (p.center !== undefined && p.scale === undefined) {
    throw new RenderError(
      `"center" needs "scale", how long a degree of latitude is in scene units (a map ${p.width} wide showing 10 degrees across has about ${(p.width / 10).toFixed(1)}), or give "view" instead`,
      "scale",
    );
  }
  let proj: Projector;
  let height: number;
  if (p.center !== undefined) {
    proj = projector(p.projection, p.center, p.scale!);
    height = p.height ?? p.width * 0.62;
  } else {
    const [w, s, e0, n] = p.view ?? WORLD;
    if (!(n > s)) {
      throw new RenderError(
        `"view" is [west, south, east, north]; its north ${n} is not above its south ${s}`,
        "view",
      );
    }
    if (s < -85 || n > 85) {
      if (p.projection === "mercator") {
        throw new RenderError(
          `a Mercator map reaches 85 degrees north and south at most; "view" reaches ${s < -85 ? s : n}`,
          "view",
        );
      }
    }
    // A view whose east is west of its west crosses 180 degrees.
    const e = e0 > w ? e0 : e0 + 360;
    const lat0 =
      p.projection === "mercator"
        ? mercatorLat((mercatorY(s) + mercatorY(n)) / 2)
        : (s + n) / 2;
    const unit = projector(p.projection, [(w + e) / 2, lat0], 1);
    const [x0, y0] = unit.project(w, s);
    const [x1, y1] = unit.project(e, n);
    const scale =
      p.height === undefined
        ? p.width / (x1 - x0)
        : Math.min(p.width / (x1 - x0), p.height / (y1 - y0));
    proj = projector(p.projection, [(w + e) / 2, lat0], scale);
    height = p.height ?? (y1 - y0) * scale;
  }
  const w2 = p.width / 2;
  const h2 = height / 2;
  const lon0 = proj.center[0];
  return {
    proj,
    width: p.width,
    height,
    rect: { u0: -w2, u1: w2, v0: -h2, v1: h2 },
    at: (lon, lat) => proj.project(nearLon(lon, lon0), lat),
  };
}

/**
 * A globe's frame: the sphere turned so "center" faces you, its radius
 * set by "scale" (a degree of latitude's length at the center, as on a
 * flat map), or fitted: the whole globe filling the smaller of "width"
 * and "height", or, for a "view", the globe turned to the region's
 * middle and grown until the region fills the frame.
 */
function globeFrame(p: MapProps): Frame {
  if (p.center !== undefined && p.view !== undefined) {
    throw new RenderError(
      'give a globe "view": [west, south, east, north] or "center": [lon, lat], the point facing you, not both',
      "center",
    );
  }
  if (p.view !== undefined && p.scale !== undefined) {
    throw new RenderError(
      '"scale" goes with "center"; a "view" is scaled to fit "width" and "height"',
      "scale",
    );
  }
  if (p.center !== undefined && Math.abs(p.center[1]) > 90) {
    throw new RenderError(
      `"center" is [lon, lat], the point facing you, and its latitude ${p.center[1]} is past a pole; latitudes run from -90 to 90`,
      "center",
    );
  }
  let center: Vec;
  let r: number;
  let height: number;
  if (p.view !== undefined) {
    const [w, s, e0, n] = p.view;
    if (!(n > s) || s < -90 || n > 90) {
      throw new RenderError(
        `"view" is [west, south, east, north], with south below north, each from -90 to 90; [${p.view.join(", ")}] is not`,
        "view",
      );
    }
    const e = e0 > w ? e0 : e0 + 360;
    center = [nearLon((w + e) / 2, 0), (s + n) / 2];
    const view = viewFrom(center[0], center[1]);
    // The region's edge, seen from its middle, sets the size; a region
    // reaching round past the limb fills the frame with the whole globe.
    let x = 0;
    let y = 0;
    for (let i = 0; i <= 32; i++) {
      const f = i / 32;
      const edge: Vec[] = [
        [w + (e - w) * f, s],
        [w + (e - w) * f, n],
        [w, s + (n - s) * f],
        [e, s + (n - s) * f],
      ];
      for (const [lon, lat] of edge) {
        const q = view(lon, lat);
        x = Math.max(x, q[2] < 0 ? 1 : Math.abs(q[0]));
        y = Math.max(y, q[2] < 0 ? 1 : Math.abs(q[1]));
      }
    }
    x = Math.max(x, 1e-3);
    y = Math.max(y, 1e-3);
    r =
      p.height === undefined
        ? p.width / (2 * x)
        : Math.min(p.width / (2 * x), p.height / (2 * y));
    height = p.height ?? 2 * y * r;
  } else {
    center = p.center ?? [0, 0];
    r =
      p.scale === undefined
        ? Math.min(p.width, p.height ?? p.width) / 2
        : p.scale / RAD;
    height = p.height ?? p.width;
  }
  const view = viewFrom(center[0], center[1]);
  const project = (lon: number, lat: number): Vec => {
    const q = view(lon, lat);
    return [q[0] * r, q[1] * r];
  };
  const w2 = p.width / 2;
  const h2 = height / 2;
  return {
    proj: { center, scale: r * RAD, project },
    width: p.width,
    height,
    rect: { u0: -w2, u1: w2, v0: -h2, v1: h2 },
    at: project,
    globe: { r, view },
  };
}

/**
 * Where a point of the world is pointed at on the map: where the map
 * draws it, or on a globe, for a point on the far side, the edge of the
 * globe in its direction, so what points at it stops at the globe's
 * outline instead of crossing the near side.
 */
function seenAt(lon: number, lat: number, frame: Frame): Vec {
  const g = frame.globe;
  if (g === undefined) {
    return frame.at(lon, lat);
  }
  const [x, y, z] = g.view(lon, lat);
  if (z > 0) {
    return [x * g.r, y * g.r];
  }
  const d = Math.hypot(x, y);
  return d < 1e-9 ? [0, g.r] : [(x / d) * g.r, (y / d) * g.r];
}

/**
 * How a Map with these props sets the world in its frame, for a
 * component that draws over one, placed with {"origin": "map"} so the
 * two share their 0,0, the map's middle:
 *
 * - project(lon, lat): the point in the map's own units, x right and y
 *   up; a longitude more than half a turn from the middle is moved by
 *   whole turns toward it, as the map draws it, so a view across 180°
 *   draws both sides.
 * - unproject(x, y): the longitude, from -180 to 180, and latitude
 *   there.
 *
 * Equirectangular: x is degrees east of the middle times `scale` times
 * the cosine of the middle's latitude, and y degrees north of it times
 * `scale`, where `scale` is how long a degree of latitude is. Mercator:
 * the same x, and y the Mercator northing, ln tan(45° + lat/2), from the
 * middle's, in the same units. A "view" sets the middle and the scale
 * that fit its region to "width" (and "height").
 *
 * Globe: the orthographic view of a sphere of radius r turned so its
 * center faces you; x is r cos(lat) sin(lon - lon0) and y r (cos(lat0)
 * sin(lat) - sin(lat0) cos(lat) cos(lon - lon0)). A point on the far
 * side projects where it would show through the globe, and facing(lon,
 * lat) says whether it is on the near side; unproject reads the near
 * side, a point off the globe taken to its edge.
 */
export function mapProjection(props: unknown): {
  project(lon: number, lat: number): Vec;
  unproject(x: number, y: number): Vec;
  facing(lon: number, lat: number): boolean;
  readonly width: number;
  readonly height: number;
} {
  const parsed = mapProps.safeParse(props ?? {});
  if (!parsed.success) {
    throw new RenderError(
      `mapProjection takes a Map's props, {"view": [west, south, east, north], "width"?} or {"center": [lon, lat], "scale"}: ${parsed.error.issues[0]?.message ?? "they do not parse"}`,
    );
  }
  const frame = frameOf(parsed.data);
  const g = frame.globe;
  if (g !== undefined) {
    const [lon0, lat0] = frame.proj.center;
    const unview = unviewFrom(lon0, lat0);
    return {
      width: frame.width,
      height: frame.height,
      project: (lon, lat) => frame.at(lon, lat),
      unproject: (x, y) => unview(x / g.r, y / g.r),
      facing: (lon, lat) => g.view(lon, lat)[2] > 0,
    };
  }
  const [lon0, lat0] = frame.proj.center;
  const scale = frame.proj.scale;
  const kx = scale * libm.cos((lat0 * Math.PI) / 180);
  const mercator = parsed.data.projection === "mercator";
  const ky = (kx * 180) / Math.PI;
  const y0 = mercatorY(lat0);
  return {
    width: frame.width,
    height: frame.height,
    project: (lon, lat) => frame.at(lon, lat),
    unproject: (x, y) => [
      nearLon(lon0 + x / kx, 0),
      mercator ? mercatorLat(y / ky + y0) : lat0 + y / scale,
    ],
    facing: () => true,
  };
}

/** A world line's points projected, its longitudes kept together. */
function projectLine(line: Line, frame: Frame): Vec[] {
  const lon0 = frame.proj.center[0];
  // Moved as a whole, by the turns that bring its middle nearest the
  // center: a ring cut at 180 degrees stays in one piece.
  const shift =
    nearLon((line.west + line.east) / 2, lon0) - (line.west + line.east) / 2;
  const out: Vec[] = [];
  for (let i = 0; i < line.pts.length; i += 2) {
    out.push(frame.proj.project(line.pts[i]! + shift, line.pts[i + 1]!));
  }
  return out;
}

/**
 * Whether a world line can reach the frame: a cheap test on its box,
 * by its corners projected, with a margin for the curve of a parallel.
 */
function mayShow(line: Line, frame: Frame): boolean {
  const lon0 = frame.proj.center[0];
  const mid = (line.west + line.east) / 2;
  const shift = nearLon(mid, lon0) - mid;
  const corners = [
    frame.proj.project(line.west + shift, line.south),
    frame.proj.project(line.east + shift, line.north),
  ];
  const r = frame.rect;
  const x0 = Math.min(corners[0]![0], corners[1]![0]);
  const x1 = Math.max(corners[0]![0], corners[1]![0]);
  const y0 = Math.min(corners[0]![1], corners[1]![1]);
  const y1 = Math.max(corners[0]![1], corners[1]![1]);
  return x1 >= r.u0 && x0 <= r.u1 && y1 >= r.v0 && y0 <= r.v1;
}

/** A closed shape of several rings, as one path, for a nonzero fill. */
function rings(list: readonly Vec[][]): P.Path {
  return list.filter((r) => r.length >= 3).flatMap((r) => P.polyline(r, true));
}

/** Lines, as one path of their pieces. */
function strokes(list: readonly Vec[][]): P.Path {
  return list.flatMap((l) => P.polyline(l));
}

/** A paint prop: true for the default, false for none, or a color. */
function paint(v: boolean | string, fallback: string): string | null {
  return v === false ? null : v === true ? fallback : v;
}

/**
 * How many degrees across the map shows: the rivers of the world's
 * map are its great ones, and a country's map shows its lesser ones.
 */
function riverRank(degrees: number): number {
  return degrees > 90 ? 2 : degrees > 40 ? 4 : 6;
}

/** A territory's outlines, as lists of [lon, lat]. */
function outlines(points: MapProps["territories"][string]["points"]): Vec[][] {
  const first = points[0]!;
  return typeof first[0] === "number" ? [points as Vec[]] : (points as Vec[][]);
}

type Territory = MapProps["territories"][string];

/** A territory as the map draws it, in the map's units. */
interface Drawn {
  /** Its fill's rings, cut to the frame. */
  readonly fills: Vec[][];
  /** Its edge's runs, cut to the frame, none along the frame or limb. */
  readonly edges: Vec[][];
  /**
   * Its shapes before the frame cuts them: each outline, or each copy of
   * one drawn on both sides of a flat map's edge (each to its side), or
   * what of it the globe's near side shows.
   */
  readonly pieces: Vec[][];
  /** Where its label and anchor go. */
  readonly at: Vec;
  /** Whether any of it shows: on a globe, all of it may lie behind. */
  readonly seen: boolean;
}

/**
 * A territory's point turned with it, when it is rotated: each [lon,
 * lat] turned about the pole on the sphere.
 */
function turnOf(t: Territory, name: string): (pt: Vec) => Vec {
  if (t.rotate === undefined) {
    return (pt) => pt;
  }
  const { pole, angle } = t.rotate;
  if (Math.abs(pole[1]) > 90) {
    throw new RenderError(
      `territory "${name}" turns about the pole [${pole.join(", ")}], whose latitude is past 90; a pole is [lon, lat], latitude from -90 to 90`,
      `territories.${name}.rotate.pole`,
    );
  }
  if (!Number.isFinite(angle)) {
    throw new RenderError(
      `territory "${name}" turns by an angle of ${angle}; give degrees, counterclockwise seen from above the pole`,
      `territories.${name}.rotate.angle`,
    );
  }
  const turn = rotationAbout(pole, angle);
  return ([lon, lat]) => fromUnit(turn(toUnit(lon, lat)));
}

/**
 * An outline's points a degree or less apart, each edge straight in
 * longitude and latitude, the short way round, as a flat map draws it:
 * so the shape keeps its edges when the globe draws it or a rotation
 * carries it.
 */
function densify(ring: readonly Vec[], closed: boolean): Vec[] {
  const out: Vec[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    out.push(a);
    if (!closed && i === n - 1) {
      break;
    }
    const b = ring[(i + 1) % n]!;
    const dl = nearLon(b[0] - a[0], 0);
    const steps = Math.ceil(Math.max(Math.abs(dl), Math.abs(b[1] - a[1])));
    for (let k = 1; k < steps; k++) {
      const f = k / steps;
      out.push([a[0] + dl * f, a[1] + (b[1] - a[1]) * f]);
    }
  }
  return out;
}

/** A territory's outlines in [lon, lat], as drawn: densified and turned. */
function drawnOutlines(t: Territory, name: string, frame: Frame): Vec[][] {
  if (t.rotate === undefined && frame.globe === undefined) {
    return outlines(t.points);
  }
  const turn = turnOf(t, name);
  return outlines(t.points).map((o) => densify(o, true).map(turn));
}

/** A territory as the map draws it, flat or on the globe. */
function drawTerritory(t: Territory, name: string, frame: Frame): Drawn {
  const rings = drawnOutlines(t, name, frame);
  const label =
    t.labelAt === undefined ? undefined : turnOf(t, name)(t.labelAt);
  return frame.globe === undefined
    ? flatTerritory(rings, label, frame)
    : globeTerritory(rings, label, frame, frame.globe);
}

/** Every territory as the map draws it, by name. */
function drawTerritories(p: MapProps, frame: Frame): Record<string, Drawn> {
  return Object.fromEntries(
    Object.entries(p.territories).map(([name, t]) => [
      name,
      drawTerritory(t, name, frame),
    ]),
  );
}

/** The middle of the largest of some shapes, by area. */
function middleOf(pieces: readonly Vec[][]): Vec {
  return pieces
    .map((o) => centroid(o))
    .reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a)).at;
}

/**
 * A territory on a flat map. Its longitudes are carried on from point
 * to point, the short way, so an outline across the map's edge (180°
 * from its middle) stays whole, and is drawn again a turn over on the
 * other side. An outline whose longitudes come round a whole turn holds
 * a pole, and is closed along the map's top or bottom; three turns of it
 * are drawn, so the band reaches across the map wherever it is turned.
 */
function flatTerritory(
  rings: readonly Vec[][],
  label: Vec | undefined,
  frame: Frame,
): Drawn {
  const lon0 = frame.proj.center[0];
  const fills: Vec[][] = [];
  const edges: Vec[][] = [];
  const pieces: Vec[][] = [];
  const kx = frame.proj.project(lon0 + 1, frame.proj.center[1])[0];
  // The world once round, from the map's middle: where a copy's label goes.
  const once: Rect = { u0: -180 * kx, u1: 180 * kx, v0: -1e9, v1: 1e9 };
  for (const ring of rings) {
    // Whole turns taken from each longitude, so it lies a short way on
    // from the one before: the outline's longitudes, unbroken.
    const turns: number[] = [];
    let prev = ring[0]![0];
    for (const [lon] of ring) {
      const k = Math.round((lon - prev) / 360);
      turns.push(k);
      prev = lon - 360 * k;
    }
    const first = ring[0]![0];
    const around = Math.round((first - prev) / 360);
    const lons = ring.map(([lon], i) => lon - 360 * turns[i]!);
    if (around === 0) {
      const lo = Math.min(...lons);
      const hi = Math.max(...lons);
      const mid = (lo + hi) / 2;
      // Moved by whole turns to lie nearest the map's middle.
      const m = Math.round((mid - lon0) / 360);
      const copies = [m];
      if (hi - 360 * m > lon0 + 180) {
        copies.push(m + 1);
      }
      if (lo - 360 * m < lon0 - 180) {
        copies.push(m - 1);
      }
      for (const c of copies) {
        const pts = ring.map(([lon, lat], i): Vec =>
          frame.proj.project(lon - 360 * (turns[i]! + c), lat),
        );
        fills.push(clipPolygon(pts, frame.rect));
        edges.push(...clipPolyline([...pts, pts[0]!], frame.rect));
        pieces.push(copies.length === 1 ? pts : clipPolygon(pts, once));
      }
      continue;
    }
    // It holds the pole on the side where most of it lies, whichever way
    // it is wound: an outline round Antarctica holds the south.
    const north = ring.reduce((s, [, lat]) => s + libm.sin(lat * RAD), 0) > 0;
    const pole = north ? 90 : -90;
    // Once round is `-step` degrees of longitude; the turn before, this
    // one and the next, end to end.
    const step = 360 * around;
    const chain: Vec[] = [];
    for (const j of [-1, 0, 1]) {
      ring.forEach(([, lat], i) => chain.push([lons[i]! - step * j, lat]));
    }
    const lo = Math.min(chain[0]![0], chain.at(-1)![0]);
    const hi = Math.max(chain[0]![0], chain.at(-1)![0]);
    const m = Math.round(((lo + hi) / 2 - lon0) / 360);
    const pts = chain.map(([lon, lat]) =>
      frame.proj.project(lon - 360 * m, lat),
    );
    const closed = [
      ...pts,
      frame.proj.project(chain.at(-1)![0] - 360 * m, pole),
      frame.proj.project(chain[0]![0] - 360 * m, pole),
    ];
    fills.push(clipPolygon(closed, frame.rect));
    edges.push(...clipPolyline(pts, frame.rect));
    pieces.push(clipPolygon(closed, once));
  }
  const kept = pieces.filter((piece) => piece.length >= 3);
  return {
    fills,
    edges,
    pieces: kept,
    at:
      label !== undefined
        ? frame.at(label[0], label[1])
        : kept.length > 0
          ? middleOf(kept)
          : frame.at(...sphericalMiddle(rings[0]!)),
    seen: true,
  };
}

/** Rings on the unit disc in the map's units, cut to the frame. */
function discLoops(loops: readonly Vec[][], frame: Frame, r: number): Vec[][] {
  const fits = fitsFrame(frame, r);
  return loops.map((loop) => {
    const pts = loop.map(([x, y]): Vec => [x * r, y * r]);
    return fits ? pts : clipPolygon(pts, frame.rect);
  });
}

/** Runs on the unit disc in the map's units, cut to the frame. */
function discRuns(runs: readonly Vec[][], frame: Frame, r: number): Vec[][] {
  const fits = fitsFrame(frame, r);
  return runs.flatMap((run) => {
    const pts = run.map(([x, y]): Vec => [x * r, y * r]);
    return fits ? [pts] : clipPolyline(pts, frame.rect);
  });
}

/** Whether the whole globe lies inside the frame. */
function fitsFrame(frame: Frame, r: number): boolean {
  const f = frame.rect;
  return r <= Math.min(f.u1, -f.u0, f.v1, -f.v0) + 1e-9;
}

/** A line of [lon, lat] seen on the globe: its runs on the near side. */
function globeRuns(pts: readonly Vec[], frame: Frame, g: Globe): Vec[][] {
  return discRuns(
    clipLineToDisc(pts.map(([lon, lat]) => g.view(lon, lat))),
    frame,
    g.r,
  );
}

/**
 * A territory on the globe: each outline wound round the land it holds
 * and cut at the limb, closed along it, as the coasts are.
 */
function globeTerritory(
  rings: readonly Vec[][],
  label: Vec | undefined,
  frame: Frame,
  g: Globe,
): Drawn {
  const pieces: Vec[][] = [];
  const edges: Vec[][] = [];
  for (const ring of rings) {
    const flat = aroundSmaller(Float64Array.from(ring.flat()));
    pieces.push(
      ...clipToDisc([flat], g.view)
        .filter((loop) => loop.length >= 3)
        .map((loop) => loop.map(([x, y]): Vec => [x * g.r, y * g.r])),
    );
    edges.push(...globeRuns([...ring, ring[0]!], frame, g));
  }
  const fills = fitsFrame(frame, g.r)
    ? pieces
    : pieces.map((piece) => clipPolygon(piece, frame.rect));
  const seen = fills.some((f) => f.length >= 3);
  return {
    fills,
    edges,
    pieces,
    at:
      label !== undefined
        ? seenAt(label[0], label[1], frame)
        : seen
          ? middleOf(pieces)
          : seenAt(...sphericalMiddle(rings[0]!), frame),
    seen,
  };
}

/** A key for a name: what parts a key path, "." and "/", left out. */
function keyOf(name: string): string {
  return name.replace(/[./]/g, "");
}

export const MapC = component({
  describe:
    'A map: coastlines, lakes and rivers of the world (Natural Earth 1:50m), with territories, lines and places in [lon, lat]. "view": [west, south, east, north] frames a region, fitted to "width" (and "height"); a west greater than its east crosses 180°, centering the Pacific. Or "center": [lon, lat] with "scale", a degree of latitude in scene units. "projection": "equirect" (default), "mercator" or "globe": the sphere seen from afar, "center" facing you ({"$": "lon"} turns it), filling "width" unless "scale" or a "view" zooms in; what lies behind is hidden, and a place or territory behind is anchored on the globe\'s edge, the way it lies; a node placed at it fades out. territories (by name) are keyed polygons, {"points": [[lon, lat], …], "color"?, "label"?, "rotate"?}, and "colors": {"aedui": "gold"} recolors them by name; "map.aedui" is a part, for focus, pulse and Connectors, and an anchor at its middle. "rotate": {"pole": [lon, lat], "angle": {"$": "a"}} turns one on the sphere about that pole, counterclockwise seen from above it, as a plate moves: its anchor and label follow it, and a flat map draws it across 180° on both sides, or closed along its edge round a pole. lines (by name) are routes and borders, {"points", "color"?, "width"?, "dash"?, "smooth"?, "geodesic"?, "drawn"?}: a point is [lon, lat] or a place\'s name; "geodesic": true takes each leg along a great circle; "drawn" (0 to 1) shows that share from its start, {"$": "s"} drawing it on. A node rides a line: "place": {"along": "map.march", "param": "s"}. places (by name) are anchors, {"alesia": [4.5, 47.54]}, named with Dots at "map.alesia". A set changes these by name: {"lines": {"add": {"raid": {…}}, "drop": ["march"]}}. "rivers": true or a list of names; "grid": 10 draws meridians and parallels; "land", "coast" and "sea" take false or a color. Its box is its frame, and all is clipped to it.',
  props: mapProps,
  render: (p, ctx) => {
    // The world is drawn in two parts kept apart from what moves on it,
    // beneath the territories and over them, so a territory or a line a
    // param moves draws again alone (#217). Each part reads only the
    // props it is given, and its marks keep their keys.
    const frame = frameOf(p);
    const out: Element[] = [];
    out.push(...keptPart("under", p, ctx, worldUnder));
    const drawn = drawTerritories(p, frame);
    out.push(territories(p, drawn, ctx));
    out.push(...keptPart("over", p, ctx, worldOver));
    out.push(territoryEdges(p, drawn));
    out.push(...routes(p, frame, ctx));
    const landFill = paint(p.land, LAND_COLOR);
    const sea = paint(p.sea, SEA_COLOR);
    out.push(
      territoryLabels(p, drawn, frame, landFill ?? sea ?? "background", ctx),
    );
    placesOutside(p, frame, ctx);
    return out;
  },
  parts: (p) => {
    const frame = frameOf(p);
    const r = frame.rect;
    const out: Record<string, [number, number, number, number]> = {};
    for (const [name, d] of Object.entries(drawTerritories(p, frame))) {
      // Flat, each shape whole, held to the frame; on a globe, what shows.
      const pts = (frame.globe === undefined ? d.pieces : d.fills).flat();
      out[keyOf(name)] =
        pts.length === 0
          ? [d.at[0], d.at[1], d.at[0], d.at[1]]
          : [
              Math.max(r.u0, Math.min(...pts.map((q) => q[0]))),
              Math.max(r.v0, Math.min(...pts.map((q) => q[1]))),
              Math.min(r.u1, Math.max(...pts.map((q) => q[0]))),
              Math.min(r.v1, Math.max(...pts.map((q) => q[1]))),
            ];
    }
    return out;
  },
  anchors: (p) => {
    const frame = frameOf(p);
    const out: Record<string, Vec> = {};
    for (const [name, d] of Object.entries(drawTerritories(p, frame))) {
      out[keyOf(name)] = d.at;
    }
    for (const [name, [lon, lat]] of Object.entries(p.places)) {
      out[keyOf(name)] = seenAt(lon, lat, frame);
    }
    return out;
  },
  // On a globe, a place or territory behind is anchored on the edge, so
  // what points at it stops at the outline; a node placed there fades
  // as the place passes over the edge, and is hidden while it is behind.
  shown: (p) => {
    const frame = frameOf(p);
    const g = frame.globe;
    const out: Record<string, number> = {};
    if (g === undefined) {
      return out;
    }
    const near = (z: number) => Math.min(1, Math.max(0, z / EDGE_FADE));
    for (const [name, d] of Object.entries(drawTerritories(p, frame))) {
      // Its middle as drawn: what shows of it, or on the edge.
      const s = Math.hypot(d.at[0], d.at[1]) / g.r;
      out[keyOf(name)] = d.seen ? near(Math.sqrt(Math.max(0, 1 - s * s))) : 0;
    }
    for (const [name, [lon, lat]] of Object.entries(p.places)) {
      out[keyOf(name)] = near(g.view(lon, lat)[2]);
    }
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v < 1));
  },
  bounds: (p) => {
    const { rect: r } = frameOf(p);
    return [r.u0, r.v0, r.u1, r.v1];
  },
});

// ----- The world ------------------------------------------------------------

/**
 * The world beneath the territories: the sea, the grid and the land.
 * Drawn from the props alone, so it is kept while they hold.
 */
function worldUnder(p: MapProps): Element[] {
  const frame = frameOf(p);
  const out: Element[] = [];
  const sea = paint(p.sea, SEA_COLOR);
  const landFill = paint(p.land, LAND_COLOR);
  const g = frame.globe;
  if (g !== undefined) {
    const w = globeWorld(g.r);
    const fits = fitsFrame(frame, g.r);
    if (sea !== null) {
      out.push(
        path(
          fits
            ? P.circle(0, 0, g.r)
            : rings([clipPolygon(limbOf(g), frame.rect)]),
          { key: "sea", fill: sea, stroke: null },
        ),
      );
    }
    if (p.grid !== undefined) {
      out.push(globeGraticule(p.grid, frame, g));
    }
    if (landFill !== null) {
      const filled = w.land.flatMap((poly) =>
        discLoops(clipToDisc(poly, g.view), frame, g.r),
      );
      const coast = paint(p.coast, COAST_COLOR);
      out.push(
        path(rings(filled), {
          key: "land",
          fill: landFill,
          ...(strokesLand(p, frame, g)
            ? { color: coast, width: 0.025 }
            : { stroke: null }),
        }),
      );
    }
    return out;
  }
  const r = frame.rect;
  if (sea !== null) {
    out.push(
      rect(frame.width, frame.height, {
        key: "sea",
        fill: sea,
        stroke: null,
      }),
    );
  }
  if (p.grid !== undefined) {
    out.push(graticule(p.grid, frame));
  }
  if (landFill !== null) {
    const filled = landShown(frame).flatMap((poly) =>
      poly.map((line) => clipPolygon(projectLine(line, frame), r)),
    );
    out.push(
      path(rings(filled), { key: "land", fill: landFill, stroke: null }),
    );
  }
  return out;
}

/**
 * The world over the territories: the lakes, the rivers and the coast.
 * Drawn from the props alone, with the warnings rivers give, so it is
 * kept while they hold.
 */
function worldOver(p: MapProps, ctx: RenderContext): Element[] {
  const frame = frameOf(p);
  const out: Element[] = [];
  const sea = paint(p.sea, SEA_COLOR);
  const coast = paint(p.coast, COAST_COLOR);
  const g = frame.globe;
  if (p.lakes) {
    const lakes =
      g === undefined
        ? theWorld()
            .lakes.filter((l) => mayShow(l, frame))
            .map((l) => clipPolygon(projectLine(l, frame), frame.rect))
        : globeWorld(g.r).lakes.flatMap((l) =>
            discLoops(clipToDisc([l], g.view), frame, g.r),
          );
    out.push(
      path(rings(lakes), {
        key: "lakes",
        fill: sea ?? SEA_COLOR,
        ...(coast === null ? { stroke: null } : { color: coast, width: 0.015 }),
      }),
    );
  }
  if (p.rivers !== false) {
    out.push(rivers(p.rivers, frame, ctx));
  }
  if (coast === null) {
    return out;
  }
  if (g === undefined) {
    // The coast is the land's outline, cut where the frame cuts it, so
    // no stroke runs along the frame's edge.
    const lines = landShown(frame).flatMap((poly) =>
      poly.flatMap((line) => {
        const pts = projectLine(line, frame);
        return clipPolyline([...pts, pts[0]!], frame.rect);
      }),
    );
    out.push(
      path(strokes(lines), { key: "coast", color: coast, width: 0.025 }),
    );
    return out;
  }
  // The globe's own edge, and the land's outline cut at the limb where
  // the land's fill does not draw it.
  const lines = strokesLand(p, frame, g)
    ? []
    : globeWorld(g.r).land.flatMap((poly) =>
        poly.flatMap((ring) => globeLine(ring, true, frame, g)),
      );
  const limb = limbOf(g);
  out.push(
    path(
      fitsFrame(frame, g.r)
        ? [...strokes(lines), ...P.circle(0, 0, g.r)]
        : strokes([...lines, ...clipPolyline([...limb, limb[0]!], frame.rect)]),
      { key: "coast", color: coast, width: 0.025 },
    ),
  );
  return out;
}

/** The land a flat map's frame may show. */
function landShown(frame: Frame): World["land"] {
  return theWorld().land.filter((poly) => mayShow(poly[0]!, frame));
}

/**
 * Whether a globe strokes its land's outline with the fill: a whole
 * globe in its frame does, since a coast cut at the limb is closed
 * along the limb, which the coast draws anyway: half the numbers, for a
 * globe drawn every frame.
 */
function strokesLand(p: MapProps, frame: Frame, g: Globe): boolean {
  return (
    fitsFrame(frame, g.r) &&
    paint(p.land, LAND_COLOR) !== null &&
    paint(p.coast, COAST_COLOR) !== null
  );
}

/** A globe's outline, 180 points round. */
function limbOf(g: Globe): Vec[] {
  const limb: Vec[] = [];
  for (let i = 0; i < 180; i++) {
    const a = (2 * Math.PI * i) / 180;
    limb.push([g.r * libm.cos(a), g.r * libm.sin(a)]);
  }
  return limb;
}

// ----- The globe ------------------------------------------------------------

/** The world for a globe: its rings wound for clipping, and simplified. */
interface GlobeWorld {
  /** Each polygon's rings, its outline counterclockwise, holes clockwise. */
  readonly land: readonly (readonly Float64Array[])[];
  readonly lakes: readonly Float64Array[];
  readonly rivers: World["rivers"];
}

const globeWorlds = new Map<number, GlobeWorld>();

/**
 * The coasts' detail on a globe, in degrees times its radius in scene
 * units: a globe 7 units across is drawn to 0.2 degrees, a quarter of
 * its frame's pixel at full screen. A globe is drawn again every frame
 * it turns, so it is drawn from as few points as look the same.
 */
const GLOBE_DETAIL = 1.4;

/**
 * The world simplified for a globe of radius r, in steps of detail, so a
 * globe that turns is drawn from the same outlines every frame.
 */
function globeWorld(r: number): GlobeWorld {
  const want = GLOBE_DETAIL / r;
  const tolerance = [0.8, 0.4, 0.2].find((t) => t <= want + 1e-9) ?? 0.1;
  const kept = globeWorlds.get(tolerance);
  if (kept !== undefined) {
    return kept;
  }
  const w = theWorld();
  // Land and lakes smaller than a few times the detail kept are dropped.
  const least = libm.pow(3 * tolerance, 2);
  const thin = (pts: Float64Array): Float64Array | undefined => {
    const out = simplify(pts, tolerance);
    return out.length >= 8 && ringArea(out) >= least ? out : undefined;
  };
  const land: Float64Array[][] = [];
  for (const poly of w.land) {
    const outline = thin(poly[0]!.pts);
    if (outline === undefined) {
      continue;
    }
    const holes = poly
      .slice(1)
      .map((l) => thin(l.pts))
      .filter((h) => h !== undefined)
      .map((h) => reversed(aroundSmaller(h)));
    land.push([aroundSmaller(outline), ...holes]);
  }
  const world: GlobeWorld = {
    land,
    lakes: w.lakes
      .map((l) => thin(l.pts))
      .filter((l) => l !== undefined)
      .map(aroundSmaller),
    rivers: w.rivers.map((river) => ({
      ...river,
      line: { ...river.line, pts: simplify(river.line.pts, tolerance) },
    })),
  };
  globeWorlds.set(tolerance, world);
  return world;
}

/** A ring of [lon, lat] pairs run the other way. */
function reversed(ring: Float64Array): Float64Array {
  const n = ring.length / 2;
  const out = new Float64Array(ring.length);
  for (let i = 0; i < n; i++) {
    out[2 * i] = ring[2 * (n - 1 - i)]!;
    out[2 * i + 1] = ring[2 * (n - 1 - i) + 1]!;
  }
  return out;
}

/** A world line of [lon, lat] pairs seen on the globe, cut at the limb. */
function globeLine(
  pts: Float64Array,
  closed: boolean,
  frame: Frame,
  g: Globe,
): Vec[][] {
  const seen: Point3[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    seen.push(g.view(pts[i]!, pts[i + 1]!));
  }
  if (closed && seen.length > 0) {
    seen.push(seen[0]!);
  }
  return discRuns(clipLineToDisc(seen), frame, g.r);
}

/**
 * Meridians and parallels every `step` degrees on the globe, traced two
 * degrees apart and cut at the limb; the meridians meet at the poles.
 */
function globeGraticule(step: number, frame: Frame, g: Globe): PathElement {
  const lines: Vec[][] = [];
  const trace = (pts: Vec[]) => lines.push(...globeRuns(pts, frame, g));
  for (let lon = -180, i = 0; lon < 180 && i < 400; lon += step, i++) {
    trace(Array.from({ length: 91 }, (_, k): Vec => [lon, 2 * k - 90]));
  }
  for (
    let lat = Math.ceil(-90 / step + 1e-9) * step, i = 0;
    lat < 90 && i < 400;
    lat += step, i++
  ) {
    trace(Array.from({ length: 181 }, (_, k): Vec => [2 * k - 180, lat]));
  }
  return path(strokes(lines), { key: "grid", color: GRID_COLOR, width: 0.012 });
}

/** Lines of longitude and latitude, every `step` degrees, in the frame. */
function graticule(step: number, frame: Frame): PathElement {
  const r = frame.rect;
  const lines: Vec[][] = [];
  // The frame's corners in degrees bound the lines worth drawing: both
  // projections draw meridians and parallels straight.
  const lon0 = frame.proj.center[0];
  const kx = frame.proj.project(lon0 + 1, frame.proj.center[1])[0];
  const west = lon0 + r.u0 / kx;
  const east = lon0 + r.u1 / kx;
  for (
    let lon = Math.ceil(west / step) * step, i = 0;
    lon <= east && i < 400;
    lon += step, i++
  ) {
    lines.push([frame.proj.project(lon, -85), frame.proj.project(lon, 85)]);
  }
  for (
    let lat = Math.ceil(-85 / step) * step, i = 0;
    lat <= 85 && i < 400;
    lat += step, i++
  ) {
    lines.push([frame.proj.project(west, lat), frame.proj.project(east, lat)]);
  }
  return path(strokes(lines.flatMap((l) => clipPolyline(l, r))), {
    key: "grid",
    color: GRID_COLOR,
    width: 0.012,
  });
}

/**
 * The keys a map draws its own pieces under. A territory, line or
 * place named the same would make "map.coast" name two things.
 */
const RESERVED = [
  "sea",
  "grid",
  "land",
  "lakes",
  "rivers",
  "coast",
  "territories",
  "edges",
  "labels",
  "lines",
  "fill",
  "edge",
  "label",
];

/**
 * Each territory's fill, under the coast, in a group keyed by its name,
 * as its edge and label are in theirs: "map.aedui" names all three.
 */
function territories(
  p: MapProps,
  drawn: Readonly<Record<string, Drawn>>,
  ctx: RenderContext,
): Element {
  const names = Object.keys(p.territories);
  for (const [prop, list] of [
    ["territories", names],
    ["lines", Object.keys(p.lines)],
    ["places", Object.keys(p.places)],
  ] as const) {
    const clash = list.find((n) => RESERVED.includes(keyOf(n)));
    if (clash !== undefined) {
      throw new RenderError(
        `"${clash}" names a piece the map draws itself; call it something else, such as "${clash}2"`,
        prop,
      );
    }
  }
  const shared = Object.keys(p.lines).find((n) =>
    names.some((t) => keyOf(t) === keyOf(n)),
  );
  if (shared !== undefined) {
    ctx.warn(
      `a line and a territory are both named "${shared}", so "${ctx.node}.${keyOf(shared)}" names both, and a node riding the line may follow the territory's edge; call the line something else, such as "${shared}Route"`,
      "lines",
    );
  }
  for (const name of Object.keys(p.colors)) {
    if (!names.includes(name)) {
      ctx.warn(
        `"colors" names "${name}", which is not a territory${suggest(name, names)}; the territories are ${names.length === 0 ? "none" : names.map((n) => `"${n}"`).join(", ")}`,
        "colors",
      );
    }
  }
  return group(
    { key: "territories" },
    Object.entries(p.territories).map(([name, t]) => {
      return group({ key: keyOf(name) }, [
        path(rings(drawn[name]!.fills), {
          key: "fill",
          fill: p.colors[name] ?? t.color,
          stroke: null,
          opacity: t.opacity,
        }),
      ]);
    }),
  );
}

/** Each territory's edge, over the coast, in its color. */
function territoryEdges(
  p: MapProps,
  drawn: Readonly<Record<string, Drawn>>,
): Element {
  return group(
    { key: "edges" },
    Object.entries(p.territories).map(([name, t]) => {
      return group({ key: keyOf(name) }, [
        path(strokes(drawn[name]!.edges), {
          key: "edge",
          color: p.colors[name] ?? t.color,
          width: 0.025,
        }),
      ]);
    }),
  );
}

/**
 * Territories' names, at their middles, over everything else, haloed in
 * the land's color so rivers and edges beneath do not cross the words.
 */
function territoryLabels(
  p: MapProps,
  drawn: Readonly<Record<string, Drawn>>,
  frame: Frame,
  halo: string,
  ctx: RenderContext,
): Element {
  const style = {
    size: 0.26,
    font: "serif",
    italic: true,
    color: "ink",
    align: "center",
    valign: "middle",
    halo,
  } as const;
  // The places' dots, which Dots draws over the map: a name left on
  // one would hide the town it marks.
  const seen = Object.values(p.places).filter(
    ([lon, lat]) =>
      frame.globe === undefined || frame.globe.view(lon, lat)[2] > 0,
  );
  const dots: Box[] = seen.map(([lon, lat]) => {
    const [x, y] = frame.at(lon, lat);
    return {
      x0: x - DOT_ROOM,
      y0: y - DOT_ROOM,
      x1: x + DOT_ROOM,
      y1: y + DOT_ROOM,
    };
  });
  const placed: Box[] = [];
  const out: Element[] = [];
  for (const [name, t] of Object.entries(p.territories)) {
    const d = drawn[name]!;
    // A territory wholly behind the globe has its name hidden with it.
    if (t.label === undefined || !d.seen) {
      continue;
    }
    const own = ctx.measure(text(t.label, style));
    const at =
      t.labelAt !== undefined || d.pieces.length === 0
        ? d.at
        : clearSpot(d, own, frame, placed, dots);
    placed.push(shifted(own, at));
    out.push(
      group({ key: keyOf(name) }, [
        text(t.label, { key: "label", at, ...style }),
      ]),
    );
  }
  return group({ key: "labels" }, out);
}

/** How far around a place's point its dot, and room beside it, reach. */
const DOT_ROOM = 0.14;
/** The clearance one territory's name keeps from another's. */
const LABEL_CLEAR = 0.05;

function shifted(b: Box, [x, y]: Vec): Box {
  return { x0: b.x0 + x, y0: b.y0 + y, x1: b.x1 + x, y1: b.y1 + y };
}

/**
 * Where a territory's name goes: its middle if that is clear, else the
 * nearest spot round about that keeps off the names placed before it
 * and off the places' dots, inside the frame and, where it can, inside
 * the territory. Two tribes side by side are a common sight on a map
 * of a history, and their names would otherwise run together.
 */
function clearSpot(
  d: Drawn,
  own: Box,
  frame: Frame,
  placed: readonly Box[],
  dots: readonly Box[],
): Vec {
  const middle = d.at;
  const w = own.x1 - own.x0;
  const h = own.y1 - own.y0;
  const outline = d.pieces.reduce((a, b) => (b.length > a.length ? b : a));
  const r = frame.rect;
  let best: { at: Vec; cost: number } | undefined;
  for (const dy of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
    for (const dx of [0, 0.25, -0.25, 0.5, -0.5]) {
      const at: Vec = [middle[0] + dx * w, middle[1] + dy * h];
      const box = shifted(own, at);
      const clash = [...placed.map((b) => grown(b, LABEL_CLEAR)), ...dots]
        .map((b) => overlapArea(b, box))
        .reduce((s, a) => s + a, 0);
      const outside =
        box.x0 < r.u0 || box.x1 > r.u1 || box.y0 < r.v0 || box.y1 > r.v1;
      const cost =
        (clash > 0 ? 1000 + clash / (w * h) : 0) +
        (outside ? 500 : 0) +
        (insidePolygon(at, outline) ? 0 : 50) +
        Math.hypot(dx * w, dy * h);
      if (best === undefined || cost < best.cost) {
        best = { at, cost };
      }
    }
  }
  return best!.at;
}

function grown(b: Box, d: number): Box {
  return { x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d };
}

/** Whether a point lies inside a polygon, by the even-odd rule. */
function insidePolygon([x, y]: Vec, poly: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * The key of the group that holds, unseen, the whole course of each
 * line drawn only partway. A node riding the line ("map.leg1") follows
 * the longest path that name draws, which is the whole course, so it
 * keeps to the same way while the line draws on beneath it; and labels
 * keep clear of the whole course, so none jumps aside as the line
 * reaches it.
 */
const COURSES = "~courses";

/**
 * The author's lines: routes, borders, rivers of their own. A line
 * given "drawn" shows that share of its length, from its start, and its
 * whole course is kept beside it, unseen, for what rides it.
 */
function routes(p: MapProps, frame: Frame, ctx: RenderContext): Element[] {
  const shown: Element[] = [];
  const courses: Element[] = [];
  const g = frame.globe;
  for (const [name, l] of Object.entries(p.lines)) {
    const draw = (runs: Vec[][]): P.Path =>
      runs.flatMap((run) => (l.smooth ? P.smooth(run) : P.polyline(run)));
    // On a globe, a line is cut where it passes behind, and drawn on by
    // its length over the sphere, behind or not.
    const course = g === undefined ? undefined : routeCourse(name, l, p);
    const whole = draw(
      course === undefined
        ? clipPolyline(projectRoute(name, l, p, frame), frame.rect)
        : globeRuns(course, frame, g!),
    );
    const key = keyOf(name);
    const style = {
      color: l.color,
      width: l.width,
      ...(l.dash === undefined ? {} : { dash: l.dash }),
    };
    if (l.drawn === undefined) {
      shown.push(path(whole, { key, ...style }));
      continue;
    }
    if (!Number.isFinite(l.drawn) || l.drawn < -1e-9 || l.drawn > 1 + 1e-9) {
      ctx.warn(
        `line "${name}" is "drawn" ${l.drawn}, but "drawn" is the share of its length that shows, from 0 (none) to 1 (all of it)`,
        "lines",
      );
    }
    const f = Number.isFinite(l.drawn) ? Math.max(0, Math.min(1, l.drawn)) : 1;
    // Undrawn, it keeps its mark, unseen, so it stays one mark as it
    // draws on.
    shown.push(
      f <= 0
        ? path(whole, { key, ...style, opacity: 0 })
        : path(
            course === undefined
              ? P.trimPath(whole, f)
              : draw(globeRuns(trimCourse(course, f), frame, g!)),
            { key, ...style },
          ),
    );
    courses.push({
      ...path(whole, { key, ...style, opacity: 0 }),
      keepClear: true,
    });
  }
  const out: Element[] = [group({ key: "lines" }, shown)];
  if (courses.length > 0) {
    out.push(group({ key: COURSES }, courses));
  }
  return out;
}

/**
 * A line's points in the map's units: through its points as given,
 * straight on the map, or with "geodesic" along the great circle
 * between each two, the shortest way over the globe, which a flat map
 * draws bowed toward the nearer pole. A point may name a place.
 */
function projectRoute(
  name: string,
  l: MapProps["lines"][string],
  p: MapProps,
  frame: Frame,
): Vec[] {
  const lonlats = routePoints(name, l, p);
  if (!l.geodesic) {
    return lonlats.map(([lon, lat]) => frame.at(lon, lat));
  }
  const course = geodesicCourse(name, lonlats);
  // Moved as a whole, by the turns that bring its middle nearest the
  // map's center, as the world's lines are.
  const lons = course.map(([lon]) => lon);
  const mid = (Math.min(...lons) + Math.max(...lons)) / 2;
  const shift = nearLon(mid, frame.proj.center[0]) - mid;
  return course.map(([lon, lat]) => frame.proj.project(lon + shift, lat));
}

/**
 * A line's course on the globe, in [lon, lat] a degree or less apart:
 * along great circles when geodesic, else straight in longitude and
 * latitude, as a flat map draws it.
 */
function routeCourse(
  name: string,
  l: MapProps["lines"][string],
  p: MapProps,
): Vec[] {
  const lonlats = routePoints(name, l, p);
  return l.geodesic ? geodesicCourse(name, lonlats) : densify(lonlats, false);
}

/** The first share of a course, by its length over the sphere. */
function trimCourse(course: readonly Vec[], f: number): Vec[] {
  const pts = course.map(([lon, lat]) => toUnit(lon, lat));
  const legs = pts.slice(1).map((q, i) => {
    const a = pts[i]!;
    const dot = a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
    return libm.acos(Math.max(-1, Math.min(1, dot)));
  });
  let left = f * legs.reduce((s, x) => s + x, 0);
  const out: Vec[] = [course[0]!];
  for (const [i, leg] of legs.entries()) {
    if (left >= leg) {
      out.push(course[i + 1]!);
      left -= leg;
      continue;
    }
    const t = leg > 0 ? left / leg : 0;
    const a = pts[i]!;
    const b = pts[i + 1]!;
    out.push(
      fromUnit([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ]),
    );
    break;
  }
  return out;
}

/** A line's points in [lon, lat], each place named by its own. */
function routePoints(
  name: string,
  l: MapProps["lines"][string],
  p: MapProps,
): Vec[] {
  const places = Object.keys(p.places);
  return l.points.map((pt, i): Vec => {
    if (typeof pt !== "string") {
      return pt;
    }
    const at = p.places[pt];
    if (at === undefined) {
      throw new RenderError(
        `"${pt}" is not one of the map's places${suggest(pt, places)}; ${places.length === 0 ? "it has none" : `they are ${places.map((n) => `"${n}"`).join(", ")}`}; add it to "places", or give [lon, lat]`,
        `lines.${name}.points[${i}]`,
      );
    }
    return at;
  });
}

/** Great circles through a line's points, its longitudes unbroken. */
function geodesicCourse(name: string, lonlats: readonly Vec[]): Vec[] {
  const course: Vec[] = [lonlats[0]!];
  for (let i = 1; i < lonlats.length; i++) {
    const leg = greatCircle(lonlats[i - 1]!, lonlats[i]!);
    if (leg === null) {
      throw new RenderError(
        `its points ${i} and ${i + 1} lie opposite each other on the globe, so no one great circle is the shortest way between them; add a point between them for it to pass through`,
        `lines.${name}.points`,
      );
    }
    // Longitudes carried on past 180 degrees, so the line stays whole.
    for (const [lon, lat] of leg.slice(1)) {
      const prev = course.at(-1)![0];
      course.push([prev + nearLon(lon - prev, 0), lat]);
    }
  }
  return course;
}

/**
 * Points along the great circle from one [lon, lat] to another, a
 * degree or less apart, both ends included; null when the two lie
 * opposite each other, where every great circle through them is as
 * short as the next.
 */
function greatCircle(a: Vec, b: Vec): Vec[] | null {
  const unit = ([lon, lat]: Vec): [number, number, number] => {
    const l = (lon * Math.PI) / 180;
    const f = (lat * Math.PI) / 180;
    return [libm.cos(f) * libm.cos(l), libm.cos(f) * libm.sin(l), libm.sin(f)];
  };
  const u = unit(a);
  const v = unit(b);
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = Math.hypot(
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  );
  if (cross < 1e-9) {
    return dot > 0 ? [a, b] : null;
  }
  const angle = libm.atan2(cross, dot);
  const steps = Math.max(1, Math.ceil((angle * 180) / Math.PI));
  const out: Vec[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const s0 = libm.sin((1 - t) * angle) / libm.sin(angle);
    const s1 = libm.sin(t * angle) / libm.sin(angle);
    const x = s0 * u[0] + s1 * v[0];
    const y = s0 * u[1] + s1 * v[1];
    const z = s0 * u[2] + s1 * v[2];
    out.push([
      (libm.atan2(y, x) * 180) / Math.PI,
      (libm.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
    ]);
  }
  // The ends exactly as given, not as the sphere gives them back.
  out[0] = a;
  out[steps] = b;
  return out;
}

/** Rivers in view, keyed by name: the scale's, or those named. */
function rivers(
  which: true | readonly string[],
  frame: Frame,
  ctx: RenderContext,
): Element {
  const g = frame.globe;
  const all = g === undefined ? theWorld().rivers : globeWorld(g.r).rivers;
  const span =
    g === undefined
      ? frame.width /
        frame.proj.project(frame.proj.center[0] + 1, frame.proj.center[1])[0]
      : Math.min(180, frame.width / frame.proj.scale);
  let chosen: typeof all;
  if (which === true) {
    const rank = riverRank(span);
    chosen = all.filter((river) => river.rank <= rank);
  } else {
    const wanted = which.map(fold);
    chosen = all.filter((river) =>
      river.names.some((n) => wanted.includes(fold(n))),
    );
    const found = new Set(chosen.flatMap((river) => river.names.map(fold)));
    const missing = which.filter((n) => !found.has(fold(n)));
    if (missing.length > 0) {
      const inView = [
        ...new Set(
          all
            .filter((river) => mayShow(river.line, frame))
            .map((river) => river.names[0]!),
        ),
      ];
      ctx.warn(
        `no river ${missing.map((n) => `"${n}"${suggest(n, inView)}`).join(", ")} in the bundled rivers, which have the larger ones only${inView.length > 0 ? `; in view: ${inView.slice(0, 12).join(", ")}` : ""}; draw a smaller one as a line of "lines"`,
        "rivers",
      );
    }
  }
  const byName = new Map<string, Vec[][]>();
  for (const river of chosen) {
    if (g === undefined && !mayShow(river.line, frame)) {
      continue;
    }
    const key = keyOf(river.names[0]!);
    const runs =
      g === undefined
        ? clipPolyline(projectLine(river.line, frame), frame.rect)
        : globeLine(river.line.pts, false, frame, g);
    byName.set(key, [...(byName.get(key) ?? []), ...runs]);
  }
  return group(
    { key: "rivers" },
    [...byName].map(([key, runs]) =>
      path(strokes(runs), { key, color: RIVER_COLOR, width: 0.025 }),
    ),
  );
}

/** Warns of places outside the frame, whose anchors lie off the map. */
function placesOutside(p: MapProps, frame: Frame, ctx: RenderContext): void {
  const r = frame.rect;
  const outside = Object.entries(p.places)
    .filter(([, [lon, lat]]) => {
      // On a globe, a place behind is hidden, not off the map: a globe
      // that turns takes places round behind it.
      if (frame.globe !== undefined && frame.globe.view(lon, lat)[2] <= 0) {
        return false;
      }
      const [x, y] = frame.at(lon, lat);
      return x < r.u0 || x > r.u1 || y < r.v0 || y > r.v1;
    })
    .map(([name]) => `"${name}"`);
  if (outside.length > 0) {
    ctx.warn(
      `${outside.length === 1 ? "place" : "places"} ${outside.slice(0, 5).join(", ")}${outside.length > 5 ? ` and ${outside.length - 5} more` : ""} ${outside.length === 1 ? "lies" : "lie"} outside the map's view, so what points at ${outside.length === 1 ? "it" : "them"} points off the map; widen "view", or check the order: [lon, lat], east positive`,
      "places",
    );
  }
}
