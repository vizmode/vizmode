/**
 * The engine's isolate, as scripts/build.ts builds it: what it compiles
 * and runs at its cold start holds no body plan, so a plan added costs
 * that start only its name, the stand-in that answers for it until a
 * story draws it (scripts/lazy-plans.ts). The Worker Loader takes each
 * chunk as a module of its own and compiles one only when first
 * imported (notebooks/ci.md, "2026-12-16: the engine's cold start"), so
 * the start is the entry and the chunks it imports statically.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suite, test } from "node:test";
import { build } from "esbuild";
import type { Metafile, OutputFile, Plugin } from "esbuild";
import { engineOptions } from "../scripts/isolate-options.ts";
import { standIn } from "../../scene/scripts/stand-in.ts";
import { descriptionsOf, lazyStd, stdSource } from "../scripts/lazy-plans.ts";
import type { StdSource } from "../scripts/lazy-plans.ts";
import { pack, unpack } from "../src/engine/modules.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const outdir = path.join(root, "engine-modules-test");

interface Built {
  readonly meta: Metafile;
  readonly files: readonly OutputFile[];
  /** The outputs the isolate compiles at its start, by path in `meta`. */
  readonly eager: ReadonlySet<string>;
}

/** The engine's isolate built from `source`, with `plugins` besides. */
async function engine(
  source: StdSource,
  plugins: Plugin[] = [],
): Promise<Built> {
  const options = await engineOptions(
    outdir,
    { __VIZMODE_SCRIPT_CHUNKS__: "{}" },
    source,
  );
  const r = await build({
    ...options,
    absWorkingDir: root,
    plugins: [...plugins, ...options.plugins!],
  });
  // A chunk an import() loads is an entry point too: the isolate's is
  // the one named for it.
  const entry = Object.keys(r.metafile.outputs).find(
    (o) => path.basename(o) === "engine.js",
  )!;
  const eager = new Set<string>();
  const visit = (o: string) => {
    if (eager.has(o)) {
      return;
    }
    eager.add(o);
    for (const i of r.metafile.outputs[o]!.imports) {
      // What the Worker Loader is given besides, a library's modules
      // and the fonts, is no chunk of this build.
      if (i.kind === "import-statement" && i.external !== true) {
        visit(i.path);
      }
    }
  };
  visit(entry);
  return { meta: r.metafile, files: r.outputFiles, eager };
}

/** The bytes the isolate compiles at its start. */
function eagerBytes(b: Built): number {
  return [...b.eager].reduce((n, o) => n + b.meta.outputs[o]!.bytes, 0);
}

/** The text of an output, by its path in the metafile. */
function textOf(b: Built, output: string): string {
  return b.files.find((f) => f.path === path.resolve(root, output))!.text;
}

/** The module std.ts imports a plan from, as the metafile names inputs. */
function planModule(code: string, plan: string): string {
  const m = new RegExp(
    `^import \\{ ${plan} \\} from "\\./([\\w-]+\\.ts)";$`,
    "m",
  ).exec(code);
  assert.ok(m, `std.ts imports ${plan} alone`);
  return m[1]!;
}

/**
 * std.ts with `n` more body plans, each a module of its own whose code
 * is its marker and a body found nowhere else, as a plan is.
 */
function withPlans(
  source: StdSource,
  n: number,
): {
  source: StdSource;
  plugin: Plugin;
  markers: string[];
} {
  const fakes = Array.from({ length: n }, (_, i) => `Fake${i + 1}`);
  const listed = `  ["Quadruped", Quadruped],`;
  const imported = `import { Quadruped } from "./quadruped.ts";`;
  assert.ok(source.code.includes(listed), "std.ts lists Quadruped");
  assert.ok(source.code.includes(imported), "std.ts imports Quadruped");
  const code = fakes.reduce(
    (c, f, i) =>
      c
        .replace(listed, `${listed}\n  ["${f}", ${f}],`)
        .replace(
          imported,
          `${imported}\nimport { ${f} } from "./fake-plan-${i + 1}.ts";`,
        ),
    source.code,
  );
  const like = source.components.get("Fish")!;
  const markers = fakes.map((f) => `FAKE_PLAN_BODY_${f}`);
  // A plan's code, unique to it, so no chunk can share it.
  const body = (i: number) => {
    let out = "";
    let h = markers[i]!;
    while (out.length < 64 * 1024) {
      h = createHash("sha256").update(h).digest("hex");
      out += h;
    }
    return out;
  };
  return {
    source: {
      ...source,
      code,
      plans: [...source.plans, ...fakes],
      components: new Map([
        ...source.components,
        ...fakes.map((f) => [f, like] as const),
      ]),
    },
    markers,
    plugin: {
      name: "fake-plans",
      setup(b) {
        b.onResolve({ filter: /^\.\/fake-plan-\d+\.ts$/ }, (args) => ({
          path: args.path,
          namespace: "fake-plan",
        }));
        b.onLoad({ filter: /.*/, namespace: "fake-plan" }, (args) => {
          const i = Number(/(\d+)/.exec(args.path)![1]) - 1;
          return {
            contents: `export const ${fakes[i]} = { name: ${JSON.stringify(markers[i])}, body: ${JSON.stringify(body(i))} };\n`,
            loader: "js",
          };
        });
      },
    },
  };
}

void suite("the engine's isolate", () => {
  void test("starts without any body plan or retired name, each a chunk loaded when a story names it", async () => {
    const source = await stdSource();
    const built = await engine(source);
    const modules = [
      ...source.plans.map((p) => planModule(source.code, p)),
      "aliases.ts",
    ];
    for (const file of modules) {
      const input = Object.keys(built.meta.inputs).find((i) =>
        i.endsWith(`scene/src/${file}`),
      );
      assert.ok(input !== undefined, `${file} is in the engine`);
      const holders = Object.entries(built.meta.outputs).filter(
        ([, o]) => (o.inputs[input]?.bytesInOutput ?? 0) > 0,
      );
      assert.ok(holders.length > 0, `${file} is drawn from some chunk`);
      for (const [output] of holders) {
        assert.ok(
          !built.eager.has(output),
          `${file} is compiled at the engine's start, in ${output}: a body plan or a retired name must be imported only through its stand-in (scripts/lazy-plans.ts)`,
        );
      }
    }
    // Each plan and retired name stands in by its name.
    const start = [...built.eager].map((o) => textOf(built, o)).join("\n");
    for (const name of [...source.plans, ...source.aliases.keys()]) {
      assert.ok(
        start.includes(`lazyComponent(${JSON.stringify(name)},`),
        `${name} stands in at the start`,
      );
    }
  });

  void test("costs its start no more than a plan's stand-in for each plan added", async () => {
    const source = await stdSource();
    const before = await engine(source);
    const more = withPlans(source, 6);
    const after = await engine(more.source, [more.plugin]);
    const start = [...after.eager].map((o) => textOf(after, o)).join("\n");
    for (const marker of more.markers) {
      assert.ok(
        !start.includes(marker),
        `${marker}'s code is not compiled at the start`,
      );
      assert.equal(
        after.files.filter((f) => f.text.includes(marker)).length,
        1,
        `${marker}'s code is one chunk's`,
      );
    }
    // What each plan adds at the start: its stand-in, as written, and
    // its place in the library's list.
    const like = source.components.get("Fish")!;
    const allowed = more.markers.reduce(
      (n, _m, i) =>
        n +
        standIn(
          `Fake${i + 1}`,
          like,
          `import("./chunk-XXXXXXXX.js").then((m) => m.Fake${i + 1})`,
        ).length +
        64,
      0,
    );
    const added = eagerBytes(after) - eagerBytes(before);
    assert.ok(
      added <= allowed,
      `6 plans added ${added} bytes to the engine's start, past their stand-ins' ${allowed}`,
    );
  });

  void test("holds nothing that grows with the species: no species, taxon or part row at its start", async () => {
    const source = await stdSource();
    const before = await engine(source);
    // Species are data a job pins and the isolate loads when drawn
    // (catalog-load.ts): no species file, and not the taxa the catalog
    // indexes them under, is any part of the engine.
    const inputs = Object.keys(before.meta.inputs);
    const grown = inputs.filter((i) =>
      /scene\/(?:rigs|anatomy)\/|scene\/src\/(?:taxa|fma-classes|fma-filed|go-classes|conditions)\.ts$/.test(
        i,
      ),
    );
    assert.deepEqual(grown, [], "the engine is built from no species data");
    // What a species adds to the scene's own code, rows of the parts its
    // plan draws (species.ts's PLAN_PARTS), may not reach the start.
    const n = 40;
    const markers = Array.from(
      { length: n },
      (_, i) => `FAKE_SPECIES_PART_${i}`,
    );
    const row = `["berry", "berry"],`;
    const species = path.join(root, "../scene/src/species.ts");
    const code = await import("node:fs/promises").then((fs) =>
      fs.readFile(species, "utf8"),
    );
    assert.ok(code.includes(row), "species.ts has Plant's berry row");
    const plugin: Plugin = {
      name: "fake-species",
      setup(b) {
        b.onLoad({ filter: /[\\/]scene[\\/]src[\\/]species\.ts$/ }, () => ({
          contents: code.replace(
            row,
            `${row}\n${markers.map((m) => `["${m}", "${m} part"],`).join("\n")}`,
          ),
          loader: "ts",
        }));
      },
    };
    const after = await engine(source, [plugin]);
    const start = [...after.eager].map((o) => textOf(after, o)).join("\n");
    for (const m of markers) {
      assert.ok(!start.includes(m), `${m} is not at the start`);
    }
    assert.equal(eagerBytes(after), eagerBytes(before));
  });

  void test("describes its plans for a manifest from one chunk made at build, not their code", async () => {
    const source = await stdSource();
    const built = await engine(source);
    const descriptions = descriptionsOf(source);
    assert.deepEqual(Object.keys(descriptions), [
      ...source.plans,
      ...source.aliases.keys(),
    ]);
    // Plant's signature, as describeLibrary writes it from the component,
    // is in one chunk, which the start does not hold.
    // A run of it with no quote, which minifying leaves as it is.
    const plant = /\([a-z|]+\), size\?: number, stem=\{\}/.exec(
      descriptions["Plant"]!.signature,
    )?.[0];
    assert.ok(plant !== undefined, "Plant's signature lists its forms");
    const holders = built.files.filter((f) => f.text.includes(plant));
    assert.equal(holders.length, 1, "one chunk holds the descriptions");
    const output = path.relative(root, holders[0]!.path);
    assert.ok(!built.eager.has(output), "the start does not hold them");
  });

  void test("names a body plan std.ts does not import alone", async () => {
    const source = await stdSource();
    assert.throws(
      () =>
        lazyStd({
          ...source,
          code: source.code.replace(
            `import { Fish } from "./fish.ts";`,
            `import { Fish, fishShape } from "./fish.ts";`,
          ),
        }),
      /the body plan Fish \(species\.ts's BUILD_PROPS\) must be a standard component that std\.ts imports alone/,
    );
  });
});

void suite("an isolate's packed modules", () => {
  void test("unpack to the modules packed, in order, whatever their text", () => {
    const files = [
      { name: "engine.js", code: 'import("./chunk-A.js");\n' },
      {
        name: "chunk-A.js",
        code: 'export const s = "\\u00e9 \u00e9 \u{1F40D}";\n',
      },
      { name: "chunk-B.js", code: "" },
    ];
    const out = unpack(pack(files));
    assert.deepEqual(
      Object.keys(out),
      files.map((f) => f.name),
    );
    for (const f of files) {
      assert.equal(out[f.name], f.code);
    }
  });
});
