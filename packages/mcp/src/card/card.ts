/**
 * A story's share card: the 1200 × 630 picture a link to its page
 * unfurls as on X, Slack, iMessage and the rest. What it says, and the
 * constants the Worker shares with the card isolate, which alone loads
 * fontkit and draws it (card-draw.ts, entry.ts).
 */

import { canonicalJson, digestOf } from "../util/digest.ts";

/** The Open Graph size, which X, Slack, iMessage and LinkedIn all crop least. */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/**
 * The design's version: part of every card's stamp (card-ops.ts), so
 * changing how a card is drawn draws every card again as it is next
 * asked for.
 */
export const CARD_DESIGN = "card-1";

/** The title a card gives a story that has none, as its page does. */
export const UNTITLED = "A VizMode story";

/** A running time as a person reads it: "2:16", "1:02:05". */
export function runningTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** What a card says besides its picture. */
export interface CardFacts {
  /** The story's title, as its page heads it. */
  readonly title: string;
  /** Its category's label ("Science"), or null for none yet. */
  readonly category: string | null;
  /** How long it plays, in seconds, or null where unknown. */
  readonly seconds: number | null;
  /**
   * A series' card: the cover is drawn with two plates behind it, as
   * the site draws a series' cover, and `category` says "Series · 8
   * stories · 30 min". Absent for a story's.
   */
  readonly plates?: boolean;
}

/** What a card is drawn from: what it says, and its poster's stamp. */
export interface CardSource {
  readonly facts: CardFacts;
  /** The poster's stamp, which changes whenever its picture does. */
  readonly poster: string;
}

/**
 * The stamp of a card drawn from `source` in this design: the same
 * exactly when the card would be drawn the same.
 */
export function cardStamp(source: CardSource): Promise<string> {
  return digestOf(
    canonicalJson({
      design: CARD_DESIGN,
      ...source.facts,
      poster: source.poster,
    }),
  );
}
