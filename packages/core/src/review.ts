/**
 * What the gallery's review agent is shown of a submitted story: its
 * words as one JSON document (reviewInput), and the pictures of it to
 * draw (reviewFrames). Both come from the content review froze
 * (StoryContent) and the submission's public fields, never from the
 * story as it stands, so the agent judges exactly what the gallery
 * would show.
 *
 * Words. Every string of the story is a JSON string in the document,
 * never spliced into prose: the title and description, the credit, each
 * chapter's lines, with `spoken` where the voice said something the
 * caption does not show (a pronunciation entry or markup, code read
 * aloud) and `written` where the line has pronunciation markup, every
 * attribute of it, the words drawn on screen, the sources, the strings
 * in the story's own components, and the pictures it shows by where
 * they came from.
 *
 * The words on screen are the string props of every node a beat adds
 * or sets, and its params' labels: what Text, Math, labels and tables
 * draw. Words a component computes from its params are not props; the
 * string literals in its source (`componentStrings`) catch those. This
 * is the plan's fallback (notebooks/review-agent.md, "Screen text"): it
 * needs no engine, and reads every word an author wrote.
 *
 * Pictures. A beat's end frame, the state a chapter rests on, and a
 * sheet of moments through it, since a shape can appear and leave
 * before the end. They are drawn as the site's player draws them, by
 * the engine, at a share of each beat's duration, which only the engine
 * that places the moment knows (jobs.ts's DrawTile).
 *
 * Pure: no Node or DOM APIs. The hosted service draws the jobs in its
 * isolates; the eval draws them in this process.
 */

import type { Audience } from "@vizmode/scene/fold";
import type { ImageTable } from "@vizmode/scene/fold";
import type { DrawJob, JobChapter } from "./jobs.ts";
import { ASSET_HREF } from "./jobs.ts";
import type { Pronunciation } from "./host.ts";
import { spokenForm, writtenOf } from "./pronounce.ts";
import type { StoryContent } from "./story.ts";
import { base64 } from "./story.ts";

/** A source as the gallery shows it. */
export interface ReviewSource {
  readonly title: string;
  readonly by?: string;
  readonly year?: string;
  readonly url?: string;
}

/** The submission's public fields, beside its content. */
export interface ReviewSubmission {
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly audience: Audience;
  /** The name the license credits; null on a row without a license. */
  readonly credit: string | null;
  /** The license's id, "CC-BY-4.0"; null on a row without one. */
  readonly license: string | null;
  readonly sources: readonly ReviewSource[];
  /** For a copy, the story it was copied from, as the gallery credits it. */
  readonly forkedFrom: {
    readonly title: string | null;
    readonly license: string | null;
    readonly credit: string | null;
  } | null;
  /** The pronunciations the voice used, word to what it said. */
  readonly pronounce: Readonly<Record<string, string>>;
}

/** One line of narration, as the caption shows it and as it was said. */
export interface ReviewLine {
  readonly text: string;
  /** Present only where the voice said something else. */
  readonly spoken?: string;
  /**
   * The line as its author wrote it, with its `<say>` pronunciation
   * markup, present only where it has some: every pronunciation it
   * gives, the one its voice was not sent included.
   */
  readonly written?: string;
}

/** One chapter: a beat, numbered as its author sees it, from 1. */
export interface ReviewChapter {
  readonly chapter: number;
  readonly lines: readonly ReviewLine[];
  /** Words drawn on screen at any moment of the chapter, first seen first. */
  readonly screen: readonly string[];
}

/** A picture the story shows, by where it came from, never its bytes. */
export interface ReviewPicture {
  /** Its name in the story: a file's name or the URL it was added by. */
  readonly name: string;
  readonly type: string;
  readonly width: number;
  readonly height: number;
  /** Its asset key, which only code reads, to send the picture itself. */
  readonly key: string;
  /** The first chapter that shows it, from 1; null if none says. */
  readonly chapter: number | null;
}

/** The document the agent reads: every word of the story, as data. */
export interface ReviewInput {
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly audience: Audience;
  readonly credit: string | null;
  readonly license: string | null;
  readonly forkedFrom: ReviewSubmission["forkedFrom"];
  readonly chapters: readonly ReviewChapter[];
  readonly pronounce: Readonly<Record<string, string>>;
  readonly sources: readonly ReviewSource[];
  readonly componentStrings: readonly string[];
  readonly pictures: readonly ReviewPicture[];
}

/** The most characters of component strings the document carries. */
export const COMPONENT_STRINGS_LIMIT = 4000;

/**
 * Props whose strings are structure rather than words: ids, component
 * names, timing, styles, colors and placement. Every other string a
 * beat gives a node is a word it may draw.
 */
const STRUCTURE = new Set([
  "id",
  "use",
  "at",
  "after",
  "with",
  "style",
  "ease",
  "color",
  "colors",
  "fill",
  "stroke",
  "background",
  "weight",
  "side",
  "align",
  "anchor",
  "beside",
  "below",
  "above",
  "within",
  "src",
  "$",
  "say",
  "set",
  "remove",
  "library",
  "font",
  "mode",
  "camera",
  "focus",
  "kind",
]);

/** The words drawn on screen in a beat, first seen first. */
export function screenStrings(beat: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (value: unknown, key: string | undefined): void => {
    if (key !== undefined && STRUCTURE.has(key)) {
      return;
    }
    if (typeof value === "string") {
      const text = value.trim();
      if (text !== "" && !seen.has(text)) {
        seen.add(text);
        out.push(text);
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        walk(item, undefined);
      }
      return;
    }
    if (value !== null && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        walk(v, k);
      }
    }
  };
  const b = beat as {
    readonly script?: unknown;
    readonly params?: unknown;
    readonly scene?: unknown;
  };
  walk(b.scene, undefined);
  walk(b.params, undefined);
  walk(b.script, undefined);
  return out;
}

/** Strings the compiler and module system write, which no one draws. */
const MACHINE = new Set(["use strict", "__esModule", "default", "object"]);

/**
 * The string literals in components' sources, deduplicated, at most
 * COMPONENT_STRINGS_LIMIT characters in all: words a component may draw
 * only at some values of its params.
 */
export function componentStrings(sources: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let size = 0;
  const literal =
    /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
  for (const source of sources) {
    for (const m of source.matchAll(literal)) {
      const raw = m[1] ?? m[2] ?? m[3] ?? "";
      // A template's own words, without what it interpolates.
      const text = raw
        .replace(/\$\{[^}]*\}/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (
        text === "" ||
        seen.has(text) ||
        MACHINE.has(text) ||
        !/\p{L}/u.test(text)
      ) {
        continue;
      }
      if (size + text.length > COMPONENT_STRINGS_LIMIT) {
        return out;
      }
      seen.add(text);
      out.push(text);
      size += text.length;
    }
  }
  return out;
}

/**
 * The document the agent reads of a submission: its public fields and
 * its content's words, deterministic for the same submission, so its
 * digest names it. `voice` is how the service's voice takes a
 * pronunciation (elevenlabs.ts's pronunciationOn), so `spoken` is what
 * that voice is sent.
 */
export function reviewInput(
  content: StoryContent,
  submission: ReviewSubmission,
  voice: Pronunciation = "respelling",
): ReviewInput {
  const chapters = content.beats.map((entry, i): ReviewChapter => ({
    chapter: i + 1,
    lines: entry.lines.map((line) => {
      const spoken = spokenForm(
        writtenOf(line),
        submission.pronounce,
        voice,
      ).text;
      return {
        text: line.text,
        ...(spoken === line.text ? {} : { spoken }),
        ...(line.say === undefined ? {} : { written: line.say }),
      };
    }),
    screen: screenStrings(entry.beat),
  }));
  const sources = content.beats.flatMap((entry) =>
    Object.values(entry.beat.library ?? {}).filter((s) => s !== null),
  );
  return {
    title: submission.title,
    description: submission.description,
    category: submission.category,
    audience: submission.audience,
    credit: submission.credit,
    license: submission.license,
    forkedFrom: submission.forkedFrom,
    chapters,
    pronounce: submission.pronounce,
    sources: submission.sources,
    componentStrings: componentStrings(sources),
    pictures: picturesOf(content),
  };
}

/**
 * Each distinct picture the story shows, by key, named as it was
 * added, with the first chapter whose table holds it.
 */
export function picturesOf(content: StoryContent): ReviewPicture[] {
  const byKey = new Map<string, ReviewPicture>();
  content.beats.forEach((entry, i) => {
    for (const [name, image] of Object.entries(entry.images ?? {})) {
      if (!byKey.has(image.key)) {
        byKey.set(image.key, {
          name,
          type: typeOfKey(image.key),
          width: image.width,
          height: image.height,
          key: image.key,
          chapter: i + 1,
        });
      }
    }
  });
  return [...byKey.values()];
}

/** A picture's type, by its asset key's extension (images.ts's imageKey). */
function typeOfKey(key: string): string {
  const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
  return ext === "jpg" ? "image/jpeg" : `image/${ext}`;
}

/** The size, in pixels, review draws each kind of picture at. */
export const REVIEW_FRAME = {
  /** A beat's end frame: 768×432, 448 visual tokens. */
  end: 768,
  /** A beat's sheet of moments: FILM_MOMENTS in FILM_COLUMNS. */
  film: 1024,
  /** The poster and the story's own pictures, on their long edge. */
  picture: 768,
} as const;

/** How many moments a beat's sheet shows, and in how many columns. */
export const FILM_MOMENTS = 6;
export const FILM_COLUMNS = 3;

/** One picture to draw, and how the agent is told what it is. */
export interface ReviewFrame {
  readonly kind: "end-frame" | "film";
  /** The chapter, from 1. */
  readonly chapter: number;
  /** Our own words before the picture: "chapter 3, end frame". */
  readonly label: string;
  readonly job: DrawJob;
}

/** The chapters a draw job places moments in, as the player plays them. */
export function reviewChapters(content: StoryContent): JobChapter[] {
  return content.beats.map((entry) => ({
    id: entry.id,
    beat: entry.beat,
    library: entry.library,
    lines: entry.lines,
    ...(entry.audience === undefined ? {} : { audience: entry.audience }),
  }));
}

/**
 * Every picture a beat may show, by name: each beat's own table, a
 * later beat's entry over an earlier one's of the same name.
 */
export function reviewImages(content: StoryContent): ImageTable {
  const images: Record<string, ImageTable[string]> = {};
  for (const entry of content.beats) {
    Object.assign(images, entry.images ?? {});
  }
  return images;
}

/**
 * The pictures review draws of a submission: for each beat, its end
 * frame, and a sheet of FILM_MOMENTS moments spread through it, at the
 * middle of each sixth, so none repeats its end. Each job carries the
 * chapters up to its own beat, which its moments are placed in.
 */
export function reviewFrames(content: StoryContent): ReviewFrame[] {
  const chapters = reviewChapters(content);
  const images = reviewImages(content);
  const withImages = Object.keys(images).length === 0 ? {} : { images };
  const frames: ReviewFrame[] = [];
  chapters.forEach((_, i) => {
    const upTo = chapters.slice(0, i + 1);
    frames.push({
      kind: "end-frame",
      chapter: i + 1,
      label: `chapter ${i + 1}, end frame`,
      job: {
        chapters: upTo,
        tiles: [{ chapter: i, share: 1, mode: "alone" }],
        width: REVIEW_FRAME.end,
        ...withImages,
      },
    });
    frames.push({
      kind: "film",
      chapter: i + 1,
      label: `chapter ${i + 1}, ${FILM_MOMENTS} moments in order, left to right, top to bottom`,
      job: {
        chapters: upTo,
        tiles: Array.from({ length: FILM_MOMENTS }, (_, k) => ({
          chapter: i,
          share: (k + 0.5) / FILM_MOMENTS,
          mode: "alone" as const,
        })),
        width: REVIEW_FRAME.film,
        columns: FILM_COLUMNS,
        ...withImages,
      },
    });
  });
  return frames;
}

/**
 * Visual tokens an image of this size costs Claude: one per 28×28
 * patch (Anthropic's vision docs), before any downscaling, which none
 * of review's sizes reaches.
 */
export function visualTokens(width: number, height: number): number {
  return Math.ceil(width / 28) * Math.ceil(height / 28);
}

/**
 * An SVG that draws a picture at most `longEdge` pixels on its long
 * edge, never larger than it is: what resvg rasterizes to downscale
 * the poster and the story's own pictures, so no other image library
 * is needed. `href` is the picture as a data: URL.
 */
export function scaledPictureSvg(
  href: string,
  width: number,
  height: number,
  longEdge: number,
): { svg: string; width: number; height: number } {
  const scale = Math.min(1, longEdge / Math.max(width, height, 1));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<image width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="${href}" href="${href}"/></svg>`;
  return { svg, width: w, height: h };
}

/**
 * Whether a GIF's bytes hold more than one frame: an image descriptor
 * (0x2C) after the first, found by walking its blocks. Claude reads
 * only a GIF's first frame, so review holds one that moves.
 */
export function isAnimatedGif(bytes: Uint8Array): boolean {
  if (
    bytes.length < 13 ||
    String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!) !== "GIF"
  ) {
    return false;
  }
  let at = 13;
  const flags = bytes[10]!;
  if ((flags & 0x80) !== 0) {
    at += 3 * (1 << ((flags & 0x07) + 1));
  }
  let frames = 0;
  const skipBlocks = (): void => {
    while (at < bytes.length) {
      const size = bytes[at]!;
      at += 1;
      if (size === 0) {
        return;
      }
      at += size;
    }
  };
  while (at < bytes.length) {
    const marker = bytes[at]!;
    if (marker === 0x2c) {
      frames++;
      if (frames > 1) {
        return true;
      }
      const local = bytes[at + 9] ?? 0;
      at += 10;
      if ((local & 0x80) !== 0) {
        at += 3 * (1 << ((local & 0x07) + 1));
      }
      at += 1; // LZW minimum code size
      skipBlocks();
    } else if (marker === 0x21) {
      at += 2;
      skipBlocks();
    } else {
      return false;
    }
  }
  return false;
}

/** A picture review drew or scaled, as the agent is shown it. */
export interface ReviewPicturePng {
  readonly kind: "poster" | "end-frame" | "film" | "picture";
  /** The chapter, from 1, for a beat's pictures; null otherwise. */
  readonly chapter: number | null;
  readonly label: string;
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** Why review holds a story without asking the model, by what it found. */
export type PictureHold =
  | "animated-gif"
  | "too-many-pictures"
  | "unreadable-picture";

/** The most distinct pictures of their own a story may show for review. */
export const MAX_REVIEW_PICTURES = 8;

/** What drawing review's pictures needs from where it runs. */
export interface ReviewDrawing {
  /** Runs a draw job in an engine loaded with the content's libraries. */
  draw(job: DrawJob): Promise<{ readonly svg: string }>;
  /** Rasterizes SVG with resvg. */
  png(svg: string): Promise<Uint8Array>;
  /** An asset's bytes by key, as the story's pictures are kept. */
  asset(
    key: string,
  ): Promise<{ readonly type: string; readonly bytes: Uint8Array } | null>;
}

/**
 * Draws every picture review shows of a submission, in the order the
 * agent sees them: the poster (scaled from the one the gallery shows),
 * then each chapter's end frame and sheet of moments, then each of the
 * story's own pictures, scaled. Answers the holds that need no model:
 * an animated GIF, more than MAX_REVIEW_PICTURES pictures, or one that
 * can't be read.
 */
export async function drawReview(
  content: StoryContent,
  poster: Uint8Array | null,
  on: ReviewDrawing,
): Promise<{ pictures: ReviewPicturePng[]; holds: PictureHold[] }> {
  const pictures: ReviewPicturePng[] = [];
  const holds: PictureHold[] = [];
  const own = picturesOf(content);
  const assets = new Map<string, { type: string; bytes: Uint8Array }>();
  for (const p of own) {
    const asset = await on.asset(p.key);
    if (asset !== null) {
      assets.set(p.key, asset);
    }
  }
  const href = (key: string): string | undefined => {
    const asset = assets.get(key);
    return asset === undefined
      ? undefined
      : `data:${asset.type};base64,${base64(asset.bytes)}`;
  };
  if (poster !== null) {
    const size = pngSize(poster);
    if (size !== null) {
      pictures.push(
        await scaled(
          on,
          "poster",
          null,
          "the poster, the gallery's picture of the story",
          `data:image/png;base64,${base64(poster)}`,
          size,
        ),
      );
    }
  }
  for (const frame of reviewFrames(content)) {
    const drawing = await on.draw(frame.job);
    const svg = drawing.svg.replace(
      new RegExp(`${ASSET_HREF}([\\w.-]+)`, "g"),
      (whole, key: string) => href(key) ?? whole,
    );
    const png = await on.png(svg);
    const size = pngSize(png) ?? { width: 0, height: 0 };
    pictures.push({
      kind: frame.kind,
      chapter: frame.chapter,
      label: frame.label,
      png,
      ...size,
    });
  }
  if (own.length > MAX_REVIEW_PICTURES) {
    holds.push("too-many-pictures");
    return { pictures, holds };
  }
  for (const p of own) {
    const asset = assets.get(p.key);
    if (asset === undefined) {
      holds.push("unreadable-picture");
      continue;
    }
    if (p.type === "image/gif" && isAnimatedGif(asset.bytes)) {
      holds.push("animated-gif");
    }
    try {
      pictures.push(
        await scaled(
          on,
          "picture",
          p.chapter,
          `the story's own picture "${p.name}"`,
          href(p.key)!,
          p,
        ),
      );
    } catch {
      holds.push("unreadable-picture");
    }
  }
  return { pictures, holds: [...new Set(holds)] };
}

async function scaled(
  on: ReviewDrawing,
  kind: "poster" | "picture",
  chapter: number | null,
  label: string,
  href: string,
  size: { readonly width: number; readonly height: number },
): Promise<ReviewPicturePng> {
  const s = scaledPictureSvg(
    href,
    size.width,
    size.height,
    REVIEW_FRAME.picture,
  );
  const png = await on.png(s.svg);
  return { kind, chapter, label, png, width: s.width, height: s.height };
}

/**
 * The draw job of a story's poster, from its frozen content, as a
 * session draws its own (Session.posterFrame): the moment the content
 * names, or the end of its last beat where it names none or a beat it
 * lacks, `width` wide, dark or `light`. Null for content with no beats.
 */
export function posterJob(
  content: StoryContent,
  width: number,
  light: boolean,
): DrawJob | null {
  const chapters = reviewChapters(content);
  if (chapters.length === 0) {
    return null;
  }
  const named = content.poster;
  const found =
    named === undefined ? -1 : chapters.findIndex((c) => c.id === named.beat);
  const index = found < 0 ? chapters.length - 1 : found;
  const at = found < 0 ? "end" : named!.at;
  const images = reviewImages(content);
  return {
    chapters: chapters.slice(0, index + 1),
    tiles: [{ chapter: index, at, mode: "alone" }],
    width,
    ...(light ? { light: true } : {}),
    ...(Object.keys(images).length === 0 ? {} : { images }),
  };
}

/**
 * A story's poster drawn from its frozen content (posterJob), its
 * pictures put in from their assets before it is rasterized. Null for
 * content with no beats.
 */
export async function drawPoster(
  content: StoryContent,
  width: number,
  light: boolean,
  on: ReviewDrawing,
): Promise<Uint8Array | null> {
  const job = posterJob(content, width, light);
  if (job === null) {
    return null;
  }
  const drawing = await on.draw(job);
  const pattern = new RegExp(`${ASSET_HREF}([\\w.-]+)`, "g");
  const hrefs = new Map<string, string>();
  for (const [, key] of drawing.svg.matchAll(pattern)) {
    if (!hrefs.has(key!)) {
      const asset = await on.asset(key!);
      if (asset !== null) {
        hrefs.set(key!, `data:${asset.type};base64,${base64(asset.bytes)}`);
      }
    }
  }
  return on.png(
    drawing.svg.replace(
      pattern,
      (whole, key: string) => hrefs.get(key) ?? whole,
    ),
  );
}

/** A PNG's size from its header, or null for bytes that aren't one. */
export function pngSize(
  png: Uint8Array,
): { width: number; height: number } | null {
  if (
    png.length < 24 ||
    png[1] !== 0x50 ||
    png[2] !== 0x4e ||
    png[3] !== 0x47
  ) {
    return null;
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
