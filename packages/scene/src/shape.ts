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
import { MATH_FONT_FILES, isDrawable } from "./font-files.ts";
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
  /** Characters of text that no bundled font draws, left out. */
  readonly missing?: readonly string[];
}

/** A shaped glyph, where it goes, and the scale of the face it is from. */
interface Piece {
  readonly glyph: fontkit.Glyph;
  readonly pos: fontkit.GlyphPosition;
  readonly k: number;
}

/**
 * Characters that draw nothing on purpose, which no face needs to
 * have: controls, joiners, and variation selectors.
 */
const INVISIBLE = /^[\p{Cc}\p{Cf}︀-️]$/u;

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
export class PendingError extends Error {
  readonly ready: Promise<unknown>;

  constructor(ready: Promise<unknown>) {
    super("waiting for a font to load");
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
  isDrawable,
} from "./font-files.ts";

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
  const shaper = new Shaper(options.fonts, async () =>
    (await options.loadMathEngine()).mathEngine(loadModule, MATH_FONT_FILES),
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
  /** Why MathJax last failed to load, and when, until a try succeeds. */
  #engineFailed: { readonly message: string; readonly at: number } | null =
    null;
  readonly #textCache = new Map<string, Shaped>();
  readonly #mathCache = new Map<string, Shaped | ShapeError>();
  readonly #loading = new Map<string, Promise<unknown>>();

  /** `loadEngine` makes MathJax's document, on the first formula. */
  constructor(files: FontFiles, loadEngine: () => Promise<MathEngine>) {
    this.#files = files;
    this.#loadEngine = loadEngine;
  }

  /**
   * MathJax, loaded once, with every glyph file players carry: settles
   * when they have loaded, or failed to. A failure is not thrown to
   * the frame that waited, which then draws with its formulas left out
   * (#typeset); the next formula past MATH_AGAIN_AFTER tries again.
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
          at: Date.now(),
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
    for (;;) {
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
    return shaped;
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
    const face = this.#face(o.font, o.weight, o.italic);
    const mono = this.#face("mono", o.weight, o.italic);
    // A character the face lacks comes from another bundled face that
    // has it, rather than drawing as an empty box: Inter has no ⋯ or
    // ∀, which JetBrains Mono, with the widest coverage, draws.
    const fallbacks = (["mono", "sans", "serif"] as const)
      .filter((f) => f !== o.font)
      .map((f) => this.#face(f, o.weight, o.italic));
    const missing = new Set<string>();
    // Code shows exactly the characters written, so no ligatures in mono.
    const features = (f: fontkit.Font) =>
      f === mono ? { calt: false, liga: false } : undefined;
    const k = o.size / face.unitsPerEm;
    const space =
      face.layout(" ", features(face)).positions[0]?.xAdvance ??
      face.unitsPerEm / 4;
    // A word as glyphs, each with the scale of the face it came from.
    const layout = (word: string): Piece[] => {
      // A face draws a character only if it has it and every viewer
      // may draw it (FONT_RANGES), so the faces here, whole or cut to
      // those ranges, lay out the same glyphs. `null`: none draws it.
      const segments: { face: fontkit.Font | null; text: string }[] = [];
      for (const ch of word) {
        const cp = ch.codePointAt(0)!;
        const draws = (f: fontkit.Font) =>
          isDrawable(cp) && f.hasGlyphForCodePoint(cp);
        let from: fontkit.Font | null = face;
        if (!INVISIBLE.test(ch) && !draws(face)) {
          from = fallbacks.find(draws) ?? null;
          if (from === null) {
            missing.add(ch);
          }
        }
        const last = segments.at(-1);
        if (last?.face === from) {
          last.text += ch;
        } else {
          segments.push({ face: from, text: ch });
        }
      }
      return segments.flatMap(({ face: f, text: s }) => {
        if (f === null) {
          // What no face draws keeps the room of the face's empty box,
          // as it would have in a face that lacks it, and draws nothing.
          const box = face.getGlyph(0);
          // One per code point, as a face lays out what it lacks.
          return Array.from(s, () => ({
            glyph: box,
            pos: {
              xAdvance: box.advanceWidth,
              yAdvance: 0,
              xOffset: 0,
              yOffset: 0,
            },
            k,
          }));
        }
        const run = f.layout(s, features(f));
        const scale = o.size / f.unitsPerEm;
        return run.glyphs.map((glyph, i) => ({
          glyph,
          pos: run.positions[i]!,
          k: scale,
        }));
      });
    };
    // Lay each paragraph out as words, then wrap greedily at maxWidth.
    const lines: {
      words: Piece[][];
      width: number;
    }[] = [];
    // Composed, so a letter written with a combining accent draws as the
    // one accented letter the fonts have: "e\u0301" as "é".
    for (const paragraph of text.normalize("NFC").split("\n")) {
      let line = {
        words: [] as Piece[][],
        width: 0,
      };
      for (const word of paragraph.split(" ")) {
        const run = layout(word);
        const width = run.reduce((s, p) => s + p.pos.xAdvance * p.k, 0);
        const gap = line.words.length > 0 ? space * k : 0;
        if (
          o.maxWidth !== undefined &&
          line.words.length > 0 &&
          line.width + gap + width > o.maxWidth
        ) {
          lines.push(line);
          line = { words: [], width: 0 };
        }
        line.width += (line.words.length > 0 ? space * k : 0) + width;
        line.words.push(run);
      }
      lines.push(line);
    }
    const widest = Math.max(0, ...lines.map((l) => l.width));
    const counts = new Map<string, number>();
    const glyphs: ShapedGlyph[] = [];
    const lineStep = o.size * o.leading;
    const ascent = (face.ascent / face.unitsPerEm) * o.size;
    const descent = (face.descent / face.unitsPerEm) * o.size;
    lines.forEach((line, row) => {
      const y = -row * lineStep;
      const slot = [y + descent, y + ascent] as const;
      let x =
        o.align === "left"
          ? 0
          : o.align === "center"
            ? (widest - line.width) / 2
            : widest - line.width;
      line.words.forEach((run, w) => {
        if (w > 0) {
          x += space * k;
        }
        for (const { glyph, pos, k: gk } of run) {
          const chars = String.fromCodePoint(...glyph.codePoints);
          // Glyph 0 is the font's empty box for a character it lacks:
          // never drawn, and the character is reported as missing.
          if (glyph.id !== 0 && glyph.path.commands.length > 0) {
            const outline = glyphPath(glyph.path.commands);
            const path = transformPath(outline, [
              gk,
              0,
              0,
              gk,
              x + pos.xOffset * gk,
              y + pos.yOffset * gk,
            ]);
            glyphs.push({
              key: glyphKey(chars, counts),
              text: chars,
              path,
              slot,
            });
          }
          x += pos.xAdvance * gk;
        }
      });
    });
    const box: Box = {
      x0: 0,
      y0: -(lines.length - 1) * lineStep + descent,
      x1: widest,
      y1: ascent,
    };
    return {
      glyphs,
      box,
      parts: {},
      ...(missing.size === 0 ? {} : { missing: [...missing] }),
    };
  }

  #typeset(tex: string, display: boolean): Shaped | ShapeError {
    const engine = this.#engine;
    if (engine === undefined) {
      const failed = this.#engineFailed;
      if (
        failed !== null &&
        this.#engineLoading === undefined &&
        Date.now() - failed.at < MATH_AGAIN_AFTER
      ) {
        // Thrown, not returned, so it is not kept: a later try may load.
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
        // Not kept either: the file is being tried again.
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
 * formula is left out, and the rest of the picture drawn, until a later
 * try loads it. A viewer finds it by LOAD_FAILED.
 */
export const LOAD_FAILED =
  "a part of MathJax did not load, so this formula is left out for now";

/** How long after MathJax failed to load the next formula tries again, in ms. */
const MATH_AGAIN_AFTER = 10_000;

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
  const name = Array.from(text, (ch) =>
    /^[A-Za-z0-9]$/.test(ch) ? ch : `u${ch.codePointAt(0)!.toString(16)}`,
  ).join("");
  return n === 0 ? name : `${name}.${n}`;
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
