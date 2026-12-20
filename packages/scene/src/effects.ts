/**
 * Writing a mark with effects as SVG: gradients, a gradient along a
 * stroke, blur, glow and blending.
 *
 * Every renderer draws these marks through this one writer: the frame
 * writer for server frames, films and video, and the viewer in the
 * browser, which sets the result as the content of the mark's group.
 * So the browser and resvg get the same SVG and differ only in how
 * each rasterizes it, which the effects are chosen to keep alike.
 *
 * Nothing here writes an element's `opacity`. resvg composites that in
 * a layer of its own, and some combinations of those layers in a
 * nested picture panic it (notebooks/viewer.md); translucency goes on
 * the paint instead, as it does for plain marks.
 */

import type { RGBA } from "./color.ts";
import { formatColor, onLight } from "./color.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import { trueColorOn } from "./held.ts";
import { isEmpty, multiply, settle } from "./geometry.ts";
import type { Mark, MarkGradient, Stop } from "./mark.ts";
import { meanColor, stopColor } from "./mark.ts";
import type { Path } from "./path.ts";
import { isFinitePath, pathBounds, toSvgPath, transformPath } from "./path.ts";

/**
 * How a renderer shows a scene: its colors restated for the theme, and
 * whether the background is light. On a light background added light
 * cannot show, so "screen" becomes its mirror, "multiply", as the
 * theme turns light ink into dark.
 */
export interface Look {
  readonly color: (c: RGBA) => RGBA;
  readonly light: boolean;
}

/** The scene as authored, on its dark background. */
export const DARK: Look = { color: (c) => c, light: false };

/** The scene restated for a light background, as the viewer's light theme. */
export const LIGHT: Look = { color: onLight, light: true };

/**
 * How a mark's colors are painted: restated by the theme; as written,
 * for a mark that keeps its true colors (`Style.trueColor`); or as
 * written but held off the theme's ground, for the library's own
 * drawings (`Style.held`, held.ts).
 */
export type PaintMode = "restated" | "true" | "held";

/** How a mark's colors are painted. */
export function paintModeOf(mark: Mark): PaintMode {
  return mark.trueColor !== true
    ? "restated"
    : mark.held === true
      ? "held"
      : "true";
}

/** The colors a mark is painted in, by its paint mode. */
export function paintFor(mark: Mark, look: Look): (c: RGBA) => RGBA {
  const mode = paintModeOf(mark);
  return mode === "restated"
    ? look.color
    : mode === "held"
      ? trueColorOn(look.light)
      : (c) => c;
}

/**
 * True when a mark's only effects are linear or radial gradients in its
 * fill or stroke: one path, painted by gradients a renderer can keep
 * and update in place, rather than rewrite as markup every frame. A
 * shaded solid has hundreds of these, and they turn with every frame.
 */
export function gradientsOnly(m: Mark): boolean {
  return (
    !(m.blur !== undefined && m.blur > 0) &&
    !(m.glow !== undefined && m.glow > 0) &&
    m.blend === undefined &&
    m.image === undefined &&
    m.fillGradient?.kind !== "along" &&
    m.strokeGradient?.kind !== "along"
  );
}

/**
 * A blur's or glow's standard deviation, as a share of the reach the
 * author gives: a Gaussian falls to an eighth of its peak at two
 * deviations, which reads as where its edge fades out.
 */
const SIGMA = 0.5;

/**
 * Below this deviation in pixels a blur cannot be seen, and leaving it
 * out spares the renderer a layer.
 */
const MIN_SIGMA = 0.25;

/**
 * The most a glow's halo is brightened over a plain blurred copy. A
 * blur spreads a thin line's light over a wide band, so its halo would
 * barely show; a broad shape keeps its light, and brightening its halo
 * would lift its faint parts toward opaque, so a ribbon fading to clear
 * would end in a hard edge. The gain is set between by how thin the
 * drawing is against the glow.
 */
const MAX_GAIN = 3;

/** A halo's gain for a drawing `size` pixels thick under a glow of deviation `sigma`. */
function gainFor(sigma: number, size: number): number {
  return Math.max(1, Math.min(MAX_GAIN, 1 + (0.5 * sigma) / Math.max(1, size)));
}

/** How thick a filled shape is on screen: its box's smaller side. */
function thickness(b: Box): number {
  return Math.min(b.x1 - b.x0, b.y1 - b.y0);
}

/**
 * How far past its path a mark's blur and glow reach, in scene units,
 * for deciding whether any of it can show.
 */
export function effectReach(mark: Mark): number {
  return 3 * SIGMA * Math.hypot(mark.blur ?? 0, mark.glow ?? 0);
}

/**
 * Where a blur or glow's filter may reach, for a picture showing
 * `viewport`: 1.5 viewports left of it and above it, 0.75 right of it
 * and below it.
 *
 * resvg 2.6 panics (filter/composite.rs) on a filter whose region starts
 * more than twice the canvas's width or height before the canvas's
 * top-left corner, or ends more than twice past it (measured, #214): it
 * cuts the filter's layer to that box, and not the filter. These limits
 * keep a quarter short of both, whether the viewport is the canvas or a
 * tile inside it. A halo reaching further, as a glow seen close up in a
 * small region of the frame can, loses the light from further off.
 */
export function filterLimit(viewport: Box): Box {
  const w = viewport.x1 - viewport.x0;
  const h = viewport.y1 - viewport.y0;
  return {
    x0: viewport.x0 - 1.5 * w,
    y0: viewport.y0 - 1.5 * h,
    x1: viewport.x1 + 0.75 * w,
    y1: viewport.y1 + 0.75 * h,
  };
}

/**
 * One mark with effects as SVG: its defs, then what draws it. `id`
 * starts the names of its defs, so it must be unique in the document
 * the result goes into. Empty when the mark draws nothing on screen.
 * With a viewport, a blur or glow is cut to what can show, and to
 * where resvg can draw it (`filterLimit`).
 */
export function effectToSvg(
  mark: Mark,
  screen: Matrix,
  pxPerUnit: number,
  id: string,
  theme: Look = DARK,
  viewport?: Box,
): string {
  const look: Look = { ...theme, color: paintFor(mark, theme) };
  const m = multiply(screen, mark.matrix);
  const path = transformPath(mark.path, m);
  if (!isFinitePath(path)) {
    return "";
  }
  const stroked = mark.stroke !== null && mark.width > 0;
  const sw = stroked ? mark.width * pxPerUnit : 0;
  const blur = (mark.blur ?? 0) * SIGMA * pxPerUnit;
  const glow = (mark.glow ?? 0) * SIGMA * pxPerUnit;
  const bounds = pathBounds(path);
  const spread = 3 * Math.hypot(blur, glow);
  const reach = sw / 2 + spread;
  if (
    isEmpty(bounds) ||
    (viewport !== undefined &&
      (bounds.x1 + reach < viewport.x0 ||
        bounds.x0 - reach > viewport.x1 ||
        bounds.y1 + reach < viewport.y0 ||
        bounds.y0 - reach > viewport.y1))
  ) {
    return "";
  }
  let count = 0;
  const name = () => `${id}-${count++}`;
  const defs: string[] = [];
  const parts: string[] = [];
  const opacity = Math.max(0, Math.min(1, mark.opacity));
  const along =
    stroked && mark.strokeGradient?.kind === "along"
      ? mark.strokeGradient
      : undefined;

  const attrs: string[] = [];
  if (mark.fill === null) {
    attrs.push('fill="none"');
  } else {
    attrs.push(
      `fill="${paint(mark.fill, mark.fillGradient, m, look, name, defs)}"`,
    );
    if (opacity < 1) {
      attrs.push(`fill-opacity="${round(opacity)}"`);
    }
  }
  if (stroked && along === undefined) {
    attrs.push(
      `stroke="${paint(mark.stroke, mark.strokeGradient, m, look, name, defs)}"`,
      ...strokeAttrs(mark, pxPerUnit),
    );
    if (opacity < 1) {
      attrs.push(`stroke-opacity="${round(opacity)}"`);
    }
  }
  const d = toSvgPath(path, 2);
  if (mark.fill !== null || along === undefined) {
    parts.push(`<path d="${d}" ${attrs.join(" ")}/>`);
  }
  if (along !== undefined) {
    parts.push(
      alongStroke(path, mark, along, sw, pxPerUnit, opacity, look, name, defs),
    );
  }

  const wrap: string[] = [];
  if (blur >= MIN_SIGMA || glow >= MIN_SIGMA) {
    const filter = name();
    const pad = reach + 2;
    const clampTo = (v: number, lo: number, hi: number) =>
      Math.max(lo, Math.min(hi, v));
    // The region covers the drawing and its halo, cut to what can show
    // on screen, so a blur costs no more than the pixels it touches.
    let x0 = bounds.x0 - pad;
    let y0 = bounds.y0 - pad;
    let x1 = bounds.x1 + pad;
    let y1 = bounds.y1 + pad;
    if (viewport !== undefined) {
      const limit = filterLimit(viewport);
      const v = viewport;
      x0 = clampTo(x0, Math.max(v.x0 - spread, limit.x0), v.x1);
      y0 = clampTo(y0, Math.max(v.y0 - spread, limit.y0), v.y1);
      x1 = clampTo(x1, v.x0, Math.min(v.x1 + spread, limit.x1));
      y1 = clampTo(y1, v.y0, Math.min(v.y1 + spread, limit.y1));
    }
    // Outward to a hundredth: resvg rounds a region out to whole pixels,
    // so where a unit is a pixel this draws as whole units did, and a
    // region of the frame enlarged, a unit many pixels, keeps its limits.
    // Settled first, so a bound on a hundredth stays on it (#168).
    x0 = Math.floor(settle(x0 * 100)) / 100;
    y0 = Math.floor(settle(y0 * 100)) / 100;
    x1 = Math.ceil(settle(x1 * 100)) / 100;
    y1 = Math.ceil(settle(y1 * 100)) / 100;
    defs.push(
      `<filter id="${filter}" filterUnits="userSpaceOnUse" x="${x0}" y="${y0}" width="${round(x1 - x0)}" height="${round(y1 - y0)}">${filterBody(blur, glow, gainFor(glow, stroked && mark.fill === null ? sw : thickness(bounds) + sw))}</filter>`,
    );
    wrap.push(`filter="url(#${filter})"`);
  }
  if (mark.blend === "screen") {
    wrap.push(`style="mix-blend-mode:${look.light ? "multiply" : "screen"}"`);
  }
  const body =
    wrap.length === 0
      ? parts.join("")
      : parts.length === 1 && parts[0]!.startsWith("<path")
        ? parts[0]!.replace(/^<path\b/, `<path ${wrap.join(" ")}`)
        : `<g ${wrap.join(" ")}>${parts.join("")}</g>`;
  return `${defs.length === 0 ? "" : `<defs>${defs.join("")}</defs>`}${body}`;
}

/**
 * The filter's primitives. A blur softens the drawing itself. A glow
 * lights the dark around the drawing with a halo of its own light: the
 * mean of a wide blurred copy and a near one, for a bright rim close in
 * that spreads into a soft haze. (Laid one over the other, the two
 * copies would compound, and an even area's light would no longer equal
 * the area.) The halo is that light less the drawing
 * itself, and the two are added, so each pixel shows the brighter of
 * the drawing and its light. Laid under the drawing whole, the light
 * would about double its faint parts, since a faint area blurred is the
 * same faint area, and a stroke fading to clear would end in a hard
 * edge; laid under and covered, it would dim where the drawing's edge
 * half covers a pixel. This way it is nothing inside an even area,
 * faint or not, all of the blur outside, and smooth across the edge.
 * With both, the halo spreads from the softened drawing.
 */
function filterBody(blur: number, glow: number, gain: number): string {
  const b =
    blur >= MIN_SIGMA
      ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${round(blur)}" result="soft"/>`
      : "";
  const source = blur >= MIN_SIGMA ? "soft" : "SourceGraphic";
  if (glow < MIN_SIGMA) {
    return b;
  }
  const lit =
    gain > 1.01
      ? `<feComponentTransfer in="both" result="lit"><feFuncA type="linear" slope="${round(gain)}"/></feComponentTransfer>`
      : "";
  return [
    b,
    `<feGaussianBlur in="${source}" stdDeviation="${round(glow)}" result="wide"/>`,
    `<feGaussianBlur in="${source}" stdDeviation="${round(glow / 4)}" result="near"/>`,
    `<feComposite in="wide" in2="near" operator="arithmetic" k2="0.5" k3="0.5" result="${lit === "" ? "lit" : "both"}"/>`,
    lit,
    `<feComposite in="lit" in2="${source}" operator="arithmetic" k2="1" k3="-1" result="halo"/>`,
    `<feComposite in="halo" in2="${source}" operator="arithmetic" k2="1" k3="1"/>`,
  ].join("");
}

function strokeAttrs(mark: Mark, pxPerUnit: number): string[] {
  const out = [
    `stroke-width="${round(mark.width * pxPerUnit)}"`,
    `stroke-linecap="${mark.cap}"`,
    `stroke-linejoin="${mark.join}"`,
  ];
  if (mark.dash !== null && mark.dash.length > 0) {
    out.push(
      `stroke-dasharray="${mark.dash.map((v) => round(v * pxPerUnit)).join(" ")}"`,
    );
  }
  return out;
}

/**
 * A paint attribute's value: a color, or a reference to a gradient it
 * defines. `flat` is the mark's own fill or stroke, whose alpha against
 * the gradient's mean scales the gradient, so a mark fading in or out
 * fades its gradient with it.
 */
function paint(
  flat: RGBA,
  gradient: MarkGradient | undefined,
  m: Matrix,
  look: Look,
  name: () => string,
  defs: string[],
): string {
  if (gradient === undefined || gradient.kind === "along") {
    return formatColor(look.color(flat));
  }
  const k = alphaScale(flat, gradient.stops);
  const g = name();
  const t = multiply(m, gradient.matrix);
  const transform = `gradientTransform="matrix(${t.map(settle).join(" ")})"`;
  const stops = stopsSvg(gradient.stops, k, look);
  if (gradient.kind === "linear") {
    const [x1, y1] = gradient.from;
    const [x2, y2] = gradient.to;
    defs.push(
      `<linearGradient id="${g}" gradientUnits="userSpaceOnUse" ${transform} x1="${settle(x1)}" y1="${settle(y1)}" x2="${settle(x2)}" y2="${settle(y2)}">${stops}</linearGradient>`,
    );
  } else {
    const [cx, cy] = gradient.center;
    const [fx, fy] = gradient.focus;
    defs.push(
      `<radialGradient id="${g}" gradientUnits="userSpaceOnUse" ${transform} cx="${settle(cx)}" cy="${settle(cy)}" r="${settle(gradient.radius)}" fx="${settle(fx)}" fy="${settle(fy)}">${stops}</radialGradient>`,
    );
  }
  return `url(#${g})`;
}

/** The share of a gradient's own alpha a mark's paint now shows. */
export function alphaScale(flat: RGBA, stops: readonly Stop[]): number {
  const mean = meanColor(stops)[3];
  return mean <= 1e-6 ? 0 : flat[3] / mean;
}

function stopsSvg(stops: readonly Stop[], k: number, look: Look): string {
  return stops
    .map((s) => {
      const a = Math.max(0, Math.min(1, s.color[3] * k));
      return `<stop offset="${settle(s.offset)}" stop-color="${opaque(look.color(s.color))}"${a < 1 ? ` stop-opacity="${round(a)}"` : ""}/>`;
    })
    .join("");
}

function opaque(c: RGBA): string {
  return formatColor([c[0], c[1], c[2], 1]);
}

// ----- A gradient along a stroke --------------------------------------------

/** Pixels of path each piece of an along-gradient stroke covers. */
const PIECE = 4;

/**
 * The fewest pieces a stroke is cut into, however short. A piece's
 * gradient runs along its chord, so on a wide stroke that bends, its
 * inner edge reaches a little past the piece's colors and its neighbor
 * starts a little short of them: each join steps by a share of one
 * piece's change of color. With this many pieces that step is under
 * two percent of the gradient, too little to see.
 */
const MIN_PIECES = 64;

/** The most pieces one stroke is cut into. */
const MAX_PIECES = 240;

/**
 * How far each piece reaches back under the piece before it, in
 * pixels, so no seam shows where two pieces meet.
 */
const TUCK = 2;

/**
 * A stroke whose color follows its length. SVG has no such paint, so
 * the stroke is cut into short pieces, each with a linear gradient
 * from its start's color to its end's, which on a short piece runs
 * along the stroke. Pieces drawn side by side would leave a hairline
 * at each join, where two half-covered pixels let the background
 * through. So each piece instead reaches back under the one before it,
 * and is drawn first: at every join a whole piece lies beneath, and the
 * join's edge blends two colors rather than one color and the
 * background.
 *
 * Overlapping pieces cannot carry translucency, which would double in
 * the overlap. So the colors are drawn opaque, and the alpha comes
 * from a mask drawn the same way in grays, a luminance mask, whose
 * pieces may overlap freely. The mask's strokes are a pixel wider each
 * side, so the stroke's edges are softened once, by its own edge.
 */
function alongStroke(
  path: Path,
  mark: Mark,
  gradient: { readonly stops: readonly Stop[] },
  sw: number,
  pxPerUnit: number,
  opacity: number,
  look: Look,
  name: () => string,
  defs: string[],
): string {
  const line = flattenPath(path);
  const total = line.length;
  if (total <= 1e-6) {
    return "";
  }
  const k = alphaScale(mark.stroke!, gradient.stops) * opacity;
  const colorAt = (s: number): RGBA =>
    look.color(stopColor(gradient.stops, s / total));
  const alphaAt = (s: number): number =>
    Math.max(0, Math.min(1, stopColor(gradient.stops, s / total)[3] * k));
  // Pieces under a pixel long would only add work.
  const n = Math.max(
    1,
    Math.min(
      MAX_PIECES,
      Math.floor(settle(total)),
      Math.max(MIN_PIECES, Math.round(settle(total / PIECE))),
    ),
  );
  const join = `stroke-linejoin="${mark.join}"`;
  const dash =
    mark.dash !== null && mark.dash.length > 0
      ? mark.dash.map((v) => round(v * pxPerUnit)).join(" ")
      : undefined;
  const rgbs = new Set<string>();
  let translucent = false;
  for (let i = 0; i <= n; i++) {
    const s = (total * i) / n;
    rgbs.add(opaque(colorAt(s)));
    translucent ||= alphaAt(s) < 0.999;
  }
  const colors: string[] = [];
  const grays: string[] = [];
  if (rgbs.size === 1) {
    // One color along its length: the stroke is drawn whole, with its
    // own caps and dashes, and only its alpha needs the pieces.
    colors.push(
      `<path d="${toSvgPath(path, 2)}" fill="none" stroke="${[...rgbs][0]!}" stroke-width="${round(sw)}" stroke-linecap="${mark.cap}" ${join}${dash === undefined ? "" : ` stroke-dasharray="${dash}"`}/>`,
    );
  }
  for (let i = n; i >= 1; i--) {
    const s0 = (total * (i - 1)) / n;
    const s1 = (total * i) / n;
    const piece = line.slice(Math.max(0, s0 - (i === 1 ? 0 : TUCK)), s1);
    const loop = line.loopStart(s1);
    const wrapped = loop === undefined ? "" : line.slice(loop, loop + TUCK);
    const d = piece + wrapped;
    if (d === "") {
      continue;
    }
    const p0 = line.at(s0);
    const p1 = line.at(s1);
    const dashAttrs =
      dash === undefined
        ? ""
        : ` stroke-dasharray="${dash}" stroke-dashoffset="${round(Math.max(0, s0 - (i === 1 ? 0 : TUCK)))}"`;
    if (rgbs.size > 1) {
      const g = name();
      defs.push(ramp(g, p0, p1, opaque(colorAt(s0)), opaque(colorAt(s1))));
      colors.push(
        `<path d="${d}" fill="none" stroke="url(#${g})" stroke-width="${round(sw)}" stroke-linecap="butt" ${join}${dashAttrs}/>`,
      );
    }
    if (translucent) {
      const g = name();
      defs.push(ramp(g, p0, p1, gray(alphaAt(s0)), gray(alphaAt(s1))));
      grays.push(
        `<path d="${d}" fill="none" stroke="url(#${g})" stroke-width="${round(sw + 2)}" stroke-linecap="butt" ${join}${dashAttrs}/>`,
      );
    }
  }
  if (rgbs.size > 1 && mark.cap !== "butt" && dash === undefined) {
    for (const end of line.ends()) {
      colors.push(cap(end, sw / 2, mark.cap, opaque(colorAt(end.s))));
      if (translucent) {
        grays.push(cap(end, sw / 2 + 1, mark.cap, gray(alphaAt(end.s))));
      }
    }
  } else if (translucent && mark.cap !== "butt" && dash === undefined) {
    for (const end of line.ends()) {
      grays.push(cap(end, sw / 2 + 1, mark.cap, gray(alphaAt(end.s))));
    }
  }
  if (!translucent) {
    return colors.join("");
  }
  const b = pathBounds(path);
  const pad = sw / 2 + 4;
  const mask = name();
  // Whole units, outward, settled first as a filter's region is.
  const x = Math.floor(settle(b.x0 - pad));
  const y = Math.floor(settle(b.y0 - pad));
  defs.push(
    `<mask id="${mask}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${Math.ceil(settle(b.x1 + pad)) - x}" height="${Math.ceil(settle(b.y1 + pad)) - y}">${grays.join("")}</mask>`,
  );
  // WebKit masks the pieces of a masked group one by one, so their
  // overlaps would show twice as opaque, a stripe at every join, unless
  // they are first drawn together in a group of their own; isolating
  // the inner group makes it do so. resvg and Chrome draw it the same
  // either way.
  return `<g mask="url(#${mask})"><g style="isolation:isolate">${colors.join("")}</g></g>`;
}

/** A linear gradient between two points in user space. */
function ramp(id: string, p0: Vec, p1: Vec, c0: string, c1: string): string {
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(p0[0])}" y1="${round(p0[1])}" x2="${round(p1[0])}" y2="${round(p1[1])}"><stop offset="0" stop-color="${c0}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`;
}

/** A gray whose luminance is `a`, for a luminance mask. */
function gray(a: number): string {
  return formatColor([a, a, a, 1]);
}

/** Where an open run of the stroke ends, and the way out of it. */
interface End {
  readonly at: Vec;
  /** A unit vector pointing out of the stroke, past its end. */
  readonly out: Vec;
  /** The distance along the whole stroke. */
  readonly s: number;
}

/**
 * A cap drawn as its own shape, since the pieces end square: half a
 * disc or half a square beyond the end, reaching a pixel and a half
 * back into the stroke so it meets it without a seam.
 */
function cap(
  end: End,
  r: number,
  kind: "round" | "square",
  color: string,
): string {
  const [x, y] = end.at;
  const [ox, oy] = end.out;
  const nx = -oy;
  const ny = ox;
  const back = 1.5;
  const bx = x - ox * back;
  const by = y - oy * back;
  const p = (u: number, v: number) => `${round(u)} ${round(v)}`;
  if (kind === "square") {
    return `<path d="M${p(bx + nx * r, by + ny * r)}L${p(x + nx * r + ox * r, y + ny * r + oy * r)}L${p(x - nx * r + ox * r, y - ny * r + oy * r)}L${p(bx - nx * r, by - ny * r)}Z" fill="${color}"/>`;
  }
  return `<path d="M${p(bx + nx * r, by + ny * r)}L${p(x + nx * r, y + ny * r)}A${round(r)} ${round(r)} 0 0 0 ${p(x - nx * r, y - ny * r)}L${p(bx - nx * r, by - ny * r)}Z" fill="${color}"/>`;
}

/**
 * A path flattened to polylines on screen, measured by length, so it
 * can be cut into pieces of a given length and points found along it.
 */
interface Flat {
  readonly length: number;
  /** SVG path data for the stretch from `s0` to `s1`. */
  slice(s0: number, s1: number): string;
  at(s: number): Vec;
  /**
   * Where a closed run starts, when one ends at `s`: a piece ending
   * there wraps round under the run's first piece.
   */
  loopStart(s: number): number | undefined;
  ends(): End[];
}

/** Pixels per straight piece when flattening a curve. */
const FLATNESS = 2;

function flattenPath(path: Path): Flat {
  interface Run {
    readonly xs: number[];
    readonly ys: number[];
    /** Distance along the whole path at each point. */
    readonly ss: number[];
    readonly closed: boolean;
  }
  const runs: Run[] = [];
  let s = 0;
  for (const sub of path) {
    const p = sub.pts;
    const xs = [p[0]!];
    const ys = [p[1]!];
    const ss = [s];
    for (let i = 2; i + 5 < p.length; i += 6) {
      const x0 = xs[xs.length - 1]!;
      const y0 = ys[ys.length - 1]!;
      const hull =
        Math.hypot(p[i]! - x0, p[i + 1]! - y0) +
        Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!) +
        Math.hypot(p[i + 4]! - p[i + 2]!, p[i + 5]! - p[i + 3]!);
      const steps = Math.max(1, Math.min(64, Math.ceil(hull / FLATNESS)));
      for (let j = 1; j <= steps; j++) {
        const t = j / steps;
        const u = 1 - t;
        const x =
          u * u * u * x0 +
          3 * u * u * t * p[i]! +
          3 * u * t * t * p[i + 2]! +
          t * t * t * p[i + 4]!;
        const y =
          u * u * u * y0 +
          3 * u * u * t * p[i + 1]! +
          3 * u * t * t * p[i + 3]! +
          t * t * t * p[i + 5]!;
        s += Math.hypot(x - xs[xs.length - 1]!, y - ys[ys.length - 1]!);
        xs.push(x);
        ys.push(y);
        ss.push(s);
      }
    }
    if (sub.closed) {
      s += Math.hypot(xs[0]! - xs[xs.length - 1]!, ys[0]! - ys[ys.length - 1]!);
      xs.push(xs[0]!);
      ys.push(ys[0]!);
      ss.push(s);
    }
    if (xs.length > 1) {
      runs.push({ xs, ys, ss, closed: sub.closed });
    }
  }
  const length = s;
  const pointIn = (r: Run, at: number): Vec => {
    let lo = 0;
    let hi = r.ss.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (r.ss[mid]! <= at) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const span = r.ss[hi]! - r.ss[lo]!;
    const k = span <= 0 ? 0 : (at - r.ss[lo]!) / span;
    return [
      r.xs[lo]! + (r.xs[hi]! - r.xs[lo]!) * k,
      r.ys[lo]! + (r.ys[hi]! - r.ys[lo]!) * k,
    ];
  };
  return {
    length,
    slice(s0, s1) {
      const out: string[] = [];
      for (const r of runs) {
        const a = Math.max(s0, r.ss[0]!);
        const b = Math.min(s1, r.ss[r.ss.length - 1]!);
        if (b <= a) {
          continue;
        }
        const pts: Vec[] = [pointIn(r, a)];
        for (let i = 0; i < r.ss.length; i++) {
          if (r.ss[i]! > a && r.ss[i]! < b) {
            pts.push([r.xs[i]!, r.ys[i]!]);
          }
        }
        pts.push(pointIn(r, b));
        out.push(
          `M${pts.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}`,
        );
      }
      return out.join("");
    },
    at(at) {
      for (const r of runs) {
        if (at <= r.ss[r.ss.length - 1]!) {
          return pointIn(r, Math.max(at, r.ss[0]!));
        }
      }
      const r = runs[runs.length - 1]!;
      return [r.xs[r.xs.length - 1]!, r.ys[r.ys.length - 1]!];
    },
    loopStart(at) {
      const r = runs.find(
        (r) => r.closed && Math.abs(r.ss[r.ss.length - 1]! - at) < 1e-6,
      );
      return r?.ss[0];
    },
    ends() {
      const out: End[] = [];
      for (const r of runs) {
        if (r.closed) {
          continue;
        }
        const last = r.xs.length - 1;
        out.push({
          at: [r.xs[0]!, r.ys[0]!],
          out: unit(r.xs[0]! - r.xs[1]!, r.ys[0]! - r.ys[1]!),
          s: r.ss[0]!,
        });
        out.push({
          at: [r.xs[last]!, r.ys[last]!],
          out: unit(
            r.xs[last]! - r.xs[last - 1]!,
            r.ys[last]! - r.ys[last - 1]!,
          ),
          s: r.ss[last]!,
        });
      }
      return out;
    },
  };
}

function unit(x: number, y: number): Vec {
  const l = Math.hypot(x, y);
  return l === 0 ? [1, 0] : [x / l, y / l];
}

function round(v: number): number {
  return Math.round(settle(v) * 100) / 100;
}
