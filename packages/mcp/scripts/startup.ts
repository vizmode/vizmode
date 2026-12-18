/**
 * What a Worker costs to start, held to a budget. Cloudflare refuses an
 * upload whose global scope takes more than a second of CPU to parse
 * and run ("Script startup exceeded CPU time limit", error 10021), and
 * the time is mostly the compiling of the Worker's own script: its
 * JavaScript, not the Data modules beside it, which cost almost nothing
 * to start (notebooks/ci.md, "2026-12-16: the Worker's startup").
 *
 * So two checks, both on what wrangler bundles:
 *
 * - `scriptProblems`, on the bundle's esbuild metafile: the script
 *   within its size, the scene's share of it within its own, and none
 *   of what the hosted seam leaves to the engine's isolate (core's
 *   hosted.ts): no component, and nothing that grows with the library,
 *   each named with the imports that brought it in. A test runs it on
 *   every `pnpm test` (test/worker-script.test.ts), and the deploy's
 *   dry run on wrangler's own bundle.
 * - `measureStartup`, `wrangler check startup` on the bundle as it
 *   would be uploaded, the least of a few runs, beside a reference
 *   Worker measured on the same machine (`referenceScript`). Their
 *   ratio, times CLOUDFLARE_PER_REFERENCE, estimates what Cloudflare
 *   will measure, held to STARTUP_BUDGET_MS in the deploy's dry run,
 *   which CI runs on every push and before every deploy.
 *
 * And a deploy reads Cloudflare's own figure from wrangler's report
 * (`reportedStartup`), and ends failed, though deployed, past the same
 * budget.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Cloudflare's limit on a Worker's startup, in CPU milliseconds. */
export const STARTUP_LIMIT_MS = 1000;

/**
 * What a Worker may take to start on Cloudflare, as the dry run
 * estimates it: 70% of the limit. A deploy past it still succeeds, and
 * says so loudly (deploy.ts).
 */
export const STARTUP_BUDGET_MS = 700;

/**
 * Cloudflare's milliseconds for each millisecond the reference Worker
 * (referenceScript) takes on the machine that measures, the factor that
 * turns a measurement anywhere into an estimate there. Measured on CI's
 * runners, which differ from each other by half again in speed but
 * little in the ratio of one Worker to another, and calibrated on
 * two deploys of 6b291660's code, refused at over 1000 ms and
 * passed at 797 (79206de5): the higher, so the estimate errs high
 * (notebooks/ci.md, "2026-12-16: the Worker's startup").
 */
export const CLOUDFLARE_PER_REFERENCE = 500;

/** How many times the dry run measures, keeping the least. */
export const STARTUP_RUNS = 3;

/**
 * The Worker's script, the JavaScript it compiles as it starts, in KiB
 * as wrangler bundles it, not minified. vizmode-mcp's is about 3,600.
 */
export const SCRIPT_BUDGET_KIB = 4.5 * 1024;

/**
 * The scene package's share of it: what a session folds and reads with
 * (`@vizmode/scene/fold`), about 280 KiB. Components drawn, body plans
 * among them, belong to the engine's isolate.
 */
export const SCENE_BUDGET_KIB = 512;

/** What the hosted seam leaves to the isolates, never in a Worker's script. */
export const ENGINE_ONLY: readonly {
  readonly pattern: RegExp;
  readonly what: string;
}[] = [
  {
    pattern: /(^|\/)scene\/src\/std\.ts$/,
    what: "the standard components (scene's std.ts), which only the engine's isolate loads",
  },
  {
    pattern: /(^|\/)scene\/src\/index\.ts$/,
    what: "the whole of `@vizmode/scene`, which brings the standard components; a host that keeps sessions imports `@vizmode/scene/fold`",
  },
  {
    pattern: /(^|\/)scene\/src\/(flatten|shape|evaluate)\.ts$/,
    what: "the scene's evaluator, which only the engine's isolate runs",
  },
  {
    pattern: /(^|\/)scene\/src\/sources\.ts$/,
    what: "the catalog's sources (scene's sources.ts), which grow with every species; the Worker reads pins by their form (catalog.ts's isAssetTable)",
  },
  {
    pattern: /\/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?fontkit\//,
    what: "fontkit, which only the engine's and the card's isolates load",
  },
  {
    pattern: /\/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?@mathjax\//,
    what: "MathJax, which only the engine's isolate loads",
  },
  {
    pattern:
      /\/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?@anthropic-ai\/sdk\//,
    what: "Anthropic's SDK, which only the reviewer's isolate loads",
  },
];

/**
 * The most a module esbuild shook out takes in the script: none, or the
 * empty wrapper that runs its imports (`var init_sources = __esm({…})`,
 * about 100 bytes). Over it, a module holds something of its own.
 */
const SHAKEN_BYTES = 256;

/**
 * A component's definition in a module's source, as every component of
 * the scene is made: `component({ … })`.
 */
const DEFINES_COMPONENT = /\bcomponent(?:<[^>]*>)?\(\s*\{/;

/** What esbuild's metafile says, as far as these checks read it. */
export interface Metafile {
  readonly inputs: Record<
    string,
    { readonly imports: readonly { path: string; kind: string }[] }
  >;
  readonly outputs: Record<
    string,
    {
      readonly bytes: number;
      readonly entryPoint?: string;
      readonly inputs: Record<string, { readonly bytesInOutput: number }>;
    }
  >;
}

const kib = (bytes: number) => `${Math.round(bytes / 1024)} KiB`;

/** A module's path as a person reads it: from its package. */
function shortPath(input: string): string {
  const m =
    /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)(\/.*)?$/.exec(
      input,
    );
  if (m !== null) {
    return `${m[1]}${m[2] ?? ""}`;
  }
  const p = /(?:^|\/)(?:packages\/)?(\w[\w-]*\/src\/.*)$/.exec(input);
  return p?.[1] ?? input;
}

/** The part of the workspace or the npm package a module belongs to. */
export function groupOf(input: string): string {
  const m =
    /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/.exec(
      input,
    );
  if (m !== null) {
    return m[1]!;
  }
  const p = /(?:^|\/)([\w-]+)\/src\//.exec(input);
  if (p !== null) {
    return `@vizmode/${p[1]}`;
  }
  return input.startsWith("src/") ? "its own src/" : input;
}

/** The one output holding the entry's script: wrangler names it worker.js. */
function scriptOf(meta: Metafile): Metafile["outputs"][string] {
  const scripts = Object.entries(meta.outputs).filter(
    ([name]) => name.endsWith(".js") && !name.endsWith(".map"),
  );
  const entry = scripts.find(([, o]) => o.entryPoint !== undefined);
  return (entry ?? scripts[0]!)[1];
}

/** Sizes by group, largest first, as lines. */
function largest(sizes: Map<string, number>, n: number): string[] {
  return [...sizes]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `${kib(v).padStart(9)}  ${k}`);
}

/**
 * The shortest chain of imports from the entry to a module, as the
 * metafile records them.
 */
function chainTo(meta: Metafile, entry: string, target: string): string[] {
  const from = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  while (queue.length > 0) {
    const at = queue.shift()!;
    if (at === target) {
      break;
    }
    for (const i of meta.inputs[at]?.imports ?? []) {
      if (!from.has(i.path) && meta.inputs[i.path] !== undefined) {
        from.set(i.path, at);
        queue.push(i.path);
      }
    }
  }
  const chain: string[] = [];
  let at: string | null | undefined = target;
  while (at !== null && at !== undefined) {
    chain.unshift(shortPath(at));
    at = from.get(at);
  }
  return chain;
}

/**
 * What is wrong with a Worker's script, by its metafile, in words that
 * say what grew or what came in, and through which imports; [] for
 * nothing. With `read`, a module's source by its path in the metafile,
 * it also names any of the scene's modules that defines a component: a
 * body plan, say, which belongs to the engine's isolate, and which
 * would make every cold start slower as the library grows.
 */
export function scriptProblems(
  meta: Metafile,
  read?: (input: string) => string,
): string[] {
  const script = scriptOf(meta);
  const entry =
    script.entryPoint ??
    Object.keys(meta.inputs).find((k) => /(^|\/)src\/worker\.ts$/.test(k)) ??
    Object.keys(meta.inputs)[0]!;
  const groups = new Map<string, number>();
  const scene = new Map<string, number>();
  for (const [input, { bytesInOutput }] of Object.entries(script.inputs)) {
    const group = groupOf(input);
    groups.set(group, (groups.get(group) ?? 0) + bytesInOutput);
    if (group === "@vizmode/scene") {
      scene.set(shortPath(input), bytesInOutput);
    }
  }
  const held = Object.entries(script.inputs)
    .filter(([, { bytesInOutput }]) => bytesInOutput > SHAKEN_BYTES)
    .map(([input]) => input);
  const problems: string[] = [];
  for (const { pattern, what } of ENGINE_ONLY) {
    const found = held.filter((k) => pattern.test(k));
    if (found.length > 0) {
      problems.push(
        `the Worker's script holds ${what}: ${found.length === 1 ? shortPath(found[0]!) : `${found.length} modules`}, imported by ${chainTo(meta, entry, found[0]!).join(" → ")}`,
      );
    }
  }
  if (read !== undefined) {
    const components = held.filter(
      (k) => groupOf(k) === "@vizmode/scene" && DEFINES_COMPONENT.test(read(k)),
    );
    if (components.length > 0) {
      problems.push(
        [
          `the Worker's script holds ${components.length === 1 ? "a component" : `${components.length} components`}, which belong to the engine's isolate: each one there makes every cold start slower, and the library grows. Each, with the imports that brought it:`,
          ...components.map((k) => chainTo(meta, entry, k).join(" → ")),
        ].join("\n  "),
      );
    }
  }
  const total = script.bytes;
  if (total > SCRIPT_BUDGET_KIB * 1024) {
    problems.push(
      [
        `the Worker's script is ${kib(total)}, over its budget of ${SCRIPT_BUDGET_KIB} KiB, and a larger script takes longer to start (Cloudflare's limit is ${STARTUP_LIMIT_MS} ms of CPU). Its largest parts:`,
        ...largest(groups, 10),
      ].join("\n  "),
    );
  }
  const sceneTotal = [...scene.values()].reduce((a, b) => a + b, 0);
  if (sceneTotal > SCENE_BUDGET_KIB * 1024) {
    problems.push(
      [
        `the scene's share of the Worker's script is ${kib(sceneTotal)}, over its budget of ${SCENE_BUDGET_KIB} KiB: what a session folds and reads with belongs here (\`@vizmode/scene/fold\`), and components to the engine's isolate. Its largest modules:`,
        ...largest(scene, 10),
      ].join("\n  "),
    );
  }
  return problems;
}

/** The script's size and its largest parts, for a dry run to print. */
export function scriptSummary(meta: Metafile): string {
  const script = scriptOf(meta);
  const groups = new Map<string, number>();
  for (const [input, { bytesInOutput }] of Object.entries(script.inputs)) {
    const group = groupOf(input);
    groups.set(group, (groups.get(group) ?? 0) + bytesInOutput);
  }
  return `script ${kib(script.bytes)} of ${SCRIPT_BUDGET_KIB} KiB; largest: ${[
    ...groups,
  ]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, v]) => `${k} ${kib(v)}`)
    .join(", ")}`;
}

/** A V8 CPU profile, as workerd's inspector writes it. */
interface Profile {
  readonly nodes: readonly {
    readonly id: number;
    readonly callFrame: { readonly functionName: string };
    readonly children?: readonly number[];
  }[];
  readonly samples: readonly number[];
  readonly timeDeltas: readonly number[];
}

/** A profile's sampled time, in milliseconds. */
export function profileMs(profile: Profile): number {
  return profile.timeDeltas.reduce((a, b) => a + b, 0) / 1000;
}

/**
 * The modules whose loading took longest, inclusive of what they
 * import, by the names esbuild gives the functions that load them.
 */
export function slowestModules(profile: Profile, n: number): string[] {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map<number, number>();
  profile.samples.forEach((id, i) => {
    self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  const inclusive = new Map<string, number>();
  const isModule = (name: string) =>
    name.includes("/") && /\.(ts|js|mjs|cjs)$/.test(name);
  const walk = (id: number, inside: ReadonlySet<string>): number => {
    const node = byId.get(id)!;
    const name = node.callFrame.functionName;
    const here =
      isModule(name) && !inside.has(name) ? new Set([...inside, name]) : inside;
    let t = self.get(id) ?? 0;
    for (const c of node.children ?? []) {
      t += walk(c, here);
    }
    if (here !== inside) {
      inclusive.set(name, (inclusive.get(name) ?? 0) + t);
    }
    return t;
  };
  walk(profile.nodes[0]!.id, new Set());
  return [...inclusive]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(
      ([k, v]) => `${(v / 1000).toFixed(0).padStart(5)} ms  ${shortPath(k)}`,
    );
}

/** What measuring a Worker's startup found. */
export interface Startup {
  /** Each run's profile time, in milliseconds. */
  readonly runs: readonly number[];
  /** The least of them, which load on the computer only adds to. */
  readonly ms: number;
  /** The slowest modules of the fastest run. */
  readonly slowest: readonly string[];
}

/** A Worker's startup beside the reference's, on the same machine. */
export interface Estimate {
  readonly startup: Startup;
  readonly reference: Startup;
  /** The Worker's time over the reference's: the same on any machine. */
  readonly ratio: number;
  /** What Cloudflare would measure, by CLOUDFLARE_PER_REFERENCE. */
  readonly cloudflareMs: number;
}

/** A Worker's startup as Cloudflare would measure it. */
export function estimate(startup: Startup, reference: Startup): Estimate {
  const ratio = startup.ms / reference.ms;
  return {
    startup,
    reference,
    ratio,
    cloudflareMs: ratio * CLOUDFLARE_PER_REFERENCE,
  };
}

/** An estimate in a line, for the dry run to print. */
export function estimateLine(e: Estimate): string {
  return `starts in ${Math.round(e.startup.ms)} ms here (least of ${e.startup.runs.map((ms) => Math.round(ms)).join(", ")}), ${e.ratio.toFixed(2)} times the reference's ${Math.round(e.reference.ms)}, so about ${Math.round(e.cloudflareMs)} ms on Cloudflare, of a ${STARTUP_BUDGET_MS} ms budget and a ${STARTUP_LIMIT_MS} ms limit`;
}

/**
 * The reference Worker: a script of fixed text, about 1.5 MB, of
 * functions and classes to compile and a third of them to run, the mix
 * a Worker's startup has. Measuring it beside a Worker, on the same
 * machine in the same minute, takes the machine's speed out of the
 * Worker's figure. Changing it changes CLOUDFLARE_PER_REFERENCE.
 */
export function referenceScript(): string {
  let seed = 1;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const words = [
    "scene",
    "beat",
    "story",
    "node",
    "frame",
    "voice",
    "library",
    "draft",
    "share",
    "review",
  ];
  const w = () => words[rand(words.length)]!;
  const n = 4000;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.push(`function f${i}(a, b) {
  const o = { k${i}: a + ${rand(1000)}, s: "the ${w()} of the ${w()} ${i}", list: [${rand(100)}, ${rand(100)}, ${rand(100)}] };
  if (a > ${rand(500)}) {
    return o.k${i} * b + "${w()}".length;
  }
  for (let j = 0; j < b; j++) {
    o.list.push(j * ${rand(9) + 1});
  }
  return o;
}
class C${i} { constructor(x) { this.x = x; this.n = "${w()}"; } get v() { return this.x * ${rand(50)}; } m(y) { return f${i}(this.x, y); } }`);
  }
  const names = (prefix: string) =>
    Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(", ");
  out.push(`const F = [${names("f")}];`);
  out.push(`const K = [${names("C")}];`);
  out.push(`const table = [];
for (let i = 0; i < F.length; i += 2) { table.push(F[i](i % 600, 3), new K[i](i).m(2)); }
export default { fetch() { return new Response(String(table.length)); } };`);
  return out.join("\n");
}

/**
 * Bundles the reference Worker into `folder` as wrangler would upload
 * it, with the wrangler of the Worker's directory `dir`, and measures
 * its startup there.
 */
export function measureReference(
  dir: string,
  folder: string,
  runs: number = STARTUP_RUNS,
): Startup {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "reference.js"), referenceScript());
  const config = path.join(folder, "wrangler.jsonc");
  fs.writeFileSync(
    config,
    JSON.stringify({
      name: "startup-reference",
      main: "reference.js",
      compatibility_date: "2026-11-20",
    }),
  );
  const bundle = path.join(folder, "reference.bundle");
  const r = spawnSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "deploy",
      "--dry-run",
      "-c",
      config,
      "--outfile",
      bundle,
    ],
    { cwd: dir, encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0" } },
  );
  if (r.status !== 0) {
    throw new Error(
      `the reference Worker did not bundle: ${`${r.stdout}${r.stderr}`.trim()}`,
    );
  }
  return measureStartup(dir, bundle, runs);
}

/**
 * Measures a bundle's startup with `wrangler check startup`, run in a
 * Worker's directory: `bundle` is what `wrangler deploy --dry-run
 * --outfile` wrote, and each run's profile goes beside it. Throws
 * with wrangler's words if it fails.
 */
export function measureStartup(
  dir: string,
  bundle: string,
  runs: number = STARTUP_RUNS,
): Startup {
  const measured: { ms: number; profile: Profile }[] = [];
  for (let i = 0; i < runs; i++) {
    const outfile = `${bundle}.startup-${i}.cpuprofile`;
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "wrangler",
        "check",
        "startup",
        "--worker",
        bundle,
        "--outfile",
        outfile,
      ],
      {
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, FORCE_COLOR: "0" },
      },
    );
    if (r.status !== 0 || !fs.existsSync(outfile)) {
      throw new Error(
        `wrangler check startup failed in ${path.basename(dir)}: ${`${r.stdout}${r.stderr}`.trim()}`,
      );
    }
    const profile = JSON.parse(fs.readFileSync(outfile, "utf8")) as Profile;
    measured.push({ ms: profileMs(profile), profile });
  }
  const fastest = measured.reduce((a, b) => (b.ms < a.ms ? b : a));
  return {
    runs: measured.map((m) => m.ms),
    ms: fastest.ms,
    slowest: slowestModules(fastest.profile, 8),
  };
}

/** What is wrong with a Worker's estimated startup; [] for nothing. */
export function startupProblems(worker: string, e: Estimate): string[] {
  return e.cloudflareMs <= STARTUP_BUDGET_MS
    ? []
    : [
        [
          `${worker} ${estimateLine(e)}: over its budget, so too near Cloudflare's limit, where an upload is refused (error 10021). What took longest to load:`,
          ...e.startup.slowest,
        ].join("\n  "),
      ];
}

/**
 * Cloudflare's own figure for a deploy, from wrangler's report ("Worker
 * Startup Time: 797 ms"); undefined where it gives none.
 */
export function reportedStartup(output: string): number | undefined {
  const m = /Worker Startup Time: (\d+) ms/.exec(output);
  return m === null ? undefined : Number(m[1]);
}
