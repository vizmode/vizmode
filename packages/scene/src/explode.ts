/**
 * The exploded view: a group's parts drawn out of the assembly and laid
 * side by side in a grid, each flat and whole, as a manual shows the
 * bones of a skeleton or the pieces of a machine. A group given
 * `explode` moves each child from where it sits assembled toward its
 * own cell, so a param going from 0 to 1 takes the thing apart and back.
 *
 * The cells follow where the parts sit: the topmost parts take the top
 * row and each row runs left to right as its parts do, so pieces travel
 * short ways and seldom cross.
 */

import type { Element } from "./element.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, isEmpty, union } from "./geometry.ts";

/** How a group lays its children out apart; see `GroupElement.explode`. */
export interface Explode {
  /** 0 assembled, 1 laid out; in between, each part on its way. */
  readonly t: number;
  /** Parts per row; by default about as many rows as columns, a little wider. */
  readonly columns?: number;
  /** Room between cells, in the group's units; a fifth of a typical part by default. */
  readonly gap?: number;
  /** The grid's middle, in the group's units; by default the assembly's middle. */
  readonly at?: Vec;
  /**
   * The rows by the parts' keys, top first, each left to right, instead
   * of rows by where the parts sit: like parts together, as a sheet of
   * bones puts the skull and jaws in one row and the backbone in the
   * next. Each row is packed and centered on its own; parts left out
   * follow in rows of their own.
   */
  readonly rows?: readonly (readonly string[])[];
}

/**
 * The children of a group with `explode`, each moved `t` of the way
 * from where it sits to its cell, turning flat as it goes. `measure`
 * gives a child's box as drawn with no `at` and no `rotate`. A string
 * is what is wrong with the spec, for the author.
 */
export function exploded(
  children: readonly Element[],
  keys: readonly string[],
  spec: unknown,
  measure: (el: Element) => Box,
): Element[] | string {
  const given = typeof spec === "number" ? { t: spec } : spec;
  if (typeof given !== "object" || given === null || Array.isArray(given)) {
    return `explode is how far apart the parts are, 0 assembled to 1 laid out, or {t, columns?, gap?, at?, rows?}; got ${JSON.stringify(spec)}`;
  }
  const o = given as Partial<Record<keyof Explode, unknown>>;
  if (typeof o.t !== "number" || !Number.isFinite(o.t)) {
    return `explode needs "t", how far apart the parts are: 0 assembled, 1 laid out; got ${JSON.stringify(o.t)}`;
  }
  if (
    o.columns !== undefined &&
    !(Number.isInteger(o.columns) && (o.columns as number) >= 1)
  ) {
    return `explode "columns" is a whole number of parts per row, at least 1; got ${JSON.stringify(o.columns)}`;
  }
  if (
    o.gap !== undefined &&
    !(typeof o.gap === "number" && Number.isFinite(o.gap) && o.gap >= 0)
  ) {
    return `explode "gap" is the room between cells, a number 0 or more; got ${JSON.stringify(o.gap)}`;
  }
  if (o.at !== undefined && !isVec(o.at)) {
    return `explode "at" is the grid's middle, [x, y] in the group's units; got ${JSON.stringify(o.at)}`;
  }
  if (
    o.rows !== undefined &&
    !(
      Array.isArray(o.rows) &&
      o.rows.every(
        (r) => Array.isArray(r) && r.every((k) => typeof k === "string"),
      )
    )
  ) {
    return `explode "rows" lists rows of the parts' keys, top first, such as [["skull", "jaw"], ["v1", "v2"]]; got ${JSON.stringify(o.rows)}`;
  }
  const named = (o.rows as readonly (readonly string[])[] | undefined) ?? [];
  const unknown = named.flat().filter((k) => !keys.includes(k));
  if (unknown.length > 0) {
    return `explode "rows" names ${unknown.map((k) => `"${k}"`).join(", ")}, which the group does not hold; its parts are ${keys.map((k) => `"${k}"`).join(", ")}`;
  }
  const twice = named.flat().filter((k, i, all) => all.indexOf(k) !== i);
  if (twice.length > 0) {
    return `explode "rows" names ${twice.map((k) => `"${k}"`).join(", ")} more than once; each part takes one cell`;
  }
  const t = Math.min(1, Math.max(0, o.t));
  if (t === 0 || children.length === 0) {
    return [...children];
  }
  // Each part flat, where it would sit with no "at", and assembled.
  const parts = children.map((el, i) => {
    const { at: _at, rotate: _rotate, ...unplaced } = el;
    const flat = measure(unplaced);
    const at = el.at ?? [0, 0];
    // A turned part is measured as it sits; an unturned one is its
    // flat box moved, which spares measuring it twice.
    const placed =
      (el.rotate ?? 0) !== 0
        ? measure(el)
        : isEmpty(flat)
          ? flat
          : {
              x0: flat.x0 + at[0],
              y0: flat.y0 + at[1],
              x1: flat.x1 + at[0],
              y1: flat.y1 + at[1],
            };
    return { el, key: keys[i]!, i, flat, middle: middleOf(placed) };
  });
  const sizes = parts.map((p) =>
    isEmpty(p.flat)
      ? 0
      : Math.max(p.flat.x1 - p.flat.x0, p.flat.y1 - p.flat.y0),
  );
  const gap = o.gap ?? 0.2 * median(sizes);
  const byKey = new Map(parts.map((p) => [p.key, p]));
  // The parts no row names, top rows first and each row left to right,
  // as they sit.
  const rest = parts
    .filter((p) => !named.some((r) => r.includes(p.key)))
    .sort((a, b) => b.middle[1] - a.middle[1] || a.middle[0] - b.middle[0]);
  const columns = Math.min(
    Math.max(1, rest.length),
    (o.columns as number | undefined) ??
      Math.ceil(Math.sqrt(rest.length * 1.5)),
  );
  const loose = chunks(rest, columns).map((row) =>
    [...row].sort((a, b) => a.middle[0] - b.middle[0]),
  );
  const rows = [
    ...named.map((r) => r.map((k) => byKey.get(k)!)),
    ...loose,
  ].filter((r) => r.length > 0);
  // Rows the author names are packed each on its own, as their parts
  // differ; the rest share columns, a grid.
  const shared = Array.from({ length: columns }, (_, c) =>
    Math.max(0, ...loose.map((r) => width(r[c]?.flat))),
  );
  const widthsOf = (r: number): number[] =>
    r < named.length ? rows[r]!.map((p) => width(p.flat)) : shared;
  const heights = rows.map((r) => Math.max(0, ...r.map((p) => height(p.flat))));
  const span = (r: number, n: number) =>
    widthsOf(r)
      .slice(0, n)
      .reduce((a, b) => a + b, 0) +
    gap * (n - 1);
  const total = heights.reduce((a, b) => a + b, 0) + gap * (rows.length - 1);
  const assembled = parts.reduce(
    (b, p) =>
      isEmpty(p.flat)
        ? b
        : union(b, {
            x0: p.middle[0],
            y0: p.middle[1],
            x1: p.middle[0],
            y1: p.middle[1],
          }),
    EMPTY_BOX,
  );
  const center = o.at ?? middleOf(assembled);
  const cell = new Map<Element, Vec>();
  let y = center[1] + total / 2;
  rows.forEach((row, r) => {
    const h = heights[r]!;
    const widths = widthsOf(r);
    // Each row is centered: a full row of the grid spans the grid, and
    // a short last one sits under its middle.
    let x = center[0] - span(r, row.length) / 2;
    row.forEach((p, c) => {
      cell.set(p.el, [x + widths[c]! / 2, y - h / 2]);
      x += widths[c]! + gap;
    });
    y -= h + gap;
  });
  return parts.map(({ el, flat }) => {
    if (isEmpty(flat)) {
      return el;
    }
    const target = cell.get(el)!;
    const mid = middleOf(flat);
    const from = el.at ?? [0, 0];
    const to: Vec = [target[0] - mid[0], target[1] - mid[1]];
    const turn = el.rotate ?? 0;
    return {
      ...el,
      at: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t],
      rotate: turn * (1 - t),
    };
  });
}

function isVec(v: unknown): v is Vec {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    v.every((x) => typeof x === "number" && Number.isFinite(x))
  );
}

function middleOf(b: Box): Vec {
  return isEmpty(b) ? [0, 0] : [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function width(b: Box | undefined): number {
  return b === undefined || isEmpty(b) ? 0 : b.x1 - b.x0;
}

function height(b: Box | undefined): number {
  return b === undefined || isEmpty(b) ? 0 : b.y1 - b.y0;
}

function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    out.push(list.slice(i, i + size));
  }
  return out;
}

function median(values: readonly number[]): number {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  return v.length === 0 ? 0 : v[Math.floor(v.length / 2)]!;
}
