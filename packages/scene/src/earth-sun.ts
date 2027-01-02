/**
 * Earth and the Sun: where Earth is on its orbit on a day, how its axis
 * leans toward the Sun, and what that does to the light at a place, with
 * the flat globe and Sun that a drawing of them is made from. Seasons
 * draws with it, and anything else of Earth in space can.
 *
 * The Sun's place is the US Naval Observatory's low-precision formula
 * ("Computing Approximate Solar Coordinates"), good to about a sixtieth
 * of a degree for two centuries either side of 2000. Days are counted
 * from noon, Greenwich, on 31 December 2025, so day 1 is 1 January 2026;
 * a year more or less moves a date by less than a day.
 *
 * Directions are worked out in the orbit's own frame: x and y in its
 * plane, z up from it, north. The axis points to (sin 23.4, 0, cos 23.4)
 * in it on every day, and the Sun is at the middle.
 */

import type { Element } from "./draw.ts";
import { circle, group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { earth } from "./earth-ground.ts";
import type { Layer } from "./surface.ts";
import { RAD, clipLineToDisc, clipToDisc, viewFrom } from "./sphere.ts";

const TAU = 2 * Math.PI;
const sin = (deg: number): number => libm.sin(deg * RAD);
const cos = (deg: number): number => libm.cos(deg * RAD);
const arcsin = (v: number): number =>
  libm.asin(Math.min(1, Math.max(-1, v))) / RAD;
const arccos = (v: number): number =>
  libm.acos(Math.min(1, Math.max(-1, v))) / RAD;

// ----- The almanac --------------------------------------------------------------------------------

/** How far Earth's axis leans from upright on its orbit, in degrees. */
export const LEAN = 23.44;
/** Kilometers in an astronomical unit, in millions. */
export const AU = 149.598;
/** Sunlight above the air at one AU, in watts on a square meter facing it. */
export const SUNLIGHT = 1361;
/** Where the Sun's middle is at sunrise: its top shows, lifted by the air. */
export const SUNRISE = -0.833;

/** Days from noon, Greenwich, on 1 January 2000 to day 0. */
const EPOCH = 9496;

export interface Almanac {
  /** How far the Sun has gone around the sky since the March equinox, in degrees. */
  readonly longitude: number;
  /** The latitude that the Sun is overhead at. */
  readonly declination: number;
  /** How far the Sun is, in AU. */
  readonly distance: number;
}

/** Where the Sun is at noon, Greenwich, on a day of the year. */
export function almanac(day: number, lean = LEAN): Almanac {
  const d = EPOCH + day;
  const g = 357.529 + 0.98560028 * d;
  const longitude =
    280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g);
  return {
    longitude: longitude - 360 * Math.floor(longitude / 360),
    declination: arcsin(sin(lean) * sin(longitude)),
    distance: 1.00014 - 0.01671 * cos(g) - 0.00014 * cos(2 * g),
  };
}

/** Half the day, as degrees of Earth's turn: from noon to when the Sun is at a height. */
const halfDay = (lat: number, declination: number, height: number): number => {
  const across = cos(lat) * cos(declination);
  const over = sin(height) - sin(lat) * sin(declination);
  return Math.abs(across) < 1e-9
    ? over <= 0
      ? 180
      : 0
    : arccos(over / across);
};

/**
 * Hours from sunrise to sunset where the Sun is overhead at a latitude,
 * `declination`: 24 when it doesn't set, 0 when it doesn't rise.
 */
export const daylight = (
  lat: number,
  declination: number,
  height = SUNRISE,
): number => (2 * halfDay(lat, declination, height)) / 15;

/** How high the Sun stands at noon, in degrees: below 0 in the polar night. */
export const noonHeight = (lat: number, declination: number): number =>
  90 - Math.abs(lat - declination);

/** How many times the ground a beam covers, landing from a height. */
export const spread = (height: number): number =>
  height <= 0 ? Infinity : 1 / sin(height);

/**
 * Where the Sun stands at an hour of local solar time: its altitude
 * over the horizon and its azimuth, clockwise from north, in degrees.
 */
export function sunStands(
  lat: number,
  declination: number,
  hour: number,
): { altitude: number; azimuth: number } {
  const d = declination * RAD;
  const f = lat * RAD;
  const h = (hour - 12) * 15 * RAD;
  const alt = libm.asin(
    libm.sin(f) * libm.sin(d) + libm.cos(f) * libm.cos(d) * libm.cos(h),
  );
  // East of the meridian in the morning, west in the afternoon.
  const az = libm.atan2(
    -libm.sin(h) * libm.cos(d),
    libm.sin(d) * libm.cos(f) - libm.cos(d) * libm.sin(f) * libm.cos(h),
  );
  return { altitude: alt / RAD, azimuth: (((az / RAD) % 360) + 360) % 360 };
}

/**
 * A day's sunlight on level ground at a latitude, above the air, in
 * kilowatt-hours on a square meter: the Sun's height added up from its
 * rising to its setting, and its distance that day.
 */
export function sunlight(
  lat: number,
  { declination, distance }: Almanac,
): number {
  const half = halfDay(lat, declination, 0) * RAD;
  const height =
    half * sin(lat) * sin(declination) +
    cos(lat) * cos(declination) * libm.sin(half);
  return (
    (Math.max(0, height) * 24 * (SUNLIGHT / 1000)) /
    (Math.PI * distance * distance)
  );
}

// ----- How Earth is seen --------------------------------------------------------------------------

/** How Earth is turned to whoever looks, and where its light comes from. */
export interface Pose {
  /** How far its axis leans in the picture: to the left above 0. */
  readonly tilt: number;
  /** The latitude that faces you. */
  readonly latitude: number;
  /** The way to the Sun: right, up, and toward you. */
  readonly sun: readonly [number, number, number];
}

/**
 * Where Earth is around the Sun, in degrees, counterclockwise from
 * above, from the right: June's solstice is at the left, 180.
 */
export const orbitAngle = (a: Almanac): number => a.longitude + 90;

/**
 * Earth on its orbit, seen from `above` degrees over the orbit's plane:
 * its axis is the same in the picture every day, and the light isn't.
 */
export function onOrbit(a: Almanac, above: number, lean = LEAN): Pose {
  const at = orbitAngle(a);
  return {
    tilt: -libm.atan2(sin(lean), cos(lean) * cos(above)) / RAD,
    latitude: arcsin(cos(lean) * sin(above)),
    sun: [-cos(at), -sin(at) * sin(above), sin(at) * cos(above)],
  };
}

/** Where something `r` from the Sun is, seen from `above` the orbit's plane. */
export const orbitPoint = (at: number, r: number, above: number): Vec => [
  r * cos(at),
  r * sin(at) * sin(above),
];

/**
 * Earth seen from beside it, level with its orbit, the Sun always to the
 * left: what leans toward the Sun leans left.
 */
export function besideSun(a: Almanac, lean = LEAN): Pose {
  return {
    tilt: libm.atan2(sin(lean) * sin(a.longitude), cos(lean)) / RAD,
    latitude: arcsin(sin(lean) * cos(a.longitude)),
    sun: [-1, 0, 0],
  };
}

// ----- The globe and the Sun ----------------------------------------------------------------------

export const SPACE = {
  ocean: "#2f72ae",
  land: "#6fa552",
  ice: "#e9eff3",
  night: "#0b1526",
  sun: "#ffc93c",
  sunRim: "#f2a024",
} as const;

export interface Globe extends Pose {
  readonly key: string;
  readonly at: Vec;
  readonly r: number;
  /** The longitude that faces you. */
  readonly longitude?: number;
  /** How dark the night side is, 0 for none. */
  readonly night?: number;
  /** What it is, when it isn't Earth: its ground, and what is on it. */
  readonly surface?: {
    readonly ground: string;
    readonly layers: readonly Layer[];
  };
}

/** A turn about the middle, in degrees, as a function. */
const turning = (deg: number): ((p: Vec) => Vec) => {
  const [s, c] = [sin(deg), cos(deg)];
  return ([x, y]) => [x * c - y * s, x * s + y * c];
};

/** A direction on the globe, by longitude from the one that faces you, as it is seen. */
export function seenAt(
  g: Pick<Globe, "at" | "r" | "tilt" | "latitude">,
  lon: number,
  lat: number,
): { readonly at: Vec; readonly near: boolean } {
  const [x, y, z] = viewFrom(0, g.latitude)(lon, lat);
  const [u, v] = turning(g.tilt)([x, y]);
  return { at: [g.at[0] + g.r * u, g.at[1] + g.r * v], near: z >= 0 };
}

/** The longitude that has noon, from the one that faces you. */
export function noonOf(g: Pick<Globe, "tilt" | "latitude" | "sun">): number {
  const [x, y] = turning(-g.tilt)([g.sun[0], g.sun[1]]);
  const z = g.sun[2];
  // Undo viewFrom: how far east of the middle the Sun's direction is.
  return libm.atan2(x, -sin(g.latitude) * y + cos(g.latitude) * z) / RAD;
}

/** The side away from the Sun: half the rim, and back along where day ends. */
function nightSide(r: number, [x, y, z]: Globe["sun"]): P.Path {
  const a = libm.atan2(y, x);
  const pts: Vec[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = Math.PI / 2 + (Math.PI * i) / n;
    pts.push([r * libm.cos(t), r * libm.sin(t)]);
  }
  for (let i = 1; i < n; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / n;
    pts.push([-z * r * libm.cos(t), r * libm.sin(t)]);
  }
  return P.polyline(pts.map(turning(a / RAD)), true);
}

/** A flat Earth in space, or another world: what is on it, and its night side. */
export function globe(g: Globe): Element {
  const view = viewFrom(g.longitude ?? 15, g.latitude);
  const turn = turning(g.tilt);
  const { r } = g;
  const night = g.night ?? 0.72;
  return group({ key: g.key, at: [...g.at] }, [
    circle(r, {
      key: g.surface === undefined ? "ocean" : "ground",
      fill: g.surface?.ground ?? SPACE.ocean,
      stroke: null,
    }),
    ...(g.surface?.layers ?? earth()).map((layer) =>
      path(
        layer.polygons
          .flatMap((p) => clipToDisc(p, view))
          .filter((loop) => loop.length >= 3)
          .flatMap((loop) =>
            P.polyline(
              loop.map((p): Vec => {
                const [x, y] = turn(p);
                return [x * r, y * r];
              }),
              true,
            ),
          ),
        {
          key: layer.key,
          fill:
            g.surface !== undefined
              ? layer.color
              : layer.key === "ice"
                ? SPACE.ice
                : SPACE.land,
          stroke: null,
        },
      ),
    ),
    ...(night > 0.01
      ? [
          path(nightSide(r, g.sun), {
            key: "night",
            fill: SPACE.night,
            stroke: null,
            opacity: night,
          }),
        ]
      : []),
  ]);
}

/** The ends of the axis, north first, each `reach` radii from the middle. */
export function axisOf(
  g: Pick<Globe, "at" | "r" | "tilt" | "latitude">,
  reach = 1.35,
): readonly [Vec, Vec] {
  const up = turning(g.tilt)([0, reach * g.r]);
  return [
    [g.at[0] + up[0], g.at[1] + up[1]],
    [g.at[0] - up[0], g.at[1] - up[1]],
  ];
}

/**
 * A line of latitude as it is seen: what is in front and what is behind,
 * each in the day and in the night.
 */
export function latitudeLine(
  g: Pick<Globe, "at" | "r" | "tilt" | "latitude" | "sun">,
  lat: number,
): Readonly<Record<"day" | "night" | "dayBehind" | "nightBehind", Vec[][]>> {
  const view = viewFrom(0, g.latitude);
  const turn = turning(g.tilt);
  const noon = noonOf(g);
  const half = halfDay(lat, declinationOf(g), 0);
  const arc = (from: number, to: number, behind: boolean): Vec[][] => {
    if (to - from < 0.5) {
      return [];
    }
    const n = Math.max(8, Math.ceil((to - from) / 4));
    return clipLineToDisc(
      Array.from({ length: n + 1 }, (_, i) => {
        const [x, y, z] = view(noon + from + ((to - from) * i) / n, lat);
        return [x, y, behind ? -z : z] as const;
      }),
    ).map((run) =>
      run.map((p): Vec => {
        const [x, y] = turn(p);
        return [g.at[0] + g.r * x, g.at[1] + g.r * y];
      }),
    );
  };
  return {
    day: arc(-half, half, false),
    night: arc(half, 360 - half, false),
    dayBehind: arc(-half, half, true),
    nightBehind: arc(half, 360 - half, true),
  };
}

/** The latitude the Sun is overhead at, from how the globe is seen. */
export function declinationOf(
  g: Pick<Globe, "tilt" | "latitude" | "sun">,
): number {
  const [, y] = turning(-g.tilt)([g.sun[0], g.sun[1]]);
  return arcsin(cos(g.latitude) * y + sin(g.latitude) * g.sun[2]);
}

/** A flat Sun, and its rays when there is room for them. */
export function sunDisc(key: string, at: Vec, r: number, rays = true): Element {
  return group({ key, at: [...at] }, [
    ...(rays
      ? [
          path(
            Array.from({ length: 12 }, (_, i) => {
              const a = (i / 12) * TAU;
              const [x, y] = [libm.cos(a), libm.sin(a)];
              return P.polyline([
                [1.3 * r * x, 1.3 * r * y],
                [1.62 * r * x, 1.62 * r * y],
              ]);
            }).flat(),
            {
              key: "rays",
              fill: null,
              stroke: SPACE.sunRim,
              width: 0.12 * r,
              cap: "round",
            },
          ),
        ]
      : []),
    circle(r, { key: "rim", fill: SPACE.sunRim, stroke: null }),
    circle(0.88 * r, { key: "face", fill: SPACE.sun, stroke: null }),
  ]);
}
