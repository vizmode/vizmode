/**
 * What the figures share: vector sums, the tones their parts are
 * painted in, and the cartoon line an author may ask for.
 *
 * A figure is drawn as flat illustration draws one, without an outline
 * round each part. Parts are told apart by tone: the near limbs and
 * the near side carry a little more light than the body, the far limbs
 * and the far side a step less, a little cooler, so a limb crossing the
 * body shows by the step in value where it crosses. A part's tones come
 * from its own color (`tonesOf`).
 *
 * A dark figure on the dark ground (#191919) has no room below it: a
 * black cat or a crow would vanish there, far side first. So a fill too
 * dark for its shade to show is lifted until it does, and its tones
 * with it; on a light ground it still reads as black. A fill too light
 * for its light to show under white is lowered the same way.
 *
 * `outline` is the author's: one color, drawn as a cartoon line is,
 * heavy round the silhouette and thin inside it (`silhouette`,
 * `painted`).
 */

import { formatColor, fromOklab, parseColor, toOklab } from "./color.ts";
import type { Element, Opts } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import type * as P from "./path.ts";
import * as libm from "./libm.ts";

export function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

export function scaled(v: Vec, k: number): Vec {
  return [v[0] * k, v[1] * k];
}

/**
 * Below this Oklab lightness a fill is about as dark as the dark
 * ground (#191919 is 0.21): a black coat at 0.33 and a crow at 0.29
 * vanish there, while a brown dog at 0.51 still reads.
 */
const DARK_FILL = 0.42;

/** Oklab lightness of a color, or of a bad one, middling. */
export function lightnessOf(color: string): number {
  try {
    return toOklab(parseColor(color))[0];
  } catch {
    // A bad color is reported by the flattener in the author's words.
    return 0.5;
  }
}

/** True for a fill too dark to show against the dark ground alone. */
export function isDark(color: string): boolean {
  return lightnessOf(color) < DARK_FILL;
}

/** A pale tone a dark feature is lightened toward, so it shows: a crow's eye ring. */
export const RIM = "#e8e0d4";

// ----- Tones ------------------------------------------------------------------

/**
 * A color moved `dL` in Oklab lightness, and `cool` toward blue (a
 * negative `cool` warms it), its chroma otherwise kept.
 */
export function toned(color: string, dL: number, cool = 0): string {
  let c;
  try {
    c = parseColor(color);
  } catch {
    return color;
  }
  const [L, a, b] = toOklab(c);
  const [r, g, bl] = fromOklab([
    Math.max(0, Math.min(1, L + dL)),
    a - 0.3 * cool,
    b - cool,
  ]);
  return formatColor([r, g, bl, c[3]]);
}

/** How much more light a near part carries than its body, in Oklab lightness. */
const LIT = 0.05;
/** How much less a far part carries. */
const SHADE = 0.08;
/** How far a shade cools toward blue, and a light warms. */
const COOL = 0.012;
const WARM = 0.006;
/**
 * The least lightness a far part keeps: enough to show on the dark
 * ground, at 0.21, as a step down from the body rather than a hole.
 */
export const FLOOR = 0.29;
/** The steps of a dark fill, lifted to its floor: more light, less shade. */
const DARK_LIT = 0.075;
const DARK_SHADE = 0.06;
/** The most a near part takes, so it still shows on white. */
export const CEILING = 0.91;
/** The steps of a light fill, lowered to its ceiling: less light, more shade. */
const LIGHT_LIT = 0.02;
const LIGHT_SHADE = 0.09;

/** A part's three tones: in light, as it is, and in shade. */
export interface Tones {
  readonly lit: string;
  readonly base: string;
  readonly shade: string;
}

/**
 * The tones a fill is painted in: its own color for the body, a step
 * lighter and warmer for what is near, a step darker and cooler for
 * what is far. A fill so dark its shade would vanish on the dark ground
 * is lifted until it shows, and one so light its light would vanish on
 * white is lowered, each with its tones.
 */
export function tonesOf(fill: string): Tones {
  const L = lightnessOf(fill);
  // A dark fill keeps as much of its dark as it can: its light side
  // takes the larger step, so the near side shows on the dark ground
  // while the body still reads as black on a light one. A light fill
  // is the other way about: its shade takes the larger step, so a white
  // coat still shows on white by its far side.
  const dark = L - SHADE < FLOOR;
  const light = L + LIT > CEILING;
  const up = dark ? DARK_LIT : light ? LIGHT_LIT : LIT;
  const down = dark ? DARK_SHADE : light ? LIGHT_SHADE : SHADE;
  const lift = Math.max(0, FLOOR - (L - down));
  const drop = Math.min(0, CEILING - (L + up));
  const base = lift + drop === 0 ? fill : toned(fill, lift + drop);
  return {
    lit: toned(base, up, -WARM),
    base,
    shade: toned(base, -down, COOL),
  };
}

/** A fill as a body is painted in it: `tonesOf(fill).base`. */
export function body(fill: string): string {
  return tonesOf(fill).base;
}

// ----- Details on dark parts --------------------------------------------------

/**
 * The least step in Oklab lightness that shows one color drawn on
 * another, as the dark ground paints them: held at the floor (held.ts).
 */
const SHOWS = 0.03;

/** The most a part is lifted over its detail where the floor meets them. */
const APART = 0.06;

/** Lightness as the dark ground paints the library's colors. */
function onDark(L: number): number {
  return Math.max(L, FLOOR);
}

/**
 * A color kept apart from one it is drawn on or under, `from`, where
 * the dark ground would paint the two as one. That ground holds the
 * library's colors at the floor (held.ts), so two colors under it meet
 * there. A color lighter than `from` is lifted to the step over it it
 * was written with, as held, up to `APART`: a pupil's iris over the
 * pupil. A darker one cannot go under the floor, so its step is taken up
 * from there instead, as `inkOn` lightens a line on a dark fill: a
 * shaft on its vane. Either way it shows on the other in both themes.
 * Two colors written as one, under `SHOWS` apart, are kept so. The
 * caller moves the color that may change: a detail made from its part's
 * color, or a part that a set dark detail lies on.
 */
export function apart(color: string, from: string): string {
  const L = lightnessOf(color);
  const f = lightnessOf(from);
  if (Math.abs(L - f) < SHOWS || Math.abs(onDark(L) - onDark(f)) >= SHOWS) {
    return color;
  }
  const step = L > f ? Math.min(L - f, APART) : f - L;
  return toned(color, onDark(f) + step - L);
}

/** A detail drawn `dL` darker than the part it lies on, kept `apart` from it. */
export function stepOn(fill: string, dL: number): string {
  return apart(toned(fill, -dL), fill);
}

/**
 * The lit side of a dark part, as flat illustration draws it: a band of
 * its light along its top, `depth` deep, inside its shape. The part is
 * drawn again inside itself in light, and once more in its own tone a
 * little lower, so only the band along its top is left lit. It shows a
 * dark body's top against the dark ground; on a light one it reads as
 * sheen. Its marks are keyed `part` within a group keyed `key`, so they
 * belong to the part they light.
 */
export function litBand(
  key: string,
  part: string,
  shape: P.Path,
  place: { readonly at?: Vec; readonly rotate?: number },
  tones: Tones,
  depth: number,
  /**
   * The degrees the part is turned in its frame, so its band still
   * lies along its top as drawn: a bone pointing down is lit along its
   * side that faces up.
   */
  turned = 0,
): Element {
  const a = (turned * Math.PI) / 180;
  return group({ key }, [
    group({ key: part, clip: shape, ...place }, [
      path(shape, { key: "light", fill: tones.lit, stroke: null }),
      path(shape, {
        key: "rest",
        at: [-depth * libm.sin(a), -depth * libm.cos(a)],
        fill: tones.base,
        stroke: null,
      }),
    ]),
  ]);
}

/**
 * The color of a line drawn on a fill, a brow, a wing's bar, a lock of
 * hair: the fill's own hue much darker, or on a dark fill, lighter,
 * so it shows on it either way.
 */
export function inkOn(fill: string): string {
  return isDark(fill) ? mix(fill, RIM, 0.42) : mix(fill, "#140f0c", 0.55);
}

// ----- The cartoon line -------------------------------------------------------

/**
 * How far the silhouette's line reaches outside the figure, and how
 * wide its lines inside are, when an outline is given, in the frame's
 * units: each is a pen (`Style.pen`), the same weight however large a
 * story draws the figure. A cartoon's line is heaviest round the whole
 * shape and light where one part crosses another.
 */
export const SILHOUETTE = 0.042;
export const INTERIOR = 0.016;

/**
 * A part filled, its outline none unless the author gave one, and then
 * the thin line inside the figure (its silhouette is drawn apart).
 */
export function painted(
  outline: string | undefined,
): (fill: string, extra?: Opts) => Opts {
  return (fill, extra = {}) =>
    outline === undefined
      ? { fill, stroke: null, ...extra }
      : { fill, stroke: outline, width: 0, pen: INTERIOR, ...extra };
}

/** A line drawn alone at least this wide is a part of the body, a limb or a tail. */
const LIMB = 0.06;

/**
 * The figure's silhouette in `color`: each solid part again, widened by
 * `reach` all round, as one group to draw under the figure, so the
 * line shows only round the whole shape. Parts keep their keys, so a
 * part named in a lesson takes its share of the line. Thin lines (a
 * whisker, a brow), see-through marks and what is clipped inside a part
 * add nothing.
 */
export function silhouette(
  parts: readonly Element[],
  color: string,
  reach = SILHOUETTE,
): Element {
  return group({ key: "silhouette" }, silhouetteOf(parts, color, reach));
}

/** The parts of a silhouette, for a figure whose line has more in it than they. */
export function silhouetteOf(
  parts: readonly Element[],
  color: string,
  reach = SILHOUETTE,
): Element[] {
  const out: Element[] = [];
  for (const el of parts) {
    if (el.opacity !== undefined && el.opacity < 0.99) {
      continue;
    }
    const place = {
      ...(el.key === undefined ? {} : { key: el.key }),
      ...(el.at === undefined ? {} : { at: el.at }),
      ...(el.rotate === undefined ? {} : { rotate: el.rotate }),
      ...(el.scale === undefined ? {} : { scale: el.scale }),
      ...(el.pivot === undefined ? {} : { pivot: el.pivot }),
    };
    if (el.kind === "group") {
      const g = el;
      if (g.clip !== undefined) {
        continue;
      }
      const inner = silhouetteOf(g.children, color, reach);
      if (inner.length > 0) {
        out.push(group(place, inner));
      }
      continue;
    }
    if (el.kind !== "path") {
      continue;
    }
    const p = el;
    const filled = p.fill !== undefined && p.fill !== null;
    if (filled) {
      out.push(
        path(p.d, {
          ...place,
          fill: color,
          stroke: color,
          width: 0,
          pen: 2 * reach,
          join: "round",
        }),
      );
    } else if (p.stroke !== null && (p.width ?? 0) >= LIMB) {
      out.push(
        path(p.d, {
          ...place,
          fill: null,
          color,
          stroke: color,
          width: p.width!,
          pen: (p.pen ?? 0) + 2 * reach,
          ...(p.cap === undefined ? {} : { cap: p.cap }),
          join: "round",
        }),
      );
    }
  }
  return out;
}

/** A box mirrored about x = 0, for a figure facing left. */
export function mirrored(
  b: readonly [number, number, number, number],
): [number, number, number, number] {
  return [-b[2], b[1], -b[0], b[3]];
}
