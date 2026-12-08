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
 * stroke, nor across another label's leader, when a side the label may
 * take or another point on its part avoids that.
 */

import type { Ink, InkMark, RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { CAPTION_ROOM, EDGE_ROOM, isOpen } from "./lint.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, FRAME, intersects, isEmpty, union } from "./geometry.ts";
import {
  HEAVY,
  SKIM,
  SKIM_RUN,
  crossings,
  edgeHit,
  encloses,
  inside,
  isSolid,
  isSpeck,
  outlineMarks,
  runAlong,
} from "./outline.ts";
import type { Frame } from "./mark.ts";
import { markBox } from "./mark.ts";
import * as P from "./path.ts";
import { markLines } from "./region.ts";
import { splitPart } from "./scene.ts";

type Side = "left" | "right" | "above" | "below";

/** The side of its figure a label stands on. */
export type LabelSide = Side;

const labelSchema = z.object({
  /** What the label names: "node.part", "node.anchor" or a node. */
  to: z.string(),
  text: z.string(),
  /** The label's key, for focus and pulse; defaults to the part's name. */
  key: z.string().optional(),
  side: z.enum(["auto", "left", "right", "above", "below"]).default("auto"),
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
});

type Label = z.infer<typeof labelSchema>;

/**
 * What of a label as written gives its key, for the words that bring
 * labels in: its other fields may still be expressions, as "show" is.
 */
const keyedSchema = z.object({ to: z.string(), key: z.string().optional() });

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

/** A label's key: its own, or the name of the part it labels. */
function labelKey(label: Pick<Label, "to" | "key">): string {
  const { node, part } = splitPart(label.to);
  if (label.key !== undefined) {
    return label.key;
  }
  if (part === undefined) {
    return node;
  }
  // A name that picks, "r*", keys its label by its run's name, "r".
  const run = part.replaceAll("*", "");
  return run === "" ? part : run;
}

/** Room kept between two labels, one above the other. */
const PAD = 0.08;

/**
 * Room kept between two labels side by side on one line, as a share of
 * their size: an em, four word spaces, so two labels never read as one
 * phrase ("…faces in Outer wall: …"), as they did a word space apart.
 */
const APART = 1;

/** The leader's last stretch, level with its label, so it reads as joined. */
const TAIL = 0.2;

/** A leader's dot's radius per unit of label size: 0.04 at the default. */
const DOT = 0.04 / 0.3;

/** Space between a label and its leader's end. */
const CLEAR = 0.08;

export const Callouts = component({
  describe:
    'Labels for parts of a drawing, as in an anatomy figure: each label sits outside the drawing, beside the part it names, with a leader line to it, and labels never overlap. open: nodes or parts the leaders may cross, such as a cutaway they point into ("owl.inside"). labels: [{"to": "nucleus.nucleolus", "text": "nucleolus"}], where "to" names a part, anchor or keyed element of a node, or a whole node; a "*" in it stands for a number and picks, of r0, r1, … ("helix.r*"), the one that shows most when the label does: the largest as drawn, and of those nearly as large the nearest, so a label on a turning drawing points at the part broadside and in front. around: the node or nodes whose drawing the labels stay outside (default: each label\'s own node); name the whole figure when the part\'s node sits inside a larger drawing. side: "left", "right", "above" or "below" to choose, otherwise the side the part is nearest. Each label is keyed by its part\'s name (or its "key"), so "focus": "labels.nucleolus" lights one. A label given "show": {"$": "s >= 3.3"} appears only while that holds (or fades by a number from 0 to 1), and the labels showing are laid out together, so labels come and go with a slider without overlapping. approach: the angle in degrees a leader meets its part at, from the way the part runs (90 square on, 45 slanting); the label slides along its side so its leader runs straight in at that angle, and a leader that would run along a line it points at, a rung or a wire, comes in at 45 on its own. Labels keep off other nodes near the figure, and each leader leaves its part where it runs clear of the rest of the drawing and of other leaders, choosing the side too when side is "auto". An "auto" side is chosen from what holds still and kept while clocks run, so a label never flaps from side to side as something a clock moves passes it; a slider or an animate may still move it to another side. Takes no place: it draws where its parts are.',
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
     * into a cutaway cross what lies round the part they point at.
     */
    open: z.array(z.string()).default([]),
  }),
  nodeProps: ["labels.*.to", "around"],
  neighbors: true,
  steady: true,
  arrivals: (props) => {
    const labels = (props as { labels?: unknown } | undefined)?.labels;
    if (!Array.isArray(labels)) {
      return undefined;
    }
    const keys: string[] = [];
    for (const l of labels as unknown[]) {
      const parsed = keyedSchema.safeParse(l);
      if (!parsed.success) {
        return undefined;
      }
      keys.push(labelKey(parsed.data));
    }
    return keys;
  },
  render: (p, ctx) => {
    const around = aroundBox(p.around, ctx);
    const drawing = new Drawing(ctx, p.width, p.open);
    // An "auto" side is chosen from what holds still and kept while
    // the clocks run, so a label never flaps from side to side as
    // something a clock carries passes it (RenderContext.steady).
    let still: Drawing | undefined;
    const keys = new Set<string>();
    const placed: Placed[] = [];
    // A hidden label keeps its key, drawn clear, so focus and pulse can
    // name it and it fades in where it will stand rather than appear
    // from nowhere; it takes no room from the labels that show.
    const hidden: Placed[] = [];
    p.labels.forEach((label, i) => {
      const { node, part } = splitPart(label.to);
      const info = ctx.nodeInfo(node);
      if (info === undefined) {
        return;
      }
      const key = labelKey(label);
      if (keys.has(key)) {
        throw new RenderError(
          `two labels are keyed "${key}"; give one of them a "key" of its own, such as "${key}2"`,
          `labels[${i}]`,
        );
      }
      keys.add(key);
      const end = targetOf(info, node, part, ctx);
      if (end === undefined) {
        // The evaluator has already reported the name as missing.
        return;
      }
      const figure = around ?? ctx.inkOf(node)?.box ?? info.box;
      const measured = ctx.measure(textElement(label, p, [0, 0], "left"));
      const w = measured.x1 - measured.x0;
      const h = measured.y1 - measured.y0;
      const side =
        label.side === "auto"
          ? ctx.steady(`side/${key}`, () => {
              still ??= new Drawing(ctx, p.width, p.open, true);
              return chooseSide(end, figure, w, h, p.gap, still);
            })
          : label.side;
      const level = start(side, end.point, figure, w, h, p.gap);
      const slant = slanted(end, side, level, figure, label.approach);
      const want =
        slant === undefined ? level : slide(level, side, slant.along);
      (shown(label) > 0 ? placed : hidden).push({
        label,
        key,
        end,
        side,
        group: `${side} ${figure.x0} ${figure.y0} ${figure.x1} ${figure.y1}`,
        figure,
        want,
        box: want,
        leader: [],
        ...(slant === undefined ? {} : { slant }),
      });
    });
    const groups = new Map<string, Placed[]>();
    for (const l of placed) {
      groups.set(l.group, [...(groups.get(l.group) ?? []), l]);
    }
    const apart = APART * p.size;
    for (const group of groups.values()) {
      spread(group, apart);
    }
    // Labels around different figures may still meet; each gives way
    // to the ones listed before it, and every label to the nodes near
    // the figure that are not part of it.
    placed.forEach((l, i) => {
      l.box = giveWay(
        l,
        [
          ...drawing.obstacles(l.figure),
          ...placed
            .slice(0, i)
            .map((e) => ({ box: e.box, point: e.end.point })),
        ],
        apart,
      );
    });
    // Each leader leaves its part where it runs clear of the rest of
    // the drawing and of the leaders drawn before it.
    const leaders: Vec[][] = [];
    for (const l of placed) {
      l.leader = clearLeader(l, drawing, leaders);
      leaders.push(l.leader);
    }
    for (const l of hidden) {
      l.leader =
        l.slant === undefined
          ? defaultLeader(l.end, l.side, l.box)
          : slantLeader(l, l.slant);
    }
    // In the order written, so a label keeps its place among its
    // siblings as others come and go.
    const order = new Map(p.labels.map((l, i) => [l, i]));
    return [...placed, ...hidden]
      .sort((a, b) => order.get(a.label)! - order.get(b.label)!)
      .map((l): Element => {
        const opacity = shown(l.label);
        return {
          kind: "group",
          key: l.key,
          ...(opacity < 1 ? { opacity } : {}),
          children: draw(l.label, p, l.side, l.box, l.leader),
        };
      });
  },
});

/**
 * The side each Callouts label stands on in a drawn frame, by its node
 * and key, "labels.filter": where its words lie from the end of its
 * leader, which meets the label on that side. A label that draws no
 * leader, or no words, is left out.
 */
export function labelSides(
  frame: Pick<Frame, "marks" | "nodes">,
): Map<string, Side> {
  const leaders = new Map<string, Vec>();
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
      const line = markLines(m)[0];
      if (line !== undefined && line.length >= 2) {
        leaders.set(name, [line.at(-2)!, line.at(-1)!]);
      }
    } else if (first !== "dot") {
      words.set(name, union(words.get(name) ?? EMPTY_BOX, markBox(m)));
    }
  }
  const out = new Map<string, Side>();
  for (const [name, touch] of leaders) {
    const b = words.get(name);
    if (b === undefined || isEmpty(b)) {
      continue;
    }
    const [mx, my] = middle(b);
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
    const drawn = ctx.inkOf(id)?.box ?? ctx.nodeInfo(id)?.box;
    if (drawn !== undefined) {
      box = union(box, drawn);
    }
  }
  return isEmpty(box) ? undefined : box;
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
  const named = part === undefined ? info.box : info.parts[part];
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
  return point === undefined ? undefined : { point, node };
}

function middle(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** What a frame leaves for labels: inside its edges, above the captions. */
const ROOM: Box = {
  x0: FRAME.x0 + EDGE_ROOM,
  y0: FRAME.y0 + CAPTION_ROOM,
  x1: FRAME.x1 - EDGE_ROOM,
  y1: FRAME.y1 - EDGE_ROOM,
};

/**
 * The side of the figure a label goes on: the side its part lies
 * toward, preferring left and right, where text stacks compactly, and
 * the other sides in turn when that one runs out of the frame or into
 * a node beside the figure. Of the sides that fit, the first from which
 * the leader runs clear of the rest of the drawing.
 */
function chooseSide(
  end: End,
  figure: Box,
  w: number,
  h: number,
  gap: number,
  drawing: Drawing,
): Side {
  const target = end.point;
  const [cx, cy] = middle(figure);
  const u = (target[0] - cx) / Math.max(1e-6, (figure.x1 - figure.x0) / 2);
  const v = (target[1] - cy) / Math.max(1e-6, (figure.y1 - figure.y0) / 2);
  const across: Side = u >= 0 ? "right" : "left";
  const upright: Side = v >= 0 ? "above" : "below";
  const order: Side[] =
    Math.abs(v) > 1.5 * Math.abs(u) && Math.abs(v) > 0.5
      ? [upright, across, opposite(across), opposite(upright)]
      : [across, upright, opposite(across), opposite(upright)];
  const obstacles = drawing.obstacles(figure);
  const fitting = order.filter((s) => {
    const b = start(s, target, figure, w, h, gap);
    return fits(b, s) && !obstacles.some((o) => overlaps(b, o.box, PAD));
  });
  return (
    fitting.find(
      (s) =>
        drawing.blockers(
          defaultLeader(end, s, start(s, target, figure, w, h, gap)),
          end,
        ).size === 0,
    ) ??
    fitting[0] ??
    order[0]!
  );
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

/** Whether a label fits in the frame across its side's axis. */
function fits(b: Box, side: Side): boolean {
  return side === "left" || side === "right"
    ? b.x0 >= ROOM.x0 && b.x1 <= ROOM.x1
    : b.y0 >= ROOM.y0 && b.y1 <= ROOM.y1;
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
function spread(group: Placed[], apart: number): void {
  const vertical = group[0]!.side === "left" || group[0]!.side === "right";
  const order = [...group].sort(
    (a, b) =>
      (vertical
        ? b.end.point[1] - a.end.point[1]
        : a.end.point[0] - b.end.point[0]) ||
      group.indexOf(a) - group.indexOf(b),
  );
  stack(order, vertical, apart);
  for (let tries = 0; tries < order.length * order.length; tries++) {
    const pair = crossing(order);
    if (pair === undefined) {
      return;
    }
    const [i, j] = pair;
    [order[i], order[j]] = [order[j]!, order[i]!];
    stack(order, vertical, apart);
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
  const [roomLo, roomHi] = vertical ? [-ROOM.y1, -ROOM.y0] : [ROOM.x0, ROOM.x1];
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
  };
}

/** A label's text, and its leader from the part with a short level tail. */
function draw(
  label: Label,
  p: {
    size: number;
    color: string;
    line: string;
    width: number;
    dot: boolean;
    maxWidth?: number | undefined;
    halo?: boolean | string | undefined;
  },
  side: Side,
  b: Box,
  points: readonly Vec[],
): Element[] {
  const [mx, my] = middle(b);
  const text =
    side === "right"
      ? textElement(label, p, [b.x0, my], "left")
      : side === "left"
        ? textElement(label, p, [b.x1, my], "right")
        : textElement(label, p, [mx, my], "center");
  const from = points[0]!;
  const color = label.color ?? p.line;
  const leader: PathElement = {
    kind: "path",
    key: "leader",
    d: P.polyline(points),
    stroke: color,
    fill: null,
    width: p.width,
  };
  const out: Element[] = [leader];
  if (p.dot) {
    // The dot grows with the label, as a figure's larger labels have
    // larger dots, and stays wider than its leader however small.
    out.push({
      kind: "path",
      key: "dot",
      d: P.circle(from[0], from[1], Math.max(p.width * 1.6, p.size * DOT)),
      fill: color,
      stroke: null,
    });
  }
  out.push(text);
  return out;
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
  return [Math.cos(a), Math.sin(a)];
});

/**
 * A label's leader, once its place is known: the one it takes when
 * nothing is in its way, unless that runs through another part of the
 * drawing or across a leader drawn before it, and leaving its part at
 * another point on the side facing the label runs into less. Points
 * nearer the first are tried first, so a nudge is as small as can be.
 * An anchor is one point and cannot move.
 */
function clearLeader(
  l: Placed,
  drawing: Drawing,
  leaders: readonly Vec[][],
): Vec[] {
  const first = defaultLeader(l.end, l.side, l.box);
  const cost = (points: readonly Vec[]) =>
    drawing.blockers(points, l.end).size + crossed(points, leaders);
  if (l.slant !== undefined) {
    // Its angle is chosen, so its way out is too.
    return slantLeader(l, l.slant);
  }
  let best = { points: first, cost: cost(first) };
  if (best.cost === 0 || l.end.box === undefined) {
    return best.points;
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
    const points = [startOn(l.end, [c[0] + d[0], c[1] + d[1]]), knee, touch];
    const k = cost(points);
    if (k < best.cost) {
      best = { points, cost: k };
      if (k === 0) {
        break;
      }
    }
  }
  return best.points;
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
  const theta = 0.5 * Math.atan2(2 * xy, xx - yy);
  const dir: Vec = [Math.cos(theta), Math.sin(theta)];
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
      cos < Math.cos((ALONG_DEGREES * Math.PI) / 180)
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
      const cr = Math.cos(t * r);
      const sr = Math.sin(t * r);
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
    return { from, along: room(offset + (across / o) * g) };
  }
  // Square on to a part that runs out toward the label: out to the
  // side a little first, then straight out.
  const reach = Math.max(0.35, axis.across / 2 + 0.2);
  const elbow: Vec = [from[0] + way[0] * reach, from[1] + way[1] * reach];
  return { from, along: room(offset + g * reach), elbow };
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

/** How far out toward a filled part's edge its leader's dot sits. */
const INSET = 0.85;

/**
 * Where a leader leaves its part, on the line from the part's middle
 * toward a point: on the outline of what the part draws, a little in
 * from the edge of a filled shape so the dot sits on it, or on the
 * outermost of its strokes when it draws only lines, as an ER does.
 * An anchor is its own point. A part with no drawing of its own, such
 * as a TeX term, or a line that meets none, falls back to the ellipse
 * inscribed in the part's box.
 */
function startOn(end: End, toward: Vec): Vec {
  if (end.box === undefined) {
    return end.point;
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
      return [
        hit.point[0] + (sx - hit.point[0]) * (1 - INSET),
        hit.point[1] + (sy - hit.point[1]) * (1 - INSET),
      ];
    }
    const lines = end.ink.marks.filter(
      (m) => !m.text && !m.area && m.width > 0,
    );
    const on = edgeHit(lines, end.point, toward);
    if (on !== undefined) {
      return on.point;
    }
  }
  return onEllipse(end.box, toward, INSET);
}

/** One mark of a node the labels might meet, and the part it belongs to. */
interface Piece {
  readonly node: string;
  readonly mark: InkMark;
  /** Where it comes in its node's drawing, first drawn first. */
  readonly index: number;
  /** The part, for counting: "er.upper", or the node when it is keyed by none. */
  readonly part: string;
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
  readonly #obstacles = new Map<string, { box: Box; point: Vec }[]>();

  /** What the leaders may cross; see the "open" prop. */
  readonly #open: readonly string[];
  /** Whether it leaves out what a clock moves; see `RenderContext.steady`. */
  readonly #still: boolean;

  constructor(
    ctx: RenderContext,
    width: number,
    open: readonly string[],
    still = false,
  ) {
    this.#ctx = ctx;
    this.#width = width;
    this.#open = open;
    this.#still = still;
  }

  /** What a node draws, less what a clock moves when it is still. */
  #marksOf(node: string): readonly InkMark[] {
    const marks = this.#ctx.inkOf(node)?.marks ?? [];
    return this.#still ? marks.filter((m) => m.moving !== true) : marks;
  }

  get pieces(): readonly Piece[] {
    // Indexed as drawn, before what moves is left out, so that what
    // lies beneath a cutaway's window is told as before.
    this.#pieces ??= this.#ctx
      .neighbors()
      .flatMap((node) =>
        (this.#ctx.inkOf(node)?.marks ?? []).flatMap((mark, index) =>
          this.#still && mark.moving === true
            ? []
            : [{ node, mark, index, part: partOf(node, mark.key) }],
        ),
      );
    return this.#pieces;
  }

  /**
   * The nodes a label off this figure must keep off: every other node
   * whose drawing lies clear of the figure, such as a slider beside it
   * or a title above it. One that reaches into the figure is part of
   * it, or holds it, and the labels stand outside it already.
   */
  obstacles(figure: Box): readonly { box: Box; point: Vec }[] {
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
          for (const box of labels) {
            if (!intersects(box, figure)) {
              out.push({ box, point: middle(box) });
            }
          }
        } else if (!intersects(whole, figure)) {
          out.push({ box: whole, point: middle(whole) });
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
  blockers(points: readonly Vec[], end: End): Set<string> {
    const out = new Set<string>();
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
    for (const { node, mark, part, index } of this.pieces) {
      if (
        out.has(part) ||
        owns(end, node, mark.key) ||
        (mark.enlarged === true && node === end.node) ||
        mark.opening === true ||
        index < (cutInto.get(node) ?? -1) ||
        isOpen(this.#open, node, mark.key) ||
        isSpeck(mark) ||
        !intersects(mark.box, near)
      ) {
        continue;
      }
      const holds = mark.area && encloses(mark, start![0], start![1]);
      if (isSolid(mark) && !holds) {
        let through = false;
        for (let i = 1; i < points.length && !through; i++) {
          through = crossings([mark], points[i - 1]!, points[i]!).length > 0;
        }
        if (through) {
          out.add(part);
          continue;
        }
      }
      if (!mark.text && runAlong(points, this.#width, mark) >= SKIM_RUN) {
        out.add(part);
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
function labelsOf(marks: readonly InkMark[]): Box[] {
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
  return [...pieces.values()];
}

/**
 * Whether a mark is the labeled part's own: a mark of its keyed element,
 * or any mark of a node labeled whole or at one of its anchors.
 */
function owns(end: End, node: string, key: string): boolean {
  return (
    node === end.node &&
    (end.part === undefined ||
      end.ink === undefined ||
      key.split("/").includes(end.part))
  );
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
