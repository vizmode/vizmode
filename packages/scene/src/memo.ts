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
 *
 * A render may also keep parts of its drawing apart (`keptPart`, #217):
 * each part is kept with what it read, the props it touched and what it
 * asked its context, so a part whose own reads hold is taken again
 * while the rest of the render runs afresh, as a map keeps its world
 * drawn while a territory on it turns. The part's elements go where the
 * render puts them, under the keys they always had. A part may grow
 * while it is kept, drawing what frames ask of it, as a fan worm's
 * crowns at each step of their opening; it says what a beat will ask
 * (`keepWarm`), so the player draws that before the beat plays
 * (warm.ts), and the check counts what a frame adds to it.
 */

import type { Component, RenderContext } from "./component.ts";
import type { Element, Rendered } from "./element.ts";
import { recordMade } from "./element.ts";
import { loopsSpent } from "./guard.ts";
import { heldBy, madeAnew } from "./made.ts";
import type { Shaper } from "./shape.ts";

/**
 * What one render costs, counted rather than timed, so that it is the
 * same on every host and under any load: the loop iterations and calls
 * a component's own code ran (`guard.ts`; standard components' code is
 * not counted), the raster cells it colored, and the size of the
 * drawing it returned, in numbers, a word of text counting as one: the
 * numbers it built, leaving out what its parts kept apart hold, each
 * shape counted once however often the drawing holds it (made.ts).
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
  /**
   * For a part a render keeps apart (`keptPart`), its name. The render's
   * own cost then leaves the part's out.
   */
  readonly part?: string;
  /**
   * For a hook of the node's component that the evaluator calls with
   * each drawing of it, as `anchors` or `parts`, its name. It runs
   * whenever the node is drawn, kept render or not, and costs what its
   * code runs and the elements it makes (`measureHook`); its drawing is
   * those elements.
   */
  readonly hook?: string;
  /**
   * For a part, the props it read, by top-level name: it is drawn again
   * only when one of them or a param it read changes.
   */
  readonly props?: readonly string[];
  /**
   * The drawing it returned, so that a check can tell what a frame
   * builds anew from what the frame before it held (made.ts).
   */
  readonly drawing: Rendered;
}

type Read =
  | { readonly kind: "param"; readonly name: string; readonly value: unknown }
  /** A part's read of one of the props it was given, by top-level name. */
  | { readonly kind: "input"; readonly name: string; readonly value: unknown }
  /**
   * A part's read of which props it was given, as a spread or a loop
   * over them reads it: one given later that it lacked then draws anew.
   */
  | { readonly kind: "inputKeys"; readonly value: string }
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
  /**
   * The parts kept apart that the drawing holds, drawn or taken: the
   * render's own ticks leave out theirs, and its cells and size are
   * told without them.
   */
  readonly parts?: readonly Part[];
}

/** A part of a render's drawing kept apart, by its name. */
interface Part {
  readonly name: string;
  readonly entry: Entry;
}

/** Context members whose answers are too large or too live to keep. */
const UNKEPT = new Set(["shapeOf", "inkOf", "steady", "fitsView"]);

/** Context members that are plain values, compared as read. */
const VALUES = new Set(["zoom", "between", "arrangement", "space", "node"]);

/** Context methods whose answers are compared, by their argument. */
const CALLS = new Set([
  "view",
  "paramDef",
  "placement",
  "nodeInfo",
  "neighbors",
  "image",
  "imageNames",
  "asset",
  "assetNames",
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
export const memoStats = {
  rendered: 0,
  kept: 0,
  partsDrawn: 0,
  partsKept: 0,
};

/** Turns keeping renders off, or on again: for tests and benches that compare. */
export function keepRenders(keep: boolean): void {
  on = keep;
}

/**
 * Renders under way, innermost last: a render that measures a drawing
 * with components in it renders them inside its own, and what they read
 * is read by it too.
 */
const active: Active[] = [];

/** A render under way, or a part of one. */
interface Active {
  readonly reads: Read[];
  readonly warnings: (readonly [string, string | undefined])[];
  readonly state: { keep: boolean };
  /** Where its parts are kept: the render's shaper and component. */
  readonly scope: Shaper;
  readonly comp: Component;
  /** The node, after the font retries its text was measured under. */
  readonly node: string;
  /** For a render, the parts it kept apart so far. */
  readonly parts?: Part[];
  /** The ticks the parts it drew ran, which are theirs, not its own. */
  partTicks: number;
  /** For a part, its name. */
  readonly part?: string;
}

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
 * Runs a hook of a node's component, `anchors`, `parts`, `bounds` or
 * another the evaluator calls each time it draws the node, telling the
 * cost sink, while one is set, what it cost as a render's is told: the
 * steps its own code ran, and the elements it made that no render it
 * ran holds. A hook that draws the node again to find its points costs
 * a frame what a render does, and is not kept as a render is. Tells
 * nothing of a hook that ran no counted step and made nothing.
 */
export function measureHook<T>(use: string, hook: string, f: () => T): T {
  const to = sink;
  if (to === undefined) {
    return f();
  }
  const nested: RenderCost[] = [];
  const before = loopsSpent();
  const { value, made } = recordMade(() =>
    withCosts((c) => {
      nested.push(c);
      to(c);
    }, f),
  );
  const ticks = Math.max(
    0,
    loopsSpent() - before - nested.reduce((n, c) => n + c.ticks, 0),
  );
  const size = madeAnew(made, heldBy(nested.map((c) => c.drawing)));
  if (ticks > 0 || size > 0) {
    to({
      use,
      own: true,
      hook,
      ticks,
      cells: 0,
      size,
      params: [],
      drawing: made as Rendered,
    });
  }
  return value;
}

/**
 * What a part kept apart will draw as a beat plays, made before it
 * plays (warm.ts). A part that holds drawings it makes as frames ask
 * for them, as a fan worm's crown at each step of its opening or a
 * snake's body at each point of its crawl, grows while it is kept, and
 * each frame that adds to it builds what it adds. Given the range each
 * of the render's props runs over in the beat, by name (the least and
 * the most it takes, or undefined when it is not a number in any of
 * the beat's frames), it says each drawing those frames will ask for,
 * as a step that draws it into the part: the player takes them one at a
 * time before the beat plays, as many as it may.
 */
export type Warm = (
  range: (prop: string) => readonly [number, number] | undefined,
) => readonly (() => void)[];

const WARMS = new WeakMap<object, Warm>();

/**
 * Says what the part kept apart that returned `drawing` will draw as a
 * beat plays (`Warm`), and gives `drawing` back, to return.
 */
export function keepWarm<T extends object>(drawing: T, warm: Warm): T {
  WARMS.set(drawing, warm);
  return drawing;
}

/** What the part that returned `drawing` will draw as a beat plays, if it said. */
export function warmOf(drawing: unknown): Warm | undefined {
  return typeof drawing === "object" && drawing !== null
    ? WARMS.get(drawing)
    : undefined;
}

/** A render outside another: its node, the props it was given and the parts it kept apart. */
export interface Held {
  readonly use: string;
  readonly node: string;
  readonly props: unknown;
  readonly parts: readonly {
    readonly part: string;
    readonly drawing: Rendered;
    /** The props it read, by top-level name, and the params: what draws it again when they move. */
    readonly reads: readonly string[];
    readonly params: readonly string[];
  }[];
}

/** Told each render outside another, while set; see `withParts`. */
let partSink: ((held: Held) => void) | undefined;

/**
 * Runs `f`, telling `to` each render it runs or takes outside another,
 * with its node, its props and the parts kept apart (`keptPart`) its
 * drawing holds, drawn or taken: what a beat made ready before it plays
 * holds, and how far each node's props go (warm.ts). It costs nothing
 * more than the telling, where `withCosts` measures every drawing.
 */
export function withParts<T>(to: (held: Held) => void, f: () => T): T {
  const outer = partSink;
  partSink = to;
  try {
    return f();
  } finally {
    partSink = outer;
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
        told(use, own, e, props, node);
        return e.rendered;
      }
    }
  }
  const reads: Read[] = [];
  const warnings: (readonly [string, string | undefined])[] = [];
  const state = { keep: true };
  const before = loopsSpent();
  const parts: Part[] = [];
  const frame: Active = {
    reads,
    warnings,
    state,
    scope,
    comp,
    node: `${scope.retried}\u0000${node}`,
    parts,
    partTicks: 0,
  };
  active.push(frame);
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
    ticks: Math.max(0, loopsSpent() - before - frame.partTicks),
    cells: Math.max(
      0,
      cellsIn(rendered) - parts.reduce((n, q) => n + q.entry.cells, 0),
    ),
    ...(parts.length === 0 ? {} : { parts }),
  };
  memoStats.rendered += 1;
  told(use, own, entry, props, node);
  if (key !== undefined && state.keep) {
    keep((store ??= storeOf(scope, comp)), key, entry);
  }
  return rendered;
}

/** Where a component's results are kept, made when first needed. */
function storeOf(scope: Shaper, comp: Component): Kept {
  let scoped = kept.get(scope);
  if (scoped === undefined) {
    scoped = new WeakMap();
    kept.set(scope, scoped);
  }
  let store = scoped.get(comp);
  if (store === undefined) {
    store = { entries: new Map(), cells: 0 };
    scoped.set(comp, store);
  }
  return store;
}

/**
 * Draws a part of a render's drawing apart from the rest, and keeps it
 * while what it reads holds. `draw` is given `props` and `ctx`, and
 * must read nothing else that changes: the part is drawn again only
 * when a prop it touches (by top-level name) or something it asks its
 * context changes. A Map keeps its world, the land, coast, sea, lakes,
 * rivers and grid, while a territory on it turns (#217).
 *
 * What it returns goes in the render's drawing as it always did, so no
 * key changes. The render reads what the part read, kept or not: a
 * kept part is taken by asking `ctx` again, as a kept render is, and
 * its warnings are given again. Its cost is told apart from the
 * render's, with the props it read, so the check counts it only when
 * they change every frame. Called outside a render, or inside another
 * part, it only draws.
 */
export function keptPart<P extends object, R extends Rendered>(
  name: string,
  props: P,
  ctx: RenderContext,
  draw: (props: P, ctx: RenderContext) => R,
): R {
  const outer = active.at(-1);
  if (outer?.parts === undefined) {
    return draw(props, ctx);
  }
  const key = `\u0001${outer.node}\u0000${name}`;
  const store = on ? storeOf(outer.scope, outer.comp) : undefined;
  const entries = store?.entries.get(key);
  const given = props as Record<string, unknown>;
  if (entries !== undefined) {
    for (let k = 0; k < entries.length; k++) {
      const e = entries[k]!;
      const holds = e.reads.every((r) =>
        r.kind === "input"
          ? equal(r.value, comparable(given[r.name]))
          : r.kind === "inputKeys"
            ? r.value === namesOf(given)
            : same(r, ctx),
      );
      if (holds) {
        if (k > 0) {
          entries.splice(k, 1);
          entries.unshift(e);
        }
        for (const [message, prop] of e.warnings) {
          ctx.warn(message, prop);
        }
        memoStats.partsKept += 1;
        outer.parts.push({ name, entry: e });
        return e.rendered as R;
      }
    }
  }
  const reads: Read[] = [];
  const warnings: (readonly [string, string | undefined])[] = [];
  const state = { keep: true };
  const before = loopsSpent();
  active.push({
    reads,
    warnings,
    state,
    scope: outer.scope,
    comp: outer.comp,
    node: outer.node,
    partTicks: 0,
    part: name,
  });
  let rendered: R;
  try {
    rendered = draw(
      inputs(props, reads),
      recording(ctx, reads, warnings, state),
    );
  } finally {
    active.pop();
  }
  const ticks = Math.max(0, loopsSpent() - before);
  outer.partTicks += ticks;
  const entry: Entry = {
    reads,
    rendered,
    warnings,
    ticks,
    cells: cellsIn(rendered),
  };
  memoStats.partsDrawn += 1;
  outer.parts.push({ name, entry });
  if (store !== undefined && state.keep) {
    keep(store, key, entry);
  }
  return rendered;
}

/**
 * `props` as a part sees them: each top-level prop it reads is written
 * to `reads`, once, by name or by `in`. Asking which are given, as a
 * spread, a loop over them or `Object.hasOwn` does, reads the names of
 * all of them together, so a show that gives one an earlier show lacked
 * draws the part anew rather than taking the drawing made without it.
 * That read names no prop, so a view a part puts over its props, which
 * answers some itself, still keeps them from being read.
 */
function inputs<P extends object>(props: P, reads: Read[]): P {
  const seen = new Set<string>();
  const read = (name: string, value: unknown) => {
    if (!seen.has(name)) {
      seen.add(name);
      reads.push({ kind: "input", name, value: comparable(value) });
    }
  };
  let listed = false;
  const list = (target: object) => {
    if (!listed) {
      listed = true;
      reads.push({ kind: "inputKeys", value: namesOf(target) });
    }
  };
  return new Proxy(props, {
    get(target, name) {
      const value = (target as Record<string | symbol, unknown>)[name];
      if (typeof name === "string") {
        read(name, value);
      }
      return value;
    },
    has(target, name) {
      if (typeof name === "string") {
        read(name, (target as Record<string, unknown>)[name]);
      }
      return name in target;
    },
    getOwnPropertyDescriptor(target, name) {
      list(target);
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
    ownKeys(target) {
      list(target);
      return Reflect.ownKeys(target);
    },
  });
}

/** The names of the props given, in order, as one string to compare. */
function namesOf(props: object): string {
  return Reflect.ownKeys(props)
    .filter((k) => typeof k === "string")
    .join("\u0000");
}

/**
 * Says what a render read and cost: to the render it ran inside, which
 * read it too, or else to the sink.
 */
function told(
  use: string,
  own: boolean,
  e: Entry,
  props: unknown,
  node: string,
): void {
  if (active.length > 0) {
    // To a part under way, and to the render it is part of, which did
    // not read this through the context it gave the part.
    for (let i = active.length - 1; i >= 0; i--) {
      const outer = active[i]!;
      outer.reads.push(...e.reads);
      outer.warnings.push(...e.warnings);
      if (outer.part === undefined) {
        break;
      }
    }
    return;
  }
  partSink?.({
    use,
    node,
    props,
    parts: (e.parts ?? []).map((q) => ({
      part: q.name,
      drawing: q.entry.rendered,
      reads: inputsRead(q.entry.reads),
      params: paramsOf(q.entry.reads),
    })),
  });
  if (sink !== undefined) {
    const parts = e.parts ?? [];
    // A part is measured each time, as one may grow while it is kept
    // (`keepWarm`): the check counts what it gained in the frame.
    for (const q of parts) {
      q.entry.size = madeAnew(q.entry.rendered);
    }
    e.size ??= madeAnew(e.rendered, heldBy(parts.map((q) => q.entry.rendered)));
    sink({
      use,
      own,
      ticks: e.ticks,
      cells: e.cells,
      size: e.size,
      params: paramsOf(e.reads),
      drawing: e.rendered,
    });
    for (const q of parts) {
      const props = inputsRead(q.entry.reads);
      sink({
        use,
        own,
        part: q.name,
        props,
        ticks: q.entry.ticks,
        cells: q.entry.cells,
        size: q.entry.size!,
        params: paramsOf(q.entry.reads),
        drawing: q.entry.rendered,
      });
    }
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

/** The props a part read, by top-level name. */
function inputsRead(reads: readonly Read[]): string[] {
  return reads.flatMap((r) => (r.kind === "input" ? [r.name] : []));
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
    case "input":
    case "inputKeys":
      // A part's props, which `keptPart` compares itself.
      return true;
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
