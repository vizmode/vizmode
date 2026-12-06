/**
 * Placement by relations, solved with Cassowary (kiwi).
 *
 * Each node gets a translation and a uniform scale. Its relations turn
 * into linear equations on the edges of its box, and the solver places
 * every node of a layer at once. Nodes placed in earlier layers enter as
 * constants. An axis that no relation fixes keeps the position the
 * component drew, so nodes without relations stay exactly where drawn.
 */

import * as kiwi from "@lume/kiwi";
import type { Box, Vec } from "./geometry.ts";
import { FRAME, boxHeight, boxWidth } from "./geometry.ts";
import type { Issue } from "./mark.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import type {
  BoxPoint,
  Edge,
  Place as WrittenPlace,
  SolvedPlace as Place,
} from "./scene.ts";
import { COMPUTED_PLACE_KEYS } from "./scene.ts";

export interface LayoutItem {
  readonly id: string;
  /** The node's box in its own coordinates. */
  readonly box: Box;
  readonly places: readonly Place[];
  /**
   * Where the component's 0,0 lies in the coordinates of `box`, which
   * differ from the component's own when the node is turned. Defaults
   * to 0,0.
   */
  readonly origin?: Vec;
}

/** A node already placed: its box in scene space and its scale. */
export interface Placed {
  readonly box: Box;
  readonly scale: number;
}

export interface Transform {
  readonly tx: number;
  readonly ty: number;
  readonly s: number;
}

type Term = kiwi.Expression | number;

interface Vars {
  readonly tx: kiwi.Variable;
  readonly ty: kiwi.Variable;
  readonly s: kiwi.Variable;
  readonly box: Box;
  readonly origin: Vec;
}

const DEFAULT_GAP = 0.4;
const DEFAULT_MARGIN = 0.5;
const DEFAULT_PAD = 0.3;

/**
 * Places a layer of nodes. Relations may point at nodes in this layer or
 * at nodes already placed. Problems become issues on the node, and its
 * offending relation is dropped.
 */
export function solveLayout(
  items: readonly LayoutItem[],
  placed: ReadonlyMap<string, Placed>,
  issues: Issue[],
): Map<string, Transform> {
  const solver = new kiwi.Solver();
  const vars = new Map<string, Vars>();
  for (const item of items) {
    vars.set(item.id, {
      tx: new kiwi.Variable(`${item.id}.tx`),
      ty: new kiwi.Variable(`${item.id}.ty`),
      s: new kiwi.Variable(`${item.id}.s`),
      box: item.box,
      origin: item.origin ?? [0, 0],
    });
  }

  const edge = (id: string, which: Edge): Term | undefined => {
    const v = vars.get(id);
    if (v !== undefined) {
      const b = v.box;
      const [variable, a, c] =
        which === "left"
          ? [v.tx, b.x0, 0]
          : which === "right"
            ? [v.tx, b.x1, 0]
            : which === "centerX"
              ? [v.tx, (b.x0 + b.x1) / 2, 0]
              : which === "bottom"
                ? [v.ty, b.y0, 0]
                : which === "top"
                  ? [v.ty, b.y1, 0]
                  : [v.ty, (b.y0 + b.y1) / 2, 0];
      return new kiwi.Expression(variable, [a, v.s], c);
    }
    const p = placed.get(id);
    if (p === undefined) {
      return undefined;
    }
    return edgeOf(p.box, which);
  };

  for (const item of items) {
    const v = vars.get(item.id)!;
    const fixedAxes = { x: false, y: false, s: false };
    // Whether a "beside" fixed an axis, which the refusal explains.
    let besideFixed = false;
    // A fit is no equation: it bounds the node, after the rest.
    const fit = item.places.find(isFit);
    const places = item.places.filter((place) => !isFit(place));
    const all = places.map((place): [Place, Equation[] | string] => {
      try {
        const problem = malformed(place);
        return [
          place,
          problem ??
            relation(
              item.id,
              item.box,
              place,
              edge,
              (id) => (vars.has(id) ? vars.get(id)!.s : placed.get(id)?.scale),
              v,
            ),
        ];
      } catch (err) {
        return [
          place,
          `place ${JSON.stringify(place)} could not be used: ${err instanceof Error ? err.message : String(err)}`,
        ];
      }
    });
    // An equation that yields gives its axis up to any other relation
    // of the node that fixes it outright, wherever that one is listed.
    const firm = new Set(
      all.flatMap(([, eqs]) =>
        typeof eqs === "string"
          ? []
          : eqs.filter((e) => e.yields !== true).map((e) => e.axis),
      ),
    );
    for (const [place, found] of all) {
      if (typeof found === "string") {
        issues.push({ severity: "error", node: item.id, message: found });
        continue;
      }
      const equations = found.filter(
        (e) => e.yields !== true || !firm.has(e.axis),
      );
      if (equations.some((e) => fixedAxes[e.axis])) {
        const axes = [...new Set(equations.map((e) => e.axis))].join(" and ");
        const beside =
          besideFixed || "beside" in place
            ? `. "beside" fixes both axes, the one across its side by its own "align" ("start", "center" or "end" of the node it is beside); to line the node up with another node or a part of one, give beside "with": {"beside": "pan", "side": "below", "with": "pan.body"}`
            : "";
        issues.push({
          severity: "error",
          node: item.id,
          message: `place ${JSON.stringify(place)} fixes ${axes === "s" ? "the scale" : axes}, which an earlier relation already fixes; give each axis one relation${beside}`,
        });
        continue;
      }
      const added: kiwi.Constraint[] = [];
      try {
        for (const e of equations) {
          const c = new kiwi.Constraint(
            e.lhs,
            kiwi.Operator.Eq,
            e.rhs,
            kiwi.Strength.required,
          );
          solver.addConstraint(c);
          added.push(c);
        }
        for (const e of equations) {
          fixedAxes[e.axis] = true;
        }
        besideFixed ||= "beside" in place;
      } catch {
        for (const c of added) {
          solver.removeConstraint(c);
        }
        issues.push({
          severity: "error",
          node: item.id,
          message: `place ${JSON.stringify(place)} contradicts the relations of the nodes it refers to; they cannot all hold at once`,
        });
      }
    }
    if (fit !== undefined) {
      if ((fit.fit as unknown) !== true) {
        issues.push({
          severity: "error",
          node: item.id,
          message: `place ${JSON.stringify(fit)}: "fit" is true, to shrink the node to the room the frame has for it`,
        });
      } else if (fixedAxes.s) {
        issues.push({
          severity: "error",
          node: item.id,
          message: `place {"fit": true} sizes the node to the room the frame has for it, but another of its relations already gives it a size; keep one`,
        });
      } else {
        fitToFrame(solver, v);
        fixedAxes.s = true;
      }
    }
    // An axis no relation fixes stays where the component drew it.
    if (!fixedAxes.x) {
      solver.addConstraint(
        new kiwi.Constraint(v.tx, kiwi.Operator.Eq, 0, kiwi.Strength.required),
      );
    }
    if (!fixedAxes.y) {
      solver.addConstraint(
        new kiwi.Constraint(v.ty, kiwi.Operator.Eq, 0, kiwi.Strength.required),
      );
    }
    if (!fixedAxes.s) {
      solver.addConstraint(
        new kiwi.Constraint(v.s, kiwi.Operator.Eq, 1, kiwi.Strength.required),
      );
    }
  }
  solver.updateVariables();

  const out = new Map<string, Transform>();
  for (const [id, v] of vars) {
    const s = v.s.value();
    if (!(s > 0) || !Number.isFinite(s)) {
      issues.push({
        severity: "error",
        node: id,
        message: `its relations give it a scale of ${s}; a node's scale must be positive`,
      });
      out.set(id, { tx: v.tx.value(), ty: v.ty.value(), s: 1 });
      continue;
    }
    out.set(id, { tx: v.tx.value(), ty: v.ty.value(), s });
  }
  return out;
}

/** A relation that shrinks a node to the room the frame has for it. */
function isFit(place: Place): place is { readonly fit: true } {
  return typeof place === "object" && place !== null && "fit" in place;
}

/** The smallest a fit shrinks a node to: smaller reads as broken. */
const MIN_FIT = 0.2;

/**
 * Shrinks a node, never grows it, until its box lies within the frame
 * clear of the edges and the captions, wherever its other relations put
 * it: a Column placed under a title loses what would run under the
 * captions, gaps and items together. The room is held strongly and the
 * node's own size only as a preference, so the solver gives up size
 * first.
 */
function fitToFrame(solver: kiwi.Solver, v: Vars): void {
  const b = v.box;
  const at = (variable: kiwi.Variable, k: number) =>
    new kiwi.Expression(variable, [k, v.s]);
  const add = (
    lhs: kiwi.Expression | kiwi.Variable,
    op: kiwi.Operator,
    rhs: number,
    strength: number,
  ) => solver.addConstraint(new kiwi.Constraint(lhs, op, rhs, strength));
  const { Le, Ge, Eq } = kiwi.Operator;
  const strong = kiwi.Strength.strong;
  add(v.s, Le, 1, kiwi.Strength.required);
  add(v.s, Ge, MIN_FIT, kiwi.Strength.required);
  add(at(v.tx, b.x0), Ge, FRAME.x0 + EDGE_ROOM, strong);
  add(at(v.tx, b.x1), Le, FRAME.x1 - EDGE_ROOM, strong);
  add(at(v.ty, b.y0), Ge, FRAME.y0 + CAPTION_ROOM, strong);
  add(at(v.ty, b.y1), Le, FRAME.y1 - EDGE_ROOM, strong);
  add(v.s, Eq, 1, kiwi.Strength.medium);
}

interface Equation {
  readonly axis: "x" | "y" | "s";
  readonly lhs: kiwi.Expression;
  readonly rhs: Term;
  /**
   * Gives way to another relation that fixes the same axis: an edge
   * point such as "right" centers the node along the edge only when
   * nothing else says where along it the node goes.
   */
  readonly yields?: true;
}

/**
 * Checks a relation's values before they reach the solver: numbers
 * where numbers go, ids where ids go. Returns why it is unusable, or
 * undefined when it is fine.
 */
function malformed(place: Place): string | undefined {
  if (typeof place !== "object" || place === null) {
    return `place must be a relation such as {"beside": "id"}, got ${JSON.stringify(place)}`;
  }
  const where = `place ${JSON.stringify(place)}`;
  // The evaluator has resolved every expression where one may go, so
  // one left is where none may: in a name, a side or an edge.
  for (const [key, v] of Object.entries(place as Record<string, unknown>)) {
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      return `${where}: "${key}" must be written out, not computed. A relation computes only its numbers and points (${COMPUTED_PLACE_KEYS.join(", ")}); the nodes it names and its sides and edges are fixed, because they decide the order nodes are placed in`;
    }
  }
  if (
    "center" in place &&
    !(
      Array.isArray(place.center) &&
      place.center.length === 2 &&
      place.center.every((n) => typeof n === "number")
    )
  ) {
    return `${where}: "center" must be [x, y] numbers`;
  }
  if (
    "origin" in place &&
    typeof place.origin !== "string" &&
    !(
      Array.isArray(place.origin) &&
      place.origin.length === 2 &&
      place.origin.every(isNumber)
    )
  ) {
    return `${where}: "origin" puts the component's own 0,0 at a point: [x, y] numbers, a node id for its center, or "node.anchor" for one of its anchors or the center of one of its parts`;
  }
  if ("beside" in place && "with" in place && typeof place.with !== "string") {
    return `${where}: "with" names the node or part, such as "pan.body", that the node lines up with along the side it is beside`;
  }
  if ("align" in place && !("beside" in place)) {
    const edges = ["left", "right", "top", "bottom", "centerX", "centerY"];
    if (
      !("with" in place) ||
      typeof place.with !== "string" ||
      !edges.includes(String(place.align))
    ) {
      return `${where}: "align" lines one edge up with the same edge of another node: {"align": "left" | "right" | "top" | "bottom" | "centerX" | "centerY", "with": "<node id>"}`;
    }
  }
  for (const key of [
    "gap",
    "margin",
    "pad",
    "width",
    "height",
    "scale",
  ] as const) {
    const v = (place as Record<string, unknown>)[key];
    if (v !== undefined && !isNumber(v)) {
      return `${where}: "${key}" must be a number`;
    }
  }
  if ("offset" in place && place.offset !== undefined) {
    // An edge moves along one axis; a point may move along both.
    const point = "at" in place || "inside" in place || "origin" in place;
    const ok = point
      ? Array.isArray(place.offset) &&
        place.offset.length === 2 &&
        place.offset.every(isNumber)
      : isNumber(place.offset);
    if (!ok) {
      return point
        ? `${where}: "offset" must be [dx, dy] numbers, the nudge from where "${"origin" in place ? "origin" : "inside" in place ? "inside" : "at"}" puts the node`
        : `${where}: "offset" must be a number, the distance from the aligned edge`;
    }
  }
  return undefined;
}

function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** Turns one relation into equations, or a message saying why it can't. */
function relation(
  self: string,
  box: Box,
  place: Place,
  edge: (id: string, which: Edge) => Term | undefined,
  scaleOf: (id: string) => kiwi.Variable | number | undefined,
  own: Vars,
): Equation[] | string {
  const mine = (which: Edge) => edge(self, which) as kiwi.Expression;
  const theirs = (id: string, which: Edge): Term | string => {
    if (id === self) {
      return `place refers to the node itself`;
    }
    const t = edge(id, which);
    return t === undefined ? `place refers to unknown node "${id}"` : t;
  };
  const eq = (axis: "x" | "y", which: Edge, rhs: Term): Equation => ({
    axis,
    lhs: mine(which),
    rhs,
  });
  const plus = (t: Term, k: number): Term =>
    typeof t === "number" ? t + k : t.plus(k);

  if ("at" in place && !("inside" in place)) {
    const margin = place.margin ?? DEFAULT_MARGIN;
    return pointEquations(
      place.at,
      (which) => edgeOf(FRAME, which),
      margin,
      place.offset ?? [0, 0],
      eq,
      plus,
    );
  }
  if ("inside" in place) {
    const pad = place.pad ?? DEFAULT_PAD;
    const probe = theirs(place.inside, "left");
    if (typeof probe === "string") {
      return probe;
    }
    return pointEquations(
      place.at ?? "center",
      (which) => theirs(place.inside, which) as Term,
      pad,
      place.offset ?? [0, 0],
      eq,
      plus,
    );
  }
  if ("beside" in place) {
    const other = place.beside;
    const side = place.side ?? "right";
    const gap = place.gap ?? DEFAULT_GAP;
    const align = place.align ?? "center";
    const probe = theirs(other, "left");
    if (typeof probe === "string") {
      return probe;
    }
    // Along the side, it lines up with what "with" names, if anything:
    // beside the whole pan, so clear of its handle, but centered under
    // its body.
    const by = place.with ?? other;
    const lined = theirs(by, "left");
    if (typeof lined === "string") {
      return lined;
    }
    const t = (which: Edge) => theirs(other, which) as Term;
    const u = (which: Edge) => theirs(by, which) as Term;
    const horizontal = side === "right" || side === "left";
    const main: Equation =
      side === "right"
        ? eq("x", "left", plus(t("right"), gap))
        : side === "left"
          ? eq("x", "right", plus(t("left"), -gap))
          : side === "above"
            ? eq("y", "bottom", plus(t("top"), gap))
            : eq("y", "top", plus(t("bottom"), -gap));
    const crossEdge: Edge = horizontal
      ? align === "center"
        ? "centerY"
        : align === "start"
          ? "top"
          : "bottom"
      : align === "center"
        ? "centerX"
        : align === "start"
          ? "left"
          : "right";
    return [main, eq(horizontal ? "y" : "x", crossEdge, u(crossEdge))];
  }
  if ("align" in place) {
    const t = theirs(place.with, place.align);
    if (typeof t === "string") {
      return t;
    }
    const axis =
      place.align === "left" ||
      place.align === "right" ||
      place.align === "centerX"
        ? "x"
        : "y";
    return [eq(axis, place.align, plus(t, place.offset ?? 0))];
  }
  if ("within" in place) {
    const x = theirs(place.within, "centerX");
    const y = theirs(place.within, "centerY");
    if (typeof x === "string") {
      return x;
    }
    if (typeof y === "string") {
      return y;
    }
    // The offsets are in the layout's own units, and the node is sized
    // with the layout: a scaled Row shrinks its items and the gaps
    // between them together, rather than leaving full-size items around
    // a small box.
    const outer = scaleOf(place.within) ?? 1;
    const times = (k: number): Term =>
      typeof outer === "number" ? outer * k : new kiwi.Expression([k, outer]);
    const s = scaleOf(self) as kiwi.Variable;
    return [
      eq("x", "centerX", new kiwi.Expression(x, times(place.dx))),
      eq("y", "centerY", new kiwi.Expression(y, times(place.dy))),
      {
        axis: "s",
        lhs: new kiwi.Expression(s),
        rhs: times(place.scale ?? 1),
      },
    ];
  }
  if ("center" in place) {
    const [x, y] = place.center;
    return [eq("x", "centerX", x), eq("y", "centerY", y)];
  }
  if ("origin" in place) {
    const [dx, dy] = place.offset ?? [0, 0];
    let x: Term;
    let y: Term;
    if (typeof place.origin === "string") {
      const tx = theirs(place.origin, "centerX");
      const ty = theirs(place.origin, "centerY");
      if (typeof tx === "string") {
        return tx;
      }
      x = tx;
      y = ty as Term;
    } else {
      [x, y] = place.origin;
    }
    // The origin sits at tx + s * o, as any point of the box does.
    const at = (variable: kiwi.Variable, o: number) =>
      new kiwi.Expression(variable, [o, own.s]);
    return [
      { axis: "x", lhs: at(own.tx, own.origin[0]), rhs: plus(x, dx) },
      { axis: "y", lhs: at(own.ty, own.origin[1]), rhs: plus(y, dy) },
    ];
  }
  if ("width" in place || "height" in place || "scale" in place) {
    const s = scaleOf(self) as kiwi.Variable;
    const k = sizeScale(place, box);
    return typeof k === "string"
      ? k
      : [{ axis: "s", lhs: new kiwi.Expression(s), rhs: k }];
  }
  if ("sameScale" in place) {
    const other = scaleOf(place.sameScale);
    if (other === undefined) {
      return `place refers to unknown node "${place.sameScale}"`;
    }
    const s = scaleOf(self) as kiwi.Variable;
    return [
      {
        axis: "s",
        lhs: new kiwi.Expression(s),
        rhs: typeof other === "number" ? other : new kiwi.Expression(other),
      },
    ];
  }
  return `place ${JSON.stringify(place)} is not a relation this layout knows`;
}

/** A relation that sizes a node without moving it. */
export type SizePlace =
  | { readonly width: number }
  | { readonly height: number }
  | { readonly scale: number };

/**
 * Whether a relation only sizes the node: a width, a height or a scale,
 * alone, whether it is written as a number or computed.
 */
export function isSize<P extends WrittenPlace>(
  place: P,
): place is Extract<
  P,
  { width: unknown } | { height: unknown } | { scale: unknown }
> {
  if (typeof place !== "object" || place === null) {
    return false;
  }
  const keys = Object.keys(place);
  return keys.length === 1 && ["width", "height", "scale"].includes(keys[0]!);
}

/**
 * The scale a sizing relation gives a node whose own box is `box`, or
 * why it gives none.
 */
export function sizeScale(place: SizePlace, box: Box): number | string {
  // A beat is JSON, so the number the type promises may not be one.
  const key =
    "width" in place ? "width" : "height" in place ? "height" : "scale";
  if (!isNumber((place as Record<string, unknown>)[key])) {
    return `place ${JSON.stringify(place)}: "${key}" must be a number`;
  }
  if ("width" in place) {
    const w = boxWidth(box);
    return w > 0
      ? place.width / w
      : `place {"width": …} needs a node with some width`;
  }
  if ("height" in place) {
    const h = boxHeight(box);
    return h > 0
      ? place.height / h
      : `place {"height": …} needs a node with some height`;
  }
  return place.scale;
}

/**
 * Pins a point of the node's box to the same point of a target box,
 * moved inward by `inset` along each axis the point sits on an edge of,
 * then by `offset`.
 */
function pointEquations(
  point: BoxPoint,
  target: (which: Edge) => Term,
  inset: number,
  offset: Vec,
  eq: (axis: "x" | "y", which: Edge, rhs: Term) => Equation,
  plus: (t: Term, k: number) => Term,
): Equation[] {
  const xEdge: Edge = /Left|^left$/.test(point)
    ? "left"
    : /Right|^right$/.test(point)
      ? "right"
      : "centerX";
  const yEdge: Edge = /^top/.test(point)
    ? "top"
    : /^bottom/.test(point)
      ? "bottom"
      : "centerY";
  const xInset = xEdge === "left" ? inset : xEdge === "right" ? -inset : 0;
  const yInset = yEdge === "bottom" ? inset : yEdge === "top" ? -inset : 0;
  // On an edge, but at neither corner, the node is only centered along
  // the edge, which another relation may say otherwise.
  const edge =
    point !== "center" && (xEdge === "centerX") !== (yEdge === "centerY");
  const x = eq("x", xEdge, plus(target(xEdge), xInset + offset[0]));
  const y = eq("y", yEdge, plus(target(yEdge), yInset + offset[1]));
  return [
    edge && xEdge === "centerX" ? { ...x, yields: true } : x,
    edge && yEdge === "centerY" ? { ...y, yields: true } : y,
  ];
}

export function edgeOf(box: Box, which: Edge): number {
  switch (which) {
    case "left":
      return box.x0;
    case "right":
      return box.x1;
    case "centerX":
      return (box.x0 + box.x1) / 2;
    case "bottom":
      return box.y0;
    case "top":
      return box.y1;
    case "centerY":
      return (box.y0 + box.y1) / 2;
  }
}
