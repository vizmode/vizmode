/**
 * A Plot's curve labels, and its legend (#196).
 *
 * A curve that ends at the axes' right edge is labeled beside the axes,
 * level with its end, as a line chart labels its lines. The room there
 * is held in the plot's box from the start, as wide as its widest
 * label, so the box is the same in every frame and never pushes its
 * neighbors. A curve that ends inside the axes is labeled there, to the
 * right of its end where there is room, else above, below or to the
 * left, at the nearest height no stroke runs through. Labels that would
 * overlap stack in the order of their curves' ends, and none stands
 * past another labeled curve's end where there is room, with a short
 * leader to its end once it has had to move off it. A stack too tall
 * for the room beside the axes is laid out inside. A curve's
 * "labelSide" fixes its side, inside, and "labelAt" gives its label a
 * place of its own. A Plot's "legend" lists the labeled curves in a key
 * in a corner instead.
 *
 * As Callouts do (#189), the layout is made once, in the plot at rest
 * (`RenderContext.steady`), and kept as each label's offset from its
 * curve's end. In each frame a label stands at that offset from the end
 * as drawn, so it follows its curve, and the stack is kept in the order
 * chosen at rest. While an animate moves a param, the offsets travel
 * from those at rest where the param sets out to those where it lands,
 * and a label whose stack, or the way it keeps clear of its end, differs
 * between the two fades out and back in rather than jumping.
 */

import type { RenderContext } from "./component.ts";
import { group, line, path, text } from "./draw.ts";
import type { Element, PathElement } from "./element.ts";
import type { Box, Vec } from "./geometry.ts";
import { intersects } from "./geometry.ts";
import type { Path } from "./path.ts";
import * as P from "./path.ts";

/** Where a curve's label stands from the curve's end. */
export const LABEL_SIDES = ["right", "left", "above", "below"] as const;
export type LabelSide = (typeof LABEL_SIDES)[number];

/** The corners a legend may take, in the order one is tried. */
export const LEGEND_CORNERS = [
  "top left",
  "top right",
  "bottom left",
  "bottom right",
] as const;
export type LegendCorner = (typeof LEGEND_CORNERS)[number];

const SIZE = 0.3;
/** How far a label stands off its curve's end. */
const GAP = 0.14;
/** The clearance a label keeps from what it must not touch. */
const CLEAR = 0.05;
/** How much of another curve may cross a label before the check says so. */
const OVER = 0.08;
/** How far inside the axes' edges labels and the legend keep. */
const INSET = 0.06;
/** How far a label may stand from its end before a leader shows... */
const LEADER_FROM = 0.24;
/** ...and from where the leader shows in full, so it never pops in. */
const LEADER_FULL = 0.34;
/** How far right of the axes the labels beside them stand. */
const GUTTER_GAP = 0.2;
/** How near the axes' right edge an end is to be labeled beside them. */
const EDGE = 0.1;
/** The legend's swatch of each curve, and the room after it. */
const SWATCH = 0.42;
const SWATCH_GAP = 0.12;
/** How far the legend keeps inside the axes, beyond the inset. */
const LEGEND_MARGIN = 0.1;

/** What a curve entry says of its label. */
export interface LabeledCurve {
  readonly label?: string | undefined;
  readonly labelSide?: LabelSide | undefined;
  readonly labelAt?: readonly [number, number] | undefined;
}

export interface PlotLabels {
  readonly entries: readonly LabeledCurve[];
  /** The curves as drawn, `f<i>`, in the plot's own coordinates. */
  readonly curves: readonly PathElement[];
  /** What a label must not touch: the axes, their words, the bars. */
  readonly solid: readonly Element[];
  /**
   * More it must not touch, as boxes: the points' dots and labels,
   * measured only when labels are laid out.
   */
  readonly blocks: () => readonly Box[];
  /** The plot's lines, which a label keeps off as it keeps off curves. */
  readonly lines: readonly PathElement[];
  readonly width: number;
  readonly height: number;
  /** A point in the plot's x and y to its own coordinates. */
  readonly map: (x: number, y: number) => Vec;
  readonly legend: boolean | LegendCorner | undefined;
  /** How the author names entry i: "f[1]", or "f" for a lone curve. */
  readonly name: (i: number) => string;
  readonly ctx: RenderContext;
}

/**
 * The labels of a Plot's labeled curves, each a group keyed `f<i>-label`
 * holding its words and any leader, or the legend that lists them.
 */
export function plotLabels(p: PlotLabels): Element[] {
  const { ctx } = p;
  const labeled = p.entries.flatMap((e, i) =>
    e.label === undefined ? [] : [i],
  );
  if (labeled.length === 0) {
    return [];
  }
  const rect: Box = {
    x0: -p.width / 2 + INSET,
    y0: -p.height / 2 + INSET,
    x1: p.width / 2 - INSET,
    y1: p.height / 2 - INSET,
  };
  // A label given a place of its own is one the others keep clear of.
  const pinned: Element[] = [];
  const env = lazyEnv(p, pinned);
  if (p.legend !== undefined && p.legend !== false) {
    for (const i of labeled) {
      const e = p.entries[i]!;
      for (const prop of ["labelSide", "labelAt"] as const) {
        if (e[prop] !== undefined) {
          ctx.warn(
            `"legend" lists the curves' labels in a key, so ${p.name(i)}'s "${prop}" is ignored; leave out one or the other`,
            "legend",
          );
        }
      }
    }
    return [legendOf(p, labeled, rect, env)];
  }
  // The room right of the axes where labels of curves that end at the
  // right edge stand, beside their ends, as a line chart labels its
  // lines. It is held in the plot's box whenever a label might stand
  // there, as wide as the widest that might, so the box is the same in
  // every frame, whatever the params, and nothing beside it moves. A
  // stroke of no width holds it, drawing nothing.
  const room = labeled
    .filter((i) => {
      const e = p.entries[i]!;
      return e.labelSide === undefined && e.labelAt === undefined;
    })
    .map((i) => measure(p.entries[i]!.label!, ctx).w);
  const gutter = room.length === 0 ? undefined : p.width / 2 + GUTTER_GAP;
  const held: Element[] =
    gutter === undefined
      ? []
      : [
          line([p.width / 2, 0], [gutter + Math.max(...room), 0], {
            key: "label-room",
            width: 0,
          }),
        ];
  const items: Item[] = [];
  for (const i of labeled) {
    const e = p.entries[i]!;
    const curve = p.curves[i]!;
    const color = curve.color ?? "ink";
    const measured = measure(e.label!, ctx);
    if (e.labelAt !== undefined) {
      const [x, y] = p.map(e.labelAt[0], e.labelAt[1]);
      const outside =
        !(Math.abs(x) <= p.width / 2 + 1e-9) ||
        !(Math.abs(y) <= p.height / 2 + 1e-9);
      if (outside) {
        ctx.warn(
          `${p.name(i)}'s "labelAt" [${e.labelAt.join(", ")}] lies outside the plot's x and y ranges, so its label is kept inside the edge; give a point within them`,
          "f",
        );
      }
      const x0 = within(x - measured.w / 2, rect.x0, rect.x1 - measured.w);
      const cy = within(y, rect.y0 + measured.h / 2, rect.y1 - measured.h / 2);
      pinned.push(drawLabel(`f${i}`, e.label!, color, measured, x0, cy));
      continue;
    }
    const d = curve.d;
    const last = typeof d === "string" ? undefined : d.at(-1)?.pts;
    if (last === undefined || last.length < 2) {
      // Nothing of the curve is drawn, so there is no end to label.
      continue;
    }
    items.push({
      key: `f${i}`,
      i,
      label: e.label!,
      color,
      end: [last.at(-2)!, last.at(-1)!],
      edge: last.at(-2)! >= p.width / 2 - EDGE,
      ...measured,
      ...(e.labelSide === undefined ? {} : { side: e.labelSide }),
    });
  }
  if (items.length === 0) {
    return [...held, ...pinned];
  }
  const choose = () => layOut(items, rect, env(), gutter);
  let layout = ctx.steady("labels", choose, travelLayout);
  if (items.some((it) => !layout.placed.has(it.key))) {
    // A curve drawn now that drew nothing at rest is laid out with the
    // rest as they are now.
    layout = choose();
  }
  if (layout.crowded.length > 0) {
    const names = layout.crowded.map(
      (key) => `"${items.find((it) => it.key === key)?.label ?? key}"`,
    );
    ctx.warn(
      `the curve labels ${listed(names)} do not fit one above another inside the plot, so they overlap; give the Plot "legend": true, which lists them in a key, or make it taller`,
      "f",
    );
  }
  const over = layout.over.filter((key) => !layout.crowded.includes(key));
  if (over.length > 0) {
    const one = over.length === 1;
    const names = over.map(
      (key) => `"${items.find((it) => it.key === key)?.label ?? key}"`,
    );
    ctx.warn(
      `the curve ${one ? "label" : "labels"} ${listed(names)} ${one ? "sits" : "sit"} over a curve, for want of room by ${one ? "its curve's end" : "their curves' ends"}; give the Plot "legend": true, which lists the curves in a key, or the curve a "labelAt": [x, y] in the open`,
      "f",
    );
  }
  return [...held, ...pinned, ...placeNow(items, layout, rect, gutter)];
}

/** A label's words as measured: their size, and where they sit from `at`. */
interface Measured {
  readonly w: number;
  readonly h: number;
  /** The left edge of the words' box, from `at`. */
  readonly bx: number;
  /** The middle of the words' box, from `at`. */
  readonly mid: number;
}

function measure(label: string, ctx: RenderContext): Measured {
  const own = ctx.measure(
    text(label, { size: SIZE, align: "left", valign: "middle" }),
  );
  return {
    w: own.x1 - own.x0,
    h: own.y1 - own.y0,
    bx: own.x0,
    mid: (own.y0 + own.y1) / 2,
  };
}

/** A label to place at its curve's end, as the curve is drawn now. */
interface Item extends Measured {
  /** Whether its curve ends at the axes' right edge. */
  readonly edge: boolean;
  readonly key: string;
  readonly i: number;
  readonly label: string;
  readonly color: string;
  readonly end: Vec;
  /** The side the author gave, which the layout keeps. */
  readonly side?: LabelSide;
}

/**
 * Where a label stands, as laid out at rest: its side, and the offset
 * from its curve's end to the left edge of its words' box (dx) and to
 * the box's middle (dy).
 */
interface Placement {
  readonly side: LabelSide;
  readonly dx: number;
  readonly dy: number;
  /**
   * The ways its words keep clear of its end: wholly above it, below
   * it, or beyond it, right of it, where its curve does not run.
   */
  readonly clear: readonly Clear[];
  /** Whether it stands beside the axes, right of them, at `gutter`. */
  readonly gutter?: true;
  /** How much it shows on its way to another side or place, 0 to 1. */
  readonly fade?: number;
}

type Clear = "above" | "below" | "beyond";

/** The ways a box keeps clear of a point; see `Placement.clear`. */
function clearOf(b: Box, end: Vec): Clear[] {
  return [
    ...(b.y0 >= end[1] - 1e-9 ? (["above"] as const) : []),
    ...(b.y1 <= end[1] + 1e-9 ? (["below"] as const) : []),
    ...(b.x0 >= end[0] - 1e-9 ? (["beyond"] as const) : []),
  ];
}

/**
 * Whether a label may travel straight from one place to the other: if
 * both keep clear of its end the same way, so does every place between,
 * and it never crosses its curve at the end. Two places over the curve,
 * on the same side, may too.
 */
function alike(a: Placement, b: Placement): boolean {
  if (a.gutter !== b.gutter) {
    return false;
  }
  return (
    a.clear.some((c) => b.clear.includes(c)) ||
    (a.clear.length === 0 && b.clear.length === 0 && a.side === b.side)
  );
}

interface Layout {
  readonly placed: ReadonlyMap<string, Placement>;
  /**
   * Labels stacked one above another, by key, lowest first: in each
   * frame they are kept apart in this order, and in no other.
   */
  readonly groups: readonly (readonly string[])[];
  /** Labels whose stack does not fit inside the plot. */
  readonly crowded: readonly string[];
  /** Labels set over another curve or a line, for want of room. */
  readonly over: readonly string[];
}

/**
 * A layout as an animate carries the plot from one state at rest to
 * another. A stack the same at both ends, each of its labels keeping
 * clear of its end the same way at both (`alike`), is kept: each
 * label's offset travels straight from the one to the other, and the
 * stack is kept apart in its order all the way. So is a stack of
 * labels none of which the plot had where it set out, as curves drawn
 * from nothing, which keep the order where they land; each sets out
 * from the right of its end, where a label leads a curve being drawn,
 * and travels to where it lands. Any other label fades out on the way
 * and back in where it lands: until halfway it keeps its place and
 * stack where it set out, and from then on those where it lands, so it
 * changes order, or crosses its curve, only unseen.
 */
function travelLayout(from: Layout, to: Layout, t: number): Layout {
  const LEADING: Placement = {
    side: "right",
    dx: GAP,
    dy: 0,
    clear: ["beyond"],
  };
  const before = new Set(from.groups.map((g) => g.join("\u0000")));
  const kept = to.groups.filter(
    (g) =>
      g.every((key) => !from.placed.has(key)) ||
      (before.has(g.join("\u0000")) &&
        g.every((key) => alike(from.placed.get(key)!, to.placed.get(key)!))),
  );
  const steady = new Set(kept.flat());
  const placed = new Map<string, Placement>();
  for (const [key, b] of to.placed) {
    const a = from.placed.get(key) ?? LEADING;
    if (steady.has(key)) {
      placed.set(key, {
        ...(b.gutter === undefined ? {} : { gutter: true }),
        side: b.side,
        dx: a.dx + (b.dx - a.dx) * t,
        dy: a.dy + (b.dy - a.dy) * t,
        clear: a.clear.filter((c) => b.clear.includes(c)),
      });
    } else {
      placed.set(key, { ...(t < 0.5 ? a : b), fade: Math.abs(1 - 2 * t) });
    }
  }
  const fading = (t < 0.5 ? from : to).groups
    .map((g) => g.filter((key) => placed.get(key)?.fade !== undefined))
    .filter((g) => g.length > 1);
  return {
    placed,
    groups: [...kept, ...fading],
    crowded: to.crowded,
    over: to.over,
  };
}

/** What the layout reads of the plot, made only when a layout is made. */
interface Env {
  readonly strokes: Strokes;
  /** The boxes a label must not touch, grown by the clearance. */
  readonly blocked: readonly Box[];
}

function lazyEnv(p: PlotLabels, pinned: readonly Element[]): () => Env {
  let env: Env | undefined;
  return () => {
    if (env === undefined) {
      const blocked: Box[] = [];
      const block = (el: Element) => {
        // Each part of an untransformed group is blocked on its own, so
        // the space between the axes stays open.
        if (
          el.kind === "group" &&
          el.at === undefined &&
          el.scale === undefined &&
          el.rotate === undefined
        ) {
          el.children.forEach(block);
        } else {
          blocked.push(grow(p.ctx.measure(el), CLEAR));
        }
      };
      [...p.solid, ...pinned].forEach(block);
      blocked.push(...p.blocks().map((b) => grow(b, CLEAR)));
      const owned = (el: PathElement, owner: number) =>
        typeof el.d === "string" || el.width === 0 ? [] : [{ d: el.d, owner }];
      env = {
        strokes: new Strokes([
          ...p.curves.flatMap((el, i) => owned(el, i)),
          ...p.lines.flatMap((el) => owned(el, -1)),
        ]),
        blocked,
      };
    }
    return env;
  };
}

/** One place a label may take, before the stack moves it. */
interface Candidate {
  readonly side: LabelSide;
  readonly x0: number;
  /** The middle of its box, up and down. */
  readonly cy: number;
  /**
   * How low and how high the stack may move its middle: inside the
   * axes, and short of what blocks it below and above.
   */
  readonly lo: number;
  readonly hi: number;
  /** How much less it is liked than the right of the end. */
  readonly pref: number;
  /** Whether it stands beside the axes, right of them. */
  readonly gutter?: true;
}

const PREFERENCE: Readonly<Record<LabelSide, number>> = {
  right: 0,
  above: 0.1,
  below: 0.15,
  left: 0.2,
};

/** How much further off a label beside its end may slide, into the open. */
const SLIDES = [0, 0.35, 0.7, 1.05, 1.4];

/**
 * The places a label may take. A side the author gave is kept, at the
 * end's height or just above or below it. Otherwise each side whose box
 * fits inside the axes is tried, at the height nearest the end's where
 * no curve or line runs through the box and nothing blocks it (above
 * only upward, below only downward), and at the end's own height; to
 * the right or left, also slid further off, where a fan of curves
 * leaves no room beside their ends.
 */
function candidatesOf(
  it: Item,
  rect: Box,
  env: Env,
  gutter: number | undefined,
): Candidate[] {
  const [ex, ey] = it.end;
  const lo = rect.y0 + it.h / 2;
  const hi = rect.y1 - it.h / 2;
  if (gutter !== undefined && it.edge && it.side === undefined) {
    // Beside the axes, level with its end, clear of what blocks it
    // there, as a point's label raised past the edge.
    const solid: [number, number][] = env.blocked
      .filter((b) => b.x0 < gutter + it.w && b.x1 > gutter)
      .map((b) => [b.y0, b.y1]);
    const cy = freeNear(ey, it.h / 2, lo, hi, solid, 0) ?? within(ey, lo, hi);
    return [
      {
        side: "right",
        x0: gutter,
        cy,
        ...roomAround(cy, it.h / 2, lo, hi, solid),
        pref: 0,
        gutter: true,
      },
    ];
  }
  const sides = it.side === undefined ? LABEL_SIDES : [it.side];
  const out: Candidate[] = [];
  const places = sides.flatMap((side) =>
    (side === "left" || side === "right") && it.side === undefined
      ? SLIDES.map((slide) => ({ side, slide }))
      : [{ side, slide: 0 }],
  );
  for (const { side, slide } of places) {
    let x0 =
      side === "right"
        ? ex + GAP + slide
        : side === "left"
          ? ex - GAP - slide - it.w
          : ex - it.w / 2;
    const fits = x0 >= rect.x0 - 1e-9 && x0 + it.w <= rect.x1 + 1e-9;
    if (
      !fits &&
      it.side === undefined &&
      side !== "above" &&
      side !== "below"
    ) {
      continue;
    }
    x0 = within(x0, rect.x0, rect.x1 - it.w);
    const natural =
      side === "above"
        ? ey + GAP + it.h / 2
        : side === "below"
          ? ey - GAP - it.h / 2
          : ey;
    const solid: [number, number][] = env.blocked
      .filter((b) => b.x0 < x0 + it.w && b.x1 > x0)
      .map((b) => [b.y0, b.y1]);
    const at = (side: LabelSide, cy: number, pref: number): Candidate => ({
      side,
      x0,
      cy,
      ...roomAround(cy, it.h / 2, lo, hi, solid),
      pref,
    });
    if (it.side !== undefined) {
      out.push(at(side, within(natural, lo, hi), 0));
      continue;
    }
    const taken: [number, number][] = [
      ...env.strokes
        .over(x0 - CLEAR, x0 + it.w + CLEAR)
        .map(([a, b]): [number, number] => [a - CLEAR, b + CLEAR]),
      ...solid,
    ];
    const way = side === "above" ? 1 : side === "below" ? -1 : 0;
    const pref = PREFERENCE[side] + slide;
    const cy = freeNear(natural, it.h / 2, lo, hi, taken, way);
    if (cy !== null) {
      out.push(at(side, cy, pref));
    }
    // Beside the end itself too, over the curves there but clear of
    // what blocks, where the stack can keep it near when no clear
    // height is.
    const near =
      freeNear(natural, it.h / 2, lo, hi, solid, 0) ?? within(natural, lo, hi);
    if (cy === null || Math.abs(cy - near) > 0.01) {
      out.push(at(side, near, pref));
    }
  }
  if (out.length === 0) {
    // Nowhere runs clear: above the end, inside the axes, for the
    // stack and the search to make the best of.
    out.push({
      side: "above",
      x0: within(ex - it.w / 2, rect.x0, rect.x1 - it.w),
      cy: within(ey + GAP + it.h / 2, lo, hi),
      lo,
      hi,
      pref: 1,
    });
  }
  return out;
}

/**
 * The room about `cy` for the middle of a box `half` high, from `lo` to
 * `hi`, up to the nearest of `taken` (spans of height) below and above
 * it; a span it already meets is passed over.
 */
function roomAround(
  cy: number,
  half: number,
  lo: number,
  hi: number,
  taken: readonly (readonly [number, number])[],
): { lo: number; hi: number } {
  let low = lo;
  let high = hi;
  for (const [a, b] of taken) {
    if (b + half <= cy + 1e-9) {
      low = Math.max(low, b + half);
    } else if (a - half >= cy - 1e-9) {
      high = Math.min(high, a - half);
    }
  }
  return low <= high ? { lo: low, hi: high } : { lo, hi };
}

/**
 * The height nearest `target` for the middle of a box `half` high, from
 * `lo` to `hi`, where it meets none of `taken` (spans of height): any
 * way, only up (`way` 1) or only down (-1). Null when there is none.
 */
function freeNear(
  target: number,
  half: number,
  lo: number,
  hi: number,
  taken: readonly (readonly [number, number])[],
  way: -1 | 0 | 1,
): number | null {
  if (lo > hi) {
    return null;
  }
  const spans = taken
    .map(([a, b]): [number, number] => [a - half, b + half])
    .sort((u, v) => u[0] - v[0]);
  let best: number | null = null;
  const consider = (a: number, b: number) => {
    if (b < a || (way > 0 && b < target) || (way < 0 && a > target)) {
      return;
    }
    const c = within(target, a, b);
    if (best === null || Math.abs(c - target) < Math.abs(best - target)) {
      best = c;
    }
  };
  let start = lo;
  for (const [a, b] of spans) {
    if (a > start) {
      consider(start, Math.min(a, hi));
    }
    start = Math.max(start, b);
    if (start > hi) {
      break;
    }
  }
  if (start <= hi) {
    consider(start, hi);
  }
  return best;
}

/** How many choices of places the search tries all of. */
const EXHAUSTIVE = 600;

/**
 * Lays the labels out in the plot at rest: each label of a curve ending
 * at the right edge beside the axes (at `gutter`), unless their stack
 * does not fit there, and the rest at the choice of places inside, one
 * per label, that misleads least, by `arrange`. Every choice is tried
 * when there are few; otherwise each label in turn takes its best place
 * with the others held, until none improves.
 */
function layOut(
  items: readonly Item[],
  rect: Box,
  env: Env,
  gutter: number | undefined,
): Layout {
  const beside = search(items, rect, env, gutter);
  // A stack too tall for the room beside the axes is laid out inside.
  const spill = new Set(
    items
      .filter(
        (_, k) =>
          beside.pick[k]!.gutter === true && beside.best.crowded.includes(k),
      )
      .map((it) => it.key),
  );
  const { pick, best } =
    spill.size === 0
      ? beside
      : search(
          items.map((it) => (spill.has(it.key) ? { ...it, edge: false } : it)),
          rect,
          env,
          gutter,
        );
  const placed = new Map<string, Placement>();
  items.forEach((it, k) => {
    const c = pick[k]!;
    const cy = best.cys[k]!;
    placed.set(it.key, {
      side: c.side,
      dx: c.x0 - it.end[0],
      dy: cy - it.end[1],
      clear: clearOf(
        { x0: c.x0, y0: cy - it.h / 2, x1: c.x0 + it.w, y1: cy + it.h / 2 },
        it.end,
      ),
      ...(c.gutter === undefined ? {} : { gutter: true }),
    });
  });
  return {
    placed,
    groups: best.groups.map((g) => g.map((k) => items[k]!.key)),
    crowded: best.crowded.map((k) => items[k]!.key),
    over: best.over.map((k) => items[k]!.key),
  };
}

/** The choice of places that misleads least; see `layOut`. */
function search(
  items: readonly Item[],
  rect: Box,
  env: Env,
  gutter: number | undefined,
): { pick: Candidate[]; best: ReturnType<typeof arrange> } {
  // Each label's places, best alone first.
  const lists = items.map((it, k) =>
    candidatesOf(it, rect, env, gutter)
      .map((c) => ({ c, cost: arrange([it], [c], rect, env).cost }))
      .sort((a, b) => a.cost - b.cost)
      .map(({ c }) => c),
  );
  let pick = lists.map((l) => l[0]!);
  let best = arrange(items, pick, rect, env);
  // Every choice among each label's few best places alone, as many as
  // the search affords; then each label in turn tries every place of
  // its own with the others held, until none improves.
  let few = 1;
  while (
    lists.reduce((n, l) => n * Math.min(l.length, few + 1), 1) <= EXHAUSTIVE &&
    lists.some((l) => l.length > few)
  ) {
    few++;
  }
  if (few > 1) {
    const short = lists.map((l) => l.slice(0, few));
    const count = short.reduce((n, l) => n * l.length, 1);
    const at = short.map(() => 0);
    for (let n = 0; n < count; n++) {
      // The next choice, as an odometer counts.
      for (let k = 0; k < at.length; k++) {
        at[k] = (at[k]! + 1) % short[k]!.length;
        if (at[k] !== 0) {
          break;
        }
      }
      const tried = at.map((j, k) => short[k]![j]!);
      const made = arrange(items, tried, rect, env);
      if (made.cost < best.cost - 1e-9) {
        best = made;
        pick = tried;
      }
    }
  }
  {
    for (let round = 0; round < 6; round++) {
      let better = false;
      for (let k = 0; k < items.length; k++) {
        for (const c of lists[k]!) {
          if (c === pick[k]) {
            continue;
          }
          const tried = pick.map((q, j) => (j === k ? c : q));
          const made = arrange(items, tried, rect, env);
          if (made.cost < best.cost - 1e-9) {
            best = made;
            pick = tried;
            better = true;
          }
        }
      }
      if (!better) {
        break;
      }
    }
  }
  return { pick, best };
}

/**
 * One choice of places, stacked and judged. Labels whose boxes share
 * any of their width stack one above another, in the order of their
 * curves' ends, each moved as little as keeps them apart and inside the
 * axes and, where there is room, past no other labeled curve's end:
 * above every end below its own, below every end above. The cost counts
 * what the labels then touch (a curve or line by its length inside a
 * label, less for its own curve, which still reads as its own), how far
 * each stands from its end, the curves its leader crosses, and the
 * places liked less, and dearly any stack that cannot keep to the
 * curves' ends or does not fit.
 */
function arrange(
  items: readonly Item[],
  pick: readonly Candidate[],
  rect: Box,
  env: Env,
): {
  cost: number;
  cys: number[];
  groups: number[][];
  crowded: number[];
  over: number[];
} {
  const cys = pick.map((c) => c.cy);
  const groups = stacksOf(pick, items);
  const crowded: number[] = [];
  const over: number[] = [];
  let cost = 0;
  const all = items.map((it) => it.end[1]);
  for (const g of groups) {
    const order = g;
    const ends = order.map((k) => items[k]!.end[1]);
    const hs = order.map((k) => items[k]!.h);
    const targets = order.map((k) => pick[k]!.cy);
    const lo = order.map((k) => pick[k]!.lo);
    const hi = order.map((k) => pick[k]!.hi);
    // Past no other labeled curve's end, in this stack or not: above
    // every end below its own, and below every end above it, where the
    // two ends differ.
    const loEnds = lo.map((v, j) =>
      Math.max(
        v,
        ...all.filter((e) => e < ends[j]! - 0.02).map((e) => e + 0.01),
      ),
    );
    const hiEnds = hi.map((v, j) =>
      Math.min(
        v,
        ...all.filter((e) => e > ends[j]! + 0.02).map((e) => e - 0.01),
      ),
    );
    const seps = order
      .slice(1)
      .map((_, j) => (hs[j]! + hs[j + 1]!) / 2 + CLEAR);
    // Failing that, past what blocks it, which the cost counts; failing
    // that too, crowded inside the axes.
    const inLo = hs.map((h) => rect.y0 + h / 2);
    const inHi = hs.map((h) => rect.y1 - h / 2);
    let c = stack(targets, seps, loEnds, hiEnds);
    if (c === null) {
      cost += 50;
      c = stack(targets, seps, lo, hi) ?? stack(targets, seps, inLo, inHi);
    }
    if (c === null) {
      cost += 500;
      crowded.push(...order);
      c = squeezed(targets, seps, inLo, inHi);
    }
    order.forEach((k, j) => {
      cys[k] = c[j]!;
    });
  }
  items.forEach((it, k) => {
    const c = pick[k]!;
    const b: Box = {
      x0: c.x0,
      y0: cys[k]! - it.h / 2,
      x1: c.x0 + it.w,
      y1: cys[k]! + it.h / 2,
    };
    // Words over a stroke, their own curve's or another's, are a fault,
    // and most where it runs through the body of the letters rather than
    // along the room above or below them: there a curve spoils them
    // however steeply it runs, so each one counts, and then by its
    // length.
    const crossed = env.strokes.inside(grow(b, 0.02));
    const body = env.strokes.inside({
      x0: b.x0,
      y0: b.y0 + it.h / 4,
      x1: b.x1,
      y1: b.y1 - it.h / 4,
    });
    cost += 2 * crossed.others + 3 * body.strokes + 10 * body.others;
    if (body.others > OVER) {
      over.push(k);
    }
    cost += 1000 * env.blocked.filter((o) => intersects(o, b)).length;
    const off = distance(it.end, b);
    cost += 3 * Math.max(0, off - GAP);
    if (off > LEADER_FROM) {
      // A leader across another curve is a smaller fault than words
      // over it, but a fault.
      const near: Vec = [
        within(it.end[0], b.x0, b.x1),
        within(it.end[1], b.y0, b.y1),
      ];
      cost += 1.5 * env.strokes.crossings(it.end, near, it.i);
    }
    cost += c.pref;
  });
  return { cost, cys, groups, crowded, over };
}

/**
 * The stacks of a choice: labels whose boxes share any of their width,
 * one with another, each stack in the order of its curves' ends, lowest
 * first, and in the order written where two ends meet.
 */
function stacksOf(
  pick: readonly Candidate[],
  items: readonly Item[],
): number[][] {
  const byLeft = pick
    .map((c, k) => k)
    .sort((a, b) => pick[a]!.x0 - pick[b]!.x0);
  const groups: number[][] = [];
  let reach = -Infinity;
  for (const k of byLeft) {
    const c = pick[k]!;
    if (groups.length === 0 || c.x0 > reach + CLEAR) {
      groups.push([k]);
      reach = c.x0 + items[k]!.w;
    } else {
      groups.at(-1)!.push(k);
      reach = Math.max(reach, c.x0 + items[k]!.w);
    }
  }
  return groups.map((g) =>
    g.sort((a, b) => items[a]!.end[1] - items[b]!.end[1] || a - b),
  );
}

/**
 * The heights nearest `targets` of boxes stacked lowest first, each
 * `seps` above the one before and from `lo` to `hi`: isotonic
 * regression, by pooling adjacent violators, of the targets less the
 * room below each, then held within the bounds. Null when the bounds
 * leave no room. It moves continuously with the targets, so labels
 * stacked in a fixed order never jump.
 */
export function stack(
  targets: readonly number[],
  seps: readonly number[],
  lo: readonly number[],
  hi: readonly number[],
): number[] | null {
  const n = targets.length;
  const below: number[] = [0];
  for (let j = 1; j < n; j++) {
    below.push(below[j - 1]! + seps[j - 1]!);
  }
  // In terms of z = height less the room below, the stack's order is
  // z never falling, and each bound binds every z after or before it.
  const low = lo.map((v, j) => v - below[j]!);
  const high = hi.map((v, j) => v - below[j]!);
  for (let j = 1; j < n; j++) {
    low[j] = Math.max(low[j]!, low[j - 1]!);
  }
  for (let j = n - 2; j >= 0; j--) {
    high[j] = Math.min(high[j]!, high[j + 1]!);
  }
  if (low.some((v, j) => v > high[j]! + 1e-9)) {
    return null;
  }
  const pools: { sum: number; count: number }[] = [];
  for (let j = 0; j < n; j++) {
    pools.push({ sum: targets[j]! - below[j]!, count: 1 });
    while (pools.length > 1) {
      const b = pools.at(-1)!;
      const a = pools.at(-2)!;
      if (a.sum / a.count <= b.sum / b.count) {
        break;
      }
      pools.pop();
      a.sum += b.sum;
      a.count += b.count;
    }
  }
  const z: number[] = [];
  for (const pool of pools) {
    for (let j = 0; j < pool.count; j++) {
      z.push(pool.sum / pool.count);
    }
  }
  return z.map((v, j) => within(v, low[j]!, high[j]!) + below[j]!);
}

/**
 * A stack too tall for the room: its gaps narrowed until it fits, so
 * the labels overlap, but stay inside the axes and in their order.
 */
function squeezed(
  targets: readonly number[],
  seps: readonly number[],
  lo: readonly number[],
  hi: readonly number[],
): number[] {
  const total = seps.reduce((a, b) => a + b, 0);
  const room = Math.max(0, hi.at(-1)! - lo[0]!);
  const k = total > 0 ? Math.min(1, room / total) : 1;
  const narrow = seps.map((s) => s * k);
  return (
    stack(targets, narrow, lo, hi) ??
    stack(
      targets,
      narrow,
      lo.map(() => Math.min(...lo)),
      hi.map(() => Math.max(...hi)),
    ) ??
    targets.map((t, j) => within(t, lo[j]!, hi[j]!))
  );
}

/**
 * The labels where the layout puts them from their curves' ends as
 * drawn now. Each stack the layout keeps is kept apart, in its order
 * and inside the axes, so a label follows its curve's end without
 * passing another, and without a jump, since the stacking moves
 * continuously with the ends.
 */
function placeNow(
  items: readonly Item[],
  layout: Layout,
  rect: Box,
  gutter: number | undefined,
): Element[] {
  const where = new Map<string, { x0: number; cy: number }>();
  for (const it of items) {
    const at = layout.placed.get(it.key)!;
    // Beside the axes, a label keeps to its column wherever its end goes.
    const x0 =
      at.gutter === true && gutter !== undefined
        ? gutter
        : within(it.end[0] + at.dx, rect.x0, rect.x1 - it.w);
    where.set(it.key, { x0, cy: it.end[1] + at.dy });
  }
  const byKey = new Map(items.map((it) => [it.key, it]));
  for (const g of layout.groups) {
    const keys = g.filter((key) => byKey.has(key));
    if (keys.length < 2) {
      continue;
    }
    const hs = keys.map((key) => byKey.get(key)!.h);
    const lo = hs.map((h) => rect.y0 + h / 2);
    const hi = hs.map((h) => rect.y1 - h / 2);
    const seps = keys.slice(1).map((_, j) => (hs[j]! + hs[j + 1]!) / 2 + CLEAR);
    const targets = keys.map((key) => where.get(key)!.cy);
    const c = stack(targets, seps, lo, hi) ?? squeezed(targets, seps, lo, hi);
    keys.forEach((key, j) => {
      where.get(key)!.cy = c[j]!;
    });
  }
  // A leader that runs beside a stack keeps to the side of every label
  // in it: it rises from the end beyond the stack's outer edge, then
  // turns in level with its own label.
  const reach = new Map<string, { right: number; left: number }>();
  for (const g of layout.groups) {
    const keys = g.filter((key) => byKey.has(key));
    const right = Math.max(
      ...keys.map((key) => where.get(key)!.x0 + byKey.get(key)!.w),
    );
    const left = Math.min(...keys.map((key) => where.get(key)!.x0));
    for (const key of keys) {
      reach.set(key, { right, left });
    }
  }
  return items.map((it) => {
    const at = layout.placed.get(it.key)!;
    const { x0, cy } = where.get(it.key)!;
    const label = drawLabel(
      it.key,
      it.label,
      it.color,
      it,
      x0,
      within(cy, rect.y0 + it.h / 2, rect.y1 - it.h / 2),
      it.end,
      reach.get(it.key),
    );
    return at.fade === undefined || at.fade >= 1
      ? label
      : { ...label, opacity: at.fade };
  });
}

/**
 * A label's group: its words, with a halo so they read over a line that
 * crosses them, and a leader from its curve's end once it stands off
 * the end, showing more as it stands further off. A leader to words
 * beside the end comes in level with them, past the outer edge of the
 * stack they are in (`reach`); one to words over or under the end runs
 * straight to their near edge.
 */
function drawLabel(
  key: string,
  label: string,
  color: string,
  m: Measured,
  x0: number,
  cy: number,
  end?: Vec,
  reach?: { readonly right: number; readonly left: number },
): Element {
  const b: Box = { x0, y0: cy - m.h / 2, x1: x0 + m.w, y1: cy + m.h / 2 };
  const children: Element[] = [];
  const d = end === undefined ? 0 : distance(end, b);
  if (end !== undefined && d > LEADER_FROM) {
    const [ex, ey] = end;
    let turn: Vec;
    let to: Vec;
    if (ex > b.x1) {
      turn = [within((reach?.right ?? b.x1) + 0.04, b.x1 + 0.04, ex), cy];
      to = [b.x1 + 0.04, cy];
    } else if (ex < b.x0) {
      turn = [within((reach?.left ?? b.x0) - 0.04, ex, b.x0 - 0.04), cy];
      to = [b.x0 - 0.04, cy];
    } else {
      to = [ex, ey < b.y0 ? b.y0 - 0.04 : b.y1 + 0.04];
      turn = [(ex + to[0]) / 2, (ey + to[1]) / 2];
    }
    const run = Math.hypot(turn[0] - ex, turn[1] - ey) || 1;
    const from: Vec = [
      ex + ((turn[0] - ex) / run) * 0.06,
      ey + ((turn[1] - ey) / run) * 0.06,
    ];
    children.push(
      path(P.polyline([from, turn, to]), {
        key: "leader",
        color,
        width: 0.02,
        opacity:
          0.8 * Math.min(1, (d - LEADER_FROM) / (LEADER_FULL - LEADER_FROM)),
      }),
    );
  }
  children.push(
    text(label, {
      key: "text",
      size: SIZE,
      color,
      at: [x0 - m.bx, cy - m.mid],
      align: "left",
      valign: "middle",
      halo: true,
    }),
  );
  return group({ key: `${key}-label` }, children);
}

/**
 * The legend: a key listing the labeled curves in the order written,
 * each beside a swatch of its line, in the corner given or the first of
 * top left, top right, bottom left and bottom right that no curve or
 * line crosses and nothing blocks; failing that, the one crossed least.
 * The corner is chosen at rest, and one that differs where an animate
 * sets out and lands fades from the one to the other.
 */
function legendOf(
  p: PlotLabels,
  labeled: readonly number[],
  rect: Box,
  env: () => Env,
): Element {
  const rows = labeled.map((i) => ({
    i,
    curve: p.curves[i]!,
    label: p.entries[i]!.label!,
    m: measure(p.entries[i]!.label!, p.ctx),
  }));
  const rowH = Math.max(...rows.map((r) => r.m.h)) + 0.08;
  const w = SWATCH + SWATCH_GAP + Math.max(...rows.map((r) => r.m.w));
  const h = rows.length * rowH;
  const inner = grow(rect, -LEGEND_MARGIN);
  const boxAt = (corner: LegendCorner): Box => {
    const x0 = corner.endsWith("left") ? inner.x0 : inner.x1 - w;
    const y1 = corner.startsWith("top") ? inner.y1 : inner.y0 + h;
    return { x0, y0: y1 - h, x1: x0 + w, y1 };
  };
  const corners =
    typeof p.legend === "string" ? [p.legend] : [...LEGEND_CORNERS];
  const choose = (): { corner: LegendCorner; fade?: number } => {
    const { strokes, blocked } = env();
    let best = corners[0]!;
    let least = Infinity;
    corners.forEach((corner, n) => {
      const b = boxAt(corner);
      const cost =
        10 * strokes.inside(grow(b, CLEAR)).others +
        1000 * blocked.filter((o) => intersects(o, b)).length +
        0.01 * n;
      if (cost < least) {
        least = cost;
        best = corner;
      }
    });
    return { corner: best };
  };
  const at = p.ctx.steady("legend", choose, (a, b, t) =>
    a.corner === b.corner
      ? b
      : { corner: t < 0.5 ? a.corner : b.corner, fade: Math.abs(1 - 2 * t) },
  );
  const b = boxAt(at.corner);
  const children = rows.map((r, n): Element => {
    const cy = b.y1 - (n + 0.5) * rowH;
    return group({ key: `f${r.i}` }, [
      line([b.x0, cy], [b.x0 + SWATCH, cy], {
        key: "swatch",
        color: r.curve.color ?? "ink",
        width: r.curve.width ?? 0.05,
        ...(r.curve.dash === undefined ? {} : { dash: r.curve.dash }),
      }),
      text(r.label, {
        key: "text",
        size: SIZE,
        color: "ink",
        at: [b.x0 + SWATCH + SWATCH_GAP - r.m.bx, cy - r.m.mid],
        align: "left",
        valign: "middle",
        halo: true,
      }),
    ]);
  });
  return group(
    {
      key: "legend",
      ...(at.fade === undefined || at.fade >= 1 ? {} : { opacity: at.fade }),
    },
    children,
  );
}

/**
 * The strokes of a plot's curves and lines, flattened to segments and
 * filed by x, so a label's box finds the few that pass near it.
 */
class Strokes {
  /** Each segment's x0, y0, x1, y1, one after another. */
  private readonly segs: number[] = [];
  /** The curve each segment is of, by its index; -1 for a line. */
  private readonly owners: number[] = [];
  private readonly cells = new Map<number, number[]>();
  private static readonly CELL = 0.25;

  constructor(paths: readonly { readonly d: Path; readonly owner: number }[]) {
    for (const { d, owner } of paths) {
      for (const run of sampleRuns(d)) {
        for (let k = 1; k < run.length; k++) {
          this.add(run[k - 1]!, run[k]!, owner);
        }
      }
    }
  }

  private add(a: Vec, b: Vec, owner: number): void {
    if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) {
      return;
    }
    const id = this.owners.length;
    this.segs.push(a[0], a[1], b[0], b[1]);
    this.owners.push(owner);
    const c0 = Math.floor(Math.min(a[0], b[0]) / Strokes.CELL);
    const c1 = Math.floor(Math.max(a[0], b[0]) / Strokes.CELL);
    for (let c = c0; c <= c1; c++) {
      let cell = this.cells.get(c);
      if (cell === undefined) {
        cell = [];
        this.cells.set(c, cell);
      }
      cell.push(id);
    }
  }

  /** The segments that may reach between x0 and x1, each once. */
  private near(x0: number, x1: number): number[] {
    const seen = new Set<number>();
    const c0 = Math.floor(x0 / Strokes.CELL);
    const c1 = Math.floor(x1 / Strokes.CELL);
    for (let c = c0; c <= c1; c++) {
      for (const id of this.cells.get(c) ?? []) {
        seen.add(id);
      }
    }
    return [...seen];
  }

  /**
   * How long a stretch of the strokes lies inside a box: of curve
   * `own`'s, and of every other curve's and line's, and how many other
   * curves and lines reach into it.
   */
  inside(b: Box, own = -2): { own: number; others: number; strokes: number } {
    const out = { own: 0, others: 0, strokes: 0 };
    const met = new Set<number>();
    for (const id of this.near(b.x0, b.x1)) {
      const s = this.segs;
      const length = clippedLength(
        s[id * 4]!,
        s[id * 4 + 1]!,
        s[id * 4 + 2]!,
        s[id * 4 + 3]!,
        b,
      );
      if (this.owners[id] === own) {
        out.own += length;
      } else if (length > 0) {
        out.others += length;
        met.add(this.owners[id]!);
      }
    }
    out.strokes = met.size;
    return out;
  }

  /** How many times the segment from a to b crosses a stroke not of curve `own`. */
  crossings(a: Vec, b: Vec, own = -2): number {
    let count = 0;
    const s = this.segs;
    for (const id of this.near(Math.min(a[0], b[0]), Math.max(a[0], b[0]))) {
      const c: Vec = [s[id * 4]!, s[id * 4 + 1]!];
      const d: Vec = [s[id * 4 + 2]!, s[id * 4 + 3]!];
      if (this.owners[id] !== own && cross(a, b, c, d)) {
        count++;
      }
    }
    return count;
  }

  /** The heights the strokes span between x0 and x1, a span a piece. */
  over(x0: number, x1: number): [number, number][] {
    const out: [number, number][] = [];
    for (const id of this.near(x0, x1)) {
      const s = this.segs;
      const ax = s[id * 4]!;
      const ay = s[id * 4 + 1]!;
      const bx = s[id * 4 + 2]!;
      const by = s[id * 4 + 3]!;
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1) {
        continue;
      }
      const dx = bx - ax;
      let t0 = 0;
      let t1 = 1;
      if (Math.abs(dx) > 1e-12) {
        const ta = (x0 - ax) / dx;
        const tb = (x1 - ax) / dx;
        t0 = Math.max(0, Math.min(ta, tb));
        t1 = Math.min(1, Math.max(ta, tb));
      }
      const ya = ay + (by - ay) * t0;
      const yb = ay + (by - ay) * t1;
      out.push([Math.min(ya, yb), Math.max(ya, yb)]);
    }
    return out;
  }
}

/** Whether segments ab and cd cross. */
function cross(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const side = (p: Vec, q: Vec, r: Vec) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(c, d, a) * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0;
}

/** The length of the segment from a to b inside a box: Liang-Barsky. */
function clippedLength(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  b: Box,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  const edges: readonly (readonly [number, number])[] = [
    [-dx, ax - b.x0],
    [dx, b.x1 - ax],
    [-dy, ay - b.y0],
    [dy, b.y1 - ay],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) {
        return 0;
      }
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) {
        return 0;
      }
      t0 = Math.max(t0, r);
    } else {
      if (r < t0) {
        return 0;
      }
      t1 = Math.min(t1, r);
    }
  }
  return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
}

/**
 * Points along each subpath of a path, about every tenth of a unit, a
 * run a subpath.
 */
export function sampleRuns(path: Path): Vec[][] {
  const runs: Vec[][] = [];
  for (const sub of path) {
    const p = sub.pts;
    const run: Vec[] = [[p[0]!, p[1]!]];
    for (let i = 2; i + 5 < p.length; i += 6) {
      const x0 = p[i - 2]!;
      const y0 = p[i - 1]!;
      const x3 = p[i + 4]!;
      const y3 = p[i + 5]!;
      const n = Math.min(
        50,
        Math.max(1, Math.ceil(Math.hypot(x3 - x0, y3 - y0) / 0.1)),
      );
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const e = t * t * t;
        run.push([
          a * x0 + b * p[i]! + c * p[i + 2]! + e * x3,
          a * y0 + b * p[i + 1]! + c * p[i + 3]! + e * y3,
        ]);
      }
    }
    runs.push(run);
  }
  return runs;
}

/** Points along a path, about every tenth of a unit, to test boxes against. */
export function samplePath(path: Path): Vec[] {
  return sampleRuns(path).flat();
}

export function grow(b: Box, by: number): Box {
  return { x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by };
}

/** How far a point lies from a box, 0 inside it. */
function distance(p: Vec, b: Box): number {
  const dx = Math.max(b.x0 - p[0], 0, p[0] - b.x1);
  const dy = Math.max(b.y0 - p[1], 0, p[1] - b.y1);
  return Math.hypot(dx, dy);
}

/** v held from lo to hi; lo when the two cross. */
function within(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** "a", "a and b", "a, b and c". */
function listed(names: readonly string[]): string {
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
