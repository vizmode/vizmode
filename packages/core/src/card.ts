/**
 * The sources card a story may close on, drawn into a video's last
 * seconds as the viewer draws it over the story's end: every source
 * the story cites, numbered as its captions mark them, with its title,
 * author, year and note. A video can't be tapped, so each address is
 * written out whole, wrapping rather than cut short, to be read off the
 * picture and typed. Sources more than a page holds are shown a page
 * at a time, each held long enough to read, so none is ever left off.
 *
 * Text is shaped into outlines, as captions are, so the rasterizer
 * needs no fonts.
 */

import type { Shaper } from "@vizmode/scene";
import { PendingError, paths } from "@vizmode/scene";
import type { Footnotes } from "./sources.ts";
import { shortAddress, sourceByline } from "./sources.ts";

/** A source as the card lists it. */
export interface CardSource {
  readonly n: number;
  readonly title: string;
  /** Its author, year and note, on one line; empty for none. */
  readonly byline: string;
  readonly url?: string;
}

/** The story's cited sources in their footnotes' order, as the card lists them. */
export function cardSources(notes: Footnotes): CardSource[] {
  return [...notes.numbers]
    .sort((a, b) => a[1] - b[1])
    .map(([id, n]) => {
      const e = notes.table[id]!;
      return {
        n,
        title: e.title,
        byline: sourceByline(e),
        ...(e.url === undefined ? {} : { url: e.url }),
      };
    });
}

/**
 * How long a video holds a page of the card: long enough to read a few
 * sources' names, and a moment more for each, up to a limit. A viewer
 * who wants longer pauses.
 */
export function cardSeconds(count: number): number {
  return Math.min(12, 3 + 1.5 * count);
}

/** The card fades in over this long, in seconds. */
export const CARD_FADE = 0.4;

/**
 * The most sources a page of the video's card holds. Seven of the
 * longest a card draws, each with a title of two lines, a byline and an
 * address of three, fit the picture at the card's smallest size, so no
 * source is ever left off.
 */
export const CARD_PAGE_MOST = 7;

/** A page of the card in a video: which sources, and for how long. */
export interface CardPage {
  /** The index of its first source in the card's list. */
  readonly first: number;
  readonly count: number;
  readonly seconds: number;
}

/**
 * The card's pages: one for as many as a page holds, else as few pages
 * as hold them all, evenly filled, each held for its own sources.
 */
export function cardPages(count: number): CardPage[] {
  const n = Math.max(1, Math.ceil(count / CARD_PAGE_MOST));
  const pages: CardPage[] = [];
  let first = 0;
  for (let i = 0; i < n; i++) {
    const size = Math.floor(count / n) + (i < count % n ? 1 : 0);
    pages.push({ first, count: size, seconds: cardSeconds(size) });
    first += size;
  }
  return pages;
}

/** The page shown `t` seconds into the card, and when it began. */
export function cardPageAt(
  pages: readonly CardPage[],
  t: number,
): { readonly page: number; readonly since: number } {
  let start = 0;
  for (let i = 0; i < pages.length - 1; i++) {
    if (t < start + pages[i]!.seconds) {
      return { page: i, since: start };
    }
    start += pages[i]!.seconds;
  }
  return { page: pages.length - 1, since: start };
}

/**
 * The viewer's card in pixels at 1280 wide (style.css's `.sources-card`),
 * which a video scales with its width.
 */
const CARD = {
  reference: 1280,
  width: 720,
  padX: 20,
  padY: 16,
  radius: 12,
  heading: 15,
  title: 18,
  byline: 14,
  url: 14,
  leading: 1.35,
  rowGap: 12,
  gutter: 40,
  /** The least space between a source's mark and its text. */
  markGap: 10,
  /** The most of the picture's height the card may take. */
  fill: 0.88,
  scrim: "#191919",
  scrimOpacity: 0.78,
  panel: "#262626",
  line: "#3a3a3a",
  ink: "#ececec",
  dim: "#a6a6a6",
  accent: "#58a6e8",
} as const;

/** A piece of shaped text, placed: its outline and its color. */
interface Placed {
  readonly d: string;
  readonly fill: string;
}

/**
 * Draws the card into frames of a video `width` pixels wide, a page at
 * a time: every page at one size, in a panel of one height, so only
 * the sources change as the pages turn.
 */
export class CardPainter {
  readonly #shaper: Shaper;
  readonly #width: number;
  readonly #height: number;
  readonly #sources: readonly CardSource[];
  readonly #pages: readonly CardPage[];
  #drawn: readonly string[] | null = null;

  constructor(
    shaper: Shaper,
    width: number,
    height: number,
    sources: readonly CardSource[],
    pages: readonly CardPage[] = cardPages(sources.length),
  ) {
    this.#shaper = shaper;
    this.#width = width;
    this.#height = height;
    this.#sources = sources;
    this.#pages = pages;
  }

  /** A page of the card as SVG elements to add over a frame, at `opacity`. */
  async draw(opacity: number, page = 0): Promise<string> {
    if (this.#drawn === null) {
      // A glyph still loading is waited for, as a frame's are.
      for (let tries = 0; ; tries++) {
        try {
          this.#drawn = this.#layout();
          break;
        } catch (e) {
          if (!(e instanceof PendingError) || tries >= 5) {
            throw e;
          }
          await e.ready;
        }
      }
    }
    const drawn = this.#drawn[Math.min(page, this.#drawn.length - 1)]!;
    return `<g opacity="${r(Math.max(0, Math.min(1, opacity)))}">${drawn}</g>`;
  }

  /**
   * Every page laid out at the largest size at which the fullest fits
   * the picture, which a page of at most `CARD_PAGE_MOST` always does.
   */
  #layout(): string[] {
    const lists = this.#pages.map((p) =>
      this.#sources.slice(p.first, p.first + p.count),
    );
    const marker = (i: number) =>
      lists.length === 1 ? null : `${i + 1} of ${lists.length}`;
    const tallest = (scale: number) =>
      Math.max(...lists.map((l, i) => this.#at(scale, l, marker(i)).height));
    let scale = 1;
    let height = tallest(scale);
    const room = this.#height * CARD.fill;
    for (let k = 0; k < 3 && height > room; k++) {
      scale = Math.max(0.6, scale * (room / height));
      height = tallest(scale);
    }
    return lists.map((l, i) => this.#at(scale, l, marker(i), height).svg);
  }

  /**
   * The card at `scale`, listing `list`, with which page it is beside
   * its heading when there are more, at least `least` tall.
   */
  #at(
    scale: number,
    list: readonly CardSource[],
    marker: string | null,
    least = 0,
  ): { svg: string; height: number } {
    const s = (this.#width / CARD.reference) * scale;
    const w = Math.min(CARD.width * s, this.#width * 0.84);
    const inner = w - 2 * CARD.padX * s;
    // Wide enough for the widest mark on any page, [14] as well as [1],
    // so every page's text starts at one place.
    const gutter = Math.max(
      CARD.gutter * s,
      ...this.#sources.map(
        (src) =>
          this.#measure(`[${src.n}]`, CARD.title * s, "semibold") +
          CARD.markGap * s,
      ),
    );
    const text = inner - gutter;
    const placed: Placed[] = [];
    // Laid out from the panel's top left, then moved to center.
    let y = CARD.padY * s;
    const line = (
      t: string,
      size: number,
      x: number,
      fill: string,
      weight: "regular" | "semibold" = "regular",
    ) => {
      const shaped = this.#shape(t, size * s, weight);
      const lead = size * s * CARD.leading;
      const half = (lead - (shaped.box.y1 - shaped.box.y0)) / 2;
      const baseline = y + half + shaped.box.y1;
      placed.push({ d: outline(shaped, x - shaped.box.x0, baseline), fill });
      return lead;
    };
    if (marker !== null) {
      // Which page, at the heading's far end.
      line(
        marker,
        CARD.heading,
        w - CARD.padX * s - this.#measure(marker, CARD.heading * s),
        CARD.dim,
      );
    }
    y += line("Sources", CARD.heading, CARD.padX * s, CARD.dim, "semibold");
    y += CARD.rowGap * s * 0.5;
    const x0 = CARD.padX * s;
    const x1 = x0 + gutter;
    for (const src of list) {
      line(`[${src.n}]`, CARD.title, x0, CARD.accent, "semibold");
      for (const t of this.#wrap(src.title, CARD.title * s, text, 2, "words")) {
        y += line(t, CARD.title, x1, CARD.ink);
      }
      if (src.byline !== "") {
        for (const t of this.#wrap(
          src.byline,
          CARD.byline * s,
          text,
          1,
          "words",
        )) {
          y += line(t, CARD.byline, x1, CARD.dim);
        }
      }
      if (src.url !== undefined) {
        for (const t of this.#wrap(
          shortAddress(src.url),
          CARD.url * s,
          text,
          3,
          "anywhere",
        )) {
          y += line(t, CARD.url, x1, CARD.accent);
        }
      }
      y += CARD.rowGap * s;
    }
    const h = Math.max(least, y - CARD.rowGap * s + CARD.padY * s);
    const left = (this.#width - w) / 2;
    const top = (this.#height - h) / 2;
    const radius = CARD.radius * s;
    const svg = [
      `<rect x="0" y="0" width="${this.#width}" height="${this.#height}" fill="${CARD.scrim}" fill-opacity="${CARD.scrimOpacity}"/>`,
      `<rect x="${r(left)}" y="${r(top)}" width="${r(w)}" height="${r(h)}" rx="${r(radius)}" fill="${CARD.panel}" stroke="${CARD.line}" stroke-width="${r(Math.max(1, s))}"/>`,
      `<g transform="translate(${r(left)} ${r(top)})">`,
      ...placed.map((p) => `<path d="${p.d}" fill="${p.fill}"/>`),
      `</g>`,
    ].join("");
    return { svg, height: h };
  }

  #shape(t: string, size: number, weight: "regular" | "semibold") {
    return this.#shaper.text(t, {
      size,
      font: "sans",
      weight,
      italic: false,
      leading: 1,
      align: "left",
    });
  }

  #measure(
    t: string,
    size: number,
    weight: "regular" | "semibold" = "regular",
  ): number {
    const b = this.#shape(t, size, weight).box;
    return b.x1 - b.x0;
  }

  /**
   * Text broken into at most `lines` lines within `width`: between
   * words, or, for an address, anywhere, after a slash where one is
   * near. What still runs over ends in an ellipsis.
   */
  #wrap(
    t: string,
    size: number,
    width: number,
    lines: number,
    breaks: "words" | "anywhere",
  ): string[] {
    const out: string[] = [];
    let rest = t.trim();
    while (rest !== "" && out.length < lines) {
      if (this.#measure(rest, size) <= width) {
        out.push(rest);
        rest = "";
        break;
      }
      // The longest head that fits, by halving.
      let lo = 1;
      let hi = rest.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (this.#measure(rest.slice(0, mid), size) <= width) {
          lo = mid;
        } else {
          hi = mid - 1;
        }
      }
      let cut = lo;
      const head = rest.slice(0, lo + 1);
      if (breaks === "words") {
        const space = head.lastIndexOf(" ");
        if (space > 0) {
          cut = space;
        }
      } else {
        const slash = rest.slice(0, lo).lastIndexOf("/");
        if (slash > lo * 0.6) {
          cut = slash + 1;
        }
      }
      out.push(rest.slice(0, cut).trimEnd());
      rest = rest.slice(cut).trimStart();
    }
    if (rest !== "") {
      // Cut short: the last line ends in an ellipsis that fits.
      let last = `${out.pop() ?? ""} ${rest}`;
      while (last.length > 1 && this.#measure(`${last}…`, size) > width) {
        last = last.slice(0, -1);
      }
      out.push(`${last.trimEnd()}…`);
    }
    return out;
  }
}

/** Shaped text as one SVG path, its baseline's start at (x, y). */
function outline(
  shaped: ReturnType<Shaper["text"]>,
  x: number,
  y: number,
): string {
  // Shaped glyphs are y-up from the baseline; the picture is y-down.
  return shaped.glyphs
    .map((g) =>
      paths.toSvgPath(paths.transformPath(g.path, [1, 0, 0, -1, x, y]), 2),
    )
    .join("");
}

function r(v: number): number {
  return Math.round(v * 100) / 100;
}
