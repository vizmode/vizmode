/**
 * The viewer page, served by the local server: /s/<session> follows the
 * session, /s/<session>?beat=b3 is pinned to one turn.
 */

import { FONT_FILES } from "@vizmode/scene";
import { Connection } from "./connection.ts";
import { startViewer } from "./viewer.ts";
import "./fonts.css";
import "./style.css";

// MathJax loads rarer glyphs on demand; give it the bundled font modules.
const mathFonts = import.meta.glob(
  "../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/*.js",
);

const query = new URLSearchParams(location.search);
const session =
  /\/s\/([\w-]+)/.exec(location.pathname)?.[1] ?? query.get("session") ?? "dev";
const pinned = query.get("beat");
const connection = new Connection(
  query.get("server") ?? location.origin,
  session,
);

startViewer({
  mount: document.body,
  source: connection,
  // The browser's own fullscreen, of the whole player.
  fullscreen: {
    active: () => document.fullscreenElement !== null,
    toggle: () =>
      void (document.fullscreenElement === null
        ? document.documentElement.requestFullscreen()
        : document.exitFullscreen()),
    onChange: (callback) =>
      document.addEventListener("fullscreenchange", callback),
  },
  // In a browser window, the system's color scheme.
  theme: {
    current: () =>
      matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark",
    onChange: (callback) =>
      matchMedia("(prefers-color-scheme: light)").addEventListener(
        "change",
        callback,
      ),
  },
  pinned,
  ...(pinned === null ? {} : { windowUrl: `${connection.base}/s/${session}` }),
  fonts: async () =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(FONT_FILES).map(async ([face, file]) => {
          const res = await fetch(connection.font(file));
          return [face, new Uint8Array(await res.arrayBuffer())] as const;
        }),
      ),
    ),
  loadMathModule: (specifier) => {
    const name = specifier.split("/").pop()!;
    const key = Object.keys(mathFonts).find((k) => k.endsWith(`/${name}`));
    return key === undefined
      ? Promise.reject(new Error(`no font module ${name}`))
      : mathFonts[key]!();
  },
});
