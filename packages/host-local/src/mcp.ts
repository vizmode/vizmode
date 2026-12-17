/**
 * `vizmode serve`: the stdio MCP server Claude talks to, and the local
 * server its viewer window talks to, sharing one session.
 *
 * stdout carries the MCP protocol, so everything else goes to stderr.
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  RESOURCE_MIME_TYPE,
  getUiCapability,
  registerAppResource,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import {
  APP_URI,
  CHUNK_FILE,
  MAX_ARGUMENTS,
  MAX_PICTURE_ARGUMENTS,
  SERVER_INFO,
  SERVER_INSTRUCTIONS,
  Session,
  carryLibrary,
  clientViews,
  boundArguments,
  guardTools,
  registerShowTool,
  registerTools,
  registerViewTools,
} from "@vizmode/core";
import type { Sessions } from "@vizmode/core";
import { writePage } from "./export.ts";
import { findLocal } from "./find.ts";
import { DEFAULT_SITE, forkInto, siteOrigin } from "./fork.ts";
import { loadShaper } from "./fonts.ts";
import { LocalCatalog, catalogFromEnv } from "./catalog.ts";
import { parseAssetFile } from "@vizmode/scene/catalog";
import {
  localEngineProcess,
  localHost,
  ttsFromEnv,
  voicesFromEnv,
} from "./host.ts";
import { LocalServer, VIEWER_DIST, log as logLine } from "./server.ts";
import { FileStore } from "./store.ts";
import { writeVideo } from "./video.ts";

// Where it was before the hosted service shared it.
export { APP_URI } from "@vizmode/core";

/** The built shell: one self-contained page. */
const SHELL_HTML = path.join(
  path.dirname(VIEWER_DIST),
  "dist-shell",
  "shell.html",
);

/** The viewer's chunks, its fonts and MathJax, which the shell does not carry. */
const CHUNKS = path.join(path.dirname(VIEWER_DIST), "dist-chunks");

/**
 * One of the viewer's chunks, for the view through scene_view_chunk, by
 * the file name core's CHUNK_FILE allows, or an asset version a story
 * draws, from the catalog; null for one this build of the viewer, or
 * the catalog, does not have.
 */
function viewerChunks(
  catalog: LocalCatalog,
): (file: string) => Promise<Uint8Array | null> {
  return async (file) => {
    const asset = parseAssetFile(file);
    if (asset !== undefined) {
      const text = await catalog
        .object(asset.name, asset.version)
        .catch(() => undefined);
      return text === undefined ? null : new TextEncoder().encode(text);
    }
    if (!CHUNK_FILE.test(file)) {
      return null;
    }
    return fs.readFile(path.join(CHUNKS, file)).catch(() => null);
  };
}

export interface ServeOptions {
  /** Defaults to a new session named for this moment. */
  readonly session?: string;
  readonly port?: number;
  /** Open a browser window on the first beat. Defaults to true. */
  readonly open?: boolean;
}

/**
 * The site scene_new copies from, for scene_open to point a link of it
 * there; vizmode.ai while VIZMODE_SITE is no address, which scene_new
 * itself refuses in words.
 */
function localSite(): string {
  try {
    return siteOrigin();
  } catch {
    return DEFAULT_SITE;
  }
}

export async function serve(options: ServeOptions = {}): Promise<void> {
  const id = options.session ?? process.env.VIZMODE_SESSION ?? newSessionId();
  const server = new LocalServer({
    ...(options.port === undefined ? {} : { port: options.port }),
  });
  const url = await server.start();
  const viewer = (sid: string, beat?: string) =>
    `${url}/s/${sid}${beat === undefined ? "" : `?beat=${beat}`}`;
  const tts = ttsFromEnv();
  const voices = voicesFromEnv(process.env, logLine);
  // One catalog for every session, which reaches the site VIZMODE_SITE
  // names; a VIZMODE_SITE that is no address leaves it the seed's.
  let catalog: LocalCatalog;
  try {
    catalog = catalogFromEnv();
  } catch (err) {
    logLine(
      `catalog: ${(err as Error).message}; drawing the figures VizMode ships with`,
    );
    catalog = new LocalCatalog();
  }
  const shaper = await loadShaper();
  // The engine's process, where components run (child-engine.ts),
  // started now and kept warm, so the first beat doesn't wait for it.
  void localEngineProcess(logLine)
    .warm()
    .catch((err: unknown) => logLine(`engine process: ${String(err)}`));
  const hostFor = (sid: string) =>
    localHost({
      session: sid,
      shaper,
      channel: server.channel(sid),
      tts,
      voices,
      catalog,
      log: logLine,
      fault: logFault,
      // VIZMODE_PICTURES=data: no picture by address or file (localHost).
      ...(process.env.VIZMODE_PICTURES === "data"
        ? { pictures: "data" as const }
        : {}),
      ...(options.open === false
        ? {}
        : { openViewer: () => openBrowser(viewer(sid)) }),
    });
  let session = await Session.open(id, hostFor(id));
  server.attach(session);
  // Each server process starts a fresh session. A conversation resumed
  // after a restart reopens the one it was using, by the name every scene
  // readout carries.
  const sessions: Sessions = {
    get current() {
      return session;
    },
    async open(other) {
      if (other === session.record.id) {
        return session;
      }
      if (!/^[\w-]+$/.test(other)) {
        return null;
      }
      const host = hostFor(other);
      if ((await host.store.load()) === null) {
        return null;
      }
      session = await Session.open(other, host);
      server.attach(session);
      logLine(
        `reopened session ${other} (${session.record.beats.length} turns)`,
      );
      return session;
    },
    // Any story in the sessions folder, by name, viewer link or title.
    find: (asked) =>
      findLocal(asked, {
        origin: url,
        site: localSite(),
        current: session.record.id,
      }),
    // A new story keeps the one before it on disk, as every session is,
    // for scene_open to reopen; a fork is copied in before it opens.
    // What `library` names comes from the story this was on, the user's
    // own, so it asks no trust; it is found before anything is made.
    async start(fork, library) {
      const fresh = newSessionId();
      const was = session;
      const carried =
        library === undefined
          ? undefined
          : carryLibrary(
              {
                id: was.record.id,
                ...(was.record.title === undefined
                  ? {}
                  : { title: was.record.title }),
                library: was.record.libraries[was.libraryVersion - 1],
              },
              library,
            );
      if (fork !== undefined) {
        await forkInto({
          request: fork,
          id: fresh,
          site: siteOrigin(),
          catalog,
          ...(carried === undefined ? {} : { carried }),
        });
      }
      const host = hostFor(fresh);
      let opened: Session;
      try {
        opened = await Session.open(fresh, host);
        // A copy is read whole before it becomes current, so a story
        // that does not draw here is refused rather than shown broken.
        if (fork !== undefined) {
          await opened.snapshot({ markSeen: false });
        }
        if (carried !== undefined) {
          await opened.carry(carried.sources, was.host.store);
        }
      } catch (err) {
        if (fork === undefined) {
          throw err;
        }
        await new FileStore(fresh).remove();
        throw new Error(
          `from: the story was copied but does not open here: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      session = opened;
      server.attach(session);
      logLine(
        `${
          fork === undefined
            ? `new session ${fresh}`
            : `forked ${fork.from} into session ${fresh} (${session.record.beats.length} turns)`
        }${carried === undefined ? "" : `, carrying ${Object.keys(carried.sources).join(", ")} from ${carried.from}`}`,
      );
      // A copy has beats to show already, so its window opens now
      // rather than on the first beat committed.
      if (fork !== undefined) {
        void host.openViewer?.();
      }
      return { session, ...(carried === undefined ? {} : { carried }) };
    },
  };
  log(
    `session ${id}, viewer at ${viewer(id)}${tts === null ? " (no speech: captions only)" : ""}`,
  );
  // The first request for a voice after a while is slow; pay that now,
  // in the voice of the story this server opens with.
  if (tts !== null) {
    void tts
      .speak("Ready.", { voice: session.storyVoice() })
      .catch((err: unknown) => log(`voice warm-up failed: ${String(err)}`));
  }

  const mcp = new McpServer(SERVER_INFO, {
    instructions: SERVER_INSTRUCTIONS,
  });
  // A failure that escapes a tool is answered in words, never with the
  // error's own; its stack goes to the error log.
  guardTools(mcp, logFault);
  boundArguments(mcp);
  // In Claude Desktop, each reply that shows the scene renders as an
  // MCP App that carries the viewer and gets the session, and its fonts
  // and MathJax, through hidden view tools, since the host lets it
  // reach nothing else.
  registerAppResource(
    mcp,
    "VizMode scene",
    APP_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      description:
        "The VizMode viewer, playing one reply's turns of the scene.",
    },
    async () => ({
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: await fs.readFile(SHELL_HTML, "utf8"),
        },
      ],
    }),
  );
  /** Whether the client renders MCP Apps, once it has said so. */
  let views = false;
  registerTools(mcp, sessions, {
    viewerUrl: viewer,
    viewsRender: () => views,
    // A report stays in ~/.vizmode/feedback.jsonl, reaching no one
    // unless the person shares it.
    feedbackReach: "computer",
    // A page or a video, written on the person's computer.
    exportKind: "files",
    // A path the model names must be a new file of the format's kind,
    // so an export never writes over anything.
    exportStory: async (s, format, out, request) => {
      const ext = format === "video" ? "mp4" : "html";
      if (
        out !== undefined &&
        (!path.isAbsolute(out) ||
          !(format === "video" ? /\.mp4$/i : /\.html?$/i).test(out))
      ) {
        throw new Error(
          `path: "${out}" is not an absolute path to an .${ext} file; give one, or leave path out for a new temporary folder`,
        );
      }
      const download = `${url}/api/sessions/${s.record.id}/export.${ext}`;
      if (format === "video") {
        const video = await writeVideo(s, { ...request, out, fresh: true });
        return {
          file: video.path,
          bytes: video.bytes,
          video,
          url: download,
        };
      }
      return { ...(await writePage(s, out, true)), url: download };
    },
  });
  // The view, scene_show, and its hidden tools only make sense to a
  // client that renders MCP Apps. Claude Code does not: it would show
  // the hidden tools to the model as ordinary ones, and scene_show would
  // be a call that shows nothing, so all are left out there.
  mcp.server.oninitialized = () => {
    const caps = mcp.server.getClientCapabilities();
    const client = mcp.server.getClientVersion();
    const ui = getUiCapability(caps);
    const apps = clientViews(ui, client?.name);
    // What it said, word for word: the evidence of what each client
    // advertises, which decides whether it is shown views.
    logLine(
      `client ${client?.name ?? "?"} ${client?.version ?? ""} ${apps ? "renders MCP Apps" : "does not say it renders MCP Apps"}${ui === undefined ? "" : ` (${JSON.stringify(ui).slice(0, 200)})`}`,
    );
    if (apps) {
      views = true;
      registerShowTool(mcp, sessions, APP_URI);
      registerViewTools(
        mcp,
        sessions,
        (other) => new FileStore(other),
        viewerChunks(catalog),
      );
    }
  };
  // The client closed its input (the SDK's transport closes itself on
  // that): the web server and its viewers' sockets, and the engine's
  // process, are ended, and with nothing left to hold it the process
  // ends by itself, as MCP's stdio binding asks. Never `process.exit`,
  // which can hang on Node 26's compile threads (cli.ts). Work still
  // under way, a line being voiced, finishes first.
  mcp.server.onclose = () => {
    logLine("client closed its input; stopping");
    void Promise.all([server.stop(), localEngineProcess().close()]).catch(
      (err: unknown) => logLine(`stopping: ${String(err)}`),
    );
  };
  // A scene_picture call carries a picture's data whole, past the
  // SDK's 10 MB a message; the tool itself refuses past its own cap
  // (boundArguments), in words.
  await mcp.connect(
    new StdioServerTransport(process.stdin, process.stdout, {
      maxBufferSize: MAX_PICTURE_ARGUMENTS + 4 * MAX_ARGUMENTS,
    }),
  );
}

/**
 * A new session's name: when it started, then a random suffix, because
 * hosts start several server processes within the same second.
 */
function newSessionId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `${stamp}-${randomBytes(2).toString("hex")}`;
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

/**
 * A fault in VizMode, stack and all: to stderr, which the MCP client
 * keeps as the server's log, and to server.log beside the sessions.
 */
function logFault(line: string): void {
  logLine(line);
  console.error(`vizmode: ${line}`);
}
