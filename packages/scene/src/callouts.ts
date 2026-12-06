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
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, FRAME, isEmpty, union } from "./geometry.ts";
import * as P from "./path.ts";
import { splitPart } from "./scene.ts";

type Side = "left" | "right" | "above" | "below";

const labelSchema = z.object({
  /** What the label names: "node.part", "node.anchor" or a node. */
  to: z.string(),
  text: z.string(),
  /** The label's key, for focus and pulse; defaults to the part's name. */
  key: z.string().optional(),
  side: z.enum(["auto", "left", "right", "above", "below"]).default("auto"),
  color: z.string().optional(),
});

type Label = z.infer<typeof labelSchema>;

/** A label's key: its own, or the name of the part it labels. */
function labelKey(label: Label): string {
  const { node, part } = splitPart(label.to);
  return label.key ?? part ?? node;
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
    'Labels for parts of a drawing, as in an anatomy figure: each label sits outside the drawing, beside the part it names, with a leader line to it, and labels never overlap. labels: [{"to": "nucleus.nucleolus", "text": "nucleolus"}], where "to" names a part, anchor or keyed element of a node, or a whole node. around: the node or nodes whose drawing the labels stay outside (default: each label\'s own node); name the whole figure when the part\'s node sits inside a larger drawing. side: "left", "right", "above" or "below" to choose, otherwise the side the part is nearest. Each label is keyed by its part\'s name (or its "key"), so "focus": "labels.nucleolus" lights one. Takes no place: it draws where its parts are.',
  props: z.object({
    labels: z.array(labelSchema).min(1),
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
  }),
  nodeProps: ["labels.*.to", "around"],
  arrivals: (props) => {
    const labels = (props as { labels?: unknown } | undefined)?.labels;
    if (!Array.isArray(labels)) {
      return undefined;
    }
    const keys: string[] = [];
    for (const l of labels as unknown[]) {
      const parsed = labelSchema.safeParse(l);
      if (!parsed.success) {
        return undefined;
      }
      keys.push(labelKey(parsed.data));
    }
    return keys;
  },
  render: (p, ctx) => {
    const around = aroundBox(p.around, ctx);
    const keys = new Set<string>();
    const placed: Placed[] = [];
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
      const end = targetOf(info, part);
      if (end === undefined) {
        // The evaluator has already reported the name as missing.
        return;
      }
      const figure = around ?? info.box;
      const measured = ctx.measure(textElement(label, p, [0, 0], "left"));
      const w = measured.x1 - measured.x0;
      const h = measured.y1 - measured.y0;
      const side =
        label.side === "auto"
          ? chooseSide(end.point, figure, w, h, p.gap)
          : label.side;
      const want = start(side, end.point, figure, w, h, p.gap);
      placed.push({
        label,
        key,
        end,
        side,
        group: `${side} ${figure.x0} ${figure.y0} ${figure.x1} ${figure.y1}`,
        want,
        box: want,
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
    // to the ones listed before it.
    placed.forEach((l, i) => {
      l.box = giveWay(l, placed.slice(0, i), apart);
    });
    return placed.map((l): Element => ({
      kind: "group",
      key: l.key,
      children: draw(l.label, p, l.side, l.box, l.end),
    }));
  },
});

/** A label on its way to its place. */
interface Placed {
  readonly label: Label;
  readonly key: string;
  readonly end: End;
  readonly side: Side;
  /** Labels on the same side of the same figure are spread together. */
  readonly group: string;
  /** Where it would go alone: off the figure, level with its part. */
  readonly want: Box;
  box: Box;
}

/** The union of the boxes of the nodes the labels stand around. */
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
    const info = ctx.nodeInfo(id);
    if (info !== undefined) {
      box = union(box, info.box);
    }
  }
  return isEmpty(box) ? undefined : box;
}

/**
 * Where a leader ends: on a point for an anchor, or for a box (a part,
 * a keyed element, a whole node) at its middle, from which the leader
 * is cut back to the edge of the box's inscribed ellipse, so it touches
 * the drawing rather than ending in the empty corner of a round one.
 */
interface End {
  readonly point: Vec;
  readonly box?: Box;
}

function targetOf(
  info: {
    readonly box: Box;
    readonly anchors: Readonly<Record<string, Vec>>;
    readonly parts: Readonly<Record<string, Box>>;
  },
  part: string | undefined,
): End | undefined {
  const box = part === undefined ? info.box : info.parts[part];
  if (box !== undefined) {
    return { point: middle(box), box };
  }
  const point = info.anchors[part!];
  return point === undefined ? undefined : { point };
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
 * the other sides in turn when that one runs out of the frame.
 */
function chooseSide(
  target: Vec,
  figure: Box,
  w: number,
  h: number,
  gap: number,
): Side {
  const [cx, cy] = middle(figure);
  const u = (target[0] - cx) / Math.max(1e-6, (figure.x1 - figure.x0) / 2);
  const v = (target[1] - cy) / Math.max(1e-6, (figure.y1 - figure.y0) / 2);
  const across: Side = u >= 0 ? "right" : "left";
  const upright: Side = v >= 0 ? "above" : "below";
  const order: Side[] =
    Math.abs(v) > 1.5 * Math.abs(u) && Math.abs(v) > 0.5
      ? [upright, across, opposite(across), opposite(upright)]
      : [across, upright, opposite(across), opposite(upright)];
  return (
    order.find((s) => fits(start(s, target, figure, w, h, gap), s)) ?? order[0]!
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
function giveWay(l: Placed, earlier: readonly Placed[], apart: number): Box {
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
      l.end.point[axis] > hit.end.point[axis] ||
      (l.end.point[axis] === hit.end.point[axis] &&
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
  p: { size: number; color: string; maxWidth?: number | undefined },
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
  },
  side: Side,
  b: Box,
  end: End,
): Element[] {
  const [mx, my] = middle(b);
  const text =
    side === "right"
      ? textElement(label, p, [b.x0, my], "left")
      : side === "left"
        ? textElement(label, p, [b.x1, my], "right")
        : textElement(label, p, [mx, my], "center");
  const { touch, knee } = leaderPoints(side, b);
  // A part level with its label, or already past the knee, needs no
  // turn on the way.
  const level =
    side === "right" || side === "left"
      ? Math.abs(end.point[1] - my) < 0.02 ||
        (side === "right" ? end.point[0] > knee[0] : end.point[0] < knee[0])
      : Math.abs(end.point[0] - mx) < 0.02 ||
        (side === "above" ? end.point[1] > knee[1] : end.point[1] < knee[1]);
  const toward = level ? touch : knee;
  const from =
    end.box === undefined ? end.point : onEllipse(end.box, toward, 0.85);
  const color = label.color ?? p.line;
  const points: Vec[] = level ? [from, touch] : [from, knee, touch];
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
