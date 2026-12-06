/**
 * Evaluating a scene: library code plus scene data plus params give a
 * frame of keyed marks.
 *
 * Evaluation is pure and synchronous. The same inputs give the same
 * frame in Node, a browser or a Worker. A node that fails is left out
 * of the frame and reported as an issue; the rest of the scene still
 * evaluates.
 */

import { formatColor, lerpColor, parseColor } from "./color.ts";
import type { Component, Control, Library } from "./component.ts";
import { describeIssues, niceStep, z } from "./component.ts";
import type { Box, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  apply,
  boxHeight,
  boxWidth,
  isEmpty,
  multiply,
  scale as scaleMatrix,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import type { Expr, Value } from "./expr.ts";
import {
  ExprError,
  dependencies,
  evaluate as evalExpr,
  isExpression,
  parse,
} from "./expr.ts";
import type { FlattenEnv } from "./flatten.ts";
import { refillLoopBudget } from "./guard.ts";
import { RenderError, contextFor, flatten, messageOf } from "./flatten.ts";
import type { Placed, Transform } from "./layout.ts";
import { solveLayout } from "./layout.ts";
import { lint } from "./lint.ts";
import type {
  Frame,
  Issue,
  Mark,
  NodeInfo,
  ParamHandle,
  View,
} from "./mark.ts";
import type { CameraDef, ParamDef, Place, Scene, SceneNode } from "./scene.ts";
import { clockRefusal, isClock, placeTargets, placesOf } from "./scene.ts";
import type { Shaper } from "./shape.ts";
import { PendingError } from "./shape.ts";

export interface EvaluateOptions {
  /** Param values that override the scene's, such as a dragged slider. */
  readonly params?: Readonly<Record<string, number | boolean>>;
  /** Skips the layout lint, for frames evaluated mid-animation. */
  readonly lint?: boolean;
  /**
   * Nodes caught mid-change: their props are resolved at both ends and
   * interpolated at `t`. A node whose props cannot interpolate (a
   * changed string, say) keeps its new props and is listed in the
   * frame's `unblended`, for the caller to morph its marks instead.
   */
  readonly blend?: ReadonlyMap<string, Blend>;
}

export interface Blend {
  /** The node's props before the change. */
  readonly from: Readonly<Record<string, unknown>> | undefined;
  readonly t: number;
}

const exprCache = new Map<string, Expr | ExprError>();

/** Parses an expression once and remembers the result or the error. */
export function compileExpr(src: string): Expr {
  let e = exprCache.get(src);
  if (e === undefined) {
    try {
      e = parse(src);
    } catch (err) {
      e = err instanceof ExprError ? err : new ExprError(messageOf(err));
    }
    exprCache.set(src, e);
  }
  if (e instanceof ExprError) {
    throw e;
  }
  return e;
}

/** Every expression in a prop value, with the prop path it sits at. */
export function expressionsIn(
  value: unknown,
  path: string,
  out: { path: string; src: string }[] = [],
): { path: string; src: string }[] {
  if (isExpression(value)) {
    out.push({ path, src: value.$ });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => expressionsIn(v, `${path}[${i}]`, out));
  } else if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      expressionsIn(v, path === "" ? k : `${path}.${k}`, out);
    }
  }
  return out;
}

export function evaluateScene(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions = {},
): Frame {
  const issues: Issue[] = [];
  const pending: Promise<unknown>[] = [];
  const params: Record<string, Value> = {};
  for (const [name, def] of Object.entries(scene.params)) {
    params[name] = options.params?.[name] ?? def.value;
  }

  const byId = new Map<string, SceneNode>();
  for (const node of scene.nodes) {
    byId.set(node.id, node);
  }

  // Which nodes each node reads through its props, and which it is placed by.
  const reads = new Map<string, Set<string>>();
  const placedBy = new Map<string, Set<string>>();
  const broken = new Set<string>();
  for (const node of scene.nodes) {
    const r = new Set<string>();
    for (const { path, src } of expressionsIn(node.props ?? {}, "")) {
      try {
        const deps = dependencies(compileExpr(src));
        for (const p of deps.params) {
          if (!(p in params)) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: `reads unknown param "${p}"${suggest(p, Object.keys(params))}`,
            });
            broken.add(node.id);
          }
        }
        for (const n of deps.nodes) {
          if (!byId.has(n)) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: `reads @${n}, but there is no node "${n}"${suggest(n, [...byId.keys()])}`,
            });
            broken.add(node.id);
          } else if (n === node.id) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: "reads its own anchors, which depend on its props",
            });
            broken.add(node.id);
          } else {
            r.add(n);
          }
        }
      } catch (err) {
        issues.push({
          severity: "error",
          node: node.id,
          prop: path,
          message: exprMessage(src, err),
        });
        broken.add(node.id);
      }
    }
    // Props that name other nodes, such as a Connector's ends.
    for (const prop of library.get(node.use)?.nodeProps ?? []) {
      const value = node.props?.[prop];
      if (typeof value !== "string") {
        continue;
      }
      // "code.l12" names a part of node code.
      const named = value.split(".")[0]!;
      if (!byId.has(named)) {
        issues.push({
          severity: "error",
          node: node.id,
          prop,
          message: `names node "${named}", but there is no such node${suggest(named, [...byId.keys()])}`,
        });
        broken.add(node.id);
      } else if (named === node.id) {
        issues.push({
          severity: "error",
          node: node.id,
          prop,
          message: "names the node itself",
        });
        broken.add(node.id);
      } else {
        r.add(named);
      }
    }
    reads.set(node.id, r);
    const p = new Set<string>();
    for (const place of placesOf(node)) {
      for (const t of placeTargets(place)) {
        // "eq.lr" names a TeX term of node eq.
        const base = t.split(".")[0]!;
        if (!byId.has(base)) {
          issues.push({
            severity: "error",
            node: node.id,
            message: `is placed relative to "${t}", but there is no such node${suggest(base, [...byId.keys()])}`,
          });
          broken.add(node.id);
        } else if (base !== t) {
          // A term's box is known only once its node is placed, so a
          // node placed against a term comes in a later layer.
          r.add(base);
        } else {
          p.add(t);
        }
      }
    }
    placedBy.set(node.id, p);
    // A container only shapes the lint, so naming a wrong one breaks
    // nothing drawn, but it is still a mistake to report.
    if (node.within !== undefined && !byId.has(node.within)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `is declared "within" "${node.within}", but there is no such node${suggest(node.within, [...byId.keys()])}; name the node whose shape it sits inside, or set "within" to null`,
      });
    } else if (node.within === node.id) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `is declared "within" itself; name the node whose shape it sits inside`,
      });
    }
    if (!library.has(node.use)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `uses unknown component "${node.use}"${suggest(node.use, [...library.keys()])}`,
      });
      broken.add(node.id);
    }
  }

  // Layouts (Row, Column, Grid) and the nodes they arrange are placed
  // together: each is placed by the other, so they share a layer.
  const arranged = new Map<string, string[]>();
  const arrangedBy = new Map<string, string>();
  for (const node of scene.nodes) {
    const prop = library.get(node.use)?.arranges;
    if (prop === undefined) {
      continue;
    }
    const list = node.props?.[prop];
    if (!Array.isArray(list)) {
      continue;
    }
    const ok: string[] = [];
    for (const item of list) {
      if (typeof item !== "string") {
        continue;
      }
      const target = byId.get(item);
      const message =
        target === undefined
          ? `arranges "${item}", but there is no such node${suggest(item, [...byId.keys()])}`
          : item === node.id
            ? "arranges itself"
            : arrangedBy.has(item)
              ? `arranges "${item}", which "${arrangedBy.get(item)}" already arranges; a node belongs to one layout`
              : ok.includes(item)
                ? `lists "${item}" twice`
                : undefined;
      if (message !== undefined) {
        issues.push({ severity: "error", node: node.id, prop, message });
        broken.add(node.id);
        continue;
      }
      if (placesOf(target!).length > 0) {
        issues.push({
          severity: "error",
          node: item,
          message: `is arranged by "${node.id}", so it takes no "place" of its own; place "${node.id}" instead, or take "${item}" out of its ${prop}`,
        });
        broken.add(item);
        continue;
      }
      ok.push(item);
      arrangedBy.set(item, node.id);
      placedBy.get(item)!.add(node.id);
      placedBy.get(node.id)!.add(item);
    }
    arranged.set(node.id, ok);
  }

  const layers = layer(scene.nodes, reads, placedBy, issues, broken);

  // Params are read through a proxy that records which ones were read,
  // directly by expressions or inside components through ctx.params.
  const read = new Set<string>();
  const tracked = new Proxy(params, {
    get(target, key) {
      if (typeof key === "string" && key in target) {
        read.add(key);
      }
      return target[key as string];
    },
  });
  // A focus dims everything else; a layout in focus brings its items.
  const focused =
    scene.focus === undefined
      ? null
      : new Set(scene.focus.flatMap((id) => [id, ...(arranged.get(id) ?? [])]));
  const infos = new Map<string, NodeInfo>();
  const env: FlattenEnv & { fixed: boolean } = {
    library,
    shaper,
    params: tracked,
    paramDefs: scene.params,
    nodes: infos,
    fixed: false,
  };
  const unblended = new Set<string>();
  const placed = new Map<string, Placed>();
  const nodeMarks = new Map<string, Mark[]>();

  for (const ids of layers) {
    const items: { id: string; box: Box }[] = [];
    // Layouts drawn in this layer, arranged once their nodes are drawn.
    const layouts = new Map<string, { comp: Component; props: unknown }>();
    const within = new Map<string, Place[]>();
    const drawn = new Map<
      string,
      {
        marks: Mark[];
        box: Box;
        parts: Record<string, Box>;
        anchors: Record<string, Vec>;
        control?: Control;
      }
    >();
    for (const id of ids) {
      const node = byId.get(id)!;
      if (broken.has(id)) {
        continue;
      }
      const failed = [...reads.get(id)!, ...placedBy.get(id)!].find(
        (d) => !infos.has(d) && !ids.includes(d),
      );
      if (failed !== undefined) {
        issues.push({
          severity: "error",
          node: id,
          message: `depends on "${failed}", which failed to evaluate`,
        });
        continue;
      }
      const missingTerm = missingTerms(node, infos);
      if (missingTerm !== undefined) {
        issues.push({ severity: "error", node: id, message: missingTerm });
        continue;
      }
      try {
        let props = resolveProps(node.props, tracked, infos);
        const blend = options.blend?.get(id);
        if (blend !== undefined) {
          let from: unknown;
          try {
            from = resolveProps(blend.from, tracked, infos);
          } catch {
            from = undefined;
          }
          const mixed = lerpValue(from, props, blend.t);
          if (mixed.ok) {
            props = mixed.value;
          } else {
            unblended.add(id);
          }
        }
        const comp = library.get(node.use)!;
        const parsed = comp.props.safeParse(props);
        if (!parsed.success) {
          for (const line of describeIssues(parsed.error)) {
            issues.push({
              severity: "error",
              node: id,
              message: `${node.use}: ${line}`,
            });
          }
          continue;
        }
        // Schemas drop keys they do not know, so a prop the component
        // does not have would vanish without a word: say so.
        if (options.lint !== false && comp.props instanceof z.ZodObject) {
          const known = Object.keys(comp.props.shape);
          for (const key of Object.keys(node.props ?? {})) {
            if (!known.includes(key)) {
              issues.push({
                severity: "warning",
                node: id,
                prop: key,
                message: `${node.use} has no prop "${key}"${suggest(key, known)}, so it is ignored; its props are ${known.join(", ")}`,
              });
            }
          }
        }
        // Warnings the component raises about its props, one per prop.
        const warned = new Map<string, Issue>();
        const nodeEnv = {
          ...env,
          fixed: node.fixed === true,
          warn: (message: string, prop?: string) => {
            const subject = `prop ${prop ?? message}`;
            if (!warned.has(subject)) {
              warned.set(subject, {
                severity: "warning",
                node: id,
                ...(prop === undefined ? {} : { prop }),
                message,
                measure: { subject, excess: 0 },
              });
            }
          },
        };
        const ctx = contextFor(id, nodeEnv);
        let rendered;
        try {
          refillLoopBudget();
          rendered = comp.render(parsed.data, ctx);
          if (comp.arrange !== undefined && arranged.has(id)) {
            layouts.set(id, { comp, props: parsed.data });
          }
        } catch (err) {
          if (err instanceof PendingError || err instanceof RenderError) {
            throw err;
          }
          throw new RenderError(
            `${node.use} threw while rendering: ${messageOf(err)}`,
          );
        }
        const flat = flatten(id, rendered, nodeEnv);
        let anchors: Record<string, Vec> = {};
        if (comp.anchors !== undefined) {
          try {
            refillLoopBudget();
            anchors = { ...comp.anchors(parsed.data, ctx) };
          } catch (err) {
            throw new RenderError(
              `${node.use} threw computing its anchors: ${messageOf(err)}`,
            );
          }
        }
        let control: Control | undefined;
        if (comp.control !== undefined) {
          try {
            refillLoopBudget();
            control = comp.control(parsed.data, ctx);
          } catch (err) {
            if (err instanceof RenderError) {
              throw err;
            }
            throw new RenderError(
              `${node.use} threw describing its control: ${messageOf(err)}`,
            );
          }
          // Slider and Toggle refuse a clock themselves, before their
          // other checks; this catches a session's own control too.
          if (control !== undefined && isClock(scene.params[control.param])) {
            throw new RenderError(
              clockRefusal(control.param, `a ${node.use}`),
              "param",
            );
          }
        }
        let box = flat.box;
        if (comp.bounds !== undefined) {
          let b: readonly number[];
          try {
            refillLoopBudget();
            b = comp.bounds(parsed.data, ctx);
          } catch (err) {
            throw new RenderError(
              `${node.use} threw computing its bounds: ${messageOf(err)}`,
            );
          }
          if (
            b.length !== 4 ||
            !b.every(Number.isFinite) ||
            b[0]! > b[2]! ||
            b[1]! > b[3]!
          ) {
            throw new RenderError(
              `${node.use}: bounds must be [x0, y0, x1, y1] with x0 <= x1 and y0 <= y1`,
            );
          }
          box = { x0: b[0]!, y0: b[1]!, x1: b[2]!, y1: b[3]! };
        }
        let parts: Record<string, Box> = flat.parts;
        if (comp.parts !== undefined) {
          refillLoopBudget();
          parts = { ...parts };
          for (const [name, b] of Object.entries(
            comp.parts(parsed.data, ctx),
          )) {
            parts[name] = { x0: b[0], y0: b[1], x1: b[2], y1: b[3] };
          }
        }
        drawn.set(id, {
          marks: flat.marks,
          box,
          parts,
          anchors,
          ...(control === undefined ? {} : { control }),
        });
        if (options.lint !== false) {
          issues.push(...warned.values());
        }
        items.push({
          id,
          box: isEmpty(box) ? { x0: 0, y0: 0, x1: 0, y1: 0 } : box,
        });
      } catch (err) {
        if (err instanceof PendingError) {
          pending.push(err.ready);
          continue;
        }
        issues.push({
          severity: "error",
          node: id,
          ...(err instanceof RenderError && err.prop !== undefined
            ? { prop: err.prop }
            : {}),
          message: err instanceof ExprError ? err.message : messageOf(err),
        });
      }
    }
    for (const [lid, { comp, props }] of layouts) {
      const members = arranged.get(lid)!;
      const sizes = members.map((m) => {
        const b = drawn.get(m)?.box;
        return b === undefined || isEmpty(b)
          ? { width: 0, height: 0 }
          : { width: boxWidth(b), height: boxHeight(b) };
      });
      let result;
      try {
        refillLoopBudget();
        result = comp.arrange!(props, sizes);
      } catch (err) {
        issues.push({
          severity: "error",
          node: lid,
          message: `${byId.get(lid)!.use} threw arranging its nodes: ${messageOf(err)}`,
        });
        continue;
      }
      const box = {
        x0: -result.width / 2,
        y0: -result.height / 2,
        x1: result.width / 2,
        y1: result.height / 2,
      };
      drawn.set(lid, { ...drawn.get(lid)!, box });
      const at = items.findIndex((it) => it.id === lid);
      if (at >= 0) {
        items[at] = { id: lid, box };
      }
      members.forEach((m, k) => {
        const c = result.centers[k];
        if (drawn.has(m) && c !== undefined) {
          within.set(m, [{ within: lid, dx: c[0], dy: c[1] }]);
        }
      });
    }
    const transforms = solveLayout(
      items.map((it) => ({
        id: it.id,
        box: it.box,
        places: [...placesOf(byId.get(it.id)!), ...(within.get(it.id) ?? [])],
      })),
      placed,
      issues,
    );
    for (const id of ids) {
      const d = drawn.get(id);
      const t = transforms.get(id);
      if (d === undefined || t === undefined) {
        continue;
      }
      const node = byId.get(id)!;
      const info = withOrbit(
        node,
        withDrag(node, place(node, d, t), scene.params, tracked, issues),
        scene.params,
        tracked,
        issues,
      );
      infos.set(id, info);
      placed.set(id, { box: info.box, scale: t.s });
      for (const [term, box] of Object.entries(info.parts)) {
        placed.set(`${id}.${term}`, { box, scale: t.s });
      }
      const m = multiply(translate(t.tx, t.ty), scaleMatrix(t.s));
      const opacity =
        (node.opacity ?? 1) *
        (focused === null || focused.has(id) ? 1 : FOCUS_DIM);
      nodeMarks.set(
        id,
        d.marks.map((mark) => ({
          ...mark,
          matrix: multiply(m, mark.matrix),
          opacity: mark.opacity * opacity,
          // Text scaled with its node is that much smaller on screen.
          ...(mark.textSize === undefined
            ? {}
            : { textSize: mark.textSize * t.s }),
        })),
      );
    }
  }

  // Draw order: by z, then by the order nodes were added.
  const order = scene.nodes
    .map((n, i) => ({ n, i }))
    .sort((a, b) => (a.n.z ?? 0) - (b.n.z ?? 0) || a.i - b.i);
  const marks = order.flatMap(({ n }) => nodeMarks.get(n.id) ?? []);
  const view = resolveCamera(scene.camera, infos, issues);
  if (options.lint !== false) {
    lint(scene, marks, infos, view, arranged, issues);
  }
  const frame: Frame = {
    marks,
    nodes: infos,
    view,
    issues,
    paramsRead: read,
    ...(unblended.size > 0 ? { unblended } : {}),
  };
  return pending.length > 0
    ? { ...frame, pending: Promise.all(pending) }
    : frame;
}

/** Why a node's placement names a TeX term that does not exist, if it does. */
function missingTerms(
  node: SceneNode,
  infos: ReadonlyMap<string, NodeInfo>,
): string | undefined {
  for (const place of placesOf(node)) {
    for (const t of placeTargets(place)) {
      const dot = t.indexOf(".");
      if (dot < 0) {
        continue;
      }
      const base = t.slice(0, dot);
      const term = t.slice(dot + 1);
      const parts = Object.keys(infos.get(base)?.parts ?? {});
      if (!parts.includes(term)) {
        return parts.length === 0
          ? `is placed relative to "${t}", but "${base}" has no keyed terms; key them in its TeX with \\cssId{${term}}{…}`
          : `is placed relative to "${t}", but "${base}" has no term "${term}"; its terms are ${parts.join(", ")}`;
      }
    }
  }
  return undefined;
}

/**
 * Orders nodes into layers. A node comes in a later layer than every
 * node its props read, and in the same or a later layer than the nodes
 * it is placed against. Relations within a layer are solved together.
 */
function layer(
  nodes: readonly SceneNode[],
  reads: ReadonlyMap<string, ReadonlySet<string>>,
  placedBy: ReadonlyMap<string, ReadonlySet<string>>,
  issues: Issue[],
  broken: Set<string>,
): string[][] {
  const level = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const limit = nodes.length + 1;
  let changed = true;
  for (let round = 0; changed && round <= limit; round++) {
    changed = false;
    for (const n of nodes) {
      let l = level.get(n.id)!;
      for (const d of reads.get(n.id) ?? []) {
        l = Math.max(l, level.get(d)! + 1);
      }
      for (const d of placedBy.get(n.id) ?? []) {
        l = Math.max(l, level.get(d)!);
      }
      if (l !== level.get(n.id)) {
        level.set(n.id, Math.min(l, limit + 1));
        changed = true;
      }
    }
  }
  for (const n of nodes) {
    if (level.get(n.id)! > limit) {
      const cycle = [n.id, ...(reads.get(n.id) ?? [])].join(", ");
      issues.push({
        severity: "error",
        node: n.id,
        message: `its props read anchors in a cycle (${cycle}); some node must not depend on the others`,
      });
      broken.add(n.id);
    }
  }
  const layers: string[][] = [];
  for (const n of nodes) {
    const l = level.get(n.id)!;
    if (l <= limit) {
      (layers[l] ??= []).push(n.id);
    }
  }
  return layers.filter((l) => l !== undefined);
}

/** Replaces every expression in a node's props with its value. */
function resolveProps(
  props: Readonly<Record<string, unknown>> | undefined,
  params: Readonly<Record<string, Value>>,
  infos: ReadonlyMap<string, NodeInfo>,
): unknown {
  const env = {
    param: (name: string) => params[name],
    ref: (id: string, path: readonly string[]) => readAnchor(id, path, infos),
  };
  const resolve = (value: unknown, path: string): unknown => {
    if (isExpression(value)) {
      try {
        const v = evalExpr(compileExpr(value.$), env);
        if (typeof v === "number" && !Number.isFinite(v)) {
          throw new ExprError(`evaluates to ${v}`);
        }
        return v;
      } catch (err) {
        throw new RenderError(exprMessage(value.$, err), path);
      }
    }
    if (Array.isArray(value)) {
      return value.map((v, i) => resolve(v, `${path}[${i}]`));
    }
    if (typeof value === "object" && value !== null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = resolve(v, path === "" ? k : `${path}.${k}`);
      }
      return out;
    }
    return value;
  };
  return resolve(props ?? {}, "");
}

/**
 * Interpolates two resolved prop values: numbers, lists of the same
 * length, colors, and objects with the same keys. Anything else that
 * differs cannot interpolate, and `ok` is false.
 */
export function lerpValue(
  a: unknown,
  b: unknown,
  t: number,
): { ok: true; value: unknown } | { ok: false } {
  if (a === b) {
    return { ok: true, value: b };
  }
  if (typeof a === "number" && typeof b === "number") {
    return { ok: true, value: a + (b - a) * t };
  }
  if (typeof a === "string" && typeof b === "string") {
    try {
      return {
        ok: true,
        value: formatColor(lerpColor(parseColor(a), parseColor(b), t)),
      };
    } catch {
      return { ok: false };
    }
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { ok: false };
    }
    const out: unknown[] = [];
    for (let i = 0; i < a.length; i++) {
      const r = lerpValue(a[i], b[i], t);
      if (!r.ok) {
        return r;
      }
      out.push(r.value);
    }
    return { ok: true, value: out };
  }
  if (
    typeof a === "object" &&
    a !== null &&
    typeof b === "object" &&
    b !== null
  ) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length || ka.some((k) => !(k in b))) {
      return { ok: false };
    }
    const out: Record<string, unknown> = {};
    for (const k of kb) {
      const r = lerpValue(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        t,
      );
      if (!r.ok) {
        return r;
      }
      out[k] = r.value;
    }
    return { ok: true, value: out };
  }
  return { ok: false };
}

const BOX_POINTS = [
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
] as const;

export function boxPoint(box: Box, name: string): Vec | undefined {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  switch (name) {
    case "center":
      return [cx, cy];
    case "top":
      return [cx, box.y1];
    case "bottom":
      return [cx, box.y0];
    case "left":
      return [box.x0, cy];
    case "right":
      return [box.x1, cy];
    case "topLeft":
      return [box.x0, box.y1];
    case "topRight":
      return [box.x1, box.y1];
    case "bottomLeft":
      return [box.x0, box.y0];
    case "bottomRight":
      return [box.x1, box.y0];
    default:
      return undefined;
  }
}

/**
 * Reads `@id.path`: a box point, a component anchor, a TeX term (its
 * center, or a point of its box), `width` or `height`, and optionally a
 * trailing `.x` or `.y`.
 */
function readAnchor(
  id: string,
  path: readonly string[],
  infos: ReadonlyMap<string, NodeInfo>,
): Value {
  const info = infos.get(id);
  if (info === undefined) {
    throw new ExprError(`reads @${id}, which failed to evaluate`);
  }
  let rest = [...path];
  const last = rest[rest.length - 1];
  const component = last === "x" ? 0 : last === "y" ? 1 : -1;
  if (component >= 0) {
    rest = rest.slice(0, -1);
  }
  let v: Value | undefined;
  const [first, second, ...more] = rest;
  if (first === undefined) {
    v = info.anchors.center;
  } else if (more.length > 0) {
    v = undefined;
  } else if (first === "width" && second === undefined) {
    v = boxWidth(info.box);
  } else if (first === "height" && second === undefined) {
    v = boxHeight(info.box);
  } else if (second === undefined) {
    v =
      info.anchors[first] ??
      (info.parts[first] && boxPoint(info.parts[first], "center"));
  } else if (info.parts[first] !== undefined) {
    v = boxPoint(info.parts[first], second);
  }
  if (v === undefined) {
    const names = [
      ...Object.keys(info.anchors),
      ...Object.keys(info.parts),
      "width",
      "height",
    ];
    throw new ExprError(
      `@${id} has no anchor "${rest.join(".")}"; it has ${names.join(", ")}`,
    );
  }
  if (component >= 0) {
    if (!Array.isArray(v)) {
      throw new ExprError(
        `@${[id, ...path].join(".")}: "${rest.join(".")}" is a number, not a point`,
      );
    }
    return (v as readonly Value[])[component]!;
  }
  return v;
}

function place(
  node: SceneNode,
  d: {
    box: Box;
    parts: Record<string, Box>;
    anchors: Record<string, Vec>;
    control?: Control;
  },
  t: Transform,
): NodeInfo {
  const m = multiply(translate(t.tx, t.ty), scaleMatrix(t.s));
  const box = transformBox(m, d.box);
  const anchors: Record<string, Vec> = {};
  for (const name of BOX_POINTS) {
    anchors[name] = boxPoint(box, name)!;
  }
  for (const [name, p] of Object.entries(d.anchors)) {
    anchors[name] = apply(m, p[0], p[1]);
  }
  const parts: Record<string, Box> = {};
  for (const [name, b] of Object.entries(d.parts)) {
    parts[name] = transformBox(m, b);
  }
  return {
    id: node.id,
    component: node.use,
    box,
    anchors,
    parts,
    scale: t.s,
    fixed: node.fixed === true,
    ...(d.control === undefined ? {} : { control: d.control }),
  };
}

/** Resolves a node's orbit against its params. */
function withOrbit(
  node: SceneNode,
  info: NodeInfo,
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
  issues: Issue[],
): NodeInfo {
  const orbit = node.orbit;
  if (orbit === undefined) {
    return info;
  }
  const handle = (
    role: string,
    name: string | undefined,
  ): ParamHandle | undefined | null => {
    if (name === undefined) {
      return undefined;
    }
    const def = defs[name];
    if (def === undefined || typeof def.value !== "number") {
      issues.push({
        severity: "error",
        node: node.id,
        message: `orbit: ${role} "${name}" must be a number param declared in the beat's "params"`,
      });
      return null;
    }
    if (isClock(def)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `orbit: ${clockRefusal(name, "orbit")}`,
      });
      return null;
    }
    const value = params[name];
    return {
      param: name,
      value: typeof value === "number" ? value : def.value,
      ...(def.min === undefined ? {} : { min: def.min }),
      ...(def.max === undefined ? {} : { max: def.max }),
    };
  };
  const yaw = handle("yaw", orbit.yaw);
  const pitch = handle("pitch", orbit.pitch);
  const zoom = handle("zoom", orbit.zoom);
  if (yaw == null || pitch === null || zoom === null) {
    return info;
  }
  return {
    ...info,
    orbit: {
      yaw,
      ...(pitch === undefined ? {} : { pitch }),
      ...(zoom === undefined ? {} : { zoom }),
    },
  };
}

/** Resolves a node's drag against its param and its anchors. */
function withDrag(
  node: SceneNode,
  info: NodeInfo,
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
  issues: Issue[],
): NodeInfo {
  const drag = node.drag;
  if (drag === undefined) {
    return info;
  }
  const def = defs[drag.param];
  if (isClock(def)) {
    issues.push({
      severity: "error",
      node: node.id,
      message: `drag: ${clockRefusal(drag.param, "drag")}`,
    });
    return info;
  }
  if (
    def === undefined ||
    typeof def.value !== "number" ||
    typeof def.min !== "number" ||
    typeof def.max !== "number" ||
    !(def.max > def.min)
  ) {
    issues.push({
      severity: "error",
      node: node.id,
      message: `drag: "${drag.param}" must be a number param with "min" and "max" (min < max)`,
    });
    return info;
  }
  const anchor = drag.anchor ?? "center";
  if (info.anchors[anchor] === undefined) {
    issues.push({
      severity: "error",
      node: node.id,
      message: `drag: no anchor "${anchor}"; it has ${Object.keys(info.anchors).join(", ")}`,
    });
    return info;
  }
  const value = params[drag.param];
  return {
    ...info,
    drag: {
      param: drag.param,
      anchor,
      value: typeof value === "number" ? value : def.value,
      min: def.min,
      max: def.max,
      step: def.step ?? niceStep(def.max - def.min),
      label: def.label ?? drag.param,
    },
  };
}

function resolveCamera(
  camera: CameraDef,
  infos: ReadonlyMap<string, NodeInfo>,
  issues: Issue[],
): View {
  let center: Vec = camera.center ?? [0, 0];
  let zoom = camera.zoom ?? 1;
  if (camera.focus !== undefined) {
    const ids =
      typeof camera.focus === "string" ? [camera.focus] : camera.focus;
    let box = EMPTY_BOX;
    for (const id of ids) {
      const info = infos.get(id);
      if (info === undefined) {
        issues.push({
          severity: "error",
          message: `camera: focus names "${id}", which is not in the scene`,
        });
      } else {
        box = union(box, info.box);
      }
    }
    if (!isEmpty(box)) {
      const pad = camera.pad ?? 0.6;
      center = camera.center ?? [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
      zoom =
        camera.zoom ??
        Math.min(
          FRAME_WIDTH / (boxWidth(box) + 2 * pad),
          FRAME_HEIGHT / (boxHeight(box) + 2 * pad),
        );
    }
  }
  if (!(zoom > 0) || !Number.isFinite(zoom)) {
    issues.push({
      severity: "error",
      message: `camera: zoom must be a positive number, got ${zoom}`,
    });
    zoom = 1;
  }
  return { center, zoom, rotate: camera.rotate ?? 0 };
}

/** How bright a node out of focus stays. */
export const FOCUS_DIM = 0.22;

function exprMessage(src: string, err: unknown): string {
  const col =
    err instanceof ExprError && err.column !== undefined
      ? ` at column ${err.column}`
      : "";
  return `expression "${src}"${col}: ${messageOf(err)}`;
}

/** ` (did you mean "x"?)` when a near match exists. */
export function suggest(name: string, candidates: readonly string[]): string {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const c of candidates) {
    const d = editDistance(name.toLowerCase(), c.toLowerCase());
    if (d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  // Short names are all a letter or two apart, so suggest only a case slip.
  const allowed =
    name.length < 3 ? 0 : Math.max(1, Math.floor(name.length / 3));
  return best !== undefined && bestDistance <= allowed
    ? ` (did you mean "${best}"?)`
    : "";
}

/** Edit distance counting a swap of two neighbors as one edit, as typos go. */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0,
    ),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}
