/**
 * Component manifests: what a fold reads of a library, as plain data,
 * so that a session can be folded where its components cannot run.
 *
 * A fold reads little of a component: whether it is a layout and of
 * what (`arranges`, `structure`), and a few hooks that a layout or a
 * labeled figure defines, such as `arrivals` or `addTo`. The static part
 * is data, written down once per library version by the engine that
 * loaded it. The hooks are functions of the props a beat writes, so
 * their answers are data too, once asked: a manifest library answers a
 * hook from the answers already known, and notes a call it has no
 * answer for, so that the session can have the engine answer it and
 * fold again. Folds are pure, so a second fold with the answers makes
 * the same calls up to the first it lacked, and the loop ends.
 *
 * In this process the session folds with the components themselves and
 * none of this is used.
 */

import { z } from "zod";
import type {
  Component,
  ComponentSpec,
  IndexedFamily,
  Library,
} from "@vizmode/scene/fold";
import { BeatError, DESCRIBED, component } from "@vizmode/scene/fold";
import { KEY_PROPS_LINE, keyProps } from "./key-props.ts";
import { SIGNATURE, signature } from "./signature.ts";

/** The hooks a fold calls, each with the props as the beat writes them. */
export const HOOKS = [
  "arrivals",
  "itemParts",
  "itemGroups",
  "itemKeys",
  "addTo",
] as const;

export type HookName = (typeof HOOKS)[number];

/** What a fold, a primer and scene_library read of one component. */
export interface ComponentManifest {
  /** As `signature` writes it, for the primer and scene_library. */
  readonly signature: string;
  /** As `keyProps` writes it, for the manual's line, if it has one. */
  readonly keyProps?: string;
  readonly describe?: string;
  readonly arranges?: string;
  readonly holds?: string;
  readonly structure?: readonly string[];
  readonly indexed?: Readonly<Record<string, string | IndexedFamily>>;
  readonly nodeProps?: readonly string[];
  readonly neighbors?: boolean;
  readonly backdrop?: boolean;
  /**
   * The component a retired name stands for, kept so old stories draw;
   * carried so the primer and listings leave it out, as they do locally.
   */
  readonly aliasOf?: string;
  /** Which of the hooks it defines. */
  readonly hooks: readonly HookName[];
}

/**
 * A library version's components, standard ones first, as the library
 * lists them: names are offered to authors in this order.
 */
export type LibraryManifest = Readonly<Record<string, ComponentManifest>>;

/** One call a fold made of a component's hook. */
export interface HookCall {
  /** The library version the component is of. */
  readonly version: number;
  /**
   * Names the version's code, since a version number planned for a
   * beat that is then rejected is given again to the next one.
   */
  readonly code: string;
  readonly component: string;
  readonly hook: HookName;
  readonly args: readonly unknown[];
}

/** A hook's answer: what it returned, or what it threw. */
export type HookAnswer =
  | { readonly value: unknown }
  | { readonly thrown: { readonly name: string; readonly message: string } };

/** Where a manifest library finds answers, and leaves calls it lacks. */
export interface HookAnswers {
  get(call: HookCall): HookAnswer | undefined;
  miss(call: HookCall): void;
}

/** A key that names a call, for a table of answers. */
export function hookKey(call: HookCall): string {
  return `${call.code} ${call.component}.${call.hook} ${JSON.stringify(call.args)}`;
}

/**
 * What a hook returns while its answer is unknown. The fold that reads
 * it is thrown away once the answer is in, so it only has to keep the
 * fold going: no arrivals or parts, and for `addTo` a refusal, which a
 * fold reports and goes on from.
 */
const PENDING: Readonly<Record<HookName, unknown>> = {
  arrivals: undefined,
  itemParts: undefined,
  itemGroups: undefined,
  itemKeys: undefined,
  addTo: "(being checked)",
};

/** Writes down what a fold reads of one component. */
export function describeComponent(
  name: string,
  c: Component,
): ComponentManifest {
  const key = keyProps(name, c);
  return {
    signature: signature(name, c),
    ...(key === undefined ? {} : { keyProps: key }),
    ...(c.describe === undefined ? {} : { describe: c.describe }),
    ...(c.arranges === undefined ? {} : { arranges: c.arranges }),
    ...(c.holds === undefined ? {} : { holds: c.holds }),
    ...(c.structure === undefined ? {} : { structure: [...c.structure] }),
    ...(c.indexed === undefined ? {} : { indexed: { ...c.indexed } }),
    ...(c.nodeProps === undefined ? {} : { nodeProps: [...c.nodeProps] }),
    ...(c.neighbors === undefined ? {} : { neighbors: c.neighbors }),
    ...(c.backdrop === undefined ? {} : { backdrop: c.backdrop }),
    ...(c.aliasOf === undefined ? {} : { aliasOf: c.aliasOf }),
    hooks: HOOKS.filter((h) => typeof c[h] === "function"),
  };
}

/**
 * Writes down what a fold reads of every component of a library: a
 * component standing in before its code is loaded, as the engine's
 * body plans do, by the description made of it at build, so a manifest
 * loads none of them.
 */
export function describeLibrary(library: Library): LibraryManifest {
  const out: Record<string, ComponentManifest> = {};
  for (const [name, c] of library) {
    const described = (c as { [DESCRIBED]?: ComponentManifest })[DESCRIBED];
    out[name] = described ?? describeComponent(name, c);
  }
  return out;
}

/** Answers hook calls with the components themselves. */
export function answerHooks(
  calls: readonly HookCall[],
  library: (version: number) => Library,
): HookAnswer[] {
  return calls.map((call): HookAnswer => {
    const c = library(call.version).get(call.component);
    const hook = c?.[call.hook] as
      | ((...args: readonly unknown[]) => unknown)
      | undefined;
    if (hook === undefined) {
      return {
        thrown: {
          name: "Error",
          message: `${call.component} has no ${call.hook}`,
        },
      };
    }
    try {
      return { value: hook.apply(c, [...call.args]) };
    } catch (err) {
      const e = err as { name?: unknown; message?: unknown };
      return {
        thrown: {
          name: typeof e.name === "string" ? e.name : "Error",
          message: typeof e.message === "string" ? e.message : String(err),
        },
      };
    }
  });
}

/**
 * A library a fold reads as it would the components the manifest
 * describes. Its components cannot be drawn: a fold never draws.
 */
export function manifestLibrary(
  manifest: LibraryManifest,
  version: number,
  code: string,
  answers: HookAnswers,
): Library {
  const out = new Map<string, Component>();
  for (const [name, m] of Object.entries(manifest)) {
    const spec: ComponentSpec<unknown> & {
      [SIGNATURE]: string;
      [KEY_PROPS_LINE]?: string;
    } = {
      [SIGNATURE]: m.signature,
      ...(m.keyProps === undefined ? {} : { [KEY_PROPS_LINE]: m.keyProps }),
      props: z.unknown(),
      render: () => {
        throw new Error(
          `${name} is described here, not loaded, so it cannot be drawn here`,
        );
      },
      ...(m.describe === undefined ? {} : { describe: m.describe }),
      ...(m.arranges === undefined ? {} : { arranges: m.arranges }),
      ...(m.holds === undefined ? {} : { holds: m.holds }),
      ...(m.structure === undefined ? {} : { structure: m.structure }),
      ...(m.indexed === undefined ? {} : { indexed: m.indexed }),
      ...(m.nodeProps === undefined ? {} : { nodeProps: m.nodeProps }),
      ...(m.neighbors === undefined ? {} : { neighbors: m.neighbors }),
      ...(m.backdrop === undefined ? {} : { backdrop: m.backdrop }),
      ...(m.aliasOf === undefined ? {} : { aliasOf: m.aliasOf }),
    };
    const hooks = spec as unknown as Record<
      HookName,
      (...args: unknown[]) => unknown
    >;
    for (const hook of m.hooks) {
      hooks[hook] = (...args: unknown[]) => {
        // As they are now: a fold may change a list it asked about once
        // it has the answer, and the call it missed must name the list
        // it asked about, or the answer is filed under another question
        // and the fold asks again on every round.
        const call: HookCall = {
          version,
          code,
          component: name,
          hook,
          args: structuredClone(args),
        };
        const known = answers.get(call);
        if (known === undefined) {
          answers.miss(call);
          return PENDING[hook];
        }
        if ("thrown" in known) {
          // Thrown again as it was, since a fold reports a BeatError by
          // its message and anything else by its name and message.
          throw known.thrown.name === "BeatError"
            ? new BeatError(known.thrown.message)
            : Object.assign(new Error(known.thrown.message), {
                name: known.thrown.name,
              });
        }
        return known.value;
      };
    }
    out.set(name, component(spec));
  }
  return out;
}
