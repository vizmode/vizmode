/**
 * The state the player's chrome shows, kept apart from playback so the
 * chrome can be drawn by React while the scene is drawn frame by frame
 * outside it. The controller sets state; React subscribes.
 */

import type { Audience } from "@vizmode/scene";
import type { Timeline } from "../timeline.ts";
import type { CaptionCite, StorySources } from "./sources.ts";

export interface TurnItem {
  readonly id: string;
  /** The turn's first line of narration, or its number. */
  readonly label: string;
}

export interface UiState {
  readonly status: string | null;
  /** A standing message, such as a newer VizMode being available. */
  readonly notice: string | null;
  readonly caption: {
    readonly text: string;
    readonly word: number;
    /** Where the line's claim comes from and how sure it is, when it says. */
    readonly cite?: CaptionCite;
  } | null;
  readonly captionsOn: boolean;
  readonly muted: boolean;
  /** Sound is locked until the user clicks; the Play button asks for that click. */
  readonly needsStart: boolean;
  /** Waiting for the turn above to finish playing before this one starts. */
  readonly waiting: boolean;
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
  /** At rest at the end of the turn on screen: the play button replays it. */
  readonly ended: boolean;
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
  /** The story's sources and the claims citing them; empty when it cites none. */
  readonly sources: StorySources;
  /** Who the story is told to, when not a general audience: captions grow for a child. */
  readonly audience: Audience | null;
}

export const INITIAL: UiState = {
  status: null,
  notice: null,
  caption: null,
  captionsOn: true,
  muted: false,
  needsStart: false,
  waiting: false,
  replyEmpty: null,
  playing: false,
  ended: false,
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
  sources: { items: [], firsthand: [], table: {} },
  audience: null,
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
   * Unlocks sound, or stops waiting for the turn above, and plays; over
   * a story's poster, plays it from the start.
   */
  start(): void;
  /** Pauses, resumes, or at the end of a turn replays it. */
  togglePlay(): void;
  /** Moves to a moment of the story, in seconds from its start. */
  seek(t: number): void;
  /** A scrub ended: the pointer let go, or a key moved it. */
  seeked(): void;
  playFrom(index: number): void;
  setCaptions(on: boolean): void;
  setMuted(muted: boolean): void;
  setParam(name: string, value: number | boolean): void;
  /** A param settled: the end of a drag, a key press, or a flip. */
  commitParam(name: string, value: number | boolean): void;
  toggleFullscreen(): void;
}
