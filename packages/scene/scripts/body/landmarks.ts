/**
 * Where a body's structures lie by one another (scripts/body/nerves.ts):
 * the points a course is laid through, found on BodyParts3D's meshes,
 * most of them in a section across the limb, as an atlas of sections
 * shows them.
 */

import fs from "node:fs";
import path from "node:path";
import type { Side } from "../bodyparts3d.ts";
import { headerOf, meshOf, meshesOf } from "../bodyparts3d.ts";
import type { JoinedRun, Landmark, V, Where } from "../course.ts";
import { curveOf } from "../course.ts";
import type { Sources } from "./common.ts";
import { isaParents } from "./common.ts";

type Tri = readonly [V, V, V];
interface Solid {
  readonly tris: readonly Tri[];
  readonly lo: V;
  readonly hi: V;
}
/** A section's outline, stretch by stretch. */
export type Stretch = readonly [V, V];
export type Axis = "x" | "y" | "z";
const AXIS = { x: 0, y: 1, z: 2 } as const;

const plus = (a: V, b: V, k = 1): V => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const far = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The point `t` of the way from one to another. */
export const mid = (a: V, b: V, t = 0.5): V => plus(a, plus(b, a, -1), t);

/** The point of a stretch nearest p. */
function nearestOn([a, b]: Stretch, p: V): V {
  const d = plus(b, a, -1);
  const n = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t =
    n === 0
      ? 0
      : ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) /
        n;
  return plus(a, d, Math.max(0, Math.min(1, t)));
}

const crossed = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The point of a triangle nearest p. */
function nearestIn([a, b, c]: Tri, p: V): V {
  const [u, v, w] = [plus(b, a, -1), plus(c, a, -1), plus(p, a, -1)];
  const dot = (m: V, n: V) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
  const [uu, uv, vv, wu, wv] = [
    dot(u, u),
    dot(u, v),
    dot(v, v),
    dot(w, u),
    dot(w, v),
  ];
  const det = uu * vv - uv * uv;
  if (det > 1e-12) {
    const [s, t] = [(vv * wu - uv * wv) / det, (uu * wv - uv * wu) / det];
    if (s >= 0 && t >= 0 && s + t <= 1) {
      return plus(plus(a, u, s), v, t);
    }
  }
  const on = [nearestOn([a, b], p), nearestOn([b, c], p), nearestOn([c, a], p)];
  return on.reduce((m, q) => (far(q, p) < far(m, p) ? q : m));
}

/**
 * The point of a surface nearest p, and the way the surface faces about
 * it, `within` mm round.
 */
function nearestOf(tris: readonly Tri[], p: V, within = 3): { at: V; out: V } {
  let at: V = p;
  let best = Infinity;
  for (const t of tris) {
    const q = nearestIn(t, p);
    const d = far(p, q);
    if (d < best) {
      [best, at] = [d, q];
    }
  }
  let out: V = [0, 0, 0];
  for (const t of tris) {
    if (far(nearestIn(t, at), at) < within) {
      // As long as twice its area, so a large one counts for more.
      out = plus(out, crossed(plus(t[1], t[0], -1), plus(t[2], t[0], -1)));
    }
  }
  return { at, out: plus([0, 0, 0], out, 1 / Math.hypot(...out)) };
}

/** One body's structures, by BodyParts3D's names, "{side}" the side asked of. */
export class Body {
  private readonly solids = new Map<string, Solid>();
  private readonly ctx: Sources;
  readonly side: Side;

  constructor(ctx: Sources, side: Side) {
    this.ctx = ctx;
    this.side = side;
  }

  /** The way a word points from the body's own standpoint, 1 mm of it. */
  way(w: Where): V {
    const out = this.side === "right" ? -1 : 1;
    return {
      lateral: [out, 0, 0],
      medial: [-out, 0, 0],
      before: [0, -1, 0],
      behind: [0, 1, 0],
      above: [0, 0, 1],
      below: [0, 0, -1],
    }[w] as unknown as V;
  }

  /** A point moved these many millimeters each way. */
  off(p: V, by: { readonly [W in Where]?: number }): V {
    return (Object.entries(by) as [Where, number][]).reduce(
      (q, [w, mm]) => plus(q, this.way(w), mm),
      p,
    );
  }

  /** A name with its side: "{side} femur" of the right is "right femur". */
  name(term: string): string {
    return term.replace("{side}", this.side);
  }

  /**
   * A structure's triangles: the mesh that names itself so in its
   * header, which for a vessel is its own stretch without its branches,
   * or else every mesh of the concept.
   */
  solid(term: string): Solid {
    const name = this.name(term);
    const had = this.solids.get(name);
    if (had !== undefined) {
      return had;
    }
    // A mesh its lists name only by its class is asked for by its file.
    const all = /^FJ\d+M?$/.test(name)
      ? [name]
      : [
          ...new Set(
            [name, name.toLowerCase()].flatMap((n) => {
              try {
                return [...meshesOf(this.ctx.lists, n)];
              } catch {
                return [];
              }
            }),
          ),
        ];
    const own = all.filter(
      (el) =>
        headerOf(this.ctx.data, el).name.toLowerCase() === name.toLowerCase(),
    );
    const els = own.length > 0 ? own : all.length > 0 ? all : this.headed(name);
    if (els.length === 0) {
      throw new Error(`no mesh is "${name}"`);
    }
    const tris = els.flatMap(
      (el) => meshOf(this.ctx.data, el).t as unknown as Tri[],
    );
    const lo = [0, 1, 2].map((k) =>
      tris.reduce((m, t) => Math.min(m, t[0][k]!, t[1][k]!, t[2][k]!), 1e9),
    ) as unknown as V;
    const hi = [0, 1, 2].map((k) =>
      tris.reduce((m, t) => Math.max(m, t[0][k]!, t[1][k]!, t[2][k]!), -1e9),
    ) as unknown as V;
    const solid = { tris, lo, hi };
    this.solids.set(name, solid);
    return solid;
  }

  private byHeader: Map<string, string[]> | undefined;

  /** The meshes whose headers give this name, for one the lists don't. */
  private headed(name: string): string[] {
    if (this.byHeader === undefined) {
      this.byHeader = new Map();
      const dir = path.join(this.ctx.data, "bp3d-isa", "isa_BP3D_4.0_obj_99");
      for (const f of fs.readdirSync(dir).sort()) {
        if (f.endsWith(".obj")) {
          const el = f.slice(0, -4);
          const n = headerOf(this.ctx.data, el).name.toLowerCase();
          this.byHeader.set(n, [...(this.byHeader.get(n) ?? []), el]);
        }
      }
    }
    return this.byHeader.get(name.toLowerCase()) ?? [];
  }

  /** How high a point this share of the way up a structure is: 0 its foot, 1 its top. */
  up(term: string, share: number): number {
    const { lo, hi } = this.solid(term);
    return lo[2] + (hi[2] - lo[2]) * share;
  }

  /** A structure's outline where a plane square to `axis` cuts it. */
  section(term: string, axis: Axis, at: number): Stretch[] {
    const k = AXIS[axis];
    const { tris, lo, hi } = this.solid(term);
    if (at < lo[k] || at > hi[k]) {
      throw new Error(
        `${this.name(term)} has no section at ${axis} ${at.toFixed(0)}: it runs ${lo[k].toFixed(0)} to ${hi[k].toFixed(0)}`,
      );
    }
    const out: Stretch[] = [];
    for (const t of tris) {
      const cut: V[] = [];
      for (let i = 0; i < 3; i++) {
        const [a, b] = [t[i]!, t[(i + 1) % 3]!];
        if (a[k] > at !== b[k] > at) {
          cut.push(mid(a, b, (at - a[k]) / (b[k] - a[k])));
        }
      }
      if (cut.length === 2) {
        out.push([cut[0]!, cut[1]!]);
      }
    }
    return out;
  }

  /** A structure's outline where the plane through p square to `n` cuts it. */
  across(term: string, p: V, n: V): Stretch[] {
    const off = (q: V) =>
      (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] + (q[2] - p[2]) * n[2];
    return this.solid(term).tris.flatMap((t) => {
      const cut = [0, 1, 2].flatMap((i) => {
        const [a, b] = [t[i]!, t[(i + 1) % 3]!];
        const [da, db] = [off(a), off(b)];
        return da > 0 !== db > 0 ? [mid(a, b, da / (da - db))] : [];
      });
      return cut.length === 2 ? [[cut[0]!, cut[1]!] as const] : [];
    });
  }

  /** The middle of a structure's section: a vessel's, along its length. */
  center(term: string, axis: Axis, at: number): V {
    let s: V = [0, 0, 0];
    let n = 0;
    for (const [a, b] of this.section(term, axis, at)) {
      const w = far(a, b);
      s = plus(s, mid(a, b), w);
      n += w;
    }
    return [s[0] / n, s[1] / n, s[2] / n];
  }

  /** The point of a structure's section farthest one way. */
  edge(term: string, axis: Axis, at: number, way: Where): V {
    const d = this.way(way);
    return this.section(term, axis, at)
      .flat()
      .reduce((m, p) =>
        p[0] * d[0] + p[1] * d[1] + p[2] * d[2] >
        m[0] * d[0] + m[1] * d[1] + m[2] * d[2]
          ? p
          : m,
      );
  }

  /** The point of a whole structure farthest one way. */
  tip(term: string, way: Where): V {
    const d = this.way(way);
    return this.solid(term)
      .tris.flat()
      .reduce((m, p) =>
        p[0] * d[0] + p[1] * d[1] + p[2] * d[2] >
        m[0] * d[0] + m[1] * d[1] + m[2] * d[2]
          ? p
          : m,
      );
  }

  /** Midway between two structures where their sections come nearest. */
  gap(a: string, b: string, axis: Axis, at: number): V {
    const [sa, sb] = [this.section(a, axis, at), this.section(b, axis, at)];
    let best = Infinity;
    let out: V = [0, 0, 0];
    const ask = (p: V, to: readonly Stretch[]) => {
      for (const s of to) {
        const q = nearestOn(s, p);
        const d = far(p, q);
        if (d < best) {
          best = d;
          out = mid(p, q);
        }
      }
    };
    sa.forEach(([p]) => ask(p, sb));
    sb.forEach(([p]) => ask(p, sa));
    return out;
  }

  /** Where a straight line through p, one way and the other, meets a structure. */
  private along(term: string, p: V, way: Where): V[] {
    const d = this.way(way);
    const k = d.findIndex((c) => c !== 0);
    const [u, v] = [0, 1, 2].filter((i) => i !== k) as [number, number];
    const out: V[] = [];
    for (const [a, b, c] of this.solid(term).tris) {
      const det =
        (b[u]! - a[u]!) * (c[v]! - a[v]!) - (c[u]! - a[u]!) * (b[v]! - a[v]!);
      if (Math.abs(det) < 1e-12) {
        continue;
      }
      const w0 =
        ((b[u]! - p[u]!) * (c[v]! - p[v]!) -
          (c[u]! - p[u]!) * (b[v]! - p[v]!)) /
        det;
      const w1 =
        ((c[u]! - p[u]!) * (a[v]! - p[v]!) -
          (a[u]! - p[u]!) * (c[v]! - p[v]!)) /
        det;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
        const q = [...p] as [number, number, number];
        q[k] = w0 * a[k]! + w1 * b[k]! + w2 * c[k]!;
        out.push(q);
      }
    }
    return out.sort((a, b) => (a[k]! - b[k]!) * d[k]!);
  }

  /** The face a structure turns one way, on the line through p. */
  face(term: string, p: V, way: Where): V {
    const hits = this.along(term, p, way);
    if (hits.length === 0) {
      throw new Error(`${this.name(term)} turns no face ${way} there`);
    }
    return hits[hits.length - 1]!;
  }

  /**
   * The point of a structure's surface nearest p, and the way the surface
   * faces about it, `within` mm round.
   */
  onto(term: string, p: V, within = 3): { at: V; out: V } {
    return nearestOf(this.solid(term).tris, p, within);
  }

  /**
   * The middle of the widest hollow a structure leaves on the line
   * through p: a vertebra's canal, from front to back, or, `beyond` p
   * alone, a foramen out from the middle.
   */
  hollow(term: string, p: V, way: Where = "behind", beyond = false): V {
    const d = this.way(way);
    const k = d.findIndex((c) => c !== 0);
    const hits = this.along(term, p, way).filter(
      (q) => !beyond || (q[k]! - p[k]!) * d[k]! > 0,
    );
    let best: readonly [V, V] | undefined;
    // Beyond a point inside it, the first face met is the way out.
    for (let i = beyond ? 0 : 1; i + 1 < hits.length; i += 2) {
      const [a, b] = [hits[i]!, hits[i + 1]!];
      if (best === undefined || far(a, b) > far(...best)) {
        best = [a, b];
      }
    }
    if (best === undefined) {
      throw new Error(`${this.name(term)} has no hollow there`);
    }
    return mid(...best);
  }

  /**
   * The front wall of the canal these structures leave between them, on
   * the line through p from front to back: where the widest gap in all
   * of them begins. Vertebrae and the disk between them close it only
   * together, as each alone leaves it open above or below.
   */
  canal(terms: readonly string[], p: V): V {
    const hits = terms
      .flatMap((t) => this.along(t, p, "behind"))
      .map((q) => q[1])
      .sort((a, b) => a - b);
    let best: readonly [number, number] | undefined;
    hits.forEach((a, i) => {
      const b = hits[i + 1];
      if (
        b !== undefined &&
        b - a > (best === undefined ? 4 : best[1] - best[0]) &&
        !terms.some((t) => this.within(t, [p[0], (a + b) / 2, p[2]]))
      ) {
        best = [a, b];
      }
    });
    // Open behind, as between two arches: behind all there is.
    return [p[0], best?.[0] ?? hits[hits.length - 1]!, p[2]];
  }

  /** The under face of the topmost part of a structure, straight up and down p. */
  underside(term: string, p: V): V {
    const hits = this.along(term, p, "below");
    if (hits.length < 2) {
      throw new Error(`${this.name(term)} has nothing above or below there`);
    }
    return hits[1]!;
  }

  /** Whether p lies on this side of a structure: "behind" it, it straight ahead. */
  lies(p: V, where: Where, term: string): boolean {
    const d = this.way(where);
    const k = d.findIndex((c) => c !== 0);
    return this.along(term, p, where).some((q) => (p[k]! - q[k]!) * d[k]! > 0);
  }

  /** How many ways of two, up and out, meet an odd count of faces from p. */
  private odd(term: string, p: V): number {
    const { lo, hi } = this.solid(term);
    if (!p.every((c, k) => c > lo[k]! && c < hi[k]!)) {
      return 0;
    }
    return (["above", "lateral"] as const).filter((w) => {
      const d = this.way(w);
      const k = d.findIndex((c) => c !== 0);
      const past = this.along(term, p, w).filter(
        (q) => (q[k]! - p[k]!) * d[k]! > 0,
      );
      return past.length % 2 === 1;
    }).length;
  }

  /** Whether p is inside a closed mesh, by the two ways that agree. */
  holds(term: string, p: V): boolean {
    return this.odd(term, p) === 2;
  }

  /** Whether either way says p is inside: for a mesh with a tear in it. */
  private within(term: string, p: V): boolean {
    return this.odd(term, p) > 0;
  }
}

/** Every bone's own name in the lists, for what a nerve may not pass through. */
export function bones(ctx: Sources): string[] {
  const { lists } = ctx;
  const parents = isaParents(lists);
  const isBone = (fma: string, seen = new Set<string>()): boolean => {
    if (seen.has(fma)) {
      return false;
    }
    seen.add(fma);
    return (
      lists.name.get(fma) === "bone organ" ||
      (parents.get(fma) ?? []).some((p) => isBone(p, seen))
    );
  };
  return [...lists.isa]
    .filter(([fma, els]) => els.size === 1 && isBone(fma))
    .map(([fma]) => lists.name.get(fma)!);
}

/** What is wrong with a run as laid, each problem in words. */
export function wrongIn(
  body: Body,
  key: string,
  run: JoinedRun,
  bone: readonly string[],
): string[] {
  const out: string[] = [];
  for (const l of run.through) {
    for (const [where, terms] of Object.entries(l.lies ?? {}) as [
      Where,
      readonly string[],
    ][]) {
      for (const t of terms) {
        if (!body.lies(l.at, where, t)) {
          out.push(`${key}, ${l.is}: it isn't ${where} the ${body.name(t)}`);
        }
      }
    }
  }
  const through = new Map<string, number>();
  const line = curveOf(run);
  for (const [i, p] of line.entries()) {
    const q = line[i + 1] ?? line[i - 1]!;
    const far = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    for (const b of bone) {
      if (body.holds(b, p)) {
        through.set(b, (through.get(b) ?? 0) + far);
      }
    }
  }
  for (const [b, n] of through) {
    if (run.inside?.some((t) => body.name(t) === b) === true) {
      continue;
    }
    out.push(`${key} runs through the ${b}, for about ${Math.ceil(n)} mm`);
  }
  return out;
}

/** A landmark, with what it lies beside there by name. */
export function mark(
  body: Body,
  is: string,
  at: V,
  lies?: { readonly [W in Where]?: readonly string[] },
): Landmark {
  const round = at.map((c) => Math.round(c * 10) / 10) as unknown as V;
  return {
    is,
    at: round,
    ...(lies === undefined
      ? {}
      : {
          lies: Object.fromEntries(
            Object.entries(lies).map(([w, ts]) => [
              w,
              ts.map((t) => body.name(t)),
            ]),
          ),
        }),
  };
}

/**
 * Where a band fastens to a bone, from its end on: from the point of the
 * bone's surface nearest `at`, along the surface toward `to`, until the
 * way there is clear of the bone, each point with the band's two edges on
 * the bone as well. It lies half a millimeter off it.
 */
export function fastened(
  body: Body,
  bone: string,
  at: V,
  to: V,
  width: number,
  is: string,
): readonly Landmark[] {
  const OFF = 0.5;
  const STEP = 1.5;
  const on = (p: V) => {
    const { at: q, out } = body.onto(bone, p);
    return { at: plus(q, out, OFF), out };
  };
  const points: Landmark[] = [];
  let here = on(at);
  // The way its width lies, which turns only as the bone under it does.
  let side = crossed(here.out, plus(to, here.at, -1));
  for (let gone = 0; gone < 4 * width; gone += STEP) {
    const { at: q, out } = here;
    const way = plus(to, q, -1);
    const flat = crossed(crossed(out, side), out);
    side = plus([0, 0, 0], flat, width / 2 / Math.hypot(...flat));
    const along = crossed(side, out);
    // It lies on the bone for most of its width, at the least, or 6 mm.
    const clear =
      gone >= Math.min(0.8 * width, 6) &&
      (way[0] * out[0] + way[1] * out[1] + way[2] * out[2]) /
        Math.hypot(...way) >
        0.05;
    if (clear || Math.round(gone / STEP) % 2 === 0) {
      points.push({
        ...mark(body, gone === 0 ? is : `${is}, along the bone`, q),
        edges: [
          mark(body, "", on(plus(q, side, -1)).at).at,
          mark(body, "", on(plus(q, side)).at).at,
        ],
      });
    }
    if (clear) {
      return points;
    }
    here = on(plus(q, along, STEP / Math.hypot(...along)));
  }
  throw new Error(`a band never leaves the ${body.name(bone)}: ${is}`);
}
