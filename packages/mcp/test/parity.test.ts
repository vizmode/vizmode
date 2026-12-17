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
 * The engine half needs `pnpm build`.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, suite, test } from "node:test";
import { transform } from "esbuild";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { runCall } from "@vizmode/core";
import { loadShaper } from "@vizmode/host-local";
import type { Beat } from "@vizmode/scene";
import { EMPTY_SCENE, STANDARD_COMPONENTS, foldBeat } from "@vizmode/scene";
import { Harness } from "../scripts/client.ts";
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

      before(async () => {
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
        await server?.close();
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
        });
      }
    },
  );
});
