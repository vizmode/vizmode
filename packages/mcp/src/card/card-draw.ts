/**
 * Drawing a story's share card (card.ts), in the visual language of the
 * site's own card (brand/kit/png/social, drawn by scripts/brand.ts),
 * dark as that one is: the story's poster is the hero, framed as a
 * player with a play button and its running time; beside it, on the
 * poster's grid, the VizMode lockup, the story's title, fitted, and its
 * category.
 *
 * Drawn as SVG with every letter an outline, shaped here by fontkit
 * from the site's own faces (Inter Display SemiBold for the title,
 * Inter for the rest), so resvg needs no fonts and the card looks the
 * same wherever it is drawn: in the card isolate (entry.ts), and in
 * Node for the tests and the sample cards (scripts/cards.ts). Pure: no
 * network, no clock.
 */

import * as fontkit from "fontkit";
import type { CardFacts } from "./card.ts";
import { CARD_HEIGHT, CARD_WIDTH } from "./card.ts";

/** What a card is drawn with: the site's faces and the brand's lockup. */
export interface CardAssets {
  /** Inter Display SemiBold: the title. */
  readonly display: Uint8Array;
  /** Inter SemiBold: the running time, and the title's fallback. */
  readonly strong: Uint8Array;
  /** Inter Regular: the category. */
  readonly text: Uint8Array;
  /**
   * JetBrains Mono Bold: the last fallback, for the symbols only it has
   * among the scene's faces (ℝ and the other double-struck letters).
   */
  readonly symbols: Uint8Array;
  /** brand/kit/svg/vizmode-lockup-dark.svg, as its file says it. */
  readonly lockup: string;
}

// ---- The palette: brand/tokens.css, dark. ----

/** The page (`--vm-page`), behind everything. */
const PAGE = "#141414";
/** The scene's ground (`--vm-ground`), which every poster is drawn on. */
const GROUND = "#191919";
const INK = "#f1efe8";
const DIM = "#9f9e99";
const CUE = "#58a6e8";
/** A hairline (`--vm-line`). */
const LINE = "rgba(255,255,255,0.1)";
/** The gallery's length badge (`--vm-media-badge-*`). */
const BADGE_GROUND = "rgba(0,0,0,0.72)";
const BADGE_INK = "#ffffff";

// ---- The layout, in card pixels. ----

/** The margin all round: the site card's 64, less where the poster bleeds. */
const MARGIN = 56;
/** The poster's frame: 16:9, right-aligned, centered top to bottom. */
const POSTER_WIDTH = 672;
const POSTER_HEIGHT = (POSTER_WIDTH * 9) / 16;
const POSTER_X = CARD_WIDTH - MARGIN - POSTER_WIDTH;
const POSTER_Y = (CARD_HEIGHT - POSTER_HEIGHT) / 2;
const POSTER_RADIUS = 16;
/** The column the words sit in, left of the poster. */
const COLUMN_X = 64;
const COLUMN_GAP = 48;
const COLUMN_WIDTH = POSTER_X - COLUMN_GAP - COLUMN_X;
/** The lockup's height: the site card's. */
const MARK_HEIGHT = 30;
/** The play button's diameter. */
const PLAY = 76;
/**
 * A series' plates, farthest first: how far each rises above the
 * poster, how far it is inset a side, and its ink over the page. The
 * site's 5 and 10 px, 8 and 16 px, at the card's larger poster.
 */
const PLATES = [
  { rise: 14, inset: 22, fill: "#2a2a29" },
  { rise: 7, inset: 11, fill: "#3c3b3a" },
] as const;

/** The title's sizes, largest first, and how many lines it may take. */
export const TITLE_SIZES = { max: 56, min: 32, step: 2 } as const;
export const TITLE_LINES = 4;
/** How much smaller, in pixels, a title may be set to take a line fewer. */
const LINE_FEWER = 4;
/** The title's leading, and its tracking (the brand's −0.012 em). */
const TITLE_LEADING = 1.1;
const TITLE_TRACKING = -0.012;

// ---- Fitting the title. ----

/** How wide a run of text is, at a size, in pixels. */
export type Measure = (text: string, size: number) => number;

/** A title set: its size and its lines, each within the width. */
export interface FittedTitle {
  readonly size: number;
  readonly lines: readonly string[];
}

/**
 * Wraps words greedily into lines no wider than `width`. A word wider
 * than the line on its own is broken between letters, so nothing is
 * ever wider than the line; callers prefer sizes where none is.
 */
export function wrap(
  words: readonly string[],
  width: number,
  size: number,
  measure: Measure,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const tried = line === "" ? word : `${line} ${word}`;
    if (measure(tried, size) <= width) {
      line = tried;
      continue;
    }
    if (line !== "") {
      lines.push(line);
    }
    line = word;
    // A word too long for any line is cut between letters, with a
    // hyphen where it is cut.
    while (measure(line, size) > width) {
      const chars = Array.from(line);
      let n = chars.length - 1;
      while (n > 1 && measure(`${chars.slice(0, n).join("")}-`, size) > width) {
        n--;
      }
      lines.push(`${chars.slice(0, n).join("")}-`);
      line = chars.slice(n).join("");
    }
  }
  if (line !== "") {
    lines.push(line);
  }
  return lines;
}

/** Whether every word fits a line whole at this size. */
function wordsFit(
  words: readonly string[],
  width: number,
  size: number,
  measure: Measure,
): boolean {
  return words.every((w) => measure(w, size) <= width);
}

/**
 * The title at the largest size whose lines all fit `width` with every
 * word whole, in at most three lines, or else in at most `maxLines`;
 * then balanced, as CSS's `text-wrap: balance` does, so the last line
 * is never a lone word where the lines could be evened. Below the
 * smallest size it keeps the smallest and takes the lines it needs,
 * breaking a word only if one is wider than the line: a title is
 * shrunk or wrapped, never cut.
 */
export function fitTitle(
  title: string,
  width: number,
  measure: Measure,
  sizes: {
    readonly max: number;
    readonly min: number;
    readonly step: number;
  } = TITLE_SIZES,
  maxLines: number = TITLE_LINES,
): FittedTitle {
  const words = title
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "");
  if (words.length === 0) {
    return { size: sizes.max, lines: [] };
  }
  const linesAt = (size: number) =>
    wordsFit(words, width, size, measure)
      ? wrap(words, width, size, measure).length
      : Number.POSITIVE_INFINITY;
  // Three lines read at a glance; a fourth only rather than a size
  // below the smallest.
  for (const most of new Set([Math.min(3, maxLines), maxLines])) {
    for (let size = sizes.max; size >= sizes.min; size -= sizes.step) {
      let count = linesAt(size);
      if (count > most) {
        continue;
      }
      // A line fewer is worth a little size: "Chana Masala, / Step by
      // Step" over "Chana / Masala, / Step by Step".
      let chosen = size;
      for (
        let smaller = size - sizes.step;
        smaller >= Math.max(sizes.min, size - LINE_FEWER);
        smaller -= sizes.step
      ) {
        const fewer = linesAt(smaller);
        if (fewer < count) {
          chosen = smaller;
          count = fewer;
        }
      }
      return {
        size: chosen,
        lines: balance(words, width, chosen, measure, count),
      };
    }
  }
  const size = sizes.min;
  return { size, lines: wrap(words, width, size, measure) };
}

/**
 * The most even wrapping of `words` into `count` lines no wider than
 * `width`: of every way to break them, the one whose widest line is
 * narrowest, and of those, the one whose narrowest line is widest, so
 * no line is left short where the words could be shared out. A title
 * is a few words, so every way is tried.
 */
function balance(
  words: readonly string[],
  width: number,
  size: number,
  measure: Measure,
  count: number,
): string[] {
  if (count < 2 || words.length <= count) {
    return wrap(words, width, size, measure);
  }
  let best: { lines: string[]; widest: number; narrowest: number } | null =
    null;
  const widths = new Map<string, number>();
  const widthOf = (line: string) => {
    let w = widths.get(line);
    if (w === undefined) {
      w = measure(line, size);
      widths.set(line, w);
    }
    return w;
  };
  const tryFrom = (start: number, left: number, lines: string[]) => {
    if (left === 1) {
      const last = words.slice(start).join(" ");
      if (widthOf(last) > width) {
        return;
      }
      const all = [...lines, last];
      const ws = all.map(widthOf);
      const widest = Math.max(...ws);
      const narrowest = Math.min(...ws);
      if (
        best === null ||
        widest < best.widest - 0.5 ||
        (Math.abs(widest - best.widest) <= 0.5 && narrowest > best.narrowest)
      ) {
        best = { lines: all, widest, narrowest };
      }
      return;
    }
    for (let end = start + 1; end <= words.length - (left - 1); end++) {
      const line = words.slice(start, end).join(" ");
      if (widthOf(line) > width) {
        break;
      }
      tryFrom(end, left - 1, [...lines, line]);
    }
  };
  tryFrom(0, count, []);
  return (
    (best as { lines: string[] } | null)?.lines ??
    wrap(words, width, size, measure)
  );
}

// ---- Shaping text into outlines. ----

/**
 * A face and its fallbacks, shaping text into outlines: each character
 * from the first face that has it, so a title in another script or
 * with a symbol the display cut lacks is drawn in Inter instead of a
 * missing glyph. A character no face has is left out.
 */
export class Typeface {
  readonly #faces: readonly fontkit.Font[];
  readonly #tracking: number;

  constructor(faces: readonly Uint8Array[], tracking = 0) {
    this.#faces = faces.map((f) => fontkit.create(f));
    this.#tracking = tracking;
  }

  /** Runs of the text, each with the face that draws it. */
  #runs(text: string): { face: fontkit.Font; text: string }[] {
    const runs: { face: fontkit.Font; text: string }[] = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const face =
        ch === " "
          ? (runs.at(-1)?.face ?? this.#faces[0]!)
          : this.#faces.find((f) => f.hasGlyphForCodePoint(cp));
      if (face === undefined) {
        continue;
      }
      const last = runs.at(-1);
      if (last?.face === face) {
        last.text += ch;
      } else {
        runs.push({ face, text: ch });
      }
    }
    return runs;
  }

  /** Lays the text out from `x`, calling `draw` with each glyph. */
  #layout(
    text: string,
    size: number,
    draw?: (glyph: fontkit.Glyph, x: number, y: number, k: number) => void,
  ): number {
    let x = 0;
    for (const run of this.#runs(text)) {
      const k = size / run.face.unitsPerEm;
      const laid = run.face.layout(run.text);
      laid.glyphs.forEach((glyph, i) => {
        const pos = laid.positions[i]!;
        draw?.(glyph, x + pos.xOffset * k, pos.yOffset * k, k);
        x += pos.xAdvance * k + this.#tracking * size;
      });
    }
    // The tracking after the last letter is no part of the width.
    return text === "" ? 0 : x - this.#tracking * size;
  }

  /** The text's advance width at a size, in pixels. */
  width(text: string, size: number): number {
    return this.#layout(text, size);
  }

  /** The text's outlines as one SVG path, its baseline at `y` from `x`. */
  path(text: string, size: number, x: number, y: number): string {
    let d = "";
    this.#layout(text, size, (glyph, gx, gy, k) => {
      d += outline(glyph, x + gx, y - gy, k);
    });
    return d;
  }

  /** The first face's cap height at a size, in pixels. */
  capHeight(size: number): number {
    const face = this.#faces[0]!;
    return (face.capHeight / face.unitsPerEm) * size;
  }
}

function n(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/** A glyph's outline as SVG path commands, y down, at scale `k`. */
function outline(
  glyph: fontkit.Glyph,
  x: number,
  y: number,
  k: number,
): string {
  let d = "";
  const at = (args: readonly number[]) => {
    const out: string[] = [];
    for (let i = 0; i < args.length; i += 2) {
      out.push(`${n(x + args[i]! * k)} ${n(y - args[i + 1]! * k)}`);
    }
    return out.join(" ");
  };
  for (const c of glyph.path.commands) {
    switch (c.command) {
      case "moveTo":
        d += `M${at(c.args)}`;
        break;
      case "lineTo":
        d += `L${at(c.args)}`;
        break;
      case "quadraticCurveTo":
        d += `Q${at(c.args)}`;
        break;
      case "bezierCurveTo":
        d += `C${at(c.args)}`;
        break;
      case "closePath":
        d += "Z";
        break;
    }
  }
  return d;
}

// ---- The card. ----

/** A running time as a person reads it: "2:16", "1:02:05". */
export function runningTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** The faces a card is set in, and the lockup, made once. */
export interface CardKit {
  readonly title: Typeface;
  readonly strong: Typeface;
  readonly text: Typeface;
  /** The lockup's drawing, without its own `<svg>` and `<title>`. */
  readonly mark: string;
  /** The lockup's viewBox: its origin and size. */
  readonly markBox: readonly [number, number, number, number];
}

export function cardKit(assets: CardAssets): CardKit {
  const box = /viewBox="([-\d.\s]+)"/
    .exec(assets.lockup)?.[1]
    ?.trim()
    .split(/\s+/)
    .map(Number);
  if (box?.length !== 4 || box.some((v) => !Number.isFinite(v))) {
    throw new Error("the lockup has no viewBox");
  }
  const mark = assets.lockup
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<title>[^<]*<\/title>/, "");
  return {
    title: new Typeface(
      [assets.display, assets.strong, assets.symbols],
      TITLE_TRACKING,
    ),
    strong: new Typeface([assets.strong]),
    text: new Typeface([assets.text, assets.strong, assets.symbols]),
    mark,
    markBox: [box[0]!, box[1]!, box[2]!, box[3]!],
  };
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/**
 * Characters XML may not hold at all, escaped or not: C0 controls but
 * tab, newline and return, U+FFFE and U+FFFF, and halves of surrogate
 * pairs standing alone. A title is checked for length only, so one
 * holding them would leave an SVG that no rasterizer reads.
 */
const NOT_XML =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Text safe inside an SVG attribute or element. */
function escaped(text: string): string {
  return text
    .replace(NOT_XML, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * The card as SVG: `poster` is the story's poster as a PNG (16:9, on
 * the scene's dark ground), drawn into the player's frame.
 */
export function cardSvg(
  facts: CardFacts,
  poster: Uint8Array,
  kit: CardKit,
): string {
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">`,
    `<title>${escaped(facts.title)}</title>`,
    `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${PAGE}"/>`,
  );

  // The player: the poster in its frame, the play button, the time.
  const px = POSTER_X;
  const py = POSTER_Y;
  if (facts.plates === true) {
    // A series' cover: two plates behind the poster, rising above it,
    // inset a side, the ink at 10% and 18% over the page with a
    // hairline, as the site's series covers have them.
    for (const plate of PLATES) {
      parts.push(
        `<rect x="${px + plate.inset}" y="${n(py - plate.rise)}" width="${POSTER_WIDTH - 2 * plate.inset}" height="${n(POSTER_HEIGHT)}" rx="${POSTER_RADIUS}" fill="${plate.fill}" stroke="${LINE}"/>`,
      );
    }
  }
  parts.push(
    `<defs><clipPath id="frame"><rect x="${px}" y="${n(py)}" width="${POSTER_WIDTH}" height="${n(POSTER_HEIGHT)}" rx="${POSTER_RADIUS}"/></clipPath></defs>`,
    `<rect x="${px}" y="${n(py)}" width="${POSTER_WIDTH}" height="${n(POSTER_HEIGHT)}" rx="${POSTER_RADIUS}" fill="${GROUND}"/>`,
    `<image clip-path="url(#frame)" x="${px}" y="${n(py)}" width="${POSTER_WIDTH}" height="${n(POSTER_HEIGHT)}" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/png;base64,${base64(poster)}"/>`,
    `<rect x="${px + 0.5}" y="${n(py + 0.5)}" width="${POSTER_WIDTH - 1}" height="${n(POSTER_HEIGHT - 1)}" rx="${POSTER_RADIUS - 0.5}" fill="none" stroke="${LINE}"/>`,
  );
  const cx = px + POSTER_WIDTH / 2;
  const cy = py + POSTER_HEIGHT / 2;
  const r = PLAY / 2;
  // The triangle's centroid sits a little right of the disc's center,
  // as a play glyph's weight does, so it looks centered.
  const t = r * 0.42;
  parts.push(
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r + 6}" fill="${GROUND}" fill-opacity="0.55"/>`,
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r}" fill="${CUE}"/>`,
    `<path d="M${n(cx - t * 0.62)} ${n(cy - t)}L${n(cx + t * 1.0)} ${n(cy)}L${n(cx - t * 0.62)} ${n(cy + t)}Z" fill="${PAGE}" stroke="${PAGE}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  if (facts.seconds !== null) {
    const label = runningTime(facts.seconds);
    const size = 22;
    const w = kit.strong.width(label, size);
    const padX = 10;
    const h = 34;
    const bx = px + POSTER_WIDTH - 16 - w - 2 * padX;
    const by = py + POSTER_HEIGHT - 16 - h;
    parts.push(
      `<rect x="${n(bx)}" y="${n(by)}" width="${n(w + 2 * padX)}" height="${h}" rx="6" fill="${BADGE_GROUND}"/>`,
      `<path fill="${BADGE_INK}" d="${kit.strong.path(label, size, bx + padX, by + h / 2 + kit.strong.capHeight(size) / 2)}"/>`,
    );
  }

  // The words, on the poster's grid: the lockup level with its top,
  // the category on a line with its bottom, the title between.
  const words = columnLayout(facts, kit);
  const [mx, my, , mh] = kit.markBox;
  parts.push(
    `<g transform="translate(${COLUMN_X} ${n(words.mark.top)}) scale(${n(MARK_HEIGHT / mh)}) translate(${-mx} ${-my})">${kit.mark}</g>`,
  );
  const title = words.title.lines
    .map((line, i) =>
      kit.title.path(line, words.title.size, COLUMN_X, words.baselines[i]!),
    )
    .join("");
  parts.push(`<path fill="${INK}" d="${title}"/>`);
  if (facts.category !== null) {
    parts.push(
      `<path fill="${DIM}" d="${kit.text.path(facts.category, CATEGORY_SIZE, COLUMN_X, words.category)}"/>`,
    );
  }
  parts.push("</svg>");
  return parts.join("");
}

/** The category's size, and the least room kept above and below the title. */
const CATEGORY_SIZE = 24;
const TITLE_CLEAR = 28;

/** Where the column's words go, in card pixels. */
export interface ColumnLayout {
  /** The lockup's box. */
  readonly mark: { readonly top: number; readonly bottom: number };
  readonly title: FittedTitle;
  /** Each title line's baseline. */
  readonly baselines: readonly number[];
  /** The title's ink, top (its first line's cap height) to bottom (its last baseline). */
  readonly titleTop: number;
  readonly titleBottom: number;
  /** The category's baseline, level with the poster's bottom edge. */
  readonly category: number;
  /** The column's left edge and width, which every title line keeps within. */
  readonly left: number;
  readonly width: number;
}

/**
 * The column beside the poster: the lockup on the poster's top edge,
 * the category's baseline a little above its bottom, and the title
 * centered in the room between.
 */
export function columnLayout(facts: CardFacts, kit: CardKit): ColumnLayout {
  const top = POSTER_Y;
  const bottom = POSTER_Y + POSTER_HEIGHT;
  const mark = { top, bottom: top + MARK_HEIGHT };
  // The category's descenders sit on the poster's bottom edge.
  const category = bottom - CATEGORY_SIZE * 0.25;
  const roomTop = mark.bottom + TITLE_CLEAR;
  const roomBottom =
    facts.category === null
      ? bottom
      : category - kit.text.capHeight(CATEGORY_SIZE) - TITLE_CLEAR;
  const title = fitTitle(facts.title, COLUMN_WIDTH, (s, size) =>
    kit.title.width(s, size),
  );
  const lead = title.size * TITLE_LEADING;
  const cap = kit.title.capHeight(title.size);
  const block = cap + lead * Math.max(0, title.lines.length - 1);
  const titleTop = Math.max(roomTop, (roomTop + roomBottom - block) / 2);
  const baselines = title.lines.map((_, i) => titleTop + cap + i * lead);
  return {
    mark,
    title,
    baselines,
    titleTop,
    titleBottom: titleTop + block,
    category,
    left: COLUMN_X,
    width: COLUMN_WIDTH,
  };
}
