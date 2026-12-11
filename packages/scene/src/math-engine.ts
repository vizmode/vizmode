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
 * formula is typeset (`preload`), and any other file is refused. So
 * typesetting never waits on a file midway, and the same formula is
 * drawn or refused wherever it is typeset. A file that would not load
 * stays failed, as state, and leaves out only the formulas that need
 * it, until a real need tries it again (`retry`, at the shaper's
 * retryFailed). No clock decides when (#211).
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
   * Loads every carried glyph file. Settles once each has loaded or
   * failed; never rejects.
   */
  preload(): Promise<void>;
  /**
   * Forgets the glyph files that failed to load, so that the next
   * formula that needs one tries it again, and waits for it. Says
   * whether any had failed.
   */
  retry(): boolean;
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
 * that failed to load. It stays failed until the engine's `retry`, at a
 * real need, after which the next formula that needs it tries again.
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
 * What typesetting throws for a formula whose glyph file is on its way:
 * MathJax's own shape for a retry (`retry`, the promise to wait for),
 * which the shaper turns into a pending frame.
 */
function onItsWay(file: string, loading: Promise<void>): Error {
  return Object.assign(new Error(`MathJax's ${file} glyphs are loading`), {
    retry: loading,
  });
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
): MathEngine {
  // One try per need: a file that fails stays failed until `retry`.
  mathjax.asyncLoad = (name: string) => load(name);
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const output = new SVG({ fontCache: "none" });
  const font = output.font as unknown as FontData;
  const allowed = new Set(carried);
  /** Carried files that failed to load, until `retry` forgets them. */
  const failed = new Set<string>();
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
          failed.add(file);
        } else {
          failed.delete(file);
        }
      })().finally(() => loading.delete(file));
      loading.set(file, p);
    }
    return p;
  };

  /**
   * Refuses, rather than lets MathJax load as it goes, a char or
   * delimiter whose file is not loaded: a file not carried, always; a
   * carried one that failed, until `retry`. A carried one neither
   * loaded nor failed, as after `retry`, starts loading here, and the
   * formula waits for it. MathJax marks such a char with its file in
   * place of its data.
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
    if (failed.has(file)) {
      throw new GlyphsNotLoaded(file);
    }
    throw onItsWay(file, loadFile(file));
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
    retry: () => {
      const any = failed.size > 0;
      failed.clear();
      return any;
    },
  };
}
