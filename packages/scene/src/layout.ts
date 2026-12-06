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
import type { BoxPoint, Edge, Place } from "./scene.ts";

export interface LayoutItem {
  readonly id: string;
  /** The node's box in its own coordinates. */
  readonly box: Box;
  readonly places: readonly Place[];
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
    for (const place of item.places) {
      let equations: Equation[] | string;
      try {
        const problem = malformed(place);
        equations =
          problem ??
          relation(item.id, item.box, place, edge, (id) =>
            vars.has(id) ? vars.get(id)!.s : placed.get(id)?.scale,
          );
      } catch (err) {
        equations = `place ${JSON.stringify(place)} could not be used: ${err instanceof Error ? err.message : String(err)}`;
      }
      if (typeof equations === "string") {
        issues.push({ severity: "error", node: item.id, message: equations });
        continue;
      }
      if (equations.some((e) => fixedAxes[e.axis])) {
        const axes = [...new Set(equations.map((e) => e.axis))].join(" and ");
        issues.push({
          severity: "error",
          node: item.id,
          message: `place ${JSON.stringify(place)} fixes ${axes === "s" ? "the scale" : axes}, which an earlier relation already fixes; give each axis one relation`,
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

interface Equation {
  readonly axis: "x" | "y" | "s";
  readonly lhs: kiwi.Expression;
  readonly rhs: Term;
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
  for (const [key, v] of Object.entries(place as Record<string, unknown>)) {
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      return `${where}: "${key}" must be a plain value; relations do not take {"$": …} expressions. To follow another node's point, give the node a prop computed from it instead`;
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
    const point = "at" in place || "inside" in place;
    const ok = point
      ? Array.isArray(place.offset) &&
        place.offset.length === 2 &&
        place.offset.every(isNumber)
      : isNumber(place.offset);
    if (!ok) {
      return point
        ? `${where}: "offset" must be [dx, dy] numbers, the nudge from where "at" puts the node`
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
    const t = (which: Edge) => theirs(other, which) as Term;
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
    return [main, eq(horizontal ? "y" : "x", crossEdge, t(crossEdge))];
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
    return [
      eq("x", "centerX", plus(x, place.dx)),
      eq("y", "centerY", plus(y, place.dy)),
    ];
  }
  if ("center" in place) {
    const [x, y] = place.center;
    return [eq("x", "centerX", x), eq("y", "centerY", y)];
  }
  if ("width" in place || "height" in place || "scale" in place) {
    const s = scaleOf(self) as kiwi.Variable;
    let k: number;
    if ("width" in place) {
      const w = boxWidth(box);
      if (w <= 0) {
        return `place {"width": …} needs a node with some width`;
      }
      k = place.width / w;
    } else if ("height" in place) {
      const h = boxHeight(box);
      if (h <= 0) {
        return `place {"height": …} needs a node with some height`;
      }
      k = place.height / h;
    } else {
      k = place.scale;
    }
    return [{ axis: "s", lhs: new kiwi.Expression(s), rhs: k }];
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
  return [
    eq("x", xEdge, plus(target(xEdge), xInset + offset[0])),
    eq("y", yEdge, plus(target(yEdge), yInset + offset[1])),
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
