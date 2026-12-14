/**
 * Shaping text and math into glyph outlines.
 *
 * Text is shaped by fontkit with the font's kerning, ligatures and
 * contextual features. Math is typeset by MathJax 4 and read back as
 * paths. Both produce keyed glyphs in scene units, y-up, with the origin
 * on the baseline at the start of the first line. Nothing here needs a
 * DOM, so shaping runs the same in Node, a browser and a Worker.
 */

import * as fontkit from "fontkit";
import type { Box } from "./geometry.ts";
import { EMPTY_BOX, union } from "./geometry.ts";
import {
  bidiLevels,
  breaksBetween,
  hasCjk,
  mirrored,
  visualOrder,
} from "./bidi.ts";
import type { CodeRange, ScriptFonts } from "./font-files.ts";
import {
  MATH_FONT_FILES,
  inRanges,
  isDrawable,
  scriptFaceDraws,
  scriptFontsFor,
} from "./font-files.ts";
import type { Path } from "./path.ts";
import { PathBuilder, parseSvgPath, transformPath } from "./path.ts";
import type { FontFamily, FontWeight } from "./element.ts";
import type { LiteElement } from "@mathjax/src/js/adaptors/lite/Element.js";
import type { MathEngine } from "./math-engine.ts";

/** One glyph: its key among its siblings, the text it renders, its outline. */
export interface ShapedGlyph {
  readonly key: string;
  readonly text: string;
  readonly path: Path;
  /** A color TeX gave this glyph with `\color`, as written. */
  readonly color?: string;
  /**
   * The line a letter of text stands on, from its descent to its ascent
   * in the shaped run's coordinates: the window a letter that rolls is
   * seen through, so it never crosses into the line above or below.
   */
  readonly slot?: readonly [number, number];
  /**
   * Across the line, where a letter of text stands: from the start of
   * its advance to its end, so with its slot, the line box it fills.
   */
  readonly cell?: readonly [number, number];
}

/** A shaped run of text or a typeset formula, in scene units. */
export interface Shaped {
  readonly glyphs: readonly ShapedGlyph[];
  /**
   * The layout box: advance widths across, ascent to descent down. It
   * keeps baselines aligned, unlike the ink box, which varies by letter.
   */
  readonly box: Box;
  /** Boxes of the terms TeX keyed with `\cssId`, by id. */
  readonly parts: Readonly<Record<string, Box>>;
  /** Each line of a text as it wraps, as written; absent for math. */
  readonly lines?: readonly string[];
  /** Characters of text that no bundled font draws, left out. */
  readonly missing?: readonly string[];
  /**
   * The scripts whose fonts failed to load, by name, whose characters
   * are left out until the shaper tries them again (Shaper.retryFailed).
   */
  readonly unloaded?: readonly string[];
}

/** A face chosen for a run of text, and the features it is shaped with. */
interface Choice {
  readonly font: fontkit.Font;
  readonly features: Readonly<Record<string, boolean>>;
  /**
   * In monospaced text, the mono face's cell each glyph of a face that
   * sets its glyphs in cells (ScriptFonts' `cell`) takes, and the height
   * a glyph shrunk to fit it shrinks toward, the middle of a capital:
   * in this face's units.
   */
  readonly fit?: { readonly cell: number; readonly middle: number };
}

/** The widest a glyph set in a cell is, of the cell, so neighbors part. */
const CELL_INK = 0.86;

/**
 * Characters Unicode made to join across lines: box drawing and block
 * elements (│ ├ █ ▀), the pieces of tall brackets, braces, integrals and
 * sums (⎛ ⎜ ⎝ ⎮ ⎲), and the dentistry symbols, "light vertical and …"
 * (⎾ ⎿). In monospaced text each spans its row's whole height, as a
 * terminal draws them, so a ⎿ hangs from the line above, a bracket
 * stacked over three lines is one, and a box's sides are unbroken where
 * lines are further apart than the mono face's own line. ⎯, the
 * horizontal line extension, joins along its line instead (JOINS_ALONG).
 */
const JOINS_ACROSS: readonly CodeRange[] = [
  [0x239b, 0x23ae],
  [0x23b0, 0x23b3],
  [0x23be, 0x23cc],
  [0x2500, 0x259f],
];

/** Characters made to join their neighbors along a line: ⎯. */
const JOINS_ALONG: readonly CodeRange[] = [[0x23af, 0x23af]];

/**
 * In monospaced text, the pieces whose strokes run to both sides of
 * their cell, so neighbors on a line join: ⎯, box drawing's strokes
 * and the blocks. Each reaches JOIN_OVERLAP of its cell past each side,
 * as a piece joining across lines reaches past its row, so a run of ─
 * or █ shows no seam where its cells meet (#218).
 */
const SPANS_ITS_CELL: readonly CodeRange[] = [
  [0x23af, 0x23af],
  [0x2500, 0x259f],
];

/**
 * How far a piece that joins across lines reaches past its row, of the
 * row, above and below, so stacked pieces overlap rather than meet at a
 * seam the antialiasing shows.
 */
const JOIN_OVERLAP = 0.01;

/**
 * How much of a joining piece keeps its shape as it is stretched to its
 * row, of its height: a band at each end and one about its middle. The
 * foot of ⎿, the hook of ⎛, the point of ⎨ and the bar of ─ or ├ stay
 * as drawn, and the straight strokes between them lengthen.
 */
const JOIN_BAND = 0.12;

/**
 * Maps heights from `y0`..`y1` onto `b`..`t`. The bands JOIN_BAND keeps,
 * at each end and about the middle, move whole, the middle's to the
 * middle of `b`..`t`. Between them it stretches smoothly, as steep as
 * the bands where it meets them, so a curve through it bends without a
 * kink. Where it would have to shrink a stretch too far, evenly instead.
 */
function stretch(
  y0: number,
  y1: number,
  b: number,
  t: number,
): (y: number) => number {
  const l = y1 - y0;
  const band = JOIN_BAND * l;
  const from = l / 2 - 2 * band;
  const to = (t - b) / 2 - 2 * band;
  if (l <= 0 || from <= 0 || to < from / 3) {
    const k = l > 0 ? (t - b) / l : 1;
    return (y) => b + (y - y0) * k;
  }
  const c = (y0 + y1) / 2;
  const ct = (b + t) / 2;
  // Each stretch, from a source height to a target one, its slopes at
  // both ends those of the bands: Hermite's cubic.
  const span = (s: number, d: number) => (y: number) => {
    const u = (y - s) / from;
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      d + from * (u3 - 2 * u2 + u) + to * (3 * u2 - 2 * u3) + from * (u3 - u2)
    );
  };
  const low = span(y0 + band, b + band);
  const high = span(c + band, ct + band);
  return (y) =>
    y <= y0 + band
      ? y + (b - y0)
      : y < c - band
        ? low(y)
        : y <= c + band
          ? y + (ct - c)
          : y < y1 - band
            ? high(y)
            : y + (t - y1);
}

/** The advance of a monospaced face's every glyph, in its units. */
function monoCell(mono: fontkit.Font): number {
  return mono.layout("0").positions[0]?.xAdvance ?? mono.unitsPerEm * 0.6;
}

/** Code shows exactly the characters written: no ligatures in mono. */
const MONO_FEATURES: Readonly<Record<string, boolean>> = {
  calt: false,
  liga: false,
};

/**
 * A shaped glyph, where it goes, the scale of the face it is from, and
 * its place in reading order (`seq`), which a glyph with no character
 * of its own shares with the one it is drawn with (`merge`).
 */
interface Piece {
  readonly glyph: fontkit.Glyph;
  readonly pos: fontkit.GlyphPosition;
  readonly k: number;
  readonly seq: number;
  readonly merge: boolean;
  /**
   * Where each point of a glyph set in a cell, or stretched to its row,
   * goes, in its face's units; otherwise it is moved by `pos`'s offsets.
   */
  readonly place?: (x: number, y: number) => readonly [number, number];
}

/** Glyphs of one face and one direction, in the order they are seen. */
interface Run {
  readonly pieces: readonly Piece[];
  /** Its embedding level: odd runs right to left (bidi.ts). */
  readonly level: number;
  readonly width: number;
}

/** The space between two words on a line, and the level it is at. */
interface Gap {
  readonly gap: number;
  readonly level: number;
}

/** What a line may break before: a word, or a piece of one. */
interface Token {
  readonly runs: Run[];
  width: number;
  /** The characters it sets, as written. */
  text: string;
}

/** A line of a paragraph, in reading order. */
interface Line {
  readonly items: (Run | Gap)[];
  width: number;
  /** How many tokens it has, each set off from the one before. */
  tokens: number;
  /** The characters it sets, as written, a space between words. */
  text: string;
}

/** A glyph placed on its line. */
interface Placed {
  readonly seq: number;
  readonly merge: boolean;
  readonly text: string;
  readonly path: Path;
  readonly slot: readonly [number, number];
  readonly cell: readonly [number, number];
}

/** A face of a script's fonts: loaded, on its way, or failed, and why. */
type FaceState =
  | { readonly font: fontkit.Font | null }
  | { readonly loading: Promise<unknown> }
  | { readonly failed: string };

/**
 * Characters that draw nothing on purpose, which no face needs to
 * have: controls, joiners, and variation selectors.
 */
const INVISIBLE = /^[\p{Cc}\p{Cf}︀-️]$/u;

/** What goes with the character before it, from its face: marks, joiners. */
const CLUSTERED = /^(?:\p{M}|\u200c|\u200d)$/u;

/**
 * What a text's warning says when a script's font did not load: the
 * text is drawn without that script's letters, and the rest of the
 * picture whole, until a later need tries the font again
 * (Shaper.retryFailed). A viewer finds it by FONT_LOAD_FAILED, as by
 * LOAD_FAILED.
 */
export const FONT_LOAD_FAILED =
  "a font did not load, so its letters are left out for now";

/** Whether an issue's message says a part of the player did not load. */
export function isUnloaded(message: string): boolean {
  return message.includes(LOAD_FAILED) || message.includes(FONT_LOAD_FAILED);
}

/**
 * The faces of a script's fonts a text set in `o`'s style tries, in
 * order: its own family's, as the faces every player carries are tried
 * (Shaper's #face), then the other families', then any other face.
 */
function faceOrder(fonts: ScriptFonts, o: TextOptions): string[] {
  const style = (family: string) => [
    `${family}-${o.italic ? "italic" : o.weight}`,
    `${family}-${o.weight}`,
    `${family}-${o.weight === "semibold" ? "bold" : "regular"}`,
    `${family}-regular`,
  ];
  const families = [
    o.font,
    ...(["mono", "sans", "serif"] as const).filter((f) => f !== o.font),
  ];
  return [
    ...new Set([...families.flatMap(style), ...Object.keys(fonts.faces)]),
  ].filter((name) => name in fonts.faces);
}

export interface TextOptions {
  readonly size: number;
  readonly font: FontFamily;
  readonly weight: FontWeight;
  readonly italic: boolean;
  readonly maxWidth?: number;
  readonly leading: number;
  readonly align: "left" | "center" | "right";
}

/**
 * Thrown when typesetting needs a font file that is still loading. The
 * evaluator reports the node as pending and the host evaluates again
 * once `ready` settles.
 */
/**
 * What loads parts outside the shaper, an anatomy figure (atlas.ts),
 * says here how to try its failed ones again, so a shaper's retryFailed
 * tries them with its own.
 */
const retriers = new Set<() => boolean>();

export function onRetryFailed(retry: () => boolean): void {
  retriers.add(retry);
}

export class PendingError extends Error {
  readonly ready: Promise<unknown>;

  /** `what` names what the picture waits for: "a font", "the heart". */
  constructor(ready: Promise<unknown>, what = "a font") {
    super(`waiting for ${what} to load`);
    this.name = "PendingError";
    this.ready = ready;
  }
}

/** A text or math source the shaper rejected, with a message for the author. */
export class ShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShapeError";
  }
}

/**
 * The font files the shaper needs, by face:
 * `sans-regular`, `sans-italic`, `sans-semibold`, `sans-bold`,
 * `serif-regular`, `serif-italic`, `serif-bold`, `mono-regular`, `mono-bold`.
 */
export type FontFiles = Readonly<Record<string, Uint8Array>>;

export {
  FONT_FILES,
  FONT_RANGES,
  MATH_FONT_FILES,
  inRanges,
  SCRIPT_FONTS,
  isDrawable,
  scriptChunkName,
  scriptFaceText,
  scriptFontsFor,
  scriptOf,
  scriptsIn,
} from "./font-files.ts";
export type { CodeRange, ScriptFonts } from "./font-files.ts";

export interface ShaperOptions {
  readonly fonts: FontFiles;
  /**
   * Loads one of MathJax's on-demand font modules, given its module
   * specifier. Defaults to a dynamic `import()`, which suits Node. A
   * bundled viewer passes a loader its bundler can see.
   */
  readonly loadMathModule?: (specifier: string) => Promise<unknown>;
  /**
   * Loads MathJax itself (math-engine.ts), most often as
   * `() => import("@vizmode/scene/math-engine")`, where a bundler sees
   * it. Each caller says, so that a bundle that loads MathJax as a file
   * of its own (packages/viewer's site player) never carries it.
   */
  readonly loadMathEngine: () => Promise<
    Pick<typeof import("./math-engine.ts"), "mathEngine">
  >;
  /**
   * Loads MathJax only when a formula is first typeset, rather than
   * before the shaper is made. Until it has loaded, typesetting throws
   * a {@link PendingError}, as for a font file still on its way, and
   * the frame that asked is pending. A viewer whose story typesets no
   * math then never loads MathJax.
   */
  readonly lazyMath?: boolean;
  /**
   * One face of a script's fonts (font-files.ts's SCRIPT_FONTS), by its
   * face name: its bytes, or a promise of them, asked for the first time
   * a text draws a character from it. Until a promise settles, shaping
   * throws a {@link PendingError} and the frame that asked is pending,
   * as for MathJax. Without it, or where it gives null for a face this
   * player does not have, those characters are left out, as no font's.
   */
  readonly loadScriptFace?: (
    fonts: ScriptFonts,
    face: string,
  ) => Uint8Array | null | Promise<Uint8Array | null>;
}

/**
 * Typeset once at start-up, so MathJax loads the font files for the
 * common alphabets and symbols before any frame needs them. Rarer
 * glyphs load on first use.
 */
const MATH_WARMUP = String.raw`\mathbb{RNZQC} \mathcal{LNOF} \mathfrak{gh} \mathscr{F}
  \to \Rightarrow \leftrightarrow \mapsto \hookrightarrow \longrightarrow
  \in \subseteq \forall \exists \infty \partial \nabla \approx \equiv \propto
  \square \triangle \star \circ \bullet \vec{v} \hat{x} \tilde{y} \bar{z}
  \sum \prod \int \oint \langle x \rangle \| x \|`;

export async function createShaper(options: ShaperOptions): Promise<Shaper> {
  const loadModule =
    options.loadMathModule ?? ((specifier: string) => import(specifier));
  const shaper = new Shaper(
    options.fonts,
    async () =>
      (await options.loadMathEngine()).mathEngine(loadModule, MATH_FONT_FILES),
    options.loadScriptFace,
  );
  if (options.lazyMath !== true) {
    await shaper.ready(MATH_WARMUP);
  }
  return shaper;
}

export class Shaper {
  readonly #faces = new Map<string, fontkit.Font>();
  readonly #files: FontFiles;
  readonly #loadEngine: () => Promise<MathEngine>;
  #engine: MathEngine | undefined;
  #engineLoading: Promise<unknown> | undefined;
  /** Why MathJax failed to load, until a real need tries it again. */
  #engineFailed: { readonly message: string } | null = null;
  readonly #textCache = new Map<string, Shaped>();
  readonly #mathCache = new Map<string, Shaped | ShapeError>();
  readonly #loading = new Map<string, Promise<unknown>>();
  readonly #loadScriptFace: ShaperOptions["loadScriptFace"];
  /** Faces of script fonts, by script and face name. */
  readonly #scriptFaces = new Map<string, FaceState>();
  /** The texts shaped without a face that failed, by cache key. */
  readonly #unloadedTexts = new Set<string>();
  #retried = 0;

  /**
   * How many times failed parts were tried again (`retryFailed`): text
   * measured before is measured afresh after, so a kept render that
   * measured it is not taken past one (memo.ts).
   */
  get retried(): number {
    return this.#retried;
  }
  /** The scripts a face failed for in the text being shaped. */
  #unloaded = new Set<string>();

  /**
   * `loadEngine` makes MathJax's document, on the first formula;
   * `loadScriptFace` a face of a script's fonts, on its first character.
   */
  constructor(
    files: FontFiles,
    loadEngine: () => Promise<MathEngine>,
    loadScriptFace?: ShaperOptions["loadScriptFace"],
  ) {
    this.#files = files;
    this.#loadEngine = loadEngine;
    this.#loadScriptFace = loadScriptFace;
  }

  /**
   * MathJax, loaded once, with every glyph file players carry: settles
   * when they have loaded, or failed to. A failure is not thrown to
   * the frame that waited, which then draws with its formulas left out
   * (#typeset). It stays failed, as state, until a real need tries
   * again (retryFailed); no clock decides when (#211).
   */
  #engineReady(): Promise<unknown> {
    this.#engineLoading ??= (async () => {
      try {
        const engine = await this.#loadEngine();
        await engine.preload();
        this.#engine = engine;
        this.#engineFailed = null;
      } catch (error) {
        this.#engineFailed = {
          message: error instanceof Error ? error.message : String(error),
        };
      } finally {
        this.#engineLoading = undefined;
      }
    })();
    return this.#engineLoading;
  }

  /**
   * Resolves once `tex` typesets without waiting on a font file, loading
   * whatever it needs. Rejects with a {@link ShapeError} on bad TeX.
   */
  async ready(tex: string, display = true): Promise<void> {
    while (true) {
      try {
        this.math(tex, 1, display);
        return;
      } catch (err) {
        if (!(err instanceof PendingError)) {
          throw err;
        }
        await err.ready;
      }
    }
  }

  /** Shapes text. Results are cached by content and options. */
  text(text: string, o: TextOptions): Shaped {
    const id = JSON.stringify([text, o]);
    const cached = this.#textCache.get(id);
    if (cached !== undefined) {
      return cached;
    }
    const shaped = this.#shapeText(text, o);
    this.#textCache.set(id, shaped);
    if (shaped.unloaded !== undefined) {
      this.#unloadedTexts.add(id);
    }
    return shaped;
  }

  /**
   * Tries again every part that failed to load, at a real need for it:
   * a face of a script's fonts, MathJax, MathJax's glyph files, and
   * whatever else said how (onRetryFailed), an anatomy figure. A
   * host calls this when the connection comes back, when a new turn
   * arrives, when the person presses Play, or when a new job reaches an
   * engine. Until then a failed part stays failed, and what needs it is
   * drawn without it, saying so; no clock decides (#208, #211). The
   * next text or formula that needs one tries it again, and waits for
   * it. Says whether any had failed, so the host knows to draw again.
   */
  retryFailed(): boolean {
    this.#retried += 1;
    let any = false;
    for (const [key, state] of this.#scriptFaces) {
      if ("failed" in state) {
        this.#scriptFaces.delete(key);
        any = true;
      }
    }
    for (const id of this.#unloadedTexts) {
      this.#textCache.delete(id);
    }
    this.#unloadedTexts.clear();
    if (this.#engineFailed !== null) {
      this.#engineFailed = null;
      any = true;
    }
    if (this.#engine?.retry() === true) {
      any = true;
    }
    for (const retry of retriers) {
      if (retry()) {
        any = true;
      }
    }
    return any;
  }

  /** Typesets TeX. Throws {@link ShapeError} or {@link PendingError}. */
  math(tex: string, size: number, display: boolean): Shaped {
    const id = JSON.stringify([tex, display]);
    let unit = this.#mathCache.get(id);
    if (unit === undefined) {
      unit = this.#typeset(tex, display);
      this.#mathCache.set(id, unit);
    }
    if (unit instanceof ShapeError) {
      throw unit;
    }
    return scaleShaped(unit, size);
  }

  #face(family: FontFamily, weight: FontWeight, italic: boolean): fontkit.Font {
    const candidates = [
      `${family}-${italic ? "italic" : weight}`,
      `${family}-${weight}`,
      `${family}-${weight === "semibold" ? "bold" : "regular"}`,
      `${family}-regular`,
      "sans-regular",
    ];
    for (const name of candidates) {
      const face = this.#faces.get(name);
      if (face !== undefined) {
        return face;
      }
      const bytes = this.#files[name];
      if (bytes !== undefined) {
        const created = fontkit.create(bytes);
        this.#faces.set(name, created);
        return created;
      }
    }
    throw new ShapeError(`no font file for ${family} ${weight}`);
  }

  #shapeText(text: string, o: TextOptions): Shaped {
    const unloaded = new Set<string>();
    this.#unloaded = unloaded;
    const face = this.#face(o.font, o.weight, o.italic);
    const mono = this.#face("mono", o.weight, o.italic);
    // A character the face lacks comes from another bundled face that
    // has it, rather than drawing as an empty box: Inter has no ⋯ or
    // ∀, which JetBrains Mono, with the widest coverage, draws.
    const bases = [
      face,
      ...(["mono", "sans", "serif"] as const)
        .filter((f) => f !== o.font)
        .map((f) => this.#face(f, o.weight, o.italic)),
    ];
    const missing = new Set<string>();
    const k = o.size / face.unitsPerEm;
    const space =
      face.layout(" ", face === mono ? MONO_FEATURES : {}).positions[0]
        ?.xAdvance ?? face.unitsPerEm / 4;
    const choices = new Map<fontkit.Font, Choice>();
    const choiceOf = (
      font: fontkit.Font,
      name: string,
      fonts?: ScriptFonts,
    ): Choice => {
      let c = choices.get(font);
      if (c === undefined) {
        const units = font.unitsPerEm / mono.unitsPerEm;
        c = {
          font,
          // Code shows exactly the characters written: no ligatures in mono.
          features:
            font === mono || name.startsWith("mono-") ? MONO_FEATURES : {},
          ...(o.font === "mono" && fonts?.cell === true
            ? {
                fit: {
                  cell: monoCell(mono) * units,
                  middle: (mono.capHeight / 2) * units,
                },
              }
            : {}),
        };
        choices.set(font, c);
      }
      return c;
    };
    // The face a cluster is drawn from: the first that draws all of it,
    // of the faces every player carries and then of the scripts the
    // word is written in, in the order the style asks for. A face is
    // judged by what it may draw before it is loaded, so the choice is
    // the same whatever has loaded, and only the face chosen waits.
    const choose = (
      cps: readonly number[],
      groups: readonly ScriptFonts[],
    ): Choice | null => {
      for (const f of bases) {
        if (cps.every((cp) => isDrawable(cp) && f.hasGlyphForCodePoint(cp))) {
          return choiceOf(f, "");
        }
      }
      for (const g of groups) {
        for (const name of faceOrder(g, o)) {
          if (!cps.every((cp) => scriptFaceDraws(g, name, cp))) {
            continue;
          }
          const f = this.#scriptFace(g, name);
          if (f !== null && cps.every((cp) => f.hasGlyphForCodePoint(cp))) {
            return choiceOf(f, name, g);
          }
        }
      }
      return null;
    };
    // Each glyph's place in reading order, so a right-to-left run, seen
    // reversed, keys and lists its letters as written.
    let seq = 0;
    const run = (
      chars: readonly string[],
      choice: Choice | null,
      level: number,
    ): Run => {
      const rtl = level % 2 === 1;
      if (choice === null) {
        // What no face draws keeps the room of the face's empty box,
        // as it would have in a face that lacks it, and draws nothing.
        // One per code point, as a face lays out what it lacks.
        const box = face.getGlyph(0);
        const pieces = chars.flatMap((ch) =>
          Array.from(ch, () => ({
            glyph: box,
            pos: {
              xAdvance: box.advanceWidth,
              yAdvance: 0,
              xOffset: 0,
              yOffset: 0,
            },
            k,
            seq: seq++,
            merge: false,
          })),
        );
        return { pieces, level, width: pieces.length * box.advanceWidth * k };
      }
      const s = (rtl ? chars.map(mirrored) : chars).join("");
      const laid = choice.font.layout(
        s,
        choice.features,
        undefined,
        undefined,
        rtl ? "rtl" : "ltr",
      );
      const scale = o.size / choice.font.unitsPerEm;
      const n = laid.glyphs.length;
      const seqs: number[] = new Array<number>(n);
      const merges: boolean[] = new Array<boolean>(n);
      let owner = -1;
      for (let l = 0; l < n; l++) {
        const v = rtl ? n - 1 - l : l;
        // A glyph with no character of its own, as a dot Arabic draws
        // apart from its letter, goes with the letter before it.
        merges[v] = laid.glyphs[v]!.codePoints.length === 0 && owner >= 0;
        if (!merges[v]) {
          owner = seq++;
        }
        seqs[v] = owner;
      }
      const fit = choice.fit;
      const font = choice.font;
      // A row of monospaced text, in this face's units: its middle, the
      // middle of the mono face's line, and its height, the step from
      // one line to the next.
      const units = font.unitsPerEm / mono.unitsPerEm;
      const middle = ((mono.ascent + mono.descent) / 2) * units;
      const half = ((o.leading * font.unitsPerEm) / 2) * (1 + JOIN_OVERLAP);
      const pieces = laid.glyphs.map((glyph, v): Piece => {
        const pos = laid.positions[v]!;
        const piece = {
          glyph,
          pos,
          k: scale,
          seq: seqs[v]!,
          merge: merges[v]!,
        };
        const cp = glyph.codePoints[0];
        const across =
          o.font === "mono" && cp !== undefined && inRanges(JOINS_ACROSS, cp);
        const along = cp !== undefined && inRanges(JOINS_ALONG, cp);
        let fx = (x: number) => x + pos.xOffset;
        let fy = (y: number) => y + pos.yOffset;
        const { minX, maxX, minY, maxY } = glyph.bbox;
        if (fit !== undefined) {
          const advance = glyph.advanceWidth;
          if (across || along) {
            // Its advance fitted to the cell, so a stroke drawn to its
            // edge, as ⎿'s foot is, meets its neighbor's.
            const s = advance > 0 ? Math.min(1, fit.cell / advance) : 1;
            fx = (x) => fit.cell / 2 + s * (x - advance / 2);
            fy = (y) => y;
          } else {
            // Centered in its cell, and shrunk toward the middle of a
            // capital where it is wider than the cell allows.
            const ink = maxX - minX;
            const s = ink > 0 ? Math.min(1, (fit.cell * CELL_INK) / ink) : 1;
            const dx = ink > 0 ? fit.cell / 2 - (s * (minX + maxX)) / 2 : 0;
            const dy = fit.middle * (1 - s);
            fx = (x) => s * x + dx;
            fy = (y) => s * y + dy;
          }
        }
        if (
          o.font === "mono" &&
          cp !== undefined &&
          inRanges(SPANS_ITS_CELL, cp)
        ) {
          // A hair past each side of its cell, about the cell's middle,
          // where its ink runs to the cell's edge and stops there, as █'s
          // does; a stroke the face already draws past it (─) and one
          // that never reaches it (│) are left as drawn.
          const cell = fit === undefined ? glyph.advanceWidth : fit.cell;
          const c =
            fit === undefined ? pos.xOffset + glyph.advanceWidth / 2 : cell / 2;
          const inCell = fx;
          const reach = Math.max(c - inCell(minX), inCell(maxX) - c);
          const wanted = (cell / 2) * (1 + 2 * JOIN_OVERLAP);
          if (reach >= (cell / 2) * (1 - 2 * JOIN_OVERLAP) && reach < wanted) {
            const s = wanted / reach;
            fx = (x) => c + s * (inCell(x) - c);
          }
        }
        if (across) {
          // From its ends to its row's. A symbol font draws a piece to
          // its ink. The mono face draws its pieces to its own line, a
          // bracket's exactly and a box's a little past it, all about
          // the line's middle: so its ends are its line's, or its ink's
          // as far from that middle where the ink reaches further, and
          // every piece keeps its place about the middle, the bar of ├
          // level with ─.
          let y0 = minY;
          let y1 = maxY;
          if (fit === undefined) {
            const c = (font.ascent + font.descent) / 2;
            const h = Math.max(font.ascent - c, c - minY, maxY - c);
            y0 = c - h;
            y1 = c + h;
          }
          fy = stretch(y0, y1, middle - half, middle + half);
        }
        if (fit === undefined && !across) {
          return piece;
        }
        return {
          ...piece,
          ...(fit === undefined
            ? {}
            : {
                pos: {
                  xAdvance: fit.cell,
                  yAdvance: 0,
                  xOffset: 0,
                  yOffset: 0,
                },
              }),
          place: (x, y) => [fx(x), fy(y)],
        };
      });
      return {
        pieces,
        level,
        width: pieces.reduce((w, p) => w + p.pos.xAdvance * scale, 0),
      };
    };
    // A word as runs of one face and one direction, in tokens a line
    // may break between: the word whole, or, in Chinese and Japanese,
    // which have no spaces, between its characters.
    const tokensOf = (
      chars: readonly string[],
      levels: readonly number[],
      cjk: boolean,
    ): Token[] => {
      const groups: ScriptFonts[] = [];
      for (const ch of chars) {
        const g = scriptFontsFor(ch.codePointAt(0)!);
        if (g !== null && !groups.includes(g)) {
          groups.push(g);
        }
      }
      // Clusters: a character with the marks and joiners after it, which
      // come from its face, so the marks are placed on it.
      const picked: (Choice | null)[] = [];
      for (let start = 0; start < chars.length;) {
        let end = start + 1;
        while (end < chars.length && CLUSTERED.test(chars[end]!)) {
          end++;
        }
        const visible = chars
          .slice(start, end)
          .filter((c) => !INVISIBLE.test(c));
        const whole = choose(
          visible.map((c) => c.codePointAt(0)!),
          groups,
        );
        for (let i = start; i < end; i++) {
          const ch = chars[i]!;
          // No face draws the whole cluster: each character from its
          // own, and a joiner with what it follows.
          const own =
            whole !== null
              ? whole
              : INVISIBLE.test(ch)
                ? (picked[i - 1] ?? null)
                : visible.length < 2
                  ? null
                  : choose([ch.codePointAt(0)!], groups);
          picked.push(own);
          if (own === null && !INVISIBLE.test(ch)) {
            missing.add(ch);
          }
        }
        start = end;
      }
      const tokens: Token[] = [];
      let token: Token = { runs: [], width: 0, text: "" };
      let from = 0;
      for (let i = 1; i <= chars.length; i++) {
        const breaks =
          cjk && i < chars.length && breaksBetween(chars[i - 1]!, chars[i]!);
        if (
          i === chars.length ||
          breaks ||
          picked[i] !== picked[from] ||
          levels[i] !== levels[from]
        ) {
          const r = run(chars.slice(from, i), picked[from]!, levels[from]!);
          token.runs.push(r);
          token.width += r.width;
          token.text += chars.slice(from, i).join("");
          from = i;
        }
        if (breaks) {
          tokens.push(token);
          token = { runs: [], width: 0, text: "" };
        }
      }
      tokens.push(token);
      return tokens;
    };
    // Composed, so a letter written with a combining accent draws as the
    // one accented letter the fonts have: "é" as "é".
    const composed = text.normalize("NFC");
    this.#prefetch(composed, o);
    // Lay each paragraph out as words, then wrap greedily at maxWidth.
    const lines: Line[] = [];
    for (const paragraph of composed.split("\n")) {
      const chars = Array.from(paragraph);
      const levels = bidiLevels(chars);
      const cjk = hasCjk(paragraph);
      let line: Line = { items: [], width: 0, tokens: 0, text: "" };
      let start = 0;
      for (let i = 0; i <= chars.length; i++) {
        if (i < chars.length && chars[i] !== " ") {
          continue;
        }
        const tokens = tokensOf(
          chars.slice(start, i),
          levels.slice(start, i),
          cjk,
        );
        tokens.forEach((t, n) => {
          // A word is set off by a space; its pieces, by nothing.
          const gap = n === 0 && line.tokens > 0 ? space * k : 0;
          if (
            o.maxWidth !== undefined &&
            line.tokens > 0 &&
            line.width + gap + t.width > o.maxWidth
          ) {
            lines.push(line);
            line = { items: [], width: 0, tokens: 0, text: "" };
          } else if (gap > 0) {
            line.items.push({ gap, level: levels[start - 1] ?? 0 });
            line.width += gap;
            line.text += " ";
          }
          line.text += t.text;
          line.items.push(...t.runs);
          line.width += t.width;
          line.tokens++;
        });
        start = i + 1;
      }
      lines.push(line);
    }
    const widest = Math.max(0, ...lines.map((l) => l.width));
    const lineStep = o.size * o.leading;
    const ascent = (face.ascent / face.unitsPerEm) * o.size;
    const descent = (face.descent / face.unitsPerEm) * o.size;
    const placed: Placed[] = [];
    lines.forEach((line, row) => {
      const y = -row * lineStep;
      const slot = [y + descent, y + ascent] as const;
      let x =
        o.align === "left"
          ? 0
          : o.align === "center"
            ? (widest - line.width) / 2
            : widest - line.width;
      // Each line's runs in the order they are seen, left to right.
      for (const index of visualOrder(line.items.map((item) => item.level))) {
        const item = line.items[index]!;
        if (!("pieces" in item)) {
          x += item.gap;
          continue;
        }
        for (const piece of item.pieces) {
          const { glyph, pos, k: gk, seq: at, merge, place } = piece;
          // Glyph 0 is the font's empty box for a character it lacks:
          // never drawn, and the character is reported as missing.
          const drawn = glyph.id !== 0 && glyph.path.commands.length > 0;
          const outline = drawn ? glyphPath(glyph.path.commands) : [];
          placed.push({
            seq: at,
            merge,
            text: String.fromCodePoint(...glyph.codePoints),
            path: drawn
              ? place === undefined
                ? transformPath(outline, [
                    gk,
                    0,
                    0,
                    gk,
                    x + pos.xOffset * gk,
                    y + pos.yOffset * gk,
                  ])
                : transformPath(mapPath(outline, place), [gk, 0, 0, gk, x, y])
              : [],
            slot,
            cell: [x, x + pos.xAdvance * gk],
          });
          x += pos.xAdvance * gk;
        }
      }
    });
    // In reading order, each glyph with those drawn with it.
    placed.sort((a, b) => a.seq - b.seq || Number(a.merge) - Number(b.merge));
    const counts = new Map<string, number>();
    const glyphs: ShapedGlyph[] = [];
    for (let i = 0; i < placed.length;) {
      const owner = placed[i]!;
      let path: Path = owner.path;
      let [c0, c1] = owner.cell;
      let j = i + 1;
      for (; j < placed.length && placed[j]!.seq === owner.seq; j++) {
        path = [...path, ...placed[j]!.path];
        c0 = Math.min(c0, placed[j]!.cell[0]);
        c1 = Math.max(c1, placed[j]!.cell[1]);
      }
      if (path.length > 0) {
        glyphs.push({
          key: glyphKey(owner.text, counts),
          text: owner.text,
          path,
          slot: owner.slot,
          cell: [c0, c1],
        });
      }
      i = j;
    }
    const box: Box = {
      x0: 0,
      y0: -(lines.length - 1) * lineStep + descent,
      x1: widest,
      y1: ascent,
    };
    // A letter of a script whose fonts failed is not one no font draws.
    for (const ch of missing) {
      const g = scriptFontsFor(ch.codePointAt(0)!);
      if (g !== null && unloaded.has(g.script)) {
        missing.delete(ch);
      }
    }
    return {
      glyphs,
      box,
      parts: {},
      lines: lines.map((l) => l.text),
      ...(missing.size === 0 ? {} : { missing: [...missing] }),
      ...(unloaded.size === 0 ? {} : { unloaded: [...unloaded] }),
    };
  }

  /**
   * One face of a script's fonts, loaded on first asking: null where
   * this shaper has no way to load it, or it failed to load, which the
   * text being shaped notes (#unloaded). Throws a PendingError while it
   * loads.
   */
  #scriptFace(fonts: ScriptFonts, name: string): fontkit.Font | null {
    const key = `${fonts.name}/${name}`;
    const state = this.#scriptFaces.get(key) ?? this.#loadFace(fonts, name);
    if (state === null) {
      return null;
    }
    if ("font" in state) {
      return state.font;
    }
    if ("loading" in state) {
      throw new PendingError(state.loading);
    }
    this.#unloaded.add(fonts.script);
    return null;
  }

  /** Starts loading a face of a script's fonts, unless it has started. */
  #loadFace(fonts: ScriptFonts, name: string): FaceState | null {
    const load = this.#loadScriptFace;
    if (load === undefined) {
      return null;
    }
    const key = `${fonts.name}/${name}`;
    const had = this.#scriptFaces.get(key);
    if (had !== undefined) {
      return had;
    }
    const failed = (error: unknown): FaceState => ({
      failed: error instanceof Error ? error.message : String(error),
    });
    let state: FaceState;
    try {
      const got = load(fonts, name);
      state =
        got === null || got instanceof Uint8Array
          ? { font: got === null ? null : fontkit.create(got) }
          : {
              loading: got.then(
                (bytes) => {
                  try {
                    this.#scriptFaces.set(key, {
                      font: bytes === null ? null : fontkit.create(bytes),
                    });
                  } catch (error) {
                    this.#scriptFaces.set(key, failed(error));
                  }
                },
                (error: unknown) => {
                  this.#scriptFaces.set(key, failed(error));
                },
              ),
            };
    } catch (error) {
      state = failed(error);
    }
    this.#scriptFaces.set(key, state);
    return state;
  }

  /**
   * Starts loading, at once, the face each character of `text` that a
   * script's fonts draw most likely comes from, so that a text in
   * several scripts waits for them together rather than one by one.
   */
  #prefetch(text: string, o: TextOptions): void {
    if (this.#loadScriptFace === undefined) {
      return;
    }
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const g = scriptFontsFor(cp);
      const name =
        g === null
          ? undefined
          : faceOrder(g, o).find((n) => scriptFaceDraws(g, n, cp));
      if (g !== null && name !== undefined) {
        this.#loadFace(g, name);
      }
    }
  }

  #typeset(tex: string, display: boolean): Shaped | ShapeError {
    const engine = this.#engine;
    if (engine === undefined) {
      const failed = this.#engineFailed;
      if (failed !== null) {
        // Failed, and so it stays until retryFailed. Thrown, not
        // returned, so it is not kept past that.
        throw new ShapeError(`TeX: ${LOAD_FAILED} (${failed.message})`);
      }
      throw new PendingError(this.#engineReady());
    }
    let root: LiteElement;
    try {
      root = engine.convert(tex, display);
    } catch (err) {
      const uncarried = errorFile(err, "UncarriedGlyphs");
      if (uncarried !== null) {
        return new ShapeError(
          `TeX: ${JSON.stringify(tex)} uses glyphs from MathJax's "${uncarried}" font (${describeMathFont(uncarried)}), which players don't carry, so it can't be drawn; write it without them`,
        );
      }
      const unloaded = errorFile(err, "GlyphsNotLoaded");
      if (unloaded !== null) {
        // Not kept either: the file is tried again after retryFailed.
        throw new ShapeError(`TeX: ${LOAD_FAILED} (its "${unloaded}" glyphs)`);
      }
      const retry = (err as { retry?: Promise<unknown> }).retry;
      if (retry !== undefined) {
        this.#mathCache.delete(JSON.stringify([tex, display]));
        throw new PendingError(this.#track(tex, retry));
      }
      const message = (err as { message?: unknown }).message;
      return new ShapeError(
        `TeX: ${typeof message === "string" ? message : String(err)}`,
      );
    }
    const a = engine.adaptor;
    // The lite DOM types attribute values loosely; read them as strings.
    const attr = (el: LiteElement, name: string): string | undefined => {
      const v: unknown = a.getAttribute(el, name);
      return typeof v === "string"
        ? v
        : typeof v === "number"
          ? String(v)
          : undefined;
    };
    const svg = a.firstChild(root) as LiteElement;
    const viewBox = (attr(svg, "viewBox") ?? "0 0 0 0")
      .split(/\s+/)
      .map(Number);
    // The root group flips y. Its children are y-up in thousandths of an em.
    const flip = a.firstChild(svg) as LiteElement;
    const glyphs: ShapedGlyph[] = [];
    const counts = new Map<string, Map<string, number>>();
    const parts: Record<string, Box> = {};
    const walk = (
      el: LiteElement,
      m: readonly [number, number, number, number, number, number],
      ids: readonly string[],
      color: string | undefined,
    ): void => {
      const kind = a.kind(el);
      const transform = attr(el, "transform");
      const local =
        transform !== undefined && transform !== ""
          ? multiplyTransform(m, parseTransform(transform))
          : m;
      const id = attr(el, "id");
      const scope = id !== undefined && id !== "" ? [...ids, id] : ids;
      const fill = attr(el, "fill");
      const paint =
        fill !== undefined && fill !== "" && fill !== "currentColor"
          ? fill
          : color;
      const push = (path: Path, text: string) => {
        const scopeKey = scope.join("/");
        let c = counts.get(scopeKey);
        if (c === undefined) {
          c = new Map();
          counts.set(scopeKey, c);
        }
        const key = [...scope, glyphKey(text, c)].join("/");
        const placed = transformPath(path, local);
        glyphs.push(
          paint === undefined
            ? { key, text, path: placed }
            : { key, text, path: placed, color: paint },
        );
        for (const s of scope.map((_, i) => scope.slice(0, i + 1).join("/"))) {
          parts[s] = union(parts[s] ?? EMPTY_BOX, pathBoundsQuick(placed));
        }
      };
      if (kind === "path") {
        const d = attr(el, "d") ?? "";
        const code = attr(el, "data-c");
        const text =
          code !== undefined && code !== ""
            ? String.fromCodePoint(parseInt(code, 16))
            : "∎";
        if (d !== "") {
          push(parseSvgPath(d), text);
        }
        return;
      }
      if (kind === "rect") {
        const x = Number(attr(el, "x") ?? 0);
        const y = Number(attr(el, "y") ?? 0);
        const w = Number(attr(el, "width") ?? 0);
        const h = Number(attr(el, "height") ?? 0);
        const b = new PathBuilder()
          .moveTo(x, y)
          .lineTo(x + w, y)
          .lineTo(x + w, y + h)
          .lineTo(x, y + h)
          .close();
        push(b.build(), "—");
        return;
      }
      if (kind === "line") {
        // \cancel and friends stroke lines. Draw them as thin rules.
        const x1 = Number(attr(el, "x1") ?? 0);
        const y1 = Number(attr(el, "y1") ?? 0);
        const x2 = Number(attr(el, "x2") ?? 0);
        const y2 = Number(attr(el, "y2") ?? 0);
        const t = Number(attr(el, "stroke-width") ?? 40) / 2;
        const len = Math.hypot(x2 - x1, y2 - y1) || 1;
        const nx = (-(y2 - y1) / len) * t;
        const ny = ((x2 - x1) / len) * t;
        const b = new PathBuilder()
          .moveTo(x1 + nx, y1 + ny)
          .lineTo(x2 + nx, y2 + ny)
          .lineTo(x2 - nx, y2 - ny)
          .lineTo(x1 - nx, y1 - ny)
          .close();
        push(b.build(), "/");
        return;
      }
      for (const child of a.childNodes(el)) {
        if (a.kind(child) !== "#text") {
          walk(child as LiteElement, local, scope, paint);
        }
      }
    };
    for (const child of a.childNodes(flip)) {
      walk(child as LiteElement, [1, 0, 0, 1, 0, 0], [], undefined);
    }
    const [vx, vy, vw, vh] = [
      viewBox[0]!,
      viewBox[1]!,
      viewBox[2]!,
      viewBox[3]!,
    ];
    const box: Box = { x0: vx, y0: -(vy + vh), x1: vx + vw, y1: -vy };
    return { glyphs, box, parts };
  }

  #track(tex: string, retry: Promise<unknown>): Promise<unknown> {
    let p = this.#loading.get(tex);
    if (p === undefined) {
      p = retry.finally(() => this.#loading.delete(tex));
      this.#loading.set(tex, p);
    }
    return p;
  }
}

/**
 * The font file named by what typesetting threw, when it is math-
 * engine.ts's `name` (UncarriedGlyphs or GlyphsNotLoaded), matched by
 * name, since the viewer's math chunk carries its own copy of them.
 */
function errorFile(err: unknown, name: string): string | null {
  const e = err as { name?: unknown; file?: unknown } | null;
  return e?.name === name && typeof e.file === "string" ? e.file : null;
}

/**
 * What a formula's error says when a part of MathJax did not load: the
 * formula is left out, and the rest of the picture drawn, until a real
 * need tries it again (Shaper.retryFailed). A viewer finds it by
 * LOAD_FAILED.
 */
export const LOAD_FAILED =
  "a part of MathJax did not load, so this formula is left out for now";

/** What one of MathJax's on-demand font files draws, for a message. */
function describeMathFont(file: string): string {
  if (file.startsWith("sans-serif") || file.startsWith("monospace")) {
    return "bold, italic or extended sans-serif or monospace math";
  }
  if (/-(?:b|bi|b-i|i)$/.test(file)) {
    return "bold or italic letters beyond the common ones";
  }
  return "a rarer script or symbols";
}

/** A key for a glyph: its text and how many times that text came before. */
function glyphKey(text: string, counts: Map<string, number>): string {
  const n = counts.get(text) ?? 0;
  counts.set(text, n + 1);
  // By code point, not grapheme: a key names exactly what was drawn.
  // A glyph that stands for no character has a key all the same.
  const name =
    Array.from(text, (ch) =>
      /^[A-Za-z0-9]$/.test(ch) ? ch : `u${ch.codePointAt(0)!.toString(16)}`,
    ).join("") || "glyph";
  return n === 0 ? name : `${name}.${n}`;
}

/** A path with each point moved by `f`. */
function mapPath(
  path: Path,
  f: (x: number, y: number) => readonly [number, number],
): Path {
  return path.map((sub) => {
    const pts = new Array<number>(sub.pts.length);
    for (let i = 0; i < sub.pts.length; i += 2) {
      const [x, y] = f(sub.pts[i]!, sub.pts[i + 1]!);
      pts[i] = x;
      pts[i + 1] = y;
    }
    return { closed: sub.closed, pts };
  });
}

function glyphPath(commands: readonly fontkit.PathCommand[]): Path {
  const b = new PathBuilder();
  for (const c of commands) {
    const p = c.args;
    switch (c.command) {
      case "moveTo":
        b.moveTo(p[0]!, p[1]!);
        break;
      case "lineTo":
        b.lineTo(p[0]!, p[1]!);
        break;
      case "quadraticCurveTo":
        b.quadTo(p[0]!, p[1]!, p[2]!, p[3]!);
        break;
      case "bezierCurveTo":
        b.cubicTo(p[0]!, p[1]!, p[2]!, p[3]!, p[4]!, p[5]!);
        break;
      case "closePath":
        b.close();
        break;
    }
  }
  return b.build();
}

type Affine = readonly [number, number, number, number, number, number];

function multiplyTransform(m: Affine, n: Affine): Affine {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Parses the SVG transform lists MathJax writes. */
function parseTransform(s: string): Affine {
  let m: Affine = [1, 0, 0, 1, 0, 0];
  for (const [, fn, argText] of s.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = argText!
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    let n: Affine;
    switch (fn) {
      case "translate":
        n = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
        break;
      case "scale":
        n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case "matrix":
        n = [v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]!];
        break;
      case "rotate": {
        const r = ((v[0] ?? 0) * Math.PI) / 180;
        n = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
        break;
      }
      default:
        continue;
    }
    m = multiplyTransform(m, n);
  }
  return m;
}

/** Bounds from control points: cheap, and tight enough for term boxes. */
function pathBoundsQuick(path: Path): Box {
  let box = EMPTY_BOX;
  for (const sub of path) {
    for (let i = 0; i < sub.pts.length; i += 2) {
      const x = sub.pts[i]!;
      const y = sub.pts[i + 1]!;
      box = union(box, { x0: x, y0: y, x1: x, y1: y });
    }
  }
  return box;
}

/** Scales a typeset formula from thousandths of an em to scene units. */
function scaleShaped(unit: Shaped, size: number): Shaped {
  const k = size / 1000;
  const m: Affine = [k, 0, 0, k, 0, 0];
  const sb = (b: Box): Box => ({
    x0: b.x0 * k,
    y0: b.y0 * k,
    x1: b.x1 * k,
    y1: b.y1 * k,
  });
  const parts: Record<string, Box> = {};
  for (const [id, b] of Object.entries(unit.parts)) {
    parts[id] = sb(b);
  }
  return {
    glyphs: unit.glyphs.map((g) => ({ ...g, path: transformPath(g.path, m) })),
    box: sb(unit.box),
    parts,
  };
}
