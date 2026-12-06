/**
 * Graph: a directed graph laid out in layers, Sugiyama style.
 *
 * Its items are nodes of any kind, Boxes or small Code panels, and its
 * edges join them. It ranks the nodes so every edge points down a layer
 * or more, orders each layer to cross as few edges as it can, places
 * the nodes so edges run as straight as their neighbors allow, and
 * routes each edge between the layers, past the nodes in its way
 * rather than through them. A control-flow graph of basic blocks or a
 * proof's dependency DAG needs no coordinates at all.
 *
 * The steps follow the classic method. Cycles are broken by turning
 * the edges a depth-first search finds going back up, and those are
 * drawn the way they were written. Ranks come from the longest path,
 * then a node that only feeds others moves down to sit just above the
 * first of them. An edge spanning several layers passes through a
 * point on each, which the ordering and placement treat as a node of
 * no width. Orders come from barycenter sweeps with adjacent swaps,
 * keeping the best seen. Positions minimize the squared run of every
 * edge, weighted to straighten long ones, subject to each layer's
 * order and spacing, solved exactly a layer at a time by pooling
 * adjacent violators.
 *
 * Everything here is deterministic and ties go to the order the author
 * listed things in, so the same graph always draws the same way, and a
 * graph grown by a node or an edge keeps the rest of its drawing.
 */

import type { Arrangement, RenderContext, Size } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { head } from "./layouts.ts";
import { PORT_STUB, portOf } from "./module.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

/** Which way the layers go, from the first to the last. */
export type Direction = "down" | "up" | "right" | "left";

/** An edge as written: "from->to", or an object with more to say. */
const edgeSchema = z.union([
  z.string(),
  z.object({
    from: z.string(),
    to: z.string(),
    label: z.string().optional(),
    color: z.string().optional(),
    dash: z.array(z.number().positive()).optional(),
  }),
]);

const graphProps = z.object({
  items: z.array(z.string()).min(1),
  edges: z.array(edgeSchema).default([]),
  direction: z.enum(["down", "up", "right", "left"]).default("down"),
  gap: z.number().nonnegative().default(0.6),
  layerGap: z.number().nonnegative().default(0.9),
  color: z.string().optional(),
  width: z.number().nonnegative().default(0.045),
  labelSize: z.number().positive().default(0.26),
});

type GraphProps = z.infer<typeof graphProps>;

/** An edge, resolved to the items it joins. */
export interface Edge {
  /** "from->to", its key and its name as a part. */
  readonly key: string;
  readonly from: number;
  readonly to: number;
  readonly label?: string;
  readonly color?: string;
  readonly dash?: readonly number[];
  /** The ports it ends on, "api.db->store.sql": parts of its items. */
  readonly fromPort?: string;
  readonly toPort?: string;
}

/** An edge's end: the item, and the port of it named after a dot. */
function splitEnd(end: string): { item: string; port?: string } {
  const dot = end.indexOf(".");
  return dot < 0
    ? { item: end }
    : { item: end.slice(0, dot), port: end.slice(dot + 1) };
}

/** How an edge was written, before it is checked against the items. */
type EdgeSpec = z.infer<typeof edgeSchema>;

/** The ends of an edge as written, or null when it is not "from->to". */
function endsOf(spec: unknown): { from: string; to: string } | null {
  if (typeof spec === "string") {
    const m = /^\s*([^\s>]+?)\s*(?:->|→)\s*([^\s>]+?)\s*$/.exec(spec);
    return m === null ? null : { from: m[1]!, to: m[2]! };
  }
  if (typeof spec === "object" && spec !== null) {
    const { from, to } = spec as { from?: unknown; to?: unknown };
    return typeof from === "string" && typeof to === "string"
      ? { from, to }
      : null;
  }
  return null;
}

/** An edge's key: its ends joined by an arrow. */
export function edgeKey(from: string, to: string): string {
  return `${from}->${to}`;
}

/**
 * The edges as given, checked against the items. A name that is not
 * an item is an error naming the edge; a repeated edge is drawn once,
 * with a warning.
 */
function resolveEdges(
  items: readonly string[],
  specs: readonly EdgeSpec[],
  warn: (message: string) => void,
): Edge[] {
  const index = new Map(items.map((id, i) => [id, i]));
  const out: Edge[] = [];
  const seen = new Set<string>();
  specs.forEach((spec, k) => {
    const ends = endsOf(spec);
    if (ends === null) {
      throw new RenderError(
        `edge ${JSON.stringify(spec)} is not an edge: write "from->to", such as "bb1->bb2", or {"from": "bb1", "to": "bb2", "label": "Some"}`,
        `edges[${k}]`,
      );
    }
    const from = splitEnd(ends.from);
    const to = splitEnd(ends.to);
    for (const end of [from.item, to.item]) {
      if (!index.has(end)) {
        throw new RenderError(
          `edge "${edgeKey(ends.from, ends.to)}" names "${end}", which is not one of the graph's items${suggest(end, items)}; every edge joins two of its "items"`,
          `edges[${k}]`,
        );
      }
    }
    const key = edgeKey(ends.from, ends.to);
    if (seen.has(key)) {
      warn(`the edge "${key}" is listed twice; it is drawn once`);
      return;
    }
    seen.add(key);
    const o: Exclude<EdgeSpec, string> =
      typeof spec === "string" ? { from: ends.from, to: ends.to } : spec;
    out.push({
      key,
      from: index.get(from.item)!,
      to: index.get(to.item)!,
      ...(from.port === undefined ? {} : { fromPort: from.port }),
      ...(to.port === undefined ? {} : { toPort: to.port }),
      ...(o.label === undefined ? {} : { label: o.label }),
      ...(o.color === undefined ? {} : { color: o.color }),
      ...(o.dash === undefined ? {} : { dash: o.dash }),
    });
  });
  return out;
}

// ----- Layering ---------------------------------------------------------------

/** A node of the layered graph: an item, or a point an edge passes. */
interface Vertex {
  /** The item's index, or -1 for a point on a long edge. */
  readonly item: number;
  /** Its extent along its layer. */
  readonly along: number;
  /** Its extent across, in the direction the layers go. */
  readonly across: number;
  layer: number;
}

/** An edge of the layered graph, between adjacent layers. */
interface Link {
  readonly upper: number;
  readonly lower: number;
  /** How hard placement pulls its ends into line. */
  readonly weight: number;
}

/** One edge's way through the layers, from its upper end to its lower. */
interface Chain {
  readonly edge: number;
  /** Vertices from the upper end to the lower, points between. */
  readonly vertices: readonly number[];
  /** Drawn from the lower end to the upper, as it was written. */
  readonly reversed: boolean;
}

/** A graph laid out, in the frame where layers go down. */
export interface Layered {
  /** Each vertex's center: along its layer, then down the layers. */
  readonly at: readonly Vec[];
  readonly vertices: readonly Vertex[];
  readonly chains: readonly Chain[];
  /** Edges from an item to itself, by edge index. */
  readonly loops: readonly number[];
  /** Each layer's depth at its middle, and how thick it is. */
  readonly layers: readonly { depth: number; thick: number }[];
}

/** How far a loop from a node back to itself reaches out of its side. */
const LOOP_REACH = 0.55;

/**
 * Lays a graph out in layers: sizes are each item's extent along its
 * layer and across it. Positions are in a frame where the layers go
 * down from depth 0; the caller centers them.
 */
export function layered(
  sizes: readonly { along: number; across: number }[],
  edges: readonly Edge[],
  opts: { gap: number; layerGap: number; labelWidth?: (e: Edge) => number },
): Layered {
  const n = sizes.length;
  const loops: number[] = [];
  const proper: { edge: number; from: number; to: number }[] = [];
  edges.forEach((e, k) => {
    if (e.from === e.to) {
      loops.push(k);
    } else {
      proper.push({ edge: k, from: e.from, to: e.to });
    }
  });

  // Break cycles: an edge a depth-first search, in item order, finds
  // pointing back to a node still on its path is turned around.
  const out = Array.from({ length: n }, () => [] as number[]);
  proper.forEach((e, k) => out[e.from]!.push(k));
  const state = new Array<number>(n).fill(0);
  const reversed = new Set<number>();
  const visit = (v: number): void => {
    state[v] = 1;
    for (const k of out[v]!) {
      const w = proper[k]!.to;
      if (state[w] === 1) {
        reversed.add(k);
      } else if (state[w] === 0) {
        visit(w);
      }
    }
    state[v] = 2;
  };
  for (let v = 0; v < n; v++) {
    if (state[v] === 0) {
      visit(v);
    }
  }
  const dag = proper.map((e, k) =>
    reversed.has(k)
      ? { edge: e.edge, upper: e.to, lower: e.from }
      : { edge: e.edge, upper: e.from, lower: e.to },
  );

  // Ranks by the longest path from a source, in topological order.
  const preds = Array.from({ length: n }, () => [] as number[]);
  const succs = Array.from({ length: n }, () => [] as number[]);
  for (const e of dag) {
    preds[e.lower]!.push(e.upper);
    succs[e.upper]!.push(e.lower);
  }
  const order = topological(n, preds, succs);
  const rank = new Array<number>(n).fill(0);
  for (const v of order) {
    for (const u of preds[v]!) {
      rank[v] = Math.max(rank[v]!, rank[u]! + 1);
    }
  }
  // A node that only feeds others sits just above the first of them,
  // not at the top with a long edge down: a lemma used only late in a
  // proof enters where it is used.
  for (const v of [...order].reverse()) {
    if (preds[v]!.length === 0 && succs[v]!.length > 0) {
      rank[v] = Math.min(...succs[v]!.map((w) => rank[w]!)) - 1;
    }
  }
  // Ranks no node holds any longer close up.
  const used = [...new Set(rank)].sort((a, b) => a - b);
  const compact = new Map(used.map((r, i) => [r, i]));
  for (let v = 0; v < n; v++) {
    rank[v] = compact.get(rank[v]!)!;
  }
  const layerCount = used.length;

  // Points along edges that span more than one layer.
  const vertices: Vertex[] = sizes.map((s, i) => ({
    item: i,
    along: s.along,
    across: s.across,
    layer: rank[i]!,
  }));
  const links: Link[] = [];
  const chains: Chain[] = dag.map((e, k) => {
    const chain = [e.upper];
    const span = rank[e.lower]! - rank[e.upper]!;
    // A long edge's label sits on its middle point, which is as wide
    // as the label, so the layer makes room for it.
    const mid = Math.floor(span / 2);
    for (let r = 1; r < span; r++) {
      const label = r === mid ? (opts.labelWidth?.(edges[e.edge]!) ?? 0) : 0;
      vertices.push({
        item: -1,
        along: label,
        across: 0,
        layer: rank[e.upper]! + r,
      });
      chain.push(vertices.length - 1);
    }
    chain.push(e.lower);
    for (let j = 0; j + 1 < chain.length; j++) {
      const a = vertices[chain[j]!]!.item < 0;
      const b = vertices[chain[j + 1]!]!.item < 0;
      links.push({
        upper: chain[j]!,
        lower: chain[j + 1]!,
        weight: a && b ? 8 : a || b ? 2 : 1,
      });
    }
    return { edge: e.edge, vertices: chain, reversed: reversed.has(k) };
  });

  const layers = orderLayers(vertices, links, layerCount);
  const along = placeAlong(vertices, links, layers, opts.gap);

  // Depths: each layer as thick as its thickest item.
  const thick = layers.map((l) =>
    Math.max(0, ...l.map((v) => vertices[v]!.across)),
  );
  const depths: number[] = [];
  let d = 0;
  thick.forEach((t) => {
    depths.push(d + t / 2);
    d += t + opts.layerGap;
  });
  return {
    at: vertices.map((v, i): Vec => [along[i]!, depths[v.layer]!]),
    vertices,
    chains,
    loops,
    layers: depths.map((depth, k) => ({ depth, thick: thick[k]! })),
  };
}

/** Nodes in an order where each comes after all its predecessors. */
function topological(
  n: number,
  preds: readonly (readonly number[])[],
  succs: readonly (readonly number[])[],
): number[] {
  const waiting = preds.map((p) => p.length);
  const ready: number[] = [];
  for (let v = 0; v < n; v++) {
    if (waiting[v] === 0) {
      ready.push(v);
    }
  }
  const out: number[] = [];
  while (ready.length > 0) {
    const v = ready.shift()!;
    out.push(v);
    for (const w of succs[v]!) {
      if (--waiting[w]! === 0) {
        ready.push(w);
      }
    }
  }
  return out;
}

/** Sweeps of barycenter ordering, down and up, before settling. */
const SWEEPS = 24;

/**
 * Each layer's vertices in order along it, crossing as few links as
 * the sweeps find. Items start in the order listed, and points on long
 * edges by the edge's place in the list, so ties keep the author's
 * order: a branch listed first is drawn first.
 */
function orderLayers(
  vertices: readonly Vertex[],
  links: readonly Link[],
  count: number,
): number[][] {
  const layers: number[][] = Array.from({ length: count }, () => []);
  vertices.forEach((v, i) => layers[v.layer]!.push(i));
  const up = vertices.map(() => [] as number[]);
  const down = vertices.map(() => [] as number[]);
  for (const l of links) {
    up[l.lower]!.push(l.upper);
    down[l.upper]!.push(l.lower);
  }
  const pos = new Array<number>(vertices.length).fill(0);
  const index = (ls: readonly number[][]) => {
    for (const l of ls) {
      l.forEach((v, k) => (pos[v] = k));
    }
  };
  index(layers);
  const crossings = (): number => {
    let total = 0;
    for (let k = 0; k + 1 < count; k++) {
      total += crossingsBetween(layers[k]!, down, pos);
    }
    return total;
  };
  let best = layers.map((l) => [...l]);
  let fewest = crossings();
  for (let sweep = 0; sweep < SWEEPS && fewest > 0; sweep++) {
    const downward = sweep % 2 === 0;
    const range = downward
      ? Array.from({ length: count - 1 }, (_, k) => k + 1)
      : Array.from({ length: count - 1 }, (_, k) => count - 2 - k);
    for (const k of range) {
      const near = downward ? up : down;
      const layer = layers[k]!;
      const bary = new Map(
        layer.map((v) => {
          const ns = near[v]!;
          return [
            v,
            ns.length === 0
              ? pos[v]!
              : ns.reduce((s, w) => s + pos[w]!, 0) / ns.length,
          ];
        }),
      );
      // A stable sort keeps the current order among equals.
      layer.sort((a, b) => bary.get(a)! - bary.get(b)!);
      layer.forEach((v, j) => (pos[v] = j));
    }
    transpose(layers, up, down, pos);
    const now = crossings();
    if (now < fewest) {
      fewest = now;
      best = layers.map((l) => [...l]);
    }
  }
  index(best);
  return best;
}

/** Links crossing between a layer and the next. */
function crossingsBetween(
  layer: readonly number[],
  down: readonly (readonly number[])[],
  pos: readonly number[],
): number {
  const pairs: [number, number][] = [];
  for (const v of layer) {
    for (const w of down[v]!) {
      pairs.push([pos[v]!, pos[w]!]);
    }
  }
  let total = 0;
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const [a0, a1] = pairs[i]!;
      const [b0, b1] = pairs[j]!;
      if ((a0 - b0) * (a1 - b1) < 0) {
        total++;
      }
    }
  }
  return total;
}

/**
 * Swaps neighbors in a layer wherever that crosses fewer links with
 * the layers either side, until no swap helps.
 */
function transpose(
  layers: number[][],
  up: readonly (readonly number[])[],
  down: readonly (readonly number[])[],
  pos: number[],
): void {
  // Crossings among the links of two neighbors, a left of b.
  const cost = (a: number, b: number): number => {
    let c = 0;
    for (const near of [up, down]) {
      for (const x of near[a]!) {
        for (const y of near[b]!) {
          if (pos[x]! > pos[y]!) {
            c++;
          }
        }
      }
    }
    return c;
  };
  for (let round = 0; round < 8; round++) {
    let improved = false;
    for (const layer of layers) {
      for (let j = 0; j + 1 < layer.length; j++) {
        const a = layer[j]!;
        const b = layer[j + 1]!;
        if (cost(b, a) < cost(a, b)) {
          layer[j] = b;
          layer[j + 1] = a;
          pos[a] = j + 1;
          pos[b] = j;
          improved = true;
        }
      }
    }
    if (!improved) {
      break;
    }
  }
}

/** Rounds of placement, alternately down and up the layers. */
const PLACEMENT_ROUNDS = 40;

/**
 * Where each vertex sits along its layer: as near the weighted mean of
 * its neighbors in the layers either side as its layer's order and
 * spacing allow. Points on long edges keep closer to each other than
 * items do, so edges pass between nodes in narrow channels.
 */
function placeAlong(
  vertices: readonly Vertex[],
  links: readonly Link[],
  layers: readonly (readonly number[])[],
  gap: number,
): number[] {
  const near = vertices.map(() => [] as { v: number; w: number }[]);
  for (const l of links) {
    near[l.upper]!.push({ v: l.lower, w: l.weight });
    near[l.lower]!.push({ v: l.upper, w: l.weight });
  }
  const point = (v: number) => vertices[v]!.item < 0;
  const room = (a: number, b: number): number => {
    const half = (vertices[a]!.along + vertices[b]!.along) / 2;
    const space =
      point(a) && point(b)
        ? Math.min(gap, 0.3)
        : point(a) || point(b)
          ? Math.min(gap, 0.4)
          : gap;
    return half + space;
  };
  const x = new Array<number>(vertices.length).fill(0);
  // Start each layer packed and centered.
  for (const layer of layers) {
    let cursor = 0;
    layer.forEach((v, j) => {
      if (j > 0) {
        cursor += room(layer[j - 1]!, v);
      }
      x[v] = cursor;
    });
    for (const v of layer) {
      x[v] = x[v]! - cursor / 2;
    }
  }
  for (let round = 0; round < PLACEMENT_ROUNDS; round++) {
    const order = round % 2 === 0 ? layers : [...layers].reverse();
    for (const layer of order) {
      const targets = layer.map((v) => {
        const ns = near[v]!;
        const w = ns.reduce((s, q) => s + q.w, 0);
        return w === 0
          ? { t: x[v]!, w: 0.01 }
          : { t: ns.reduce((s, q) => s + q.w * x[q.v]!, 0) / w, w };
      });
      const seps = layer.slice(1).map((v, j) => room(layer[j]!, v));
      const placed = isotonic(targets, seps);
      layer.forEach((v, j) => (x[v] = placed[j]!));
    }
  }
  return x;
}

/**
 * Positions in a fixed order, at least `seps` apart, as near their
 * targets as can be in the weighted least-squares sense. With each
 * position less the spacing before it, this is isotonic regression,
 * which pooling adjacent violators solves exactly.
 */
export function isotonic(
  targets: readonly { t: number; w: number }[],
  seps: readonly number[],
): number[] {
  const offset = [0];
  for (const s of seps) {
    offset.push(offset.at(-1)! + s);
  }
  const blocks: { w: number; sum: number; count: number }[] = [];
  targets.forEach(({ t, w }, i) => {
    blocks.push({ w, sum: w * (t - offset[i]!), count: 1 });
    while (blocks.length > 1) {
      const b = blocks.at(-1)!;
      const a = blocks.at(-2)!;
      if (a.sum / a.w <= b.sum / b.w) {
        break;
      }
      blocks.pop();
      blocks[blocks.length - 1] = {
        w: a.w + b.w,
        sum: a.sum + b.sum,
        count: a.count + b.count,
      };
    }
  });
  const out: number[] = [];
  for (const b of blocks) {
    for (let k = 0; k < b.count; k++) {
      out.push(b.sum / b.w + offset[out.length]!);
    }
  }
  return out;
}

// ----- Drawing ----------------------------------------------------------------

/** The size of an item along its layer and across, for a direction. */
function oriented(
  s: Size,
  direction: Direction,
): { along: number; across: number } {
  return direction === "down" || direction === "up"
    ? { along: s.width, across: s.height }
    : { along: s.height, across: s.width };
}

/**
 * From the layered frame, where layers go down from depth 0, to the
 * graph's own: down the page, up it, or across it left to right (items
 * of a layer top to bottom) or right to left.
 */
function toScene(direction: Direction, [u, d]: Vec): Vec {
  switch (direction) {
    case "down":
      return [u, -d];
    case "up":
      return [u, d];
    case "right":
      return [d, -u];
    case "left":
      return [-d, -u];
  }
}

interface Laid {
  readonly edges: readonly Edge[];
  readonly layout: Layered;
  readonly width: number;
  readonly height: number;
  /** Where the layered frame's origin lands, from the graph's center. */
  readonly origin: Vec;
  /** A vertex's center, from the graph's center. */
  center(v: number): Vec;
}

/** Measures an element tree, as a render context does. */
type Measure = RenderContext["measure"];

/** A label's width along a layer, so a long edge makes room for it. */
function labelRoom(p: GraphProps, measure: Measure, e: Edge): number {
  if (e.label === undefined) {
    return 0;
  }
  const b = measure({
    kind: "text",
    text: e.label,
    size: p.labelSize,
  });
  const horizontal = p.direction === "down" || p.direction === "up";
  return (horizontal ? b.x1 - b.x0 : b.y1 - b.y0) + 0.3;
}

/** The graph laid out, from its props and its items' sizes. */
function lay(
  p: GraphProps,
  sizes: readonly Size[],
  measure: Measure,
  warn: (message: string) => void,
): Laid {
  const edges = resolveEdges(p.items, p.edges, warn);
  const layout = layered(
    sizes.map((s) => oriented(s, p.direction)),
    edges,
    {
      gap: p.gap,
      layerGap: p.layerGap,
      labelWidth: (e) => labelRoom(p, measure, e),
    },
  );
  // The box of everything, in the layered frame, then turned.
  let u0 = Infinity;
  let u1 = -Infinity;
  layout.vertices.forEach((v, i) => {
    u0 = Math.min(u0, layout.at[i]![0] - v.along / 2);
    u1 = Math.max(u1, layout.at[i]![0] + v.along / 2);
  });
  for (const k of layout.loops) {
    const i = edges[k]!.from;
    u1 = Math.max(
      u1,
      layout.at[i]![0] + layout.vertices[i]!.along / 2 + LOOP_REACH,
    );
  }
  const last = layout.layers.at(-1);
  const deep = last === undefined ? 0 : last.depth + last.thick / 2;
  const along = Math.max(0, u1 - u0);
  const vertical = p.direction === "down" || p.direction === "up";
  // The layered frame's middle goes to the graph's center.
  const mid = toScene(p.direction, [(u0 + u1) / 2, deep / 2]);
  const origin: Vec = [-mid[0], -mid[1]];
  return {
    edges,
    layout,
    width: vertical ? along : deep,
    height: vertical ? deep : along,
    origin,
    center: (v) => {
      const q = toScene(p.direction, layout.at[v]!);
      return [q[0] + origin[0], q[1] + origin[1]];
    },
  };
}

/** How far an edge stops short of the node it leaves or enters. */
const EDGE_GAP = 0.08;

/** A Graph's arrowheads, smaller than a Connector's: there are many. */
const GRAPH_HEAD = 0.18;

/** One piece of an edge's route, in the graph's own coordinates. */
interface Piece {
  readonly p0: Vec;
  readonly c1: Vec;
  readonly c2: Vec;
  readonly p1: Vec;
}

/**
 * An edge's route through the layers, in the layered frame, from its
 * upper end down to its lower: out of the bottom of the upper node at
 * its port, an S-curve leaving and arriving straight to each point
 * between, straight through the layer that point is in, and into the
 * top of the lower node at its port. Each point is tagged with the
 * vertex it moves with when the graph reflows.
 */
function chainPieces(
  layout: Layered,
  chain: Chain,
  port: (end: "upper" | "lower") => number,
): { pieces: [Vec, Vec, Vec, Vec][]; owners: [number, number][] } {
  const pieces: [Vec, Vec, Vec, Vec][] = [];
  const owners: [number, number][] = [];
  const vs = chain.vertices;
  let from: Vec = [
    port("upper"),
    layout.at[vs[0]!]![1] + layout.vertices[vs[0]!]!.across / 2,
  ];
  let fromOwner = vs[0]!;
  for (let j = 1; j < vs.length; j++) {
    const v = vs[j]!;
    const vertex = layout.vertices[v]!;
    const layer = layout.layers[vertex.layer]!;
    const point = vertex.item < 0;
    const enter: Vec = point
      ? [layout.at[v]![0], layer.depth - layer.thick / 2]
      : [port("lower"), layout.at[v]![1] - vertex.across / 2];
    const h = (enter[1] - from[1]) / 2;
    pieces.push([
      from,
      [from[0], from[1] + h],
      [enter[0], enter[1] - h],
      enter,
    ]);
    owners.push([fromOwner, v]);
    if (point) {
      const leave: Vec = [layout.at[v]![0], layer.depth + layer.thick / 2];
      if (leave[1] > enter[1] + 1e-9) {
        const third = (leave[1] - enter[1]) / 3;
        pieces.push([
          enter,
          [enter[0], enter[1] + third],
          [leave[0], leave[1] - third],
          leave,
        ]);
        owners.push([v, v]);
      }
      from = leave;
      fromOwner = v;
    }
  }
  return { pieces, owners };
}

/**
 * Where each edge leaves and enters its nodes along their sides: spread
 * across the middle of the side in the order of their other ends, so
 * edges fanning out of one node leave it apart and do not cross there.
 * Given a chain's index and which of its ends, the port's place along
 * the layer.
 */
function ports(
  layout: Layered,
): (chain: number, end: "upper" | "lower") => number {
  const at = layout.at;
  // Each side of a vertex: the chains through it, with their other end.
  const sides = new Map<
    number,
    { end: "upper" | "lower"; chain: number; other: number }[]
  >();
  const add = (v: number, end: "upper" | "lower", c: number, o: number) => {
    // Bottoms and tops apart: a vertex's upper ends leave its bottom.
    const key = v * 2 + (end === "upper" ? 0 : 1);
    sides.set(key, [...(sides.get(key) ?? []), { end, chain: c, other: o }]);
  };
  layout.chains.forEach((chain, c) => {
    const vs = chain.vertices;
    add(vs[0]!, "upper", c, vs[1]!);
    add(vs.at(-1)!, "lower", c, vs.at(-2)!);
  });
  const place = new Map<string, number>();
  for (const [key, list] of sides) {
    const v = Math.floor(key / 2);
    list.sort((a, b) => at[a.other]![0] - at[b.other]![0] || a.chain - b.chain);
    const n = list.length;
    const spread =
      n <= 1 ? 0 : Math.min(layout.vertices[v]!.along * 0.6, 0.4 * (n - 1));
    list.forEach(({ end, chain }, k) => {
      place.set(
        `${chain}/${end}`,
        n <= 1 ? at[v]![0] : at[v]![0] - spread / 2 + (spread * k) / (n - 1),
      );
    });
  }
  // An edge whose ends nearly line up runs straight: a kink of a few
  // hundredths reads as a wobble, not as a turn.
  layout.chains.forEach((chain, c) => {
    if (chain.vertices.length !== 2) {
      return;
    }
    const up = place.get(`${c}/upper`)!;
    const lo = place.get(`${c}/lower`)!;
    const m = (up + lo) / 2;
    const fits = (v: number) =>
      Math.abs(m - at[v]![0]) <= layout.vertices[v]!.along / 2 - 0.1;
    if (
      Math.abs(up - lo) < STRAIGHTEN &&
      fits(chain.vertices[0]!) &&
      fits(chain.vertices[1]!)
    ) {
      place.set(`${c}/upper`, m);
      place.set(`${c}/lower`, m);
    }
  });
  return (chain, end) => place.get(`${chain}/${end}`)!;
}

/** How far apart an edge's ends may be along a layer and still be lined up. */
const STRAIGHTEN = 0.25;

export const Graph = component({
  describe:
    'Lays out a directed graph in layers from its nodes and edges, with no placing by hand: each edge points down a layer or more ("direction": "right" for left to right), each layer is ordered to cross as few edges as it can, and edges are drawn between the layers, around the nodes in their way. Items may be any nodes, Boxes or small Code panels. An edge is "from->to", or {"from", "to", "label"?, "color"?, "dash"?}; an edge that closes a loop is drawn back up. Each edge is a part, "cfg.bb1->bb2", for focus, pulse and flow.',
  props: graphProps,
  arranges: "items",
  structure: ["edges"],
  arrange: (p, sizes, ctx) => {
    const laid = lay(
      p,
      sizes,
      (r) => ctx.measure(r),
      (m) => ctx.warn(m, "edges"),
    );
    return {
      width: laid.width,
      height: laid.height,
      centers: p.items.map((_, i) => laid.center(i)),
    };
  },
  // Each edge comes in with the later of the two items it joins, so a
  // word per item brings the graph in node by node, edges with them.
  itemParts: (props) => {
    const p = props as { items?: unknown; edges?: unknown } | undefined;
    if (!Array.isArray(p?.items)) {
      return undefined;
    }
    const items = p.items as unknown[];
    const parts: string[][] = items.map(() => []);
    for (const spec of Array.isArray(p.edges) ? p.edges : []) {
      const ends = endsOf(spec);
      const a = ends === null ? -1 : items.indexOf(splitEnd(ends.from).item);
      const b = ends === null ? -1 : items.indexOf(splitEnd(ends.to).item);
      if (a >= 0 && b >= 0) {
        parts[Math.max(a, b)]!.push(edgeKey(ends!.from, ends!.to));
      }
    }
    return parts;
  },
  // A set that adds edges may give each its own word.
  arrivals: (props) => {
    const edges = (props as { edges?: unknown } | undefined)?.edges;
    if (!Array.isArray(edges)) {
      return undefined;
    }
    const keys = edges
      .map(endsOf)
      .filter((e) => e !== null)
      .map((e) => edgeKey(e.from, e.to));
    return keys.length === 0 ? undefined : [...new Set(keys)];
  },
  render: (p, ctx) => {
    const a = ctx.arrangement;
    if (a === undefined) {
      return [];
    }
    return drawEdges(p, a, ctx);
  },
});

/**
 * The edges, routed where the graph puts its items. While the graph
 * reflows its items are on their way, so each point of a route moves
 * with the item it belongs to, and a point between two items moves
 * part of the way with each, so edges stay joined to what they join.
 */
function drawEdges(
  p: GraphProps,
  a: Arrangement,
  ctx: RenderContext,
): Element[] {
  const measure: Measure = (r) => ctx.measure(r);
  const laid = lay(p, a.sizes, measure, () => {});
  const { layout, edges } = laid;
  const moved = p.items.map((_, i): Vec => {
    const now = a.centers[i];
    const end = laid.center(i);
    return now === undefined ? [0, 0] : [now[0] - end[0], now[1] - end[1]];
  });
  const shiftOf = (chain: Chain, v: number): Vec => {
    const item = layout.vertices[v]!.item;
    if (item >= 0) {
      return moved[item]!;
    }
    // A point between two items, a share of the way along.
    const vs = chain.vertices;
    const j = vs.indexOf(v);
    const t = j / (vs.length - 1);
    const s = moved[layout.vertices[vs[0]!]!.item]!;
    const e = moved[layout.vertices[vs.at(-1)!]!.item]!;
    return [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t];
  };
  const place = (q: Vec, shift: Vec): Vec => {
    const s = toScene(p.direction, q);
    return [s[0] + laid.origin[0] + shift[0], s[1] + laid.origin[1] + shift[1]];
  };
  const portOf = ports(layout);
  const shafts: Shaft[] = [];
  layout.chains.forEach((chain, c) => {
    const e = edges[chain.edge]!;
    const { pieces, owners } = chainPieces(layout, chain, (end) =>
      portOf(c, end),
    );
    let scene: Piece[] = pieces.map((q, j) => {
      const [o0, o1] = owners[j]!;
      const s0 = shiftOf(chain, o0);
      const s1 = shiftOf(chain, o1);
      return {
        p0: place(q[0], s0),
        c1: place(q[1], s0),
        c2: place(q[2], s1),
        p1: place(q[3], s1),
      };
    });
    if (chain.reversed) {
      scene = scene
        .map((q) => ({ p0: q.p1, c1: q.c2, c2: q.c1, p1: q.p0 }))
        .reverse();
    }
    shafts.push(shaftOf(e, toPorts(e, scene, a, p.items)));
  });
  for (const k of layout.loops) {
    const e = edges[k]!;
    shafts.push(shaftOf(e, loopPieces(p, layout, laid, e, moved[e.from]!)));
  }
  // Labels keep clear of the items, of every other edge, and of each
  // other, in the order the edges are listed.
  const boxes = a.centers.map((c, i): Box => {
    const s = a.sizes[i] ?? { width: 0, height: 0 };
    return {
      x0: c[0] - s.width / 2,
      y0: c[1] - s.height / 2,
      x1: c[0] + s.width / 2,
      y1: c[1] + s.height / 2,
    };
  });
  // Each line as points close enough that none slips past a label,
  // with its head's corners.
  const lines = shafts.map((s) => [
    ...along(s.path),
    ...(s.head.d as P.Path).flatMap((sp) =>
      Array.from({ length: sp.pts.length / 2 }, (_, i): Vec => [
        sp.pts[2 * i]!,
        sp.pts[2 * i + 1]!,
      ]),
    ),
  ]);
  return shafts.map((s, k) => {
    const label = s.edge.label;
    if (label === undefined) {
      return edgeElement(p, s, null);
    }
    const others: Obstacles = {
      points: lines.filter((_, j) => j !== k).flat(),
      boxes,
    };
    return edgeElement(p, s, edgeLabel(p, s, label, others, measure));
  });
}

/**
 * An edge's route with each end that names a port moved onto it: the
 * end at the port's outer edge, and the curve leaving or entering it
 * along the port's way out, so the edge meets a Module's port head on
 * wherever the layers put the module. The layering itself takes no
 * account of ports. A port is a part across its item's edge (see
 * module.ts); a part that is not one is an error that says so.
 */
function toPorts(
  e: Edge,
  route: readonly Piece[],
  a: Arrangement,
  items: readonly string[],
): Piece[] {
  const out = [...route];
  const port = (i: number, name: string) => {
    const size = a.sizes[i];
    const c = a.centers[i];
    if (size === undefined || c === undefined) {
      return undefined;
    }
    const part = size.parts?.[name];
    if (part === undefined) {
      throw new RenderError(
        `edge "${e.key}" ends on "${items[i]}.${name}", but "${items[i]}" has no part "${name}"${suggest(name, Object.keys(size.parts ?? {}))}`,
        "edges",
      );
    }
    const box = {
      x0: -size.width / 2,
      y0: -size.height / 2,
      x1: size.width / 2,
      y1: size.height / 2,
    };
    const found = portOf(box, part);
    if (found === undefined) {
      throw new RenderError(
        `edge "${e.key}" ends on "${items[i]}.${name}", which is not a port: a port is a part across its node's edge, as a Module's are; end the edge on "${items[i]}" instead`,
        "edges",
      );
    }
    return {
      at: [c[0] + found.at[0], c[1] + found.at[1]] as Vec,
      dir: found.dir,
    };
  };
  if (e.fromPort !== undefined && out.length > 0) {
    const q = port(e.from, e.fromPort);
    if (q !== undefined) {
      const first = out[0]!;
      const reach = Math.max(
        PORT_STUB,
        Math.hypot(first.p1[0] - q.at[0], first.p1[1] - q.at[1]) / 2,
      );
      out[0] = {
        ...first,
        p0: q.at,
        c1: [q.at[0] + q.dir[0] * reach, q.at[1] + q.dir[1] * reach],
      };
    }
  }
  if (e.toPort !== undefined && out.length > 0) {
    const q = port(e.to, e.toPort);
    if (q !== undefined) {
      const last = out.at(-1)!;
      const reach = Math.max(
        PORT_STUB,
        Math.hypot(last.p0[0] - q.at[0], last.p0[1] - q.at[1]) / 2,
      );
      out[out.length - 1] = {
        ...last,
        p1: q.at,
        c2: [q.at[0] + q.dir[0] * reach, q.at[1] + q.dir[1] * reach],
      };
    }
  }
  return out;
}

/** A loop from an item back to itself, out of its side and round. */
function loopPieces(
  p: GraphProps,
  layout: Layered,
  laid: Laid,
  e: Edge,
  shift: Vec,
): Piece[] {
  const v = layout.vertices[e.from]!;
  const [u, d] = layout.at[e.from]!;
  const side = u + v.along / 2;
  const reach = Math.min(v.across * 0.3, 0.3);
  const q = (pt: Vec): Vec => {
    const s = toScene(p.direction, pt);
    return [s[0] + laid.origin[0] + shift[0], s[1] + laid.origin[1] + shift[1]];
  };
  const out = LOOP_REACH;
  return [
    {
      p0: q([side, d - reach]),
      c1: q([side + out, d - reach - 0.15]),
      c2: q([side + out, d + reach + 0.15]),
      p1: q([side, d + reach]),
    },
  ];
}

/** An edge's line as drawn, before its label is placed. */
interface Shaft {
  readonly edge: Edge;
  /** The shaft, stopping where the head begins. */
  readonly path: P.Path;
  readonly head: PathElement;
  /** Where it leaves and where it arrives, after the gaps. */
  readonly start: Vec;
  readonly end: Vec;
}

/**
 * An edge's shaft along its route, stopping short of both ends, and an
 * arrowhead at its end, turned along the line there.
 */
function shaftOf(e: Edge, route: readonly Piece[]): Shaft {
  const pieces = trimmed(route, EDGE_GAP);
  const first = pieces[0]!;
  const last = pieces.at(-1)!;
  let length = 0;
  for (const q of pieces) {
    length += Math.hypot(q.p1[0] - q.p0[0], q.p1[1] - q.p0[1]);
  }
  const size = Math.max(0.1, Math.min(GRAPH_HEAD, length / 3.3));
  const dir = unit(sub(last.p1, last.c2, last.p0));
  const tip = last.p1;
  const end: Vec = [tip[0] - dir[0] * size, tip[1] - dir[1] * size];
  const shaft = new P.PathBuilder().moveTo(first.p0[0], first.p0[1]);
  pieces.forEach((q, j) => {
    const final = j === pieces.length - 1;
    const c2: Vec = final
      ? [q.c2[0] - dir[0] * size, q.c2[1] - dir[1] * size]
      : q.c2;
    const p1 = final ? end : q.p1;
    shaft.cubicTo(q.c1[0], q.c1[1], c2[0], c2[1], p1[0], p1[1]);
  });
  return {
    edge: e,
    path: shaft.build(),
    head: head("head", tip, dir, size),
    start: first.p0,
    end: tip,
  };
}

/**
 * An edge as drawn, keyed by its ends, so it keeps its identity as the
 * graph around it changes.
 */
function edgeElement(
  p: GraphProps,
  s: Shaft,
  label: TextElement | null,
): Element {
  const e = s.edge;
  const color = e.color ?? p.color;
  return {
    kind: "group",
    key: e.key,
    width: p.width,
    ...(color === undefined ? {} : { color }),
    ...(e.dash === undefined ? {} : { dash: [...e.dash] }),
    children: [
      { kind: "path", key: "shaft", d: s.path, fill: null },
      s.head,
      ...(label === null ? [] : [label]),
    ],
  };
}

/** Between an edge label and its line. */
const LABEL_CLEAR = 0.1;

/** Points along a path, by arc length, no further apart than `step`. */
function along(path: P.Path, step = 0.04): Vec[] {
  const n = Math.max(2, Math.ceil(P.pathLength(path) / step));
  return Array.from({ length: n + 1 }, (_, i) => P.pointAt(path, i / n)!);
}

/** Where along its edge a label may sit, the middle first. */
const LABEL_STOPS = [0.5, 0.38, 0.62, 0.26, 0.74];

/** What a label must keep clear of: lines as points, and boxes. */
interface Obstacles {
  readonly points: readonly Vec[];
  readonly boxes: Box[];
}

/**
 * A label beside its edge, where it hides the least of the rest of the
 * graph. It goes on the side the edge heads toward, so the labels of
 * two branches leaving one node sit apart: left or right of an edge
 * going down the page, above or below one going across. It stands
 * clear of the whole stretch of its own line level with it, not only
 * the point it is beside, since an edge that turns runs nearly flat
 * in its middle. Among the stops along the edge and both sides, it
 * takes the place that covers the fewest other lines, nodes and
 * labels, nearest the middle on the preferred side when that is a tie.
 */
function edgeLabel(
  p: GraphProps,
  s: Shaft,
  text: string,
  others: Obstacles,
  measure: Measure,
): TextElement {
  const m = measure({ kind: "text", text, size: p.labelSize });
  const w = m.x1 - m.x0;
  const h = m.y1 - m.y0;
  const samples = along(s.path);
  const vertical = p.direction === "down" || p.direction === "up";
  const preferred = vertical
    ? s.end[0] < s.start[0] - 1e-6
      ? -1
      : 1
    : s.end[1] < s.start[1] - 1e-6
      ? -1
      : 1;
  let best: { score: number; label: TextElement; box: Box } | null = null;
  LABEL_STOPS.forEach((t, k) => {
    const at = P.pointAt(s.path, t)!;
    for (const side of [preferred, -preferred]) {
      // Clear of its own line across the label's span along it.
      const span = vertical ? h / 2 + 0.05 : w / 2 + 0.05;
      const level = samples.filter((q) =>
        vertical
          ? Math.abs(q[1] - at[1]) <= span
          : Math.abs(q[0] - at[0]) <= span,
      );
      const across = level.map((q) => (vertical ? q[0] : q[1]));
      const edge =
        side > 0
          ? Math.max(vertical ? at[0] : at[1], ...across)
          : Math.min(vertical ? at[0] : at[1], ...across);
      const near = edge + side * LABEL_CLEAR;
      const box: Box = vertical
        ? {
            x0: side > 0 ? near : near - w,
            x1: side > 0 ? near + w : near,
            y0: at[1] - h / 2,
            y1: at[1] + h / 2,
          }
        : {
            x0: at[0] - w / 2,
            x1: at[0] + w / 2,
            y0: side > 0 ? near : near - h,
            y1: side > 0 ? near + h : near,
          };
      const pad = 0.04;
      const hit = others.points.filter(
        (q) =>
          q[0] > box.x0 - pad &&
          q[0] < box.x1 + pad &&
          q[1] > box.y0 - pad &&
          q[1] < box.y1 + pad,
      ).length;
      const covered = others.boxes.filter(
        (b) =>
          b.x0 < box.x1 + pad &&
          b.x1 > box.x0 - pad &&
          b.y0 < box.y1 + pad &&
          b.y1 > box.y0 - pad,
      ).length;
      const score =
        hit + 20 * covered + k * 0.01 + (side === preferred ? 0 : 0.005);
      if (best === null || score < best.score) {
        best = {
          score,
          box,
          label: vertical
            ? {
                kind: "text",
                key: "label",
                text,
                size: p.labelSize,
                at: [near, at[1]],
                align: side > 0 ? "left" : "right",
                valign: "middle",
              }
            : {
                kind: "text",
                key: "label",
                text,
                size: p.labelSize,
                at: [at[0], near],
                align: "center",
                valign: side > 0 ? "bottom" : "top",
              },
        };
      }
    }
  });
  const chosen = best as unknown as { label: TextElement; box: Box };
  others.boxes.push(chosen.box);
  return chosen.label;
}

/** A route with its ends pulled in by `gap` along their tangents. */
function trimmed(route: readonly Piece[], gap: number): Piece[] {
  const out = route.map((q) => ({ ...q }));
  const first = out[0]!;
  const d0 = unit(sub(first.c1, first.p0, first.p1));
  out[0] = {
    ...first,
    p0: [first.p0[0] + d0[0] * gap, first.p0[1] + d0[1] * gap],
    c1: [first.c1[0] + d0[0] * gap, first.c1[1] + d0[1] * gap],
  };
  const last = out.at(-1)!;
  const d1 = unit(sub(last.p1, last.c2, last.p0));
  out[out.length - 1] = {
    ...last,
    p1: [last.p1[0] - d1[0] * gap, last.p1[1] - d1[1] * gap],
    c2: [last.c2[0] - d1[0] * gap, last.c2[1] - d1[1] * gap],
  };
  return out;
}

/** b to a, or, where they coincide, `fallback` to a. */
function sub(a: Vec, b: Vec, fallback: Vec): Vec {
  const d: Vec = [a[0] - b[0], a[1] - b[1]];
  return Math.hypot(d[0], d[1]) > 1e-9
    ? d
    : [a[0] - fallback[0], a[1] - fallback[1]];
}

function unit(v: Vec): Vec {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

/**
 * The size a graph takes laid out in a direction, for advice on one
 * too large for the frame: what turning it would make of it.
 */
export function graphSize(
  props: unknown,
  sizes: readonly Size[],
  direction: Direction,
  measure: RenderContext["measure"],
): { width: number; height: number } | null {
  const parsed = graphProps.safeParse(props);
  if (!parsed.success || parsed.data.items.length !== sizes.length) {
    return null;
  }
  const p = { ...parsed.data, direction };
  try {
    const laid = lay(p, sizes, measure, () => {});
    return { width: laid.width, height: laid.height };
  } catch {
    return null;
  }
}
