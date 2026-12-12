/**
 * Which params a scene uses (#178): what a new scene keeps of the
 * params before it, and what a param's removal must find unread.
 *
 * Two readings, for two purposes. `paramsReadBy` is exact, from what a
 * node names a param by: its expressions, and its drag, click, orbit,
 * "along" place and a control's "param". A check that refuses a beat
 * relies on it, so it never names a reader that is not one. It misses
 * a param a component reads through a formula string, a Plot's "f":
 * evaluating the scene reports that one. `namesIn` is generous: every
 * identifier in a value's strings, formulas and labels too. Deciding
 * what a new scene keeps relies on it, so a param that anything might
 * read is kept, and a dropped one is one nothing names.
 */

import type { Library } from "./component.ts";
import { dependencies, isExpression, parse } from "./expr.ts";
import type { ParamDef, SceneNode } from "./scene.ts";
import { integrandOf, isDerived, placesOf } from "./scene.ts";

const IDENTIFIER = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Keys whose values name nodes, components, sources or timing, never a
 * param, at any depth of what `namesIn` reads.
 */
const NOT_READ = new Set([
  "id",
  "use",
  "cite",
  "confidence",
  "link",
  "within",
  "overlap",
  "space",
  "hidden",
]);

/**
 * Every identifier in the strings of `value`, at any depth, object keys
 * and the values of keys that name nodes left out: the names anything
 * in it could read a param by.
 */
export function namesIn(
  value: unknown,
  into: Set<string> = new Set(),
): Set<string> {
  if (typeof value === "string") {
    for (const m of value.matchAll(IDENTIFIER)) {
      into.add(m[0]);
    }
  } else if (Array.isArray(value)) {
    for (const v of value) {
      namesIn(v, into);
    }
  } else if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      if (!NOT_READ.has(k)) {
        namesIn(v, into);
      }
    }
  }
  return into;
}

/**
 * The keys of a step that time it or name the nodes it acts on, which
 * read no param: the rest of the step, its nodes' props, places and
 * expressions, is read by `namesIn`.
 */
export const STEP_KEYS_NOT_READ = new Set([
  "say",
  "at",
  "over",
  "ease",
  "style",
  "stagger",
  "set",
  "remove",
  "focus",
  "pulse",
  "shake",
  "flash",
  "flow",
  "id",
  "cite",
  "confidence",
]);

/** The params an expression reads, or none when it does not parse. */
function expressionReads(src: string): readonly string[] {
  try {
    return [...dependencies(parse(src)).params];
  } catch {
    // Evaluating it says what is wrong with it.
    return [];
  }
}

/**
 * The params a node reads by name: those its expressions read, at any
 * depth, and those its drag, click, orbit, "along" place and a
 * control's "param" prop name, a control being a component of `library`
 * that has one. Exact, so a check may refuse on it.
 */
export function paramsReadBy(node: SceneNode, library: Library): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => expressionsRead(v, out);
  walk(node.props);
  walk(node.versions);
  walk(node.opacity);
  walk(node.rotate);
  walk(node.place);
  for (const place of placesOf(node)) {
    if (typeof place === "object" && "along" in place) {
      out.add(place.param);
    }
  }
  const named = [
    node.drag?.param,
    node.click?.param,
    node.orbit?.yaw,
    node.orbit?.pitch,
    node.orbit?.zoom,
    library.get(node.use)?.control === undefined
      ? undefined
      : node.props?.["param"],
  ];
  for (const name of named) {
    if (typeof name === "string") {
      out.add(name);
    }
  }
  return out;
}

/**
 * The params read by the expressions of some of a node's props, named
 * at the top level: what a part of its drawing kept apart reads through
 * the props it touches (memo.ts's `keptPart`). A node drawn as versions
 * gives each version props of its own, so every version is read too.
 */
export function paramsReadByProps(
  node: SceneNode,
  names: readonly string[],
): Set<string> {
  const out = new Set<string>();
  const props = node.props ?? {};
  for (const name of names) {
    expressionsRead(props[name], out);
  }
  expressionsRead(node.versions, out);
  return out;
}

/** Adds the params the expressions in `v` read, at any depth, to `out`. */
function expressionsRead(v: unknown, out: Set<string>): void {
  if (isExpression(v)) {
    for (const p of expressionReads(v.$)) {
      out.add(p);
    }
  } else if (Array.isArray(v)) {
    for (const x of v) {
      expressionsRead(x, out);
    }
  } else if (typeof v === "object" && v !== null) {
    for (const x of Object.values(v)) {
      expressionsRead(x, out);
    }
  }
}

/** The params a param's own definition reads: a derived one's, an integral's rate's. */
export function paramsReadByParam(def: ParamDef): readonly string[] {
  if (isDerived(def)) {
    return expressionReads(def.$);
  }
  const rate = integrandOf(def);
  return rate === undefined ? [] : expressionReads(rate);
}

/**
 * `names` with every param they reach through derived params and
 * integrals' rates, read generously: what a scene that uses `names`
 * needs of `params`.
 */
export function withSources(
  names: Iterable<string>,
  params: Readonly<Record<string, ParamDef>>,
): Set<string> {
  const out = new Set<string>();
  const todo = [...names];
  while (todo.length > 0) {
    const name = todo.pop()!;
    if (out.has(name)) {
      continue;
    }
    out.add(name);
    const def = params[name];
    if (def === undefined) {
      continue;
    }
    const src = isDerived(def) ? def.$ : integrandOf(def);
    if (src !== undefined) {
      todo.push(...namesIn(src));
    }
  }
  return out;
}
