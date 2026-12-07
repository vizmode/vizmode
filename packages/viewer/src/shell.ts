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
 * Framed by a page of VizMode's own site instead (`#relay`), it plays
 * as the site's player does (relayed.ts). The site serves its own
 * build of that alone, player.ts, which carries none of this file's
 * MCP App: the connection to a host, and the libraries it brings, are
 * of no use on the site and would only slow its player's start.
 */

import "./frame.css";
import { App, PostMessageTransport } from "@modelcontextprotocol/ext-apps";
import type { ViewerEvent } from "@vizmode/core";
import { chatChunks } from "./chat-chunks.ts";
import { chunksFrom, shellParts } from "./chunks/loader.ts";
import { McpSharing, McpSource } from "./mcp-source.ts";
import { hostInsets } from "./insets.ts";
import { SIGNIN_META, SITE_META, siteOf } from "./share.ts";
import type { Source } from "./source.ts";
import { startViewer } from "./viewer.ts";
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
  const session = r.session;
  const source = withModelContext(new McpSource(app, session));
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
    // The session is the one the server's own result named, never one a
    // story wrote; on the hosted service it is the story's id. Share
    // works through the service's own tools.
    ...shareFor(
      SITE,
      session,
      (site) => new McpSharing(app, session, site, SIGNIN ?? site),
    ),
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
  startRelayedView(query);
} else {
  await app.connect(new PostMessageTransport(window.parent, window.parent));
  fitHost();
  // The fonts every story draws in, asked for now, while the host has
  // yet to send the call's result; MathJax waits for a formula.
  chunksFrom(chatChunks(app, SITE, noteChunk));
  void shellParts.fonts().catch(() => undefined);
}
