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
 * for a country, coarse for a city. Two projections cover what
 * explainers draw: equirectangular, true to scale at the map's middle
 * latitude, for a region, and Mercator, which keeps shapes, for a
 * continent or the world.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { group, path, rect, text } from "./draw.ts";
import type { Element, PathElement } from "./element.ts";
import { LAKES, LAND, RIVERS } from "./earth.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { overlapArea } from "./geometry.ts";
import * as P from "./path.ts";
import type { Rect } from "./plotting.ts";
import { centroid, clipPolyline } from "./plotting.ts";
import { suggest } from "./suggest.ts";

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
  return Math.log(Math.tan(Math.PI / 4 + phi / 2));
}

/** The latitude at a Mercator northing. */
function mercatorLat(y: number): number {
  return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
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
  const kx = scale * Math.cos((lat0 * Math.PI) / 180);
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

/** The world, when no view or center is given. */
const WORLD: readonly [number, number, number, number] = [-180, -58, 180, 84];

const mapProps = z.object({
  /** The region shown, [west, south, east, north] in degrees. */
  view: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  /** The map's middle, [lon, lat], with "scale"; instead of "view". */
  center: lonLat.optional(),
  /** How long a degree of latitude is at the center, in scene units. */
  scale: z.number().positive().optional(),
  width: z.number().positive().default(8),
  height: z.number().positive().optional(),
  projection: z.enum(["equirect", "mercator"]).default("equirect"),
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

/** How the map frames the world: its projection, and its size. */
interface Frame {
  readonly proj: Projector;
  readonly width: number;
  readonly height: number;
  /** The frame in the map's own units. */
  readonly rect: Rect;
  /** Each lon/lat to the map's units, near the center's longitude. */
  at(lon: number, lat: number): Vec;
}

function frameOf(p: MapProps): Frame {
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
 */
export function mapProjection(props: unknown): {
  project(lon: number, lat: number): Vec;
  unproject(x: number, y: number): Vec;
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
  const [lon0, lat0] = frame.proj.center;
  const scale = frame.proj.scale;
  const kx = scale * Math.cos((lat0 * Math.PI) / 180);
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

/** Where a territory's label and anchor go, in the map's units. */
function labelPoint(t: MapProps["territories"][string], frame: Frame): Vec {
  if (t.labelAt !== undefined) {
    return frame.at(t.labelAt[0], t.labelAt[1]);
  }
  const best = outlines(t.points)
    .map((o) => centroid(o.map(([lon, lat]) => frame.at(lon, lat))))
    .reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a));
  return best.at;
}

/** A key for a name: what parts a key path, "." and "/", left out. */
function keyOf(name: string): string {
  return name.replace(/[./]/g, "");
}

export const MapC = component({
  describe:
    'A map: coastlines, lakes and rivers of the world (Natural Earth 1:50m), with territories, lines and places in [lon, lat]. "view": [west, south, east, north] frames a region, fitted to "width" (and "height"); a west greater than its east crosses 180°, centering the Pacific. Or "center": [lon, lat] with "scale", a degree of latitude in scene units. "projection": "equirect" (default) or "mercator". territories (by name) are keyed polygons, {"points": [[lon, lat], …], "color"?, "label"?}, and "colors": {"aedui": "gold"} recolors them by name; "map.aedui" is a part, for focus, pulse and Connectors. lines (by name) are routes and borders, {"points", "color"?, "width"?, "dash"?, "smooth"?, "geodesic"?, "drawn"?}: a point is [lon, lat] or a place\'s name; "geodesic": true takes each leg along a great circle; "drawn" (0 to 1) shows that share from its start, {"$": "s"} drawing it on. A node rides a line: "place": {"along": "map.march", "param": "s"}. places (by name) are anchors, {"alesia": [4.5, 47.54]}, named with Dots at "map.alesia". A set changes these by name: {"lines": {"add": {"raid": {…}}, "drop": ["march"]}}. "rivers": true or a list of names; "grid": 10 draws meridians and parallels; "land", "coast" and "sea" take false or a color. Its box is its frame, and all is clipped to it.',
  props: mapProps,
  render: (p, ctx) => {
    const frame = frameOf(p);
    const r = frame.rect;
    const w = theWorld();
    const out: Element[] = [];
    const sea = paint(p.sea, SEA_COLOR);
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
    const landFill = paint(p.land, LAND_COLOR);
    const coast = paint(p.coast, COAST_COLOR);
    const shown = w.land.filter((poly) => mayShow(poly[0]!, frame));
    if (landFill !== null) {
      const filled = shown.flatMap((poly) =>
        poly.map((line) => clipPolygon(projectLine(line, frame), r)),
      );
      out.push(
        path(rings(filled), { key: "land", fill: landFill, stroke: null }),
      );
    }
    out.push(territories(p, frame, ctx));
    if (p.lakes) {
      const lakes = w.lakes
        .filter((l) => mayShow(l, frame))
        .map((l) => clipPolygon(projectLine(l, frame), r));
      out.push(
        path(rings(lakes), {
          key: "lakes",
          fill: sea ?? SEA_COLOR,
          ...(coast === null
            ? { stroke: null }
            : { color: coast, width: 0.015 }),
        }),
      );
    }
    if (p.rivers !== false) {
      out.push(rivers(p.rivers, frame, ctx));
    }
    if (coast !== null) {
      // The coast is the land's outline, cut where the frame cuts it, so
      // no stroke runs along the frame's edge.
      const lines = shown.flatMap((poly) =>
        poly.flatMap((line) => {
          const pts = projectLine(line, frame);
          return clipPolyline([...pts, pts[0]!], r);
        }),
      );
      out.push(
        path(strokes(lines), { key: "coast", color: coast, width: 0.025 }),
      );
    }
    out.push(territoryEdges(p, frame));
    out.push(...routes(p, frame, ctx));
    out.push(territoryLabels(p, frame, landFill ?? sea ?? "background", ctx));
    placesOutside(p, frame, ctx);
    return out;
  },
  parts: (p) => {
    const frame = frameOf(p);
    const out: Record<string, [number, number, number, number]> = {};
    for (const [name, t] of Object.entries(p.territories)) {
      const pts = outlines(t.points).flatMap((o) =>
        o.map(([lon, lat]) => frame.at(lon, lat)),
      );
      const r = frame.rect;
      out[keyOf(name)] = [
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
    for (const [name, t] of Object.entries(p.territories)) {
      out[keyOf(name)] = labelPoint(t, frame);
    }
    for (const [name, [lon, lat]] of Object.entries(p.places)) {
      out[keyOf(name)] = frame.at(lon, lat);
    }
    return out;
  },
  bounds: (p) => {
    const { rect: r } = frameOf(p);
    return [r.u0, r.v0, r.u1, r.v1];
  },
});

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
function territories(p: MapProps, frame: Frame, ctx: RenderContext): Element {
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
      const filled = outlines(t.points).map((o) =>
        clipPolygon(
          o.map(([lon, lat]) => frame.at(lon, lat)),
          frame.rect,
        ),
      );
      return group({ key: keyOf(name) }, [
        path(rings(filled), {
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
function territoryEdges(p: MapProps, frame: Frame): Element {
  return group(
    { key: "edges" },
    Object.entries(p.territories).map(([name, t]) => {
      const edges = outlines(t.points).flatMap((o) => {
        const pts = o.map(([lon, lat]) => frame.at(lon, lat));
        return clipPolyline([...pts, pts[0]!], frame.rect);
      });
      return group({ key: keyOf(name) }, [
        path(strokes(edges), {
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
  const dots: Box[] = Object.values(p.places).map(([lon, lat]) => {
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
    if (t.label === undefined) {
      continue;
    }
    const own = ctx.measure(text(t.label, style));
    const at =
      t.labelAt !== undefined
        ? labelPoint(t, frame)
        : clearSpot(t, own, labelPoint(t, frame), frame, placed, dots);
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
  t: MapProps["territories"][string],
  own: Box,
  middle: Vec,
  frame: Frame,
  placed: readonly Box[],
  dots: readonly Box[],
): Vec {
  const w = own.x1 - own.x0;
  const h = own.y1 - own.y0;
  const outline = outlines(t.points)
    .map((o) => o.map(([lon, lat]) => frame.at(lon, lat)))
    .reduce((a, b) => (b.length > a.length ? b : a));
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
  for (const [name, l] of Object.entries(p.lines)) {
    const pts = projectRoute(name, l, p, frame);
    const runs = clipPolyline(pts, frame.rect);
    const whole = runs.flatMap((run) =>
      l.smooth ? P.smooth(run) : P.polyline(run),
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
        : path(P.trimPath(whole, f), { key, ...style }),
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
  const places = Object.keys(p.places);
  const lonlats = l.points.map((pt, i): Vec => {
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
  if (!l.geodesic) {
    return lonlats.map(([lon, lat]) => frame.at(lon, lat));
  }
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
  // Moved as a whole, by the turns that bring its middle nearest the
  // map's center, as the world's lines are.
  const lons = course.map(([lon]) => lon);
  const mid = (Math.min(...lons) + Math.max(...lons)) / 2;
  const shift = nearLon(mid, frame.proj.center[0]) - mid;
  return course.map(([lon, lat]) => frame.proj.project(lon + shift, lat));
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
    return [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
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
  const angle = Math.atan2(cross, dot);
  const steps = Math.max(1, Math.ceil((angle * 180) / Math.PI));
  const out: Vec[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const s0 = Math.sin((1 - t) * angle) / Math.sin(angle);
    const s1 = Math.sin(t * angle) / Math.sin(angle);
    const x = s0 * u[0] + s1 * v[0];
    const y = s0 * u[1] + s1 * v[1];
    const z = s0 * u[2] + s1 * v[2];
    out.push([
      (Math.atan2(y, x) * 180) / Math.PI,
      (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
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
  const all = theWorld().rivers;
  const span =
    frame.width /
    frame.proj.project(frame.proj.center[0] + 1, frame.proj.center[1])[0];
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
    if (!mayShow(river.line, frame)) {
      continue;
    }
    const key = keyOf(river.names[0]!);
    const runs = clipPolyline(projectLine(river.line, frame), frame.rect);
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
