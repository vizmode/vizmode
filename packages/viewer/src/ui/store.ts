/**
 * The state the player's chrome shows, kept apart from playback so the
 * chrome can be drawn by React while the scene is drawn frame by frame
 * outside it. The controller sets state; React subscribes.
 */

export interface TurnItem {
  readonly id: string;
  /** The turn's first line of narration, or its number. */
  readonly label: string;
}

export interface UiState {
  readonly status: string | null;
  /** A standing message, such as a newer VizMode being available. */
  readonly notice: string | null;
  readonly caption: { readonly text: string; readonly word: number } | null;
  readonly captionsOn: boolean;
  readonly muted: boolean;
  /** Sound is locked until the user clicks; the Play button asks for that click. */
  readonly needsStart: boolean;
  /** Waiting for the turn above to finish playing before this one starts. */
  readonly waiting: boolean;
  readonly playing: boolean;
  /** Seconds into the turn on screen, and its length. */
  readonly position: number;
  readonly duration: number;
  readonly turns: readonly TurnItem[];
  /** The turn on screen. */
  readonly current: number;
  /** Present when the host can show the player fullscreen. */
  readonly fullscreen: { readonly active: boolean } | null;
  readonly windowUrl: string | null;
}

export const INITIAL: UiState = {
  status: null,
  notice: null,
  caption: null,
  captionsOn: true,
  muted: false,
  needsStart: false,
  waiting: false,
  playing: false,
  position: 0,
  duration: 0,
  turns: [],
  current: -1,
  fullscreen: null,
  windowUrl: null,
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
  /** Unlocks sound, or stops waiting for the turn above, and plays. */
  start(): void;
  /** Pauses, resumes, or at the end of a turn replays it. */
  togglePlay(): void;
  seek(t: number): void;
  playFrom(index: number): void;
  setCaptions(on: boolean): void;
  setMuted(muted: boolean): void;
  setParam(name: string, value: number | boolean): void;
  /** A param settled: the end of a drag, a key press, or a flip. */
  commitParam(name: string, value: number | boolean): void;
  toggleFullscreen(): void;
}
