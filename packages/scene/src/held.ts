/**
 * The library's true colors held off the ground they are painted on. A
 * plan's tones keep above a floor that shows on the dark ground and
 * under a ceiling that shows on white (`tonesOf`), but a color written
 * as it is, a black claw or a white petal, had nothing to hold it
 * there, and where such a part met the bare ground it was lost on one
 * ground or the other. A body plan draws in true colors, which the
 * light theme leaves as they are, and its palette was written once for
 * both grounds; so every plan's drawing is marked `held` (`heldIn`, as
 * the evaluator renders it), and each theme paints a held true color
 * against its own ground alone, in Oklab lightness alone, keeping its
 * hue. An author's own `trueColor` means the color as written in both
 * themes, and is painted so; if it is lost, the contrast warnings say
 * so in words. A white petal stays white on the dark ground, where
 * it cannot be lost, and a black claw stays black on white; only the
 * ground that would lose a part moves it.
 *
 * On white, the lights are pressed under the ceiling in order: from a
 * knee as far under the ceiling as white is over it, every lightness up
 * to white is scaled into the band between the knee and the ceiling. A
 * clamp would make a white petal and its paler-than-ceiling veins one
 * color; pressed, they keep half their step and the veins still show.
 * On the dark ground a color under the floor is raised to it. No hold
 * there can keep every step: the palette's own shades sit at the floor,
 * so pressing the darks in order would flatten every dark animal's
 * shading, and a clamp is the lesser loss. A patch of the dark
 * ground's own color is the ground showing through, as behind a
 * magnified inset, and is left as it is.
 */

import { CEILING, FLOOR } from "./anatomy.ts";
import type { RGBA } from "./color.ts";
import type { Element, Rendered } from "./element.ts";
import { BACKGROUND, fromOklab, parseColor, toOklab } from "./color.ts";

const GROUND = parseColor(BACKGROUND);

/** Where the lights start to be pressed under the ceiling on white. */
const KNEE = 2 * CEILING - 1;

/** A lightness held off the theme's ground, or the same where it needs no hold. */
function lightness(L: number, light: boolean): number {
  if (light) {
    return L > KNEE ? KNEE + ((L - KNEE) * (CEILING - KNEE)) / (1 - KNEE) : L;
  }
  return L < FLOOR ? FLOOR : L;
}

function holder(light: boolean): (c: RGBA) => RGBA {
  const seen = new Map<string, RGBA>();
  return (c) => {
    const key = c.join(",");
    const known = seen.get(key);
    if (known !== undefined) {
      return known;
    }
    const [L, a, b] = toOklab(c);
    const to = lightness(L, light);
    const out =
      to !== L && !c.every((v, k) => k === 3 || Math.abs(v - GROUND[k]!) < 1e-3)
        ? fromOklab([to, a, b])
        : null;
    const held: RGBA =
      out === null
        ? c
        : [
            Math.min(1, Math.max(0, out[0])),
            Math.min(1, Math.max(0, out[1])),
            Math.min(1, Math.max(0, out[2])),
            c[3],
          ];
    seen.set(key, held);
    return held;
  };
}

const ON_DARK = holder(false);
const ON_LIGHT = holder(true);

/**
 * A true color as it is painted on a theme's ground: raised to the
 * palette's floor on the dark one, pressed under its ceiling on white.
 */
export function trueColorOn(light: boolean): (c: RGBA) => RGBA {
  return light ? ON_LIGHT : ON_DARK;
}

/**
 * Whether a component's drawing is held: a body plan's, which names a
 * species, or a name retired into one. The plans' parts are species
 * data, which the engine starts without, so the component says so.
 */
export function isHeld(comp: {
  readonly presets?: string;
  readonly held?: boolean;
}): boolean {
  return comp.presets !== undefined || comp.held === true;
}

const marked = new WeakMap<object, Rendered>();

/**
 * A drawing whose true colors are held off each theme's ground: its
 * top elements marked `held`, the same object for the same drawing.
 */
export function heldIn(r: Rendered): Rendered {
  if (r === null || r === undefined || r === false) {
    return r;
  }
  const known = marked.get(r);
  if (known !== undefined) {
    return known;
  }
  let out: Rendered;
  if (Array.isArray(r)) {
    out = (r as readonly Rendered[]).map(heldIn);
  } else {
    const e = r as Element;
    out =
      e.kind === "image" || e.kind === "raster" || e.kind === "use"
        ? e
        : { ...e, held: true };
  }
  marked.set(r, out);
  return out;
}
