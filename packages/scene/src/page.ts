/**
 * Page: a stylized page of writing, with its paragraphs, lines and
 * sentences addressable, to point at, highlight and fade. Explaining
 * how to write a paper, read a contract or review a change all want a
 * page whose parts can be named, and a session wrote its own in about
 * forty lines.
 *
 * A paragraph is real text, wrapped to the page, or a stand-in for
 * text: a number of lines, or sentences of so many words, drawn as
 * bars the length of words, as a designer greeks a layout. Real text
 * reads but takes room; stand-ins show the shape of an argument, where
 * its topic sentences are and how long it runs, at any length.
 *
 * Every piece of the drawing is keyed by what it is a piece of, so
 * "page.s3" is the third sentence wherever its words fall, "page.t2"
 * the second paragraph's topic sentence, "page.l7" the seventh line and
 * "page.p2" the second paragraph. Focus, pulse, Callouts and Notes find
 * them by those names. A sentence that runs over two lines is two
 * pieces under one key, so a focus lights that sentence and not the
 * rest of its lines.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const nameSchema = z
  .string()
  .regex(
    NAME,
    'a name is letters, digits and "_", starting with a letter, such as "method" or "claim"',
  );

const paragraphSchema = z.union([
  z.number().int().positive(),
  z.string().min(1),
  z
    .object({
      text: z.string().min(1).optional(),
      lines: z.number().int().positive().optional(),
      sentences: z.array(z.number().int().positive()).min(1).optional(),
      name: nameSchema.optional(),
    })
    .refine(
      (p) =>
        [p.text, p.lines, p.sentences].filter((x) => x !== undefined).length ===
        1,
      {
        message:
          'give a paragraph one of "text" (real text), "lines" (a number of lines) or "sentences" (each one\'s length in words)',
      },
    ),
]);

const STYLES = ["highlight", "underline", "box", "strike", "squiggle"] as const;

const DEFAULT_COLOR: Record<(typeof STYLES)[number], string> = {
  highlight: "yellow",
  underline: "yellow",
  box: "yellow",
  strike: "red",
  squiggle: "red",
};

const emphasisSchema = z
  .object({
    /** A part of the page: "s3", "t2", "l7", "p2" or a paragraph's name. */
    part: z.string().optional(),
    /** A phrase of the page's text, "phrase#2" for its second use. */
    text: z.string().min(1).optional(),
    style: z.enum(STYLES).default("highlight"),
    color: z.string().optional(),
    name: nameSchema.optional(),
  })
  .refine((e) => (e.part === undefined) !== (e.text === undefined), {
    message: 'give exactly one of "part" or "text"',
  });

const pageProps = z.object({
  paragraphs: z.array(paragraphSchema).min(1),
  /** A heading: its text, or true for a stand-in bar. */
  title: z.union([z.string().min(1), z.boolean()]).optional(),
  width: z.number().positive().default(5),
  /** The size of the text; stand-in lines are spaced as text this size. */
  size: z.number().positive().default(0.24),
  emphasis: z.array(emphasisSchema).default([]),
  /** From 0 to 1: fades every sentence but the topic sentences. */
  skim: z.number().default(0),
  /** A color for the topic sentences, to set them apart. */
  topic: z.string().optional(),
  color: z.string().optional(),
  /** The sheet behind the text; false for the text alone. */
  sheet: z.boolean().default(true),
  /** Varies the stand-in words' lengths. */
  seed: z.number().int().default(1),
});

type PageProps = z.infer<typeof pageProps>;
type Paragraph = z.infer<typeof paragraphSchema>;
type Emphasis = z.infer<typeof emphasisSchema>;

/** Space between the sheet's edge and the text. */
const PAD = 0.4;

/** A stand-in letter's width, and a stand-in line's thickness, by size. */
const STAND_IN_LETTER = 0.3;
const STAND_IN_THICK = 0.42;

/** A word laid on a line: its extent, and where it came from. */
interface Word {
  readonly x0: number;
  readonly x1: number;
  /** The sentence it belongs to, numbered through the page from 1. */
  readonly sentence: number;
  /** For real text: the word and where it starts in its paragraph. */
  readonly text?: string;
  readonly at?: number;
}

interface Line {
  /** Numbered through the page from 1. */
  readonly n: number;
  /** The middle of the line. */
  readonly y: number;
  readonly words: readonly Word[];
}

interface Para {
  readonly name: string;
  readonly lines: readonly Line[];
  /** Its first sentence, the topic; for bare lines, its first line. */
  readonly topic: number;
  /** Whether its sentences are known, rather than lines alone. */
  readonly sentences: boolean;
  /** Its real text, when it has some. */
  readonly text?: string;
}

interface Laid {
  readonly paras: readonly Para[];
  readonly width: number;
  readonly height: number;
  /** The text column's edges and the line pitch. */
  readonly x0: number;
  readonly x1: number;
  readonly pitch: number;
  readonly title?: { readonly top: number; readonly bottom: number };
  /** A string's advance at the text's size, to place characters. */
  readonly measure: (s: string) => number;
}

function paragraphName(p: unknown, i: number): string {
  const own =
    typeof p === "object" && p !== null
      ? (p as { name?: unknown }).name
      : undefined;
  return typeof own === "string" ? own : `p${i + 1}`;
}

/**
 * Refuses a name the page gives a piece of its own, "s3" or "title",
 * which would make "page.s3" mean two things.
 */
function ownName(name: string, prop: string): void {
  if (/^[ptsle]\d+$/.test(name) || name === "title" || name === "sheet") {
    throw new RenderError(
      `"${name}" names a piece the page draws itself; give another name, such as "method" or "claim"`,
      prop,
    );
  }
}

/**
 * Splits text into sentences, each with where it starts. A sentence
 * ends at a stop followed by a space and a word that does not start in
 * lower case, so "1.5 °C" and "e.g. the" stay whole.
 */
function sentencesOf(text: string): { text: string; at: number }[] {
  const out: { text: string; at: number }[] = [];
  const end = /[.!?]+["”’)\]]*\s+(?=[^\s\p{Ll}])/gu;
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = end.exec(text)) !== null) {
    const stop = m.index + m[0].length;
    out.push({ text: text.slice(at, stop), at });
    at = stop;
  }
  if (at < text.length) {
    out.push({ text: text.slice(at), at });
  }
  return out;
}

/**
 * Lays the page out from the top: the title, then each paragraph's
 * lines, real text wrapped greedily as the shaper wraps it, stand-in
 * words justified to the column but for each paragraph's last line.
 */
function layOut(p: PageProps, ctx: RenderContext): Laid {
  const width = p.width;
  const x0 = -width / 2 + PAD;
  const x1 = width / 2 - PAD;
  const column = x1 - x0;
  if (column <= p.size * 4) {
    throw new RenderError(
      `the page is too narrow for its text: give a "width" of at least ${(p.size * 4 + 2 * PAD).toFixed(1)}`,
      "width",
    );
  }
  // Stand-ins need not be read, so they are set closer than text: a
  // page of them looks like a page seen from arm's length.
  const real = p.paragraphs.some(
    (q) =>
      typeof q === "string" || (typeof q === "object" && q.text !== undefined),
  );
  const pitch = p.size * (real ? 1.5 : 1.25);
  const advance = (s: string) => {
    const b = ctx.measure({ kind: "text", text: s, size: p.size });
    return b.x1 - b.x0;
  };
  const space = advance("x x") - 2 * advance("x");
  let y = -PAD;
  // A title takes the lines it wraps to; a stand-in title, one line.
  let title: { top: number; bottom: number } | undefined;
  if (typeof p.title === "string") {
    const b = ctx.measure(titleText(p.title, p, column));
    title = { top: y, bottom: y - (b.y1 - b.y0) };
  } else if (p.title === true) {
    title = { top: y, bottom: y - pitch };
  }
  if (title !== undefined) {
    y = title.bottom - p.size * 0.9;
  }
  const names = new Set<string>();
  let n = 1;
  let sentence = 1;
  const paras = p.paragraphs.map((spec, i): Para => {
    const name = paragraphName(spec, i);
    if (typeof spec === "object" && spec.name !== undefined) {
      ownName(spec.name, `paragraphs[${i}].name`);
    }
    if (names.has(name)) {
      throw new RenderError(
        `two paragraphs are named "${name}"; give each its own "name"`,
        `paragraphs[${i}]`,
      );
    }
    names.add(name);
    const words = wordsOf(spec, i, p, column, advance, space);
    const rows = breakLines(words.list, column, words.gap);
    const firstSentence = sentence;
    const lines = rows.map((row, k): Line => {
      const last = k === rows.length - 1;
      const justify = words.text === undefined && !last && row.length > 1;
      const used = row.reduce((s, w) => s + w.width, 0);
      const gaps = row.length - 1;
      const extra = justify ? (column - used - gaps * words.gap) / gaps : 0;
      let x = x0;
      const laid = row.map((w): Word => {
        const out: Word = {
          x0: x,
          x1: x + w.width,
          sentence: firstSentence + w.sentence,
          ...(w.text === undefined ? {} : { text: w.text, at: w.at! }),
        };
        x += w.width + words.gap + extra;
        return out;
      });
      const line: Line = { n: n++, y: y - pitch / 2, words: laid };
      y -= pitch;
      return line;
    });
    sentence += words.sentences;
    y -= pitch * 0.6;
    return {
      name,
      lines,
      topic: firstSentence,
      sentences: words.sentences > 0 && words.known,
      ...(words.text === undefined ? {} : { text: words.text }),
    };
  });
  const height = -(y + pitch * 0.6) + PAD;
  return {
    paras,
    width,
    height,
    x0,
    x1,
    pitch,
    ...(title === undefined ? {} : { title }),
    measure: advance,
  };
}

interface Piece {
  readonly width: number;
  /** Its sentence, counted within the paragraph from 0. */
  readonly sentence: number;
  readonly text?: string;
  readonly at?: number;
}

/**
 * A paragraph's words: real ones measured, or stand-ins of seeded
 * lengths. Bare lines come out as words enough to fill that many lines,
 * the last of them part full.
 */
function wordsOf(
  spec: Paragraph,
  i: number,
  p: PageProps,
  column: number,
  advance: (s: string) => number,
  space: number,
): {
  list: Piece[];
  gap: number;
  sentences: number;
  known: boolean;
  text?: string;
} {
  const text =
    typeof spec === "string"
      ? spec
      : typeof spec === "object"
        ? spec.text
        : undefined;
  if (text !== undefined) {
    const list: Piece[] = [];
    const sentences = sentencesOf(text);
    sentences.forEach((s, k) => {
      const re = /\S+/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(s.text)) !== null) {
        list.push({
          width: advance(m[0]),
          sentence: k,
          text: m[0],
          at: s.at + m.index,
        });
      }
    });
    return { list, gap: space, sentences: sentences.length, known: true, text };
  }
  // Stand-in words: two to eight letters long, as English words are,
  // in letters narrower than the text's, as if set smaller.
  const random = mulberry(p.seed * 7919 + i * 104729);
  const letter = p.size * STAND_IN_LETTER;
  const gap = p.size * STAND_IN_THICK;
  const word = () => (2 + Math.floor(random() * 7)) * letter;
  const counts =
    typeof spec === "object" && spec.sentences !== undefined
      ? spec.sentences
      : undefined;
  if (counts !== undefined) {
    const list = counts.flatMap((count, k) =>
      Array.from({ length: count }, () => ({ width: word(), sentence: k })),
    );
    return { list, gap, sentences: counts.length, known: true };
  }
  const lines =
    typeof spec === "number"
      ? spec
      : typeof spec === "object"
        ? spec.lines!
        : 1;
  const list: Piece[] = [];
  for (let k = 0; k < lines; k++) {
    // Each line filled to the column, the last to between a third and
    // four fifths of it, so the paragraph ends as paragraphs do.
    const room = k === lines - 1 ? column * (0.35 + 0.45 * random()) : column;
    let used = 0;
    let first = true;
    while (true) {
      const w = Math.min(word(), column);
      const next = used + (first ? 0 : gap) + w;
      if (!first && next > room) {
        break;
      }
      list.push({ width: w, sentence: 0 });
      used = next;
      first = false;
    }
    // The line ends here, and the next starts afresh.
    if (k < lines - 1) {
      list.push({ width: BREAK, sentence: 0 });
    }
  }
  return { list, gap, sentences: 1, known: false };
}

/** A word of this width ends its line, wherever the line has got to. */
const BREAK = -1;

/**
 * Breaks words into lines no wider than the column, greedily, and
 * wherever a BREAK says.
 */
function breakLines(words: readonly Piece[], column: number, gap: number) {
  const rows: Piece[][] = [[]];
  let used = 0;
  for (const w of words) {
    const row = rows.at(-1)!;
    if (w.width === BREAK) {
      rows.push([]);
      used = 0;
      continue;
    }
    const need = (row.length > 0 ? gap : 0) + w.width;
    if (row.length > 0 && used + need > column + 1e-9) {
      rows.push([w]);
      used = w.width;
    } else {
      row.push(w);
      used += need;
    }
  }
  return rows.filter((r) => r.length > 0);
}

/** Mulberry32, seeded: the same page draws the same words. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A run of words on one line: where an emphasis is drawn. */
interface Run {
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
}

/** The runs a part covers: a line, a sentence, a topic, a paragraph. */
function partRuns(laid: Laid, part: string): Run[] | undefined {
  const lines = laid.paras.flatMap((q) => q.lines);
  const whole = (l: Line): Run => ({
    x0: l.words[0]!.x0,
    x1: l.words.at(-1)!.x1,
    y: l.y,
  });
  const para = laid.paras.find((q) => q.name === part);
  if (para !== undefined) {
    return para.lines.map(whole);
  }
  let m = /^l(\d+)$/.exec(part);
  if (m !== null) {
    const l = lines.find((x) => x.n === Number(m![1]));
    return l === undefined ? undefined : [whole(l)];
  }
  m = /^t(\d+)$/.exec(part);
  if (m !== null) {
    const q = laid.paras[Number(m[1]) - 1];
    if (q === undefined) {
      return undefined;
    }
    return q.sentences ? sentenceRuns(q.lines, q.topic) : [whole(q.lines[0]!)];
  }
  m = /^s(\d+)$/.exec(part);
  if (m !== null) {
    const runs = sentenceRuns(lines, Number(m[1]));
    return runs.length === 0 ? undefined : runs;
  }
  return undefined;
}

function sentenceRuns(lines: readonly Line[], s: number): Run[] {
  return lines.flatMap((l) => {
    const ws = l.words.filter((w) => w.sentence === s);
    return ws.length === 0
      ? []
      : [{ x0: ws[0]!.x0, x1: ws.at(-1)!.x1, y: l.y }];
  });
}

/** The runs a phrase of the text covers, or why it covers none. */
function phraseRuns(laid: Laid, phrase: string): Run[] | string {
  const hash = phrase.lastIndexOf("#");
  const nth =
    hash > 0 && /^\d+$/.test(phrase.slice(hash + 1))
      ? Number(phrase.slice(hash + 1))
      : 1;
  const want = nth === 1 && hash <= 0 ? phrase : phrase.slice(0, hash);
  if (laid.paras.every((q) => q.text === undefined)) {
    return `the page has no text to find "${want}" in: its paragraphs are stand-in lines; mark a part instead, such as {"part": "s2"}`;
  }
  let seen = 0;
  for (const q of laid.paras) {
    if (q.text === undefined) {
      continue;
    }
    let from = 0;
    while (true) {
      const at = q.text.indexOf(want, from);
      if (at < 0) {
        break;
      }
      from = at + 1;
      if (++seen === nth) {
        return charRuns(laid, q, at, at + want.length);
      }
    }
  }
  return seen === 0
    ? `"${want}" is not in the page's text; give a phrase as it is written there`
    : `"${phrase}" marks nothing: "${want}" appears ${seen === 1 ? "once" : `${seen} times`}`;
}

/** The runs covering characters a to b of a paragraph's text. */
function charRuns(laid: Laid, q: Para, a: number, b: number): Run[] {
  const runs: Run[] = [];
  for (const l of q.lines) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const w of l.words) {
      const s = w.at!;
      const e = s + w.text!.length;
      if (e <= a || s >= b) {
        continue;
      }
      const left = w.x0 + laid.measure(w.text!.slice(0, Math.max(0, a - s)));
      const right =
        b >= e ? w.x1 : w.x0 + laid.measure(w.text!.slice(0, b - s));
      lo = Math.min(lo, left);
      hi = Math.max(hi, right);
    }
    if (lo < hi) {
      runs.push({ x0: lo, x1: hi, y: l.y });
    }
  }
  return runs;
}

/** What the page has, for a message about a name it lacks. */
function partNames(laid: Laid): string[] {
  const lines = laid.paras.flatMap((q) => q.lines);
  const sentences = new Set(
    lines.flatMap((l) => l.words.map((w) => w.sentence)),
  );
  const out = laid.paras.map((q) => q.name);
  out.push(...laid.paras.map((_, i) => `t${i + 1}`));
  out.push(...lines.map((l) => `l${l.n}`));
  if (laid.paras.some((q) => q.sentences)) {
    out.push(...[...sentences].map((s) => `s${s}`));
  }
  return out;
}

export const Page = component({
  describe:
    'A page of writing with parts to point at, highlight and fade: a paper, an abstract, a contract, a change under review. paragraphs: each real text ("Cities are getting hotter. …"), a number of stand-in lines (4), or {"sentences": [12, 20, 9]}, stand-in sentences of so many words; {"text" | "lines" | "sentences", "name"} names one. title: a heading, or true for a stand-in. Parts: "page.p2" a paragraph (or its name), "page.t2" its topic sentence (for bare lines, its first line), "page.s3" the third sentence of the page, "page.l7" the seventh line, for focus, pulse, Callouts, Notes and Connectors. emphasis: [{"text": "1.5 °C"} (a phrase, "phrase#2" for its second use) or {"part": "s3"}, "style": highlight (default), underline, box, strike or squiggle, "color", "name"}], each a part by its name (e1, e2, … by default); set it and it moves. skim: 0 to 1 fades all but the topic sentences; topic: a color for them. width (default 5) and size (0.24) set the column.',
  props: pageProps,
  arrivals: (props) => {
    const paragraphs = (props as { paragraphs?: unknown } | undefined)
      ?.paragraphs;
    return Array.isArray(paragraphs)
      ? paragraphs.map((q: unknown, i) => paragraphName(q, i))
      : undefined;
  },
  render: (p, ctx) => drawPage(p, ctx),
  bounds: (p, ctx) => {
    const laid = layOut(p, ctx);
    return [-laid.width / 2, -laid.height, laid.width / 2, 0];
  },
  parts: (p, ctx) => {
    const laid = layOut(p, ctx);
    const out: Record<string, [number, number, number, number]> = {};
    const half = laid.pitch / 2;
    for (const q of laid.paras) {
      out[q.name] = [
        laid.x0,
        q.lines.at(-1)!.y - half,
        laid.x1,
        q.lines[0]!.y + half,
      ];
      for (const l of q.lines) {
        out[`l${l.n}`] = [laid.x0, l.y - half, laid.x1, l.y + half];
      }
    }
    // A sentence or a topic is the band of the lines it runs over, the
    // column's width, so a leader to it starts clear of the text, even
    // from a sentence that ends partway along a line. A focus on one
    // still lights its own words, which are keyed by it.
    const lines = laid.paras.flatMap((q) => q.lines);
    const band = (runs: readonly Run[]): [number, number, number, number] => [
      laid.x0,
      Math.min(...runs.map((r) => r.y)) - half,
      laid.x1,
      Math.max(...runs.map((r) => r.y)) + half,
    ];
    const sentences = new Set(
      lines.flatMap((l) => l.words.map((w) => w.sentence)),
    );
    laid.paras.forEach((q, i) => {
      out[`t${i + 1}`] = band(partRuns(laid, `t${i + 1}`)!);
    });
    if (laid.paras.some((q) => q.sentences)) {
      for (const k of sentences) {
        out[`s${k}`] = band(sentenceRuns(lines, k));
      }
    }
    if (laid.title !== undefined) {
      out.title = [laid.x0, laid.title.bottom, laid.x1, laid.title.top];
    }
    return out;
  },
});

function drawPage(p: PageProps, ctx: RenderContext): Element[] {
  const laid = layOut(p, ctx);
  const out: Element[] = [];
  if (p.sheet) {
    out.push(sheet(laid));
  }
  const ink =
    p.color ?? (laid.paras.some((q) => q.text !== undefined) ? "ink" : "gray");
  const title = laid.title;
  if (title !== undefined) {
    out.push(
      typeof p.title === "string"
        ? {
            ...titleText(p.title, p, laid.x1 - laid.x0),
            at: [laid.x0, title.top],
          }
        : bar(
            "title",
            [
              {
                x0: laid.x0,
                x1: laid.x0 + (laid.x1 - laid.x0) * 0.6,
                y: (title.top + title.bottom) / 2,
              },
            ],
            p.size * 0.6,
            ink,
          ),
    );
  }
  // Emphasis: a highlight goes behind the words, the rest over them.
  const marks = emphasisMarks(p, laid, ctx);
  out.push(...marks.behind);
  const fade = 1 - 0.75 * Math.min(1, Math.max(0, p.skim));
  laid.paras.forEach((q) => {
    out.push({
      kind: "group",
      key: q.name,
      children: q.lines.map((l, k): Element => {
        // A line's words in runs by sentence, each keyed by its
        // sentence, and the topic's wrapped once more by its paragraph's
        // topic name, so both names find it.
        const runs: { s: number; words: Word[] }[] = [];
        for (const w of l.words) {
          const last = runs.at(-1);
          if (last?.s === w.sentence) {
            last.words.push(w);
          } else {
            runs.push({ s: w.sentence, words: [w] });
          }
        }
        const t = laid.paras.indexOf(q) + 1;
        return {
          kind: "group",
          key: `l${l.n}`,
          children: runs.map((r): Element => {
            const topic = q.sentences ? r.s === q.topic : k === 0;
            const color = topic && p.topic !== undefined ? p.topic : ink;
            const opacity = topic ? 1 : fade;
            const piece: Element =
              q.text === undefined
                ? bar(
                    `s${r.s}`,
                    r.words.map((w) => ({ x0: w.x0, x1: w.x1, y: l.y })),
                    p.size * STAND_IN_THICK,
                    color,
                    opacity,
                  )
                : textRun(`s${r.s}`, r.words, l.y, p.size, color, opacity);
            return topic
              ? { kind: "group", key: `t${t}`, children: [piece] }
              : piece;
          }),
        };
      }),
    });
  });
  out.push(...marks.over);
  return out;
}

/** The title as text, wrapped to the column, placed by its top. */
function titleText(text: string, p: PageProps, column: number): TextElement {
  return {
    kind: "text",
    key: "title",
    text,
    size: p.size * 1.3,
    weight: "semibold",
    align: "left",
    valign: "top",
    maxWidth: column,
    color: p.color ?? "ink",
  };
}

/** The sheet: a page with its top right corner folded down. */
function sheet(laid: Laid): Element {
  const w = laid.width / 2;
  const h = laid.height;
  const fold = Math.min(0.45, laid.width * 0.08, h * 0.15);
  return {
    kind: "group",
    key: "sheet",
    children: [
      {
        kind: "path",
        key: "paper",
        d: P.polyline(
          [
            [-w, 0],
            [w - fold, 0],
            [w, -fold],
            [w, -h],
            [-w, -h],
          ],
          true,
        ),
        fill: "#202020",
        stroke: "gray-dark",
        width: 0.025,
        join: "round",
      },
      {
        kind: "path",
        key: "fold",
        d: P.polyline(
          [
            [w - fold, 0],
            [w - fold, -fold],
            [w, -fold],
          ],
          true,
        ),
        fill: "#2c2c2c",
        stroke: "gray-dark",
        width: 0.025,
        join: "round",
      },
    ],
  };
}

/** Stand-in words: a bar per word, rounded, one mark for the run. */
function bar(
  key: string,
  runs: readonly Run[],
  thick: number,
  color: string,
  opacity = 1,
): PathElement {
  const b = new P.PathBuilder();
  for (const r of runs) {
    const inset = Math.min(thick / 2, (r.x1 - r.x0) / 2);
    b.moveTo(r.x0 + inset, r.y).lineTo(r.x1 - inset, r.y);
  }
  return {
    kind: "path",
    key,
    d: b.build(),
    fill: null,
    stroke: color,
    width: thick,
    cap: "round",
    ...(opacity < 1 ? { opacity } : {}),
  };
}

/** Real words on one line, from the first's left edge. */
function textRun(
  key: string,
  words: readonly Word[],
  y: number,
  size: number,
  color: string,
  opacity: number,
): TextElement {
  return {
    kind: "text",
    key,
    text: words.map((w) => w.text!).join(" "),
    size,
    align: "left",
    valign: "middle",
    at: [words[0]!.x0, y],
    color,
    ...(opacity < 1 ? { opacity } : {}),
  };
}

function emphasisMarks(
  p: PageProps,
  laid: Laid,
  ctx: RenderContext,
): { behind: Element[]; over: Element[] } {
  const behind: Element[] = [];
  const over: Element[] = [];
  const names = new Set<string>();
  p.emphasis.forEach((e: Emphasis, i) => {
    const name = e.name ?? `e${i + 1}`;
    if (e.name !== undefined) {
      ownName(e.name, `emphasis[${i}].name`);
    }
    if (names.has(name)) {
      throw new RenderError(
        `two emphases are named "${name}"; give each its own "name"`,
        `emphasis[${i}].name`,
      );
    }
    names.add(name);
    let runs: Run[] | string | undefined;
    if (e.part !== undefined) {
      runs = partRuns(laid, e.part);
      if (runs === undefined) {
        const known = partNames(laid);
        throw new RenderError(
          `the page has no part "${e.part}"${suggest(e.part, known)}; it has ${known.join(", ")}`,
          `emphasis[${i}].part`,
        );
      }
    } else {
      runs = phraseRuns(laid, e.text!);
      if (typeof runs === "string") {
        ctx.warn(runs, `emphasis[${i}].text`);
        return;
      }
    }
    const color = e.color ?? DEFAULT_COLOR[e.style];
    const h = p.size * 0.62;
    const children = runs.map((r, k): Element => {
      const key = String(k);
      const x0 = r.x0 - 0.05;
      const x1 = r.x1 + 0.05;
      // A highlight is a marker's stroke and a box an open outline,
      // neither a closed shape: the line of text they mark runs on past
      // them, and does not sit in them as a label sits in a box.
      switch (e.style) {
        case "highlight":
          return {
            kind: "path",
            key,
            d: P.polyline([
              [x0, r.y],
              [x1, r.y],
            ]),
            fill: null,
            stroke: color,
            width: 2 * h,
            cap: "butt",
            opacity: 0.3,
          };
        case "box":
          return {
            kind: "path",
            key,
            d: P.polyline([
              [(x0 + x1) / 2, r.y + h],
              [x1, r.y + h],
              [x1, r.y - h],
              [x0, r.y - h],
              [x0, r.y + h],
              [(x0 + x1) / 2, r.y + h],
            ]),
            fill: null,
            stroke: color,
            width: 0.03,
            join: "round",
          };
        case "underline":
          return stroke(key, r.x0, r.x1, r.y - h * 0.85, color);
        case "strike":
          return stroke(key, r.x0, r.x1, r.y, color);
        case "squiggle":
          return squiggle(key, r.x0, r.x1, r.y - h * 0.85, color);
      }
    });
    const group: Element = { kind: "group", key: name, children };
    (e.style === "highlight" ? behind : over).push(group);
  });
  return { behind, over };
}

function stroke(
  key: string,
  x0: number,
  x1: number,
  y: number,
  color: string,
): PathElement {
  return {
    kind: "path",
    key,
    d: P.polyline([
      [x0, y],
      [x1, y],
    ]),
    fill: null,
    stroke: color,
    width: 0.03,
    cap: "round",
  };
}

function squiggle(
  key: string,
  x0: number,
  x1: number,
  y: number,
  color: string,
): PathElement {
  const pts: [number, number][] = [];
  for (let x = x0; x <= x1 + 1e-9; x += 0.03) {
    pts.push([x, y + 0.025 * libm.sin(((x - x0) / 0.12) * 2 * Math.PI)]);
  }
  return {
    kind: "path",
    key,
    d: P.polyline(pts),
    fill: null,
    stroke: color,
    width: 0.022,
    cap: "round",
    join: "round",
  };
}
