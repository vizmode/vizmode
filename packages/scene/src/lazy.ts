/**
 * A standard component that stands in the library by its name before
 * its module is loaded, as the engine's isolate keeps the body plans
 * (packages/mcp/scripts/build.ts): one module each, imported when a
 * story first names one, so the isolate starts in the same time however
 * many plans there are.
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
 * Node and the browser import the components themselves, and never
 * meet this.
 */

import type { Component } from "./component.ts";
import { DESCRIBED } from "./component.ts";
import { PendingError } from "./pending.ts";

const BRAND = Symbol.for("vizmode.component");

/** Each stand-in's loading, by name. */
const loads = new Map<string, () => Promise<void>>();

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
  let loading: Promise<void> | undefined;
  const start = (): Promise<void> => {
    loading ??= load().then(
      (c) => {
        real = c;
        loaded.add(name);
      },
      (err: unknown) => {
        // Asked again at the next need, as a font that failed is.
        loading = undefined;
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
    missed.add(name);
    throw new PendingError(start(), `the ${name} component`);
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
