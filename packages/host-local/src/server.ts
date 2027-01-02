/**
 * The local server: the viewer page, the fonts, each session's state and
 * narration audio, and a WebSocket per viewer for live changes.
 *
 * Sessions on disk are served on request, so any past session can be
 * opened in a browser. The session this process is writing to gets
 * live updates.
 */

import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import type {
  CaptionMode,
  NumberedMessage,
  VideoOptions,
  ViewerChannel,
  ViewerEvent,
  ViewerPrefs,
  ViewerMessage,
} from "@vizmode/core";
import {
  CHUNK_FILE,
  Session,
  beatsStamp,
  playedBeats,
  servedFromStore,
  sharedTransport,
  storyFileName,
  videoOptions,
} from "@vizmode/core";
import type { Shaper } from "@vizmode/scene";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";
import { viewerBuild } from "./build.ts";
import { VIEWER_CHUNKS, exportPage } from "./export.ts";
import { FONT_DIR, loadShaper } from "./fonts.ts";
import { localObject } from "./figures.ts";
import { CATALOG_PATH, parseAssetFile } from "@vizmode/scene/catalog";
import { localHost } from "./host.ts";
import { FilePrefs, FileStore, sessionTemp } from "./store.ts";
import { exportVideo } from "./video.ts";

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
  #seq = 0;

  /** How many messages it has sent: the state read now holds them all. */
  get seq(): number {
    return this.#seq;
  }

  broadcast(message: ViewerMessage): void {
    const numbered: NumberedMessage = { ...message, seq: ++this.#seq };
    const data = JSON.stringify(numbered);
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
  /** Sessions this process is opening: what waits for each, and its end. */
  readonly #opening = new Map<
    string,
    { readonly opened: Promise<void>; readonly done: () => void }
  >();
  readonly #channels = new Map<string, SocketChannel>();
  readonly #options: ServerOptions;
  /**
   * Videos made, by session: for the state of its story they show, the
   * file for each set of options.
   */
  readonly #videos = new Map<
    string,
    { stamp: string; files: Map<string, Promise<string>> }
  >();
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

  /**
   * Says that this process is opening a session, until it is attached. A
   * window may ask for it meanwhile, and a new one is not on disk yet:
   * what is asked about it waits, and is not told that there is no such
   * session, which the window would take as final.
   */
  opening(id: string): void {
    if (this.#live.has(id) || this.#opening.has(id)) {
      return;
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    this.#opening.set(id, { opened: promise, done: resolve });
  }

  /** Makes a session live: its viewers get changes, and their events reach it. */
  attach(session: Session): void {
    this.#live.set(session.record.id, {
      session,
      channel: this.channel(session.record.id),
    });
    this.#opening.get(session.record.id)?.done();
    this.#opening.delete(session.record.id);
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
      if (m === null || refused(req, this.#port, this.#options.host) !== null) {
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

  /**
   * Stops listening and ends every connection, the viewers' sockets
   * included: a socket upgraded from a request is no longer the web
   * server's to wait for, and one left open holds the process.
   */
  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    for (const channel of this.#channels.values()) {
      for (const ws of channel.sockets) {
        ws.terminate();
      }
    }
    if (server === null) {
      return;
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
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
      const live = this.#live.get(id);
      if (live !== undefined) {
        void live.session.receive(message);
      } else if (
        message.kind === "prefs" &&
        typeof message.captionsOn === "boolean" &&
        typeof message.muted === "boolean"
      ) {
        // A window on a session no process is running still shares its
        // settings with the views that are.
        void new FilePrefs(this.#options.root).save({
          captionsOn: message.captionsOn,
          muted: message.muted,
        });
      }
    });
  }

  /** The viewer settings, as a part of a session's state. */
  async #prefs(): Promise<{ prefs?: ViewerPrefs }> {
    const prefs = await new FilePrefs(this.#options.root).load();
    return prefs === null ? {} : { prefs };
  }

  async #handle(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const p = url.pathname;
    let m: RegExpExecArray | null;
    log(`${req.method ?? "?"} ${p} origin=${req.headers.origin ?? "-"}`);
    // Only this server's own pages read what it serves: every session on
    // this computer, its narration and its code. No other origin may
    // read (no CORS headers at all), a name rebound to this address
    // reaches nothing, and another site's page may not make the browser
    // ask for anything here, save by sending the person to a page.
    const why = refused(req, this.#port, this.#options.host);
    if (why !== null) {
      log(`refused ${req.method ?? "?"} ${p}: ${why}`);
      res.writeHead(403, { "content-type": "text/plain" });
      res.end(`refused: ${why}`);
      return;
    }
    if ((m = /^\/api\/sessions\/([\w-]+)/.exec(p)) !== null) {
      await this.#opening.get(m[1]!)?.opened;
    }
    if (p === "/") {
      res.writeHead(302, {
        location: `/s/${[...this.#live.keys(), ...this.#opening.keys()][0] ?? "dev"}`,
      });
      res.end();
      return;
    }
    if ((m = /^\/s\/([\w-]+)\/?$/.exec(p)) !== null) {
      await this.#file(res, path.join(VIEWER_DIST, "index.html"));
      return;
    }
    if (p.startsWith("/viewer/lib/")) {
      // A chunk of the viewer's: the code of a drawing its story uses.
      // Never changing, since its name is a digest, so kept for good.
      const file = p.slice("/viewer/lib/".length);
      if (!CHUNK_FILE.test(file)) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("not found");
        return;
      }
      await this.#file(
        res,
        path.join(VIEWER_CHUNKS, file),
        "public, max-age=31536000, immutable",
      );
      return;
    }
    if (p.startsWith("/viewer/")) {
      await this.#file(res, safeJoin(VIEWER_DIST, p.slice("/viewer/".length)));
      return;
    }
    if (p.startsWith(CATALOG_PATH)) {
      // An asset version a story draws, from the seed or the cache, as
      // the site serves it: never changing, so kept for good.
      const asked = parseAssetFile(p.slice(CATALOG_PATH.length));
      const text =
        asked === undefined
          ? undefined
          : localObject(asked.name, asked.version);
      if (text === undefined) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("not found");
        return;
      }
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "public, max-age=31536000, immutable",
      });
      res.end(text);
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
      // A session on disk has its data read now, before the moment the
      // state is read; a live one's is the session's to give then.
      const held = this.#live.get(m[1]!)?.session;
      const onDisk =
        held === undefined
          ? await servedFromStore(record.libraries, (key) =>
              store.getAsset(key),
            )
          : undefined;
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      const events = await store.readEvents();
      const prefs = await this.#prefs();
      // From here to the answer, nothing waits: the live session's
      // record, the lines on their way and the count of messages sent
      // are read at one moment, so the count says which messages the
      // state holds (NumberedMessage).
      const live = this.#live.get(m[1]!);
      const now = live?.session.record ?? record;
      const transport = sharedTransport(events, now.beats);
      res.end(
        JSON.stringify({
          id: now.id,
          beats: now.beats,
          libraries:
            live?.session.servedLibraries() ??
            held?.servedLibraries() ??
            onDisk ??
            [],
          played: playedBeats(events, now.beats),
          ...(transport === undefined ? {} : { transport }),
          speech: live?.session.host.tts != null,
          // The lines on their way, which a view waits for; a session
          // not live here voices none.
          speaking: live?.session.speaking() ?? [],
          ...(live === undefined ? {} : { seq: live.channel.seq }),
          // The story's narration, for its player's captions button: a
          // live session's, whose server can narrate it on request.
          ...(live === undefined ? {} : { voice: live.session.voice() }),
          // Not "build", which views made before they could tell what
          // they can't draw take as reason enough to warn.
          ...(viewerBuild() === undefined
            ? {}
            : { viewerBuild: viewerBuild() }),
          ...(now.title === undefined ? {} : { title: now.title }),
          ...prefs,
          ...(now.poster === undefined ? {} : { poster: now.poster }),
          ...(now.description === undefined
            ? {}
            : { description: now.description }),
        }),
      );
      return;
    }
    if ((m = /^\/api\/sessions\/([\w-]+)\/narrate$/.exec(p)) !== null) {
      // The owner asked, from the player, to narrate the story: only by
      // POST, from this server's own page (refused, above).
      if (req.method !== "POST") {
        res.writeHead(405, { "content-type": "text/plain", allow: "POST" });
        res.end("narration is asked for with POST");
        return;
      }
      const session = await this.#session(m[1]!);
      if (session === null) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end(`no session ${m[1]!}`);
        return;
      }
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ voice: session.narrateStory().voice }));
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
    if ((m = /^\/api\/sessions\/([\w-]+)\/export\.mp4$/.exec(p)) !== null) {
      await this.#video(res, m[1]!, url.searchParams);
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
        // Sound or a picture, never a page: whatever type a fork stored
        // it with, it runs nothing here and is read as nothing else.
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      });
      res.end(asset.bytes);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  }

  /**
   * A video of a session's story, as a download. ffmpeg writes the
   * index at the end and faststart then moves it to the front, so the
   * file can't be sent while it is encoded: it is made whole, then sent.
   * Made once for each state of the story and each set of options, and
   * kept while the server runs, so the same download again is at once;
   * the same request while one is being made waits for that one. A
   * session on disk is drawn with the narration it has, since this
   * process speaks only for its own.
   */
  async #video(
    res: http.ServerResponse,
    id: string,
    query: URLSearchParams,
  ): Promise<void> {
    const session = await this.#session(id);
    if (session === null) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end(`no session ${id}`);
      return;
    }
    let options: Required<VideoOptions>;
    try {
      options = videoOptions({
        ...(query.has("width") ? { width: Number(query.get("width")) } : {}),
        ...(query.has("fps") ? { fps: Number(query.get("fps")) } : {}),
        ...(query.has("captions")
          ? { captions: query.get("captions") as CaptionMode }
          : {}),
      });
    } catch (err) {
      res.writeHead(400, { "content-type": "text/plain" });
      res.end(err instanceof Error ? err.message : String(err));
      return;
    }
    if (session.record.beats.length === 0) {
      res.writeHead(409, { "content-type": "text/plain" });
      res.end("nothing has been committed yet, so there is no story to export");
      return;
    }
    // Videos of an earlier state of the story show what is no longer
    // there: they go.
    const stamp = beatsStamp(session.record.beats);
    let kept = this.#videos.get(id);
    if (kept?.stamp !== stamp) {
      for (const file of kept?.files.values() ?? []) {
        void file
          .then((f) => fs.rm(path.dirname(f), { recursive: true }))
          .catch(() => undefined);
      }
      kept = { stamp, files: new Map() };
      this.#videos.set(id, kept);
    }
    const key = `${options.width}-${options.fps}-${options.captions}`;
    let made = kept.files.get(key);
    if (made === undefined) {
      made = this.#export(session, options);
      kept.files.set(key, made);
      // A failed export is not kept, so asking again tries again.
      const files = kept.files;
      made.catch(() => files.delete(key));
    }
    const file = await made;
    const { size } = await fs.stat(file);
    res.writeHead(200, {
      "content-type": "video/mp4",
      "content-length": String(size),
      "content-disposition": `attachment; filename="${path.basename(file)}"`,
      "cache-control": "no-store",
    });
    // A download given up partway has no one to tell; the file stays
    // for the next ask.
    await pipeline(createReadStream(file), res).catch(() => undefined);
  }

  /** Makes a video in a folder of its own, which goes if it fails. */
  async #export(
    session: Session,
    options: Required<VideoOptions>,
  ): Promise<string> {
    const dir = await sessionTemp(session.record.id);
    const { title, id } = session.record;
    const out = path.join(dir, storyFileName(title, id, "mp4"));
    log(
      `export ${id}: ${options.width} wide, ${options.fps} fps, captions ${options.captions}`,
    );
    try {
      await exportVideo(session, { ...options, out });
    } catch (err) {
      await fs.rm(dir, { recursive: true, force: true });
      throw err;
    }
    return out;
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

/**
 * Why a request to the local server is refused, or null when it may be
 * answered. It must name this server by its address (127.0.0.1,
 * localhost or ::1, and the port), as a page this server served does: a
 * page of another site whose name was rebound to this address names
 * that site. A page of another origin may neither read from here nor
 * open a socket; a page of another site may not even send a request,
 * except by taking the person to a page here, as a link to a session's
 * window does.
 */
export function refused(
  req: Pick<http.IncomingMessage, "headers">,
  port: number,
  host = "127.0.0.1",
): string | null {
  const names = new Set(
    [
      "127.0.0.1",
      "localhost",
      "[::1]",
      host.includes(":") ? `[${host}]` : host,
    ].map((h) => `${h}:${port}`),
  );
  const named = req.headers.host?.toLowerCase();
  if (named === undefined || !names.has(named)) {
    return `this server answers only to its own address, not "${named ?? ""}"`;
  }
  const origin = req.headers.origin;
  if (
    origin !== undefined &&
    !(origin.startsWith("http://") && names.has(origin.slice(7)))
  ) {
    return `a page of ${origin} may not reach this server`;
  }
  const site = req.headers["sec-fetch-site"];
  if (
    site !== undefined &&
    site !== "same-origin" &&
    site !== "none" &&
    req.headers["sec-fetch-mode"] !== "navigate"
  ) {
    return "a page of another site may not ask this server for anything";
  }
  return null;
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
