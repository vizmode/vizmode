/**
 * Renders VizMode's brand kit, `brand/kit/`, from its SVG masters in
 * `brand/kit/svg/`, with resvg, the rasterizer VizMode draws with:
 *
 *   pnpm --filter @vizmode/mcp brand
 *
 * Every PNG and ICO in `png/`, `favicon/` and `upload/` is written here,
 * and the SVGs in `favicon/` and `upload/` are copies of masters. Nothing
 * in the kit is a browser's screenshot or scaled from another bitmap.
 * Change a master, run this, and commit what it writes;
 * `test/brand.test.ts` holds the kit to this plan.
 *
 * Variants are drawn from the masters by rules: a light file is the dark
 * one with each color restated as `LIGHT` says (the brand's `onLight`
 * colors); a square tile is a rounded one with the corners run to the
 * edges; an on-ground file adds the ground and one disc of clear space on
 * every side; a white mono file is the mono master in white. The 16 and
 * 32 px tiles are their own pixel drawings (`vizmode-icon-dark-16.svg`,
 * `-32.svg`), never scaled. The social card is drawn here, its type
 * outlined with the site's faces (`Typeface`, as the story cards are).
 */

import { renderAsync } from "@resvg/resvg-js";
import * as fontkit from "fontkit";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Typeface } from "../src/card/card-draw.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));

/** The kit's folder. */
export const KIT = path.join(repo, "brand/kit");

/** The dark colors, as `brand/tokens.css` names them. */
const DARK = {
  ground: "#191919",
  ink: "#f1efe8",
  between: "#a7cbea",
  cue: "#58a6e8",
} as const;

/** The same colors on the light ground, as `onLight` restates them. */
export const LIGHT: Readonly<Record<keyof typeof DARK, string>> = {
  ground: "#ffffff",
  ink: "#24221d",
  between: "#4a6b87",
  cue: "#2577b6",
};

/** The dim tone, ink at 62% on the dark ground: unsaid words. */
const DIM = "#9f9e99";

/** One file of the kit, and how to make it. */
export interface Planned {
  /** Its path in `brand/kit/`. */
  readonly file: string;
  /** Its size in pixels, for a bitmap. */
  readonly size?: readonly [number, number];
  /** The SVG a bitmap is rendered from. */
  readonly svg?: () => string;
  /** Its bytes. */
  readonly make: () => Promise<Uint8Array>;
}

/** A master's text. */
export function master(name: string): string {
  return fs.readFileSync(path.join(KIT, "svg", name), "utf8");
}

/** The dark SVG restated for the light ground. */
export function toLight(svg: string): string {
  let out = svg;
  for (const key of Object.keys(DARK) as (keyof typeof DARK)[]) {
    out = out.replaceAll(
      new RegExp(`fill="${DARK[key]}"`, "gi"),
      `fill="${LIGHT[key]}"`,
    );
  }
  return out;
}

/** A rounded tile with its ground run to the edges. */
function toSquare(svg: string): string {
  const out = svg.replace(
    /(<rect width="(\d+)" height="\2") rx="[\d.]+"/,
    "$1",
  );
  if (out === svg) {
    throw new Error("brand: no rounded ground to square");
  }
  return out;
}

/** The master's viewBox. */
function viewBox(svg: string): [number, number, number, number] {
  const m = /viewBox="([^"]+)"/.exec(svg);
  if (m === null) {
    throw new Error("brand: a master without a viewBox");
  }
  const v = m[1]!
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return [v[0]!, v[1]!, v[2]!, v[3]!];
}

/** What is inside the master's root element. */
function inner(svg: string): string {
  const open = /<svg\b[^>]*>/.exec(svg);
  const close = svg.lastIndexOf("</svg>");
  if (open === null || close < 0) {
    throw new Error("brand: not an SVG");
  }
  return svg.slice(open.index + open[0].length, close);
}

/** The master on its ground, with `clear` units of space on every side. */
function onGround(svg: string, clear: number, ground: string): string {
  const [x, y, w, h] = viewBox(svg);
  const box = [x - clear, y - clear, w + 2 * clear, h + 2 * clear];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}"><rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="${ground}"/>${inner(svg)}</svg>`;
}

/** The mono master in another color. */
function mono(svg: string, color: string): string {
  const out = svg.replace(/color="#000000"/, `color="${color}"`);
  if (out === svg && color !== "#000000") {
    throw new Error("brand: the mono master names no color");
  }
  return out;
}

/** The SVG at `width` pixels wide, with no fonts but its own outlines. */
async function png(svg: string, width: number): Promise<Uint8Array> {
  const image = await renderAsync(svg, {
    fitTo: { mode: "width", value: width },
    font: { loadSystemFonts: false },
  });
  return image.asPng();
}

/** The height resvg gives the SVG at `width`. */
function heightAt(svg: string, width: number): number {
  const [, , w, h] = viewBox(svg);
  return Math.round((width * h) / w);
}

/** PNGs in one ICO file, each kept as PNG, as every browser reads. */
function ico(images: readonly { size: number; png: Uint8Array }[]): Uint8Array {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach((im, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(im.size >= 256 ? 0 : im.size, at);
    head.writeUInt8(im.size >= 256 ? 0 : im.size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(im.png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += im.png.length;
  });
  return Buffer.concat([head, ...images.map((im) => Buffer.from(im.png))]);
}

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

/** The rounded tile of a theme at a size: the pixel drawing below 48. */
function tile(theme: "dark" | "light", size: number): string {
  const dark =
    size <= 32
      ? master(`vizmode-icon-dark-${size}.svg`)
      : master("vizmode-icon-dark.svg");
  return theme === "dark" ? dark : toLight(dark);
}

/** The site's social card, 1200 × 630, its type outlined. */
export function socialCard(): string {
  const font = (f: string): Uint8Array => fs.readFileSync(path.join(repo, f));
  const displayBytes = font("brand/fonts/InterDisplay-SemiBold.woff2");
  const strongBytes = font("packages/scene/fonts/Inter-SemiBold.ttf");
  const textBytes = font("packages/scene/fonts/Inter-Regular.ttf");
  const display = new Typeface([displayBytes, strongBytes], -0.012);
  const strong = new Typeface([strongBytes]);
  const text = new Typeface([textBytes]);

  // The headline: 54 px on 1.1, 420 px wide, from (64, 214); its last
  // words unsaid, as a caption shows what the voice has not reached.
  const said = "Claude explains with a live,";
  const unsaid = "narrated scene.";
  const size = 54;
  const leading = size * 1.1;
  const words = [
    ...said.split(" ").map((w) => ({ w, color: DARK.ink })),
    ...unsaid.split(" ").map((w) => ({ w, color: DIM })),
  ];
  const lines: { w: string; color: string }[][] = [[]];
  for (const word of words) {
    const line = lines.at(-1)!;
    const tried = [...line, word].map((x) => x.w).join(" ");
    if (line.length > 0 && display.width(tried, size) > 420) {
      lines.push([word]);
    } else {
      line.push(word);
    }
  }
  const face = fontkit.create(Buffer.from(displayBytes));
  const ascent = (face.ascent / face.unitsPerEm) * size;
  const descent = (-face.descent / face.unitsPerEm) * size;
  const halfLeading = (leading - (ascent + descent)) / 2;
  let headline = "";
  lines.forEach((line, i) => {
    const baseline = 214 + i * leading + halfLeading + ascent;
    let x = 64;
    line.forEach((word, j) => {
      const run = j < line.length - 1 ? `${word.w} ` : word.w;
      headline += `<path fill="${word.color}" d="${display.path(run, size, x, baseline)}"/>`;
      x += display.width(run, size);
    });
  });

  // The foot: 22 px, its line box 56 px above the bottom.
  const footSize = 22;
  const regular = fontkit.create(Buffer.from(textBytes));
  const footDescent =
    ((-regular.descent + regular.lineGap / 2) / regular.unitsPerEm) * footSize;
  const footBaseline = 630 - 56 - footDescent;
  const site = "vizmode.ai";
  const rest = " · open source · MIT";
  const foot =
    `<path fill="${DARK.ink}" d="${strong.path(site, footSize, 64, footBaseline)}"/>` +
    `<path fill="${DIM}" d="${text.path(rest, footSize, 64 + strong.width(site, footSize), footBaseline)}"/>`;

  // The lockup, 30 px tall at (64, 60).
  const lockup = master("vizmode-lockup-dark.svg");
  const [lx, ly, lw, lh] = viewBox(lockup);
  const lockupSvg = `<svg x="64" y="60" width="${(lw * 30) / lh}" height="30" viewBox="${lx} ${ly} ${lw} ${lh}">${inner(lockup)}</svg>`;

  // A real frame of the player, from the docs, its ground the card's, so
  // it sits on the card without a frame or a seam.
  const frame = fs
    .readFileSync(path.join(repo, "docs/images/player.png"))
    .toString("base64");
  const picture =
    `<clipPath id="picture"><rect x="512" y="112" width="664" height="420"/></clipPath>` +
    `<image clip-path="url(#picture)" x="504" y="72" width="800" height="500" href="data:image/png;base64,${frame}"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630"><rect width="1200" height="630" fill="${DARK.ground}"/>${picture}${lockupSvg}${headline}${foot}</svg>`;
}

/** Every file the kit holds that this script makes. */
export function plan(): Planned[] {
  const out: Planned[] = [];
  const bitmap = (file: string, svg: () => string, width: number): void => {
    let made: string | undefined;
    const drawn = (): string => (made ??= svg());
    out.push({
      file,
      get size(): readonly [number, number] {
        return [width, heightAt(drawn(), width)];
      },
      svg: drawn,
      make: () => png(drawn(), width),
    });
  };
  const copy = (file: string, name: string): void => {
    out.push({ file, make: () => Promise.resolve(utf8(master(name))) });
  };

  // Tiles, rounded and square, at the standard sizes.
  for (const theme of ["dark", "light"] as const) {
    for (const size of [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024]) {
      bitmap(
        `png/icon/vizmode-icon-${theme}-${size}.png`,
        () => tile(theme, size),
        size,
      );
      bitmap(
        `png/icon/vizmode-icon-square-${theme}-${size}.png`,
        () => toSquare(tile(theme, size)),
        size,
      );
    }
  }

  // The symbol and the lockups, transparent and on their ground. Clear
  // space is one disc: the symbol's height, 24 units, and 1.4 times that
  // in the stacked lockup, whose symbol is drawn larger.
  const marks = [
    { name: "symbol", folder: "symbol", disc: 24 },
    { name: "lockup", folder: "lockup", disc: 24 },
    { name: "lockup-stacked", folder: "lockup", disc: 24 * 1.4 },
  ];
  for (const m of marks) {
    for (const theme of ["dark", "light"] as const) {
      const svg = (): string => master(`vizmode-${m.name}-${theme}.svg`);
      const ground = theme === "dark" ? DARK.ground : LIGHT.ground;
      for (const width of [512, 1024, 2048]) {
        bitmap(
          `png/${m.folder}/vizmode-${m.name}-${theme}-${width}.png`,
          svg,
          width,
        );
        bitmap(
          `png/${m.folder}/vizmode-${m.name}-${theme}-on-ground-${width}.png`,
          () => onGround(svg(), m.disc, ground),
          width,
        );
      }
    }
    for (const [color, hex] of [
      ["black", "#000000"],
      ["white", "#ffffff"],
    ] as const) {
      bitmap(
        `png/${m.folder}/vizmode-${m.name}-mono-${color}-1024.png`,
        () => mono(master(`vizmode-${m.name}-mono.svg`), hex),
        1024,
      );
    }
  }

  bitmap("png/social/vizmode-social-card-1200x630.png", socialCard, 1200);

  // The favicon set, for a site's root.
  copy("favicon/favicon.svg", "vizmode-favicon.svg");
  bitmap("favicon/favicon-16.png", () => tile("dark", 16), 16);
  bitmap("favicon/favicon-32.png", () => tile("dark", 32), 32);
  out.push({
    file: "favicon/favicon.ico",
    make: async () => {
      const images = [];
      for (const size of [16, 32, 48]) {
        images.push({ size, png: await png(tile("dark", size), size) });
      }
      return ico(images);
    },
  });
  bitmap(
    "favicon/apple-touch-icon.png",
    () => master("vizmode-icon-square-dark.svg"),
    180,
  );
  for (const size of [192, 512]) {
    bitmap(
      `favicon/icon-${size}.png`,
      () => master("vizmode-icon-square-dark.svg"),
      size,
    );
    bitmap(
      `favicon/icon-maskable-${size}.png`,
      () => master("vizmode-icon-maskable.svg"),
      size,
    );
  }

  // Upload targets, each named for where it goes (kit/README.md).
  bitmap(
    "upload/vizmode-oauth-google-120.png",
    () => master("vizmode-icon-maskable.svg"),
    120,
  );
  // GitHub insets the logo in its own round badge: the symbol alone,
  // edge to edge across a transparent square.
  bitmap(
    "upload/vizmode-oauth-github-512.png",
    () => {
      const symbol = master("vizmode-symbol-dark.svg");
      const [, , w, h] = viewBox(symbol);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-(w - h) / 2} ${w} ${w}">${inner(symbol)}</svg>`;
    },
    512,
  );
  bitmap(
    "upload/vizmode-github-org-avatar-500.png",
    () => master("vizmode-icon-square-dark.svg"),
    500,
  );
  for (const theme of ["dark", "light"] as const) {
    copy(`upload/vizmode-mcp-icon-${theme}.svg`, `vizmode-icon-${theme}.svg`);
    for (const size of [48, 96]) {
      bitmap(
        `upload/vizmode-mcp-icon-${theme}-${size}.png`,
        () => tile(theme, size),
        size,
      );
    }
  }
  return out;
}

/** The files in the kit's made folders that are kept by hand. */
export const KEPT = new Set(["favicon/site.webmanifest"]);

/** A PNG's width and height, from its header. */
export function pngSize(bytes: Uint8Array): [number, number] {
  const b = Buffer.from(bytes);
  if (b.toString("latin1", 1, 4) !== "PNG") {
    throw new Error("brand: not a PNG");
  }
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

if (import.meta.main) {
  const files = plan();
  for (const folder of ["png", "favicon", "upload"]) {
    const planned = new Set(files.map((f) => f.file));
    const walk = (dir: string): string[] =>
      fs
        .readdirSync(path.join(KIT, dir), { withFileTypes: true })
        .flatMap((e) =>
          e.isDirectory()
            ? walk(path.join(dir, e.name))
            : [path.join(dir, e.name)],
        );
    for (const f of walk(folder)) {
      if (!planned.has(f) && !KEPT.has(f) && !f.endsWith(".DS_Store")) {
        fs.rmSync(path.join(KIT, f));
        console.log(`removed ${f}, which nothing makes`);
      }
    }
  }
  for (const f of files) {
    const bytes = await f.make();
    if (f.size !== undefined) {
      const [w, h] = pngSize(bytes);
      if (w !== f.size[0] || h !== f.size[1]) {
        throw new Error(
          `brand: ${f.file} came out ${w} × ${h}, against ${f.size[0]} × ${f.size[1]}`,
        );
      }
    }
    fs.mkdirSync(path.dirname(path.join(KIT, f.file)), { recursive: true });
    fs.writeFileSync(path.join(KIT, f.file), bytes);
  }
  console.log(`vizmode brand: ${files.length} files written to brand/kit`);
}
