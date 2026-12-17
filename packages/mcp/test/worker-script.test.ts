/**
 * vizmode-mcp's script, as wrangler bundles it, within its budgets and
 * holding none of what the hosted seam leaves to the engine's isolate
 * (scripts/startup.ts): no component, and nothing that grows with the
 * library, so a species or a body plan added costs its startup nothing.
 * A Worker refused at upload for its startup (error 10021) is caught
 * here first, by what its script came to hold, and the deploy's dry run
 * measures the startup itself.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suite, test } from "node:test";
import { build } from "esbuild";
import type { Plugin } from "esbuild";
import type { Metafile } from "../scripts/startup.ts";
import {
  SCENE_BUDGET_KIB,
  SCRIPT_BUDGET_KIB,
  groupOf,
  scriptProblems,
} from "../scripts/startup.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

/** A module's source, by its path in the metafile. */
const read = (input: string) =>
  fs.readFileSync(path.resolve(root, input), "utf8");

/**
 * The Worker bundled as wrangler bundles it, its Data and Text modules
 * left out, and its script's text.
 */
async function bundled(
  plugins: Plugin[] = [],
): Promise<{ meta: Metafile; script: string }> {
  const r = await build({
    absWorkingDir: root,
    entryPoints: ["src/worker.ts"],
    bundle: true,
    write: false,
    outdir: "out",
    metafile: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"],
    keepNames: true,
    external: [
      "cloudflare:*",
      "node:*",
      "*.isolate.js",
      "*.wasm.bin",
      "*.modules.bin",
      "*.ttf",
      "*.otf",
      "*.woff2",
      "*.sql",
      "*.txt",
      "*.svg",
    ],
    plugins,
    logLevel: "silent",
  });
  const script = r.outputFiles.find((f) => f.path.endsWith(".js"))!;
  return { meta: r.metafile, script: script.text };
}

/**
 * The catalog as it will be: every source the scene has, and `n` more,
 * as each species landed brings its own.
 */
function moreSources(n: number): Plugin {
  return {
    name: "more-sources",
    setup(b) {
      b.onLoad({ filter: /scene\/src\/sources\.ts$/ }, (args) => {
        const code = fs.readFileSync(args.path, "utf8");
        const more = Array.from(
          { length: n },
          (_, i) =>
            `  later_${i}: { id: "later_${i}", title: "A later species' monograph ${i}", by: "Its authors, ${1900 + (i % 120)}", url: "https://example.org/${i}", license: "facts cited", note: "a later species measured" },`,
        ).join("\n");
        const end = code.lastIndexOf("};");
        return {
          contents: `${code.slice(0, end)}${more}\n${code.slice(end)}`,
          loader: "ts",
        };
      });
    },
  };
}

/** A metafile of a script made of the given modules, each importing the next. */
function made(modules: Record<string, number>): Metafile {
  const names = Object.keys(modules);
  return {
    inputs: Object.fromEntries(
      names.map((n, i) => [
        n,
        {
          imports:
            i + 1 < names.length
              ? [{ path: names[i + 1]!, kind: "import-statement" }]
              : [],
        },
      ]),
    ),
    outputs: {
      "worker.js": {
        bytes: Object.values(modules).reduce((a, b) => a + b, 0),
        entryPoint: names[0]!,
        inputs: Object.fromEntries(
          names.map((n) => [n, { bytesInOutput: modules[n]! }]),
        ),
      },
    },
  };
}

void suite("vizmode-mcp's script", () => {
  void test("is within its budgets, and holds no component, evaluator, fontkit or MathJax", async () => {
    assert.deepEqual(scriptProblems((await bundled()).meta, read), []);
  });

  void test("is the same however many species the catalog has", async () => {
    const now = await bundled();
    const later = await bundled([moreSources(2000)]);
    assert.equal(later.script.length, now.script.length);
  });

  void test("names a component that came in, and the imports that brought it", () => {
    const sources: Record<string, string> = {
      "src/worker.ts": "",
      "../scene/src/fold.ts": `export { partShares } from "./atlas.ts";`,
      "../scene/src/atlas.ts": `export const Anatomy = component({ props, render });`,
    };
    const problems = scriptProblems(
      made({
        "src/worker.ts": 1000,
        "../scene/src/fold.ts": 1000,
        "../scene/src/atlas.ts": 1000,
      }),
      (input) => sources[input]!,
    );
    assert.equal(problems.length, 1);
    assert.match(
      problems[0]!,
      /a component, which belong to the engine's isolate.*\n {2}src\/worker\.ts → scene\/src\/fold\.ts → scene\/src\/atlas\.ts$/s,
    );
  });

  void test("counts no module esbuild shook out to its empty wrapper", () => {
    const problems = scriptProblems(
      made({
        "src/worker.ts": 1000,
        "../scene/src/catalog.ts": 1000,
        "../scene/src/sources.ts": 90,
      }),
    );
    assert.deepEqual(problems, []);
    assert.match(
      scriptProblems(
        made({
          "src/worker.ts": 1000,
          "../scene/src/catalog.ts": 1000,
          "../scene/src/sources.ts": 1000,
        }),
      )[0] ?? "",
      /the catalog's sources.*grow with every species/,
    );
  });

  void test("names a standard library that came in, and the imports that brought it", () => {
    const problems = scriptProblems(
      made({
        "src/worker.ts": 1000,
        "../core/src/snapshot.ts": 1000,
        "../scene/src/index.ts": 1000,
        "../scene/src/std.ts": 1000,
      }),
    );
    assert.equal(problems.length, 2);
    assert.match(
      problems[0]!,
      /standard components.*imported by src\/worker\.ts → core\/src\/snapshot\.ts → scene\/src\/index\.ts → scene\/src\/std\.ts$/,
    );
    assert.match(problems[1]!, /the whole of `@vizmode\/scene`/);
  });

  void test("names fontkit, by its package, wherever pnpm put it", () => {
    const [problem] = scriptProblems(
      made({
        "src/worker.ts": 1000,
        "src/card/card-draw.ts": 1000,
        "../../node_modules/.pnpm/fontkit@3.0.0/node_modules/fontkit/dist/browser/index.js": 1000,
      }),
    );
    assert.match(
      problem ?? "",
      /fontkit.*card\/card-draw\.ts → fontkit\/dist\/browser\/index\.js$/,
    );
  });

  void test("says what grew when the script passes its budget", () => {
    const problems = scriptProblems(
      made({
        "src/worker.ts": 100_000,
        "../../node_modules/.pnpm/big@1.0.0/node_modules/big/index.js":
          SCRIPT_BUDGET_KIB * 1024,
      }),
    );
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /over its budget of \d+ KiB/);
    assert.match(problems[0]!, /\n {2}\s*\d+ KiB {2}big\n/);
  });

  void test("says which of the scene's modules passed its share", () => {
    const problems = scriptProblems(
      made({
        "src/worker.ts": 1000,
        "../scene/src/fold.ts": 1000,
        "../scene/src/gastropod.ts": SCENE_BUDGET_KIB * 1024,
      }),
    );
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /scene's share/);
    assert.match(problems[0]!, /scene\/src\/gastropod\.ts/);
  });

  void test("groups modules by workspace package or npm package", () => {
    assert.equal(groupOf("src/service.ts"), "its own src/");
    assert.equal(groupOf("../core/src/session.ts"), "@vizmode/core");
    assert.equal(
      groupOf(
        "../../node_modules/.pnpm/@anthropic-ai+sdk@1.20.0_zod@4.6.7/node_modules/@anthropic-ai/sdk/client.mjs",
      ),
      "@anthropic-ai/sdk",
    );
  });
});
