/**
 * An exported story: one HTML file that plays a session's whole story
 * with no server and no network, opened from disk or from any static
 * host. The story, its narration and its fonts are carried in the page
 * (core's storyPage puts them there); this is the viewer that plays
 * them, built into the same file (vite.export.config.ts).
 *
 * The page is the story alone. It says nothing about Claude or the
 * session it came from, reports what the user does to no one, and never
 * reloads for a newer viewer: it is a finished thing.
 */

import { STORY_ELEMENT } from "@vizmode/core/story";
import type { StoryPageData } from "@vizmode/core/story";
import { StaticSource, decode } from "./static-source.ts";
import { startViewer } from "./viewer.ts";
import "./style.css";

/**
 * MathJax's glyph files for the common alphabets and symbols, as the
 * in-chat view carries them; rarer ones are left out.
 */
const MATH_FONTS = import.meta.glob(
  "../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/{double-struck,calligraphic,fraktur,script,arrows,marrows,symbols,shapes,mshapes,accents,variants,math,latin}.js",
);

// The template itself carries an empty element: no story.
const data = document.getElementById(STORY_ELEMENT)?.textContent ?? "";
const story = data.trim() === "" ? null : (JSON.parse(data) as StoryPageData);

if (story === null) {
  document.body.textContent =
    "This page carries no story: it is VizMode's export template, which an export fills in.";
} else {
  const fonts = Object.fromEntries(
    Object.entries(story.fonts).map(([face, b64]) => [face, decode(b64)]),
  );
  // The chrome is set in the scene's own sans, from the same files.
  for (const [face, weight] of [
    ["sans-regular", "400"],
    ["sans-semibold", "600"],
  ] as const) {
    const bytes = fonts[face];
    if (bytes !== undefined) {
      const font = new FontFace("Inter", bytes, { weight });
      document.fonts.add(font);
      void font.load().catch(() => undefined);
    }
  }
  const light = matchMedia("(prefers-color-scheme: light)");
  startViewer({
    mount: document.body,
    source: new StaticSource(story),
    pinned: null,
    whole: story.poster === undefined ? {} : { poster: story.poster },
    fonts: () => Promise.resolve(fonts),
    loadMathModule: (specifier) => {
      const name = specifier.split("/").pop()!;
      const key = Object.keys(MATH_FONTS).find((k) => k.endsWith(`/${name}`));
      return key === undefined
        ? Promise.reject(
            new Error(`the page does not carry the glyphs in ${name}`),
          )
        : MATH_FONTS[key]!();
    },
    fullscreen: {
      active: () => document.fullscreenElement !== null,
      toggle: () =>
        void (document.fullscreenElement === null
          ? document.documentElement.requestFullscreen()
          : document.exitFullscreen()),
      onChange: (callback) =>
        document.addEventListener("fullscreenchange", callback),
    },
    theme: {
      current: () => (light.matches ? "light" : "dark"),
      onChange: (callback) => light.addEventListener("change", callback),
    },
  });
}
