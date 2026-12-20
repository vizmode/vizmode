/**
 * Finds the versions of figures and species that a commit has and this
 * tree has lost. It only reads what the generators wrote, so it is apart
 * from published.ts, which is part of them: a change there asks for
 * every figure to be drawn again.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { versionOf } from "./figure-asset.ts";
import type { Version } from "./published.ts";
import { keptAt } from "./published.ts";

/** Asks git in a folder; undefined where it answers with an error. */
function git(folder: string, ...args: string[]): string | undefined {
  const out = spawnSync("git", args, {
    cwd: folder,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.status === 0 ? out.stdout : undefined;
}

/**
 * The versions a commit has in these folders that the files no longer
 * are, and that are not kept: none, when the commit is main's. The
 * generators keep the version main had when the branch left it, which is
 * no longer main's once another commit of the same asset has landed.
 */
export function unkept(
  ref: string,
  folders: readonly string[],
): { readonly file: string; readonly was: Version }[] {
  return folders.flatMap((folder) => {
    const changed = git(
      folder,
      ...["diff", "--name-only", "--no-renames", "--diff-filter=MD"],
      ...["--relative", ref, "--", "."],
    );
    if (changed === undefined) {
      throw new Error(`git can't compare ${path.basename(folder)} with ${ref}`);
    }
    return changed
      .split("\n")
      .filter((f) => f.endsWith(".json"))
      .flatMap((f) => {
        const file = path.join(folder, f);
        const text = git(folder, "show", `${ref}:./${f}`);
        if (text === undefined) {
          throw new Error(`git can't read ${f} at ${ref}`);
        }
        const was = { version: versionOf(text), text };
        return fs.existsSync(keptAt(file, was.version)) ? [] : [{ file, was }];
      });
  });
}
