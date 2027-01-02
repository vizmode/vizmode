/**
 * Where the Moon is: its place along the Sun's path and above or below
 * it, how far it is, how much of it is lit, and when it rises and sets.
 * With earth-sun.ts, what a drawing of Earth, the Moon and the Sun is
 * worked out from.
 *
 * The position is Paul Schlyter's ("Computing planetary positions",
 * after Van Flandern and Pulkkinen 1979): an ellipse that turns, and the
 * twelve largest pulls of the Sun on it, good to one or two sixtieths of
 * a degree. Days are earth-sun.ts's: from noon, Greenwich, on 31
 * December 2025, with their fractions, so 1.5 is the midnight that
 * begins 2 January 2026.
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import { almanac } from "./earth-sun.ts";
import { RAD } from "./sphere.ts";

const sin = (deg: number): number => libm.sin(deg * RAD);
const cos = (deg: number): number => libm.cos(deg * RAD);
const atan2 = (y: number, x: number): number => libm.atan2(y, x) / RAD;
/** A turn, from 0 up to 360. */
export const around = (deg: number): number =>
  deg - 360 * Math.floor(deg / 360);
/** A turn the short way, from -180 up to 180. */
export const nearWay = (deg: number): number => around(deg + 180) - 180;

/** How far the Moon's path leans from Earth's, in degrees. */
export const MOON_LEAN = 5.1454;
export const EARTH_RADIUS = 6371;
export const MOON_RADIUS = 1737.4;
/** Days from one new moon to the next, on average. */
export const LUNATION = 29.53;

/** Days from Schlyter's epoch, the midnight that begins 31 December 1999, to day 0. */
const EPOCH = 9497.5;

export interface MoonPlace {
  /** Along the Sun's yearly path from the March equinox, in degrees. */
  readonly longitude: number;
  /** Above that path, or below it, in degrees. */
  readonly latitude: number;
  /** How far it is, middle to middle, in kilometers. */
  readonly distance: number;
  /** How far it has gone around from the Sun: 0 at new moon, 180 at full. */
  readonly fromSun: number;
  /** How much of the side that faces us is lit, from 0 to 1. */
  readonly lit: number;
  /** Which way it is in the sky: along the equator, and above it, in degrees. */
  readonly ascension: number;
  readonly declination: number;
}

/** Where the Moon is on a day. */
export function moonOn(day: number): MoonPlace {
  const d = EPOCH + day;
  const node = 125.1228 - 0.0529538083 * d;
  const peri = 318.0634 + 0.1643573223 * d;
  const m = 115.3654 + 13.0649929509 * d;
  const e = 0.0549;
  let big = m + (e / RAD) * sin(m) * (1 + e * cos(m));
  for (let i = 0; i < 3; i++) {
    big -= (big - (e / RAD) * sin(big) - m) / (1 - e * cos(big));
  }
  const x = 60.2666 * (cos(big) - e);
  const y = 60.2666 * Math.sqrt(1 - e * e) * sin(big);
  const r = Math.hypot(x, y);
  const u = atan2(y, x) + peri;
  const [a, b, c] = [
    r * (cos(node) * cos(u) - sin(node) * sin(u) * cos(MOON_LEAN)),
    r * (sin(node) * cos(u) + cos(node) * sin(u) * cos(MOON_LEAN)),
    r * sin(u) * sin(MOON_LEAN),
  ];
  const sunPeri = 282.9404 + 4.70935e-5 * d;
  const sunM = 356.047 + 0.9856002585 * d;
  const away = m + peri + node - (sunM + sunPeri);
  const along = m + peri;
  const longitude = around(
    atan2(b, a) -
      1.274 * sin(m - 2 * away) +
      0.658 * sin(2 * away) -
      0.186 * sin(sunM) -
      0.059 * sin(2 * m - 2 * away) -
      0.057 * sin(m - 2 * away + sunM) +
      0.053 * sin(m + 2 * away) +
      0.046 * sin(2 * away - sunM) +
      0.041 * sin(m - sunM) -
      0.035 * sin(away) -
      0.031 * sin(m + sunM) -
      0.015 * sin(2 * along - 2 * away) +
      0.011 * sin(m - 4 * away),
  );
  const latitude =
    atan2(c, Math.hypot(a, b)) -
    0.173 * sin(along - 2 * away) -
    0.055 * sin(m - along - 2 * away) -
    0.046 * sin(m + along - 2 * away) +
    0.033 * sin(along + 2 * away) +
    0.017 * sin(2 * m + along);
  const distance =
    6378.14 * (r - 0.58 * cos(m - 2 * away) - 0.46 * cos(2 * away));
  const fromSun = around(longitude - almanac(day).longitude);
  const [cl, sl] = [
    cos(latitude) * cos(longitude),
    cos(latitude) * sin(longitude),
  ];
  const up = sin(latitude);
  const tilt = 23.439;
  return {
    longitude,
    latitude,
    distance,
    fromSun,
    lit: (1 - cos(latitude) * cos(fromSun)) / 2,
    ascension: around(atan2(sl * cos(tilt) - up * sin(tilt), cl)),
    declination: libm.asin(sl * sin(tilt) + up * cos(tilt)) / RAD,
  };
}

/** The Moon's middle at moonrise: its top shows, lifted by the air, and it is near enough to be seen from a little to one side. */
const MOONRISE = 0.125;

/**
 * When the Moon rises and sets at a latitude, around a moment that is
 * noon there: hours after that day's midnight, by the average Sun, which
 * may run into the day before or after. A clock's hour is this, for a
 * place in the middle of its time zone. Undefined where it stays up, or
 * down, all day.
 */
export function moonUp(
  lat: number,
  noon: number,
): { readonly rises: number; readonly sets: number } | undefined {
  // How far behind the Sun it crosses the sky, without a jump at new moon.
  const at = (hour: number, way: -1 | 0 | 1): number | undefined => {
    const day = noon + (hour - 12) / 24;
    const m = moonOn(day);
    const meanSun = 280.459 + 0.98564736 * (9496 + day);
    const { fromSun } = moonOn(noon);
    // A new moon is the start of a month, and not the end of one.
    const turned = fromSun > 359 ? fromSun - 360 : fromSun;
    const behind = turned + nearWay(m.ascension - meanSun - turned);
    const half =
      (sin(MOONRISE) - sin(lat) * sin(m.declination)) /
      (cos(lat) * cos(m.declination));
    return Math.abs(half) >= 1
      ? undefined
      : 12 + (behind + (way * libm.acos(half)) / RAD) / 15;
  };
  const find = (way: -1 | 1): number | undefined => {
    let hour = at(12, way);
    for (let i = 0; i < 5 && hour !== undefined; i++) {
      hour = at(hour, way);
    }
    return hour;
  };
  const [rises, sets] = [find(-1), find(1)];
  return rises === undefined || sets === undefined
    ? undefined
    : { rises, sets };
}

/** What a Moon so far around from the Sun is called. */
export function phaseName(fromSun: number, near = 6): string {
  const a = around(fromSun);
  const at = (deg: number): boolean => Math.abs(nearWay(a - deg)) < near;
  return at(0)
    ? "New moon"
    : at(90)
      ? "First quarter"
      : at(180)
        ? "Full moon"
        : at(270)
          ? "Last quarter"
          : a < 90
            ? "Waxing crescent"
            : a < 180
              ? "Waxing gibbous"
              : a < 270
                ? "Waning gibbous"
                : "Waning crescent";
}

/**
 * How wide the full shadow and the half shadow of something round are at
 * a distance behind it, as radii: of a body `r` in radius, in kilometers,
 * `sun` million kilometers from the Sun. A full shadow below 0 has come
 * to its point and opened again, as in a ring-shaped eclipse.
 */
export const shadowsAt = (
  r: number,
  behind: number,
  sun = 149.598,
): { readonly full: number; readonly half: number } => ({
  full: r - (behind * (695_700 - r)) / (sun * 1e6),
  half: r + (behind * (695_700 + r)) / (sun * 1e6),
});

/**
 * How much more, or less, the Moon pulls at a point of Earth than at its
 * middle: `toward` is how far that point is toward the Moon, in Earth's
 * radii, from -1 on the far side to 1 on the near one.
 */
export const pullAt = (toward: number, distance = 384_400): number => {
  const near = distance / (distance - toward * EARTH_RADIUS);
  return near * near;
};

/** The part of a disc that another disc covers: two arcs, for a bite or an eclipse. */
export function covered(r: number, other: Vec, by: number, n = 48): Vec[] {
  const d = Math.hypot(...other);
  if (d >= r + by) {
    return [];
  }
  const ring = (c: Vec, size: number, from: number, to: number): Vec[] =>
    Array.from({ length: n + 1 }, (_, i): Vec => {
      const a = from + ((to - from) * i) / n;
      return [c[0] + size * libm.cos(a), c[1] + size * libm.sin(a)];
    });
  if (d <= Math.abs(r - by)) {
    return by >= r
      ? ring([0, 0], r, 0, 2 * Math.PI)
      : ring(other, by, 0, 2 * Math.PI);
  }
  const way = libm.atan2(other[1], other[0]);
  const half = libm.acos((d * d + r * r - by * by) / (2 * d * r));
  const back = libm.acos((d * d + by * by - r * r) / (2 * d * by));
  return [
    ...ring([0, 0], r, way - half, way + half),
    ...ring(other, by, way + Math.PI - back, way + Math.PI + back),
  ];
}
