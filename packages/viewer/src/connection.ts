/**
 * The local server as a viewer's source: the record over HTTP, then live
 * messages over a WebSocket that reconnects on its own. Events go back
 * the same way.
 */

import type { ViewerEvent, ViewerMessage, ViewerVoice } from "@vizmode/core";
import type { Picture, SessionState, Source } from "./source.ts";

export class Connection implements Source {
  readonly session: string;
  readonly base: string;
  #socket: WebSocket | null = null;
  #retry = 500;
  #outbox: string[] = [];

  constructor(base: string, session: string) {
    this.base = base.replace(/\/$/, "");
    this.session = session;
  }

  async state(): Promise<SessionState> {
    const res = await fetch(
      `${this.base}/api/sessions/${encodeURIComponent(this.session)}`,
    );
    if (!res.ok) {
      throw new Error(`the session could not be loaded (${res.status})`);
    }
    return (await res.json()) as SessionState;
  }

  asset(key: string): string {
    return `${this.base}/api/sessions/${encodeURIComponent(this.session)}/assets/${key}`;
  }

  /**
   * The server's address of the picture, which the local browser
   * window, the server's own page, loads itself. Where this source is
   * held by the page around a sandboxed player (the site's owner's
   * page, relay.ts), the frame is handed the bytes instead (picture).
   */
  image(key: string): Promise<string> {
    return Promise.resolve(this.asset(key));
  }

  /** A picture's bytes, as narration's are fetched. */
  async picture(key: string): Promise<Picture> {
    const res = await fetch(this.asset(key));
    if (!res.ok) {
      throw new Error(`picture ${key}: ${res.status}`);
    }
    return {
      bytes: await res.arrayBuffer(),
      type: res.headers.get("content-type") ?? "",
    };
  }

  async audio(key: string): Promise<ArrayBuffer> {
    const res = await fetch(this.asset(key));
    if (!res.ok) {
      throw new Error(`audio ${key}: ${res.status}`);
    }
    return res.arrayBuffer();
  }

  font(file: string): string {
    return `${this.base}/fonts/${file}`;
  }

  /** To the page's console, and to the server's log beside its own lines. */
  report(message: string): void {
    console.warn(`vizmode: ${message}`);
    this.#post(JSON.stringify({ report: message }));
  }

  listen(
    onMessage: (m: ViewerMessage) => void,
    onOpen: () => void,
    onLost?: () => void,
  ): void {
    const url = new URL(
      `${this.base}/api/sessions/${encodeURIComponent(this.session)}/live`,
      location.href,
    );
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url);
    this.#socket = socket;
    socket.onopen = () => {
      this.#retry = 500;
      for (const m of this.#outbox.splice(0)) {
        socket.send(m);
      }
      onOpen();
    };
    socket.onmessage = (e) =>
      onMessage(JSON.parse(String(e.data)) as ViewerMessage);
    socket.onclose = () => {
      this.#socket = null;
      onLost?.();
      setTimeout(() => this.listen(onMessage, onOpen, onLost), this.#retry);
      this.#retry = Math.min(this.#retry * 2, 8000);
    };
  }

  /** The owner asks the server to narrate the story (Source.narrate). */
  async narrate(): Promise<ViewerVoice | null> {
    const res = await fetch(
      `${this.base}/api/sessions/${encodeURIComponent(this.session)}/narrate`,
      { method: "POST" },
    );
    if (!res.ok) {
      throw new Error(
        res.status === 429
          ? "Too many requests just now. Try again in a minute."
          : "The story couldn’t be narrated just now. Try again in a moment.",
      );
    }
    const answer = (await res.json()) as { voice?: ViewerVoice };
    return answer.voice ?? null;
  }

  send(event: Omit<ViewerEvent, "at">): void {
    this.#post(JSON.stringify({ ...event, at: new Date().toISOString() }));
  }

  /** Sends now, or once the socket is open. */
  #post(m: string): void {
    if (this.#socket?.readyState === WebSocket.OPEN) {
      this.#socket.send(m);
    } else {
      this.#outbox.push(m);
    }
  }
}
