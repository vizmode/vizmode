/**
 * How a Map frames the world: its props, its projections, and
 * `mapProjection`, with which a component draws over one. Apart from
 * the Map's drawing (map.ts), so that what only projects carries none
 * of the world's coastlines (earth.ts).
 */

import { z } from "./component.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import type { Rect } from "./plotting.ts";
import type { Point3 } from "./sphere.ts";
import { RAD, unviewFrom, viewFrom } from "./sphere.ts";
import * as libm from "./libm.ts";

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
export function nearLon(lon: number, lon0: number): number {
  return lon - 360 * Math.round((lon - lon0) / 360);
}

// ----- A Map's props ----------------------------------------------------------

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

/** The world, when no view or center is given. */
const WORLD: readonly [number, number, number, number] = [-180, -58, 180, 84];

export const mapProps = z.object({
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

export type MapProps = z.infer<typeof mapProps>;

/** A globe: the sphere's radius, and how it is turned to face you. */
export interface Globe {
  readonly r: number;
  /** Each lon/lat to the unit sphere, z toward you. */
  readonly view: (lon: number, lat: number) => Point3;
}

/** How the map frames the world: its projection, and its size. */
export interface Frame {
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

export function frameOf(p: MapProps): Frame {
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
export function seenAt(lon: number, lat: number, frame: Frame): Vec {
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
