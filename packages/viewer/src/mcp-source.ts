/**
 * The MCP server as a viewer's source, for the in-chat view. Everything
 * travels through the host as calls to the server's hidden view tools:
 * hosts like Claude Desktop let a view reach its server no other way.
 * There is no socket, so the view looks for what changes after commit:
 * narration arriving, and turns Claude replaces or removes.
 */

import type { App } from "@modelcontextprotocol/ext-apps";
import type { ViewerEvent, ViewerMessage, ViewerVoice } from "@vizmode/core";
import type { ShareService, Sharing, SiteFor } from "./share.ts";
import {
  Refused,
  SHARE_TOOLS,
  embedOf,
  sharingOf,
  siteLinkOf,
} from "./share.ts";
import { pictureDataUrl } from "./pictures.ts";
import type { Picture, SessionState, Source } from "./source.ts";

/**
 * How often to look while narration may still be on its way, and for
 * how long after the view opens or anything changes.
 */
const POLL_EVERY = 500;
const POLL_FOR = 20_000;
/** How often a view on screen looks for edits once all is quiet. */
const WATCH_EVERY = 4000;
/**
 * How often a view on screen looks while it expects its reply's next
 * beat, and for how long after it last said so. Claude can take a
 * minute or more to write a beat, so the brisk look at the start is too
 * short, and the quiet one would start each beat seconds late.
 */
const EXPECT_EVERY = 1000;
const EXPECT_FOR = 5 * 60_000;
/**
 * The longest a look waits after looks that failed, doubling from
 * POLL_EVERY. A refused look is most often the service saying the
 * person has asked too much this minute; asking again every half
 * second only spends what is left of their minute on more refusals,
 * and their other views' calls, Share's among them, are refused too.
 */
const BACKOFF_MOST = 30_000;
/**
 * How long the view waits before asking for its state again after each
 * failure, in ms: about half a minute in all, past a refused minute's
 * worst, before it says it could not load.
 */
const STATE_RETRIES = [1000, 2000, 4000, 8000, 15_000];
/** How long an event's call may go unanswered before the next is sent. */
const SEND_WAIT = 10_000;

export class McpSource implements Source {
  readonly #app: App;
  readonly #session: string;
  #expectUntil = 0;
  /** The last event sent, which the next waits for (send). */
  #sending: Promise<unknown> = Promise.resolve();

  /** The session comes from the tool result this view shows. */
  constructor(app: App, session: string) {
    this.#app = app;
    this.#session = session;
  }

  /**
   * The session's state, asked again after a failure, waiting longer
   * each time (STATE_RETRIES): a call refused because the person asked
   * too much this minute, or one the host dropped, is often answered a
   * few seconds later. Past the last, the view says it could not load.
   */
  async state(): Promise<SessionState> {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await this.#app.callServerTool({
          name: "scene_view_state",
          arguments: { session: this.#session },
        });
        if (r.isError === true || r.structuredContent === undefined) {
          throw new Error(`the session could not be loaded: ${textOf(r)}`);
        }
        return r.structuredContent as unknown as SessionState;
      } catch (err) {
        const wait = STATE_RETRIES[attempt];
        if (wait === undefined) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  async audio(key: string): Promise<ArrayBuffer> {
    return (await this.#asset(key, "audio")).bytes.buffer as ArrayBuffer;
  }

  /**
   * A picture as a data: URL made from its bytes: a view in the
   * conversation reaches no server, and a host's policy may let it load
   * images only as data (Claude's allows no blob:).
   */
  async image(key: string): Promise<string> {
    return pictureDataUrl(await this.picture(key));
  }

  async picture(key: string): Promise<Picture> {
    const { bytes, type } = await this.#asset(key, "picture");
    return {
      bytes: bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer,
      type,
    };
  }

  /** An asset's bytes and type, in the pieces the server hands out. */
  async #asset(
    key: string,
    what: string,
  ): Promise<{ bytes: Uint8Array; type: string }> {
    const parts: Uint8Array[] = [];
    let offset = 0;
    let size = Infinity;
    let type = "application/octet-stream";
    while (offset < size) {
      const r = await this.#app.callServerTool({
        name: "scene_view_asset",
        arguments: { session: this.#session, key, offset },
      });
      const piece = r.structuredContent as
        | { size?: number; data?: string; type?: string }
        | undefined;
      if (
        r.isError === true ||
        piece?.data === undefined ||
        piece.size === undefined
      ) {
        throw new Error(`${what} ${key}: ${textOf(r)}`);
      }
      size = piece.size;
      type = piece.type ?? type;
      const bytes = Uint8Array.from(atob(piece.data), (c) => c.charCodeAt(0));
      if (bytes.length === 0) {
        break;
      }
      parts.push(bytes);
      offset += bytes.length;
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return { bytes: out, type };
  }

  /**
   * Looks for changes and has the viewer catch up when there are any,
   * as it does after a reconnection: often while narration may still be
   * on its way, which is for a while after the view opens and after any
   * change, then every few seconds while the view is on screen, so that
   * a turn Claude replaces or removes changes in the views already in
   * the conversation too. A view scrolled away does not look until it
   * is back. Each look sends the stamp of the state last seen and gets
   * a few bytes back when it is still current.
   *
   * The first look always has the viewer catch up, since the viewer
   * read its state at some moment before it, and something may have
   * changed in between. A look that fails loses the connection, which
   * the viewer is told, and the next that answers has it catch up.
   */
  listen(
    _onMessage: (m: ViewerMessage) => void,
    onOpen: () => void,
    onLost?: () => void,
  ): void {
    onOpen();
    let seen: string | undefined;
    let lost = false;
    let busyUntil = Date.now() + POLL_FOR;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let onScreen = true;
    /** How long the next look waits at least, after looks that failed. */
    let backoff = 0;
    const look = async (): Promise<void> => {
      timer = null;
      try {
        const r = await this.#app.callServerTool({
          name: "scene_view_state",
          arguments: {
            session: this.#session,
            ...(seen === undefined ? {} : { known: seen }),
          },
        });
        const stamp = (r.structuredContent as { stamp?: unknown } | undefined)
          ?.stamp;
        if (r.isError === true) {
          throw new Error(textOf(r));
        }
        if (typeof stamp === "string" && (stamp !== seen || lost)) {
          if (seen !== undefined) {
            busyUntil = Date.now() + POLL_FOR;
          }
          seen = stamp;
          lost = false;
          onOpen();
        }
        backoff = 0;
      } catch {
        // The host may be busy, or the service may have refused: the
        // next look tries again, later each time it fails.
        if (!lost) {
          lost = true;
          onLost?.();
        }
        backoff = Math.min(
          backoff === 0 ? 2 * POLL_EVERY : 2 * backoff,
          BACKOFF_MOST,
        );
      }
      next();
    };
    const next = (): void => {
      if (timer !== null) {
        return;
      }
      const visible = onScreen && document.visibilityState === "visible";
      const after = (every: number) => {
        timer = setTimeout(() => void look(), Math.max(every, backoff));
      };
      if (Date.now() < busyUntil) {
        after(POLL_EVERY);
      } else if (visible && Date.now() < this.#expectUntil) {
        after(EXPECT_EVERY);
      } else if (visible) {
        after(WATCH_EVERY);
      }
    };
    const back = (): void => {
      if (
        onScreen &&
        document.visibilityState === "visible" &&
        timer === null
      ) {
        // At once, unless looks have been failing: then after the wait.
        if (backoff === 0) {
          void look();
        } else {
          next();
        }
      }
    };
    // In a frame, the observer's root is the host page's viewport, so it
    // tells whether the view is scrolled into sight in the conversation.
    if (typeof IntersectionObserver !== "undefined") {
      new IntersectionObserver((entries) => {
        onScreen = entries.some((e) => e.isIntersecting);
        back();
      }).observe(document.documentElement);
    }
    document.addEventListener("visibilitychange", back);
    next();
  }

  expect(on: boolean): void {
    this.#expectUntil = on ? Date.now() + EXPECT_FOR : 0;
  }

  /**
   * Sends the view's events one after another, each once the last is
   * answered. The server stamps an event as it arrives, and Claude reads
   * them in that order; sent at once, two events a moment apart (a
   * turn's end and the next one's play) travel as two requests, which a
   * hosted server can take in either order. One that gets no answer in
   * SEND_WAIT holds the rest no longer.
   */
  send(event: Omit<ViewerEvent, "at">): void {
    this.#sending = this.#sending.then(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      return Promise.race([
        this.#app
          .callServerTool({
            name: "scene_view_event",
            arguments: { session: this.#session, ...event },
          })
          .catch(() => undefined),
        new Promise((r) => {
          timer = setTimeout(r, SEND_WAIT);
        }),
      ]).finally(() => clearTimeout(timer));
    });
  }

  /** The owner asks the server to narrate the story (Source.narrate). */
  async narrate(): Promise<ViewerVoice | null> {
    const r = await this.#app.callServerTool({
      name: "scene_view_narrate",
      arguments: { session: this.#session },
    });
    if (r.isError === true) {
      throw new Error(
        "The story couldn’t be narrated just now. Try again in a moment.",
      );
    }
    const voice = (r.structuredContent as { voice?: ViewerVoice } | undefined)
      ?.voice;
    // The next look for changes, soon, follows it as it is made.
    this.expect(true);
    return voice ?? null;
  }

  report(message: string): void {
    void this.#app
      .callServerTool({
        name: "scene_view_report",
        arguments: { session: this.#session, message },
      })
      .catch(() => undefined);
  }
}

function textOf(r: { content?: unknown }): string {
  const c = (r.content ?? []) as { type?: string; text?: string }[];
  return c.map((x) => x.text ?? "").join(" ") || "no answer";
}

/**
 * Sharing the story through the hosted service's app-only tools
 * (share.ts), which the host forwards signed in as the conversation's
 * person. Whatever the service says is checked against the site the
 * view's own page names before the view shows it.
 */
export class McpSharing implements ShareService {
  readonly #app: App;
  readonly #session: string;
  readonly #site: string;
  readonly #signin: string;

  /** `signin` is where sign-in links may lead: the site's origin unless the page names another. */
  constructor(app: App, session: string, site: string, signin = site) {
    this.#app = app;
    this.#session = session;
    this.#site = site;
    this.#signin = signin;
  }

  siteLink(for_: SiteFor = "share"): Promise<string> {
    return this.#call(
      SHARE_TOOLS.siteLink,
      for_ === "narrate" ? { then: "narrate" } : {},
      (r) => siteLinkOf(r, this.#site, this.#signin, this.#session, for_),
    );
  }

  sharing(): Promise<Sharing> {
    return this.#call(SHARE_TOOLS.sharing, {}, (r) => sharingOf(r, this.#site));
  }

  setShared(shared: boolean): Promise<Sharing> {
    return this.#call(SHARE_TOOLS.setSharing, { shared }, (r) =>
      sharingOf(r, this.#site),
    );
  }

  embed(): Promise<string> {
    return this.#call(SHARE_TOOLS.embed, {}, (r) => embedOf(r, this.#site));
  }

  /**
   * A tool's answer read by `read`: a refusal rejects with the service's
   * words, and an answer `read` cannot vouch for as if none came.
   */
  async #call<T>(
    name: string,
    args: Record<string, unknown>,
    read: (structured: unknown) => T | null,
  ): Promise<T> {
    const r = await this.#app.callServerTool({
      name,
      arguments: { session: this.#session, ...args },
    });
    if (r.isError === true) {
      throw new Refused(textOf(r));
    }
    const value = read(r.structuredContent);
    if (value === null) {
      throw new Error(`${name}: an answer the view does not take`);
    }
    return value;
  }
}
