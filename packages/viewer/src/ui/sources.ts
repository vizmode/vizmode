/**
 * What the player shows of a story's sources: each source with the
 * claims that cite it and how sure each is, the claims checked
 * first-hand with no source, and a line's citation beside its caption.
 *
 * Every committed beat carries the story's sources as they stood when
 * it was committed, so a viewer needs nothing beyond the beats. A beat
 * committed later knows more, so later beats' entries win.
 */

import type { BeatEntry } from "@vizmode/core";
import type { SourceEntry } from "@vizmode/core/sources";
import { sourceLabel } from "@vizmode/core/sources";
import type { Citation, Confidence } from "@vizmode/scene";
import { citationOf } from "@vizmode/scene";

/** A claim the story makes, as the sources list names it. */
export interface Claim {
  /** The line as said, or what the node shows. */
  readonly text: string;
  readonly confidence: Confidence;
}

export interface SourceItem extends SourceEntry {
  readonly id: string;
  /** Its author's surname and year, as a footnote cites it. */
  readonly label: string;
  readonly claims: readonly Claim[];
}

export interface StorySources {
  /** Cited sources in the order the story first cites them, then the rest. */
  readonly items: readonly SourceItem[];
  /** Claims checked first-hand that cite no source. */
  readonly firsthand: readonly Claim[];
  readonly table: Readonly<Record<string, SourceEntry>>;
}

/** A citation beside a caption: how sure, and each source's label and link. */
export interface CaptionCite {
  readonly confidence: Confidence;
  readonly refs: readonly { readonly label: string; readonly url?: string }[];
}

const NO_SOURCES: StorySources = { items: [], firsthand: [], table: {} };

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

/** The story's sources and the claims that cite them, from its beats. */
export function storySources(entries: readonly BeatEntry[]): StorySources {
  const table: Record<string, SourceEntry> = {};
  for (const e of entries) {
    Object.assign(table, e.sources ?? {});
  }
  const claims = new Map<string, Claim[]>();
  const firsthand: Claim[] = [];
  const order: string[] = [];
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
        order.push(id);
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
        add(step.say, citeOf(step));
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
  if (order.length === 0 && firsthand.length === 0) {
    return Object.keys(table).length === 0
      ? NO_SOURCES
      : { ...NO_SOURCES, table };
  }
  const ids = [
    ...order.filter((id) => Object.hasOwn(table, id)),
    ...Object.keys(table).filter((id) => !claims.has(id)),
  ];
  return {
    items: ids.map((id) => ({
      ...table[id]!,
      id,
      label: sourceLabel(table[id]!),
      claims: claims.get(id) ?? [],
    })),
    firsthand,
    table,
  };
}

/** A line's citation as its caption shows it. */
export function captionCite(
  cite: Citation,
  table: Readonly<Record<string, SourceEntry>>,
): CaptionCite {
  return {
    confidence: cite.confidence,
    refs: cite.sources.map((id) => {
      const entry = table[id];
      return entry === undefined
        ? { label: id }
        : {
            label: sourceLabel(entry),
            ...(entry.url === undefined ? {} : { url: entry.url }),
          };
    }),
  };
}

/** How each confidence reads, in a word, for a tooltip or a screen reader. */
export const CONFIDENCE_WORDS: Readonly<Record<Confidence, string>> = {
  verified: "Verified first-hand",
  reported: "Reported by a source",
  contested: "Contested",
};
