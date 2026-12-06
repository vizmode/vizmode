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

export interface ControlItem {
  readonly name: string;
  readonly label: string;
  readonly kind: "slider" | "toggle";
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number | boolean;
}

export interface UiState {
  readonly status: string | null;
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
  readonly controls: readonly ControlItem[];
  /** Present when the host can show the player fullscreen. */
  readonly fullscreen: { readonly active: boolean } | null;
  readonly windowUrl: string | null;
}

export const INITIAL: UiState = {
  status: null,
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
  controls: [],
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
  togglePlay(): void;
  /** Plays the turn on screen again from its start. */
  replay(): void;
  seek(t: number): void;
  playFrom(index: number): void;
  setCaptions(on: boolean): void;
  setMuted(muted: boolean): void;
  setParam(name: string, value: number | boolean): void;
  /** A param settled: the end of a drag, or a toggle. */
  commitParam(name: string, value: number | boolean): void;
  toggleFullscreen(): void;
}
