/**
 * Checks that every version of a figure or a species a commit has is
 * still here, as its current version or a kept one (unkept.ts).
 *
 *   node packages/scene/scripts/kept.ts [--write] [commit]
 *
 * The commit is origin/main unless given. --write keeps what is missing.
 * CI runs it on every branch against main, and on main against the
 * commit the push replaced.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { keep } from "./published.ts";
import { unkept } from "./unkept.ts";

const FOLDERS = ["../anatomy/figures", "../rigs/species"].map((f) =>
  fileURLToPath(new URL(f, import.meta.url)),
);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { write: { type: "boolean", default: false } },
});
const ref = positionals[0] ?? "origin/main";
const missing = unkept(ref, FOLDERS);
for (const { file, was } of missing) {
  const name = path.basename(file, ".json");
  if (values.write) {
    keep(file, was);
  }
  console.log(`${name} ${was.version}: ${values.write ? "kept" : "not kept"}`);
}
if (missing.length > 0 && !values.write) {
  console.error(
    `A story may have pinned these versions, which ${ref} has and this doesn't. On a branch that is behind main, rebase it first; then run: node packages/scene/scripts/kept.ts --write ${ref}`,
  );
  process.exitCode = 1;
}
