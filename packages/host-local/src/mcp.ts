/**
 * `vizmode serve`: the stdio MCP server Claude talks to, and the local
 * server its viewer window talks to, sharing one session.
 *
 * stdout carries the MCP protocol, so everything else goes to stderr.
 */

import { spawn } from "node:child_process";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { Session, registerTools } from "@vizmode/core";
import { loadShaper } from "./fonts.ts";
import { localHost, ttsFromEnv } from "./host.ts";
import { LocalServer } from "./server.ts";

export interface ServeOptions {
  /** Defaults to a new session named for this moment. */
  readonly session?: string;
  readonly port?: number;
  /** Open a browser window on the first beat. Defaults to true. */
  readonly open?: boolean;
}

export async function serve(options: ServeOptions = {}): Promise<void> {
  const id = options.session ?? process.env.VIZMODE_SESSION ?? newSessionId();
  const server = new LocalServer({
    ...(options.port === undefined ? {} : { port: options.port }),
  });
  const url = await server.start();
  const viewer = (beat?: string) =>
    `${url}/s/${id}${beat === undefined ? "" : `?beat=${beat}`}`;
  const tts = ttsFromEnv();
  const host = localHost({
    session: id,
    shaper: await loadShaper(),
    channel: server.channel(id),
    tts,
    ...(options.open === false
      ? {}
      : { openViewer: () => openBrowser(viewer()) }),
  });
  const session = await Session.open(id, host);
  server.attach(session);
  log(
    `session ${id}, viewer at ${viewer()}${tts === null ? " (no speech: captions only)" : ""}`,
  );
  // The first request for a voice after a while is slow; pay that now.
  if (tts !== null) {
    void tts
      .speak("Ready.", {})
      .catch((err: unknown) => log(`voice warm-up failed: ${String(err)}`));
  }

  const mcp = new McpServer(
    { name: "vizmode", version: "0.0.0" },
    {
      instructions:
        "VizMode shows explanations as a live, narrated, animated scene. When the user asks for an explanation that a picture would carry better than text, or asks to see something, build it with scene_beat (checking larger beats with scene_check first). While a scene is open, start each turn with scene_get to see what the user did in the viewer.",
    },
  );
  registerTools(mcp, session, { viewerUrl: viewer });
  await mcp.connect(new StdioServerTransport());
}

function newSessionId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** Opens a URL in the default browser, without waiting for it. */
export function openBrowser(url: string): Promise<void> {
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", (err) => {
      log(`could not open a browser (${err.message}); open ${url} yourself`);
      resolve();
    });
    child.unref();
    resolve();
  });
}

function log(message: string): void {
  process.stderr.write(`vizmode: ${message}\n`);
}
