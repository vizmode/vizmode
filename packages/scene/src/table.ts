/**
 * Table: a header row and rows of cells, every cell, row and column
 * addressable. A comparison, a truth table, a schedule, the fields of
 * a record: sessions built these from Grids of Text, which neither
 * line their columns up by alignment nor wrap a long cell.
 *
 * Columns are as wide as their widest cell, and a table wider than its
 * room narrows its widest columns first, wrapping their cells, so a
 * long description wraps rather than pushing the table off the frame.
 * A column of numbers aligns right, and anything else left, unless its
 * column says otherwise.
 *
 * Rows are drawn as groups keyed row1, row2, …, each holding its cells
 * keyed c1, c2, …, so a focus on "table.row2" lights that row's own
 * marks. Columns ("table.col3") and cells ("table.r2c3") are parts by
 * their boxes, which a row or a column's rectangle holds exactly.
 */

import { PALETTE } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { mix } from "./draw.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import { FRAME_WIDTH } from "./geometry.ts";
import { EDGE_ROOM } from "./lint.ts";
import * as P from "./path.ts";

const cellSchema = z.union([
  z.string(),
  z.number(),
  z.object({
    text: z.union([z.string(), z.number()]),
    color: z.string().optional(),
    bold: z.boolean().optional(),
    /** A tint behind the cell, in this color: a status, a badge. */
    fill: z.string().optional(),
  }),
]);

const columnSchema = z.union([
  z.string(),
  z.object({
    label: z.string(),
    align: z.enum(["left", "center", "right"]).optional(),
    /** The column's width, which its cells wrap to. */
    width: z.number().positive().optional(),
  }),
]);

const tableProps = z.object({
  columns: z.array(columnSchema).min(1),
  rows: z.array(z.array(cellSchema)).default([]),
  size: z.number().positive().default(0.28),
  /**
   * The table's width; by default, its columns' natural widths, up to
   * the frame's; "fill" for the frame's width inside its edges.
   */
  width: z.union([z.number().positive(), z.literal("fill")]).optional(),
  /** Tints every other row, for long rows read across. */
  stripes: z.boolean().default(false),
  color: z.string().default("ink"),
  /** The color of the rules between rows. */
  line: z.string().default("gray-dark"),
  /** A band of this color behind the header, its words in ink. */
  header: z.string().optional(),
  /**
   * A panel in the background's color behind the whole table, so a
   * drawing beneath it does not show through its unstriped rows.
   */
  backing: z.boolean().default(false),
});

type TableProps = z.infer<typeof tableProps>;
type Cell = z.infer<typeof cellSchema>;

/** Space inside a cell, across and up and down. */
const PAD_X = 0.18;
const PAD_Y = 0.12;

/** The frame's width inside its edges: a table wider wraps its cells. */
const ROOM = FRAME_WIDTH - 2 * EDGE_ROOM;

type Align = "left" | "center" | "right";

interface Laid {
  readonly widths: readonly number[];
  readonly aligns: readonly Align[];
  /** Each row's height, the header's first, from the top down. */
  readonly heights: readonly number[];
  readonly width: number;
  readonly height: number;
  /** Each column's left edge and each row's top, from the table's center. */
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly texts: readonly (readonly TextElement[])[];
}

function cellText(c: Cell): string {
  if (typeof c === "string") {
    return c;
  }
  if (typeof c === "number") {
    return String(c);
  }
  return String(c.text);
}

/** Whether a cell reads as a number: 42, -3.5, 1,200, 12%, $4. */
function numeric(c: Cell): boolean {
  if (typeof c === "number") {
    return true;
  }
  const t = cellText(c).trim();
  return /^[-+−]?[$€£]?\d[\d,]*(\.\d+)?\s?(%|[a-zA-Zµ°]{0,3})$/.test(t);
}

function layOut(p: TableProps, ctx: RenderContext): Laid {
  const n = p.columns.length;
  const given = p.width === "fill" ? ROOM : p.width;
  p.rows.forEach((row, r) => {
    if (row.length > n) {
      throw new RenderError(
        `row ${r + 1} has ${row.length} cells, but the table has ${n} column${n === 1 ? "" : "s"}; give each row at most one cell per column`,
        `rows[${r}]`,
      );
    }
  });
  const label = (c: number) => {
    const col = p.columns[c]!;
    return typeof col === "string" ? col : col.label;
  };
  const header = (c: number, maxWidth?: number): TextElement => ({
    kind: "text",
    key: "text",
    text: label(c),
    size: p.size,
    weight: "semibold",
    color: p.header === undefined ? "gray-light" : "ink",
    ...(maxWidth === undefined ? {} : { maxWidth }),
  });
  const body = (r: number, c: number, maxWidth?: number): TextElement => {
    const cell = p.rows[r]![c] ?? "";
    const own = typeof cell === "object" ? cell : undefined;
    return {
      kind: "text",
      key: "text",
      text: cellText(cell),
      size: p.size,
      color: own?.color ?? p.color,
      ...(own?.bold === true ? { weight: "semibold" as const } : {}),
      ...(maxWidth === undefined ? {} : { maxWidth }),
    };
  };
  const width = (t: TextElement) => {
    if (t.text === "") {
      return 0;
    }
    const b = ctx.measure(t);
    return b.x1 - b.x0;
  };
  // The widest word in a column: it can wrap no narrower.
  const longestWord = (c: number) =>
    Math.max(
      0,
      ...[header(c), ...p.rows.map((_, r) => body(r, c))].flatMap((t) =>
        t.text
          .split(/\s+/)
          .filter((w) => w !== "")
          .map((w) => width({ ...t, text: w })),
      ),
    );
  const natural = p.columns.map((_, c) =>
    Math.max(width(header(c)), ...p.rows.map((_, r) => width(body(r, c)))),
  );
  const fixed = p.columns.map((col) =>
    typeof col === "string" ? undefined : col.width,
  );
  const widths = natural.map((w, c) => fixed[c] ?? w + 2 * PAD_X);
  const target =
    given ??
    Math.min(
      ROOM,
      widths.reduce((a, b) => a + b, 0),
    );
  // Narrow the widest free columns together until the table fits, none
  // below its longest word: a long description wraps first.
  const floor = p.columns.map((_, c) => longestWord(c) + 2 * PAD_X);
  let cramped = false;
  for (let guard = 0; guard < 200; guard++) {
    const total = widths.reduce((a, b) => a + b, 0);
    if (total <= target + 1e-6) {
      break;
    }
    const free = widths
      .map((w, c) => ({ w, c }))
      .filter(({ w, c }) => fixed[c] === undefined && w > floor[c]! + 1e-6);
    if (free.length === 0) {
      ctx.warn(
        `the table needs ${round(total)} across for its longest words, more than ${round(target)}; shorten its cells, give it a smaller "size", or fewer columns`,
        given === undefined ? "columns" : "width",
      );
      cramped = true;
      break;
    }
    const top = Math.max(...free.map((f) => f.w));
    const widest = free.filter((f) => f.w > top - 1e-6);
    const next = Math.max(
      ...free.filter((f) => f.w <= top - 1e-6).map((f) => f.w),
      ...widest.map((f) => floor[f.c]!),
    );
    const excess = total - target;
    const cut = Math.min(top - next, excess / widest.length);
    for (const { c } of widest) {
      widths[c] = Math.max(floor[c]!, widths[c]! - cut);
    }
  }
  // A widened table shares its spare room among its columns.
  const total = widths.reduce((a, b) => a + b, 0);
  if (given !== undefined && total < given) {
    const spare = (given - total) / n;
    for (let c = 0; c < n; c++) {
      widths[c] = widths[c]! + spare;
    }
  }
  const aligns = p.columns.map((col, c): Align => {
    const own = typeof col === "string" ? undefined : col.align;
    if (own !== undefined) {
      return own;
    }
    const cells = p.rows.map((row) => row[c]).filter((x) => x !== undefined);
    return cells.length > 0 && cells.every((x) => numeric(x))
      ? "right"
      : "left";
  });
  const wrapAt = (c: number) => widths[c]! - 2 * PAD_X + 1e-6;
  // Too narrow for its words is said already, and says more.
  if (!cramped) {
    wrappedCells(p, natural, fixed, wrapAt, header, body, width, ctx);
  }
  const texts = [
    p.columns.map((_, c) => header(c, wrapAt(c))),
    ...p.rows.map((_, r) => p.columns.map((_, c) => body(r, c, wrapAt(c)))),
  ];
  const heights = texts.map(
    (row) =>
      Math.max(
        p.size * 1.3,
        ...row.map((t) => {
          const b = ctx.measure({ ...t, text: t.text === "" ? "M" : t.text });
          return b.y1 - b.y0;
        }),
      ) +
      2 * PAD_Y,
  );
  const tableWidth = widths.reduce((a, b) => a + b, 0);
  const tableHeight = heights.reduce((a, b) => a + b, 0);
  const xs: number[] = [];
  let x = -tableWidth / 2;
  for (const w of widths) {
    xs.push(x);
    x += w;
  }
  const ys: number[] = [];
  let y = tableHeight / 2;
  for (const h of heights) {
    ys.push(y);
    y -= h;
  }
  return {
    widths,
    aligns,
    heights,
    width: tableWidth,
    height: tableHeight,
    xs,
    ys,
    texts,
  };
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Warns of the cells a table narrowed until their text wraps, naming
 * them, as a Box says its label wraps: a table set to fit the frame or
 * its "width" wraps its widest column first, and a row grown to two
 * lines by one long cell reads as a mistake unless meant. A column
 * given its own "width" wraps as its author chose, and is not told.
 * The fix is the width that holds every cell on one line, where the
 * frame has room for it, or else a smaller size or shorter cells.
 */
function wrappedCells(
  p: TableProps,
  natural: readonly number[],
  fixed: readonly (number | undefined)[],
  wrapAt: (c: number) => number,
  header: (c: number) => TextElement,
  body: (r: number, c: number) => TextElement,
  width: (t: TextElement) => number,
  ctx: RenderContext,
): void {
  const wrapped: string[] = [];
  p.columns.forEach((_, c) => {
    if (fixed[c] !== undefined) {
      return;
    }
    const at = wrapAt(c);
    const h = header(c);
    if (width(h) > at) {
      wrapped.push(`h${c + 1} ${JSON.stringify(h.text)}`);
    }
    p.rows.forEach((_, r) => {
      const t = body(r, c);
      if (width(t) > at) {
        wrapped.push(`r${r + 1}c${c + 1} ${JSON.stringify(t.text)}`);
      }
    });
  });
  if (wrapped.length === 0) {
    return;
  }
  const whole = natural.reduce(
    (sum, w, c) => sum + (fixed[c] ?? w + 2 * PAD_X),
    0,
  );
  const named =
    wrapped.length <= 3
      ? wrapped.join(", ")
      : `${wrapped.slice(0, 3).join(", ")} and ${wrapped.length - 3} more`;
  ctx.warn(
    `${wrapped.length === 1 ? "a cell wraps" : `${wrapped.length} cells wrap`} to fit the table's width: ${named}; ${whole <= ROOM + 1e-6 ? `a "width" of ${Math.ceil(whole * 10) / 10} keeps ${wrapped.length === 1 ? "it" : "each"} on one line, or shorten ${wrapped.length === 1 ? "it" : "them"}` : `the table needs ${round(whole)} across to keep ${wrapped.length === 1 ? "it" : "each"} on one line, more than the frame has, so shorten ${wrapped.length === 1 ? "it" : "them"}, or give the table a smaller "size"`}`,
    p.width === undefined ? "rows" : "width",
  );
}

export const Table = component({
  describe:
    'A table, its header in "columns" and its cells in "rows". A column is a heading ("Rust", or {"label", "align": left | center | right, "width"}), and "rows" lists rows of cells (a string, a number, or {"text", "color", "bold", "fill"}, fill a tint behind it, as a status badge). Columns are as wide as their widest cell; a table wider than the frame, or than its "width", narrows its widest columns, wrapping their cells; "width": "fill" spans the frame. A column of numbers aligns right, others left. Parts, for focus, pulse and Connectors: "table.header", "table.row2" (body rows counted from 1), "table.col3", "table.r2c3" (a cell), "table.h3" (a header cell). "stripes": true tints every other row; "header": a color bands the header; "backing": true sets the table on a panel of the background\'s color, so a drawing behind it does not show through. Each row can arrive on its own word.',
  props: tableProps,
  arrivals: (props) => {
    const rows = (props as { rows?: unknown } | undefined)?.rows;
    return Array.isArray(rows)
      ? ["header", ...rows.map((_, r) => `row${r + 1}`)]
      : undefined;
  },
  render: (p, ctx) => {
    const t = layOut(p, ctx);
    const rows = drawTable(p, t);
    // The panel goes first, beneath every row, and holds to the table's
    // box, so nothing it paints lies outside where the table is placed.
    return p.backing
      ? [
          {
            kind: "path",
            key: "backing",
            d: P.rect(-t.width / 2, -t.height / 2, t.width, t.height, 0.06),
            fill: "background",
            stroke: null,
          },
          ...rows,
        ]
      : rows;
  },
  bounds: (p, ctx) => {
    const t = layOut(p, ctx);
    return [-t.width / 2, -t.height / 2, t.width / 2, t.height / 2];
  },
  parts: (p, ctx) => {
    const t = layOut(p, ctx);
    const out: Record<string, [number, number, number, number]> = {};
    const top = t.height / 2;
    const bottom = -t.height / 2;
    t.heights.forEach((h, r) => {
      const y1 = t.ys[r]!;
      const name = r === 0 ? "header" : `row${r}`;
      out[name] = [-t.width / 2, y1 - h, t.width / 2, y1];
      t.widths.forEach((w, c) => {
        const x0 = t.xs[c]!;
        out[r === 0 ? `h${c + 1}` : `r${r}c${c + 1}`] = [
          x0,
          y1 - h,
          x0 + w,
          y1,
        ];
      });
    });
    t.widths.forEach((w, c) => {
      out[`col${c + 1}`] = [t.xs[c]!, bottom, t.xs[c]! + w, top];
    });
    return out;
  },
});

function drawTable(p: TableProps, t: Laid): Element[] {
  const x0 = -t.width / 2;
  const x1 = t.width / 2;
  return t.texts.map((row, r): Element => {
    const top = t.ys[r]!;
    const h = t.heights[r]!;
    const children: Element[] = [];
    if (r === 0 && p.header !== undefined) {
      children.push({
        kind: "path",
        key: "band",
        d: P.rect(x0, top - h, t.width, h, 0.06),
        fill: mix(p.header, PALETTE.background!, 0.62),
        stroke: null,
      });
    }
    if (p.stripes && r > 0 && r % 2 === 0) {
      children.push({
        kind: "path",
        key: "stripe",
        d: P.rect(x0, top - h, t.width, h, 0),
        fill: "#232323",
        stroke: null,
      });
    }
    // The rule above the row: heavier under the header.
    if (r > 0) {
      children.push({
        kind: "path",
        key: "rule",
        d: P.polyline([
          [x0, top],
          [x1, top],
        ]),
        fill: null,
        stroke: r === 1 ? "gray" : p.line,
        width: r === 1 ? 0.03 : 0.018,
      });
    }
    row.forEach((text, c) => {
      if (text.text === "") {
        return;
      }
      const align = t.aligns[c]!;
      const left = t.xs[c]! + PAD_X;
      const right = t.xs[c]! + t.widths[c]! - PAD_X;
      const cell = r === 0 ? undefined : p.rows[r - 1]![c];
      const fill = typeof cell === "object" ? cell.fill : undefined;
      children.push({
        kind: "group",
        key: `c${c + 1}`,
        children: [
          // A tint inside the cell, clear of the rules either side.
          ...(fill === undefined
            ? []
            : [
                {
                  kind: "path" as const,
                  key: "fill",
                  d: P.rect(
                    t.xs[c]! + 0.05,
                    top - h + 0.05,
                    t.widths[c]! - 0.1,
                    h - 0.1,
                    0.08,
                  ),
                  fill: mix(fill, PALETTE.background!, 0.62),
                  stroke: null,
                },
              ]),
          {
            ...text,
            align,
            valign: "top",
            at: [
              align === "left"
                ? left
                : align === "right"
                  ? right
                  : (left + right) / 2,
              top - PAD_Y,
            ],
          },
        ],
      });
    });
    return {
      kind: "group",
      key: r === 0 ? "header" : `row${r}`,
      children,
    };
  });
}
