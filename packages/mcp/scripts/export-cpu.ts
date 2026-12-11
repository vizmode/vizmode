/**
 * What making a story's page costs the exporter isolate, in time, for
 * the stories on disk with the most narration: the exporter's own work
 * (exporter/entry.ts), every face cut to the page's text by HarfBuzz
 * and the page joined, run here in node on each story's bundle. The
 * exporter's CPU limit (engine/isolates.ts's CPU_MS) is set from this.
 *
 * The stories are copies, records and assets, in a temporary home;
 * ~/.vizmode is never written. Needs `pnpm build`. Then:
 *   node scripts/export-cpu.ts [--top 6]
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Session, storyBundle, storyPage, storyText } from "@vizmode/core";
import { localHost, loadShaper } from "@vizmode/host-local";
import { FONT_FILES } from "@vizmode/scene";
import { harfbuzz, subsetFont } from "../src/exporter/subset.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const { values } = parseArgs({
  options: { top: { type: "string", default: "6" } },
});

const here = fileURLToPath(new URL("..", import.meta.url));
const from =
  process.env["VIZMODE_HOME"] === undefined
    ? path.join(os.homedir(), ".vizmode", "sessions")
    : path.join(process.env["VIZMODE_HOME"], "sessions");

/** A directory's size in bytes, its files' and its folders'. */
async function sizeOf(dir: string): Promise<number> {
  let n = 0;
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    n += e.isDirectory() ? await sizeOf(p) : (await fs.stat(p)).size;
  }
  return n;
}

const ids: [string, number][] = [];
for (const id of await fs.readdir(from)) {
  try {
    await fs.access(path.join(from, id, "session.json"));
    ids.push([id, await sizeOf(path.join(from, id))]);
  } catch {
    continue;
  }
}
ids.sort((a, b) => b[1] - a[1]);
const chosen = ids.slice(0, Number(values.top));

const home = await tempDir("vizmode-export-cpu-");
const root = path.join(home, "sessions");
const template = await fs.readFile(
  path.join(here, "dist/public/viewer/export.html"),
);
const hb = await harfbuzz(
  await WebAssembly.compile(
    await fs.readFile(path.join(here, "dist/harfbuzz.wasm.bin")),
  ),
);
const fonts = new Map<string, Uint8Array>();
for (const file of Object.values(FONT_FILES)) {
  fonts.set(
    file,
    new Uint8Array(await fs.readFile(path.join(here, "../scene/fonts", file))),
  );
}
const shaper = await loadShaper();
try {
  for (const [id, bytes] of chosen) {
    await fs.cp(path.join(from, id), path.join(root, id), { recursive: true });
    const session = await Session.open(
      id,
      localHost({ session: id, shaper, root, tts: null }),
    );
    const bundle = await storyBundle(session);
    const started = performance.now();
    const text = storyText(bundle);
    const cut: Record<string, Uint8Array> = {};
    for (const [face, file] of Object.entries(FONT_FILES)) {
      cut[face] = subsetFont(hb, fonts.get(file)!, text);
    }
    const html = storyPage(new TextDecoder().decode(template), bundle, cut);
    const page = new TextEncoder().encode(html);
    const ms = Math.round(performance.now() - started);
    console.log(
      `${id}: ${(bytes / 1e6).toFixed(1)} MB on disk, page ${(page.length / 1e6).toFixed(1)} MB, ${ms} ms`,
    );
  }
} finally {
  await fs.rm(home, { recursive: true, force: true });
}
