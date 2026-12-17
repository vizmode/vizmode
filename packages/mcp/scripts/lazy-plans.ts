/**
 * The engine isolate's body plans, each loaded when a story first names
 * it, so the isolate starts in the same time however many plans and
 * species there are (notebooks/ci.md, "2026-12-16: the engine's cold
 * start").
 *
 * The isolate is built with esbuild's code splitting, and the Worker
 * Loader takes its chunks as modules of their own, which it compiles
 * and runs only when first imported. This plugin rewrites the scene's
 * std.ts for the isolate alone: each body plan (species.ts's
 * BUILD_PROPS, every plan a species can be drawn by) and each retired
 * name (aliases.ts, two of which draw plans) stands in the standard
 * library by its name (scene's lazy.ts), its module imported on first
 * use. What the stand-in answers without its code, its keys and the
 * values among them that are data, is read here from the components
 * themselves, so it cannot drift from them; and so is each one's
 * description as a manifest writes it, kept in a chunk of its own
 * (DESCRIPTIONS) that a manifest loads in place of every plan. Node and
 * the browser import std.ts as it is written.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "esbuild";
import { describeComponent } from "@vizmode/core";
import type { Component } from "@vizmode/scene";

const scene = fileURLToPath(new URL("../../scene/src/", import.meta.url));

/** The std.ts of the engine's isolate is this file, rewritten. */
export const STD = path.join(scene, "std.ts");

/** Whether a value is data, as a stand-in may answer it without its code. */
function isData(v: unknown): boolean {
  if (v === undefined || v === null) {
    return true;
  }
  if (["string", "number", "boolean"].includes(typeof v)) {
    return true;
  }
  if (Array.isArray(v)) {
    return v.every(isData);
  }
  return (
    typeof v === "object" &&
    Object.getPrototypeOf(v) === Object.prototype &&
    Object.values(v).every(isData)
  );
}

/** A stand-in's expression: `lazyComponent(name, keys, statics, load)`. */
export function standIn(name: string, comp: Component, load: string): string {
  const keys = Object.keys(comp);
  const statics = keys
    .filter((k) => isData((comp as unknown as Record<string, unknown>)[k]))
    .map((k) => {
      const v = (comp as unknown as Record<string, unknown>)[k];
      return `${JSON.stringify(k)}: ${v === undefined ? "undefined" : JSON.stringify(v)}`;
    });
  return `lazyComponent(${JSON.stringify(name)}, ${JSON.stringify(keys)}, { ${statics.join(", ")} }, () => ${load})`;
}

/** The module the stand-ins' descriptions are imported from. */
export const DESCRIPTIONS = "vizmode:plan-descriptions";

/** The names std.ts gives a stand-in: every body plan, then every retired name. */
export interface LazyNames {
  readonly plans: readonly string[];
  readonly aliases: readonly string[];
}

/**
 * What the rewrite reads: std.ts's code, the body plans, and the
 * components that give each stand-in its keys and data. The tests give
 * their own, with plans added, to see what one costs the isolate.
 */
export interface StdSource {
  readonly code: string;
  readonly plans: readonly string[];
  readonly components: ReadonlyMap<string, Component>;
  readonly aliases: ReadonlyMap<string, Component>;
}

/** std.ts and the plans and components it holds, as written. */
export async function stdSource(): Promise<StdSource> {
  const { BUILD_PROPS } = (await import(path.join(scene, "species.ts"))) as {
    BUILD_PROPS: Readonly<Record<string, unknown>>;
  };
  const { STANDARD_COMPONENTS } = (await import(STD)) as {
    STANDARD_COMPONENTS: ReadonlyMap<string, Component>;
  };
  const { ALIASES } = (await import(path.join(scene, "aliases.ts"))) as {
    ALIASES: ReadonlyMap<string, Component>;
  };
  return {
    code: await fs.readFile(STD, "utf8"),
    plans: Object.keys(BUILD_PROPS),
    components: STANDARD_COMPONENTS,
    aliases: ALIASES,
  };
}

/**
 * Every stand-in's description, as a manifest writes it of the real
 * component (core's describeComponent), by name.
 */
export function descriptionsOf(
  source: StdSource,
): Record<string, ReturnType<typeof describeComponent>> {
  const out: Record<string, ReturnType<typeof describeComponent>> = {};
  for (const plan of source.plans) {
    const comp = source.components.get(plan);
    if (comp !== undefined) {
      out[plan] = describeComponent(plan, comp);
    }
  }
  for (const [name, comp] of source.aliases) {
    out[name] = describeComponent(name, comp);
  }
  return out;
}

/** std.ts as the engine's isolate takes it, and the names it defers. */
export function lazyStd(source: StdSource): { code: string; names: LazyNames } {
  const { plans, components } = source;
  let code = source.code;
  for (const plan of plans) {
    const line = new RegExp(
      `^import \\{ ${plan} \\} from "(\\./[\\w-]+\\.ts)";$`,
      "m",
    ).exec(code);
    const comp = components.get(plan);
    if (line === null || comp === undefined) {
      throw new Error(
        `the body plan ${plan} (species.ts's BUILD_PROPS) must be a standard component that std.ts imports alone, as \`import { ${plan} } from "./${plan.toLowerCase()}.ts";\`, so the engine's isolate can load it on first use (scripts/lazy-plans.ts)`,
      );
    }
    code = code.replace(
      line[0],
      `const ${plan} = ${standIn(plan, comp, `import(${JSON.stringify(line[1])}).then((m) => m.${plan})`)};`,
    );
  }
  const aliasLine = `import { ALIASES } from "./aliases.ts";`;
  if (!code.includes(aliasLine)) {
    throw new Error(
      `std.ts must take the retired names as \`${aliasLine}\` (scripts/lazy-plans.ts)`,
    );
  }
  const aliases = [...source.aliases.keys()];
  code = code.replace(
    aliasLine,
    `const ALIASES = new Map([${aliases
      .map(
        (n) =>
          `[${JSON.stringify(n)}, ${standIn(n, source.aliases.get(n)!, `import("./aliases.ts").then((m) => m.ALIASES.get(${JSON.stringify(n)}))`)}]`,
      )
      .join(", ")}]);`,
  );
  return {
    code: `import { describedBy, lazyComponent } from "./lazy.ts";\ndescribedBy(() => import(${JSON.stringify(DESCRIPTIONS)}).then((m) => m.default));\n${code}`,
    names: { plans, aliases },
  };
}

/** The plugin that gives the engine's isolate its rewritten std.ts. */
export async function lazyPlans(source?: StdSource): Promise<Plugin> {
  const from = source ?? (await stdSource());
  const { code } = lazyStd(from);
  const descriptions = JSON.stringify(descriptionsOf(from));
  return {
    name: "lazy-plans",
    setup(b) {
      b.onResolve({ filter: /^vizmode:plan-descriptions$/ }, (args) => ({
        path: args.path,
        namespace: "plan-descriptions",
      }));
      b.onLoad({ filter: /.*/, namespace: "plan-descriptions" }, () => ({
        contents: `export default ${descriptions};\n`,
        loader: "js",
      }));
      b.onLoad({ filter: /[\\/]scene[\\/]src[\\/]std\.ts$/ }, () => ({
        contents: code,
        loader: "ts",
        resolveDir: scene,
      }));
    },
  };
}
