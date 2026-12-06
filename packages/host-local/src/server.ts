/**
 * The local server: the viewer page, the fonts, each session's state and
 * narration audio, and a WebSocket per viewer for live changes.
 *
 * Sessions on disk are served on request, so any past session can be
 * opened in a browser. The session this process is writing to gets
 * live updates.
 */

import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ViewerChannel, ViewerEvent, ViewerMessage } from "@vizmode/core";
import { Session, playedBeats } from "@vizmode/core";
import type { Shaper } from "@vizmode/scene";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";
import { viewerBuild } from "./build.ts";
import { exportPage } from "./export.ts";
import { FONT_DIR, loadShaper } from "./fonts.ts";
import { localHost } from "./host.ts";
import { FileStore } from "./store.ts";

/** Where the built viewer lives. */
export const VIEWER_DIST = path.join(
  path.dirname(
    fileURLToPath(import.meta.resolve("@vizmode/viewer/package.json")),
  ),
  "dist",
);

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

/** A channel that broadcasts to every WebSocket viewing one session. */
export class SocketChannel implements ViewerChannel {
  readonly sockets = new Set<WebSocket>();

  broadcast(message: ViewerMessage): void {
    const data = JSON.stringify(message);
    for (const s of this.sockets) {
      if (s.readyState === s.OPEN) {
        s.send(data);
      }
    }
  }

  viewers(): number {
    return this.sockets.size;
  }
}

export interface ServerOptions {
  /** Preferred port. If it is taken, any free port is used. */
  readonly port?: number;
  readonly host?: string;
  /** Sessions directory, for sessions not live in this process. */
  readonly root?: string;
}

export class LocalServer {
  readonly #live = new Map<
    string,
    { session: Session; channel: SocketChannel }
  >();
  readonly #channels = new Map<string, SocketChannel>();
  readonly #options: ServerOptions;
  /** Made once, the first time a session must be opened from disk. */
  #shaper: Promise<Shaper> | null = null;
  #server: http.Server | null = null;
  #port = 0;

  constructor(options: ServerOptions = {}) {
    this.#options = options;
  }

  get url(): string {
    return `http://${this.#options.host ?? "127.0.0.1"}:${this.#port}`;
  }

  /** The channel for a session's viewers; create it before the session. */
  channel(id: string): SocketChannel {
    let c = this.#channels.get(id);
    if (c === undefined) {
      c = new SocketChannel();
      this.#channels.set(id, c);
    }
    return c;
  }

  /** Makes a session live: its viewers get changes, and their events reach it. */
  attach(session: Session): void {
    this.#live.set(session.record.id, {
      session,
      channel: this.channel(session.record.id),
    });
  }

  async start(): Promise<string> {
    const server = http.createServer((req, res) => {
      this.#handle(req, res).catch((err: unknown) => {
        res.writeHead(500, { "content-type": "text/plain" });
        res.end(err instanceof Error ? err.message : String(err));
      });
    });
    const wss = new WebSocketServer({ noServer: true });
    server.on("upgrade", (req, socket, head) => {
      const m = /^\/api\/sessions\/([\w-]+)\/live$/.exec(
        new URL(req.url ?? "/", "http://x").pathname,
      );
      if (m === null) {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => this.#connect(m[1]!, ws));
    });
    this.#server = server;
    this.#port = await listen(
      server,
      this.#options.port ?? 4777,
      this.#options.host ?? "127.0.0.1",
    );
    return this.url;
  }

  async stop(): Promise<void> {
    await new Promise<void>(
      (resolve) => this.#server?.close(() => resolve()) ?? resolve(),
    );
  }

  #connect(id: string, ws: WebSocket): void {
    log(`websocket ${id}`);
    const channel = this.channel(id);
    channel.sockets.add(ws);
    ws.on("close", () => channel.sockets.delete(ws));
    ws.on("message", (data: Buffer) => {
      let message: ViewerEvent | { readonly report: string };
      try {
        message = JSON.parse(data.toString("utf8")) as typeof message;
      } catch {
        // A malformed event is dropped.
        return;
      }
      if ("report" in message) {
        // The page's diagnostics, such as the state of its audio: kept
        // with the server's, where they are looked for.
        log(`view ${id}: ${String(message.report).slice(0, 500)}`);
        return;
      }
      void this.#live.get(id)?.session.receive(message);
    });
  }

  async #handle(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    let m: RegExpExecArray | null;
    log(`${req.method ?? "?"} ${p} origin=${req.headers.origin ?? "-"}`);
    // Inside Claude the viewer is framed in a sandbox with an opaque
    // origin, so everything it loads from here is a cross-origin request
    // to a local address. Allow it, and tell Chromium's private-network
    // check the same.
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-private-network", "true");
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers":
          req.headers["access-control-request-headers"] ?? "*",
        "access-control-max-age": "600",
      });
      res.end();
      return;
    }
    if (p === "/") {
      res.writeHead(302, {
        location: `/s/${[...this.#live.keys()][0] ?? "dev"}`,
      });
      res.end();
      return;
    }
    if ((m = /^\/s\/([\w-]+)\/?$/.exec(p)) !== null) {
      await this.#file(res, path.join(VIEWER_DIST, "index.html"));
      return;
    }
    if (p.startsWith("/viewer/")) {
      await this.#file(res, safeJoin(VIEWER_DIST, p.slice("/viewer/".length)));
      return;
    }
    if ((m = /^\/fonts\/([\w.-]+)$/.exec(p)) !== null) {
      await this.#file(
        res,
        fileURLToPath(new URL(m[1]!, FONT_DIR)),
        "public, max-age=86400",
      );
      return;
    }
    if ((m = /^\/api\/sessions\/([\w-]+)$/.exec(p)) !== null) {
      const store =
        this.#live.get(m[1]!)?.session.host.store ??
        new FileStore(m[1]!, this.#options.root);
      const record =
        this.#live.get(m[1]!)?.session.record ?? (await store.load());
      if (record === null) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: `no session ${m[1]!}` }));
        return;
      }
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(
        JSON.stringify({
          id: record.id,
          beats: record.beats,
          libraries: record.libraries,
          played: playedBeats(await store.readEvents(), record.beats),
          speech: this.#live.get(m[1]!)?.session.host.tts != null,
          ...(viewerBuild() === undefined ? {} : { build: viewerBuild() }),
          ...(record.title === undefined ? {} : { title: record.title }),
          ...(record.poster === undefined ? {} : { poster: record.poster }),
          ...(record.description === undefined
            ? {}
            : { description: record.description }),
        }),
      );
      return;
    }
    if ((m = /^\/api\/sessions\/([\w-]+)\/export\.html$/.exec(p)) !== null) {
      const session = await this.#session(m[1]!);
      if (session === null) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end(`no session ${m[1]!}`);
        return;
      }
      const page = await exportPage(session);
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-disposition": `attachment; filename="${page.name}"`,
        "cache-control": "no-store",
      });
      res.end(page.html);
      return;
    }
    if ((m = /^\/api\/sessions\/([\w-]+)\/assets\/(.+)$/.exec(p)) !== null) {
      const store =
        this.#live.get(m[1]!)?.session.host.store ??
        new FileStore(m[1]!, this.#options.root);
      const asset = await store.getAsset(m[2]!);
      if (asset === null) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        "content-type": asset.type,
        "cache-control": "public, max-age=31536000, immutable",
      });
      res.end(asset.bytes);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  }

  /**
   * A session to read from: the live one, or one opened from disk with
   * no speech, for what needs the session itself, such as resolving its
   * poster for an export. Null when there is none by that name.
   */
  async #session(id: string): Promise<Session | null> {
    const live = this.#live.get(id)?.session;
    if (live !== undefined) {
      return live;
    }
    this.#shaper ??= loadShaper();
    const host = localHost({
      session: id,
      shaper: await this.#shaper,
      tts: null,
      ...(this.#options.root === undefined ? {} : { root: this.#options.root }),
    });
    return (await host.store.load()) === null ? null : Session.open(id, host);
  }

  async #file(
    res: http.ServerResponse,
    file: string,
    cache = "no-cache",
  ): Promise<void> {
    try {
      const bytes = await fs.readFile(file);
      res.writeHead(200, {
        "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
        "cache-control": cache,
      });
      res.end(bytes);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end(
        file.startsWith(VIEWER_DIST)
          ? "the viewer is not built; run pnpm --filter @vizmode/viewer build"
          : "not found",
      );
    }
  }
}

/**
 * Appends to ~/.vizmode/logs/server.log (or $VIZMODE_HOME/logs): what
 * viewers asked for, for diagnosing hosts that frame the viewer.
 */
export function log(line: string): void {
  const dir = path.join(
    process.env.VIZMODE_HOME ?? path.join(os.homedir(), ".vizmode"),
    "logs",
  );
  void fs
    .mkdir(dir, { recursive: true })
    .then(() =>
      fs.appendFile(
        path.join(dir, "server.log"),
        `${new Date().toISOString()} ${process.pid} ${line}\n`,
      ),
    )
    .catch(() => undefined);
}

function safeJoin(root: string, rel: string): string {
  const full = path.resolve(root, rel);
  if (!full.startsWith(root + path.sep)) {
    throw new Error("bad path");
  }
  return full;
}

/** Listens on the preferred port, or any free one if it is taken. */
function listen(
  server: http.Server,
  port: number,
  host: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE" && port !== 0) {
        server.off("error", onError);
        resolve(listen(server, 0, host));
      } else {
        reject(err);
      }
    };
    server.once("error", onError);
    server.listen(port, host, () => {
      server.off("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr !== null ? addr.port : port);
    });
  });
}
