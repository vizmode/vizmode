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
 * A pinned version must stay drawable after its figure is redrawn, so
 * every pin that names a version no longer in anatomy/figures/ is kept
 * in anatomy/kept/<name>/<version>.json, found in git's history of the
 * figure's file (keepPinned, which publishing runs too).
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { AssetPin } from "../src/catalog.ts";
import type { OldFigure, SpecFacts } from "./figure-asset.ts";
import { assetBytes, figureAsset, isAsset, versionOf } from "./figure-asset.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "anatomy");
const FIGURES = path.join(ROOT, "figures");
const SPECS = path.join(ROOT, "specs");
const SRC = path.join(HERE, "..", "src");
const INDEX = path.join(SRC, "atlas-index.ts");
const LEGACY = path.join(SRC, "catalog-legacy.ts");
/** Versions that pins name and the figures' files no longer hold. */
export const KEPT = path.join(ROOT, "kept");

function git(args: readonly string[]): string {
  return execFileSync("git", args, {
    cwd: HERE,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}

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
 * Makes sure every pinned version is in the repository: the figure's
 * own file, or anatomy/kept/. One that is in neither is found among the
 * versions git has of the figure's file, on any branch, and written to
 * kept/. Throws, naming it, for a version git has never seen. Returns
 * the versions it wrote.
 */
export async function keepPinned(): Promise<string[]> {
  const pins = await legacyPins();
  const wrote: string[] = [];
  for (const [name, pin] of Object.entries(pins)) {
    const current = path.join(FIGURES, `${name}.json`);
    const kept = path.join(KEPT, name, `${pin.version}.json`);
    if (
      fs.existsSync(kept) ||
      (fs.existsSync(current) &&
        versionOf(fs.readFileSync(current)) === pin.version)
    ) {
      continue;
    }
    const rel = path.relative(
      git(["rev-parse", "--show-toplevel"]).trim(),
      current,
    );
    // From the top: git reads a path given after "--" from where it runs.
    const commits = git(["log", "--all", "--format=%H", "--", `:(top)${rel}`])
      .split("\n")
      .filter((c) => c !== "");
    let found: string | undefined;
    for (const c of commits) {
      let text: string;
      try {
        text = git(["show", `${c}:${rel}`]);
      } catch {
        continue;
      }
      if (versionOf(text) === pin.version) {
        found = text;
        break;
      }
    }
    if (found === undefined) {
      throw new Error(
        `${name} is pinned at ${pin.version}, which neither anatomy/figures/ nor anatomy/kept/ holds, and git's history of ${rel} has no such version`,
      );
    }
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.writeFileSync(kept, found);
    wrote.push(`${name}/${pin.version}`);
  }
  return wrote;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { converted, kept } = await migrate();
  console.log(
    `migrated ${converted.length} figure${converted.length === 1 ? "" : "s"}${converted.length === 0 ? "" : `: ${converted.join(", ")}`}; ${kept.length} already assets`,
  );
}
