/**
 * The contrast check: a part drawn over another so close to it in color
 * that it hardly shows, as cream bones on a pink stomach lining did.
 * Text has its palette and its halo; a drawing's own colors have no
 * such care, and the session that colored a gizzard as a textbook does
 * found its bones hard to read with nothing to say so.
 *
 * A part shows by its edge: where its fill or its outline, whichever
 * stands out more, meets what lies just outside it. So it is judged
 * there, against the fills drawn before it composited over the
 * background, and only where it lies on another node's drawing: a part
 * on the bare background is the palette's concern, a coat that covers
 * what it is drawn over meets the background at its edge, not the
 * flesh beneath, and how a node's own parts set each other off, a
 * surface's cells or a figure's shading, is its author's choice.
 *
 * The measure is WCAG's ratio of relative luminance, the one behind its
 * 3:1 for the parts of a graphic one must see, with an allowance for
 * hue that WCAG leaves out: yellow-green juice on the same pink lining
 * is no lighter than the bones were, yet reads at once, because its hue
 * differs. A part counts as lost when both are small. Parts of one
 * color running together, bones in a heap, are meant to, and parts
 * faint by design, a ghost, a see-through coat, soil's specks, are left
 * alone. Parts are judged at rest and at full strength, in the colors
 * written: the light theme restates a scene's own colors, and judged
 * there, every warm drawing not marked trueColor would warn.
 */

import type { RGBA } from "./color.ts";
import { BACKGROUND, contrast, parseColor, toOklab } from "./color.ts";
import type { Box } from "./geometry.ts";
import type { Issue, Mark, NodeInfo } from "./mark.ts";
import { elementKeys } from "./parts.ts";
import type { Regions } from "./region.ts";
import { contains, outlinePoints, visible } from "./region.ts";

/**
 * Below this luminance ratio, a part's edge hardly shows unless its hue
 * differs. WCAG asks 3:1 of a graphic's parts; a figure's own shading,
 * a darker and a lighter tan, lies under that and reads, as shading
 * should, so this is the floor under which a part is lost, set from
 * the committed stories: cream bones on pink lining measure 1.5.
 */
export const FAINT_CONTRAST = 1.75;

/**
 * Colors at least this far apart in Oklab differ enough in hue or
 * lightness to be told apart, whatever their luminance: the juice on
 * the lining measures 0.18, the bones 0.13.
 */
export const FAINT_DISTANCE = 0.15;

/** Colors closer than this are one color: parts of it run together by design. */
const SAME = 0.03;

/** An outline at least this wide is the part's edge, and a line alone is judged. */
const EDGE = 0.012;

/** A line drawn alone narrower than this is a hairline, faint by design. */
const HAIRLINE = 0.03;

/** A part fainter than this, its alpha times its opacity, is faint by design. */
const SOLID = 0.6;

/** A part no larger than this across is a speck, texture or a dot, too small to judge. */
const SPECK = 0.12;

/** How far outside its outline a part's surroundings are read. */
const OUTSIDE = 0.03;

/** At most this many points along a part's edge. */
const SAMPLES = 32;

/** Components that point at parts rather than being parts. */
const POINTERS: ReadonlySet<string> = new Set([
  "Callouts",
  "Dots",
  "Notes",
  "Connector",
  "Arrow",
  "Line",
]);

/** A part's edge against what lies beside it, as the check measures it. */
interface Measured {
  readonly mark: number;
  readonly ratio: number;
  readonly distance: number;
  /** The fill it is mostly drawn over. */
  readonly over: number;
  readonly own: RGBA;
  readonly ground: RGBA;
}

/**
 * Warns where a part is drawn over another node's drawing with too
 * little contrast at its edge to be seen apart from it: one warning per
 * node and the node it lies over, naming the parts.
 */
export function lintContrast(
  marks: readonly Mark[],
  bounds: readonly Box[],
  regions: Regions,
  infos: ReadonlyMap<string, NodeInfo>,
  backdrops: ReadonlySet<string>,
  hidden: (i: number, x: number, y: number) => boolean,
  issues: Issue[],
  outlineProp: (node: string) => string | undefined = () => undefined,
): void {
  const fills: number[] = [];
  marks.forEach((m, i) => {
    if (
      m.glyph === undefined &&
      m.halo !== true &&
      m.fill !== null &&
      m.fill[3] * m.opacity > 0.05
    ) {
      fills.push(i);
    }
  });
  if (fills.length === 0) {
    return;
  }
  const rims = rimsOf(marks);
  const outlines = new Set(rims.values());
  const patched = patchesOf(marks, bounds, rims);
  const found: Measured[] = [];
  marks.forEach((m, i) => {
    const b = bounds[i]!;
    if (outlines.has(i) || !judged(m, b, infos, backdrops)) {
      return;
    }
    const under = fills.filter(
      (j) =>
        j < i &&
        bounds[j]!.x0 <= b.x1 + OUTSIDE &&
        b.x0 - OUTSIDE <= bounds[j]!.x1 &&
        bounds[j]!.y0 <= b.y1 + OUTSIDE &&
        b.y0 - OUTSIDE <= bounds[j]!.y1,
    );
    if (under.length === 0) {
      return;
    }
    const rim = rims.get(i) ?? patched.get(i);
    const measured = measure(
      m,
      i,
      rim === undefined ? undefined : marks[rim]!,
      under,
      marks,
      bounds,
      regions,
      hidden,
    );
    if (
      measured !== undefined &&
      measured.ratio < FAINT_CONTRAST &&
      measured.distance < FAINT_DISTANCE
    ) {
      found.push(measured);
    }
  });
  if (found.length === 0) {
    return;
  }
  const names = partNames(marks);
  const byPair = new Map<string, Measured[]>();
  for (const f of found) {
    const key = `${marks[f.mark]!.node}>${marks[f.over]!.node}`;
    byPair.set(key, [...(byPair.get(key) ?? []), f]);
  }
  for (const list of byPair.values()) {
    const m = marks[list[0]!.mark]!;
    const parts = [...new Set(list.map((f) => names(marks[f.mark]!)))];
    const unders = [...new Set(list.map((f) => names(marks[f.over]!)))];
    const under =
      unders.length <= 3
        ? quoteAll(unders)
        : `${quoteAll(unders.slice(0, 2))} and ${unders.length - 2} more parts of "${marks[list[0]!.over]!.node}"`;
    // The colors named are a typical part's, not the faintest corner's.
    const sorted = [...list].sort((a, b) => a.ratio - b.ratio);
    const worst = sorted[Math.floor(sorted.length / 2)]!;
    const shown =
      parts.length <= 4
        ? quoteAll(parts)
        : `${quoteAll(parts.slice(0, 3))} and ${parts.length - 3} more of its parts`;
    // A drawing whose parts are outlined by a prop is fixed by it.
    const prop = outlineProp(m.node);
    const ring =
      prop === undefined
        ? "give the part an outline of a color that stands out from both"
        : `give "${m.node}" an "${prop}" that stands out from both, such as "${hex(standsOut(worst.own, worst.ground))}"`;
    issues.push({
      severity: "warning",
      node: m.node,
      message: `${shown} ${parts.length === 1 ? "is" : "are"} drawn over ${under} in a color too close to it to be seen apart (${hex(worst.own)} on ${hex(worst.ground)}, a contrast of ${worst.ratio.toFixed(1)}:1); make the part or what it lies on lighter or darker, to 3:1 or more, or ${ring}`,
      measure: {
        subject: `contrast ${m.node} over ${marks[list[0]!.over]!.node}`,
        // Many faint parts are worse than one: of the states a beat
        // shows, the warning keeps the one that loses the most.
        excess: list.reduce((sum, f) => sum + (FAINT_CONTRAST - f.ratio), 0),
      },
    });
  }
}

const GROUND: RGBA = parseColor(BACKGROUND);

/**
 * Whether a mark is a patch of the background's own color with no
 * stroke: the ground showing through, as a Table's backing hides what
 * lies beneath it, not a part to be seen apart from that.
 */
function ground(m: Mark): boolean {
  return (
    m.fill !== null &&
    (m.stroke === null || m.stroke[3] === 0 || m.width === 0) &&
    m.fill.every((v, k) => Math.abs(v - GROUND[k]!) < 1e-3)
  );
}

/** Whether a mark is a part this check judges. */
function judged(
  m: Mark,
  b: Box,
  infos: ReadonlyMap<string, NodeInfo>,
  backdrops: ReadonlySet<string>,
): boolean {
  if (
    m.glyph !== undefined ||
    m.halo === true ||
    m.image !== undefined ||
    m.raster !== undefined ||
    m.opening !== undefined ||
    backdrops.has(m.node) ||
    POINTERS.has(infos.get(m.node)?.component ?? "") ||
    Math.max(b.x1 - b.x0, b.y1 - b.y0) < SPECK ||
    ground(m)
  ) {
    return false;
  }
  const filled = m.fill !== null && m.fill[3] > 0;
  const fill = filled ? m.fill[3] * m.opacity : 0;
  const line =
    m.stroke !== null && m.width >= (filled ? EDGE : HAIRLINE)
      ? m.stroke[3] * m.opacity
      : 0;
  return Math.max(fill, line) >= SOLID;
}

/**
 * A part's edge against its surroundings: at points along its outline
 * that show,
 * the color it shows there, its outline's or its fill's, against what
 * the fills drawn before it show just outside. The median of those
 * where something is drawn, or nothing when the part lies mostly on
 * the bare background or runs together with what is beside it.
 */
function measure(
  m: Mark,
  i: number,
  rim: Mark | undefined,
  under: readonly number[],
  marks: readonly Mark[],
  bounds: readonly Box[],
  regions: Regions,
  hidden: (i: number, x: number, y: number) => boolean,
): Measured | undefined {
  const filled = m.fill !== null && m.fill[3] > 0;
  const edge = m.stroke !== null && m.stroke[3] > 0 && m.width >= EDGE;
  // What it shows at its edge: its fill, its outline, or both, a cream
  // face ringed in brown on a tawny head, which reads by its fill
  // though its ring is close to the head's color; a line alone is all
  // edge, unless a wider line beneath rims it, as a limb is drawn. It
  // is judged at full strength, as it is once it has faded in, for a
  // part on its way in is not yet meant to be seen.
  const paints = [
    ...(filled ? [m.fill] : []),
    ...(edge ? [m.stroke] : []),
    ...(rim?.stroke == null ? [] : [rim.stroke]),
  ];
  const region = filled ? regions.of(i) : null;
  const samples: {
    ratio: number;
    distance: number;
    over: number;
    ground: RGBA;
    shown: RGBA;
  }[] = [];
  const mine: typeof samples = [];
  let bare = 0;
  const outline = outlinePoints(m, SAMPLES);
  let covered = 0;
  for (const [x, y] of outline) {
    // An edge a later fill covers does not show, faint or not: bones
    // under the flesh of a whole mouse.
    if (hidden(i, x, y)) {
      covered++;
      continue;
    }
    // Beside a filled part, just outside it; along a line, beneath it.
    const probes: [number, number][] =
      region === null
        ? [[x, y]]
        : ([
            [x + OUTSIDE + m.width / 2, y],
            [x - OUTSIDE - m.width / 2, y],
            [x, y + OUTSIDE + m.width / 2],
            [x, y - OUTSIDE - m.width / 2],
          ].filter(([px, py]) => !contains(region, px!, py!)) as [
            number,
            number,
          ][]);
    for (const [px, py] of probes) {
      const beneath = under.filter(
        (j) =>
          px >= bounds[j]!.x0 &&
          px <= bounds[j]!.x1 &&
          py >= bounds[j]!.y0 &&
          py <= bounds[j]!.y1 &&
          regions.of(j) !== null &&
          contains(regions.of(j)!, px, py) &&
          visible(marks[j]!, px, py),
      );
      // What the part is judged against is another node's drawing: a
      // node's own parts abut by design, as a surface's cells or a
      // figure's shading do, and only its author knows which should
      // stand apart. Its own drawing still helps it be seen.
      if (beneath.length === 0) {
        bare++;
        continue;
      }
      const own = marks[beneath.at(-1)!]!.node === m.node;
      const ground = beneath.reduce(
        (c, j) =>
          over(c, marks[j]!.fill!, marks[j]!.fill![3] * marks[j]!.opacity),
        GROUND,
      );
      // The paint that stands out most is the one the edge is seen by.
      const seen = paints
        .map((p) => {
          const shown = over(ground, p, p[3]);
          return {
            ratio: contrast(shown, ground),
            distance: oklabDistance(shown, ground),
            shown,
          };
        })
        .reduce((x, y) =>
          y.ratio > x.ratio || (y.ratio === x.ratio && y.distance > x.distance)
            ? y
            : x,
        );
      // Where it lies on its own drawing, it counts only where it
      // stands out, as a pore on a nucleus's bright rim does; where it
      // matches, it is one shape with what it lies on.
      if (own) {
        if (seen.distance >= SAME) {
          mine.push({ ...seen, over: beneath.at(-1)!, ground });
        }
        continue;
      }
      samples.push({ ...seen, over: beneath.at(-1)!, ground });
    }
  }
  // Mostly on the bare background, or mostly covered, a bone's tip
  // poking out of a pellet: not what this check judges.
  if (
    samples.length < 3 ||
    bare > samples.length ||
    covered > (2 * outline.length) / 3
  ) {
    return undefined;
  }
  const all = [...samples, ...mine].sort((p, q) => p.ratio - q.ratio);
  const mid = all[Math.floor(all.length / 2)]!;
  if (mid.distance < SAME || mine.includes(mid)) {
    return undefined;
  }
  return {
    mark: i,
    ratio: mid.ratio,
    distance: mid.distance,
    over: mid.over,
    own: mid.shown,
    ground: mid.ground,
  };
}

/**
 * Rims drawn under a part: the same path, of the same node, drawn
 * before it and stroked wider than it, as a figure's limbs and tails
 * are drawn, a wide line under a narrower one, and a rig's bones, each
 * shape stroked under its fill. The pair is one part, and what shows of
 * the rim is the part's edge, so the part is judged by whichever of the
 * two stands out more, and the rim is not judged apart from it: a tan
 * leg's darker edge on a dark ground is lost, and the leg reads by its
 * tan. Returns the rim of each part that has one, by mark index.
 */
function rimsOf(marks: readonly Mark[]): Map<number, number> {
  const shapes = new Map<string, number[]>();
  marks.forEach((m, i) => {
    if (m.glyph === undefined) {
      const key = `${m.node}|${m.matrix.join(",")}|${m.path
        .map((sub) => `${sub.closed ? "z" : ""}${sub.pts.join(",")}`)
        .join(";")}`;
      shapes.set(key, [...(shapes.get(key) ?? []), i]);
    }
  });
  const stroked = (m: Mark): number =>
    m.stroke !== null && m.stroke[3] > 0 ? m.width : 0;
  const rims = new Map<number, number>();
  for (const same of shapes.values()) {
    for (const [n, i] of same.entries()) {
      // The narrower drawn after, nearest first: what it rims.
      const rimmed = same
        .slice(n + 1)
        .find((j) => stroked(marks[j]!) < stroked(marks[i]!));
      if (rimmed !== undefined && !rims.has(rimmed)) {
        rims.set(rimmed, i);
      }
    }
  }
  return rims;
}

/** A light and a dark to ring a part with: a paper white and a near black. */
const RINGS: readonly RGBA[] = [parseColor("#f4efe6"), parseColor("#1a1614")];

/** Of the rings, the one that stands out more from both colors. */
function standsOut(part: RGBA, ground: RGBA): RGBA {
  const least = (c: RGBA) => Math.min(contrast(c, part), contrast(c, ground));
  return RINGS.reduce((a, b) => (least(b) > least(a) ? b : a));
}

/**
 * Fills that patch a seam in an outlined part of their own drawing: a
 * fill with no outline, in the color of an outlined part of the same
 * node drawn before it and overlapping it, as a snout's fill is laid
 * over where the snout's outline meets the head. It is one shape with
 * that part, which shows by its outline, so the patch is judged with
 * that outline too: once given an outline that stands out, a dark
 * animal's snout was still said to be lost by the sliver of its patch.
 * Returns, by mark index, the part whose outline each patch takes.
 */
function patchesOf(
  marks: readonly Mark[],
  bounds: readonly Box[],
  rims: ReadonlyMap<number, number>,
): Map<number, number> {
  const patches = new Map<number, number>();
  // The outlined parts each patch may take, by node, in drawing order:
  // a patch looks back through its own node's alone, not every mark
  // drawn before it, which a long Code block's glyphs made millions.
  const outlined = new Map<string, number[]>();
  marks.forEach((o, j) => {
    if (o.fill !== null && o.stroke !== null && o.width >= EDGE) {
      const list = outlined.get(o.node);
      if (list === undefined) {
        outlined.set(o.node, [j]);
      } else {
        list.push(j);
      }
    }
  });
  marks.forEach((m, i) => {
    if (
      m.fill === null ||
      m.fill[3] === 0 ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0) ||
      rims.has(i)
    ) {
      return;
    }
    const b = bounds[i]!;
    const own = outlined.get(m.node) ?? [];
    // The first of them drawn at or after this patch.
    let lo = 0;
    let hi = own.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (own[mid]! < i) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    for (let k = lo - 1; k >= 0; k--) {
      const j = own[k]!;
      const o = marks[j]!;
      const c = bounds[j]!;
      if (
        o.fill !== null &&
        oklabDistance(o.fill, m.fill) < SAME &&
        c.x0 <= b.x1 &&
        b.x0 <= c.x1 &&
        c.y0 <= b.y1 &&
        b.y0 <= c.y1
      ) {
        patches.set(i, j);
        return;
      }
    }
  });
  return patches;
}

/** `top` laid over `under` at `a`, as opaque paint. */
function over(under: RGBA, top: RGBA, a: number): RGBA {
  return [
    under[0] + (top[0] - under[0]) * a,
    under[1] + (top[1] - under[1]) * a,
    under[2] + (top[2] - under[2]) * a,
    1,
  ];
}

function oklabDistance(a: RGBA, b: RGBA): number {
  const p = toOklab(a);
  const q = toOklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

function hex(c: RGBA): string {
  return `#${c
    .slice(0, 3)
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/**
 * Names for marks as parts: "meal.skull" for the bone of the skull, the
 * key a mark is drawn under, or its group's when the same key recurs
 * under several groups of the node, as each bone's "bone" does.
 */
function partNames(marks: readonly Mark[]): (m: Mark) => string {
  const parents = new Map<string, Set<string>>();
  for (const m of marks) {
    const keys = elementKeys(m);
    const leaf = keys.at(-1);
    if (leaf !== undefined) {
      const k = `${m.node}/${leaf}`;
      parents.set(k, (parents.get(k) ?? new Set()).add(keys.at(-2) ?? ""));
    }
  }
  return (m: Mark) => {
    const keys = elementKeys(m);
    const leaf = keys.at(-1);
    if (leaf === undefined) {
      return m.node;
    }
    const shared = (parents.get(`${m.node}/${leaf}`)?.size ?? 0) > 1;
    const name = shared && keys.length > 1 ? keys.at(-2)! : leaf;
    return `${m.node}.${name}`;
  };
}

function quoteAll(names: readonly string[]): string {
  const q = names.map((n) => `"${n}"`);
  return q.length <= 1
    ? (q[0] ?? "")
    : `${q.slice(0, -1).join(", ")} and ${q.at(-1)!}`;
}
