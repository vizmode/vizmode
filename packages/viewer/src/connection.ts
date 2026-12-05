/**
 * The viewer's link to its session: the record over HTTP, then live
 * messages over a WebSocket that reconnects on its own. Events go back
 * the same way.
 */

import type {
  BeatEntry,
  LibraryVersion,
  ViewerEvent,
  ViewerMessage,
} from "@vizmode/core";

/** What the server returns for a session. */
export interface SessionState {
  readonly id: string;
  readonly beats: readonly BeatEntry[];
  readonly libraries: readonly LibraryVersion[];
  readonly played: readonly string[];
  /** Whether the session speaks; without it there is no narration to wait for. */
  readonly speech: boolean;
}

export class Connection {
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

  font(file: string): string {
    return `${this.base}/fonts/${file}`;
  }

  /** Listens for live messages. `onOpen` runs on every (re)connection. */
  listen(onMessage: (m: ViewerMessage) => void, onOpen: () => void): void {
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
      setTimeout(() => this.listen(onMessage, onOpen), this.#retry);
      this.#retry = Math.min(this.#retry * 2, 8000);
    };
  }

  /** Also told of every event, such as an embedding shell. */
  onSend: ((event: Omit<ViewerEvent, "at">) => void) | null = null;

  send(event: Omit<ViewerEvent, "at">): void {
    this.onSend?.(event);
    const m = JSON.stringify({ ...event, at: new Date().toISOString() });
    if (this.#socket?.readyState === WebSocket.OPEN) {
      this.#socket.send(m);
    } else {
      this.#outbox.push(m);
    }
  }
}
