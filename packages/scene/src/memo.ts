/**
 * A render runs again only when what it reads changes (#199).
 *
 * The player draws every moment at least twice, the changes done and
 * the changes in flight, and sixty moments a second; a component whose
 * props and params hold still draws the same picture each time. So a
 * render's result is kept with what it read: its props, and through its
 * context the params, the zoom, where it was placed, a layout's
 * arrangement, another node's box, a picture's size. The next render
 * of the same component with the same props asks the context for each
 * of those again, in the order they were first read, and takes the kept
 * result when every one is unchanged. A render that reads a clock reads
 * a new value each frame and runs each frame, as it must.
 *
 * Reading them again through the frame's own context is what keeps the
 * frame the same: the params it reads are marked read, the zoom and
 * placement it asks for are measured, and the warnings it gave are
 * given again, exactly as the render would have done. The reads stop
 * at the first that differs, and the render then runs: since every
 * read before it matched, the render reads it too, so nothing is
 * marked read that the render would not have read.
 *
 * Some reads are not kept: what another node draws (`shapeOf`,
 * `inkOf`), which is too large to compare, and steady choices, which a
 * render makes as it runs. A render that asks for any of them runs
 * every time, as before.
 *
 * What a render returns is shared by every frame that takes it, so it
 * must not be changed after: nothing that flattens or draws it does.
 */

import type { Component, RenderContext } from "./component.ts";
import type { Element, Rendered } from "./element.ts";
import { loopsSpent } from "./guard.ts";
import type { Shaper } from "./shape.ts";

/**
 * What one render costs, counted rather than timed, so that it is the
 * same on every host and under any load: the loop iterations and calls
 * a component's own code ran (`guard.ts`; standard components' code is
 * not counted), the raster cells it colored, and the size of the
 * drawing it returned, in numbers, a word of text counting as one.
 */
export interface Work {
  readonly ticks: number;
  readonly cells: number;
  readonly size: number;
}

/** One render of a node: its component, what it cost, and the params it read. */
export interface RenderCost extends Work {
  readonly use: string;
  /**
   * Whether it is the node's own render, whose props are the node's,
   * rather than one of a component its drawing uses.
   */
  readonly own: boolean;
  /** The params it read through its context, by name as read. */
  readonly params: readonly string[];
}

type Read =
  | { readonly kind: "param"; readonly name: string; readonly value: unknown }
  | { readonly kind: "has"; readonly name: string; readonly value: boolean }
  | { readonly kind: "keys"; readonly value: string }
  | { readonly kind: "prop"; readonly name: string; readonly value: unknown }
  | {
      readonly kind: "call";
      readonly name: string;
      readonly arg: string | undefined;
      readonly value: unknown;
    };

interface Entry {
  readonly reads: readonly Read[];
  readonly rendered: Rendered;
  readonly warnings: readonly (readonly [string, string | undefined])[];
  readonly ticks: number;
  readonly cells: number;
  /** The drawing's size, measured when first asked: only a check asks. */
  size?: number;
}

/** Context members whose answers are too large or too live to keep. */
const UNKEPT = new Set(["shapeOf", "inkOf", "steady"]);

/** Context members that are plain values, compared as read. */
const VALUES = new Set(["zoom", "between", "arrangement", "space", "node"]);

/** Context methods whose answers are compared, by their argument. */
const CALLS = new Set([
  "paramDef",
  "placement",
  "nodeInfo",
  "neighbors",
  "image",
  "imageNames",
]);

/**
 * How many props a component keeps results for, and how many raster
 * cells in all, so that a field computed afresh every frame, under new
 * props each time, holds a few megabytes at most.
 */
const KEYS_KEPT = 1024;
const CELLS_KEPT = 1_000_000;
/** Results kept per props: a render reading a param sees a few of its values. */
const RESULTS_KEPT = 4;

interface Kept {
  readonly entries: Map<string, Entry[]>;
  cells: number;
}

/**
 * Kept results by the shaper the frame measures text with, then
 * by component, then by node and props.
 */
const kept = new WeakMap<Shaper, WeakMap<Component, Kept>>();

let on = true;

/** Counts of renders run and taken from what was kept, for tests and benches. */
export const memoStats = { rendered: 0, kept: 0 };

/** Turns keeping renders off, or on again: for tests and benches that compare. */
export function keepRenders(keep: boolean): void {
  on = keep;
}

/**
 * Renders under way, innermost last: a render that measures a drawing
 * with components in it renders them inside its own, and what they read
 * is read by it too.
 */
const active: {
  readonly reads: Read[];
  readonly warnings: (readonly [string, string | undefined])[];
  readonly state: { keep: boolean };
}[] = [];

/** Told what each render outside another costs, while set; see `withCosts`. */
let sink: ((cost: RenderCost) => void) | undefined;

/**
 * Runs `f`, telling `to` what each render it runs or takes costs, kept
 * or not: a node's own render and those its drawing's components need.
 */
export function withCosts<T>(to: (cost: RenderCost) => void, f: () => T): T {
  const outer = sink;
  sink = to;
  try {
    return f();
  } finally {
    sink = outer;
  }
}

/**
 * Renders `comp`, named `use`, with `props` in `ctx` for `node`, or
 * gives the result kept from a render that read the same, giving its
 * warnings again. `own` says it is the node's own render rather than
 * that of a component its drawing uses.
 */
export function memoRender(
  scope: Shaper,
  comp: Component,
  use: string,
  node: string,
  props: unknown,
  ctx: RenderContext,
  own: boolean,
): Rendered {
  // Text measured before failed parts were tried again is measured
  // afresh after, so nothing kept before then is taken.
  const key = on ? keyOf(`${scope.retried}\u0000${node}`, props) : undefined;
  let store = key === undefined ? undefined : kept.get(scope)?.get(comp);
  const entries = key === undefined ? undefined : store?.entries.get(key);
  if (entries !== undefined) {
    for (let k = 0; k < entries.length; k++) {
      const e = entries[k]!;
      if (e.reads.every((r) => same(r, ctx))) {
        // Most recently used first.
        if (k > 0) {
          entries.splice(k, 1);
          entries.unshift(e);
        }
        for (const [message, prop] of e.warnings) {
          ctx.warn(message, prop);
        }
        memoStats.kept += 1;
        told(use, own, e);
        return e.rendered;
      }
    }
  }
  const reads: Read[] = [];
  const warnings: (readonly [string, string | undefined])[] = [];
  const state = { keep: true };
  const before = loopsSpent();
  active.push({ reads, warnings, state });
  let rendered: Rendered;
  try {
    rendered = comp.render(props, recording(ctx, reads, warnings, state));
  } finally {
    active.pop();
  }
  const entry: Entry = {
    reads,
    rendered,
    warnings,
    ticks: Math.max(0, loopsSpent() - before),
    cells: cellsIn(rendered),
  };
  memoStats.rendered += 1;
  told(use, own, entry);
  if (key !== undefined && state.keep) {
    if (store === undefined) {
      let scoped = kept.get(scope);
      if (scoped === undefined) {
        scoped = new WeakMap();
        kept.set(scope, scoped);
      }
      store = { entries: new Map(), cells: 0 };
      scoped.set(comp, store);
    }
    keep(store, key, entry);
  }
  return rendered;
}

/**
 * Says what a render read and cost: to the render it ran inside, which
 * read it too, or else to the sink.
 */
function told(use: string, own: boolean, e: Entry): void {
  const outer = active.at(-1);
  if (outer !== undefined) {
    outer.reads.push(...e.reads);
    outer.warnings.push(...e.warnings);
    return;
  }
  if (sink !== undefined) {
    e.size ??= sizeOf(e.rendered);
    sink({
      use,
      own,
      ticks: e.ticks,
      cells: e.cells,
      size: e.size,
      params: paramsOf(e.reads),
    });
  }
}

/** Keeps a result, dropping the least recently used past the limits. */
function keep(store: Kept, key: string, entry: Entry): void {
  const list = store.entries.get(key) ?? [];
  store.entries.delete(key);
  list.unshift(entry);
  store.cells += entry.cells;
  while (list.length > RESULTS_KEPT) {
    store.cells -= list.pop()!.cells;
  }
  store.entries.set(key, list);
  while (
    store.entries.size > 1 &&
    (store.entries.size > KEYS_KEPT || store.cells > CELLS_KEPT)
  ) {
    const oldest = store.entries.keys().next().value!;
    for (const e of store.entries.get(oldest)!) {
      store.cells -= e.cells;
    }
    store.entries.delete(oldest);
  }
}

/** The params a render read, in the order it first read them. */
function paramsOf(reads: readonly Read[]): string[] {
  const out = new Set<string>();
  for (const r of reads) {
    if (r.kind === "param" || r.kind === "has") {
      out.add(r.name);
    }
  }
  return [...out];
}

/**
 * The key a render is kept under: the node and its props. Numbers JSON
 * cannot tell apart, -0 and the infinities, are written out.
 */
function keyOf(node: string, props: unknown): string | undefined {
  try {
    return `${node}\u0000${JSON.stringify(props, numbers)}`;
  } catch {
    // A prop JSON cannot write, a cycle or a BigInt: not kept.
    return undefined;
  }
}

function numbers(_key: string, v: unknown): unknown {
  if (typeof v === "number" && (!Number.isFinite(v) || Object.is(v, -0))) {
    return `\u0000${Object.is(v, -0) ? "-0" : String(v)}`;
  }
  return v === undefined ? "\u0000undefined" : v;
}

/** A value as compared: itself if plain, else its JSON. */
function comparable(v: unknown): unknown {
  if (v === null || typeof v !== "object") {
    return v;
  }
  try {
    return { json: JSON.stringify(v, numbers) };
  } catch {
    return { never: true };
  }
}

function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (
    typeof a === "object" &&
    a !== null &&
    typeof b === "object" &&
    b !== null &&
    "json" in a &&
    "json" in b
  ) {
    return a.json === b.json;
  }
  return false;
}

/** Whether `ctx` answers a read as it was answered, asking it again. */
function same(r: Read, ctx: RenderContext): boolean {
  switch (r.kind) {
    case "param":
      return equal(r.value, comparable(ctx.params[r.name]));
    case "has":
      return r.value === r.name in ctx.params;
    case "keys":
      return r.value === Object.keys(ctx.params).join("\u0000");
    case "prop":
      return equal(
        r.value,
        comparable((ctx as unknown as Record<string, unknown>)[r.name]),
      );
    case "call": {
      const f = (ctx as unknown as Record<string, (a?: string) => unknown>)[
        r.name
      ]!;
      return equal(r.value, comparable(f(r.arg)));
    }
  }
}

/**
 * `ctx` as the render sees it, every read written to `reads` and every
 * warning to `warnings`; a read that cannot be kept clears `state.keep`.
 */
function recording(
  ctx: RenderContext,
  reads: Read[],
  warnings: (readonly [string, string | undefined])[],
  state: { keep: boolean },
): RenderContext {
  // Each thing is read once a render: a param read in a loop over every
  // cell is the same param, and asked again once.
  const seen = new Set<string>();
  const first = (...key: readonly (string | undefined)[]): boolean => {
    const k = key.join("\u0000");
    if (seen.has(k)) {
      return false;
    }
    seen.add(k);
    return true;
  };
  const params = new Proxy(ctx.params, {
    get(target, name) {
      const value = (target as Record<string | symbol, unknown>)[name];
      if (typeof name === "string" && first("param", name)) {
        reads.push({ kind: "param", name, value: comparable(value) });
      }
      return value;
    },
    has(target, name) {
      const value = name in target;
      if (typeof name === "string" && first("has", name)) {
        reads.push({ kind: "has", name, value });
      }
      return value;
    },
    ownKeys(target) {
      const keys = Reflect.ownKeys(target);
      if (first("keys")) {
        reads.push({
          kind: "keys",
          value: keys.filter((k) => typeof k === "string").join("\u0000"),
        });
      }
      return keys;
    },
  });
  return new Proxy(ctx, {
    get(target, name) {
      const value = (target as unknown as Record<string | symbol, unknown>)[
        name
      ];
      if (typeof name !== "string") {
        return value;
      }
      if (name === "params") {
        return params;
      }
      if (name === "warn") {
        return (message: string, prop?: string) => {
          warnings.push([message, prop]);
          target.warn(message, prop);
        };
      }
      if (UNKEPT.has(name)) {
        unkeep(state);
        return value;
      }
      if (VALUES.has(name)) {
        if (first("prop", name)) {
          reads.push({ kind: "prop", name, value: comparable(value) });
        }
        return value;
      }
      if (CALLS.has(name) && typeof value === "function") {
        return (arg?: string) => {
          const answer = (value as (a?: string) => unknown)(arg);
          if (first("call", name, arg)) {
            reads.push({ kind: "call", name, arg, value: comparable(answer) });
          }
          return answer;
        };
      }
      if (
        (name === "measure" || name === "ink") &&
        typeof value === "function"
      ) {
        // Text measured before its font has loaded throws, and the
        // render with it; one that caught it drew without the text.
        return (r: Rendered) => {
          try {
            return (value as (r: Rendered) => unknown)(r);
          } catch (err) {
            unkeep(state);
            throw err;
          }
        };
      }
      return value;
    },
  });
}

/** Keeps no result of this render, nor of the renders it runs inside. */
function unkeep(state: { keep: boolean }): void {
  state.keep = false;
  for (const a of active) {
    a.state.keep = false;
  }
}

/** The raster cells an element tree colors. */
function cellsIn(r: Rendered): number {
  if (r === null || r === undefined || r === false) {
    return 0;
  }
  if (Array.isArray(r)) {
    let n = 0;
    for (const c of r as readonly Rendered[]) {
      n += cellsIn(c);
    }
    return n;
  }
  const el = r as Element & {
    readonly cols?: unknown;
    readonly rows?: unknown;
    readonly children?: readonly Rendered[];
  };
  let n =
    el.kind === "raster" &&
    typeof el.cols === "number" &&
    typeof el.rows === "number"
      ? el.cols * el.rows
      : 0;
  if (Array.isArray(el.children)) {
    for (const c of el.children as readonly Rendered[]) {
      n += cellsIn(c);
    }
  }
  return n;
}

/**
 * The size of a drawing: the numbers in it, its points and sizes, and
 * its text by the word, 8 letters to one. Raster colors count as cells.
 */
function sizeOf(v: unknown): number {
  if (typeof v === "number") {
    return 1;
  }
  if (typeof v === "string") {
    return Math.ceil(v.length / 8);
  }
  if (v === null || typeof v !== "object" || ArrayBuffer.isView(v)) {
    return 0;
  }
  let n = 0;
  for (const x of Array.isArray(v) ? v : Object.values(v)) {
    n += sizeOf(x);
  }
  return n;
}
