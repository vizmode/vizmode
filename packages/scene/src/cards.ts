/**
 * What the drawings that are told on cards share: a title and a line
 * under it, cards, words, beads and arrows on them, how a part comes and
 * goes with a step, and the library's own animals borrowed and kept with
 * no more corners than the eye can tell.
 */

import { dots } from "./cell-geom.ts";
import { Cnidarian } from "./cnidarian.ts";
import type { Component } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { Insect } from "./insect.ts";
import { clamp } from "./kit.ts";
import * as P from "./path.ts";

const CARD = { fill: "#f3f1ec", rim: "#d8d4ca" } as const;
export const BEHIND = { container: false } as const;
export type Side = "left" | "center" | "right";
export const on = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.26,
  fill: string = INK,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
export const titled = (
  step: number,
  all: readonly string[],
  title: string,
): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word(
    "subtitle",
    all[Math.min(all.length - 1, Math.round(step))]!,
    [-7.45, 3.35],
    0.28,
    "left",
  ),
];
/** How plain something is that comes with a step: there once the step is under way. */
export const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
export const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
/** There from one step until another comes. */
export const during = (step: number, from: number, to: number): number =>
  Math.min(comes(step, from), leaves(step, to));
export const eased = (t: number): number => {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
};
export const lit = (
  key: string,
  k: number,
  els: readonly Element[],
): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
export type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
export const blocks = (
  key: string,
  all: readonly Box[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element[] =>
  all.length === 0
    ? []
    : [
        path(
          all.flatMap(([x0, y0, x1, y1]) => shut(box(x0, y0, x1, y1))),
          { key, fill, stroke: null, ...BEHIND, ...extra },
        ),
      ];
export const PAGE: Box = [-7.4, -3.2, 7.4, 2.95];
export const LEFT: Box = [-7.4, -3.2, -0.12, 2.95];
export const RIGHT: Box = [0.12, -3.2, 7.4, 2.95];
/** A wide card for a picture, and a narrow one beside it. */
export const WIDE: Box = [-7.4, -3.2, 2.6, 2.95];
export const SLIM: Box = [2.84, -3.2, 7.4, 2.95];
export const paper = (key: string, at: Box): Element =>
  group({ key }, [
    ...blocks("paper", [at], CARD.fill),
    path(shut(box(...at)), {
      key: "paperRim",
      fill: null,
      stroke: CARD.rim,
      width: 0.03,
    }),
  ]);
export const cards = (): Element[] => [
  paper("leftCard", LEFT),
  paper("rightCard", RIGHT),
];
export const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
export const grid = (
  n: number,
  wide: number,
  [x, y]: Vec,
  dx: number,
  dy = dx,
): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * dx,
    y - Math.floor(i / wide) * dy,
  ]);
/** Cards that take the place of others: the new ones come over the old, which stay until they are covered, so that no word is read on a half-gone card. */
export const swapped = (
  step: number,
  n: number,
  before: readonly Element[],
  after: readonly Element[],
): Element[] => {
  const k = clamp((step - n + 1) * 5);
  return [
    ...(k < 1 ? before : []),
    ...(k > 0.01 ? [group({ key: "cardsIn", opacity: k }, after)] : []),
  ];
};
/** A line with a head. */
export const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};

/** Numbers from 0 to 1 in an order fixed by the seed, the same in every run. */
export const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 16777216;
  };
};

// ----- The library's animals ------------------------------------------------------------------------

/** Some animals keep their drawing by what they are told of their scene: here, nothing. */
const ALONE = { node: "kin", params: {}, warn: () => {} } as never;
const ASKING: readonly Component[] = [Insect, Cnidarian];
const still = (from: Component): Component =>
  ASKING.includes(from)
    ? { ...from, render: (p: never) => from.render(p, ALONE) }
    : from;
/** A shape of straight sides with the corners dropped that no eye could tell at the size it is drawn; a curve is left as it is. */
const slimmed = (shape: P.Path, tol: number): P.Path =>
  shape.flatMap((sub): P.Path => {
    const { pts, closed } = sub;
    const corners: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      const [ax, ay, bx, by, cx, cy, dx, dy] = pts.slice(i, i + 8) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const long = Math.hypot(dx - ax, dy - ay) || 1;
      const off = (x: number, y: number): number =>
        Math.abs((x - ax) * (dy - ay) - (y - ay) * (dx - ax)) / long;
      if (off(bx, by) > 1e-6 || off(cx, cy) > 1e-6) {
        return [sub];
      }
      corners.push([dx, dy]);
    }
    return P.polyline(
      closed
        ? P.simplifiedLoop(corners, tol)
        : P.simplified(corners, tol, true),
      closed,
    );
  });
/** What one path is drawn with, but for its name and its shape. */
const styleOf = (e: Element): string =>
  JSON.stringify({ ...e, key: undefined, d: undefined });
/** Neighbors drawn alike joined into one path: the same picture, in fewer pieces. */
const joined = (els: readonly Element[], tol: number): Element[] => {
  const out: Element[] = [];
  let last = "";
  for (const given of els) {
    const e: Element =
      given.kind === "path" && typeof given.d !== "string"
        ? { ...given, d: slimmed(given.d, tol) }
        : given;
    const before = out.at(-1);
    if (e.kind === "group") {
      out.push({ ...e, children: joined(e.children, tol) });
      last = "";
    } else if (e.kind === "path" && typeof e.d !== "string") {
      const style = styleOf(e);
      if (before?.kind === "path" && style === last) {
        out[out.length - 1] = {
          ...before,
          d: [...(before.d as P.Path), ...e.d],
        };
      } else {
        out.push(e);
      }
      last = style;
    } else {
      out.push(e);
      last = "";
    }
  }
  return out;
};
/** What draws the library's figures for one component, each once, under names of its own. */
export const keeper = (
  whose: string,
): ((
  name: string,
  from: Component,
  build: Readonly<Record<string, unknown>>,
  tol?: number,
) => Element[]) => {
  const lean = new Map<string, Element[]>();
  return (name, from, build, tol = 0.003) => {
    const had = lean.get(name);
    if (had !== undefined) {
      return had;
    }
    const made = joined(borrowed(`${whose} ${name}`, still(from), build), tol);
    lean.set(name, made);
    return made;
  };
};
/** A drawing of `box` in its own size, its lowest point at a place, and so wide; `flip` faces it left. */
export const stood = (
  key: string,
  els: readonly Element[],
  [x0, y0, x1]: readonly [number, number, number, number],
  [x, y]: Vec,
  wide: number,
  flip = false,
): Element => {
  const s = wide / (x1 - x0);
  return group(
    {
      key,
      at: [x - (flip ? -1 : 1) * ((s * (x0 + x1)) / 2), y - s * y0],
      scale: flip ? [-s, s] : s,
    },
    els,
  );
};
