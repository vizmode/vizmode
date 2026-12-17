/**
 * Bubble: a speech or thought bubble whose tail points at whoever says
 * or thinks it, a node or a part of one ("dog.mouth").
 *
 * Like Callouts, a bubble takes no place of its own. It is drawn where
 * its speaker is, beside the speaker's drawing, so it follows the
 * speaker wherever a param, a move or a layout takes them, and its tail
 * follows the part it names as that part moves. Its tail stops where it
 * would first touch the speaker's paint, as a comic's does, rather than
 * running across the face to the mouth.
 *
 * It finds its own room: of the places beside the speaker, it takes one
 * clear of every word on screen, so a heading or another node's label
 * moves it without being named, as an author once found a bubble pushed
 * up into a heading by what it was told to avoid.
 *
 * A speech bubble is one outline, its tail included, so it strokes as a
 * single line with no seam where the tail leaves the body. A thought
 * bubble is a cloud trailing a few shrinking circles toward the head.
 */

import { PALETTE } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, mix, path, text } from "./draw.ts";
import type { Box, Vec } from "./geometry.ts";
import { FRAME, overlapArea } from "./geometry.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import type { Painted } from "./organic.ts";
import * as P from "./path.ts";
import { contains } from "./region.ts";
import { splitPart } from "./scene.ts";
import * as libm from "./libm.ts";

type Side = "above" | "left" | "right" | "below";

const props = z.object({
  text: z.string(),
  /** Who says it: a node, or a part or anchor of one ("dog.mouth"). */
  to: z.string(),
  kind: z.enum(["speech", "thought"]).default("speech"),
  side: z.enum(["auto", "above", "left", "right", "below"]).default("auto"),
  /** Nudges the bubble from where it lands, in scene units. */
  offset: z.tuple([z.number(), z.number()]).default([0, 0]),
  /** How far the bubble stands off the speaker's drawing. */
  gap: z.number().nonnegative().default(0.45),
  /** Nodes the bubble keeps clear of, such as the other side's bubble. */
  avoid: z.array(z.string()).default([]),
  size: z.number().positive().default(0.32),
  /** Wraps the text at this width. */
  maxWidth: z.number().positive().default(3.4),
  /** The outline's color; the fill is a shade of it. */
  color: z.string().default("ink"),
  fill: z.string().optional(),
});

type Props = z.infer<typeof props>;

/** Room between the text and the bubble's edge, as a share of the size. */
const PAD_X = 0.75;
const PAD_Y = 0.55;

/** How far short of the speaker's paint the tail stops. */
const SHORT = 0.07;

/** The width of a speech tail where it leaves the bubble. */
const TAIL_BASE = 0.34;

/** What a frame leaves for a bubble: inside its edges, above the captions. */
const ROOM: Box = {
  x0: FRAME.x0 + EDGE_ROOM,
  y0: FRAME.y0 + CAPTION_ROOM,
  x1: FRAME.x1 - EDGE_ROOM,
  y1: FRAME.y1 - EDGE_ROOM,
};

/**
 * The point the tail aims at: the anchor or part named, or the middle
 * of the whole node; and the box the bubble stands clear of, the
 * speaker's.
 */
function speaker(
  to: string,
  ctx: RenderContext,
): { aim: Vec; box: Box; paint: Painted | undefined } | undefined {
  const { node, part } = splitPart(to);
  const info = ctx.nodeInfo(node);
  if (info === undefined) {
    return undefined;
  }
  const middle = (b: Box): Vec => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  let aim: Vec | undefined;
  if (part === undefined) {
    aim = middle(info.box);
  } else {
    aim =
      info.anchors[part] ??
      (info.parts[part] === undefined ? undefined : middle(info.parts[part]));
  }
  if (aim === undefined) {
    // The evaluator has already reported the name as missing.
    return undefined;
  }
  return { aim, box: info.box, paint: ctx.shapeOf(node) };
}

/**
 * The bubble's box: off the side of the speaker's drawing and kept
 * inside the frame. Above or below, it leans away from the middle of
 * the frame, so two speakers facing each other get bubbles that open
 * outward and do not meet over the space between them.
 */
function bodyBox(
  side: Side,
  aim: Vec,
  box: Box,
  w: number,
  h: number,
  gap: number,
  offset: Vec,
  lean: number = aim[0] <= 0 ? -1 : 1,
): Box {
  let cx: number;
  let cy: number;
  if (side === "above" || side === "below") {
    cx = aim[0] + lean * Math.max(0, w / 2 - 0.5);
    cy = side === "above" ? box.y1 + gap + h / 2 : box.y0 - gap - h / 2;
  } else {
    cx = side === "right" ? box.x1 + gap + w / 2 : box.x0 - gap - w / 2;
    cy = Math.min(aim[1] + h / 2 + 0.1, box.y1 + h / 2);
  }
  cx += offset[0];
  cy += offset[1];
  return inRoom({
    x0: cx - w / 2,
    y0: cy - h / 2,
    x1: cx + w / 2,
    y1: cy + h / 2,
  });
}

/** A box moved, not resized, to lie inside the frame's room. */
function inRoom(b: Box): Box {
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  const cx = Math.min(
    Math.max((b.x0 + b.x1) / 2, ROOM.x0 + w / 2),
    ROOM.x1 - w / 2,
  );
  const cy = Math.min(
    Math.max((b.y0 + b.y1) / 2, ROOM.y0 + h / 2),
    ROOM.y1 - h / 2,
  );
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
}

/**
 * What the nodes on screen draw, as a bubble keeps clear of it: the
 * words of every one, letter by letter, the speaker's drawing, and the
 * rest of what is drawn, mark by mark.
 */
function clearance(ctx: RenderContext, speakerId: string): Clearance {
  const words: Box[] = [];
  const speaker: Box[] = [];
  const drawn: Box[] = [];
  for (const id of new Set([...ctx.neighbors(), speakerId])) {
    for (const m of ctx.inkOf(id)?.marks ?? []) {
      if (m.text) {
        words.push(m.box);
      } else if (id === speakerId) {
        speaker.push(m.box);
      } else {
        drawn.push(m.box);
      }
    }
  }
  return { words, speaker, drawn };
}

/**
 * The text, wrapped into lines of about equal length: a sentence just
 * too long for one line wraps in two halves rather than leaving its
 * last word alone on the second.
 */
function balanced(
  p: Props,
  ctx: RenderContext,
): { label: Element; measured: Box } {
  const make = (maxWidth?: number): Element =>
    text(p.text, {
      key: "text",
      size: p.size,
      align: "center",
      valign: "middle",
      color: "ink",
      ...(maxWidth === undefined ? {} : { maxWidth }),
    });
  const one = make();
  const wide = ctx.measure(one);
  const width = wide.x1 - wide.x0;
  if (width <= p.maxWidth) {
    return { label: one, measured: wide };
  }
  const lines = Math.ceil(width / p.maxWidth);
  const even = make(Math.min(p.maxWidth, width / lines + 1.5 * p.size));
  const evenBox = ctx.measure(even);
  const full = make(p.maxWidth);
  const fullBox = ctx.measure(full);
  // Take the even wrap unless it costs a line.
  return evenBox.y1 - evenBox.y0 <= fullBox.y1 - fullBox.y0 + 1e-6
    ? { label: even, measured: evenBox }
    : { label: full, measured: fullBox };
}

/** Room kept between a bubble and what it keeps clear of. */
const AVOID_PAD = 0.15;

/** What a bubble keeps clear of, with how much each unit of overlap costs. */
interface Clearance {
  /** Words on screen, and the nodes it is told to avoid: never covered. */
  readonly words: readonly Box[];
  /** The speaker's own drawing, which the bubble stands beside. */
  readonly speaker: readonly Box[];
  /** Everything else drawn, which free space is free of. */
  readonly drawn: readonly Box[];
}

/**
 * Where the bubble goes: of the places beside its speaker, on each side
 * it may take, slid along that side and stood farther off, the one that
 * covers no words, then as little of its speaker and of anything else
 * drawn as it can, with the shortest tail, preferring above, then the
 * side the speaker faces into the frame from, then below. A heading or
 * a label the bubble would cover moves it, whether or not it was named.
 */
function placeBody(
  sides: readonly Side[],
  aim: Vec,
  box: Box,
  w: number,
  h: number,
  gap: number,
  clear: Clearance,
): Box {
  const outward = aim[0] <= 0 ? -1 : 1;
  let best: { box: Box; cost: number } | undefined;
  sides.forEach((side, rank) => {
    for (const lean of [outward, -outward]) {
      for (const away of [0, 0.35, 0.8]) {
        for (const slide of SLIDES) {
          const along = side === "above" || side === "below";
          const shift: Vec = along
            ? [slide * w, side === "above" ? away : -away]
            : [side === "right" ? away : -away, slide * h];
          const b = bodyBox(side, aim, box, w, h, gap, shift, lean);
          const c =
            cost(b, aim, clear) +
            0.3 * rank +
            0.05 * Math.abs(slide) +
            (lean === outward ? 0 : 0.02);
          if (best === undefined || c < best.cost - 1e-9) {
            best = { box: b, cost: c };
          }
        }
      }
    }
  });
  return best!.box;
}

/** Fractions of the bubble's size it slides along a side, nearest first. */
const SLIDES = [0, -0.25, 0.25, -0.5, 0.5, -0.9, 0.9];

/**
 * What a place costs: words it covers cost the most, by far, then the
 * speaker covered, then other drawing, then the length of the tail.
 */
function cost(b: Box, aim: Vec, clear: Clearance): number {
  const padded = {
    x0: b.x0 - AVOID_PAD,
    y0: b.y0 - AVOID_PAD,
    x1: b.x1 + AVOID_PAD,
    y1: b.y1 + AVOID_PAD,
  };
  const area = (list: readonly Box[], of: Box) =>
    list.reduce((sum, x) => sum + overlapArea(of, x), 0);
  const dx = Math.max(b.x0 - aim[0], 0, aim[0] - b.x1);
  const dy = Math.max(b.y0 - aim[1], 0, aim[1] - b.y1);
  return (
    1000 * area(clear.words, padded) +
    50 * area(clear.speaker, b) +
    5 * area(clear.drawn, b) +
    Math.hypot(dx, dy)
  );
}

/**
 * Where a tail from `from` toward `aim` ends: just short of the first
 * point on the way that the speaker paints, or short of the aim itself
 * when nothing painted lies between.
 */
function tailTip(from: Vec, aim: Vec, paint: Painted | undefined): Vec {
  const dx = aim[0] - from[0];
  const dy = aim[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) {
    return aim;
  }
  const ux = dx / length;
  const uy = dy / length;
  let stop = length;
  if (paint !== undefined) {
    const step = 0.02;
    for (let s = 0; s <= length; s += step) {
      const x = from[0] + ux * s;
      const y = from[1] + uy * s;
      if (paint.regions.some((r) => contains(r, x, y))) {
        stop = s;
        break;
      }
    }
  }
  const end = Math.max(Math.min(0.2, length), stop - SHORT);
  return [from[0] + ux * end, from[1] + uy * end];
}

/** The edge of a box a point outside it lies beyond: 0 bottom, 1 right, 2 top, 3 left. */
function facingEdge(b: Box, p: Vec): 0 | 1 | 2 | 3 {
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  // Measured against the box's own proportions, so a wide bubble
  // sends its tail out of its bottom unless the aim is well to a side.
  const nx = (p[0] - cx) / ((b.x1 - b.x0) / 2);
  const ny = (p[1] - cy) / ((b.y1 - b.y0) / 2);
  if (Math.abs(ny) >= Math.abs(nx)) {
    return ny < 0 ? 0 : 2;
  }
  return nx > 0 ? 1 : 3;
}

const KAPPA = 0.5523;

/**
 * A rounded box's outline, counter-clockwise, as one closed path, with
 * a tail cut into one of its straight edges when given. The tail's
 * base sits on that edge, as near the aim as the corners allow.
 */
export function speechOutline(
  b: Box,
  radius: number,
  tail?: { readonly edge: 0 | 1 | 2 | 3; readonly tip: Vec },
): P.Path {
  const r = Math.min(radius, (b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2);
  // Each edge's straight run, counter-clockwise, and its corner's center.
  const runs: [Vec, Vec, Vec][] = [
    [
      [b.x0 + r, b.y0],
      [b.x1 - r, b.y0],
      [b.x1 - r, b.y0 + r],
    ],
    [
      [b.x1, b.y0 + r],
      [b.x1, b.y1 - r],
      [b.x1 - r, b.y1 - r],
    ],
    [
      [b.x1 - r, b.y1],
      [b.x0 + r, b.y1],
      [b.x0 + r, b.y1 - r],
    ],
    [
      [b.x0, b.y1 - r],
      [b.x0, b.y0 + r],
      [b.x0 + r, b.y0 + r],
    ],
  ];
  const out = new P.PathBuilder();
  const start = tail?.edge ?? 0;
  let p1: Vec | undefined;
  let p2: Vec | undefined;
  if (tail !== undefined) {
    const [a, c] = runs[start]!;
    const along = start % 2 === 0 ? 0 : 1;
    const lo = Math.min(a[along], c[along]);
    const hi = Math.max(a[along], c[along]);
    const half = Math.min(TAIL_BASE / 2, (hi - lo) / 2);
    // The base slides toward the tip, but no farther than the run.
    const mid = Math.min(Math.max(tail.tip[along], lo + half), hi - half);
    const dir = Math.sign(c[along] - a[along]) || 1;
    const at = (v: number): Vec => (along === 0 ? [v, a[1]] : [a[0], v]);
    p1 = at(mid - dir * half);
    p2 = at(mid + dir * half);
  }
  const first = runs[start]!;
  const begin = p2 ?? first[0];
  out.moveTo(begin[0], begin[1]);
  for (let i = 0; i < 4; i++) {
    const e = (start + i) % 4;
    const [, end, center] = runs[e]!;
    out.lineTo(end[0], end[1]);
    // The quarter turn into the next edge, about the corner's center.
    const a0 = (e * Math.PI) / 2 - Math.PI / 2;
    const a1 = a0 + Math.PI / 2;
    const q: Vec = [center[0] + r * libm.cos(a1), center[1] + r * libm.sin(a1)];
    out.cubicTo(
      end[0] - KAPPA * r * libm.sin(a0),
      end[1] + KAPPA * r * libm.cos(a0),
      q[0] + KAPPA * r * libm.sin(a1),
      q[1] - KAPPA * r * libm.cos(a1),
      q[0],
      q[1],
    );
  }
  if (tail !== undefined && p1 !== undefined) {
    out.lineTo(p1[0], p1[1]);
    out.lineTo(tail.tip[0], tail.tip[1]);
  }
  out.close();
  return out.build();
}

/**
 * A cloud around a box: bumps along its rounded outline, each a curve
 * bulging outward between two points a bump's width apart.
 */
export function cloudOutline(b: Box): P.Path {
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  // Points round an ellipse through the box's corners, about one bump
  // apart, so long and short bubbles get bumps of the same size.
  const rx = (w / 2) * Math.SQRT2;
  const ry = (h / 2) * Math.SQRT2;
  const around =
    Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(7, Math.round(around / 0.42));
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    pts.push([cx + 0.86 * rx * libm.cos(a), cy + 0.86 * ry * libm.sin(a)]);
  }
  const out = new P.PathBuilder();
  out.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const c = pts[(i + 1) % n]!;
    const mx = (a[0] + c[0]) / 2;
    const my = (a[1] + c[1]) / 2;
    // Outward from the middle, by the bump's own width.
    const ox = mx - cx;
    const oy = my - cy;
    const ol = Math.hypot(ox / rx, oy / ry) || 1;
    const bulge = 0.55 * Math.hypot(c[0] - a[0], c[1] - a[1]);
    const nx = ox / rx / ol;
    const ny = oy / ry / ol;
    const nl = Math.hypot(nx, ny) || 1;
    out.quadTo(mx + (bulge * nx) / nl, my + (bulge * ny) / nl, c[0], c[1]);
  }
  out.close();
  return out.build();
}

export const Bubble = component({
  describe:
    'A speech or thought bubble with a tail pointing at who says it: "to" names a node or a part of one ("dog.mouth", "alex.mouth", "alex.head"). kind: speech or thought (a cloud trailing circles). It takes no place: it finds room beside its speaker, "gap" off their drawing, clear of every word on screen and of as much drawing as it can, on "side" (auto, above, left, right, below), nudged by "offset" from where it lands, and follows them as they move; "avoid" lists nodes it keeps clear of too, such as the bubble it answers. Its tail stops just short of the speaker. maxWidth wraps the text; size, color and fill style it.',
  props,
  nodeProps: ["to", "avoid"],
  neighbors: true,
  render: (p: Props, ctx) => {
    const who = speaker(p.to, ctx);
    if (who === undefined) {
      return [];
    }
    const { label, measured } = balanced(p, ctx);
    const thought = p.kind === "thought";
    // A cloud's bumps eat into its box, so it holds its text looser.
    const loose = thought ? 1.3 : 1;
    const w = (measured.x1 - measured.x0 + 2 * PAD_X * p.size) * loose;
    const h = (measured.y1 - measured.y0 + 2 * PAD_Y * p.size) * loose;
    const avoid = p.avoid.flatMap((id) => {
      const info = ctx.nodeInfo(id);
      return info === undefined ? [] : [info.box];
    });
    const sides: readonly Side[] =
      p.side === "auto"
        ? [
            "above",
            ...(who.aim[0] <= 0
              ? (["right", "left"] as const)
              : (["left", "right"] as const)),
            "below",
          ]
        : [p.side];
    const around = clearance(ctx, splitPart(p.to).node);
    const placed = placeBody(sides, who.aim, who.box, w, h, p.gap, {
      ...around,
      words: [...around.words, ...avoid],
    });
    // The offset nudges it from where it lands, kept inside the frame.
    const body = inRoom({
      x0: placed.x0 + p.offset[0],
      y0: placed.y0 + p.offset[1],
      x1: placed.x1 + p.offset[0],
      y1: placed.y1 + p.offset[1],
    });
    const center: Vec = [(body.x0 + body.x1) / 2, (body.y0 + body.y1) / 2];
    const fill = p.fill ?? mix(p.color, PALETTE.background!, 0.86);
    const paint = { fill, stroke: p.color, width: 0.035 };
    const out: Element[] = [];
    if (thought) {
      out.push(path(cloudOutline(body), { key: "bubble", ...paint }));
      // Three circles, shrinking toward the speaker, from the cloud's edge.
      const edge = facingEdge(body, who.aim);
      const from: Vec =
        edge === 0
          ? [
              Math.min(Math.max(who.aim[0], body.x0 + 0.3), body.x1 - 0.3),
              body.y0,
            ]
          : edge === 2
            ? [
                Math.min(Math.max(who.aim[0], body.x0 + 0.3), body.x1 - 0.3),
                body.y1,
              ]
            : edge === 1
              ? [body.x1, center[1]]
              : [body.x0, center[1]];
      const tip = tailTip(from, who.aim, who.paint);
      const radii = [0.11, 0.075, 0.05];
      radii.forEach((r, i) => {
        const t = (i + 1) / (radii.length + 0.4);
        out.push(
          circle(r, {
            key: `tail${i}`,
            at: [
              from[0] + (tip[0] - from[0]) * t,
              from[1] + (tip[1] - from[1]) * t,
            ],
            ...paint,
          }),
        );
      });
    } else {
      const edge = facingEdge(body, who.aim);
      const base: Vec =
        edge === 0 || edge === 2
          ? [
              Math.min(Math.max(who.aim[0], body.x0 + 0.3), body.x1 - 0.3),
              edge === 0 ? body.y0 : body.y1,
            ]
          : [
              edge === 1 ? body.x1 : body.x0,
              Math.min(Math.max(who.aim[1], body.y0 + 0.25), body.y1 - 0.25),
            ];
      const tip = tailTip(base, who.aim, who.paint);
      out.push(
        path(speechOutline(body, Math.min(0.32, h / 2), { edge, tip }), {
          key: "bubble",
          ...paint,
        }),
      );
    }
    out.push({ ...label, at: center });
    return out;
  },
});
