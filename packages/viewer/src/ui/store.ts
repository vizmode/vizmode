/**
 * The state the player's chrome shows, kept apart from playback so the
 * chrome can be drawn by React while the scene is drawn frame by frame
 * outside it. The controller sets state; React subscribes.
 */

import type { Audience, Glide } from "@vizmode/scene";
import type { NarrationState } from "../narration.ts";
import { NO_NARRATION } from "../narration.ts";
import type { Sharing, SiteFor } from "../share.ts";
import type { Timeline } from "../timeline.ts";
import type { Face, Prompt } from "../transport.ts";
import type { PlayerVideo } from "../video/protocol.ts";
import type { UpNext } from "../relay.ts";
import type { CaptionCite, StorySources } from "./sources.ts";

export interface TurnItem {
  readonly id: string;
  /** The turn's first line of narration, or its number. */
  readonly label: string;
}

export interface UiState {
  readonly status: string | null;
  /**
   * A standing message in the bar, over nothing of the scene: that this
   * view is too old to show part of the story (stale.ts).
   */
  readonly notice: string | null;
  readonly caption: {
    readonly text: string;
    readonly word: number;
    /** Where the line's claim comes from and how sure it is, when it says. */
    readonly cite?: CaptionCite;
    /** The line has no voice to hear: its caption shows whatever the setting. */
    readonly silent?: boolean;
  } | null;
  /** Whether the person wants captions: on unless they turned them off. */
  readonly captionsOn: boolean;
  readonly muted: boolean;
  /**
   * Whether the story has a voice at all: a speech service to make it,
   * or narration it carries. Not a story with neither.
   */
  readonly speech: boolean;
  /** What the play button does, and so shows (transport.ts). */
  readonly face: Face;
  /**
   * The Play over the scene, when one shows: for the click sound waits
   * for, to skip waiting for the turn above ("Play now"), or for a turn
   * that arrived while the user's intent was to pause.
   */
  readonly prompt: Prompt;
  /**
   * A reply's view with no turns of its own: while they are "coming",
   * or once a later reply has begun, because the reply added "none" or
   * what it added is "gone". `over` when a scene is drawn behind.
   */
  readonly replyEmpty: {
    readonly kind: "coming" | "none" | "gone";
    readonly over: boolean;
  } | null;
  readonly playing: boolean;
  /** Seconds into the story, and its length. */
  readonly position: number;
  readonly total: number;
  /** Every turn of the story, end to end. */
  readonly timeline: Timeline;
  /**
   * The turns a view inside Claude plays as its own, first to last, as
   * indices: one reply's, or the one turn it is pinned to. Marked on the
   * timeline.
   */
  readonly own: { readonly first: number; readonly last: number } | null;
  readonly turns: readonly TurnItem[];
  /** The turn on screen. */
  readonly current: number;
  /** Present when the host can show the player fullscreen. */
  readonly fullscreen: { readonly active: boolean } | null;
  readonly windowUrl: string | null;
  /**
   * Over a story's poster, until it first plays: its name, and the
   * button that plays it from the start.
   */
  readonly cover: {
    readonly title?: string;
    readonly description?: string;
  } | null;
  /** Where the story downloads from, in a browser window the server serves. */
  readonly downloads: { readonly html: string; readonly video?: string } | null;
  /**
   * The story's video, made in this browser by the page around the view
   * (relay.ts's VideoHost), and where it stands; null where none can be.
   */
  readonly video: PlayerVideo | null;
  /**
   * How Share shares the story, where it does: in the view itself
   * (ui/SharePopover.tsx), as in Claude; by the share sheet of the
   * site's page the view plays in; or, from anywhere else, by opening
   * the story's page on the site, named here. "asking" while the page
   * around the view has yet to say whether it has a share sheet, when
   * the bar shows no Share. Share also holds the story's downloads,
   * where the view has any and the page has no sheet of its own.
   */
  readonly share:
    | { readonly by: "view"; readonly site: string }
    | { readonly by: "page" }
    | { readonly by: "site"; readonly site: string }
    | { readonly by: "asking" }
    | null;
  /** The story's sources and the claims citing them; empty when it cites none. */
  readonly sources: StorySources;
  /**
   * Whether the card of the story's sources shows over its end: the
   * story asked for one, played to its end, and the person has not
   * closed it since.
   */
  readonly sourcesCard: boolean;
  /**
   * The stories that follow in its series, the next first, which the
   * page around the view offers (relay.ts's UpNext); none where none
   * follows.
   */
  readonly upNext: readonly UpNext[];
  /**
   * Whether Up next shows at the story's end: one follows and the story
   * played to its end. It shows beside the sources card, under it, when
   * the story closes on one. It never plays the next by itself.
   */
  readonly upNextCard: boolean;
  /**
   * Whether the person came to choose narration (viewer.ts's `narrate`):
   * the captions popover opens by itself for the owner, once.
   */
  readonly askNarration: boolean;
  /**
   * The story's name, when it has one: the view's heading for a screen
   * reader once the cover, which shows it, is gone.
   */
  readonly title: string | null;
  /** Who the story is told to, when not a general audience: captions grow for a child. */
  readonly audience: Audience | null;
  /**
   * The story's narration, as the captions button's popover says it
   * (narration.ts): who is looking, what the server says of it, and
   * whether the button wears its badge.
   */
  readonly narration: NarrationState;
}

export const INITIAL: UiState = {
  status: null,
  notice: null,
  caption: null,
  captionsOn: true,
  muted: false,
  speech: true,
  face: "play",
  prompt: null,
  replyEmpty: null,
  playing: false,
  position: 0,
  total: 0,
  timeline: { spans: [], total: 0 },
  own: null,
  turns: [],
  current: -1,
  fullscreen: null,
  windowUrl: null,
  cover: null,
  downloads: null,
  video: null,
  share: null,
  sources: {
    items: [],
    firsthand: [],
    table: {},
    numbers: new Map(),
    card: false,
  },
  sourcesCard: false,
  upNext: [],
  upNextCard: false,
  askNarration: false,
  title: null,
  audience: null,
  narration: NO_NARRATION,
};

export class UiStore {
  #state: UiState = INITIAL;
  readonly #listeners = new Set<() => void>();

  get = (): UiState => this.#state;

  set(patch: Partial<UiState>): void {
    let changed = false;
    for (const [k, v] of Object.entries(patch)) {
      if (this.#state[k as keyof UiState] !== v) {
        changed = true;
        break;
      }
    }
    if (!changed) {
      return;
    }
    this.#state = { ...this.#state, ...patch };
    for (const l of this.#listeners) {
      l();
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
}

/** What the chrome can ask the player to do. */
export interface UiActions {
  /**
   * The Play over the scene: unlocks sound, or stops waiting for the
   * turn above, and plays on; over a story's poster, plays it.
   */
  start(): void;
  /** The play button, Space, or a click on the scene: what its face says. */
  togglePlay(): void;
  /** Moves to a moment of the story, in seconds from its start. */
  seek(t: number): void;
  /** A scrub ended: the pointer let go, or a key moved it. */
  seeked(): void;
  playFrom(index: number): void;
  setCaptions(on: boolean): void;
  setMuted(muted: boolean): void;
  /**
   * A control moved a param, the control of node `node` if it is one.
   * A param that scrubs the story moves the story instead, as far as
   * that node stays on screen. With `glide`, the param moves to the
   * value over its seconds, as a Toggle on a number throws it.
   */
  setParam(
    name: string,
    value: number | boolean,
    node?: string,
    glide?: Glide,
  ): void;
  /** A param settled: the end of a drag, a key press, or a flip. */
  commitParam(name: string, value: number | boolean): void;
  toggleFullscreen(): void;
  /** Whether the story is shared by link, and its link, as the service says. */
  sharing(): Promise<Sharing>;
  /** Turns sharing by link on or off, and says how it then stands. */
  setShared(shared: boolean): Promise<Sharing>;
  /** The code that embeds the story, once it is shared or published. */
  embedCode(): Promise<string>;
  /**
   * Opens the story's page on the site, its share sheet open: for what
   * the popover leaves to the site, downloads and publishing, or for
   * all of it where the view shares nothing itself.
   */
  openShareSite(): void;
  /**
   * The popover's "Open on vizmode.ai": asks the service, at the click,
   * where to open (the story's page, or for a work account a sign-in
   * link to it), then opens it through the host. Rejects with the
   * service's refusal, which the popover shows.
   */
  /** The captions popover opened for a person come to narrate. */
  narrationAsked(): void;
  /** Opens the story's page on the site, opening on `for` there. */
  openOnSite(for_?: SiteFor): Promise<void>;
  /**
   * Asks the site's page around the view to open its own share sheet,
   * beside the Share button, whose box in the view this is.
   */
  sharePage(button: DOMRect): void;
  /** Has the page around the view make the story's video, or stop it. */
  makeVideo(): void;
  stopVideo(): void;
  /** Closes the sources card over the story's end. */
  closeSourcesCard(): void;
  /** Up next's Play next: the page around the view goes to that story. */
  /** Goes to one of the stories Up next offers, by its place there. */
  playNext(index: number): void;
  /** Up next's Replay: the story again, from its start. */
  replay(): void;
  /**
   * The captions button was pressed: asks the site's page around the
   * view to open the captions popover as its own sheet beside the
   * button, whose box in the view this is, as a phone's page does for
   * the story's owner. True if it did; false where the view opens its
   * own.
   */
  captionsSheet(button: DOMRect): Promise<boolean>;
  /**
   * The popover's "Narrate this story": asks the server to narrate the
   * story's lines that have none, spending the owner's minutes. Settles
   * once the server has taken the request, not once it is done.
   */
  narrate(): Promise<void>;
  /** The popover's "Get more minutes": the Account page's voice minutes. */
  getMinutes(href: string): void;
}

/**
 * Why captions show whatever the person chose, if they do: nothing of
 * the story can be heard, so its words are the only way to follow it.
 * "silent" when the story has no voice (no speech service, or no audio
 * in it), "muted" when the person muted the player. A device muted
 * outside the browser can't be told, since no browser says, so it
 * counts as sounding.
 */
export function captionsForced(
  s: Pick<UiState, "speech" | "muted">,
): "silent" | "muted" | null {
  return !s.speech ? "silent" : s.muted ? "muted" : null;
}

/**
 * Whether the line being said shows its caption: as the person chose,
 * unless it can't be heard.
 */
export function captionShown(
  s: Pick<UiState, "caption" | "captionsOn" | "speech" | "muted">,
): boolean {
  return (
    s.caption !== null &&
    (s.captionsOn || captionsForced(s) !== null || s.caption.silent === true)
  );
}
