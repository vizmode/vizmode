/**
 * One picture, two runtimes: a beat checked and drawn in Node, as the
 * local host does, and in the engine's isolate under workerd, as the
 * hosted service does, must give the same answers and the same SVG,
 * byte for byte. Hosting wraps the core and never forks it, and a
 * picture that differs between the two is such a fork, whatever its
 * cause. The first one found was the last bit of a sine: Node and
 * workerd compute Math's transcendental functions differently, so the
 * scene computes them itself (scene/src/libm.ts), and this suite holds
 * it to that (notebooks/ci.md, "2026-12-17: one picture, two
 * runtimes"). scripts/parity.ts does the same over every story on disk.
 *
 * The engine half runs what `pnpm build` wrote to dist/, and first
 * builds it again in memory to check that dist/ holds what these
 * sources build to: compared with stale isolates, a beat would differ
 * for a reason that is no difference in the code. It checks rather than
 * writes, since other suites read dist/ while this one runs.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, suite, test } from "node:test";
import { transform } from "esbuild";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import type { Compiler, LibraryVersion } from "@vizmode/core";
import {
  compileLibrary,
  describeLibrary,
  runCall,
  withStandard,
} from "@vizmode/core";
import {
  EsbuildCompiler,
  ResvgRasterizer,
  VmLoader,
  loadShaper,
} from "@vizmode/host-local";
import type { Beat } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  LIBM,
  STANDARD_COMPONENTS,
  foldBeat,
} from "@vizmode/scene";
import { Harness } from "../scripts/client.ts";
import { engineModules, isolateCode } from "../scripts/isolate-options.ts";
import { built } from "./stack.ts";

const scene = fileURLToPath(new URL("../../scene/src/", import.meta.url));

/** Math's functions that Node and workerd may compute differently. */
const DIFFERING = [
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "exp",
  "expm1",
  "log",
  "log1p",
  "log2",
  "log10",
  "cbrt",
  "sinh",
  "cosh",
  "tanh",
  "pow",
];

/** Every module of the scene's, but libm.ts, by its path. */
function sceneModules(dir = scene): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      return sceneModules(p);
    }
    return e.name.endsWith(".ts") &&
      !e.name.endsWith(".d.ts") &&
      e.name !== "libm.ts"
      ? [p]
      : [];
  });
}

/**
 * Beats of what a sine's last bit has moved. The first is the snake
 * whose scale it moved: with Math's sine, cosine and arctangent, Node
 * and workerd draw one corner of a scale 0.7 px apart (`C662.56 359.69`
 * and `C662.81 360.05`). The second holds forms that lean on the other
 * functions, and a formula, whose expressions call them too.
 */
const BEATS = [
  {
    script: [
      { say: "A snake." },
      { add: [{ id: "snake", use: "Serpent", props: {} }] },
    ],
  },
  {
    script: [
      { say: "Some forms." },
      {
        add: [
          { id: "helix", use: "Helix", props: {} },
          { id: "fish", use: "Fish", props: {} },
          { id: "plant", use: "Plant", props: {} },
          { id: "cephalopod", use: "Cephalopod", props: {} },
          {
            id: "plot",
            use: "Plot",
            props: { f: "sin(x) * exp(-x / 4) + abs(x) ^ 1.5 / 9" },
          },
          { id: "eq", use: "Math", props: { tex: "e^{i\\pi} + 1 = 0" } },
          {
            id: "grid",
            use: "Grid",
            props: {
              items: ["helix", "fish", "plant", "cephalopod", "plot", "eq"],
              columns: 3,
            },
          },
        ],
      },
    ],
  },
] as unknown as Beat[];

/**
 * A person's component that computes a power with ** and **=, on a
 * value V8's pow and the scene's round to neighbors, and refuses to
 * draw unless both give the scene's. Its triangle's corner is the
 * power's last bit made wide, so a different bit is a different SVG.
 */
const POWER = `import { component, z, polygon } from "vizmode";
export default component({
  props: z.object({ want: z.number() }),
  render: (p) => {
    const e = 2.5;
    const box = { v: 1049 / 997 };
    box.v **= e;
    const v = (1049 / 997) ** e;
    if (v !== p.want || box.v !== p.want) {
      throw new Error("the power gave " + v + " and " + box.v + ", not " + p.want);
    }
    const bit = (v - 1.13553578416883) * 1e15;
    return polygon([[0, 0], [bit, 0], [0, 1]], { key: "t", fill: "teal" });
  },
});`;

/**
 * Fails, naming the command, unless the isolates in dist/ that this
 * suite runs, the engine, the rasterizer and the compiler, are what
 * these sources build to now.
 */
async function assertBuildCurrent(): Promise<void> {
  const dist = new URL("../dist/", import.meta.url);
  const now = {
    "engine.modules.bin": await engineModules(),
    "raster.isolate.js": await isolateCode("src/raster/entry.ts"),
    "compiler.isolate.js": await isolateCode("src/compiler/entry.ts"),
    "reviewer.isolate.js": await isolateCode("src/reviewer/entry.ts"),
  };
  const stale = Object.entries(now)
    .filter(([file, code]) => {
      const built = fs.readFileSync(new URL(file, dist));
      const bytes =
        typeof code === "string"
          ? Buffer.from(code, "utf8")
          : Buffer.from(code);
      return !built.equals(bytes);
    })
    .map(([file]) => `dist/${file}`);
  assert.deepEqual(
    stale,
    [],
    `${stale.join(", ")} in packages/mcp is not what its sources build to now: it is stale, and this suite would compare these sources with other code; run \`pnpm build\` (or \`pnpm --filter @vizmode/mcp build\`) and run it again`,
  );
}

/** The hosted compiler, Sucrase in its isolate, as the service compiles. */
function hostedCompiler(harness: Harness): Compiler {
  return {
    compile: async (name, source) => (await harness.compile(name, source)).out,
  };
}

void suite("one picture, two runtimes", () => {
  void test("the scene computes no transcendental function with Math's or **", async () => {
    const define = Object.fromEntries(
      DIFFERING.map((f) => [`Math.${f}`, `__MATH_${f}__`]),
    );
    const found: string[] = [];
    for (const file of sceneModules()) {
      const { code } = await transform(fs.readFileSync(file, "utf8"), {
        loader: "ts",
        define,
        // ** lowered to esbuild's __pow helper, so that it shows.
        supported: { "exponent-operator": false },
      });
      for (const m of new Set(code.match(/__MATH_\w+__|__pow\(/g))) {
        found.push(
          `${path.relative(scene, file)}: ${m === "__pow(" ? "**" : `Math.${m.slice(7, -2)}`}`,
        );
      }
    }
    assert.deepEqual(
      found,
      [],
      `the scene computes these with the runtime's math, which Node and workerd round differently; use libm.ts's (libm.sin, libm.pow for **):\n${found.join("\n")}`,
    );
  });

  void suite(
    "a beat checked and drawn in Node and in workerd",
    { skip: !built && "run pnpm build first" },
    () => {
      let server: TestHarness;
      let harness: Harness;
      const rasterizer = new ResvgRasterizer();

      before(async () => {
        await assertBuildCurrent();
        server = createTestHarness({
          workers: [
            {
              configPath: new URL("../wrangler.harness.jsonc", import.meta.url),
            },
          ],
        });
        harness = new Harness((await server.listen()).url.origin);
      });

      after(async () => {
        rasterizer.close();
        await server?.close();
      });

      void test("describes the library as Node does, on a new isolate, loading no body plan", async () => {
        const fresh = `manifest-${Date.now()}`;
        const { out } = await harness.engine<{ manifest: unknown }>(
          "manifest",
          {},
          { version: 0 },
          fresh,
        );
        assert.deepEqual(
          out.manifest,
          JSON.parse(JSON.stringify(describeLibrary(STANDARD_COMPONENTS))),
        );
        const loaded = async () =>
          (
            await harness.engine<{ loaded: string[] }>(
              "ping",
              {},
              undefined,
              fresh,
            )
          ).out.loaded;
        assert.deepEqual(await loaded(), [], "the manifest loaded no plan");
        // A plan a beat draws is loaded then, and only it.
        const fish = foldBeat(
          EMPTY_SCENE,
          {
            script: [
              { say: "A fish." },
              { add: [{ id: "f", use: "Fish", props: {} }] },
            ],
          },
          STANDARD_COMPONENTS,
        );
        await harness.engine(
          "draw",
          {},
          { tiles: [{ state: fish.end, library: 0 }], width: 640 },
          fresh,
        );
        assert.deepEqual(await loaded(), ["Fish"]);
      });

      void test("rasterizes to the same PNG, byte for byte, an edge resvg's native build draws otherwise", async () => {
        // A straight segment written as a cubic, as the scene writes a
        // polygon's sides, stroked: resvg 2.6.2's native build on Arm
        // covers six of its edge pixels a step differently from its
        // WebAssembly build. The local host draws with the latter.
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#191919"/><path d="M448 504.93C378.67 384.84 309.33 264.76 240 144.67" fill="none" stroke="#9cc9f2" stroke-width="3.2"/></svg>`;
        const local = await rasterizer.png(svg);
        const hosted = (await harness.png(svg)).png;
        assert.ok(Buffer.from(local).equals(Buffer.from(hosted)));
      });

      void test("a component's ** is the scene's pow, compiled either way and run in either runtime", async () => {
        const want = LIBM.pow(1049 / 997, 2.5);
        assert.notEqual(
          (1049 / 997) ** 2.5,
          want,
          "V8 and the scene round this power alike now; choose another",
        );
        const compile = async (compiler: Compiler): Promise<LibraryVersion> => {
          const out = await compileLibrary(
            { Power: POWER },
            undefined,
            compiler,
            STANDARD_COMPONENTS,
          );
          assert.ok("version" in out, JSON.stringify(out));
          return { ...out.version, version: 1 };
        };
        const local = await compile(new EsbuildCompiler());
        const hosted = await compile(hostedCompiler(harness));
        for (const v of [local, hosted]) {
          assert.doesNotMatch(v.compiled.Power!, /\*\*/);
        }
        const own = withStandard(
          new VmLoader().load(new Map(Object.entries(local.compiled))),
        );
        const beat = {
          script: [
            { say: "A power." },
            { add: [{ id: "p", use: "Power", props: { want } }] },
          ],
        } as unknown as Beat;
        const folded = foldBeat(EMPTY_SCENE, beat, own);
        const library = (n: number) => (n === 1 ? own : STANDARD_COMPONENTS);
        const check = { folded, library: 1, inMotion: "warning" } as const;
        const draw = {
          tiles: [{ state: folded.end, library: 1 }],
          width: 1280,
        };
        const here = await runCall("validate", check, library, loadShaper);
        assert.deepEqual(here.errors, []);
        const drawn = await runCall("draw", draw, library, loadShaper);
        // The service's way: Sucrase's code, in the engine's isolate.
        const versions = { 1: hosted.compiled };
        const there = (await harness.engine("validate", versions, check)).out;
        assert.deepEqual(there, JSON.parse(JSON.stringify(here)));
        const remote = (
          await harness.engine<{ svg: string }>("draw", versions, draw)
        ).out;
        assert.equal(remote.svg, drawn.svg);
        // Stored before ** was lowered, the code is lowered as it loads.
        const raw = await new EsbuildCompiler().compile("Power", POWER);
        assert.ok("code" in raw);
        assert.match(raw.code, /\*\*/);
        const old = { 1: { Power: raw.code } };
        const loaded = (await harness.engine("validate", old, check)).out;
        assert.deepEqual(loaded, JSON.parse(JSON.stringify(here)));
        const oldHere = withStandard(
          new VmLoader().load(new Map(Object.entries(old[1]))),
        );
        const oldDrawn = await runCall("draw", draw, () => oldHere, loadShaper);
        assert.equal(oldDrawn.svg, drawn.svg);
      });

      for (const [i, beat] of BEATS.entries()) {
        void test(`gives the same checks and the same SVG for beat ${i + 1}, byte for byte`, async () => {
          const folded = foldBeat(EMPTY_SCENE, beat, STANDARD_COMPONENTS);
          const library = () => STANDARD_COMPONENTS;
          const check = { folded, library: 0, inMotion: "warning" } as const;
          const here = await runCall("validate", check, library, loadShaper);
          const there = (await harness.engine("validate", {}, check)).out;
          assert.deepEqual(here.errors, []);
          assert.deepEqual(there, JSON.parse(JSON.stringify(here)));
          const draw = {
            tiles: [{ state: folded.end, library: 0 }],
            width: 1280,
          };
          const drawn = await runCall("draw", draw, library, loadShaper);
          const remote = (
            await harness.engine<{ svg: string }>("draw", {}, draw)
          ).out;
          assert.ok(drawn.svg.length > 10_000, "the beat draws its forms");
          if (remote.svg !== drawn.svg) {
            let at = 0;
            while (drawn.svg[at] === remote.svg[at]) {
              at++;
            }
            assert.fail(
              `the SVGs differ from byte ${at}: Node …${drawn.svg.slice(at - 80, at + 80)}… workerd …${remote.svg.slice(at - 80, at + 80)}…`,
            );
          }
          // And the picture the model is given, local and hosted.
          const local = await rasterizer.png(drawn.svg);
          const hosted = (await harness.png(remote.svg)).png;
          assert.ok(
            Buffer.from(local).equals(Buffer.from(hosted)),
            "the PNGs differ",
          );
        });
      }
    },
  );
});
