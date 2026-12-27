/**
 * Every player carries the forms any story draws with, and loads the
 * code of a drawing for the stories that draw it (#244). This divides
 * the standard library as the build does and checks that each drawing,
 * loaded alone with the chunks it is said to need, draws just what it
 * draws where the whole library is imported; that a player holds no
 * drawing's module; and that a story's drawings and credits are found
 * from the story. A component added to the standard library is covered
 * with nothing written here.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { before, suite, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import type {
  Component,
  DrawingLoader,
  DrawingTable,
  Frame,
  Library,
  Scene,
} from "@vizmode/scene";
import {
  ASSET_PROPS,
  PendingError,
  SOURCES,
  STANDARD_COMPONENTS,
  drawingsOf,
  evaluateScene,
  formatIssue,
  lazyComponent,
  storyFamilies,
} from "@vizmode/scene";
import { build } from "vite";
import { tempDir } from "../../host-local/test/temp.ts";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { DrawingPlan } from "../scripts/drawings.ts";
import {
  buildCredits,
  buildDrawings,
  planDrawings,
  playerModules,
  playerPlugin,
} from "../scripts/drawings.ts";
import type { SceneModules } from "../src/chunks/drawings.ts";
import { creditLoader, drawingLoader } from "../src/chunks/drawings.ts";
import { SCENE_MODULES, chunkGlobal } from "../src/chunks/parts.ts";

const viewer = fileURLToPath(new URL("..", import.meta.url));
const scene = fileURLToPath(new URL("../../scene/src/", import.meta.url));
const shaper = await testShaper();

let plan: DrawingPlan;
let code: ReadonlyMap<string, string>;
let table: DrawingTable;
/** The player's modules, each with only the exports the chunks take. */
const lent: SceneModules = {};

/** A chunk's script run as a player's page runs it, and what it left. */
function run<T>(modules: SceneModules): (f: string, b: ArrayBuffer) => T {
  return (family, bytes) => {
    const g = globalThis as unknown as Record<string, unknown>;
    g[SCENE_MODULES] = modules;
    vm.runInThisContext(new TextDecoder().decode(bytes), {
      filename: `${family}.js`,
    });
    return g[chunkGlobal(family)] as T;
  };
}

const bytesOf = (text: string): ArrayBuffer =>
  new TextEncoder().encode(text).buffer;

/**
 * The standard library as a player that has loaded nothing holds it,
 * which can load only the chunks of `name`: any other it asks for fails.
 */
function playerLibrary(name: string): { library: Library; asked: Set<string> } {
  const allowed = new Set(table.drawings[name] ?? []);
  const asked = new Set<string>();
  const modules: SceneModules = { ...lent };
  const load = drawingLoader(
    table,
    modules,
    (family) => {
      asked.add(family);
      return allowed.has(family)
        ? Promise.resolve(bytesOf(code.get(family)!))
        : Promise.reject(
            new Error(`${name} is not said to need the chunk ${family}`),
          );
    },
    (family, bytes) => run<never>(modules)(family, bytes),
  );
  const library = new Map<string, Component>(STANDARD_COMPONENTS);
  for (const [drawing, standIn] of Object.entries(plan.standIns)) {
    const make = vm.runInThisContext(
      `(lazyComponent, loadDrawing) => ${standIn}`,
    ) as (lazy: typeof lazyComponent, load: DrawingLoader) => Component;
    library.set(drawing, make(lazyComponent, load));
  }
  return { library, asked };
}

const one = (use: string): Scene => ({
  name: "t",
  nodes: [{ id: "n", use, props: {} }],
  params: {},
  camera: {},
});

/** What a frame shows and says, as data. */
const seen = (f: Frame) =>
  JSON.stringify({ marks: f.marks, issues: f.issues.map(formatIssue) });

/** Draws `name` with `library`, or gives what the picture waits for. */
function draw(name: string, library: Library): Frame | Promise<unknown> {
  try {
    const f = evaluateScene(one(name), library, shaper, { lint: false });
    return f.pending ?? f;
  } catch (err) {
    // As the player takes it (player.ts).
    if (err instanceof PendingError) {
      return err.ready;
    }
    throw err;
  }
}

/** Draws until nothing in the picture is on its way. */
async function drawn(name: string, library: Library): Promise<Frame> {
  for (let i = 0; i < 6; i++) {
    const f = draw(name, library);
    if (!(f instanceof Promise)) {
      return f;
    }
    await f;
  }
  throw new Error("the picture never came");
}

before(async () => {
  plan = await planDrawings();
  const credits = buildCredits(SOURCES);
  code = new Map([...(await buildDrawings(plan)), ...credits.chunks]);
  table = { drawings: plan.drawings, sources: credits.count };
  for (const [file, names] of plan.kit) {
    const module = (await import(path.join(scene, file))) as Record<
      string,
      unknown
    >;
    lent[file] =
      names === "*"
        ? module
        : Object.fromEntries([...names].map((n) => [n, module[n]]));
  }
});

void suite("the drawings' chunks", () => {
  void test("each drawing, loaded alone, draws what it draws where the whole library is", async () => {
    const drawings = Object.keys(table.drawings);
    assert.ok(drawings.length > 100, `${drawings.length} drawings`);
    assert.deepEqual(Object.keys(plan.standIns).sort(), drawings);
    for (const name of drawings) {
      const { library, asked } = playerLibrary(name);
      assert.ok(
        draw(name, library) instanceof Promise,
        `${name} waits for its code`,
      );
      const got = await drawn(name, library);
      const want = await drawn(name, STANDARD_COMPONENTS);
      // Not deepEqual, which would print two whole pictures.
      assert.ok(
        seen(got) === seen(want),
        `${name} draws otherwise from its chunks: ${got.issues.map(formatIssue).join("; ").slice(0, 300)}`,
      );
      assert.ok(asked.size > 0);
    }
  });

  void test("no other component asks for a chunk", async () => {
    for (const name of STANDARD_COMPONENTS.keys()) {
      if (Object.hasOwn(table.drawings, name)) {
        continue;
      }
      const { library, asked } = playerLibrary(name);
      void draw(name, library);
      assert.deepEqual([...asked], [], `${name} draws with no drawing's code`);
    }
  });

  void test("each holds modules no other does, after those it takes from, and lacks nothing it takes", () => {
    const held = plan.chunks.flatMap((c) => c.files);
    assert.equal(new Set(held).size, held.length);
    for (const file of held) {
      assert.ok(!plan.kit.has(file), `the player does not lend ${file}`);
    }
    for (const c of plan.chunks) {
      assert.match(c.family, /^drawing[a-z0-9]+$/);
    }
    for (const [file, names] of plan.kit) {
      for (const n of names === "*" ? [] : names) {
        assert.notEqual(lent[file]![n], undefined, `${file} has ${n}`);
      }
    }
  });

  void test("the same library divides the same way", async () => {
    const again = await planDrawings();
    assert.deepEqual(again.chunks, plan.chunks);
    assert.deepEqual(again.drawings, plan.drawings);
  });

  void test("a player as built loads a drawing's chunks by their names, checked, and draws it", async () => {
    const out = await tempDir("vizmode-player-");
    const chunks = new Map<string, string>();
    const manifest: Record<string, string> = {};
    for (const [family, text] of code) {
      const digest = createHash("sha256").update(text).digest("hex");
      manifest[family] = `${family}-${digest.slice(0, 16)}.js`;
      chunks.set(manifest[family], text);
    }
    await build({
      configFile: false,
      root: viewer,
      logLevel: "error",
      plugins: [playerPlugin(manifest, table, await playerModules(plan))],
      build: {
        outDir: out,
        target: "es2022",
        minify: true,
        lib: {
          entry: path.join(viewer, "test/player-parts.ts"),
          formats: ["es"],
          fileName: () => "player.mjs",
        },
      },
    });
    // A page's inline script runs as it is put in the page.
    const script = { textContent: "", remove: () => undefined };
    Object.assign(globalThis, {
      document: {
        createElement: () => script,
        head: {
          appendChild: () => {
            vm.runInThisContext(script.textContent);
          },
        },
      },
    });
    const player = (await import(
      pathToFileURL(path.join(out, "player.mjs")).href
    )) as typeof import("./player-parts.ts");
    const asked: string[] = [];
    let damaged = true;
    player.chunksFrom((file) => {
      asked.push(file);
      const text = chunks.get(file)!;
      return Promise.resolve(bytesOf(damaged ? `${text};` : text));
    });
    const drawAnnelid = () =>
      player.evaluateScene(one("Annelid"), player.STANDARD_COMPONENTS, shaper, {
        lint: false,
      });
    assert.deepEqual(asked, [], "nothing is loaded until it is drawn");
    await assert.rejects(drawAnnelid().pending!, /arrived damaged/);
    assert.match(
      formatIssue(drawAnnelid().issues[0]!),
      /the code of Annelid did not load/,
    );
    damaged = false;
    player.retryOthers();
    await drawAnnelid().pending;
    assert.equal(
      seen(drawAnnelid()),
      seen(await drawn("Annelid", STANDARD_COMPONENTS)),
    );
    const wanted = table.drawings["Annelid"]!.map((f) => manifest[f]!);
    assert.deepEqual(new Set(asked), new Set(wanted));
    const owed = Object.keys(SOURCES).slice(0, 3);
    assert.deepEqual(
      await player.credits(owed),
      Object.fromEntries(owed.map((id) => [id, SOURCES[id]])),
    );
  });

  void test("a player holds no drawing's module, and no source's credit", async () => {
    const result = await build({
      configFile: false,
      root: viewer,
      logLevel: "error",
      define: { __VIZMODE_BUILD__: '"test"' },
      plugins: [playerPlugin({}, table, await playerModules(plan))],
      build: {
        write: false,
        minify: false,
        target: "es2022",
        rollupOptions: { input: path.join(viewer, "src/player.ts") },
      },
    });
    const [output] = Array.isArray(result) ? result : [result];
    assert.ok(output !== undefined && "output" in output);
    const modules = new Set(
      output.output.flatMap((o) =>
        o.type === "chunk"
          ? Object.entries(o.modules)
              .filter(([, m]) => m.renderedLength > 0)
              .map(([id]) => path.relative(scene, id))
          : [],
      ),
    );
    assert.ok(modules.has("std.ts") && modules.has("evaluate.ts"));
    const held = plan.chunks
      .flatMap((c) => c.files)
      .filter((f) => modules.has(f));
    assert.deepEqual(held, []);
    assert.ok(!modules.has("sources.ts"), "the sources stay on the server");
  });
});

void suite("what a story needs", () => {
  const none = { libraries: [] };
  const using = (use: string, props = {}) => ({
    script: [{ add: { id: "n", use, props } }],
  });

  void test("the drawings its nodes use, for every component", () => {
    const names = Object.keys(table.drawings);
    for (const name of STANDARD_COMPONENTS.keys()) {
      assert.deepEqual(
        drawingsOf({ beats: [using(name)], ...none }, names),
        Object.hasOwn(table.drawings, name) ? [name] : [],
      );
    }
    // Said, or labeled, it is not drawn.
    assert.deepEqual(
      drawingsOf(
        { beats: [{ script: [{ say: "Plant" }, using("Text")] }], ...none },
        names,
      ),
      [],
    );
  });

  void test("those its own components draw with, however the code quotes them, and those its beats name to them", () => {
    const names = ["Cell", "Fish", "Map", "Plant", "Virus"];
    const compiled = {
      Pond: `const kinds=["Fish","Plant"];return use('Cell',{}).concat(use(\`Map\`))`,
    };
    assert.deepEqual(
      drawingsOf(
        {
          beats: [using("Pond", { with: "Virus" })],
          libraries: [{ compiled }],
        },
        names,
      ),
      names,
    );
  });

  void test("every asset of the catalog: the drawing that draws it, and the credits it owes", async () => {
    const dir = new URL("../../scene/rigs/species/", import.meta.url);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
    assert.ok(files.length > 100);
    const credits = creditLoader(
      table,
      (family) => Promise.resolve(bytesOf(code.get(family)!)),
      run({}),
    );
    for (const file of files) {
      const asset = JSON.parse(fs.readFileSync(new URL(file, dir), "utf8")) as {
        sources: { id: string }[];
        body: { plan: string };
      };
      const name = file.replace(/\.json$/, "");
      const { plan: use } = asset.body;
      const sources = asset.sources.map((s) => s.id);
      const families = storyFamilies(
        {
          beats: [
            {
              beat: using(use, { [ASSET_PROPS[use]!]: name }),
              assets: { [name]: { version: "0123456789abcdef", sources } },
            },
          ],
          ...none,
        },
        table,
      );
      for (const f of table.drawings[use] ?? []) {
        assert.ok(families.includes(f), `${name} needs ${f}`);
      }
      const known = await credits(sources);
      for (const id of sources) {
        assert.deepEqual(known[id], SOURCES[id], `${name} owes ${id}`);
      }
      assert.ok(families.every((f) => code.has(f)));
    }
    assert.deepEqual(await credits(["no-such-source"]), {});
  });
});

void suite("loading a drawing", () => {
  const tiny: DrawingTable = {
    drawings: { A: ["common", "a"], B: ["common", "b"] },
    sources: 1,
  };
  const chunk = (family: string, body: string) =>
    bytesOf(`var ${chunkGlobal(family)}={modules:{${body}}}`);

  void test("gets each chunk once, runs each after those it takes from, and tries again one that failed", async () => {
    const got: string[] = [];
    let down = true;
    const modules: SceneModules = {};
    const load = drawingLoader(
      tiny,
      modules,
      (family) => {
        got.push(family);
        return family === "b" && down
          ? Promise.reject(new Error("no connection"))
          : Promise.resolve(
              family === "common"
                ? chunk(family, `"c.ts":{n:1}`)
                : chunk(
                    family,
                    `"${family}.ts":{It:globalThis.${SCENE_MODULES}["c.ts"].n+"${family}"}`,
                  ),
            );
      },
      (family, bytes) => run<never>(modules)(family, bytes),
    );
    const [a, b] = await Promise.allSettled([
      load("A", "a.ts", "It"),
      load("B", "b.ts", "It"),
    ]);
    assert.equal(a.status === "fulfilled" && a.value, "1a");
    assert.equal(b.status, "rejected");
    assert.deepEqual(got.sort(), ["a", "b", "common"]);
    down = false;
    assert.equal(await load("B", "b.ts", "It"), "1b");
    assert.deepEqual(got.sort(), ["a", "b", "b", "common"]);
    await assert.rejects(load("C", "c.ts", "It"), /no drawing C/);
    await assert.rejects(load("A", "a.ts", "Other"), /does not hold it/);
  });
});
