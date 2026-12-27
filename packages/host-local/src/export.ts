/**
 * Exporting a story on this machine. Core assembles the page; this
 * supplies what is local: the viewer's export template from the build
 * on disk, the scene's fonts and those of the scripts the story writes
 * in, cut to the characters the story draws (HarfBuzz, through
 * subset-font), and the file.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Session, StoryBundle } from "@vizmode/core";
import {
  storyBundle,
  storyChunks,
  storyAssets,
  storyFileName,
  storyPage,
  storyScriptFaces,
  storyText,
} from "@vizmode/core";
import type { DrawingTable } from "@vizmode/scene";
import { FONT_FILES } from "@vizmode/scene";
import subsetFont from "subset-font";
import { LocalCatalog } from "./catalog.ts";
import { localObject } from "./figures.ts";
import { FONT_DIR } from "./fonts.ts";
import { sessionTemp } from "./store.ts";

const VIEWER = path.dirname(
  fileURLToPath(import.meta.resolve("@vizmode/viewer/package.json")),
);

/** The viewer's build of the exported page, with places for a story. */
export const EXPORT_TEMPLATE = path.join(VIEWER, "dist-export", "export.html");

/** The viewer's chunks, built with it. */
export const VIEWER_CHUNKS = path.join(VIEWER, "dist-chunks");

/** A story's page, and the name it is saved under. */
export interface StoryPage {
  readonly html: string;
  readonly name: string;
}

/**
 * The assets a page carries, each version the story draws by its file:
 * from this computer, or fetched where the catalog reaches the site.
 */
async function pageAssets(session: Session): Promise<Record<string, unknown>> {
  const catalog = session.host.catalog;
  const out: Record<string, unknown> = {};
  for (const a of storyAssets({ beats: session.record.beats })) {
    const text =
      catalog instanceof LocalCatalog
        ? await catalog.object(a.name, a.version).catch(() => undefined)
        : localObject(a.name, a.version);
    if (text === undefined) {
      throw new Error(
        `the figure "${a.name}" this story draws, in the version it was made with (${a.version}), is not on this computer and could not be fetched, so the page would lack it; try again online`,
      );
    }
    out[a.file] = JSON.parse(text) as unknown;
  }
  return out;
}

/** The player's chunks a page carries, each a script by its file. */
async function pageChunks(
  bundle: StoryBundle,
): Promise<Record<string, string>> {
  const read = (file: string) =>
    fs.readFile(path.join(VIEWER_CHUNKS, file), "utf8");
  const files = storyChunks(
    bundle,
    JSON.parse(await read("manifest.json")) as Record<string, string>,
    JSON.parse(await read("drawings.json")) as DrawingTable,
  );
  return Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, await read(f)] as const)),
  );
}

/** The session's whole story as one standalone page. */
export async function exportPage(session: Session): Promise<StoryPage> {
  // An export narrates nothing (notebooks/costs.md, 2026-12-11): it
  // waits for narration under way, and lines without any show captions.
  await session.speechDone();
  const bundle = await storyBundle(session);
  let template: string;
  try {
    template = await fs.readFile(EXPORT_TEMPLATE, "utf8");
  } catch {
    throw new Error(
      "the viewer is not built, so there is no page to export into; run pnpm build",
    );
  }
  const text = storyText(bundle);
  return {
    html: storyPage(
      template,
      bundle,
      await subsetFonts(text),
      await subsetScriptFaces(text),
      await pageAssets(session),
      await pageChunks(bundle),
    ),
    name: storyFileName(session.record.title, session.record.id, "html"),
  };
}

/**
 * Writes the story's page to `out`, or under its own name into a new
 * temporary folder, so nothing lands where nobody asked. With
 * `fresh`, an existing file is refused rather than replaced.
 */
export async function writePage(
  session: Session,
  out?: string,
  fresh = false,
): Promise<{ readonly file: string; readonly bytes: number }> {
  const page = await exportPage(session);
  const file =
    out ?? path.join(await sessionTemp(session.record.id), page.name);
  const bytes = Buffer.from(page.html, "utf8");
  try {
    await fs.writeFile(file, bytes, { flag: fresh ? "wx" : "w" });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    throw new Error(
      code === "EEXIST"
        ? `${file} already exists; name a new file`
        : code === "ENOENT"
          ? `there is no folder ${path.dirname(file)} to write into`
          : `could not write ${file}: ${(err as Error).message}`,
      { cause: err },
    );
  }
  return { file, bytes: bytes.length };
}

/**
 * The scene's fonts, each cut to the given characters. Kerning and
 * ligatures among them survive, since HarfBuzz keeps the layout
 * closure.
 */
export async function subsetFonts(
  text: string,
): Promise<Record<string, Uint8Array>> {
  return Object.fromEntries(
    await Promise.all(
      Object.entries(FONT_FILES).map(async ([face, file]) => {
        const full = await fs.readFile(new URL(file, FONT_DIR));
        const cut = await subsetFont(full, text, { targetFormat: "sfnt" });
        return [face, cut] as const;
      }),
    ),
  );
}

/**
 * The faces of scripts' fonts the story draws from, each cut to the
 * characters of the story it may draw (core's storyScriptFaces), by
 * "script/face". Chinese, Japanese and Korean are cut without the
 * alternates layout may substitute, as their chunks are.
 */
export async function subsetScriptFaces(
  text: string,
): Promise<Record<string, Uint8Array>> {
  return Object.fromEntries(
    await Promise.all(
      storyScriptFaces(text).map(async ({ fonts, face, text: drawn }) => {
        const full = await fs.readFile(new URL(fonts.faces[face]!, FONT_DIR));
        const cut = await subsetFont(full, drawn, {
          targetFormat: "sfnt",
          ...(fonts.plain === true ? { noLayoutClosure: true } : {}),
        });
        return [`${fonts.name}/${face}`, new Uint8Array(cut)] as const;
      }),
    ),
  );
}
