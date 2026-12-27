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
import type { ScriptFonts } from "@vizmode/scene/font-files";
import type { Asset } from "@vizmode/scene";
import { assetFile, setAssetLoader } from "@vizmode/scene";
import { chunksFrom, credits } from "./chunks/get.ts";
import type { Prefs } from "./prefs.ts";
import { prefsMessage, readPrefsMessage } from "./prefs.ts";
import { StaticSource, decode } from "./static-source.ts";
import type { PrefsKeeper } from "./static-source.ts";
import { serveVideo } from "./video/frame.ts";
import { VIDEO_FRAGMENT } from "./video/protocol.ts";
import { documentFill, pageFullscreen } from "./fullscreen.ts";
import { startViewer } from "./viewer.ts";
import "./ui/style.ts";

/**
 * MathJax and its glyph files for the common alphabets and symbols, as
 * every player carries them (chunks/math.ts): inside the page, run once
 * the story first typesets a formula.
 */
const math = () => import("./chunks/math.ts");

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
  // The assets the story draws, each in the version it pinned, carried
  // in the page: it reaches nothing outside itself.
  setAssetLoader(
    (name, version) =>
      (story.assets?.[assetFile(name, version)] as Asset | undefined) ??
      undefined,
  );
  // The code of the drawings the story uses and the credits it owes,
  // carried in the page too (core's storyChunks).
  chunksFrom((file) => {
    const code = story.chunks?.[file];
    return code === undefined
      ? Promise.reject(new Error(`this page does not carry ${file}`))
      : Promise.resolve(new TextEncoder().encode(code).buffer);
  });
  // The faces of scripts' fonts the story draws from, cut to what it
  // draws (core's storyPage): from a face it does not carry, it draws
  // nothing.
  const scriptFace = (scriptFonts: ScriptFonts, face: string) => {
    const b64 = story.scriptFaces?.[`${scriptFonts.name}/${face}`];
    return Promise.resolve(b64 === undefined ? null : decode(b64));
  };
  const loadMathModule = async (specifier: string) =>
    (await math()).loadMathModule(specifier);
  const light = matchMedia("(prefers-color-scheme: light)");
  const hash = new URLSearchParams(location.hash.slice(1));
  const asked = hash.get("turn");
  const framed = parent !== window;
  const turn =
    asked !== null && story.beats.some((b) => b.id === asked) ? asked : null;
  if (hash.has(VIDEO_FRAGMENT)) {
    // Framed to make a video of the story (video/frame.ts), not to play it.
    void serveVideo(story, {
      fonts,
      loadMathModule,
      loadMathEngine: math,
      scriptFace,
      source: new StaticSource(story),
    });
  } else {
    startViewer({
      mount: document.body,
      source: new StaticSource(
        story,
        // Framed, as the site frames a story, the page has no storage of
        // its own (an opaque origin): the page around it keeps the
        // person's captions and sound, and says them once this has
        // loaded. Opened alone, the viewer keeps them where it can.
        framed ? parentKeeper() : undefined,
      ),
      // "#turn=b2" shows one turn of the story, as a reply's view in a
      // conversation does, playing from where the turn before it ended:
      // as a video, it rests at the turn's start under the turn's end
      // until played. Without it the page plays the story whole.
      pinned: turn,
      // A page framed by another, as the site frames a story, says once
      // when it has drawn, so the frame can show it in place of its poster:
      // only then, since a frame out of sight may not draw for a while.
      onReady: () => {
        if (parent !== window) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              parent.postMessage({ vizmode: "painted" }, "*"),
            ),
          );
        }
      },
      // A sandboxed page may open no window: framed, it asks the page
      // around it, which decides (the site's StoryPlayer); opened alone,
      // a link takes its place, as any link would.
      ...(parent === window
        ? {}
        : {
            openLink: (url: string) =>
              parent.postMessage({ vizmode: "open", url }, "*"),
          }),
      whole:
        turn !== null || story.poster === undefined
          ? {}
          : { poster: story.poster },
      fonts: () => Promise.resolve(fonts),
      scriptFace,
      loadMathModule,
      loadMathEngine: math,
      credits,
      // The browser's own fullscreen; where it has none, as on an
      // iPhone, the page shows the player alone, but only opened alone:
      // framed, the page around it is not this page's to take over.
      fullscreen: pageFullscreen() ?? (framed ? undefined : documentFill()),
      // The system's light or dark, live: on the site, in an embed on
      // another site, and opened alone, as the person's own setting.
      theme: {
        current: () => (light.matches ? "light" : "dark"),
        onChange: (callback) => light.addEventListener("change", callback),
      },
    });
  }
}

/**
 * The page around this frame, as keeper of the person's captions and
 * sound (prefs.ts). It is heard from at once, before the viewer listens,
 * since it says them as soon as this page has loaded; the last word is
 * held for the viewer. Only the frame's own parent is heard, and only a
 * message of exactly the prefs shape.
 */
function parentKeeper(): PrefsKeeper {
  let last: Prefs | null = null;
  let heard: ((prefs: Prefs) => void) | null = null;
  addEventListener("message", (e: MessageEvent) => {
    if (e.source !== parent) {
      return;
    }
    const prefs = readPrefsMessage(e.data);
    if (prefs !== null) {
      last = prefs;
      heard?.(prefs);
    }
  });
  return {
    send: (prefs) => parent.postMessage(prefsMessage(prefs), "*"),
    listen: (onPrefs) => {
      heard = onPrefs;
      if (last !== null) {
        onPrefs(last);
      }
    },
  };
}
