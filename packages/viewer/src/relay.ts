/**
 * A viewer in a sandboxed frame, and the page around it that reaches the
 * session for it. A story carries code Claude wrote, and the viewer runs
 * it, so on a site where people sign in (vizmode.ai) the viewer runs in
 * a frame with an opaque origin of its own (`sandbox="allow-scripts"`,
 * no `allow-same-origin`): it can read no cookie and send none, and so
 * it cannot act as the person. The page around it is the site's own
 * code. It holds the session's real source, its HTTP and its socket
 * (Connection), and carries each call across by postMessage, as an MCP
 * host carries the in-chat view's calls to its server.
 *
 * Calls and answers travel over a MessagePort, not the windows: the
 * frame says hello as it starts, before any story code runs, and the
 * page answers the first hello from its frame, once, with a port. A
 * frame may navigate itself, which no policy stops, to a page that keeps
 * the sandbox and so looks like the player (the same window, the same
 * opaque origin) but may reach the network; that page's hello gets no
 * port, and the player's port went with the player.
 *
 * The frame side is a Source like any other (RelaySource). The page
 * side (serveRelay) answers only the frame it made, and only the few
 * calls a viewer makes of its own session: the state, an asset's bytes
 * by its key (a narration's or a picture's, never its address, since
 * the frame can load nothing), the live messages, and the viewer's
 * events and reports; and one of its player's own: a chunk of the
 * player by its file name, which the page fetches from its own origin
 * (fetchChunk). A page with a share sheet of its own opens it when the
 * player's Share asks (ShareAt); one that opens the owner's captions
 * popover as its own sheet, on a phone, opens it when the player's
 * captions button asks, its narration worded from the state it relayed,
 * never from what the frame says, which gives only the switch's state
 * and how many lines the story has (CaptionsView); and a page that may fills its window with the frame when
 * the player's Fullscreen asks, where the browser has no fullscreen of
 * an element (FillHost). The same relay plays a finished story, a
 * shared or published one, from a ContentSource (content-source.ts), so
 * every player on the site is one static page.
 */

import type { ViewerEvent, ViewerMessage, ViewerVoice } from "@vizmode/core";
import type { SafeInsets } from "./fullscreen.ts";
import { safeInsetsOf } from "./fullscreen.ts";
import { PictureUrls } from "./pictures.ts";
import type { NarrationState } from "./narration.ts";
import type { Picture, SessionState, Source } from "./source.ts";
import type { PlayerVideo } from "./video/protocol.ts";

export type { SafeInsets };

const CALL = "vizmode-relay";
const LIVE = "vizmode-relay-live";
/** The frame's hello, and the page's answer, which carries the port. */
const HELLO = "vizmode-relay-hello";
const PORT = "vizmode-relay-port";

type Op =
  | "state"
  | "audio"
  | "image"
  | "listen"
  | "send"
  | "report"
  | "expect"
  | "story"
  | "open"
  | "stale"
  | "painted"
  | "pressed"
  | "held"
  | "playing"
  | "video-able"
  | "video"
  | "video-stop"
  | "share-able"
  | "share"
  | "captions"
  | "narrate"
  | "account"
  | "fill-able"
  | "fill"
  | "up-next"
  | "next"
  | "chunk";

interface Call {
  readonly kind: typeof CALL;
  readonly id: number;
  readonly op: Op;
  readonly args: readonly unknown[];
}

type Answer =
  | {
      readonly kind: typeof CALL;
      readonly id: number;
      readonly ok: true;
      readonly value: unknown;
    }
  | {
      readonly kind: typeof CALL;
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };

type Live =
  | {
      readonly kind: typeof LIVE;
      readonly event: "message";
      readonly message: ViewerMessage;
    }
  | { readonly kind: typeof LIVE; readonly event: "open" }
  | { readonly kind: typeof LIVE; readonly event: "lost" }
  | {
      readonly kind: typeof LIVE;
      readonly event: "video";
      readonly video: PlayerVideo;
    }
  | {
      readonly kind: typeof LIVE;
      readonly event: "fill";
      readonly filling: boolean;
      readonly insets: SafeInsets;
    }
  | {
      readonly kind: typeof LIVE;
      readonly event: "captions";
      readonly on: boolean;
    };

/**
 * What the player's captions popover shows as it opens (CaptionsPanel),
 * which the page's own sheet of it, on a phone, starts from.
 */
export interface CaptionsView {
  readonly captionsOn: boolean;
  readonly forced: "silent" | "muted" | null;
  readonly narration: NarrationState;
}

/**
 * The page's hold on the framed player's captions popover, while its
 * own sheet of it is open: captions on or off, and the owner's request
 * to narrate the story, whose answer the player hears too.
 */
export interface CaptionsControl {
  setCaptions(on: boolean): void;
  narrate(): Promise<void>;
}

/**
 * The page's side of a video of the story, which it makes in a hidden
 * frame of its own (video/client.ts) when the player asks: whether this
 * browser can, starting and stopping it, and where it stands.
 */
export interface VideoHost {
  able(): Promise<boolean>;
  start(): void;
  stop(): void;
  /** Calls `onChange` with where it stands now and on every change. */
  watch(onChange: (video: PlayerVideo) => void): () => void;
}

/**
 * The page's side of filling its window with the frame, the player's
 * fullscreen where the browser has none of an element (fullscreen.ts's
 * pageFill): filling and leaving, and whether it fills, with the
 * device's safe area the player keeps its scene and controls clear of.
 */
export interface FillHost {
  set(on: boolean): void;
  /** Calls `onChange` with whether it fills, and the safe area, now and on every change. */
  watch(onChange: (filling: boolean, insets: SafeInsets) => void): () => void;
}

/**
 * Where the player's Share button is, so the page's share sheet can
 * open beside it: its size, and its distance from the frame's right and
 * bottom edges, in CSS pixels. Measured from those edges, it still holds
 * once the frame leaves fullscreen, since the bar keeps its buttons there.
 */
export interface ShareAt {
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  /**
   * When the press on Share began, its pointer going down or its key,
   * in ms since the Unix epoch (`performance.timeOrigin` plus the
   * event's `timeStamp`), a time the frame and the page read alike. By
   * it the page tells whether this Share is the press that just closed
   * its sheet (share-asked.ts), however long the message took to come.
   */
  readonly pressedAt?: number;
}

/** A ShareAt from what the frame sent, or null for anything else. */
export function shareAtOf(value: unknown): ShareAt | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const { right, bottom, width, height, pressedAt } = value as Record<
    string,
    unknown
  >;
  const fits = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 10_000;
  if (!(fits(right) && fits(bottom) && fits(width) && fits(height))) {
    return null;
  }
  return typeof pressedAt === "number" &&
    Number.isFinite(pressedAt) &&
    pressedAt > 0
    ? { right, bottom, width, height, pressedAt }
    : { right, bottom, width, height };
}

/**
 * A CaptionsView from what the frame sent, or null for anything else.
 * Of its narration, only how many lines the story has and lack
 * narration are the frame's word, which can say nothing but that; the
 * page words the rest from the state it relayed itself.
 */
export function captionsViewOf(value: unknown): CaptionsView | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const { captionsOn, forced, narration } = value as Record<string, unknown>;
  const n = (narration ?? {}) as Record<string, unknown>;
  const count = (v: unknown): number =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000
      ? v
      : 0;
  if (
    typeof captionsOn !== "boolean" ||
    !(forced === null || forced === "silent" || forced === "muted")
  ) {
    return null;
  }
  return {
    captionsOn,
    forced,
    narration: {
      who: "owner",
      voice: null,
      lines: count(n.lines),
      missing: count(n.missing),
      badge: false,
      site: null,
    },
  };
}

/**
 * The story that follows this one in its series, as the page around the
 * frame offers it at the story's end (Up next): its title, where it
 * stands ("Up next · 4 of 8"), its length, and its poster as a data:
 * URL, since the frame can fetch nothing. Nothing plays it by itself:
 * the frame asks the page to go there only when the person presses
 * Play next.
 */
export interface UpNext {
  readonly title: string;
  readonly label: string;
  /** Its length as a player shows it ("4:33"), or null where unknown. */
  readonly length: string | null;
  /** Its poster, as a data: URL; null for none. */
  readonly poster: string | null;
}

/** An UpNext from what the page sent, or null for anything else. */
export function upNextOf(value: unknown): UpNext | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const { title, label, length, poster } = value as Record<string, unknown>;
  const text = (s: unknown, most: number): s is string =>
    typeof s === "string" && s.length > 0 && s.length <= most;
  if (!text(title, 200) || !text(label, 80)) {
    return null;
  }
  return {
    title,
    label,
    length: text(length, 16) ? length : null,
    poster:
      typeof poster === "string" &&
      poster.startsWith("data:image/") &&
      poster.length <= 4_000_000
        ? poster
        : null,
  };
}

/** The story's name, for the page around the frame to title itself. */
export interface StoryName {
  readonly title?: string;
  readonly description?: string;
}

/**
 * The ids of calls, unique across every RelaySource in the frame, since
 * each hears every answer the page posts to it.
 */
let nextCall = 1;

/** The frame's port to the page, one for every RelaySource in it. */
let relayPort: Promise<MessagePort> | null = null;

/**
 * The port the page around the frame answers the frame's hello with.
 * The hello is said again until it is answered, since the page may
 * start listening after the frame has loaded.
 */
function portOf(host: Window): Promise<MessagePort> {
  relayPort ??= new Promise<MessagePort>((resolve) => {
    let said = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hello = () => {
      host.postMessage({ kind: HELLO }, "*");
      said++;
      timer = setTimeout(hello, said < 50 ? 100 : 1000);
    };
    const onMessage = (e: MessageEvent) => {
      const port = e.ports[0];
      if (
        e.source !== host ||
        (e.data as { kind?: unknown } | null)?.kind !== PORT ||
        port === undefined
      ) {
        return;
      }
      removeEventListener("message", onMessage);
      clearTimeout(timer);
      port.start();
      resolve(port);
    };
    addEventListener("message", onMessage);
    hello();
  });
  return relayPort;
}

/** The viewer's side: a Source whose every call the page around it answers. */
export class RelaySource implements Source {
  readonly #host: Window;
  readonly #waiting = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  #onMessage: ((m: ViewerMessage) => void) | null = null;
  #onOpen: (() => void) | null = null;
  #onLost: (() => void) | null = null;
  #onVideo: ((video: PlayerVideo) => void) | null = null;
  #onFill: ((filling: boolean, insets: SafeInsets) => void) | null = null;
  #onCaptions: ((on: boolean) => void) | null = null;
  /** The pictures' blob: URLs, kept while the frame may draw them. */
  readonly #pictures = new PictureUrls();

  constructor(host: Window = parent) {
    this.#host = host;
    // Let go with the frame's document; one kept for going back to may
    // draw them again.
    addEventListener("pagehide", (e: PageTransitionEvent) => {
      if (!e.persisted) {
        this.#pictures.revoke();
      }
    });
    void portOf(host).then((port) =>
      port.addEventListener("message", (e: MessageEvent) => {
        const data = e.data as Answer | Live | null;
        if (data?.kind === CALL) {
          const waiting = this.#waiting.get(data.id);
          this.#waiting.delete(data.id);
          if (data.ok) {
            waiting?.resolve(data.value);
          } else {
            waiting?.reject(new Error(data.error));
          }
        } else if (data?.kind === LIVE) {
          if (data.event === "open") {
            this.#onOpen?.();
          } else if (data.event === "lost") {
            this.#onLost?.();
          } else if (data.event === "video") {
            this.#onVideo?.(data.video);
          } else if (data.event === "fill") {
            this.#onFill?.(data.filling, safeInsetsOf(data.insets));
          } else if (data.event === "captions") {
            this.#onCaptions?.(data.on === true);
          } else {
            this.#onMessage?.(data.message);
          }
        }
      }),
    );
  }

  #call<T>(op: Op, ...args: unknown[]): Promise<T> {
    const id = nextCall++;
    return new Promise<T>((resolve, reject) => {
      this.#waiting.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.#tell(op, args, id);
    });
  }

  #tell(op: Op, args: readonly unknown[], id = 0): void {
    const call: Call = { kind: CALL, id, op, args };
    // Only over the port the page gave this document.
    void portOf(this.#host).then((port) => port.postMessage(call));
  }

  state(): Promise<SessionState> {
    return this.#call<SessionState>("state");
  }

  audio(key: string): Promise<ArrayBuffer> {
    return this.#call<ArrayBuffer>("audio", key);
  }

  /**
   * A blob: URL made in the frame from the picture's bytes, which the
   * page hands over as it hands over narration's: the frame can load
   * nothing of the session's itself.
   */
  image(key: string): Promise<string> {
    return this.#pictures.url(key, () => this.picture(key));
  }

  async picture(key: string): Promise<Picture> {
    const p = await this.#call<Picture | null>("image", key);
    if (
      typeof p !== "object" ||
      p === null ||
      !(p.bytes instanceof ArrayBuffer) ||
      typeof p.type !== "string"
    ) {
      throw new Error(`picture ${key}: the page sent no picture`);
    }
    return { bytes: p.bytes, type: p.type };
  }

  listen(
    onMessage: (m: ViewerMessage) => void,
    onOpen: () => void,
    onLost?: () => void,
  ): void {
    this.#onMessage = onMessage;
    this.#onOpen = onOpen;
    this.#onLost = onLost ?? null;
    this.#tell("listen", []);
  }

  send(event: Omit<ViewerEvent, "at">): void {
    this.#tell("send", [event]);
  }

  report(message: string): void {
    console.warn(`vizmode: ${message}`);
    this.#tell("report", [message]);
  }

  expect(on: boolean): void {
    this.#tell("expect", [on]);
  }

  /**
   * Asks the page around the frame to open a link: a story's source, or
   * a download. The frame may navigate nowhere itself.
   */
  open(url: string): void {
    this.#tell("open", [url]);
  }

  /**
   * Tells the page around the frame that this viewer met a turn it
   * can't draw, and the session's build is another, so the page can
   * load that one.
   */
  stale(build: string): void {
    this.#tell("stale", [build]);
  }

  /**
   * Tells the page around the frame that the view has drawn, so it can
   * show the frame in place of the story's poster.
   */
  painted(): void {
    this.#tell("painted", []);
  }

  /**
   * Whether the person pressed Play on the page around the frame before
   * the view could take a press itself: true once they have, false once
   * the view has drawn and takes its own presses.
   */
  async pressed(): Promise<boolean> {
    return (await this.#call<unknown>("pressed")) === true;
  }

  /**
   * Tells the page around the frame that the person pressed on the view
   * while it was opening, and the press is held, so the page can say
   * the story is starting.
   */
  held(): void {
    this.#tell("held", []);
  }

  /**
   * Tells the page around the frame that the person started the story
   * playing, once, so the page can count a view.
   */
  playing(): void {
    this.#tell("playing", []);
  }

  /**
   * Whether the page around the frame can make a video of the story in
   * this browser; from then on `onVideo` hears where one stands.
   */
  async videoAble(onVideo: (video: PlayerVideo) => void): Promise<boolean> {
    this.#onVideo = onVideo;
    return (await this.#call<unknown>("video-able")) === true;
  }

  /** Asks the page around the frame to make the story's video. */
  makeVideo(): void {
    this.#tell("video", []);
  }

  /** Asks it to stop the one it is making. */
  stopVideo(): void {
    this.#tell("video-stop", []);
  }

  /** Whether the page around the frame has a share sheet of its own. */
  async shareAble(): Promise<boolean> {
    return (await this.#call<unknown>("share-able")) === true;
  }

  /** Asks the page around the frame to open its share sheet beside `at`. */
  share(at: ShareAt): void {
    this.#tell("share", [at]);
  }

  /**
   * Asks the page around the frame to open the owner's captions popover
   * as its own sheet beside the button at `at`, as a phone's page does,
   * from `view`, what the player's popover would show: true if it did,
   * false where the player opens its own. From then on `onCaptions`
   * hears the captions switch turned there.
   */
  async captions(
    at: ShareAt,
    view: CaptionsView,
    onCaptions: (on: boolean) => void,
  ): Promise<boolean> {
    this.#onCaptions = onCaptions;
    return (await this.#call<unknown>("captions", at, view)) === true;
  }

  /**
   * The owner asks to narrate the story: the page around the frame,
   * which holds the session's source, asks the server (Source.narrate).
   */
  async narrate(): Promise<ViewerVoice | null> {
    const v = await this.#call<ViewerVoice | null>("narrate");
    return typeof v === "object" ? v : null;
  }

  /** Asks the page around the frame to go to the Account page's minutes. */
  account(): void {
    this.#tell("account", []);
  }

  /**
   * Whether the page around the frame can fill its window with it; from
   * then on `onChange` hears whether it does.
   */
  async fillAble(
    onChange: (filling: boolean, insets: SafeInsets) => void,
  ): Promise<boolean> {
    this.#onFill = onChange;
    return (await this.#call<unknown>("fill-able")) === true;
  }

  /** Asks the page around the frame to fill its window with it, or leave. */
  fill(on: boolean): void {
    this.#tell("fill", [on]);
  }

  /**
   * One of the player's chunks (chunks.ts), by its file name, which the
   * page around the frame fetches from the site, where the frame can
   * fetch nothing.
   */
  chunk(file: string): Promise<ArrayBuffer> {
    return this.#call<ArrayBuffer>("chunk", file);
  }

  /**
   * The story that follows this one in its series, as the page around
   * the frame offers it; null where there is none, or no page to ask.
   */
  async upNext(): Promise<UpNext | null> {
    return upNextOf(await this.#call<unknown>("up-next"));
  }

  /** Asks the page around the frame to go to the story Up next offers. */
  next(): void {
    this.#tell("next", []);
  }

  /** Names the story to the page around the frame. */
  story(name: StoryName): void {
    this.#tell("story", [{ title: name.title, description: name.description }]);
  }
}

/**
 * A chunk's file name as the player's build names them: its family and
 * a digest of its bytes (scripts/build-chunks.ts), and nothing else.
 */
export function chunkFile(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[a-z][a-z0-9]*-[0-9a-f]{16}\.(?:js|bin)$/.test(value)
  ) {
    throw new Error("not a chunk of the player");
  }
  return value;
}

/** Where the site serves the player's chunks, beside the player. */
export const CHUNK_PATH = "/viewer/lib/";

/**
 * The chunks a page has fetched for its frames, by address: every
 * player on a page (the home page's conversation has three, and a video
 * frame) gets each from one fetch, which the browser keeps for good,
 * since a chunk's address is its digest.
 */
const fetched = new Map<string, Promise<ArrayBuffer>>();

/** The chunk fetches not yet settled, which narration waits behind. */
const arriving = new Set<Promise<unknown>>();

/**
 * Settles once no chunk is on its way: a frame asks for every line's
 * narration as it opens, and on a slow connection that would share the
 * bandwidth with the chunk its first picture waits on (MathJax, 700 KB),
 * so a page asks for narration only after. The picture comes first,
 * and the voice is needed only once the story plays.
 */
export async function chunksArrived(): Promise<void> {
  while (arriving.size > 0) {
    await Promise.allSettled([...arriving]);
  }
}

/**
 * Fetches a chunk. A fetch that fails is made once more at once, past
 * the browser's cache, in case what it kept is broken, as Chrome's
 * cache can be when two frames ask for one large file together
 * (ERR_CACHE_WRITE_FAILURE). Past that the chunk has failed, as state,
 * with no wait and no further try of its own (#211): a later call, at
 * the next real need for it, tries afresh. One fetch per address serves
 * the whole page.
 */
export function fetchChunk(url: string): Promise<ArrayBuffer> {
  let p = fetched.get(url);
  if (p === undefined) {
    p = (async () => {
      let last: unknown;
      for (const cache of ["default", "reload"] as const) {
        try {
          // Ahead of the narration a page loads at the same time: the
          // picture waits on a chunk, and the voice only once played.
          const res = await fetch(url, {
            priority: "high",
            ...(cache === "default" ? {} : { cache }),
          });
          if (!res.ok) {
            throw new Error(`${res.status}`);
          }
          return await res.arrayBuffer();
        } catch (error) {
          last = error;
        }
      }
      throw new Error(
        `a part of the player did not load: ${url.split("/").pop()} (${last instanceof Error ? last.message : String(last)})`,
      );
    })();
    const fetching = p;
    fetched.set(url, fetching);
    arriving.add(fetching);
    fetching.then(
      () => arriving.delete(fetching),
      () => {
        arriving.delete(fetching);
        fetched.delete(url);
      },
    );
  }
  return p;
}

/**
 * An asset's key as a session names them, narration's `audio/<digest>`
 * and a picture's `image-<digest>.png`: no path that climbs out. A
 * picture's key has a dot in its one segment, which this once refused,
 * so no picture ever reached a frame.
 */
export function assetKey(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[\w.-]+(?:\/[\w.-]+)*$/.test(value) ||
    value.split("/").some((part) => /^\.+$/.test(part)) ||
    value.length > 300
  ) {
    throw new Error("not an asset key");
  }
  return value;
}

/**
 * The page's side: answers the viewer in `frame` from `source`, the
 * session's real one. Messages from any other window, or from a frame
 * whose origin is not opaque, as a sandboxed one's is, are ignored.
 * Returns a function that stops answering.
 */
export function serveRelay(
  frame: HTMLIFrameElement,
  source: Source,
  o: {
    readonly onStory?: (name: StoryName) => void;
    /**
     * Opens a link the view asks for, an http or https address; the page
     * decides which it will open, and how. Without it, none opens.
     */
    readonly openLink?: (url: URL) => void;
    /**
     * The frame's viewer met a turn it can't draw, and the session's
     * build is `build`, not its own.
     */
    readonly onStale?: (build: string) => void;
    /** The view has drawn the story. */
    readonly onPainted?: () => void;
    /**
     * A press on the page's player before the view could take one, held
     * for it: resolves true once the person presses, or false once the
     * view has drawn, when it takes its presses itself. The view asks as
     * it opens, and plays when told true, as if pressed there. Without
     * it, no press is held.
     */
    readonly pressed?: () => Promise<boolean>;
    /** The person pressed on the view while it opened; it will play. */
    readonly onHeld?: () => void;
    /** The person started the story playing (said once per play). */
    readonly onPlaying?: () => void;
    /**
     * Makes the story's video when the view's Share asks, and tells the
     * view where it stands, which its Share shows. Without it, the view
     * offers none.
     */
    readonly video?: VideoHost;
    /**
     * Opens the page's own share sheet when the player's Share asks,
     * beside the button where the frame says it is. Without it, the
     * player shares as it would on any other page.
     */
    readonly share?: (at: ShareAt) => void;
    /**
     * Opens the page's own sheet of the captions popover beside the
     * button where the frame says it is, from what the player's popover
     * would show and the owner's narration as the page last relayed it,
     * if the page takes it now (a phone's): true if it did. Without it,
     * the player opens its own. `control` turns the player's captions
     * and narrates the story while the sheet is open.
     */
    readonly captions?: (
      at: ShareAt,
      view: CaptionsView,
      voice: ViewerVoice | null,
      control: CaptionsControl,
    ) => boolean;
    /** The owner's voice state, each time the page relays a new one. */
    readonly onVoice?: (voice: ViewerVoice | null) => void;
    /**
     * Goes to the Account page's voice minutes, for the sheet's "Get
     * more minutes". Without it, the player opens the link as any other.
     */
    readonly account?: () => void;
    /**
     * Fills the page's window with the frame when the player asks, where
     * the browser has no fullscreen of an element. Without it, as on an
     * embed in another site's page, the player there has no fullscreen.
     */
    readonly fill?: FillHost;
    /**
     * Where the player's chunks are served, on this page's own origin:
     * by default the site's own place for them.
     */
    readonly chunks?: string;
    /**
     * The story that follows in its series, offered at the story's end
     * (UpNext); without it, the player offers none.
     */
    readonly upNext?: () => Promise<UpNext | null>;
    /** Goes to the story Up next offers, as the person pressed Play next. */
    readonly onNext?: () => void;
  } = {},
): () => void {
  let listening = false;
  let unwatch: (() => void) | null = null;
  /** The owner's voice state, as last relayed from the real source. */
  let voice: ViewerVoice | null = null;
  const heard = (next: ViewerVoice | null) => {
    voice = next;
    o.onVoice?.(next);
  };
  let unwatchFill: (() => void) | null = null;
  /** The port given to the frame's first hello; nothing else is answered. */
  let port: MessagePort | null = null;
  const post = (m: Answer | Live, transfer: Transferable[] = []) =>
    port?.postMessage(m, transfer);
  /** The page's sheet's hold on the player's captions and narration. */
  const control: CaptionsControl = {
    setCaptions: (on) => post({ kind: LIVE, event: "captions", on }),
    narrate: async () => {
      const now = (await source.narrate?.()) ?? null;
      if (now !== null) {
        heard(now);
        // The player hears it as it would from the server.
        post({
          kind: LIVE,
          event: "message",
          message: { type: "voice", voice: now },
        });
      }
    },
  };
  const answer = async (call: Call): Promise<void> => {
    try {
      switch (call.op) {
        case "video-able": {
          const able = (await o.video?.able()) === true;
          post({ kind: CALL, id: call.id, ok: true, value: able });
          if (able && unwatch === null) {
            unwatch = o.video!.watch((video) =>
              post({ kind: LIVE, event: "video", video }),
            );
          }
          return;
        }
        case "video":
          o.video?.start();
          return;
        case "video-stop":
          o.video?.stop();
          return;
        case "up-next":
          post({
            kind: CALL,
            id: call.id,
            ok: true,
            value: (await o.upNext?.()) ?? null,
          });
          return;
        case "next":
          o.onNext?.();
          return;
        case "share-able":
          post({
            kind: CALL,
            id: call.id,
            ok: true,
            value: o.share !== undefined,
          });
          return;
        case "share": {
          const at = shareAtOf(call.args[0]);
          if (at !== null) {
            o.share?.(at);
          }
          return;
        }
        case "fill-able":
          post({
            kind: CALL,
            id: call.id,
            ok: true,
            value: o.fill !== undefined,
          });
          if (o.fill !== undefined && unwatchFill === null) {
            unwatchFill = o.fill.watch((filling, insets) =>
              post({ kind: LIVE, event: "fill", filling, insets }),
            );
          }
          return;
        case "fill":
          o.fill?.set(call.args[0] === true);
          return;
        case "captions": {
          const at = shareAtOf(call.args[0]);
          const view = captionsViewOf(call.args[1]);
          post({
            kind: CALL,
            id: call.id,
            ok: true,
            value:
              at !== null &&
              view !== null &&
              o.captions?.(at, view, voice, control) === true,
          });
          return;
        }
        case "narrate": {
          const now = (await source.narrate?.()) ?? null;
          heard(now ?? voice);
          post({ kind: CALL, id: call.id, ok: true, value: now });
          return;
        }
        case "account":
          o.account?.();
          return;
        case "state": {
          const state = await source.state();
          heard(state.voice ?? null);
          post({ kind: CALL, id: call.id, ok: true, value: state });
          return;
        }
        case "audio": {
          const key = assetKey(call.args[0]);
          await chunksArrived();
          const bytes = await source.audio(key);
          post({ kind: CALL, id: call.id, ok: true, value: bytes }, [bytes]);
          return;
        }
        case "chunk": {
          const file = chunkFile(call.args[0]);
          const kept = await fetchChunk(
            new URL(`${o.chunks ?? CHUNK_PATH}${file}`, location.href).href,
          );
          // A copy, so the page keeps its own for the next frame.
          const bytes = kept.slice(0);
          post({ kind: CALL, id: call.id, ok: true, value: bytes }, [bytes]);
          return;
        }
        case "image": {
          // The picture's bytes, as narration's: the frame makes its own
          // URL of them, and loads nothing.
          const { bytes, type } = await source.picture(assetKey(call.args[0]));
          post({ kind: CALL, id: call.id, ok: true, value: { bytes, type } }, [
            bytes,
          ]);
          return;
        }
        case "listen":
          if (!listening) {
            listening = true;
            source.listen(
              (message) => {
                if (message.type === "voice") {
                  heard(message.voice);
                }
                post({ kind: LIVE, event: "message", message });
              },
              () => post({ kind: LIVE, event: "open" }),
              () => post({ kind: LIVE, event: "lost" }),
            );
          }
          return;
        case "send": {
          const event = call.args[0] as Omit<ViewerEvent, "at"> | null;
          if (
            typeof event === "object" &&
            event !== null &&
            typeof event.kind === "string"
          ) {
            source.send(event);
          }
          return;
        }
        case "report":
          source.report(String(call.args[0]).slice(0, 2000));
          return;
        case "expect":
          source.expect?.(call.args[0] === true);
          return;
        case "painted":
          o.onPainted?.();
          return;
        case "pressed": {
          const value = (await o.pressed?.()) === true;
          post({ kind: CALL, id: call.id, ok: true, value });
          return;
        }
        case "held":
          o.onHeld?.();
          return;
        case "playing":
          o.onPlaying?.();
          return;
        case "stale": {
          const build = call.args[0];
          if (typeof build === "string" && /^[\w.-]{1,64}$/.test(build)) {
            o.onStale?.(build);
          }
          return;
        }
        case "open": {
          const href = call.args[0];
          if (typeof href === "string" && href.length <= 2000) {
            const url = new URL(href);
            if (url.protocol === "https:" || url.protocol === "http:") {
              o.openLink?.(url);
            }
          }
          return;
        }
        case "story": {
          const name = call.args[0] as StoryName | null;
          o.onStory?.({
            ...(typeof name?.title === "string" ? { title: name.title } : {}),
            ...(typeof name?.description === "string"
              ? { description: name.description }
              : {}),
          });
          return;
        }
      }
    } catch (error) {
      if (call.id !== 0) {
        post({
          kind: CALL,
          id: call.id,
          ok: false,
          error: String((error as Error).message ?? error),
        });
      }
    }
  };
  const onMessage = (e: MessageEvent) => {
    if (
      port !== null ||
      e.source !== frame.contentWindow ||
      e.origin !== "null" ||
      (e.data as { kind?: unknown } | null)?.kind !== HELLO
    ) {
      return;
    }
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = (m: MessageEvent) => {
      const call = m.data as Call | null;
      if (call?.kind === CALL) {
        void answer(call);
      }
    };
    frame.contentWindow?.postMessage({ kind: PORT }, "*", [channel.port2]);
  };
  addEventListener("message", onMessage);
  return () => {
    removeEventListener("message", onMessage);
    port?.close();
    unwatch?.();
    unwatchFill?.();
  };
}
