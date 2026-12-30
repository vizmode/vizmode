/**
 * Callouts: labels for the parts of a drawing, as an anatomy figure
 * labels them. Each label sits outside the drawing, beside the part it
 * names, and a leader line runs from the part to it.
 *
 * One node lays out a whole set of labels, rather than each label being
 * a node of its own, because labels must avoid each other, and only
 * something that sees all of them can. Each label goes on the side of
 * the drawing its part lies toward, level with the part. The labels on
 * one side then keep the order of their parts, top to bottom or left to
 * right, and move apart as little as they can until none overlap, so
 * leaders do not cross one another. Adding a label with set slides its
 * neighbors on that side to make room, and only those.
 *
 * Labels stand off what the figure draws, not its layout box, which a
 * component may declare far larger than its drawing, and they keep off
 * every other node near the figure, such as a slider beside it. A
 * leader leaves its part where it finds a clear way out: it does not
 * run through another part of the drawing, a filled shape or a heavy
 * stroke, nor across another label's leader, and it ends where its
 * part shows, not on another part drawn over it. Where the place a label
 * is first given would mislead, the labels try their other places, every
 * side, slid along it, inside the figure and the nearest clear spot, and
 * keep the layout that misleads least.
 *
 * Where each label stands is laid out once, from the drawing at rest,
 * and only its leader's end follows its part from frame to frame: a
 * drawing a clock jitters would otherwise shake its labels, and one an
 * animate carries would have them jump. At rest is with every clock at
 * its start; while an animate runs, labels travel from their places at
 * rest where it sets out to those where it lands.
 *
 * A label may name several parts, as one "two slits" names both, with
 * a leader to each: fanned from one point on the way to the label, or,
 * for parts in a row along its side, a comb with a tooth square to
 * each, whichever misleads less. Or it may name a point with no part of
 * its own, the middle of a loop, and stand off the drawing around it.
 */

import type { RGBA } from "./color.ts";
import {
  BACKGROUND,
  INK,
  LIGHT_BACKGROUND,
  contrast,
  onLight,
  parseColor,
} from "./color.ts";
import type { CameraView, Ink, InkMark, RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import {
  CAPTION_ROOM,
  EDGE_ROOM,
  RUN_ON,
  STACKED,
  STROKE_STEP,
  DOT as SPECK,
  glyphSamples,
  inWords,
  isOpen,
  liningOf,
  throughLetters,
  wordBox,
} from "./lint.ts";
import { RenderError } from "./flatten.ts";
import type { BadgeGround, PartShown } from "./badge.ts";
import {
  AMID_CELLS,
  BADGE_HIDES,
  badgeGround,
  badgeCovers,
  badgeCoversPiece,
  boxShown,
  partShown,
  hidesParts,
  isGround,
  longRun,
  runsUnder,
} from "./badge.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, IDENTITY, intersects, isEmpty, union } from "./geometry.ts";
import {
  HEAVY,
  SKIM,
  SKIM_RUN,
  LEAST_DOT,
  ON_EDGE,
  ROUND,
  anchorPart,
  crossings,
  edgeHit,
  coversLeader,
  hiddenRow,
  hidesAt,
  encloses,
  holdsStart,
  inked,
  inkedRow,
  inside,
  insideAny,
  isSolid,
  isSpeck,
  longWayOut,
  outlineMarks,
  outlineRead,
  runAlong,
  shownRuns,
} from "./outline.ts";
import type { Frame } from "./mark.ts";
import { markBox } from "./mark.ts";
import { chainTo, keysBelow, keysEnd, pieceName } from "./parts.ts";
import * as P from "./path.ts";
import type { Region } from "./region.ts";
import { contains, markLines, pathRings } from "./region.ts";
import { BOX_POINTS, splitPart } from "./scene.ts";
import type { Steps } from "./steps.ts";
import { InSteps, atOnce } from "./steps.ts";
import * as libm from "./libm.ts";

type Side = "left" | "right" | "above" | "below";

/** The side of its figure a label stands on. */
export type LabelSide = Side;

/**
 * What a label names: "node.part", "node.anchor" or a node; several of
 * them, one leader to each; or a point [x, y] in scene units.
 */
const targetSchema = z.union([
  z.string(),
  z.tuple([z.number(), z.number()]),
  z.array(z.string()).min(1),
]);

type Target = z.infer<typeof targetSchema>;

const labelSchema = z.object({
  /**
   * What the label names: "node.part", "node.anchor" or a node; a list
   * of them, ["slits.a", "slits.b"], for one label with a leader to
   * each; or a point [x, y] in scene units. A list or a point needs a
   * "key".
   */
  to: targetSchema,
  text: z.string(),
  /** The label's key, for focus and pulse; defaults to the part's name. */
  key: z.string().optional(),
  side: z
    .enum(["auto", "left", "right", "above", "below", "inside"])
    .default("auto"),
  color: z.string().optional(),
  /**
   * Whether the label shows: true or false, or how much, from 0 to 1,
   * usually computed from a param, {"$": "s >= 3.3"}, so labels come
   * and go with what they name as a slider moves.
   */
  show: z.union([z.boolean(), z.number()]).optional(),
  /**
   * The angle in degrees the leader meets its part at, measured from
   * the part's own length, so it holds as the part turns: 90 meets it
   * square on, 45 slanting in. For a part longer than it is wide.
   */
  approach: z.number().min(15).max(90).optional(),
  /**
   * Where on its part the leader ends, or a numbered badge sits: "edge",
   * the point of its outline nearest the label, or a point of its box.
   */
  at: z
    .enum([
      "edge",
      "center",
      "top",
      "bottom",
      "left",
      "right",
      "topLeft",
      "topRight",
      "bottomLeft",
      "bottomRight",
    ])
    .optional(),
  /**
   * Whether the label is numbered, whatever the Callouts' "numbered"
   * says: true gives it a numbered badge and a line in a legend beside
   * the drawing, false a leader.
   */
  numbered: z.boolean().optional(),
});

type Label = z.infer<typeof labelSchema>;

/**
 * What of a label as written gives its key, for the words that bring
 * labels in: its other fields may still be expressions, as "show" is.
 */
const keyedSchema = z.object({ to: targetSchema, key: z.string().optional() });

/** How much a label shows, from 0, hidden, to 1. */
function shown(label: Label): number {
  const s = label.show;
  return s === undefined
    ? 1
    : typeof s === "boolean"
      ? s
        ? 1
        : 0
      : Number.isFinite(s)
        ? Math.min(1, Math.max(0, s))
        : 0;
}

/**
 * A label's key: its own, or the name of the part it labels. Undefined
 * for a label to several parts or to a point without one, which no one
 * name keys.
 */
function labelKey(label: Pick<Label, "to" | "key">): string | undefined {
  if (label.key !== undefined) {
    return label.key;
  }
  const to = single(label.to);
  if (to === undefined) {
    return undefined;
  }
  const { node, part } = splitPart(to);
  if (part === undefined) {
    return node;
  }
  // A name that picks, "r*", keys its label by its run's name, "r".
  const run = part.replaceAll("*", "");
  return run === "" ? part : run;
}

/** The one name a label's "to" gives, if it gives one: a name, or a list of one. */
function single(to: Target): string | undefined {
  return typeof to === "string"
    ? to
    : to.length === 1 && typeof to[0] === "string"
      ? to[0]
      : undefined;
}

/** The names a label's "to" gives: none for a point. */
function namesOf(to: Target): string[] {
  return typeof to === "string"
    ? [to]
    : to.filter((t): t is string => typeof t === "string");
}

/** Room kept between two labels, one above the other. */
const PAD = 0.08;

/**
 * Room kept between two labels side by side on one line, as a share of
 * their size: an em, four word spaces, so two labels never read as one
 * phrase ("…faces in Outer wall: …"), as they did a word space apart.
 */
const APART = 1;

/** The room two labels keep side by side, at their size, and never less than PAD. */
function besides(p: Pick<Style, "size">): number {
  return Math.max(PAD, APART * p.size);
}

/** The leader's last stretch, level with its label, so it reads as joined. */
const TAIL = 0.2;

/** A leader's dot's radius per unit of label size: 0.04 at the default. */
const DOT = 0.04 / 0.3;

/**
 * The radius of a leader's dot: it grows with the label, as a figure's
 * larger labels have larger dots, and stays wider than its leader
 * however small. None where the labels draw no dots.
 */
function dotRadius(p: {
  readonly dot: boolean;
  readonly width: number;
  readonly size: number;
}): number {
  return p.dot ? Math.max(p.width * LEAST_DOT, p.size * DOT) : 0;
}

/**
 * The most of the narrowest width of the part a dot sits on that its
 * radius may take: a third, so the dot's width is two thirds of the
 * part's at most, and the part shows round it.
 */
const DOT_SHARE = 1 / 3;

/**
 * The radius of a leader's dot on its part: as the labels set it, but
 * no wider than the part allows (`DOT_SHARE`), since a dot that hides
 * all of its part points at nothing. It stays as wide as its leader,
 * so it still reads as a dot. A part with nothing drawn of its own, an
 * anchor or a point, takes the dot whole.
 */
function dotOn(
  end: End | undefined,
  p: { readonly dot: boolean; readonly width: number; readonly size: number },
): number {
  return capDot(dotRadius(p), p.width, end);
}

function capDot(r: number, width: number, end: End | undefined): number {
  const ink = end?.ink ?? end?.drawn?.ink;
  if (r === 0 || ink === undefined) {
    return r;
  }
  const narrow = narrowestOf(ink);
  return Number.isFinite(narrow)
    ? Math.min(r, Math.max(width, narrow * DOT_SHARE))
    : r;
}

/** Each part's narrowest width, by what it draws. */
const PART_WIDTHS = new WeakMap<Ink, number>();

/**
 * How narrow a part is at its narrowest: the least width of what it
 * draws across, measured every 15 degrees, as calipers would, with the
 * width of its strokes. Measured on the points the check samples it
 * by; a part with none, letters only, is as wide as its box.
 */
function narrowestOf(ink: Ink): number {
  let out = PART_WIDTHS.get(ink);
  if (out !== undefined) {
    return out;
  }
  const marks = ink.marks.filter(
    (m) => !m.text && (m.samples?.length ?? 0) > 0,
  );
  if (marks.length === 0) {
    out = Math.min(ink.box.x1 - ink.box.x0, ink.box.y1 - ink.box.y0);
  } else {
    const points = marks.flatMap((m) => m.samples!);
    const stroke = Math.max(...marks.map((m) => (m.filled ? 0 : m.width)));
    out = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 12;
      const [ux, uy] = [libm.cos(a), libm.sin(a)];
      let lo = Infinity;
      let hi = -Infinity;
      for (const [x, y] of points) {
        const t = x * ux + y * uy;
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
      }
      out = Math.min(out, hi - lo);
    }
    out += stroke;
  }
  PART_WIDTHS.set(ink, out);
  return out;
}

/** Space between a label and its leader's end. */
const CLEAR = 0.08;

export const Callouts = component({
  describe:
    'Labels for parts of a drawing: each sits outside it, beside the part it names, with a leader line, and labels never overlap. They stand within what the camera shows; a name too long for the room beside the figure wraps over lines there. labels: [{"to": "cell.core", "text": "core"}]; "to" names a part, anchor or keyed element of a node, or a whole node, and a "*" in it stands for a number, picking of r0, r1, … ("helix.r*") the one that shows most; a label to several parts or to a point needs a "key" of its own: {"to": ["wall.a", "wall.b"], "text": "walls", "key": "walls"} is one label with a leader to each, and a point [x, y] in scene units labels a spot with no part of its own. around: the node or nodes the labels stay outside (default: each label\'s own); name the whole figure when the part\'s node sits inside a larger drawing. side: "left", "right", "above" or "below", kept while its leader runs clear there, otherwise the side the part is nearest, with a warning saying why it was refused; "inside" sets the label within the figure beside its part, clear of every line, as a line chart labels its curves. Where a leader would run through another part or across another leader, the labels try the other sides, inside and the nearest clear spot themselves. A label is laid out once, from the drawing at rest: as a clock jitters the drawing it holds still, as an animate moves it it travels smoothly, and only its leader follows its part. at: where the leader ends on its part, "edge" (its outline nearest the label) or a point of its box ("top", "left", …). numbered: "auto" gives a label a numbered badge on its part, or beside a small one, and a line in a legend beside the drawing, where that names the part better than its best leader, and leaves the rest their leaders; true numbers every label, for parts too many or too deep for leaders to reach. A label\'s own "numbered", true or false, comes first. open: nodes or parts the leaders may cross, as into a cutaway ("box.inside"); a whole node, "heart", opens all of it. Each label is keyed by its "to" without the node ("cell.core" is keyed "core", "knee.ext.cDist" in a version "ext.cDist"), or by its "key", so "focus": "labels.core" lights one, "drop": ["core"] takes it out and {"labels": {"core": {"show": 1}}} in a set changes it, alone or with "drop" and "add". "show": {"$": "s >= 3.3"} shows a label only while that holds (a number fades it), laid out with those showing. approach: the angle in degrees a leader meets its part at, from the way the part runs (90 square on, 45 slanting). Takes no place.',
  props: z.object({
    labels: z.array(labelSchema),
    around: z.union([z.string(), z.array(z.string()).min(1)]).optional(),
    size: z.number().positive().default(0.3),
    /** The color of the text. */
    color: z.string().default("ink"),
    /** The color of the leaders and their dots. */
    line: z.string().default("gray"),
    width: z.number().nonnegative().default(0.025),
    /** How far the labels stand off the drawing. */
    gap: z.number().nonnegative().default(0.4),
    /** Wraps a label's text at this width. */
    maxWidth: z.number().positive().optional(),
    /** A dot where each leader meets its part. */
    dot: z.boolean().default(true),
    /** Rings each label's letters, so it reads over lines beneath it. */
    halo: z.union([z.boolean(), z.string()]).optional(),
    /**
     * Nodes or parts the leaders may cross and run along, as leaders
     * into a cutaway cross what lies round the part they point at: a
     * whole node, "heart", opens every part of it.
     */
    open: z.union([z.string(), z.array(z.string())]).default([]),
    /**
     * Whether the labels are numbered: a numbered badge on each part, and
     * the labels listed by number in a legend beside the drawing, with no
     * leaders. "auto" numbers the labels a badge names better than any
     * leader would, by the warnings the check would give each, and keeps
     * a leader on the rest (`chooseNumbered`). Leaders unless asked, as
     * stories that never said were drawn. A label's own "numbered" comes
     * first.
     */
    numbered: z.union([z.boolean(), z.literal("auto")]).default(false),
  }),
  nodeProps: ["labels.*.to", "around"],
  neighbors: true,
  ownKind: true,
  steady: true,
  inSteps: true,
  arrivals: (props) => {
    const labels = (props as { labels?: unknown } | undefined)?.labels;
    if (!Array.isArray(labels)) {
      return undefined;
    }
    const keys: string[] = [];
    for (const l of labels as unknown[]) {
      // A "key" given is the key, whatever "to" is: a point may be computed.
      const own = (l as { key?: unknown } | null)?.key;
      const parsed = keyedSchema.safeParse(l);
      const key =
        typeof own === "string"
          ? own
          : parsed.success
            ? labelKey(parsed.data)
            : undefined;
      if (key === undefined) {
        return undefined;
      }
      keys.push(key);
    }
    return keys;
  },
  labels: (p) =>
    Object.fromEntries(
      p.labels.map((label) => [labelKey(label) ?? "", namesOf(label.to)]),
    ),
  render: (p, ctx) => {
    const open = typeof p.open === "string" ? [p.open] : p.open;
    const around = aroundBox(p.around, ctx);
    const room = roomIn(ctx);
    const keys = new Set<string>();
    const items: Item[] = [];
    p.labels.forEach((label, i) => {
      const key = labelKey(label);
      if (key === undefined) {
        const to = JSON.stringify(label.to);
        throw new RenderError(
          `a label to ${typeof label.to[0] === "number" ? "a point" : "several parts"} has no one part to be keyed by, so give it a "key" of its own, for focus, pulse and a set to name it: {"to": ${to}, "text": ${JSON.stringify(label.text)}, "key": "${typeof label.to[0] === "number" ? "here" : "both"}"}`,
          `labels[${i}]`,
        );
      }
      if (keys.has(key)) {
        throw new RenderError(
          `two labels are keyed "${key}"; give one of them a "key" of its own, such as "${key}2"`,
          `labels[${i}]`,
        );
      }
      keys.add(key);
      const target = endsOf(label, ctx);
      if (target === undefined) {
        // The evaluator has already reported the name as missing.
        return;
      }
      const numbered = label.numbered ?? p.numbered;
      const badged = numbered === true;
      const measured = badged
        ? EMPTY_BOX
        : ctx.measure(textElement(label, p, [0, 0], "left"));
      const ends = target.ends.map((e) => endAt(e, label.at));
      const figure = around ?? target.figure;
      const gap = ends.length > 1 ? p.gap + SPLIT_ROOM : p.gap;
      items.push({
        label,
        key,
        number: i + 1,
        end: ends.length === 1 ? ends[0]! : meeting(ends),
        ends,
        figure,
        gap,
        w: measured.x1 - measured.x0,
        h: measured.y1 - measured.y0,
        on: badged
          ? { left: NONE, right: NONE, above: NONE, below: NONE }
          : sizesOn(label, p, figure, gap, room, ctx, measured),
        shown: shown(label) > 0,
        numbered,
      });
    });
    if (p.numbered === true && items.every((it) => it.numbered === true)) {
      return drawNumbered(items, p, open, ctx);
    }
    // Where each label stands, and which are numbered, is laid out once,
    // from the drawing at rest: with every clock at its start, leaving
    // out what the clocks move, and kept while they run, so a label
    // holds still however the drawing jitters, and keeps one form, a
    // leader or a badge, while a part moves. While an animate carries a
    // param on, it is laid out where the param sets out and where it
    // lands, and travels between them as the param does. Only each
    // leader's end and each badge follow their part, frame by frame
    // (RenderContext.steady).
    const lay = () =>
      layOutAll(
        items,
        p,
        new Drawing(ctx, p.width, open, true, p.size, dotRadius(p)),
        ctx,
      );
    let laid = ctx.steady("layout", new InSteps(lay), travelLaid);
    if (
      items.some((it) => !laid.layout.has(it.key) && !laid.badged.has(it.key))
    ) {
      // A label the drawing at rest did not have, as one whose part was
      // drawn there by no name, is laid out with the rest as it is now.
      laid = atOnce(lay());
    }
    // Laid out in the view as first measured, the labels hold in any
    // view they all still stand in: where the camera frames the figure,
    // a layout that meets the room it frames is drawn once.
    const held = laid;
    ctx.fitsView((view) => {
      const room = roomOf(view);
      return items.every((it) => {
        const at = held.layout.get(it.key);
        const line = held.badged.get(it.key)?.line;
        return (
          !it.shown ||
          ((at === undefined || inRoom(placedBox(it, at), room)) &&
            (line === undefined || inRoom(line, room)))
        );
      });
    });
    for (const it of items) {
      const refused = laid.layout.get(it.key)?.refused;
      if (refused !== undefined && it.shown) {
        ctx.warn(refused, `labels[${it.number - 1}].side`);
      }
    }
    // The labels with leaders, then those numbered, each in the order
    // written, so a label keeps its place among its siblings as others
    // come and go, and a badge lies over any leader that passes under it.
    const { layout, badged } = laid;
    const group = (
      it: Item,
      fade: number | undefined,
      children: Element[],
    ): Element => {
      const opacity = shown(it.label) * (fade ?? 1);
      return {
        kind: "group",
        key: it.key,
        ...(opacity < 1 ? { opacity } : {}),
        children,
      };
    };
    return [
      ...items.flatMap((it): Element[] => {
        const at = layout.get(it.key);
        return at === undefined
          ? []
          : [
              group(
                it,
                at.fade,
                drawPlaced(seenIn(onPieceOf(it, at.piece), at.seen), at, p),
              ),
            ];
      }),
      ...items.flatMap((it): Element[] => {
        const b = badged.get(it.key);
        return b === undefined || layout.has(it.key)
          ? []
          : [group(it, b.fade, drawBadged(it, b, p))];
      }),
    ];
  },
});

/**
 * A label as written, measured in the picture being drawn: its part's
 * end as drawn now, the box of the figure it stands off, and the size
 * of its words.
 */
interface Item {
  readonly label: Label;
  readonly key: string;
  /** Its place in the list, from 1, which numbers it in a legend. */
  readonly number: number;
  /**
   * Where it is laid out from: its one part, or for a label to several,
   * the middle of their ends, which none of its leaders runs to.
   */
  readonly end: End;
  /** The end of each of its leaders, one per part it names. */
  readonly ends: readonly End[];
  /** What it stands off: what its figure draws. */
  readonly figure: Box;
  /**
   * How far it stands off: the Callouts' "gap", and for a label to
   * several parts SPLIT_ROOM more, room for its leaders to spread or
   * its comb's spine to run clear of the figure.
   */
  readonly gap: number;
  readonly w: number;
  readonly h: number;
  /**
   * Its size on each side of its figure: as written, or where its words
   * are wider than the camera leaves on that side, wrapped to that width.
   */
  readonly on: Readonly<Record<Side, Size>>;
  /** Whether it shows; a hidden label takes no room. */
  readonly shown: boolean;
  /** Whether it is numbered: its own "numbered", or else the Callouts'; "auto" leaves it to the layout (`chooseNumbered`). */
  readonly numbered: boolean | "auto";
  /**
   * Whether, the label's part scattered in pieces, its leader ending
   * together with another such is weighed (`spreadOut`).
   */
  readonly apart?: boolean;
}

/** A label's size on a side; `wrap` the width its words wrap at there. */
interface Size {
  readonly w: number;
  readonly h: number;
  readonly wrap?: number;
}

/** No size: a numbered label's, which stands in a legend, not beside. */
const NONE: Size = { w: 0, h: 0 };

/**
 * The narrowest room a label's words are wrapped to: narrower, a word
 * of any length would stand past it whole.
 */
const NARROWEST = 1.5;

/**
 * A label's size on each side of its figure. Words wider than the room
 * the camera leaves beside the figure would be cut off at the edge of
 * the view, so there they wrap to that room, as a hand would break a
 * long name over two lines beside a drawing.
 */
function sizesOn(
  label: Label,
  p: Style,
  figure: Box,
  gap: number,
  room: Box,
  ctx: RenderContext,
  natural: Box,
): Record<Side, Size> {
  const w = natural.x1 - natural.x0;
  const h = natural.y1 - natural.y0;
  const sizeIn = (width: number): Size => {
    if (w <= width || width < NARROWEST) {
      return { w, h };
    }
    const wrap = Math.min(width, p.maxWidth ?? Infinity);
    const m = ctx.measure(
      textElement(label, { ...p, maxWidth: wrap }, [0, 0], "left"),
    );
    return { w: m.x1 - m.x0, h: m.y1 - m.y0, wrap };
  };
  const across = sizeIn(room.x1 - room.x0);
  return {
    left: sizeIn(figure.x0 - gap - room.x0),
    right: sizeIn(room.x1 - figure.x1 - gap),
    above: across,
    below: across,
  };
}

/** A label's size where it is placed: on its side, or as written inside. */
function sizeAt(it: Item, at: Placement): Size {
  return at.inside ? { w: it.w, h: it.h } : it.on[at.side];
}

/**
 * Lays the labels out, and again where the leaders of labels to parts
 * scattered in many small pieces, as the cells of a tissue, end
 * together: no reader could tell which piece each names. Each such leader is cast
 * from its part's middle, which for scattered pieces lies on none of
 * them, so labels to parts whose middles meet end their leaders
 * together. Each of those instead ends on a piece of its own part, the
 * pieces spread evenly along where they lie and near the figure's
 * edge, where a leader reaches them, and the labels, laid out again
 * level with their pieces, spread with them. A layout whose leaders end
 * apart is kept as it is.
 */
function* spreadOut(
  items: readonly Item[],
  p: Style,
  drawing: Drawing,
): Steps<{ readonly layout: Layout; readonly stands: Arranged }> {
  const chosen = yield* spreadOutFrom(items, p, drawing, false);
  const runs = [chosen];
  // The search moves a label at a time, so where it ends depends on
  // where it starts: from the sides chosen one label at a time it named
  // the frightened beaver's "muzzle" from beyond its tail, at 3
  // warnings, where from the side nearest each part it reaches none. So
  // a layout that ends misleading is laid out again from those, with
  // work of its own, and the one that misleads least stands, the
  // shorter where they tie.
  if (
    chosen.stands.cost > chosen.stands.unseen &&
    items.some(
      (it) =>
        it.shown &&
        it.label.side === "auto" &&
        !sameChoice(nearestSide(it, drawing), firstChoice(it, p, drawing)),
    )
  ) {
    runs.push(yield* spreadOutFrom(items, p, drawing, true));
  }
  const best = runs.reduce((a, b) => (leastCost(b.stands, a.stands) ? b : a));
  heardStarts?.(
    runs.map((r) => r.stands.cost),
    best.stands.cost,
  );
  return {
    layout: toned(items, best.layout, p, drawing),
    stands: best.stands,
  };
}

/**
 * `spreadOut` from one start: the side each label chooses, or the side
 * of its figure nearest its part (`nearestSide`). With the arrangement
 * the layout stands by.
 */
function* spreadOutFrom(
  items: readonly Item[],
  p: Style,
  drawing: Drawing,
  nearest: boolean,
): Steps<{ readonly layout: Layout; readonly stands: Arranged }> {
  drawing.work.limit = drawing.work.done + BUDGET;
  // First as layouts were laid out before #242, each leader's end where
  // it leaves its part, whatever is drawn over it there, and a label to
  // an anchor that keys no element owning all its node.
  drawing.seeing = false;
  const before = yield* spreadOutWithin(
    items.map(wholeAtAnchor),
    p,
    drawing,
    undefined,
    nearest,
  );
  // Then seeing what is drawn over each part, a leader's end moved to
  // where its part shows (`Drawing.showing`), drawn from what the layout
  // keeps (`seen`), and such a label owning the element drawn at its
  // anchor alone (`End.under`). Where that layout's places, priced so,
  // are just as they were and mislead just as much, no end of it lies
  // under another part, no leader from an anchor crosses the rest of its
  // node, and it stands. Elsewhere the search starts from it, with the
  // work left it and at least `SETTLE_BUDGET`: a search started afresh
  // could end at a layout that misleads more than the one it started
  // from, as the red swamp crayfish's did, 10 against 5, and the
  // threatening alligator's sent its scutes' label the length of its back
  // (notebooks/callouts.md).
  drawing.seeing = true;
  const seen = items.map((it) => {
    const ends = it.ends.map((end): End => ({ ...end, drawing }));
    return {
      ...it,
      end: it.ends[0] === it.end ? ends[0]! : { ...it.end, drawing },
      ends,
    };
  });
  const shown = seen.filter((it) => it.shown);
  const priced = yield* arrange(shown, before.first.choices, p, drawing);
  if (
    samePlaces(priced.placements, before.first.placements) &&
    misleadsBy(priced, before.first) === 0
  ) {
    return before;
  }
  const { work } = drawing;
  work.limit = Math.max(work.limit, work.done + SETTLE_BUDGET);
  const from = yield* spreadOutWithin(seen, p, drawing, before.first.choices);
  // A label to an anchor whose leader ran across its whole figure may
  // find its clear place only where several others move with it, which
  // no move from that layout reaches: the alligator's "mouth", named
  // from beyond its tail, clears it only on the right, among the head's
  // labels. Searched afresh too, with what work is left, that layout
  // stands only where it runs fewer leaders across the figure and is
  // warned of no more. Its other gains are not taken: a fresh search
  // moves every label, and traded the whelk's tidy rows for leaders
  // twice as long to lose one warning (notebooks/callouts.md).
  if (
    from.first.near === 0 ||
    !items.some((it) => it.ends.some((e) => e.under !== undefined))
  ) {
    return from;
  }
  const afresh = yield* spreadOutWithin(seen, p, drawing, undefined, nearest);
  const a = afresh.first;
  const b = from.first;
  const better =
    a.off <= b.off &&
    a.cost <= b.cost &&
    a.struck.length <= b.struck.length &&
    a.near < b.near;
  return better ? afresh : from;
}

/** What a layout's numbering took, for a test and the corpus to hear. */
export interface Numbering {
  /** The work of laying the leaders out, as the layout counts it (`Work.done`). */
  readonly leaders: number;
  /** The work of numbering, tried after. */
  readonly numbers: number;
  /** Whether numbering stopped at its budget (`NUMBER_SHARE`). */
  readonly spent: boolean;
}

let heardNumbering: ((n: Numbering) => void) | undefined;

/** Tells a test, or the corpus, what each layout's numbering took. */
export function hearNumbering(
  hear: ((n: Numbering) => void) | undefined,
): void {
  heardNumbering = hear;
}

let heard: ((cost: number) => void) | undefined;
let heardStarts:
  | ((starts: readonly number[], returned: number) => void)
  | undefined;

/**
 * Tells a test what the search holds each layout it settles on to cost,
 * to be held against the warnings the check then gives it: the two must
 * agree, or the search weighs something other than what is read. And
 * what each start's layout cost and what was returned, which must be no
 * more than any of them.
 */
export function hearCosts(
  hear: ((cost: number) => void) | undefined,
  starts?: (starts: readonly number[], returned: number) => void,
): void {
  heard = hear;
  heardStarts = starts;
}

/**
 * A label as laid out before its anchor's element was its own part: one
 * to an anchor that keys no element owning all of its node.
 */
function wholeAtAnchor(it: Item): Item {
  if (!it.ends.some((e) => e.under !== undefined)) {
    return it;
  }
  const whole = (e: End): End => {
    if (e.under === undefined) {
      return e;
    }
    const { under: _, ...rest } = e;
    return rest;
  };
  const ends = it.ends.map(whole);
  return {
    ...it,
    end: it.ends[0] === it.end ? ends[0]! : whole(it.end),
    ends,
  };
}

/** Whether two arrangements place every label alike, to the last digit. */
function samePlaces(
  a: ReadonlyMap<string, Placement>,
  b: ReadonlyMap<string, Placement>,
): boolean {
  return JSON.stringify([...a]) === JSON.stringify([...b]);
}

/**
 * `spreadOut`, within the work its caller set: from the choices given,
 * or searched afresh from the start `nearest` says. With the first
 * layout's best arrangement, and the arrangement the layout given
 * stands by.
 */
function* spreadOutWithin(
  items: readonly Item[],
  p: Style,
  drawing: Drawing,
  from?: readonly Choice[],
  nearest = false,
): Steps<{
  readonly layout: Layout;
  readonly first: Arranged;
  readonly stands: Arranged;
}> {
  const first = yield* layOut(
    items,
    p,
    drawing,
    from === undefined ? { nearest } : { from },
  );
  const picked = piecesApart(items, first.layout);
  if (picked.size === 0) {
    return { layout: first.layout, first: first.best, stands: first.best };
  }
  // Not kicked: the first layout was, and with its ends pinned to
  // pieces this one seldom gains by it. In renal_corpuscle kicking it
  // doubled the time and found nothing (notebooks/callouts.md).
  const again = yield* layOut(
    items.map((it) => onPieceOf(it, picked.get(it.key))),
    p,
    drawing,
    { kicks: false, nearest },
  );
  // Leaders are also kept apart by moving labels from the first layout
  // until the pieces they meet first lie apart, leaders ending together
  // weighed with the rest. Where that misleads less than the pieces
  // picked apart, as where those pieces would send labels the long way
  // round a figure, it stands instead.
  const apart = yield* layOut(keptApart(items), p, drawing, {
    from: first.best.choices,
  });
  if (wordsFirst(apart.best, again.best) < 0) {
    return { layout: apart.layout, first: first.best, stands: apart.best };
  }
  return {
    layout: new Map(
      [...again.layout].map(([key, at]) => {
        const piece = picked.get(key);
        return [key, piece === undefined ? at : { ...at, piece }];
      }),
    ),
    first: first.best,
    stands: again.best,
  };
}

/**
 * The labels with those to scattered parts marked `apart`, so that a
 * layout weighs their leaders ending together; the labels themselves
 * where none is.
 */
function keptApart(items: readonly Item[]): readonly Item[] {
  const marked = items.map((it) =>
    it.ends.length === 1 && scattered(it.end) !== undefined
      ? { ...it, apart: true }
      : it,
  );
  return marked.some((it, i) => it !== items[i]) ? marked : items;
}

/** A label whose leader ends on one piece of its part, by its index in `piecesOf`. */
function onPieceOf(it: Item, piece: number | undefined): Item {
  const point =
    piece === undefined || it.ends.length !== 1
      ? undefined
      : piecesOf(it.end)[piece]?.at;
  if (point === undefined) {
    return it;
  }
  const { box: _, ...rest } = it.end;
  const end: End = { ...rest, point };
  return { ...it, end, ends: [end] };
}

/**
 * The pieces the labels whose leaders end together are given instead,
 * by key: none where every leader ends apart from every other.
 */
function piecesApart(
  items: readonly Item[],
  layout: Layout,
): Map<string, number> {
  const ends = items.flatMap((it) => {
    const at = layout.get(it.key);
    if (
      !it.shown ||
      at === undefined ||
      at.inside ||
      it.ends.length !== 1 ||
      it.end.box === undefined
    ) {
      return [];
    }
    const pieces = scattered(it.end);
    if (pieces === undefined) {
      return [];
    }
    const size = it.on[at.side];
    const b = boxFacing(at.side, at.at, size.w, size.h);
    const start = leaderTo(it.end, at, b)[0]!;
    return [{ it, pieces, start }];
  });
  const picked = new Map<string, number>();
  const done = new Set<number>();
  for (const [n, seed] of ends.entries()) {
    if (done.has(n)) {
      continue;
    }
    // Every leader ending within a line of words of one in the group.
    const group = [n];
    for (let k = 0; k < group.length; k++) {
      const a = ends[group[k]!]!;
      for (const [m, b] of ends.entries()) {
        if (
          !group.includes(m) &&
          !done.has(m) &&
          Math.hypot(a.start[0] - b.start[0], a.start[1] - b.start[1]) <
            Math.max(a.it.h, b.it.h) * TOGETHER
        ) {
          group.push(m);
        }
      }
    }
    if (group.length < 2) {
      continue;
    }
    for (const m of group) {
      done.add(m);
    }
    const f = seed.it.figure;
    // Along the figure's length, and in from its nearer long edge.
    const tall = f.y1 - f.y0 >= f.x1 - f.x0;
    const along = (v: Vec) => (tall ? v[1] : v[0]);
    const depth = (v: Vec) =>
      tall
        ? Math.min(v[0] - f.x0, f.x1 - v[0])
        : Math.min(v[1] - f.y0, f.y1 - v[1]);
    // As many places as labels, evenly spaced over where their pieces
    // lie; each part, the fewest pieces first, as it has least choice,
    // takes the free place one of its pieces lies nearest, the piece
    // near the edge and large where it can.
    const reach = group.flatMap((m) => ends[m]!.pieces.map((c) => along(c.at)));
    const lo = Math.min(...reach);
    const length = Math.max(...reach) - lo;
    const free = group.map((_, k) => lo + ((k + 0.5) / group.length) * length);
    const order = [...group].sort(
      (a, b) => ends[a]!.pieces.length - ends[b]!.pieces.length || a - b,
    );
    for (const m of order) {
      const { it, pieces } = ends[m]!;
      let best = { piece: 0, place: 0, cost: Infinity };
      for (const [place, t] of free.entries()) {
        for (const [piece, c] of pieces.entries()) {
          if (it.end.drawing?.over(it.end, c.at) !== undefined) {
            continue;
          }
          const cost = Math.abs(along(c.at) - t) + DEEP * depth(c.at) - c.size;
          if (cost < best.cost) {
            best = { piece, place, cost };
          }
        }
      }
      if (best.cost < Infinity) {
        free.splice(best.place, 1);
        picked.set(it.key, best.piece);
      }
    }
  }
  return picked;
}

/** Each end's pieces, where its part is scattered; see `scattered`. */
const SCATTERED_PIECES = new WeakMap<End, readonly PartPiece[] | null>();

/**
 * The pieces of a part scattered in small pieces over a wide box, as
 * cells over a tissue, or none for a part that is not: a bone or a
 * vessel drawn in a few large pieces.
 */
function scattered(end: End): readonly PartPiece[] | undefined {
  let out = SCATTERED_PIECES.get(end);
  if (out === undefined) {
    out = null;
    const e = end.box;
    if (e !== undefined) {
      const pieces = piecesOf(end);
      const largest = Math.max(0, ...pieces.map((c) => c.size));
      if (
        pieces.length >= 2 &&
        largest * largest <= SCATTERED * (e.x1 - e.x0) * (e.y1 - e.y0)
      ) {
        out = pieces;
      }
    }
    SCATTERED_PIECES.set(end, out);
  }
  return out ?? undefined;
}

/** How near two leaders' ends lie, in lines of words, to run together. */
const TOGETHER = 1;

/**
 * How large a part's largest piece may be, as a share of its box, for
 * it to be scattered: a twentieth, as a tissue's cells are.
 */
const SCATTERED = 0.05;

/**
 * What a piece's depth in its figure costs, against its distance from
 * its place and its size, as a larger piece is easier to see.
 */
const DEEP = 0.5;

/**
 * The pieces a part is drawn in, each by a point within it: its separate
 * filled outlines, each at least a fifth the size of its largest, less
 * those within another, a shading laid over a piece, and those drawn
 * twice, a fill and its outline. One for a part drawn in one piece.
 */
function piecesOf(end: End): PartPiece[] {
  const found: { at: Vec; area: number; box: Box }[] = [];
  for (const m of end.ink?.marks ?? []) {
    if (!m.filled || !m.area || m.text) {
      continue;
    }
    for (const line of m.lines) {
      const n = Math.floor(line.length / 2);
      let area = 0;
      let sx = 0;
      let sy = 0;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (let j = 0; j < n; j++) {
        const ax = line[2 * j]!;
        const ay = line[2 * j + 1]!;
        const bx = line[(2 * j + 2) % (2 * n)]!;
        const by = line[(2 * j + 3) % (2 * n)]!;
        const c = ax * by - bx * ay;
        area += c;
        sx += (ax + bx) * c;
        sy += (ay + by) * c;
        x0 = Math.min(x0, ax);
        y0 = Math.min(y0, ay);
        x1 = Math.max(x1, ax);
        y1 = Math.max(y1, ay);
      }
      if (Math.abs(area) > 1e-12) {
        found.push({
          at: onPiece(line, [sx / (3 * area), sy / (3 * area)]),
          area: Math.abs(area) / 2,
          box: { x0, y0, x1, y1 },
        });
      }
    }
  }
  const largest = Math.max(0, ...found.map((f) => f.area));
  const big = found.filter((f) => f.area >= largest / 5);
  const within = (a: Box, b: Box) =>
    a.x0 >= b.x0 && a.y0 >= b.y0 && a.x1 <= b.x1 && a.y1 <= b.y1;
  return big
    .filter(
      (f, i) =>
        !big.some(
          (g, k) =>
            k !== i && within(f.box, g.box) && (!within(g.box, f.box) || k < i),
        ),
    )
    .map((f) => ({ at: f.at, size: Math.sqrt(f.area) }));
}

/** A piece of a part: a point well within it, and its size, the side of a square of its area. */
interface PartPiece {
  readonly at: Vec;
  readonly size: number;
}

/**
 * A point well within a closed outline, near its middle `c`: the middle
 * of the widest run across it level with `c`, then of the run up and
 * down through that, so a crescent or a thin strand, whose middle lies
 * off it, is pointed at on itself and not at its edge.
 */
function onPiece(line: Float64Array, c: Vec): Vec {
  const across = runMiddle(line, 1, c[1], c[0]);
  if (across === undefined) {
    return c;
  }
  const down = runMiddle(line, 0, across, c[1]);
  return down === undefined ? [across, c[1]] : [across, down];
}

/**
 * Along the line where coordinate `axis` of a point is `at`, the middle
 * of the widest run inside an outline, as the other coordinate; the run
 * holding `near` where one does. Undefined where the line misses it.
 */
function runMiddle(
  line: Float64Array,
  axis: 0 | 1,
  at: number,
  near: number,
): number | undefined {
  const n = Math.floor(line.length / 2);
  const hits: number[] = [];
  for (let j = 0, k = n - 1; j < n; k = j++) {
    const aj = line[2 * j + axis]!;
    const ak = line[2 * k + axis]!;
    if (aj > at !== ak > at) {
      const bj = line[2 * j + 1 - axis]!;
      const bk = line[2 * k + 1 - axis]!;
      hits.push(bj + ((bk - bj) * (at - aj)) / (ak - aj));
    }
  }
  hits.sort((a, b) => a - b);
  let best: [number, number] | undefined;
  for (let k = 0; k + 1 < hits.length; k += 2) {
    const run: [number, number] = [hits[k]!, hits[k + 1]!];
    const holds = near >= run[0] && near <= run[1];
    if (holds) {
      return (run[0] + run[1]) / 2;
    }
    if (best === undefined || run[1] - run[0] > best[1] - best[0]) {
      best = run;
    }
  }
  return best === undefined ? undefined : (best[0] + best[1]) / 2;
}

/** The room a label to several parts stands off beyond the "gap". */
const SPLIT_ROOM = 0.3;

/**
 * Where a label stands, as laid out, and how its leader runs. Outside,
 * `at` is the middle of the edge of its words' box that faces the
 * figure, which holds as its words change, so a count a clock turns
 * grows away from the figure rather than shaking about its middle;
 * inside, it is the middle of its box. Outside, a leader leaves
 * its part toward `exit` from the part's middle, where the plain way out
 * ran into the drawing, or comes in at an angle, along `slant`; a label
 * to several parts keeps a way out for each, `exits`. Inside, it leaves
 * the point `along` of INSIDE_ALONG on its part. The part is read where
 * it is drawn in each frame, so the leader follows it.
 */
type Placement = (
  | {
      readonly inside: false;
      readonly side: Side;
      readonly at: Vec;
      readonly exit?: Vec;
      readonly exits?: readonly (Vec | undefined)[];
      /** For a label to parts in a row, its leaders drawn as a comb; see `combLeaders`. */
      readonly comb?: true;
      readonly slant?: SlantWay;
    }
  | { readonly inside: true; readonly at: Vec; readonly along: number }
) & {
  /** How much it shows on its way to another side, from 0 to 1. */
  readonly fade?: number;
  /**
   * For a label whose leader ends on one piece of its part, the index
   * of that piece among `piecesOf` its part, read where the part is
   * drawn in each frame; see `spreadOut`.
   */
  readonly piece?: number;
  /**
   * For a label whose leader would end under another part drawn over its
   * own, where each of its leaders ends instead, by the order of its
   * parts: the point where its part shows well nearest where it would
   * have ended (`Drawing.seenShare`), as a
   * share of the part's box, read where the part is drawn in each frame
   * as a point "at" sets is. Found with the layout, at rest, and kept
   * with it, so the end does not jump as what lies over the part moves.
   */
  readonly seen?: readonly (Vec | undefined)[];
  /**
   * For a label given a side that stands elsewhere: why that side was
   * refused, "there its leader would run along \"knee.cutT\"", and
   * what to do, for a warning the author can act on.
   */
  readonly refused?: string;
  /** How its words are painted to read over what they lie on; see `toneOf`. */
  readonly tone?: Tone;
};

/**
 * How a label's words are painted where the ink they would have would
 * not read on what lies beneath them: in pale or dark ink, the same in
 * every theme, as the fill beneath them is, or in their own with a
 * halo round each letter, over a ground no one ink reads on.
 */
type Tone = "pale" | "dark" | "halo";

/** Every label's place, by its key. */
type Layout = ReadonlyMap<string, Placement>;

/**
 * A label's place as an animate carries the drawing from one state at
 * rest to another: its words travel straight from where they stood to
 * where they will stand, as the params go, and how its leader runs is
 * the nearer end's. A label that changes sides, or goes inside the
 * figure or out, would travel across the drawing, so it fades out where
 * it stood and in where it will stand instead.
 */
function travelLayout(from: Layout, to: Layout, t: number): Layout {
  const out = new Map<string, Placement>();
  for (const [key, b] of to) {
    const a = from.get(key);
    if (a === undefined) {
      out.set(key, b);
      continue;
    }
    const near = t < 0.5 ? a : b;
    const across =
      a.inside !== b.inside || (!a.inside && !b.inside && a.side !== b.side);
    if (across) {
      out.set(key, { ...near, fade: Math.abs(1 - 2 * t) });
      continue;
    }
    const at: Vec = [
      a.at[0] + (b.at[0] - a.at[0]) * t,
      a.at[1] + (b.at[1] - a.at[1]) * t,
    ];
    out.set(key, { ...near, at });
  }
  return out;
}

/**
 * Where a badge sits, read from its part as drawn in each frame, so it
 * follows the part: on a point of it, or beside it with a tick to that
 * point, for a part too small to sit on.
 */
interface Seat {
  /** The point, as a share of the part's box; absent for a part with none, at its own point. */
  readonly share?: Vec;
  /** From that point to the badge's middle, for one beside its part. */
  readonly beside?: Vec;
}

function sameSeat(a: Seat, b: Seat | undefined): boolean {
  const same = (u: Vec | undefined, v: Vec | undefined) =>
    u === v || (u !== undefined && v !== undefined && sameVec(u, v));
  return b !== undefined && same(a.share, b.share) && same(a.beside, b.beside);
}

/** The box a badge's point is a share of: its part's, or what the part draws. */
function spotBox(end: End): Box | undefined {
  return end.box ?? end.ink?.box ?? end.drawn?.ink.box;
}

/** A badge of radius `r` where it sits now, and its tick, from the part to the badge's rim. */
function settle(
  { share, beside }: Seat,
  end: End,
  r: number,
): { readonly at: Vec; readonly tick?: readonly [Vec, Vec] } {
  const b = spotBox(end);
  const on =
    share === undefined || b === undefined ? end.point : shareIn(b, share);
  if (beside === undefined) {
    return { at: on };
  }
  const far = Math.hypot(beside[0], beside[1]);
  const k = far > 0 ? Math.max(0, far - r) / far : 0;
  return {
    at: [on[0] + beside[0], on[1] + beside[1]],
    tick: [on, [on[0] + k * beside[0], on[1] + k * beside[1]]],
  };
}

/**
 * A numbered label as laid out: a badge on each of its parts, and its
 * words on a line of the legend beside the drawing, after its number.
 */
interface Badged {
  /** For each of its parts, where its badge sits. */
  readonly spots: readonly Seat[];
  readonly number: number;
  /** The badge's radius, and the size of the number on it. */
  readonly r: number;
  readonly size: number;
  /** Its line of the legend: its badge, then its words. */
  readonly line: Box;
  /** The width its words wrap at in the legend, where they do. */
  readonly wrap?: number;
  /** How much it shows on its way to another form or number, from 0 to 1. */
  readonly fade?: number;
}

/**
 * The labels laid out: where each with a leader stands, and how each
 * numbered one is drawn. A label is in one or the other.
 */
interface Laid {
  readonly layout: Layout;
  readonly badged: ReadonlyMap<string, Badged>;
}

/**
 * Labels as an animate carries the drawing from one state at rest to
 * another: those with leaders as `travelLayout` carries them. A label
 * numbered at one end and drawn with a leader at the other fades out in
 * the one form and in in the other, as one that changes sides does, so
 * it never shows both, nor flips from one to the other; so does a
 * numbered label whose number or line changes.
 */
function travelLaid(from: Laid, to: Laid, t: number): Laid {
  const layout = new Map(travelLayout(from.layout, to.layout, t));
  const badged = new Map<string, Badged>();
  const fade = Math.abs(1 - 2 * t);
  for (const [key, b] of to.badged) {
    const a = from.badged.get(key);
    const was = from.layout.get(key);
    if (a !== undefined) {
      const same =
        a.number === b.number &&
        a.line.x0 === b.line.x0 &&
        a.line.y0 === b.line.y0 &&
        a.spots.every((spot, k) => sameSeat(spot, b.spots[k]));
      badged.set(
        key,
        same ? (t < 0.5 ? a : b) : { ...(t < 0.5 ? a : b), fade },
      );
    } else if (was === undefined) {
      badged.set(key, b);
    } else if (t < 0.5) {
      layout.set(key, { ...was, fade });
    } else {
      badged.set(key, { ...b, fade });
    }
  }
  for (const [key, a] of from.badged) {
    const b = to.layout.get(key);
    if (to.badged.has(key) || b === undefined) {
      continue;
    }
    if (t < 0.5) {
      layout.delete(key);
      badged.set(key, { ...a, fade });
    } else {
      layout.set(key, { ...b, fade });
    }
  }
  return { layout, badged };
}

/** The labels laid out, with what the layout costs, as the check counts it. */
interface Weighed extends Laid {
  /** How many labels stand out of the camera's view. */
  readonly off: number;
  /** How many warnings the check gives it. */
  readonly cost: number;
  /** What each label on a leader draws, by its key. */
  readonly led: ReadonlyMap<string, Led>;
}

/** What a label on a leader draws, and the place it took, for a layout to keep it there. */
interface Led {
  readonly warned: number;
  /** How many other parts its leaders run through or along. */
  readonly through: number;
  readonly choice: Choice;
  readonly piece?: number;
}

/** The labels on a leader that draw more warnings in a layout than in the one with leaders alone. */
function worsened(now: Weighed, was: Weighed): string[] {
  return [...now.led].flatMap(([key, a]) =>
    a.warned > (was.led.get(key)?.warned ?? Infinity) ? [key] : [],
  );
}

/**
 * What a legend costs, in the warnings the check counts: one, where no
 * label is written numbered and so has it there already. A number asks
 * the reader to look twice, at the part and at the list, which pays only
 * where it clears more than one warning. Over the corpus, nine in ten of
 * the legends that cleared just one held a single number
 * (notebooks/callouts.md).
 */
const LEGEND_COST = 1;

function legendCost(written: ReadonlySet<number>): number {
  return written.size > 0 ? 0 : LEGEND_COST;
}

/** How many times the labels a layout worsens are numbered too, or a number given up for them, and the rest laid out again. */
const YIELDS = 8;

/**
 * Lays the labels out, some with leaders and some numbered: those
 * written so, and of those left to the layout, the ones a badge names
 * better than any leader (`chooseNumbered`). With leaders first, as
 * labels nothing says to number are laid out: where those draw no
 * warning, there is nothing a number would better. Then with badges,
 * which stand only where the whole figure draws fewer warnings and no
 * label left its leader is named worse than it was (`worsened`): the
 * badges and the legend take room, and a label sent to the far side of
 * the figure to make it has paid for another's number. The legend is
 * tried on each side for a layout that worsens none (`layOutWith`); then
 * a label still worsened is numbered too, where its badge draws no more
 * warnings than its leader did; then the number nearest it is given up;
 * and at last the leaders stand. What
 * the leaders' layout measured of the drawing serves the numbering, which
 * comes after it and so changes nothing of it.
 */
function* layOutAll(
  items: readonly Item[],
  p: Style,
  drawing: Drawing,
  ctx: RenderContext,
): Steps<Laid> {
  const written = new Set(
    items.flatMap((it, i) => (it.numbered === true ? [i] : [])),
  );
  const { work } = drawing;
  const kept = placeBadges(
    items,
    written,
    Math.max(1, written.size),
    p,
    drawing,
    ctx,
  )!;
  const plain = (yield* layOutWith(items, kept, p, drawing, ctx))!;
  let best = plain;
  const leaders = work.done;
  if (
    (plain.off > 0 || plain.cost > legendCost(written)) &&
    items.some((it) => it.numbered === "auto" && it.shown)
  ) {
    work.until = leaders + Math.max(NUMBER_LEAST, NUMBER_SHARE * leaders);
    best = (yield* numbered(items, written, plain, p, drawing, ctx)) ?? plain;
    heardNumbering?.({
      leaders,
      numbers: work.done - leaders,
      spent: work.spent,
    });
  }
  heard?.(best.cost);
  return { layout: best.layout, badged: best.badged };
}

/**
 * The figure with some labels numbered, or undefined where its leaders
 * alone name it as well: the first of the layouts tried that draws fewer
 * warnings than `plain`, and names no label left its leader worse. It
 * stops where the work it is given runs out (`Work.until`), keeping the
 * leaders.
 */
function* numbered(
  items: readonly Item[],
  written: ReadonlySet<number>,
  plain: Weighed,
  p: Style,
  drawing: Drawing,
  ctx: RenderContext,
): Steps<Weighed | undefined> {
  const { work } = drawing;
  const leaders = new Map(yield* chooseNumbered(items, plain, p, drawing));
  /** The highest number the badges hold, never fewer than before, as another size is all weighed again. */
  let most = 1;
  let last: { readonly badges: Badges; readonly laid: Weighed } | undefined;
  /** The labels given back to their leaders, for others' sake. */
  const given = new Set<number>();
  for (let k = 0; k <= YIELDS && leaders.size > 0 && !work.spent; k++) {
    yield;
    const among = new Set([...written, ...leaders.keys()]);
    most = Math.max(most, among.size);
    const badges = placeBadges(items, among, most, p, drawing, ctx, leaders);
    if (badges === undefined || badges.spots.size === written.size) {
      return undefined;
    }
    // Where no badge asked for since found a place, all is as it was.
    const same =
      last !== undefined &&
      last.badges.r === badges.r &&
      last.badges.spots.size === badges.spots.size &&
      [...badges.spots.keys()].every((i) => last!.badges.spots.has(i));
    const laid = same
      ? last!.laid
      : yield* layOutWith(items, badges, p, drawing, ctx, plain);
    if (laid === undefined) {
      return undefined;
    }
    last = { badges, laid };
    const worse = worsened(laid, plain);
    if (worse.length === 0) {
      return laid.off < plain.off ||
        (laid.off === plain.off && laid.cost + legendCost(written) < plain.cost)
        ? laid
        : undefined;
    }
    // Numbered too, each badge to draw fewer than the leader it is
    // left, which draws more than it did, and so no more than it did.
    let more = false;
    for (const [i, it] of items.entries()) {
      const least = (plain.led.get(it.key)?.warned ?? 0) + 1;
      if (
        worse.includes(it.key) &&
        it.numbered === "auto" &&
        !given.has(i) &&
        (leaders.get(i) ?? 0) < least
      ) {
        leaders.set(i, least);
        more = true;
      }
    }
    if (more) {
      continue;
    }
    // Asked for already, and no badge of its own would do: the number
    // nearest it, whose badge is in its way, goes back to its leader.
    const from = items.filter((it) => worse.includes(it.key));
    const nearest = [...badges.spots]
      .filter(([i]) => !written.has(i))
      .map(([i, sats]) => ({
        i,
        away: Math.min(
          ...sats.flatMap(({ at }) =>
            from.map(({ end: { point: q } }) =>
              Math.hypot(at[0] - q[0], at[1] - q[1]),
            ),
          ),
        ),
      }))
      .reduce<{ i: number; away: number } | undefined>(
        (a, b) => (a === undefined || b.away < a.away ? b : a),
        undefined,
      );
    if (nearest === undefined) {
      return undefined;
    }
    leaders.delete(nearest.i);
    given.add(nearest.i);
  }
  return undefined;
}

/** The labels with leaders laid out one way, and the legend set among them. */
interface Around {
  readonly layout: Layout;
  readonly stands: Arranged | undefined;
  readonly legend: Legend;
}

/**
 * The labels laid out with these badges: the rest with leaders, kept off
 * the badges, and the legend where it stands clear of them all
 * (`legendAmong`). Where no place in the view is clear, the legend takes
 * a place on each side with room in turn, the labels laid out again to
 * keep off it (`legendSides`). Of these layouts, the one that draws the
 * fewest warnings comes first, and then the one whose leaders cross the
 * fewest parts.
 *
 * Against `was`, the labels all on leaders, the rest are left where they
 * stood there and settled, so that what the badges free is not paid for
 * by labels that read well, nor the figure searched whole again. The
 * legend then takes the one side that worsens the fewest of them where
 * they stood: settled round two, the second seldom did better, and the
 * work ran out sooner. A legend the view has no room for is cut off, a
 * broken picture, so there is none.
 */
function* layOutWith(
  items: readonly Item[],
  { r, size, spots }: Badges,
  p: Style,
  drawing: Drawing,
  ctx: RenderContext,
  was?: Weighed,
): Steps<Weighed | undefined> {
  const badged = items.filter((_, i) => spots.has(i));
  const rest = items.filter((_, i) => !spots.has(i));
  drawing.keep([]);
  if (badged.length === 0) {
    const { layout, stands } = yield* spreadOut(rest, p, drawing);
    return weighed({ layout, stands }, rest, new Map(), 0, drawing);
  }
  const figure = items.reduce<Box>((b, it) => union(b, it.figure), EMPTY_BOX);
  const lineOf = linesOf(
    badged.map((it) => it.label),
    r,
    p,
    ctx,
  );
  const n = badged.length;
  // Each badge with its number's digits, as drawn (`badge`), which a
  // leader's dot must not lie on.
  const digitsOf = (n: number, at: Vec): Box[] => {
    const text = String(n);
    const ink = ctx.ink({
      kind: "text",
      text,
      size,
      at,
      align: "center",
      valign: "middle",
      weight: "semibold",
    });
    const w = (ink.x1 - ink.x0) / text.length;
    return Array.from({ length: text.length }, (_, j) => ({
      x0: ink.x0 + j * w,
      y0: ink.y0,
      x1: ink.x0 + (j + 1) * w,
      y1: ink.y1,
    }));
  };
  // Numbered in the order written, as the legend lists them.
  const sat = [...spots].sort(([i], [j]) => i - j).map(([, sats]) => sats);
  const shownSat = sat.map((sats, k) => (badged[k]!.shown ? sats : []));
  const badges: Badge[] = shownSat.flatMap((sats, k) =>
    sats.map(({ at }) => ({ at, r, size, digits: digitsOf(k + 1, at) })),
  );
  const ticks = shownSat.flatMap((sats) =>
    sats.flatMap(({ tick }) => (tick === undefined ? [] : [tick])),
  );
  const seats = shownSat.flat().reduce((sum, s) => sum + s.cost, 0);
  const weigh = ({ layout, stands, legend }: Around): Weighed => {
    const out = new Map<string, Badged>();
    badged.forEach((it, k) => {
      const wrap = legend.lines[k]!.wrap;
      out.set(it.key, {
        spots: sat[k]!.map((s) => s.spot),
        number: k + 1,
        r,
        size,
        line: legend.boxes[k]!,
        ...(wrap === undefined ? {} : { wrap }),
      });
    });
    // A numbered label's part that cannot be seen, as nothing of it shows
    // or the badges and dots cover all that does, is warned of as for a
    // leader's; the leaders' own are in their cost.
    const led = rest.filter((it) => it.shown);
    const dots = [
      ...badges,
      ...(stands?.paths ?? []).flatMap((ps, i) =>
        ps.flatMap((path, k) => drawing.dotsOf(path, led[i]!.ends[k])),
      ),
    ];
    const unseen = badged
      .filter((it) => it.shown)
      .flatMap((it) => it.ends)
      .filter((end) => drawing.unseenUnder(dots, end)).length;
    return weighed({ layout, stands }, rest, out, seats + unseen, drawing);
  };
  const none = { layout: new Map<string, Placement>(), stands: undefined };
  type Way = () => Steps<Omit<Around, "legend">>;
  /** The labels laid out and the legend among them, or on each side in turn where no place is clear. */
  const settled = function* (way: Way): Steps<void> {
    drawing.keep(badges, ticks);
    const laid = rest.length > 0 ? yield* way() : none;
    const legend = legendAmong(n, lineOf, figure, p, drawing, rest, laid);
    if (legend !== undefined) {
      consider({ ...laid, legend });
      return;
    }
    const meets = meetsLabels(p, rest, laid);
    const sides = [...legendSides(n, lineOf, figure, p.gap, drawing, meets)];
    for (const each of was === undefined || rest.length === 0
      ? sides
      : [yield* likeliest(sides, was)]) {
      drawing.keep(badges, ticks, each, p);
      consider({ ...(rest.length > 0 ? yield* way() : none), legend: each });
    }
  };
  /** The side that worsens the fewest labels left where they stood, the likeliest to do once they are settled round it. */
  const likeliest = function* (
    sides: readonly Legend[],
    was: Weighed,
  ): Steps<Legend> {
    const led = seeing(rest, drawing)
      .map((it) => onPieceOf(it, was.led.get(it.key)?.piece))
      .filter((it) => it.shown);
    const were = led.map((it) => was.led.get(it.key)!);
    const choices = were.map((l) => l.choice);
    const tried: { side: Legend; at: Arranged; over: number }[] = [];
    for (const side of sides) {
      drawing.keep(badges, ticks, side, p);
      const at = yield* arrange(led, choices, p, drawing);
      tried.push({ side, at, over: overWarned(at, were) });
    }
    return tried.reduce((a, b) =>
      (b.at.off - a.at.off || b.over - a.over || b.at.cost - a.at.cost) < 0
        ? b
        : a,
    ).side;
  };
  const crosses = (at: Weighed): number =>
    [...at.led.values()].reduce((sum, l) => sum + l.through, 0);
  let best: Weighed | undefined;
  const consider = (around: Around): void => {
    const at = weigh(around);
    if (
      best === undefined ||
      at.off < best.off ||
      (at.off === best.off &&
        (at.cost < best.cost ||
          (at.cost === best.cost && crosses(at) < crosses(best))))
    ) {
      best = at;
    }
  };
  yield* settled(() =>
    was === undefined
      ? spreadOut(rest, p, drawing)
      : keepPlaces(rest, was.led, p, drawing),
  );
  return best!;
}

/** How many warnings an arrangement's labels draw over what each did in a layout before. */
function overWarned(a: Arranged, were: readonly Led[]): number {
  return a.warned.reduce(
    (sum, n, i) => sum + Math.max(0, n - were[i]!.warned),
    0,
  );
}

/** A layout with what it costs, whole and label by label, as the check counts it. */
function weighed(
  laid: { readonly layout: Layout; readonly stands: Arranged | undefined },
  rest: readonly Item[],
  badged: ReadonlyMap<string, Badged>,
  badges: number,
  drawing: Drawing,
): Weighed {
  const { layout, stands } = laid;
  const led = new Map<string, Led>();
  let cost = (stands?.cost ?? 0) + badges;
  for (const [i, it] of rest.filter((each) => each.shown).entries()) {
    const long = drawing.longRuns(stands!.paths[i]!, it);
    const piece = layout.get(it.key)?.piece;
    cost += long;
    led.set(it.key, {
      warned: stands!.warned[i]! + long,
      through: stands!.through[i]!,
      choice: stands!.choices[i]!,
      ...(piece === undefined ? {} : { piece }),
    });
  }
  return { layout, badged, off: stands?.off ?? 0, cost, led };
}

/** Labels left where they stood in a layout before, and settled from there, one move at a time. */
function* keepPlaces(
  rest: readonly Item[],
  were: ReadonlyMap<string, Led>,
  p: Style,
  drawing: Drawing,
): Steps<{ readonly layout: Layout; readonly stands: Arranged }> {
  const { work } = drawing;
  work.limit = Math.min(work.done + SETTLE_BUDGET, work.until);
  drawing.seeing = true;
  const led = rest.filter((it) => it.shown).map((it) => were.get(it.key)!);
  const { layout, best } = yield* layOut(
    seeing(rest, drawing).map((it) => onPieceOf(it, were.get(it.key)?.piece)),
    p,
    drawing,
    {
      from: led.map((l) => l.choice),
      settles: (a, b) => {
        // A label drawing more than it did rules a layout out, however
        // few the rest draw, so fewest of those first.
        const by = a.off - b.off || overWarned(a, led) - overWarned(b, led);
        return by < 0 || (by === 0 && lessTangled(a, b));
      },
    },
  );
  return {
    layout: toned(
      rest,
      new Map(
        [...layout].map(([key, at]) => {
          const piece = were.get(key)?.piece;
          return [key, piece === undefined ? at : { ...at, piece }];
        }),
      ),
      p,
      drawing,
    ),
    stands: best,
  };
}

/**
 * The labels left to the layout that a badge might name better than
 * their best leader would: each whose leader draws a warning as laid out,
 * and from every other place it may take, with no other label about
 * (`soloCost`), with the fewest it draws. Its badge must draw fewer
 * (`placeBadges`), both counted in one measure, the warnings the check
 * gives. Where they tie the leader stands, as its name is read without
 * looking its number up.
 */
function* chooseNumbered(
  items: readonly Item[],
  plain: Weighed,
  p: Style,
  drawing: Drawing,
): Steps<ReadonlyMap<number, number>> {
  const leaders = new Map<number, number>();
  drawing.seeing = true;
  drawing.keep([]);
  const seen = seeing(items, drawing);
  for (const [i, it] of seen.entries()) {
    // A part its own dot hides is seen beside a badge; one nothing of
    // which shows is warned of however it is named.
    const never = it.ends.filter(
      (end) => drawing.neverSeen(end) && !drawing.wholly(end),
    ).length;
    let least = (plain.led.get(it.key)?.warned ?? 0) + never;
    if (!it.shown || it.numbered !== "auto" || least === 0) {
      continue;
    }
    for (const choice of choicesFor(it, p, drawing)) {
      if (least === never || drawing.work.spent) {
        break;
      }
      yield;
      const place = yield* soloCost(it, choice, p, drawing);
      least = Math.min(least, place.warned(least - never) + never);
    }
    if (least > 0) {
      leaders.set(i, least);
    }
  }
  return leaders;
}

/** Where the numbered labels' badges sit, by label, and their size. */
interface Badges {
  readonly r: number;
  readonly size: number;
  readonly spots: ReadonlyMap<number, readonly Sat[]>;
}

/** A badge set on its part: where, and the warnings the check gives it there. */
interface Sat {
  readonly spot: Seat;
  readonly at: Vec;
  readonly tick?: readonly [Vec, Vec];
  readonly cost: number;
  /** Whether it passes, but among many other parts (`CROWDED`). */
  readonly crowded?: true;
}

/** A badge's size: its number's, and its radius, to hold a number up to `most`. */
function badgeSize(
  most: number,
  p: Pick<Style, "size">,
  ctx: RenderContext,
): { readonly r: number; readonly size: number } {
  const size = Math.max(0.2, p.size * 0.8);
  const sample = ctx.measure({
    kind: "text",
    text: "8".repeat(String(most).length),
    size,
    at: [0, 0],
    align: "center",
    valign: "middle",
  });
  return {
    size,
    r: Math.max(size * 0.8, (sample.x1 - sample.x0) / 2 + 0.06),
  };
}

/**
 * Sets badges on the parts of the labels `among`, the smallest parts
 * first, which have the fewest places for one. A label in `leaders`
 * takes its badges only where they draw fewer warnings than its best
 * leader does, given there; any other takes them whatever they draw.
 * Each is wide enough for the number `most`. Given `leaders`, undefined
 * where the view has no room for the legend, or the work runs out.
 */
function placeBadges(
  items: readonly Item[],
  among: ReadonlySet<number>,
  most: number,
  p: Style,
  drawing: Drawing,
  ctx: RenderContext,
  leaders?: ReadonlyMap<number, number>,
): Badges | undefined {
  const { r, size } = badgeSize(most, p, ctx);
  const area = (it: Item) =>
    Math.min(
      ...it.ends.map((end) => {
        const b = spotBox(end);
        return b === undefined ? 0 : (b.x1 - b.x0) * (b.y1 - b.y0);
      }),
    );
  const labeled = items.filter((it) => it.shown).flatMap((it) => it.ends);
  const taken: Box[] = [];
  const spots = new Map<number, readonly Sat[]>();
  const order = [...among].sort(
    (i, j) => area(items[i]!) - area(items[j]!) || i - j,
  );
  for (const i of order) {
    const it = items[i]!;
    const from = taken.length;
    const sats: Sat[] = [];
    let blocked = false;
    for (const end of it.ends) {
      const must = leaders?.get(i) === undefined;
      const best = placeBadge(end, r, drawing, taken, labeled, must);
      if (leaders !== undefined && drawing.work.spent) {
        return undefined;
      }
      blocked ||= best.blocked;
      sats.push(best.sat);
      if (it.shown) {
        taken.push(...roomOfBadge(best.sat, r));
      }
    }
    const least = leaders?.get(i);
    const cost = sats.reduce((sum, s) => sum + s.cost, 0);
    if (least !== undefined && (blocked || cost >= least)) {
      taken.length = from;
      continue;
    }
    spots.set(i, sats);
    // A legend only grows, so one the view has no room for already ends it.
    if (
      leaders !== undefined &&
      !legendFits(items, spots, r, p, drawing, ctx)
    ) {
      return undefined;
    }
  }
  return { r, size, spots };
}

/** Whether the view has room for the legend of the labels numbered so far, with nothing else about. */
function legendFits(
  items: readonly Item[],
  spots: ReadonlyMap<number, unknown>,
  r: number,
  p: Style,
  drawing: Drawing,
  ctx: RenderContext,
): boolean {
  const badged = items.filter((_, i) => spots.has(i)).map((it) => it.label);
  const figure = items.reduce<Box>((b, it) => union(b, it.figure), EMPTY_BOX);
  drawing.keep([]);
  const lineOf = linesOf(badged, r, p, ctx);
  return (
    legendAt(badged.length, lineOf, figure, p.gap, drawing, () => true) !==
    undefined
  );
}

/** The boxes a badge and its tick take, which nothing else is set on. */
function roomOfBadge(s: Pick<Sat, "at" | "tick">, r: number): Box[] {
  return [disc(s.at, r), ...(s.tick === undefined ? [] : [tickBox(s.tick)])];
}

function tickBox([a, b]: readonly [Vec, Vec]): Box {
  return {
    x0: Math.min(a[0], b[0]),
    y0: Math.min(a[1], b[1]),
    x1: Math.max(a[0], b[0]),
    y1: Math.max(a[1], b[1]),
  };
}

/** The golden ratio's fraction, whose multiples spread evenly over a unit however many are taken. */
const GOLDEN = 0.6180339887498949;

/** The most points on a part a badge is tried at. */
const BADGE_TRIES = 48;

/** How far off its part a badge beside it stands, rim to part, in its radii: the length of its tick, about. */
const BADGE_OFF = [0.6, 1, 1.5];

/** The most points along a part a badge beside it is tried from. */
const BESIDE_TRIES = 32;

/** How far round a tick's end its part must run alone for it to be plain which part it ends on, in the badge's radii. */
const TICK_END = 0.4;

/**
 * Where a badge names its part best: the first of its places, best first
 * (`Drawing.seatsOf`), that covers no other badge and none of the
 * drawing's letters, nor leaves the view. `blocked` says no place was
 * free of that.
 */
function placeBadge(
  end: End,
  r: number,
  drawing: Drawing,
  taken: readonly Box[],
  labeled: readonly End[],
  must = false,
): { readonly sat: Sat; readonly blocked: boolean } {
  const open = (s: Sat): boolean =>
    drawing.openTo(disc(s.at, r + BADGE_RIM)) &&
    roomOfBadge(s, r + BADGE_RIM).every(
      (mine) => !taken.some((t) => intersects(t, mine)),
    );
  const { on, beside } = seatsOf(end, r, drawing, labeled);
  const best = on(open, must);
  // Where every place is ruled out, the least of them is what is drawn if
  // the label must be numbered, so all the check says of it counts.
  const told = (sat: Sat): Sat =>
    sat.cost > 0 && drawing.partShown(end)?.at(sat.at[0], sat.at[1]) === true
      ? { ...sat, cost: drawing.misplacedWhole(sat.at, r, end, labeled) }
      : sat;
  if (best?.cost === 0 && best.crowded !== true) {
    return { sat: best, blocked: false };
  }
  // Every place on the part would be warned of, is taken, or is crowded:
  // one beside it, if that draws fewer, or none as well.
  for (const make of beside()) {
    if (open(make.sat)) {
      const cost = make.cost();
      if (best === undefined || cost < best.cost || cost === 0) {
        const sat = { ...make.sat, cost };
        if (cost === 0 || best === undefined) {
          return { sat, blocked: false };
        }
      }
    }
  }
  return best === undefined
    ? { sat: told(on(() => true, must)!), blocked: true }
    : { sat: told(best), blocked: false };
}

/** The places a badge may take on its part, best first, and beside it, each weighed only when it is reached. */
interface Seats {
  /** The best on its part of those `open` lets it take; where none passes the check, `must` weighs in full those it warns of least. */
  readonly on: (open: (s: Sat) => boolean, must: boolean) => Sat | undefined;
  readonly beside: () => readonly {
    readonly sat: Sat;
    readonly cost: () => number;
  }[];
}

/**
 * The places a badge may take, whatever else is numbered. On its part: at
 * its middle or the point "at" pins it to, and along all of it that
 * shows. Those the check gives fewest warnings come first; then those
 * that cover the least of other parts' outlines, so the nerves between
 * the ribs are named out along one and not where all of them meet the
 * cord; and then those nearest the middle, weighed against how much of
 * the badge lies off the part (BADGE_NEAR). Beside it, for a part
 * smaller than a badge or crossed all along: on open ground clear of
 * every part, with a short tick from where the part runs alone if it does
 * anywhere; then with the least of other parts' outlines round it, and
 * then nearest the middle by the shortest tick.
 */
function seatsOf(
  end: End,
  r: number,
  drawing: Drawing,
  labeled: readonly End[],
): Seats {
  const key = `${end.node}.${end.part ?? end.drawn?.part ?? end.point.join()} ${r}`;
  const known = drawing.seats.get(key);
  if (known !== undefined) {
    return known;
  }
  const b = spotBox(end);
  const shown = drawing.partShown(end);
  const stands = (spot: Seat): Omit<Sat, "cost"> => ({
    spot,
    ...settle(spot, end, r),
  });
  const shareOf = ([x, y]: Vec): Vec => {
    const w = b!.x1 - b!.x0;
    const h = b!.y1 - b!.y0;
    return [w > 0 ? (x - b!.x0) / w : 0, h > 0 ? (y - b!.y0) / h : 0];
  };
  const from = (q: Vec) => Math.hypot(q[0] - end.point[0], q[1] - end.point[1]);
  const points = shown === undefined ? [] : drawing.along(end);
  // Spread over all of them by a step that falls in with no row or
  // column of the grid they were taken on: every twelfth of a grid 24
  // wide would lie in two columns.
  const some = (most: number): readonly Vec[] =>
    points.length <= most
      ? points
      : [
          ...new Set(
            Array.from(
              { length: most },
              (_, k) => points[Math.floor(((k * GOLDEN) % 1) * points.length)]!,
            ),
          ),
        ];
  const span =
    b === undefined ? 0 : Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / BADGE_NEAR;
  const away = (q: Vec) => (span > 0 ? from(q) / span : 0);
  const pinned: Seat = b === undefined ? {} : { share: shareOf(end.point) };
  // Nearest the middle first, each weighed as it is reached.
  const spots = [
    pinned,
    ...(b === undefined
      ? []
      : some(BADGE_TRIES).map((q): Seat => ({ share: shareOf(q) }))),
  ]
    .map((spot) => {
      const s = stands(spot);
      return { s, away: away(s.at) };
    })
    .sort((u, v) => u.away - v.away);
  const weighed: { sat: Sat; others: number; poor: number }[] = [];
  const before = (u: (typeof weighed)[number], v: (typeof weighed)[number]) =>
    u.sat.cost - v.sat.cost || u.others - v.others || u.poor - v.poor;
  const on: Seats["on"] = (open, must) => {
    let best: (typeof weighed)[number] | undefined;
    for (let k = 0; k < spots.length; k++) {
      const { s, away: near } = spots[k]!;
      // None farther can do better than one that covers no outline of
      // another part, wholly on its own.
      if (best?.sat.cost === 0 && best.others === 0 && best.poor <= near) {
        break;
      }
      let w = weighed[k];
      if (w === undefined) {
        // Off its part, or hiding it, it is ruled out by a glance: only a
        // place that passes is worth reading the ground beneath.
        let cost = drawing.misplaced(s.at, r, end, false, labeled);
        const ground =
          shown === undefined || cost > 0
            ? undefined
            : drawing.ground(s.at, r, end);
        cost += ground?.amid === undefined ? 0 : 1;
        const others = outlineStep(ground?.others ?? 0);
        w = {
          sat: { ...s, cost, ...(others > CROWDED ? { crowded: true } : {}) },
          others,
          poor: near + (ground?.off ?? 0),
        };
        weighed.push(w);
      }
      if (open(w.sat) && (best === undefined || before(w, best) < 0)) {
        best = w;
      }
    }
    if (must && shown !== undefined && best !== undefined) {
      const { cost } = best.sat;
      if (cost > 0) {
        return weighed
          .filter((w) => w.sat.cost === cost && open(w.sat))
          .map((w) => ({
            ...w,
            full: drawing.misplacedWhole(w.sat.at, r, end, labeled),
          }))
          .reduce((a, w) => (w.full < a.full ? w : a)).sat;
      }
    }
    return best?.sat;
  };
  let beside: ReturnType<Seats["beside"]> | undefined;
  const seats: Seats = {
    on,
    beside: () =>
      (beside ??= (points.length > 0 ? some(BESIDE_TRIES) : [end.point])
        .flatMap((q) => {
          const alone =
            shown !== undefined &&
            drawing.ground(q, r * TICK_END, end, r).amid === undefined;
          return BADGE_OFF.flatMap((off) =>
            DIRECTIONS.flatMap((u) => {
              const d = (1 + off) * r;
              const at: Vec = [q[0] + d * u[0], q[1] + d * u[1]];
              if (!drawing.clearGround(at, r)) {
                return [];
              }
              const s = stands({
                ...(b === undefined ? {} : { share: shareOf(q) }),
                beside: [d * u[0], d * u[1]],
              });
              return [
                {
                  sat: { ...s, cost: 0 },
                  cost: () =>
                    drawing.misplaced(at, r, end, true, labeled) +
                    warnedOf(drawing.blockers(s.tick!, end)),
                  alone: alone ? 0 : 1,
                  others: outlineStep(
                    drawing.ground(at, r * BESIDE_ROUND, end, r).others,
                  ),
                  poor: away(q) + off,
                },
              ];
            }),
          );
        })
        .sort(
          (u, v) => u.alone - v.alone || u.others - v.others || u.poor - v.poor,
        )),
  };
  drawing.seats.set(key, seats);
  return seats;
}

/**
 * How much of other parts' outlines a badge may cover, in the steps of
 * `outlineStep`, before a place beside its part is the plainer: the two
 * edges of one that crosses it whole. The arm's nerves leave the neck
 * among all the rest, where the check passes a badge on them only over
 * the spinal cord.
 */
const CROWDED = 8;

/**
 * An outline's length as places are ranked by it, in steps of half a
 * badge's radius: less than that tells a reader nothing, and would send
 * a badge along its part for a sliver.
 */
function outlineStep(cells: number): number {
  return Math.round((2 * cells) / AMID_CELLS);
}

/** How far round a badge beside its part others' outlines are looked for, in its radii. */
const BESIDE_ROUND = 1.6;

/**
 * What standing a part's whole length from its middle costs a badge,
 * against lying wholly off it, 1: a badge leaves the middle for a place
 * that holds much more of it, not for a sliver.
 */
const BADGE_NEAR = 0.5;

/** Room round a badge's rim, for the ring it is drawn with. */
const BADGE_RIM = 0.04;

/**
 * Labels as a layout searching the drawing at rest sees them: each end
 * moved to where its part shows (`End.drawing`).
 */
function seeing(items: readonly Item[], drawing: Drawing): Item[] {
  return items.map((it) => {
    const ends = it.ends.map((end): End => ({ ...end, drawing }));
    return {
      ...it,
      end: it.ends[0] === it.end ? ends[0]! : { ...it.end, drawing },
      ends,
    };
  });
}

/** A box of a size about its middle. */
function boxAt(at: Vec, w: number, h: number): Box {
  return box(at[0] - w / 2, at[1] - h / 2, w, h);
}

/** The middle of the edge of a label's box that faces its figure. */
function facing(side: Side, b: Box): Vec {
  const [mx, my] = middle(b);
  return side === "right"
    ? [b.x0, my]
    : side === "left"
      ? [b.x1, my]
      : side === "above"
        ? [mx, b.y0]
        : [mx, b.y1];
}

/** A label's box of a size, the middle of its edge facing its figure at `at`. */
function boxFacing(side: Side, at: Vec, w: number, h: number): Box {
  return side === "right"
    ? box(at[0], at[1] - h / 2, w, h)
    : side === "left"
      ? box(at[0] - w, at[1] - h / 2, w, h)
      : side === "above"
        ? box(at[0] - w / 2, at[1], w, h)
        : box(at[0] - w / 2, at[1] - h, w, h);
}

/** Where a label's words stand at its placement. */
function placedBox(it: Item, at: Placement): Box {
  const size = sizeAt(it, at);
  return at.inside
    ? boxAt(at.at, size.w, size.h)
    : boxFacing(at.side, at.at, size.w, size.h);
}

/** Each label's placement, with how its words are painted there (`toneOf`). */
function toned(
  items: readonly Item[],
  layout: Layout,
  p: Style,
  drawing: Drawing,
): Layout {
  const out = new Map(layout);
  for (const it of items) {
    const at = layout.get(it.key);
    if (at === undefined || p.halo !== undefined) {
      continue;
    }
    const tone = toneOf(it.label.color, p, placedBox(it, at), drawing);
    if (tone !== undefined) {
      out.set(it.key, { ...at, tone });
    }
  }
  return out;
}

/**
 * The contrast words need with what lies beneath them to read: WCAG's
 * for large text, as a label's is. The palette's ink over its accent
 * colors, which labels have always been set in, has about this.
 */
const READS = 3;

/** The ink a light theme draws words in, kept for a pale ground in any theme. */
const DARK_INK = "#222222";

/**
 * How a label's words must be painted to read where they stand, or
 * undefined where their own color reads. A drawing in its true colors,
 * a cream shell or a black spider, stays as it is in every theme while
 * the theme's ink goes from pale to dark, so words set inside it in
 * that ink vanish in one theme or the other. Judged in both, at points
 * across the words, against all that is drawn beneath them.
 */
function toneOf(
  asked: string | undefined,
  p: Style,
  b: Box,
  drawing: Drawing,
): Tone | undefined {
  const grounds = drawing.groundsOf(b);
  const least = (dark: RGBA, light: RGBA) =>
    Math.min(
      ...grounds.map((g) =>
        Math.min(contrast(dark, g.dark), contrast(light, g.light)),
      ),
    );
  const own = parseColor(asked ?? p.color);
  if (least(own, onLight(own)) >= READS) {
    return undefined;
  }
  // A color the author chose is kept, with a halo.
  if (asked !== undefined || p.color !== "ink") {
    return "halo";
  }
  const pale = least(INK, INK);
  const ink = parseColor(DARK_INK);
  const dark = least(ink, ink);
  return Math.max(pale, dark) < READS ? "halo" : pale >= dark ? "pale" : "dark";
}

/**
 * A label whose leaders end where its layout found its parts showing
 * (`Placement.seen`), at those points of its parts as drawn now.
 */
function seenIn(it: Item, seen: Placement["seen"]): Item {
  if (seen === undefined) {
    return it;
  }
  const ends = it.ends.map((end, k) => {
    const share = seen[k];
    return share === undefined || end.box === undefined
      ? end
      : { ...end, seen: shareIn(end.box, share) };
  });
  return { ...it, end: ends.length === 1 ? ends[0]! : it.end, ends };
}

/** A label drawn where its placement puts it, its leader to its part as drawn now. */
function drawPlaced(it: Item, at: Placement, style: Style): Element[] {
  const size = sizeAt(it, at);
  const b = placedBox(it, at);
  const p: Style = {
    ...style,
    ...(size.wrap === undefined ? {} : { maxWidth: size.wrap }),
    ...(at.tone === undefined ? {} : { tone: at.tone }),
  };
  if (at.inside) {
    const anchor =
      it.ends.length > 1
        ? it.end.point
        : (it.end.seen ?? partPoints(it.end)[at.along] ?? it.end.point);
    return drawInside(
      { label: it.label, box: b, leaders: insideLeaders(it, anchor, b) },
      p,
      it.ends.map((end) => dotOn(end, p)),
    );
  }
  if (it.ends.length === 1) {
    return draw(
      it.label,
      p,
      at.side,
      b,
      [leaderTo(it.end, at, b)],
      [dotOn(it.end, p)],
    );
  }
  if (at.comb === true) {
    return draw(
      it.label,
      p,
      at.side,
      b,
      combLeaders(it.ends, at.side, b, it.figure),
      it.ends.map((end) => dotOn(end, p)),
      true,
    );
  }
  // One leader to each part, each its own way out, as laid out.
  const leaders = it.ends.map((end, k) => {
    const exit = at.exits?.[k];
    return leaderTo(
      end,
      { side: at.side, ...(exit === undefined ? {} : { exit }) },
      b,
    );
  });
  return draw(
    it.label,
    p,
    at.side,
    b,
    leaders,
    it.ends.map((end) => dotOn(end, p)),
  );
}

/**
 * The leaders of a label set inside its figure: from the point beside
 * which it stands on its part; for a label to several parts, from each
 * part to where they meet, the point of its box nearest the middle of
 * them, so they read as one leader, split.
 */
function insideLeaders(it: Pick<Item, "ends">, anchor: Vec, b: Box): Vec[][] {
  const touch = touchOf(anchor, b);
  return it.ends.length === 1
    ? [[anchor, touch]]
    : it.ends.map((e) => [startOn(e, touch), touch]);
}

/**
 * The leaders of a label to parts in a row along its side, drawn as a
 * comb: a spine along the side, halfway between the figure and the
 * label, out to over each part, and from it one tooth straight in to
 * each, square to the side, so a class of members along a truss is each
 * met head on rather than by long slanting leaders across the others.
 * Each is a whole path from its part to the label, its tooth first;
 * they share the spine and the tail from it to the label.
 */
function combLeaders(
  ends: readonly End[],
  side: Side,
  b: Box,
  figure: Box,
): Vec[][] {
  const { touch } = leaderPoints(side, b);
  const across = side === "left" || side === "right";
  const out = outward(side);
  // How far out from the figure the label's tail begins.
  const edge =
    side === "right"
      ? figure.x1
      : side === "left"
        ? -figure.x0
        : side === "above"
          ? figure.y1
          : -figure.y0;
  const reach = touch[0] * out[0] + touch[1] * out[1] - edge;
  const tail = Math.max(TAIL, reach / 2);
  const knee: Vec = [touch[0] - out[0] * tail, touch[1] - out[1] * tail];
  return ends.map((e) => {
    const over: Vec = across ? [knee[0], e.point[1]] : [e.point[0], knee[1]];
    const from = startOn(e, over);
    return sameVec(over, knee)
      ? [from, knee, touch]
      : [from, over, knee, touch];
  });
}

/**
 * Whether a label's parts lie in a row along its side more than across
 * it, as a truss's diagonals lie along its top: a comb meets them
 * squarely, where a fan of leaders from one point would slant across.
 */
function inRow(ends: readonly End[], side: Side): boolean {
  const xs = ends.map((e) => e.point[0]);
  const ys = ends.map((e) => e.point[1]);
  const dx = Math.max(...xs) - Math.min(...xs);
  const dy = Math.max(...ys) - Math.min(...ys);
  return side === "left" || side === "right" ? dy > dx : dx > dy;
}

/** The leader of a label placed outside, from its part as drawn now. */
function leaderTo(
  end: End,
  at: Pick<Extract<Placement, { inside: false }>, "side" | "exit" | "slant">,
  b: Box,
): Vec[] {
  const { touch, knee } = leaderPoints(at.side, b);
  if (at.slant !== undefined) {
    const s = slantFrom(end, at.slant);
    if (s !== undefined) {
      return s.elbow === undefined
        ? [s.from, knee, touch]
        : [s.from, s.elbow, knee, touch];
    }
  }
  if (at.exit !== undefined && end.box !== undefined) {
    const c = end.point;
    return [startOn(end, [c[0] + at.exit[0], c[1] + at.exit[1]]), knee, touch];
  }
  return defaultLeader(end, at.side, b);
}

/** The props a label draws with. */
interface Style {
  readonly size: number;
  readonly color: string;
  readonly line: string;
  readonly width: number;
  readonly dot: boolean;
  readonly gap: number;
  readonly maxWidth?: number | undefined;
  readonly halo?: boolean | string | undefined;
  /** How its words are painted to read where they stand; see `toneOf`. */
  readonly tone?: Tone | undefined;
}

/**
 * What a label is asked to try: a side of its figure, slid `slide`
 * along it from level with its part, or a place inside the figure
 * beside its part ("within"), or the nearest clear place near its part,
 * inside the figure or out ("near").
 */
type Choice =
  | { readonly side: Side; readonly slide: number }
  | { readonly inside: "within" | "near" };

/** How far along its side a label may be slid to clear its leader, nearest first. */
const SLIDES = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];

/** How many rounds of trying each label's other places the search makes. */
const ROUNDS = 3;

/**
 * Lays out every label, as a figure's labels are set by hand: each
 * first where it was asked to go, or for "auto", on the side its part
 * lies toward from which its leader runs clear. Where a leader still
 * runs through or along another part, crosses another leader or another
 * label's words, or a label runs out of the camera's view, the labels
 * that may move try their other places, every side, slid along it, inside the
 * figure beside the part and the nearest clear place near it, and the
 * layout keeps whichever misleads least, so the author need not try
 * sides by hand. A label given a side keeps it while its leader runs
 * clear there. The search is the same for the same drawing, so the
 * check and the viewer find the same layout. Given `from`, the labels'
 * places in a layout found already, it only settles them from there,
 * one move at a time, to the layout that `settles` says reads better;
 * `kicks` says whether the search kicks (`kick`).
 */
function* layOut(
  items: readonly Item[],
  p: Style,
  drawing: Drawing,
  how: {
    readonly from?: readonly Choice[];
    readonly kicks?: boolean;
    readonly nearest?: boolean;
    readonly settles?: (a: Arranged, b: Arranged) => boolean;
  } = {},
): Steps<{ readonly layout: Layout; readonly best: Arranged }> {
  const { from, kicks = true, nearest = false, settles = lessTangled } = how;
  const shownItems = items.filter((it) => it.shown);
  const first = [...(from ?? [])];
  if (from === undefined) {
    for (const it of shownItems) {
      yield;
      first.push(
        nearest && it.label.side === "auto"
          ? nearestSide(it, drawing)
          : firstChoice(it, p, drawing),
      );
    }
  }
  let best = yield* arrange(shownItems, first, p, drawing);
  if (misleads(best)) {
    const placesOf = placesAlone(shownItems, p, drawing);
    const reads = from === undefined ? better : settles;
    const begun = drawing.work.done;
    best =
      from === undefined
        ? yield* search(shownItems, first, best, p, drawing, kicks, placesOf)
        : yield* resolve(
            shownItems,
            first,
            best,
            p,
            drawing,
            placesOf,
            ROUNDS,
            Infinity,
            settles,
            how.settles !== undefined,
          );
    best = yield* unblock(
      shownItems,
      best,
      p,
      drawing,
      placesOf,
      reads,
      drawing.work.done - begun,
    );
    best = yield* offWords(shownItems, best, p, drawing);
  }
  const out = new Map(best.placements);
  // A label given a side that stands elsewhere says why, so the author
  // can make room for it there rather than take it out.
  for (const [i, it] of shownItems.entries()) {
    const asked = it.label.side;
    const at = out.get(it.key);
    if (
      asked === "auto" ||
      asked === "inside" ||
      at === undefined ||
      (!at.inside && at.side === asked)
    ) {
      continue;
    }
    const refused = yield* refusal(shownItems, i, asked, best, p, drawing);
    out.set(it.key, { ...at, refused });
  }
  // A hidden label keeps its key, drawn clear, so focus and pulse can
  // name it and it fades in where it will stand rather than appear
  // from nowhere; it takes no room from the labels that show.
  const taken = shownItems.flatMap((it) => {
    const at = best.placements.get(it.key);
    return at?.inside === true ? [boxAt(at.at, it.w, it.h)] : [];
  });
  for (const it of items) {
    if (!it.shown) {
      yield;
      const first = firstChoice(it, p, drawing);
      out.set(it.key, yield* alone(it, first, p, drawing, taken));
    }
  }
  return { layout: out, best };
}

/**
 * Whether one searched layout misleads less than another: fewer labels
 * out of view, then fewer warnings, then shorter leaders.
 */
function leastCost(a: Arranged, b: Arranged): boolean {
  return (
    a.off < b.off ||
    (a.off === b.off &&
      (a.cost < b.cost || (a.cost === b.cost && a.length < b.length - 1e-6)))
  );
}

/**
 * The side of its figure nearest a label's part, among those on which
 * it fits in the view and clear of the nodes around, nearest first.
 */
function nearestSide(it: Item, drawing: Drawing): Choice {
  const [x, y] = it.end.point;
  const f = it.figure;
  const gaps: Record<Side, number> = {
    left: x - f.x0,
    right: f.x1 - x,
    above: f.y1 - y,
    below: y - f.y0,
  };
  const obstacles = drawing.obstacles(f);
  const order = (["left", "right", "above", "below"] as const)
    .slice()
    .sort((a, b) => gaps[a] - gaps[b]);
  const side =
    order.find((s) => {
      const b = start(s, it.end.point, f, it.on[s].w, it.on[s].h, it.gap);
      return (
        fits(b, s, drawing.room) &&
        !obstacles.some((o) => overlaps(b, o.box, PAD))
      );
    }) ?? order[0]!;
  return { side, slide: 0 };
}

/** Where a label is first asked to go: its own side, or for "auto" the one it chooses. */
function firstChoice(it: Item, p: Style, drawing: Drawing): Choice {
  const side = it.label.side;
  return side === "inside"
    ? { inside: "within" }
    : side === "auto"
      ? {
          side: chooseSide(it, drawing),
          slide: 0,
        }
      : { side, slide: 0 };
}

/** Where a hidden label stands: where it would alone, with nothing to give way to. */
function* alone(
  it: Item,
  choice: Choice,
  p: Style,
  drawing: Drawing,
  taken: readonly Box[],
): Steps<Placement> {
  if ("inside" in choice) {
    const spot = yield* chooseInside(it, drawing, taken, true, besides(p));
    if (spot !== undefined) {
      return { inside: true, at: middle(spot.box), along: spot.along };
    }
  }
  const side = "side" in choice ? choice.side : chooseSide(it, drawing);
  const level = start(
    side,
    it.end.point,
    it.figure,
    it.on[side].w,
    it.on[side].h,
    it.gap,
  );
  const slant = slanted(it.end, side, level, it.figure, it.label.approach);
  const want = slant === undefined ? level : slide(level, side, slant.along);
  return {
    inside: false,
    side,
    at: facing(side, want),
    ...(slant === undefined ? {} : { slant: slant.way }),
  };
}

/**
 * The work a layout has done, counted the same on every machine. Each
 * layout counts its own, kept with its drawing, since a page may have
 * several under way, each a few steps at a time.
 */
class Work {
  /**
   * How many layouts have been arranged: the search's measure of the
   * work it has done, which bounds its kicks.
   */
  arrangements = 0;
  /**
   * How many leader routes have been measured against the drawing, each
   * new way a leader runs tried for what it runs through or along: most
   * of a layout's time.
   */
  routes = 0;
  /** How much of the drawing's outlines has been read to measure badges (`outlineRead`). */
  read = 0;
  /**
   * How many of the layouts arranged were arranged in numbering, whose
   * leaders are mostly measured already: each takes about as long as
   * five new routes, where in the search the routes it asks for are most
   * of its time.
   */
  settled = 0;
  /**
   * The work at which the layout stops searching and keeps the best it
   * has found (`BUDGET`).
   */
  limit = Infinity;
  /** The work at which numbering stops, keeping what it has (`NUMBER_SHARE`). */
  until = Infinity;

  /** Runs what measures badges against the drawing, counting the outline it reads. */
  reading<T>(f: () => T): T {
    const before = outlineRead();
    const out = f();
    this.read += outlineRead() - before;
    return out;
  }

  /** Whether numbering has spent its work. */
  get spent(): boolean {
    return this.done >= this.until;
  }

  /**
   * The work done so far, about in step with the time it takes: an
   * arrangement costs about three leader routes' time over the corpus
   * (notebooks/callouts.md), and neither count alone follows it.
   */
  get done(): number {
    return (
      this.routes +
      3 * this.arrangements +
      2 * this.settled +
      Math.floor(this.read / READ_PER_ROUTE)
    );
  }

  /** Whether the layout has spent its work. */
  get exhausted(): boolean {
    return this.done >= this.limit;
  }
}

/**
 * The work one layout may do, searching and all. A viewer lays out on
 * the reader's own device, its picture waiting meanwhile, so the
 * slowest figures stop here, with the best layout found: the same on
 * every machine, so the check sees the layout the reader does.
 */
const BUDGET = 15000;

/**
 * The work numbering may do, as a share of what laying out the leaders
 * took, so that a figure with "auto" takes at most half as long again:
 * its work runs a little longer to the unit, with the check of its badges
 * besides. Where it runs out, what has been found stands if it passes
 * (`numbered`), and else the leaders.
 */
const NUMBER_SHARE = 0.4;

/**
 * The work it may do however little the leaders took: about 50 ms, which
 * numbers a few labels of a plain drawing.
 */
const NUMBER_LEAST = 800;

/** How many runs of outline read for badges take about as long as one new leader route. */
const READ_PER_ROUTE = 2000;

/**
 * The least work left to settle a layout from where the first search
 * left it, once it sees what is drawn over each part (`spreadOut`): a
 * search that spent all its work would otherwise leave the faults only
 * seen then as they are.
 */
const SETTLE_BUDGET = 1500;

/**
 * The work a layout may do beyond that to move leaders off other
 * labels' words (`offWords`), spent only where one still runs across
 * them.
 */
const WORDS_BUDGET = 4500;

/** A layout of the labels that show, and how much it misleads, in all and label by label. */
interface Arranged {
  readonly placements: ReadonlyMap<string, Placement>;
  /**
   * How many warnings the check would give the layout: one for each
   * leader through other parts, each leader along the edge of others,
   * each crossing of two leaders, each label's words that leaders run
   * across, each part hidden under dots, each label out of the view or
   * in the way of a node beside the figure, and each label given a side
   * that stands on another.
   */
  readonly cost: number;
  /**
   * The labels whose words another's leader runs across, each with the
   * label whose leader it is, by their indices. Each label struck is
   * warned of, so counted in `cost` too, but words with a line through
   * them cannot be read, which no other warning costs: of two layouts
   * searched, the one with fewer stands, whatever else it costs short of
   * a label out of view (`wordsFirst`), and `offWords` goes on until
   * there are none.
   */
  readonly struck: readonly (readonly [by: number, label: number])[];
  /**
   * How many times two leaders cross, each warned of, so counted in
   * `cost` too. The eye can follow either to the wrong label, where a
   * leader through a part still ends on the right one.
   */
  readonly crossings: number;
  /**
   * What misleads that the check does not warn of: a leader passing by
   * another's dot, as if it ended there too, a leader crossing the
   * figure to its far side (`farAcross`), and leaders to scattered
   * parts ending together where those are weighed (`Item.apart`). Of
   * two layouts the check counts alike, the one with less of it reads
   * better.
   */
  readonly near: number;
  /**
   * How many of `cost`'s warnings no layout escapes: parts no layout
   * shows (`Drawing.neverSeen`). They are counted so the cost is the
   * check's count, but a layout misleads only by the rest.
   */
  readonly unseen: number;
  /**
   * How many other parts its leaders run through or along, counted
   * leader by leader. The check warns once for a leader however many
   * parts it runs through, but a leader through six parts misleads
   * more than one through one: of two layouts the check counts alike,
   * and alike in `near`, the one through fewer reads better.
   */
  readonly parts: number;
  /** How much each label misleads, warned of or not: the order the search moves them in. */
  readonly costs: readonly number[];
  /** How many of `cost`'s warnings are of each label, two leaders crossing being of both. */
  readonly warned: readonly number[];
  /** How many other parts each label's leaders run through or along. */
  readonly through: readonly number[];
  /**
   * How many labels stand out of the camera's view, or where the
   * captions cover them: a label cut off is a broken picture, worse
   * than any leader that misleads, so it is weighed first.
   */
  readonly off: number;
  /** How many labels given a side stand on another, each warned of, so counted in `cost` too. */
  readonly moved: number;
  /** How long its leaders run in all: of two that mislead alike, the shorter reads better. */
  readonly length: number;
  /** The choices it was laid out by, label by label. */
  readonly choices: readonly Choice[];
  /** Each label's leaders, one or one to each of its parts. */
  readonly paths: readonly (readonly (readonly Vec[])[])[];
  /** Each label's box. */
  readonly boxes: readonly Box[];
}

/**
 * The labels laid out by their choices: those set inside first, each
 * clear of the ones before it; then those on each side of each figure,
 * spread apart in the order of their parts, giving way to the nodes
 * around and to the labels listed before them; then each leader, out
 * of its part where it runs clear of the drawing and the leaders drawn
 * before it. What it costs is what the check would warn of (`cost`),
 * counted as the check counts it, and apart from that what misleads
 * that the check does not warn of (`near`); a label out of the
 * camera's view is counted apart besides, as `off`.
 */
function* arrange(
  items: readonly Item[],
  choices: readonly Choice[],
  p: Style,
  drawing: Drawing,
): Steps<Arranged> {
  drawing.work.arrangements++;
  if (drawing.work.until < Infinity) {
    drawing.work.settled++;
  }
  const costs = items.map(() => 0);
  const warned = items.map(() => 0);
  const throughs = items.map(() => 0);
  let cost = 0;
  let near = 0;
  let parts = 0;
  let off = 0;
  const placements = new Map<string, Placement>();
  const boxes: Box[] = items.map(() => EMPTY_BOX);
  // Each label's leaders: one, or one to each of its parts.
  const paths: Vec[][][] = items.map(() => []);
  const taken: Box[] = [];
  const placed: (Placed & { readonly i: number })[] = [];
  for (const [i, it] of items.entries()) {
    yield;
    const choice = choices[i]!;
    if ("inside" in choice) {
      const spot = yield* chooseInside(
        it,
        drawing,
        taken,
        choice.inside === "within",
        besides(p),
      );
      if (spot !== undefined) {
        taken.push(spot.box);
        boxes[i] = spot.box;
        paths[i] = insideLeaders(it, spot.anchor, spot.box);
        // Clear by how it was chosen, but measured as the check measures
        // every leader, from the part itself.
        const blocked = blockedAt(drawing, paths[i], it.ends);
        const by = siblingDots(paths[i]);
        const through = partsCrossed(drawing, paths[i], it.ends);
        // A spot off the columns is for a leader that would mislead from
        // them: one that misleads all the same has gained nothing by it.
        const stray = choice.inside === "near" && blocked > 0 ? 1 : 0;
        costs[i]! += blocked + stray * FAR + by + through * PART;
        warned[i]! += blocked;
        throughs[i] = through;
        cost += blocked;
        near += by + stray;
        parts += through;
        placements.set(it.key, {
          inside: true,
          at: middle(spot.box),
          along: spot.along,
          ...seenOn(drawing, it.ends, paths[i]),
        });
        continue;
      }
    }
    // No clear place near the part: outside, as "auto" puts it.
    const side = "side" in choice ? choice.side : chooseSide(it, drawing);
    const by = "side" in choice ? choice.slide : 0;
    const level = slide(
      start(
        side,
        it.end.point,
        it.figure,
        it.on[side].w,
        it.on[side].h,
        it.gap,
      ),
      side,
      by,
    );
    const slant = slanted(it.end, side, level, it.figure, it.label.approach);
    const want = slant === undefined ? level : slide(level, side, slant.along);
    placed.push({
      i,
      label: it.label,
      key: it.key,
      end: it.end,
      ends: it.ends,
      side,
      group: `${side} ${it.figure.x0} ${it.figure.y0} ${it.figure.x1} ${it.figure.y1}`,
      figure: it.figure,
      want,
      box: want,
      leader: [],
      ...(slant === undefined ? {} : { slant }),
    });
  }
  const groups = new Map<string, Placed[]>();
  for (const l of placed) {
    groups.set(l.group, [...(groups.get(l.group) ?? []), l]);
  }
  const apart = APART * p.size;
  for (const group of groups.values()) {
    spread(group, apart, drawing.room);
  }
  // Labels around different figures may still meet; each gives way
  // to the ones listed before it, and every label to the nodes near
  // the figure that are not part of it, and to the labels set inside.
  for (const [k, l] of placed.entries()) {
    yield;
    const obstacles = drawing.obstacles(l.figure);
    l.box = giveWay(
      l,
      [
        ...obstacles,
        ...taken.map((b) => ({ box: b, point: middle(b) })),
        ...placed.slice(0, k).map((e) => ({ box: e.box, point: e.end.point })),
      ],
      apart,
    );
    const out = !inRoom(l.box, drawing.room);
    if (out) {
      off++;
    }
    if (out || obstacles.some((o) => overlaps(l.box, o.box, PAD))) {
      costs[l.i]!++;
      warned[l.i]!++;
      cost++;
    }
  }
  // Each leader leaves its part where it runs clear of the rest of
  // the drawing and of the leaders drawn before it.
  const leaders: Vec[][] = paths.flat().filter((path) => path.length > 0);
  for (const l of placed) {
    yield;
    const way = yield* clearLeaders(l, drawing, leaders);
    leaders.push(...way.paths);
    boxes[l.i] = l.box;
    paths[l.i] = way.paths;
    const blocked = blockedAt(drawing, way.paths, l.ends);
    const by = siblingDots(way.paths);
    const through = partsCrossed(drawing, way.paths, l.ends);
    const far = farAcross(way.paths, l.figure);
    costs[l.i]! += blocked + far * FAR + by + through * PART;
    warned[l.i]! += blocked;
    throughs[l.i] = through;
    cost += blocked;
    near += by + far;
    parts += through;
    const exit = way.exits[0];
    placements.set(l.key, {
      inside: false,
      side: l.side,
      at: facing(l.side, l.box),
      ...(l.ends.length > 1
        ? way.comb
          ? { comb: true }
          : { exits: way.exits }
        : exit === undefined
          ? {}
          : { exit }),
      ...(l.slant === undefined ? {} : { slant: l.slant.way }),
      ...seenOn(drawing, l.ends, way.paths),
    });
  }
  // Parts that other labels' dots hide, with or beside their own, so
  // that none of the part shows: as misleading as a leader to nothing.
  const dots = paths.flatMap((ps, i) =>
    ps.flatMap((path, k) => drawing.dotsOf(path, items[i]!.ends[k])),
  );
  const discs = [...dots, ...drawing.badges];
  for (const [i, it] of items.entries()) {
    yield;
    paths[i]!.forEach((path, k) => {
      const end = it.ends[k];
      if (
        end !== undefined &&
        path.length > 0 &&
        !drawing.hides(drawing.dotsOf(path, end), end) &&
        // An anchor is seen wherever its node is, as the check has it,
        // whatever badge lies on the element its name keys.
        drawing.hides(end.part === undefined ? dots : discs, end)
      ) {
        costs[i]!++;
        warned[i]!++;
        cost++;
      }
    });
  }
  // Leaders that cross each other, each two once, as the check warns;
  // leaders that run across another label's words, each label's words
  // once; and those that pass by another label's dot, as if they ended
  // there too, which the check does not warn of.
  const struck: [number, number][] = [];
  let across = 0;
  const said = new Set<number>();
  for (let i = 0; i < items.length; i++) {
    const mine = paths[i]!.filter((path) => path.length >= 2);
    for (let j = 0; j < items.length; j++) {
      if (i === j || mine.length === 0) {
        continue;
      }
      if (j > i) {
        const crossings = mine.reduce(
          (n, path) =>
            n + paths[j]!.filter((other) => crossed(path, [other]) > 0).length,
          0,
        );
        if (crossings > 0) {
          costs[i]!++;
          costs[j]!++;
          warned[i]! += crossings;
          warned[j]! += crossings;
          cost += crossings;
          across += crossings;
        }
      }
      if (mine.some((path) => runsInto(path, boxes[j]!))) {
        costs[i]!++;
        struck.push([i, j]);
        warned[i]!++;
        if (!said.has(j)) {
          said.add(j);
          cost++;
        }
      }
      const dots = paths[j]!.flatMap((path) => path.slice(0, 1));
      if (
        mine.some((path) => {
          const own = path[0]!;
          return dots.some(
            (dot) =>
              Math.hypot(dot[0] - own[0], dot[1] - own[1]) > BY_DOT &&
              distanceTo(dot, path) < BY_DOT,
          );
        })
      ) {
        costs[i]!++;
        near++;
      }
    }
  }
  // Leaders that run under a numbered label's badge, on its part or in the
  // legend, drawn over them, as
  // if they ended at it: each warned of once for each badge.
  for (const [i, ps] of paths.entries()) {
    const under = [...drawing.badges, ...drawing.entries].filter((b) =>
      ps.some((path) => path.length >= 2 && runsUnder(path, p.width, b)),
    ).length;
    costs[i]! += under;
    warned[i]! += under;
    cost += under;
  }
  // Leaders that cross a tick from a badge to its part, which the check
  // reads as a leader cut short.
  for (const [i, ps] of paths.entries()) {
    for (const path of ps) {
      const n = drawing.ticks.filter((t) => crossed(path, [[...t]]) > 0).length;
      if (n > 0) {
        costs[i]!++;
        warned[i]! += n;
        cost += n;
        across += n;
      }
    }
  }
  // A leader's dot on a badge's number, which the check warns of once
  // for each number, as a shape under the Callouts' own words.
  for (const b of drawing.badges) {
    const on = paths.findIndex((ps, i) =>
      ps.some(
        (path, k) =>
          path.length >= 2 &&
          drawing.dotsOf(path, items[i]!.ends[k]).some((d) => onNumber(d, b)),
      ),
    );
    if (on >= 0) {
      costs[on]!++;
      warned[on]!++;
      cost++;
    }
  }
  // Leaders through words the nodes around draw, as a scale bar's
  // "10 µm": the words of each node once, as the check warns, by its
  // own test (lint.ts, `inWords` and `throughLetters`).
  const { words } = drawing;
  if (words.length > 0) {
    const pad = p.width / 2;
    const read = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      let through = false;
      for (const path of paths[i]!) {
        if (path.length < 2) {
          continue;
        }
        const pts = alongStroke(path);
        const box = grownBy(
          pts.reduce<Box>(
            (b, [x, y]) => union(b, { x0: x, y0: y, x1: x, y1: y }),
            EMPTY_BOX,
          ),
          pad,
        );
        for (const w of words) {
          if (
            intersects(box, w.box) &&
            (w.rows.some((row) => inWords(pts, pad, row)) ||
              throughLetters(pts, pad, w.letters))
          ) {
            through = true;
            read.add(w.node);
          }
        }
      }
      if (through) {
        costs[i]!++;
        warned[i]!++;
      }
    }
    cost += read.size;
  }
  // Two leaders to scattered parts that end together read as one: the
  // eye cannot tell which part each label names. A layout that keeps
  // them apart (`spreadOut`) weighs it.
  for (let i = 0; i < items.length; i++) {
    const a = paths[i]!;
    if (items[i]!.apart !== true || a.length !== 1 || a[0]!.length === 0) {
      continue;
    }
    for (let j = i + 1; j < items.length; j++) {
      const b = paths[j]!;
      if (items[j]!.apart !== true || b.length !== 1 || b[0]!.length === 0) {
        continue;
      }
      const [u, v] = [a[0]![0]!, b[0]![0]!];
      if (
        Math.hypot(u[0] - v[0], u[1] - v[1]) <
        Math.max(items[i]!.h, items[j]!.h) * TOGETHER
      ) {
        costs[i]!++;
        costs[j]!++;
        near++;
      }
    }
  }
  let length = 0;
  for (const path of paths.flat()) {
    for (let k = 1; k < path.length; k++) {
      length += Math.hypot(
        path[k]![0] - path[k - 1]![0],
        path[k]![1] - path[k - 1]![1],
      );
    }
  }
  // Parts no layout shows, which the check warns of whatever the layout.
  let unseen = 0;
  for (const it of items) {
    for (const end of it.ends) {
      if (drawing.neverSeen(end)) {
        unseen++;
      }
    }
  }
  const moved = items.filter((it) => {
    const asked = it.label.side;
    const at = placements.get(it.key);
    return (
      asked !== "auto" &&
      asked !== "inside" &&
      (at === undefined || at.inside || at.side !== asked)
    );
  }).length;
  return {
    placements,
    // Each label given a side that stands on another says why.
    cost: cost + moved + unseen,
    unseen,
    near,
    struck,
    crossings: across,
    parts,
    costs,
    warned,
    through: throughs,
    off,
    moved,
    length,
    choices,
    paths,
    boxes,
  };
}

/**
 * Where a label's leaders end where the layout moved them to where their
 * parts show (`Drawing.showing`), as `Placement.seen` keeps it; nothing
 * for a label none of whose leaders was moved.
 */
function seenOn(
  drawing: Drawing,
  ends: readonly End[],
  paths: readonly (readonly Vec[])[],
): Pick<Placement, "seen"> {
  const seen = ends.map((end, k) => drawing.seenAt(end, paths[k]?.[0]));
  return seen.some((s) => s !== undefined) ? { seen } : {};
}

/**
 * Whether one layout reads better than another: it misleads less
 * (`misleadsBy`), or as little, with shorter leaders.
 */
function better(a: Arranged, b: Arranged): boolean {
  const by = misleadsBy(a, b);
  return by < 0 || (by === 0 && a.length < b.length - 1e-6);
}

/** Which of two layouts misleads less, by the first count in which they differ: below 0 the first, 0 neither. */
function misleadsBy(a: Arranged, b: Arranged): number {
  return (
    a.off - b.off ||
    a.cost - b.cost ||
    a.struck.length - b.struck.length ||
    a.near - b.near ||
    a.parts - b.parts
  );
}

/**
 * The same, but a leader through another label's words weighed before
 * every other warning, and then two leaders crossing: how a layout is
 * chosen once it has been searched. A search from the labels' first
 * places weighs each as a warning like any other: weighing words first
 * from the start took every early move that cleared them, whatever it
 * crossed, and left the plant cell's 30 labels with 15 warnings where
 * they have 7 (notebooks/callouts.md).
 */
function wordsFirst(a: Arranged, b: Arranged): number {
  return (
    a.off - b.off ||
    a.struck.length - b.struck.length ||
    a.crossings - b.crossings ||
    misleadsBy(a, b)
  );
}

/** Whether one layout stands before another by `wordsFirst`, or reads better where it ties. */
function lessThroughWords(a: Arranged, b: Arranged): boolean {
  const by = wordsFirst(a, b);
  return by < 0 || (by === 0 && better(a, b));
}

/**
 * Whether one layout found already reads better than another as it is
 * settled: by its leaders through words and its crossings together, then
 * as `better` says. Words weighed alone there took the first move off
 * them, at four crossings more in the gray squirrel, and settling moves
 * one label at a time, so it stayed; `offWords` looks wider.
 */
function lessTangled(a: Arranged, b: Arranged): boolean {
  const by =
    a.off - b.off ||
    a.struck.length + a.crossings - b.struck.length - b.crossings;
  return by < 0 || (by === 0 && better(a, b));
}

/** Whether a layout misleads at all, warned of or not. */
function misleads(a: Arranged): boolean {
  return a.cost > a.unseen || a.near > 0;
}

/** How a side is said in a message: "on the left", "above". */
function onSide(side: Side): string {
  return side === "left" || side === "right" ? `on the ${side}` : side;
}

/**
 * Why a label given a side stands elsewhere, and what to do: what its
 * place there, level with its part, would mislead at with the other
 * labels where they stand. Out of the frame, over a node beside the
 * figure, its leader through or along another part, across another
 * leader or another label's words, or another label's leader across
 * it; failing those, that the labels beside it would mislead more.
 */
function* refusal(
  items: readonly Item[],
  i: number,
  side: Side,
  best: Arranged,
  p: Style,
  drawing: Drawing,
): Steps<string> {
  const it = items[i]!;
  const at = best.placements.get(it.key);
  const now =
    at === undefined || at.inside ? "beside its part" : onSide(at.side);
  const head = `its label "${it.key}" stands ${now}, not ${onSide(side)} as its "side" asks: ${onSide(side)}`;
  const drop = `or leave out its "side" to let it stand where it reads clear`;
  const b = start(
    side,
    it.end.point,
    it.figure,
    it.on[side].w,
    it.on[side].h,
    it.gap,
  );
  if (!fits(b, side, drawing.room)) {
    return `${head} it would run out of the camera's view; give the figure room ${onSide(side)}, frame the shot wider, ${drop}`;
  }
  const covered = drawing
    .obstacles(it.figure)
    .find((o) => overlaps(b, o.box, PAD));
  if (covered !== undefined) {
    return covered.words === true
      ? `${head} it would lie over a label of "${covered.node}"; give that label another side, ${drop}`
      : `${head} it would lie over "${covered.node}"; move "${covered.node}" away, ${drop}`;
  }
  const trial = yield* arrange(
    items,
    best.choices.map((c, k) => (k === i ? { side, slide: 0 } : c)),
    p,
    drawing,
  );
  const mine = trial.paths[i]!;
  const blocked = new Map<string, Blocker["how"]>();
  for (const [k, path] of mine.entries()) {
    for (const b of [...drawing.blockers(path, it.ends[k]!).values()].flat()) {
      if (!blocked.has(b.name)) {
        blocked.set(b.name, b.how);
      }
    }
  }
  if (blocked.size > 0) {
    const named = (how: Blocker["how"]) =>
      [...blocked].filter(([, h]) => h === how).map(([n]) => `"${n}"`);
    const runs = (["through", "along"] as const)
      .filter((how) => named(how).length > 0)
      .map((how) => `${how} ${named(how).join(" and ")}`)
      .join(" and ");
    const ends = named("on");
    const would = [
      ...(runs === "" ? [] : [`run ${runs}`]),
      ...(ends.length === 0
        ? []
        : [`end on ${ends.join(" and ")}, drawn over its part there`]),
    ].join(" and ");
    const crossed = [...blocked].filter(([, h]) => h !== "on");
    if (crossed.length === 0) {
      return `${head} its leader would ${would}; ${drop.replace(/^or /, "")}`;
    }
    const all = crossed.map(([n]) => `"${n}"`).join(", ");
    return `${head} its leader would ${would}; where crossing ${crossed.length === 1 ? "it" : "them"} is meant, add ${all} to the Callouts' "open", ${drop}`;
  }
  const lines = mine.filter((path) => path.length >= 2);
  for (const [j, other] of items.entries()) {
    if (j === i) {
      continue;
    }
    const theirs = trial.paths[j]!.filter((path) => path.length >= 2);
    const crossing = lines.some((path) =>
      theirs.some((q) => crossed(path, [q as Vec[]]) > 0),
    );
    if (crossing) {
      return `${head} its leader would cross the leader of "${other.key}"; give "${other.key}" a side that keeps the two apart, ${drop}`;
    }
    if (lines.some((path) => runsInto(path, trial.boxes[j]!))) {
      return `${head} its leader would run across the label "${other.key}"; give "${other.key}" another side, ${drop}`;
    }
    if (theirs.some((path) => runsInto(path, trial.boxes[i]!))) {
      return `${head} the leader of "${other.key}" would run across it; give "${other.key}" another side, ${drop}`;
    }
  }
  if (trial.costs[i]! > 0) {
    return `${head} the labels there would push it out of the camera's view or onto a node beside the figure; give the figure room ${onSide(side)}, ${drop}`;
  }
  const crowded = items.find(
    (_, j) => j !== i && trial.costs[j]! > best.costs[j]!,
  );
  return crowded === undefined
    ? `${head} the labels around it read clearer with it where it is; ${drop.replace(/^or /, "")}`
    : `${head} it would leave the label "${crowded.key}" no clear place; give "${crowded.key}" another side, ${drop}`;
}

/** How near another label's dot a leader may pass before it seems to end there. */
const BY_DOT = 0.15;

/** How far a point lies from a polyline. */
function distanceTo(p: Vec, points: readonly Vec[]): number {
  let best = Infinity;
  for (let k = 1; k < points.length; k++) {
    const q = nearestOn(p, points[k - 1]!, points[k]!);
    best = Math.min(best, Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  return best;
}

/** Whether a leader runs into a label's box, past the CLEAR it keeps from its own. */
function runsInto(points: readonly Vec[], b: Box): boolean {
  if (isEmpty(b)) {
    return false;
  }
  const inner = {
    x0: b.x0 + 0.02,
    y0: b.y0 + 0.02,
    x1: b.x1 - 0.02,
    y1: b.y1 - 0.02,
  };
  for (let k = 1; k < points.length; k++) {
    const [a, c] = [points[k - 1]!, points[k]!];
    if (segmentInBox(a[0], a[1], c[0], c[1], inner)) {
      return true;
    }
  }
  return false;
}

/** A place a label may take, with what it costs the label alone. */
interface Place {
  readonly choice: Choice;
  /** Where the label would stand there: 0 runs clear. */
  readonly cost: number;
  /**
   * The less of that and of what it would cost where it was asked for,
   * before the view's edge or a neighbor moved it: whether the place is
   * worth arranging, never that it is clear. Other labels on its side may
   * hold it nearer what was asked than it stands alone.
   */
  readonly least: number;
  /**
   * The fewest warnings the check would give it there, by either measure:
   * read only to choose which labels to number. Exact where fewer than
   * `most`; else only not fewer.
   */
  readonly warned: (most: number) => number;
}

/** Each label's places, by its index; see `placesAlone`. */
type PlacesOf = (i: number) => Steps<readonly Place[]>;

/**
 * The most labels for which the search starts again from each label's
 * nearest clear place, and kicks: as many as the corpus labels. The
 * second search can double the work, which `BUDGET` bounds in all. More
 * labels are searched once.
 */
const RESTART_UP_TO = 16;

/**
 * The most labels for which the search also tries every two labels
 * trading sides: as many layouts as pairs of labels, each laid out
 * whole: at most 120 for 16 labels, against the several hundred the
 * search arranges for such a figure before them.
 */
const PAIRS_UP_TO = 16;

/**
 * How many times over each label is kicked: moved to each other place
 * that runs clear alone, the others settling round it for one round.
 */
const KICK_PASSES = 3;

/**
 * The share of the work the search has done by then that its kicks
 * may spend, counted in layouts arranged.
 */
const KICK_SHARE = 0.5;

/**
 * Each label's places with what each costs it alone, measured once:
 * a place whose leader is blocked with nothing else about seldom
 * clears once the others are, so the layouts tried are those whose
 * places run clear alone, or failing any, that cost less than now.
 */
function placesAlone(
  items: readonly Item[],
  p: Style,
  drawing: Drawing,
): PlacesOf {
  const alone = new Map<number, Place[]>();
  return function* (i) {
    let out = alone.get(i);
    if (out === undefined) {
      out = [];
      for (const choice of choicesFor(items[i]!, p, drawing)) {
        yield;
        out.push({
          choice,
          ...(yield* soloCost(items[i]!, choice, p, drawing)),
        });
      }
      alone.set(i, out);
    }
    return out;
  };
}

/**
 * Searches for the layout that reads best, from the labels' first places.
 * Moving one label at a time, the search keeps a move only when the
 * layout misleads less, so it can stop where two labels would have to
 * move at once. So it starts again from each label's nearest place that
 * runs clear alone, as a hand would set each label first, and keeps the
 * better of the two; where `kicks`, kicks each label to its other clear
 * places, the rest settling round it (`kick`); and tries each two
 * labels on different sides trading sides. All three for up to
 * RESTART_UP_TO labels.
 */
function* search(
  items: readonly Item[],
  first: readonly Choice[],
  arranged: Arranged,
  p: Style,
  drawing: Drawing,
  kicks: boolean,
  placesOf: PlacesOf = placesAlone(items, p, drawing),
): Steps<Arranged> {
  const begun = drawing.work.arrangements;
  let best = yield* resolve(items, first, arranged, p, drawing, placesOf);
  if (drawing.work.exhausted) {
    return best;
  }
  const nearest: Choice[] = [];
  for (const [i, choice] of first.entries()) {
    const places = yield* placesOf(i);
    nearest.push(places.find((c) => c.cost === 0)?.choice ?? choice);
  }
  if (
    items.length <= RESTART_UP_TO &&
    nearest.some((c, i) => !sameChoice(c, first[i]!))
  ) {
    let again = yield* arrange(items, nearest, p, drawing);
    if (misleads(again)) {
      again = yield* resolve(items, nearest, again, p, drawing, placesOf);
    }
    if (better(again, best)) {
      best = again;
    }
  }
  if (kicks && items.length <= RESTART_UP_TO && !drawing.work.exhausted) {
    // A kick moves several labels at once, and can bring the leaders
    // of scattered parts to end together, which `spreadOut` would then
    // lay out again at a cost this layout never weighed; so the kicks
    // weigh it.
    const apart = keptApart(items);
    const from =
      apart === items ? best : yield* arrange(apart, best.choices, p, drawing);
    const kicked = yield* kick(
      apart,
      from,
      p,
      drawing,
      placesOf,
      drawing.work.arrangements - begun,
    );
    if (kicked !== from) {
      best =
        apart === items
          ? kicked
          : yield* arrange(items, kicked.choices, p, drawing);
    }
  }
  if (items.length > PAIRS_UP_TO) {
    return best;
  }
  // A label given a side, standing there clear, keeps it.
  const kept = items.map(
    (it, i) =>
      it.label.side !== "auto" &&
      it.label.side !== "inside" &&
      arranged.costs[i] === 0,
  );
  for (let i = 0; i < items.length && !drawing.work.exhausted; i++) {
    for (let j = i + 1; j < items.length && !drawing.work.exhausted; j++) {
      const a = best.choices[i]!;
      const b = best.choices[j]!;
      if (
        kept[i] === true ||
        kept[j] === true ||
        !("side" in a) ||
        !("side" in b) ||
        a.side === b.side
      ) {
        continue;
      }
      const trial = yield* arrange(
        items,
        best.choices.map((c, k) =>
          k === i
            ? { side: b.side, slide: 0 }
            : k === j
              ? { side: a.side, slide: 0 }
              : c,
        ),
        p,
        drawing,
      );
      if (better(trial, best)) {
        best = trial;
      }
    }
  }
  return best;
}

/** The share of the work the search has done that moving two labels at once may spend. */
const UNBLOCK_SHARE = 0.25;

/** The most labels a place blocks that each try their own places with it. */
const BLOCKERS = 3;

/**
 * Moves two labels at once where one move at a time is stuck: each
 * misleading label tries each place that runs clear alone, and where
 * that place leaves other labels misleading more (it would cross their
 * leaders, or take their room), each of those tries its own clear
 * places with it. The first pair that reads better is kept, and the
 * search goes on from there until no pair helps or its share of the
 * work is spent.
 */
function* unblock(
  items: readonly Item[],
  from: Arranged,
  p: Style,
  drawing: Drawing,
  placesOf: PlacesOf,
  reads: (a: Arranged, b: Arranged) => boolean,
  spent: number,
): Steps<Arranged> {
  let best = from;
  const limit = drawing.work.done + spent * UNBLOCK_SHARE;
  const out = () => drawing.work.done >= limit || drawing.work.exhausted;
  const kept = items.map(
    (it, i) =>
      it.label.side !== "auto" &&
      it.label.side !== "inside" &&
      from.costs[i] === 0,
  );
  for (let changed = true; changed && misleads(best) && !out();) {
    changed = false;
    const order = items
      .map((_, i) => i)
      .filter((i) => kept[i] !== true && best.costs[i]! > 0)
      .sort((a, b) => best.costs[b]! - best.costs[a]! || a - b);
    moves: for (const i of order) {
      for (const { choice, cost } of yield* placesOf(i)) {
        if (out()) {
          break moves;
        }
        if (cost !== 0 || sameChoice(choice, best.choices[i]!)) {
          continue;
        }
        const moved = best.choices.map((c, k) => (k === i ? choice : c));
        const trial = yield* arrange(items, moved, p, drawing);
        if (reads(trial, best)) {
          best = trial;
          changed = true;
          break moves;
        }
        const blocked = items
          .map((_, j) => j)
          .filter(
            (j) =>
              j !== i &&
              kept[j] !== true &&
              (trial.costs[j]! > best.costs[j]! ||
                (trial.costs[i]! > 0 && meets(trial, i, j))),
          )
          .sort(
            (a, b) =>
              trial.costs[b]! -
                best.costs[b]! -
                (trial.costs[a]! - best.costs[a]!) || a - b,
          )
          .slice(0, BLOCKERS);
        let found: Arranged | undefined;
        for (const j of blocked) {
          for (const other of yield* placesOf(j)) {
            if (out()) {
              break moves;
            }
            if (other.cost !== 0 || sameChoice(other.choice, moved[j]!)) {
              continue;
            }
            const pair = yield* arrange(
              items,
              moved.map((c, k) => (k === j ? other.choice : c)),
              p,
              drawing,
            );
            if (reads(pair, found ?? best)) {
              found = pair;
            }
          }
        }
        if (found !== undefined) {
          best = found;
          changed = true;
          break moves;
        }
      }
    }
  }
  return best;
}

/** Whether two labels' leaders cross, or either's leader runs across the other label. */
function meets(at: Arranged, i: number, j: number): boolean {
  const mine = at.paths[i]!.filter((path) => path.length >= 2) as Vec[][];
  const theirs = at.paths[j]!.filter((path) => path.length >= 2) as Vec[][];
  return (
    mine.some((path) => crossed(path, theirs) > 0) ||
    mine.some((path) => runsInto(path, at.boxes[j]!)) ||
    theirs.some((path) => runsInto(path, at.boxes[i]!))
  );
}

/**
 * Kicks a layout out of where one move at a time leaves it: each label,
 * those that mislead most first, moves to each other place that runs
 * clear alone, its side's own or inside; the rest settle round it for
 * one round, and the first such layout that reads better is kept. A
 * cheaper layout that differs from this one in several labels at once,
 * as three labels trading sides round a figure, is reached so, which
 * neither moving one label nor trading two reaches. The kicks spend at
 * most KICK_SHARE of the layouts arranged before them, and the round
 * inside each kick stops there too, so the search stays bounded, and
 * the same on every machine.
 */
function* kick(
  items: readonly Item[],
  from: Arranged,
  p: Style,
  drawing: Drawing,
  placesOf: PlacesOf,
  spent: number,
): Steps<Arranged> {
  let best = from;
  const budget = drawing.work.arrangements + spent * KICK_SHARE;
  // A label given a side, standing there clear, keeps it.
  const kept = items.map(
    (it, i) =>
      it.label.side !== "auto" &&
      it.label.side !== "inside" &&
      from.costs[i] === 0,
  );
  for (let pass = 0; pass < KICK_PASSES && misleads(best); pass++) {
    let changed = false;
    const order = items
      .map((_, i) => i)
      .filter((i) => kept[i] !== true)
      .sort((a, b) => best.costs[b]! - best.costs[a]! || a - b);
    for (const i of order) {
      for (const { choice, cost } of yield* placesOf(i)) {
        if (
          drawing.work.arrangements >= budget ||
          drawing.work.exhausted ||
          !misleads(best)
        ) {
          return best;
        }
        if (
          cost !== 0 ||
          ("side" in choice && choice.slide !== 0) ||
          sameChoice(choice, best.choices[i]!)
        ) {
          continue;
        }
        const choices = best.choices.map((c, k) => (k === i ? choice : c));
        let trial = yield* arrange(items, choices, p, drawing);
        if (misleads(trial)) {
          trial = yield* resolve(
            items,
            choices,
            trial,
            p,
            drawing,
            placesOf,
            1,
            budget,
          );
        }
        if (better(trial, best)) {
          best = trial;
          changed = true;
          break;
        }
      }
    }
    if (!changed) {
      break;
    }
  }
  return best;
}

/**
 * The search for a layout that misleads less than the first: round by
 * round, each label that may move, those that mislead most first, tries
 * its other places with the rest where they are, and takes the one that
 * lowers the cost of the whole layout most, or of those that lower it
 * as much, the one that keeps most labels on the sides they were
 * given, and then the one whose leaders run shortest. A label given a
 * side whose leader runs clear there stays. It ends when nothing
 * misleads, a round changes nothing, after `rounds` rounds, or once
 * `until` layouts have been arranged in all. `reads` says which of two
 * layouts reads better, and `warnedOnly` whether only labels the check
 * warns of move, as where the rest stand where a search left them.
 */
function* resolve(
  items: readonly Item[],
  first: readonly Choice[],
  arranged: Arranged,
  p: Style,
  drawing: Drawing,
  placesOf: PlacesOf,
  rounds = ROUNDS,
  until = Infinity,
  reads = better,
  warnedOnly = false,
): Steps<Arranged> {
  let best = arranged;
  const choices = [...first];
  const fixed = items.map(
    (it, i) =>
      it.label.side !== "auto" &&
      it.label.side !== "inside" &&
      arranged.costs[i] === 0,
  );
  for (let round = 0; round < rounds && misleads(best); round++) {
    let changed = false;
    const order = items
      .map((_, i) => i)
      .filter((i) => fixed[i] !== true && !(warnedOnly && best.warned[i] === 0))
      .sort((a, b) => best.costs[b]! - best.costs[a]! || a - b);
    for (const i of order) {
      if (!misleads(best) || drawing.work.exhausted) {
        break;
      }
      const places = yield* placesOf(i);
      const clear = places.filter((c) => c.cost === 0);
      const tried =
        clear.length > 0
          ? clear
          : places.filter((c) => c.least < best.costs[i]!);
      let found: { choice: Choice; arranged: Arranged } | undefined;
      for (const { choice } of tried) {
        if (drawing.work.arrangements >= until || drawing.work.exhausted) {
          break;
        }
        if (sameChoice(choice, choices[i]!)) {
          continue;
        }
        const trial = yield* arrange(
          items,
          choices.map((c, k) => (k === i ? choice : c)),
          p,
          drawing,
        );
        if (reads(trial, found?.arranged ?? best)) {
          found = { choice, arranged: trial };
        }
      }
      if (found !== undefined) {
        choices[i] = found.choice;
        best = found.arranged;
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }
  // The moves the layout no longer needs are undone: a label moved
  // early, to clear one that has since moved itself, would keep a bent
  // leader for nothing. Each label off its first place tries that again,
  // then places nearer it along the side it took, and takes the first
  // with which no label misleads more than it does now.
  for (
    let i = 0;
    i < items.length &&
    drawing.work.arrangements < until &&
    !drawing.work.exhausted;
    i++
  ) {
    const now = choices[i]!;
    for (const back of backToward(first[i]!, now)) {
      const trial = yield* arrange(
        items,
        choices.map((c, k) => (k === i ? back : c)),
        p,
        drawing,
      );
      if (trial.costs.every((c, k) => c <= best.costs[k]!)) {
        choices[i] = back;
        best = trial;
        break;
      }
    }
  }
  return best;
}

/**
 * Moves the leaders a layout still draws across other labels' words off
 * them, as a line through words is worse than nearly any other fault a
 * layout can have. The search moves a label only to places that run
 * clear alone, where it has any, and stops when its work is spent; so
 * where a label's clear places all lie across others' words, or the
 * work ran out first, the line would stay. Here each label tries every
 * place it has: first the labels struck and those whose leaders strike
 * them; then those on the sides they stand on, since a row too long for
 * its side overhangs the next, and runs the leaders at its ends through
 * the words there, until any one label leaves it; then the rest. Where
 * a move clears words only by making something else worse, as by
 * pushing a label out of view on a side already full, a second label
 * tries its places with it. It has work of its own (`WORDS_BUDGET`),
 * which a layout with no line through words never spends.
 */
function* offWords(
  items: readonly Item[],
  from: Arranged,
  p: Style,
  drawing: Drawing,
): Steps<Arranged> {
  if (from.struck.length === 0) {
    return from;
  }
  const { work } = drawing;
  const { limit, done } = work;
  work.limit = done + WORDS_BUDGET;
  const placesOf = placesAlone(items, p, drawing);
  let best = from;
  while (best.struck.length > 0 && !work.exhausted) {
    const { found, eased } = yield* oneMoved(
      items,
      best,
      best,
      p,
      drawing,
      placesOf,
    );
    let next = found;
    for (const a of eased) {
      if (next !== undefined) {
        break;
      }
      next = (yield* oneMoved(items, a, best, p, drawing, placesOf)).found;
    }
    if (next === undefined) {
      break;
    }
    best = next;
  }
  // What that cost the other labels, they settle.
  if (best !== from) {
    best = yield* resolve(
      items,
      best.choices,
      best,
      p,
      drawing,
      placesOf,
      ROUNDS,
      Infinity,
      lessThroughWords,
    );
  }
  // What it spent is its own, and leaves the rest of the search its work.
  work.limit = limit + work.done - done;
  return best;
}

/**
 * A layout with one label moved from another's, its leaders through
 * fewer labels' words than those of the layout to beat: the one that
 * misleads least of the moves of the labels out of view, struck or
 * striking, or else of the first other label with any. Failing any,
 * each label's move through the fewest words that puts labels out of
 * view instead, those through fewest first. The labels involved try
 * every place; the others, moved to make room, only each side level
 * with their parts, and inside.
 */
function* oneMoved(
  items: readonly Item[],
  from: Arranged,
  beat: Arranged,
  p: Style,
  drawing: Drawing,
  placesOf: PlacesOf,
): Steps<{ readonly found?: Arranged; readonly eased: readonly Arranged[] }> {
  const side = (i: number): Side | undefined => {
    const at = from.placements.get(items[i]!.key);
    return at === undefined || at.inside ? undefined : at.side;
  };
  const all = items.map((_, i) => i);
  const stuck = new Set([
    ...all.filter((i) => !inRoom(from.boxes[i]!, drawing.room)),
    ...from.struck.flat(),
  ]);
  const sides = new Set([...stuck].map(side));
  const order = new Set([
    ...stuck,
    ...all.filter((i) => sides.has(side(i))),
    ...all,
  ]);
  const eased: Arranged[] = [];
  let found: Arranged | undefined;
  for (const i of order) {
    if (found !== undefined && !stuck.has(i)) {
      break;
    }
    let ease: Arranged | undefined;
    for (const { choice, cost } of yield* placesOf(i)) {
      if (drawing.work.exhausted) {
        break;
      }
      if (
        cost === Infinity ||
        ("side" in choice && choice.slide !== 0 && !stuck.has(i)) ||
        sameChoice(choice, from.choices[i]!)
      ) {
        continue;
      }
      const trial = yield* arrange(
        items,
        from.choices.map((c, k) => (k === i ? choice : c)),
        p,
        drawing,
      );
      if (trial.struck.length >= beat.struck.length) {
        continue;
      }
      if (trial.off <= beat.off) {
        if (found === undefined || lessThroughWords(trial, found)) {
          found = trial;
        }
      } else if (ease === undefined || lessThroughWords(trial, ease)) {
        ease = trial;
      }
    }
    if (ease !== undefined) {
      eased.push(ease);
    }
  }
  if (found !== undefined) {
    return { found, eased: [] };
  }
  return {
    eased: eased.sort(
      (a, b) =>
        a.struck.length - b.struck.length || a.off - b.off || a.cost - b.cost,
    ),
  };
}

/**
 * The places nearer a label's first than where the search left it,
 * nearest first: its first place, then along the side it took, slid
 * less far. None when it stands where it was first asked to.
 */
function backToward(first: Choice, now: Choice): Choice[] {
  if (sameChoice(first, now)) {
    return [];
  }
  const out: Choice[] = [first];
  if ("side" in now) {
    const nearer = SLIDES.filter(
      (s) => Math.abs(s) < Math.abs(now.slide) && s * now.slide >= 0,
    ).sort((a, b) => Math.abs(a) - Math.abs(b));
    for (const slide of nearer) {
      const c: Choice = { side: now.side, slide };
      if (!sameChoice(c, first)) {
        out.push(c);
      }
    }
  }
  return out;
}

/**
 * What a place costs a label with no other label about: each warning
 * its leader would draw, running through other parts or along them, a
 * box out of the camera's view or in a neighbor's way, and a little for
 * each part crossed (`PART`). It is measured where `arrange` would set
 * the label down: a place slid past the edge of the view is drawn back
 * into it, and one in a neighbor's way gives way, so a place the label
 * never stands at is not counted clear. A place inside is clear by how
 * it is chosen, or not there to take. A leader across the figure is not
 * priced here, only once a layout is arranged (`FAR`): the place is
 * still worth trying, as the other labels may want its side.
 */
function* soloCost(
  it: Item,
  choice: Choice,
  p: Style,
  drawing: Drawing,
): Steps<Omit<Place, "choice">> {
  if ("inside" in choice) {
    const within = choice.inside === "within";
    const spot = yield* chooseInside(it, drawing, [], within, 0);
    const cost = spot === undefined ? Infinity : 0;
    // Clear by how it was chosen, but the check measures its leader from
    // the part itself, as `arrange` does.
    const warned = () =>
      spot === undefined
        ? Infinity
        : blockedAt(drawing, insideLeaders(it, spot.anchor, spot.box), it.ends);
    return { cost, least: cost, warned };
  }
  const level = slide(
    start(
      choice.side,
      it.end.point,
      it.figure,
      it.on[choice.side].w,
      it.on[choice.side].h,
      it.gap,
    ),
    choice.side,
    choice.slide,
  );
  const slant = slanted(
    it.end,
    choice.side,
    level,
    it.figure,
    it.label.approach,
  );
  const want =
    slant === undefined ? level : slide(level, choice.side, slant.along);
  const l: Placed = {
    label: it.label,
    key: it.key,
    end: it.end,
    ends: it.ends,
    side: choice.side,
    group: "",
    figure: it.figure,
    want,
    box: want,
    leader: [],
    ...(slant === undefined ? {} : { slant }),
  };
  const obstacles = drawing.obstacles(it.figure);
  const costAt = function* (
    at: Box,
    seen: boolean,
  ): Steps<Pick<Place, "cost" | "warned">> {
    l.box = at;
    const out = !seen || obstacles.some((o) => overlaps(at, o.box, PAD));
    const { paths } = yield* clearLeaders(l, drawing, []);
    const draws = blockedAt(drawing, paths, it.ends) + (out ? 1 : 0);
    const warned = (most: number) =>
      draws < most ? draws + drawing.longRuns(paths, it) : draws;
    const cost =
      draws + partsCrossed(drawing, paths, it.ends) * PART + siblingDots(paths);
    return { cost, warned };
  };
  const apart = APART * p.size;
  spread([l], apart, drawing.room);
  const stands = giveWay(l, obstacles, apart);
  const { cost, warned } = yield* costAt(stands, inRoom(stands, drawing.room));
  if (stands.x0 === want.x0 && stands.y0 === want.y0) {
    return { cost, least: cost, warned };
  }
  const asked = yield* costAt(want, fits(want, choice.side, drawing.room));
  return {
    cost,
    least: Math.min(cost, asked.cost),
    warned: (most) => Math.min(warned(most), asked.warned(most)),
  };
}

/**
 * How many leaders of a label to several parts pass by the dot of
 * another of its parts, as if they ended there too: the leader to the
 * lower of two slits drawn from above, past the upper one's dot.
 */
function siblingDots(paths: readonly (readonly Vec[])[]): number {
  let n = 0;
  paths.forEach((path, k) => {
    const own = path[0];
    if (own === undefined || path.length < 2) {
      return;
    }
    const passes = paths.some((other, j) => {
      const dot = other[0];
      return (
        j !== k &&
        dot !== undefined &&
        Math.hypot(dot[0] - own[0], dot[1] - own[1]) > BY_DOT &&
        distanceTo(dot, path) < BY_DOT
      );
    });
    if (passes) {
      n++;
    }
  });
  return n;
}

/**
 * How many of a label's leaders run over more than half the figure's
 * length inside it, to come out on its far side: an eye named from
 * beyond the tail. The check warns of it no more than of one that clips
 * the part beside it, but it reads as pointing along the whole figure,
 * so of two layouts the check counts alike, the one with fewer stands.
 */
function farAcross(paths: readonly (readonly Vec[])[], figure: Box): number {
  const half = Math.max(figure.x1 - figure.x0, figure.y1 - figure.y0) / 2;
  return paths.filter((path) => {
    let inside = 0;
    for (let k = 1; k < path.length; k++) {
      const [ax, ay] = path[k - 1]!;
      const [bx, by] = path[k]!;
      inside +=
        Math.max(0, shareInBox(ax, ay, bx, by, figure)) *
        Math.hypot(bx - ax, by - ay);
    }
    return inside > half;
  }).length;
}

/**
 * What a leader across the whole figure adds to what its label costs,
 * beside the 1 of each warning: less than one, since a warning comes
 * first, and more than any count of parts crossed (`PART`).
 */
const FAR = 0.5;

/**
 * What each part crossed adds to what a label costs, beside the 1 of
 * each warning: so little that no count of parts outweighs a warning,
 * but enough that a label whose leader is warned of wherever it stands
 * still tries the places where it crosses fewer.
 */
const PART = 1e-3;

/** How many other parts a label's leaders run through or along, leader by leader. */
function partsCrossed(
  drawing: Drawing,
  paths: readonly (readonly Vec[])[],
  ends: readonly End[],
): number {
  return paths.reduce(
    (n, path, k) => n + drawing.blockers(path, ends[k]!).size,
    0,
  );
}

/**
 * How many warnings a label's leaders draw from the check, each
 * measured from its own part: one for each leader that runs through
 * other parts, one for each that runs along the edge of parts it does
 * not run through, one for each that ends on another part drawn over
 * its own, and one for each of its parts its own dots hide whole. Parts
 * are told apart by the names the check gives them, so a leader through
 * a pond's water and along its reeds is warned of twice, though both
 * are parts of one group.
 */
function blockedAt(
  drawing: Drawing,
  paths: readonly (readonly Vec[])[],
  ends: readonly End[],
): number {
  let n = 0;
  paths.forEach((path, k) => {
    n += warnedOf(drawing.blockers(path, ends[k]!));
    if (drawing.hides(drawing.dotsOf(path, ends[k]), ends[k]!)) {
      n++;
    }
  });
  return n;
}

/** How many warnings one line to a part draws for what it misleads at; see `blockedAt`. */
function warnedOf(blockers: Blockers): number {
  const met = [...blockers.values()].flat();
  const through = new Set(
    met.filter((b) => b.how === "through").map((b) => b.name),
  );
  return (
    (through.size > 0 ? 1 : 0) +
    (met.some((b) => b.how === "along" && !through.has(b.name)) ? 1 : 0) +
    (met.some((b) => b.how === "on") ? 1 : 0)
  );
}

function sameChoice(a: Choice, b: Choice): boolean {
  return "side" in a
    ? "side" in b && a.side === b.side && a.slide === b.slide
    : "inside" in b && a.inside === b.inside;
}

/**
 * The places a label may try, nearest what it was asked first: its own
 * side when it was given one, then the side its part lies toward and
 * the others in turn, each level with its part and then slid along,
 * nearest first; then inside the figure beside its part, and the
 * nearest clear place near it. Only sides on which it fits in the
 * frame.
 */
function choicesFor(it: Item, p: Style, drawing: Drawing): Choice[] {
  const asked = it.label.side;
  const sides = sidesFor(it);
  const order =
    asked === "auto" || asked === "inside"
      ? sides
      : [asked, ...sides.filter((s) => s !== asked)];
  const obstacles = drawing.obstacles(it.figure);
  const out: Choice[] = [];
  for (const side of order) {
    const b = start(
      side,
      it.end.point,
      it.figure,
      it.on[side].w,
      it.on[side].h,
      it.gap,
    );
    if (
      !fits(b, side, drawing.room) ||
      obstacles.some((o) => overlaps(b, o.box, PAD))
    ) {
      continue;
    }
    for (const by of SLIDES) {
      out.push({ side, slide: by });
    }
  }
  out.push({ inside: "within" }, { inside: "near" });
  return out;
}

/**
 * The side each Callouts label stands on in a drawn frame, by its node
 * and key, "labels.filter": where its words lie from the end of its
 * leader, which meets the label on that side. A label that draws no
 * leader, or no words, is left out.
 */
export function labelSides(
  frame: Pick<Frame, "marks" | "nodes">,
): Map<string, Side> {
  // Where each line of a leader ends: one of them, the nearest the
  // words, meets the label, whether the leader is one line, a fan of
  // them or a comb.
  const leaders = new Map<string, Vec[]>();
  const words = new Map<string, Box>();
  for (const m of frame.marks) {
    if (frame.nodes.get(m.node)?.component !== "Callouts") {
      continue;
    }
    const [key, first] = m.key.slice(m.node.length + 1).split("/");
    if (key === undefined || first === undefined) {
      continue;
    }
    const name = `${m.node}.${key}`;
    if (first === "leader") {
      const ends = markLines(m).flatMap((line): Vec[] =>
        line.length >= 2 ? [[line.at(-2)!, line.at(-1)!]] : [],
      );
      if (ends.length > 0) {
        leaders.set(name, ends);
      }
    } else if (!/^dot\d*$/.test(first)) {
      words.set(name, union(words.get(name) ?? EMPTY_BOX, markBox(m)));
    }
  }
  const out = new Map<string, Side>();
  for (const [name, ends] of leaders) {
    const b = words.get(name);
    if (b === undefined || isEmpty(b)) {
      continue;
    }
    const [mx, my] = middle(b);
    const touch = ends.reduce((a, c) =>
      Math.hypot(c[0] - mx, c[1] - my) < Math.hypot(a[0] - mx, a[1] - my)
        ? c
        : a,
    );
    const dx = mx - touch[0];
    const dy = my - touch[1];
    out.set(
      name,
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? "right"
          : "left"
        : dy >= 0
          ? "above"
          : "below",
    );
  }
  return out;
}

/** A label on its way to its place. */
interface Placed {
  readonly label: Label;
  readonly key: string;
  readonly end: End;
  readonly ends: readonly End[];
  readonly side: Side;
  /** Labels on the same side of the same figure are spread together. */
  readonly group: string;
  /** What it stands off: what its figure draws. */
  readonly figure: Box;
  /** Where it would go alone: off the figure, level with its part. */
  readonly want: Box;
  box: Box;
  /** Its leader, from its part to its label, once its place is known. */
  leader: Vec[];
  /** How its leader comes in at an angle to its part; see `slanted`. */
  readonly slant?: Slant;
}

/**
 * Which way a slanted leader leaves its part, as kept with the label's
 * place: the direction it heads out in, and whether it turns at an
 * elbow to run straight out to the label.
 */
interface SlantWay {
  readonly dir: Vec;
  readonly elbowed: boolean;
}

/** A label set inside its figure, beside its part. */
interface Inside {
  readonly label: Label;
  readonly box: Box;
  /** Its leaders, each from where it leaves its part to the label. */
  readonly leaders: readonly (readonly Vec[])[];
}

/**
 * Where on its part an inside label may stand beside: shares of the
 * way along what the part draws, its middle first.
 */
const INSIDE_ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];

/** How far off the part an inside label's nearest edge may stand, nearest first. */
const INSIDE_REACH = [0.25, 0.4, 0.6, 0.85, 1.1];

/** How far from a leader's start nothing else of the drawing should run. */
const ANCHOR_CLEAR = 0.3;

/** How far from its start a leader set inside may touch other lines, as it leaves its part. */
const LEAVE = 0.12;

/** The ways off the part it may stand: beside, over, under, then at a corner. */
const INSIDE_WAYS: readonly Vec[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/** Room an inside label keeps from every line and letter of the drawing. */
const INSIDE_PAD = 0.06;

/** Where an inside label stands: its box, and which point of its part its leader leaves. */
interface Spot {
  readonly box: Box;
  readonly anchor: Vec;
  /** The anchor's index in INSIDE_ALONG, by which it follows its part. */
  readonly along: number;
}

/**
 * Points along what a part draws, at INSIDE_ALONG's shares of its
 * length; for an anchor, or a part with no drawing of its own, the one
 * point a leader ends on.
 */
function partPoints(end: End): readonly Vec[] {
  let out = PART_POINTS.get(end);
  if (out === undefined) {
    out = measurePoints(end);
    PART_POINTS.set(end, out);
  }
  return out;
}

/** Each part's points, as `partPoints` found them: every layout tried asks. */
const PART_POINTS = new WeakMap<End, readonly Vec[]>();

function measurePoints(end: End): Vec[] {
  // Pinned at a point by "at", or an anchor: that point alone.
  const segments: [Vec, Vec, number][] = [];
  for (const m of end.box === undefined ? [] : (end.ink?.marks ?? [])) {
    if (m.text) {
      continue;
    }
    for (const [a, b] of shownSegments(m)) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 1e-9) {
        segments.push([a, b, l]);
      }
    }
  }
  const total = segments.reduce((sum, [, , l]) => sum + l, 0);
  if (total < 1e-6) {
    return INSIDE_ALONG.map(() => end.point);
  }
  return INSIDE_ALONG.map((share) => {
    let left = share * total;
    for (const [a, b, l] of segments) {
      if (left <= l) {
        return [
          a[0] + ((b[0] - a[0]) * left) / l,
          a[1] + ((b[1] - a[1]) * left) / l,
        ];
      }
      left -= l;
    }
    return segments.at(-1)![1];
  });
}

/** An inside label's box, its nearest edge or corner `reach` off a point, the given way. */
function insideBox(
  at: Vec,
  way: Vec,
  reach: number,
  w: number,
  h: number,
): Box {
  const cx = at[0] + way[0] * (reach + w / 2);
  const cy = at[1] + way[1] * (reach + h / 2);
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
}

/** Where a leader from a point meets a label's box, CLEAR short of it. */
function touchOf(at: Vec, b: Box): Vec {
  const x = Math.min(b.x1 + CLEAR, Math.max(b.x0 - CLEAR, at[0]));
  const y = Math.min(b.y1 + CLEAR, Math.max(b.y0 - CLEAR, at[1]));
  return [x, y];
}

/**
 * Where a label goes inside its figure, beside its part, as a line
 * chart labels its curves where they run rather than out past the
 * axes: the nearest place, along the part from its middle out, within
 * the figure and the frame, where the label and its short leader touch
 * no line, letter or shape of the drawing, and no label set inside
 * before it, nor comes nearer one than `apart` beside it, the room
 * labels on one line keep, so two never read as one phrase. Points of
 * the part where another part is drawn over it come last. Not
 * `within`, the nearest such place inside the figure or out of it.
 * Undefined when none near the part is clear. A label to several parts
 * stands beside the middle of them, its leaders from each meeting where
 * its own would touch it, each clear as its own is.
 */
function* chooseInside(
  it: Pick<Item, "end" | "ends" | "w" | "h" | "figure">,
  drawing: Drawing,
  taken: readonly Box[],
  within: boolean,
  apart: number,
): Steps<Spot | undefined> {
  const { end, w, h, figure } = it;
  const several = it.ends.length > 1;
  // What does not change from layout to layout is found once: which
  // points along the part lie open, and whether each place tried runs
  // clear of the drawing; only the labels set inside before it differ.
  let seen = INSIDE_SEEN.get(drawing);
  if (seen === undefined) {
    seen = new WeakMap();
    INSIDE_SEEN.set(drawing, seen);
  }
  let byEnd = seen.get(end);
  if (byEnd === undefined) {
    byEnd = new Map();
    seen.set(end, byEnd);
  }
  const memoKey = `${w} ${h} ${within} ${it.ends.length} ${figure.x0} ${figure.y0} ${figure.x1} ${figure.y1}`;
  let memo = byEnd.get(memoKey);
  if (memo === undefined) {
    memo = { clear: new Map() };
    byEnd.set(memoKey, memo);
  }
  // Each point along the part where the leader's dot stands on it, as a
  // leader from outside is moved to stand (`Drawing.showing`).
  const points = (memo.points ??= several
    ? [end.point]
    : partPoints(end).map((at) => end.drawing?.showing(end, at) ?? at));
  const near = {
    x0: figure.x0 - 0.5,
    y0: figure.y0 - 0.5,
    x1: figure.x1 + 0.5,
    y1: figure.y1 + 0.5,
  };
  const pieces = drawing.pieces.filter(
    ({ mark }) => mark.opening !== true && intersects(mark.box, near),
  );
  // A leader leaves its part where nothing else runs close, so its dot
  // is not read as on a curve that crosses there; only where the whole
  // part is crowded, from anywhere along it.
  const open = (memo.open ??= points.map((at) => {
    const r = ANCHOR_CLEAR;
    const around = {
      x0: at[0] - r,
      y0: at[1] - r,
      x1: at[0] + r,
      y1: at[1] + r,
    };
    return pieces.every(
      ({ node, mark }) =>
        owns(end, node, mark.key) ||
        !intersects(mark.box, around) ||
        !mark.lines.some((line) => {
          for (let i = 2; i + 1 < line.length; i += 2) {
            if (
              segmentInBox(
                line[i - 2]!,
                line[i - 1]!,
                line[i]!,
                line[i + 1]!,
                around,
              )
            ) {
              return true;
            }
          }
          return false;
        }),
    );
  }));
  // A leader ends on its part where the part shows, not where another
  // part is drawn over it, and would name that part: those points are
  // left out, but where the part shows at none of them.
  const under = (memo.under ??= points.map(
    (at) => !several && drawing.over(end, at) !== undefined,
  ));
  const covered = under.every((u) => u);
  const order = [true, false].flatMap((clear) =>
    points.flatMap((_, i) =>
      (open[i] === true) === clear && under[i] === covered ? [i] : [],
    ),
  );
  for (let reach = 0; reach < INSIDE_REACH.length; reach++) {
    for (const along of order) {
      const at = points[along]!;
      for (let way = 0; way < INSIDE_WAYS.length; way++) {
        const b = insideBox(at, INSIDE_WAYS[way]!, INSIDE_REACH[reach]!, w, h);
        if (
          (within &&
            (b.x0 < figure.x0 ||
              b.x1 > figure.x1 ||
              b.y0 < figure.y0 ||
              b.y1 > figure.y1)) ||
          !inRoom(b, drawing.room) ||
          taken.some((t) => overlaps(b, t, apart)) ||
          drawing.kept.some((o) => overlaps(b, o.box, apart))
        ) {
          continue;
        }
        const index =
          (reach * points.length + along) * INSIDE_WAYS.length + way;
        const known = memo.clear.get(index);
        if (known === false) {
          continue;
        }
        if (known === true) {
          return { box: b, anchor: at, along };
        }
        yield;
        // From just off the part, so a line the part lies on, a joint
        // on its struts, does not count as crossed where it starts.
        const touch = touchOf(at, b);
        const leaders = (several ? it.ends : [end]).map((e) => {
          const from = several ? startOn(e, touch) : at;
          const length = Math.hypot(touch[0] - from[0], touch[1] - from[1]);
          const off = Math.min(LEAVE, length / 2) / Math.max(length, 1e-9);
          const leader: [Vec, Vec] = [
            [
              from[0] + (touch[0] - from[0]) * off,
              from[1] + (touch[1] - from[1]) * off,
            ],
            touch,
          ];
          return { leader, end: e };
        });
        const clear = pieces.every((piece) =>
          leaders.every(({ leader, end: e }) => clearOf(piece, b, leader, e)),
        );
        memo.clear.set(index, clear);
        if (clear) {
          return { box: b, anchor: at, along };
        }
      }
    }
  }
  return undefined;
}

/**
 * What `chooseInside` has found of a label's places inside, by drawing
 * and part: which points along the part lie open, which lie under
 * another part drawn over it, and whether each place tried, by its
 * index, runs clear of the drawing.
 */
const INSIDE_SEEN = new WeakMap<
  Drawing,
  WeakMap<
    End,
    Map<
      string,
      {
        points?: readonly Vec[];
        open?: boolean[];
        under?: boolean[];
        clear: Map<number, boolean>;
      }
    >
  >
>();

/**
 * Whether a mark of the drawing leaves a place clear: none of its
 * strokes or edges run into the label, padded by half their width, it
 * lies not wholly under the label, as a dot would, and it is no letter
 * there; and the leader crosses none of it, but for the part it leaves.
 * A filled shape the label lies wholly inside does not count against
 * it, as a label may sit on a body's fill, nor does a speck the leader
 * passes.
 */
function clearOf(
  { node, mark }: Piece,
  b: Box,
  leader: readonly [Vec, Vec],
  end: End,
): boolean {
  const pad = INSIDE_PAD + mark.width / 2;
  const grown = {
    x0: b.x0 - pad,
    y0: b.y0 - pad,
    x1: b.x1 + pad,
    y1: b.y1 + pad,
  };
  if (!intersects(mark.box, grown)) {
    return !crossesLeader(node, mark, leader, end);
  }
  if (mark.text) {
    return false;
  }
  if (
    mark.box.x0 >= grown.x0 &&
    mark.box.x1 <= grown.x1 &&
    mark.box.y0 >= grown.y0 &&
    mark.box.y1 <= grown.y1
  ) {
    return false;
  }
  for (const line of mark.lines) {
    for (let i = 2; i + 1 < line.length; i += 2) {
      if (
        segmentInBox(line[i - 2]!, line[i - 1]!, line[i]!, line[i + 1]!, grown)
      ) {
        return false;
      }
    }
  }
  return !crossesLeader(node, mark, leader, end);
}

/** Whether a short leader crosses a mark other than its own part's, or a speck. */
function crossesLeader(
  node: string,
  mark: InkMark,
  leader: readonly [Vec, Vec],
  end: End,
): boolean {
  if (owns(end, node, mark.key) || isSpeck(mark)) {
    return false;
  }
  return crossings([mark], leader[0], leader[1]).length > 0;
}

/** Whether the segment from (ax, ay) to (bx, by) reaches into a box. */
function segmentInBox(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  b: Box,
): boolean {
  return shareInBox(ax, ay, bx, by, b) >= 0;
}

/**
 * What share of the segment from (ax, ay) to (bx, by) lies in a box: 0
 * where it only touches it, and -1 where it misses it.
 */
function shareInBox(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  b: Box,
): number {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const edges: [number, number][] = [
    [-dx, ax - b.x0],
    [dx, b.x1 - ax],
    [-dy, ay - b.y0],
    [dy, b.y1 - ay],
  ];
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) {
        return -1;
      }
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) {
        return -1;
      }
      t0 = Math.max(t0, r);
    } else {
      if (r < t0) {
        return -1;
      }
      t1 = Math.min(t1, r);
    }
  }
  return t0 <= t1 ? t1 - t0 : -1;
}

/**
 * An inside label: its words centered in its place, a short leader
 * from its part. `dots` are its leaders' dots' radii, by leader.
 */
function drawInside(l: Inside, p: Style, dots: readonly number[]): Element[] {
  const color = l.label.color ?? p.line;
  const out: Element[] = [
    {
      kind: "path",
      key: "leader",
      d: l.leaders.flatMap((points) => P.polyline(points)),
      stroke: color,
      fill: null,
      width: p.width,
    },
  ];
  if (p.dot) {
    l.leaders.forEach((points, k) => {
      const at = points[0]!;
      out.push({
        kind: "path",
        key: k === 0 ? "dot" : `dot${k}`,
        d: P.circle(at[0], at[1], dots[k] ?? dotRadius(p)),
        fill: color,
        stroke: null,
      });
    });
  }
  out.push(textElement(l.label, p, middle(l.box), "center"));
  return out;
}

/** Room between a badge and its words in the legend, per unit of label size. */
const BADGE_GAP = 0.5;

/** The sides a legend may stand on, in the order they are tried. */
const LEGEND_SIDES: readonly Side[] = ["right", "left", "below", "above"];

/** The props a numbered label draws with. */
interface Look {
  readonly size: number;
  readonly color: string;
  readonly line: string;
  readonly width: number;
  readonly gap: number;
  readonly maxWidth?: number | undefined;
  readonly halo?: boolean | string | undefined;
}

/**
 * A numbered label, for a part too deep in a drawing for a leader to
 * reach without misleading, as an exploded diagram or a plan keys its
 * parts: a badge with its number on each part it names, where its
 * layout set it (`placeBadges`) on the part as drawn now, and its line of
 * the legend, the badge again and its words. Both are keyed by the
 * label's key, so a focus on it lights both.
 */
function drawBadged(it: Item, b: Badged, p: Look): Element[] {
  const color = it.label.color ?? "ink";
  const y = (b.line.y0 + b.line.y1) / 2;
  return [
    ...it.ends.flatMap((end, k) =>
      drawBadge(settle(b.spots[k] ?? {}, end, b.r), k, b, color, p),
    ),
    ...badge("entry", [b.line.x0 + b.r, y], b.r, b.number, b.size, color),
    textElement(
      it.label,
      b.wrap === undefined ? p : { ...p, maxWidth: b.wrap },
      [b.line.x0 + 2 * b.r + BADGE_GAP * p.size, y],
      "left",
    ),
  ];
}

/**
 * Labels numbered, for parts too many or too deep in a drawing for
 * leaders to reach without crossing others, as an exploded diagram or
 * a plan keys them: a badge with each label's number on its part, and
 * the labels listed by number in a legend beside the drawing, where
 * the frame has room for it, right, left, below or above, in as few
 * columns or rows as fit. Each badge sits on its part where it covers
 * none of the drawing's letters nor another badge: the part's middle,
 * or else a corner within it, or else one of its corners. One the check
 * would warn of there, off its part as it shows or hiding most of it,
 * goes where it draws fewer warnings (`placeBadge`). Both are keyed by
 * the label's key, so a focus on it lights both; a hidden one keeps its
 * badge and its line, faded out, so the legend does not reflow as labels
 * come in.
 */
function drawNumbered(
  labels: readonly Item[],
  p: Look,
  open: readonly string[],
  ctx: RenderContext,
): Element[] {
  if (labels.length === 0) {
    return [];
  }
  const { r, size: numberSize } = badgeSize(
    Math.max(...labels.map((l) => l.number)),
    p,
    ctx,
  );
  let still: Drawing | undefined;
  const taken: Box[] = [];
  // A badge on each part a label names, all with its number.
  const first = labels.map((l) =>
    l.ends.map((end, k) => {
      const spots = badgeSpots(end, r);
      const name = k === 0 ? l.key : `${l.key}/${k}`;
      const choice = ctx.steady(`badge/${name}`, () => {
        still ??= new Drawing(ctx, 0, [], true);
        return chooseBadge(spots, end, r, still, taken);
      });
      const at = spots[choice] ?? end.point;
      taken.push(disc(at, r));
      return at;
    }),
  );
  // Each the check would warn of there moves; the rest stay, as stories
  // already made drew them.
  const labeled = labels.filter((l) => l.shown).flatMap((l) => l.ends);
  const rooms = new Map(taken.map((b, i) => [i, [b]]));
  let read: Drawing | undefined;
  let i = -1;
  const badges = labels.map((l, n) =>
    l.ends.map((end, k): Pick<Sat, "at" | "tick"> => {
      i++;
      const at = first[n]![k]!;
      const seat = ctx.steady(
        `moved/${k === 0 ? l.key : `${l.key}/${k}`}`,
        () => {
          read ??= new Drawing(ctx, p.width, open, true, p.size);
          const cost = read.misplacedWhole(at, r, end, labeled);
          if (cost === 0) {
            return undefined;
          }
          const others = [...rooms].flatMap(([j, b]) => (j === i ? [] : b));
          const { sat, blocked } = placeBadge(
            end,
            r,
            read,
            others,
            labeled,
            true,
          );
          return !blocked && sat.cost < cost ? sat.spot : undefined;
        },
      );
      const spot = seat === undefined ? { at } : settle(seat, end, r);
      rooms.set(i, roomOfBadge(spot, r));
      return spot;
    }),
  );
  // The legend: each line a badge and the label's words.
  const lines = labels.map((l) => {
    const m = ctx.measure(textElement(l.label, p, [0, 0], "left"));
    return {
      w: 2 * r + BADGE_GAP * p.size + (m.x1 - m.x0),
      h: Math.max(2 * r, m.y1 - m.y0),
    };
  });
  const figure = labels.reduce<Box>((b, l) => union(b, l.figure), EMPTY_BOX);
  const legend = ctx.steady("legend", () =>
    placeLegend(
      lines,
      figure,
      p.gap,
      (still ??= new Drawing(ctx, 0, [], true)),
    ),
  );
  return labels.map((l, i): Element => {
    const color = l.label.color ?? "ink";
    const at = legend.at[i]!;
    const opacity = shown(l.label);
    return {
      kind: "group",
      key: l.key,
      ...(opacity < 1 ? { opacity } : {}),
      children: [
        ...badges[i]!.flatMap((spot, k) =>
          drawBadge(
            spot,
            k,
            { r, number: l.number, size: numberSize },
            color,
            p,
          ),
        ),
        ...badge("entry", [at[0] + r, at[1]], r, l.number, numberSize, color),
        textElement(
          l.label,
          p,
          [at[0] + 2 * r + BADGE_GAP * p.size, at[1]],
          "left",
        ),
      ],
    };
  });
}

/** A badge on its part, or beside it with a tick to it. */
function drawBadge(
  { at, tick }: Pick<Sat, "at" | "tick">,
  k: number,
  b: Pick<Badged, "r" | "number" | "size">,
  color: string,
  p: Look,
): Element[] {
  const n = k === 0 ? "" : String(k);
  return [
    ...(tick === undefined
      ? []
      : [
          {
            kind: "path",
            key: `tick${n}`,
            d: P.polyline([...tick]),
            stroke: p.line,
            width: p.width,
          } satisfies Element,
        ]),
    ...badge(`badge${n}`, at, b.r, b.number, b.size, color),
  ];
}

/** A disc with a number on it, its letters in the background's color. */
function badge(
  key: string,
  at: Vec,
  r: number,
  n: number,
  size: number,
  color: string,
): Element[] {
  return [
    {
      kind: "path",
      key,
      d: P.circle(at[0], at[1], r),
      fill: color,
      // Ringed in the background, so it stands apart from the lines
      // of the part beneath it.
      stroke: "background",
      width: 0.03,
    },
    {
      kind: "text",
      key: `${key}Number`,
      text: String(n),
      size,
      at,
      align: "center",
      valign: "middle",
      color: "background",
      weight: "semibold",
    },
  ];
}

function disc(at: Vec, r: number): Box {
  return { x0: at[0] - r, y0: at[1] - r, x1: at[0] + r, y1: at[1] + r };
}

/**
 * Where a badge may sit on its part, in the order tried: at its middle,
 * or the point "at" pins it to; within its corners, top first; on its
 * corners. An anchor is one point.
 */
function badgeSpots(end: End, r: number): Vec[] {
  const b = end.box;
  if (b === undefined) {
    return [end.point];
  }
  const inset = r + 0.1;
  const within =
    b.x1 - b.x0 > 2 * inset && b.y1 - b.y0 > 2 * inset
      ? ([
          [b.x0 + inset, b.y1 - inset],
          [b.x1 - inset, b.y1 - inset],
          [b.x0 + inset, b.y0 + inset],
          [b.x1 - inset, b.y0 + inset],
        ] as Vec[])
      : [];
  return [
    end.point,
    ...within,
    [b.x0, b.y1],
    [b.x1, b.y1],
    [b.x0, b.y0],
    [b.x1, b.y0],
  ];
}

/**
 * The first of a badge's spots where it covers none of the drawing's
 * letters and no badge set before it, and, off its part, nothing else
 * of the drawing; the first spot where none does.
 */
function chooseBadge(
  spots: readonly Vec[],
  end: End,
  r: number,
  drawing: Drawing,
  taken: readonly Box[],
): number {
  const found = spots.findIndex((at) => {
    const b = disc(at, r + 0.04);
    const onPart =
      end.box === undefined ||
      (at[0] - r >= end.box.x0 - 1e-9 &&
        at[0] + r <= end.box.x1 + 1e-9 &&
        at[1] - r >= end.box.y0 - 1e-9 &&
        at[1] + r <= end.box.y1 + 1e-9);
    return (
      !taken.some((t) => intersects(t, b)) &&
      drawing.pieces.every(
        ({ node, mark }) =>
          !intersects(mark.box, b) ||
          (!mark.text &&
            (onPart || owns(end, node, mark.key) || isSpeck(mark))),
      )
    );
  });
  return found < 0 ? 0 : found;
}

/**
 * Where a legend's lines go, each its badge's left middle: beside the
 * figure on the first side, right, left, below or above, where it fits
 * in the frame clear of the nodes around, in as few columns (or rows,
 * above and below) as will fit; or on the right when none does.
 */
function placeLegend(
  lines: readonly { w: number; h: number }[],
  figure: Box,
  gap: number,
  drawing: Drawing,
): { at: Vec[] } {
  const obstacles = drawing.obstacles(figure);
  const room = drawing.room;
  const [mx, my] = middle(figure);
  let fallback: { at: Vec[] } | undefined;
  for (const side of LEGEND_SIDES) {
    const across = side === "left" || side === "right";
    for (let k = 1; k <= lines.length; k++) {
      // Down columns, k of them; or along rows, k of them.
      const columns = across ? k : Math.ceil(lines.length / k);
      const grid = legendGrid(lines, columns);
      if (across ? grid.h > room.y1 - room.y0 : grid.w > room.x1 - room.x0) {
        continue;
      }
      const x0 =
        side === "right"
          ? figure.x1 + gap
          : side === "left"
            ? figure.x0 - gap - grid.w
            : clampTo(mx - grid.w / 2, room.x0, room.x1 - grid.w);
      const y0 =
        side === "below"
          ? figure.y0 - gap - grid.h
          : side === "above"
            ? figure.y1 + gap
            : clampTo(my - grid.h / 2, room.y0, room.y1 - grid.h);
      const placed = box(x0, y0, grid.w, grid.h);
      const at = grid.at.map((q): Vec => [x0 + q[0], y0 + q[1]]);
      fallback ??= { at };
      if (
        placed.x0 >= room.x0 &&
        placed.x1 <= room.x1 &&
        placed.y0 >= room.y0 &&
        placed.y1 <= room.y1 &&
        !obstacles.some((o) => overlaps(placed, o.box, PAD))
      ) {
        return { at };
      }
      break;
    }
  }
  return fallback!;
}

/**
 * The legend's lines of these labels, in order: a badge, then the words,
 * wrapped where they run wider than the width asked for, as a label's
 * words wrap beside its figure, never narrower than NARROWEST.
 */
function linesOf(
  labels: readonly Label[],
  r: number,
  p: Style,
  ctx: RenderContext,
): LineOf {
  const before = 2 * r + BADGE_GAP * p.size;
  const measured = new Map<string, Line>();
  const measure = (k: number, wrap: number | undefined): Line => {
    const key = `${k} ${wrap}`;
    let out = measured.get(key);
    if (out === undefined) {
      const m = ctx.measure(
        textElement(
          labels[k]!,
          wrap === undefined ? p : { ...p, maxWidth: wrap },
          [0, 0],
          "left",
        ),
      );
      out = {
        w: before + (m.x1 - m.x0),
        h: Math.max(2 * r, m.y1 - m.y0),
        ...(wrap === undefined ? {} : { wrap }),
      };
      measured.set(key, out);
    }
    return out;
  };
  return (k, width) => {
    const whole = measure(k, p.maxWidth);
    return whole.w <= width
      ? whole
      : measure(k, Math.max(NARROWEST, width - before));
  };
}

/** A line of a legend: its size, and the width its words wrap at, if they do. */
interface Line {
  readonly w: number;
  readonly h: number;
  readonly wrap?: number;
}

/** The legend's line of the label numbered `k + 1`, its words wrapped to fit `width`. */
type LineOf = (k: number, width: number) => Line;

/** A legend set out: each line's box, by number, and where its words wrap. */
interface Legend {
  readonly boxes: readonly Box[];
  readonly lines: readonly Line[];
}

/**
 * Where a legend's lines go: beside the figure on the first side, right,
 * left, below or above, where it fits in the view clear of the nodes
 * around, the badges, and the labels with leaders and their leaders,
 * as far off their words as the check holds two texts apart; level with
 * the figure's middle or else slid along that side, in as few columns
 * (or rows, above and below) as will fit, its words wrapped where a
 * column is narrower than they run. None where no place is clear.
 */
function legendAmong(
  n: number,
  lineOf: LineOf,
  figure: Box,
  p: Style,
  drawing: Drawing,
  rest: readonly Item[],
  laid: { readonly layout: Layout; readonly stands: Arranged | undefined },
): Legend | undefined {
  const meets = meetsLabels(p, rest, laid);
  return legendAt(n, lineOf, figure, p.gap, drawing, (b) => meets(b) === 0);
}

/**
 * How many of the labels with leaders, and their leaders, a legend at
 * a box would meet: words nearer its own than the check holds two texts
 * apart, or a leader across it.
 */
function meetsLabels(
  p: Style,
  rest: readonly Item[],
  laid: { readonly layout: Layout; readonly stands: Arranged | undefined },
): (b: Box) => number {
  const boxes = rest.flatMap((it) => {
    const at = laid.layout.get(it.key);
    return it.shown && at !== undefined ? [placedBox(it, at)] : [];
  });
  const leaders = laid.stands?.paths ?? [];
  return (b) => {
    const kept = grownBy(b, PAD);
    const apart = readApart(b, p.size);
    return (
      boxes.filter((l) => intersects(apart, l)).length +
      leaders.filter((ps) => ps.some((path) => runsInto(path, kept))).length
    );
  };
}

/** A box grown by as far as the check holds two texts of this size apart. */
function readApart(b: Box, size: number): Box {
  const x = RUN_ON * size + PAD;
  const y = STACKED * size + PAD;
  return { x0: b.x0 - x, y0: b.y0 - y, x1: b.x1 + x, y1: b.y1 + y };
}

/**
 * Where a legend's lines may go, clear of the nodes around and the
 * badges, for the labels with leaders to keep off where no place clears
 * them: on each side that has room, the place there that meets the
 * fewest of them as they stand (`meetsLabels`), so the fewest must move;
 * or where no side has room, on the side of the figure with the most,
 * held in the view.
 */
function legendSides(
  n: number,
  lineOf: LineOf,
  figure: Box,
  gap: number,
  drawing: Drawing,
  meets: (b: Box) => number,
): Legend[] {
  const least = new Map<Side, { legend: Legend; m: number }>();
  for (const place of legendPlaces(n, lineOf, figure, gap, drawing)) {
    const m = meets(place.box);
    const was = least.get(place.side);
    if (was === undefined || m < was.m) {
      least.set(place.side, { legend: place.legend, m });
    }
  }
  if (least.size > 0) {
    return [...least.values()].map((l) => l.legend);
  }
  const room = grownBy(drawing.room, -LEGEND_INSET);
  const right = room.x1 - figure.x1 - gap;
  const left = figure.x0 - gap - room.x0;
  const width = Math.max(right, left, 0);
  const lines = Array.from({ length: n }, (_, k) => lineOf(k, width));
  const grid = legendGrid(lines, 1);
  const x0 = clampTo(
    right >= left ? figure.x1 + gap : figure.x0 - gap - grid.w,
    room.x0,
    room.x1 - grid.w,
  );
  const y0 = clampTo(middle(figure)[1] - grid.h / 2, room.y0, room.y1 - grid.h);
  return [legendIn(lines, grid, x0, y0)];
}

/** How far within the room for labels a legend keeps. */
const LEGEND_INSET = 0.05;

/** How many places along a side a legend is slid to, each way. */
const LEGEND_SLIDES = 12;

/** The first place a legend fits as `legendPlaces` gives them, where `clear` holds. */
function legendAt(
  n: number,
  lineOf: LineOf,
  figure: Box,
  gap: number,
  drawing: Drawing,
  clear: (b: Box) => boolean,
): Legend | undefined {
  for (const place of legendPlaces(n, lineOf, figure, gap, drawing)) {
    if (clear(place.box)) {
      return place.legend;
    }
  }
  return undefined;
}

/**
 * The places a legend fits, in the order tried: beside the figure on
 * each side in turn, right, left, below or above, in the view clear of
 * the nodes around and the badges, in as few columns (or rows, above
 * and below) as will fit, level with the figure's middle and then slid
 * along that side, nearest first, beside the figure or else at the
 * view's edge, its words wrapped where a column is narrower than they
 * run.
 */
function* legendPlaces(
  n: number,
  lineOf: LineOf,
  figure: Box,
  gap: number,
  drawing: Drawing,
): Generator<{
  readonly side: Side;
  readonly box: Box;
  readonly legend: Legend;
}> {
  const obstacles = drawing.obstacles(figure);
  // A hair within the room, which the badges' rims reach past.
  const room = grownBy(drawing.room, -LEGEND_INSET);
  const [mx, my] = middle(figure);
  const narrowest = lineOf(0, 0).w;
  for (const side of LEGEND_SIDES) {
    const across = side === "left" || side === "right";
    const wide =
      side === "right"
        ? room.x1 - figure.x1 - gap
        : side === "left"
          ? figure.x0 - gap - room.x0
          : room.x1 - room.x0;
    for (let k = 1; k <= n; k++) {
      // Down columns, k of them; or along rows, k of them.
      const columns = across ? k : Math.ceil(n / k);
      const width = (wide - (columns - 1) * LEGEND_APART) / columns;
      if (width < narrowest) {
        if (across) {
          break;
        }
        continue;
      }
      const lines = Array.from({ length: n }, (_, i) => lineOf(i, width));
      const grid = legendGrid(lines, columns);
      if (across ? grid.h > room.y1 - room.y0 : grid.w > room.x1 - room.x0) {
        continue;
      }
      const [lo, hi] = across
        ? [room.y0, room.y1 - grid.h]
        : [room.x0, room.x1 - grid.w];
      const level = clampTo(across ? my - grid.h / 2 : mx - grid.w / 2, lo, hi);
      const along = [level];
      for (let s = 1; s <= LEGEND_SLIDES; s++) {
        along.push(level + ((hi - level) * s) / LEGEND_SLIDES);
        along.push(level - ((level - lo) * s) / LEGEND_SLIDES);
      }
      // Beside the figure, or else at the edge of the view, past the
      // labels that stand near it.
      const beside = across
        ? side === "right"
          ? [figure.x1 + gap, room.x1 - grid.w]
          : [figure.x0 - gap - grid.w, room.x0]
        : along;
      const down = across ? along : [0];
      for (const [x0, a] of beside.flatMap((x) =>
        down.map((d) => [x, d] as const),
      )) {
        const y0 = across
          ? a
          : side === "below"
            ? figure.y0 - gap - grid.h
            : figure.y1 + gap;
        const placed = box(x0, y0, grid.w, grid.h);
        if (
          inRoom(placed, room) &&
          !obstacles.some((o) => overlaps(placed, o.box, PAD))
        ) {
          yield { side, box: placed, legend: legendIn(lines, grid, x0, y0) };
        }
      }
    }
  }
}

/** Each line's box, its grid set with its bottom left corner here. */
function legendIn(
  lines: readonly Line[],
  grid: { readonly at: readonly Vec[] },
  x0: number,
  y0: number,
): Legend {
  return {
    boxes: grid.at.map((q, i) => {
      const { w, h } = lines[i]!;
      return box(x0 + q[0], y0 + q[1] - h / 2, w, h);
    }),
    lines,
  };
}

/** Lines in columns, filled top to bottom then left to right. */
function legendGrid(
  lines: readonly { w: number; h: number }[],
  columns: number,
): { w: number; h: number; at: Vec[] } {
  const per = Math.ceil(lines.length / columns);
  const at: Vec[] = [];
  let x = 0;
  let h = 0;
  for (let c = 0; c * per < lines.length; c++) {
    const column = lines.slice(c * per, (c + 1) * per);
    let y = 0;
    for (const line of column) {
      at.push([x, -(y + line.h / 2)]);
      y += line.h + PAD * 2;
    }
    h = Math.max(h, y - PAD * 2);
    x += Math.max(...column.map((l) => l.w)) + LEGEND_APART;
  }
  // From the top down, so each line's middle sits under the one before.
  return { w: x - LEGEND_APART, h, at: at.map(([ax, ay]) => [ax, h + ay]) };
}

/** Room between a legend's columns. */
const LEGEND_APART = 0.6;

function clampTo(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * The box around what the nodes the labels stand around draw. Not their
 * layout boxes: a component may declare bounds far wider than its
 * drawing, or a drawing may grow past them, and labels set off those
 * stood units from their parts or across them.
 */
function aroundBox(
  around: string | readonly string[] | undefined,
  ctx: RenderContext,
): Box | undefined {
  if (around === undefined) {
    return undefined;
  }
  const ids = typeof around === "string" ? [around] : around;
  let box = EMPTY_BOX;
  for (const id of ids) {
    const drawn = figureOf(id, ctx) ?? ctx.nodeInfo(id)?.box;
    if (drawn !== undefined) {
      box = union(box, drawn);
    }
  }
  return isEmpty(box) ? undefined : box;
}

/**
 * What a node draws, for labels to stand off: what it draws, and for a
 * node a clock moves, the room its motion takes, where what the clock
 * moves reaches a moment on and the box it declares, so that labels laid
 * out once, at rest, stay clear of it as it moves.
 */
function figureOf(id: string, ctx: RenderContext): Box | undefined {
  const ink = ctx.inkOf(id);
  if (ink?.swept === undefined) {
    return ink?.box;
  }
  const declared = ctx.nodeInfo(id)?.box;
  return union(
    union(ink.box, ink.swept),
    declared === undefined ? EMPTY_BOX : declared,
  );
}

/**
 * Where a leader ends: on a point for an anchor, or for a box (a part,
 * a keyed element, a whole node) at its middle, from which the leader
 * is cut back to the edge of what the part draws, so it touches the
 * drawing rather than ending in the empty corner of its box. `part` is
 * the keyed element or part named, and `ink` what it draws, absent for
 * an anchor and for a declared part, such as a TeX term.
 */
interface End {
  readonly point: Vec;
  readonly box?: Box;
  readonly node: string;
  readonly part?: string;
  readonly ink?: Ink;
  /** Whether the leader ends on the outline nearest its label ("at": "edge"). */
  readonly edge?: boolean;
  /**
   * For an anchor whose name also keys an element the node draws, the
   * fish's "mouth": that element, the label's own part, as the check
   * reads it. Its leader ends on the anchor; the rest of the node, the
   * body the mouth is drawn on, is another part, which it must not run
   * through, nor leave the long way.
   */
  readonly drawn?: { readonly part: string; readonly ink: Ink };
  /**
   * For an anchor that keys no element, the alligator's "mouth": the
   * path of the part drawn at it, or nearest it where none is, its head,
   * "reptile.skull.head", in which its lips are drawn (`anchorPart`).
   * That part is the label's own for what its leader may cross, as the
   * check reads it; the rest of the node, its jaw and its body, are
   * other parts. Its leader ends on the anchor and its dot is whole, as
   * for any anchor.
   */
  readonly under?: string;
  /**
   * Where its leaders end, for a part whose way out lies under another
   * part drawn over it: the point its layout found it showing
   * (`Placement.seen`), whichever way its leaders come from.
   */
  readonly seen?: Vec;
  /**
   * The drawing at rest a layout is searching, while it searches: where
   * a leader's end would lie under another part, `startOn` moves it to
   * where the part shows. A frame's ends have none; they take where the
   * layout found the part showing from the layout (`seen`), so the end
   * is not chosen again as the drawing moves.
   */
  readonly drawing?: Drawing;
}

/**
 * Where a label's "at" sets its leader's end: on the outline nearest
 * the label, for "edge", or pinned at a point of the part's box, which
 * then holds as an anchor does, the part still its own for what the
 * leader may cross. An anchor is its own point already.
 */
function endAt(end: End, at: Label["at"]): End {
  if (at === undefined || end.box === undefined) {
    return end;
  }
  if (at === "edge") {
    return { ...end, edge: true };
  }
  const { box: b, ...rest } = end;
  const [mx, my] = middle(b);
  const x = /left/i.test(at) ? b.x0 : /right/i.test(at) ? b.x1 : mx;
  const y = /top/i.test(at) ? b.y1 : /bottom/i.test(at) ? b.y0 : my;
  return { ...rest, point: [x, y] };
}

function targetOf(
  info: {
    readonly box: Box;
    readonly anchors: Readonly<Record<string, Vec>>;
    readonly parts: Readonly<Record<string, Box>>;
  },
  node: string,
  part: string | undefined,
  ctx: RenderContext,
): End | undefined {
  // An element keyed by the name of a point of the node's box, a beam's
  // "top" band, is what a label to "beam.top" means, not the middle of
  // the box's top edge, as the check reads it too.
  const keyed =
    part !== undefined &&
    info.parts[part] === undefined &&
    (BOX_POINTS as readonly string[]).includes(part)
      ? ctx.inkOf(`${node}.${part}`)?.box
      : undefined;
  const named = part === undefined ? info.box : (info.parts[part] ?? keyed);
  if (named !== undefined) {
    const ink = ctx.inkOf(part === undefined ? node : `${node}.${part}`);
    // A whole node is labeled at the middle of its drawing.
    const box = part === undefined ? (ink?.box ?? named) : named;
    return {
      point: middle(box),
      box,
      node,
      ...(part === undefined ? {} : { part }),
      ...(ink === undefined ? {} : { ink }),
    };
  }
  const point = info.anchors[part!];
  if (point === undefined) {
    return undefined;
  }
  const drawn = ctx.inkOf(`${node}.${part!}`);
  if (drawn !== undefined) {
    return { point, node, drawn: { part: part!, ink: drawn } };
  }
  const under = anchorPart(ctx.inkOf(node)?.marks ?? [], point);
  return under === undefined ? { point, node } : { point, node, under };
}

/**
 * Where a label's leaders end, and the figure it stands off unless
 * "around" says otherwise. For each part, anchor or node it names, as
 * `targetOf` finds it, in the drawings of their nodes together. For a
 * point, the point, belonging to no node, in the smallest drawing that
 * holds it, as the middle of a loop lies in the rope drawn round it.
 * Undefined when it names nothing to be found.
 */
function endsOf(
  label: Label,
  ctx: RenderContext,
): { ends: End[]; figure: Box } | undefined {
  const to = label.to;
  if (isPoint(to)) {
    return { ends: [{ point: to, node: "" }], figure: figureAround(to, ctx) };
  }
  const ends: End[] = [];
  let figure = EMPTY_BOX;
  for (const name of namesOf(to)) {
    const { node, part } = splitPart(name);
    const info = ctx.nodeInfo(node);
    const found =
      info === undefined ? undefined : targetOf(info, node, part, ctx);
    if (info === undefined || found === undefined) {
      continue;
    }
    ends.push(found);
    figure = union(figure, figureOf(node, ctx) ?? info.box);
  }
  return ends.length === 0 ? undefined : { ends, figure };
}

function isPoint(to: Target): to is [number, number] {
  return typeof to !== "string" && typeof to[0] === "number";
}

/**
 * The smallest drawing of the nodes around that holds a point, or the
 * point alone where none does.
 */
function figureAround(point: Vec, ctx: RenderContext): Box {
  let best: Box | undefined;
  for (const id of ctx.neighbors()) {
    const b = figureOf(id, ctx);
    if (
      b === undefined ||
      isEmpty(b) ||
      point[0] < b.x0 ||
      point[0] > b.x1 ||
      point[1] < b.y0 ||
      point[1] > b.y1
    ) {
      continue;
    }
    if (
      best === undefined ||
      (b.x1 - b.x0) * (b.y1 - b.y0) < (best.x1 - best.x0) * (best.y1 - best.y0)
    ) {
      best = b;
    }
  }
  return best ?? { x0: point[0], y0: point[1], x1: point[0], y1: point[1] };
}

/**
 * Where a label to several parts is laid out from: the middle of where
 * its leaders end. It belongs to no part, so nothing of the drawing is
 * its own; each leader is measured from its own end.
 */
function meeting(ends: readonly End[]): End {
  const x = ends.reduce((s, e) => s + e.point[0], 0) / ends.length;
  const y = ends.reduce((s, e) => s + e.point[1], 0) / ends.length;
  return { point: [x, y], node: "" };
}

function middle(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/**
 * A box grown by `d` on every side: a stroke's box grown by its width
 * reaches past the paint, which its lines' box leaves out.
 */
function grownBy(b: Box, d: number): Box {
  return { x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d };
}

/**
 * What the camera leaves for labels: inside the edges of its view, above
 * the captions, the margins as the check measures them on screen.
 */
function roomIn(ctx: RenderContext): Box {
  return roomOf(ctx.view());
}

/** What a view leaves for labels; see `roomIn`. */
function roomOf({ box: view, zoom }: CameraView): Box {
  return {
    x0: view.x0 + EDGE_ROOM / zoom,
    y0: view.y0 + CAPTION_ROOM / zoom,
    x1: view.x1 - EDGE_ROOM / zoom,
    y1: view.y1 - EDGE_ROOM / zoom,
  };
}

/** Whether a box lies wholly in the room the camera leaves for labels. */
function inRoom(b: Box, room: Box): boolean {
  return (
    b.x0 >= room.x0 - 1e-9 &&
    b.x1 <= room.x1 + 1e-9 &&
    b.y0 >= room.y0 - 1e-9 &&
    b.y1 <= room.y1 + 1e-9
  );
}

/**
 * The side of the figure a label goes on: the side its part lies
 * toward, preferring left and right, where text stacks compactly, and
 * the other sides in turn when that one runs out of the camera's view
 * or into a node beside the figure. Of the sides that fit, the first from which
 * the leader runs clear of the rest of the drawing.
 */
function chooseSide(
  it: Pick<Item, "end" | "ends" | "figure" | "on" | "gap">,
  drawing: Drawing,
): Side {
  const { end, figure, gap } = it;
  const target = end.point;
  const order = sidesFor(it);
  const obstacles = drawing.obstacles(figure);
  const fitting = order.filter((s) => {
    const b = start(s, target, figure, it.on[s].w, it.on[s].h, gap);
    return (
      fits(b, s, drawing.room) &&
      !obstacles.some((o) => overlaps(b, o.box, PAD))
    );
  });
  return (
    fitting.find((s) => {
      const b = start(s, target, figure, it.on[s].w, it.on[s].h, gap);
      if (it.ends.length === 1) {
        return drawing.blockers(defaultLeader(end, s, b), end).size === 0;
      }
      const clear = (paths: Vec[][]) =>
        blockedAt(drawing, paths, it.ends) + siblingDots(paths) === 0;
      return (
        clear(it.ends.map((e) => defaultLeader(e, s, b))) ||
        clear(combLeaders(it.ends, s, b, figure))
      );
    }) ??
    fitting[0] ??
    order[0]!
  );
}

/**
 * The sides a label tries, in order: as `sideOrder` gives them, but for
 * a label to several parts, first those along which its parts lie in a
 * row, so its leaders fan or comb out to them rather than run one
 * behind another.
 */
function sidesFor(it: Pick<Item, "end" | "ends" | "figure">): Side[] {
  const order = sideOrder(it.end.point, it.figure);
  if (it.ends.length < 2) {
    return order;
  }
  return [
    ...order.filter((s) => inRow(it.ends, s)),
    ...order.filter((s) => !inRow(it.ends, s)),
  ];
}

/**
 * The sides of a figure in the order a label tries them: the side its
 * part lies toward, preferring left and right, where text stacks
 * compactly, then the one up or down it lies toward, then the others.
 */
function sideOrder(target: Vec, figure: Box): Side[] {
  const [cx, cy] = middle(figure);
  const u = (target[0] - cx) / Math.max(1e-6, (figure.x1 - figure.x0) / 2);
  const v = (target[1] - cy) / Math.max(1e-6, (figure.y1 - figure.y0) / 2);
  const across: Side = u >= 0 ? "right" : "left";
  const upright: Side = v >= 0 ? "above" : "below";
  return Math.abs(v) > 1.5 * Math.abs(u) && Math.abs(v) > 0.5
    ? [upright, across, opposite(across), opposite(upright)]
    : [across, upright, opposite(across), opposite(upright)];
}

function opposite(s: Side): Side {
  return s === "left"
    ? "right"
    : s === "right"
      ? "left"
      : s === "above"
        ? "below"
        : "above";
}

/** Whether a label fits in the camera's view across its side's axis. */
function fits(b: Box, side: Side, room: Box): boolean {
  return side === "left" || side === "right"
    ? b.x0 >= room.x0 && b.x1 <= room.x1
    : b.y0 >= room.y0 && b.y1 <= room.y1;
}

/** A label's first place: just off the figure, level with its part. */
function start(
  side: Side,
  target: Vec,
  figure: Box,
  w: number,
  h: number,
  gap: number,
): Box {
  switch (side) {
    case "right":
      return box(figure.x1 + gap, target[1] - h / 2, w, h);
    case "left":
      return box(figure.x0 - gap - w, target[1] - h / 2, w, h);
    case "above":
      return box(target[0] - w / 2, figure.y1 + gap, w, h);
    case "below":
      return box(target[0] - w / 2, figure.y0 - gap - h, w, h);
  }
}

function box(x0: number, y0: number, w: number, h: number): Box {
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/**
 * Spreads the labels on one side of one figure apart along that side,
 * moving them as little as can be. They start in the order of their
 * parts; where two leaders then cross, as they do when parts far into
 * the figure and parts near its edge lie level, the two labels trade
 * places, until no leaders cross or every trade has been tried.
 */
function spread(group: Placed[], apart: number, room: Box): void {
  const vertical = group[0]!.side === "left" || group[0]!.side === "right";
  const order = [...group].sort(
    (a, b) =>
      (vertical
        ? b.end.point[1] - a.end.point[1]
        : a.end.point[0] - b.end.point[0]) ||
      group.indexOf(a) - group.indexOf(b),
  );
  stack(order, vertical, apart, room);
  for (let tries = 0; tries < order.length * order.length; tries++) {
    const pair = crossing(order);
    if (pair === undefined) {
      return;
    }
    const [i, j] = pair;
    [order[i], order[j]] = [order[j]!, order[i]!];
    stack(order, vertical, apart, room);
  }
}

/**
 * Stacks labels along their side in the given order, each as near its
 * wanted place as the others allow. Writing each label's place as its
 * offset from the stack it would make packed tight, the offsets must not
 * decrease down the order; the nearest such offsets to the wanted ones
 * are a least-squares isotonic fit, which pooling adjacent violators
 * finds exactly in one pass. The stack then moves as one into the frame.
 * Labels stacked down a side keep PAD apart, a line's spacing; labels
 * along the top or bottom keep `apart`, since they share a line.
 */
function stack(
  order: readonly Placed[],
  vertical: boolean,
  apart: number,
  room: Box,
): void {
  const pad = vertical ? PAD : Math.max(PAD, apart);
  // Along the side: down the left and right, rightward above and below.
  const along = (b: Box) => (vertical ? -(b.y0 + b.y1) / 2 : (b.x0 + b.x1) / 2);
  const size = (b: Box) => (vertical ? b.y1 - b.y0 : b.x1 - b.x0);
  let packed = 0;
  const shift: number[] = [];
  order.forEach((l, i) => {
    if (i > 0) {
      packed += (size(order[i - 1]!.want) + size(l.want)) / 2 + pad;
    }
    shift.push(packed);
  });
  const blocks: { sum: number; count: number }[] = [];
  for (let i = 0; i < order.length; i++) {
    blocks.push({ sum: along(order[i]!.want) - shift[i]!, count: 1 });
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1]!;
      const prev = blocks[blocks.length - 2]!;
      if (prev.sum / prev.count <= last.sum / last.count) {
        break;
      }
      blocks.pop();
      prev.sum += last.sum;
      prev.count += last.count;
    }
  }
  const at: number[] = [];
  for (const b of blocks) {
    for (let k = 0; k < b.count; k++) {
      at.push(b.sum / b.count + shift[at.length]!);
    }
  }
  const n = order.length;
  const lo = at[0]! - size(order[0]!.want) / 2;
  const hi = at[n - 1]! + size(order[n - 1]!.want) / 2;
  const [roomLo, roomHi] = vertical ? [-room.y1, -room.y0] : [room.x0, room.x1];
  const nudge = lo < roomLo ? roomLo - lo : hi > roomHi ? roomHi - hi : 0;
  order.forEach((l, i) => {
    const d = at[i]! + nudge - along(l.want);
    const w = l.want;
    l.box = vertical
      ? { ...w, y0: w.y0 - d, y1: w.y1 - d }
      : { ...w, x0: w.x0 + d, x1: w.x1 + d };
  });
}

/** The first two labels in a stack whose leaders cross, if any do. */
function crossing(order: readonly Placed[]): [number, number] | undefined {
  const legs = order.map((l) => {
    const { knee } = leaderPoints(l.side, l.box);
    return [l.end.point, knee] as const;
  });
  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) {
      if (segmentsCross(legs[i]![0], legs[i]![1], legs[j]![0], legs[j]![1])) {
        return [i, j];
      }
    }
  }
  return undefined;
}

/** Whether two segments cross at a point inside both. */
function segmentsCross(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const turn = (p: Vec, q: Vec, r: Vec) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = turn(c, d, a);
  const d2 = turn(c, d, b);
  const d3 = turn(a, b, c);
  const d4 = turn(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/**
 * Where a label's leader meets it, and the knee before that, where the
 * leader turns to run its last stretch level with the label.
 */
function leaderPoints(side: Side, b: Box): { touch: Vec; knee: Vec } {
  const [mx, my] = middle(b);
  switch (side) {
    case "right":
      return { touch: [b.x0 - CLEAR, my], knee: [b.x0 - CLEAR - TAIL, my] };
    case "left":
      return { touch: [b.x1 + CLEAR, my], knee: [b.x1 + CLEAR + TAIL, my] };
    case "above":
      return { touch: [mx, b.y0 - CLEAR], knee: [mx, b.y0 - CLEAR - TAIL] };
    case "below":
      return { touch: [mx, b.y1 + CLEAR], knee: [mx, b.y1 + CLEAR + TAIL] };
  }
}

/**
 * Slides a label along its side, past every earlier label it meets,
 * in one direction: toward where its part lies from the first one it
 * meets, so it never shuttles back and forth between two. Two labels
 * level with each other keep `apart` between them, as on one side.
 */
function giveWay(
  l: Placed,
  earlier: readonly { readonly box: Box; readonly point: Vec }[],
  apart: number,
): Box {
  const padX = Math.max(PAD, apart);
  const vertical = l.side === "left" || l.side === "right";
  let out = l.box;
  let direction = 0;
  for (let tries = 0; tries <= earlier.length; tries++) {
    const hit = earlier.find((e) => overlaps(out, e.box, padX));
    if (hit === undefined) {
      break;
    }
    const axis = vertical ? 1 : 0;
    direction ||=
      l.end.point[axis] > hit.point[axis] ||
      (l.end.point[axis] === hit.point[axis] &&
        middle(out)[axis] >= middle(hit.box)[axis])
        ? 1
        : -1;
    if (vertical) {
      const dy =
        direction > 0 ? hit.box.y1 + PAD - out.y0 : hit.box.y0 - PAD - out.y1;
      out = { ...out, y0: out.y0 + dy, y1: out.y1 + dy };
    } else {
      const dx =
        direction > 0 ? hit.box.x1 + padX - out.x0 : hit.box.x0 - padX - out.x1;
      out = { ...out, x0: out.x0 + dx, x1: out.x1 + dx };
    }
  }
  return out;
}

/** Whether two labels come closer than PAD up and down, `padX` across. */
function overlaps(a: Box, b: Box, padX: number): boolean {
  return (
    a.x0 < b.x1 + padX - 1e-9 &&
    b.x0 < a.x1 + padX - 1e-9 &&
    a.y0 < b.y1 + PAD - 1e-9 &&
    b.y0 < a.y1 + PAD - 1e-9
  );
}

function textElement(
  label: Label,
  p: {
    size: number;
    color: string;
    maxWidth?: number | undefined;
    halo?: boolean | string | undefined;
    tone?: Tone | undefined;
  },
  at: Vec,
  align: "left" | "right" | "center",
): TextElement {
  return {
    kind: "text",
    key: "text",
    text: label.text,
    size: p.size,
    at,
    align,
    valign: "middle",
    color: label.color ?? p.color,
    ...(p.maxWidth === undefined ? {} : { maxWidth: p.maxWidth }),
    ...(p.halo === undefined ? {} : { halo: p.halo }),
    ...(p.tone === undefined
      ? {}
      : p.tone === "halo"
        ? { halo: true }
        : { color: p.tone === "pale" ? "ink" : DARK_INK, trueColor: true }),
  };
}

/**
 * A label's text, and its leaders from its parts with a short level
 * tail. `dots` are their dots' radii, by leader.
 */
function draw(
  label: Label,
  p: Style,
  side: Side,
  b: Box,
  leaders: readonly (readonly Vec[])[],
  dots: readonly number[],
  comb = false,
): Element[] {
  const [mx, my] = middle(b);
  const text =
    side === "right"
      ? textElement(label, p, [b.x0, my], "left")
      : side === "left"
        ? textElement(label, p, [b.x1, my], "right")
        : textElement(label, p, [mx, my], "center");
  const color = label.color ?? p.line;
  // A label to several parts draws one leader, split: its first branch
  // whole, and each other from its part to where it meets the first, so
  // the stretch they share is drawn once and fades as one.
  const { touch, knee } = leaderPoints(side, b);
  const d = comb
    ? combPath(leaders, side)
    : leaders.flatMap((points, k) => {
        if (k === 0 || !sameVec(points.at(-1)!, touch)) {
          return P.polyline(points);
        }
        // Its last stretch, from the knee to the label, is the first's.
        const to = points.slice(0, -1);
        return P.polyline(sameVec(to.at(-1)!, knee) ? to : [...to, knee]);
      });
  const leader: PathElement = {
    kind: "path",
    key: "leader",
    d,
    stroke: color,
    fill: null,
    width: p.width,
  };
  const out: Element[] = [leader];
  if (p.dot) {
    // The dot grows with the label, as a figure's larger labels have
    // larger dots, but no wider than its part allows (`dotOn`). One on
    // each part, the first keyed "dot", the others "dot1", "dot2", ….
    leaders.forEach((points, k) => {
      const from = points[0]!;
      out.push({
        kind: "path",
        key: k === 0 ? "dot" : `dot${k}`,
        d: P.circle(from[0], from[1], dots[k] ?? dotRadius(p)),
        fill: color,
        stroke: null,
      });
    });
  }
  out.push(text);
  return out;
}

/**
 * A comb drawn once: each tooth from its part to the spine, in the
 * order of the parts, then the spine from end to end and the tail to
 * the label, so no stretch is drawn twice.
 */
function combPath(leaders: readonly (readonly Vec[])[], side: Side): P.Path {
  // Every leader of a comb ends on its spine's knee and the label.
  const first = leaders[0]!;
  const touch = first.at(-1)!;
  const knee = first.at(-2)!;
  const axis = side === "left" || side === "right" ? 1 : 0;
  const teeth = leaders.map((points) => points.slice(0, 2));
  const along = [knee[axis], ...teeth.map((t) => t.at(-1)![axis])];
  const lo = Math.min(...along);
  const hi = Math.max(...along);
  const at = (v: number): Vec => (axis === 1 ? [knee[0], v] : [v, knee[1]]);
  return [
    ...teeth.flatMap((t) => (t.length < 2 ? [] : P.polyline(t))),
    ...(hi - lo > 1e-9 ? P.polyline([at(lo), at(hi)]) : []),
    ...P.polyline([knee, touch]),
  ];
}

function sameVec(a: Vec, b: Vec): boolean {
  return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
}

/**
 * Whether a label's leader runs straight in, with no turn on the way:
 * when its part lies level with the label, or already past the knee.
 */
function isLevel(end: End, side: Side, b: Box): boolean {
  const [mx, my] = middle(b);
  const { knee } = leaderPoints(side, b);
  return side === "right" || side === "left"
    ? Math.abs(end.point[1] - my) < 0.02 ||
        (side === "right" ? end.point[0] > knee[0] : end.point[0] < knee[0])
    : Math.abs(end.point[0] - mx) < 0.02 ||
        (side === "above" ? end.point[1] > knee[1] : end.point[1] < knee[1]);
}

/**
 * The leader a label takes when nothing is in its way: from the edge of
 * its part on the line from the part's middle toward the knee, or
 * toward the label itself when the two lie level.
 */
function defaultLeader(end: End, side: Side, b: Box): Vec[] {
  const { touch, knee } = leaderPoints(side, b);
  return isLevel(end, side, b)
    ? [startOn(end, touch), touch]
    : [startOn(end, knee), knee, touch];
}

/** Directions to try leaving a part by, a twelfth of a turn apart. */
const DIRECTIONS = Array.from({ length: 12 }, (_, i): Vec => {
  const a = (i * Math.PI) / 6;
  return [libm.cos(a), libm.sin(a)];
});

/**
 * A label's leader, once its place is known: the one it takes when
 * nothing is in its way, unless that runs through another part of the
 * drawing or across a leader drawn before it, and leaving its part at
 * another point on the side facing the label runs into less. Points
 * nearer the first are tried first, so a nudge is as small as can be.
 * An anchor is one point and cannot move.
 */
function* clearLeader(
  l: Placed,
  drawing: Drawing,
  leaders: readonly Vec[][],
): Steps<{ points: Vec[]; exit?: Vec }> {
  const first = defaultLeader(l.end, l.side, l.box);
  // What the check would warn of, and of ways out it warns of alike,
  // the one through and across the fewest.
  const cost = (points: readonly Vec[]): readonly [number, number] => [
    blockedAt(drawing, [points], [l.end]) +
      leaders.filter((other) => crossed(points, [other]) > 0).length,
    drawing.blockers(points, l.end).size + crossed(points, leaders),
  ];
  if (l.slant !== undefined) {
    // Its angle is chosen, so its way out is too.
    return { points: slantLeader(l, l.slant) };
  }
  let best: { points: Vec[]; cost: readonly [number, number]; exit?: Vec } = {
    points: first,
    cost: cost(first),
  };
  if (best.cost[1] === 0 || l.end.box === undefined) {
    return best;
  }
  const { touch, knee } = leaderPoints(l.side, l.box);
  const c = l.end.point;
  const facing = unit([knee[0] - c[0], knee[1] - c[1]]) ?? [1, 0];
  const out = unit([first[0]![0] - c[0], first[0]![1] - c[1]]) ?? facing;
  const tries = DIRECTIONS.filter(
    (d) => d[0] * facing[0] + d[1] * facing[1] > 0.1,
  ).sort(
    (a, b) => b[0] * out[0] + b[1] * out[1] - (a[0] * out[0] + a[1] * out[1]),
  );
  for (const d of tries) {
    yield;
    const points = [startOn(l.end, [c[0] + d[0], c[1] + d[1]]), knee, touch];
    const k = cost(points);
    if (k[0] < best.cost[0] || (k[0] === best.cost[0] && k[1] < best.cost[1])) {
      best = { points, cost: k, exit: d };
      if (k[1] === 0) {
        break;
      }
    }
  }
  return best;
}

/**
 * A label's leaders, once its place is known: its one leader, or for a
 * label to several parts, a leader from each part to the label's knee,
 * where they meet to run on to it as one, each finding its own clear
 * way out as `clearLeader` finds one, clear of those drawn before it.
 */
function* clearLeaders(
  l: Placed,
  drawing: Drawing,
  leaders: readonly Vec[][],
): Steps<{ paths: Vec[][]; exits: (Vec | undefined)[]; comb?: true }> {
  if (l.ends.length === 1) {
    const way = yield* clearLeader(l, drawing, leaders);
    return { paths: [way.points], exits: [way.exit] };
  }
  const { slant: _, ...rest } = l;
  const paths: Vec[][] = [];
  const exits: (Vec | undefined)[] = [];
  for (const end of l.ends) {
    const before = [...leaders, ...paths];
    const way = yield* clearLeader({ ...rest, end }, drawing, before);
    paths.push(way.points);
    exits.push(way.exit);
  }
  // Or drawn as a comb, whichever misleads less; of two that mislead
  // alike, the comb for parts in a row along the side.
  const comb = combLeaders(l.ends, l.side, l.box, l.figure);
  const cost = (ps: readonly Vec[][]) =>
    blockedAt(drawing, ps, l.ends) +
    siblingDots(ps) +
    ps.reduce((n, path) => n + crossed(path, leaders), 0);
  const fan = cost(paths);
  const teeth = cost(comb);
  if (teeth < fan || (teeth === fan && inRow(l.ends, l.side))) {
    return { paths: comb, exits: l.ends.map(() => undefined), comb: true };
  }
  return { paths, exits };
}

/**
 * A part's length across the page: where its middle is, the way it
 * runs, and how far it reaches along that way and across it. Whether
 * it draws only lines, as a rung or a wire does, rather than shapes.
 */
interface Axis {
  readonly center: Vec;
  readonly dir: Vec;
  readonly along: number;
  readonly across: number;
  readonly lines: boolean;
  /** How much of its length it draws: near 1 for a line, less for a row of specks. */
  readonly covers: number;
}

/** How much longer than wide a part must be to have a way it runs. */
const ELONGATED = 3;

/** A leader closer than this to its part's own line runs along it. */
const ALONG_DEGREES = 25;

/** How little a line strays from straight, across its length, to be straight. */
const STRAIGHT = 0.12;

/** How long a line must be for a leader along it to read as more of it. */
const LONG = 0.6;

/** How much of its length a line draws, its gaps left out, to be a line. */
const COVERS = 0.7;

/** The angle a leader meets a line at when it would run along it. */
const AUTO_APPROACH = 45;

/**
 * The way a labeled part runs, from the points of what it draws: the
 * principal axis of its outline, when it is clearly longer than wide.
 * Undefined for an anchor, a part with no drawing of its own, and a
 * round or square part, which runs no way in particular.
 */
function axisOf(end: End): Axis | undefined {
  // Measured once a part: every layout tried asks it of every label.
  if (AXES.has(end)) {
    return AXES.get(end);
  }
  const out = measureAxis(end);
  AXES.set(end, out);
  return out;
}

/** Each part's axis, as `axisOf` measured it. */
const AXES = new WeakMap<End, Axis | undefined>();

function measureAxis(end: End): Axis | undefined {
  if (end.ink === undefined || end.part === undefined) {
    return undefined;
  }
  const xs: number[] = [];
  const ys: number[] = [];
  let lines = true;
  let drawn = 0;
  for (const m of end.ink.marks) {
    if (m.text) {
      continue;
    }
    lines &&= !m.area;
    for (const run of m.lines) {
      for (let i = 0; i + 1 < run.length; i += 2) {
        xs.push(run[i]!);
        ys.push(run[i + 1]!);
        if (i >= 2) {
          drawn += Math.hypot(run[i]! - run[i - 2]!, run[i + 1]! - run[i - 1]!);
        }
      }
    }
  }
  if (xs.length < 2) {
    return undefined;
  }
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  xs.forEach((x, i) => {
    const dx = x - mx;
    const dy = ys[i]! - my;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  });
  const theta = 0.5 * libm.atan2(2 * xy, xx - yy);
  const dir: Vec = [libm.cos(theta), libm.sin(theta)];
  let a0 = Infinity;
  let a1 = -Infinity;
  let c0 = Infinity;
  let c1 = -Infinity;
  xs.forEach((x, i) => {
    const dx = x - mx;
    const dy = ys[i]! - my;
    const a = dx * dir[0] + dy * dir[1];
    const c = -dx * dir[1] + dy * dir[0];
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
  });
  const along = a1 - a0;
  const across = c1 - c0;
  if (along < 0.15 || along < ELONGATED * Math.max(across, 1e-3)) {
    return undefined;
  }
  // The middle of its length, on what it draws: a line's own point
  // nearest there, so the dot sits on the line.
  const mid: Vec = [
    mx + dir[0] * (a0 + a1) * 0.5,
    my + dir[1] * (a0 + a1) * 0.5,
  ];
  let center = mid;
  if (lines) {
    let best = Infinity;
    for (const m of end.ink.marks) {
      for (const run of m.lines) {
        for (let i = 0; i + 3 < run.length; i += 2) {
          const q = nearestOn(
            mid,
            [run[i]!, run[i + 1]!],
            [run[i + 2]!, run[i + 3]!],
          );
          const d = Math.hypot(q[0] - mid[0], q[1] - mid[1]);
          if (d < best) {
            best = d;
            center = q;
          }
        }
      }
    }
  }
  return { center, dir, along, across, lines, covers: drawn / along };
}

/** The point of segment ab nearest p. */
function nearestOn(p: Vec, a: Vec, b: Vec): Vec {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t =
    l2 < 1e-12
      ? 0
      : Math.min(
          1,
          Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2),
        );
  return [a[0] + dx * t, a[1] + dy * t];
}

/**
 * How a label's leader comes in at an angle to its part: from where on
 * the part, and how far along its side the label moves so the leader
 * runs straight in. When the angle would have it run along the side,
 * it leaves at the angle as far as `elbow`, and turns there to run
 * straight out to the label.
 */
interface Slant {
  readonly from: Vec;
  readonly along: number;
  readonly elbow?: Vec;
  /** Its way out, kept with the label's place, to draw it from again. */
  readonly way: SlantWay;
}

/** The furthest a label slides along its side to meet its part at an angle. */
const MAX_SLIDE = 2;

/**
 * The slant of a label's leader, from its "approach", or undefined when
 * it has none and its plain leader would not run along the line it
 * points at. A leader that leaves a rung, a wire or a strut along its
 * own length reads as more of the line, so it comes in at
 * AUTO_APPROACH degrees instead. Of the ways that meet the part at the
 * angle and head out toward the label, it takes one heading well out,
 * fanning away from the figure's middle, as a figure's leaders spread.
 */
function slanted(
  end: End,
  side: Side,
  level: Box,
  figure: Box,
  approach: number | undefined,
): Slant | undefined {
  const axis = axisOf(end);
  if (axis === undefined) {
    return undefined;
  }
  const out = outward(side);
  const alongDir = alongOf(side);
  const cos = Math.abs(axis.dir[0] * out[0] + axis.dir[1] * out[1]);
  let degrees = approach;
  if (degrees === undefined) {
    // Only a long straight line, drawn along its length: a leader may
    // meet a curve, a wave or a coil end on without seeming to continue
    // it, a short stroke under its dot is no more than the dot's own
    // mark, and a row of specks is no line to continue.
    if (
      !axis.lines ||
      axis.along < LONG ||
      axis.covers < COVERS ||
      axis.across > STRAIGHT * axis.along ||
      cos < libm.cos((ALONG_DEGREES * Math.PI) / 180)
    ) {
      return undefined;
    }
    degrees = AUTO_APPROACH;
  }
  const c = axis.center;
  const [fx, fy] = middle(figure);
  const fan =
    Math.sign((c[0] - fx) * alongDir[0] + (c[1] - fy) * alongDir[1]) || 1;
  const r = (degrees * Math.PI) / 180;
  let way: Vec | undefined;
  let best = -Infinity;
  for (const s of [1, -1]) {
    for (const t of [1, -1]) {
      const a: Vec = [axis.dir[0] * s, axis.dir[1] * s];
      const cr = libm.cos(t * r);
      const sr = libm.sin(t * r);
      const d: Vec = [a[0] * cr - a[1] * sr, a[0] * sr + a[1] * cr];
      const o = d[0] * out[0] + d[1] * out[1];
      const g = d[0] * alongDir[0] + d[1] * alongDir[1];
      if (o < -1e-6) {
        continue;
      }
      // Heading well out first, then fanning outward.
      const score = Math.min(o, 0.3) * 10 + (Math.sign(g) === fan ? 1 : 0) + o;
      if (score > best) {
        best = score;
        way = d;
      }
    }
  }
  if (way === undefined) {
    return undefined;
  }
  const from = axis.lines ? c : startOn(end, [c[0] + way[0], c[1] + way[1]]);
  const o = way[0] * out[0] + way[1] * out[1];
  const g = way[0] * alongDir[0] + way[1] * alongDir[1];
  const { knee } = leaderPoints(side, level);
  const across = (knee[0] - from[0]) * out[0] + (knee[1] - from[1]) * out[1];
  const room = (v: number) => Math.max(-MAX_SLIDE, Math.min(MAX_SLIDE, v));
  // How far along its side the leader starts from where the label,
  // level with the part's middle, stands.
  const offset =
    (from[0] - end.point[0]) * alongDir[0] +
    (from[1] - end.point[1]) * alongDir[1];
  if (o >= 0.3 && across > 0) {
    return {
      from,
      along: room(offset + (across / o) * g),
      way: { dir: way, elbowed: false },
    };
  }
  // Square on to a part that runs out toward the label: out to the
  // side a little first, then straight out.
  const reach = elbowReach(axis);
  const elbow: Vec = [from[0] + way[0] * reach, from[1] + way[1] * reach];
  return {
    from,
    along: room(offset + g * reach),
    elbow,
    way: { dir: way, elbowed: true },
  };
}

/** How far a slanted leader runs out from its part before its elbow. */
function elbowReach(axis: Axis): number {
  return Math.max(0.35, axis.across / 2 + 0.2);
}

/**
 * Where a slanted leader leaves its part as the part is drawn now, and
 * its elbow, by the way out kept with its label's place. Undefined when
 * the part no longer runs any way, and the plain leader serves.
 */
function slantFrom(
  end: End,
  way: SlantWay,
): { from: Vec; elbow?: Vec } | undefined {
  const axis = axisOf(end);
  if (axis === undefined) {
    return undefined;
  }
  const c = axis.center;
  const d = way.dir;
  const from = axis.lines ? c : startOn(end, [c[0] + d[0], c[1] + d[1]]);
  if (!way.elbowed) {
    return { from };
  }
  const reach = elbowReach(axis);
  return { from, elbow: [from[0] + d[0] * reach, from[1] + d[1] * reach] };
}

/** The leader of a slanted label, to wherever its label stands now. */
function slantLeader(l: Placed, slant: Slant): Vec[] {
  const { touch, knee } = leaderPoints(l.side, l.box);
  return slant.elbow === undefined
    ? [slant.from, knee, touch]
    : [slant.from, slant.elbow, knee, touch];
}

/** The way out from the figure on a side. */
function outward(side: Side): Vec {
  return side === "right"
    ? [1, 0]
    : side === "left"
      ? [-1, 0]
      : side === "above"
        ? [0, 1]
        : [0, -1];
}

/** The way along a side: up the left and right, rightward above and below. */
function alongOf(side: Side): Vec {
  return side === "right" || side === "left" ? [0, 1] : [1, 0];
}

/** A label's box moved `d` along its side. */
function slide(b: Box, side: Side, d: number): Box {
  return side === "right" || side === "left"
    ? { ...b, y0: b.y0 + d, y1: b.y1 + d }
    : { ...b, x0: b.x0 + d, x1: b.x1 + d };
}

/** How many segments of earlier leaders a leader crosses. */
function crossed(points: readonly Vec[], leaders: readonly Vec[][]): number {
  let n = 0;
  for (const other of leaders) {
    for (let i = 1; i < points.length; i++) {
      for (let j = 1; j < other.length; j++) {
        if (
          segmentsCross(points[i - 1]!, points[i]!, other[j - 1]!, other[j]!)
        ) {
          n++;
        }
      }
    }
  }
  return n;
}

function unit(v: Vec): Vec | undefined {
  const l = Math.hypot(v[0], v[1]);
  return l < 1e-9 ? undefined : [v[0] / l, v[1] / l];
}

/**
 * A point of a filled shape near where a line from `edge` toward `to`
 * enters it: the middle of the first stretch of the line inside it, no
 * further in than the inset would go. Undefined if the line never
 * enters it.
 */
function withinFrom(mark: InkMark, edge: Vec, to: Vec): Vec | undefined {
  const STEPS = 48;
  const at = (t: number): Vec => [
    edge[0] + (to[0] - edge[0]) * t,
    edge[1] + (to[1] - edge[1]) * t,
  ];
  let first = -1;
  let last = -1;
  for (let i = 1; i <= STEPS; i++) {
    const t = (i / STEPS) * (1 - INSET);
    if (insideAny([mark], at(t))) {
      if (first < 0) {
        first = i;
      }
      last = i;
    } else if (first >= 0) {
      break;
    }
  }
  return first < 0
    ? undefined
    : at((((first + last) / 2) * (1 - INSET)) / STEPS);
}

/** How far out toward a filled part's edge its leader's dot sits. */
const INSET = 0.85;

/**
 * Where a leader leaves its part, on the line from the part's middle
 * toward a point: on the outline of what the part draws, a little in
 * from the edge of a filled shape so the dot sits on it, or on the
 * outermost of its strokes when it draws only lines, as an ER does.
 * An anchor is its own point. A part with no drawing of its own, such
 * as a TeX term, or a line that meets none, falls back to the ellipse
 * inscribed in the part's box. Where the dot would not stand on the
 * part there, another part drawn over it, as a crab's claw lies over
 * its first leg, or only the tip of it under the dot, the leader would
 * name something else, so a layout's search ends it where the part
 * shows instead (`Drawing.showing`), and keeps that point with the
 * layout (`End.seen`).
 */
function startOn(end: End, toward: Vec): Vec {
  const { box } = end;
  if (end.seen !== undefined) {
    return end.seen;
  }
  if (box === undefined) {
    return end.point;
  }
  // Found once for each place a leader comes from: the layouts tried
  // bring a label to the same places again and again.
  let known = STARTS.get(end);
  if (known === undefined) {
    known = new Map();
    STARTS.set(end, known);
  }
  const key = `${toward[0]} ${toward[1]}`;
  let out = known.get(key);
  if (out === undefined) {
    out = findStart(end, box, toward);
    // Where its dot would not stand on its part there, the leader would
    // name another: it ends where its part shows. A leader set "at" the
    // edge ends there, as asked.
    if (end.drawing !== undefined && end.edge !== true) {
      out = end.drawing.showing(end, out);
    }
    known.set(key, out);
  }
  return out;
}

/** Where leaders leave each part, by the point they run toward; see `startOn`. */
const STARTS = new WeakMap<End, Map<string, Vec>>();

/** Where a leader running toward `toward` leaves its part, found afresh. */
function findStart(end: End, box: Box, toward: Vec): Vec {
  if (end.edge === true) {
    const near = nearestOutline(end, toward);
    if (near !== undefined) {
      return near;
    }
  }
  if (end.ink !== undefined) {
    const area = outlineMarks(end.ink, end.part === undefined);
    const hit = edgeHit(area, end.point, toward);
    if (hit !== undefined) {
      if (!hit.mark.filled) {
        return hit.point;
      }
      // In from the edge toward the middle of the shape it lies on,
      // which for a part of several shapes is not the part's middle.
      const [sx, sy] = middle(hit.mark.box);
      const inset: Vec = [
        hit.point[0] + (sx - hit.point[0]) * (1 - INSET),
        hit.point[1] + (sy - hit.point[1]) * (1 - INSET),
      ];
      // A branching shape, a tree of vessels, has its box's middle off
      // it, and the way in toward it can leave the shape for whatever is
      // drawn across it: the dot then sits on the shape itself, just in
      // from where the line meets it.
      return insideAny([hit.mark], inset)
        ? inset
        : (withinFrom(hit.mark, hit.point, [sx, sy]) ?? hit.point);
    }
    const lines = end.ink.marks.filter(
      (m) => !m.text && !m.area && m.width > 0,
    );
    const on = edgeHit(lines, end.point, toward);
    if (on !== undefined) {
      return on.point;
    }
    // A part whose middle lies off what it draws, a band bowed under a
    // load or two claws apart, met by no line out from there: the point
    // of it nearest the way out, so the dot sits on the part and not in
    // the empty middle of its box.
    const near = nearestOutline(end, toward);
    if (near !== undefined) {
      return near;
    }
  }
  return onEllipse(box, toward, INSET);
}

/**
 * The point of what a part draws, its outlines and strokes but not its
 * letters, nearest a point: where a leader set "at": "edge" ends, so it
 * reaches the part without running across it to its middle.
 */
function nearestOutline(end: End, to: Vec): Vec | undefined {
  let best: { at: Vec; d: number } | undefined;
  for (const m of end.ink?.marks ?? []) {
    if (m.text) {
      continue;
    }
    for (const [a, b] of shownSegments(m)) {
      const at = nearestOn(to, a, b);
      const d = Math.hypot(at[0] - to[0], at[1] - to[1]);
      if (best === undefined || d < best.d) {
        best = { at, d };
      }
    }
  }
  return best?.at;
}

/**
 * The pieces of a mark's lines that are drawn, each a segment from one
 * point to another: those inside its clips. A leader ends on ink that
 * shows, never on a line its clip cuts away.
 */
function shownSegments(m: InkMark): [Vec, Vec][] {
  let out = SHOWN.get(m);
  if (out === undefined) {
    out = [];
    for (const line of m.lines) {
      for (let i = 2; i + 1 < line.length; i += 2) {
        const a: Vec = [line[i - 2]!, line[i - 1]!];
        const b: Vec = [line[i]!, line[i + 1]!];
        if (m.clip === undefined) {
          out.push([a, b]);
          continue;
        }
        for (const [t0, t1] of shownRuns(m, a, b)) {
          out.push([
            [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0],
            [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1],
          ]);
        }
      }
    }
    SHOWN.set(m, out);
  }
  return out;
}

/** Each mark's drawn segments, as `shownSegments` found them. */
const SHOWN = new WeakMap<InkMark, [Vec, Vec][]>();

/** One mark of a node the labels might meet, and the part it belongs to. */
/** A run of words a node draws, as the check reads it; see `Drawing.words`. */
interface Words {
  readonly node: string;
  /** Each row of it, held to its `wordBox`. */
  readonly rows: readonly Box[];
  /** Each letter's box. */
  readonly letters: readonly Box[];
  readonly box: Box;
}

/**
 * Points along a leader as the check samples its stroke: each stretch
 * cut into pieces no longer than STROKE_STEP.
 */
function alongStroke(path: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (let k = 1; k < path.length; k++) {
    const [ax, ay] = path[k - 1]!;
    const [bx, by] = path[k]!;
    const n = Math.max(
      2,
      Math.ceil(Math.hypot(bx - ax, by - ay) / STROKE_STEP),
    );
    for (let j = 0; j <= n; j++) {
      out.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]);
    }
  }
  return out;
}

interface Piece {
  readonly node: string;
  readonly mark: InkMark;
  /** Where it comes in its node's drawing, first drawn first. */
  readonly index: number;
  /** The part, for counting: "er.upper", or the node when it is keyed by none. */
  readonly part: string;
}

/** How deep each cell of a grid over a part's box lies within what shows of it; see `Drawing.#depths`. */
interface Depths {
  readonly depth: Float64Array;
  readonly nx: number;
  readonly ny: number;
  /** The deepest cell's depth. */
  readonly deepest: number;
}

/** What a labeled part draws, and what its node draws that may lie over it. */
interface Layers {
  readonly own: readonly Piece[];
  readonly over: readonly Piece[];
  /** The shapes its node fills for its other parts, over it or under. */
  readonly beside: readonly Piece[];
}

/**
 * How many cells of the grid `Drawing.#depths` measures a part on lie
 * across its narrowest fill, at least.
 */
const SEEN_ACROSS = 4;

/** The most cells along a part's box that `Drawing.#depths` measures it on. */
const SEEN_GRID = 64;

/** How deep in its part a leader moved there ends, in its dot's radii, where the part is that deep. */
const WELL_IN = 2;

/** How a leader's dot stands at a point; see `Drawing.#stands`. */
interface Stand {
  /** Whether its part shows under the dot's middle, and beyond the dot: a dot over all of it points at nothing. */
  readonly shows: boolean;
  /** Whether the dot keeps clear of every other part drawn over its own. */
  readonly clear: boolean;
  /** How many of the points round the dot lie on its part, or on nothing its node draws. */
  readonly on: number;
  /** How many of the points round the dot lie under other parts. */
  readonly covered: number;
  /** How many of the points round the dot its part shows at. */
  readonly own: number;
  /** Whether no line of another part, however fine, runs near the dot's middle. */
  readonly apart: boolean;
}

/**
 * How far a leader is moved, in its dot's radii, for the dot to stand
 * better on a part that shows already: a nudge. Farther, and the label
 * would leave the side of the part it was set by. Only where its part
 * doesn't show is a leader moved as far as it must be, and twice a nudge
 * where no more of it shows than a hair's breadth.
 */
const NUDGE = 6;

/**
 * How many of the points round a dot lie off every other part where the
 * dot stands on its own: two, as on a line that runs under it. On fewer,
 * it hangs off the line's tip onto another part, and reads as on that.
 */
const HELD_ON = 2;

/**
 * How many of the points round a dot may lie under other parts where it
 * still reads as clear of them: it grazes one. With its middle on
 * another's edge, three do.
 */
const GRAZED = 2;

/**
 * How well a dot stands: off its part, or under another with no more of
 * its own showing than a hair's breadth at its middle, and reading as on
 * the other; or on its part (THERE at the least), then clear of others,
 * then whole, then apart from fine lines.
 */
function rankOf(s: Stand): number {
  if (!s.shows) {
    return 0;
  }
  if (s.covered > 0 && s.own === 0) {
    return THERE / 2;
  }
  return (
    (s.clear ? 2 : THERE) + (s.on >= HELD_ON ? 0.5 : 0) + (s.apart ? 0.25 : 0)
  );
}

/** The least rank of a dot that reads as on its part. */
const THERE = 1;

/** The rank of a dot that stands whole on its part, clear of every other. */
const BEST_RANK = 2.75;

/** How many steps across a leader's width the way in from a part's edge is felt by (`Drawing.#inFrom`). */
const IN_STEPS = 8;

/** A place on a part a leader may be moved to, and how its dot stands there, once looked at. */
interface EndPlace {
  readonly from: Vec;
  /** Whether it lies on the part's edge, as the check samples it. */
  readonly edge: boolean;
  stands?: { readonly at: Vec; readonly rank: number };
}

/**
 * How many cells of that grid cost about as much time as one leader
 * route measured (`Work.routes`), so the grid is counted in the work a
 * layout may do: a cell took about 1 microsecond, a route about 0.2 ms,
 * over five figures of the corpus (notebooks/callouts.md).
 */
const CELLS_PER_ROUTE = 200;

/** A point of a box, by its share across and up. */
function shareIn(b: Box, share: Vec): Vec {
  return [b.x0 + share[0] * (b.x1 - b.x0), b.y0 + share[1] * (b.y1 - b.y0)];
}

/**
 * How narrow a mark is at its narrowest, as calipers would measure it
 * every 15 degrees across the points the check samples it by; its box's
 * narrower side for a mark with none.
 */
function widthOf(mark: InkMark): number {
  const points = mark.samples ?? [];
  if (points.length === 0) {
    return Math.min(mark.box.x1 - mark.box.x0, mark.box.y1 - mark.box.y0);
  }
  let out = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 12;
    const [ux, uy] = [libm.cos(a), libm.sin(a)];
    let lo = Infinity;
    let hi = -Infinity;
    for (const [x, y] of points) {
      const t = x * ux + y * uy;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    out = Math.min(out, hi - lo);
  }
  return out;
}

/** A color painted over an opaque one, as a renderer lays it. */
function over(ground: RGBA, c: RGBA): RGBA {
  const mix = (k: 0 | 1 | 2) => ground[k] + (c[k] - ground[k]) * c[3];
  return [mix(0), mix(1), mix(2), 1];
}

/** How many points across and down a label's words `Drawing.groundsOf` reads. */
const GROUND_ACROSS = 9;
const GROUND_DOWN = 3;

/** A node beside a figure that its labels keep off, and the box they keep off. */
interface Obstacle {
  readonly box: Box;
  readonly point: Vec;
  readonly node?: string;
  /** Whether it is another labeler's words, one of its labels. */
  readonly words?: boolean;
}

/**
 * A part a leader misleads at, and how: running through it or along
 * its edge, or ending on it, drawn over the leader's own part where the
 * leader leaves it. `name` is how a message names it, "knee.ext.femur".
 */
interface Blocker {
  readonly how: "through" | "along" | "on";
  readonly name: string;
}

/**
 * The parts a leader misleads at, by part as the layout counts them,
 * each with every piece of it a message names: a group of webs counts
 * once, and names each web the leader crosses, "truss.webs.d10" and
 * "truss.webs.d11".
 */
type Blockers = ReadonlyMap<string, readonly Blocker[]>;

/** A leader's dot: where it stands and its radius. */
interface Dot {
  readonly at: Vec;
  readonly r: number;
}

/** How many cells across a tile of `Cells` is. */
const TILE = 16;

/** A mark, and where it comes in the drawing. */
interface Drawn {
  readonly k: number;
  readonly mark: InkMark;
}

/** A cell not read yet. */
const UNREAD = -2;

/**
 * The topmost of some marks in each cell of a grid over the drawing, by
 * where it comes there, or -1 in none: of what they ink, or of what they
 * hide beneath them, as `inked` and `hidesAt` say of a point. A row of a
 * tile is read the first time a cell of it is asked for, against the
 * marks that reach the tile.
 */
class Cells {
  readonly #marks: readonly Drawn[];
  readonly #size: number;
  readonly #hides: boolean;
  readonly #work: Work;
  readonly #tiles = new Map<
    number,
    { readonly near: readonly Drawn[]; readonly top: Int32Array }
  >();

  constructor(
    marks: readonly Drawn[],
    size: number,
    hides: boolean,
    work: Work,
  ) {
    this.#marks = marks;
    this.#size = size;
    this.#hides = hides;
    this.#work = work;
  }

  top(i: number, j: number): number {
    const [ti, tj] = [Math.floor(i / TILE), Math.floor(j / TILE)];
    const key = ti * 65536 + tj;
    let tile = this.#tiles.get(key);
    if (tile === undefined) {
      const side = TILE * this.#size;
      const b = {
        x0: ti * side,
        y0: tj * side,
        x1: (ti + 1) * side,
        y1: (tj + 1) * side,
      };
      tile = {
        near: this.#marks.filter(({ mark }) =>
          intersects(grownBy(mark.box, mark.width / 2), b),
        ),
        top: new Int32Array(TILE * TILE).fill(UNREAD),
      };
      this.#tiles.set(key, tile);
    }
    const row = (j - tj * TILE) * TILE;
    const out = tile.top[row + i - ti * TILE]!;
    if (out !== UNREAD) {
      return out;
    }
    const { near, top } = tile;
    this.#work.reading(() =>
      this.#read(near, top.subarray(row, row + TILE), ti * TILE, j),
    );
    return tile.top[row + i - ti * TILE]!;
  }

  #read(near: readonly Drawn[], row: Int32Array, i: number, j: number): void {
    row.fill(-1);
    const y = (j + 0.5) * this.#size;
    const xs = Array.from(row, (_, k) => (i + k + 0.5) * this.#size);
    let left = near.length === 0 ? 0 : TILE;
    for (let n = near.length - 1; n >= 0 && left > 0; n--) {
      const { k, mark } = near[n]!;
      const on = this.#hides ? hiddenRow(mark, xs, y) : inkedRow(mark, xs, y);
      for (let c = 0; c < TILE; c++) {
        if (row[c] === -1 && on[c] === true) {
          row[c] = k;
          left--;
        }
      }
    }
  }
}

/** A badge's middle, and points round it halfway out and at its rim. */
function discPoints([x, y]: Vec, r: number): Vec[] {
  return [
    [x, y],
    ...[r / 2, r].flatMap((d) =>
      ROUND.map(([dx, dy]): Vec => [x + d * dx, y + d * dy]),
    ),
  ];
}

/** A numbered label's badge: a disc, and the box each digit of its number inks. */
interface Badge extends Dot {
  readonly digits: readonly Box[];
  /** The size of its number. */
  readonly size: number;
}

/**
 * Whether a leader's dot, drawn before a badge, lies on its number, as
 * the check of a node's fills against its own words finds it
 * (lint.ts, `lintOwnFills`): a dot whose middle is among the digits, or
 * that takes a sample point of two of them; a larger shape, two sample
 * points of each of two. The badge's disc, drawn over the dot, does not
 * hide it from the check.
 */
function onNumber(d: Dot, b: Badge): boolean {
  const inside = ([x, y]: [number, number]) =>
    Math.hypot(x - d.at[0], y - d.at[1]) <= d.r;
  const run = b.digits.reduce<Box>((u, g) => union(u, g), EMPTY_BOX);
  if (!intersects(disc(d.at, d.r), run)) {
    return false;
  }
  const dot = 2 * d.r <= SPECK;
  const em = b.size * 0.15;
  const among =
    dot &&
    d.at[0] > run.x0 + em &&
    d.at[0] < run.x1 - em &&
    d.at[1] > run.y0 + em &&
    d.at[1] < run.y1 - em;
  const reach = dot ? 1 : 2;
  const touched = b.digits.filter(
    (g) => glyphSamples(g).filter(inside).length >= reach,
  ).length;
  return among || touched >= 2;
}

/**
 * The nodes around the labels, as the labels must keep clear of them:
 * whole, as boxes the labels stay off, and mark by mark, as parts a
 * leader should not run through. Built once per render, as asked for.
 */
class Drawing {
  readonly #ctx: RenderContext;
  /** The leaders' width, which a leader running along an edge adds to. */
  readonly #width: number;
  #pieces: Piece[] | undefined;
  readonly #obstacles = new Map<string, Obstacle[]>();
  /**
   * What each leader tried misleads at, by its part and its points: a
   * search for a clear layout tries the same leader in many layouts.
   */
  readonly #blocked = new Map<string, Blockers>();

  /** What the leaders may cross; see the "open" prop. */
  readonly #open: readonly string[];
  /** Whether it leaves out what a clock moves; see `RenderContext.steady`. */
  readonly #still: boolean;

  /** The labels' size, which sets how far another labeler's words are kept. */
  readonly #size: number;

  /** Where labels may stand: in the camera's view, above the captions. */
  readonly room: Box;

  /**
   * The radius of the dot each leader starts from as the labels set it,
   * before its part narrows it (`dotOn`), or 0 for none.
   */
  readonly #dot: number;

  /** What shows of each labeled part, by part; see `seenOf`. */
  readonly #seen = new Map<string, readonly Vec[]>();

  /**
   * Where a labeled part shows, as the check samples it to tell whether
   * any of it can be seen (lint.ts, `unseen`): the points of its outline
   * that no fill its node draws after it covers. None for a part that
   * is not measured so: an anchor, a whole node, a mark too small to
   * sample, or a part the drawing itself hides, which no layout shows.
   */
  seenOf(end: End): readonly Vec[] {
    const part = end.part ?? end.drawn?.part;
    if (part === undefined || (end.ink ?? end.drawn?.ink) === undefined) {
      return [];
    }
    const key = `${end.node}.${part}`;
    let out = this.#seen.get(key);
    if (out === undefined) {
      out = this.#seenAt(end);
      this.#seen.set(key, out);
    }
    return out;
  }

  #seenAt(end: End): readonly Vec[] {
    const drawn = this.pieces.filter((q) => q.node === end.node);
    const own = drawn.filter(
      (q) =>
        owns(end, q.node, q.mark.key) &&
        (q.mark.box.x1 - q.mark.box.x0 > 1e-3 ||
          q.mark.box.y1 - q.mark.box.y0 > 1e-3),
    );
    const out: Vec[] = [];
    for (const q of own) {
      const samples = q.mark.samples ?? [];
      if (samples.length === 0) {
        // Seen however it is drawn over, as the check finds it.
        return [];
      }
      for (const [x, y] of samples) {
        const covered = drawn.some(
          (c) =>
            c.index > q.index &&
            c.mark.cover === true &&
            x >= c.mark.box.x0 &&
            x <= c.mark.box.x1 &&
            y >= c.mark.box.y0 &&
            y <= c.mark.box.y1 &&
            inside(c.mark, x, y),
        );
        if (!covered) {
          out.push([x, y]);
        }
      }
    }
    return out;
  }

  /** The numbered labels' badges, which the leaders keep clear of; see `keep`. */
  badges: readonly Badge[] = [];

  /** The ticks from badges beside their parts, which the leaders must not cross; see `keep`. */
  ticks: readonly (readonly [Vec, Vec])[] = [];

  /** The numbers of a legend set before the labels, which no leader may run under; see `keep`. */
  entries: readonly Dot[] = [];

  /** The badges, their ticks and the legend's lines, as boxes the labels stay off. */
  kept: readonly Obstacle[] = [];

  /**
   * Sets what the numbered labels draw, which the labels with leaders
   * keep clear of (`layOutAll`): the badges, which a label stays off
   * and a leader passes under at a cost (`arrange`), and the legend's
   * lines, where one is set before the labels.
   */
  keep(
    badges: readonly Badge[],
    ticks: readonly (readonly [Vec, Vec])[] = [],
    legend?: Legend,
    p?: Style,
  ): void {
    this.badges = badges;
    this.ticks = ticks;
    this.entries = (legend?.boxes ?? []).map((b) => {
      const r = badges[0]?.r ?? 0;
      return { at: [b.x0 + r, (b.y0 + b.y1) / 2], r };
    });
    const lines = legend?.boxes ?? [];
    // A legend's lines are kept as far off as the check holds two texts
    // apart, less the PAD a label keeps off any obstacle (`arrange`), so
    // the search counts a label there as the check does; and a leader
    // across their words is read as one across another node's.
    const size = p?.size ?? 0;
    const x = Math.max(0, RUN_ON * size - PAD);
    const y = Math.max(0, STACKED * size - PAD);
    this.kept = [
      ...badges.map((d) => ({ box: disc(d.at, d.r), point: d.at })),
      ...ticks.map((t) => ({ box: tickBox(t), point: t[1] })),
      ...lines.map((b) => ({
        box: { x0: b.x0 - x, y0: b.y0 - y, x1: b.x1 + x, y1: b.y1 + y },
        point: middle(b),
      })),
    ];
    this.#keptWords = lines.map((b, i) => {
      const r = badges.length > 0 ? (badges[0]?.r ?? 0) : 0;
      const words = { ...b, x0: b.x0 + 2 * r + BADGE_GAP * (p?.size ?? 0) };
      return {
        node: `legend ${i}`,
        rows: [wordBox(words)],
        letters: [words],
        box: words,
      };
    });
    this.#keptObstacles.clear();
  }

  /** The words of a legend set before the labels; see `keep`. */
  #keptWords: readonly Words[] = [];

  readonly #keptObstacles = new Map<string, Obstacle[]>();

  /** What shows of each labeled part, as a badge on it is measured. */
  readonly #partsShown = new Map<string, PartShown | undefined>();

  /**
   * What shows of a labeled part, as the check measures a badge on it
   * (badge.ts); undefined for an anchor that keys no element, or a point.
   */
  partShown(end: End): PartShown | undefined {
    const keyed = end.ink !== undefined || end.drawn !== undefined;
    const part = end.part ?? end.drawn?.part;
    if (!keyed) {
      return end.part === undefined || end.box === undefined
        ? undefined
        : boxShown(end.box);
    }
    const key = `${end.node}.${part ?? ""}`;
    if (!this.#partsShown.has(key)) {
      const shown = this.work.reading(() =>
        partShown(
          this.pieces.map(({ node, mark }) => ({
            ink: mark,
            own:
              node === end.node &&
              (part === undefined || hasKey(mark.key, part)),
          })),
        ),
      );
      this.#partsShown.set(key, shown);
    }
    return this.#partsShown.get(key);
  }

  /**
   * How many warnings the check gives a badge for where it sits
   * (lint.ts, `lintBadges`): on its part where it does not show, or
   * beside it on another part; and one for each part it hides most of,
   * the piece of its own it sits on, or another labeled. Whether it could
   * as well mean another part is read apart (`ground`).
   */
  misplaced(
    at: Vec,
    r: number,
    end: End,
    ticked: boolean,
    labeled: readonly End[],
  ): number {
    const shown = this.partShown(end);
    if (shown?.pieces.length === 0) {
      return 0;
    }
    const off = ticked
      ? this.otherAt(at, end)
      : shown === undefined
        ? Math.hypot(at[0] - end.point[0], at[1] - end.point[1]) > r
        : !shown.at(at[0], at[1]);
    const nameOf = (e: End) => `${e.node}.${e.part ?? e.drawn?.part ?? ""}`;
    const hidden = new Set<string>();
    if (shown !== undefined && badgeCoversPiece(shown, at, r) > BADGE_HIDES) {
      hidden.add(nameOf(end));
    }
    for (const each of labeled) {
      const box = spotBox(each);
      if (box === undefined || !intersects(grownBy(box, r), disc(at, 0))) {
        continue;
      }
      if (this.work.spent) {
        break;
      }
      const part = this.partShown(each);
      if (part !== undefined && badgeCovers(part, at, r) > BADGE_HIDES) {
        hidden.add(nameOf(each));
      }
    }
    return (off ? 1 : 0) + hidden.size;
  }

  /** The same of a badge on its part, with whether it could as well mean another (`ground`). */
  misplacedWhole(
    at: Vec,
    r: number,
    end: End,
    labeled: readonly End[],
  ): number {
    const shown = this.partShown(end);
    return (
      this.misplaced(at, r, end, false, labeled) +
      (shown?.at(at[0], at[1]) === true &&
      this.ground(at, r, end).amid !== undefined
        ? 1
        : 0)
    );
  }

  /** The marks a reader would take a badge over them to name: shapes and heavy strokes. */
  #solids: readonly Piece[] | undefined;

  /** What shows in each cell of a badge's grid, by the cell's size: what hides the rest, and what is solid. */
  readonly #cells = new Map<number, { hides: Cells; solid: Cells }>();

  /** Where each labeled part has ink, likewise, and the names of the others as the check gives them for it. */
  readonly #ownCells = new Map<
    string,
    { readonly ink: Cells; readonly names: Map<number, string> }
  >();

  /** The places a badge may take for each part (`seatsOf`). */
  readonly seats = new Map<string, Seats>();

  #cellsOf(size: number): { hides: Cells; solid: Cells } {
    let out = this.#cells.get(size);
    if (out === undefined) {
      const all = this.pieces.map(({ mark }, k) => ({ k, mark }));
      out = {
        hides: new Cells(
          all.filter(({ mark }) => hidesParts(mark)),
          size,
          true,
          this.work,
        ),
        solid: new Cells(
          all.filter(({ mark }) => isGround(mark)),
          size,
          false,
          this.work,
        ),
      };
      this.#cells.set(size, out);
    }
    return out;
  }

  /**
   * What a badge of a radius covers at a point (`badgeGround`), other
   * parts named as the check names them for this one: read in the cells
   * of a badge of radius `of`, each once whatever is tried over it.
   */
  ground(at: Vec, radius: number, end: End, of = radius): BadgeGround {
    const size = of / AMID_CELLS;
    const part = end.part ?? end.drawn?.part;
    const key = `${end.node}.${part ?? ""} ${size}`;
    let own = this.#ownCells.get(key);
    if (own === undefined) {
      own = {
        ink: new Cells(
          this.pieces.flatMap(({ node, mark }, k) =>
            !mark.text &&
            node === end.node &&
            (part === undefined || hasKey(mark.key, part))
              ? [{ k, mark }]
              : [],
          ),
          size,
          false,
          this.work,
        ),
        names: new Map(),
      };
      this.#ownCells.set(key, own);
    }
    const { ink, names } = own;
    const { hides } = this.#cellsOf(size);
    return badgeGround(at, radius, size, (i, j) => {
      const over = hides.top(i, j);
      const mine = ink.top(i, j);
      if (mine >= 0 && mine >= over) {
        return true;
      }
      if (over < 0) {
        return undefined;
      }
      let name = names.get(over);
      if (name === undefined) {
        const q = this.pieces[over]!;
        name = this.#nameOf(q.node, q.mark, end);
        names.set(over, name);
      }
      return name;
    });
  }

  /**
   * How many of a label's leaders take the long way over its figure, as
   * the check warns of them (`longRun`).
   */
  longRuns(paths: readonly (readonly Vec[])[], it: Item): number {
    return paths.filter((path, k) => {
      const end = it.ends[k];
      if (end === undefined) {
        return false;
      }
      const f = it.figure;
      // An anchor's label is laid out owning all its node first, and then
      // the element drawn at it (`wholeAtAnchor`): two answers.
      const key = `${end.node}.${end.part ?? end.drawn?.part ?? `${end.under ?? ""} ${end.point.join()}`} ${f.x0} ${f.y0} ${f.x1} ${f.y1} ${path.join(" ")}`;
      let long = this.#long.get(key);
      const [start] = path;
      if (start === undefined) {
        return false;
      }
      if (long === undefined) {
        const around = this.#around(start);
        this.#solids ??= this.pieces.filter(({ mark }) => isGround(mark));
        let others: InkMark[] | undefined;
        long =
          longRun(
            path,
            f,
            (x, y) => {
              others ??= this.#solids!.flatMap(({ node, mark }) =>
                owns(end, node, mark.key) ||
                around.has(mark) ||
                isOpen(this.#open, node, mark.key)
                  ? []
                  : [mark],
              );
              return others.some((m) => inked(m, x, y));
            },
            () => {
              const shown = this.partShown(end);
              return shown === undefined ? [end.point] : shown.points;
            },
          ) !== undefined;
        this.#long.set(key, long);
      }
      return long;
    }).length;
  }

  /** Whether each leader tried takes the long way, by its part and its points. */
  readonly #long = new Map<string, boolean>();

  /**
   * Points along all of a labeled part that shows, however thin: those
   * it is measured at (`partShown`), and those of its outline, moved in
   * to the middle of what shows there.
   */
  along(end: End): readonly Vec[] {
    const shown = this.partShown(end);
    if (shown === undefined) {
      return [];
    }
    const known = this.#along.get(shown);
    if (known !== undefined) {
      return known;
    }
    const layers = this.#layersOf(end);
    // No more than are tried, as each is felt in from the edge; a part
    // wide enough for the grid has points all over it already.
    const most = BADGE_TRIES - shown.points.length;
    const edge =
      layers === undefined || most <= 0
        ? []
        : layers.own
            .flatMap((q) => q.mark.samples ?? [])
            .filter((_, k, all) => k % Math.ceil(all.length / most) === 0)
            .map((q) => this.#inFrom(layers, q));
    const out = [...shown.points, ...edge].filter(([x, y]) => shown.at(x, y));
    this.#along.set(shown, out);
    return out;
  }

  /** What `along` found of each part. */
  readonly #along = new WeakMap<PartShown, readonly Vec[]>();

  /** Whether another part than a label's own is what shows at a point; with no label, any part. */
  otherAt([x, y]: Vec, end?: End): boolean {
    this.#solids ??= this.pieces.filter(({ mark }) => isGround(mark));
    const top = this.#solids.findLast(({ mark }) => inked(mark, x, y));
    if (top === undefined || end === undefined) {
      return top !== undefined;
    }
    const part = end.part ?? end.drawn?.part;
    return !(
      top.node === end.node &&
      (part === undefined || hasKey(top.mark.key, part))
    );
  }

  /** Whether a badge would stand on open ground, over no part. */
  clearGround(at: Vec, r: number): boolean {
    const size = r / AMID_CELLS;
    const { solid } = this.#cellsOf(size);
    return discPoints(at, r + BADGE_RIM).every(
      ([x, y]) => solid.top(Math.floor(x / size), Math.floor(y / size)) < 0,
    );
  }

  /** Whether a box lies in the room labels have, over none of the drawing's letters. */
  openTo(b: Box): boolean {
    return (
      inRoom(b, this.room) &&
      !this.pieces.some(({ mark }) => mark.text && intersects(mark.box, b))
    );
  }

  /**
   * Whether the check finds a numbered label's part cannot be seen:
   * nothing of it shows, or these dots and badges cover all that does.
   */
  unseenUnder(dots: readonly Dot[], end: End): boolean {
    const measured = end.part !== undefined && end.ink !== undefined;
    return measured && (this.wholly(end) || this.#covers(dots, end));
  }

  /**
   * Whether dots at these points hide all that shows of a labeled part,
   * so the check finds it cannot be seen: a leader's own dot on a sliver
   * of a vertebra the muscles leave bare, or another's beside it.
   */
  hides(dots: readonly Dot[], end: End): boolean {
    if (this.#dot === 0 || dots.length === 0) {
      return false;
    }
    return this.#covers(dots, end) && !this.#hidden(end);
  }

  /**
   * The dot a leader starts from, at the first of its points, as wide
   * as it is drawn on its part (`dotOn`); none for a leader with none.
   */
  dotsOf(points: readonly Vec[], end: End | undefined): Dot[] {
    return points.length === 0 || this.#dot === 0
      ? []
      : [{ at: points[0]!, r: capDot(this.#dot, this.#width, end) }];
  }

  #covers(dots: readonly Dot[], end: End): boolean {
    const seen = this.seenOf(end);
    return (
      seen.length > 0 &&
      seen.every(([x, y]) => dots.some((d) => this.#dotHolds(d, x, y)))
    );
  }

  /** Each dot's paint as the check finds it, by its middle and radius. */
  readonly #dotRegions = new Map<string, Region>();

  /**
   * Whether a dot paints over a point, as the check finds it does: in
   * the area of the circle drawn, flattened as the check flattens it
   * (`pathRings`). A dot drawn small is flattened coarsely, so a point
   * near its rim may show beside it.
   */
  #dotHolds(d: Dot, x: number, y: number): boolean {
    const [cx, cy] = d.at;
    if (Math.hypot(cx - x, cy - y) > d.r) {
      return false;
    }
    const key = `${cx} ${cy} ${d.r}`;
    let region = this.#dotRegions.get(key);
    if (region === undefined) {
      region = {
        rings: pathRings(P.circle(cx, cy, d.r), IDENTITY, true),
        box: { x0: cx - d.r, y0: cy - d.r, x1: cx + d.r, y1: cy + d.r },
      };
      this.#dotRegions.set(key, region);
    }
    return contains(region, x, y);
  }

  /**
   * Whether no layout shows a labeled part: nothing of it shows as the
   * drawing is (`wholly`), or its own dot hides it wherever its leader
   * leaves (`#hidden`). The check warns of it whatever the layout. Only
   * a part: an anchor is seen wherever its node is.
   */
  neverSeen(end: End): boolean {
    const key = `${end.node}.${end.part ?? end.drawn?.part ?? end.under ?? ""}`;
    let out = this.#never.get(key);
    if (out === undefined) {
      // An anchor is seen wherever its node is, as the check has it, even
      // one whose name keys an element (`End.drawn`), the beaver's neck.
      const measured = end.part !== undefined && end.ink !== undefined;
      out =
        measured && (this.wholly(end) || (this.#dot > 0 && this.#hidden(end)));
      this.#never.set(key, out);
    }
    return out;
  }

  /** Whether no layout shows each part, by part; see `neverSeen`. */
  readonly #never = new Map<string, boolean>();

  /** Whether each part's own dot hides it wherever its leader leaves. */
  readonly #always = new Map<string, boolean>();

  /**
   * Whether a part's own dot hides it from every point its leader may
   * leave by: a toe bone smaller than the dot. No layout shows it, so
   * none is charged for it; the check still warns.
   */
  #hidden(end: End): boolean {
    const key = `${end.node}.${end.part ?? end.drawn?.part ?? ""}`;
    let out = this.#always.get(key);
    if (out === undefined) {
      const c = end.point;
      out = [c, ...DIRECTIONS.map((d): Vec => [c[0] + d[0], c[1] + d[1]])]
        .map((toward) => startOn(end, toward))
        .every((at) => this.#covers(this.dotsOf([at], end), end));
      this.#always.set(key, out);
    }
    return out;
  }

  /**
   * Whether nothing of a labeled part shows, as the check samples it
   * (`seenOf`): every point of its outline under what its node draws
   * after it. The check warns of it as a part that cannot be seen.
   */
  wholly(end: End): boolean {
    if (this.seenOf(end).length > 0) {
      return false;
    }
    const own = this.pieces.filter(
      (q) =>
        owns(end, q.node, q.mark.key) &&
        (q.mark.box.x1 - q.mark.box.x0 > 1e-3 ||
          q.mark.box.y1 - q.mark.box.y0 > 1e-3),
    );
    return (
      own.length > 0 && own.every((q) => (q.mark.samples ?? []).length > 0)
    );
  }

  /** Each labeled part's fills and those of its node drawn over them, by part; see `#layersOf`. */
  readonly #layers = new Map<string, Layers | null>();

  /**
   * What a labeled part draws, fills and strokes, and the marks of other
   * parts of its node that hide what lies beneath them and are drawn
   * after the first of its own: what may be drawn over it. None for a
   * whole node and for a part that draws nothing of its own; none for an
   * anchor, the point its node names for itself, as the middle of an eye
   * lies under its pupil, kept as named.
   */
  #layersOf(end: End): Layers | undefined {
    const part = end.part;
    if (!this.seeing || part === undefined || end.ink === undefined) {
      return undefined;
    }
    const key = `${end.node}.${part}`;
    let out = this.#layers.get(key);
    if (out === undefined) {
      const drawn = this.pieces.filter((q) => q.node === end.node);
      const own = drawn.filter(
        (q) =>
          ((q.mark.filled && q.mark.area) || q.mark.width > 0) &&
          !q.mark.text &&
          owns(end, q.node, q.mark.key),
      );
      const first = Math.min(...own.map((q) => q.index));
      const over = drawn.filter(
        (q) =>
          q.index > first &&
          ((q.mark.cover === true && q.mark.area) ||
            q.mark.strokeCover === true) &&
          q.mark.opening !== true &&
          !owns(end, q.node, q.mark.key),
      );
      const beside = drawn.filter(
        (q) =>
          q.mark.cover === true &&
          q.mark.area &&
          !q.mark.text &&
          !owns(end, q.node, q.mark.key),
      );
      out = own.length === 0 ? null : { own, over, beside };
      this.#layers.set(key, out);
    }
    return out ?? undefined;
  }

  /**
   * What a labeled part's drawing is at a point: off the part, showing,
   * or under another part drawn over it there, as a crab's first leg
   * lies under its claw's arm, given as the topmost mark over it.
   */
  #at(layers: Layers, p: Vec): "off" | "shows" | Piece {
    const [x, y] = p;
    const top = this.#top(layers, p);
    if (top < 0) {
      return "off";
    }
    let over: Piece | undefined;
    for (const q of layers.over) {
      if (q.index > top && coversLeader(q.mark, x, y, this.#width)) {
        over = q;
      }
    }
    return over ?? "shows";
  }

  /** Whether a labeled part shows at a point, or so near it that the point is on its edge. */
  #showsBy(layers: Layers, p: Vec): boolean {
    const e = this.#width * ON_EDGE;
    return (
      this.#at(layers, p) === "shows" ||
      ROUND.some(
        ([dx, dy]) =>
          this.#at(layers, [p[0] + e * dx, p[1] + e * dy]) === "shows",
      )
    );
  }

  /** Where the last mark a part draws at a point comes in its node's drawing, or -1 off it. */
  #top(layers: Layers, [x, y]: Vec): number {
    let top = -1;
    for (const q of layers.own) {
      if (q.index > top && inked(q.mark, x, y)) {
        top = q.index;
      }
    }
    return top;
  }

  /**
   * How a labeled part's leader would stand with its dot at a point: on
   * the part or not, clear of the other parts drawn over it or not, the
   * shapes and heavy strokes a reader would take it to point at, and how
   * much of the dot lies on the part or on nothing.
   */
  #stands(layers: Layers, end: End, p: Vec): Stand {
    const r = capDot(this.#dot, this.#width, end);
    const shows =
      this.#showsBy(layers, p) &&
      (r === 0 || !this.#covers([{ at: p, r }], end));
    if (!shows || r === 0) {
      return {
        shows,
        clear: shows,
        on: shows ? ROUND.length : 0,
        covered: 0,
        own: 0,
        apart: shows,
      };
    }
    const here = this.#top(layers, p);
    const near = grownBy({ x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, r);
    const over = layers.over.filter(
      (q) =>
        q.index > here &&
        isSolid(q.mark) &&
        intersects(grownBy(q.mark.box, q.mark.width / 2), near),
    );
    let covered = 0;
    let own = 0;
    let on = 0;
    for (const [dx, dy] of ROUND) {
      const at: Vec = [p[0] + r * dx, p[1] + r * dy];
      const top = this.#top(layers, at);
      if (
        top >= 0 ||
        !layers.beside.some((q) => inside(q.mark, at[0], at[1]))
      ) {
        on++;
      }
      if (
        over.some(
          (q) =>
            q.index > top && coversLeader(q.mark, at[0], at[1], this.#width),
        )
      ) {
        covered++;
      } else if (top >= 0) {
        own++;
      }
    }
    // What hides the part at a point of the dot, a fine line too.
    const hidden = (dx: number, dy: number): boolean =>
      layers.over.some(
        (q) => q.index > here && hidesAt(q.mark, p[0] + dx, p[1] + dy),
      );
    const clear = covered <= GRAZED && !hidden(0, 0);
    return {
      shows,
      clear,
      on,
      covered,
      own,
      apart: clear && !ROUND.some(([x, y]) => hidden((r / 2) * x, (r / 2) * y)),
    };
  }

  /**
   * The mark of another part drawn over a labeled part at a point, the
   * topmost there, where the part is drawn beneath it: a leader ending
   * there ends on that part, and names it. Undefined where the part
   * shows, or is not drawn.
   */
  over(end: End, p: Vec): Piece | undefined {
    const layers = this.#layersOf(end);
    if (layers === undefined) {
      return undefined;
    }
    const at = this.#at(layers, p);
    return typeof at === "string" || this.#showsBy(layers, p) ? undefined : at;
  }

  /**
   * Where a leader that would leave its part at `p` ends: there, where
   * its dot stands on the part, clear of the parts drawn over it; or
   * else where the dot would, a nudge away where the part shows at `p`
   * and as near as it can be where it doesn't (`seenShare`). A part with
   * no better place keeps `p`.
   */
  showing(end: End, p: Vec): Vec {
    if (end.box === undefined) {
      return p;
    }
    const share = this.seenShare(end, p);
    return share === undefined ? p : shareIn(end.box, share);
  }

  /** Where each labeled part shows nearest each point, as a share of its box; see `seenShare`. */
  readonly #shares = new Map<string, Map<string, Vec | null>>();

  /**
   * The point where a labeled part shows, well within what shows of it,
   * nearest `p`, as a share of its box across and up. Well within is
   * WELL_IN of its dot's radii deep, or half as deep as its deepest
   * point where the part is thinner, depth being the distance to the
   * nearest point where the part does not show, its edge or the edge of
   * a part drawn over it, measured on a grid over its box (`#depths`).
   * The middles of its pieces and the points the check samples it by
   * stand for what is too thin for the grid: a line, or a dot of many.
   * Of points as near, the first found. A share holds on the part
   * through a change, as a point of its box set by "at" does. Undefined
   * where the dot stands at `p` as well as it can.
   */
  seenShare(end: End, p: Vec): Vec | undefined {
    const part = end.part ?? end.drawn?.part;
    const key = `${end.node}.${part ?? ""}`;
    let known = this.#shares.get(key);
    if (known === undefined) {
      known = new Map();
      this.#shares.set(key, known);
    }
    const at = `${p[0]} ${p[1]}`;
    let out = known.get(at);
    if (out === undefined) {
      out = this.#nearest(end, p) ?? null;
      known.set(at, out);
    }
    return out ?? undefined;
  }

  /**
   * The share of its part's box a leader's first point lies at, where
   * the layout moved it to where its part shows (`showing`); undefined
   * for any other point.
   */
  seenAt(end: End, p: Vec | undefined): Vec | undefined {
    const part = end.part ?? end.drawn?.part;
    const known = this.#shares.get(`${end.node}.${part ?? ""}`);
    if (p === undefined || known === undefined || end.box === undefined) {
      return undefined;
    }
    for (const share of known.values()) {
      if (share !== null && sameVec(shareIn(end.box, share), p)) {
        return share;
      }
    }
    return undefined;
  }

  /** Each labeled part's grid of depths, by part; see `#depths`. */
  readonly #grids = new Map<string, Depths | null>();

  /**
   * How deep each point of a grid over a labeled part's box lies within
   * what shows of it: 0 where it does not show, and from there out, by
   * steps across, up and aslant (a chamfer distance, two passes), the
   * grid's own edge counting as where it does not. The grid is fine
   * enough to lay four cells across the part's narrowest fill. Undefined
   * for a part nothing may be drawn over.
   */
  #depths(end: End): Depths | undefined {
    const part = end.part ?? end.drawn?.part;
    const key = `${end.node}.${part ?? ""}`;
    let out = this.#grids.get(key);
    if (out === undefined) {
      out = this.#measureDepths(end) ?? null;
      this.#grids.set(key, out);
    }
    return out ?? undefined;
  }

  #measureDepths(end: End): Depths | undefined {
    const layers = this.#layersOf(end);
    const b = end.box;
    const fills = layers?.own.filter((q) => q.mark.filled && q.mark.area) ?? [];
    if (layers === undefined || b === undefined || fills.length === 0) {
      return undefined;
    }
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    if (!(w > 0 && h > 0)) {
      return undefined;
    }
    const thin = Math.min(...fills.map((q) => widthOf(q.mark)));
    const step = Math.max(thin / SEEN_ACROSS, Math.max(w, h) / SEEN_GRID);
    const nx = Math.max(1, Math.ceil(w / step));
    const ny = Math.max(1, Math.ceil(h / step));
    const sx = w / nx;
    const sy = h / ny;
    this.work.routes += Math.ceil((nx * ny) / CELLS_PER_ROUTE);
    const depth = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c: Vec = [b.x0 + (i + 0.5) * sx, b.y0 + (j + 0.5) * sy];
        depth[j * nx + i] = this.#at(layers, c) === "shows" ? Infinity : 0;
      }
    }
    const d = Math.hypot(sx, sy);
    const at = (i: number, j: number): number =>
      i < 0 || j < 0 || i >= nx || j >= ny ? 0 : depth[j * nx + i]!;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        depth[k] = Math.min(
          depth[k]!,
          at(i - 1, j) + sx,
          at(i, j - 1) + sy,
          at(i - 1, j - 1) + d,
          at(i + 1, j - 1) + d,
        );
      }
    }
    let deepest = 0;
    for (let j = ny - 1; j >= 0; j--) {
      for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i;
        depth[k] = Math.min(
          depth[k]!,
          at(i + 1, j) + sx,
          at(i, j + 1) + sy,
          at(i + 1, j + 1) + d,
          at(i - 1, j + 1) + d,
        );
        deepest = Math.max(deepest, depth[k]);
      }
    }
    return { depth, nx, ny, deepest };
  }

  #nearest(end: End, p: Vec): Vec | undefined {
    const b = end.box;
    const layers = this.#layersOf(end);
    if (b === undefined || layers === undefined) {
      return undefined;
    }
    const least = rankOf(this.#stands(layers, end, p));
    if (least === BEST_RANK) {
      return undefined;
    }
    // The nearest place the part shows, or a better one a nudge from it.
    const dot = capDot(this.#dot, this.#width, end);
    const nudge = NUDGE * dot;
    const places = this.#placesIn(layers, end)
      .map((place) => ({
        place,
        away: Math.hypot(place.from[0] - p[0], place.from[1] - p[1]),
      }))
      .sort((m, n) => m.away - n.away);
    let best: Vec | undefined;
    let rank = least;
    // Where only a hair's breadth shows, the part is near: twice as far.
    let reach = least === 0 ? Infinity : least < THERE ? 2 * nudge : nudge;
    // Beside the dot first, a radius at a time: the places are far apart
    // on a large part.
    for (let k = 1; least > 0 && rank < BEST_RANK && k <= NUDGE; k++) {
      for (const [dx, dy] of ROUND) {
        const at: Vec = [p[0] + k * dot * dx, p[1] + k * dot * dy];
        const here = rankOf(this.#stands(layers, end, at));
        if (here > rank) {
          best = at;
          rank = here;
          reach = rank < THERE ? reach : k * dot;
        }
      }
    }
    for (const { place, away } of places) {
      if (away > reach || rank === BEST_RANK) {
        break;
      }
      // Looked at once, whichever way its leaders come from.
      place.stands ??= this.#look(layers, end, place);
      if (place.stands.rank > rank) {
        best = place.stands.at;
        rank = place.stands.rank;
        reach = rank < THERE ? reach : Math.min(reach, away + nudge);
      }
    }
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    return best === undefined
      ? undefined
      : [w > 0 ? (best[0] - b.x0) / w : 0, h > 0 ? (best[1] - b.y0) / h : 0];
  }

  /** Where each labeled part's leaders may end, by part; see `#placesIn`. */
  readonly #places = new Map<string, readonly EndPlace[]>();

  /** The places on a part a leader may be moved to: well within it, the middles of its pieces, and in from its edge. */
  #placesIn(layers: Layers, end: End): readonly EndPlace[] {
    const key = `${end.node}.${end.part ?? end.drawn?.part ?? ""}`;
    let out = this.#places.get(key);
    if (out === undefined) {
      const b = end.box!;
      const found: EndPlace[] = [];
      const grid = this.#depths(end);
      if (grid !== undefined) {
        const { depth, nx, ny, deepest } = grid;
        const r = capDot(this.#dot, this.#width, end);
        const well = Math.min(deepest / 2, r === 0 ? Infinity : WELL_IN * r);
        for (let k = 0; k < depth.length; k++) {
          if (depth[k]! > 0 && depth[k]! >= well) {
            const i = k % nx;
            const at: Vec = [(i + 0.5) / nx, ((k - i) / nx + 0.5) / ny];
            found.push({ from: shareIn(b, at), edge: false });
          }
        }
      }
      for (const piece of piecesOf(end)) {
        found.push({ from: piece.at, edge: false });
      }
      for (const from of this.seenOf(end)) {
        found.push({ from, edge: true });
      }
      out = found;
      this.#places.set(key, out);
    }
    return out;
  }

  /** How a leader's dot stands at a place, moved in from the part's edge where it is on it. */
  #look(
    layers: Layers,
    end: End,
    place: EndPlace,
  ): { readonly at: Vec; readonly rank: number } {
    const at = place.edge ? this.#inFrom(layers, place.from) : place.from;
    return { at, rank: rankOf(this.#stands(layers, end, at)) };
  }

  /**
   * The middle of what shows of a part, in from a point of its edge: of
   * the ways in, the one whose middle lies deepest, so in a band, a
   * membrane or a layer of a wall, halfway across it. The point itself
   * on a line.
   */
  #inFrom(layers: Layers, p: Vec): Vec {
    const step = this.#width / IN_STEPS;
    let asked = 0;
    // How many steps from a point the part goes on showing, one way.
    const run = (from: Vec, [dx, dy]: Vec, most: number): number => {
      let n = 0;
      while (n < most) {
        const k = (n + 1) * step;
        asked++;
        if (
          this.#at(layers, [from[0] + k * dx, from[1] + k * dy]) !== "shows"
        ) {
          break;
        }
        n++;
      }
      return n;
    };
    let best = { at: p, deep: 0 };
    for (const way of ROUND) {
      const n = run(p, way, 2 * IN_STEPS);
      // The middle lies no deeper than half the way across.
      const half = Math.floor((n + 1) / 2);
      if (half <= best.deep) {
        continue;
      }
      const at: Vec = [
        p[0] + ((n + 1) / 2) * step * way[0],
        p[1] + ((n + 1) / 2) * step * way[1],
      ];
      let deep = half;
      for (const w of ROUND) {
        deep = Math.min(deep, 1 + run(at, w, deep - 1));
        if (deep <= best.deep) {
          break;
        }
      }
      if (deep > best.deep && this.#at(layers, at) === "shows") {
        best = { at, deep };
      }
    }
    this.work.routes += Math.ceil(asked / CELLS_PER_ROUTE);
    return best.at;
  }

  /** The work the layout of this drawing has done. */
  readonly work = new Work();

  /**
   * Whether the search sees what is drawn over a labeled part
   * (`#layersOf`): off, it reads the drawing as layouts did before
   * #242, a leader's end wherever it leaves its part, so that the layout
   * found then is one the search starts from (`spreadOut`).
   */
  seeing = true;

  constructor(
    ctx: RenderContext,
    width: number,
    open: readonly string[],
    still = false,
    size = 0.3,
    dot = 0,
  ) {
    this.#ctx = ctx;
    this.room = roomIn(ctx);
    this.#size = size;
    this.#dot = dot;
    this.#width = width;
    this.#open = open;
    this.#still = still;
  }

  /** Whether a mark is left out: too faint to see, or moved by a clock when still. */
  #leftOut(mark: InkMark): boolean {
    return mark.faint === true || (this.#still && mark.moving === true);
  }

  /** What a node draws, less what is left out. */
  #marksOf(node: string): readonly InkMark[] {
    return (this.#ctx.inkOf(node)?.marks ?? []).filter(
      (m) => !this.#leftOut(m),
    );
  }

  #words: readonly Words[] | undefined;

  /**
   * The words the nodes around draw, as the check reads them (lint.ts,
   * `textRuns`): each text element's letters, and its rows, each held to
   * its `wordBox`, a row ending where a letter stands on another line.
   */
  get words(): readonly Words[] {
    const words = this.#nodeWords();
    return this.#keptWords.length === 0
      ? words
      : [...words, ...this.#keptWords];
  }

  #nodeWords(): readonly Words[] {
    if (this.#words === undefined) {
      const byText = new Map<string, { node: string; letters: InkMark[] }>();
      for (const { node, mark } of this.pieces) {
        if (!mark.text) {
          continue;
        }
        const key = `${node}/${mark.key.slice(0, mark.key.lastIndexOf("/"))}`;
        const run = byText.get(key);
        if (run === undefined) {
          byText.set(key, { node, letters: [mark] });
        } else {
          run.letters.push(mark);
        }
      }
      this.#words = [...byText.values()].map(({ node, letters }) => {
        const rows: Box[] = [];
        let row = EMPTY_BOX;
        let line: Box | undefined;
        for (const m of letters) {
          const middle = (m.box.y0 + m.box.y1) / 2;
          const moved =
            m.line !== undefined && line !== undefined
              ? m.line.y0 !== line.y0 || m.line.y1 !== line.y1
              : middle < row.y0 || middle > row.y1;
          if (!isEmpty(row) && moved) {
            rows.push(row);
            row = EMPTY_BOX;
          }
          row = union(row, m.box);
          line = m.line;
        }
        rows.push(row);
        return {
          node,
          rows: rows.map(wordBox),
          letters: letters.map((m) => m.box),
          box: rows.reduce(union, EMPTY_BOX),
        };
      });
    }
    return this.#words;
  }

  get pieces(): readonly Piece[] {
    // Indexed as drawn, before what is left out, so that what lies
    // beneath a cutaway's window is told as before.
    this.#pieces ??= this.#ctx
      .neighbors()
      .flatMap((node) =>
        (this.#ctx.inkOf(node)?.marks ?? []).flatMap((mark, index) =>
          this.#leftOut(mark)
            ? []
            : [{ node, mark, index, part: partOf(node, mark.key) }],
        ),
      );
    return this.#pieces;
  }

  /**
   * What lies beneath a box, at points across it, in a dark theme and in
   * a light one: every fill drawn there over the background, in the
   * order drawn, those in their true colors the same in both.
   */
  groundsOf(b: Box): { readonly dark: RGBA; readonly light: RGBA }[] {
    const under = this.pieces.filter(
      (q) =>
        q.mark.paint !== undefined && !q.mark.text && intersects(q.mark.box, b),
    );
    const out: { dark: RGBA; light: RGBA }[] = [];
    for (let i = 0; i < GROUND_ACROSS; i++) {
      for (let j = 0; j < GROUND_DOWN; j++) {
        const x = b.x0 + ((b.x1 - b.x0) * (i + 0.5)) / GROUND_ACROSS;
        const y = b.y0 + ((b.y1 - b.y0) * (j + 0.5)) / GROUND_DOWN;
        let dark = parseColor(BACKGROUND);
        let light = parseColor(LIGHT_BACKGROUND);
        for (const { mark } of under) {
          if (!inside(mark, x, y)) {
            continue;
          }
          const { color, trueColor } = mark.paint!;
          dark = over(dark, color);
          light = over(light, trueColor ? color : onLight(color));
        }
        out.push({ dark, light });
      }
    }
    return out;
  }

  /**
   * The nodes a label off this figure must keep off: every other node
   * whose drawing lies clear of the figure, such as a slider beside it
   * or a title above it. One that reaches into the figure is part of
   * it, or holds it, and the labels stand outside it already.
   */
  obstacles(figure: Box): readonly Obstacle[] {
    if (this.kept.length === 0) {
      return this.#nodesAround(figure);
    }
    const key = `${figure.x0} ${figure.y0} ${figure.x1} ${figure.y1}`;
    let out = this.#keptObstacles.get(key);
    if (out === undefined) {
      out = [...this.#nodesAround(figure), ...this.kept];
      this.#keptObstacles.set(key, out);
    }
    return out;
  }

  /** The nodes around, as `obstacles` gives them. */
  #nodesAround(figure: Box): readonly Obstacle[] {
    const key = `${figure.x0} ${figure.y0} ${figure.x1} ${figure.y1}`;
    let out = this.#obstacles.get(key);
    if (out === undefined) {
      out = [];
      for (const node of this.#ctx.neighbors()) {
        const marks = this.#marksOf(node);
        if (marks.length === 0) {
          continue;
        }
        const labels = labelsOf(marks);
        const whole = marks.reduce<Box>((b, m) => union(b, m.box), EMPTY_BOX);
        if (labels.length > 0) {
          for (const { box, words } of labels) {
            if (intersects(box, figure)) {
              continue;
            }
            // Another labeler's words are kept further off up and down,
            // as far as the check holds texts of two nodes apart, so a
            // label stacked against them does not read as one with them.
            const kept = words
              ? {
                  ...box,
                  y0: box.y0 - STACKED * this.#size,
                  y1: box.y1 + STACKED * this.#size,
                }
              : box;
            out.push({ box: kept, point: middle(box), node, words });
          }
        } else if (!intersects(whole, figure)) {
          out.push({ box: whole, point: middle(whole), node });
        }
      }
      this.#obstacles.set(key, out);
    }
    return out;
  }

  /**
   * The parts of the drawing a leader of this width misleads at: those
   * it runs through, filled shapes and heavy strokes, letters too, and
   * those it runs along the edge of. Not its own part, nor, for running
   * through, a shape that holds where it starts, as a cell holds the
   * nucleus a leader leaves, nor specks, nor hairlines it crosses. Nor,
   * for a label on what a magnifier shows, the rest of what it shows:
   * the lens's background, which its leader must cross to get out.
   */
  blockers(points: readonly Vec[], end: End): Blockers {
    const key = `${this.seeing} ${end.node}.${end.part ?? end.drawn?.part ?? end.under ?? ""} ${end.edge === true} ${points.join(" ")}`;
    let out = this.#blocked.get(key);
    if (out === undefined) {
      this.work.routes++;
      out = this.#blockersOf(points, end);
      this.#blocked.set(key, out);
    }
    return out;
  }

  /** Each labeled part's chain of keys, by its end; see `#chainOf`. */
  readonly #chains = new WeakMap<End, readonly string[]>();

  /**
   * The keys a labeled part is drawn under, down to its own (`chainTo`),
   * read from the first piece drawn of it, as the check reads them: an
   * element keyed by its path, or drawn at an anchor (`End.under`).
   */
  #chainOf(end: End): readonly string[] {
    let out = this.#chains.get(end);
    if (out === undefined) {
      const path = end.part ?? end.drawn?.part ?? end.under;
      out = [];
      for (const { node, mark } of path === undefined ? [] : this.pieces) {
        const keys = keysBelow(mark.key, mark.text);
        if (node === end.node && keysEnd(keys, path!) >= 0) {
          out = chainTo(keys, path!);
          break;
        }
      }
      this.#chains.set(end, out);
    }
    return out;
  }

  /** The cutaways drawn, by node and key, "t/inside". */
  #cutaways: Set<string> | undefined;

  /** A mark's part as the check's message names it (`pieceName`). */
  #nameOf(node: string, mark: InkMark, end: End): string {
    this.#cutaways ??= new Set(
      this.pieces
        .filter((p) => p.mark.opening === true)
        .map((p) => `${p.node}/${keysBelow(p.mark.key, p.mark.text)[0] ?? ""}`),
    );
    return pieceName(
      node,
      keysBelow(mark.key, mark.text),
      end.node === node ? this.#chainOf(end) : [],
      this.#cutaways,
    );
  }

  /** The marks whose areas go round each point leaders start from. */
  readonly #arounds = new Map<string, ReadonlySet<InkMark>>();

  /**
   * The marks whose areas go round a point (`encloses`), found once for
   * each point leaders start from: a label tried in many layouts leaves
   * its part from the same few points again and again.
   */
  #around(at: Vec): ReadonlySet<InkMark> {
    const key = `${at[0]} ${at[1]}`;
    let out = this.#arounds.get(key);
    if (out === undefined) {
      out = new Set(
        this.pieces.flatMap(({ mark }) => (holdsStart(mark, at) ? [mark] : [])),
      );
      this.#arounds.set(key, out);
    }
    return out;
  }

  #blockersOf(points: readonly Vec[], end: End): Blockers {
    const out = new Map<string, Blocker[]>();
    const [start] = points;
    let box = EMPTY_BOX;
    for (const [x, y] of points) {
      box = union(box, { x0: x, y0: y, x1: x, y1: y });
    }
    const near = {
      x0: box.x0 - SKIM - HEAVY,
      y0: box.y0 - SKIM - HEAVY,
      x1: box.x1 + SKIM + HEAVY,
      y1: box.y1 + SKIM + HEAVY,
    };
    // A leader from inside a cutaway leaves through the drawing the
    // window is cut into, by design: what its node draws beneath it.
    const cutInto = new Map<string, number>();
    for (const { node, mark, index } of this.pieces) {
      if (
        mark.opening === true &&
        mark.area &&
        !cutInto.has(node) &&
        inside(mark, start![0], start![1])
      ) {
        cutInto.set(node, index);
      }
    }
    // A leader may cross the outline of a shape that holds its part,
    // and so a thin line lining that outline, a membrane inside a shell
    // or a crack along it, as the check lets it (lint.ts, lintLeaders).
    // Where it leaves that shape, the body its part is drawn on, it
    // crosses the rest of the body's own part too, its tones and its
    // markings, but leaves by the short way (longWayOut): a leader run
    // the length of the body reads as pointing along it.
    const last = points.at(-1)!;
    // A leader that leaves its part where another part is drawn over it
    // ends on that part, and names it: that part is no ground the leader
    // is drawn on, as a body beneath its part is, but what it points at.
    // A part nothing of which shows is warned of as unseen instead.
    const onto = this.over(end, start!);
    const on =
      onto === undefined || this.wholly(end)
        ? undefined
        : this.#nameOf(onto.node, onto.mark, end);
    const lies = (node: string, mark: InkMark) =>
      on !== undefined &&
      node === onto!.node &&
      this.#nameOf(node, mark, end) === on;
    if (on !== undefined) {
      out.set(onto!.part, [{ how: "on", name: on }]);
    }
    const around = this.#around(start!);
    const leaves = (h: InkMark) =>
      around.has(h) && !h.text && !encloses(h, last[0], last[1]);
    const bodies = new Set(
      this.pieces.flatMap(({ node, mark: h }) => {
        if (owns(end, node, h.key) || !leaves(h) || lies(node, h)) {
          return [];
        }
        const name = this.#nameOf(node, h, end);
        // An unkeyed node's marks share its name, and are no one body.
        return name === node ? [] : [name];
      }),
    );
    let holders: InkMark[] | undefined;
    const lines = (mark: InkMark): boolean => {
      if (mark.area) {
        return false;
      }
      holders ??= [...around].filter((h) => !h.text);
      return holders.some((h) => liningOf(mark, h));
    };
    for (const { node, mark, part, index } of this.pieces) {
      if (
        owns(end, node, mark.key) ||
        lies(node, mark) ||
        (mark.enlarged === true && node === end.node) ||
        mark.opening === true ||
        index < (cutInto.get(node) ?? -1) ||
        isOpen(this.#open, node, mark.key) ||
        isSpeck(mark) ||
        !intersects(grownBy(mark.box, mark.width), near) ||
        lines(mark)
      ) {
        continue;
      }
      // A part found already is looked at again only for a piece of it
      // a message names apart.
      const name = this.#nameOf(node, mark, end);
      // One it runs along may yet have a piece it runs through.
      const found = out.get(part);
      const known = found?.findIndex((b) => b.name === name) ?? -1;
      if (known >= 0 && found![known]!.how !== "along") {
        continue;
      }
      const add = (how: Blocker["how"]) => {
        if (found === undefined) {
          out.set(part, [{ how, name }]);
        } else if (known >= 0) {
          found[known] = { how, name };
        } else {
          found.push({ how, name });
        }
      };
      const holds = around.has(mark);
      if (holds && isSolid(mark) && leaves(mark) && longWayOut(mark, points)) {
        add("through");
        continue;
      }
      if (isSolid(mark) && !holds && !bodies.has(name)) {
        let through = false;
        for (let i = 1; i < points.length && !through; i++) {
          through = crossings([mark], points[i - 1]!, points[i]!).length > 0;
        }
        if (through) {
          add("through");
          continue;
        }
      }
      if (
        known < 0 &&
        !mark.text &&
        runAlong(points, this.#width, mark) >= SKIM_RUN
      ) {
        add("along");
      }
    }
    return out;
  }
}

/**
 * What labels must keep off of a node that labels another drawing,
 * as Notes do, or a Scale's moved names: each keyed element that draws
 * a leader is a label, whose words and leader are kept off apart, as
 * is each other keyed element of the node. Its box reaches across what it
 * labels and out to every label, so labels kept off the whole of it
 * were pushed far from their parts, across other nodes. None for a
 * node with no leaders, which is kept off whole.
 */
function labelsOf(
  marks: readonly InkMark[],
): { readonly box: Box; readonly words: boolean }[] {
  const led = new Set(
    marks
      .filter((m) => m.key.split("/").at(-1) === "leader")
      .map((m) => m.key.split("/")[0]!),
  );
  if (led.size === 0) {
    return [];
  }
  // Each label's words and its leader, apart, and each other keyed
  // element whole: a Scale's stages, its marker and its reading.
  const pieces = new Map<string, Box>();
  for (const m of marks) {
    const [first, second] = m.key.split("/") as [string, string?];
    // A leader's dot sits on the part it points at, in the figure.
    if (led.has(first) && isSpeck(m)) {
      continue;
    }
    const k = !led.has(first)
      ? first
      : m.text
        ? `${first}/words`
        : second === "leader"
          ? `${first}/leader`
          : `${first}/rest`;
    pieces.set(k, union(pieces.get(k) ?? EMPTY_BOX, m.box));
  }
  return [...pieces].map(([k, box]) => ({ box, words: k.endsWith("/words") }));
}

/**
 * Whether a mark is the labeled part's own: a mark of its keyed element,
 * or of the element an anchor's name keys, or for an anchor that keys
 * none, of the element drawn at it (`End.under`); any mark of a node
 * labeled whole or at a declared part with nothing drawn of its own.
 */
function owns(end: End, node: string, key: string): boolean {
  if (node !== end.node) {
    return false;
  }
  const part = end.part ?? end.drawn?.part;
  const ink = end.ink ?? end.drawn?.ink;
  if (part !== undefined && ink !== undefined) {
    return hasKey(key, part);
  }
  return end.under === undefined || hasKey(key, end.under);
}

/**
 * Whether a mark's keys, "er/upper/path0", include a part's: its one
 * key, or its path of keys through nested groups or a version,
 * "ext.cDist", each inside the one before (parts.ts, elementEnd).
 */
function hasKey(key: string, part: string): boolean {
  if (!part.includes(".")) {
    const at = key.indexOf(part);
    if (at < 0) {
      return false;
    }
    return key.length === part.length || key.split("/").includes(part);
  }
  const keys = key.split("/");
  if (keys.includes(part)) {
    return true;
  }
  let at = -1;
  for (const k of part.split(".")) {
    at = keys.indexOf(k, at + 1);
    if (at < 0) {
      return false;
    }
  }
  return true;
}

/** A mark's part, for counting what a leader meets: "er.upper", or "er". */
function partOf(node: string, key: string): string {
  const name = key.split("/").find((k) => !AUTO_KEY.test(k));
  return name === undefined ? node : `${node}.${name}`;
}

/** Keys flatten makes up for elements that have none. */
const AUTO_KEY = /^(path|text|math|group|use)\d+$/;

/**
 * Where a ray from a box's middle toward a point leaves the ellipse
 * inscribed in the box, scaled by `k` toward the middle: a point on the
 * drawing itself for round shapes, and inside it for square ones. When
 * the point lies inside the ellipse, or the box has no size, the leader
 * runs from the middle.
 */
function onEllipse(b: Box, toward: Vec, k: number): Vec {
  const [cx, cy] = middle(b);
  const rx = (b.x1 - b.x0) / 2;
  const ry = (b.y1 - b.y0) / 2;
  const dx = toward[0] - cx;
  const dy = toward[1] - cy;
  if (rx < 1e-6 || ry < 1e-6) {
    return [cx, cy];
  }
  const t = 1 / Math.hypot(dx / rx, dy / ry);
  if (!Number.isFinite(t) || t >= 1) {
    return [cx, cy];
  }
  return [cx + dx * t * k, cy + dy * t * k];
}
