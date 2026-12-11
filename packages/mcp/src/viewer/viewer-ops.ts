/**
 * A story's viewers, over WebSockets the Durable Object accepts for
 * hibernation: while no viewer says anything, the object can leave
 * memory with their sockets still open, and wakes when one does.
 */

import type {
  NumberedMessage,
  ViewerChannel,
  ViewerEvent,
  ViewerMessage,
} from "@vizmode/core/hosted";
import { HttpError } from "../util/http.ts";
import * as ViewerSql from "./viewer-sql.ts";

/**
 * Broadcasts to every socket the object holds, hibernated or not, each
 * message numbered (core's NumberedMessage): the count is kept in the
 * story's storage, so it goes on across the object's sleeps (#210).
 */
export class SocketChannel implements ViewerChannel {
  readonly #state: DurableObjectState;
  readonly #sent: (message: ViewerMessage) => void;

  /** `sent` hears every message, as a story tells its studio of changes. */
  constructor(
    state: DurableObjectState,
    sent: (message: ViewerMessage) => void = () => undefined,
  ) {
    this.#state = state;
    this.#sent = sent;
  }

  broadcast(message: ViewerMessage): void {
    const numbered: NumberedMessage = {
      ...message,
      seq: ViewerSql.nextSeq(this.#state.storage.sql),
    };
    const data = JSON.stringify(numbered);
    for (const ws of this.#state.getWebSockets()) {
      try {
        ws.send(data);
      } catch {
        // A socket closing as this is sent misses it; it reloads the
        // story when it reconnects.
      }
    }
    this.#sent(message);
  }

  viewers(): number {
    return this.#state.getWebSockets().length;
  }
}

/** Accepts a viewer's WebSocket, to be woken by its messages. */
export function accept(state: DurableObjectState, request: Request): Response {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    throw new HttpError(426, "a viewer's live connection is a WebSocket");
  }
  const pair = new WebSocketPair();
  state.acceptWebSocket(pair[1]);
  return new Response(null, { status: 101, webSocket: pair[0] });
}

/** What a viewer sent: an event, a diagnostic for the log, or nothing usable. */
export function parse(
  message: string | ArrayBuffer,
): ViewerEvent | { readonly report: string } | null {
  try {
    const text =
      typeof message === "string" ? message : new TextDecoder().decode(message);
    const value = JSON.parse(text) as unknown;
    if (typeof value !== "object" || value === null) {
      return null;
    }
    if ("report" in value) {
      return { report: String(value.report) };
    }
    const event = value as ViewerEvent;
    return typeof event.kind === "string" ? event : null;
  } catch {
    // A malformed event is dropped.
    return null;
  }
}
