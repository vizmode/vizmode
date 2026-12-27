/**
 * A standard component that stands in the library by its name before
 * its module is loaded: as the engine's isolate keeps the body plans
 * (packages/mcp/scripts/lazy-plans.ts), one module each, imported when a
 * story first names one, so the isolate starts in the same time however
 * many plans there are; and as every player keeps the drawings
 * (packages/viewer/scripts/drawings.ts), whose code it loads for the
 * stories that draw them.
 *
 * It answers what the build read of the real component without its
 * code: its keys, and the values that are data (`aliasOf`, `arranges`,
 * `describe`), and, once loaded, its description as a manifest writes
 * it (`DESCRIBED`, `loadDescriptions`). That is what reads every component of a library, as an
 * unknown name's suggestions do, needs. Anything else, its props or its
 * render, is the real component's once it has loaded. Asked before,
 * it starts loading and throws a PendingError, which a picture waits
 * on, and notes its name (`takeMissed`), so the job that asked can be
 * run again once it has come.
 *
 * One whose code fails to load stays failed, as state: a node of it is
 * left out of the picture and says why (DRAWING_LOAD_FAILED), until a
 * real need asks again, as for a font (onRetryFailed), and never on a
 * clock.
 *
 * Node imports the components themselves, and never meets this.
 */

import type { Component } from "./component.ts";
import { DESCRIBED, z } from "./component.ts";
import { DRAWING_LOAD_FAILED, PendingError, onRetryFailed } from "./pending.ts";
import { RenderError } from "./render-error.ts";

const BRAND = Symbol.for("vizmode.component");

/** Each stand-in's loading, by name. */
const loads = new Map<string, () => Promise<void>>();

/** What makes each stand-in that failed to load ask again, by name. */
const failures = new Map<string, () => void>();

// Asked for again at the next real need, as an asset that failed is
// (catalog-load.ts).
onRetryFailed(() => {
  const forget = [...failures.values()];
  failures.clear();
  for (const f of forget) {
    f();
  }
  return forget.length > 0;
});

/** Stand-ins whose code has loaded, in the order it did. */
const loaded = new Set<string>();

/** The stand-ins whose code has loaded. */
export function loadedNames(): string[] {
  return [...loaded];
}

/** Stand-ins asked for what only their code has, since last taken. */
const missed = new Set<string>();

/**
 * Every stand-in's description as a manifest writes it, by name, made
 * at build from the components themselves (scripts/lazy-plans.ts): one
 * chunk of data, loaded when a manifest is first asked for, so that a
 * manifest loads no plan. Undefined until then.
 */
let descriptions: Readonly<Record<string, unknown>> | undefined;
let describe: (() => Promise<Readonly<Record<string, unknown>>>) | undefined;

/** Where the stand-ins' descriptions are loaded from. */
export function describedBy(
  load: () => Promise<Readonly<Record<string, unknown>>>,
): void {
  describe = load;
}

/** Loads the stand-ins' descriptions, once. */
export async function loadDescriptions(): Promise<void> {
  if (descriptions === undefined && describe !== undefined) {
    descriptions = await describe();
  }
}

/**
 * A component known by `name`, its `keys` and the data among them
 * (`statics`), whose code `load` imports.
 */
export function lazyComponent(
  name: string,
  keys: readonly string[],
  statics: Readonly<Record<string, unknown>>,
  load: () => Promise<Component>,
): Component {
  let real: Component | undefined;
  let failed: string | undefined;
  /** Whether a picture waits on the load under way. */
  let wanted = false;
  let loading: Promise<void> | undefined;
  const start = (): Promise<void> => {
    failures.delete(name);
    failed = undefined;
    loading ??= load().then(
      (c) => {
        real = c;
        loaded.add(name);
      },
      (err: unknown) => {
        loading = undefined;
        // Loaded ahead (loadComponents), it is tried again when it is
        // drawn; drawn, only once a real need forgets that it failed.
        if (wanted) {
          wanted = false;
          failed = err instanceof Error ? err.message : String(err);
          failures.set(name, () => {
            failed = undefined;
          });
        }
        throw err;
      },
    );
    return loading;
  };
  loads.set(name, start);
  const known = new Set<string | symbol>([...keys, BRAND]);
  const get = (key: string | symbol): unknown => {
    if (key === DESCRIBED) {
      return descriptions?.[name];
    }
    if (real !== undefined) {
      return Reflect.get(real, key);
    }
    if (key === BRAND) {
      return true;
    }
    if (typeof key === "string" && Object.hasOwn(statics, key)) {
      return statics[key];
    }
    if (!known.has(key)) {
      return undefined;
    }
    if (failed !== undefined) {
      return left(name, failed, key);
    }
    missed.add(name);
    wanted = true;
    const ready = start();
    // Whoever waits hears that it failed; where no one does, as when the
    // picture that asked is no longer wanted, that is no fault.
    ready.catch(() => undefined);
    throw new PendingError(ready, `the ${name} drawing`);
  };
  return new Proxy(
    { [BRAND]: true },
    {
      get: (_t, key) => get(key),
      has: (_t, key) => known.has(key),
      ownKeys: () => [...known],
      // An accessor, so that listing its keys asks for no code.
      getOwnPropertyDescriptor: (_t, key) =>
        known.has(key)
          ? { get: () => get(key), enumerable: true, configurable: true }
          : undefined,
    },
  ) as unknown as Component;
}

/**
 * What a stand-in whose code failed to load answers: any props will do,
 * and drawn, it says why it is left out. It has nothing else.
 */
function left(name: string, why: string, key: string | symbol): unknown {
  return key === "props"
    ? z.any()
    : key === "render"
      ? () => {
          throw new RenderError(
            `the code of ${name} ${DRAWING_LOAD_FAILED} (${why})`,
          );
        }
      : undefined;
}

/**
 * How a player gets a drawing's component: by its name, the module it
 * is in and that module's export, which holds it or, by its name, a map
 * of it (aliases.ts).
 */
export type DrawingLoader = (
  name: string,
  module: string,
  key: string,
) => Promise<Component>;

let drawingLoader: DrawingLoader | undefined;

/** Says how this player gets its drawings' code, as it starts. */
export function setDrawingLoader(load: DrawingLoader): void {
  drawingLoader = load;
}

/**
 * A drawing's component, by the way this player gets them: what the
 * stand-ins of a player's standard library load by
 * (packages/viewer/scripts/drawings.ts).
 */
export async function loadDrawing(
  name: string,
  module: string,
  key: string,
): Promise<Component> {
  if (drawingLoader === undefined) {
    throw new Error("this player has not said how it gets its drawings");
  }
  return drawingLoader(name, module, key);
}

/** The components that stand in by name until loaded. */
export function lazyNames(): string[] {
  return [...loads.keys()];
}

/** Loads the named stand-ins' code; names of no stand-in are passed over. */
export async function loadComponents(names: Iterable<string>): Promise<void> {
  await Promise.all(
    [...new Set(names)].flatMap((n) => {
      const load = loads.get(n);
      return load === undefined ? [] : [load()];
    }),
  );
}

/**
 * The stand-ins a text names, as a job's JSON or a library's code
 * does, by the whole word.
 */
export function lazyNamed(text: string): string[] {
  if (loads.size === 0) {
    return [];
  }
  const found = new Set<string>();
  const words = new RegExp(`\\b(?:${[...loads.keys()].join("|")})\\b`, "g");
  for (const m of text.matchAll(words)) {
    found.add(m[0]);
  }
  return [...found];
}

/** The stand-ins asked for what only their code has since the last call. */
export function takeMissed(): string[] {
  const out = [...missed];
  missed.clear();
  return out;
}
