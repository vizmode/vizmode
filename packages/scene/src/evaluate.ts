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
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  IDENTITY,
  apply,
  boxHeight,
  boxWidth,
  intersects,
  isEmpty,
  multiply,
  overlapArea,
  rotate as rotateMatrix,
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
import type { Placed } from "./layout.ts";
import { solveLayout } from "./layout.ts";
import type {
  Frame,
  Issue,
  Mark,
  NodeInfo,
  ParamHandle,
  View,
} from "./mark.ts";
import {
  describeNames,
  elementMarks,
  elementNames,
  marksBox,
  marksWithin,
  nodeNamesIn,
} from "./parts.ts";
import { pathBounds } from "./path.ts";
import type { CameraDef, ParamDef, Place, Scene, SceneNode } from "./scene.ts";
import {
  clockRefusal,
  isClock,
  placeTargets,
  placesOf,
  splitPart,
} from "./scene.ts";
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
  /** The node's rotate before the change, when that changes too. */
  readonly rotate?: number;
  readonly t: number;
}

/** Text smaller than this, in scene units at zoom 1, is hard to read. */
export const MIN_TEXT_SIZE = 0.2;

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
  // Names inside other nodes that each node refers to, "nucleus.pore",
  // and the names wanted inside each node, so that a keyed element is
  // measured only when something names it.
  const refs = new Map<string, NameRef[]>();
  const wanted = new Map<string, Set<string>>();
  const want = (from: string, ref: NameRef) => {
    const { node, part } = splitPart(ref.name);
    if (part === undefined) {
      return;
    }
    refs.get(from)!.push(ref);
    let names = wanted.get(node);
    if (names === undefined) {
      names = new Set();
      wanted.set(node, names);
    }
    names.add(part);
  };
  for (const node of scene.nodes) {
    refs.set(node.id, []);
  }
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
        for (const name of deps.names) {
          const base = splitPart(name).node;
          if (byId.has(base) && base !== node.id) {
            want(node.id, { name, how: "reads", prop: path });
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
    const nodeProps = library.get(node.use)?.nodeProps ?? [];
    for (const { prop, value } of nodeProps.flatMap((path) =>
      nodeNamesIn(node.props ?? {}, path),
    )) {
      // "code.l12" names a part of node code.
      const named = splitPart(value).node;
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
        want(node.id, { name: value, how: "names", prop });
      }
    }
    reads.set(node.id, r);
    const p = new Set<string>();
    for (const place of placesOf(node)) {
      for (const t of placeTargets(place)) {
        // "eq.lr" names a TeX term of node eq.
        const base = splitPart(t).node;
        if (!byId.has(base)) {
          issues.push({
            severity: "error",
            node: node.id,
            message: `is placed relative to "${t}", but there is no such node${suggest(base, [...byId.keys()])}`,
          });
          broken.add(node.id);
        } else if (base === node.id && base !== t) {
          issues.push({
            severity: "error",
            node: node.id,
            message: `is placed relative to "${t}", which is part of the node itself`,
          });
          broken.add(node.id);
        } else if (base !== t) {
          // A part's box is known only once its node is placed, so a
          // node placed against a part comes in a later layer.
          r.add(base);
          want(node.id, { name: t, how: "place" });
        } else {
          p.add(t);
        }
      }
    }
    placedBy.set(node.id, p);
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
  // A focus dims everything else; a layout in focus brings its items,
  // and a part in focus ("nucleus.nucleolus") keeps only its own marks
  // of its node lit.
  const focused =
    scene.focus === undefined
      ? null
      : new Set(
          scene.focus
            .filter((name) => splitPart(name).part === undefined)
            .flatMap((id) => [id, ...(arranged.get(id) ?? [])]),
        );
  const focusedParts = new Map<string, string[]>();
  for (const name of scene.focus ?? []) {
    const { node, part } = splitPart(name);
    if (part !== undefined) {
      focusedParts.set(node, [...(focusedParts.get(node) ?? []), part]);
    }
  }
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
    const items: { id: string; box: Box; origin: Vec }[] = [];
    // How each node of the layer turns, about the center of its box.
    const turns = new Map<string, Matrix>();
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
      const missing = refs
        .get(id)!
        .map((ref) => unresolved(ref, infos, nodeMarks))
        .find((issue) => issue !== undefined);
      if (missing !== undefined) {
        issues.push({ severity: "error", node: id, ...missing });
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
        const own = isEmpty(box) ? { x0: 0, y0: 0, x1: 0, y1: 0 } : box;
        const angle =
          blend?.rotate === undefined
            ? (node.rotate ?? 0)
            : blend.rotate + ((node.rotate ?? 0) - blend.rotate) * blend.t;
        if (!Number.isFinite(angle)) {
          throw new RenderError(
            `rotate must be a number of degrees, got ${JSON.stringify(node.rotate)}`,
          );
        }
        if (angle !== 0 && comp.arranges !== undefined) {
          issues.push({
            severity: "warning",
            node: id,
            message: `rotate turns a node's own drawing, but the nodes a ${node.use} arranges are drawn by themselves, so nothing turns; rotate each of them instead`,
          });
        }
        // A turned node is laid out by the box around its turned box,
        // and its origin moves as the box turns about its center.
        const turn = angle === 0 ? IDENTITY : turnAbout(own, angle);
        turns.set(id, turn);
        items.push({
          id,
          box: transformBox(turn, own),
          origin: apply(turn, 0, 0),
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
        items[at] = { id: lid, box, origin: [0, 0] };
        turns.set(lid, IDENTITY);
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
        origin: it.origin,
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
      const m = multiply(
        translate(t.tx, t.ty),
        multiply(scaleMatrix(t.s), turns.get(id) ?? IDENTITY),
      );
      const placedMarks = d.marks.map((mark) => ({
        ...mark,
        matrix: multiply(m, mark.matrix),
        // Text scaled with its node is that much smaller on screen.
        ...(mark.textSize === undefined
          ? {}
          : { textSize: mark.textSize * t.s }),
      }));
      let info = place(node, d, m, t.s);
      // Keyed elements that other nodes name become parts, boxed as
      // drawn, unless a declared part or an anchor has the name.
      const elements: Record<string, Box> = {};
      for (const name of wanted.get(id) ?? []) {
        if (
          info.parts[name] === undefined &&
          info.anchors[name] === undefined
        ) {
          const box = marksBox(elementMarks(placedMarks, id, name));
          if (box !== undefined) {
            elements[name] = box;
          }
        }
      }
      if (Object.keys(elements).length > 0) {
        info = { ...info, parts: { ...info.parts, ...elements } };
      }
      info = withOrbit(
        node,
        withDrag(node, info, scene.params, tracked, issues),
        scene.params,
        tracked,
        issues,
      );
      infos.set(id, info);
      placed.set(id, { box: info.box, scale: t.s });
      // Anchors are places to put things too, as boxes of no size.
      for (const [name, [x, y]] of Object.entries(info.anchors)) {
        placed.set(`${id}.${name}`, {
          box: { x0: x, y0: y, x1: x, y1: y },
          scale: t.s,
        });
      }
      for (const [name, box] of Object.entries(info.parts)) {
        placed.set(`${id}.${name}`, { box, scale: t.s });
      }
      const opacity = node.opacity ?? 1;
      const whole = focused === null || focused.has(id);
      const lit = whole
        ? null
        : focusLit(id, focusedParts.get(id), info, placedMarks, issues);
      nodeMarks.set(
        id,
        placedMarks.map((mark) => ({
          ...mark,
          opacity:
            mark.opacity *
            opacity *
            (whole || lit?.has(mark) === true ? 1 : FOCUS_DIM),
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
    lint(scene, marks, infos, view, issues);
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

/**
 * How a node refers to a name inside another, "nucleus.pore": placed
 * against it, naming it in a prop such as a Connector's end, or reading
 * it in an expression.
 */
interface NameRef {
  readonly name: string;
  readonly how: "place" | "names" | "reads";
  readonly prop?: string;
}

/**
 * Why a name inside a node does not resolve, as an issue's prop and
 * message, or undefined when it does. A node that failed to evaluate
 * is reported elsewhere, as a failed dependency.
 */
function unresolved(
  ref: NameRef,
  infos: ReadonlyMap<string, NodeInfo>,
  marks: ReadonlyMap<string, readonly Mark[]>,
): { prop?: string; message: string } | undefined {
  const { node, part } = splitPart(ref.name);
  const info = infos.get(node);
  if (info === undefined || part === undefined) {
    return undefined;
  }
  if (info.parts[part] !== undefined || info.anchors[part] !== undefined) {
    return undefined;
  }
  // Expressions also read a node's size and one coordinate of a point.
  if (ref.how === "reads" && ["x", "y", "width", "height"].includes(part)) {
    return undefined;
  }
  const what =
    ref.how === "place"
      ? `is placed relative to "${ref.name}"`
      : ref.how === "names"
        ? `names "${ref.name}"`
        : `reads @${ref.name}`;
  const names = [
    ...Object.keys(info.parts),
    ...Object.keys(info.anchors),
    ...elementNames(marks.get(node) ?? [], node),
  ];
  const tex =
    info.component === "Math"
      ? `; to name a term, key it in the TeX with \\cssId{${part}}{…}`
      : "";
  return {
    ...(ref.prop === undefined ? {} : { prop: ref.prop }),
    message: `${what}, but "${node}" has no part, anchor or keyed element "${part}"${suggest(part, names)}; ${describeNames(info, marks.get(node) ?? [])}${tex}`,
  };
}

/**
 * The marks a focus on parts of a node keeps lit: each part's keyed
 * element, or for a declared part such as a line of code, the marks
 * drawn inside its box. A name that is neither is an error, since a
 * focus that silently dims a whole node reads as a broken scene.
 */
function focusLit(
  id: string,
  parts: readonly string[] | undefined,
  info: NodeInfo,
  marks: readonly Mark[],
  issues: Issue[],
): Set<Mark> | null {
  if (parts === undefined) {
    return null;
  }
  const lit = new Set<Mark>();
  for (const part of parts) {
    const found = partMarks(id, part, info, marks);
    if (typeof found === "string") {
      issues.push({ severity: "error", message: `focus: ${found}` });
      continue;
    }
    for (const m of found) {
      lit.add(m);
    }
  }
  return lit;
}

/**
 * The marks of a part of a node, for emphasis: its keyed element's, or
 * those drawn inside a declared part's box. Or why there are none.
 */
export function partMarks(
  id: string,
  part: string,
  info: NodeInfo,
  marks: readonly Mark[],
): Mark[] | string {
  const element = elementMarks(marks, id, part);
  if (element.length > 0) {
    return element;
  }
  const box = info.parts[part];
  if (box !== undefined) {
    const inside = marksWithin(marks, id, box);
    if (inside.length > 0) {
      return inside;
    }
    return `"${id}.${part}" is a part with nothing drawn in it`;
  }
  if (info.anchors[part] !== undefined) {
    return `"${id}.${part}" is an anchor, a point with no drawing of its own; name a part or a keyed element of "${id}" instead; ${describeNames(info, marks)}`;
  }
  const names = [...Object.keys(info.parts), ...elementNames(marks, id)];
  return `"${id}" has no part or keyed element "${part}"${suggest(part, names)}; ${describeNames(info, marks)}`;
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

/**
 * Turns a box about its center by `degrees`, counter-clockwise: how a
 * node with "rotate" turns before it is scaled and placed.
 */
function turnAbout(box: Box, degrees: number): Matrix {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  return multiply(
    translate(cx, cy),
    multiply(rotateMatrix((degrees * Math.PI) / 180), translate(-cx, -cy)),
  );
}

/** A node's info in scene space, given the matrix that places it. */
function place(
  node: SceneNode,
  d: {
    box: Box;
    parts: Record<string, Box>;
    anchors: Record<string, Vec>;
    control?: Control;
  },
  m: Matrix,
  scale: number,
): NodeInfo {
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
    scale,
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

/** The part of the scene the camera shows, in scene units. */
export function viewBox(view: View): Box {
  const w = FRAME_WIDTH / view.zoom / 2;
  const h = FRAME_HEIGHT / view.zoom / 2;
  return {
    x0: view.center[0] - w,
    y0: view.center[1] - h,
    x1: view.center[0] + w,
    y1: view.center[1] + h,
  };
}

/** Warnings about legibility: tiny text, overlapping text, nodes off camera. */
function lint(
  scene: Scene,
  marks: readonly Mark[],
  infos: ReadonlyMap<string, NodeInfo>,
  view: View,
  issues: Issue[],
): void {
  // Every check below measures marks in scene space; measure them once.
  const bounds = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  const textBoxes = new Map<string, Box>();
  const smallest = new Map<string, number>();
  marks.forEach((mark, i) => {
    if (mark.textSize === undefined || mark.opacity === 0) {
      return;
    }
    const zoom = mark.fixed ? 1 : view.zoom;
    const size = mark.textSize * zoom;
    smallest.set(
      mark.node,
      Math.min(smallest.get(mark.node) ?? Infinity, size),
    );
    textBoxes.set(
      mark.node,
      union(textBoxes.get(mark.node) ?? EMPTY_BOX, bounds[i]!),
    );
  });
  for (const [node, size] of smallest) {
    if (size < MIN_TEXT_SIZE) {
      issues.push({
        severity: "warning",
        node,
        message: `text is ${round(size)} units tall on screen, below the legible minimum of ${MIN_TEXT_SIZE}; make it larger or zoom in`,
        measure: { subject: "text size", excess: MIN_TEXT_SIZE - size },
      });
    }
  }
  lintOverflow(marks, bounds, issues);
  const texts = [...textBoxes.entries()];
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const [a, ba] = texts[i]!;
      const [b, bb] = texts[j]!;
      const area = overlapArea(ba, bb);
      const smaller = Math.min(
        boxWidth(ba) * boxHeight(ba),
        boxWidth(bb) * boxHeight(bb),
      );
      if (area > 0.15 * smaller) {
        issues.push({
          severity: "warning",
          node: a,
          message: `its text overlaps the text of "${b}"; place one beside the other`,
        });
      }
    }
  }
  lintFraming(scene, marks, bounds, infos, viewBox(view), issues);
  lintCrossings(marks, bounds, issues);
}

/**
 * Warns where a node is drawn off camera, against an edge, or under the
 * captions. It measures the node's visible marks, not its layout box: a
 * component's bounds() is a fixed box for layout, and what it draws may
 * reach past it, as a 3D drawing does when it turns.
 */
function lintFraming(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  visible: Box,
  issues: Issue[],
): void {
  const drawn = new Map<string, Box>();
  marks.forEach((m, i) => {
    if (shows(m)) {
      drawn.set(m.node, union(drawn.get(m.node) ?? EMPTY_BOX, bounds[i]!));
    }
  });
  for (const node of scene.nodes) {
    const info = infos.get(node.id);
    const box = drawn.get(node.id);
    if (info === undefined || box === undefined || isEmpty(box)) {
      continue;
    }
    const area = info.fixed ? FRAME : visible;
    const gaps: [string, number][] = [
      ["left", box.x0 - area.x0],
      ["right", area.x1 - box.x1],
      ["bottom", box.y0 - area.y0],
      ["top", area.y1 - box.y1],
    ];
    const [edge, gap] = gaps.reduce((a, b) => (b[1] < a[1] ? b : a));
    // Captions cover the bottom of the screen: as much of the scene as
    // CAPTION_ROOM of the full frame, whatever the zoom.
    const captions = CAPTION_ROOM * ((area.y1 - area.y0) / FRAME_HEIGHT);
    const bottom = box.y0 - area.y0;
    // How far the node must move in to clear an edge: one scale for
    // crowding an edge and crossing it, so the worse of two frames wins.
    const room = (side: string) => (side === "bottom" ? captions : EDGE_ROOM);
    const warn = (side: string, excess: number, message: string) => {
      issues.push({
        severity: "warning",
        node: node.id,
        message,
        measure: { subject: `frame ${side}`, excess },
      });
    };
    if (!intersects(box, area)) {
      warn("outside", Infinity, "is entirely outside the camera's view");
    } else if (gap < -1e-6) {
      warn(
        edge,
        room(edge) - gap,
        `extends ${round(-gap)} past the ${edge} edge of the camera's view; move it in or make it smaller`,
      );
    } else if (bottom < captions) {
      warn(
        "bottom",
        captions - bottom,
        `sits ${round(bottom)} from the bottom of the view, where the captions cover it; leave at least ${round(captions)}`,
      );
    } else if (gap < EDGE_ROOM) {
      warn(
        edge,
        EDGE_ROOM - gap,
        `sits ${round(gap)} from the ${edge} edge of the view; leave at least ${EDGE_ROOM}`,
      );
    }
  }
}

/** Whether a mark puts any paint on screen. */
function shows(m: Mark): boolean {
  return (
    m.opacity > 0.05 &&
    ((m.fill !== null && m.fill[3] > 0) ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0))
  );
}

/**
 * Warns where a run of text sits in a shape but runs past its edge: a
 * label longer than its box. A run is the glyphs of one text element; its
 * shape is the smallest closed shape, of any node, that holds the run's
 * middle and is larger than the run is tall. Text overhanging a shape it
 * does not start inside is someone else's layout, and is not flagged.
 */
function lintOverflow(
  marks: readonly Mark[],
  bounds: readonly Box[],
  issues: Issue[],
): void {
  const runs = new Map<string, { node: string; box: Box }>();
  const shapes: { node: string; box: Box }[] = [];
  for (const [i, m] of marks.entries()) {
    if (m.opacity <= 0.05) {
      continue;
    }
    const box = bounds[i]!;
    if (m.glyph !== undefined) {
      const key = m.key.slice(0, m.key.lastIndexOf("/"));
      const run = runs.get(key);
      runs.set(key, {
        node: m.node,
        box: run === undefined ? box : union(run.box, box),
      });
    } else if (
      m.path.some((sub) => sub.closed) &&
      (m.fill !== null || m.stroke !== null)
    ) {
      shapes.push({ node: m.node, box });
    }
  }
  const reported = new Set<string>();
  for (const [key, run] of runs) {
    const cx = (run.box.x0 + run.box.x1) / 2;
    const cy = (run.box.y0 + run.box.y1) / 2;
    const tall = boxHeight(run.box);
    let holder: { node: string; box: Box } | undefined;
    for (const sh of shapes) {
      const b = sh.box;
      if (
        cx > b.x0 &&
        cx < b.x1 &&
        cy > b.y0 &&
        cy < b.y1 &&
        boxHeight(b) > tall &&
        boxWidth(b) > tall &&
        (holder === undefined ||
          boxWidth(b) * boxHeight(b) <
            boxWidth(holder.box) * boxHeight(holder.box))
      ) {
        holder = sh;
      }
    }
    if (holder === undefined) {
      continue;
    }
    const b = holder.box;
    const over = Math.max(
      b.x0 - run.box.x0,
      run.box.x1 - b.x1,
      b.y0 - run.box.y0,
      run.box.y1 - b.y1,
    );
    const id = `${run.node}:${key}`;
    if (over > 0.02 && !reported.has(id)) {
      reported.add(id);
      const label = key.slice(key.indexOf("/") + 1);
      issues.push({
        severity: "warning",
        node: run.node,
        message:
          holder.node === run.node
            ? `its text "${label}" runs ${round(over)} past the edge of the shape it sits in; shorten it, make it smaller, or widen the shape`
            : `its text "${label}" lies across the edge of "${holder.node}"; move one of them apart, or fit the text inside`,
        measure: { subject: `overflow ${key}`, excess: over },
      });
    }
  }
}

/** How bright a node out of focus stays. */
export const FOCUS_DIM = 0.22;

/** Space a node should keep from the edge of the view. */
export const EDGE_ROOM = 0.25;

/** The band at the bottom of the frame that two lines of captions cover. */
export const CAPTION_ROOM = 1.1;

/**
 * Warns where a line or curve runs through another node's text: arrows
 * cutting across labels, the most common defect a picture shows and a
 * box count does not. Text is boxed per text element, so a plot's axis
 * labels do not make the whole plot count as text. Text boxes are
 * shrunk a little, so an arrow may touch the label it points at; its
 * head is a filled mark and is not checked.
 */
function lintCrossings(
  marks: readonly Mark[],
  bounds: readonly Box[],
  issues: Issue[],
): void {
  const texts = new Map<string, { node: string; box: Box }>();
  for (const [i, m] of marks.entries()) {
    if (m.textSize === undefined || m.opacity === 0) {
      continue;
    }
    const element = m.key.slice(0, m.key.lastIndexOf("/"));
    const b = bounds[i]!;
    const prev = texts.get(element);
    texts.set(element, {
      node: m.node,
      box: prev === undefined ? b : union(prev.box, b),
    });
  }
  if (texts.size === 0) {
    return;
  }
  // Shrink each text box a little, so grazing its edge is not a crossing.
  const boxes = [...texts.values()].map(({ node, box }) => {
    const ix = (box.x1 - box.x0) * 0.04;
    const iy = (box.y1 - box.y0) * 0.18;
    return {
      node,
      box: {
        x0: box.x0 + ix,
        y0: box.y0 + iy,
        x1: box.x1 - ix,
        y1: box.y1 - iy,
      },
    };
  });
  const reported = new Set<string>();
  for (const m of marks) {
    if (
      m.stroke === null ||
      m.width <= 0 ||
      m.glyph !== undefined ||
      m.opacity === 0
    ) {
      continue;
    }
    const pts = strokeSamples(m);
    for (const { node, box } of boxes) {
      if (node === m.node || reported.has(`${m.node}>${node}`)) {
        continue;
      }
      if (
        pts.some(
          ([x, y]) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1,
        )
      ) {
        reported.add(`${m.node}>${node}`);
        issues.push({
          severity: "warning",
          node: m.node,
          message: `a line of it runs through the text of "${node}"; move one of them, or route the line around (an Arrow's bend)`,
        });
      }
    }
  }
}

/** Points along a stroke in scene space. */
function strokeSamples(m: Mark): [number, number][] {
  const out: [number, number][] = [];
  for (const sub of m.path) {
    const p = sub.pts;
    for (let i = 2; i + 5 < p.length; i += 6) {
      // Space samples about 0.08 units apart along the control polygon,
      // so no label is small enough to fall between two of them.
      const polygon =
        Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!) +
        Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!) +
        Math.hypot(p[i + 4]! - p[i + 2]!, p[i + 5]! - p[i + 3]!);
      const n = Math.min(400, Math.max(2, Math.ceil(polygon / 0.08)));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const u = 1 - t;
        const x =
          u * u * u * p[i - 2]! +
          3 * u * u * t * p[i]! +
          3 * u * t * t * p[i + 2]! +
          t * t * t * p[i + 4]!;
        const y =
          u * u * u * p[i - 1]! +
          3 * u * u * t * p[i + 1]! +
          3 * u * t * t * p[i + 3]! +
          t * t * t * p[i + 5]!;
        out.push([...apply(m.matrix, x, y)]);
      }
    }
  }
  return out;
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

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
