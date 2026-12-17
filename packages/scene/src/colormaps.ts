/**
 * Colormaps: a value to a color, for rasters, their colorbars, and any
 * component that shades by a number.
 *
 * Viridis and magma are matplotlib's perceptually uniform maps (van der
 * Walt and Smith, 2015), 256 colors each as d3-scale-chromatic carries
 * them, so a raster here matches the same field plotted elsewhere. Both
 * climb steadily in lightness, so they read as more and less in either
 * theme and in grayscale.
 *
 * The diverging map is for signed values, centered on zero, and zero is
 * clear: hue says the sign, blue below and orange above, and opacity the
 * size, so a field shows nothing where it is nothing, and the page, or
 * whatever lies beneath, shows through, in either theme. Its ends are a
 * blue and an orange of the hues of #3b6fd1 and #f59a3c, as saturated
 * as they come at the lightness that contrasts equally with both pages
 * (4.2:1 against the dark #191919 and the white #ffffff), so neither
 * theme restates them. Composited over a page, as browsers and resvg
 * composite, in sRGB, a cell's distance from the page in Oklab grows
 * with the opacity's power 1.05 within 2% of evenly with the value, on
 * both pages and for both ends; a straight line is within 3%
 * (notebooks/authoring.md, 2026-12-11). Custom stops (`customColoring`)
 * color by an author's own colors, clear ones among them.
 *
 * A colormap keeps its true colors in the light theme: restating them,
 * as the theme restates palette colors, would reverse lightness and turn
 * one map into another.
 */

import type { RGBA } from "./color.ts";
import { fromOklab, toOklab } from "./color.ts";
import * as libm from "./libm.ts";

export const COLORMAPS = ["viridis", "magma", "diverging"] as const;

export type ColormapName = (typeof COLORMAPS)[number];

/** Colors a colormap is drawn from, evenly spaced, low to high. */
export const COLORMAP_STEPS = 256;

const VIRIDIS =
  "44015444025645045745055946075a46085c460a5d460b5e470d60470e61471063471164" +
  "47136548146748166848176948186a481a6c481b6d481c6e481d6f481f70482071482173" +
  "482374482475482576482677482878482979472a7a472c7a472d7b472e7c472f7d46307e" +
  "46327e46337f463480453581453781453882443983443a83443b84433d84433e85423f85" +
  "4240864241864142874144874045884046883f47883f48893e49893e4a893e4c8a3d4d8a" +
  "3d4e8a3c4f8a3c508b3b518b3b528b3a538b3a548c39558c39568c38588c38598c375a8c" +
  "375b8d365c8d365d8d355e8d355f8d34608d34618d33628d33638d32648e32658e31668e" +
  "31678e31688e30698e306a8e2f6b8e2f6c8e2e6d8e2e6e8e2e6f8e2d708e2d718e2c718e" +
  "2c728e2c738e2b748e2b758e2a768e2a778e2a788e29798e297a8e297b8e287c8e287d8e" +
  "277e8e277f8e27808e26818e26828e26828e25838e25848e25858e24868e24878e23888e" +
  "23898e238a8d228b8d228c8d228d8d218e8d218f8d21908d21918c20928c20928c20938c" +
  "1f948c1f958b1f968b1f978b1f988b1f998a1f9a8a1e9b8a1e9c891e9d891f9e891f9f88" +
  "1fa0881fa1881fa1871fa28720a38620a48621a58521a68522a78522a88423a98324aa83" +
  "25ab8225ac8226ad8127ad8128ae8029af7f2ab07f2cb17e2db27d2eb37c2fb47c31b57b" +
  "32b67a34b67935b77937b87838b9773aba763bbb753dbc743fbc7340bd7242be7144bf70" +
  "46c06f48c16e4ac16d4cc26c4ec36b50c46a52c56954c56856c66758c7655ac8645cc863" +
  "5ec96260ca6063cb5f65cb5e67cc5c69cd5b6ccd5a6ece5870cf5773d05675d05477d153" +
  "7ad1517cd2507fd34e81d34d84d44b86d54989d5488bd6468ed64590d74393d74195d840" +
  "98d83e9bd93c9dd93ba0da39a2da37a5db36a8db34aadc32addc30b0dd2fb2dd2db5de2b" +
  "b8de29bade28bddf26c0df25c2df23c5e021c8e020cae11fcde11dd0e11cd2e21bd5e21a" +
  "d8e219dae319dde318dfe318e2e418e5e419e7e419eae51aece51befe51cf1e51df4e61e" +
  "f6e620f8e621fbe723fde725";

const MAGMA =
  "00000401000501010601010802010902020b02020d03030f030312040414050416060518" +
  "06051a07061c08071e0907200a08220b09240c09260d0a290e0b2b100b2d110c2f120d31" +
  "130d34140e36150e38160f3b180f3d19103f1a10421c10441d11471e114920114b21114e" +
  "22115024125325125527125829115a2a115c2c115f2d11612f1163311165331067341069" +
  "36106b38106c390f6e3b0f703d0f713f0f72400f74420f75440f76451077471078491078" +
  "4a10794c117a4e117b4f127b51127c52137c54137d56147d57157e59157e5a167e5c167f" +
  "5d177f5f187f601880621980641a80651a80671b80681c816a1c816b1d816d1d816e1e81" +
  "701f81721f817320817521817621817822817922827b23827c23827e2482802582812581" +
  "8326818426818627818827818928818b29818c29818e2a81902a81912b81932b80942c80" +
  "962c80982d80992d809b2e7f9c2e7f9e2f7fa02f7fa1307ea3307ea5317ea6317da8327d" +
  "aa337dab337cad347cae347bb0357bb2357bb3367ab5367ab73779b83779ba3878bc3978" +
  "bd3977bf3a77c03a76c23b75c43c75c53c74c73d73c83e73ca3e72cc3f71cd4071cf4070" +
  "d0416fd2426fd3436ed5446dd6456cd8456cd9466bdb476adc4869de4968df4a68e04c67" +
  "e24d66e34e65e44f64e55064e75263e85362e95462ea5661eb5760ec5860ed5a5fee5b5e" +
  "ef5d5ef05f5ef1605df2625df2645cf3655cf4675cf4695cf56b5cf66c5cf66e5cf7705c" +
  "f7725cf8745cf8765cf9785df9795df97b5dfa7d5efa7f5efa815ffb835ffb8560fb8761" +
  "fc8961fc8a62fc8c63fc8e64fc9065fd9266fd9467fd9668fd9869fd9a6afd9b6bfe9d6c" +
  "fe9f6dfea16efea36ffea571fea772fea973feaa74feac76feae77feb078feb27afeb47b" +
  "feb67cfeb77efeb97ffebb81febd82febf84fec185fec287fec488fec68afec88cfeca8d" +
  "fecc8ffecd90fecf92fed194fed395fed597fed799fed89afdda9cfddc9efddea0fde0a1" +
  "fde2a3fde3a5fde5a7fde7a9fde9aafdebacfcecaefceeb0fcf0b2fcf2b4fcf4b6fcf6b8" +
  "fcf7b9fcf9bbfcfbbdfcfdbf";

/** The diverging map's ends: below zero and above it. */
export const DIVERGING_LOW = "#4178e1";
export const DIVERGING_HIGH = "#c36100";

/** The power of a diverging cell's size that its opacity is. */
const DIVERGING_POWER = 1.05;

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array((hex.length / 6) * 4);
  for (let k = 0; k < hex.length / 6; k++) {
    for (let c = 0; c < 3; c++) {
      out[4 * k + c] = Number.parseInt(
        hex.slice(6 * k + 2 * c, 6 * k + 2 * c + 2),
        16,
      );
    }
    out[4 * k + 3] = 255;
  }
  return out;
}

/**
 * The diverging table: each half its end's color, clear at the middle
 * and whole at the end. The two middle entries, where zero falls, are
 * clear; the opacity is rounded down so that they are.
 */
function diverging(): Uint8Array {
  const out = new Uint8Array(COLORMAP_STEPS * 4);
  const low = hexColor(DIVERGING_LOW);
  const high = hexColor(DIVERGING_HIGH);
  const half = (COLORMAP_STEPS - 1) / 2;
  for (let k = 0; k < COLORMAP_STEPS; k++) {
    const size = Math.abs(k - half) / half;
    const end = k < half ? low : high;
    put(out, k, [end[0], end[1], end[2], 1]);
    out[4 * k + 3] = Math.floor(libm.pow(size, DIVERGING_POWER) * 255 + 1e-9);
  }
  return out;
}

function hexColor(hex: string): RGBA {
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
    1,
  ];
}

function put(out: Uint8Array, k: number, c: RGBA): void {
  for (let j = 0; j < 4; j++) {
    out[4 * k + j] = Math.round(Math.max(0, Math.min(1, c[j]!)) * 255);
  }
}

/**
 * Two colors mixed in Oklab with their opacities premultiplied, `t` of
 * the way from `a` to `b`: a color fading to clear keeps its own hue
 * and lightness as it fades, rather than passing through the clear
 * color's black or gray.
 */
export function mixPremultiplied(a: RGBA, b: RGBA, t: number): RGBA {
  const alpha = a[3] + (b[3] - a[3]) * t;
  if (alpha <= 0) {
    return [0, 0, 0, 0];
  }
  const p = toOklab(a);
  const q = toOklab(b);
  const wa = (a[3] * (1 - t)) / alpha;
  const wb = (b[3] * t) / alpha;
  const rgb = fromOklab([
    p[0] * wa + q[0] * wb,
    p[1] * wa + q[1] * wb,
    p[2] * wa + q[2] * wb,
  ]);
  return [rgb[0], rgb[1], rgb[2], alpha];
}

/**
 * A table of COLORMAP_STEPS colors from stops at positions from 0 to 1,
 * rising, each stretch between two mixed in Oklab, premultiplied.
 */
function fromStops(stops: readonly (readonly [number, RGBA])[]): Uint8Array {
  const out = new Uint8Array(COLORMAP_STEPS * 4);
  let j = 0;
  for (let k = 0; k < COLORMAP_STEPS; k++) {
    const t = k / (COLORMAP_STEPS - 1);
    while (j < stops.length - 2 && t > stops[j + 1]![0]) {
      j++;
    }
    const [a, ca] = stops[j]!;
    const [b, cb] = stops[j + 1]!;
    put(
      out,
      k,
      mixPremultiplied(ca, cb, Math.min(1, Math.max(0, (t - a) / (b - a)))),
    );
  }
  // Each stop is exact where its own value is read: a clear zero is clear.
  for (const [at, c] of stops) {
    put(out, colormapIndex(at), c);
  }
  return out;
}

const tables = new Map<ColormapName, Uint8Array>();

/**
 * A colormap's colors as RGBA bytes, COLORMAP_STEPS of them, low to
 * high. Made once per map and shared, so it must not be written to.
 */
export function colormapTable(name: ColormapName): Uint8Array {
  let table = tables.get(name);
  if (table === undefined) {
    table =
      name === "viridis"
        ? fromHex(VIRIDIS)
        : name === "magma"
          ? fromHex(MAGMA)
          : diverging();
    tables.set(name, table);
  }
  return table;
}

/**
 * Where a value falls on a colormap, from 0 to 1, held at the ends.
 * Diverging maps put zero at the middle and stretch both halves by the
 * larger end, so equal values either side of zero are equally strong;
 * the others run the range from low to high. NaN for a value that is
 * not finite, which draws nothing.
 */
export function colormapPosition(
  name: ColormapName,
  lo: number,
  hi: number,
): (v: number) => number {
  let from = lo;
  let span = hi - lo;
  if (isDiverging(name)) {
    const m = Math.max(Math.abs(lo), Math.abs(hi));
    from = -m;
    span = 2 * m;
  }
  return (v) => {
    if (!Number.isFinite(v)) {
      return Number.NaN;
    }
    const t = span > 0 ? (v - from) / span : 0.5;
    return Math.min(1, Math.max(0, t));
  };
}

/** Whether a map is centered on zero, its halves stretched alike. */
export function isDiverging(name: ColormapName): boolean {
  return name === "diverging";
}

/** The index into a colormap's table for a position from 0 to 1. */
export function colormapIndex(t: number): number {
  return Math.min(COLORMAP_STEPS - 1, Math.floor(t * COLORMAP_STEPS));
}

/** A colormap's color at a position from 0 to 1. */
export function colormapColor(name: ColormapName, t: number): RGBA {
  const table = colormapTable(name);
  const k = 4 * colormapIndex(t);
  return [
    table[k]! / 255,
    table[k + 1]! / 255,
    table[k + 2]! / 255,
    table[k + 3]! / 255,
  ];
}

// ----- Custom stops ----------------------------------------------------------

/**
 * An author's own colors: plain colors spread evenly over the range
 * colored, or [value, color] pairs, each color at its value.
 */
export type ColorStops = readonly (string | readonly [number, string])[];

/**
 * How values are colored: the table of colors, and where a value falls
 * on it, from 0 to 1, NaN for one that is not finite.
 */
export interface Coloring {
  readonly table: Uint8Array;
  readonly at: (v: number) => number;
  /** The values the colors span, when stops at values fix them. */
  readonly span?: readonly [number, number];
}

/** A named colormap over the range from `lo` to `hi`. */
export function namedColoring(
  name: ColormapName,
  lo: number,
  hi: number,
): Coloring {
  return { table: colormapTable(name), at: colormapPosition(name, lo, hi) };
}

const customTables = new Map<string, Uint8Array>();

/** How many custom tables are kept, the least recently made dropped. */
const CUSTOM_KEPT = 16;

/**
 * Custom stops as a coloring over the range from `lo` to `hi`, or a
 * message for the author saying what is wrong with them. Stops at
 * values fix each color to its value, whatever the range; plain colors
 * spread evenly over it. `parse` reads a color, throwing on one it
 * cannot.
 */
export function customColoring(
  stops: ColorStops,
  lo: number,
  hi: number,
  parse: (color: string) => RGBA,
): Coloring | string {
  if (stops.length < 2) {
    return `give at least two colors; got ${stops.length}`;
  }
  const pairs = stops.filter((s) => typeof s !== "string");
  if (pairs.length > 0 && pairs.length < stops.length) {
    return 'give every color plain, spread evenly over the range, or every one as [value, color], not some of each: [[-1, "#3b6fd1"], [0, "#000"], [1, "#ffb347"]]';
  }
  const values = pairs.map((p) => p[0]);
  for (let i = 1; i < values.length; i++) {
    if (!(values[i]! > values[i - 1]!)) {
      return `the values must rise from each color to the next, but ${values[i - 1]} is followed by ${values[i]}`;
    }
  }
  const colors: RGBA[] = [];
  for (const s of stops) {
    const given = typeof s === "string" ? s : s[1];
    try {
      colors.push(given === "transparent" ? [0, 0, 0, 0] : parse(given));
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }
  const from = pairs.length > 0 ? values[0]! : 0;
  const to = pairs.length > 0 ? values.at(-1)! : 1;
  const positioned = colors.map((c, i): readonly [number, RGBA] => [
    pairs.length > 0
      ? (values[i]! - from) / (to - from)
      : i / (colors.length - 1),
    c,
  ]);
  const key = JSON.stringify(positioned);
  let table = customTables.get(key);
  if (table === undefined) {
    table = fromStops(positioned);
    customTables.set(key, table);
    if (customTables.size > CUSTOM_KEPT) {
      customTables.delete(customTables.keys().next().value!);
    }
  }
  const [a, b] = pairs.length > 0 ? [from, to] : [lo, hi];
  const span = b - a;
  return {
    table,
    ...(pairs.length > 0 ? { span: [from, to] as const } : {}),
    at: (v) =>
      !Number.isFinite(v)
        ? Number.NaN
        : span > 0
          ? Math.min(1, Math.max(0, (v - a) / span))
          : 0.5,
  };
}
