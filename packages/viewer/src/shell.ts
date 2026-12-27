/**
 * The MCP App: the view Claude Desktop and claude.ai render for each
 * `scene_show`, which plays the turns Claude commits in that reply.
 *
 * Hosts run it in a sandbox that may not reach any server and may not
 * generate code. So it carries the viewer inside itself, gets the
 * session through the MCP connection (hidden view tools the host
 * forwards to the server), and runs session components in an
 * interpreter when it may not evaluate them. Its fonts and MathJax are
 * chunks apart from it, which it gets from the site where the host lets
 * it, and through the host otherwise (chat-chunks.ts): the page a host
 * relays to the device stays small, and MathJax comes only to a story
 * that typesets.
 *
 * Conversations from before `scene_show` rendered a view for each
 * `scene_beat`; a host that shows those again gets a beat's result,
 * and the view is pinned to that turn, as it was then. A rejected beat
 * of that time renders nothing.
 *
 * A host never loads this page itself: it loads the gate (gate.ts),
 * which runs this page in a sandboxed frame of its own, since the
 * components a story carries run here, and carries between it and the
 * host only what a view needs. The gate tells the model what the person
 * does in the view, from the events it carries.
 *
 * Framed by a page of VizMode's own site instead (`#relay`), it plays
 * as the site's player does (relayed.ts). The site serves its own
 * build of that alone, player.ts, which carries none of this file's
 * MCP App: the connection to a host, and the libraries it brings, are
 * of no use on the site and would only slow its player's start.
 */

import "./frame.css";
import { App, PostMessageTransport } from "@modelcontextprotocol/ext-apps";
import type { McpUiDisplayMode } from "@modelcontextprotocol/ext-apps";
import { chatChunks } from "./chat-chunks.ts";
import { chunksFrom } from "./chunks/get.ts";
import { shellParts } from "./chunks/loader.ts";
import { McpSharing, McpSource } from "./mcp-source.ts";
import { PortTransport, gatePort, gated } from "./port-transport.ts";
import { hostInsets } from "./insets.ts";
import { SIGNIN_META, SITE_META, SANDBOX_META, siteOf } from "./share.ts";
import type { Source } from "./source.ts";
import { startViewer } from "./viewer.ts";
import type { FullscreenHost } from "./fullscreen.ts";
import { hostOffersFullscreen, inChatFullscreen } from "./fullscreen.ts";
import {
  paramsOf,
  parts,
  shareFor,
  startRelayedView,
  systemTheme,
} from "./relayed.ts";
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
 * Where a work account's sign-in links may lead, named beside the site
 * by the hosted service: the site's own origin in production, and the
 * site's when the page names none.
 */
const SIGNIN =
  siteOf(
    document
      .querySelector(`meta[name="${SIGNIN_META}"]`)
      ?.getAttribute("content"),
  ) ?? undefined;

/**
 * Whether the hosted service's sandbox endpoint sent this view, which
 * says so in the page: it never voices, so the captions popover offers
 * the story's page on the site, where the owner can narrate it, and
 * never narration itself.
 */
const SANDBOX =
  SITE !== null &&
  document
    .querySelector(`meta[name="${SANDBOX_META}"]`)
    ?.getAttribute("content") === "1";

const root = document.getElementById("root")!;
const app = new App(
  { name: "VizMode", version: "0.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true },
);

// The host has one context-change handler; fullscreen, theme and the
// room the host's chrome takes share it.
const contextChanged: (() => void)[] = [];
const changed = () => {
  for (const f of contextChanged) {
    f();
  }
};
/**
 * The display mode the host last answered a request for, until its
 * context next says one: the view follows the answer even from a host
 * that does not also say the change.
 */
let answered: McpUiDisplayMode | undefined;
app.onhostcontextchanged = (context) => {
  if (context.displayMode !== undefined) {
    answered = undefined;
  }
  changed();
};
let started = false;

/** How the host shows the view now. */
function displayMode(): McpUiDisplayMode | undefined {
  return answered ?? app.getHostContext()?.displayMode;
}

/**
 * Whether the host answered a request for fullscreen with another mode
 * (or refused it): from a host that lists no display modes, its word
 * that it has none (fullscreen.ts's hostOffersFullscreen).
 */
let fullscreenRefused = false;

/**
 * The host's fullscreen, as its display modes, which the view prefers
 * to the browser's own (fullscreen.ts's inChatFullscreen): offered where
 * the host lists it (`availableDisplayModes`), or lists no modes and
 * hasn't yet refused it, and shown as the host answers, never as asked.
 */
const hostFullscreen: FullscreenHost = {
  active: () => displayMode() === "fullscreen",
  available: () =>
    hostOffersFullscreen({
      mode: displayMode(),
      modes: app.getHostContext()?.availableDisplayModes,
      refused: fullscreenRefused,
    }),
  toggle: () => {
    const mode = displayMode() === "fullscreen" ? "inline" : "fullscreen";
    app.requestDisplayMode({ mode }).then(
      (result) => {
        answered = result.mode;
        if (mode === "fullscreen" && result.mode !== "fullscreen") {
          fullscreenRefused = true;
        }
        changed();
      },
      () => {
        if (mode === "fullscreen") {
          fullscreenRefused = true;
          changed();
        }
      },
    );
  },
  onChange: (callback) => contextChanged.push(callback),
};

/**
 * How the view's chunks came, and how long each took, for the server's
 * log: held until the view has a session to report under.
 */
const chunkNotes: string[] = [];
let tellChunks: ((line: string) => void) | null = null;
function noteChunk(line: string): void {
  if (tellChunks === null) {
    chunkNotes.push(line);
  } else {
    tellChunks(line);
  }
}

/**
 * Keeps the view clear of what the host draws over it in fullscreen
 * (insets.ts), as padding around the player, and nothing inline.
 */
function fitHost(): void {
  const mode = displayMode();
  const insets = hostInsets(
    {
      ...app.getHostContext(),
      ...(mode === undefined ? {} : { displayMode: mode }),
    },
    app.getHostVersion()?.name,
  );
  // Fullscreen, the player fills the room the host gives it, less what
  // covers it, rather than sizing itself from its width (style.css).
  document.documentElement.dataset.display =
    mode === "fullscreen" ? "fullscreen" : "inline";
  const style = document.documentElement.style;
  for (const [side, px] of Object.entries(insets)) {
    style.setProperty(`--host-inset-${side}`, `${px}px`);
  }
}
contextChanged.push(fitHost);

/**
 * Tells the server log, once when the view starts and once when it
 * first goes fullscreen, which host this is, what room it said its own
 * chrome takes and which display modes it offers, so the Claude
 * fallback in insets.ts, and the Fullscreen button shown only where a
 * host offers fullscreen, can be checked against what claude.ai really
 * sends.
 */
function reportHost(source: Source): void {
  const describe = (when: string) => {
    const host = app.getHostVersion();
    const context = app.getHostContext();
    const insets = hostInsets(context, host?.name);
    source.report(
      `host ${when}: ${host?.name ?? "unnamed"} ${host?.version ?? ""}; platform ${context?.platform ?? "unsaid"}; display ${context?.displayMode ?? "unsaid"}; safeAreaInsets ${JSON.stringify(context?.safeAreaInsets ?? null)}; kept clear ${JSON.stringify(insets)}; modes ${JSON.stringify(context?.availableDisplayModes ?? null)}`,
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
  const session = r.session;
  const source = new McpSource(app, session);
  reportHost(source);
  tellChunks = (line) => source.report(line);
  for (const line of chunkNotes.splice(0)) {
    tellChunks(line);
  }
  startViewer({
    mount: root,
    source,
    pinned: reply === null ? beat : null,
    ...(reply === null ? {} : { reply }),
    inline: true,
    ...parts,
    openLink: (url) => void app.openLink({ url }),
    ...(SANDBOX ? { sandbox: true } : {}),
    // The session is the one the server's own result named, never one a
    // story wrote; on the hosted service it is the story's id. Share
    // works through the service's own tools.
    ...shareFor(
      SITE,
      session,
      (site) => new McpSharing(app, session, site, SIGNIN ?? site),
    ),
    // The host's, where it offers one; else the browser's own, if granted.
    fullscreen: inChatFullscreen(hostFullscreen),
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

const query = paramsOf(location);
if (query.has("relay")) {
  startRelayedView(query);
} else {
  // Inside the gate, over the port it gives this page alone; a host
  // that loads this page itself, over the windows.
  await app.connect(
    gated()
      ? new PortTransport(await gatePort())
      : new PostMessageTransport(window.parent, window.parent),
  );
  fitHost();
  // The fonts every story draws in, asked for now, while the host has
  // yet to send the call's result; MathJax waits for a formula.
  chunksFrom(chatChunks(app, SITE, noteChunk));
  void shellParts.fonts().catch(() => undefined);
}
