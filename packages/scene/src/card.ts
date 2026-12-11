/**
 * Card: a panel of type in three ranks, read top to bottom, as a title
 * card, a lower third or a definition is set: a small kicker naming
 * what kind of thing this is, a headline saying it, and a deck under
 * it saying more, left-aligned beside an accent edge.
 *
 * A Box centers one label in a diagram's node; a Card is a block of
 * writing with a hierarchy, and its point is that its words change
 * while it stays: a set of "headline" crossfades the old words into
 * the new, or with "style": "roll" rolls them up into place, as the
 * player does for any text that changes. With a "height" the panel
 * holds its size through those changes; without one it fits its text
 * and grows or shrinks with it.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { rect, text } from "./draw.ts";
import type { Element, TextElement } from "./element.ts";
import { boxHeight } from "./geometry.ts";

const props = z.object({
  /** The small line above: what kind of thing this is. */
  kicker: z.string().optional(),
  headline: z.string(),
  /** The line or two under the headline that say more. */
  deck: z.string().optional(),
  width: z.number().positive().default(6),
  /** A fixed height, so the panel holds still as its text changes. */
  height: z.number().positive().optional(),
  /** The headline's size; the kicker and deck are set in proportion. */
  size: z.number().positive().default(0.5),
  /** The accent: the edge, the kicker and a tint in the panel. */
  color: z.string().default("blue"),
});

type Props = z.infer<typeof props>;

/** The kicker's and the deck's sizes, as shares of the headline's. */
const KICKER = 0.5;
const DECK = 0.62;

/**
 * The least size the kicker and the deck are set at, the check's
 * legible minimum: a card made small, at a size of 0.37, set its
 * kicker at 0.185, too small to read. Never larger than the headline.
 */
const LEGIBLE = 0.2;

/** A rank's size: its share of the headline's, but legible. */
function rankSize(p: Props, share: number): number {
  return Math.min(p.size, Math.max(p.size * share, LEGIBLE));
}

/** The accent edge's width, and the room inside the panel, by size. */
const EDGE = 0.16;
const PAD = 0.55;

/** A color blended toward the background by `t`. */
function toward(color: string, t: number): string {
  return formatColor(
    lerpColor(parseColor(color), parseColor(PALETTE.background!), t),
  );
}

/** The light tone of a palette hue, for words set in that hue. */
function light(color: string): string {
  return PALETTE[`${color}-light`] === undefined ? color : `${color}-light`;
}

interface CardLayout {
  readonly width: number;
  readonly height: number;
  readonly texts: readonly TextElement[];
  /** How tall the text stands, top to bottom, pad left out. */
  readonly tall: number;
}

/**
 * The texts set top down from the panel's top, each wrapped to the
 * room inside it, and the panel's size: the given height, or what
 * holds the text.
 */
function layout(p: Props, ctx: RenderContext): CardLayout {
  const pad = p.size * PAD;
  const edge = p.size * EDGE;
  const left = -p.width / 2 + edge + pad;
  const maxWidth = Math.max(p.size, p.width - edge - 2 * pad);
  const ranks: TextElement[] = [];
  if (p.kicker !== undefined) {
    ranks.push(
      text(p.kicker, {
        key: "kicker",
        size: rankSize(p, KICKER),
        weight: "semibold",
        color: light(p.color),
        maxWidth,
      }),
    );
  }
  ranks.push(
    text(p.headline, {
      key: "headline",
      size: p.size,
      weight: "bold",
      color: "ink",
      maxWidth,
    }),
  );
  if (p.deck !== undefined) {
    ranks.push(
      text(p.deck, {
        key: "deck",
        size: rankSize(p, DECK),
        color: "gray-light",
        maxWidth,
      }),
    );
  }
  const boxes = ranks.map((el) =>
    ctx.measure({ ...el, align: "left", valign: "top", at: [0, 0] }),
  );
  const gap = p.size * 0.12;
  const tall =
    boxes.reduce((s, b) => s + boxHeight(b), 0) + gap * (ranks.length - 1);
  const height = p.height ?? tall + 2 * pad;
  let top = height / 2 - pad;
  const texts = ranks.map((el, i): TextElement => {
    const b = boxes[i]!;
    const placed: TextElement = {
      ...el,
      align: "left",
      valign: "top",
      at: [left, top - b.y1],
    };
    top -= boxHeight(b) + gap;
    return placed;
  });
  return { width: p.width, height, texts, tall };
}

export const Card = component({
  describe:
    'A card of type in three ranks, left-aligned beside an accent edge. It sets a small "kicker" above (what kind of thing this is), the "headline", and a "deck" under it saying more; only the headline is needed. "width" (6) wraps the lines; "size" (0.5) is the headline\'s, the kicker and deck set in proportion, never below legible; "color" the accent. Change the words with a set: "style": "roll" rolls what changed up into place, "fade" crossfades it where it stands, and with neither a new headline crossfades. "height" holds the panel still as the words change; without it the card fits its text. "card.headline", "card.kicker" and "card.deck" are parts.',
  props,
  fixes: { sizes: { kicker: "size", headline: "size", deck: "size" } },
  render: (p, ctx) => {
    const g = layout(p, ctx);
    if (p.height !== undefined && g.tall + p.size * PAD > p.height) {
      ctx.warn(
        `its words stand ${Math.round(g.tall * 100) / 100} tall, more than its "height" of ${p.height} holds; give "height": ${Math.ceil((g.tall + 2 * p.size * PAD) * 10) / 10}, a larger "width", or fewer words`,
        "height",
      );
    }
    const edge = p.size * EDGE;
    const out: Element[] = [
      rect(g.width, g.height, {
        key: "panel",
        fill: toward(p.color, 0.86),
        stroke: null,
      }),
      {
        ...rect(edge, g.height, { key: "edge", fill: p.color, stroke: null }),
        at: [-g.width / 2 + edge / 2, 0],
      },
      ...g.texts,
    ];
    return out;
  },
});
