/**
 * How a caption lights its words as they are said. The narration's
 * timing counts words as word anchors do (`wordsOf`), which differs
 * from splitting on spaces: "input/output" is two words and a dash is
 * none. So the caption is cut at spaces, as it wraps, and each piece
 * lights once speech reaches its first word, as the video's burned
 * captions do.
 */

import type { ScriptFonts } from "@vizmode/scene";
import { scriptsIn, wordsOf } from "@vizmode/scene";

export interface CaptionPiece {
  readonly text: string;
  /** Spaces between pieces, kept so the caption wraps as written. */
  readonly space: boolean;
  /** The index of the first word the piece holds, as anchors count. */
  readonly word: number;
  /**
   * Whether it holds a number with a point or a comma in it, "27.1",
   * which the sans's kerning would hide (style.css).
   */
  readonly number: boolean;
}

export function captionPieces(text: string): CaptionPiece[] {
  const starts = wordsOf(text).map((w) => w.start);
  const out: CaptionPiece[] = [];
  let at = 0;
  for (const part of text.split(/(\s+)/)) {
    if (part === "") {
      continue;
    }
    const space = /^\s+$/.test(part);
    // The first word that begins at or after the piece's start: its own
    // first word, or for a piece with none, such as a dash, the word
    // after it, which it lights with.
    const found = starts.findIndex((s) => s >= at);
    out.push({
      text: part,
      space,
      word: found < 0 ? starts.length : found,
      number: /\p{Nd}[.,]\p{Nd}/u.test(part),
    });
    at += part.length;
  }
  return out;
}

/** Loads a face of a script's fonts, as the viewer's shaper does. */
type FaceLoader = (
  fonts: ScriptFonts,
  face: string,
) => Promise<Uint8Array | null>;

let faceLoader: FaceLoader | null = null;

/** The scripts whose faces the page has been given for captions, by name. */
const captionScripts = new Map<string, Promise<void>>();

/** Says where captions' fonts come from: the viewer's own way to them. */
export function captionFontsFrom(load: FaceLoader): void {
  faceLoader = load;
}

/**
 * Gives the page, for a caption's text, the face of each script it is
 * written in that the scene's own text would be drawn from, as a font
 * family of its own that captions list after the chrome's sans
 * (--caption-scripts): so a caption in Hebrew or in cuneiform reads
 * in every browser, whatever fonts its system has, in the scene's
 * letters. A face is loaded once, when a caption first needs it.
 */
export function captionFonts(text: string): void {
  const load = faceLoader;
  if (load === null || typeof FontFace !== "function") {
    return;
  }
  for (const fonts of scriptsIn(text)) {
    if (captionScripts.has(fonts.name)) {
      continue;
    }
    const face =
      "sans-regular" in fonts.faces
        ? "sans-regular"
        : Object.keys(fonts.faces)[0]!;
    const family = `vizmode-${fonts.name}`;
    const loading = load(fonts, face).then(async (bytes) => {
      if (bytes === null) {
        return;
      }
      const font = new FontFace(family, new Uint8Array(bytes));
      document.fonts.add(font);
      await font.load();
      const root = document.documentElement.style;
      const listed = root.getPropertyValue("--caption-scripts");
      root.setProperty(
        "--caption-scripts",
        listed === "" ? `"${family}"` : `${listed}, "${family}"`,
      );
    });
    // A face that failed is asked for again by a later caption.
    loading.catch(() => captionScripts.delete(fonts.name));
    captionScripts.set(fonts.name, loading);
  }
}
