/**
 * Draws every figure again with its generator, and says which changed
 * (notebooks/anatomy.md). Run after a change to a generator:
 *
 *     pnpm --filter @vizmode/scene redraw [--data <dir>]
 *
 * It takes about five minutes and needs the sources. A figure that
 * changed is a new version, the one it replaces kept (published.ts): see
 * each before and after, then commit them with drawn.json, which records
 * what they were drawn with (drawn.ts).
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { codeOf, readDrawn, writeDrawn } from "./drawn.ts";
import { versionOf } from "./figure-asset.ts";
import { readSpecs } from "./specs.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIGURES = path.join(HERE, "..", "anatomy", "figures");

const versions = () =>
  new Map(
    fs
      .readdirSync(FIGURES)
      .map((f) => [f, versionOf(fs.readFileSync(path.join(FIGURES, f)))]),
  );

const args = process.argv.slice(2);
const run = (script: string, ...more: string[]) =>
  execFileSync(process.execPath, [path.join(HERE, script), ...more, ...args], {
    stdio: "inherit",
  });

const before = versions();
// Taken before drawing, so an edit while it draws is an edit since.
const code = codeOf();
writeDrawn({ code: "", figures: {} });
run("body.ts", "--draw");
run("skeleton.ts", "--draw");
// What neither made has its spec written by hand.
const { figures: made } = readDrawn();
for (const { name } of readSpecs()) {
  if (made[name] === undefined) {
    run("anatomy.ts", name);
  }
}
writeDrawn({ code, figures: readDrawn().figures });

const changed = [...versions()].filter(([f, v]) => before.get(f) !== v);
console.log(
  changed.length === 0
    ? "every figure is what its generator draws"
    : `${changed.length} changed, so see each before and after: ${changed.map(([f]) => path.parse(f).name).join(", ")}`,
);
