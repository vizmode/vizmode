/**
 * How a bird knows when to migrate and which way to go: a flyway on a
 * map, the bird on it, and beside it the cues it reads, each worked out
 * for where the bird is and the day. The route is one a songbird that
 * flies by night was tracked on, the wood thrush's.
 *
 * When: the day's length, which falls in autumn and grows in spring, by
 * the sunrise equation, cos H0 = -tan(latitude) tan(declination), the
 * sun's declination -23.44 cos(360/365 (N + 10)) degrees on day N
 * (Wikipedia, "Sunrise equation", "Position of the Sun"). Day length is
 * what times migration most ("Bird migration").
 *
 * Which way, by three compasses ("Bird migration", "Gustav Kramer",
 * "Indigo bunting", "Magnetoreception"):
 * - the sun, from above: where it stands at the hour, worked out from
 *   the latitude and the day, and the bird's heading kept at an angle
 *   to it that changes through the day, which its inner clock allows
 *   for;
 * - the stars, facing north: the sky turns 15 degrees an hour about the
 *   celestial pole, which stands as high as the bird's latitude, and a
 *   young bird learns the still point as north;
 * - the magnetic field, cut through the Earth: a dipole's lines, which
 *   meet the ground at a dip I with tan I = 2 tan(latitude) (Wikipedia,
 *   "Magnetic dip"), steep near the pole and level at the equator. The
 *   bird reads that slant, toward the pole where the lines dip into the
 *   ground, not which end is north. How it senses the field is not
 *   settled, and the panel says so.
 *
 * Magnetic latitude is taken as the geographic one, and the dial, the
 * sky and the Earth are drawn far from scale; both are judged.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, line, named, path, rect, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import { mapProjection } from "./map-frame.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The last step of "course": each adds one cue. */
const LAST = 4;

/**
 * Day of the year a season's migration is drawn on, by default: in
 * autumn mid-October, as the tracked thrushes stopped in the southeastern
 * United States in late October before the Gulf (York University, 2009);
 * in spring the 10th of April, as wood thrushes reach the Gulf Coast in
 * the first week of April ("Wood thrush").
 */
const SEASON_DAY = { autumn: 288, spring: 100 } as const;

// ----- The sky's arithmetic ---------------------------------------------------------------------------------

/** The sun's declination on a day of the year, degrees (the frequently used cosine). */
export function declination(day: number): number {
  return -23.44 * libm.cos((360 / 365) * (day + 10) * DEG);
}

/** Hours from sunrise to sunset at a latitude on a day, by the sunrise equation. */
export function dayLength(lat: number, day: number): number {
  const c = -libm.tan(lat * DEG) * libm.tan(declination(day) * DEG);
  return c <= -1 ? 24 : c >= 1 ? 0 : (2 * libm.acos(c)) / DEG / 15;
}

/**
 * Where the sun stands at an hour of local solar time: its altitude
 * over the horizon and its azimuth, clockwise from north, in degrees.
 */
export function sunAt(
  lat: number,
  day: number,
  hour: number,
): { altitude: number; azimuth: number } {
  const d = declination(day) * DEG;
  const f = lat * DEG;
  const h = (hour - 12) * 15 * DEG;
  const alt = libm.asin(
    libm.sin(f) * libm.sin(d) + libm.cos(f) * libm.cos(d) * libm.cos(h),
  );
  // East of the meridian in the morning, west in the afternoon.
  const az = libm.atan2(
    -libm.sin(h) * libm.cos(d),
    libm.sin(d) * libm.cos(f) - libm.cos(d) * libm.sin(f) * libm.cos(h),
  );
  return { altitude: alt / DEG, azimuth: (((az / DEG) % 360) + 360) % 360 };
}

/** The dip of a dipole's field at a latitude, degrees, down toward the pole. */
export function dip(lat: number): number {
  return libm.atan(2 * libm.tan(lat * DEG)) / DEG;
}

// ----- The flyway -------------------------------------------------------------------------------------------

/** The map: the eastern United States, the Gulf of Mexico and Central America. */
const VIEW = [-102, 10, -64, 45] as const;
const MAP_WIDTH = 7.2;
const MAP_AT: Vec = [-3.7, 0];

/**
 * The route wood thrushes from northern Pennsylvania flew with
 * geolocators on their backs (Stutchbury and others, Science, 2009, as
 * York University reported it): down through the southeastern United
 * States, where four stopped a week or two in late October, across the
 * Gulf of Mexico, to eastern Honduras and Nicaragua, where all five
 * wintered in a narrow band. [lon, lat]; the line between those places
 * is judged, as a geolocator places a bird only roughly.
 */
const FLYWAY: readonly Vec[] = [
  [-79, 41.7],
  [-81.2, 38.6],
  [-83.3, 35.2],
  [-84.6, 32],
  [-85.2, 29.9],
  [-85.6, 25.5],
  [-85.3, 21.5],
  [-84.8, 17.6],
  [-84.4, 14.6],
];

const projection = mapProjection({ view: VIEW, width: MAP_WIDTH });

/** A point on the map in the drawing's coordinates. */
function onMap([lon, lat]: Vec): Vec {
  const [x, y] = projection.project(lon, lat);
  return [MAP_AT[0] + x, MAP_AT[1] + y];
}

/** Where along the flyway a share of its length lies, [lon, lat], and the way on from there. */
function alongFlyway(share: number): { at: Vec; toward: Vec } {
  const pts = FLYWAY.map(onMap);
  const legs = pts
    .slice(1)
    .map((q, i) => Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1]));
  const total = legs.reduce((a, b) => a + b, 0);
  let left = clamp(share, 0, 1) * total;
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i]! || i === legs.length - 1) {
      const t = legs[i]! === 0 ? 0 : clamp(left / legs[i]!, 0, 1);
      const a = FLYWAY[i]!;
      const b = FLYWAY[i + 1]!;
      return {
        at: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
        toward: [b[0] - a[0], b[1] - a[1]],
      };
    }
    left -= legs[i]!;
  }
  return { at: FLYWAY[0]!, toward: [0, -1] };
}

// ----- The build --------------------------------------------------------------------------------------------

export interface MigrationBuild {
  readonly course: number;
  readonly season: "autumn" | "spring";
  /** Day of the year, 0 the first of January. */
  readonly day: number;
  /** Share of the way along the flyway, from where this season's flight starts. */
  readonly along: number;
  /** Hours of local solar time. */
  readonly hour: number;
  readonly color: string;
  /** A cartoon line round the map and the panels, and inside them. */
  readonly outline?: string | undefined;
}

/** Where the bird is, [lon, lat], and whether it is heading south. */
function whereOf(b: MigrationBuild): { at: Vec; south: boolean; toward: Vec } {
  const autumn = b.season === "autumn";
  const { at, toward } = alongFlyway(autumn ? b.along : 1 - b.along);
  return {
    at,
    south: autumn,
    toward: autumn ? toward : [-toward[0], -toward[1]],
  };
}

/** The latitude the bird leaves from: where it bred in autumn, where it wintered in spring. */
function departureLat(b: MigrationBuild): number {
  return (b.season === "autumn" ? FLYWAY[0]! : FLYWAY[FLYWAY.length - 1]!)[1];
}

// ----- Colors -----------------------------------------------------------------------------------------------

/** Drawn for the dark ground and restated for a light one; what has colors of its own (the sky at night, the dial's day and night) keeps them. */
const EDGE = "#5d6976";
const INK = "#c9d1da";
const DAY = "#f6d77a";
const NIGHT = "#2b3550";
const NIGHT_SKY = "#1f2840";
const SUN = "#f2b430";
const HEADING = "#c2622d";
const FIELD = "#7d5ba6";
const EARTH = "#b9c7a5";
const ROUTE = "#c2622d";

// ----- Panels -----------------------------------------------------------------------------------------------

const PANEL_W = 3.4;
const PANEL_H = 3.9;
/** The middles of the four panels: when, the sun, the stars, the field. */
const PANELS: readonly Vec[] = [
  [1.95, 2.05],
  [5.55, 2.05],
  [1.95, -2.05],
  [5.55, -2.05],
];

function frame(key: string, at: Vec): Element {
  return rect(PANEL_W, PANEL_H, {
    key,
    at,
    fill: null,
    stroke: EDGE,
    width: 0.025,
    radius: 0.18,
  });
}

/** A panel's caption, along its top: what the cue tells and when. */
function caption(at: Vec, words: string, fill = INK): Element {
  return text(words, {
    key: "caption",
    at: [at[0], at[1] + PANEL_H / 2 - 0.24],
    size: 0.25,
    fill,
    align: "center",
    valign: "middle",
  });
}

/** A circle's arc from one angle to another, degrees counterclockwise from +x. */
function arcPts(c: Vec, r: number, a0: number, a1: number, n = 48): Vec[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(a0, a1, i / n) * DEG;
    return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)] as Vec;
  });
}

function arrowEl(
  key: string,
  from: Vec,
  to: Vec,
  color: string,
  width: number,
): Element {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.max(Math.hypot(dx, dy), 1e-9);
  const u: Vec = [dx / d, dy / d];
  const n: Vec = [-u[1], u[0]];
  const head = Math.min(width * 4.5, d * 0.5);
  const base: Vec = [to[0] - u[0] * head, to[1] - u[1] * head];
  return group({ key }, [
    line(from, base, { key: "shaft", color, width, cap: "round" }),
    path(
      P.polyline(
        [
          to,
          [base[0] + n[0] * head * 0.6, base[1] + n[1] * head * 0.6],
          [base[0] - n[0] * head * 0.6, base[1] - n[1] * head * 0.6],
        ],
        true,
      ),
      { key: "point", fill: color, stroke: null },
    ),
  ]);
}

/** The sun compass's middle, and its rose's radius. */
const SUN_AT: Vec = [PANELS[1]![0], PANELS[1]![1] + 0.05];
const SUN_R = 1.2;
/** The inner clock, under the rose. */
const CLOCK_AT: Vec = [PANELS[1]![0] + 1.15, PANELS[1]![1] - 1.45];

/** Where the sun is drawn: its bearing round the rose, nearer the middle the higher it stands. */
function sunPoint(lat: number, day: number, hour: number): Vec {
  const a = sunAt(lat, day, hour);
  const v = bearing(a.azimuth);
  const k = SUN_R * (1 - (0.55 * Math.max(0, a.altitude)) / 90);
  return [SUN_AT[0] + v[0] * k, SUN_AT[1] + v[1] * k];
}

/** The star compass's horizon, and degrees of sky to a unit. */
const HORIZON = PANELS[2]![1] - 1.2;
const SKY_SCALE = 3.05 / 75;
/** The celestial pole, as high over the horizon as the bird's latitude. */
const poleAt = (lat: number): Vec => [PANELS[2]![0], HORIZON + lat * SKY_SCALE];

/** The Earth cut through, and the close-up of the ground where the bird is. */
const EARTH_AT: Vec = [PANELS[3]![0] - 0.6, PANELS[3]![1] + 0.6];
const EARTH_R = 0.62;
const DIP_AT: Vec = [PANELS[3]![0] + 0.2, PANELS[3]![1] - 0.85];
/** Half the field arrow's length, through the ground where the bird is. */
const DIP_LEN = 0.45;
/**
 * The ground before the bird, seen from the side and above as the stars
 * are, facing north: a way across it is drawn this much shorter than one
 * along it.
 */
export const GROUND_TILT = 0.4;

/** The dial's middle and radius. */
const DIAL_AT: Vec = [PANELS[0]![0], PANELS[0]![1] + 0.55];
const DIAL_R = 0.9;

/**
 * When: a 24-hour dial, noon at the top, its day and night as they are
 * where the bird is on the day; and under it the day's length through
 * the year there, the day marked.
 */
function whenPanel(b: MigrationBuild, lat: number): Element {
  const at = PANELS[0]!;
  const c = DIAL_AT;
  const r = DIAL_R;
  const hours = dayLength(lat, b.day);
  const half = (hours / 24) * 180;
  const wedge = (a0: number, a1: number): P.Path =>
    P.polyline([c, ...arcPts(c, r, a0, a1)], true);
  const yearW = 2.8;
  const yearH = 1.05;
  const y0 = at[1] - 1.75;
  const x0 = at[0] - yearW / 2;
  const curve: Vec[] = Array.from({ length: 74 }, (_, i) => {
    const d = (i / 73) * 365;
    return [x0 + (d / 365) * yearW, y0 + (dayLength(lat, d) / 24) * yearH];
  });
  const today: Vec = [x0 + (b.day / 365) * yearW, y0 + (hours / 24) * yearH];
  // Shortening in autumn, lengthening in spring: the slope at the day.
  const slope = dayLength(lat, b.day + 10) - dayLength(lat, b.day - 10);
  const way = b.season === "autumn" ? "shorten" : "lengthen";
  return group({ key: "when" }, [
    frame("panel", at),
    caption(at, `when: the days ${way}`),
    text(`${hours.toFixed(1)} h of light`, {
      key: "hours",
      at: [at[0], c[1] - r - 0.22],
      size: 0.25,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
    group({ key: "dayLength" }, [
      path(wedge(90 + half, 450 - half), {
        key: "night",
        fill: NIGHT,
        stroke: null,
        trueColor: true,
      }),
      path(wedge(90 - half, 90 + half), {
        key: "daylight",
        fill: DAY,
        stroke: null,
        trueColor: true,
      }),
      circle(r, { key: "dial", at: c, fill: null, stroke: INK, width: 0.025 }),
      ...Array.from({ length: 24 }, (_, i) => {
        const a = (90 - i * 15) * DEG;
        const k = i % 6 === 0 ? 0.16 : 0.08;
        return line(
          [c[0] + (r - k) * libm.cos(a), c[1] + (r - k) * libm.sin(a)],
          [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)],
          { key: `h${i}`, color: INK, width: 0.018 },
        );
      }),
    ]),
    group({ key: "year" }, [
      line([x0, y0], [x0 + yearW, y0], {
        key: "axis",
        color: INK,
        width: 0.02,
      }),
      line([x0, y0 + yearH / 2], [x0 + yearW, y0 + yearH / 2], {
        key: "twelveHours",
        color: EDGE,
        width: 0.012,
        dash: [0.05, 0.05],
      }),
      path(P.polyline(curve), {
        key: "curve",
        color: INK,
        width: 0.03,
        fill: null,
      }),
    ]),
    group({ key: "today" }, [
      line([today[0], y0], today, { key: "stem", color: HEADING, width: 0.02 }),
      circle(0.07, { key: "dot", at: today, fill: HEADING, stroke: null }),
      arrowEl(
        "shortening",
        [today[0] - 0.2, today[1] - 0.1 * Math.sign(slope)],
        [today[0] + 0.25, today[1] + 0.12 * Math.sign(slope)],
        HEADING,
        0.02,
      ),
    ]),
  ]);
}

/** A compass rose: a ring with north marked, seen from above. */
function rose(c: Vec, r: number): Element[] {
  return [
    circle(r, { key: "ring", at: c, fill: null, stroke: INK, width: 0.022 }),
    ...[0, 90, 180, 270].map((deg, i) => {
      const a = (90 - deg) * DEG;
      const k = deg === 0 ? 0.22 : 0.12;
      return line(
        [c[0] + (r - k) * libm.cos(a), c[1] + (r - k) * libm.sin(a)],
        [
          c[0] + (r + (deg === 0 ? 0.1 : 0)) * libm.cos(a),
          c[1] + (r + (deg === 0 ? 0.1 : 0)) * libm.sin(a),
        ],
        {
          key: `point${i}`,
          color: deg === 0 ? "#b8323a" : INK,
          width: deg === 0 ? 0.045 : 0.025,
        },
      );
    }),
  ];
}

/** "N" at a compass's north mark, so the red tick says what it is. */
function northWord(
  at: Vec,
  fill = INK,
  align: "left" | "center" = "left",
): Element {
  return text("N", {
    key: "north",
    at,
    size: 0.25,
    fill,
    ...(fill === INK ? {} : { trueColor: true }),
    align,
    valign: "middle",
  });
}

/** The hour as a clock says it, "9:00" or "23:30". */
function clockTime(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return m === 60 ? `${(h + 1) % 24}:00` : `${h}:${m < 10 ? "0" : ""}${m}`;
}

/** A compass bearing, clockwise from north, as a direction on the page, north up. */
const bearing = (deg: number): Vec => [
  libm.sin(deg * DEG),
  libm.cos(deg * DEG),
];

/**
 * The sun as a compass, from above: where the sun stands at the hour,
 * the bird's heading, and the angle between them, which the bird
 * changes through the day by its inner clock; the clock beside.
 */
function sunPanel(b: MigrationBuild, lat: number, heading: number): Element {
  const at = PANELS[1]!;
  const c = SUN_AT;
  const r = SUN_R;
  const sun = sunAt(lat, b.day, b.hour);
  const up = sun.altitude > 0;
  const h = bearing(heading);
  // The sun's day, its azimuth from sunrise to sunset, round the ring.
  const rise = 12 - dayLength(lat, b.day) / 2;
  const path0: Vec[] = Array.from({ length: 41 }, (_, i) => {
    const t = lerp(rise, 24 - rise, i / 40);
    const a = sunAt(lat, b.day, t);
    const v = bearing(a.azimuth);
    const k = r * (1 - (0.55 * Math.max(0, a.altitude)) / 90);
    return [c[0] + v[0] * k, c[1] + v[1] * k];
  });
  const sunPt = sunPoint(lat, b.day, b.hour);
  // The angle from the heading round to the sun.
  let turn = sun.azimuth - heading;
  turn = (((turn % 360) + 540) % 360) - 180;
  const a0 = 90 - heading;
  const angle = arcPts(c, 0.45, a0, a0 - turn, 24);
  const clockAt = CLOCK_AT;
  const cr = 0.3;
  const hand = (90 - (b.hour % 12) * 30) * DEG;
  return group({ key: "sunCompass" }, [
    frame("panel", at),
    caption(at, "by day: the sun"),
    ...rose(c, r),
    northWord([c[0] + 0.14, c[1] + r + 0.14]),
    path(P.polyline(path0), {
      key: "sunPath",
      color: SUN,
      width: 0.02,
      dash: [0.06, 0.05],
      fill: null,
    }),
    group({ key: "sun", opacity: up ? 1 : 0.3 }, [
      line(c, sunPt, { key: "ray", color: SUN, width: 0.025 }),
      circle(0.17, { key: "disc", at: sunPt, fill: SUN, stroke: null }),
    ]),
    path(P.polyline(angle), {
      key: "sunAngle",
      color: INK,
      width: 0.02,
      fill: null,
    }),
    arrowEl(
      "heading",
      c,
      [c[0] + h[0] * r * 0.85, c[1] + h[1] * r * 0.85],
      HEADING,
      0.04,
    ),
    group({ key: "clock" }, [
      circle(cr, {
        key: "face",
        at: clockAt,
        fill: null,
        stroke: INK,
        width: 0.02,
      }),
      line(
        clockAt,
        [
          clockAt[0] + 0.22 * libm.cos(hand),
          clockAt[1] + 0.22 * libm.sin(hand),
        ],
        {
          key: "hand",
          color: INK,
          width: 0.025,
          cap: "round",
        },
      ),
      text(clockTime(b.hour), {
        key: "time",
        at: [clockAt[0] - cr - 0.12, clockAt[1]],
        size: 0.25,
        fill: INK,
        align: "right",
        valign: "middle",
      }),
    ]),
  ]);
}

/**
 * The stars about the pole, [right ascension in hours, declination in
 * degrees]: the Big Dipper's seven, Dubhe to Alkaid, and Cassiopeia's
 * five, Caph to Segin, across the pole from them.
 */
const STARS: readonly (readonly [number, number])[] = [
  [11.06, 61.75],
  [11.03, 56.38],
  [11.9, 53.69],
  [12.26, 57.03],
  [12.9, 55.96],
  [13.4, 54.93],
  [13.79, 49.31],
  [0.15, 59.15],
  [0.68, 56.54],
  [0.95, 60.72],
  [1.43, 60.24],
  [1.91, 63.67],
];

/**
 * Local sidereal time, hours, at an hour of local solar time on a day:
 * noon at the March equinox, day 79, is 0 hours, and the stars gain
 * 24 hours on the sun in a year (judged: it leaves out the equation of
 * time).
 */
function sidereal(day: number, hour: number): number {
  return (((hour - 12 + ((day - 79) * 24) / 365.24) % 24) + 24) % 24;
}

/**
 * The stars as a compass, facing north at night: the sky turns about
 * the celestial pole, as high over the horizon as the bird's latitude,
 * and each star leaves an arc of the last three hours; the still point
 * is north, marked on the horizon under it.
 */
function starPanel(b: MigrationBuild, lat: number, heading: number): Element {
  const at = PANELS[2]!;
  const ground = HORIZON;
  // 70 degrees of sky over the panel's height above the horizon.
  const scale = SKY_SCALE;
  const pole = poleAt(lat);
  // Facing north, a star's hour angle turns it counterclockwise about
  // the pole, from straight over it.
  const lst = sidereal(b.day, b.hour);
  const trail = 45;
  const stars = STARS.map(([ra, d], i) => {
    const r = (90 - d) * scale;
    const now = 90 + (lst - ra) * 15;
    const pts = arcPts(pole, r, now - trail, now, 16);
    return { i, r, now, pts };
  });
  const sky = rect(PANEL_W, PANEL_H, {
    key: "panel",
    at,
    fill: NIGHT_SKY,
    stroke: null,
    radius: 0.18,
    trueColor: true,
  });
  // The sky between the horizon and the caption, so no trail runs
  // through its words.
  const clip = P.rect(
    at[0] - PANEL_W / 2,
    ground,
    PANEL_W,
    at[1] + PANEL_H / 2 - 0.45 - ground,
  );
  // By day the stars are there, and can't be seen.
  const day = sunAt(lat, b.day, b.hour).altitude > 0;
  return group({ key: "starCompass" }, [
    sky,
    group({ key: "sky", clip, opacity: day ? 0.3 : 1 }, [
      group(
        { key: "trails" },
        stars.map((s) =>
          path(P.polyline(s.pts), {
            key: `t${s.i}`,
            color: "#7f8fb8",
            width: 0.02,
            fill: null,
            trueColor: true,
          }),
        ),
      ),
      group(
        { key: "stars" },
        stars.map((s) =>
          circle(0.045, {
            key: `s${s.i}`,
            at: s.pts[s.pts.length - 1]!,
            fill: "#f4f1dc",
            stroke: null,
            trueColor: true,
          }),
        ),
      ),
      group({ key: "pole" }, [
        circle(0.075, {
          key: "star",
          at: pole,
          fill: "#fffbe0",
          stroke: null,
          trueColor: true,
        }),
        circle(0.16, {
          key: "ring",
          at: pole,
          fill: null,
          stroke: "#fffbe0",
          width: 0.015,
          trueColor: true,
        }),
      ]),
    ]),
    rect(PANEL_W - 0.05, ground - (at[1] - PANEL_H / 2) - 0.02, {
      key: "horizon",
      at: [at[0], (ground + at[1] - PANEL_H / 2) / 2],
      fill: "#2c3550",
      stroke: null,
      radius: 0.15,
      trueColor: true,
    }),
    // Its edge, as the other panels', a line apart from the sky it holds.
    frame("edge", at),
    text("by night: the stars", {
      key: "caption",
      at: [at[0], at[1] + PANEL_H / 2 - 0.24],
      size: 0.25,
      fill: "#dfe4f0",
      trueColor: true,
      align: "center",
      valign: "middle",
    }),
    // North, on the horizon under the pole.
    line([pole[0], ground - 0.02], [pole[0], ground - 0.16], {
      key: "northPoint",
      color: "#b8323a",
      width: 0.05,
      trueColor: true,
    }),
    northWord([pole[0] + 0.1, ground - 0.1], "#dfe4f0"),
    // The way the bird goes, across the ground before it: away from the
    // pole in autumn, toward it in spring.
    groundArrow([pole[0], ground - 0.42], heading),
  ]);
}

/** The bird's heading across the ground seen facing north, as the stars are. */
function groundArrow(c: Vec, heading: number): Element {
  const h = bearing(heading);
  const v: Vec = [h[0] * 0.45, h[1] * 0.45 * GROUND_TILT];
  return arrowEl(
    "heading",
    [c[0] - v[0], c[1] - v[1]],
    [c[0] + v[0], c[1] + v[1]],
    HEADING,
    0.035,
  );
}

/**
 * The magnetic field as a compass: the Earth cut through, a dipole's
 * lines round it, and where the bird is, the ground and the line
 * meeting it at its dip, steeper toward the pole.
 */
function fieldPanel(lat: number, heading: number): Element {
  const at = PANELS[3]!;
  const c = EARTH_AT;
  const R = EARTH_R;
  // Lines r = L cos^2(latitude) of a dipole, each on both sides.
  const lines: Element[] = [];
  [1.6, 2.3, 3.4].forEach((L, i) => {
    for (const side of [1, -1]) {
      const top = libm.acos(Math.sqrt(1 / L)) / DEG;
      const pts: Vec[] = Array.from({ length: 41 }, (_, j) => {
        const m = lerp(top, -top, j / 40) * DEG;
        const r = R * L * libm.cos(m) * libm.cos(m);
        return [c[0] + side * r * libm.cos(m), c[1] + r * libm.sin(m)];
      });
      lines.push(
        path(P.polyline(pts), {
          key: `l${i}${side > 0 ? "e" : "w"}`,
          color: FIELD,
          width: 0.02,
          fill: null,
        }),
      );
    }
  });
  const here: Vec = [
    c[0] + R * libm.cos(lat * DEG),
    c[1] + R * libm.sin(lat * DEG),
  ];
  // Close up: the ground level, the field coming down into it.
  const z = DIP_AT;
  const I = dip(lat);
  const len = DIP_LEN;
  const into: Vec = [
    z[0] + len * libm.cos(-I * DEG),
    z[1] + len * libm.sin(-I * DEG),
  ];
  const from: Vec = [
    z[0] - len * libm.cos(-I * DEG),
    z[1] - len * libm.sin(-I * DEG),
  ];
  return group({ key: "magneticCompass" }, [
    frame("panel", at),
    caption(at, "any time: the field"),
    group(
      {
        key: "fieldLines",
        clip: P.rect(
          at[0] - PANEL_W / 2,
          at[1] - PANEL_H / 2,
          PANEL_W,
          PANEL_H - 0.5,
        ),
      },
      lines,
    ),
    circle(R, {
      key: "earth",
      at: c,
      fill: EARTH,
      stroke: null,
      trueColor: true,
    }),
    circle(R, { key: "rim", at: c, fill: null, stroke: INK, width: 0.02 }),
    line([c[0], c[1] - R * 1.25], [c[0], c[1] + R * 1.25], {
      key: "axis",
      color: INK,
      width: 0.015,
      dash: [0.05, 0.05],
    }),
    circle(0.06, { key: "here", at: here, fill: HEADING, stroke: null }),
    line(here, [z[0] - 0.3, z[1] + 0.1], {
      key: "zoom",
      color: EDGE,
      width: 0.012,
    }),
    group({ key: "dipAt" }, [
      line([z[0] - 1.2, z[1]], [z[0] + 1.2, z[1]], {
        key: "ground",
        color: "#8a9a72",
        width: 0.05,
      }),
      // North, the pole's way, to the right.
      line([z[0] + 1.2, z[1] - 0.12], [z[0] + 1.2, z[1] + 0.12], {
        key: "poleward",
        color: "#b8323a",
        width: 0.045,
      }),
      northWord([z[0] + 1.2, z[1] - 0.27], INK, "center"),
      // The way the bird goes along the ground, as far north or south as
      // it heads: away from where the field dips down in autumn, toward
      // it in spring.
      arrowEl(
        "heading",
        [z[0] - 0.8 - bearing(heading)[1] * 0.35, z[1] + 0.13],
        [z[0] - 0.8 + bearing(heading)[1] * 0.35, z[1] + 0.13],
        HEADING,
        0.035,
      ),
      arrowEl("field", from, into, FIELD, 0.035),
      path(P.polyline(arcPts(z, 0.4, 0, -I, 16)), {
        key: "dip",
        color: INK,
        width: 0.02,
        fill: null,
      }),
      // That birds read it is shown by experiment; by what sense is not.
      group({ key: "unknown" }, [
        text("how birds sense it:", {
          key: "how",
          at: [at[0], at[1] - PANEL_H / 2 + 0.5],
          size: 0.25,
          fill: INK,
          align: "center",
          valign: "middle",
        }),
        text("unknown", {
          key: "answer",
          at: [at[0], at[1] - PANEL_H / 2 + 0.25],
          size: 0.25,
          fill: INK,
          align: "center",
          valign: "middle",
        }),
      ]),
      text(`dip ${Math.round(I)}°`, {
        key: "dipWord",
        at: [z[0] + 0.45, z[1] + 0.26],
        size: 0.25,
        fill: INK,
        align: "left",
        valign: "middle",
      }),
    ]),
  ]);
}

// ----- The drawing ------------------------------------------------------------------------------------------

/** The map and the four panels, as they are laid out. */
const LAID = [-7.4, -4.05, 7.35, 4.05] as const;
/**
 * Drawn a little smaller and raised, so that the panels' foot clears the
 * captions and their top the view's edge, as the other figures do.
 */
const FIT = 0.92;
const LIFT = 0.47 - (FIT * (LAID[1] + LAID[3])) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

/** The drawing's box: the map and the four panels. */
export const MIGRATION_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

export function drawMigration(b: MigrationBuild): Element[] {
  return [
    group(
      { key: "migration", at: [0, LIFT], scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(b), color),
      ),
    ),
  ];
}

/** What an outline draws a thin line round inside: the areas, the dial's day and night, the Earth. */
const INKED = ["area", "daylight", "night", "earth"];

/** The sea, a tone that shows on the dark ground and, restated, on white. */
const SEA = "#203448";

/**
 * What an outline goes round: the map and the night sky, solid, and the
 * other panels, open, along their edge, a ring as wide as a limb set in
 * so that it reaches as far out as the line round a solid shape does.
 */
function framesOf(b: MigrationBuild): Element[] {
  const ring = 0.06;
  return [
    path(
      P.rect(
        MAP_AT[0] - MAP_WIDTH / 2,
        MAP_AT[1] - projection.height / 2,
        MAP_WIDTH,
        projection.height,
      ),
      { key: "mapFrame", fill: "#000000", stroke: null },
    ),
    ...PANELS.slice(0, b.course).map((at, i) =>
      i === 2
        ? rect(PANEL_W, PANEL_H, {
            key: `panel${i}`,
            at,
            fill: "#000000",
            stroke: null,
            radius: 0.18,
          })
        : rect(PANEL_W - ring, PANEL_H - ring, {
            key: `panel${i}`,
            at,
            fill: null,
            stroke: "#000000",
            width: ring,
            radius: 0.18 - ring / 2,
          }),
    ),
  ];
}

function laidOut(b: MigrationBuild): Element[] {
  const where = whereOf(b);
  const lat = where.at[1];
  const pts = FLYWAY.map(onMap);
  const bird = onMap(where.at);
  // The way on, as a compass bearing: the map is close enough to true
  // north up over the flyway.
  const t = where.toward;
  const heading =
    (((libm.atan2(t[0] * libm.cos(lat * DEG), t[1]) / DEG) % 360) + 360) % 360;
  const out: Element[] = [
    {
      kind: "use",
      key: "map",
      component: "Map",
      // The land against the sea, with no line round either, so the sea
      // is a tone that holds itself off the ground, as the coast held it.
      props: { view: [...VIEW], width: MAP_WIDTH, coast: false, sea: SEA },
      at: MAP_AT,
    },
    group({ key: "breeding" }, [
      path(P.polyline(ellipsePts(onMap(FLYWAY[0]!), 0.6, 0.35), true), {
        key: "area",
        fill: "#7fae6a",
        stroke: null,
        opacity: 0.45,
      }),
    ]),
    group({ key: "wintering" }, [
      path(
        P.polyline(
          ellipsePts(onMap(FLYWAY[FLYWAY.length - 1]!), 0.5, 0.3),
          true,
        ),
        {
          key: "area",
          fill: "#e0a45a",
          stroke: null,
          opacity: 0.5,
        },
      ),
    ]),
    path(P.smooth(pts), {
      key: "flyway",
      color: ROUTE,
      width: 0.05,
      dash: [0.14, 0.08],
      fill: null,
    }),
    // The bird in flight, seen from above, heading the way it flies.
    group({ key: "migrant", at: bird, rotate: -heading }, [
      circle(0.3, {
        key: "halo",
        fill: null,
        stroke: b.color,
        width: 0.03,
        opacity: 0.6,
      }),
      path(P.polyline(WINGS, true), {
        key: "wings",
        fill: b.color,
        stroke: null,
      }),
      path(P.polyline(TAIL, true), {
        key: "tail",
        fill: b.color,
        stroke: null,
      }),
      path(P.polyline(ellipsePts([0, 0.0], 0.06, 0.16), true), {
        key: "body",
        fill: b.color,
        stroke: null,
      }),
      circle(0.06, { key: "head", at: [0, 0.17], fill: b.color, stroke: null }),
    ]),
    // East of where it breeds, away from the route, which runs west of south.
    text("breeds", {
      key: "breedsWord",
      at: [onMap(FLYWAY[0]!)[0] + 0.75, onMap(FLYWAY[0]!)[1] + 0.05],
      size: 0.25,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
    text("winters", {
      key: "wintersWord",
      at: [
        onMap(FLYWAY[FLYWAY.length - 1]!)[0] + 0.65,
        onMap(FLYWAY[FLYWAY.length - 1]!)[1],
      ],
      size: 0.25,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
  ];
  if (b.course >= 1) {
    // Day length is the cue to leave: read where and when the bird
    // leaves, and the flight doesn't change it.
    out.push(whenPanel(b, departureLat(b)));
  }
  if (b.course >= 2) {
    out.push(sunPanel(b, lat, heading));
  }
  if (b.course >= 3) {
    out.push(starPanel(b, lat, heading));
  }
  if (b.course >= 4) {
    out.push(fieldPanel(lat, heading));
  }
  return out;
}

/** A bird's wings from above, swept back, its head up the page. */
const HALF_WING: readonly Vec[] = [
  [0.04, 0.07],
  [0.16, 0.09],
  [0.3, 0.04],
  [0.44, -0.1],
  [0.28, -0.06],
  [0.14, -0.08],
  [0.05, -0.06],
];
const WINGS: readonly Vec[] = [
  ...HALF_WING,
  ...HALF_WING.map(([x, y]): Vec => [-x, y]).reverse(),
];
/** Its tail, spread behind it. */
const TAIL: readonly Vec[] = [
  [0.04, -0.12],
  [0.1, -0.3],
  [-0.1, -0.3],
  [-0.04, -0.12],
];

function ellipsePts(c: Vec, rx: number, ry: number): Vec[] {
  return Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * 2 * Math.PI;
    return [c[0] + rx * libm.cos(a), c[1] + ry * libm.sin(a)] as Vec;
  });
}

function anchorsOf(b: MigrationBuild): Record<string, Vec> {
  const where = whereOf(b);
  const lat = where.at[1];
  const breeding = onMap(FLYWAY[0]!);
  const wintering = onMap(FLYWAY[FLYWAY.length - 1]!);
  const laid: Record<string, Vec> = {
    migrant: onMap(where.at),
    // In each area, beside the flyway that runs through its middle.
    breeding: [breeding[0] - 0.4, breeding[1]],
    wintering: [wintering[0] + 0.3, wintering[1] - 0.1],
    when: DIAL_AT,
    dayLength: DIAL_AT,
    sunCompass: SUN_AT,
    heading: SUN_AT,
    sun: sunPoint(lat, b.day, b.hour),
    clock: CLOCK_AT,
    starCompass: poleAt(lat),
    pole: poleAt(lat),
    magneticCompass: EARTH_AT,
    // Off its axis, which is drawn over it.
    earth: [EARTH_AT[0] - 0.3, EARTH_AT[1] - 0.2],
    // In the arrow's point, where it goes into the ground.
    field: [
      DIP_AT[0] + (DIP_LEN - 0.025) * libm.cos(-dip(lat) * DEG),
      DIP_AT[1] + (DIP_LEN - 0.025) * libm.sin(-dip(lat) * DEG),
    ],
  };
  return Object.fromEntries(
    Object.entries(laid).map(([k, p]) => [k, placed(p)]),
  );
}

/** Each cue's parts, by the count that first draws them. */
const CUE_PARTS: readonly (readonly [number, string, readonly string[]])[] = [
  [
    1,
    "when to go",
    ["when", "dayLength", "daylight", "night", "year", "today", "hours"],
  ],
  [
    2,
    "the sun's compass",
    ["sunCompass", "sun", "sunPath", "sunAngle", "heading", "clock"],
  ],
  [
    3,
    "the stars' compass",
    ["starCompass", "stars", "trails", "pole", "northPoint"],
  ],
  [
    4,
    "the magnetic compass",
    ["magneticCompass", "fieldLines", "earth", "here", "field", "dip"],
  ],
];

function absentOf(b: MigrationBuild): Record<string, string> {
  const here = drawnKeys(drawMigration(b));
  return Object.fromEntries(
    CUE_PARTS.flatMap(([course, what, parts]) =>
      parts
        .filter((k) => !here.has(k))
        .map((k) => [k, `${what} is drawn from "course" ${course}`]),
    ),
  );
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** A migration by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the flyway; 1 when to go, the day's length; 2 the sun's compass; 3 the stars'; 4 the magnetic field's. */
  course: z.number().default(0),
  season: z.enum(["autumn", "spring"]).default("autumn"),
  /** Day of the year, 0 the first of January; by default mid-September in autumn, mid-April in spring. */
  day: z.number().optional(),
  /** 0 to 1, how far along the flyway the bird has come this season. */
  along: z.number().default(0),
  /** Hours of local solar time, 0 to 24: the sun stands where it does then, and the stars have turned 15 degrees an hour. */
  hour: z.number().default(9),
  color: z.string().default("#4f7fe0"),
  /** A cartoon line round the map and the panels. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): MigrationBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the flyway, to ${LAST}, the magnetic field, not ${p.course}`,
      "course",
    );
  }
  if (p.along < 0 || p.along > 1) {
    throw new RenderError(
      `"along" is the share of the flyway flown, from 0 to 1, not ${p.along}`,
      "along",
    );
  }
  const day = p.day ?? SEASON_DAY[p.season];
  if (day < 0 || day > 365) {
    throw new RenderError(
      `"day" is a day of the year, 0 to 365, not ${day}`,
      "day",
    );
  }
  return {
    course: p.course,
    season: p.season,
    day,
    along: p.along,
    hour: ((p.hour % 24) + 24) % 24,
    color: p.color,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Migration = component({
  describe:
    "A bird's migration: its route on a map, and the cues it reads there: the day's length, which tells it when, and the sun, the stars and the magnetic field, which tell it which way.",
  props,
  presets: "asset",
  render: (p: Props) => drawMigration(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => MIGRATION_BOUNDS,
});
