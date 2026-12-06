/**
 * Sheet: a square of paper folded step by step, drawn as a Mesh.
 *
 * The author writes the folds as a diagram gives them (origami.ts works
 * out where every part of the paper goes), and one param counting the
 * steps plays the whole sequence, each fold eased in and out so a
 * linear animation of it reads as separate motions. The paper is
 * two-sided, its creases show where its facets meet, and it is ordered
 * by the Mesh's partition, so stacked layers stay right however the
 * user turns it.
 *
 * With "diagram" on, it draws what an origami diagram draws for the
 * fold under way, or the next when it rests between folds: the fold
 * line dashed for a valley and dash-dotted for a mountain, and an arrow
 * from the flap to where it lands, whose tail rides on the flap as it
 * moves.
 */

import { component, z } from "./component.ts";
import type { Element, PathElement } from "./element.ts";
import { elementsOf } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { Mesh } from "./mesh.ts";
import type {
  Facet,
  FoldSpec,
  Folding,
  Motion,
  StepSpec,
  V2,
  V3,
} from "./origami.ts";
import {
  FoldError,
  at,
  foldSheet,
  partway,
  placed,
  skin,
  whereIs,
} from "./origami.ts";
import * as P from "./path.ts";
import { camera3d, yawBox } from "./three.ts";

// ----- Props ------------------------------------------------------------------

const vec2 = z.tuple([z.number(), z.number()]);
const pointRef = z.union([vec2, z.string()]);

/** One fold's own keys, as a step of one fold or one of several. */
const foldKeys = {
  line: z.tuple([pointRef, pointRef]).optional(),
  bring: z.tuple([pointRef, pointRef]).optional(),
  side: pointRef.optional(),
  kind: z.enum(["valley", "mountain", "reverse"]).default("valley"),
  angle: z.number().min(-360).max(360).default(180),
  layers: z
    .union([
      z.literal("all"),
      z.literal("stack"),
      z.literal("flap"),
      z.literal("back"),
      z.number().int().positive(),
      z.array(z.number().int()).min(1),
    ])
    .default("all"),
  during: z
    .tuple([z.number().min(0).max(1), z.number().min(0).max(1)])
    .default([0, 1]),
  arrow: z.boolean().default(true),
};

const foldSchema = z.object(foldKeys).strict();

const stepSchema = z
  .object({
    ...foldKeys,
    folds: z.array(foldSchema).min(1).optional(),
    unfold: z.boolean().default(false),
    turn: z.union([z.literal("over"), z.number()]).optional(),
  })
  .strict();

const sheetProps = z.object({
  size: z.number().positive().default(4),
  shape: z.array(vec2).min(3).optional(),
  points: z.record(z.string(), vec2).default({}),
  folds: z.array(stepSchema).default([]),
  step: z.number().optional(),
  color: z.string().default("#d8432f"),
  back: z.string().default("#f2ead9"),
  diagram: z.boolean().default(false),
  follow: z.boolean().default(false),
  shading: z.enum(["flat", "none"]).default("flat"),
  ambient: z.number().min(0).max(1).default(0.5),
  edges: z.string().nullable().optional(),
  yaw: z.number().default(0),
  pitch: z.number().default(0),
  dist: z.number().positive().default(20),
  scale: z.number().positive().default(1),
});

type SheetProps = z.infer<typeof sheetProps>;
type MeshProps = Parameters<typeof Mesh.render>[0];

// ----- The sequence ------------------------------------------------------------

/** The paper's outline: the shape given, or a square of the size given. */
function outline(p: SheetProps): V2[] {
  if (p.shape === undefined) {
    const h = p.size / 2;
    return [
      [-h, -h],
      [h, -h],
      [h, h],
      [-h, h],
    ];
  }
  const s = p.shape as V2[];
  let turn = 0;
  let twice = 0;
  for (let k = 0; k < s.length; k++) {
    const a = s[k]!;
    const b = s[(k + 1) % s.length]!;
    const c = s[(k + 2) % s.length]!;
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross > 1e-12) {
      turn |= 1;
    } else if (cross < -1e-12) {
      turn |= 2;
    }
    twice += a[0] * b[1] - b[0] * a[1];
  }
  if (turn === 3 || twice === 0) {
    throw new RenderError(
      "a sheet's shape is a convex outline, its corners in order round it, such as [[-2, -2], [2, -2], [2, 2], [-2, 2]]",
      "shape",
    );
  }
  return twice > 0 ? s : [...s].reverse();
}

/** The named points: corners c0, c1, … and center, then the author's. */
function namedPoints(p: SheetProps, shape: readonly V2[]): Record<string, V2> {
  const out: Record<string, V2> = {};
  const given = p.shape ?? shape;
  given.forEach((q, k) => {
    out[`c${k}`] = q;
  });
  let cx = 0;
  let cy = 0;
  for (const q of shape) {
    cx += q[0] / shape.length;
    cy += q[1] / shape.length;
  }
  out.center = [cx, cy];
  for (const [name, q] of Object.entries(p.points)) {
    out[name] = q;
  }
  return out;
}

type StepProps = z.infer<typeof stepSchema>;

/** A fold as written, checked into the form origami.ts takes. */
function foldOf(f: z.infer<typeof foldSchema>, prop: string): FoldSpec {
  if ((f.line === undefined) === (f.bring === undefined)) {
    throw new RenderError(
      f.line === undefined
        ? 'a fold needs "line": [p, q], the fold line through two points of the model as it lies, or "bring": [p, q], to fold point p onto q'
        : 'a fold takes "line" or "bring", not both',
      prop,
    );
  }
  return {
    ...(f.line === undefined ? {} : { line: f.line }),
    ...(f.bring === undefined ? {} : { bring: f.bring }),
    ...(f.side === undefined ? {} : { side: f.side }),
    kind: f.kind,
    angle: f.angle,
    layers: f.layers,
    during: f.during,
    arrow: f.arrow,
    prop,
  };
}

function stepOf(s: StepProps, i: number): StepSpec {
  const prop = `folds.${i}`;
  const has = (k: keyof StepProps) =>
    (s as Record<string, unknown>)[k] !== undefined;
  if (s.turn !== undefined) {
    const extra = ["line", "bring", "side", "folds"].find((k) =>
      has(k as keyof StepProps),
    );
    if (extra !== undefined) {
      throw new RenderError(
        `a turn is a step of its own: {"turn": "over"} or {"turn": 90}, without "${extra}"`,
        prop,
      );
    }
    return {
      kind: "turn",
      over: s.turn === "over",
      degrees: s.turn === "over" ? 180 : s.turn,
      prop,
    };
  }
  if (s.folds !== undefined) {
    const extra = ["line", "bring", "side"].find((k) =>
      has(k as keyof StepProps),
    );
    if (extra !== undefined) {
      throw new RenderError(
        `a step of several folds gives each its own "${extra}" inside "folds"`,
        prop,
      );
    }
    return {
      kind: "fold",
      folds: s.folds.map((f, k) => foldOf(f, `${prop}.folds.${k}`)),
      unfold: s.unfold,
      prop,
    };
  }
  return { kind: "fold", folds: [foldOf(s, prop)], unfold: s.unfold, prop };
}

interface Worked {
  /** Why the folds cannot be made, kept so every frame need not retry. */
  readonly error?: RenderError;
  readonly folding: Folding;
  /**
   * The paper in the world at every step and partway through each, as
   * placed and as centered by "follow", for the layout box.
   */
  readonly poses: { readonly placed: V3[]; readonly centered: V3[] };
  /** Layout boxes by the view they are seen from. */
  readonly boxes: Map<string, readonly [number, number, number, number]>;
}

/**
 * Sequences by their folds, worked out once: playing or orbiting reads
 * them, and only the step and the view change.
 */
const worked = new Map<string, Worked>();
const WORKED_KEPT = 16;

function work(p: SheetProps): Worked {
  const shape = outline(p);
  const key = JSON.stringify([shape, p.points, p.folds]);
  let result = worked.get(key);
  if (result !== undefined) {
    worked.delete(key);
  } else {
    result = attempt(p, shape);
  }
  worked.set(key, result);
  if (worked.size > WORKED_KEPT) {
    worked.delete(worked.keys().next().value!);
  }
  if (result.error !== undefined) {
    throw result.error;
  }
  return result;
}

function attempt(p: SheetProps, shape: readonly V2[]): Worked {
  const failed = (error: RenderError): Worked => ({
    error,
    folding: EMPTY,
    poses: { placed: [], centered: [] },
    boxes: new Map(),
  });
  let folding: Folding;
  try {
    folding = foldSheet({
      shape,
      points: namedPoints(p, shape),
      steps: p.folds.map(stepOf),
    });
  } catch (err) {
    if (err instanceof FoldError) {
      return failed(new RenderError(err.message, err.prop));
    }
    if (err instanceof RenderError) {
      return failed(err);
    }
    throw err;
  }
  const states: Facet[][] = [[...folding.rest[0]!]];
  for (const m of folding.motions) {
    for (const t of [0.25, 0.5, 0.75, 1]) {
      states.push(partway(m, t));
    }
  }
  const poses = { placed: [] as V3[], centered: [] as V3[] };
  for (const st of states) {
    const c = middle(st);
    for (const f of st) {
      for (const q of placed(f)) {
        poses.placed.push(world(q, [0, 0]));
        poses.centered.push(world(q, c));
      }
    }
  }
  return { folding, poses, boxes: new Map() };
}

/**
 * The layout box: the paper at every step and partway through each, as
 * seen from any yaw at this pitch, so the node stays put as it folds
 * and turns.
 */
function boxOf(
  w: Worked,
  p: SheetProps,
): readonly [number, number, number, number] {
  const key = `${p.follow} ${p.pitch} ${p.dist} ${p.scale}`;
  let box = w.boxes.get(key);
  if (box === undefined) {
    const b = yawBox(p);
    for (const q of p.follow ? w.poses.centered : w.poses.placed) {
      b.add(q[0], q[1], q[2]);
    }
    box = b.box(0.05);
    if (w.boxes.size > 64) {
      w.boxes.clear();
    }
    w.boxes.set(key, box);
  }
  return box;
}

const EMPTY: Folding = { rest: [[]], motions: [], size: 0, gap: 0, points: {} };

/** The middle of the paper's extent across the diagram. */
function middle(facets: readonly Facet[]): V2 {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const f of facets) {
    for (const q of placed(f)) {
      x0 = Math.min(x0, q[0]);
      y0 = Math.min(y0, q[1]);
      x1 = Math.max(x1, q[0]);
      y1 = Math.max(y1, q[1]);
    }
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/**
 * The model in the 3D world Mesh draws in: the diagram's x and y become
 * the world's x and z, standing upright before the viewer, and the
 * model's z, toward the viewer, the world's -y.
 */
function world(q: V3, c: V2): V3 {
  return [q[0] - c[0], -q[2], q[1] - c[1]];
}

/** Where the sequence is: the paper, and the motion under way or next. */
function moment(
  w: Worked,
  p: SheetProps,
): { facets: Facet[]; motion?: Motion; t: number } {
  const n = w.folding.motions.length;
  const step = Math.min(n, Math.max(0, p.step ?? n));
  const facets = at(w.folding, step);
  const i = Math.floor(step);
  return i < n
    ? { facets, motion: w.folding.motions[i]!, t: step - i }
    : { facets, t: 0 };
}

// ----- Drawing the diagram -----------------------------------------------------

/** Valley lines are dashed and mountain lines dash-dotted, as diagrams draw them. */
const DASH = {
  valley: [0.16, 0.1],
  mountain: [0.16, 0.07, 0.025, 0.07],
} as const;

/** Lines drawn on the paper, dark enough to read on either side. */
const LINE_INK = "#2b2622";

function topOf(facets: readonly Facet[]): number {
  let top = -Infinity;
  for (const f of facets) {
    for (const q of placed(f)) {
      top = Math.max(top, q[2]);
    }
  }
  return top;
}

/** The fold lines of the step under way or next, as Mesh lines. */
function foldLines(motion: Motion, c: V2, gap: number): MeshProps["lines"] {
  if (motion.kind !== "fold") {
    return [];
  }
  const z = topOf(motion.facets) + gap;
  const seen = new Set<string>();
  const out: MeshProps["lines"] = [];
  motion.turns.forEach((s, k) => {
    const id = `${s.hinge[0].join()} ${s.hinge[1].join()}`;
    if (seen.has(id)) {
      return;
    }
    seen.add(id);
    const [a, b] = s.hinge;
    // A little past the paper at each end, as diagrams draw them.
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    const ext = l < 1e-9 ? 0 : Math.min(0.15, l * 0.08) / l;
    const ends: V3[] = [
      [a[0] - dx * ext, a[1] - dy * ext, z],
      [b[0] + dx * ext, b[1] + dy * ext, z],
    ];
    out.push({
      key: `crease${k}`,
      points: ends.map((q) => world(q, c) as [number, number, number]),
      color: LINE_INK,
      width: 0.03,
      dash: [...DASH[s.kind]],
    });
  });
  return out;
}

/**
 * The arrows of the step under way or next: each from where its flap's
 * farthest point is now to where it lands, bowed to one side, in the
 * plane just above the paper. A fold made and undone gets a fixed arrow
 * with a head at each end.
 */
function foldArrows(
  motion: Motion,
  now: readonly Facet[],
  c: V2,
  cam: ReturnType<typeof camera3d>,
  gap: number,
  size: number,
): Element[] {
  if (motion.kind !== "fold") {
    return [];
  }
  const z = topOf(motion.facets) + gap * 2;
  const end = partway(motion, motion.unfold ? 0.5 : 1);
  const out: Element[] = [];
  motion.turns.forEach((s, k) => {
    if (!s.arrow || s.track === undefined) {
      return;
    }
    const { facet, paper } = s.track;
    const pos = (fs: readonly Facet[]): V2 => {
      const q = placed({ ...fs[facet]!, paper: [paper] })[0]!;
      return [q[0], q[1]];
    };
    const from = motion.unfold ? pos(motion.facets) : pos(now);
    const to = pos(end);
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const len = Math.hypot(dx, dy);
    if (len < size * 0.03) {
      return;
    }
    // Bowed to the left of travel by a third of its length, so it
    // clears the fold line it crosses.
    const bow = 0.3;
    const ctrl: V2 = [
      (from[0] + to[0]) / 2 - dy * bow,
      (from[1] + to[1]) / 2 + dx * bow,
    ];
    const pts: Vec[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x =
        (1 - u) * (1 - u) * from[0] + 2 * u * (1 - u) * ctrl[0] + u * u * to[0];
      const y =
        (1 - u) * (1 - u) * from[1] + 2 * u * (1 - u) * ctrl[1] + u * u * to[1];
      pts.push(cam.point(world([x, y, z], c)));
    }
    out.push(arrowMark(pts, `arrow${k}`, s.kind, motion.unfold));
  });
  return out;
}

/**
 * An arrow along screen points: a valley fold's with a full head, a
 * mountain fold's with half a head, as diagrams draw them, and a fold
 * undone's with a head at each end. A halo of the background keeps it
 * clear where it crosses the paper's own lines.
 */
function arrowMark(
  pts: readonly Vec[],
  key: string,
  kind: "valley" | "mountain",
  both: boolean,
): Element {
  const size = 0.2;
  const head = (tip: Vec, prev: Vec): Vec[] => {
    const dx = tip[0] - prev[0];
    const dy = tip[1] - prev[1];
    const l = Math.hypot(dx, dy) || 1;
    const ux = dx / l;
    const uy = dy / l;
    const back: Vec = [tip[0] - ux * size, tip[1] - uy * size];
    const left: Vec = [back[0] - uy * size * 0.55, back[1] + ux * size * 0.55];
    const right: Vec = [back[0] + uy * size * 0.55, back[1] - ux * size * 0.55];
    return kind === "valley" ? [left, tip, right] : [left, tip, back];
  };
  // The line stops at the head's back, so its round end does not show
  // past the point.
  const shaft = [...pts];
  const heads = [head(pts.at(-1)!, pts.at(-3) ?? pts[0]!)];
  if (both) {
    heads.push(head(pts[0]!, pts[2] ?? pts.at(-1)!));
  }
  const d = P.polyline(shaft);
  const children: Element[] = [
    {
      kind: "path",
      key: "halo",
      d,
      stroke: "background",
      width: 0.09,
      fill: null,
    } satisfies PathElement,
    {
      kind: "path",
      key: "line",
      d,
      stroke: "ink",
      width: 0.035,
      fill: null,
    } satisfies PathElement,
    ...heads.map(
      (h, i) =>
        ({
          kind: "path",
          key: `head${i}`,
          d: P.polyline(h, true),
          fill: "ink",
          stroke: "background",
          width: 0.02,
          join: "miter",
        }) satisfies PathElement,
    ),
  ];
  return { kind: "group", key, children };
}

// ----- The component ------------------------------------------------------------

/**
 * The Mesh's faces: each facet as drawn, and one bent out of its plane
 * as triangles, keyed beneath it so a focus on the facet reaches them.
 */
function faces(
  facets: readonly Facet[],
  polys: readonly (readonly V3[])[],
  c: V2,
  size: number,
): MeshProps["faces"] & object {
  const out: { key: string; points: [number, number, number][] }[] = [];
  facets.forEach((f, k) => {
    const pts = polys[k]!.map((q) => world(q, c) as [number, number, number]);
    if (pts.length <= 3 || planar(pts, size * 1e-6)) {
      out.push({ key: f.key, points: pts });
      return;
    }
    for (let n = 1; n + 1 < pts.length; n++) {
      out.push({
        key: n === 1 ? f.key : `${f.key}/t${n}`,
        points: [pts[0]!, pts[n]!, pts[n + 1]!],
      });
    }
  });
  return out;
}

function planar(pts: readonly V3[], tol: number): boolean {
  const [a, b, c] = pts as [V3, V3, V3];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [
    u[1]! * v[2]! - u[2]! * v[1]!,
    u[2]! * v[0]! - u[0]! * v[2]!,
    u[0]! * v[1]! - u[1]! * v[0]!,
  ];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  if (l < 1e-12) {
    return true;
  }
  return pts.every(
    (q) =>
      Math.abs(
        (n[0]! * (q[0] - a[0]) +
          n[1]! * (q[1] - a[1]) +
          n[2]! * (q[2] - a[2])) /
          l,
      ) < tol,
  );
}

function meshProps(
  p: SheetProps,
  faceList: MeshProps["faces"],
  lines: MeshProps["lines"],
): MeshProps {
  return {
    faces: faceList,
    u: [0, 1],
    v: [0, 1],
    grid: 24,
    surfaces: [],
    lines,
    color: p.color,
    back: p.back,
    shading: p.shading,
    ambient: p.ambient,
    ...(p.edges === undefined ? {} : { edges: p.edges }),
    width: 0.02,
    yaw: p.yaw,
    pitch: p.pitch,
    dist: p.dist,
    scale: p.scale,
  };
}

export const Sheet = component({
  describe:
    'A sheet of paper folded step by step, as an origami diagram gives the folds, drawn in 3D with both sides and its creases; "step" plays the sequence (0 flat, 1 after the first fold, 2.5 halfway through the third; all done by default). "size": a square\'s side, or "shape": a convex outline. Points of the model are [x, y] where they lie now (x right, y up, as the diagram faces you), or names: the corners c0, c1, … (a square\'s from its lower left, counter-clockwise), "center", and any in "points": {"name": [x, y]} on the flat paper, each found wherever the folds have taken it. Each of "folds" is a step: a fold {"line": [p, q]} or {"bring": [p, q]} (fold p onto q), with "side" (a point on the part that moves; by default the left of the line from p to q), "kind" ("valley" toward you, "mountain" away, "reverse" an inside reverse fold), "angle" (180), "layers" ("all"; "flap", the fewest front layers at "side" that come away without tearing; "back", the same from behind; "stack", every layer there; a count from the front; or a list such as [2] or [-1] counting from the back), "unfold": true to fold and open again leaving the crease; {"folds": [...]} for folds made together, each turning its own flap, a flap that rides on another listed first ("during": [0, 0.5] for a part of the step); {"turn": "over"} or {"turn": 90} to turn the model over left to right or in its plane. color is the front, back the other side. diagram draws the fold under way or next: its line dashed for a valley, dash-dotted for a mountain, and an arrow from the flap to where it lands. follow keeps the model centered as it shrinks. Camera props as for Mesh, facing you by default (yaw and pitch 0). Anchors: every named point, wherever it is now.',
  props: sheetProps,
  render: (p, ctx) => {
    const w = work(p);
    const { facets, motion, t } = moment(w, p);
    const c = p.follow ? middle(facets) : ([0, 0] as V2);
    const cam = camera3d(p);
    // Partway through folds made together, the paper bends where they
    // pull it apart; a single fold never does.
    const bending = motion?.kind === "fold" && motion.turns.length > 1 && t > 0;
    // Fold lines show where to fold, before the folding; a single fold's
    // hinge stays put as it folds, but folds made together carry each
    // other's hinges away.
    const lines =
      p.diagram && motion !== undefined && !bending
        ? foldLines(motion, c, w.folding.gap)
        : [];
    const polys = bending
      ? skin(facets, motion.facets, w.folding)
      : facets.map(placed);
    const mesh = Mesh.render(
      meshProps(p, faces(facets, polys, c, w.folding.size), lines),
      ctx,
    );
    const arrows =
      p.diagram && motion !== undefined
        ? foldArrows(
            motion,
            // At rest the step's facets are cut as it will cut them, so
            // the arrow finds its flap among them by number.
            t > 0 ? facets : motion.facets,
            c,
            cam,
            w.folding.gap,
            w.folding.size,
          )
        : [];
    return [...elementsOf(mesh), ...arrows];
  },
  anchors: (p) => {
    const w = work(p);
    const { facets } = moment(w, p);
    const c = p.follow ? middle(facets) : ([0, 0] as V2);
    const cam = camera3d(p);
    const out: Record<string, Vec> = {};
    for (const [name, q] of Object.entries(w.folding.points)) {
      const at3 = whereIs(q, facets, w.folding.size * 1e-4);
      if (at3 !== null) {
        out[name] = cam.point(world(at3, c));
      }
    }
    return out;
  },
  bounds: (p) => {
    const b = boxOf(work(p), p);
    return [b[0], b[1], b[2], b[3]];
  },
});
