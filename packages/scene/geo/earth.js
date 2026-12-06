#!/usr/bin/env node
/**
 * Writes src/earth.ts, the coastlines, lakes and rivers a Map draws,
 * from Natural Earth's 1:50m GeoJSON (public domain):
 *
 *     node geo/earth.js <dir> > src/earth.ts && pnpm run format
 *
 * where <dir> holds ne_50m_land.geojson, ne_50m_lakes.geojson and
 * ne_50m_rivers_lake_centerlines.geojson, as published at
 * github.com/nvkelso/natural-earth-vector/tree/master/geojson.
 *
 * Each line is simplified by Douglas-Peucker to within TOLERANCE
 * degrees, about 5 km, finer than a map of a country can show; rounded
 * to hundredths of a degree; and written in Google's polyline encoding,
 * the differences between points, five bits a character. Islands and
 * lakes smaller than MIN_SIZE across are left out. Land keeps its
 * holes, wound against its outlines so a nonzero fill leaves them open.
 */

import fs from "node:fs";
import path from "node:path";

const TOLERANCE = 0.05;
const MIN_SIZE = 0.2;
const SCALE = 100;

const dir = process.argv[2];
if (dir === undefined) {
  process.stderr.write(
    "usage: node geo/earth.js <natural-earth-geojson-dir>\n",
  );
  process.exit(1);
}
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(dir, `${name}.geojson`), "utf8"));

/** Douglas-Peucker on [lon, lat] points. */
function simplify(points) {
  if (points.length < 3) {
    return points;
  }
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const d =
        len === 0
          ? Math.hypot(px - ax, py - ay)
          : Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > best) {
        best = d;
        at = i;
      }
    }
    if (best > TOLERANCE) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Twice the signed area: positive when counterclockwise. */
function winding(ring) {
  let s = 0;
  ring.forEach(([x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    s += x0 * y1 - x1 * y0;
  });
  return s;
}

function size(ring) {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
}

/** Google's polyline encoding of rounded points, from (0, 0). */
function encode(points) {
  let out = "";
  let px = 0;
  let py = 0;
  const put = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (const [lon, lat] of points) {
    const x = Math.round(lon * SCALE);
    const y = Math.round(lat * SCALE);
    put(x - px);
    put(y - py);
    px = x;
    py = y;
  }
  return out;
}

/** A ring closed by its first point given again: drop the repeat. */
function open(ring) {
  const [a, b] = [ring[0], ring.at(-1)];
  return a[0] === b[0] && a[1] === b[1] ? ring.slice(0, -1) : ring;
}

function polygonsOf(geometry) {
  return geometry.type === "Polygon"
    ? [geometry.coordinates]
    : geometry.type === "MultiPolygon"
      ? geometry.coordinates
      : [];
}

function linesOf(geometry) {
  return geometry.type === "LineString"
    ? [geometry.coordinates]
    : geometry.type === "MultiLineString"
      ? geometry.coordinates
      : [];
}

let points = 0;

/** Rings of one polygon, outline first, as encoded strings. */
function polygon(rings, holes) {
  const out = [];
  for (const [i, raw] of (holes ? rings : rings.slice(0, 1)).entries()) {
    const ring = simplify(open(raw));
    if (ring.length < 3 || size(ring) < MIN_SIZE) {
      if (i === 0) {
        return null;
      }
      continue;
    }
    // Outlines counterclockwise, holes clockwise.
    const ccw = winding(ring) > 0;
    const wound = ccw === (i === 0) ? ring : [...ring].reverse();
    points += wound.length;
    out.push(encode(wound));
  }
  return out.length === 0 ? null : out.join(" ");
}

const land = read("ne_50m_land")
  .features.flatMap((f) => polygonsOf(f.geometry))
  .map((rings) => polygon(rings, true))
  .filter((p) => p !== null);
const landPoints = points;

points = 0;
const lakes = read("ne_50m_lakes")
  .features.flatMap((f) => polygonsOf(f.geometry))
  .map((rings) => polygon(rings, false))
  .filter((p) => p !== null);
const lakePoints = points;

points = 0;
const rivers = [];
for (const f of read("ne_50m_rivers_lake_centerlines").features) {
  const { name, name_en: en, scalerank: rank } = f.properties;
  const names = [
    ...new Set(
      [en, name].filter((n) => typeof n === "string" && n.trim() !== ""),
    ),
  ];
  for (const raw of linesOf(f.geometry)) {
    const line = simplify(raw);
    if (line.length < 2 || size(line) < MIN_SIZE / 2) {
      continue;
    }
    points += line.length;
    rivers.push([names.join("|"), rank, encode(line)]);
  }
}
const riverPoints = points;

const lines = [
  "/**",
  " * Coastlines, lakes and rivers for Map, from Natural Earth's 1:50m",
  " * land, lakes and rivers (naturalearthdata.com), which are in the",
  " * public domain. Written by geo/earth.js; do not edit by hand.",
  " *",
  ` * ${land.length} land polygons (${landPoints} points), ${lakes.length} lakes`,
  ` * (${lakePoints}), ${rivers.length} river lines (${riverPoints}), simplified to`,
  ` * ${TOLERANCE} degrees and rounded to 1/${SCALE} of a degree, each line in`,
  " * Google's polyline encoding; a polygon's rings are separated by spaces,",
  " * its outline first and counterclockwise, its holes clockwise.",
  " */",
  "",
  "/** Land, each entry a polygon. */",
  `export const LAND: readonly string[] = ${JSON.stringify(land)};`,
  "",
  "/** Lakes, each entry a polygon with no islands. */",
  `export const LAKES: readonly string[] = ${JSON.stringify(lakes)};`,
  "",
  "/**",
  ' * Rivers, each entry a line: its names (English first, "|" between),',
  " * Natural Earth's scale rank (1 the largest, 6 the least), and its line.",
  " */",
  `export const RIVERS: readonly (readonly [string, number, string])[] = ${JSON.stringify(rivers)};`,
  "",
];
process.stdout.write(lines.join("\n"));
