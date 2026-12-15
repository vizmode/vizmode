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
  /**
   * The node's layout box in its own coordinates, or for a turned node
   * the box around its turned layout box, which its neighbors see.
   */
  readonly box: Box;
  /**
   * For a turned node, its layout box unturned, which a width or a
   * height sizes: "width": 4 makes the node itself 4 wide at any angle,
   * so it keeps its size as it turns. Defaults to `box`.
   */
  readonly size?: Box;
  readonly places: readonly Place[];
  /**
   * Where the component's 0,0 lies in the coordinates of `box`, which
   * differ from the component's own when the node is turned. Defaults
   * to 0,0.
   */
  readonly origin?: Vec;
  /**
   * For a Row or a Column placed with {"fill": true}: the axis along
   * which its box may grow, as its gaps widen, until it fills the room
   * the frame has for it. How far it grew comes back in the transform's
   * `spread`, for the layout to be laid out again with wider gaps.
   */
  readonly spread?: { readonly axis: "x" | "y"; readonly max: number };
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
  /** How far a node free to spread grew along its axis, in scene units. */
  readonly spread?: number;
}

type Term = kiwi.Expression | number;

interface Vars {
  readonly tx: kiwi.Variable;
  readonly ty: kiwi.Variable;
  readonly s: kiwi.Variable;
  readonly box: Box;
  readonly origin: Vec;
  /**
   * How far the node grows along an axis, half on each side of its
   * box, in scene units: present only while a filling node is free to.
   */
  readonly spread?: {
    readonly axis: "x" | "y";
    readonly e: kiwi.Variable;
    /** The most it may grow, in scene units. */
    readonly max: number;
  };
}

const DEFAULT_GAP = 0.4;
const DEFAULT_MARGIN = 0.5;
const DEFAULT_PAD = 0.3;

/**
 * Places a layer of nodes. Relations may point at nodes in this layer or
 * at nodes already placed. Problems become issues on the node, and its
 * offending relation is dropped.
 *
 * A node sized to the room it has ({"fit": true} or {"fill": true}) is
 * sized by its own room alone. Where one such node is placed against
 * another, as a fitted Column under a fitted Row, solving them together
 * would let the solver shrink the Row to make room for the Column, since
 * each node's own size is only a preference. So the nodes are sized in
 * order: those placed against no other sized node first, each size then
 * held while the nodes placed against them are sized.
 */
export function solveLayout(
  items: readonly LayoutItem[],
  placed: ReadonlyMap<string, Placed>,
  issues: Issue[],
  title?: string,
): Map<string, Transform> {
  const depth = boundDepths(items);
  const deepest = Math.max(0, ...depth.values());
  const pins = new Map<string, Transform>();
  // The nodes a fit or a fill keeps under the title: those that would
  // otherwise reach up past its foot where it stands across them.
  const under = new Set<string>();
  const solve = (sink: Issue[]): Map<string, Transform> => {
    pins.clear();
    for (let d = 0; d < deepest; d++) {
      const solved = solvePass(
        items,
        placed,
        [],
        pins,
        (id) => depth.get(id)! <= d,
        title,
        under,
      );
      for (const item of items) {
        const t = solved.get(item.id);
        if (depth.get(item.id) === d && isBounded(item) && t !== undefined) {
          pins.set(item.id, t);
        }
      }
    }
    return solvePass(items, placed, sink, pins, () => true, title, under);
  };
  if (title === undefined || !items.some(isBounded)) {
    return solve(issues);
  }
  // Whether the title stands over a node sized to its room, as solved:
  // across from it, and lower than its top. The title is a band only
  // where it is; a node fitted beside it may rise beside it.
  const crowding = (solved: ReadonlyMap<string, Transform>): string[] => {
    const box = (id: string): Box | undefined => {
      const item = items.find((it) => it.id === id);
      const t = solved.get(id);
      if (item !== undefined && t !== undefined) {
        return {
          x0: t.tx + t.s * item.box.x0,
          y0: t.ty + t.s * item.box.y0,
          x1: t.tx + t.s * item.box.x1,
          y1: t.ty + t.s * item.box.y1,
        };
      }
      return placed.get(id)?.box;
    };
    const head = box(title);
    if (head === undefined) {
      return [];
    }
    return items
      .filter((item) => {
        const b = box(item.id);
        return (
          item.id !== title &&
          !under.has(item.id) &&
          isBounded(item) &&
          b !== undefined &&
          b.x0 < head.x1 + EDGE_ROOM &&
          b.x1 > head.x0 - EDGE_ROOM &&
          b.y1 > head.y0 - EDGE_ROOM - FIT_INSET + 1e-6
        );
      })
      .map((item) => item.id);
  };
  // Kept under it, a node shrinks and its neighbors may move, which
  // can bring another under the title: a few rounds settle them.
  let said: Issue[] = [];
  let solved = solve(said);
  for (let round = 0; round < 3; round++) {
    const more = crowding(solved);
    if (more.length === 0) {
      break;
    }
    more.forEach((id) => under.add(id));
    said = [];
    solved = solve(said);
  }
  issues.push(...said);
  return solved;
}

/** Whether a node is sized to the room it has, by a fit or a fill. */
function isBounded(item: LayoutItem): boolean {
  return item.places.some((p) => isFit(p) || isFill(p));
}

/**
 * How many nodes sized to their room each node of the layer is placed
 * against, directly or through other nodes of the layer, along its
 * longest chain: 0 for a node placed against none.
 */
function boundDepths(items: readonly LayoutItem[]): Map<string, number> {
  const byId = new Map(items.map((it) => [it.id, it]));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const of = (item: LayoutItem): number => {
    const known = depth.get(item.id);
    if (known !== undefined) {
      return known;
    }
    if (visiting.has(item.id)) {
      return 0;
    }
    visiting.add(item.id);
    let d = 0;
    for (const id of placedAgainst(item, byId)) {
      const other = byId.get(id)!;
      d = Math.max(d, of(other) + (isBounded(other) ? 1 : 0));
    }
    visiting.delete(item.id);
    depth.set(item.id, d);
    return d;
  };
  for (const item of items) {
    of(item);
  }
  return depth;
}

/** The nodes of the layer a node's relations name, parts by their node. */
function placedAgainst(
  item: LayoutItem,
  layer: ReadonlyMap<string, LayoutItem>,
): Set<string> {
  const out = new Set<string>();
  for (const place of item.places) {
    if (typeof place !== "object" || place === null) {
      continue;
    }
    for (const key of [
      "beside",
      "with",
      "inside",
      "origin",
      "on",
      "sameScale",
    ]) {
      const v = (place as Record<string, unknown>)[key];
      if (typeof v !== "string") {
        continue;
      }
      for (const id of [v, v.split(".")[0]!]) {
        if (id !== item.id && layer.has(id)) {
          out.add(id);
        }
      }
    }
  }
  return out;
}

/**
 * One solve of the layer: the fits and fills of the nodes `sizing`
 * admits, the rest left at their own size, and the sizes in `pins`
 * held as found.
 */
function solvePass(
  items: readonly LayoutItem[],
  placed: ReadonlyMap<string, Placed>,
  issues: Issue[],
  pins: ReadonlyMap<string, Transform>,
  sizing: (id: string) => boolean,
  title?: string,
  under: ReadonlySet<string> = new Set(),
): Map<string, Transform> {
  const solver = new kiwi.Solver();
  const vars = new Map<string, Vars>();
  for (const item of items) {
    const fills = item.places.some(isFill);
    vars.set(item.id, {
      tx: new kiwi.Variable(`${item.id}.tx`),
      ty: new kiwi.Variable(`${item.id}.ty`),
      s: new kiwi.Variable(`${item.id}.s`),
      box: item.box,
      origin: item.origin ?? [0, 0],
      ...(item.spread === undefined || !fills
        ? {}
        : {
            spread: {
              ...item.spread,
              e: new kiwi.Variable(`${item.id}.spread`),
            },
          }),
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
      const grows =
        v.spread !== undefined ? spreadSide(v.spread.axis, which) : 0;
      return grows === 0
        ? new kiwi.Expression(variable, [a, v.s], c)
        : new kiwi.Expression(variable, [a, v.s], [grows / 2, v.spread!.e], c);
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
    // The relation that fixed each axis, which a refusal names.
    const fixedBy: { x?: Place; y?: Place; s?: Place } = {};
    // A fit is no equation: it bounds the node, after the rest. So is
    // a fill, which bounds it the same way and lets a Row or a Column
    // spread its items out to meet the bounds.
    const bound = sizing(item.id)
      ? item.places.find((place) => isFit(place) || isFill(place))
      : undefined;
    const places = item.places.filter(
      (place) => !isFit(place) && !isFill(place),
    );
    if (item.places.some(isFit) && item.places.some(isFill)) {
      issues.push({
        severity: "error",
        node: item.id,
        message: `place {"fit": true} and {"fill": true} both size the node to the room the frame has for it; keep one: fill also spaces out a Row's or Column's items when there is room to spare`,
      });
    }
    const all = places.map((place): [Place, Equation[] | string] => {
      try {
        const problem = malformed(place);
        return [
          place,
          problem ??
            relation(
              item.id,
              item.size ?? item.box,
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
        const axes = [...new Set(equations.map((e) => e.axis))];
        const clashing = axes.filter((a) => fixedAxes[a]);
        issues.push({
          severity: "error",
          node: item.id,
          message: axisClash(place, axes, fixedBy[clashing[0]!]!, clashing),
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
          fixedBy[e.axis] ??= place;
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
    if (bound !== undefined) {
      const key = isFill(bound) ? "fill" : "fit";
      const value = (bound as Record<string, unknown>)[key];
      if (value !== true) {
        issues.push({
          severity: "error",
          node: item.id,
          message:
            key === "fit"
              ? `place ${JSON.stringify(bound)}: "fit" is true, to shrink the node to the room the frame has for it`
              : `place ${JSON.stringify(bound)}: "fill" is true, to space a Row's or Column's items out until it fills the room the frame has for it`,
        });
      } else if (fixedAxes.s) {
        issues.push({
          severity: "error",
          node: item.id,
          message: `place {"${key}": true} sizes the node to the room the frame has for it, but another of its relations already gives it a size; keep one`,
        });
      } else {
        fitToFrame(
          solver,
          v,
          edge(item.id, "left")!,
          edge(item.id, "right")!,
          edge(item.id, "bottom")!,
          edge(item.id, "top")!,
          title !== undefined && under.has(item.id)
            ? edge(title, "bottom")
            : undefined,
        );
        fixedAxes.s = true;
        const pin = pins.get(item.id);
        if (pin !== undefined) {
          const required = kiwi.Strength.required;
          solver.addConstraint(
            new kiwi.Constraint(v.s, kiwi.Operator.Eq, pin.s, required),
          );
          if (v.spread !== undefined && pin.spread !== undefined) {
            solver.addConstraint(
              new kiwi.Constraint(
                v.spread.e,
                kiwi.Operator.Eq,
                pin.spread,
                required,
              ),
            );
          }
        }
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
    // A node that spread grew about its box's center, which the box it
    // is laid out again with keeps where it was.
    out.set(id, {
      tx: v.tx.value(),
      ty: v.ty.value(),
      s,
      ...(v.spread === undefined
        ? {}
        : { spread: Math.max(0, v.spread.e.value()) }),
    });
  }
  return out;
}

/**
 * Which way an edge moves as a node spreads along `axis`: -1 for the
 * low edge, 1 for the high one, 0 for an edge of the other axis or a
 * center, which spreading leaves where it was.
 */
function spreadSide(axis: "x" | "y", which: Edge): number {
  if (axis === "x") {
    return which === "left" ? -1 : which === "right" ? 1 : 0;
  }
  return which === "bottom" ? -1 : which === "top" ? 1 : 0;
}

/** A relation that spaces a Row's or Column's items out to fill the room. */
function isFill(place: Place): place is { readonly fill: true } {
  return typeof place === "object" && place !== null && "fill" in place;
}

/**
 * The most a fill widens each gap of a Row or a Column, in the
 * layout's units: past this the items stop reading as one list and
 * read as strangers across the frame.
 */
export const FILL_MAX_GAP = 1.6;

/** How far short of the frame's bounds a fit, a fill or a framing camera stops. */
export const FIT_INSET = 0.08;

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
 * first. Given the foot of the scene's title, where the title stands
 * across the node, the room ends as far below it as below the frame's
 * top edge: the title is the top of the frame for what lies under it.
 */
function fitToFrame(
  solver: kiwi.Solver,
  v: Vars,
  left: Term,
  right: Term,
  bottom: Term,
  top: Term,
  title?: Term,
): void {
  const add = (
    lhs: Term | kiwi.Variable,
    op: kiwi.Operator,
    rhs: number,
    strength: number,
  ) =>
    solver.addConstraint(
      new kiwi.Constraint(
        typeof lhs === "number" ? new kiwi.Expression(lhs) : lhs,
        op,
        rhs,
        strength,
      ),
    );
  const { Le, Ge, Eq } = kiwi.Operator;
  const strong = kiwi.Strength.strong;
  // A node stops a little short of the bounds: its box is its items'
  // layout boxes, and their strokes reach past them, which the check
  // measures and would warn of.
  const inset = FIT_INSET;
  add(v.s, Le, 1, kiwi.Strength.required);
  add(v.s, Ge, MIN_FIT, kiwi.Strength.required);
  add(left, Ge, FRAME.x0 + EDGE_ROOM + inset, strong);
  add(right, Le, FRAME.x1 - EDGE_ROOM - inset, strong);
  add(bottom, Ge, FRAME.y0 + CAPTION_ROOM + inset, strong);
  add(top, Le, FRAME.y1 - EDGE_ROOM - inset, strong);
  if (title !== undefined) {
    const below = typeof top === "number" ? new kiwi.Expression(top) : top;
    solver.addConstraint(
      new kiwi.Constraint(below.minus(title), Le, -(EDGE_ROOM + inset), strong),
    );
  }
  add(v.s, Eq, 1, kiwi.Strength.medium);
  // A node free to spread grows into the room the bounds leave it, but
  // only after keeping its own size, which outranks it: a Column too
  // tall shrinks and spreads not at all, and one with room to spare
  // stays at its size and widens its gaps.
  if (v.spread !== undefined) {
    const most = v.spread.max;
    add(v.spread.e, Ge, 0, kiwi.Strength.required);
    add(v.spread.e, Le, most, kiwi.Strength.required);
    add(v.spread.e, Eq, most, kiwi.Strength.weak);
  }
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

type Axis = Equation["axis"];

type Beside = Extract<Place, { beside: string }>;

/**
 * Why a relation is refused for fixing an axis an earlier one already
 * fixes: what each claims, and a fix that keeps what both meant, such
 * as moving an "align" into a "beside" that already sets that axis.
 */
function axisClash(
  place: Place,
  axes: readonly Axis[],
  earlier: Place,
  clashing: readonly Axis[],
): string {
  const named = (list: readonly Axis[]) =>
    list.map((a) => (a === "s" ? "the scale" : a)).join(" and ");
  const head = `place ${JSON.stringify(place)} fixes ${named(axes)}, but ${JSON.stringify(earlier)} already fixes ${named(clashing)}; give each axis one relation`;
  const beside =
    "beside" in place ? place : "beside" in earlier ? earlier : undefined;
  if (beside !== undefined) {
    const other = beside === place ? earlier : place;
    return `${head}. ${besideAdvice(beside, other)}`;
  }
  // A corner fixes both axes; its edge alone fixes only one.
  for (const [corner, rest] of [
    [earlier, place],
    [place, earlier],
  ] as const) {
    if (
      "at" in corner &&
      !("inside" in corner) &&
      /^(top|bottom)(Left|Right)$/.test(corner.at)
    ) {
      const taken = claims(rest);
      if (taken.length === 1 && taken[0] !== "s") {
        const edge =
          taken[0] === "y"
            ? corner.at.endsWith("Left")
              ? "left"
              : "right"
            : corner.at.startsWith("top")
              ? "top"
              : "bottom";
        return `${head}. "at": "${corner.at}" fixes both axes; its edge alone, ${JSON.stringify({ ...corner, at: edge })}, fixes only ${taken[0] === "y" ? "x" : "y"}, and ${JSON.stringify(rest)} sets ${taken[0]}`;
      }
    }
  }
  // "center" fixes both axes; a center line, or an edge, fixes one.
  for (const [center, rest] of [
    [earlier, place],
    [place, earlier],
  ] as const) {
    if (!("at" in center) || (center.at ?? "center") !== "center") {
      continue;
    }
    const taken = claims(rest);
    if (taken.length !== 1 || taken[0] === "s") {
      continue;
    }
    const free = taken[0] === "y" ? "x" : "y";
    const line = { ...center, at: free === "x" ? "centerX" : "centerY" };
    const advice = `"at": "center" fixes both axes; ${JSON.stringify(line)} fixes only ${free}, and ${JSON.stringify(rest)} sets ${taken[0]}`;
    // An edge of the same box alone centers the node along it, so the
    // center's nudge across belongs on the edge.
    const box = (p: Place) => ("inside" in p ? p.inside : undefined);
    if (
      "at" in rest &&
      box(rest) === box(center) &&
      ["top", "bottom", "left", "right"].includes(rest.at ?? "")
    ) {
      const nudge = center.offset ?? [0, 0];
      const own = rest.offset ?? [0, 0];
      const offset: Vec =
        free === "x"
          ? [own[0] + nudge[0], own[1]]
          : [own[0], own[1] + nudge[1]];
      const moved = offset[0] !== 0 || offset[1] !== 0;
      const merged = moved ? { ...rest, offset } : rest;
      return `${head}. ${advice}. Or keep the edge alone, which centers it along that edge${moved ? ", and put the offset on it" : ""}: ${JSON.stringify(merged)}`;
    }
    return `${head}. ${advice}`;
  }
  return head;
}

/**
 * How to fix a "beside" that clashes with another relation: it fixes
 * both axes, its side's and, by its "align", the one across it.
 */
function besideAdvice(beside: Beside, other: Place): string {
  const side = beside.side ?? "right";
  const horizontal = side === "right" || side === "left";
  const main: Axis = horizontal ? "x" : "y";
  const cross: Axis = horizontal ? "y" : "x";
  const claim = `"beside" fixes both axes: ${main} by its side, and ${cross} by its "align" ("start", "center" or "end" of "${beside.beside}")`;
  // An align across the side is what beside's own align and with say.
  if ("align" in other && "with" in other && !("beside" in other)) {
    const edge = other.align;
    const across = horizontal
      ? { top: "start", centerY: "center", bottom: "end" }[edge as string]
      : { left: "start", centerX: "center", right: "end" }[edge as string];
    if (across !== undefined) {
      const { gap, ...rest } = beside;
      const fixed = {
        ...rest,
        side,
        ...(gap === undefined ? {} : { gap }),
        align: across,
        with: other.with,
      };
      return `${claim}. To keep it ${side} of "${beside.beside}" and line it up with "${other.with}", give beside that align and with instead: ${JSON.stringify(fixed)}`;
    }
  }
  const taken = claims(other);
  if (taken.length === 1 && taken[0] === main) {
    const keep = [
      other,
      { align: cross === "y" ? "centerY" : "centerX", with: beside.beside },
    ];
    return `${claim}. Keep one: beside alone, or drop beside and give ${cross} a relation of its own: ${JSON.stringify(keep)}`;
  }
  return `${claim}. Keep one of the two; to line it up along the side with another node or a part of one, name it in beside's "with"`;
}

/**
 * The axes a relation fixes outright, as relation() writes them: an
 * edge point ("left") fixes only its own, since the other yields.
 */
function claims(place: Place): Axis[] {
  if ("align" in place && "with" in place && !("beside" in place)) {
    return [
      place.align === "left" ||
      place.align === "right" ||
      place.align === "centerX"
        ? "x"
        : "y",
    ];
  }
  if ("at" in place) {
    const at = place.at ?? "center";
    return at === "left" || at === "right" || at === "centerX"
      ? ["x"]
      : at === "top" || at === "bottom" || at === "centerY"
        ? ["y"]
        : ["x", "y"];
  }
  if (
    "width" in place ||
    "height" in place ||
    "scale" in place ||
    "sameScale" in place
  ) {
    return ["s"];
  }
  return ["x", "y"];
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
  if ("on" in place && typeof place.on !== "string") {
    return `${where}: "on" names the node, or the anchor of one ("adult.shoulderR"), that the node sits or stands on`;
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
    const point =
      "at" in place || "inside" in place || "origin" in place || "on" in place;
    const ok = point
      ? Array.isArray(place.offset) &&
        place.offset.length === 2 &&
        place.offset.every(isNumber)
      : "align" in place && isNumber(place.offset);
    if (!ok) {
      return point
        ? `${where}: "offset" must be [dx, dy] numbers, the nudge from where "${"origin" in place ? "origin" : "on" in place ? "on" : "inside" in place ? "inside" : "at"}" puts the node`
        : "align" in place
          ? `${where}: "offset" beside "align" must be a number, the distance from the aligned edge`
          : `${where}: "offset" nudges the node from where the rest of its own relation puts it, so it has nothing to nudge from here: put "offset": [dx, dy] inside the "at" relation, {"at": "left", "margin": 1.2, "offset": [0, 0.3]} (or "inside", "origin" or "on"), or give a number beside "align", the distance from the aligned edge`;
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
  // the edge, which another relation may say otherwise; a center line
  // ("centerX") is such an edge down the middle.
  const yieldsX = point === "centerY" || ["top", "bottom"].includes(point);
  const yieldsY = point === "centerX" || ["left", "right"].includes(point);
  const x = eq("x", xEdge, plus(target(xEdge), xInset + offset[0]));
  const y = eq("y", yEdge, plus(target(yEdge), yInset + offset[1]));
  return [
    yieldsX ? { ...x, yields: true } : x,
    yieldsY ? { ...y, yields: true } : y,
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
