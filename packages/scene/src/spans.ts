/**
 * Spans: vertical bars in columns beside a Code panel, each running
 * from one line to another. A lifetime, a live range, a scope, a loan
 * in force, a register's occupants: a compiler or a memory model is
 * explained with these more than with anything else, and each was
 * hand-built as a Line whose ends read `@mir.l6.y`.
 *
 * A span from line a to line b covers both lines whole, from the top
 * of a's row to the bottom of b's, so a span of one line is one row
 * tall rather than nothing. Its ends may be fractional, which is where
 * an animated param or a blended set passes on its way, and the bar
 * then stops partway through a row, so a span grows and shrinks
 * smoothly. The bar is a stroke drawn from `from` toward `to`: added
 * with the "draw" style it grows the way its range is computed, which
 * is backward from the last use for a liveness analysis.
 *
 * A Spans node takes no place of its own. It reads where its Code
 * node's lines are and draws beside them, so it follows the code
 * wherever it is placed, scrolled or scaled.
 */

import { PALETTE } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box } from "./geometry.ts";
import * as P from "./path.ts";

/**
 * A name for a column or a segment, so "spans.L0" reaches it: a word,
 * with no dots or dashes for an expression to read as something else.
 */
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const nameSchema = z
  .string()
  .regex(
    NAME,
    'a name is letters, digits and "_", starting with a letter or "_", such as "L0" or "_2"',
  );

const segmentSchema = z.object({
  from: z.number(),
  to: z.number().optional(),
  color: z.string().optional(),
  name: nameSchema.optional(),
});

const columnSchema = z
  .object({
    label: z.string().optional(),
    name: nameSchema.optional(),
    from: z.number().optional(),
    to: z.number().optional(),
    /** Several ranges in one column, a register's occupants. */
    spans: z.array(segmentSchema).min(1).optional(),
    color: z.string().optional(),
  })
  .refine((c) => (c.from === undefined) !== (c.spans === undefined), {
    message:
      'give a column either "from" (and "to") for one range, or "spans": [{"from", "to"}, …] for several',
  })
  .refine((c) => c.spans === undefined || c.to === undefined, {
    message: '"to" goes with "from"; a column with "spans" gives each its own',
  });

type Column = z.infer<typeof columnSchema>;

const spansProps = z.object({
  /** The Code node whose lines the spans run along. */
  code: z.string(),
  columns: z.array(columnSchema).min(1),
  side: z.enum(["right", "left"]).default("right"),
  /** From the panel's edge to the middle of the first column. */
  gap: z.number().nonnegative().default(0.5),
  /** Between the middles of two columns; by default, room for the widest header. */
  spacing: z.number().positive().optional(),
  /** The bars' thickness. */
  width: z.number().positive().default(0.14),
  /** The headers' text size. */
  size: z.number().positive().default(0.26),
  /** A faint rail down each column, the length of the shown lines. */
  rails: z.boolean().default(true),
});

type SpansProps = z.infer<typeof spansProps>;

/** Colors given to columns in turn, when a column names none. */
const COLORS = ["gold", "teal", "orange", "blue", "purple", "green", "pink"];

/** The least room between the middles of two columns. */
const MIN_SPACING = 0.55;

/** Space kept between a bar's end and the edge of its row. */
const INSET = 0.05;

/** Space between the panel's top and the headers' baseline. */
const HEADER_GAP = 0.12;

/** A column's name: its own, its label when that is a name, or c1, c2, …. */
function columnName(c: { label?: unknown; name?: unknown }, i: number): string {
  if (typeof c.name === "string") {
    return c.name;
  }
  if (typeof c.label === "string" && NAME.test(c.label)) {
    return c.label;
  }
  return `c${i + 1}`;
}

export const Spans = component({
  describe:
    'Vertical bars in columns beside a Code node, each from one line to another: lifetimes, live ranges, scopes, loans in force, registers. code: the Code node\'s id; columns: [{"label": "_2", "from": 3, "to": 6, "color"?}], or a column holding several ranges, {"label": "rax", "spans": [{"from": 2, "to": 4}, {"from": 6, "to": 9, "color": "teal"}]}. A span covers its lines whole, from the top of "from" to the bottom of "to" (in either order; "to" defaults to "from"), and is drawn from "from" toward "to", so the "draw" style grows it the way the range is found. Ends may be expressions ({"$": "print ? 6 : 3"}) and fractional: an animated param grows and shrinks the bar smoothly. Each column has its label as a header above the panel. side: "right" (default) or "left"; gap: from the panel to the first column; spacing: between columns. Each column is keyed by its name: its "name", or its label when that is a name ("_2", "L0"), else c1, c2, …, so "spans.L0" can be focused, pulsed and connected to; a column\'s ranges are "L0_1", "L0_2" (or their "name"). Takes no place: it draws beside the code and follows it.',
  props: spansProps,
  nodeProps: ["code"],
  arrivals: (props) => {
    const columns = (props as { columns?: unknown } | undefined)?.columns;
    if (!Array.isArray(columns)) {
      return undefined;
    }
    return columns.map((c: unknown, i) =>
      columnName(
        typeof c === "object" && c !== null
          ? (c as Record<string, unknown>)
          : {},
        i,
      ),
    );
  },
  render: (p, ctx) => drawSpans(p, ctx),
});

/** The rows of the Code node's shown lines, read from its line parts. */
interface Rows {
  readonly first: number;
  readonly last: number;
  /** The middle of the first shown line, and the height of a line. */
  readonly top: number;
  readonly pitch: number;
  /** The panel, in scene space. */
  readonly panel: Box;
}

/**
 * Where the Code node's lines are. Its parts name each shown line,
 * "l12", as a box across the panel one line high; the lines are evenly
 * spaced, so the first and the pitch give every line, fractional ones
 * included, and lines scrolled out of view lie beyond the shown ones.
 */
function rowsOf(p: SpansProps, ctx: RenderContext): Rows | undefined {
  const info = ctx.nodeInfo(p.code);
  if (info === undefined) {
    // The evaluator has already said the node is missing.
    return undefined;
  }
  const lines = Object.entries(info.parts)
    .flatMap(([name, box]) => {
      const m = /^l(-?\d+)$/.exec(name);
      return m === null ? [] : [{ n: Number(m[1]), box }];
    })
    .sort((a, b) => a.n - b.n);
  const first = lines[0];
  const last = lines.at(-1);
  if (first === undefined || last === undefined) {
    throw new RenderError(
      `"${p.code}" has no numbered lines to run beside: Spans stands beside a Code node`,
      "code",
    );
  }
  const middle = (b: Box) => (b.y0 + b.y1) / 2;
  const pitch =
    last.n > first.n
      ? (middle(first.box) - middle(last.box)) / (last.n - first.n)
      : first.box.y1 - first.box.y0;
  return {
    first: first.n,
    last: last.n,
    top: middle(first.box),
    pitch,
    panel: info.box,
  };
}

/** A column's ranges, with their keys, colors and line numbers. */
interface Range {
  readonly key: string;
  readonly from: number;
  readonly to: number;
  readonly color: string;
  /** Where its prop is, for a message about it. */
  readonly prop: string;
}

function rangesOf(c: Column, name: string, color: string, i: number): Range[] {
  if (c.spans === undefined) {
    return [
      {
        key: "bar",
        from: c.from!,
        to: c.to ?? c.from!,
        color,
        prop: `columns[${i}]`,
      },
    ];
  }
  const seen = new Set<string>();
  return c.spans.map((s, k) => {
    const key = s.name ?? `${name}_${k + 1}`;
    if (seen.has(key)) {
      throw new RenderError(
        `two of the column's ranges are named "${key}"; give each its own "name"`,
        `columns[${i}].spans[${k}].name`,
      );
    }
    seen.add(key);
    return {
      key,
      from: s.from,
      to: s.to ?? s.from,
      color: s.color ?? color,
      prop: `columns[${i}].spans[${k}]`,
    };
  });
}

function drawSpans(p: SpansProps, ctx: RenderContext): Element[] {
  const rows = rowsOf(p, ctx);
  if (rows === undefined) {
    return [];
  }
  const right = p.side === "right";
  const headers = p.columns.map((c, i): TextElement => ({
    kind: "text",
    key: "label",
    text: c.label ?? "",
    font: "mono",
    size: p.size,
    align: "center",
    valign: "bottom",
    color: lightOf(c.color ?? COLORS[i % COLORS.length]!),
  }));
  const widest = Math.max(
    0,
    ...headers.map((h) => {
      if (h.text === "") {
        return 0;
      }
      const b = ctx.measure(h);
      return b.x1 - b.x0;
    }),
  );
  const spacing = p.spacing ?? Math.max(MIN_SPACING, widest + 0.2);
  if (p.spacing !== undefined && widest > p.spacing - 0.08) {
    ctx.warn(
      `the headers are up to ${widest.toFixed(2)} wide, more than the "spacing" of ${p.spacing} between columns, so they run into each other; leave "spacing" out to fit them, or shorten the labels`,
      "spacing",
    );
  }
  // The middle of a line's row, for any line, fractional or beyond
  // the shown ones; and the shown lines' extent, which bars stop at.
  const yOf = (n: number) => rows.top - (n - rows.first) * rows.pitch;
  const shownTop = yOf(rows.first) + rows.pitch / 2;
  const shownBottom = yOf(rows.last) - rows.pitch / 2;
  const names = new Set<string>();
  return p.columns.map((c, i): Element => {
    const name = columnName(c, i);
    if (names.has(name)) {
      throw new RenderError(
        `two columns are named "${name}"; give one of them a "name" of its own`,
        `columns[${i}]`,
      );
    }
    names.add(name);
    const color = c.color ?? COLORS[i % COLORS.length]!;
    const x = right
      ? rows.panel.x1 + p.gap + i * spacing
      : rows.panel.x0 - p.gap - i * spacing;
    const bars = rangesOf(c, name, color, i).map((r): Element => {
      for (const end of [r.from, r.to]) {
        if (!Number.isFinite(end)) {
          throw new RenderError(`a span's ends must be line numbers`, r.prop);
        }
      }
      // From the outer edge of the `from` row to the outer edge of the
      // `to` row, so both lines are covered whichever way it runs.
      const down = r.to >= r.from;
      const half = Math.max(0, rows.pitch / 2 - INSET - p.width / 2);
      const y0 = yOf(r.from) + (down ? half : -half);
      const y1 = yOf(r.to) - (down ? half : -half);
      const clip = (y: number) => Math.min(shownTop, Math.max(shownBottom, y));
      const a = clip(y0);
      const b = clip(y1);
      const outside = Math.abs(a - b) < 1e-9 && Math.abs(y0 - y1) > 1e-9;
      if (outside) {
        ctx.warn(
          `the span from line ${fmt(r.from)} to ${fmt(r.to)} lies outside the lines shown, ${rows.first} to ${rows.last}, so it is not drawn`,
          r.prop,
        );
      }
      return {
        kind: "path",
        key: r.key,
        d: P.polyline([
          [x, a],
          [x, b],
        ]),
        fill: null,
        stroke: r.color,
        width: p.width,
        cap: "round",
        ...(outside ? { opacity: 0 } : {}),
      };
    });
    const header = headers[i]!;
    // A faint rail down the shown lines, so a short bar still reads as
    // standing in its column, level with the lines it covers.
    const rail: Element = {
      kind: "path",
      key: "rail",
      d: P.polyline([
        [x, shownTop],
        [x, shownBottom],
      ]),
      fill: null,
      stroke: "gray-dark",
      width: 0.02,
    };
    return {
      kind: "group",
      key: name,
      children: [
        ...(p.rails ? [rail] : []),
        ...bars,
        ...(header.text === ""
          ? []
          : [{ ...header, at: [x, rows.panel.y1 + HEADER_GAP] as const }]),
      ],
    };
  });
}

/** The light tone of a palette hue, for text in that hue. */
function lightOf(color: string): string {
  return PALETTE[`${color}-light`] === undefined ? color : `${color}-light`;
}

function fmt(n: number): string {
  return String(Number(n.toFixed(2)));
}
