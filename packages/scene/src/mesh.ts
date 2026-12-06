/**
 * Mesh: solid 3D drawn from flat faces, lit by a light and painted in
 * depth order.
 *
 * Faces are two-sided, with a color for each side, so paper, cards and
 * open shells read as the sheets they are. Order comes from a binary
 * space partition (bsp.ts) rather than a sort by depth, so layers of
 * folded paper and faces at odd slants cover each other as they should
 * from every side. A face the partition cuts is drawn as its pieces,
 * the first keeping the face's key and the rest keyed beneath it, so a
 * focus or a pulse on the face reaches all of them.
 *
 * A mesh shares the world and the camera of Surface, Points and Axes3D:
 * x right, y away, z up, turned by yaw and pitch about the node's
 * center.
 */

import type { RGBA } from "./color.ts";
import { formatColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import type { Item, Partition, Piece } from "./bsp.ts";
import {
  PartitionError,
  centroid,
  dot,
  normalOf,
  order,
  partition,
  relax,
} from "./bsp.ts";
import { dependencies, parse } from "./expr.ts";
import * as P from "./path.ts";
import type { Vec3, View } from "./three.ts";
import { camera3d, formula, view, yawBox } from "./three.ts";

// ----- Props ------------------------------------------------------------------

const vec3 = z.tuple([z.number(), z.number(), z.number()]);

/**
 * A name for a face or a line, so "node.name" can reach it: a word, with
 * no dots or dashes for an expression to read as something else.
 */
const nameSchema = z
  .string()
  .regex(
    /^[A-Za-z_][A-Za-z0-9_]*$/,
    'a name is letters, digits and "_", starting with a letter, such as "top" or "flap_2"',
  );

const faceSchema = z.union([
  z.array(z.number().int().nonnegative()),
  z
    .object({
      v: z.array(z.number().int().nonnegative()).optional(),
      points: z.array(vec3).optional(),
      key: nameSchema.optional(),
      color: z.string().optional(),
      back: z.string().optional(),
    })
    .strict(),
]);

const lineSchema = z
  .object({
    points: z.array(vec3).min(2),
    key: nameSchema.optional(),
    color: z.string().optional(),
    width: z.number().nonnegative().optional(),
    dash: z.array(z.number().nonnegative()).optional(),
  })
  .strict();

const range = z
  .tuple([z.number(), z.number()])
  .refine(([a, b]) => a < b, "a range runs from low to high: [min, max]");

const gridSchema = z.union([
  z.number().int().min(1).max(96),
  z.tuple([z.number().int().min(1).max(96), z.number().int().min(1).max(96)]),
]);

const surfaceSchema = z
  .object({
    x: z.string(),
    y: z.string(),
    z: z.string(),
    u: range.default([0, 1]),
    v: range.default([0, 1]),
    grid: gridSchema.default(24),
    key: nameSchema.optional(),
    color: z.string().optional(),
    back: z.string().optional(),
  })
  .strict();

const meshProps = z.object({
  points: z.array(vec3).optional(),
  faces: z.array(faceSchema).optional(),
  x: z.string().optional(),
  y: z.string().optional(),
  z: z.string().optional(),
  u: range.default([0, 1]),
  v: range.default([0, 1]),
  grid: gridSchema.default(24),
  surfaces: z.array(surfaceSchema).default([]),
  lines: z.array(lineSchema).default([]),
  color: z.string().default("blue"),
  back: z.string().optional(),
  shading: z.enum(["flat", "smooth", "none"]).default("flat"),
  light: vec3.optional(),
  ambient: z.number().min(0).max(1).default(0.4),
  edges: z.string().nullable().optional(),
  width: z.number().nonnegative().default(0.02),
  ...view,
});

type MeshProps = z.infer<typeof meshProps>;

/** The most faces a mesh may have, before any are cut. */
const MAX_FACES = 6000;

// ----- Geometry ---------------------------------------------------------------

/** A face or a line as the mesh holds it, in world coordinates. */
interface Shape {
  readonly key: string;
  /**
   * The anchor the shape belongs to: its own key for a face given in
   * "faces" or a line, its surface's for a cell of a keyed surface, and
   * none for a cell of the surface given by "x", "y" and "z".
   */
  readonly anchor?: string;
  /** A cell of a surface by formulas, rather than a face given. */
  readonly cell?: true;
  readonly points: readonly Vec3[];
  readonly line: boolean;
  /** Front and back colors of a face, or a line's color. */
  readonly color: RGBA;
  readonly back: RGBA;
  /** For a line. */
  readonly width?: number;
  readonly dash?: readonly number[];
}

interface Geometry {
  readonly shapes: readonly Shape[];
  /** Each face's normal; null for lines. */
  readonly normals: readonly (Vec3 | null)[];
  /** Named points, for anchors: each given point, p0, p1, .... */
  readonly named: Readonly<Record<string, Vec3>>;
  readonly partition: Partition;
  /**
   * For a closed solid, the side its faces' normals point to: 1 out of
   * it, -1 into it. A closed solid's inside never shows, so faces turned
   * away from the viewer are left undrawn. 0 for anything open.
   */
  readonly solid: number;
}

/**
 * Geometry by the props and param values it was built from. Turning
 * the view changes only the order its pieces are drawn in, so while the
 * user orbits, every frame finds its partition here rather than
 * building it again.
 */
const partitions = new Map<string, Geometry>();
const PARTITIONS_KEPT = 16;

/** Geometry by props, for render, anchors and bounds of one frame. */
const built = new WeakMap<object, Geometry>();

function geometry(p: MeshProps, ctx: RenderContext): Geometry {
  const memo = built.get(p);
  if (memo !== undefined) {
    return memo;
  }
  const id = geometryKey(p, ctx);
  const cached = id === undefined ? undefined : partitions.get(id);
  if (cached !== undefined && id !== undefined) {
    // Most recently used last, so the oldest goes first.
    partitions.delete(id);
    partitions.set(id, cached);
    built.set(p, cached);
    return cached;
  }
  const shapes = shapesOf(p, ctx);
  const items: Item[] = shapes.map((s) =>
    s.line ? { points: s.points, line: true } : { points: s.points },
  );
  if (p.shading === "smooth") {
    const vertexNormals = smoothNormals(shapes);
    shapes.forEach((s, k) => {
      if (!s.line) {
        items[k] = { points: s.points, attrs: vertexNormals[k]! };
      }
    });
  }
  let part: Partition;
  try {
    part = partition(items);
  } catch (err) {
    if (err instanceof PartitionError) {
      throw new RenderError(
        `${err.message}: faces that pass through each other are cut where they cross, and these cross too often; use fewer faces, or keep them from passing through each other`,
        "faces",
      );
    }
    throw err;
  }
  const named: Record<string, Vec3> = {};
  p.points?.forEach((q, k) => {
    named[`p${k}`] = q;
  });
  const g: Geometry = {
    shapes,
    normals: shapes.map((s) => (s.line ? null : normalOf(s.points))),
    named,
    partition: part,
    solid: solidity(shapes),
  };
  if (id !== undefined) {
    partitions.set(id, g);
    if (partitions.size > PARTITIONS_KEPT) {
      partitions.delete(partitions.keys().next().value!);
    }
  }
  built.set(p, g);
  return g;
}

/**
 * What the geometry depends on: every prop but the camera's, and the
 * value of each param its formulas read. Reading those through
 * ctx.params, as building the geometry would, lets the evaluator know
 * the node reads them even when the geometry comes from the cache.
 * Undefined when a formula does not parse, so that building it says
 * what is wrong.
 */
function geometryKey(p: MeshProps, ctx: RenderContext): string | undefined {
  const reads: Record<string, unknown> = {};
  for (const src of [
    p.x,
    p.y,
    p.z,
    ...p.surfaces.flatMap((sf) => [sf.x, sf.y, sf.z]),
  ]) {
    if (src === undefined) {
      continue;
    }
    let deps;
    try {
      deps = dependencies(parse(src));
    } catch {
      return undefined;
    }
    for (const name of deps.params) {
      if (name !== "u" && name !== "v") {
        reads[name] = ctx.params[name];
      }
    }
  }
  const { yaw: _y, pitch: _p, dist: _d, scale: _s, light: _l, ...rest } = p;
  return JSON.stringify([rest, reads]);
}

/** The faces and lines the props describe, checked. */
function shapesOf(p: MeshProps, ctx: RenderContext): Shape[] {
  const front = colorOf(p.color, "color");
  const back = p.back === undefined ? front : colorOf(p.back, "back");
  const out: Shape[] = [];
  const keys = new Set<string>();
  const claim = (key: string, prop: string) => {
    if (keys.has(key)) {
      throw new RenderError(
        `two faces or lines share the key "${key}"; give each its own`,
        prop,
      );
    }
    keys.add(key);
  };
  const formulas = [p.x, p.y, p.z].filter((f) => f !== undefined).length;
  if (formulas > 0) {
    if (formulas < 3) {
      throw new RenderError(
        'a surface by formula needs all three of "x", "y" and "z", each in u and v, such as "x": "cos(u) * (2 + cos(v))"',
        p.x === undefined ? "x" : p.y === undefined ? "y" : "z",
      );
    }
    const cells = gridFaces(
      { x: p.x!, y: p.y!, z: p.z!, u: p.u, v: p.v, grid: p.grid },
      "",
      "",
      ctx,
      front,
      back,
    );
    for (const c of cells) {
      keys.add(c.key);
    }
    out.push(...cells);
  }
  p.surfaces.forEach((sf, i) => {
    const prop = `surfaces.${i}`;
    const key = sf.key ?? `s${i}`;
    claim(key, `${prop}.key`);
    const c =
      sf.color === undefined ? front : colorOf(sf.color, `${prop}.color`);
    const b =
      sf.back !== undefined
        ? colorOf(sf.back, `${prop}.back`)
        : sf.color !== undefined && p.back === undefined
          ? c
          : back;
    out.push(...gridFaces(sf, `${key}/`, `${prop}.`, ctx, c, b, key));
  });
  if (p.faces !== undefined) {
    if (p.faces.length > MAX_FACES) {
      throw new RenderError(
        `${p.faces.length} faces is more than the ${MAX_FACES} a Mesh draws`,
        "faces",
      );
    }
    p.faces.forEach((f, i) => {
      const prop = `faces.${i}`;
      const spec = Array.isArray(f) ? { v: f } : f;
      if ((spec.v === undefined) === (spec.points === undefined)) {
        throw new RenderError(
          'a face is a list of point indices, [0, 1, 2], or {"v": [0, 1, 2]} or {"points": [[x, y, z], ...]}, with "key", "color" and "back" if wanted',
          prop,
        );
      }
      let pts: Vec3[];
      if (spec.v !== undefined) {
        const given = p.points;
        if (given === undefined) {
          throw new RenderError(
            `face ${i} lists point indices, but the Mesh has no "points" for them to index`,
            prop,
          );
        }
        pts = spec.v.map((k) => {
          const q = given[k];
          if (q === undefined) {
            throw new RenderError(
              `face ${i} names point ${k}, but "points" has ${given.length} (0 to ${given.length - 1})`,
              prop,
            );
          }
          return q;
        });
      } else {
        pts = spec.points!;
      }
      if (pts.length < 3) {
        throw new RenderError(
          `face ${i} has ${pts.length} point${pts.length === 1 ? "" : "s"}; a face needs at least 3`,
          prop,
        );
      }
      if (!pts.every((q) => q.every(Number.isFinite))) {
        throw new RenderError(
          `face ${i} has a coordinate that is not a finite number`,
          prop,
        );
      }
      const key = spec.key ?? `f${i}`;
      claim(key, `${prop}.key`);
      const anchor = key;
      const c =
        spec.color === undefined ? front : colorOf(spec.color, `${prop}.color`);
      out.push({
        key,
        anchor,
        points: pts,
        line: false,
        color: c,
        back:
          spec.back !== undefined
            ? colorOf(spec.back, `${prop}.back`)
            : spec.color !== undefined && p.back === undefined
              ? c
              : back,
      });
    });
  }
  if (out.length === 0 && p.lines.length === 0) {
    throw new RenderError(
      'a Mesh needs "faces" (with "points"), a surface by the formulas "x", "y" and "z" in u and v, "surfaces", or at least "lines"',
      "faces",
    );
  }
  if (out.length > MAX_FACES) {
    throw new RenderError(
      `${out.length} faces is more than the ${MAX_FACES} a Mesh draws; use a coarser "grid"`,
      p.surfaces.length > 0 ? "surfaces" : "grid",
    );
  }
  p.lines.forEach((l, i) => {
    const key = l.key ?? `l${i}`;
    claim(key, `lines.${i}.key`);
    if (!l.points.every((q) => q.every(Number.isFinite))) {
      throw new RenderError(
        `line ${i} has a coordinate that is not a finite number`,
        `lines.${i}`,
      );
    }
    const c =
      l.color === undefined
        ? parseColor("ink")
        : colorOf(l.color, `lines.${i}.color`);
    out.push({
      key,
      anchor: key,
      points: l.points,
      line: true,
      color: c,
      back: c,
      ...(l.width === undefined ? {} : { width: l.width }),
      ...(l.dash === undefined ? {} : { dash: l.dash }),
    });
  });
  return out;
}

/** A surface by formulas: x, y and z in u and v over a grid. */
interface Formulas {
  readonly x: string;
  readonly y: string;
  readonly z: string;
  readonly u: readonly [number, number];
  readonly v: readonly [number, number];
  readonly grid: number | readonly [number, number];
}

/**
 * The faces of a surface given by formulas in u and v, one quad per
 * cell of the grid, keyed by the cell after the surface's own key:
 * "u3v5", or "ring/u3v5" for a surface keyed "ring", so the surface's
 * key reaches all its cells. Cells where a formula is not a finite
 * number are left out, so a surface can have holes.
 */
function gridFaces(
  p: Formulas,
  prefix: string,
  prop: string,
  ctx: RenderContext,
  front: RGBA,
  back: RGBA,
  anchor?: string,
): Shape[] {
  const fx = formula(p.x, `${prop}x`, ["u", "v"], ctx);
  const fy = formula(p.y, `${prop}y`, ["u", "v"], ctx);
  const fz = formula(p.z, `${prop}z`, ["u", "v"], ctx);
  const [nu, nv] = typeof p.grid === "number" ? [p.grid, p.grid] : p.grid;
  const at: (Vec3 | null)[] = [];
  for (let j = 0; j <= nv; j++) {
    const v = p.v[0] + ((p.v[1] - p.v[0]) * j) / nv;
    for (let i = 0; i <= nu; i++) {
      const u = p.u[0] + ((p.u[1] - p.u[0]) * i) / nu;
      const q: Vec3 = [fx(u, v), fy(u, v), fz(u, v)];
      at.push(q.every(Number.isFinite) ? q : null);
    }
  }
  const out: Shape[] = [];
  const row = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const corners = [
        at[j * row + i],
        at[j * row + i + 1],
        at[(j + 1) * row + i + 1],
        at[(j + 1) * row + i],
      ];
      if (corners.some((c) => c === null)) {
        continue;
      }
      // A cell that closes up to a point, as at a sphere's pole, is a
      // triangle; one with no area at all is left out.
      const pts = dedupe(corners as Vec3[]);
      if (pts.length < 3 || normalOf(pts) === null) {
        continue;
      }
      out.push({
        key: `${prefix}u${i}v${j}`,
        cell: true,
        ...(anchor === undefined ? {} : { anchor }),
        points: pts,
        line: false,
        color: front,
        back,
      });
    }
  }
  if (out.length === 0) {
    throw new RenderError(
      `the formulas give no face with any area over u in [${p.u.join(", ")}] and v in [${p.v.join(", ")}]`,
      `${prop}x`,
    );
  }
  return out;
}

/** The points of a polygon without repeats of the point before. */
function dedupe(points: readonly Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const q of points) {
    const last = out.at(-1);
    if (last === undefined || !same(last, q)) {
      out.push(q);
    }
  }
  while (out.length > 1 && same(out[0]!, out.at(-1)!)) {
    out.pop();
  }
  return out;
}

function same(a: Vec3, b: Vec3): boolean {
  return (
    Math.abs(a[0] - b[0]) < 1e-9 &&
    Math.abs(a[1] - b[1]) < 1e-9 &&
    Math.abs(a[2] - b[2]) < 1e-9
  );
}

/**
 * Normals at each corner of each face for smooth shading: the average
 * of the normals of every face meeting at that point. Points are matched
 * by where they are, not by index, so a surface whose formulas close up
 * on themselves, as a ring's do, shades smoothly across the seam.
 */
function smoothNormals(shapes: readonly Shape[]): (readonly number[])[][] {
  const sums = new Map<number, [number, number, number]>();
  const where = welder(shapes);
  const normals = shapes.map((s) => (s.line ? null : normalOf(s.points)));
  shapes.forEach((s, k) => {
    const n = normals[k];
    if (n === null || n === undefined) {
      return;
    }
    for (const q of s.points) {
      const id = where(q);
      const sum = sums.get(id) ?? [0, 0, 0];
      sum[0] += n[0];
      sum[1] += n[1];
      sum[2] += n[2];
      sums.set(id, sum);
    }
  });
  return shapes.map((s, k) => {
    const own = normals[k];
    return s.points.map((q) => {
      const sum = sums.get(where(q));
      // A corner where faces fold sharply against each other, such as
      // a cube's, would shade as a blur; there the face keeps its own.
      if (sum === undefined || own === null || own === undefined) {
        return own ?? [0, 0, 1];
      }
      const l = Math.hypot(sum[0], sum[1], sum[2]);
      if (l < 1e-9) {
        return own;
      }
      const avg: Vec3 = [sum[0] / l, sum[1] / l, sum[2] / l];
      return dot(avg, own) < 0.5 ? own : avg;
    });
  });
}

/**
 * Whether the faces close up into a solid, each edge shared by two faces
 * that run along it in opposite directions, as faces wound the same way
 * round a solid do; and if so, whether their normals point out of it (1)
 * or into it (-1), by the sign of the volume they enclose. 0 when they
 * leave a hole, or are wound inconsistently.
 */
function solidity(shapes: readonly Shape[]): number {
  const where = welder(shapes);
  const edges = new Map<string, number>();
  let volume = 0;
  let faces = 0;
  for (const s of shapes) {
    if (s.line) {
      continue;
    }
    faces++;
    const ids = s.points.map(where);
    for (let k = 0; k < ids.length; k++) {
      const a = ids[k]!;
      const b = ids[(k + 1) % ids.length]!;
      edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
    }
    // The signed volume of the cone from the origin over the face.
    const o = s.points[0]!;
    for (let k = 1; k + 1 < s.points.length; k++) {
      const b = s.points[k]!;
      const c = s.points[k + 1]!;
      volume +=
        o[0] * (b[1] * c[2] - b[2] * c[1]) -
        o[1] * (b[0] * c[2] - b[2] * c[0]) +
        o[2] * (b[0] * c[1] - b[1] * c[0]);
    }
  }
  if (faces < 4) {
    return 0;
  }
  for (const [edge, count] of edges) {
    const [a, b] = edge.split(">");
    if (count !== 1 || edges.get(`${b}>${a}`) !== 1) {
      return 0;
    }
  }
  return volume > 1e-12 ? 1 : volume < -1e-12 ? -1 : 0;
}

/**
 * Names points by where they are, so that points closer together than a
 * ten-thousandth of the drawing's size share a name: the corners where
 * faces meet, even where formulas close a surface up only to rounding,
 * as a ring's do at 6.2832 for 2π.
 */
function welder(shapes: readonly Shape[]): (q: Vec3) => number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of shapes) {
    for (const q of s.points) {
      lo = Math.min(lo, q[0], q[1], q[2]);
      hi = Math.max(hi, q[0], q[1], q[2]);
    }
  }
  const tol = Math.max(1e-9, (hi - lo) * 1e-4);
  const cells = new Map<string, { q: Vec3; id: number }[]>();
  let next = 0;
  return (q) => {
    const c = q.map((v) => Math.floor(v / tol));
    // A point near a cell's edge may have its twin in the next cell.
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const near = cells.get(`${c[0]! + dx},${c[1]! + dy},${c[2]! + dz}`);
          for (const e of near ?? []) {
            if (
              Math.abs(e.q[0] - q[0]) <= tol &&
              Math.abs(e.q[1] - q[1]) <= tol &&
              Math.abs(e.q[2] - q[2]) <= tol
            ) {
              return e.id;
            }
          }
        }
      }
    }
    const id = next++;
    const key = `${c[0]},${c[1]},${c[2]}`;
    const list = cells.get(key) ?? [];
    list.push({ q, id });
    cells.set(key, list);
    return id;
  };
}

function colorOf(value: string, prop: string): RGBA {
  try {
    return parseColor(value);
  } catch {
    throw new RenderError(
      `"${value}" is not a color; use a palette name such as "blue" or "red-light", or "#rrggbb"`,
      prop,
    );
  }
}

// ----- Shading ----------------------------------------------------------------

/** The view's frame in world coordinates. */
interface Frame3 {
  readonly right: Vec3;
  readonly up: Vec3;
  /** The way depth grows: away from the viewer. */
  readonly away: Vec3;
  readonly eye: Vec3;
}

function frameOf(v: View): Frame3 {
  const a = (v.yaw * Math.PI) / 180;
  const e = (v.pitch * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const ce = Math.cos(e);
  const se = Math.sin(e);
  // These follow camera3d: screen x is p·right, screen y is p·up and
  // depth is p·away, before perspective; the eye sits at depth -dist.
  const away: Vec3 = [sa * ce, ca * ce, -se];
  return {
    right: [ca, -sa, 0],
    up: [sa * se, ca * se, ce],
    away,
    eye: [-v.dist * away[0], -v.dist * away[1], -v.dist * away[2]],
  };
}

/**
 * The direction toward the light. By default it rides with the camera,
 * above and to the left of the viewer, so whichever way the user turns
 * the drawing, the faces toward them are lit and its shape reads.
 */
function lightOf(p: MeshProps, f: Frame3): Vec3 {
  const raw: Vec3 =
    p.light ??
    ([0, 1, 2].map(
      (k) => -0.35 * f.right[k]! + 0.55 * f.up[k]! - 0.75 * f.away[k]!,
    ) as unknown as Vec3);
  const l = Math.hypot(raw[0], raw[1], raw[2]);
  return l > 1e-9 ? [raw[0] / l, raw[1] / l, raw[2] / l] : [0, 0, 1];
}

/**
 * Brightness steps. Shades are drawn from this many levels, finer than
 * the eye separates between neighboring faces, which keeps the number
 * of distinct colors the renderer remembers small as the view turns.
 */
const LEVELS = 64;

/** A face's color lit from the side it shows, by Lambert's law. */
function lit(c: RGBA, n: Vec3, light: Vec3, ambient: number): RGBA {
  return shade(c, dot(n, light), ambient);
}

/**
 * A color under light falling at `cos` (the cosine of its angle to the
 * surface's normal): the ambient share everywhere, the rest as the
 * light falls more squarely, and a little white where it falls
 * straight on, so a curved surface shows where the light is.
 */
function shade(c: RGBA, cos: number, ambient: number): RGBA {
  const lambert = Math.round(Math.max(0, cos) * LEVELS) / LEVELS;
  const b = ambient + (1 - ambient) * lambert;
  const shine = 0.14 * lambert ** 8;
  return [
    c[0] * b + (1 - c[0] * b) * shine,
    c[1] * b + (1 - c[1] * b) * shine,
    c[2] * b + (1 - c[2] * b) * shine,
    c[3],
  ];
}

function darker(c: RGBA, k: number): RGBA {
  return [c[0] * k, c[1] * k, c[2] * k, c[3]];
}

// ----- Drawing ----------------------------------------------------------------

/**
 * The stroke each face is drawn with in its own color, so neighboring
 * faces meet without the hairline of background that antialiasing
 * leaves between two shapes that share an edge.
 */
const SEAM = 0.012;

/**
 * Depths that never increase along the drawing order, each as close as
 * can be to the piece's own (the pool-adjacent-violators fit). The
 * partition's order is right, and a depth that disagreed with it would
 * have it sorted wrong; but nodes sharing a "space" are merged by these
 * depths, so they should say how far each piece really is.
 */
export function monotoneDepths(depths: readonly number[]): number[] {
  const blocks: { sum: number; n: number }[] = [];
  for (const d of depths) {
    blocks.push({ sum: d, n: 1 });
    while (blocks.length > 1) {
      const b = blocks.at(-1)!;
      const a = blocks.at(-2)!;
      if (a.sum / a.n >= b.sum / b.n) {
        break;
      }
      a.sum += b.sum;
      a.n += b.n;
      blocks.pop();
    }
  }
  const out: number[] = [];
  for (const b of blocks) {
    for (let k = 0; k < b.n; k++) {
      out.push(b.sum / b.n);
    }
  }
  return out;
}

/** A polygon's box on the page, grown by half a stroke. */
function boxOf(
  points: readonly Vec[],
  pad: number,
): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const q of points) {
    x0 = Math.min(x0, q[0]);
    y0 = Math.min(y0, q[1]);
    x1 = Math.max(x1, q[0]);
    y1 = Math.max(y1, q[1]);
  }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

function pieceKey(s: Shape, piece: Piece): string {
  // Pieces after the first are keyed beneath the face, so the face's
  // name reaches all of them.
  return piece.piece === 0 ? s.key : `${s.key}/~${piece.piece}`;
}

export const Mesh = component({
  describe:
    'A solid made of flat faces, lit and drawn in depth order from every side. "points" ([[x, y, z], ...]) and "faces", each a list of point indices counter-clockwise seen from its front ([0, 1, 2, 3]) or {"v": [...] | "points": [[x, y, z], ...], "key", "color", "back"}; and/or a surface by formulas "x", "y" and "z" in u and v over the ranges "u" and "v", in "grid" cells keyed "u3v5"; "surfaces": [{"key", "x", "y", "z", "u", "v", "grid", "color", "back"}] for several, their cells keyed "ring/u3v5". Faces are two-sided: color on the front, back on the back (color by default); a closed solid draws only the faces turned toward the viewer. shading: "flat" (each face lit evenly), "smooth" (lit across each face, for curved surfaces) or "none"; light is the direction toward the light, [x, y, z] (by default above and left of the viewer, turning with the view); ambient the light faces turned away still get. edges outlines each face in a color (by default a darker shade of its own for faces given, none for cells of a surface; null for none). lines: [{"points": [[x, y, z], ...], "key", "color", "width"}], polylines in the same space, such as creases, drawn in front of the faces they lie on. Faces that pass through each other are cut where they cross. Camera props as for Surface. Anchors: each face given and each line by its key, each surface by its key (its middle), and p0, p1, ... each point. Keeps its colors in the light theme, as an object does.',
  props: meshProps,
  render: (p, ctx) => {
    const g = geometry(p, ctx);
    const cam = camera3d(p);
    const f = frameOf(p);
    const light = lightOf(p, f);
    const pieces = order(g.partition, f.eye);
    // By default, faces given one by one are outlined in a darker shade
    // of their own color, and the cells of a curved surface are not.
    const outline =
      p.edges === undefined
        ? "auto"
        : p.edges === null
          ? null
          : colorOf(p.edges, "edges");
    const drawn: {
      els: Element[];
      depth: number;
      box: [number, number, number, number];
    }[] = [];
    for (const piece of pieces) {
      const s = g.shapes[piece.item]!;
      const key = pieceKey(s, piece);
      const screen = piece.points.map((q) => cam.project(q));
      const depth =
        screen.reduce((sum, q) => sum + q[2], 0) / Math.max(1, screen.length);
      const flat: Vec[] = screen.map((q) => [q[0], q[1]]);
      const box = boxOf(flat, (s.width ?? p.width * 1.5) / 2);
      if (s.line) {
        drawn.push({
          depth,
          box,
          els: [
            {
              kind: "path",
              key,
              d: P.polyline(flat),
              stroke: formatColor(s.color),
              fill: null,
              width: s.width ?? p.width * 1.5,
              ...(s.dash === undefined ? {} : { dash: s.dash }),
              trueColor: true,
            } satisfies PathElement,
          ],
        });
        continue;
      }
      const n = g.normals[piece.item]!;
      // The side the viewer sees: the front when the eye is on the side
      // the normal points to.
      const q0 = piece.points[0]!;
      const toEye: Vec3 = [
        f.eye[0] - q0[0],
        f.eye[1] - q0[1],
        f.eye[2] - q0[2],
      ];
      const facing = dot(n, toEye) >= 0;
      if (g.solid !== 0 && facing !== g.solid > 0) {
        continue;
      }
      const base = facing ? s.color : s.back;
      const seen: Vec3 = facing ? n : [-n[0], -n[1], -n[2]];
      const color =
        p.shading === "none" ? base : lit(base, seen, light, p.ambient);
      const fill = formatColor(color);
      const els: Element[] = [];
      const whole = piece.rim === undefined || piece.rim.every(Boolean);
      const edge =
        outline === "auto"
          ? s.cell === true
            ? null
            : formatColor(darker(color, 0.55))
          : outline === null
            ? null
            : formatColor(outline);
      const gradient =
        p.shading === "smooth" && piece.attrs !== undefined
          ? smoothFill(piece, screen, base, facing, light, p.ambient)
          : undefined;
      els.push({
        kind: "path",
        key,
        d: P.polyline(flat, true),
        fill: gradient ?? fill,
        stroke: edge !== null && whole ? edge : (gradient ?? fill),
        width: edge !== null && whole ? p.width : SEAM,
        join: "round",
        trueColor: true,
      } satisfies PathElement);
      if (edge !== null && !whole) {
        // A face the partition cut: its outline without the cuts.
        const rim = new P.PathBuilder();
        const m = flat.length;
        for (let k = 0; k < m; k++) {
          if (piece.rim?.[k] === true) {
            const a = flat[k]!;
            const b = flat[(k + 1) % m]!;
            rim.moveTo(a[0], a[1]);
            rim.lineTo(b[0], b[1]);
          }
        }
        const d = rim.build();
        if (d.length > 0) {
          els.push({
            kind: "path",
            key: `${key}/rim`,
            d,
            stroke: edge,
            fill: null,
            width: p.width,
            trueColor: true,
          } satisfies PathElement);
        }
      }
      drawn.push({ depth, els, box });
    }
    // Merged with other nodes by depth, the order should be as near to
    // farthest-first as the partition allows; alone, its own is right.
    const sequence =
      ctx.space === undefined
        ? drawn
        : relax(
            drawn.map((d) => d.box),
            drawn.map((d) => d.depth),
          ).map((k) => drawn[k]!);
    const depths = monotoneDepths(sequence.map((d) => d.depth));
    return sequence.flatMap((d, k) =>
      d.els.map((el) => ({ ...el, depth: depths[k]! })),
    );
  },
  anchors: (p, ctx) => {
    const g = geometry(p, ctx);
    const cam = camera3d(p);
    const out: Record<string, Vec> = {};
    // A face or line by its own middle; a surface by the middle of all
    // its cells.
    const sums = new Map<string, { at: [number, number, number]; n: number }>();
    for (const s of g.shapes) {
      if (s.anchor === undefined) {
        continue;
      }
      const c = centroid(s.points);
      const sum = sums.get(s.anchor) ?? { at: [0, 0, 0], n: 0 };
      sum.at[0] += c[0];
      sum.at[1] += c[1];
      sum.at[2] += c[2];
      sum.n++;
      sums.set(s.anchor, sum);
    }
    for (const [name, sum] of sums) {
      out[name] = cam.point([
        sum.at[0] / sum.n,
        sum.at[1] / sum.n,
        sum.at[2] / sum.n,
      ]);
    }
    for (const [name, q] of Object.entries(g.named)) {
      out[name] = cam.point(q);
    }
    return out;
  },
  bounds: (p, ctx) => {
    const g = geometry(p, ctx);
    const b = yawBox(p);
    for (const s of g.shapes) {
      for (const q of s.points) {
        b.add(q[0], q[1], q[2]);
      }
    }
    return b.box(p.width);
  },
});

/**
 * Smooth shading as a gradient across the piece. The light's angle at
 * each corner, from the corner's own normal, gives its brightness;
 * across a triangle, brightness that varies linearly is exactly a
 * linear gradient, and for more corners the best linear fit is close. The
 * gradient runs along the way brightness grows, between the piece's
 * extremes in that direction.
 */
function smoothFill(
  piece: Piece,
  screen: readonly (readonly [number, number, number])[],
  base: RGBA,
  facing: boolean,
  light: Vec3,
  ambient: number,
):
  | { gradient: "linear"; from: Vec; to: Vec; stops: [string, string] }
  | undefined {
  const values = piece.attrs!.map((a) => {
    const n: Vec3 = facing ? [a[0]!, a[1]!, a[2]!] : [-a[0]!, -a[1]!, -a[2]!];
    return dot(n, light);
  });
  // Least squares for v = a x + b y + c over the corners.
  let sx = 0;
  let sy = 0;
  let sv = 0;
  const m = screen.length;
  for (let k = 0; k < m; k++) {
    sx += screen[k]![0];
    sy += screen[k]![1];
    sv += values[k]!;
  }
  const mx = sx / m;
  const my = sy / m;
  const mv = sv / m;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  let xv = 0;
  let yv = 0;
  for (let k = 0; k < m; k++) {
    const dx = screen[k]![0] - mx;
    const dy = screen[k]![1] - my;
    const dv = values[k]! - mv;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
    xv += dx * dv;
    yv += dy * dv;
  }
  const det = xx * yy - xy * xy;
  if (Math.abs(det) < 1e-12) {
    return undefined;
  }
  const a = (xv * yy - yv * xy) / det;
  const b = (yv * xx - xv * xy) / det;
  const len = Math.hypot(a, b);
  if (len < 1e-6) {
    return undefined;
  }
  const ux = a / len;
  const uy = b / len;
  let lo = Infinity;
  let hi = -Infinity;
  for (const q of screen) {
    const t = (q[0] - mx) * ux + (q[1] - my) * uy;
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  if (!(hi - lo > 1e-9)) {
    return undefined;
  }
  // The fit's ends held within the corners' own range: across a sliver
  // seen edge-on, a fit could otherwise run far past them.
  const least = Math.min(...values);
  const most = Math.max(...values);
  const at = (t: number) => Math.min(most, Math.max(least, mv + len * t));
  const tone = (cos: number) => formatColor(shade(base, cos, ambient));
  return {
    gradient: "linear",
    from: [mx + ux * lo, my + uy * lo],
    to: [mx + ux * hi, my + uy * hi],
    stops: [tone(at(lo)), tone(at(hi))],
  };
}
