/**
 * Colors: a named palette tuned for a dark background, parsing, and
 * interpolation in a perceptual space.
 */

import { settle } from "./geometry.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

/** Gamma-encoded sRGB components in [0, 1], then alpha. */
export type RGBA = readonly [number, number, number, number];

/**
 * The scene's background: Claude's own dark conversation background, so
 * the scene sits in the conversation without a seam. Everything in the
 * palette is chosen against it.
 */
export const BACKGROUND = "#191919";

/**
 * The background a light theme draws the scene on: Claude's light
 * conversation background, white, which `onLight` makes of BACKGROUND.
 */
export const LIGHT_BACKGROUND = "#ffffff";

/**
 * The named palette. Each hue has a base and lighter and darker tones,
 * written `blue`, `blue-light` and `blue-dark`.
 */
export const PALETTE: Readonly<Record<string, string>> = {
  white: "#f1efe8",
  ink: "#f1efe8",
  gray: "#8f8f8f",
  "gray-light": "#bdbdbd",
  "gray-dark": "#4d4d4d",
  // British spellings, kept so scenes written with them still work.
  grey: "#8f8f8f",
  "grey-light": "#bdbdbd",
  "grey-dark": "#4d4d4d",
  black: "#0e0e0e",
  background: BACKGROUND,
  blue: "#58a6e8",
  "blue-light": "#9cc9f2",
  "blue-dark": "#2f6fa8",
  teal: "#4fc4b4",
  "teal-light": "#93ded3",
  "teal-dark": "#2a8478",
  green: "#7cc46a",
  "green-light": "#b2dea6",
  "green-dark": "#4b8a3d",
  yellow: "#f2d360",
  "yellow-light": "#f7e5a3",
  "yellow-dark": "#b89a2c",
  gold: "#e0b34c",
  "gold-light": "#eed396",
  "gold-dark": "#a37c25",
  orange: "#ee9a4d",
  "orange-light": "#f5c194",
  "orange-dark": "#b0662a",
  red: "#e8645a",
  "red-light": "#f2a29c",
  "red-dark": "#a83b33",
  pink: "#e57bb0",
  "pink-light": "#f0b2d1",
  "pink-dark": "#a84a7b",
  purple: "#a687e3",
  "purple-light": "#cab8f0",
  "purple-dark": "#6e52a8",
};

/**
 * Colors already parsed. A shaded solid hands the renderer hundreds of
 * colors a frame, drawn from a few dozen shades, and parsing each anew
 * was the largest cost of drawing one.
 */
const parsed = new Map<string, RGBA>();
const PARSED_KEPT = 4096;

/** The default color of text, math and strokes. */
export const INK: RGBA = parseColor(PALETTE.ink!);

/**
 * Parses a palette name, `#rgb`, `#rrggbb`, `#rrggbbaa`, or
 * `rgb()`/`rgba()`. Throws a message naming the bad value.
 */
export function parseColor(value: string): RGBA {
  // Component code is untyped at run time: null, a number or an object
  // here is said in words, not met as a crash inside the parser.
  const given: unknown = value;
  if (typeof given !== "string") {
    throw new TypeError(
      `${JSON.stringify(given) ?? String(given)} is not a color; give a palette name such as "teal", or "#rrggbb"`,
    );
  }
  let known = parsed.get(value);
  if (known === undefined) {
    known = parseAnew(value);
    if (parsed.size >= PARSED_KEPT) {
      parsed.clear();
    }
    parsed.set(value, known);
  }
  return known;
}

function parseAnew(value: string): RGBA {
  const named = PALETTE[value];
  const s = (named ?? value).trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m !== null) {
    const h = m[1]!;
    if (h.length === 3 || h.length === 4) {
      const v = h.split("").map((c) => parseInt(c + c, 16) / 255);
      return [v[0]!, v[1]!, v[2]!, v[3] ?? 1];
    }
    if (h.length === 6 || h.length === 8) {
      const v = h.match(/../g)!.map((c) => parseInt(c, 16) / 255);
      return [v[0]!, v[1]!, v[2]!, v[3] ?? 1];
    }
  }
  m = /^rgba?\(\s*([^)]*)\)$/i.exec(s);
  if (m !== null) {
    const parts = m[1]!
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    if (parts.length >= 3 && parts.every(Number.isFinite)) {
      return [parts[0]! / 255, parts[1]! / 255, parts[2]! / 255, parts[3] ?? 1];
    }
  }
  throw new TypeError(notAColor(value));
}

/** The palette's hues, as the model is taught them. */
export const HUES =
  "ink white gray blue teal green yellow gold orange red pink purple";

/** Color names from outside the palette, and the palette's nearest. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  violet: "purple",
  indigo: "purple-dark",
  lavender: "purple-light",
  magenta: "pink",
  fuchsia: "pink",
  cyan: "teal",
  aqua: "teal",
  turquoise: "teal",
  lime: "green",
  olive: "green-dark",
  navy: "blue-dark",
  maroon: "red-dark",
  crimson: "red",
  scarlet: "red",
  salmon: "red-light",
  coral: "orange",
  brown: "orange-dark",
  amber: "gold",
  tan: "gold-light",
  beige: "gold-light",
  silver: "gray-light",
};

/**
 * Why a value is not a color, listing the palette, with the palette
 * color nearest it where one is: a slip ("gren"), a color named from
 * outside the palette ("violet"), or a tone written another way
 * ("light blue", "darkred").
 */
export function notAColor(value: string): string {
  const v = value.trim().toLowerCase();
  const tone = /^(light|pale|dark|deep)[\s-]?([a-z]+)$/.exec(v);
  let toned: string | undefined;
  if (tone !== null) {
    const base = (ELSEWHERE[tone[2]!] ?? tone[2]!).replace(
      /-(light|dark)$/,
      "",
    );
    const shade = tone[1] === "light" || tone[1] === "pale" ? "light" : "dark";
    toned = `${base}-${shade}`;
  }
  const near = ELSEWHERE[v] ?? toned;
  const hint =
    near !== undefined && near in PALETTE
      ? ` (did you mean "${near}"?)`
      : suggest(
          value,
          Object.keys(PALETTE).filter((k) => !k.startsWith("grey")),
        );
  return `"${value}" is not a color; use a palette name, ${HUES}, each also -light and -dark ("teal-light"), or "#rrggbb"${hint}`;
}

export function withAlpha(c: RGBA, alpha: number): RGBA {
  return [c[0], c[1], c[2], c[3] * alpha];
}

/** Writes a color as `#rrggbb`, or `rgba()` when it is translucent. */
export function formatColor(c: RGBA): string {
  const to = (v: number) =>
    Math.round(settle(Math.max(0, Math.min(1, v))) * 255);
  if (c[3] >= 0.999) {
    return `#${[c[0], c[1], c[2]].map((v) => to(v).toString(16).padStart(2, "0")).join("")}`;
  }
  return `rgba(${to(c[0])},${to(c[1])},${to(c[2])},${Math.round(settle(c[3]) * 1000) / 1000})`;
}

/**
 * Interpolates two colors through Oklab, so a blend between two hues
 * keeps its lightness instead of dipping through gray.
 */
export function lerpColor(a: RGBA, b: RGBA, t: number): RGBA {
  const p = toOklab(a);
  const q = toOklab(b);
  const mixed = fromOklab([
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ]);
  return [mixed[0], mixed[1], mixed[2], a[3] + (b[3] - a[3]) * t];
}

function toLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : libm.pow((v + 0.055) / 1.055, 2.4);
}

function fromLinear(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * libm.pow(c, 1 / 2.4) - 0.055;
}

export function toOklab(c: RGBA): [number, number, number] {
  const r = toLinear(c[0]);
  const g = toLinear(c[1]);
  const b = toLinear(c[2]);
  const l = libm.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = libm.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = libm.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** An Oklab color back in sRGB, each channel 0 to 1, clipped to the gamut. */
export function fromOklab(
  lab: [number, number, number],
): [number, number, number] {
  const l = libm.pow(lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], 3);
  const m = libm.pow(lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], 3);
  const s = libm.pow(lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2], 3);
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/**
 * A color of a scene authored for the dark background, restated for a
 * light one, in Oklab, keeping hue and chroma. Near-neutral colors (the
 * background, ink, grays, tinted fills) flip: the dark background becomes
 * white and ink near-black. Saturated colors do not flip, which would turn
 * yellow brown; they move into the middle band light themes use for
 * accents, keeping their order, so yellow stays the lightest. Colors in
 * between mix the two by their chroma. Every color goes through it, named
 * or not, so a whole scene changes theme at once and blends stay smooth.
 */
export function onLight(c: RGBA): RGBA {
  const [l, a, b] = toOklab(c);
  const flipped = LIGHT_A - LIGHT_B * l;
  const band = 0.55 + 0.45 * (l - 0.7);
  const chroma = Math.hypot(a, b);
  const w = Math.min(1, Math.max(0, (chroma - 0.03) / 0.05));
  const lightness = Math.max(
    0,
    Math.min(1, flipped + (band - flipped) * w * w * (3 - 2 * w)),
  );
  const rgb = fromOklab([lightness, a, b]);
  return [rgb[0], rgb[1], rgb[2], c[3]];
}

/**
 * The flip, L' = A - B·L, through (background → white) and
 * (ink → #222222).
 */
const [LIGHT_A, LIGHT_B] = (() => {
  const bg = toOklab(parseColor(BACKGROUND))[0];
  const ink = toOklab(parseColor(PALETTE.ink!))[0];
  const white = 1;
  const dark = toOklab(parseColor("#222222"))[0];
  const slope = (white - dark) / (ink - bg);
  return [white + slope * bg, slope];
})();

/** WCAG relative luminance, for the contrast lint. */
export function luminance(c: RGBA): number {
  return (
    0.2126 * toLinear(c[0]) + 0.7152 * toLinear(c[1]) + 0.0722 * toLinear(c[2])
  );
}

/** WCAG contrast ratio between two opaque colors. */
export function contrast(a: RGBA, b: RGBA): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
