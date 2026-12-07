/**
 * Interpolating between two frames' marks, matched by key.
 *
 * A mark present in both frames morphs: its outline is aligned once and
 * interpolated, its transform blends through rotation and scale, and its
 * paint blends in a perceptual color space. A mark only in the first
 * frame leaves; a mark only in the second arrives. How it arrives
 * depends on the change's entrance: fading, drawing its stroke on,
 * growing from its center, or writing glyph by glyph.
 */

import type { Entrance } from "./beat.ts";
import type { RGBA } from "./color.ts";
import { lerpColor } from "./color.ts";
import type { Matrix } from "./geometry.ts";
import type { Vec } from "./geometry.ts";
import {
  apply,
  invert,
  lerp,
  lerpMatrix,
  meanScale,
  multiply,
  rotate,
  scale,
  transformBox,
  translate,
} from "./geometry.ts";
import type { Clip, Layer, Mark, MarkGradient, RasterData } from "./mark.ts";
import { HALO_SUFFIX, haloOf, moveMark } from "./mark.ts";
import { HALO_WIDTH } from "./flatten.ts";
import { cropAlong, lerpGradient } from "./gradient.ts";
import type { Aligned } from "./morph.ts";
import { alignPaths, lerpAligned } from "./morph.ts";
import type { Path } from "./path.ts";
import {
  pathBounds,
  pathLength,
  pointAt,
  rect as rectPath,
  trimPath,
} from "./path.ts";
import { editDistance } from "./suggest.ts";

// Where it was before the timeline needed it without the rest of this.
export { ease } from "./ease.ts";

/** Remembers aligned outline pairs, so a morph aligns once, not per frame. */
export class MorphCache {
  readonly #pairs = new WeakMap<Path, WeakMap<Path, Aligned>>();

  aligned(a: Path, b: Path): Aligned {
    let inner = this.#pairs.get(a);
    if (inner === undefined) {
      inner = new WeakMap();
      this.#pairs.set(a, inner);
    }
    let pair = inner.get(b);
    if (pair === undefined) {
      pair = alignPaths(a, b);
      inner.set(b, pair);
    }
    return pair;
  }
}

/** One mark morphing into another at progress `t`. */
export function morphMark(
  a: Mark,
  b: Mark,
  t: number,
  cache: MorphCache,
): Mark {
  if (t <= 0) {
    return a;
  }
  if (t >= 1) {
    return b;
  }
  const path =
    a.path === b.path ? b.path : lerpAligned(cache.aligned(a.path, b.path), t);
  const clip = morphClips(a.clip, b.clip, t, cache);
  const {
    clip: _,
    fillGradient: _f,
    strokeGradient: _s,
    blur: _b,
    glow: _g,
    layers: _l,
    ...rest
  } = b;
  return {
    ...rest,
    ...(clip === undefined ? {} : { clip }),
    path,
    matrix: sameMatrix(a.matrix, b.matrix)
      ? b.matrix
      : lerpMatrix(a.matrix, b.matrix, t),
    fill: lerpPaint(a.fill, b.fill, t),
    stroke: lerpPaint(a.stroke, b.stroke, t),
    width: lerp(a.width, b.width, t),
    opacity: lerp(a.opacity, b.opacity, t),
    ...morphLayers(a.layers, b.layers, t),
    ...morphEffects(a, b, t),
    ...(a.raster === undefined || b.raster === undefined
      ? {}
      : { raster: mixRasters(a.raster, b.raster, t) }),
  };
}

/**
 * A raster on its way to another: cell by cell when the two have the
 * same grid, so a field changing its formula or colormap dissolves into
 * the new one; otherwise the new one from halfway, since cells of two
 * grids do not pair. Colors mix as the picture's bytes, as a renderer
 * would mix one image fading over the other.
 */
function mixRasters(a: RasterData, b: RasterData, t: number): RasterData {
  if (a === b || a.pixels === b.pixels) {
    return b;
  }
  if (a.cols !== b.cols || a.rows !== b.rows) {
    return t < 0.5 ? a : b;
  }
  const pixels = new Uint8Array(b.pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = Math.round(a.pixels[i]! + (b.pixels[i]! - a.pixels[i]!) * t);
  }
  return { ...b, pixels };
}

/**
 * The layers of a morphing mark, their opacities blended, so a node
 * fading to an opacity fades as one picture all the way. Layers that
 * differ in which they are, as when a node joins a layout, change over
 * halfway; the mark's own opacity blends throughout.
 */
function morphLayers(
  a: readonly Layer[] | undefined,
  b: readonly Layer[] | undefined,
  t: number,
): { layers?: readonly Layer[] } {
  if (a === b) {
    return b === undefined ? {} : { layers: b };
  }
  const same =
    a !== undefined &&
    b !== undefined &&
    a.length === b.length &&
    a.every((l, i) => l.id === b[i]!.id);
  if (!same) {
    const layers = t < 0.5 ? a : b;
    return layers === undefined ? {} : { layers };
  }
  // Unchanged, they stay the list the node's other marks share.
  if (b.every((l, i) => l.opacity === a[i]!.opacity)) {
    return { layers: b };
  }
  return {
    layers: b.map((l, i) =>
      l.opacity === a[i]!.opacity
        ? l
        : { id: l.id, opacity: lerp(a[i]!.opacity, l.opacity, t) },
    ),
  };
}

/**
 * The gradients, blur and glow of a morphing mark, blended; none when
 * neither side has them, so a plain mark stays plain.
 */
function morphEffects(a: Mark, b: Mark, t: number): Partial<Mark> {
  const out: {
    fillGradient?: MarkGradient;
    strokeGradient?: MarkGradient;
    blur?: number;
    glow?: number;
  } = {};
  const fill = lerpGradient(a.fillGradient, a.fill, b.fillGradient, b.fill, t);
  if (fill !== undefined) {
    out.fillGradient = fill;
  }
  const stroke = lerpGradient(
    a.strokeGradient,
    a.stroke,
    b.strokeGradient,
    b.stroke,
    t,
  );
  if (stroke !== undefined) {
    out.strokeGradient = stroke;
  }
  if (a.blur !== undefined || b.blur !== undefined) {
    out.blur = lerp(a.blur ?? 0, b.blur ?? 0, t);
  }
  if (a.glow !== undefined || b.glow !== undefined) {
    out.glow = lerp(a.glow ?? 0, b.glow ?? 0, t);
  }
  return out;
}

/**
 * The clips of a morphing mark: each pair of clips at the same depth
 * morphs as outlines do. A mark that gains or loses a clip keeps the
 * clip it has for the whole morph, so the morph never shows what is
 * hidden at the end where the clip is.
 */
function morphClips(
  a: readonly Clip[] | undefined,
  b: readonly Clip[] | undefined,
  t: number,
  cache: MorphCache,
): readonly Clip[] | undefined {
  if (a === b || a === undefined) {
    return b;
  }
  if (b === undefined || a.length !== b.length) {
    return b ?? a;
  }
  return b.map((cb, i) => {
    const ca = a[i]!;
    if (ca.path === cb.path && sameMatrix(ca.matrix, cb.matrix)) {
      return cb;
    }
    return {
      key: cb.key,
      path:
        ca.path === cb.path
          ? cb.path
          : lerpAligned(cache.aligned(ca.path, cb.path), t),
      matrix: lerpMatrix(ca.matrix, cb.matrix, t),
    };
  });
}

function sameMatrix(m: Matrix, n: Matrix): boolean {
  return m.every((v, i) => v === n[i]);
}

/** Paint that blends, fading in or out when one side has none. */
function lerpPaint(a: RGBA | null, b: RGBA | null, t: number): RGBA | null {
  if (a === null && b === null) {
    return null;
  }
  const from = a ?? [b![0], b![1], b![2], 0];
  const to = b ?? [a![0], a![1], a![2], 0];
  return lerpColor(from, to, t);
}

/**
 * A mark arriving at progress `t`. `index` and `count` place it among
 * the marks of the same change, so a written formula appears glyph by
 * glyph rather than all at once.
 */
/**
 * The natural entrance for a mark when the beat names none: glyphs are
 * written, bare strokes are drawn, filled shapes fade in.
 */
export function autoEntrance(m: Mark): Entrance {
  if (m.glyph !== undefined || m.halo === true) {
    return "write";
  }
  return m.fill === null ? "draw" : "fade";
}

export function enterMark(
  m: Mark,
  t: number,
  style: Entrance | "auto",
  index = 0,
  count = 1,
): Mark | null {
  if (style === "auto") {
    return enterMark(m, t, autoEntrance(m), index, count);
  }
  if (t >= 1) {
    return m;
  }
  if (t <= 0 || style === "none") {
    return style === "none" && t > 0 ? m : null;
  }
  switch (style) {
    case "fade":
      return { ...m, opacity: m.opacity * t };
    case "grow": {
      const b = pathBounds(m.path);
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      const k = Math.max(1e-3, t);
      const g = multiply(
        translate(cx, cy),
        multiply(scale(k), translate(-cx, -cy)),
      );
      return {
        ...m,
        matrix: multiply(m.matrix, g),
        opacity: m.opacity * Math.min(1, t * 2),
      };
    }
    case "draw":
      return drawOn(m, t);
    case "roll":
      // Up from below into place, as an odometer's digit turns in.
      return rolled(m, -(1 - t), t);
    case "write": {
      // Each mark starts a little after the one before and draws over
      // the larger part of the change, so the whole reads left to right.
      const span = count <= 1 ? 1 : 0.6;
      const offset = count <= 1 ? 0 : (index / (count - 1)) * (1 - span);
      const local = (t - offset) / span;
      if (local <= 0) {
        return null;
      }
      return drawOn(m, local);
    }
  }
}

/** A mark leaving at progress `t`: the reverse of arriving. */
export function exitMark(
  m: Mark,
  t: number,
  style: Entrance | "auto",
  index = 0,
  count = 1,
): Mark | null {
  if (style === "roll") {
    // On up and out of sight, as the digit before a new one does.
    if (t >= 1) {
      return null;
    }
    return rolled(m, Math.max(0, t), 1 - Math.max(0, t));
  }
  // Leaving is quieter than arriving: what was written or drawn fades.
  const s = style === "auto" ? "fade" : style === "write" ? "draw" : style;
  return enterMark(m, 1 - t, s, count - 1 - index, count);
}

/**
 * A mark rolled up by `by` of a line, from -1 below its place to 1
 * above it, at a share `shown` of its opacity. A letter rolls behind
 * a window the height of its line, as an odometer's digits do, so it
 * never crosses the lines above and below it; anything else rolls its
 * own height, unclipped.
 */
function rolled(m: Mark, by: number, shown: number): Mark {
  const b = pathBounds(m.path);
  const own = transformBox(m.matrix, b);
  // A halo rolls with its letter, by the letter's size, which its
  // stroke's width gives.
  const size =
    m.textSize ?? (m.halo === true ? m.width / HALO_WIDTH : undefined);
  // A letter of text rolls through its line: a whole line's height, so
  // it is out of sight before its line's neighbor comes into it.
  const slot = size === undefined ? undefined : m.slot;
  const distance =
    size === undefined
      ? Math.max(0.05, own.y1 - own.y0)
      : slot !== undefined
        ? (slot[1] - slot[0]) * meanScale(m.matrix)
        : ROLL * size;
  const out = {
    ...m,
    matrix: multiply(translate(0, distance * by), m.matrix),
    opacity: m.opacity * shown,
  };
  if (size === undefined) {
    return out;
  }
  // The window, in the letter's own coordinates where it rests: as wide
  // as the letter and a little over, and as tall as its line, from the
  // line's descent to its ascent, so a rolling letter never shows in
  // the line above or below, nor in another text's. A letter with no
  // line, as TeX sets, has a line's height about its middle. A halo
  // shares its letter's window.
  const unit = size / Math.max(1e-9, meanScale(m.matrix));
  const cy = (b.y0 + b.y1) / 2;
  const [y0, y1] = slot ?? [cy - (ROLL / 2) * unit, cy + (ROLL / 2) * unit];
  const window: Clip = {
    key: `${m.halo === true ? haloOf(m.key) : m.key}/roll`,
    path: rectPath(b.x0 - 0.1 * unit, y0, b.x1 - b.x0 + 0.2 * unit, y1 - y0),
    matrix: m.matrix,
  };
  return { ...out, clip: [...(m.clip ?? []), window] };
}

/** How far a letter rolls, and how tall its window is, in ems. */
const ROLL = 1.1;

/**
 * Draws a mark on: its outline traced by a stroke over the first part
 * of the progress, its fill fading in over the rest, the way a hand
 * would ink a shape and then fill it.
 */
function drawOn(m: Mark, t: number): Mark | null {
  if (t >= 1) {
    return m;
  }
  const trace = Math.min(1, t / 0.7);
  const fillIn = Math.max(0, (t - 0.5) / 0.5);
  const path = trimPath(m.path, trace);
  if (path.length === 0) {
    return null;
  }
  // A gradient along the stroke stays where it lies on the whole
  // stroke: the part drawn so far shows its own share of the colors.
  const along: Partial<Mark> =
    m.strokeGradient?.kind === "along" ? cropAlong(m, trace) : {};
  if (m.fill === null) {
    return { ...m, ...along, path };
  }
  // A filled shape with no stroke of its own is traced with a thin line
  // in its fill color, then filled.
  const crop: Partial<Mark> = fillIn > 0 ? {} : along;
  const outline = crop.stroke ?? m.stroke ?? m.fill;
  return {
    ...m,
    ...crop,
    path: fillIn > 0 ? m.path : path,
    fill:
      fillIn > 0 ? [m.fill[0], m.fill[1], m.fill[2], m.fill[3] * fillIn] : null,
    stroke: trace < 1 || m.stroke !== null ? outline : null,
    // Stroke widths are in scene units, so the trace is the same weight at any size.
    width: m.stroke !== null ? m.width : 0.012,
  };
}

/**
 * Which part of its node a mark arrives with, and how far that part has
 * got, when the parts of one node arrive one by one: a Callouts node's
 * labels, each on its own word. Undefined for a mark that arrives with
 * the change as a whole.
 */
export type Arrival = (
  m: Mark,
) => { readonly part: string; readonly t: number } | undefined;

/**
 * How each arriving mark enters: at its part's progress, or the change's
 * `t`, and in order among the marks it arrives with, so a label written
 * on its own word writes its own letters from the first.
 */
export function entries(
  arriving: readonly Mark[],
  t: number,
  arrival: Arrival | undefined,
): Map<Mark, { t: number; index: number; count: number }> {
  const groups = new Map<string, { t: number; marks: Mark[] }>();
  for (const m of arriving) {
    const a = arrival?.(m);
    const name = a === undefined ? "" : `/${a.part}`;
    const group = groups.get(name);
    if (group === undefined) {
      groups.set(name, { t: a?.t ?? t, marks: [m] });
    } else {
      group.marks.push(m);
    }
  }
  const out = new Map<Mark, { t: number; index: number; count: number }>();
  for (const group of groups.values()) {
    const order = writeOrder(group.marks);
    for (const m of group.marks) {
      out.set(m, {
        t: group.t,
        index: order.index(m),
        count: order.count,
      });
    }
  }
  return out;
}

/**
 * Each mark's place in the order a change writes or draws marks one
 * after another, and how many places there are. A halo takes its
 * letter's place rather than one of its own, so the two are traced
 * together: in places of their own, as halos are drawn before their
 * text, every halo would come and go ahead of its letter.
 */
export function writeOrder(marks: readonly Mark[]): {
  readonly index: (m: Mark) => number;
  readonly count: number;
} {
  const places = new Map<string, number>();
  for (const m of marks) {
    if (m.halo !== true) {
      places.set(m.key, places.size);
    }
  }
  return {
    index: (m) => places.get(m.halo === true ? haloOf(m.key) : m.key) ?? 0,
    count: Math.max(1, places.size),
  };
}

/**
 * Blends two frames' marks for the nodes in `nodes` at progress `t`.
 * Marks are matched by key; unmatched ones arrive or leave with
 * `style`. Order follows the target frame, with leaving marks kept
 * where they were. `inPlace` changes text letter by letter where it
 * stands, as a set with "roll" or "fade" does.
 */
export function tweenMarks(
  from: readonly Mark[],
  to: readonly Mark[],
  t: number,
  style: Entrance | "auto",
  cache: MorphCache,
  arrival?: Arrival,
  inPlace: boolean = style === "roll",
): Mark[] {
  const rewritten = rewrittenTexts(from, to);
  // Rolled text pairs its letters by place, not by key, so a digit
  // that changes rolls where it stands; the rest morph by key. Text a
  // set changes with "fade" pairs them the same way, and crossfades
  // the letters that change where they stand, rather than sliding a
  // letter that is in both to its place in the other: a word swapped
  // for another fades, with no letter passing through it.
  const rolling = new Set(inPlace ? changedTexts(from, to) : new Set<string>());
  const plans = inPlace
    ? textPlans(from, to, rolling, style === "roll")
    : new Map<string, TextPlan>();
  // A text whose lines move keeps no letter: it fades out, then in.
  const whole = new Set(rewritten);
  for (const [k, plan] of plans) {
    if (!plan.inLines) {
      whole.add(k);
    }
  }
  const rolled = inPlace ? rolledTexts(from, to, whole) : new Map<Mark, Mark>();
  const inRoll = (m: Mark) =>
    (m.glyph !== undefined || m.halo === true) && rolling.has(textOf(m.key));
  // A rewritten text's halos fade with its letters.
  const crossfades = (m: Mark) =>
    style !== "roll" &&
    (m.glyph !== undefined || m.halo === true) &&
    rewritten.has(textOf(m.key));
  const fromByKey = new Map(
    from.filter((m) => !crossfades(m) && !inRoll(m)).map((m) => [m.key, m]),
  );
  const toKeys = new Set(
    to.filter((m) => !crossfades(m) && !inRoll(m)).map((m) => m.key),
  );
  const pairedFrom = new Set(rolled.values());
  const arriving = entries(
    to.filter((m) => !fromByKey.has(m.key) && !rolled.has(m)),
    t,
    arrival,
  );
  const leaving = from.filter((m) =>
    inRoll(m) ? !pairedFrom.has(m) : !toKeys.has(m.key),
  );
  const planOf = (m: Mark) =>
    inRoll(m) ? plans.get(textOf(m.key)) : undefined;
  const out: Mark[] = [];
  const now = new Map<Mark, Mark>();
  for (const m of to) {
    const prev = rolled.get(m) ?? fromByKey.get(m.key);
    const plan = planOf(m);
    if (prev !== undefined) {
      const morphed = morphMark(
        prev,
        m,
        plan === undefined ? t : plan.at(t),
        cache,
      );
      now.set(prev, morphed);
      out.push(morphed);
    } else if (plan !== undefined) {
      const e = enterMark(m, plan.entering(t), plan.style);
      if (e !== null) {
        out.push(e);
      }
    } else {
      const entry = arriving.get(m)!;
      const e = enterMark(
        m,
        entry.t,
        crossfades(m) ? "fade" : style,
        entry.index,
        entry.count,
      );
      if (e !== null) {
        out.push(e);
      }
    }
  }
  const follow = follower(now);
  const order = writeOrder(leaving);
  for (const m of leaving) {
    const plan = planOf(m);
    const e =
      plan !== undefined
        ? exitMark(follow(m), plan.leaving(t), plan.style)
        : exitMark(
            follow(m),
            t,
            crossfades(m) ? "fade" : style,
            order.index(m),
            order.count,
          );
    if (e !== null) {
      out.push(e);
    }
  }
  return out;
}

/**
 * How one text a set changes in place plays across the change's
 * progress: `at` is the text's own progress, and `leaving` and
 * `entering` its old and new letters'. `style` is how they go and come.
 */
interface TextPlan {
  readonly style: "roll" | "fade";
  /** Whether it changes within the lines it had, or fades out and in. */
  readonly inLines: boolean;
  at(t: number): number;
  leaving(t: number): number;
  entering(t: number): number;
}

/**
 * How long the old letters of a rolling line take to go, and when the
 * new ones start, as shares of the line's roll: the old are nearly out
 * of the window before the new show at its foot, as on a split-flap
 * board, so the two lines never crowd one slot.
 */
const ROLL_OUT = 0.6;
const ROLL_IN = 0.4;

/** How far apart the texts of one node start rolling, kicker first. */
const ROLL_STAGGER = 0.12;

/**
 * The plan for each text a set changes in place. A text whose lines
 * keep their places, as many lines where they were, changes in them:
 * its letters roll through their own lines, or crossfade where they
 * stand. One whose lines move or change in number, a headline wrapping
 * to a second line and pushing the line below it down, has no lines in
 * common to change in: its old words fade out before the new fade in,
 * so neither crosses the other, nor a neighbor that moved. Rolled
 * texts start one after another from the top, a little apart.
 */
function textPlans(
  from: readonly Mark[],
  to: readonly Mark[],
  texts: ReadonlySet<string>,
  roll: boolean,
): Map<string, TextPlan> {
  const linesOf = (marks: readonly Mark[], k: string): string[] => {
    const out = new Set<string>();
    for (const m of marks) {
      if (
        m.glyph !== undefined &&
        m.slot !== undefined &&
        textOf(m.key) === k
      ) {
        const a = apply(m.matrix, 0, m.slot[0]);
        const b = apply(m.matrix, 0, m.slot[1]);
        out.add(`${a[1].toFixed(4)}:${b[1].toFixed(4)}`);
      }
    }
    return [...out].sort();
  };
  const top = (k: string): number => {
    let y = -Infinity;
    for (const m of to) {
      if (m.glyph !== undefined && textOf(m.key) === k) {
        y = Math.max(y, transformBox(m.matrix, pathBounds(m.path)).y1);
      }
    }
    return y;
  };
  const order = [...texts].sort((a, b) => top(b) - top(a));
  const kept = new Set(
    order.filter((k) => {
      const before = linesOf(from, k);
      return before.length > 0 && before.join() === linesOf(to, k).join();
    }),
  );
  // Only texts that roll in their lines start one after another; those
  // that fade out and in do it together, every old word gone before any
  // new one shows, since the new may lie where another's old did.
  const rollers = roll ? order.filter((k) => kept.has(k)) : [];
  const n = rollers.length;
  const step = n > 1 ? Math.min(ROLL_STAGGER, 0.4 / (n - 1)) : 0;
  const span = 1 - step * (n - 1);
  const out = new Map<string, TextPlan>();
  for (const k of order) {
    if (!kept.has(k)) {
      out.set(k, {
        style: "fade",
        inLines: false,
        at: clamp01,
        leaving: (t) => clamp01(t * 2),
        entering: (t) => clamp01(t * 2 - 1),
      });
    } else if (roll) {
      const i = rollers.indexOf(k);
      const at = (t: number) => clamp01((t - i * step) / span);
      out.set(k, {
        style: "roll",
        inLines: true,
        at,
        leaving: (t) => clamp01(at(t) / ROLL_OUT),
        entering: (t) => clamp01((at(t) - ROLL_IN) / (1 - ROLL_IN)),
      });
    } else {
      out.set(k, {
        style: "fade",
        inLines: true,
        at: clamp01,
        leaving: clamp01,
        entering: clamp01,
      });
    }
  }
  return out;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

/**
 * The text elements, by key, drawn on both sides with strings that
 * differ: those whose letters roll.
 */
function changedTexts(from: readonly Mark[], to: readonly Mark[]): Set<string> {
  const before = textStrings(from);
  const after = textStrings(to);
  const out = new Set<string>();
  for (const [k, was] of before) {
    const now = after.get(k);
    if (now !== undefined && now !== was) {
      out.add(k);
    }
  }
  return out;
}

/**
 * For text that changes and rolls, its new letters paired with the old
 * letters in the same places that are the same letter, which stay and
 * morph to where they now sit: "$05" to "$08" keeps "$" and "0" and
 * rolls the last digit. A letter with no such partner rolls in, and one
 * left without rolls out. The texts in `whole` keep none: in a text
 * rewritten, most of its letters new, a letter that happens to be the
 * same in the same place, the "h" of "The" and "What", would stand
 * while the words about it rolled, and a text whose lines moved has no
 * place in common with what it was.
 */
function rolledTexts(
  from: readonly Mark[],
  to: readonly Mark[],
  whole: ReadonlySet<string>,
): Map<Mark, Mark> {
  const changed = changedTexts(from, to);
  const letters = (marks: readonly Mark[]) => {
    const out = new Map<string, Mark[]>();
    for (const m of marks) {
      const k = textOf(m.key);
      if (m.glyph !== undefined && changed.has(k) && !whole.has(k)) {
        out.set(k, [...(out.get(k) ?? []), m]);
      }
    }
    return out;
  };
  const before = letters(from);
  const pairs = new Map<Mark, Mark>();
  for (const [k, now] of letters(to)) {
    const was = before.get(k) ?? [];
    now.forEach((m, i) => {
      const old = was[i];
      if (old !== undefined && old.glyph === m.glyph) {
        pairs.set(m, old);
      }
    });
  }
  // A letter's halo goes with it: paired when the letter is.
  const halos = (marks: readonly Mark[]) =>
    new Map(marks.filter((m) => m.halo === true).map((m) => [m.key, m]));
  const halosBefore = halos(from);
  const halosAfter = halos(to);
  for (const [m, old] of [...pairs]) {
    const now = halosAfter.get(`${m.key}${HALO_SUFFIX}`);
    const was = halosBefore.get(`${old.key}${HALO_SUFFIX}`);
    if (now !== undefined && was !== undefined) {
      pairs.set(now, was);
    }
  }
  return pairs;
}

/** Each text element's string, by key, as its glyph marks spell it. */
function textStrings(marks: readonly Mark[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of marks) {
    if (m.glyph !== undefined) {
      const k = textOf(m.key);
      out.set(k, (out.get(k) ?? "") + m.glyph);
    }
  }
  return out;
}

/**
 * Moves a leaving mark with its node as the node moves on. A part that
 * leaves while its node turns or travels, such as the water in a bowl
 * tipped as the water goes, would otherwise fade where it was while
 * the rest of the drawing moved away from it. It takes the motion of
 * the staying mark nearest it in the drawing, the one whose key shares
 * the longest start with its own, so it follows its own group's turn.
 * `now` maps each staying mark, as it was, to where it is.
 */
function follower(now: ReadonlyMap<Mark, Mark>): (m: Mark) => Mark {
  if (now.size === 0) {
    return (m) => m;
  }
  const staying = [...now.keys()];
  return (m) => {
    let best: Mark | undefined;
    let shared = -1;
    for (const s of staying) {
      const n = commonSegments(s.key, m.key);
      if (n > shared) {
        best = s;
        shared = n;
      }
    }
    const moved = best === undefined ? undefined : now.get(best);
    if (best === undefined || moved === undefined || moved === best) {
      return m;
    }
    if (sameMatrix(best.matrix, moved.matrix)) {
      return m;
    }
    const det =
      best.matrix[0] * best.matrix[3] - best.matrix[1] * best.matrix[2];
    if (Math.abs(det) < 1e-12) {
      return m;
    }
    return moveMark(m, multiply(moved.matrix, invert(best.matrix)));
  };
}

/** How many leading "/" segments two keys share. */
function commonSegments(a: string, b: string): number {
  const x = a.split("/");
  const y = b.split("/");
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) {
    n++;
  }
  return n;
}

/**
 * How much of a text may change and still morph letter by letter: an
 * edit distance of up to this share of the longer string. A count
 * going from 2 to 3, or a word added, morphs; most letters changing
 * would slide each letter to some other one's place, through states
 * that read as garble ("2 trian gl sfo revery frame"), so it crossfades.
 */
const REWRITE = 0.5;

/** The text element a glyph mark belongs to: its key less the glyph's. */
function textOf(key: string): string {
  return key.slice(0, key.lastIndexOf("/"));
}

/**
 * The text elements, by key, drawn on both sides whose strings differ
 * by more than REWRITE, so they crossfade instead of morphing.
 */
function rewrittenTexts(
  from: readonly Mark[],
  to: readonly Mark[],
): Set<string> {
  const before = textStrings(from);
  const after = textStrings(to);
  const out = new Set<string>();
  for (const [k, was] of before) {
    const now = after.get(k);
    if (now === undefined || now === was) {
      continue;
    }
    const longer = Math.max(was.length, now.length);
    if (editDistance(was, now) > REWRITE * longer) {
      out.add(k);
    }
  }
  return out;
}

/**
 * For a node whose props are blending: the blended frame already moves
 * what both sides draw, so those marks are taken as they are. Marks only
 * in the new frame arrive, and marks only in the old one leave.
 */
export function tweenMembership(
  from: readonly Mark[],
  to: readonly Mark[],
  t: number,
  style: Entrance | "auto",
  arrival?: Arrival,
): Mark[] {
  const fromKeys = new Set(from.map((m) => m.key));
  const toKeys = new Set(to.map((m) => m.key));
  const arriving = entries(
    to.filter((m) => !fromKeys.has(m.key)),
    t,
    arrival,
  );
  const leaving = from.filter((m) => !toKeys.has(m.key));
  const out: Mark[] = [];
  for (const m of to) {
    if (fromKeys.has(m.key)) {
      out.push(m);
    } else {
      const entry = arriving.get(m)!;
      const e = enterMark(m, entry.t, style, entry.index, entry.count);
      if (e !== null) {
        out.push(e);
      }
    }
  }
  const toByKey = new Map(to.map((m) => [m.key, m]));
  const now = new Map<Mark, Mark>();
  if (leaving.length > 0) {
    for (const m of from) {
      const moved = toByKey.get(m.key);
      if (moved !== undefined) {
        now.set(m, moved);
      }
    }
  }
  const follow = follower(now);
  const order = writeOrder(leaving);
  for (const m of leaving) {
    const e = exitMark(follow(m), t, style, order.index(m), order.count);
    if (e !== null) {
      out.push(e);
    }
  }
  return out;
}

/** How much of its line's drawing an end label takes to fade in. */
const LABEL_ARRIVAL = 0.15;

/**
 * End labels arrive with their line's drawn end. A label keyed
 * "f0-label" beside a line keyed "f0", as Plot keys a curve's label,
 * sits where the line ends once drawn. Written on with the rest of its
 * node, it was traced there, glyph outlines half drawn, while the line
 * was still drawing toward it. Here it waits until the line's drawn
 * part nears its end, then fades in whole, and leaves the same way.
 * Marks are the arriving or leaving marks of one node; `full` are the
 * same marks undrawn, in drawing order.
 */
export function carryLabels(
  marks: readonly Mark[],
  full: readonly Mark[],
): Mark[] {
  const byKey = new Map(marks.map((m) => [m.key, m]));
  const fullByKey = new Map(full.map((m) => [m.key, m]));
  // How much of a line shows, 0 to 1: its drawn length and opacity
  // against the whole line's. Undefined when there is no such line.
  const shown = (line: string): number | undefined => {
    const whole = fullByKey.get(line);
    if (whole === undefined || whole.glyph !== undefined) {
      return undefined;
    }
    const now = byKey.get(line);
    if (now === undefined) {
      return 0;
    }
    const total = pathLength(whole.path);
    const length = total <= 1e-9 ? 1 : pathLength(now.path) / total;
    const opacity = whole.opacity > 0 ? now.opacity / whole.opacity : 1;
    return Math.min(1, length) * opacity;
  };
  const out: Mark[] = [];
  for (const m of full) {
    const line = labelledLine(m.key);
    const share = line === undefined ? undefined : shown(line);
    if (share === undefined) {
      const now = byKey.get(m.key);
      if (now !== undefined) {
        out.push(now);
      }
      continue;
    }
    const k = (share - (1 - LABEL_ARRIVAL)) / LABEL_ARRIVAL;
    if (k > 0) {
      out.push({ ...m, opacity: m.opacity * Math.min(1, k) });
    }
  }
  return out;
}

/** For a mark of an element keyed "x-label", the key of its line "x". */
function labelledLine(key: string): string | undefined {
  const segments = key.split("/");
  const at = segments.findIndex((s, i) => i > 0 && /.-label$/.test(s));
  return at < 0
    ? undefined
    : [...segments.slice(0, at), segments[at]!.slice(0, -"-label".length)].join(
        "/",
      );
}

/**
 * Arrowheads ride the line as it draws. An arrow arrives or leaves as
 * separate marks: its shaft, a stroke, draws on along its path, while its
 * head, a filled shape, would only fade in where the line will end. Here
 * each head goes where its shaft's drawn part ends, turned to its
 * direction there, and a double arrow's tail to where it starts. A head
 * whose shaft has not begun is not drawn. Marks are the arriving or
 * leaving marks of one node; `full` are the same marks undrawn.
 */
export function carryHeads(
  marks: readonly Mark[],
  full: readonly Mark[],
): Mark[] {
  const byKey = new Map(marks.map((m) => [m.key, m]));
  const fullByKey = new Map(full.map((m) => [m.key, m]));
  const out: Mark[] = [];
  for (const m of marks) {
    const end = m.key.endsWith("/head")
      ? "head"
      : m.key.endsWith("/tail")
        ? "tail"
        : null;
    if (end === null) {
      out.push(m);
      continue;
    }
    const prefix = m.key.slice(0, m.key.lastIndexOf("/"));
    const whole = fullByKey.get(`${prefix}/shaft`);
    const original = fullByKey.get(m.key);
    if (whole === undefined || original === undefined) {
      out.push(m);
      continue;
    }
    const drawn = byKey.get(`${prefix}/shaft`);
    if (drawn === undefined) {
      continue;
    }
    // Where the head sits on the whole shaft, and where on the drawn part.
    const at = (mark: Mark, t: number): [Vec, number] | null => {
      const a = pointAt(mark.path, t);
      const b = pointAt(
        mark.path,
        end === "head" ? Math.max(0, t - 0.02) : Math.min(1, t + 0.02),
      );
      if (a === null || b === null) {
        return null;
      }
      const p = apply(mark.matrix, a[0], a[1]);
      const q = apply(mark.matrix, b[0], b[1]);
      return [p, Math.atan2(p[1] - q[1], p[0] - q[0])];
    };
    const was = at(whole, end === "head" ? 1 : 0);
    const now = at(drawn, end === "head" ? 1 : 0);
    if (was === null || now === null) {
      out.push(m);
      continue;
    }
    const [p0, a0] = was;
    const [p1, a1] = now;
    const move = multiply(
      translate(p1[0], p1[1]),
      multiply(rotate(a1 - a0), translate(-p0[0], -p0[1])),
    );
    out.push({
      ...original,
      matrix: multiply(move, original.matrix),
      opacity: drawn.opacity,
    });
  }
  return out;
}
