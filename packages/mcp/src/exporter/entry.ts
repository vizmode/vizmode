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
  storyFigures,
  storyPage,
  storyScriptFaces,
  storyText,
} from "@vizmode/core/story";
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
 * The player's chunks, as this build of the viewer names them
 * (scripts/build.ts defines it): the anatomy figures among them.
 */
declare const __VIZMODE_SCRIPT_CHUNKS__: Readonly<Record<string, string>>;

/** The anatomy figures a page carries, fetched as the players fetch them. */
async function figuresOf(
  names: readonly string[],
  files: ScriptFontsBinding | undefined,
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const name of names) {
    const file = __VIZMODE_SCRIPT_CHUNKS__[`atlas/${name}`];
    const bytes =
      file === undefined || files === undefined
        ? null
        : await files.file(`/viewer/lib/${file}`);
    if (bytes === null) {
      throw new Error(`no anatomy figure ${name} for the exporter`);
    }
    out[name] = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  }
  return out;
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
      await figuresOf(storyFigures(bundle), this.env.FONTS),
    );
    return new TextEncoder().encode(html);
  }

  /** The bytes of HarfBuzz's linear memory, 0 before the first cut. */
  async memory(): Promise<number> {
    return hb === undefined ? 0 : (await hb).memory.buffer.byteLength;
  }
}
