/**
 * The MCP server as a viewer's source, for the in-chat view. Everything
 * travels through the host as calls to the server's hidden view tools:
 * hosts like Claude Desktop let a view reach its server no other way.
 * There is no socket, so the view polls for what arrives after commit,
 * which is only the narration of the turn it shows.
 */

import type { App } from "@modelcontextprotocol/ext-apps/app-with-deps";
import type { ViewerEvent, ViewerMessage } from "@vizmode/core";
import type { SessionState, Source } from "./source.ts";

/** How often, and for how long, to look for narration still being made. */
const POLL_EVERY = 500;
const POLL_FOR = 20_000;

export class McpSource implements Source {
  readonly #app: App;
  readonly #session: string;
  readonly #beat: string;

  /** The session and turn come from the scene_beat result this view shows. */
  constructor(app: App, session: string, beat: string) {
    this.#app = app;
    this.#session = session;
    this.#beat = beat;
  }

  async state(): Promise<SessionState> {
    const r = await this.#app.callServerTool({
      name: "scene_view_state",
      arguments: { session: this.#session },
    });
    if (r.isError === true || r.structuredContent === undefined) {
      throw new Error(`the session could not be loaded: ${textOf(r)}`);
    }
    return r.structuredContent as unknown as SessionState;
  }

  async audio(key: string): Promise<ArrayBuffer> {
    const parts: Uint8Array[] = [];
    let offset = 0;
    let size = Infinity;
    while (offset < size) {
      const r = await this.#app.callServerTool({
        name: "scene_view_asset",
        arguments: { session: this.#session, key, offset },
      });
      const piece = r.structuredContent as
        | { size?: number; data?: string }
        | undefined;
      if (
        r.isError === true ||
        piece?.data === undefined ||
        piece.size === undefined
      ) {
        throw new Error(`audio ${key}: ${textOf(r)}`);
      }
      size = piece.size;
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
    return out.buffer;
  }

  /** Polls the state until the turn's narration has all arrived, as line messages. */
  listen(onMessage: (m: ViewerMessage) => void, onOpen: () => void): void {
    onOpen();
    const announced = new Set<string>();
    const deadline = Date.now() + POLL_FOR;
    const poll = async (): Promise<void> => {
      let state: SessionState;
      try {
        state = await this.state();
      } catch {
        return;
      }
      const entry = state.beats.find((b) => b.id === this.#beat);
      for (const line of entry?.lines ?? []) {
        if (
          line.audio !== undefined &&
          line.alignment !== undefined &&
          !announced.has(line.id)
        ) {
          announced.add(line.id);
          onMessage({
            type: "line",
            beat: this.#beat,
            line: line.id,
            audio: line.audio,
            alignment: line.alignment,
          });
        }
      }
      const done = entry?.lines.every((l) => announced.has(l.id)) === true;
      if (!done && Date.now() < deadline) {
        setTimeout(() => void poll(), POLL_EVERY);
      }
    };
    void poll();
  }

  send(event: Omit<ViewerEvent, "at">): void {
    void this.#app
      .callServerTool({
        name: "scene_view_event",
        arguments: { session: this.#session, ...event },
      })
      .catch(() => undefined);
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
