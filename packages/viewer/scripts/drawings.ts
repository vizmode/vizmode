/**
 * Divides the standard library between what every player carries and the
 * drawings it loads for the stories that draw them (notebooks/viewer.md,
 * "Only the drawings a story uses (#244)").
 *
 * Read from the scene's modules as they are, so a new drawing is
 * divided like the rest with nothing said about it:
 *
 * - a player carries every module that something besides a drawing
 *   needs; each component a beat is folded with (FOLD_HOOKS), since a
 *   story is folded without waiting; and each component that adds
 *   little beyond those (SMALL);
 * - every other component is a drawing. It stands in the player's
 *   standard library by its name (scene's lazy.ts), and its modules are
 *   chunks: those that more than a fifth of the drawings use are one
 *   chunk, and the rest are grouped by the drawings that use them, a
 *   small shared group joining the next larger.
 *
 * A chunk is a script that takes the player's modules, and those of the
 * chunks run before it, from a global (SCENE_MODULES), and leaves its
 * own in the global of its family.
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { AssetSource, Component, DrawingTable } from "@vizmode/scene";
import { sourceFamily } from "@vizmode/scene";
import type { Plugin } from "vite";
import { build, minifySync, parseAst, transformWithOxc } from "vite";
import { standIn } from "../../scene/scripts/stand-in.ts";
import { SCENE_MODULES, chunkGlobal } from "../src/chunks/parts.ts";

const scene = fileURLToPath(new URL("../../scene/src/", import.meta.url));

/** What a component answers while a beat is folded, before it is drawn. */
const FOLD_HOOKS = [
  "arrivals",
  "itemGroups",
  "itemParts",
  "itemKeys",
  "addTo",
  "control",
] as const;

/** A component that adds fewer bytes than this, minified, isn't a drawing. */
const SMALL = 16_000;

/** Modules used by more than this share of the drawings are one chunk. */
const COMMON = 1 / 5;

/** A group of shared modules under this many bytes joins a larger one. */
const SMALL_GROUP = 8_000;

/** The sources' credits are divided so a chunk holds about this many bytes. */
const CREDITS = 16_000;

/** The names a module takes from another, or "*" for all of them. */
type Names = Set<string> | "*";

/** A module of the scene, by what the division reads of it. */
interface Module {
  readonly file: string;
  /** The scene's modules it takes from, by file. */
  readonly takes: ReadonlyMap<string, Names>;
  /** Whether it imports a package, or a module as it runs. */
  readonly outside: boolean;
  /** Its bytes, minified. */
  readonly bytes: number;
  /** The words it writes as whole strings, as a component's name is. */
  readonly strings: ReadonlySet<string>;
}

/** A standard component std.ts imports, and where from. */
interface Imported {
  readonly name: string;
  readonly component: Component;
  readonly file: string;
  /** The export that holds it. */
  readonly key: string;
  /** Whether that export is a map, with it by its name. */
  readonly mapped: boolean;
}

/** A chunk of drawings' code. */
export interface DrawingChunk {
  readonly family: string;
  /** Its modules, by file. */
  readonly files: readonly string[];
}

/** The standard library, divided. */
export interface DrawingPlan {
  /** The components loaded on demand, each with its chunks in running order. */
  readonly drawings: Readonly<Record<string, readonly string[]>>;
  readonly chunks: readonly DrawingChunk[];
  /** What each module of a chunk is taken for from outside it, by file. */
  readonly exports: ReadonlyMap<string, readonly string[]>;
  /** The player's modules the chunks take from, with the names taken. */
  readonly kit: ReadonlyMap<string, Names>;
  /** What stands for each drawing until its code has loaded, as code. */
  readonly standIns: Readonly<Record<string, string>>;
  /** std.ts as a player takes it, its drawings standing in by name. */
  readonly std: string;
}

/** What a player's build reads of the plan (dist-chunks/player.json). */
export interface PlayerModules {
  /** The digest of the std.ts the plan was made from. */
  readonly from: string;
  readonly std: string;
  /** The module that gathers the player's modules for the chunks. */
  readonly kit: string;
}

const digestOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

/** An import or export of a module, as parsed. */
interface Statement {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly source?: { readonly value: string } | null;
  readonly specifiers?: readonly {
    readonly type: string;
    readonly imported?: { readonly name: string };
    readonly local: { readonly name: string };
  }[];
}

/** A module's code without its types, and its statements. */
async function parsed(
  file: string,
): Promise<{ code: string; body: readonly Statement[] }> {
  const id = path.join(scene, file);
  const { code } = await transformWithOxc(await fs.readFile(id, "utf8"), id, {
    sourcemap: false,
  });
  return {
    code,
    body: parseAst(code).body as unknown as readonly Statement[],
  };
}

/** Every module of the scene that `entries` reach, read. */
async function modulesFrom(
  entries: readonly string[],
): Promise<Map<string, Module>> {
  const out = new Map<string, Module>();
  const todo = [...entries];
  while (todo.length > 0) {
    const file = todo.pop()!;
    if (out.has(file)) {
      continue;
    }
    const { code, body } = await parsed(file);
    const takes = new Map<string, Names>();
    let outside = /\bimport\(/.test(code);
    for (const s of body) {
      const from = s.source?.value;
      if (from === undefined) {
        continue;
      }
      if (!from.startsWith("./")) {
        outside = true;
        continue;
      }
      const dep = from.slice(2);
      const names = takes.get(dep) ?? new Set<string>();
      takes.set(dep, names);
      for (const x of s.specifiers ?? []) {
        if (x.type === "ImportNamespaceSpecifier") {
          takes.set(dep, "*");
        } else if (names !== "*") {
          names.add(x.imported?.name ?? x.local.name);
        }
      }
      if (s.type === "ExportAllDeclaration") {
        takes.set(dep, "*");
      }
    }
    const small = minifySync(file.replace(/\.ts$/, ".js"), code).code;
    out.set(file, {
      file,
      takes,
      outside,
      bytes: small.length,
      strings: new Set(
        [...small.matchAll(/["'`](\w+)(?=["'`])/g)].map((m) => m[1]!),
      ),
    });
    todo.push(...takes.keys());
  }
  return out;
}

/** What a set of modules reaches, itself included, short of `stop`. */
function reach(
  modules: ReadonlyMap<string, Module>,
  from: Iterable<string>,
  stop: ReadonlySet<string> = new Set(),
): Set<string> {
  const seen = new Set<string>();
  const todo = [...from];
  while (todo.length > 0) {
    const file = todo.pop()!;
    if (seen.has(file) || stop.has(file)) {
      continue;
    }
    seen.add(file);
    todo.push(...modules.get(file)!.takes.keys());
  }
  return seen;
}

/**
 * The modules std.ts imports only components from, each with the
 * standard components it gives: those that may be drawings.
 */
async function componentModules(
  std: Module,
): Promise<ReadonlyMap<string, readonly Imported[]>> {
  const { STANDARD_COMPONENTS } = (await import(
    pathToFileURL(path.join(scene, "std.ts")).href
  )) as { STANDARD_COMPONENTS: ReadonlyMap<string, Component> };
  const names = new Map<unknown, string>();
  for (const [name, c] of STANDARD_COMPONENTS) {
    names.set(c, name);
  }
  const out = new Map<string, Imported[]>();
  for (const [file, taken] of std.takes) {
    if (taken === "*" || taken.size === 0) {
      continue;
    }
    const module = (await import(
      pathToFileURL(path.join(scene, file)).href
    )) as Record<string, unknown>;
    const found = [...taken].map((key): Imported[] => {
      const v = module[key];
      const all: unknown[] = v instanceof Map ? [...v.values()] : [v];
      return all.flatMap((c) => {
        const name = names.get(c);
        return name === undefined
          ? []
          : [
              {
                name,
                component: c as Component,
                file,
                key,
                mapped: v instanceof Map,
              },
            ];
      });
    });
    if (found.every((f) => f.length > 0)) {
      out.set(file, found.flat());
    }
  }
  return out;
}

/** A group of modules, and the drawings' modules that use it. */
interface Group {
  users: ReadonlySet<string>;
  readonly files: string[];
}

/** Whether every one of `a` is in `b`, and `b` has more. */
const within = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size < b.size && [...a].every((x) => b.has(x));

/**
 * The groups, each after the groups it takes from; undefined where they
 * take from each other in a ring, which no order runs.
 */
function inOrder(
  groups: readonly Group[],
  modules: ReadonlyMap<string, Module>,
): Group[] | undefined {
  const of = new Map(groups.flatMap((g) => g.files.map((f) => [f, g])));
  const out = new Set<Group>();
  const open = new Set<Group>();
  const visit = (g: Group): boolean => {
    if (out.has(g)) {
      return true;
    }
    if (open.has(g)) {
      return false;
    }
    open.add(g);
    for (const f of g.files) {
      for (const dep of modules.get(f)!.takes.keys()) {
        const d = of.get(dep);
        if (d !== undefined && d !== g && !visit(d)) {
          return false;
        }
      }
    }
    open.delete(g);
    out.add(g);
    return true;
  };
  return groups.every(visit) ? [...out] : undefined;
}

/**
 * The groups that hold `files`, and all that those take from: a group
 * runs whole, so it needs what any of its modules does.
 */
function needed(
  files: ReadonlySet<string>,
  groups: readonly Group[],
  modules: ReadonlyMap<string, Module>,
): ReadonlySet<Group> {
  const of = new Map(groups.flatMap((g) => g.files.map((f) => [f, g])));
  const out = new Set<Group>();
  // A set grows as it is read.
  const todo = new Set(files);
  for (const f of todo) {
    const g = of.get(f);
    if (g !== undefined && !out.has(g)) {
      out.add(g);
      for (const held of g.files) {
        todo.add(held);
        for (const dep of modules.get(held)!.takes.keys()) {
          todo.add(dep);
        }
      }
    }
  }
  return out;
}

/** The drawings' modules in groups, each a chunk, in running order. */
function grouped(
  modules: ReadonlyMap<string, Module>,
  needs: ReadonlyMap<string, ReadonlySet<string>>,
): Group[] {
  const users = new Map<string, Set<string>>();
  for (const [drawing, files] of needs) {
    for (const f of files) {
      users.set(f, (users.get(f) ?? new Set()).add(drawing));
    }
  }
  const common: Group = { users: new Set(needs.keys()), files: [] };
  const byUsers = new Map<string, Group>();
  for (const file of [...users.keys()].sort()) {
    const by = users.get(file)!;
    if (by.size > needs.size * COMMON) {
      common.files.push(file);
      continue;
    }
    const key = [...by].sort().join();
    const group = byUsers.get(key) ?? { users: by, files: [] };
    byUsers.set(key, group);
    group.files.push(file);
  }
  const bytes = (g: Group): number =>
    g.files.reduce((n, f) => n + modules.get(f)!.bytes, 0);
  let groups = [
    ...(common.files.length > 0 ? [common] : []),
    ...byUsers.values(),
  ];
  const small = [...byUsers.values()]
    .filter((g) => g.users.size > 1 && bytes(g) < SMALL_GROUP)
    .sort((a, b) => bytes(a) - bytes(b));
  for (const g of small) {
    if (bytes(g) >= SMALL_GROUP) {
      continue;
    }
    const larger = groups
      .filter((h) => h !== common && within(g.users, h.users))
      .sort((a, b) => a.users.size - b.users.size);
    for (const h of larger) {
      const joined = { users: h.users, files: [...h.files, ...g.files] };
      const next = groups
        .map((x) => (x === h ? joined : x))
        .filter((x) => x !== g);
      // Joined, two groups may take from each other through a third.
      if (inOrder(next, modules) !== undefined) {
        h.files.push(...g.files);
        groups = groups.filter((x) => x !== g);
        break;
      }
    }
  }
  const order = inOrder(groups, modules);
  if (order === undefined) {
    // Modules that take from each other have the same users, so are one
    // group; no scene can reach this.
    throw new Error("the drawings' chunks take from each other in a ring");
  }
  return order;
}

/** Each group's family: "drawing" and its shortest module's name. */
function familiesOf(groups: readonly Group[], all: number): string[] {
  const taken = new Set<string>();
  return groups.map((g) => {
    const names = [...g.files]
      .map((f) => f.replace(/\.ts$/, "").replace(/[^a-z0-9]/g, ""))
      .sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
    const family = [
      ...(g.users.size === all && all > 1 ? ["common"] : []),
      ...names,
    ]
      .map((n) => `drawing${n}`)
      .find((n) => !taken.has(n));
    if (family === undefined) {
      throw new Error(`no name is left for the chunk of ${g.files.join(", ")}`);
    }
    taken.add(family);
    return family;
  });
}

/** What stands for each drawing in a player's standard library, as code. */
function standInsOf(
  lazy: ReadonlyMap<string, readonly Imported[]>,
): Record<string, string> {
  return Object.fromEntries(
    [...lazy.values()].flat().map((d) => [
      d.name,
      // What it says of itself is for whoever writes a story, not for a
      // player.
      standIn(
        d.name,
        d.component,
        `loadDrawing(${[d.name, d.file, d.key].map((v) => JSON.stringify(v)).join(", ")})`,
        ["describe"],
      ),
    ]),
  );
}

/** std.ts with each drawing's import replaced by its stand-in. */
async function lazyStd(
  lazy: ReadonlyMap<string, readonly Imported[]>,
  standIns: Readonly<Record<string, string>>,
): Promise<string> {
  const { code, body } = await parsed("std.ts");
  const lines: string[] = [];
  let out = "";
  let at = 0;
  for (const s of body) {
    const from = s.source?.value.slice(2);
    const drawings = from === undefined ? undefined : lazy.get(from);
    if (s.type !== "ImportDeclaration" || drawings === undefined) {
      continue;
    }
    out += code.slice(at, s.start);
    at = s.end;
    for (const x of s.specifiers!) {
      const own = drawings.filter((d) => d.key === x.imported!.name);
      lines.push(
        own[0]!.mapped
          ? `const ${x.local.name} = new Map([${own.map((d) => `[${JSON.stringify(d.name)}, ${standIns[d.name]!}]`).join(", ")}]);`
          : `const ${x.local.name} = ${standIns[own[0]!.name]!};`,
      );
    }
  }
  return `import { lazyComponent, loadDrawing } from "./lazy.ts";\n${lines.join("\n")}\n${out}${code.slice(at)}`;
}

/** Divides the standard library as it is written now. */
export async function planDrawings(): Promise<DrawingPlan> {
  const modules = await modulesFrom(["index.ts", "std.ts"]);
  const std = modules.get("std.ts")!;
  const offered = await componentModules(std);

  // What a player carries: all that is reached with no component, then
  // whatever may not wait, or isn't worth a request, until none is left.
  const bare = new Map(modules).set("std.ts", {
    ...std,
    takes: new Map([...std.takes].filter(([f]) => !offered.has(f))),
  });
  const core = reach(bare, ["index.ts", "std.ts"]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [file, components] of offered) {
      if (core.has(file)) {
        continue;
      }
      const more = reach(modules, [file], core);
      if (
        components.some(({ component: c }) =>
          FOLD_HOOKS.some((k) => c[k as keyof Component] !== undefined),
        ) ||
        [...more].some((f) => modules.get(f)!.outside) ||
        [...more].reduce((n, f) => n + modules.get(f)!.bytes, 0) < SMALL
      ) {
        for (const f of more) {
          core.add(f);
        }
        grew = true;
      }
    }
  }

  const lazy = new Map([...offered].filter(([f]) => !core.has(f)));
  const needs = new Map(
    [...lazy.keys()].map((f) => [f, reach(modules, [f], core)]),
  );
  // A drawing may draw another by its name, as Migration does its Map.
  const fileOf = new Map(
    [...lazy.values()].flat().map((c) => [c.name, c.file]),
  );
  const whole = (file: string): Set<string> => {
    const files = new Set([file]);
    const all = new Set<string>();
    for (const f of files) {
      for (const module of needs.get(f)!) {
        all.add(module);
        for (const said of modules.get(module)!.strings) {
          const other = fileOf.get(said);
          if (other !== undefined) {
            files.add(other);
          }
        }
      }
    }
    return all;
  };
  const groups = grouped(modules, needs);
  const families = familiesOf(groups, needs.size);
  const groupOf = new Map(
    groups.flatMap((g, i) => g.files.map((f) => [f, i] as const)),
  );

  const kit = new Map<string, Names>();
  const taken = new Map<string, Set<string>>();
  const everyName = async (file: string): Promise<string[]> =>
    Object.keys(
      (await import(pathToFileURL(path.join(scene, file)).href)) as object,
    );
  for (const [file, i] of groupOf) {
    for (const [dep, names] of modules.get(file)!.takes) {
      const from = groupOf.get(dep);
      if (from === i) {
        continue;
      }
      if (from === undefined) {
        const had = kit.get(dep);
        kit.set(
          dep,
          names === "*" || had === "*"
            ? "*"
            : new Set([...(had ?? []), ...names]),
        );
      } else {
        const had = taken.get(dep) ?? new Set();
        taken.set(dep, had);
        for (const n of names === "*" ? await everyName(dep) : names) {
          had.add(n);
        }
      }
    }
  }
  for (const { file, key } of [...lazy.values()].flat()) {
    taken.set(file, (taken.get(file) ?? new Set()).add(key));
  }

  const standIns = standInsOf(lazy);
  return {
    drawings: Object.fromEntries(
      [...lazy.values()]
        .flat()
        .map(({ name, file }) => {
          const need = needed(whole(file), groups, modules);
          return [
            name,
            families.filter((_f, i) => need.has(groups[i]!)),
          ] as const;
        })
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    chunks: groups.map((g, i) => ({
      family: families[i]!,
      files: [...g.files].sort(),
    })),
    exports: new Map(
      [...taken]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([f, names]) => [f, [...names].sort()]),
    ),
    kit: new Map([...kit].sort(([a], [b]) => (a < b ? -1 : 1))),
    standIns,
    std: await lazyStd(lazy, standIns),
  };
}

/** The module that gathers what the chunks take of the player's own. */
function kitModule(kit: DrawingPlan["kit"]): string {
  const lines: string[] = [];
  const entries: string[] = [];
  [...kit].forEach(([file, names], i) => {
    const from = JSON.stringify(`./${file}`);
    if (names === "*") {
      lines.push(`import * as m${i} from ${from};`);
      entries.push(`  ${JSON.stringify(file)}: m${i},`);
      return;
    }
    const sorted = [...names].sort();
    lines.push(
      `import { ${sorted.map((n) => `${n} as m${i}_${n}`).join(", ")} } from ${from};`,
    );
    entries.push(
      `  ${JSON.stringify(file)}: { ${sorted.map((n) => `${n}: m${i}_${n}`).join(", ")} },`,
    );
  });
  return `${lines.join("\n")}\nexport default {\n${entries.join("\n")}\n};\n`;
}

/** What a module outside a chunk is named by while the chunk is built. */
const OUTSIDE = "\0scene:";

/** A chunk's script. */
async function buildChunk(
  plan: DrawingPlan,
  chunk: DrawingChunk,
): Promise<string> {
  // A module of no file, beside the scene's.
  const entry = path.join(scene, `vizmode-${chunk.family}.js`);
  const held = chunk.files.filter((f) => plan.exports.has(f));
  const code = [
    ...held.map(
      (f, i) =>
        `import { ${plan.exports
          .get(f)!
          .map((n) => `${n} as m${i}_${n}`)
          .join(", ")} } from ${JSON.stringify(`./${f}`)};`,
    ),
    `export const modules = {`,
    ...held.map(
      (f, i) =>
        `  ${JSON.stringify(f)}: { ${plan.exports
          .get(f)!
          .map((n) => `${n}: m${i}_${n}`)
          .join(", ")} },`,
    ),
    `};`,
  ].join("\n");
  const names = new Map<string, string[]>();
  const result = await build({
    configFile: false,
    root: scene,
    logLevel: "warn",
    plugins: [
      {
        name: "drawing-chunk",
        enforce: "pre",
        async resolveId(id, importer) {
          if (id === entry) {
            return id;
          }
          if (importer === undefined || !id.startsWith("./")) {
            return null;
          }
          const file = id.slice(2);
          if (chunk.files.includes(file)) {
            return path.join(scene, file);
          }
          if (!names.has(file)) {
            names.set(
              file,
              Object.keys(
                (await import(
                  pathToFileURL(path.join(scene, file)).href
                )) as object,
              ),
            );
          }
          return `${OUTSIDE}${file}`;
        },
        load(id) {
          if (id === entry) {
            return code;
          }
          if (!id.startsWith(OUTSIDE)) {
            return null;
          }
          const file = id.slice(OUTSIDE.length);
          return [
            `const m = globalThis[${JSON.stringify(SCENE_MODULES)}][${JSON.stringify(file)}];`,
            ...names
              .get(file)!
              .filter((n) => n !== "default")
              .map(
                (n) => `export const ${n} = /* @__PURE__ */ (() => m.${n})();`,
              ),
          ].join("\n");
        },
      },
    ],
    build: {
      write: false,
      target: "es2022",
      minify: true,
      lib: {
        entry,
        formats: ["iife"],
        name: chunkGlobal(chunk.family),
        fileName: () => "drawing.js",
      },
    },
  });
  const [output] = Array.isArray(result) ? result : [result];
  if (output === undefined || !("output" in output)) {
    throw new Error(`${chunk.family} was not built`);
  }
  if (output.output.length !== 1) {
    throw new Error(`${chunk.family} is not one script`);
  }
  return output.output[0].code;
}

/** Every chunk of the drawings' code, by family. */
export async function buildDrawings(
  plan: DrawingPlan,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const chunk of plan.chunks) {
    out.set(chunk.family, await buildChunk(plan, chunk));
  }
  return out;
}

/**
 * The credits of the sources, divided by a digest of each one's id, as
 * scripts by family, and how many there are: a power of two, so that
 * the sources growing moves few of them.
 */
export function buildCredits(sources: Readonly<Record<string, AssetSource>>): {
  count: number;
  chunks: Map<string, string>;
} {
  const count =
    2 **
    Math.max(
      0,
      Math.round(Math.log2(JSON.stringify(sources).length / CREDITS)),
    );
  const parts = new Map<string, Record<string, AssetSource>>();
  for (let i = 0; i < count; i++) {
    parts.set(`sources${i}`, {});
  }
  for (const id of Object.keys(sources).sort()) {
    parts.get(sourceFamily(id, count))![id] = sources[id]!;
  }
  return {
    count,
    chunks: new Map(
      [...parts].map(([family, part]) => [
        family,
        `var ${chunkGlobal(family)}=${JSON.stringify(part)};\n`,
      ]),
    ),
  };
}

/** What every player's build reads of the plan. */
export async function playerModules(plan: DrawingPlan): Promise<PlayerModules> {
  return {
    from: digestOf(await fs.readFile(path.join(scene, "std.ts"), "utf8")),
    std: plan.std,
    kit: kitModule(plan.kit),
  };
}

/** The module a player imports what it lends the chunks from. */
const KIT = "vizmode:kit";

/**
 * The plugin every player is built with: std.ts with its drawings
 * standing in by name, the player's modules their chunks take, and the
 * names of this build's chunks (`__VIZMODE_CHUNKS__`) and drawings
 * (`__VIZMODE_DRAWINGS__`).
 */
export function playerPlugin(
  manifest: Readonly<Record<string, string>>,
  table: DrawingTable,
  player: PlayerModules,
): Plugin {
  const std = path.join(scene, "std.ts");
  // Beside the scene's modules, so that it names them as they do.
  const kit = path.join(scene, "vizmode-kit.js");
  return {
    name: "player-drawings",
    enforce: "pre",
    config: () => ({
      define: {
        __VIZMODE_CHUNKS__: JSON.stringify(manifest),
        __VIZMODE_DRAWINGS__: JSON.stringify(table),
      },
    }),
    resolveId: (id) => (id === KIT ? kit : null),
    async load(id) {
      if (id === kit) {
        return player.kit;
      }
      if (id !== std) {
        return null;
      }
      if (digestOf(await fs.readFile(std, "utf8")) !== player.from) {
        throw new Error(
          "std.ts has changed since the drawings were divided; run `pnpm build` (scripts/build-chunks.ts) first",
        );
      }
      return player.std;
    },
  };
}

/** {@link playerPlugin} as build-chunks.ts, run first, left its parts. */
export async function playerDrawings(): Promise<Plugin> {
  const read = async <T>(file: string): Promise<T> =>
    JSON.parse(
      await fs.readFile(
        new URL(`../dist-chunks/${file}`, import.meta.url),
        "utf8",
      ),
    ) as T;
  return playerPlugin(
    await read<Record<string, string>>("manifest.json"),
    await read<DrawingTable>("drawings.json"),
    await read<PlayerModules>("player.json"),
  );
}
