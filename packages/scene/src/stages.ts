/**
 * Components for teaching in stages: a how-to's steps, a process's
 * stages, a history's dates, a quantity against a floor, a wait.
 *
 * Checklist, Scale, Timeline, Bar and Timer each draw a state that one
 * number sets: the step under way, the reading on a scale, the event
 * reached, a bar's value, how far a wait has run. A set that changes
 * that number blends it, and a param can drive it, so every one of
 * them is drawn at in-between values too, as the state it passes
 * through: a highlight between two rows, a check half drawn, a marker
 * partway across a stage. That is what makes them move rather than
 * jump. Marks that come and go with the state are always drawn, at no
 * opacity while they are not shown, so the player keeps them as the
 * same marks and the drawing decides how they arrive, rather than an
 * entrance of the player's drawing them a second time.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  boxHeight,
  boxWidth,
  union,
} from "./geometry.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

const colorSchema = z.string();

/**
 * A name for a piece of a drawing, so "node.name" can reach it and an
 * expression can read it as @node.name: a word, with no dots or dashes
 * for the expression to read as something else.
 */
const nameSchema = z
  .string()
  .regex(
    /^[A-Za-z_][A-Za-z0-9_]*$/,
    'a name is letters, digits and "_", starting with a letter, such as "whisk" or "step_2"',
  );

/** The height a drawing may take: the frame above the captions, inside its edges. */
const ROOM_HEIGHT = FRAME_HEIGHT - CAPTION_ROOM - 2 * EDGE_ROOM;

/** The width a drawing may take: the frame inside its edges. */
const ROOM_WIDTH = FRAME_WIDTH - 2 * EDGE_ROOM;

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** A color blended toward another, as a hex color: `t` 0 is `a`. */
function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), clamp01(t)));
}

/** A tint of a color, faint enough that what sits on it stays legible. */
function tint(color: string, strength: number): string {
  return mix(color, PALETTE.background!, 1 - strength);
}

/** The light tone of a palette hue, for text in that hue. */
export function light(color: string): string {
  return PALETTE[`${color}-light`] === undefined ? color : `${color}-light`;
}

function label(
  value: string,
  opts: Omit<TextElement, "kind" | "text">,
): TextElement {
  return { kind: "text", text: value, ...opts };
}

/** A number as a reader wants it: at most two decimals, no trailing zeros. */
function formatNumber(v: number): string {
  const r = Math.round(v * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Text placed by the top of its box: at `top`, whatever the shaper's
 * box puts above the first line's top.
 */
function topAt(
  el: TextElement,
  x: number,
  top: number,
  ctx: RenderContext,
): TextElement {
  const b = ctx.measure({ ...el, valign: "top", at: [0, 0] });
  return { ...el, valign: "top", at: [x, top - b.y1] };
}

/**
 * The names of a list's pieces: each its own, or the prefix and its
 * place, s1, s2, …. Two pieces named alike, or a name a component uses
 * for a piece of its own, would make "node.name" mean two things.
 */
function namesOf(
  list: readonly unknown[],
  prefix: string,
  prop: string,
  reserved: readonly string[],
): string[] {
  const names = list.map((item, i) => {
    const own =
      typeof item === "object" && item !== null && "name" in item
        ? (item as { name?: string }).name
        : undefined;
    return own ?? `${prefix}${i + 1}`;
  });
  const seen = new Set<string>();
  names.forEach((name, i) => {
    if (reserved.includes(name)) {
      throw new RenderError(
        `the name "${name}" is taken by a piece the component draws itself; give another "name"`,
        `${prop}[${i}].name`,
      );
    }
    if (seen.has(name)) {
      throw new RenderError(
        `two of its ${prop} are named "${name}"; give each its own "name"`,
        `${prop}[${i}].name`,
      );
    }
    seen.add(name);
  });
  return names;
}

/** The names a list's pieces arrive by, from props not yet resolved. */
function arrivalNames(
  props: unknown,
  prop: string,
  prefix: string,
): string[] | undefined {
  const list = (props as Record<string, unknown> | undefined)?.[prop];
  if (!Array.isArray(list)) {
    return undefined;
  }
  return list.map((item: unknown, i) => {
    const own =
      typeof item === "object" && item !== null && "name" in item
        ? (item as { name?: unknown }).name
        : undefined;
    return typeof own === "string" ? own : `${prefix}${i + 1}`;
  });
}

/**
 * A bar from x0 to x1 and y0 to y1, its left end rounded by `rl` and
 * its right by `rr`, so the stages of a Scale join into one pill.
 */
function pill(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rl: number,
  rr: number,
): P.Path {
  const h = y1 - y0;
  const left = Math.min(rl, h / 2, (x1 - x0) / 2);
  const right = Math.min(rr, h / 2, (x1 - x0) / 2);
  const b = new P.PathBuilder().moveTo(x0 + left, y0);
  b.lineTo(x1 - right, y0);
  if (right > 0) {
    P.arcSegments(
      b,
      x1 - right,
      y0 + right,
      right,
      right,
      -Math.PI / 2,
      0,
      false,
    );
    b.lineTo(x1, y1 - right);
    P.arcSegments(
      b,
      x1 - right,
      y1 - right,
      right,
      right,
      0,
      Math.PI / 2,
      false,
    );
  } else {
    b.lineTo(x1, y1);
  }
  b.lineTo(x0 + left, y1);
  if (left > 0) {
    P.arcSegments(
      b,
      x0 + left,
      y1 - left,
      left,
      left,
      Math.PI / 2,
      Math.PI,
      false,
    );
    b.lineTo(x0, y0 + left);
    P.arcSegments(
      b,
      x0 + left,
      y0 + left,
      left,
      left,
      Math.PI,
      1.5 * Math.PI,
      false,
    );
  } else {
    b.lineTo(x0, y0);
  }
  return b.close().build();
}

/**
 * A stroke drawn on as far as `t`: the whole of it, at no opacity,
 * before it begins, so it stays one mark from first to last.
 */
function drawnTo(el: PathElement, t: number): PathElement {
  if (t <= 0) {
    return { ...el, opacity: 0 };
  }
  if (t >= 1) {
    return el;
  }
  const d = typeof el.d === "string" ? P.parseSvgPath(el.d, true) : el.d;
  return { ...el, d: P.trimPath(d, t) };
}

/**
 * Where a row, stage or event stands while `current` runs between
 * whole numbers: how far the one at `k` has come from upcoming to
 * current (`on`) and from current to past (`past`). At most one of
 * the two is between 0 and 1.
 */
function stateOf(current: number, k: number): { on: number; past: number } {
  return {
    on: clamp01(current - (k - 1)),
    past: clamp01(current - k),
  };
}

/** A color through the three states: upcoming, current, past. */
function stateColor(
  s: { on: number; past: number },
  upcoming: string,
  current: string,
  past: string,
): string {
  return s.past > 0 ? mix(current, past, s.past) : mix(upcoming, current, s.on);
}

// ----- Checklist ------------------------------------------------------------

const stepSchema = z.union([
  z.string(),
  z.object({ text: z.string(), name: nameSchema.optional() }),
]);

const checklistProps = z.object({
  steps: z.array(stepSchema).min(1),
  current: z.number().default(1),
  width: z.number().positive().optional(),
  size: z.number().positive().default(0.36),
  gap: z.number().nonnegative().default(0.24),
  color: colorSchema.default("blue"),
  done: colorSchema.default("green"),
  /** Down the page, or "row": across it, as a rundown runs. */
  direction: z.enum(["column", "row"]).default("column"),
});

type ChecklistProps = z.infer<typeof checklistProps>;

interface ChecklistRow {
  readonly name: string;
  readonly text: TextElement;
  /** The row's center and size, from the list's center. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly badgeX: number;
  readonly badgeY: number;
}

interface ChecklistLayout {
  readonly rows: readonly ChecklistRow[];
  readonly width: number;
  readonly height: number;
  /**
   * The narrowest the steps can be, wrapped at every space they have:
   * no step's text wraps narrower than its longest word.
   */
  readonly least: number;
  /** The radius of a step's number badge. */
  readonly r: number;
  readonly numberSize: number;
  /** How far the highlight reaches past the rows, across and up and down. */
  readonly padX: number;
  readonly padY: number;
}

const CHECKLIST_RESERVED = ["highlight"];

function stepText(step: ChecklistProps["steps"][number]): string {
  return typeof step === "string" ? step : step.text;
}

/** How wide a step's longest word is set: its text wraps no narrower. */
function longestWord(text: string, size: number, ctx: RenderContext): number {
  return Math.max(
    0,
    ...text
      .split(/\s+/)
      .filter((w) => w !== "")
      .map((w) => boxWidth(ctx.measure(label(w, { size })))),
  );
}

/**
 * Cells sharing `room` equally, except that none is narrower than its
 * floor: a cell that needs more takes it, and the others share what is
 * left equally. Where the floors alone need more than the room, each
 * cell is its floor.
 */
function shareCells(room: number, floors: readonly number[]): number[] {
  const wide = new Set<number>();
  while (true) {
    const spent = [...wide].reduce((s, i) => s + floors[i]!, 0);
    const free = floors.length - wide.size;
    const even = free === 0 ? 0 : (room - spent) / free;
    const more = floors
      .map((_, i) => i)
      .filter((i) => !wide.has(i) && floors[i]! > even + 1e-9);
    if (more.length === 0) {
      return floors.map((f, i) => (wide.has(i) ? f : even));
    }
    for (const i of more) {
      wide.add(i);
    }
  }
}

/**
 * The rows, top to bottom: a badge for the step's number in a column
 * of its own, as wide as the widest number, so the numbers line up
 * whatever their digits, and the step's text beside it, wrapped to
 * the width if one is given. A wrapped step keeps its badge level
 * with its first line.
 */
function checklistLayout(
  p: ChecklistProps,
  ctx: RenderContext,
): ChecklistLayout {
  const names = namesOf(p.steps, "s", "steps", CHECKLIST_RESERVED);
  const numberSize = p.size * 0.72;
  const widest = Math.max(
    ...p.steps.map((_, i) =>
      boxWidth(
        ctx.measure(
          label(String(i + 1), { size: numberSize, weight: "semibold" }),
        ),
      ),
    ),
  );
  const r = Math.max(p.size * 0.6, widest / 2 + p.size * 0.24);
  if (p.direction === "row") {
    return rundownLayout(p, ctx, names, r, numberSize);
  }
  const indent = 2 * r + p.size * 0.6;
  const least =
    indent +
    Math.max(...p.steps.map((s) => longestWord(stepText(s), p.size, ctx)));
  // A width narrower than the longest word would leave it hanging past
  // the rows' edge: the rows widen to hold it.
  const given = p.width === undefined ? undefined : Math.max(p.width, least);
  const maxWidth =
    given === undefined
      ? undefined
      : Math.max(p.size * 2, given - indent) + 1e-6;
  const line = boxHeight(ctx.measure(label("1", { size: p.size })));
  const mid = Math.max(r, line / 2);
  const texts = p.steps.map((step) => {
    const el = label(stepText(step), {
      key: "text",
      size: p.size,
      align: "left",
      ...(maxWidth === undefined ? {} : { maxWidth }),
    });
    return { el, box: ctx.measure(el) };
  });
  const width =
    given ?? indent + Math.max(...texts.map((t) => boxWidth(t.box)));
  let top = 0;
  const placed = texts.map(({ el, box }, i) => {
    const down = mid - line / 2;
    const height = Math.max(2 * r, down + boxHeight(box));
    const row = {
      name: names[i]!,
      top,
      height,
      badgeY: top - mid,
      text: topAt(el, -width / 2 + indent, top - down, ctx),
    };
    top -= height + p.gap;
    return row;
  });
  const height = -top - p.gap;
  const shift = height / 2;
  return {
    rows: placed.map((row) => ({
      name: row.name,
      x: 0,
      y: row.top - row.height / 2 + shift,
      width,
      height: row.height,
      badgeX: -width / 2 + r,
      badgeY: row.badgeY + shift,
      text: { ...row.text, at: [row.text.at![0], row.text.at![1] + shift] },
    })),
    width,
    height,
    least,
    r,
    numberSize,
    padX: p.size * 0.45,
    padY: Math.max(p.gap / 2, p.size * 0.15),
  };
}

/**
 * The steps left to right, as a rundown runs across a strip: each a
 * badge with its text beside it, the badges level, and the gap between
 * the highlight's reach at one step and at the next, so the highlight
 * never touches a neighbor. With a width, the steps share it equally,
 * their texts wrapping to fit, so the strip reads as even cells; a step
 * whose longest word needs more takes it, and the others narrow to pay
 * for it, so no text runs past its cell.
 */
function rundownLayout(
  p: ChecklistProps,
  ctx: RenderContext,
  names: readonly string[],
  r: number,
  numberSize: number,
): ChecklistLayout {
  const n = p.steps.length;
  const indent = 2 * r + p.size * 0.6;
  const padX = p.size * 0.45;
  const padY = p.size * 0.3;
  const spacing = p.gap + 2 * padX;
  const floors = p.steps.map(
    (s) => indent + longestWord(stepText(s), p.size, ctx),
  );
  const least = floors.reduce((s, w) => s + w, 0) + (n - 1) * spacing;
  const cells =
    p.width === undefined
      ? undefined
      : shareCells(p.width - (n - 1) * spacing, floors);
  const line = boxHeight(ctx.measure(label("1", { size: p.size })));
  const mid = Math.max(r, line / 2);
  const down = mid - line / 2;
  const texts = p.steps.map((step, i) => {
    const el = label(stepText(step), {
      key: "text",
      size: p.size,
      align: "left",
      ...(cells === undefined ? {} : { maxWidth: cells[i]! - indent + 1e-6 }),
    });
    return { el, box: ctx.measure(el) };
  });
  const widths = texts.map(
    ({ box }, i) => cells?.[i] ?? indent + boxWidth(box),
  );
  const heights = texts.map(({ box }) =>
    Math.max(2 * r, down + boxHeight(box)),
  );
  const width = widths.reduce((s, w) => s + w, 0) + (n - 1) * spacing;
  const height = Math.max(...heights);
  // The badges stand in a line along the top, each text's first line
  // level with its badge, as a wrapped step's is in a column.
  const top = height / 2;
  let left = -width / 2;
  const rows = texts.map(({ el }, i) => {
    const w = widths[i]!;
    const row: ChecklistRow = {
      name: names[i]!,
      x: left + w / 2,
      y: 0,
      width: w,
      height,
      badgeX: left + r,
      badgeY: top - mid,
      text: topAt(el, left + indent, top - down, ctx),
    };
    left += w + spacing;
    return row;
  });
  return { rows, width, height, least, r, numberSize, padX, padY };
}

export const Checklist = component({
  describe:
    'Numbered steps, as in a how-to, with the step under way highlighted and a check on each step done, all set by one number. "current" is the step under way (1 is the first, 0 before any, one past the last when all are done). Set "current" to move on: the highlight slides to the next row while the check draws in. The numbers sit in badges of one width, so they line up. Each step is a part, s1, s2, … (or its "name"), so "list.s3" can be focused, pulsed or connected to; a step may be "text" or {"text", "name"}. "width" wraps long steps. "direction": "row" runs the steps across in one strip, as a rundown or an agenda does, the highlight sliding along it; with a "width", they share it in equal cells, a cell widening where its longest word needs it.',
  props: checklistProps,
  arrivals: (props) => arrivalNames(props, "steps", "s"),
  render: (p, ctx) => {
    const g = checklistLayout(p, ctx);
    const n = g.rows.length;
    if (p.current < -1e-9 || p.current > n + 1 + 1e-9) {
      ctx.warn(
        `"current" is ${round(p.current)}, but there are ${n} steps; give 1 to ${n} for the step under way, ${n + 1} once all are done, or 0 before the first`,
        "current",
      );
    }
    const tall = g.height + 2 * g.padY;
    if (tall > ROOM_HEIGHT) {
      const size = Math.floor(p.size * (ROOM_HEIGHT / tall) * 100) / 100;
      ctx.warn(
        `its ${n} steps stand ${round(tall)} tall, more than the ${round(ROOM_HEIGHT)} the frame has above the captions; give "size": ${size}, or split the steps across two Checklists`,
        "steps",
      );
    }
    const wide = g.width + 2 * g.padX;
    if (wide > ROOM_WIDTH) {
      // Wrapping helps only down to the longest words; past them, only
      // a smaller size does. Everything across but the gaps grows with
      // the size.
      const gaps = p.direction === "row" ? (n - 1) * p.gap : 0;
      const words = g.least + 2 * g.padX;
      const size =
        Math.floor(
          p.size * ((ROOM_WIDTH - 0.1 - gaps) / (words - gaps)) * 100,
        ) / 100;
      const across = (s: number) => round(ROOM_WIDTH - 2 * s * 0.45 - 0.1);
      ctx.warn(
        words > ROOM_WIDTH - 0.1
          ? `its ${n} steps ${wide - words < 0.01 ? `need ${round(wide)} across, more than the frame's ${round(ROOM_WIDTH)}, even wrapped at every space` : `run ${round(wide)} wide, more than the frame's ${round(ROOM_WIDTH)}, and wrapped at every space they still need ${round(words)}`}, as their longest words do not wrap; give "size": ${size} with "width": ${across(size)}, shorten the steps${p.direction === "row" ? ', or run them down in a column ("direction": "column")' : ""}`
          : p.direction === "row"
            ? `its ${n} steps run ${round(wide)} wide, more than the frame's ${round(ROOM_WIDTH)}; give "width": ${across(p.size)} to share it out and wrap the steps, shorten them, or give a smaller "size"`
            : `it is ${round(wide)} wide, more than the frame's ${round(ROOM_WIDTH)}; give a "width" to wrap the longest steps`,
        p.width === undefined ? "steps" : "width",
      );
    } else if (p.width !== undefined && g.least > p.width + 1e-6) {
      ctx.warn(
        `"width" is ${round(p.width)}, but its steps' longest words, which do not wrap, need ${round(Math.ceil(g.least * 100) / 100)}, so it is drawn that wide; give "width": ${round(Math.ceil(g.least * 100) / 100)} or more, shorten the steps, or give a smaller "size"`,
        "width",
      );
    }
    const accent = p.color;
    const c = Math.min(n + 1, Math.max(0, p.current));
    // The highlight rides between the rows as `current` runs between
    // them, taking each row's size as it reaches it, and fades in
    // before the first step and out after the last.
    const at = Math.min(n, Math.max(1, c));
    const lo = Math.floor(at);
    const hi = Math.min(n, lo + 1);
    const f = at - lo;
    const a = g.rows[lo - 1]!;
    const b = g.rows[hi - 1]!;
    const cx = lerp(a.x, b.x, f);
    const cy = lerp(a.y, b.y, f);
    const ch = lerp(a.height, b.height, f) + 2 * g.padY;
    const cw = lerp(a.width, b.width, f) + 2 * g.padX;
    const out: Element[] = [
      {
        kind: "path",
        key: "highlight",
        d: P.rect(cx - cw / 2, cy - ch / 2, cw, ch, Math.min(0.14, ch / 2)),
        fill: tint(accent, 0.2),
        stroke: null,
        opacity: c < 1 ? c : c > n ? n + 1 - c : 1,
      },
    ];
    const stroke = Math.max(0.03, g.r * 0.09);
    g.rows.forEach((row, i) => {
      const s = stateOf(c, i + 1);
      const r = g.r;
      const x = row.badgeX;
      const check: PathElement = {
        kind: "path",
        key: "check",
        d: P.polyline([
          [x - r * 0.42, row.badgeY + r * 0.02],
          [x - r * 0.12, row.badgeY - r * 0.3],
          [x + r * 0.44, row.badgeY + r * 0.32],
        ]),
        color: "background",
        fill: null,
        width: Math.max(0.045, r * 0.17),
        cap: "round",
        join: "round",
      };
      out.push({
        kind: "group",
        key: row.name,
        children: [
          {
            kind: "path",
            key: "badge",
            d: P.circle(x, row.badgeY, r),
            color: stateColor(s, "gray", accent, p.done),
            fill: stateColor(s, PALETTE.background!, accent, p.done),
            width: stroke,
          },
          label(String(i + 1), {
            key: "number",
            size: g.numberSize,
            weight: "semibold",
            align: "center",
            valign: "middle",
            at: [x, row.badgeY],
            color: stateColor(s, "gray-light", "background", "background"),
            // The number makes way before the check draws in over it.
            opacity: clamp01(1 - s.past * 2.5),
          }),
          drawnTo(check, (s.past - 0.3) / 0.7),
          // A step done reads in full, as done, not grayed out as if it
          // were disabled: a finished list was all gray but its checks.
          { ...row.text, color: stateColor(s, "gray-light", "ink", "ink") },
        ],
      });
    });
    return out;
  },
  // The highlight's reach, so the box holds still whichever step it is on.
  bounds: (p, ctx) => {
    const g = checklistLayout(p, ctx);
    return [
      -g.width / 2 - g.padX,
      -g.height / 2 - g.padY,
      g.width / 2 + g.padX,
      g.height / 2 + g.padY,
    ];
  },
});

// ----- Scale ----------------------------------------------------------------

const stageSchema = z.union([
  z.string(),
  z.object({
    label: z.string(),
    /** The value where this stage ends; one past the last stage's end by default. */
    to: z.number().optional(),
    /**
     * The value where it starts, leaving a gap after the stage before it
     * in its row; where that one ends by default.
     */
    from: z.number().optional(),
    /** Its row: 0, the bar the marker stands on, and 1, 2, … above it. */
    row: z.number().int().min(0).max(4).optional(),
    color: colorSchema.optional(),
    name: nameSchema.optional(),
  }),
]);

const scaleProps = z.object({
  stages: z.array(stageSchema).min(1),
  value: z.number().optional(),
  /** Where the scale starts; the first stage's own "from", or 0. */
  from: z.number().optional(),
  lit: z.enum(["current", "reached"]).default("current"),
  label: z.string().optional(),
  /** The marker's value written by it: true, or "year" for BCE and CE. */
  readout: z.union([z.boolean(), z.literal("year")]).default(false),
  width: z.number().positive().default(9),
  /** The bar's thickness: 0.34, or 0.5 with rows, which hold their labels. */
  thickness: z.number().positive().optional(),
  /** The labels' size: 0.3, or 0.26 with rows, inside their bands. */
  size: z.number().positive().optional(),
  color: colorSchema.default("teal"),
  marker: colorSchema.default("ink"),
  numbers: z.boolean().default(false),
  unit: z.string().default(""),
});

type ScaleProps = z.infer<typeof scaleProps>;

const SCALE_RESERVED = ["marker", "numbers"];

/** The marker's pointer: how tall, and how far it stands off the bar. */
const POINTER = 0.24;
const POINTER_GAP = 0.05;

/** Room kept between two stage labels side by side. */
const LABEL_APART = 0.16;

/** Between one row of stages and the next above it. */
const ROW_GAP = 0.06;

/** Room kept each side of a label inside its stage's band. */
const INSIDE_PAD = 0.08;

/** A stage where it falls on the scale, in the scale's values. */
interface Placed {
  readonly label: string;
  readonly row: number;
  readonly start: number;
  readonly end: number;
  readonly color: string;
}

/**
 * The stages along the scale: each from where the stage before it in
 * its row ends, or its own "from", to its "to". The scale runs the way
 * its values do: down from "from" when the first "to" given is below
 * where its stage starts, as millions of years ago run to today, and up
 * otherwise. `start` is its value at the left end and `end` at the right.
 */
function scaleAxis(p: ScaleProps): {
  stages: Placed[];
  start: number;
  end: number;
  dir: 1 | -1;
  rows: number;
} {
  const objects = p.stages.map((stage) =>
    typeof stage === "string" ? { label: stage } : stage,
  );
  const start = p.from ?? objects[0]!.from ?? 0;
  const first = objects.find((s) => s.to !== undefined);
  const dir: 1 | -1 =
    first !== undefined && first.to! < (first.from ?? start) ? -1 : 1;
  const last = new Map<number, { end: number; label: string }>();
  const stages = objects.map((s, i): Placed => {
    const row = s.row ?? 0;
    const prev = last.get(row);
    const after = prev?.end ?? start;
    const from = s.from ?? after;
    if (s.from !== undefined && dir * (from - after) < -1e-9) {
      throw new RenderError(
        prev === undefined
          ? `stage "${s.label}" starts at ${formatNumber(from)}, before the scale's start, "from": ${formatNumber(start)}; give the scale "from": ${formatNumber(from)}, or start the stage later`
          : `stage "${s.label}" starts at ${formatNumber(from)}, inside "${prev.label}", which runs to ${formatNumber(prev.end)} in the same row; start it where that one ends or later, or give it another "row"`,
        `stages[${i}].from`,
      );
    }
    const end = s.to ?? from + dir;
    if (!(dir * (end - from) > 0)) {
      const before =
        s.from !== undefined
          ? `its own "from", ${formatNumber(from)}`
          : prev === undefined
            ? `the scale's start, "from": ${formatNumber(start)}`
            : `where "${prev.label}" ends, ${formatNumber(prev.end)}`;
      const order =
        dir > 0
          ? 'each "to" larger than the one before'
          : `each "to" smaller than the one before, since the scale runs down from ${formatNumber(start)}`;
      throw new RenderError(
        `stage "${s.label}" ends at ${formatNumber(end)}, which is not past ${before}; list the stages in order, ${order}`,
        `stages[${i}].to`,
      );
    }
    last.set(row, { end, label: s.label });
    return {
      label: s.label,
      row,
      start: from,
      end,
      color: s.color ?? p.color,
    };
  });
  const ends = stages.map((s) => s.end);
  const rows = Math.max(...stages.map((s) => s.row)) + 1;
  for (let r = 0; r < rows; r++) {
    if (!stages.some((s) => s.row === r)) {
      const i = stages.findIndex((s) => s.row > r);
      throw new RenderError(
        `stage "${stages[i]!.label}" is in row ${stages[i]!.row}, but no stage is in row ${r}; number the rows from 0, the bar the marker stands on, with none left empty`,
        `stages[${i}].row`,
      );
    }
  }
  return {
    stages,
    start,
    end: dir > 0 ? Math.max(...ends) : Math.min(...ends),
    dir,
    rows,
  };
}

interface ScaleLayout {
  readonly names: readonly string[];
  readonly stages: readonly Placed[];
  /** The scale's values at its left and right ends. */
  readonly start: number;
  readonly end: number;
  /** Each stage's ends across the drawing. */
  readonly x0s: readonly number[];
  readonly x1s: readonly number[];
  readonly x: (v: number) => number;
  /** The middle of each row of bands, from row 0 up. */
  readonly rowY: (row: number) => number;
  readonly thickness: number;
  /** The labels' size. */
  readonly size: number;
  /** The top of the highest row's bands. */
  readonly top: number;
  /** Whether stages sit in rows, their labels inside their bands. */
  readonly rowed: boolean;
  readonly texts: readonly TextElement[];
  /**
   * For each label moved out from under a stage too narrow to hold it,
   * the leader that runs to it from its stage; none for the others.
   */
  readonly leaders: readonly (readonly Vec[] | undefined)[];
  /** The labels in rows above the first that their stages cannot hold. */
  readonly hidden: readonly number[];
  /** The labels that stand inside their bands. */
  readonly inside: readonly number[];
  /** Whether the bands are too thin to hold a label at all. */
  readonly thin: boolean;
  /** How wide the moved labels' row is, when wider than the scale. */
  readonly overflow?: number;
  readonly numbers: readonly TextElement[];
  readonly markerLabel: TextElement | null;
  /** How tall the marker's readout of its value stands. */
  readonly readoutHeight: number;
  readonly bounds: Box;
}

/**
 * The stages laid along the bar, each as wide as the values it spans,
 * so a reading lands where it belongs however uneven the stages; their
 * labels under them, or inside them when the stages sit in rows, and
 * the numbers at their edges below the bar.
 */
function scaleLayout(p: ScaleProps, ctx: RenderContext): ScaleLayout {
  const axis = scaleAxis(p);
  const names = namesOf(
    p.stages,
    "s",
    "stages",
    axis.rows > 1 ? [...SCALE_RESERVED, "labels"] : SCALE_RESERVED,
  );
  const { stages } = axis;
  const lo = axis.start;
  const hi = axis.end;
  const rowed = axis.rows > 1;
  const thickness = p.thickness ?? (rowed ? 0.5 : 0.34);
  const size = p.size ?? (rowed ? 0.26 : 0.3);
  const x = (v: number) => -p.width / 2 + ((v - lo) / (hi - lo)) * p.width;
  const x0s = stages.map((s) => x(s.start));
  const x1s = stages.map((s) => x(s.end));
  const half = thickness / 2;
  const rowY = (row: number) => row * (thickness + ROW_GAP);
  const top = rowY(axis.rows - 1) + half;
  let below = -half - 0.12;
  let numbers: TextElement[] = [];
  if (p.numbers) {
    const small = size * 0.82;
    const edges: number[] = [];
    for (const v of stages.flatMap((s) => [s.start, s.end])) {
      if (!edges.includes(v)) {
        edges.push(v);
      }
    }
    edges.sort((a, b) => axis.dir * (a - b));
    // Each edge's value under it, but for one that would meet the one
    // kept before it: the scale's two ends are kept over the rest.
    const placed = edges.map((v, i) =>
      topAt(
        label(`${formatNumber(v)}${p.unit}`, {
          key: `n${i}`,
          size: small,
          align: "center",
        }),
        x(v),
        below,
        ctx,
      ),
    );
    const span = placed.map((el) => {
      const b = ctx.measure(el);
      return [b.x0, b.x1] as const;
    });
    const kept: number[] = [];
    placed.forEach((_, i) => {
      while (kept.length > 0) {
        const j = kept[kept.length - 1]!;
        if (span[i]![0] >= span[j]![1] + 0.08) {
          break;
        }
        if (i < placed.length - 1 || j === 0) {
          return;
        }
        kept.pop();
      }
      kept.push(i);
    });
    numbers.push(...kept.map((i) => placed[i]!));
    below -= boxHeight(ctx.measure(label("0", { size: small }))) + 0.04;
  }
  const mids = stages.map((_, i) => (x0s[i]! + x1s[i]!) / 2);
  let texts = stages.map((stage, i) =>
    topAt(
      label(stage.label, { key: "label", size, align: "center" }),
      mids[i]!,
      below,
      ctx,
    ),
  );
  const widths = texts.map((t) => boxWidth(ctx.measure(t)));
  const labeled = stages.flatMap((stage, i) =>
    stage.label.trim() === "" ? [] : [i],
  );
  let narrow: number[];
  const hidden: number[] = [];
  const inside: number[] = [];
  let thin = false;
  if (rowed) {
    // In rows, a label stands inside its stage's band when it fits. One
    // in row 0 that does not is set below the bar on a leader, as a
    // single bar's labels are; one in a row above has no room clear of
    // the bands, and is left out, with a warning.
    const tall = boxHeight(ctx.measure(texts[0]));
    const fits = (i: number) =>
      widths[i]! + 2 * INSIDE_PAD <= x1s[i]! - x0s[i]! &&
      tall <= thickness - 0.06;
    thin = tall > thickness - 0.06;
    texts = texts.map((t, i) =>
      fits(i) ? topAt(t, mids[i]!, rowY(stages[i]!.row) + tall / 2, ctx) : t,
    );
    inside.push(...labeled.filter(fits));
    narrow = labeled.filter((i) => !fits(i) && stages[i]!.row === 0);
    hidden.push(...labeled.filter((i) => !fits(i) && stages[i]!.row > 0));
  } else {
    // A label that would run into its neighbor's, its stage too narrow
    // to hold it, moves down a row, clear of the labels that stay, spread
    // along that row in the stages' order, and a leader runs to it from
    // its stage. So a stage only a hair wide still says what it is. Of
    // two labels that meet, the one that overhangs its stage more moves;
    // one that only reaches a little past its stage, or past the scale's
    // end, into room no other label wants, stays. A stage left unlabeled
    // on purpose, with "", takes no room and gets no leader to nothing. A
    // label that stays clears the leaders dropping past it from the row.
    const overhang = (i: number) => widths[i]! - (x1s[i]! - x0s[i]!);
    let staying = labeled;
    while (true) {
      const k = staying.findIndex(
        (i, n) =>
          n + 1 < staying.length &&
          mids[i]! + widths[i]! / 2 + LABEL_APART >
            mids[staying[n + 1]!]! - widths[staying[n + 1]!]! / 2,
      );
      const moved = labeled.filter((i) => !staying.includes(i));
      const crossed = staying.find((i) =>
        moved.some(
          (j) =>
            Math.abs(mids[j]! - mids[i]!) < widths[i]! / 2 + LABEL_APART / 2,
        ),
      );
      if (k < 0 && crossed === undefined) {
        break;
      }
      const [a, b] =
        k < 0 ? [crossed!, crossed!] : [staying[k]!, staying[k + 1]!];
      const moves = overhang(b) > overhang(a) ? b : a;
      staying = staying.filter((i) => i !== moves);
    }
    narrow = labeled.filter((i) => !staying.includes(i));
  }
  const leaders: (Vec[] | undefined)[] = stages.map(() => undefined);
  const across =
    narrow.reduce((sum, i) => sum + widths[i]!, 0) +
    LABEL_APART * Math.max(0, narrow.length - 1);
  if (narrow.length > 0) {
    const tall = boxHeight(ctx.measure(texts[0]));
    // With every label moved there is no row of them to clear.
    // Under rows, the labels hang further down, so the leaders fanning
    // out to them from neighboring stages slope apart.
    const row = rowed
      ? below - 0.45
      : narrow.length === stages.length
        ? below - 0.25
        : below - tall - 0.3;
    const centers = spreadRow(
      narrow.map((i) => mids[i]!),
      narrow.map((i) => widths[i]!),
      LABEL_APART,
      -p.width / 2,
      p.width / 2,
    );
    texts = texts.map((t, i) => {
      const k = narrow.indexOf(i);
      return k < 0 ? t : topAt(t, centers[k]!, row, ctx);
    });
    narrow.forEach((i, k) => {
      const from: Vec = [mids[i]!, -half - 0.04];
      const to: Vec = [centers[k]!, row + 0.05];
      const knee: Vec = [
        mids[i]!,
        rowed
          ? p.numbers
            ? below
            : from[1] - 0.08
          : Math.max(to[1] + 0.1, below - tall),
      ];
      leaders[i] =
        Math.abs(to[0] - from[0]) < 0.02 || knee[1] >= from[1]
          ? [from, to]
          : [from, knee, to];
    });
  }
  // A number a leader drops through is left out, rather than struck.
  numbers = numbers.filter((el) => {
    const b = ctx.measure(el);
    return !leaders.some(
      (l) =>
        l !== undefined && l[0]![0] >= b.x0 - 0.04 && l[0]![0] <= b.x1 + 0.04,
    );
  });
  let markerLabel: TextElement | null = null;
  if (p.value !== undefined && p.label !== undefined) {
    const el = label(p.label, {
      key: "label",
      size,
      weight: "semibold",
      align: "center",
      valign: "bottom",
      color: p.marker,
    });
    markerLabel = el;
  }
  const readoutHeight =
    p.value !== undefined && p.readout !== false
      ? boxHeight(ctx.measure(label("0", { size: size * 0.9 })))
      : 0;
  let bounds: Box = {
    x0: -p.width / 2,
    y0: -half,
    x1: p.width / 2,
    y1: top,
  };
  // A placed element's measure is where it stands.
  for (const el of [...texts, ...numbers]) {
    bounds = union(bounds, ctx.measure(el));
  }
  for (const l of leaders) {
    for (const [lx, ly] of l ?? []) {
      bounds = union(bounds, { x0: lx, y0: ly, x1: lx, y1: ly });
    }
  }
  if (p.value !== undefined) {
    // Room for the pointer and its label wherever the marker goes, so
    // the box holds still as it moves.
    const room =
      top +
      POINTER_GAP +
      POINTER +
      (markerLabel === null ? 0 : 0.08 + boxHeight(ctx.measure(markerLabel))) +
      (readoutHeight === 0 ? 0 : 0.08 + readoutHeight);
    bounds = union(bounds, {
      x0: bounds.x0,
      y0: bounds.y0,
      x1: bounds.x1,
      y1: room,
    });
  }
  return {
    names,
    stages,
    start: lo,
    end: hi,
    x0s,
    x1s,
    x,
    rowY,
    thickness,
    size,
    top,
    rowed,
    texts,
    leaders,
    hidden,
    inside,
    thin,
    ...(across > p.width + 1e-9 ? { overflow: across } : {}),
    numbers,
    markerLabel,
    readoutHeight,
    bounds,
  };
}

/**
 * Centers along a row for labels that want to stand at `wants`, in that
 * order, `gap` apart: each as near its want as the others allow, as a
 * least-squares fit of offsets that may not decrease, found exactly by
 * pooling adjacent violators. Then each is pushed in from lo and hi,
 * the ends of the scale, as far as it must; a row too long for them is
 * centered on them instead.
 */
function spreadRow(
  wants: readonly number[],
  widths: readonly number[],
  gap: number,
  lo: number,
  hi: number,
): number[] {
  const shift: number[] = [];
  let packed = 0;
  wants.forEach((_, i) => {
    if (i > 0) {
      packed += (widths[i - 1]! + widths[i]!) / 2 + gap;
    }
    shift.push(packed);
  });
  const blocks: { sum: number; count: number }[] = [];
  wants.forEach((w, i) => {
    blocks.push({ sum: w - shift[i]!, count: 1 });
    while (blocks.length > 1) {
      const last = blocks.at(-1)!;
      const prev = blocks.at(-2)!;
      if (prev.sum / prev.count <= last.sum / last.count) {
        break;
      }
      blocks.pop();
      prev.sum += last.sum;
      prev.count += last.count;
    }
  });
  const out: number[] = [];
  for (const b of blocks) {
    for (let k = 0; k < b.count; k++) {
      out.push(b.sum / b.count + shift[out.length]!);
    }
  }
  const n = out.length;
  const span = (i: number, j: number) => (widths[i]! + widths[j]!) / 2 + gap;
  if (shift[n - 1]! + (widths[0]! + widths[n - 1]!) / 2 > hi - lo) {
    const middle =
      (out[0]! - widths[0]! / 2 + out[n - 1]! + widths[n - 1]! / 2) / 2;
    return out.map((c) => c + (lo + hi) / 2 - middle);
  }
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(
      out[i]!,
      i === 0 ? lo + widths[0]! / 2 : out[i - 1]! + span(i - 1, i),
    );
  }
  for (let i = n - 1; i >= 0; i--) {
    out[i] = Math.min(
      out[i]!,
      i === n - 1 ? hi - widths[i]! / 2 : out[i + 1]! - span(i, i + 1),
    );
  }
  return out;
}

/**
 * The marker's value as its readout writes it: to the digits the
 * scale's length warrants, fixed, so the figures hold still as it runs,
 * with the unit; or, as a "year", 1046 BCE and 618 CE.
 */
function readoutText(p: ScaleProps, v: number, lo: number, hi: number): string {
  const range = Math.abs(hi - lo);
  const digits =
    range > 0 ? Math.min(3, Math.max(0, 2 - Math.floor(libm.log10(range)))) : 0;
  if (p.readout === "year") {
    const y = Math.round(v);
    const era = Math.min(lo, hi) < 0;
    return y < 0 ? `${-y} BCE${p.unit}` : `${y}${era ? " CE" : ""}${p.unit}`;
  }
  const text = v.toFixed(digits);
  return `${/^-0(\.0*)?$/.test(text) ? text.slice(1) : text}${p.unit}`;
}

export const Scale = component({
  describe:
    'Stages along one bar, such as runny → glossy → just set → dry, with a marker riding along them at "value", lighting the stage it is in. A stage is a label or {"label", "to"?, "from"?, "row"?, "color"?, "name"?}: "to" is the value where it ends, so stages of uneven length take uneven widths (each spans 1 by default, from "from"), and "value" may read a param to move the marker. The scale runs the way its values do: from 541 down to 0 when the first "to" is below "from", as millions of years ago run to today. A stage\'s own "from" leaves a gap before it; "row": 1 sets it on a bar above row 0, as eras over periods, labels inside their bands. "lit": "reached" lights every stage the value has reached, as a tracker does: seed, root, shoot, leaf. "label" names the marker, "readout": true writes its value ("year" for BCE and CE); "numbers": true writes the values at the edges, with "unit". Each stage is a part, s1, s2, … (or its "name"); "marker" is the marker, its anchor @node.marker.',
  props: scaleProps,
  render: (p, ctx) => {
    const g = scaleLayout(p, ctx);
    const half = g.thickness / 2;
    const lo = g.start;
    const hi = g.end;
    const least = Math.min(lo, hi);
    const most = Math.max(lo, hi);
    let mx: number | undefined;
    if (p.value !== undefined) {
      if (p.value < least - 1e-9 || p.value > most + 1e-9) {
        const before = (p.value - lo) * (hi - lo) < 0;
        ctx.warn(
          `"value" is ${formatNumber(p.value)}, outside the scale's ${formatNumber(lo)} to ${formatNumber(hi)}, so the marker stops at its ${before ? "start" : "end"}; widen the stages, or keep the value within them`,
          "value",
        );
      }
      mx = g.x(Math.min(most, Math.max(least, p.value)));
    }
    if (g.overflow !== undefined) {
      ctx.warn(
        `the stages' labels too wide for their stages, moved below them, need ${formatNumber(g.overflow)} across, more than the scale's width, so they reach past its ends; give "width": ${Math.ceil((g.overflow + 0.4) * 10) / 10}, or shorten them`,
        "stages",
      );
    }
    if (g.hidden.length > 0) {
      ctx.warn(
        g.thin
          ? `"thickness" ${formatNumber(g.thickness)} is too thin to hold labels of "size" ${formatNumber(g.size)} inside the bands of its rows, so the labels of the rows above row 0 are not drawn; give a larger "thickness", or a smaller "size"`
          : `the labels ${g.hidden.map((i) => `"${g.stages[i]!.label}"`).join(", ")} do not fit inside their stages in the rows above row 0, where there is no room clear of the bands, so they are not drawn; shorten them, give a larger "width", or put the finer stages in row 0, whose labels that do not fit are set below the bar`,
        "stages",
      );
    }
    // Whether a stage meets another in its row at its start or its end.
    const meets = (i: number, at: number) =>
      g.stages.some(
        (o, j) => j !== i && o.row === g.stages[i]!.row && o.end === at,
      );
    const meetsAfter = (i: number, at: number) =>
      g.stages.some(
        (o, j) => j !== i && o.row === g.stages[i]!.row && o.start === at,
      );
    // How lit each stage is. Near an edge between stages the light
    // passes from one to the next over a short stretch of travel, so
    // a marker crossing it hands the light on rather than flicking it.
    const fade = Math.min(0.3, ...g.x1s.map((v, i) => (v - g.x0s[i]!) / 2));
    const lit = g.stages.map((s, i) => {
      if (mx === undefined) {
        return 1;
      }
      const first = s.start === lo;
      const start = first ? 1 : clamp01((mx - g.x0s[i]!) / fade + 0.5);
      if (p.lit === "reached") {
        return first ? 1 : clamp01((mx - g.x0s[i]!) / fade + 1);
      }
      const end = s.end === hi ? 1 : clamp01((g.x1s[i]! - mx) / fade + 0.5);
      return start * end;
    });
    const out: Element[] = [];
    const texts: TextElement[] = [];
    const seam = Math.min(0.05, fade / 2);
    g.names.forEach((name, i) => {
      const s = g.stages[i]!;
      const left = meets(i, s.start);
      const right = meetsAfter(i, s.end);
      const x0 = g.x0s[i]! + (left ? seam / 2 : 0);
      const x1 = g.x1s[i]! - (right ? seam / 2 : 0);
      const y = g.rowY(s.row);
      // A label inside its band is dark on a lit band and light on an
      // unlit one, which reads in both themes; one on the page is ink.
      const fill = mix(tint(s.color, 0.32), s.color, lit[i]!);
      // A label inside its band is dark on a lit band and light on an
      // unlit one, which reads in both themes, haloed in the band's own
      // color, so the marker's needle passes behind its letters; one on
      // the page is ink.
      texts.push(
        g.hidden.includes(i)
          ? { ...g.texts[i]!, color: "gray", opacity: 0 }
          : g.inside.includes(i)
            ? {
                ...g.texts[i]!,
                color: mix("gray-light", "background", lit[i]!),
                halo: fill,
              }
            : { ...g.texts[i]!, color: mix("gray", "ink", lit[i]!) },
      );
      out.push({
        kind: "group",
        key: name,
        children: [
          {
            kind: "path",
            key: "band",
            d: pill(
              x0,
              y - half,
              x1,
              y + half,
              left ? 0 : half,
              right ? 0 : half,
            ),
            fill,
            stroke: null,
          },
          ...(g.rowed ? [] : [texts[i]!]),
          ...(g.leaders[i] === undefined
            ? []
            : [
                {
                  kind: "path" as const,
                  key: "leader",
                  d: P.polyline(g.leaders[i]),
                  color: "gray",
                  width: 0.02,
                  fill: null,
                },
              ]),
        ],
      });
    });
    if (g.numbers.length > 0) {
      out.push({
        kind: "group",
        key: "numbers",
        color: "gray-light",
        children: g.numbers,
      });
    }
    if (mx !== undefined) {
      const tip = g.top + POINTER_GAP;
      const w = POINTER * 0.6;
      const children: Element[] = [
        {
          kind: "path",
          key: "needle",
          d: P.polyline([
            [mx, -half - 0.06],
            [mx, g.top],
          ]),
          color: p.marker,
          width: 0.04,
          fill: null,
        },
        {
          kind: "path",
          key: "pointer",
          d: P.polyline(
            [
              [mx, tip],
              [mx - w, tip + POINTER],
              [mx + w, tip + POINTER],
            ],
            true,
          ),
          fill: p.marker,
          stroke: null,
        },
      ];
      // The texts keep within the scale's ends, as the marker nears them.
      const within = (el: TextElement) => {
        const b = ctx.measure(el);
        const reach = (b.x1 - b.x0) / 2;
        return Math.min(
          p.width / 2 - reach,
          Math.max(-p.width / 2 + reach, mx),
        );
      };
      let base = tip + POINTER + 0.08;
      if (g.readoutHeight > 0) {
        const el = label(readoutText(p, p.value!, lo, hi), {
          key: "readout",
          size: g.size * 0.9,
          align: "center",
          valign: "bottom",
          color: p.marker,
        });
        children.push({ ...el, at: [within(el), base] });
        base += g.readoutHeight + 0.08;
      }
      if (g.markerLabel !== null) {
        children.push({
          ...g.markerLabel,
          at: [within(g.markerLabel), base],
        });
      }
      out.push({ kind: "group", key: "marker", children });
    }
    if (g.rowed) {
      // In rows, the labels come after the marker, so it passes behind
      // them; each is still under its stage's name, "s3/label".
      out.push({
        kind: "group",
        key: "labels",
        children: g.names.map((name, i): Element => ({
          kind: "group",
          key: name,
          children: [texts[i]!],
        })),
      });
    }
    return out;
  },
  bounds: (p, ctx) => {
    const b = scaleLayout(p, ctx).bounds;
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p, ctx) => {
    const g = scaleLayout(p, ctx);
    const least = Math.min(g.start, g.end);
    const most = Math.max(g.start, g.end);
    const v = Math.min(most, Math.max(least, p.value ?? g.start));
    return {
      marker: [g.x(v), g.top],
      start: [-p.width / 2, 0],
      end: [p.width / 2, 0],
    };
  },
});

// ----- Timeline -------------------------------------------------------------

const eventSchema = z.object({
  /** When, as a number: a year (negative before the common era), or any unit. */
  date: z.number(),
  label: z.string(),
  /** The date as written, in place of the number: "c. 1500 BCE", "May 1968". */
  when: z.string().optional(),
  side: z.enum(["above", "below"]).optional(),
  name: nameSchema.optional(),
});

type TimelineEvent = z.infer<typeof eventSchema>;

const timelineProps = z.object({
  events: z.array(eventSchema).min(1),
  current: z.number().optional(),
  upcoming: z.enum(["hide", "show"]).default("hide"),
  spacing: z.enum(["time", "even"]).default("time"),
  breaks: z.array(z.tuple([z.number(), z.number()])).default([]),
  /**
   * The values at the axis's two ends, left then right: dates then lie
   * on its whole width, as a Scale's do, so the two line up.
   */
  range: z.tuple([z.number(), z.number()]).optional(),
  width: z.number().positive().default(13),
  size: z.number().positive().default(0.3),
  labelWidth: z.number().positive().default(2.4),
  color: colorSchema.default("blue"),
});

type TimelineProps = z.infer<typeof timelineProps>;

const TIMELINE_RESERVED = ["axis", "progress", "marker", "head"];

/** How far the first and last events stand in from the axis's ends. */
const INSET = 0.45;

/** The stretch of axis a break takes. */
const BREAK = 0.5;

/** The shortest stem, from the axis to an event's text. */
const STEM = 0.42;

/** Between one tier of an event's text and the next out. */
const TIER_GAP = 0.12;

/** The most tiers of text a side stacks before its labels may collide. */
const TIERS = 3;

/** Room kept between two events' texts side by side. */
const TEXT_APART = 0.18;

/** The closest two events' dots may sit before they read as one. */
const CROWDED = 0.22;

/** How far the axis's arrowhead reaches past a range's right end. */
const HEAD_PAST = 0.3;

interface TimelineEntry {
  readonly name: string;
  readonly x: number;
  readonly side: 1 | -1;
  /** The stem's reach from the axis, out to the text. */
  readonly stem: number;
  readonly date: TextElement;
  readonly label: TextElement;
}

interface TimelineLayout {
  readonly entries: readonly TimelineEntry[];
  /** The stretches of axis between breaks, as x ranges. */
  readonly pieces: readonly (readonly [number, number])[];
  /** Where each break's gap starts and ends. */
  readonly gaps: readonly (readonly [number, number])[];
  readonly collisions: readonly string[];
  readonly bounds: Box;
}

function dateText(e: TimelineEvent, era: boolean): string {
  if (e.when !== undefined) {
    return e.when;
  }
  const d = formatNumber(Math.abs(e.date));
  return e.date < 0 ? `${d} BCE` : era ? `${d} CE` : d;
}

/** Where each event's date falls along the axis, breaks cut out. */
function timelineXs(p: TimelineProps): {
  xs: number[];
  pieces: [number, number][];
  gaps: [number, number][];
} {
  const n = p.events.length;
  if (p.range !== undefined) {
    return rangeXs(p, p.range);
  }
  const x0 = -p.width / 2 + INSET;
  const x1 = p.width / 2 - INSET;
  const whole: [number, number][] = [[-p.width / 2, p.width / 2]];
  if (p.spacing === "even") {
    return {
      xs: p.events.map((_, i) => (n === 1 ? 0 : lerp(x0, x1, i / (n - 1)))),
      pieces: whole,
      gaps: [],
    };
  }
  const dates = p.events.map((e) => e.date);
  const lo = Math.min(...dates);
  const hi = Math.max(...dates);
  const breaks = [...p.breaks].sort((a, b) => a[0] - b[0]);
  breaks.forEach(([a, b], j) => {
    if (!(b > a)) {
      throw new RenderError(
        `the break [${formatNumber(a)}, ${formatNumber(b)}] must run from an earlier date to a later one`,
        `breaks[${j}]`,
      );
    }
    if (a <= lo || b >= hi) {
      throw new RenderError(
        `the break [${formatNumber(a)}, ${formatNumber(b)}] must lie between the first event, at ${formatNumber(lo)}, and the last, at ${formatNumber(hi)}`,
        `breaks[${j}]`,
      );
    }
    const prev = breaks[j - 1];
    if (prev !== undefined && a < prev[1]) {
      throw new RenderError(
        `the breaks [${formatNumber(prev[0])}, ${formatNumber(prev[1])}] and [${formatNumber(a)}, ${formatNumber(b)}] overlap; make them one`,
        `breaks[${j}]`,
      );
    }
    const inside = p.events.find((e) => e.date > a && e.date < b);
    if (inside !== undefined) {
      throw new RenderError(
        `the event "${inside.label}" at ${formatNumber(inside.date)} lies inside the break [${formatNumber(a)}, ${formatNumber(b)}], which cuts that stretch of time out; end the break before it or start it after`,
        `breaks[${j}]`,
      );
    }
  });
  // The stretches of time left, each as long on the axis as it lasts.
  const spans: [number, number][] = [];
  let start = lo;
  for (const [a, b] of breaks) {
    spans.push([start, a]);
    start = b;
  }
  spans.push([start, hi]);
  const total = spans.reduce((t, [a, b]) => t + (b - a), 0);
  const length = x1 - x0 - BREAK * breaks.length;
  if (length <= 0) {
    throw new RenderError(
      `a width of ${p.width} leaves no room for ${breaks.length} breaks; give a larger "width"`,
      "width",
    );
  }
  const pieces: [number, number][] = [];
  const gaps: [number, number][] = [];
  let cursor = x0;
  const starts = spans.map(([a, b]) => {
    const s = cursor;
    cursor += total === 0 ? 0 : ((b - a) / total) * length;
    pieces.push([s, cursor]);
    const at = cursor;
    cursor += BREAK;
    gaps.push([at, cursor]);
    return s;
  });
  gaps.pop();
  // The axis runs on past the first and last events to its own ends.
  pieces[0] = [-p.width / 2, pieces[0]![1]];
  pieces[pieces.length - 1] = [pieces[pieces.length - 1]![0], p.width / 2];
  const xs = dates.map((d) => {
    if (total === 0) {
      return 0;
    }
    const k = spans.findIndex(([, b]) => d <= b);
    const [a] = spans[k]!;
    return starts[k]! + ((d - a) / total) * length;
  });
  return { xs, pieces, gaps };
}

/**
 * Where each event's date falls on an axis given its two ends: the
 * whole width, with no inset, the way the range runs, as a Scale lays
 * its values, so a Timeline as wide as a Scale with its two ends as the
 * range puts each date under the same value on the Scale.
 */
function rangeXs(
  p: TimelineProps,
  [r0, r1]: readonly [number, number],
): { xs: number[]; pieces: [number, number][]; gaps: [number, number][] } {
  if (r0 === r1) {
    throw new RenderError(
      `the range [${formatNumber(r0)}, ${formatNumber(r1)}] has no length; give the values at the axis's left and right ends`,
      "range",
    );
  }
  if (p.breaks.length > 0) {
    throw new RenderError(
      'a "range" lays the dates to one scale across the whole axis, so it cuts nothing out; leave out "breaks", or the range',
      "breaks",
    );
  }
  if (p.spacing === "even") {
    throw new RenderError(
      'a "range" lays the dates to scale, and "spacing": "even" spaces them evenly; leave out one of them',
      "spacing",
    );
  }
  const lo = Math.min(r0, r1);
  const hi = Math.max(r0, r1);
  p.events.forEach((e, i) => {
    if (e.date < lo || e.date > hi) {
      throw new RenderError(
        `the event "${e.label}" at ${formatNumber(e.date)} lies outside the range [${formatNumber(r0)}, ${formatNumber(r1)}]; widen the range, or leave the event out`,
        `events[${i}].date`,
      );
    }
  });
  return {
    xs: p.events.map(
      (e) => -p.width / 2 + ((e.date - r0) / (r1 - r0)) * p.width,
    ),
    pieces: [[-p.width / 2, p.width / 2 + HEAD_PAST]],
    gaps: [],
  };
}

/**
 * The events along the axis, their texts alternating above and below
 * it. A text that would run into one already on its side goes out a
 * tier, on a longer stem, so close dates still read apart.
 */
function timelineLayout(p: TimelineProps, ctx: RenderContext): TimelineLayout {
  const names = namesOf(p.events, "e", "events", TIMELINE_RESERVED);
  const { xs, pieces, gaps } = timelineXs(p);
  const era = p.events.some((e) => e.date < 0 && e.when === undefined);
  const blocks = p.events.map((e, i) => {
    const date = label(dateText(e, era), {
      key: "date",
      size: p.size * 0.86,
      weight: "semibold",
      align: "center",
    });
    const text = label(e.label, {
      key: "label",
      size: p.size,
      align: "center",
      maxWidth: p.labelWidth,
    });
    const db = ctx.measure(date);
    const tb = ctx.measure(text);
    const width = Math.max(boxWidth(db), boxWidth(tb));
    const side: 1 | -1 =
      (e.side ?? (i % 2 === 0 ? "above" : "below")) === "above" ? 1 : -1;
    // The text keeps within the axis's ends.
    const room = Math.max(0, p.width / 2 - width / 2);
    const cx = Math.min(room, Math.max(-room, xs[i]!));
    return {
      date,
      text,
      dateHeight: boxHeight(db),
      height: boxHeight(db) + 0.04 + boxHeight(tb),
      width,
      side,
      cx,
    };
  });
  // Each text takes the first free place, nearest the axis first: its
  // own side, then, unless its side was given, the other side, then a
  // tier further out on each.
  const taken: Record<string, [number, number][]> = {};
  const owners: Record<string, number[]> = {};
  const collisions: string[] = [];
  const spans = blocks.map((b): [number, number] => [
    b.cx - b.width / 2,
    b.cx + b.width / 2,
  ]);
  const clear = (span: [number, number], key: string) =>
    (taken[key] ?? []).every(
      ([a, b]) => span[1] + TEXT_APART <= a || span[0] >= b + TEXT_APART,
    );
  const places = blocks.map((b, i) => {
    const span = spans[i]!;
    const sides: (1 | -1)[] =
      p.events[i]!.side === undefined ? [b.side, -b.side as 1 | -1] : [b.side];
    let place: { side: 1 | -1; tier: number } | undefined;
    for (let tier = 0; tier < TIERS && place === undefined; tier++) {
      const side = sides.find((s) => clear(span, `${s} ${tier}`));
      if (side !== undefined) {
        place = { side, tier };
      }
    }
    if (place === undefined) {
      place = { side: b.side, tier: TIERS - 1 };
      const other = taken[`${b.side} ${TIERS - 1}`]?.findIndex(
        ([a, z2]) => span[1] + TEXT_APART > a && span[0] < z2 + TEXT_APART,
      );
      const j = owners[`${b.side} ${TIERS - 1}`]?.[other ?? -1];
      collisions.push(
        `"${j === undefined ? "?" : p.events[j]!.label}" and "${p.events[i]!.label}"`,
      );
    }
    const key = `${place.side} ${place.tier}`;
    (taken[key] ??= []).push(span);
    (owners[key] ??= []).push(i);
    return place;
  });
  const tierHeight = (side: 1 | -1) =>
    Math.max(
      0,
      ...blocks.filter((_, i) => places[i]!.side === side).map((b) => b.height),
    );
  let bounds: Box = {
    x0: -p.width / 2,
    y0: -0.2,
    x1: p.width / 2 + (p.range === undefined ? 0 : HEAD_PAST),
    y1: 0.2,
  };
  const entries = blocks.map((b, i): TimelineEntry => {
    const { side, tier } = places[i]!;
    const stem = STEM + tier * (tierHeight(side) + TIER_GAP);
    const top = side === 1 ? stem + b.height : -stem;
    // The date keeps to the axis side of its label, above or below, so
    // the dates read along the axis in two rows.
    const labelTop = side === 1 ? top : top - b.dateHeight - 0.04;
    const dateTop = side === 1 ? stem + b.dateHeight : top;
    bounds = union(bounds, {
      x0: b.cx - b.width / 2,
      x1: b.cx + b.width / 2,
      y0: top - b.height,
      y1: top,
    });
    return {
      name: names[i]!,
      x: xs[i]!,
      side,
      stem,
      date: topAt(b.date, b.cx, dateTop, ctx),
      label: topAt(b.text, b.cx, labelTop, ctx),
    };
  });
  return { entries, pieces, gaps, collisions, bounds };
}

export const Timeline = component({
  describe:
    'Dated events along an axis, their labels alternating above and below it, with a marker on the event reached. Earlier ones are dimmed, and later ones hidden until reached ("upcoming": "show" to show them). Advance it one step a beat by setting "current" (1 is the first event): the marker slides on and the next event appears. Events are {"date", "label", "when"?, "side"?, "name"?}: "date" is a number (a year, negative for BCE), "when" writes it otherwise. The axis is to scale in time; "breaks": [[from, to]] cuts a long empty stretch out, drawn as a break mark, or "spacing": "even" spaces events evenly. "range": [left, right] lays the dates across its whole width between those values, either way, as a Scale lays its values: one as wide as a Scale, with the Scale\'s ends as its range, placed {"beside": "scale", "side": "below", "align": "start", "with": "scale.start"}, puts each date under the same value. Each event is a part, e1, e2, … (or its "name"); @node.marker is the marker.',
  props: timelineProps,
  arrivals: (props) => arrivalNames(props, "events", "e"),
  render: (p, ctx) => {
    const g = timelineLayout(p, ctx);
    const n = g.entries.length;
    const accent = p.color;
    if (
      p.current !== undefined &&
      (p.current < -1e-9 || p.current > n + 1e-9)
    ) {
      ctx.warn(
        `"current" is ${round(p.current)}, but there are ${n} events; give 1 to ${n} for the event reached, or 0 before the first`,
        "current",
      );
    }
    if (p.spacing === "even" && p.breaks.length > 0) {
      ctx.warn(
        'breaks cut time out of an axis drawn to scale, and "spacing": "even" draws none; leave out "breaks", or the spacing',
        "breaks",
      );
    }
    // In the order the axis runs: down, when a range says so.
    const dir = p.range !== undefined && p.range[1] < p.range[0] ? -1 : 1;
    const order = p.events.findIndex(
      (e, i) => i > 0 && dir * (e.date - p.events[i - 1]!.date) < 0,
    );
    if (order > 0) {
      ctx.warn(
        `its events are out of date order: "${p.events[order]!.label}" (${formatNumber(p.events[order]!.date)}) comes after "${p.events[order - 1]!.label}" (${formatNumber(p.events[order - 1]!.date)}); list them by date${dir < 0 ? ", from the range's left end to its right" : ""}, the order "current" counts them in`,
        "events",
      );
    } else if (p.spacing === "time" && p.range === undefined) {
      // Dots too close to tell apart: suggest cutting out the longest
      // empty stretch, which gives the rest of the axis to them.
      const close = g.entries.findIndex(
        (e, i) =>
          i > 0 &&
          e.x - g.entries[i - 1]!.x < CROWDED &&
          p.events[i]!.date !== p.events[i - 1]!.date,
      );
      if (close > 0) {
        let widest = 1;
        p.events.forEach((e, i) => {
          if (
            i > 0 &&
            e.date - p.events[i - 1]!.date >
              p.events[widest]!.date - p.events[widest - 1]!.date
          ) {
            widest = i;
          }
        });
        const a = p.events[widest - 1]!.date;
        const b = p.events[widest]!.date;
        const cut = [a + (b - a) * 0.05, b - (b - a) * 0.05].map((v) =>
          Math.round(v),
        );
        ctx.warn(
          `"${p.events[close - 1]!.label}" and "${p.events[close]!.label}" sit ${round(g.entries[close]!.x - g.entries[close - 1]!.x)} apart on the axis, too close to tell apart; cut the long stretch between ${formatNumber(a)} and ${formatNumber(b)} out with "breaks": [[${cut[0]}, ${cut[1]}]], or give "spacing": "even"`,
          "events",
        );
      }
    }
    if (g.collisions.length > 0) {
      ctx.warn(
        `the labels of ${g.collisions.join(", ")} run into each other even ${TIERS} tiers out; give a larger "width", a smaller "labelWidth", shorter labels, or "side" to move one across the axis`,
        "events",
      );
    }
    // The marker's place: on the event reached, sliding to the next as
    // "current" runs between them.
    const c =
      p.current === undefined ? undefined : Math.min(n, Math.max(0, p.current));
    const at = c === undefined ? 1 : Math.min(n, Math.max(1, c));
    const lo = Math.floor(at);
    const mx = lerp(
      g.entries[lo - 1]!.x,
      g.entries[Math.min(n, lo + 1) - 1]!.x,
      at - lo,
    );
    const out: Element[] = [];
    const head = 0.18;
    const tip = p.width / 2 + (p.range === undefined ? 0 : HEAD_PAST);
    const axis = (
      key: string,
      [a, b]: readonly [number, number],
    ): PathElement => ({
      kind: "path",
      key,
      d: P.polyline([
        [a, 0],
        [b, 0],
      ]),
      fill: null,
    });
    out.push({
      kind: "group",
      key: "axis",
      color: "gray",
      width: 0.04,
      children: [
        ...g.pieces.map((piece, j) =>
          axis(`a${j + 1}`, [
            piece[0],
            j === g.pieces.length - 1 ? piece[1] - head : piece[1],
          ]),
        ),
        {
          kind: "path",
          key: "head",
          d: P.polyline(
            [
              [tip, 0],
              [tip - head * 1.1, head * 0.5],
              [tip - head * 1.1, -head * 0.5],
            ],
            true,
          ),
          fill: "currentColor",
          stroke: null,
        },
        ...g.gaps.flatMap(([a, b], j): PathElement[] =>
          [a + 0.12, b - 0.12].map((x, k) => ({
            kind: "path",
            key: `break${j + 1}${k === 0 ? "a" : "b"}`,
            d: P.polyline([
              [x - 0.07, -0.16],
              [x + 0.07, 0.16],
            ]),
            fill: null,
          })),
        ),
      ],
    });
    if (c !== undefined) {
      // The time already told, along the axis up to the marker.
      const shown = c < 1 ? c : 1;
      out.push({
        kind: "group",
        key: "progress",
        color: accent,
        width: 0.06,
        opacity: shown,
        children: g.pieces.map((piece, j): PathElement => {
          const a = piece[0];
          const b = Math.min(piece[1], mx);
          return b <= a + 1e-6
            ? { ...axis(`p${j + 1}`, piece), opacity: 0 }
            : axis(`p${j + 1}`, [a, b]);
        }),
      });
    }
    g.entries.forEach((e, i) => {
      const k = i + 1;
      const s = c === undefined ? { on: 1, past: 0 } : stateOf(c, k);
      const reveal =
        c === undefined || p.upcoming === "show" ? 1 : clamp01(c - k + 1);
      const stem: PathElement = {
        kind: "path",
        key: "stem",
        d: P.polyline([
          [e.x, e.side * 0.1],
          [e.x, e.side * e.stem],
        ]),
        color: "gray-dark",
        width: 0.025,
        fill: null,
      };
      const text = clamp01(reveal * 2 - 1);
      out.push({
        kind: "group",
        key: e.name,
        children: [
          drawnTo(stem, clamp01(reveal * 2)),
          {
            kind: "path",
            key: "dot",
            d: P.circle(e.x, 0, 0.075),
            fill: stateColor(s, "gray-light", accent, "gray"),
            stroke: null,
            opacity: clamp01(reveal * 3),
          },
          {
            ...e.date,
            color: stateColor(s, "gray-light", light(accent), "gray"),
            opacity: text,
          },
          {
            ...e.label,
            color: stateColor(s, "gray-light", "ink", "gray"),
            opacity: text,
          },
        ],
      });
    });
    if (c !== undefined) {
      out.push({
        kind: "path",
        key: "marker",
        d: P.circle(mx, 0, 0.17),
        color: accent,
        width: 0.045,
        fill: null,
        opacity: c < 1 ? c : 1,
      });
    }
    return out;
  },
  // Every event's place, shown or not, so the box holds still as they appear.
  bounds: (p, ctx) => {
    const b = timelineLayout(p, ctx).bounds;
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p) => {
    const { xs } = timelineXs(p);
    const n = xs.length;
    const at = Math.min(n, Math.max(1, p.current ?? 1));
    const lo = Math.floor(at);
    return {
      marker: [lerp(xs[lo - 1]!, xs[Math.min(n, lo + 1) - 1]!, at - lo), 0],
    };
  },
});

// ----- Bar ------------------------------------------------------------------

const pieceSchema = z.object({
  value: z.number(),
  label: z.string().optional(),
  color: colorSchema.optional(),
  name: nameSchema.optional(),
});

const barSchema = z.object({
  value: z.number().optional(),
  stack: z.array(pieceSchema).min(1).optional(),
  label: z.string().optional(),
  color: colorSchema.optional(),
  name: nameSchema.optional(),
  /**
   * Whether the bar shows, or how much, from 0 to 1, often read from a
   * param: hidden, it keeps its place, so the chart holds still as bars
   * come and go.
   */
  show: z.union([z.boolean(), z.number()]).optional(),
});

const thresholdSchema = z.object({
  value: z.number(),
  label: z.string().optional(),
  color: colorSchema.optional(),
});

/**
 * A threshold, as Bar and UnitChart take it: a value, {"value",
 * "label"?, "color"?}, or a list of those. One shape across components,
 * so it is learned once.
 */
export const thresholdProp = z.union([
  z.number(),
  thresholdSchema,
  z.array(thresholdSchema).min(1),
]);

export type Threshold = z.infer<typeof thresholdSchema>;

/** A threshold prop as the list it stands for. */
export function thresholdList(
  t: z.infer<typeof thresholdProp> | undefined,
): readonly Threshold[] {
  return t === undefined
    ? []
    : typeof t === "number"
      ? [{ value: t }]
      : Array.isArray(t)
        ? t
        : [t];
}

/** How a threshold's line is drawn, where its color is not given. */
export const THRESHOLD_STYLE = {
  color: "orange",
  width: 0.035,
  dash: [0.16, 0.1],
} as const;

const barProps = z.object({
  bars: z.array(barSchema).min(1),
  max: z.number(),
  min: z.number().default(0),
  baseline: z.number().optional(),
  threshold: thresholdProp.optional(),
  height: z.number().positive().default(4),
  barWidth: z.number().positive().default(1.2),
  gap: z.number().nonnegative().default(0.8),
  step: z.number().positive().optional(),
  axis: z.boolean().default(true),
  values: z.boolean().default(true),
  size: z.number().positive().default(0.3),
  color: colorSchema.default("blue"),
});

type BarProps = z.infer<typeof barProps>;

const BAR_RESERVED = ["axis", "baseline", "threshold"];

/** Colors for a stack's pieces in turn, after its bar's own. */
const STACK_COLORS = ["blue", "teal", "purple", "orange", "pink", "green"];

/** A tick step that gives the scale about five intervals: 1, 2 or 5 times a power of ten. */
function tickStep(span: number): number {
  const raw = span / 5;
  const p = libm.pow(10, Math.floor(libm.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

interface BarPiece {
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly color: string;
  readonly label: string | undefined;
}

interface BarColumn {
  readonly name: string;
  readonly x: number;
  readonly total: number;
  readonly color: string;
  readonly pieces: readonly BarPiece[];
  readonly label: string | undefined;
}

interface BarLayout {
  readonly columns: readonly BarColumn[];
  readonly y: (v: number) => number;
  readonly base: number;
  /** The plot's width, from the axis at its left, which sits at x0. */
  readonly x0: number;
  readonly plot: number;
  readonly thresholds: readonly Threshold[];
  readonly bounds: Box;
}

function barLayout(p: BarProps, ctx: RenderContext): BarLayout {
  if (!(p.max > p.min)) {
    throw new RenderError(
      `"max" (${formatNumber(p.max)}) must be larger than "min" (${formatNumber(p.min)})`,
      "max",
    );
  }
  const names = namesOf(p.bars, "b", "bars", BAR_RESERVED);
  const base = Math.min(p.max, Math.max(p.min, p.baseline ?? 0));
  const y = (v: number) =>
    -p.height / 2 + ((v - p.min) / (p.max - p.min)) * p.height;
  const pad = Math.max(0.35, p.gap / 2);
  const n = p.bars.length;
  const plot = 2 * pad + n * p.barWidth + (n - 1) * p.gap;
  const x0 = -plot / 2;
  const pieceNames = new Set<string>(names);
  const columns = p.bars.map((bar, i): BarColumn => {
    const name = names[i]!;
    if ((bar.value === undefined) === (bar.stack === undefined)) {
      throw new RenderError(
        `give the bar either a "value" or a "stack" of contributions, not ${bar.value === undefined ? "neither" : "both"}`,
        `bars[${i}]`,
      );
    }
    const color = bar.color ?? p.color;
    const x = x0 + pad + i * (p.barWidth + p.gap) + p.barWidth / 2;
    const pieces: BarPiece[] = [];
    let total = base;
    const stack = bar.stack ?? [{ value: bar.value! - base }];
    stack.forEach((piece, k) => {
      const own = "name" in piece ? piece.name : undefined;
      const pieceName =
        bar.stack === undefined ? "fill" : (own ?? `${name}_${k + 1}`);
      if (bar.stack !== undefined) {
        if (pieceNames.has(pieceName) || BAR_RESERVED.includes(pieceName)) {
          throw new RenderError(
            `two pieces are named "${pieceName}"; give each its own "name"`,
            `bars[${i}].stack[${k}].name`,
          );
        }
        pieceNames.add(pieceName);
      }
      const from = total;
      total += piece.value;
      pieces.push({
        name: pieceName,
        from,
        to: total,
        color:
          ("color" in piece ? piece.color : undefined) ??
          (bar.stack === undefined || k === 0
            ? color
            : STACK_COLORS[
                (STACK_COLORS.indexOf(color) + k + STACK_COLORS.length) %
                  STACK_COLORS.length
              ]!),
        label: "label" in piece ? piece.label : undefined,
      });
    });
    return { name, x, total, color, pieces, label: bar.label };
  });
  const thresholds = thresholdList(p.threshold);
  // The box, whatever the values: the scale, its numbers, the labels
  // under it, the room a value takes over the top, and labels beside
  // the last bar's pieces, so the node holds still as the bars move.
  let bounds: Box = {
    x0,
    y0: y(p.min),
    x1: x0 + plot,
    y1: y(p.max) + (p.values ? p.size * 1.4 : 0),
  };
  if (p.axis) {
    const step = p.step ?? tickStep(p.max - p.min);
    const widest = Math.max(
      ...ticksOf(p.min, p.max, step).map((v) =>
        boxWidth(ctx.measure(label(formatNumber(v), { size: p.size * 0.82 }))),
      ),
    );
    bounds = union(bounds, { ...bounds, x0: x0 - 0.2 - widest });
  }
  if (columns.some((c) => c.label !== undefined)) {
    const h = boxHeight(ctx.measure(label("Ag", { size: p.size })));
    bounds = union(bounds, { ...bounds, y0: y(p.min) - 0.16 - h });
  }
  if (p.values && base > p.min) {
    bounds = union(bounds, { ...bounds, y0: bounds.y0 - p.size * 1.4 });
  }
  // Threshold labels stand past the right end of their lines, clear
  // of the bars and their values.
  const beside = Math.max(
    0,
    ...thresholds.map((t) =>
      t.label === undefined
        ? 0
        : 0.12 + boxWidth(ctx.measure(label(t.label, { size: p.size * 0.9 }))),
    ),
  );
  if (beside > 0) {
    bounds = union(bounds, { ...bounds, x1: x0 + plot + beside });
  }
  return { columns, y, base, x0, plot, thresholds, bounds };
}

function ticksOf(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (
    let v = Math.ceil(min / step - 1e-9) * step;
    v <= max + step * 1e-9 && out.length < 50;
    v += step
  ) {
    out.push(Math.round(v / step) * step);
  }
  return out;
}

export const Bar = component({
  describe:
    'Bars against a scale from "min" to "max", for a quantity and its floor. Each bar grows from the baseline to its "value", or stacks contributions, "stack": [{"value", "label"?, "color"?}], one on another, as size + 2·index. "threshold" draws a dashed line across at a value, {"value", "label"?, "color"?} to label it, or a list of them. A value may read a param, and the bar rises and falls with it. "show" on a bar (true, false, or 0 to 1, often from a param) fades it in its place. Each bar is a part, b1, b2, … (or its "name"), and each stacked piece b1_1, b1_2, … (or its "name"); @node.b1Top is the top of a bar.',
  props: barProps,
  render: (p, ctx) => {
    const g = barLayout(p, ctx);
    const out: Element[] = [];
    const clip = (v: number) => Math.min(p.max, Math.max(p.min, v));
    const outside = g.columns.find(
      (c) => c.total > p.max + 1e-9 || c.total < p.min - 1e-9,
    );
    if (outside !== undefined) {
      ctx.warn(
        `bar "${outside.label ?? outside.name}" reaches ${formatNumber(outside.total)}, outside the scale's ${formatNumber(p.min)} to ${formatNumber(p.max)}, so it is cut off at the ${outside.total > p.max ? "top" : "bottom"}; widen "min" and "max" to hold every value the bar takes`,
        "bars",
      );
    }
    if (p.axis) {
      const step = p.step ?? tickStep(p.max - p.min);
      const ticks = ticksOf(p.min, p.max, step);
      out.push({
        kind: "group",
        key: "axis",
        color: "gray",
        children: [
          {
            kind: "path",
            key: "line",
            d: P.polyline([
              [g.x0, g.y(p.min)],
              [g.x0, g.y(p.max)],
            ]),
            width: 0.03,
            fill: null,
          },
          ...ticks.flatMap((v, i): Element[] => [
            {
              kind: "path",
              key: `tick${i}`,
              d: P.polyline([
                [g.x0 - 0.08, g.y(v)],
                [g.x0, g.y(v)],
              ]),
              width: 0.025,
              fill: null,
            },
            label(formatNumber(v), {
              key: `n${i}`,
              size: p.size * 0.82,
              align: "right",
              valign: "middle",
              color: "gray-light",
              at: [g.x0 - 0.16, g.y(v)],
            }),
          ]),
        ],
      });
    }
    const half = p.barWidth / 2;
    const labelHeight = boxHeight(ctx.measure(label("Ag", { size: p.size })));
    g.columns.forEach((col, i) => {
      const children: Element[] = [];
      const stacked = p.bars[i]!.stack !== undefined;
      col.pieces.forEach((piece, k) => {
        const a = g.y(clip(piece.from));
        const b = g.y(clip(piece.to));
        const lo = Math.min(a, b);
        const h = Math.abs(b - a);
        const shape: PathElement = {
          kind: "path",
          key: stacked ? "fill" : piece.name,
          d: P.rect(col.x - half, lo, p.barWidth, Math.max(h, 1e-4), 0.03),
          fill: tint(piece.color, 0.3),
          color: piece.color,
          width: 0.025,
          // A piece with no height draws nothing, but stays the same mark.
          opacity: h < 1e-4 ? 0 : 1,
        };
        if (!stacked) {
          children.push(shape);
          return;
        }
        const parts: Element[] = [shape];
        if (piece.label !== undefined) {
          const inside = label(piece.label, {
            key: "label",
            size: p.size * 0.9,
            align: "center",
            valign: "middle",
            color: "ink",
            at: [col.x, lo + h / 2],
          });
          const w = boxWidth(ctx.measure(inside));
          if (w > p.barWidth - 0.1) {
            ctx.warn(
              `the label "${piece.label}" of bar "${col.label ?? col.name}" is wider than the bar, ${p.barWidth}; give "barWidth": ${Math.ceil((w + 0.2) * 10) / 10}, or a shorter label`,
              "bars",
            );
          }
          // A piece too thin for its label lets it fade, rather than
          // the label spilling over its neighbors, and it returns as
          // the piece grows: a value that moves passes through both.
          parts.push({
            ...inside,
            opacity: clamp01((h - labelHeight * 0.85) / (labelHeight * 0.25)),
          });
        }
        children.push({ kind: "group", key: piece.name, children: parts });
      });
      if (p.values) {
        const up = col.total >= g.base;
        const end = g.y(clip(col.total));
        children.push(
          label(formatNumber(col.total), {
            key: "value",
            size: p.size,
            align: "center",
            valign: up ? "bottom" : "top",
            color: light(col.color),
            at: [col.x, end + (up ? 0.08 : -0.08)],
          }),
        );
      }
      if (col.label !== undefined) {
        children.push(
          label(col.label, {
            key: "label",
            size: p.size,
            align: "center",
            valign: "top",
            color: "gray-light",
            at: [col.x, g.y(p.min) - 0.16],
          }),
        );
      }
      const show = p.bars[i]!.show;
      const opacity =
        show === undefined || show === true
          ? 1
          : show === false || !Number.isFinite(show)
            ? 0
            : clamp01(show);
      out.push({
        kind: "group",
        key: col.name,
        ...(opacity < 1 ? { opacity } : {}),
        children,
      });
    });
    out.push({
      kind: "path",
      key: "baseline",
      d: P.polyline([
        [g.x0, g.y(g.base)],
        [g.x0 + g.plot, g.y(g.base)],
      ]),
      color: "gray-light",
      width: 0.035,
      fill: null,
    });
    g.thresholds.forEach((t, j) => {
      const color = t.color ?? THRESHOLD_STYLE.color;
      const ty = g.y(clip(t.value));
      const children: (Element | null)[] = [
        {
          kind: "path",
          key: "line",
          d: P.polyline([
            [g.x0, ty],
            [g.x0 + g.plot, ty],
          ]),
          color,
          width: THRESHOLD_STYLE.width,
          dash: THRESHOLD_STYLE.dash,
          fill: null,
        },
        t.label === undefined
          ? null
          : label(t.label, {
              key: "label",
              size: p.size * 0.9,
              align: "left",
              valign: "middle",
              color: light(color),
              at: [g.x0 + g.plot + 0.12, ty],
            }),
      ];
      out.push({
        kind: "group",
        key: g.thresholds.length === 1 ? "threshold" : `threshold${j + 1}`,
        children: children.filter((e): e is Element => e !== null),
      });
    });
    return out;
  },
  bounds: (p, ctx) => {
    const b = barLayout(p, ctx).bounds;
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p, ctx) => {
    const g = barLayout(p, ctx);
    const clip = (v: number) => Math.min(p.max, Math.max(p.min, v));
    return Object.fromEntries(
      g.columns.map((c): [string, Vec] => [
        `${c.name}Top`,
        [c.x, g.y(clip(c.total))],
      ]),
    );
  },
});

// ----- Timer ----------------------------------------------------------------

const timerProps = z.object({
  progress: z.number().default(0),
  label: z.string().optional(),
  r: z.number().positive().default(0.7),
  color: colorSchema.default("blue"),
  size: z.number().positive().default(0.3),
});

export const Timer = component({
  describe:
    'A clock face for a wait, "let it sit a few minutes": a hand sweeps from the top, filling the face behind it, as "progress" runs 0 to 1. Set "progress" to 1 over the line that waits, {"set": "timer", "props": {"progress": 1}, "over": "line", "ease": "linear"}, so the sweep spans the line with no seconds in the beat. "label" goes under the face.',
  props: timerProps,
  render: (p, ctx) => {
    if (p.progress < -1e-9 || p.progress > 1 + 1e-9) {
      ctx.warn(
        `"progress" is ${round(p.progress)}; it runs from 0, the wait begun, to 1, the wait over`,
        "progress",
      );
    }
    const t = clamp01(p.progress);
    const r = p.r;
    // Clockwise from the top, as a clock's hand goes.
    const angle = Math.PI / 2 - t * 2 * Math.PI;
    const ticks: Element[] = Array.from({ length: 12 }, (_, i) => {
      const a = Math.PI / 2 - (i * Math.PI) / 6;
      const inner = r * (i % 3 === 0 ? 0.78 : 0.86);
      return {
        kind: "path",
        key: `tick${i}`,
        d: P.polyline([
          [inner * libm.cos(a), inner * libm.sin(a)],
          [r * 0.94 * libm.cos(a), r * 0.94 * libm.sin(a)],
        ]),
        width: i % 3 === 0 ? 0.035 : 0.022,
        fill: null,
      };
    });
    const sweep = new P.PathBuilder().moveTo(0, 0);
    if (t > 0) {
      P.arcSegments(sweep, 0, 0, r, r, Math.PI / 2, angle, false);
    }
    const hand: Vec = [r * 0.82 * libm.cos(angle), r * 0.82 * libm.sin(angle)];
    const done = clamp01((t - 0.97) / 0.03);
    const out: Element[] = [
      {
        kind: "path",
        key: "face",
        d: P.circle(0, 0, r),
        color: mix("gray", p.color, done),
        fill: tint(p.color, 0.08),
        width: 0.045,
      },
      {
        kind: "path",
        key: "sweep",
        d: t > 0 ? sweep.close().build() : P.circle(0, 0, r),
        fill: tint(p.color, 0.32),
        stroke: null,
        opacity: t > 0 ? 1 : 0,
      },
      { kind: "group", key: "ticks", color: "gray-light", children: ticks },
      {
        kind: "path",
        key: "hand",
        d: P.polyline([[0, 0], hand]),
        color: "ink",
        width: 0.05,
        cap: "round",
        fill: null,
      },
      {
        kind: "path",
        key: "hub",
        d: P.circle(0, 0, 0.06),
        fill: "ink",
        stroke: null,
      },
    ];
    if (p.label !== undefined) {
      out.push(
        topAt(
          label(p.label, {
            key: "label",
            size: p.size,
            align: "center",
            color: "gray-light",
          }),
          0,
          -r - 0.14,
          ctx,
        ),
      );
    }
    return out;
  },
});
