/**
 * The in-chat view's connection to the gate around it (gate.ts): the
 * MCP App's messages over a MessagePort the gate hands the view once,
 * in answer to its first hello, rather than over the windows. A view
 * may navigate its own frame, which no policy stops, to a page that
 * keeps the sandbox and so looks like the view to the gate (the same
 * window, the same opaque origin); that page's hello gets no port, and
 * the view's port went with the view.
 */

import type { App } from "@modelcontextprotocol/ext-apps";

type Transport = NonNullable<Parameters<App["connect"]>[0]>;
type Message = Parameters<Transport["send"]>[0];

/** The view's hello, and the gate's answer, which carries the port. */
export const GATE_HELLO = "vizmode-gate-hello";
export const GATE_PORT = "vizmode-gate-port";

/** The meta tag the gate puts in the view's page, so it asks for a port. */
export const GATED_META = "vizmode-gated";

/** Whether this page runs inside the gate. */
export function gated(): boolean {
  return document.querySelector(`meta[name="${GATED_META}"]`) !== null;
}

/**
 * The port the gate answers this view's hello with. The hello is said
 * again until answered, should the gate's listener come late.
 */
export function gatePort(host: Window = parent): Promise<MessagePort> {
  return new Promise((resolve) => {
    let said = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hello = () => {
      host.postMessage({ kind: GATE_HELLO }, "*");
      said++;
      timer = setTimeout(hello, said < 50 ? 100 : 1000);
    };
    const onMessage = (e: MessageEvent) => {
      const port = e.ports[0];
      if (
        e.source !== host ||
        (e.data as { kind?: unknown } | null)?.kind !== GATE_PORT ||
        port === undefined
      ) {
        return;
      }
      removeEventListener("message", onMessage);
      clearTimeout(timer);
      resolve(port);
    };
    addEventListener("message", onMessage);
    hello();
  });
}

/** The App's JSON-RPC over a MessagePort. */
export class PortTransport implements Transport {
  readonly #port: MessagePort;
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: Message) => void;

  constructor(port: MessagePort) {
    this.#port = port;
  }

  start(): Promise<void> {
    this.#port.onmessage = (e: MessageEvent) => {
      const m = e.data as Message | null;
      if (m !== null && typeof m === "object") {
        this.onmessage?.(m);
      }
    };
    return Promise.resolve();
  }

  send(message: Message): Promise<void> {
    this.#port.postMessage(message);
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.#port.close();
    this.onclose?.();
    return Promise.resolve();
  }
}
