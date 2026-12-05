/**
 * The MCP App shell: what Claude Desktop and claude.ai render for each
 * `scene_beat`. It frames the session's viewer, pinned to the turn that
 * call committed, so the viewer runs on its own origin with its own
 * rules: loading components, holding a socket, playing audio. The shell
 * only bridges what the host offers: the tool's result, fullscreen, and
 * the model's context.
 *
 * A rejected beat renders nothing, so failed attempts leave no trace in
 * the conversation.
 */

import {
  App,
  PostMessageTransport,
} from "@modelcontextprotocol/ext-apps/app-with-deps";

interface BeatResult {
  readonly ok?: boolean;
  readonly beat?: string;
  readonly viewer?: string;
}

interface ViewerEventMessage {
  readonly vizmode: "event";
  readonly event: {
    readonly kind: string;
    readonly beat: string;
    readonly param?: string;
    readonly value?: number | boolean;
    readonly node?: string;
  };
}

/** How long to wait for the framed viewer before offering a link instead. */
const READY_TIMEOUT = 8000;

const root = document.getElementById("root")!;
const app = new App(
  { name: "VizMode", version: "0.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true },
);

let viewerUrl: string | null = null;
const seen: string[] = [];

app.ontoolresult = (result) => {
  const r = (result.structuredContent ?? {}) as BeatResult;
  if (r.ok !== true || typeof r.viewer !== "string") {
    // A rejected attempt: nothing to show.
    root.replaceChildren();
    document.body.dataset.state = "empty";
    return;
  }
  show(r.viewer);
};

function show(url: string): void {
  viewerUrl = url;
  document.body.dataset.state = "loading";
  const frame = document.createElement("iframe");
  frame.className = "scene";
  frame.allow = "autoplay; fullscreen";
  frame.title = "VizMode scene";
  frame.src = `${url}${url.includes("?") ? "&" : "?"}embed=1`;
  const full = document.createElement("button");
  full.className = "fullscreen";
  full.title = "Fullscreen";
  full.textContent = "⤢";
  full.onclick = () => {
    const mode =
      app.getHostContext()?.displayMode === "fullscreen"
        ? "inline"
        : "fullscreen";
    void app.requestDisplayMode({ mode });
  };
  root.replaceChildren(frame, full);
  const timer = setTimeout(() => fallback(), READY_TIMEOUT);
  window.addEventListener("message", (e: MessageEvent) => {
    if (e.source !== frame.contentWindow) {
      return;
    }
    const data = e.data as { vizmode?: string } | null;
    if (data?.vizmode === "ready") {
      clearTimeout(timer);
      document.body.dataset.state = "ready";
    } else if (data?.vizmode === "error") {
      clearTimeout(timer);
      fallback(
        String((data as { message?: unknown }).message ?? "unknown error"),
      );
    } else if (data?.vizmode === "event") {
      void report((data as ViewerEventMessage).event);
    }
  });
}

/** The framed viewer failed or never answered: offer to open it as a page instead. */
function fallback(reason = "the viewer did not answer within 8 seconds"): void {
  if (viewerUrl === null) {
    return;
  }
  const url = viewerUrl;
  document.body.dataset.state = "fallback";
  const box = document.createElement("div");
  box.className = "fallback";
  const text = document.createElement("p");
  text.textContent = `The scene could not be shown here (${reason}).`;
  const open = document.createElement("button");
  open.textContent = "Open the scene";
  open.onclick = () => void app.openLink({ url });
  box.append(text, open);
  root.replaceChildren(box);
}

/**
 * Tells the model what the user did in the scene, so its next turn can
 * respond. Each update replaces the last, so it carries the recent
 * history, not just the latest event.
 */
async function report(event: ViewerEventMessage["event"]): Promise<void> {
  let line: string | null = null;
  if (event.kind === "param" && event.param !== undefined) {
    line = `set ${event.param} to ${String(event.value)} (on ${event.beat})`;
  } else if (event.kind === "click" && event.node !== undefined) {
    line = `clicked ${event.node} (on ${event.beat})`;
  } else if (event.kind === "replay") {
    line = `replayed ${event.beat}`;
  }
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
  await app.updateModelContext({
    content: [
      {
        type: "text",
        text: `In the VizMode scene, the user ${seen.slice(-6).join("; ")}. Call scene_get for the details.`,
      },
    ],
  });
}

await app.connect(new PostMessageTransport(window.parent, window.parent));
