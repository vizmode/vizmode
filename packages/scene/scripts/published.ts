/**
 * What a generated asset's new version follows: the one on the main
 * branch, which is the one published, so a story may have pinned it. A
 * version only written or committed on a branch is no one's. Following
 * it would name a version no one can draw, and lose the published one.
 * Both generators ask here (species.ts, anatomy.ts), and write here, so
 * the version replaced is kept, drawable for the stories that pinned it,
 * by one rule: beside the folder its file is in, as
 * kept/<name>/<version>.json.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Asset, Provenance } from "../src/catalog.ts";
import { ASSET_FORMAT, encodeAsset } from "../src/catalog.ts";
import { versionOf } from "./figure-asset.ts";

/** Asks git, from a file's folder; undefined where it answers with an error. */
function git(file: string, ...args: string[]): string | undefined {
  const out = spawnSync("git", args, {
    cwd: path.dirname(file),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.status === 0 ? out.stdout : undefined;
}

/**
 * The commit this branch left the main branch at; null where there is no
 * git to ask, as in a copy of the folder. Throws where git knows no main
 * branch, since what is published can't be told.
 */
function mainOf(file: string): string | null {
  if (git(file, "rev-parse", "--git-dir") === undefined) {
    return null;
  }
  const main = ["origin/main", "main"].find(
    (ref) => git(file, "rev-parse", "--verify", "--quiet", ref) !== undefined,
  );
  if (main === undefined) {
    throw new Error(
      `${path.basename(file)}: git has no main branch here, so the version it follows can't be told; fetch origin/main`,
    );
  }
  // A clone too shallow to say where the branch left main asks main itself.
  return git(file, "merge-base", "HEAD", main)?.trim() ?? main;
}

/**
 * A file's text on the main branch, where this branch left it: undefined
 * for a file main does not have, and null where there is no git to ask.
 */
export function published(file: string): string | null | undefined {
  const main = mainOf(file);
  return main === null
    ? null
    : git(file, "show", `${main}:./${path.basename(file)}`);
}

/** A version of an asset, by the digest of its bytes, and its text. */
export interface Version {
  readonly version: string;
  readonly text: string;
}

/** The versions of a file the main branch has had, the newest first. */
export function* versionsOnMain(file: string): Generator<Version> {
  const main = mainOf(file);
  const at = path.basename(file);
  const commits =
    main === null ? undefined : git(file, "log", "--format=%H", main, "--", at);
  for (const c of (commits ?? "").split("\n").filter((l) => l !== "")) {
    // None where the commit took the file away.
    const text = git(file, "show", `${c}:./${at}`);
    if (text !== undefined) {
      yield { version: versionOf(text), text };
    }
  }
}

/** Where a version of an asset's file is kept once another replaces it. */
export function keptAt(file: string, version: string): string {
  const { dir, name } = path.parse(file);
  return path.join(path.dirname(dir), "kept", name, `${version}.json`);
}

/** Keeps a version of an asset's file. */
export function keep(file: string, { version, text }: Version): void {
  const at = keptAt(file, version);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
}

/** An asset to write over a file, and the text it replaces. */
export interface Successor<B> {
  readonly asset: Asset<B>;
  /** The published version it follows, where it is a new one of it. */
  readonly replaced?: Version;
}

/** Writes an asset over its file, and keeps the version it replaces. */
export function writeSuccessor<B>(
  file: string,
  { asset, replaced }: Successor<B>,
): Version {
  if (replaced !== undefined) {
    keep(file, replaced);
  }
  const text = encodeAsset(asset);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return { version: versionOf(text), text };
}

/**
 * The asset `make` gives for a file, with what it follows. It is made
 * today unless its body is the published version's, or the file's as it
 * stands, whose making stands: so the same body with the same head is
 * the same version. One main has not got is new, and follows nothing,
 * however often a branch writes it. With no git to ask, the file itself
 * is taken as published.
 */
export function successor<B>(
  file: string,
  make: (made: Provenance["made"]) => Asset<B>,
  by: string,
): Successor<B> {
  const here = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
  const main = published(file);
  const was = main === null ? here : main;
  const before = assetOf<B>(was);
  const asset = make({ by, at: new Date().toISOString().slice(0, 10) });
  const body = JSON.stringify(asset.body);
  const same = [before, assetOf<B>(here)].find(
    (a) => a !== undefined && JSON.stringify(a.body) === body,
  );
  const made = same === undefined ? asset : make(same.provenance.made);
  if (was === undefined || before === undefined) {
    return { asset: made };
  }
  // Nothing new is the version there was, and what it follows; anything
  // else, its body or its standing, follows that version.
  const still: Asset<B> = {
    ...made,
    ...(before.follows === undefined ? {} : { follows: before.follows }),
  };
  if (encodeAsset(still) === was) {
    return { asset: still };
  }
  const version = versionOf(was);
  return {
    asset: { ...made, follows: version },
    replaced: { version, text: was },
  };
}

/** A file's text as an asset; undefined for none, or a figure older than assets. */
function assetOf<B>(text: string | undefined): Asset<B> | undefined {
  const value: unknown = text === undefined ? undefined : JSON.parse(text);
  return (value as { format?: unknown } | undefined)?.format === ASSET_FORMAT
    ? (value as Asset<B>)
    : undefined;
}
