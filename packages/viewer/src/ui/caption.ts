/**
 * How a caption lights its words as they are said. The narration's
 * timing counts words as word anchors do (`wordsOf`), which differs
 * from splitting on spaces: "input/output" is two words and a dash is
 * none. So the caption is cut at spaces, as it wraps, and each piece
 * lights once speech reaches its first word, as the video's burned
 * captions do.
 */

import { wordsOf } from "@vizmode/scene";

export interface CaptionPiece {
  readonly text: string;
  /** Spaces between pieces, kept so the caption wraps as written. */
  readonly space: boolean;
  /** The index of the first word the piece holds, as anchors count. */
  readonly word: number;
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
    });
    at += part.length;
  }
  return out;
}
