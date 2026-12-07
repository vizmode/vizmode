/**
 * The MCP App: the view Claude Desktop and claude.ai render for each
 * `scene_show`, which plays the turns Claude commits in that reply.
 *
 * Hosts run it in a sandbox that may not reach any server and may not
 * generate code. So it carries the whole viewer and its fonts inside
 * itself, gets the session through the MCP connection (hidden view
 * tools the host forwards to the server), and runs session components
 * in an interpreter when it may not evaluate them.
 *
 * Conversations from before `scene_show` rendered a view for each
 * `scene_beat`; a host that shows those again gets a beat's result,
 * and the view is pinned to that turn, as it was then. A rejected beat
 * of that time renders nothing.
 *
 * VizMode's own site frames the same view, under the same sandbox, and
 * hosts it itself through relay.ts (`?relay`, startRelayed below).
 */

import {
  App,
  PostMessageTransport,
} from "@modelcontextprotocol/ext-apps/app-with-deps";
import type { ViewerEvent, ViewerMessage } from "@vizmode/core";
import { FONT_FILES } from "@vizmode/scene";
import { McpSharing, McpSource } from "./mcp-source.ts";
import { RelaySource } from "./relay.ts";
import { hostInsets } from "./insets.ts";
import type { Prefs } from "./prefs.ts";
import { prefsMessage, readPrefsMessage } from "./prefs.ts";
import { SITE_META, shareLink, siteOf } from "./share.ts";
import type { Source } from "./source.ts";
import { pageFullscreen } from "./fullscreen.ts";
import { startViewer } from "./viewer.ts";
import type { ViewerOptions } from "./viewer.ts";
import { serveVideo } from "./video/frame.ts";
import type { VideoReply } from "./video/protocol.ts";
import { VIDEO_FRAGMENT } from "./video/protocol.ts";
import "./ui/style.ts";

/**
 * The site whose service sent this view, named in the page itself by
 * the hosted service, and read before any story's code runs here; none
 * from a local server (share.ts).
 */
const SITE = siteOf(
  document.querySelector(`meta[name="${SITE_META}"]`)?.getAttribute("content"),
);

/**
 * Share for a session, where the site holds it (share.ts). In Claude,
 * `inChat`, the popover, through the service's own tools, signed in as
 * the conversation's person; in a page of the site's own, a button that
 * opens the story's page there, whose own share sheet does the rest.
 */
function shareFor(
  site: string | null,
  session: string,
  inChat: boolean,
): Pick<ViewerOptions, "share"> {
  const page = site === null ? null : shareLink(site, session);
  if (site === null || page === null) {
    return {};
  }
  return {
    share: {
      site,
      page,
      ...(inChat ? { service: new McpSharing(app, session, site) } : {}),
    },
  };
}

/** The fonts, cut to the characters explanations use, carried as data URLs. */
const FONTS = import.meta.glob<string>("./fonts-subset/*", {
  query: "?inline",
  import: "default",
  eager: true,
});

/**
 * MathJax's glyph files for the common alphabets and symbols; rarer ones
 * are left out.
 */
const MATH_FONTS = import.meta.glob(
  "../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/{double-struck,calligraphic,fraktur,script,arrows,marrows,symbols,shapes,mshapes,accents,variants,math,latin}.js",
);

const root = document.getElementById("root")!;
const app = new App(
  { name: "VizMode", version: "0.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true },
);

// The host has one context-change handler; fullscreen, theme and the
// room the host's chrome takes share it.
const contextChanged: (() => void)[] = [];
app.onhostcontextchanged = () => {
  for (const f of contextChanged) {
    f();
  }
};
let started = false;

/**
 * Keeps the view clear of what the host draws over it in fullscreen
 * (insets.ts), as padding around the player, and nothing inline.
 */
function fitHost(): void {
  const context = app.getHostContext();
  const insets = hostInsets(context, app.getHostVersion()?.name);
  // Fullscreen, the player fills the room the host gives it, less what
  // covers it, rather than sizing itself from its width (style.css).
  document.documentElement.dataset.display =
    context?.displayMode === "fullscreen" ? "fullscreen" : "inline";
  const style = document.documentElement.style;
  for (const [side, px] of Object.entries(insets)) {
    style.setProperty(`--host-inset-${side}`, `${px}px`);
  }
}
contextChanged.push(fitHost);

/**
 * Tells the server log, once when the view starts and once when it
 * first goes fullscreen, which host this is and what room it said its
 * own chrome takes, so the Claude fallback in insets.ts can be checked
 * against what claude.ai really sends.
 */
function reportHost(source: Source): void {
  const describe = (when: string) => {
    const host = app.getHostVersion();
    const context = app.getHostContext();
    const insets = hostInsets(context, host?.name);
    source.report(
      `host ${when}: ${host?.name ?? "unnamed"} ${host?.version ?? ""}; platform ${context?.platform ?? "unsaid"}; display ${context?.displayMode ?? "unsaid"}; safeAreaInsets ${JSON.stringify(context?.safeAreaInsets ?? null)}; kept clear ${JSON.stringify(insets)}`,
    );
  };
  describe("at start");
  let told = app.getHostContext()?.displayMode === "fullscreen";
  contextChanged.push(() => {
    if (!told && app.getHostContext()?.displayMode === "fullscreen") {
      told = true;
      describe("in fullscreen");
    }
  });
}

app.ontoolresult = (result) => {
  const r = (result.structuredContent ?? {}) as {
    ok?: boolean;
    reply?: number;
    beat?: string;
    session?: string;
  };
  const reply = typeof r.reply === "number" ? r.reply : null;
  const beat = typeof r.beat === "string" ? r.beat : null;
  if (
    r.ok !== true ||
    typeof r.session !== "string" ||
    (reply === null && beat === null)
  ) {
    // Nothing to show, as a rejected beat of an older conversation.
    document.body.dataset.state = "empty";
    return;
  }
  if (started) {
    return;
  }
  started = true;
  document.body.dataset.state = "loading";
  const source = withModelContext(new McpSource(app, r.session));
  reportHost(source);
  startViewer({
    mount: root,
    source,
    pinned: reply === null ? beat : null,
    ...(reply === null ? {} : { reply }),
    inline: true,
    fonts: () => Promise.resolve(fonts()),
    loadMathModule: (specifier) => {
      const name = specifier.split("/").pop()!;
      const key = Object.keys(MATH_FONTS).find((k) => k.endsWith(`/${name}`));
      return key === undefined
        ? Promise.reject(
            new Error(`the view does not carry the glyphs in ${name}`),
          )
        : MATH_FONTS[key]!();
    },
    openLink: (url) => void app.openLink({ url }),
    // The session is the one the server's own result named, never one a
    // story wrote; on the hosted service it is the story's id.
    ...shareFor(SITE, r.session, true),
    fullscreen: {
      active: () => app.getHostContext()?.displayMode === "fullscreen",
      toggle: () => {
        const mode =
          app.getHostContext()?.displayMode === "fullscreen"
            ? "inline"
            : "fullscreen";
        void app.requestDisplayMode({ mode });
      },
      onChange: (callback) => contextChanged.push(callback),
    },
    // Claude's own theme, from the host; the system's when it gives none.
    theme: {
      current: () => app.getHostContext()?.theme ?? systemTheme(),
      onChange: (callback) => {
        contextChanged.push(callback);
        matchMedia("(prefers-color-scheme: light)").addEventListener(
          "change",
          callback,
        );
      },
    },
    onReady: () => {
      document.body.dataset.state = "ready";
    },
    onError: () => {
      document.body.dataset.state = "error";
    },
  });
};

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

/**
 * Passes what the user does to the model too, so Claude's next turn can
 * respond. Each update replaces the last, so it carries recent history.
 */
function withModelContext(source: Source): Source {
  const seen: string[] = [];
  const describe = (event: Omit<ViewerEvent, "at">): string | null => {
    if (event.kind === "param" && event.param !== undefined) {
      return `set ${event.param} to ${String(event.value)} (on ${event.beat})`;
    }
    if (event.kind === "click" && event.node !== undefined) {
      return event.param === undefined && event.notes !== undefined
        ? `played ${event.notes} on ${event.node} (on ${event.beat})`
        : `clicked ${event.node} (on ${event.beat})`;
    }
    if (event.kind === "replay") {
      return `replayed ${event.beat}`;
    }
    return null;
  };
  return {
    state: () => source.state(),
    audio: (key) => source.audio(key),
    image: (key) => source.image(key),
    listen: (onMessage, onOpen) => source.listen(onMessage, onOpen),
    report: (message) => source.report(message),
    expect: (on) => source.expect?.(on),
    send: (event) => {
      source.send(event);
      const line = describe(event);
      if (line === null) {
        return;
      }
      // Collapse repeated moves of one param into its latest value.
      const key = line.replace(/ to .*/, "");
      const at = seen.findIndex((l) => l.startsWith(key));
      if (at >= 0) {
        seen.splice(at, 1);
      }
      seen.push(line);
      void app
        .updateModelContext({
          content: [
            {
              type: "text",
              text: `In the VizMode scene, the user ${seen.slice(-6).join("; ")}. Call scene_get for the details.`,
            },
          ],
        })
        .catch(() => undefined);
    },
  };
}

const query = paramsOf(location);
if (query.has("relay")) {
  useChromeFonts();
  if (query.has(VIDEO_FRAGMENT)) {
    startVideo();
  } else if (query.has("story")) {
    startStory(query);
  } else {
    startRelayed(query);
  }
} else {
  await app.connect(new PostMessageTransport(window.parent, window.parent));
  fitHost();
}

/**
 * What the page around the frame says in its address: in the fragment
 * (`#relay&story`), which leaves the address the browser caches the
 * same for every story, or in the query, as pages before it did.
 */
function paramsOf(l: Location): URLSearchParams {
  const q = new URLSearchParams(l.search);
  for (const [k, v] of new URLSearchParams(l.hash.slice(1))) {
    q.append(k, v);
  }
  return q;
}

/**
 * The player's own controls in the scene's sans, from the fonts this
 * page carries, as an exported page sets them: on the site there is no
 * host to say which font its views use.
 */
function useChromeFonts(): void {
  const faces = fonts();
  for (const [face, weight] of [
    ["sans-regular", "400"],
    ["sans-semibold", "600"],
  ] as const) {
    const bytes = faces[face];
    if (bytes !== undefined) {
      const font = new FontFace("Inter", new Uint8Array(bytes), { weight });
      document.fonts.add(font);
      void font.load().catch(() => undefined);
    }
  }
  document.documentElement.style.setProperty("--font-sans", "Inter");
}

/** MathJax's rarer glyphs, from the modules this page carries. */
function loadMathModule(specifier: string): Promise<unknown> {
  const name = specifier.split("/").pop()!;
  const key = Object.keys(MATH_FONTS).find((k) => k.endsWith(`/${name}`));
  return key === undefined
    ? Promise.reject(new Error(`the view does not carry the glyphs in ${name}`))
    : MATH_FONTS[key]!();
}

/**
 * The story's video, which the page around the frame makes in this
 * browser when the Download menu asks (relay.ts's VideoHost), where
 * the page offers it.
 */
function videoOf(relay: RelaySource): NonNullable<ViewerOptions["video"]> {
  return {
    able: (onChange) => relay.videoAble(onChange),
    start: () => relay.makeVideo(),
    stop: () => relay.stopVideo(),
  };
}

/**
 * A player framed out of sight to make a video of the story the page
 * around it relays (`#relay&video`, video/client.ts), as an exported
 * page does of the story it carries.
 */
function startVideo(): void {
  const relay = new RelaySource();
  document.body.dataset.state = "relayed";
  relay.state().then(
    (state) =>
      serveVideo(state, { fonts: fonts(), loadMathModule, source: relay }),
    (error: unknown) =>
      parent.postMessage(
        {
          vizmode: "video-unsupported",
          reason: `the story did not load (${String(error)})`,
        } satisfies VideoReply,
        "*",
      ),
  );
}

/**
 * A finished story on VizMode's site (`#relay&story`): a shared or
 * published one, an embed of one, or a turn of the home page's
 * conversation (`&turn=b2`). Every player on the site is this one
 * static page, so a fix to it reaches every story at once; the page
 * around the frame answers its calls from the story's content
 * (packages/viewer's content-source.ts), which for a gallery story is
 * the revision review approved. As an exported page does, it rests at
 * the story's poster until played, or on its turn, and says once when
 * it has drawn, so the page can show it in place of its poster. It
 * plays in the person's light or dark, and their captions and sound
 * are kept by the page around it.
 */
function startStory(q: URLSearchParams): void {
  const relay = new RelaySource();
  const source = withPageKeptPrefs(relay);
  const turn = q.get("turn");
  document.body.dataset.state = "relayed";
  relay.state().then(
    (state) => {
      const pinned =
        turn !== null && state.beats.some((b) => b.id === turn) ? turn : null;
      startViewer({
        mount: root,
        source,
        pinned,
        ...(pinned !== null
          ? {}
          : {
              whole: state.poster === undefined ? {} : { poster: state.poster },
            }),
        fonts: () => Promise.resolve(fonts()),
        loadMathModule,
        // The view may open nothing itself; the page around it decides.
        openLink: (url) => relay.open(url),
        onStory: (story) => relay.story(story),
        video: videoOf(relay),
        // Only once drawn: a frame out of sight may not draw for a while.
        onReady: () =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => relay.painted()),
          ),
        // The page counts a view of the story as it starts playing.
        onPlay: () => relay.playing(),
        fullscreen: pageFullscreen(),
        // The system's light or dark, live, as the site's posters are.
        theme: {
          current: systemTheme,
          onChange: (callback) =>
            matchMedia("(prefers-color-scheme: light)").addEventListener(
              "change",
              callback,
            ),
        },
      });
    },
    (error: unknown) => {
      document.body.dataset.state = "error";
      root.textContent =
        "This story could not be loaded. Try again in a minute.";
      relay.report(`the story did not load: ${String(error)}`);
    },
  );
}

/**
 * The same view inside a page of VizMode's own site, which frames it as
 * Claude does, sandboxed with an opaque origin and a CSP that lets it
 * reach nothing (packages/site's security.ts). The page around it is
 * the host: it answers the view's calls by postMessage (relay.ts), opens
 * the links the view asks it to, and names the session and its own
 * origin in the frame's address (`#relay&session=…&server=…`), and the
 * turn a link pins it to (`&beat=b3`), as the local window's `?beat`.
 * It follows the session live, as its assistant commits to it.
 */
function startRelayed(q: URLSearchParams): void {
  const relay = new RelaySource();
  const session = q.get("session") ?? "";
  const server = q.get("server") ?? "";
  const beat = q.get("beat");
  document.body.dataset.state = "relayed";
  startViewer({
    mount: root,
    source: relay,
    pinned: beat !== null && /^b\d+$/.test(beat) ? beat : null,
    fonts: () => Promise.resolve(fonts()),
    loadMathModule,
    // The view may open nothing itself; the page around it decides.
    openLink: (url) => relay.open(url),
    // The site makes the video in this browser; its server makes none.
    video: videoOf(relay),
    fullscreen: pageFullscreen(),
    theme: {
      current: systemTheme,
      onChange: (callback) =>
        matchMedia("(prefers-color-scheme: light)").addEventListener(
          "change",
          callback,
        ),
    },
    onStory: (story) => relay.story(story),
    // Only once drawn: the page shows the frame in place of its poster.
    onReady: () =>
      requestAnimationFrame(() => requestAnimationFrame(() => relay.painted())),
    // A newer viewer than this one: the page loads it, once per build
    // (it says so with `reloaded`), and after that the view says so.
    onStale: (build) => {
      if (q.get("reloaded") === build) {
        return false;
      }
      relay.stale(build);
      return true;
    },
    staleNotice:
      "VizMode was updated since this page opened; reload the page to see the scene as it is now",
    // The page made the file; its links open through the page around it.
    ...(/^https?:\/\//.test(server) && /^[\w-]+$/.test(session)
      ? {
          downloads: {
            html: `${server}/api/sessions/${session}/export.html`,
            video: `${server}/api/sessions/${session}/export.mp4`,
          },
        }
      : {}),
    // The site's own player is the story's site: Share opens the story's
    // page there, which the page around this frame allows.
    ...shareFor(siteOf(server), session, false),
  });
}

/**
 * A finished story's source, with the person's captions and sound kept
 * by the page around the frame (prefs.ts), since the frame, an opaque
 * origin, can keep nothing: the page says them as the frame loads and
 * when they change elsewhere, and hears what the person sets here. Only
 * the frame's own parent is heard, and only the fixed prefs message;
 * the last word is held for the viewer, which listens later.
 */
function withPageKeptPrefs(source: Source): Source {
  let last: Prefs | null = null;
  let heard: ((m: ViewerMessage) => void) | null = null;
  const tell = (on: (m: ViewerMessage) => void, p: Prefs) =>
    on({ type: "prefs", captionsOn: p.captionsOn, muted: p.muted });
  addEventListener("message", (e: MessageEvent) => {
    if (e.source !== parent) {
      return;
    }
    const prefs = readPrefsMessage(e.data);
    if (prefs !== null) {
      last = prefs;
      if (heard !== null) {
        tell(heard, prefs);
      }
    }
  });
  return {
    state: () => source.state(),
    audio: (key) => source.audio(key),
    image: (key) => source.image(key),
    listen: (onMessage, onOpen) => {
      heard = onMessage;
      source.listen(onMessage, onOpen);
      if (last !== null) {
        tell(onMessage, last);
      }
    },
    send: (event) => {
      if (
        event.kind === "prefs" &&
        typeof event.captionsOn === "boolean" &&
        typeof event.muted === "boolean"
      ) {
        parent.postMessage(
          prefsMessage({ captionsOn: event.captionsOn, muted: event.muted }),
          "*",
        );
        return;
      }
      source.send(event);
    },
    report: (message) => source.report(message),
    expect: (on) => source.expect?.(on),
  };
}

function systemTheme(): "light" | "dark" {
  return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
