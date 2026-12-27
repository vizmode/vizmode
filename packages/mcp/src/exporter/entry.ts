/**
 * The exporter isolate: a Dynamic Worker with no network that makes a
 * story's standalone page from its bundle, with core's own code
 * (storyText, storyPage), and HarfBuzz's subsetter and the scene's fonts
 * to cut the fonts to the characters the page draws, as the local
 * export does with subset-font.
 *
 * It is apart from the story's Durable Object because the page is big
 * to make: the viewer's template, the narration as base64 and the
 * JSON around it, each a string of megabytes, several at once while
 * the page is joined. In the isolate every explainer's object shares,
 * that peak would count against all of them; here it costs only this
 * isolate, one per story (engine/isolates.ts). The object sends the
 * bundle and the template's bytes, and gets the page's bytes back.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { StoryBundle } from "@vizmode/core/story";
import {
  storyAssets,
  storyChunks,
  storyPage,
  storyScriptFaces,
  storyText,
} from "@vizmode/core/story";
import type { DrawingTable } from "@vizmode/scene/drawings";
import { FONT_FILES } from "@vizmode/scene/font-files";
import interBold from "./fonts/Inter-Bold.ttf";
import interItalic from "./fonts/Inter-Italic.ttf";
import interRegular from "./fonts/Inter-Regular.ttf";
import interSemiBold from "./fonts/Inter-SemiBold.ttf";
import monoBold from "./fonts/JetBrainsMono-Bold.ttf";
import monoRegular from "./fonts/JetBrainsMono-Regular.ttf";
import cmBold from "./fonts/NewCM10-Bold.otf";
import cmBook from "./fonts/NewCM10-Book.otf";
import cmItalic from "./fonts/NewCM10-BookItalic.otf";
import wasm from "./harfbuzz.wasm";
import type { Harfbuzz } from "./subset.ts";
import { harfbuzz, subsetFont } from "./subset.ts";
import type { ScriptFontsBinding } from "../engine/script-fonts.ts";

/** This build of the viewer's chunks, by family, and its drawings'. */
declare const __VIZMODE_CHUNKS__: Readonly<Record<string, string>>;
declare const __VIZMODE_DRAWINGS__: DrawingTable;

const FONTS: Readonly<Record<string, ArrayBuffer>> = {
  "Inter-Regular.ttf": interRegular,
  "Inter-Italic.ttf": interItalic,
  "Inter-SemiBold.ttf": interSemiBold,
  "Inter-Bold.ttf": interBold,
  "NewCM10-Book.otf": cmBook,
  "NewCM10-BookItalic.otf": cmItalic,
  "NewCM10-Bold.otf": cmBold,
  "JetBrainsMono-Regular.ttf": monoRegular,
  "JetBrainsMono-Bold.ttf": monoBold,
};

let hb: Promise<Harfbuzz> | undefined;

/**
 * Every face cut to `text`, by face, in FONT_FILES's order, which is
 * the order the local export lists them in, and so the page does.
 */
async function subset(text: string): Promise<Record<string, Uint8Array>> {
  hb ??= harfbuzz(wasm);
  const h = await hb;
  const out: Record<string, Uint8Array> = {};
  for (const [face, file] of Object.entries(FONT_FILES)) {
    const font = FONTS[file];
    if (font === undefined) {
      throw new Error(`no font ${file} in the exporter`);
    }
    out[face] = subsetFont(h, new Uint8Array(font), text);
  }
  return out;
}

/**
 * The faces of scripts' fonts the story draws from, each cut to the
 * characters of the story it may draw, by "script/face", as the local
 * export cuts them (host-local's subsetScriptFaces).
 */
async function subsetScripts(
  text: string,
  files: ScriptFontsBinding | undefined,
): Promise<Record<string, Uint8Array>> {
  hb ??= harfbuzz(wasm);
  const h = await hb;
  const out: Record<string, Uint8Array> = {};
  for (const { fonts, face, text: drawn } of storyScriptFaces(text)) {
    const file = fonts.faces[face]!;
    // The faces every player carries are this isolate's own; a
    // script's whole font is fetched, only for a story written in it.
    const font =
      FONTS[file] ?? (await files?.file(`/fonts/${file}`)) ?? undefined;
    if (font === undefined) {
      throw new Error(`no font ${file} for the exporter`);
    }
    out[`${fonts.name}/${face}`] = subsetFont(
      h,
      new Uint8Array(font),
      drawn,
      fonts.plain === true,
    );
  }
  return out;
}

/**
 * The assets a page carries, each version the story draws by its file,
 * fetched from R2 through the binding, as the engine fetches them.
 */
async function assetsOf(
  bundle: StoryBundle,
  files: ScriptFontsBinding | undefined,
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const a of storyAssets(bundle)) {
    const bytes = files === undefined ? null : await files.asset(a.file);
    if (bytes === null) {
      throw new Error(
        `the figure "${a.name}" (${a.version}) is not in the catalog, so the page would lack it`,
      );
    }
    out[a.file] = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  }
  return out;
}

/**
 * The player's chunks a page carries, each a script by its file, from
 * the service's static assets, where the viewer's build put them with
 * the page's template.
 */
async function chunksOf(
  bundle: StoryBundle,
  files: ScriptFontsBinding | undefined,
): Promise<Record<string, string>> {
  return Object.fromEntries(
    await Promise.all(
      storyChunks(bundle, __VIZMODE_CHUNKS__, __VIZMODE_DRAWINGS__).map(
        async (file) => {
          const bytes = await files?.file(`/viewer/lib/${file}`);
          if (bytes === undefined || bytes === null) {
            throw new Error(
              `the player's part ${file} is not among this service's files, so the page would lack a drawing`,
            );
          }
          return [file, new TextDecoder().decode(bytes)] as const;
        },
      ),
    ),
  );
}

export default class Exporter extends WorkerEntrypoint<{
  readonly FONTS?: ScriptFontsBinding;
}> {
  /** The story's page, as UTF-8, from the viewer's export template. */
  async page(template: ArrayBuffer, bundle: StoryBundle): Promise<Uint8Array> {
    const text = storyText(bundle);
    const fonts = await subset(text);
    const html = storyPage(
      new TextDecoder().decode(template),
      bundle,
      fonts,
      await subsetScripts(text, this.env.FONTS),
      await assetsOf(bundle, this.env.FONTS),
      await chunksOf(bundle, this.env.FONTS),
    );
    return new TextEncoder().encode(html);
  }

  /** The bytes of HarfBuzz's linear memory, 0 before the first cut. */
  async memory(): Promise<number> {
    return hb === undefined ? 0 : (await hb).memory.buffer.byteLength;
  }
}
