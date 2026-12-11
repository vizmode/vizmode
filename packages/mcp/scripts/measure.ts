/**
 * The measurements step 9 starts from: what the engine, rasterizer and
 * compiler isolates cost in workerd, in memory against the 128 MB an
 * isolate may use, in cold start against the 1 s a Worker may take to
 * start, and in time per job.
 *
 * Memory is read from workerd's inspector (inspect.ts): the V8 heap in
 * use, before and after a full collection, the heap committed, which
 * stays near the peak it grew to, and ArrayBuffer and WebAssembly
 * memory, which the limit also counts. workerd enforces no memory limit
 * of its own, so the limit is held up against these numbers rather than
 * hit.
 *
 * Run `pnpm build` in this package and `pnpm harness` first, then
 *   node scripts/measure.ts [--harness http://localhost:8799] [--json out.json]
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import type { Engine, Host, Libraries, SessionRecord } from "@vizmode/core";
import { compileLibrary } from "@vizmode/core";
import { localHost, loadShaper } from "@vizmode/host-local";
import {
  EMPTY_SCENE,
  FONT_FILES,
  STANDARD_COMPONENTS,
  foldBeat,
  isDataName,
} from "@vizmode/scene";
import type { Shaper } from "@vizmode/scene";
import { Harness } from "./client.ts";
import type { Heap, Target } from "./inspect.ts";
import { findInspector, heapOf, mb, targets, usageOf } from "./inspect.ts";
import type { Copies } from "./stories.ts";
import {
  HEAVY,
  SvgCapture,
  copyStories,
  openStory,
  readRecord,
  runnableVersions,
} from "./stories.ts";

const { values } = parseArgs({
  options: {
    harness: { type: "string", default: "http://localhost:8799" },
    json: { type: "string" },
    // The budget phase over this story alone.
    only: { type: "string" },
    // Which parts to run, comma-separated; all by default.
    phases: {
      type: "string",
      default: "sizes,cold,rest,stories,combined,compile",
    },
  },
});
const wants = (phase: string) => values.phases.split(",").includes(phase);

const root = fileURLToPath(new URL("..", import.meta.url));
const harness = new Harness(values.harness);
const shaper = await loadShaper();
const base = await findInspector("vizmode-harness");
if (base === undefined) {
  throw new Error("no workerd inspector found; is wrangler dev running?");
}
const run = Date.now().toString(36);
const report: Record<string, unknown> = {};

/** The isolate whose id ends with `-${name}`, or the harness itself. */
async function heap(name: string): Promise<Heap> {
  return heapOf(await target(name));
}

async function target(name: string): Promise<Target> {
  // An isolate can take a moment to appear in the inspector's list.
  for (let tries = 0; tries < 10; tries++) {
    const list = await targets(base!);
    const found: Target | undefined =
      name === "harness"
        ? list.find((t) => t.id.startsWith("core:user:"))
        : list.find(
            (t) => t.id.startsWith("LOADER:") && t.id.endsWith(`-${name}`),
          );
    if (found !== undefined) {
      return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`no isolate named ${name}`);
}

function line(label: string, h: Heap): string {
  return `${label.padEnd(34)} used ${mb(h.before.used).padStart(6)} → ${mb(h.after.used).padStart(6)} MB after GC; committed ${mb(h.before.total).padStart(6)} MB; buffers ${mb(h.after.backing).padStart(5)} MB`;
}

function stats(xs: readonly number[]): {
  median: number;
  max: number;
  n: number;
} {
  const s = [...xs].sort((a, b) => a - b);
  return {
    median: Math.round(s[Math.floor(s.length / 2)] ?? NaN),
    max: Math.round(s.at(-1) ?? NaN),
    n: s.length,
  };
}

// --- Bundle sizes ---------------------------------------------------
if (wants("sizes")) {
  const sizes: Record<string, { bytes: number; gzip: number }> = {};
  for (const f of await fs.readdir(path.join(root, "dist"))) {
    if (!/\.(js|bin)$/.test(f)) {
      // The viewer's assets and the build's digests, not isolates.
      continue;
    }
    const bytes = await fs.readFile(path.join(root, "dist", f));
    sizes[f] = { bytes: bytes.length, gzip: gzipSync(bytes).length };
  }
  let fontBytes = 0;
  for (const file of Object.values(FONT_FILES)) {
    fontBytes += (await fs.stat(path.join(root, "../scene/fonts", file))).size;
  }
  sizes["fonts (9 faces)"] = { bytes: fontBytes, gzip: NaN };
  console.log("Bundles");
  for (const [f, s] of Object.entries(sizes)) {
    console.log(
      `  ${f.padEnd(24)} ${mb(s.bytes).padStart(6)} MiB${Number.isNaN(s.gzip) ? "" : `, ${mb(s.gzip)} MiB gzipped`}`,
    );
  }
  report.sizes = sizes;
}

// --- Cold starts ------------------------------------------------------
const tiny =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36" fill="#246"/></svg>';
const source = `import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().default(1) }),
  render: (p: { r: number }) => circle({ r: p.r }),
});`;
if (wants("cold")) {
  console.log(
    "\nCold starts (5 new isolates each; ms as the harness saw the call)",
  );
  const cold: Record<string, number[]> = {
    "engine ping": [],
    "engine warm": [],
    "engine second ping": [],
    "core probe ping": [],
    "raster first png": [],
    "raster second png": [],
    "compiler first": [],
    "compiler second": [],
  };
  for (let i = 0; i < 5; i++) {
    const t = `${run}-cold${i}`;
    cold["engine ping"]!.push(
      (await harness.engine("ping", {}, undefined, t)).timing.inner,
    );
    cold["engine second ping"]!.push(
      (await harness.engine("ping", {}, undefined, t)).timing.inner,
    );
    cold["engine warm"]!.push(
      (await harness.engine("warm", {}, undefined, t)).timing.inner,
    );
    cold["core probe ping"]!.push((await harness.probe(t)).inner);
    cold["raster first png"]!.push((await harness.png(tiny, t)).timing.inner);
    cold["raster second png"]!.push((await harness.png(tiny, t)).timing.inner);
    cold["compiler first"]!.push(
      (await harness.compile("A", source, t)).timing.inner,
    );
    cold["compiler second"]!.push(
      (await harness.compile("A", source, t)).timing.inner,
    );
  }
  for (const [k, xs] of Object.entries(cold)) {
    console.log(
      `  ${k.padEnd(20)} ${xs.map((x) => String(x).padStart(4)).join(" ")}`,
    );
  }
  report.cold = cold;
}

// --- Isolates at rest ---------------------------------------------------
if (wants("rest")) {
  console.log("\nIsolates at rest");
  const rest: Record<string, Heap> = {};
  let tinyWasm = 0;
  {
    const t = `${run}-rest`;
    await harness.engine("ping", {}, undefined, `${t}-loaded`);
    rest["engine, loaded"] = await heap(`${t}-loaded`);
    await harness.engine("warm", {}, undefined, `${t}-warm`);
    rest["engine, shaper made"] = await heap(`${t}-warm`);
    await harness.probe(`${t}-probe`);
    rest["core probe (a DO importing core)"] = await heap(`${t}-probe`);
    await harness.png(tiny, `${t}-raster`);
    rest["raster, one tiny png"] = await heap(`${t}-raster`);
    tinyWasm = await harness.rasterMemory(`${t}-raster`);
    await harness.compile("A", source, `${t}-compiler`);
    rest["compiler, one compile"] = await heap(`${t}-compiler`);
    rest["harness (holds the code it loads)"] = await heap("harness");
  }
  for (const [k, h] of Object.entries(rest)) {
    console.log(`  ${line(k, h)}`);
  }
  console.log(
    `  resvg's WebAssembly memory after one tiny png: ${mb(tinyWasm)} MB`,
  );
  report.rest = { ...rest, tinyWasm };
}

// --- The heavy stories, each in its own engine isolate ---------------
const copies = await copyStories();
try {
  if (wants("stories")) {
    console.log("\nThe heavy stories, each in its own engine isolate");
    const stories: Record<string, unknown> = {};
    const rasterName = `${run}-raster`;
    const rasterHeaps: Record<string, Heap> = {};
    const rasterWasm: Record<string, number> = {};
    const rasterMs: { frame: number[]; sheet: number[] } = {
      frame: [],
      sheet: [],
    };
    for (const [id, name] of Object.entries(HEAVY)) {
      const record = await readRecord(copies, id);
      const t = `${run}-${name.replace(/\W/g, "")}`;
      const engine = harness.engineFor({ fresh: t });
      const versions = await allVersions(copies, id, record, 0);
      const ping = await harness.engine("ping", versions, undefined, t);
      const loaded = await heap(t);
      const warm = await harness.engine("warm", versions, undefined, t);
      const warmed = await heap(t);
      const result = await runStory(
        copies,
        id,
        record,
        shaper,
        engine,
        t,
        rasterName,
        rasterMs,
      );
      const after = await heap(t);
      stories[name] = {
        beats: record.beats.length,
        versions: record.libraries.length,
        ping: ping.timing.inner,
        warm: warm.timing.inner,
        loaded,
        warmed,
        after,
        peak: result.peak,
        ms: result.ms,
        bytes: result.bytes,
      };
      console.log(
        `  ${name}: ${record.beats.length} beats, ${record.libraries.length} versions; cold ping ${ping.timing.inner} ms, warm ${warm.timing.inner} ms`,
      );
      console.log(`    ${line("loaded", loaded)}`);
      console.log(`    ${line("shaper made", warmed)}`);
      console.log(`    ${line("after every job", after)}`);
      console.log(
        `    ${"peak seen".padEnd(34)} used ${mb(result.peak.used)} MB + buffers ${mb(result.peak.backing)} MB; committed ${mb(result.peak.total)} MB`,
      );
      for (const [job, xs] of Object.entries(result.ms)) {
        const s = stats(xs);
        console.log(
          `    ${job.padEnd(18)} median ${String(s.median).padStart(5)} ms, max ${String(s.max).padStart(5)} ms (n=${s.n})`,
        );
      }
      console.log(
        `    largest validate request ${mb(result.bytes.validate)} MB, draw ${mb(result.bytes.draw)} MB`,
      );
      rasterHeaps[name] = await heap(rasterName);
      rasterWasm[name] = await harness.rasterMemory(rasterName);
    }
    report.stories = stories;
    console.log(
      "\nThe rasterizer isolate, after each story's frames and films",
    );
    for (const [k, h] of Object.entries(rasterHeaps)) {
      console.log(`  ${line(k, h)}; resvg memory ${mb(rasterWasm[k]!)} MB`);
    }
    for (const [k, xs] of Object.entries(rasterMs)) {
      const s = stats(xs);
      console.log(
        `  ${k.padEnd(8)} median ${s.median} ms, max ${s.max} ms (n=${s.n})`,
      );
    }
    report.raster = { heaps: rasterHeaps, wasm: rasterWasm, ms: rasterMs };
  }

  // --- All four in one isolate ---------------------------------------
  if (wants("combined")) {
    console.log("\nAll four stories in one engine isolate, one after another");
    const combined: Record<string, Heap> = {};
    {
      const t = `${run}-combined`;
      const offsets = new Map<string, number>();
      let union: Record<number, Readonly<Record<string, string>>> = {};
      let offset = 0;
      for (const id of Object.keys(HEAVY)) {
        const record = await readRecord(copies, id);
        offsets.set(id, offset);
        union = {
          ...union,
          ...(await allVersions(copies, id, record, offset)),
        };
        offset += record.libraries.length;
      }
      await harness.engine("warm", union, undefined, t);
      combined["shaper made"] = await heap(t);
      for (const [id, name] of Object.entries(HEAVY)) {
        const record = await readRecord(copies, id);
        const engine = harness.engineFor({
          fresh: t,
          offset: offsets.get(id)!,
          versions: union,
        });
        await runStory(
          copies,
          id,
          record,
          shaper,
          engine,
          t,
          undefined,
          undefined,
        );
        combined[`after ${name}`] = await heap(t);
      }
    }
    for (const [k, h] of Object.entries(combined)) {
      console.log(`  ${line(k, h)}`);
    }
    report.combined = combined;
  }

  // --- Compiling every component on disk with Sucrase ----------------
  if (wants("compile")) {
    console.log(
      "\nCompiling every component version on disk with Sucrase, in its isolate",
    );
    const compileName = `${run}-compile`;
    const compileMs: number[] = [];
    let components = 0;
    let failed: string[] = [];
    const sucrase: Host["compiler"] = {
      compile: async (name, src) => {
        const r = await harness.compile(name, src, compileName);
        compileMs.push(r.timing.inner);
        return r.out;
      },
    };
    const sameSvg: string[] = [];
    const differentSvg: string[] = [];
    for (const id of copies.ids) {
      const record = await readRecord(copies, id);
      if (record.libraries.length === 0) {
        continue;
      }
      // Every version compiled again, by Sucrase, through core's own
      // compileLibrary, loop guards added; the engine isolate that draws
      // the story below makes the load check.
      const host: Host = {
        ...localHost({ session: id, shaper, root: copies.root, tts: null }),
        compiler: sucrase,
      };
      const compiled: SessionRecord["libraries"][number][] = [];
      for (const v of record.libraries) {
        components += Object.keys(v.sources).filter(
          (n) => !isDataName(n),
        ).length;
        const made = await compileLibrary(
          v.sources,
          undefined,
          host.compiler,
          STANDARD_COMPONENTS,
        );
        if ("errors" in made) {
          failed.push(`${id} v${v.version}: ${made.errors.join("; ")}`);
          compiled.push(v);
          continue;
        }
        compiled.push({ version: v.version, ...made.version });
      }
      // The story drawn with Sucrase's modules in the engine isolate,
      // against esbuild's: each beat's end must be the same picture.
      const twin = `${id}-sucrase`;
      await fs.mkdir(path.join(copies.root, twin), { recursive: true });
      await fs.writeFile(
        path.join(copies.root, twin, "session.json"),
        JSON.stringify({ ...record, id: twin, libraries: compiled }),
      );
      // Its data too, which the twin's versions name by the same keys.
      await fs
        .cp(
          path.join(copies.root, id, "assets"),
          path.join(copies.root, twin, "assets"),
          {
            recursive: true,
          },
        )
        .catch(() => undefined);
      const a = new SvgCapture();
      const b = new SvgCapture();
      // esbuild's in this process: parity has shown the engine draws the
      // same here and in workerd, and one engine isolate per story fewer
      // keeps workerd, which never lets a cached isolate go, within its
      // memory.
      const esb = await openStory(copies, id, shaper, { rasterizer: a });
      const suc = await openStory(copies, twin, shaper, {
        rasterizer: b,
        engine: harness.engineFor(),
      });
      for (const entry of record.beats) {
        await esb.frame({ beat: entry.id });
        await suc.frame({ beat: entry.id });
        (a.last === b.last ? sameSvg : differentSvg).push(`${id} ${entry.id}`);
      }
    }
    const cs = stats(compileMs);
    const compilerHeap = await heap(compileName);
    console.log(
      `  ${components} components compiled; median ${cs.median} ms, max ${cs.max} ms; ${failed.length} failed`,
    );
    for (const f of failed) {
      console.log(`    failed: ${f}`);
    }
    console.log(`  ${line("compiler isolate after all", compilerHeap)}`);
    console.log(
      `  end frames with Sucrase's modules: ${sameSvg.length} identical to esbuild's, ${differentSvg.length} different`,
    );
    for (const d of differentSvg) {
      console.log(`    different: ${d}`);
    }
    report.compile = {
      components,
      ms: compileMs,
      failed,
      heap: compilerHeap,
      same: sameSvg.length,
      different: differentSvg,
    };
  }

  // --- The longest job of each kind, over every story on disk ---------
  // What the isolates' CPU limits (engine/isolates.ts's CPU_MS) are set
  // from: every beat of every story validated, its end drawn, and a film
  // of 24 frames, the most scene_film draws. Not a phase by default.
  if (values.phases.split(",").includes("budget")) {
    console.log("\nThe longest job of each kind, over every story on disk");
    const longest: Record<string, { ms: number; where: string }> = {};
    for (const id of copies.ids.filter(
      (i) => values.only === undefined || i === values.only,
    )) {
      const record = await readRecord(copies, id);
      if (record.beats.length === 0) {
        continue;
      }
      // Each story's isolate is the one its versions name, as in
      // production: one per story would hold more isolates than workerd
      // lets go of. A story whose job fails is said, and passed over.
      let result: Awaited<ReturnType<typeof runStory>>;
      try {
        result = await runStory(
          copies,
          id,
          record,
          shaper,
          harness.engineFor(),
          "",
          undefined,
          undefined,
          24,
        );
      } catch (err) {
        console.log(`  ${id}: ${String(err).split("\n")[0]}`);
        continue;
      }
      for (const [job, xs] of Object.entries(result.ms)) {
        const max = Math.max(...xs);
        if (max > (longest[job]?.ms ?? -1)) {
          longest[job] = { ms: max, where: id };
        }
      }
    }
    for (const [job, { ms, where }] of Object.entries(longest)) {
      console.log(
        `  ${job.padEnd(18)} ${String(ms).padStart(6)} ms (${where})`,
      );
    }
    report.budget = longest;
  }
} finally {
  await copies.remove();
}

if (values.json !== undefined) {
  await fs.writeFile(values.json, JSON.stringify(report, null, 2));
}

/**
 * A story's versions, renumbered by `offset`, as an isolate holds them:
 * its data the modules that give its JSON, as a session hands them on.
 */
async function allVersions(
  copies: Copies,
  id: string,
  record: SessionRecord,
  offset: number,
): Promise<Record<number, Readonly<Record<string, string>>>> {
  return Object.fromEntries(
    (await runnableVersions(copies, id, record)).map((v) => [
      v.version + offset,
      v.compiled,
    ]),
  );
}

/**
 * Every job a story's beats make: each beat validated as committed,
 * its end drawn, and a film of 8 frames of it, as Claude would ask.
 * With a raster isolate named, the frames and films are rasterized too.
 */
async function runStory(
  copies: Copies,
  id: string,
  record: SessionRecord,
  shaper: Shaper,
  engine: Engine,
  isolate: string,
  raster: string | undefined,
  rasterMs: { frame: number[]; sheet: number[] } | undefined,
  filmFrames = 8,
): Promise<{
  ms: Record<string, number[]>;
  peak: { used: number; total: number; backing: number };
  bytes: { validate: number; draw: number };
}> {
  const capture = new SvgCapture();
  const session = await openStory(copies, id, shaper, {
    rasterizer: capture,
    engine,
  });
  const libraries: Libraries = {
    library: (v) => session.library(v),
    compiled: (v) => session.served(session.record.libraries[v - 1]!).compiled,
  };
  const ms: Record<string, number[]> = {
    validate: [],
    "draw frame": [],
    [`draw film of ${filmFrames}`]: [],
  };
  const bytes = { validate: 0, draw: 0 };
  const peak = { used: 0, total: 0, backing: 0 };
  const last = () => harness.timings.at(-1)!.timing;
  // The isolate's heap as each job left it, before any collection: the
  // nearest the inspector comes to a peak, since it cannot read an
  // isolate while a job holds it.
  const sample = async () => {
    if (isolate === "") {
      // An isolate shared by stories, not named: time alone.
      return;
    }
    const u = await usageOf(await target(isolate));
    peak.used = Math.max(peak.used, u.used);
    peak.total = Math.max(peak.total, u.total);
    peak.backing = Math.max(peak.backing, u.backing);
  };
  let before = EMPTY_SCENE;
  for (const entry of record.beats) {
    const folded = foldBeat(before, entry.beat, session.library(entry.library));
    await engine.validate(
      { folded, library: entry.library, inMotion: "warning" },
      libraries,
    );
    ms.validate!.push(last().inner);
    bytes.validate = Math.max(bytes.validate, last().bytes);
    await sample();
    await session.frame({ beat: entry.id });
    ms["draw frame"]!.push(last().inner);
    bytes.draw = Math.max(bytes.draw, last().bytes);
    await sample();
    const frameSvg = capture.last;
    await session.film({ beat: entry.id, frames: filmFrames });
    ms[`draw film of ${filmFrames}`]!.push(last().inner);
    bytes.draw = Math.max(bytes.draw, last().bytes);
    await sample();
    if (raster !== undefined) {
      rasterMs!.frame.push((await harness.png(frameSvg, raster)).timing.inner);
      rasterMs!.sheet.push(
        (await harness.png(capture.last, raster)).timing.inner,
      );
    }
    before = folded.end;
  }
  return { ms, peak, bytes };
}
