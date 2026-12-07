/**
 * MathJax, set up as the shaper typesets with it: TeX in, SVG out, on
 * MathJax's own DOM-less adaptor. A module of its own, which the shaper
 * loads only when a formula is first typeset, so that a viewer whose
 * story typesets none never loads MathJax (packages/viewer's math
 * chunk). Nothing here is the shaper's: it reads what this makes.
 *
 * MathJax keeps most glyphs in on-demand files it loads the first time
 * a formula needs one. Here, the files every player carries
 * (font-files.ts's MATH_FONT_FILES) are all loaded before the first
 * formula is typeset (`preload`), each tried again if it fails, and any
 * other file is refused. So typesetting never waits on a file midway,
 * the same formula is drawn or refused wherever it is typeset, and a
 * file that would not load leaves out only the formulas that need it,
 * until a later try loads it.
 */

import { mathjax } from "@mathjax/src/js/mathjax.js";
import { TeX } from "@mathjax/src/js/input/tex.js";
import { SVG } from "@mathjax/src/js/output/svg.js";
import { liteAdaptor } from "@mathjax/src/js/adaptors/liteAdaptor.js";
import type { LiteAdaptor } from "@mathjax/src/js/adaptors/liteAdaptor.js";
import type { LiteElement } from "@mathjax/src/js/adaptors/lite/Element.js";
import type { DynamicFile } from "@mathjax/src/js/output/common/FontData.js";
import { RegisterHTMLHandler } from "@mathjax/src/js/handlers/html.js";
import "@mathjax/src/js/input/tex/base/BaseConfiguration.js";
import "@mathjax/src/js/input/tex/ams/AmsConfiguration.js";
import "@mathjax/src/js/input/tex/html/HtmlConfiguration.js";
import "@mathjax/src/js/input/tex/color/ColorConfiguration.js";
import "@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js";
import "@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js";
import "@mathjax/src/js/input/tex/braket/BraketConfiguration.js";
import "@mathjax/src/js/input/tex/cancel/CancelConfiguration.js";

/** MathJax as the shaper uses it: a converter and the DOM it writes. */
export interface MathEngine {
  /**
   * Typesets `tex` into an SVG element in the adaptor's DOM. Throws
   * MathJax's own error on bad TeX, UncarriedGlyphs for a formula no
   * player can draw, and GlyphsNotLoaded for one that needs a file that
   * has not loaded (yet).
   */
  convert(tex: string, display: boolean): LiteElement;
  readonly adaptor: LiteAdaptor;
  /**
   * Loads every carried glyph file, each tried again before it is given
   * up. Settles once each has loaded or been given up; never rejects.
   */
  preload(): Promise<void>;
}

/**
 * Thrown from typesetting a formula that needs a glyph from one of
 * MathJax's on-demand font files outside the ones every player carries
 * (font-files.ts's MATH_FONT_FILES): the same formula is refused
 * wherever it is typeset, by the check as by a player.
 */
export class UncarriedGlyphs extends Error {
  /** The font file's name, as `sans-serif-r`. */
  readonly file: string;

  constructor(file: string) {
    super(`MathJax's ${file} glyphs are not carried`);
    this.name = "UncarriedGlyphs";
    this.file = file;
  }
}

/**
 * Thrown from typesetting a formula that needs a carried glyph file
 * that did not load. Another try at the file has begun, after a pause,
 * and the formula typesets once it has loaded.
 */
export class GlyphsNotLoaded extends Error {
  readonly file: string;

  constructor(file: string) {
    super(`MathJax's ${file} glyphs did not load`);
    this.name = "GlyphsNotLoaded";
    this.file = file;
  }
}

/** MathJax's font data, as far as this reads and wraps it. */
interface FontData {
  variant: Record<string, { chars: Record<number, unknown> }>;
  delimiters: Record<number, unknown>;
  getChar(name: string, n: number): unknown;
  getDelimiter(n: number): unknown;
  loadDynamicFile(dynamic: DynamicFile): Promise<void>;
  readonly CLASS: { readonly dynamicFiles: Record<string, DynamicFile> };
}

/**
 * The host's timers: every place the scene runs has them, though the
 * scene's own types, which name no host, do not.
 */
const timers = globalThis as unknown as {
  setTimeout(f: (value?: unknown) => void, ms?: number): unknown;
};

/** How long to wait before each further try of a glyph file, in ms. */
const RETRIES = [250, 1000, 3000];

/** How long after giving a file up the next try may begin, in ms. */
const AGAIN_AFTER = 10_000;

/** `load`, tried again after each pause in `retries` while it fails. */
async function retrying(
  load: (specifier: string) => Promise<unknown>,
  specifier: string,
  retries: readonly number[],
): Promise<unknown> {
  for (let i = 0; ; i++) {
    try {
      return await load(specifier);
    } catch (error) {
      if (i >= retries.length) {
        throw error;
      }
      await new Promise((done) => timers.setTimeout(done, retries[i]));
    }
  }
}

/**
 * A MathJax document, with `load` as the loader of its on-demand font
 * modules, which typesets only what the font files named in `carried`
 * can draw (font-files.ts's MATH_FONT_FILES). MathJax keeps one global
 * loader, so the last engine made decides.
 */
export function mathEngine(
  load: (specifier: string) => Promise<unknown>,
  carried: readonly string[],
  o: {
    /** The pauses before each further try of a file, in ms. */
    readonly retries?: readonly number[];
    /** How long after giving a file up another try may begin, in ms. */
    readonly againAfter?: number;
  } = {},
): MathEngine {
  const retries = o.retries ?? RETRIES;
  const againAfter = o.againAfter ?? AGAIN_AFTER;
  mathjax.asyncLoad = (name: string) => retrying(load, name, retries);
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const output = new SVG({ fontCache: "none" });
  const font = output.font as unknown as FontData;
  const allowed = new Set(carried);
  /** Carried files given up, and when: tried again after AGAIN_AFTER. */
  const givenUp = new Map<string, number>();
  const loading = new Map<string, Promise<void>>();

  /** Loads a carried file whole, once at a time; records a failure. */
  const loadFile = (file: string): Promise<void> => {
    let p = loading.get(file);
    if (p === undefined) {
      p = (async () => {
        const dynamic = font.CLASS.dynamicFiles[file];
        if (dynamic === undefined) {
          return;
        }
        // MathJax remembers a failed file for good; this tries afresh.
        dynamic.failed = false;
        (dynamic as { promise?: Promise<void> | undefined }).promise =
          undefined;
        await font.loadDynamicFile(dynamic).catch(() => undefined);
        if (dynamic.failed) {
          givenUp.set(file, Date.now());
        } else {
          givenUp.delete(file);
        }
      })().finally(() => loading.delete(file));
      loading.set(file, p);
    }
    return p;
  };

  /**
   * Refuses, rather than lets MathJax load as it goes, a char or
   * delimiter whose file is not loaded: a file not carried, always; a
   * carried one that failed, until another try (begun here, no sooner
   * than AGAIN_AFTER past the last) loads it. MathJax marks such a char
   * with its file in place of its data.
   */
  const check = (entry: unknown): void => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      Array.isArray(entry) ||
      typeof (entry as { file?: unknown }).file !== "string" ||
      "dir" in entry
    ) {
      return;
    }
    const file = (entry as { file: string }).file.replace(/\.js$/, "");
    if (!allowed.has(file)) {
      throw new UncarriedGlyphs(file);
    }
    const at = givenUp.get(file);
    if (at === undefined || Date.now() - at >= againAfter) {
      void loadFile(file);
    }
    throw new GlyphsNotLoaded(file);
  };
  const getChar = font.getChar.bind(font);
  const getDelimiter = font.getDelimiter.bind(font);
  font.getChar = (name, n) => {
    check(font.variant[name]?.chars[n]);
    return getChar(name, n);
  };
  font.getDelimiter = (n) => {
    check(font.delimiters[n]);
    return getDelimiter(n);
  };

  const doc = mathjax.document("", {
    InputJax: new TeX({
      packages: [
        "base",
        "ams",
        "html",
        "color",
        "newcommand",
        "boldsymbol",
        "braket",
        "cancel",
      ],
      formatError: (_jax: unknown, err: Error) => {
        throw err;
      },
    }),
    OutputJax: output,
  });
  return {
    adaptor,
    convert: (tex, display) => doc.convert(tex, { display }) as LiteElement,
    preload: async () => {
      await Promise.all(carried.map((file) => loadFile(file)));
    },
  };
}
