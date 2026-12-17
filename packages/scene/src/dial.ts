/**
 * Dial: the phase of a repeating cycle as a ring of named stages with
 * a hand going round, the seasons, the cell cycle, a four-stroke
 * engine's strokes, a sewing machine's stitch.
 *
 * Like the components in stages.ts, one number draws its state:
 * "value" counts turns, so 0 to 1 is once round and 2.25 is a quarter
 * into the third, the same count a mechanism's param keeps. A param
 * that drives the machine can drive the dial, and the hand and the lit
 * stage follow it at every in-between value. Nothing is added or taken
 * away as it turns: every stage is always drawn, lit by how far the
 * hand is inside it, and the box is fixed, so nothing around the dial
 * moves while it turns.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { union } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

const stageSchema = z.union([
  z.string(),
  z.object({
    label: z.string(),
    span: z.number().positive().optional(),
    color: z.string().optional(),
    name: z
      .string()
      .regex(
        /^[A-Za-z_][A-Za-z0-9_]*$/,
        'a name is letters, digits and "_", starting with a letter, such as "intake"',
      )
      .optional(),
  }),
]);

const dialProps = z.object({
  stages: z.array(stageSchema).min(2),
  value: z.number().default(0),
  r: z.number().positive().default(1.4),
  thickness: z.number().positive().default(0.42),
  start: z.number().default(90),
  clockwise: z.boolean().default(true),
  hand: z.enum(["hand", "marker", "none"]).default("hand"),
  lit: z.enum(["current", "none"]).default("current"),
  label: z.string().optional(),
  size: z.number().positive().default(0.3),
});

type DialProps = z.infer<typeof dialProps>;

/** The colors stages take in turn when they name none. */
const HUES = ["blue", "teal", "green", "yellow", "orange", "red", "purple"];

/** The names the dial gives pieces of its own. */
const RESERVED = ["hand", "hub", "marker", "label", "ring"];

/**
 * How far, in turns, the light takes to pass from one stage to the
 * next as the hand crosses their boundary, so a stage lights as the
 * hand enters it rather than flicking on.
 */
const HANDOVER = 0.03;

/** The angle between neighboring stages, in turns, as a hairline gap. */
const SEAM = 0.004;

/** How far a stage's label stands off the ring. */
const LABEL_GAP = 0.16;

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), clamp01(t)));
}

/** A faint tint of a color, for a fill that text stays legible on. */
function tint(color: string, strength: number): string {
  return mix(color, PALETTE.background!, 1 - strength);
}

function light(color: string): string {
  return PALETTE[`${color}-light`] === undefined ? color : `${color}-light`;
}

/** A turn count's place within its turn, from 0 up to 1. */
function phaseOf(value: number): number {
  return value - Math.floor(value);
}

interface Layout {
  readonly names: readonly string[];
  readonly labels: readonly string[];
  readonly colors: readonly string[];
  /** Where each stage starts and ends, in turns from the start. */
  readonly spans: readonly (readonly [number, number])[];
  /** A point at `turn` turns round from the start, `radius` out. */
  at(turn: number, radius: number): Vec;
  readonly texts: readonly TextElement[];
  readonly bounds: Box;
}

/**
 * A stage's name: its own, or its label when the label is a word,
 * "intake", so "engine.intake" reads as it is written, or its place,
 * s1, s2, …. Read from props as the beat writes them, too, for the
 * names stages arrive by.
 */
function stageName(stage: unknown, i: number): string {
  if (typeof stage === "object" && stage !== null) {
    const own = stage as { name?: unknown; label?: unknown };
    if (typeof own.name === "string") {
      return own.name;
    }
    stage = own.label;
  }
  return typeof stage === "string" &&
    /^[A-Za-z_][A-Za-z0-9_]*$/.test(stage) &&
    !RESERVED.includes(stage)
    ? stage
    : `s${i + 1}`;
}

function layout(p: DialProps, ctx: RenderContext): Layout {
  const names = p.stages.map(stageName);
  const seen = new Set<string>();
  names.forEach((name, i) => {
    if (RESERVED.includes(name)) {
      throw new RenderError(
        `the name "${name}" is taken by a piece the dial draws itself; give another "name"`,
        `stages[${i}].name`,
      );
    }
    if (seen.has(name)) {
      throw new RenderError(
        `two stages are named "${name}"; give each its own "name"`,
        `stages[${i}].name`,
      );
    }
    seen.add(name);
  });
  const weights = p.stages.map((s) =>
    typeof s === "string" ? 1 : (s.span ?? 1),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const spans: [number, number][] = [];
  let from = 0;
  for (const w of weights) {
    spans.push([from, from + w / total]);
    from += w / total;
  }
  const start = (p.start * Math.PI) / 180;
  const turn = p.clockwise ? -2 * Math.PI : 2 * Math.PI;
  const at = (t: number, radius: number): Vec => [
    radius * libm.cos(start + turn * t),
    radius * libm.sin(start + turn * t),
  ];
  const labels = p.stages.map((s) => (typeof s === "string" ? s : s.label));
  const colors = p.stages.map((s, i) =>
    typeof s === "string" || s.color === undefined
      ? HUES[i % HUES.length]!
      : s.color,
  );
  // Each label outside the ring at its stage's middle, leaning away
  // from the center, so it never sits on the band or the hand.
  const outer = p.r + p.thickness / 2 + LABEL_GAP;
  const texts = labels.map((label, i) => {
    const [a, b] = spans[i]!;
    const [x, y] = at((a + b) / 2, outer);
    const c = x / outer;
    const s = y / outer;
    return {
      kind: "text",
      key: "label",
      text: label,
      size: p.size,
      at: [x, y],
      align: c > 0.35 ? "left" : c < -0.35 ? "right" : "center",
      valign: s > 0.35 ? "bottom" : s < -0.35 ? "top" : "middle",
    } satisfies TextElement;
  });
  const rim = p.r + p.thickness / 2;
  let bounds: Box = { x0: -rim, y0: -rim, x1: rim, y1: rim };
  for (const t of texts) {
    bounds = union(bounds, ctx.measure(t));
  }
  if (p.label !== undefined) {
    bounds = union(bounds, ctx.measure(centerLabel(p)));
  }
  return { names, labels, colors, spans, at, texts, bounds };
}

function centerLabel(p: DialProps): TextElement {
  return {
    kind: "text",
    key: "label",
    text: p.label ?? "",
    size: p.size,
    align: "center",
    valign: "middle",
    color: "gray-light",
    halo: true,
    at: [0, p.hand === "hand" ? -0.32 * p.r : 0],
    maxWidth: 1.5 * (p.r - p.thickness / 2),
  };
}

/**
 * How lit a stage is with the hand at `phase`: 1 inside it, 0 outside,
 * passing from one stage to the next over a short stretch of the turn
 * that ends where the next begins. So a hand resting on a boundary, as
 * a dial set to a whole stage does, lights the stage it has reached
 * alone, rather than half of each.
 */
function litness(phase: number, from: number, to: number): number {
  // The hand's distance into the stage, measured round the ring both
  // ways, so the last stage meets the first across the start.
  const inside = (t: number): number =>
    Math.min(t - from + HANDOVER, to - t) / HANDOVER;
  const d = Math.max(inside(phase), inside(phase + 1), inside(phase - 1));
  return clamp01(d);
}

export const Dial = component({
  describe:
    'The phase of a repeating cycle. It is a ring of named stages, such as the seasons or an engine\'s four strokes, with a hand going clockwise from the top, lighting the stage it is in. "value" counts turns: 0 to 1 is once round and it keeps going, 2.25 a quarter into the third turn, so the param that drives a machine drives its dial too. A stage is a label or {"label", "span"?, "color"?, "name"?}: "span" makes stages of uneven length (each 1 by default). "hand": "marker" rides a dot on the ring instead, "none" draws no pointer; "lit": "none" lights nothing. "label" writes a word in the middle. Each stage is a part, named by its label when the label is a word ("engine.intake"), else s1, s2, … or its "name"; the hand\'s tip is the anchor @node.tip.',
  props: dialProps,
  render: (p, ctx) => {
    const g = layout(p, ctx);
    const phase = phaseOf(p.value);
    const inner = p.r - p.thickness / 2;
    const rim = p.r + p.thickness / 2;
    const out: Element[] = [];
    g.names.forEach((name, i) => {
      const [a, b] = g.spans[i]!;
      const lit = p.lit === "current" ? litness(phase, a, b) : 0;
      const color = g.colors[i]!;
      // An annular sector, its ends drawn in a hair from the next
      // stage's so the seams between stages show.
      const s0 = a + SEAM / 2;
      const s1 = b - SEAM / 2;
      const start = (p.start * Math.PI) / 180;
      const dir = p.clockwise ? -1 : 1;
      const t0 = start + dir * 2 * Math.PI * s0;
      const t1 = start + dir * 2 * Math.PI * s1;
      const band = new P.PathBuilder();
      P.arcSegments(band, 0, 0, rim, rim, t0, t1, true);
      P.arcSegments(band, 0, 0, inner, inner, t1, t0, false);
      out.push({
        kind: "group",
        key: name,
        children: [
          {
            kind: "path",
            key: "band",
            d: band.close().build(),
            fill: tint(color, 0.2 + 0.45 * lit),
            color: mix(tint(color, 0.55), color, lit),
            width: 0.03,
          },
          {
            ...g.texts[i]!,
            color: mix("gray", light(color), 0.35 + 0.65 * lit),
          },
        ],
      });
    });
    if (p.hand === "hand") {
      const tip = g.at(phase, inner - 0.06);
      out.push(
        {
          kind: "path",
          key: "hand",
          d: P.polyline([[0, 0], tip]),
          color: "ink",
          width: 0.05,
          cap: "round",
          fill: null,
        },
        {
          kind: "path",
          key: "hub",
          d: P.circle(0, 0, 0.07),
          fill: "ink",
          stroke: null,
        },
      );
    } else if (p.hand === "marker") {
      const [x, y] = g.at(phase, p.r);
      out.push({
        kind: "path",
        key: "marker",
        d: P.circle(x, y, Math.min(0.13, p.thickness * 0.38)),
        fill: "ink",
        color: "background",
        width: 0.03,
      });
    }
    // The word in the middle goes over the hand, haloed, so the hand
    // passes under it rather than striking it through.
    if (p.label !== undefined) {
      out.push(centerLabel(p));
    }
    return out;
  },
  bounds: (p, ctx) => {
    const b = layout(p, ctx).bounds;
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p, ctx) => {
    const g = layout(p, ctx);
    const phase = phaseOf(p.value);
    const out: Record<string, Vec> = {
      tip:
        p.hand === "marker"
          ? g.at(phase, p.r)
          : g.at(phase, p.r - p.thickness / 2 - 0.06),
    };
    return out;
  },
  arrivals: (props) => {
    const list = (props as { stages?: unknown } | undefined)?.stages;
    return Array.isArray(list) ? list.map(stageName) : undefined;
  },
});
