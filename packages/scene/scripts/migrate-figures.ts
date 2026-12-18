/**
 * Moves the anatomy figures onto the asset contract (src/catalog.ts;
 * notebooks/assets.md):
 *
 *     node packages/scene/scripts/migrate-figures.ts
 *
 * Every figure in anatomy/figures/ still in the format scripts/anatomy.ts
 * wrote before assets, and every figure src/atlas-index.ts registers,
 * becomes an asset object in place: the same drawing, with its head
 * from the figure and its spec (anatomy/specs/), made on the day git
 * last changed its file. Each one converted is pinned in
 * src/catalog-legacy.ts at the version it now has, which is what a beat
 * committed before stories pinned their assets draws, for good; a pin
 * once written there is never changed. Then atlas-index.ts goes, since
 * figures no longer ride the build.
 *
 * It works over whatever figures are there, and again after more are
 * merged in the old format: one already an asset is left as it is.
 *
 * A pinned version must stay drawable after its asset is redrawn. The
 * generators keep each version they replace (published.ts); any that is
 * missing, a legacy pin's or the one an asset follows, is found in main's
 * history of the file and kept (keepPinned).
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Asset, AssetPin } from "../src/catalog.ts";
import type { OldFigure, SpecFacts } from "./figure-asset.ts";
import { assetBytes, figureAsset, isAsset, versionOf } from "./figure-asset.ts";
import type { Version } from "./published.ts";
import { keep, keptAt, versionsOnMain } from "./published.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "anatomy");
const FIGURES = path.join(ROOT, "figures");
const SPECS = path.join(ROOT, "specs");
const SRC = path.join(HERE, "..", "src");
const INDEX = path.join(SRC, "atlas-index.ts");
const LEGACY = path.join(SRC, "catalog-legacy.ts");
const SPECIES = path.join(HERE, "..", "rigs", "species");

/** The day git last changed a file, or today for one it never has. */
function madeOn(file: string): string {
  try {
    const day = execFileSync("git", ["log", "-1", "--format=%cs", "--", file], {
      cwd: HERE,
      encoding: "utf8",
    }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      return day;
    }
  } catch {
    // Not in a checkout: today.
  }
  return new Date().toISOString().slice(0, 10);
}

/** The pins already written, which never change. */
async function legacyPins(): Promise<Record<string, AssetPin>> {
  if (!fs.existsSync(LEGACY)) {
    return {};
  }
  const mod = (await import(pathToFileURL(LEGACY).href)) as {
    LEGACY_PINS: Record<string, AssetPin>;
  };
  return { ...mod.LEGACY_PINS };
}

/** The figures atlas-index.ts registers, if it is still there. */
async function registered(): Promise<string[]> {
  if (!fs.existsSync(INDEX)) {
    return [];
  }
  const mod = (await import(pathToFileURL(INDEX).href)) as {
    FIGURE_NAMES: readonly string[];
  };
  return [...mod.FIGURE_NAMES];
}

export async function migrate(): Promise<{
  converted: string[];
  kept: string[];
}> {
  const pins = await legacyPins();
  const files = fs
    .readdirSync(FIGURES)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const names = new Set(files.map((f) => f.slice(0, -".json".length)));
  const missing = (await registered()).filter((n) => !names.has(n));
  if (missing.length > 0) {
    throw new Error(
      `atlas-index.ts registers figures with no file in anatomy/figures/: ${missing.join(", ")}`,
    );
  }
  const converted: string[] = [];
  const kept: string[] = [];
  for (const f of files) {
    const file = path.join(FIGURES, f);
    const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (isAsset(value)) {
      kept.push(value.name);
      continue;
    }
    const fig = value as OldFigure;
    const specFile = path.join(SPECS, f);
    const spec = fs.existsSync(specFile)
      ? (JSON.parse(fs.readFileSync(specFile, "utf8")) as SpecFacts)
      : undefined;
    const asset = figureAsset(fig, spec, {
      by: "VizMode's scripts/anatomy.ts",
      at: madeOn(file),
    });
    const { text, version } = assetBytes(asset);
    fs.writeFileSync(file, text);
    converted.push(fig.name);
    pins[fig.name] ??= {
      version,
      sources: asset.sources.map((s) => s.id),
    };
  }
  const sorted = Object.fromEntries(
    Object.keys(pins)
      .sort()
      .map((n) => [n, pins[n]!]),
  );
  fs.writeFileSync(
    LEGACY,
    `/**
 * The version each anatomy figure had when figures became assets
 * (catalog.ts): what a beat committed before stories pinned their
 * assets draws, for good. Written by scripts/migrate-figures.ts, which
 * only ever adds to it; do not edit by hand.
 */

import type { AssetPin } from "./catalog.ts";

export const LEGACY_PINS: Readonly<Record<string, AssetPin>> = ${JSON.stringify(sorted, null, 2)};
`,
  );
  execFileSync("pnpm", ["exec", "oxfmt", LEGACY], {
    stdio: "ignore",
    cwd: HERE,
  });
  fs.rmSync(INDEX, { force: true });
  await keepPinned();
  return { converted, kept };
}

/**
 * Makes sure the versions stories may have pinned are in the repository:
 * the one each figure had when figures became assets (LEGACY_PINS), and
 * the one each figure and species follows. One held by neither the
 * asset's own file nor kept/ is found among the versions main has had of
 * the file, and kept. Throws, naming it, for a legacy pin main never
 * had.
 *
 * Some early assets follow a version that was only ever on the branch
 * that made them, before published.ts. For one of those, the version
 * main had before it is kept instead, where there was one: that is the
 * version a story may have pinned. Returns the versions it wrote.
 */
export async function keepPinned(): Promise<string[]> {
  const wrote: string[] = [];
  const held = (file: string, version: string): boolean =>
    fs.existsSync(keptAt(file, version)) ||
    (fs.existsSync(file) && versionOf(fs.readFileSync(file)) === version);
  const write = (file: string, found: Version): void => {
    if (!held(file, found.version)) {
      keep(file, found);
      wrote.push(`${path.parse(file).name}/${found.version}`);
    }
  };
  for (const [name, { version }] of Object.entries(await legacyPins())) {
    const file = path.join(FIGURES, `${name}.json`);
    if (held(file, version)) {
      continue;
    }
    const found = versionsOnMain(file).find((v) => v.version === version);
    if (found === undefined) {
      throw new Error(
        `${name} is pinned at ${version}, which neither its file nor anatomy/kept/ holds, and main has never had`,
      );
    }
    write(file, found);
  }
  for (const dir of [FIGURES, SPECIES]) {
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const file = path.join(dir, f);
      const { follows } = JSON.parse(fs.readFileSync(file, "utf8")) as Asset;
      if (follows === undefined || held(file, follows)) {
        continue;
      }
      const had = [...versionsOnMain(file)];
      const found =
        had.find((v) => v.version === follows) ??
        had.find((v) => !held(file, v.version) && isAsset(JSON.parse(v.text)));
      if (found !== undefined) {
        write(file, found);
      }
    }
  }
  return wrote;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { converted, kept } = await migrate();
  console.log(
    `migrated ${converted.length} figure${converted.length === 1 ? "" : "s"}${converted.length === 0 ? "" : `: ${converted.join(", ")}`}; ${kept.length} already assets`,
  );
}
