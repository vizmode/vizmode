/**
 * The viewer page, served by the local server: /s/<session> follows the
 * session, /s/<session>?beat=b3 is pinned to one turn.
 */

import type { Asset } from "@vizmode/scene";
import { FONT_FILES, assetFile, setAssetLoader } from "@vizmode/scene";
import { CATALOG_PATH } from "@vizmode/scene/catalog";
import { chunksFrom, credits } from "./chunks/get.ts";
import { Connection } from "./connection.ts";
import { pageFullscreen } from "./fullscreen.ts";
import { chunkPath } from "./relay.ts";
import { startViewer } from "./viewer.ts";
import "./fonts.css";
import "./ui/style.ts";

// MathJax loads rarer glyphs on demand; give it the bundled font modules.
const mathFonts = import.meta.glob(
  "../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/*.js",
);

/** The script fonts this page has asked the server for, by file. */
const scriptFiles = new Map<string, Promise<Uint8Array>>();

const query = new URLSearchParams(location.search);
const session =
  /\/s\/([\w-]+)/.exec(location.pathname)?.[1] ?? query.get("session") ?? "dev";
const pinned = query.get("beat");
// Only the server that served this page: a story is code, and this
// window runs it unsandboxed, so a link may not name another server's.
const connection = new Connection(location.origin, session);

// The code of the drawings a story uses, and the credits it owes, from
// the server that served this page.
chunksFrom(async (file) => {
  const res = await fetch(chunkPath(file));
  if (!res.ok) {
    throw new Error(`this computer's VizMode answered ${res.status}`);
  }
  return res.arrayBuffer();
});

// The assets a story draws, as the anatomy figures, each version from
// the server that served this page, the first time it is drawn.
setAssetLoader(async (name, version) => {
  const res = await fetch(`${CATALOG_PATH}${assetFile(name, version)}`);
  if (res.status === 404) {
    return undefined;
  }
  if (!res.ok) {
    throw new Error(`this computer's VizMode answered ${res.status}`);
  }
  return (await res.json()) as Asset;
});

startViewer({
  mount: document.body,
  source: connection,
  // The browser's own fullscreen, of the whole player.
  fullscreen: pageFullscreen(),
  // The story's name is the page's title.
  onStory: (story) => {
    if (story.title !== undefined) {
      document.title = story.title;
    }
    const meta =
      document.querySelector('meta[name="description"]') ??
      document.head.appendChild(
        Object.assign(document.createElement("meta"), { name: "description" }),
      );
    if (story.description !== undefined) {
      meta.setAttribute("content", story.description);
    }
  },
  // A turn this page can't draw, with another viewer on disk: load it,
  // once per build, so a build that failed half-way can't reload the
  // page forever. After that, the bar says so.
  onStale: (build) => {
    if (sessionStorage.getItem("vizmode-reloaded-for") === build) {
      return false;
    }
    sessionStorage.setItem("vizmode-reloaded-for", build);
    location.reload();
    return true;
  },
  staleNotice:
    "This window is from an older VizMode and can't show part of this scene. Reload it to see all of it.",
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
  // The server makes each file when asked; only a browser window it
  // serves can ask it.
  downloads: {
    html: `${connection.base}/api/sessions/${session}/export.html`,
    video: `${connection.base}/api/sessions/${session}/export.mp4`,
  },
  // A failure is the view's to say, and to try again at the next real
  // need (viewer.ts's boot).
  fonts: async () =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(FONT_FILES).map(async ([face, file]) => {
          const res = await fetch(connection.font(file));
          if (!res.ok) {
            throw new Error(`the fonts did not load (${res.status})`);
          }
          return [face, new Uint8Array(await res.arrayBuffer())] as const;
        }),
      ),
    ),
  // A script's fonts, whole, as this server serves them, once the story
  // draws from them: the shaper draws only what each may (scene's
  // SCRIPT_FONTS), as the players' cut ones do.
  scriptFace: (fonts, face) => {
    const file = fonts.faces[face]!;
    let bytes = scriptFiles.get(file);
    if (bytes === undefined) {
      bytes = fetch(connection.font(file)).then(async (res) => {
        if (!res.ok) {
          throw new Error(
            `the ${fonts.script} font did not load (${res.status})`,
          );
        }
        return new Uint8Array(await res.arrayBuffer());
      });
      // A failure is the shaper's to retry, at its next need.
      bytes.catch(() => scriptFiles.delete(file));
      scriptFiles.set(file, bytes);
    }
    return bytes;
  },
  loadMathModule: (specifier) => {
    const name = specifier.split("/").pop()!;
    const key = Object.keys(mathFonts).find((k) => k.endsWith(`/${name}`));
    return key === undefined
      ? Promise.reject(new Error(`no font module ${name}`))
      : mathFonts[key]!();
  },
  credits,
  // MathJax is a file of its own, loaded once the story first typesets.
  loadMathEngine: () => import("@vizmode/scene/math-engine"),
});
