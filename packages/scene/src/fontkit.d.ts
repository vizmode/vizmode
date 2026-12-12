// The part of fontkit 3 that the shaper uses. fontkit ships no types.
declare module "fontkit" {
  export interface PathCommand {
    readonly command:
      | "moveTo"
      | "lineTo"
      | "quadraticCurveTo"
      | "bezierCurveTo"
      | "closePath";
    readonly args: readonly number[];
  }

  export interface GlyphPath {
    readonly commands: readonly PathCommand[];
  }

  export interface Glyph {
    readonly id: number;
    readonly name: string;
    readonly codePoints: readonly number[];
    readonly path: GlyphPath;
    readonly advanceWidth: number;
    /** Its ink's bounds, in font units. */
    readonly bbox: {
      readonly minX: number;
      readonly minY: number;
      readonly maxX: number;
      readonly maxY: number;
    };
  }

  export interface GlyphPosition {
    readonly xAdvance: number;
    readonly yAdvance: number;
    readonly xOffset: number;
    readonly yOffset: number;
  }

  export interface GlyphRun {
    readonly glyphs: readonly Glyph[];
    readonly positions: readonly GlyphPosition[];
  }

  export interface Font {
    readonly unitsPerEm: number;
    readonly ascent: number;
    readonly descent: number;
    readonly lineGap: number;
    readonly capHeight: number;
    readonly xHeight: number;
    hasGlyphForCodePoint(codePoint: number): boolean;
    getGlyph(id: number): Glyph;
    layout(
      text: string,
      features?: readonly string[] | Readonly<Record<string, boolean>>,
      script?: string,
      language?: string,
      direction?: "ltr" | "rtl",
    ): GlyphRun;
  }

  export function create(buffer: Uint8Array, postscriptName?: string): Font;
}
