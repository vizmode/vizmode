/**
 * What the player shows of a story's sources: each source with the
 * claims that cite it and how sure each is, the claims checked
 * first-hand with no source, a line's citation after its caption as
 * footnote marks, [1], [2], and the card the story may close on. The
 * marks are numbered in the order the story first cites each source
 * (core's `footnotes`), as the video's captions and card number them.
 *
 * Every committed beat carries the story's sources as they stood when
 * it was committed, so a viewer needs nothing beyond the beats. A beat
 * committed later knows more, so later beats' entries win.
 */

import type { BeatEntry } from "@vizmode/core";
import type { SourceEntry } from "@vizmode/core/sources";
import {
  footnotes,
  isWebAddress,
  shortAddress,
  sourceByline,
} from "@vizmode/core/sources";
import type { AssetSource, Citation, Confidence } from "@vizmode/scene";
import { captionOf, citationOf, owedSources } from "@vizmode/scene";

/** A claim the story makes, as the sources list names it. */
export interface Claim {
  /** The line as said, or what the node shows. */
  readonly text: string;
  readonly confidence: Confidence;
}

export interface SourceItem extends SourceEntry {
  readonly id: string;
  /** Its footnote number; absent for a source the story never cites. */
  readonly n?: number;
  /** Its author, year and note on one line; empty for none. */
  readonly byline: string;
  /** Its address in words, without the scheme, when it has one. */
  readonly address?: string;
  readonly claims: readonly Claim[];
}

export interface StorySources {
  /** Cited sources by their footnote numbers, then the rest. */
  readonly items: readonly SourceItem[];
  /** Claims checked first-hand that cite no source. */
  readonly firsthand: readonly Claim[];
  readonly table: Readonly<Record<string, SourceEntry>>;
  /** Footnote numbers by source id. */
  readonly numbers: ReadonlyMap<string, number>;
  /** Whether the story closes on a card of its cited sources. */
  readonly card: boolean;
}

/** A source a caption's mark stands for. */
export interface CaptionRef {
  readonly id: string;
  /** Its footnote number. */
  readonly n: number;
  /** Its title, which names it when the mark is hovered or read out. */
  readonly title: string;
  readonly url?: string;
}

/** A citation after a caption: how sure, and a mark for each source. */
export interface CaptionCite {
  readonly confidence: Confidence;
  readonly refs: readonly CaptionRef[];
}

const NO_SOURCES: StorySources = {
  items: [],
  firsthand: [],
  table: {},
  numbers: new Map(),
  card: false,
};

type Json = Readonly<Record<string, unknown>>;

function isObject(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A citation as a line or node writes it, if it makes one. */
function citeOf(v: Json): Citation | undefined {
  const cite = v.cite;
  const sources =
    typeof cite === "string" ||
    (Array.isArray(cite) && cite.every((c) => typeof c === "string"))
      ? (cite as string | readonly string[])
      : undefined;
  const confidence =
    v.confidence === "verified" ||
    v.confidence === "reported" ||
    v.confidence === "contested"
      ? v.confidence
      : undefined;
  return citationOf(sources, confidence);
}

/** What a cited node shows, for naming its claim: its text, or its id. */
function nodeText(node: Json): string {
  const props = isObject(node.props) ? node.props : {};
  for (const key of ["text", "label", "title", "caption"]) {
    const v = props[key];
    if (typeof v === "string" && v.trim() !== "") {
      return v;
    }
  }
  return typeof node.id === "string" ? node.id : "a node";
}

/** The credits of the sources its assets come from, by source id. */
export type Credits = Readonly<Record<string, AssetSource>>;

/**
 * The story's sources and the claims that cite them, from its beats,
 * and what is known of the sources its assets come from: `credits`
 * holds those that have loaded (chunks/drawings.ts), and one that
 * hasn't is left out until it does.
 */
export function storySources(
  entries: readonly BeatEntry[],
  credits: Credits = {},
): StorySources {
  const { numbers, table: declared } = footnotes(entries);
  // A story that draws an asset, as an anatomy figure, credits where
  // each version it pinned came from, as their license asks, unless it
  // already names that source itself.
  const owed = owedSources(entries)
    .filter((id) => !(id in declared) && Object.hasOwn(credits, id))
    .map((id): [string, SourceEntry] => {
      const s = credits[id]!;
      return [id, { title: s.title, by: s.by, url: s.url, note: s.note }];
    });
  const table: Readonly<Record<string, SourceEntry>> =
    owed.length === 0 ? declared : { ...declared, ...Object.fromEntries(owed) };
  // The whole story closes one way, which every beat carries as it
  // now stands.
  const card = entries.at(-1)?.sourcesCard === true;
  const claims = new Map<string, Claim[]>();
  const firsthand: Claim[] = [];
  const add = (text: string, cite: Citation | undefined) => {
    if (cite === undefined) {
      return;
    }
    const claim = { text, confidence: cite.confidence };
    if (cite.sources.length === 0) {
      firsthand.push(claim);
    }
    for (const id of cite.sources) {
      let list = claims.get(id);
      if (list === undefined) {
        list = [];
        claims.set(id, list);
      }
      if (!list.some((c) => c.text === text)) {
        list.push(claim);
      }
    }
  };
  for (const e of entries) {
    for (const step of e.beat.script as readonly unknown[]) {
      if (!isObject(step)) {
        continue;
      }
      if (typeof step.say === "string") {
        add(captionOf(step.say), citeOf(step));
      } else if ("add" in step) {
        const nodes = Array.isArray(step.add) ? step.add : [step.add];
        for (const n of nodes as unknown[]) {
          if (isObject(n)) {
            add(nodeText(n), citeOf(n));
          }
        }
      } else if (typeof step.set === "string" && step.cite !== null) {
        add(step.set, citeOf(step));
      }
    }
  }
  const itemOf = (id: string): SourceItem => {
    const entry = table[id]!;
    const n = numbers.get(id);
    // Only a web address is a link, whatever an older story holds.
    const { url: given, ...rest } = entry;
    const url = webAddress(given);
    return {
      ...rest,
      id,
      ...(n === undefined ? {} : { n }),
      byline: sourceByline(entry),
      ...(url === undefined ? {} : { url, address: shortAddress(url) }),
      claims: claims.get(id) ?? [],
    };
  };
  if (numbers.size === 0 && firsthand.length === 0) {
    // Nothing cited: only the credit, if the story owes one, is listed.
    if (table === declared) {
      return Object.keys(table).length === 0
        ? NO_SOURCES
        : { ...NO_SOURCES, table };
    }
    return {
      ...NO_SOURCES,
      items: owed.map(([id]) => itemOf(id)),
      table,
      card,
    };
  }
  const ids = [
    ...[...numbers].sort((a, b) => a[1] - b[1]).map(([id]) => id),
    ...Object.keys(table).filter((id) => !numbers.has(id)),
  ];
  return { items: ids.map(itemOf), firsthand, table, numbers, card };
}

/** An address the player may open: http or https, nothing else. */
function webAddress(url: string | undefined): string | undefined {
  return url !== undefined && isWebAddress(url) ? url : undefined;
}

/** A line's citation as its caption shows it: a mark for each source. */
export function captionCite(
  cite: Citation,
  sources: Pick<StorySources, "table" | "numbers">,
): CaptionCite {
  const refs: CaptionRef[] = [];
  for (const id of cite.sources) {
    const entry = sources.table[id];
    const n = sources.numbers.get(id);
    if (entry === undefined || n === undefined || refs.some((r) => r.n === n)) {
      continue;
    }
    const url = webAddress(entry.url);
    refs.push({
      id,
      n,
      title: entry.title,
      ...(url === undefined ? {} : { url }),
    });
  }
  return { confidence: cite.confidence, refs };
}

/**
 * The address a cited node's badge opens: the first of its sources that
 * is online. Undefined when none is.
 */
export function citedLink(
  cite: Citation,
  table: Readonly<Record<string, SourceEntry>>,
): { readonly url: string; readonly title: string } | undefined {
  for (const id of cite.sources) {
    const entry = table[id];
    const url = webAddress(entry?.url);
    if (entry !== undefined && url !== undefined) {
      return { url, title: entry.title };
    }
  }
  return undefined;
}

/** How far a finger goes sideways to turn the sources card's page, in pixels. */
export const SWIPE = 40;

/** A finger's stroke on the sources card: where it went down, and where it was last seen. */
export interface Stroke {
  readonly id: number;
  readonly x0: number;
  readonly y0: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Which way a stroke turns the sources card: 1 to the next page, drawn
 * leftward, -1 back, 0 not at all: one at least {@link SWIPE} across,
 * and more across than up or down, which is the page's to scroll.
 *
 * The stroke ends where it was last seen moving, never where its
 * `pointerup` says: iPadOS Safari 26.5 gave every `pointerup` of a
 * touch at (0, 0) while its `touchend` was where the finger lifted
 * (notebooks/ci.md, 2026-12-12). A finger lifts where it last moved.
 */
export function swipeTurn(stroke: Stroke): -1 | 0 | 1 {
  const dx = stroke.x - stroke.x0;
  const dy = stroke.y - stroke.y0;
  if (Math.abs(dx) >= SWIPE && Math.abs(dx) > 1.5 * Math.abs(dy)) {
    return dx < 0 ? 1 : -1;
  }
  return 0;
}

/** How each confidence reads, in a word, for a tooltip or a screen reader. */
export const CONFIDENCE_WORDS: Readonly<Record<Confidence, string>> = {
  verified: "Verified first-hand",
  reported: "Reported by a source",
  contested: "Contested",
};
