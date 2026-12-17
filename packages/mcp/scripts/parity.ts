/**
 * The parity suite: every committed beat of every story on disk is
 * checked, and its end drawn, both in this process (the local host's
 * path) and the hosted service's way, and the answers must match
 * exactly: the same errors and warnings, in the same order, and the
 * same SVG, byte for byte. The engine is the same code in both places,
 * so any difference is the platform's or the seam's, and an exact match
 * is the only bar that would catch one.
 *
 * The hosted way is the service's whole path short of its storage: a
 * Session over core's RemoteEngine, as a StoryDomain runs it, folding
 * from library manifests with hook calls answered in the engine
 * isolate, and every check, readout and picture a job in that isolate,
 * here reached through the harness Worker. Each story's folded scene
 * and its readout are compared too.
 *
 * Pictures are also rasterized both ways, resvg-js here and resvg's
 * WebAssembly build in its isolate. Those are two builds of one
 * renderer, so their PNGs are compared by pixel and reported, not
 * required to match: see the tolerance below.
 *
 * Run `pnpm build` in this package first, then
 *   node scripts/parity.ts [--only id,id] [--json out.json] [--harness URL]
 * It starts the harness Worker itself (wrangler's test harness), and
 * starts it again between stories once it holds MAX_ISOLATES engine
 * isolates: workerd keeps every isolate it has made, about 100 MB each,
 * and the stories on disk name about forty, one per story and library
 * version, so a harness kept for all of them passed 6 GB. `--harness`
 * drives one already running (`pnpm harness`) instead, never restarted.
 * Stories are read from copies; ~/.vizmode is never written.
 */

import fs from "node:fs/promises";
import { parseArgs } from "node:util";
import { renderAsync } from "@resvg/resvg-js";
import { isDeepStrictEqual } from "node:util";
import type { Checked, Libraries } from "@vizmode/core";
import { loadShaper } from "@vizmode/host-local";
import { EMPTY_SCENE, foldBeat } from "@vizmode/scene";
import { createTestHarness } from "wrangler";
import { Harness } from "./client.ts";
import { decodePng, pixelDiff } from "./png.ts";
import {
  SvgCapture,
  copyStories,
  openStory,
  readRecord,
  runnableVersions,
} from "./stories.ts";

/**
 * Two renderer builds may round a sub-pixel edge differently. A
 * difference of a few levels on a few edge pixels is invisible; a
 * picture that differs anywhere by more than this, or in more than
 * this share of its pixels, is reported as a mismatch.
 */
const TOLERANCE = { level: 8, share: 0.001 };

const { values } = parseArgs({
  options: {
    harness: { type: "string" },
    json: { type: "string" },
    only: { type: "string" },
  },
});

interface BeatResult {
  readonly session: string;
  readonly beat: string;
  readonly validate: "same" | string;
  readonly svg: "same" | string;
  readonly png: { readonly same: boolean; pixels: number; max: number };
  readonly ms: { local: number; remote: number };
}

/**
 * The engine isolates a harness this script started may hold before it
 * is started again, between stories: about 800 MB of workerd beyond
 * the 700 MB it starts at.
 */
const MAX_ISOLATES = 8;

/** A harness, and how to stop it if this script started it. */
interface Running {
  readonly harness: Harness;
  readonly close?: () => Promise<void>;
}

async function startHarness(): Promise<Running> {
  if (values.harness !== undefined) {
    return { harness: new Harness(values.harness) };
  }
  const server = createTestHarness({
    workers: [
      { configPath: new URL("../wrangler.harness.jsonc", import.meta.url) },
    ],
  });
  const { url } = await server.listen();
  return { harness: new Harness(url.origin), close: () => server.close() };
}

let running = await startHarness();
const shaper = await loadShaper();
let remote = running.harness.engineFor();
const copies = await copyStories();
const only =
  values.only === undefined ? undefined : new Set(values.only.split(","));
const results: BeatResult[] = [];
/** Stories whose folded scene or readout differ, with how. */
const storyOff: string[] = [];
try {
  for (const id of copies.ids) {
    if (only !== undefined && !only.has(id)) {
      continue;
    }
    if (
      running.close !== undefined &&
      running.harness.isolates.size >= MAX_ISOLATES
    ) {
      await running.close();
      running = await startHarness();
      remote = running.harness.engineFor();
    }
    const record = await readRecord(copies, id);
    const here = new SvgCapture();
    const there = new SvgCapture();
    const mine = await openStory(copies, id, shaper, { rasterizer: here });
    const theirs = await openStory(copies, id, shaper, {
      rasterizer: there,
      engine: remote,
    });
    const local = mine.host.engine;
    if (!isDeepStrictEqual(theirs.scene(), mine.scene())) {
      storyOff.push(`${id}: the scene folded from manifests differs`);
    }
    const readHere = await mine.snapshot({ markSeen: false });
    const readThere = await theirs.snapshot({ markSeen: false });
    if (readHere !== readThere) {
      storyOff.push(
        `${id}: readouts differ: ${firstDifference(readHere, readThere)}`,
      );
    }
    // As the sessions hand them to their engines: data as its JSON.
    const versions = await runnableVersions(copies, id, record);
    const libraries: Libraries = {
      library: (v) => mine.library(v),
      compiled: (v) => versions[v - 1]?.compiled ?? {},
    };
    let before = EMPTY_SCENE;
    for (const entry of record.beats) {
      // As an edit to an earlier beat checks it again: as committed, so
      // a state broken only as played is a warning, not an error.
      const folded = foldBeat(before, entry.beat, mine.library(entry.library));
      const job = {
        folded,
        library: entry.library,
        inMotion: "warning",
      } as const;
      let t0 = performance.now();
      const a = await local.validate(job, libraries);
      const localMs = performance.now() - t0;
      t0 = performance.now();
      const b = await remote.validate(job, libraries);
      const remoteMs = performance.now() - t0;
      await mine.frame({ beat: entry.id });
      await theirs.frame({ beat: entry.id });
      const pngA = (
        await renderAsync(here.last, { font: { loadSystemFonts: false } })
      ).asPng();
      const pngB = (await running.harness.png(there.last)).png;
      const same = Buffer.from(pngA).equals(Buffer.from(pngB));
      const diff = same
        ? { pixels: 0, max: 0 }
        : pixelDiff(decodePng(pngA), decodePng(pngB));
      const r: BeatResult = {
        session: id,
        beat: entry.id,
        validate: sameChecks(a, b),
        svg:
          here.last === there.last
            ? "same"
            : firstDifference(here.last, there.last),
        png: { same, ...diff },
        ms: { local: Math.round(localMs), remote: Math.round(remoteMs) },
      };
      results.push(r);
      const flag =
        r.validate === "same" &&
        r.svg === "same" &&
        withinTolerance(r.png, pngA)
          ? "ok"
          : "MISMATCH";
      console.log(
        `${flag} ${id} ${entry.id} validate:${r.validate === "same" ? "same" : "DIFFERS"} svg:${r.svg === "same" ? "same" : "DIFFERS"} png:${same ? "same" : `${diff.pixels} px, max ${diff.max}`} ${r.ms.local}/${r.ms.remote} ms`,
      );
      if (r.validate !== "same") {
        console.log(`  validate: ${r.validate}`);
      }
      if (r.svg !== "same") {
        console.log(`  svg: ${r.svg}`);
      }
      before = folded.end;
    }
  }
} finally {
  await copies.remove();
  await running.close?.();
}

const bad = results.filter((r) => r.validate !== "same" || r.svg !== "same");
for (const s of storyOff) {
  console.log(`MISMATCH ${s}`);
}
const pngOff = results.filter((r) => !r.png.same);
console.log(
  `\n${results.length} beats in ${new Set(results.map((r) => r.session)).size} stories: ${bad.length} engine mismatches; ${pngOff.length} PNGs not byte-identical (largest: ${Math.max(0, ...pngOff.map((r) => r.png.pixels))} px, step ${Math.max(0, ...pngOff.map((r) => r.png.max))})`,
);
if (values.json !== undefined) {
  await fs.writeFile(values.json, JSON.stringify(results, null, 2));
}
console.log(
  `${new Set(results.map((r) => r.session)).size - storyOff.length} stories folded and read out the same both ways`,
);
process.exitCode = bad.length > 0 || storyOff.length > 0 ? 1 : 0;

function sameChecks(a: Checked, b: Checked): "same" | string {
  const ja = JSON.stringify(a);
  const jb = JSON.stringify(b);
  if (ja === jb) {
    return "same";
  }
  return `local ${ja.slice(0, 400)} / remote ${jb.slice(0, 400)}`;
}

function firstDifference(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) {
    i++;
  }
  return `lengths ${a.length}/${b.length}, first difference at ${i}: local …${a.slice(Math.max(0, i - 60), i + 60)}… remote …${b.slice(Math.max(0, i - 60), i + 60)}…`;
}

function withinTolerance(
  png: { same: boolean; pixels: number; max: number },
  sample: Uint8Array,
): boolean {
  if (png.same) {
    return true;
  }
  const { width, height } = decodePng(sample);
  return (
    png.max <= TOLERANCE.level && png.pixels <= width * height * TOLERANCE.share
  );
}
