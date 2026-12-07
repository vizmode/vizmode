/**
 * Where the view in Claude gets its fonts and MathJax: from inside
 * itself, since a host may let it reach no server at all. The math
 * chunk (chunks/math.ts) is bundled in, and runs only once a story
 * typesets a formula.
 *
 * The site's player is the same view built with its parts kept apart
 * (vite.player.config.ts), and takes them from shell-parts-relayed.ts
 * instead, which has this module's shape.
 */

import { FONT_FILES } from "@vizmode/scene";
import type { MathChunk, ShellParts } from "./chunks/parts.ts";

/** The fonts, cut to the characters explanations use, carried as data URLs. */
const FONTS = import.meta.glob<string>("./fonts-subset/*", {
  query: "?inline",
  import: "default",
  eager: true,
});

function fonts(): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const [face, file] of Object.entries(FONT_FILES)) {
    const url = Object.entries(FONTS).find(([k]) =>
      k.endsWith(`/${file}`),
    )?.[1];
    if (url !== undefined) {
      const b64 = url.slice(url.indexOf(",") + 1);
      out[face] = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    }
  }
  return out;
}

const math = (): Promise<MathChunk> => import("./chunks/math.ts");

export const shellParts: ShellParts = {
  fonts: () => Promise.resolve(fonts()),
  loadMathEngine: math,
  loadMathModule: async (specifier) => (await math()).loadMathModule(specifier),
};
