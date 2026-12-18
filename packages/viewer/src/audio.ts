/**
 * Narration on Web Audio. Each line's audio is decoded once and
 * scheduled on the AudioContext's clock, which is also the clock the
 * picture follows, so voice and motion cannot drift apart.
 *
 * There is no fallback voice. A line without audio is shown as a
 * caption on its estimated timing, in silence.
 *
 * A context can lose its sound and keep its clock. WebKit, after an
 * interruption of its audio session (the machine sleeping, the window
 * idle, another app taking the output), leaves a context that resumes
 * to "running" and counts time but plays nothing, and a page cannot
 * tell such a context from a healthy one. So a context that was
 * interrupted is never trusted again: it counts as locked, and the next
 * gesture replaces it with a fresh one, decoding the lines again from
 * the bytes kept for that. The clock carries on across the swap, so the
 * picture never jumps.
 *
 * A running context holds the audio output even in silence: Safari
 * shows the page as playing sound, and holds the audio session and a
 * "media playback" claim against idle sleep for as long as it runs. So
 * a context with nothing to sound for a few seconds is suspended, and
 * resumed, without a gesture, when sound is next wanted. That is the
 * page's own suspension, never taken for an interruption.
 *
 * A context may also never run, though the person pressed Play: with no
 * audio output to open, a resume neither settles nor fails. Sound is
 * then given up, not the story: it plays in silence, with captions, on
 * the page's clock, and takes up its sound if the context runs later
 * (`silent`).
 *
 * On iOS the page asks for the audio session of a player
 * (`navigator.audioSession.type = "playback"`): Web Audio is otherwise
 * "ambient" sound, which the silent switch mutes while the player looks
 * as if it plays.
 *
 * The same context plays the scene's own sounds: notes a turn plays,
 * scheduled with its lines from samples the shared synthesizer writes,
 * and Tones, which follow the picture frame by frame (tones.ts). The
 * voice is never turned down: it keeps one level throughout, and the
 * music bus beneath it, notes and Tones, dips while a line is spoken.
 * Muting silences all of it.
 */

import type { ScheduledNote, ToneState, Voice } from "@vizmode/scene";
import {
  LIMIT_RANGE,
  PRESS_HOLD,
  TAP_HOLD,
  duckPoints,
  levelAt,
  limit,
  releaseOf,
  renderNote,
} from "@vizmode/scene";
import { Tones } from "./tones.ts";

/**
 * The limiter as a wave shaper's curve: input from -1 to 1 standing for
 * twice that, finely enough sampled that speech passes as it was.
 */
const LIMITER_CURVE = Float32Array.from({ length: 8193 }, (_, i) =>
  limit((i / 4096 - 1) * LIMIT_RANGE),
);

/** How quickly a stopped note fades, as a Web Audio time constant. */
const NOTE_FADE = 0.008;

/**
 * A note's release as a gain curve, from its level when let go down to
 * silence: the synthesizer's own (`envelope` in sound.ts), which starts
 * and ends flat, so a key let go early falls as a played note does.
 */
const RELEASE_CURVE = Float32Array.from({ length: 33 }, (_, i) => {
  const x = i / 32;
  return 1 - x * x * (3 - 2 * x);
});

export interface ScheduledLine {
  readonly start: number;
  /** When the voice finishes the line, on the same clock. */
  readonly end: number;
  readonly audio: string | undefined;
}

/** A note to play: where it starts and is let go, and how it sounds. */
export type PlayedNote = Pick<
  ScheduledNote,
  "start" | "end" | "freq" | "voice"
>;

/** Whether narration started sounding when a chapter began, and if not, why. */
export interface Sounding {
  readonly sound: "on" | "off";
  /** Why it is silent, in words for Claude to pass on. */
  readonly why?: string;
}

/**
 * How long a page may stay hidden before WebKit's context is no longer
 * trusted: long enough for the machine to sleep or the audio session to
 * be taken, and longer than a glance at another tab.
 */
const HIDDEN_TOO_LONG = 60_000;

/**
 * How long a turn waits for sound that is starting, in ms: a browser
 * starts sound within a frame or two of the click that allows it, and
 * never for a resume asked without one. The picture waits with it, as
 * played on ahead of its voice, the voice would start part-way into its
 * first word.
 */
const RESUME_WAIT = 1000;

/**
 * How long sound may have nothing to do before its context is
 * suspended, in ms: longer than a pause between turns of one reply.
 */
const PARK_AFTER = 5000;

/**
 * WebKit, Safari's engine on every Apple device. Chromium and Firefox
 * carry "AppleWebKit" in their user agents too, but name themselves.
 */
function isWebKit(): boolean {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return (
    /AppleWebKit/.test(ua) &&
    !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//.test(ua)
  );
}

/** Until a resume settles, either way, or has taken too long. */
function settled(resumed: Promise<void>): Promise<void> {
  return Promise.race([
    resumed.catch(() => undefined),
    new Promise<void>((r) => setTimeout(r, RESUME_WAIT)),
  ]);
}

/** A context started by a press before the narration was made (`primeAudio`). */
let primed: AudioContext | null = null;

/**
 * Starts the page's sound on a press made before the viewer has opened,
 * within the press, which is when a browser lets sound start: the
 * narration made later takes this context for its own. WebKit lets a
 * context start only during a gesture, so one started later, from a
 * press held until then, would wait for another.
 */
export function primeAudio(): void {
  if (primed !== null) {
    return;
  }
  try {
    primed = new AudioContext();
    void primed.resume().catch(() => undefined);
  } catch {
    primed = null;
  }
}

export class Narration {
  /**
   * The context, opened when first wanted, as when the story opens: a
   * story never near the viewport opens none (visibility.ts).
   */
  #context: AudioContext | null = null;
  get #ctx(): AudioContext {
    return (this.#context ??= this.#open());
  }
  set #ctx(ctx: AudioContext) {
    this.#context = ctx;
  }
  /** Where narration plays: the bus that dips under played notes. */
  #voice!: GainNode;
  /** Where notes and Tones play. */
  #music!: GainNode;
  /** Notes rendered in the current context, by what they are. */
  #notes = new Map<string, AudioBuffer>();
  readonly #tones = new Tones();
  /** Added to the context's clock, so that a fresh context carries on the time. */
  #base = 0;
  /**
   * Where time is counted from while no sound is wanted of a context
   * that isn't running (`now`): the clock's reading then, and the page's
   * clock's, in seconds. Null while the context's own clock counts.
   */
  #standIn: { at: number; since: number } | null = null;
  readonly #fetch: (key: string) => Promise<ArrayBuffer>;
  readonly #webkit = isWebKit();
  /** Each line's bytes, kept to decode again in a fresh context. */
  readonly #bytes = new Map<string, Promise<ArrayBuffer | null>>();
  /** Decoded in the current context. */
  #buffers = new Map<string, Promise<AudioBuffer | null>>();
  /** Keys whose fetch has finished, decoded or not. */
  readonly #settled = new Set<string>();
  #sources: AudioBufferSourceNode[] = [];
  /** The notes scheduled, each with the level that fades it if stopped. */
  #ringing: { src: AudioBufferSourceNode; level: GainNode }[] = [];
  /** Notes the user set off, until they end: muting fades them too. */
  #struck = new Set<{
    srcs: AudioBufferSourceNode[];
    level: GainNode;
    /** Let go, or faded by muting, so nothing more is done to it. */
    done: boolean;
  }>();
  /** What is playing, to play it again in a fresh context. */
  #playing: {
    lines: readonly ScheduledLine[];
    origin: number;
    notes: readonly PlayedNote[];
    /** It has nothing to sound from here on, so it waits for no sound. */
    quiet: boolean;
  } | null = null;
  #muted = false;
  /**
   * Whether the person is pressing now: in the handlers of their own
   * click or key on this page, which is when a browser lets sound start.
   */
  #pressing = false;
  /** Whether a press on this page has asked the context to start. */
  #asked = false;
  /** Until the sound a press asked for has started, or been given up. */
  #starting: Promise<void> | null = null;
  #silent = false;
  /** Why the context is no longer trusted; null while it is. */
  #interrupted: string | null = null;
  /** Resumes of ours under way: a suspension meanwhile is not an interruption. */
  #resuming = 0;
  /** The latest of them, until it settles. */
  #resumed: Promise<void> | null = null;
  /** Whether the context is suspended by us, idle, to resume when wanted. */
  #parked = false;
  /** Until the context is suspended, idle. */
  #parkTimer: ReturnType<typeof setTimeout> | null = null;
  /** Suspensions of ours under way: one meanwhile is not an interruption. */
  #parking = 0;
  readonly #onUnlocked: (() => void)[] = [];
  readonly #onWaiting: (() => void)[] = [];
  readonly #onInterrupted: ((why: string) => void)[] = [];
  readonly #onRenewed: ((why: string) => void)[] = [];
  readonly #onSilent: (() => void)[] = [];
  readonly #onHeard: (() => void)[] = [];

  /** `fetch` gets a narration asset's bytes by key, from wherever the viewer's source keeps them. */
  constructor(fetch: (key: string) => Promise<ArrayBuffer>) {
    this.#fetch = fetch;
    // Set before any context sounds, which is when WebKit picks the
    // session's category.
    const session =
      typeof navigator === "undefined"
        ? undefined
        : (navigator as { audioSession?: { type: string } }).audioSession;
    if (session !== undefined) {
      // A frame may be refused the session (a sandboxed one, in WebKit),
      // and the setting is only a preference: refused, it stays as it was.
      try {
        session.type = "playback";
      } catch {
        // The default category, which the silent switch may mute.
      }
    }
    if (typeof document !== "undefined") {
      let hiddenAt: number | null = null;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
          hiddenAt = Date.now();
        } else if (hiddenAt !== null) {
          const away = Date.now() - hiddenAt;
          hiddenAt = null;
          if (this.#webkit && away >= HIDDEN_TOO_LONG) {
            this.#interrupt(
              `the page was hidden for ${Math.round(away / 1000)} s`,
            );
          }
        }
      });
      // The next gesture anywhere on the page replaces a context that
      // lost its sound: browsers let a page start audio only from one.
      for (const kind of ["pointerdown", "keydown"]) {
        window.addEventListener(
          kind,
          () => {
            if (this.#interrupted !== null) {
              void this.unlock();
            }
          },
          true,
        );
      }
      for (const kind of ["click", "keydown"]) {
        window.addEventListener(
          kind,
          (e) => {
            // A press made by a script, or handed on by the page around
            // the view, is not one the browser starts sound for.
            if (e.isTrusted) {
              this.#pressing = true;
              // Past every handler of this event.
              setTimeout(() => {
                this.#pressing = false;
              }, 0);
            }
          },
          true,
        );
      }
    }
  }

  #open(): AudioContext {
    const ctx = primed ?? new AudioContext();
    this.#asked = primed !== null;
    primed = null;
    // Voice and music meet in the limiter a video's mix uses too. A
    // wave shaper reads its input from -1 to 1, so the sum is halved on
    // the way in and the curve takes it from twice that range.
    const into = ctx.createGain();
    into.gain.value = 1 / LIMIT_RANGE;
    const limiter = ctx.createWaveShaper();
    limiter.curve = LIMITER_CURVE;
    into.connect(limiter);
    this.#voice = ctx.createGain();
    this.#voice.connect(into);
    this.#music = ctx.createGain();
    this.#music.connect(into);
    // The mix reaches the destination only once the context runs.
    // WebKit puts a context that has a path to its destination before
    // the page may sound in "interrupted", the state it gives a lost
    // audio session too, and the first gesture would then replace a
    // context that never lost anything.
    let joined = false;
    const join = (): void => {
      if (!joined) {
        joined = true;
        limiter.connect(ctx.destination);
      }
    };
    if (ctx.state === "running") {
      join();
    }
    let was = ctx.state as string;
    ctx.addEventListener("statechange", () => {
      if (ctx !== this.#ctx) {
        return;
      }
      const state = ctx.state as string;
      const from = was;
      was = state;
      // With no sound wanted, the clock passes between the context and
      // the page here.
      this.#count();
      if (state === "running") {
        join();
        if (this.#interrupted === null) {
          if (this.#silent) {
            // The sound given up has come after all: what is playing
            // takes it up from where it is.
            this.#silent = false;
            const playing = this.#playing;
            if (playing !== null) {
              void this.play(playing.lines, playing.origin, playing.notes).then(
                (sounding) => {
                  if (sounding?.sound === "on") {
                    for (const callback of this.#onHeard) {
                      callback();
                    }
                  }
                },
              );
            }
          }
          for (const callback of this.#onUnlocked) {
            callback();
          }
        }
        return;
      }
      // "interrupted" is WebKit's own state. A suspension we didn't ask
      // for is the same thing there; elsewhere, as in Chrome, a context
      // suspended in the background resumes whole, so it stays trusted.
      if (
        state === "interrupted" ||
        (this.#webkit &&
          state === "suspended" &&
          from === "running" &&
          this.#resuming === 0 &&
          this.#parking === 0 &&
          !this.#parked)
      ) {
        this.#interrupt(`the audio output was ${state}`);
      }
    });
    return ctx;
  }

  #interrupt(why: string): void {
    if (this.#interrupted !== null) {
      return;
    }
    this.#interrupted = why;
    if (this.#silent || this.#starting !== null) {
      // Nothing is heard to lose: the story plays in silence, or is
      // about to. The next press still replaces the context.
      return;
    }
    for (const callback of this.#onInterrupted) {
      callback(why);
    }
  }

  /**
   * Whether sound can't play yet: browsers start audio suspended until
   * the page gets a click, and a context that was interrupted waits for
   * one to be replaced. One we suspended while idle is not locked: it
   * resumes when sound is wanted. Nor is one a press could not start
   * (`silent`): the story waits for no other.
   */
  get locked(): boolean {
    return (
      !this.#silent &&
      ((this.#ctx.state !== "running" && !this.#parked) ||
        this.#interrupted !== null)
    );
  }

  /**
   * Whether sound was given up: a press asked for it, and the context
   * did not run. The story plays in silence until it does.
   */
  get silent(): boolean {
    return this.#silent;
  }

  /**
   * Starts sound, from a user gesture: resumes the context, or replaces
   * one that was interrupted. If it was the person's own press here and
   * the context still doesn't run, sound is given up (`silent`). Without
   * one, as when the page around the view hands on a press made there,
   * the browser may only be waiting for a click here, so the story asks
   * for it (`onWaiting`).
   */
  async unlock(): Promise<void> {
    const renewed = this.#interrupted === null ? null : this.#renew();
    this.#wake(false);
    this.#asked ||= this.#pressing;
    const resumed = this.#resume();
    if (this.#asked) {
      this.#start(resumed);
    }
    // Refused, it is as sound that never starts: given up, or asked for.
    await resumed.catch(() => undefined);
    // Said once the fresh context has started, or failed to.
    if (renewed !== null) {
      for (const callback of this.#onRenewed) {
        callback(renewed);
      }
    }
    this.#idle();
  }

  /** Waits for the sound a press asked for, and gives it up if it doesn't come. */
  #start(resumed: Promise<void>): void {
    const ctx = this.#ctx;
    if (ctx.state === "running" || this.#silent || this.#starting !== null) {
      return;
    }
    this.#starting = settled(resumed).then(() => {
      this.#starting = null;
      if (this.#ctx.state !== "running" || this.#interrupted !== null) {
        this.#giveUp();
      }
    });
  }

  /** Gives sound up until the context runs: the clock goes on without it. */
  #giveUp(): void {
    // What was scheduled would sound late if the context ran; what is
    // playing is scheduled again then.
    this.#hush();
    this.#silent = true;
    this.#count();
    for (const callback of this.#onSilent) {
      callback();
    }
  }

  /**
   * Starts sound without a gesture, where that is safe: a page that has
   * had one may resume a context the browser suspended. Never in WebKit,
   * whose context resumed after the browser suspended it may count time
   * in silence; one we suspended ourselves wakes when sound is wanted.
   */
  async resumeQuietly(): Promise<void> {
    if (this.#webkit || this.#interrupted !== null) {
      return;
    }
    await this.#resume();
  }

  /**
   * Suspends the context once sound has had nothing to do for a while,
   * so an idle page holds no audio device; checked again then.
   */
  #idle(): void {
    if (this.#parkTimer !== null) {
      clearTimeout(this.#parkTimer);
      this.#parkTimer = null;
    }
    if (this.#context === null) {
      // No context, nothing to let go.
      return;
    }
    const timer = setTimeout(() => {
      this.#parkTimer = null;
      if (this.#busy()) {
        this.#idle();
        return;
      }
      if (
        this.#ctx.state !== "running" ||
        this.#interrupted !== null ||
        this.#resuming > 0
      ) {
        return;
      }
      this.#parked = true;
      this.#parking++;
      void this.#ctx
        .suspend()
        .catch(() => {
          this.#parked = false;
        })
        .finally(() => this.#parking--);
    }, PARK_AFTER);
    // A pending suspension keeps no process alive (tests run in Node).
    (timer as { unref?: () => void }).unref?.();
    this.#parkTimer = timer;
  }

  /** Whether anything sounds, or is scheduled to. */
  #busy(): boolean {
    return (
      this.#playing !== null || this.#struck.size > 0 || this.#tones.sounding
    );
  }

  /**
   * Sound is wanted: no suspension is pending, and a context suspended
   * while idle resumes, unless the gesture that wants it resumes it.
   */
  #wake(resume = true): void {
    if (this.#parkTimer !== null) {
      clearTimeout(this.#parkTimer);
      this.#parkTimer = null;
    }
    if (!this.#parked) {
      return;
    }
    this.#parked = false;
    if (resume) {
      void this.#resume().catch(() => undefined);
    }
  }

  async #resume(): Promise<void> {
    this.#resuming++;
    const resumed = this.#ctx.resume();
    this.#resumed = resumed;
    try {
      await resumed;
    } finally {
      this.#resuming--;
      if (this.#resumed === resumed) {
        this.#resumed = null;
      }
    }
  }

  /**
   * Closes an interrupted context and opens a fresh one in its place;
   * returns why it was interrupted.
   */
  #renew(): string {
    const why = this.#interrupted ?? "renewed";
    const old = this.#ctx;
    const now = this.now();
    const playing = this.#playing;
    this.stop();
    this.#ctx = this.#open();
    this.#base = now - this.#ctx.currentTime;
    this.#buffers = new Map();
    this.#notes = new Map();
    this.#tones.reset();
    this.#interrupted = null;
    this.#parked = false;
    void old.close().catch(() => undefined);
    if (playing !== null) {
      // What was playing goes on, now with its sound.
      void this.play(playing.lines, playing.origin, playing.notes);
    }
    return why;
  }

  /**
   * Calls back whenever sound becomes available, however that happened:
   * a click, the play button, or the browser resuming a page it had
   * suspended in the background.
   */
  onUnlocked(callback: () => void): void {
    this.#onUnlocked.push(callback);
  }

  /**
   * Calls back when lines start that cannot sound, because the browser
   * still waits for a click to let the page play sound: playing on in
   * silence, a turn would be heard by no one.
   */
  onWaiting(callback: () => void): void {
    this.#onWaiting.push(callback);
  }

  /** Calls back when the context stops being trusted, with why. */
  onInterrupted(callback: (why: string) => void): void {
    this.#onInterrupted.push(callback);
  }

  /** Calls back when sound a press asked for is given up (`silent`). */
  onSilent(callback: () => void): void {
    this.#onSilent.push(callback);
  }

  /** Calls back when a chapter playing in silence takes up its sound. */
  onHeard(callback: () => void): void {
    this.#onHeard.push(callback);
  }

  /** Calls back when an interrupted context is replaced, with why it was. */
  onRenewed(callback: (why: string) => void): void {
    this.#onRenewed.push(callback);
  }

  get muted(): boolean {
    return this.#muted;
  }

  set muted(value: boolean) {
    this.#muted = value;
    if (this.#context !== null) {
      // Which clock counts may change with it.
      this.#count();
    }
    if (value && this.#context !== null) {
      this.stop();
      this.#tones.silence();
      const at = this.#ctx.currentTime;
      for (const struck of this.#struck) {
        const { srcs, level } = struck;
        struck.done = true;
        level.gain.setTargetAtTime(0, at, NOTE_FADE);
        for (const src of srcs) {
          try {
            src.stop(at + 6 * NOTE_FADE);
          } catch {
            // Already stopped.
          }
        }
      }
      this.#struck.clear();
    }
  }

  /**
   * Seconds on the audio clock. Muted, with nothing to sound, or with
   * sound given up (`silent`), nothing is wanted of the context but its
   * clock, and a context that isn't running (no gesture has let it, its
   * sound was taken, or it has no output) counts nothing: so while both
   * hold, time is counted on the page's clock instead, and the context's
   * carries on from it once it runs or sound is wanted again. A muted
   * story plays with no gesture, as the transport lets it, and a story
   * whose sound can't start plays in silence, rather than showing Pause
   * over a picture that never moves.
   */
  now(): number {
    this.#count();
    if (this.#standIn !== null) {
      return this.#standIn.at + performance.now() / 1000 - this.#standIn.since;
    }
    return this.#base + this.#ctx.currentTime;
  }

  /**
   * Hands the clock between the context and the page, whichever counts
   * now (see {@link now}), carrying on the time across. Called at every
   * reading, and as soon as the context's state or whether sound is
   * wanted changes, so no time is lost between.
   */
  #count(): void {
    const ctx = this.#ctx;
    const page = performance.now() / 1000;
    const unwanted =
      this.#muted || this.#silent || this.#playing?.quiet === true;
    const stood = unwanted && ctx.state !== "running";
    if (stood && this.#standIn === null) {
      this.#standIn = { at: this.#base + ctx.currentTime, since: page };
    } else if (!stood && this.#standIn !== null) {
      this.#base =
        this.#standIn.at + page - this.#standIn.since - ctx.currentTime;
      this.#standIn = null;
    }
  }

  /**
   * The audio state in a few words, for diagnostics: the context's
   * state, whether it was interrupted, and the output device where the
   * browser says.
   */
  describe(): string {
    const sink = (this.#ctx as { sinkId?: unknown }).sinkId;
    const device =
      sink === undefined
        ? ""
        : typeof sink === "string"
          ? `, output ${sink === "" ? "default" : sink}`
          : `, output ${(sink as { type?: string }).type ?? "unknown"}`;
    const state = this.#ctx.state as string;
    const until =
      state === "running"
        ? ""
        : this.#parked
          ? " while idle"
          : this.#silent
            ? " though a press asked for sound"
            : " until a click";
    return `${state}${until}${this.#interrupted === null ? "" : ` (interrupted: ${this.#interrupted})`}${device}`;
  }

  /** Starts fetching and decoding a line's audio. */
  load(key: string): Promise<AudioBuffer | null> {
    let p = this.#buffers.get(key);
    if (p === undefined) {
      let bytes = this.#bytes.get(key);
      if (bytes === undefined) {
        bytes = this.#fetch(key)
          .catch(() => null)
          .finally(() => this.#settled.add(key));
        this.#bytes.set(key, bytes);
      }
      const ctx = this.#ctx;
      // Decoding takes the bytes it is given, so it gets a copy: the
      // kept ones may be needed again by a fresh context.
      p = bytes
        .then((b) => (b === null ? null : ctx.decodeAudioData(b.slice(0))))
        .catch(() => null);
      this.#buffers.set(key, p);
    }
    return p;
  }

  /** Whether these lines' audio is in hand (or failed for good), now. */
  settled(keys: readonly string[]): boolean {
    for (const k of keys) {
      void this.load(k);
    }
    return keys.every((k) => this.#settled.has(k));
  }

  /** Whether a line's audio has finished decoding. */
  async ready(keys: readonly string[]): Promise<boolean> {
    const buffers = await Promise.all(keys.map((k) => this.load(k)));
    return buffers.every((b) => b !== null);
  }

  /**
   * Plays a chapter's lines as if it started at audio time `origin`, so
   * the line at chapter time `t` plays at `origin + t`. Lines already
   * under way start part-way through.
   *
   * Says whether it is sounding once every line still to come is
   * scheduled: null when there is nothing to say from where it starts,
   * or when another play or a stop came first.
   */
  async play(
    lines: readonly ScheduledLine[],
    origin: number,
    notes: readonly PlayedNote[] = [],
  ): Promise<Sounding | null> {
    this.stop();
    // The picture runs on this clock, muted or not, so a context
    // suspended while idle resumes, and stays up while the chapter runs.
    this.#wake();
    const playing = { lines, origin, notes, quiet: false };
    this.#playing = playing;
    if (this.#muted) {
      return lines.some((l) => l.audio !== undefined)
        ? { sound: "off", why: "the player is muted" }
        : null;
    }
    const ctx = this.#ctx;
    const unheard = (): Sounding => ({
      sound: "off",
      why: `the browser's audio did not start when the user pressed (it is ${ctx.state as string}), so it plays in silence, with captions`,
    });
    if (this.#silent) {
      return lines.some((l) => l.audio !== undefined) ? unheard() : null;
    }
    const sources: AudioBufferSourceNode[] = [];
    this.#sources = sources;
    // Notes need no fetching: they are written here, and start first,
    // so a line still decoding below cannot hold them back.
    this.#playNotes(notes, origin);
    this.#duck(lines, origin);
    let missing = 0;
    let failed = 0;
    let due = 0;
    for (const line of lines) {
      if (line.audio === undefined) {
        missing++;
        continue;
      }
      const buffer = await this.load(line.audio);
      if (this.#sources !== sources) {
        return null;
      }
      if (buffer === null) {
        failed++;
        continue;
      }
      if (this.#silent) {
        // Given up while the line loaded.
        return unheard();
      }
      const at = origin + line.start;
      const now = this.now();
      const offset = Math.max(0, now - at);
      if (offset >= buffer.duration) {
        continue;
      }
      due++;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.#voice);
      src.start(Math.max(now, at) - this.#base, offset);
      sources.push(src);
    }
    if (due === 0) {
      // With no notes either, the picture has no sound to wait for.
      playing.quiet = this.#ringing.length === 0;
      this.#count();
      if (failed > 0) {
        return {
          sound: "off",
          why: "its narration audio could not be loaded or decoded",
        };
      }
      if (missing > 0 && missing === lines.length) {
        return { sound: "off", why: "its narration audio never arrived" };
      }
      return null;
    }
    if (this.#interrupted !== null) {
      return {
        sound: "off",
        why: `${this.#interrupted}, so sound waits for a click on the page`,
      };
    }
    // A click that plays a turn starts its sound too, but the browser
    // takes a moment to start it, and the turn starts at once: the lines
    // are scheduled and sound when it does. Said before it settles, a
    // turn the user hears would be reported to Claude as silent, waiting
    // for the very click that started it. A resume may never settle, so
    // the wait is bounded.
    if (ctx.state !== "running" && this.#resumed !== null) {
      await (this.#starting ?? settled(this.#resumed));
      if (this.#sources !== sources) {
        return null;
      }
      if (this.#silent) {
        return unheard();
      }
    }
    if (ctx.state !== "running") {
      for (const callback of this.#onWaiting) {
        callback();
      }
      return {
        sound: "off",
        why: `the browser's audio is ${ctx.state as string}, waiting for a click on the page`,
      };
    }
    return { sound: "on" };
  }

  stop(): void {
    if (this.#context === null) {
      // Nothing was ever played.
      return;
    }
    this.#hush();
    this.#sources = [];
    this.#playing = null;
    this.#idle();
  }

  /** Stops what is scheduled, leaving what is playing to be scheduled again. */
  #hush(): void {
    for (const s of this.#sources.splice(0)) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    // A note cut off mid-wave clicks, so each still sounding fades out
    // over a few milliseconds instead, as when the user pauses.
    const at = this.#ctx.currentTime;
    for (const { src, level } of this.#ringing) {
      level.gain.setTargetAtTime(0, at, NOTE_FADE);
      try {
        src.stop(at + 6 * NOTE_FADE);
      } catch {
        // Already stopped.
      }
    }
    this.#ringing = [];
    const level = this.#music.gain;
    level.cancelScheduledValues(0);
    level.setValueAtTime(1, at);
  }

  /**
   * Schedules a chapter's notes from audio time `origin`, as its lines
   * are, a note under way starting part-way through. The samples come
   * from the shared synthesizer, so they are the ones a video of the
   * story mixes in.
   */
  #playNotes(notes: readonly PlayedNote[], origin: number): void {
    const ctx = this.#ctx;
    const now = this.now();
    for (const note of notes) {
      const at = origin + note.start;
      const buffer = this.#note(note);
      const offset = Math.max(0, now - at);
      if (offset >= buffer.duration) {
        continue;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      // Each note through a level of its own, to fade it if stopped.
      const level = ctx.createGain();
      src.connect(level);
      level.connect(this.#music);
      src.start(Math.max(now, at) - this.#base, offset);
      this.#ringing.push({ src, level });
    }
  }

  /**
   * Dips the music, the notes and Tones, under each line that speaks
   * from audio time `origin`. The voice is never turned down: it is a
   * constant level, and what sounds beneath it makes room.
   */
  #duck(lines: readonly ScheduledLine[], origin: number): void {
    const ctx = this.#ctx;
    const now = this.now();
    const points = duckPoints(
      lines
        .filter((line) => line.audio !== undefined)
        .map((line) => ({
          start: origin + line.start,
          end: origin + line.end,
        })),
    );
    if (points.length === 0) {
      return;
    }
    // The dip as a line through time: where it stands now, then each
    // point still to come.
    const level = this.#music.gain;
    level.cancelScheduledValues(0);
    level.setValueAtTime(levelAt(points, now), ctx.currentTime);
    for (const [t, v] of points) {
      if (t > now) {
        level.linearRampToValueAtTime(v, t - this.#base);
      }
    }
  }

  /**
   * Sounds notes the user sets off, now, together: a key pressed, a
   * Slider landing. They come from the synthesizer the scene's notes
   * come from, and go through the music bus, so under a line being
   * spoken they dip as those do. Being the user's, not the script's,
   * they ring on through a pause or the next turn.
   *
   * Returns what lets them go. A `held` note sounds until then, for
   * at most PRESS_HOLD, and any other for TAP_HOLD, as a tap.
   */
  strike(freqs: readonly number[], voice: Voice, held: boolean): () => void {
    if (this.#muted || freqs.length === 0) {
      return () => undefined;
    }
    // A press is a gesture, so it may start sound the page has not yet
    // been allowed, or replace a context that lost it.
    if (this.locked || this.#silent) {
      void this.unlock();
    } else {
      this.#wake();
    }
    const ctx = this.#ctx;
    const hold = held ? PRESS_HOLD : TAP_HOLD;
    const at = ctx.currentTime;
    const level = ctx.createGain();
    level.connect(this.#music);
    const srcs = freqs.map((freq) => {
      const src = ctx.createBufferSource();
      src.buffer = this.#note({ start: 0, end: hold, freq, voice });
      src.connect(level);
      src.start(at);
      return src;
    });
    const struck = { srcs, level, done: false };
    this.#struck.add(struck);
    const release = releaseOf(voice);
    setTimeout(
      () => {
        this.#struck.delete(struck);
        if (ctx.state !== "running") {
          // Never heard: it would sound when the context runs, long after.
          for (const src of srcs) {
            src.stop();
          }
        }
      },
      (hold + release) * 1000,
    );
    this.#idle();
    return () => {
      const now = ctx.currentTime;
      if (struck.done || ctx !== this.#ctx || now - at >= hold) {
        // Let go already, by itself, or faded out by muting.
        return;
      }
      struck.done = true;
      level.gain.setValueCurveAtTime(RELEASE_CURVE, now, release);
      for (const src of srcs) {
        src.stop(now + release);
      }
    };
  }

  /** A note's samples as a buffer of this context, made once. */
  #note(note: PlayedNote): AudioBuffer {
    const held = note.end - note.start;
    const key = JSON.stringify([note.freq, note.voice, held]);
    let buffer = this.#notes.get(key);
    if (buffer === undefined) {
      const rate = this.#ctx.sampleRate;
      const samples = renderNote(
        { freq: note.freq, voice: note.voice, held },
        rate,
      );
      buffer = this.#ctx.createBuffer(1, samples.length, rate);
      buffer.copyToChannel(samples, 0);
      this.#notes.set(key, buffer);
    }
    return buffer;
  }

  /**
   * Fades every Tone out, as the picture they follow stops being drawn
   * while it can't be seen; the next picture drawn sounds them again.
   * Narration and the notes scheduled with it play on.
   */
  quiet(): void {
    this.#tones.silence();
    // With nothing else sounding, the output is let go in a while.
    this.#idle();
  }

  /**
   * Sounds the Tones of the picture just drawn: `live` while the story
   * plays; at rest, a Tone sounds only while the user moves what it
   * follows (tones.ts).
   */
  tones(states: readonly ToneState[], live: boolean): void {
    if (this.#muted || this.#silent) {
      this.#tones.silence();
      return;
    }
    this.#tones.update(this.#ctx, this.#music, states, live);
    if (this.#parked && this.#tones.sounding) {
      // A Tone the user moves at rest: sound wakes for it, and is
      // suspended again once it is quiet.
      this.#wake();
      this.#idle();
    }
  }
}
