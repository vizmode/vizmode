/**
 * The view as a page of VizMode's own site frames it, under the same
 * sandbox Claude uses, hosted by the page around it through relay.ts
 * (`#relay`): a finished story, a session followed live, or a story
 * made into a video. The site's player (player.ts) is only this; the
 * view in Claude (shell.ts) answers to it too, as it always has.
 *
 * Framed so, the view gets its fonts and MathJax as chunks the page
 * around the frame fetches for it (chunks/loader.ts).
 */

import type { ViewerMessage } from "@vizmode/core";
import { primeAudio } from "./audio.ts";
import { RelaySource } from "./relay.ts";
import type { Prefs } from "./prefs.ts";
import { prefsMessage, readPrefsMessage } from "./prefs.ts";
import type { ShareService } from "./share.ts";
import { shareLink, siteOf } from "./share.ts";
import type { Source } from "./source.ts";
import { pageFill, pageFullscreen } from "./fullscreen.ts";
import { startViewer } from "./viewer.ts";
import type { ViewerOptions } from "./viewer.ts";
import type { ScriptFonts } from "@vizmode/scene";
import { chunksFrom, credits } from "./chunks/get.ts";
import { relayChunks, shellParts } from "./chunks/loader.ts";
import { serveVideo } from "./video/frame.ts";
import type { VideoReply } from "./video/protocol.ts";
import { VIDEO_FRAGMENT } from "./video/protocol.ts";

/**
 * The view's fonts and MathJax, as chunks (chunks/loader.ts): from the
 * page around the frame here, and in Claude from the site or through
 * the host (chat-chunks.ts). MathJax loads once a story first typesets.
 */
export const parts = {
  fonts: () => shellParts.fonts(),
  loadMathModule: (specifier: string) => shellParts.loadMathModule(specifier),
  loadMathEngine: () => shellParts.loadMathEngine(),
  scriptFace: (fonts: ScriptFonts, face: string) =>
    shellParts.scriptFace(fonts, face),
  credits,
};

/**
 * Share for a session, where the site holds it (share.ts). In Claude,
 * the popover, through the `service` the in-chat view makes from the
 * service's own tools, signed in as the conversation's person; framed
 * by any other page, a button that opens the story's page on the site,
 * whose own share sheet does the rest. A page of the site's own with a
 * share sheet says so, and Share opens that sheet instead (pageShare).
 */
export function shareFor(
  site: string | null,
  session: string,
  service?: (site: string) => ShareService,
): Pick<ViewerOptions, "share"> {
  const page = site === null ? null : shareLink(site, session);
  if (site === null || page === null) {
    return {};
  }
  return {
    share: {
      site,
      page,
      ...(service === undefined ? {} : { service: service(site) }),
    },
  };
}

export function systemTheme(): "light" | "dark" {
  return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/**
 * What the page around the frame says in its address: in the fragment
 * (`#relay&story`), which leaves the address the browser caches the
 * same for every story, or in the query, as pages before it did.
 */
export function paramsOf(l: Location): URLSearchParams {
  const q = new URLSearchParams(l.search);
  for (const [k, v] of new URLSearchParams(l.hash.slice(1))) {
    q.append(k, v);
  }
  return q;
}

/** Starts the view the address asks of a page of the site (`#relay&…`). */
export function startRelayedView(q: URLSearchParams): void {
  chunksFrom(relayChunks);
  void useChromeFonts();
  if (q.has(VIDEO_FRAGMENT)) {
    startVideo();
  } else if (q.has("story")) {
    startStory(q);
  } else {
    startRelayed(q);
  }
}

const root = (): HTMLElement => document.getElementById("root")!;

/**
 * The player's own controls in the scene's sans, from the fonts this
 * page carries, as an exported page sets them: on the site there is no
 * host to say which font its views use.
 */
async function useChromeFonts(): Promise<void> {
  const faces = await shellParts.fonts().catch(() => null);
  if (faces === null) {
    // The scene says so; the controls keep the system's sans.
    return;
  }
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

/**
 * The story's video, which the page around the frame makes in this
 * browser when Share asks (relay.ts's VideoHost), where the page
 * offers it.
 */
function videoOf(relay: RelaySource): NonNullable<ViewerOptions["video"]> {
  return {
    able: (onChange) => relay.videoAble(onChange),
    start: () => relay.makeVideo(),
    stop: () => relay.stopVideo(),
  };
}

/**
 * The browser's own fullscreen, where the frame was granted it; where
 * the browser has none of an element, as on an iPhone, the page around
 * the frame filling its window with it, where the page offers that (a
 * page of the site; never an embed on another site's page).
 */
function fullscreenOf(relay: RelaySource): ViewerOptions["fullscreen"] {
  return (
    pageFullscreen() ??
    pageFill({
      able: (onChange) => relay.fillAble(onChange),
      fill: (on) => relay.fill(on),
    })
  );
}

/**
 * The share sheet of the page around the frame, where the page has one
 * (a story's page on the site): the player's Share opens it. The site's
 * other pages, and an embed elsewhere, have none.
 */
function pageShareOf(
  relay: RelaySource,
): NonNullable<ViewerOptions["pageShare"]> {
  return {
    able: () => relay.shareAble(),
    open: (at) => relay.share(at),
  };
}

/**
 * The owner's captions popover and Account page, by the page around the
 * frame: on a phone it opens the popover as its own sheet, as it does
 * Share's, and "Get more minutes" goes to Account.
 */
function pageCaptionsOf(
  relay: RelaySource,
): NonNullable<ViewerOptions["pageCaptions"]> {
  return {
    open: (at, view, onCaptions) => relay.captions(at, view, onCaptions),
    account: () => relay.account(),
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
  relay
    .state()
    .then(async (state) =>
      serveVideo(state, {
        fonts: await shellParts.fonts(),
        loadMathModule: parts.loadMathModule,
        loadMathEngine: parts.loadMathEngine,
        scriptFace: parts.scriptFace,
        source: relay,
      }),
    )
    .catch((error: unknown) =>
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
 * its start under the story's poster until played, or at its turn's
 * start under the turn's end, and says once when it has drawn, so the page can show it in place of its poster. It
 * plays in the person's light or dark, and their captions and sound
 * are kept by the page around it.
 */
function startStory(q: URLSearchParams): void {
  const relay = new RelaySource();
  const source = withPageKeptPrefs(relay);
  const turn = q.get("turn");
  document.body.dataset.state = "relayed";
  // A press while the story itself is still coming, before there is a
  // view to take it: held, its sound started now, within the press, and
  // played once the view opens.
  let early = false;
  function stopHolding(): void {
    removeEventListener("click", hold, true);
    removeEventListener("keydown", key, true);
  }
  function hold(): void {
    stopHolding();
    early = true;
    primeAudio();
    relay.held();
  }
  // Space or Enter, as the play button takes them, from the keyboard.
  function key(e: KeyboardEvent): void {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      hold();
    }
  }
  addEventListener("click", hold, true);
  addEventListener("keydown", key, true);
  relay.state().then(
    (state) => {
      stopHolding();
      const pinned =
        turn !== null && state.beats.some((b) => b.id === turn) ? turn : null;
      startViewer({
        mount: root(),
        source,
        pinned,
        // As a video does, under its poster: a turn's is its end, as
        // the page's own picture of it is (packages/site's conversation.ts).
        whole:
          pinned !== null || state.poster === undefined
            ? {}
            : { poster: state.poster },
        ...parts,
        // The view may open nothing itself; the page around it decides.
        openLink: (url) => relay.open(url),
        onStory: (story) => relay.story(story),
        video: videoOf(relay),
        // Share opens the page's own sheet, where the page has one.
        pageShare: pageShareOf(relay),
        // The story after it in its series, offered at its end; and,
        // come to by Play next, it plays at once (`&play`).
        upNext: {
          get: () => relay.upNext(),
          go: (index) => relay.next(index),
        },
        ...(q.has("play") && pinned === null ? { play: true } : {}),
        // A press before this view could take one: here, before the
        // story came, or on the page's poster, before this page loaded.
        pressed: () => (early ? Promise.resolve(true) : relay.pressed()),
        // And one on this view itself while it opened, held here.
        onHeld: () => relay.held(),
        // Only once drawn: a frame out of sight may not draw for a while.
        onReady: () =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => relay.painted()),
          ),
        // The page counts a view of the story as it starts playing.
        onPlay: () => relay.playing(),
        fullscreen: fullscreenOf(relay),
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
      root().textContent =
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
    mount: root(),
    source: relay,
    pinned: beat !== null && /^b\d+$/.test(beat) ? beat : null,
    // Come to choose narration: the captions popover opens by itself.
    ...(q.has("narrate") ? { narrate: true } : {}),
    ...parts,
    // The view may open nothing itself; the page around it decides.
    openLink: (url) => relay.open(url),
    // The site makes the video in this browser; its server makes none.
    video: videoOf(relay),
    fullscreen: fullscreenOf(relay),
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
    // A turn this player can't draw, with another viewer on the server:
    // the page loads it, once per build (it says so with `reloaded`),
    // and after that the bar says so. A page whose player is only a part
    // of it (`stays`, as the home page's) is never reloaded: the bar says
    // so at once.
    onStale: (build) => {
      if (q.has("stays") || q.get("reloaded") === build) {
        return false;
      }
      relay.stale(build);
      return true;
    },
    staleNotice:
      "This player is from an older VizMode and can't show part of this story. Reload the page to see all of it.",
    // The page made the file; its links open through the page around it.
    ...(/^https?:\/\//.test(server) && /^[\w-]+$/.test(session)
      ? {
          downloads: {
            html: `${server}/api/sessions/${session}/export.html`,
            video: `${server}/api/sessions/${session}/export.mp4`,
          },
        }
      : {}),
    // On the story's own page, Share opens the page's share sheet; framed
    // by a page without one, it opens the story's page on the site,
    // which the page around this frame allows.
    pageShare: pageShareOf(relay),
    // The owner's captions popover: the page opens it as its sheet on a
    // phone, and goes to Account.
    pageCaptions: pageCaptionsOf(relay),
    ...shareFor(siteOf(server), session),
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
    picture: (key) => source.picture(key),
    listen: (onMessage, onOpen, onLost) => {
      heard = onMessage;
      source.listen(onMessage, onOpen, onLost);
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
