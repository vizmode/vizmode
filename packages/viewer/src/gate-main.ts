/**
 * The page a host loads for the in-chat view (app.html): the gate
 * (gate.ts), which runs the view in a sandboxed frame of its own and
 * carries between it and the host only what the view needs. The view's
 * page rides in this one as text (scripts/gate-shell.ts), so the host
 * still loads one file and the network is never needed.
 */

import { gate } from "./gate.ts";
import { GATED_META, GATE_HELLO, GATE_PORT } from "./port-transport.ts";

const carried = document.getElementById("vizmode-view");
const html = JSON.parse(carried?.textContent ?? '""') as string;
carried?.remove();

// What the service says in this page, before anything a story wrote:
// the site that holds its stories, and where its sign-in links lead.
const metas = [...document.querySelectorAll('meta[name^="vizmode-"]')];
const siteMeta = document
  .querySelector('meta[name="vizmode-site"]')
  ?.getAttribute("content");
let site: string | null = null;
try {
  site =
    siteMeta !== null && siteMeta !== undefined && siteMeta !== ""
      ? new URL(siteMeta).origin
      : null;
} catch {
  site = null;
}

const frame = document.createElement("iframe");
// Scripts, and nothing else: no origin of its own, so nothing it posts
// reaches the host, and no popups, forms or navigation of this page.
frame.setAttribute("sandbox", "allow-scripts");
frame.setAttribute("allow", "autoplay; fullscreen; clipboard-write");
frame.title = "VizMode";
frame.srcdoc = html.replace(
  "<head>",
  `<head><meta name="${GATED_META}" content="1">${metas.map((m) => m.outerHTML).join("")}`,
);

/**
 * A frame whose page's color scheme differs from its own gets an opaque
 * backdrop, so the frame says the scheme the view will: the host's
 * theme, or the system's until the host says one.
 */
function scheme(theme: unknown): void {
  if (theme === "light" || theme === "dark") {
    frame.style.colorScheme = theme;
    document.documentElement.style.colorScheme = theme;
  }
}
scheme(matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");

/**
 * The port the view's first hello was given (port-transport.ts): the
 * only way the gate hears the view. A page the view's frame navigates
 * to looks like the view (the same window, the same opaque origin), but
 * its hello gets nothing.
 */
let port: MessagePort | null = null;

const g = gate({
  toHost: (m) => parent.postMessage(m, "*"),
  toView: (m) => port?.postMessage(m),
  site,
});

addEventListener("message", (e: MessageEvent) => {
  if (e.source === frame.contentWindow && e.origin === "null") {
    if (
      port === null &&
      (e.data as { kind?: unknown } | null)?.kind === GATE_HELLO
    ) {
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = (m: MessageEvent) => g.fromView(m.data);
      frame.contentWindow?.postMessage({ kind: GATE_PORT }, "*", [
        channel.port2,
      ]);
    }
  } else if (e.source === parent && parent !== window) {
    const m = e.data as {
      method?: unknown;
      params?: { theme?: unknown };
      result?: { hostContext?: { theme?: unknown } };
    } | null;
    scheme(
      m?.method === "ui/notifications/host-context-changed"
        ? m.params?.theme
        : m?.result?.hostContext?.theme,
    );
    g.fromHost(e.data);
  }
});

document.body.append(frame);
