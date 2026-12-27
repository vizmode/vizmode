/**
 * Playback: which chapter is playing, from when, until where.
 *
 * A view pinned to a turn plays that turn, then holds its end. A view
 * following the session plays each new turn as it arrives, after what is
 * already playing: a run can be extended while it plays, so as long as
 * turns keep coming the video keeps going. Either can play straight
 * through from any earlier turn, with scene cuts between chapters, up to
 * where it stops. Playback can pause, resume, and seek to any moment of
 * the story, whose timeline lays every turn end to end (timeline.ts).
 */

import type { BeatEntry, LibraryVersion } from "@vizmode/core";
import type {
  Chapter,
  Glide,
  Holds,
  Library,
  PlayFrame,
  PlayMode,
  Player,
  UserCourse,
  Vec,
} from "@vizmode/scene";
import {
  assetNames,
  ease,
  integrandOf,
  isUnloaded,
  fadeNode,
  isClock,
  lerp,
  drawingsOf,
  lazyNames,
  loadComponents,
  loadedNames,
  preloadAsset,
  relaxOf,
  relaxed,
  timingFromAlignment,
} from "@vizmode/scene";
import type { Narration, Sounding } from "./audio.ts";
import type { Source } from "./source.ts";
import { libraryFor } from "./library.ts";
import { cannotDraw } from "./stale.ts";
import { work } from "./work.ts";
import type { Renderer } from "./renderer.ts";
import type { Scrubbed, Timeline } from "./timeline.ts";
import {
  locate,
  reach,
  reaching,
  storyTime,
  storyTimeline,
} from "./timeline.ts";

/**
 * How often a run unseen, waiting at a chapter's end for the next one's
 * voice, looks again whether it has come, in seconds.
 */
const VOICE_LOOK = 0.25;

/** What the view says while a chapter waits for its voice. */
const ON_ITS_WAY = "narration is on its way…";

export interface PlaybackView {
  caption(frame: Pick<PlayFrame, "caption"> | null): void;
  status(text: string | null): void;
  chapter(index: number, playing: boolean): void;
  /**
   * Where playback is in the story, and the story's length, every
   * frame; and whether it is playing, paused (or waiting to start), or
   * resting at the end of the chapter on screen.
   */
  position(t: number, total: number, state: PlayState): void;
  /** The story's timeline changed: a turn came, went, or got its timing. */
  timeline?(tl: Timeline): void;
  /**
   * A run came to rest at the end of its last chapter, `index`, at
   * `at` on the performance clock: when it ended, which a tick in a
   * hidden page, where frames stop, may learn only later.
   */
  rested?(index: number, at: number): void;
  /** A frame was drawn. */
  drawn?(frame: PlayFrame): void;
  /**
   * Whether playback waits for a voice on its way, a play's first turn
   * or the next turn of a run: not playing, so Play is what a press
   * does (`playNow`).
   */
  waiting?(on: boolean): void;
  /**
   * A part of the player a picture needs did not load (it was tried
   * again first): the view says so. What waited on it is either held,
   * or, for a formula, left out of a picture otherwise drawn whole.
   */
  failed?(message: string): void;
  /**
   * What of turn `beat` this build can't draw as the server committed
   * it, each said for the server's log; empty when it can draw it all.
   * `whole` says it was found by reading the turn, which says it all
   * again whenever the turn changes; otherwise a node failed as drawn,
   * which adds to what the turn already said.
   */
  unable?(beat: string, what: readonly string[], whole: boolean): void;
}

export type PlayState = "playing" | "paused" | "ended";

interface Run {
  index: number;
  /** The chapter the run stops after; extended as new turns arrive. */
  last: number;
  /** The chapter the run started on, and how that one plays. */
  first: number;
  firstMode: PlayMode;
  /** Audio-clock time at which the current chapter's t = 0. */
  origin: number;
  /** Whether "ended" was sent for the current chapter. */
  ended: boolean;
  /** Whether the run holds at a boundary for the next chapter's voice. */
  waiting: boolean;
  /** Whether the user asked the next chapter to play without waiting. */
  now: boolean;
  /** Whether the run holds at a boundary while a control is in hand. */
  handed: boolean;
  /**
   * While a control is in hand, the seconds into its chapter where the
   * run holds (inHand); null while it runs.
   */
  holdAt: number | null;
}

export class Playback {
  readonly player: Player;
  readonly entries: BeatEntry[] = [];
  readonly #narration: Narration;
  readonly #renderer: Renderer;
  /** Pictures asked of the source, by asset key. */
  readonly #requested = new Set<string>();
  readonly #connection: Source;
  readonly #view: PlaybackView;
  #run: Run | null = null;
  #held = -1;
  /** Where a paused chapter stopped; null holds its end. */
  #pausedAt: number | null = null;
  /** The chapter a paused run would have stopped after, to resume to it. */
  #pausedLast = -1;
  /** A play waiting for its first chapter's voice: where it starts and stops. */
  #starting: { from: number; to: number } | null = null;
  /** How the paused chapter was playing, so it resumes the same way. */
  #pausedMode: PlayMode = "alone";
  #overrides: Record<string, number | boolean> = {};
  /**
   * When the user set each of their values, in seconds into the
   * chapter on screen (see `#local`). A value on a param that relaxes
   * drains from then, and a clock the user restarted counts from then.
   * Only the values in `#overrides` are read, so an entry left behind
   * when those are cleared is never used.
   */
  readonly #setAt = new Map<string, number>();
  /**
   * How the user's values a Toggle throws glide there, by param: from
   * where the param stood when thrown, over the glide's seconds, eased.
   * As with `#setAt`, only the values in `#overrides` are read.
   */
  readonly #glides = new Map<string, Glide & { readonly from: number }>();
  /**
   * The course the user's values have set the params that integrate a
   * rate on, made afresh with each value the user sets, and read only
   * while `#overrides` is the object it was made with, in the chapter
   * it was made in.
   */
  #course: {
    readonly overrides: object;
    readonly index: number;
    readonly course: UserCourse;
  } | null = null;
  /**
   * How long the chapters before the one on screen were held at their
   * ends, which their clocks counted, so that a clock carries on from
   * what was last shown instead of jumping back.
   */
  #holds = new Map<number, number>();
  /**
   * When the chapter on screen came to rest at its end, on the
   * performance clock. A held end keeps its clocks running; a pause,
   * which the user asked for, does not.
   */
  #restedAt: number | null = null;
  /**
   * A moment drawn in place of the story's start while playback rests
   * there unplayed: the poster (see `poster`). Anything that plays,
   * seeks or rests elsewhere takes it away.
   */
  #poster: { readonly index: number; readonly t: number } | null = null;
  readonly #lastGood = new Map<string, PlayFrame["marks"]>();
  /**
   * What the picture on screen waits on, once a frame came back pending
   * (a font file, or MathJax itself, still loading): until it settles,
   * no frame is drawn, and what is on screen stays.
   */
  #waitingOn: Promise<unknown> | null = null;
  /**
   * Whether the picture waits on a search (scene's steps.ts) rather than
   * a part still loading. The story goes on meanwhile, its caption and
   * playhead with it; only the picture stays.
   */
  #searching = false;
  /** Called at the end of the next tick that waits on nothing. */
  #onSettled: (() => void)[] = [];
  /** The Tones of the picture last drawn. */
  #tones: NonNullable<PlayFrame["tones"]> = [];
  readonly #reported = new Set<string>();
  /** Turns whose library version this build can't run, and why. */
  readonly #unlinked = new Map<string, string>();
  /** The story's timeline, built again when a turn or its timing changes. */
  #timeline: Timeline | null = null;
  /** The timeline the view was last given. */
  #shown: Timeline | null = null;
  /** The chapter last started, until its "play" has been sent. */
  #announcing: { readonly beat: string; sent: boolean } | null = null;
  /** Whether the session speaks. Set from the server's answer. */
  speech = true;
  /**
   * The lines whose voice is on its way, as `beat/line`, as the server
   * last said (`speaking`): a chapter waits for these, and for no other
   * line without audio, which plays with captions at once.
   */
  #speaking: ReadonlySet<string> = new Set();
  /** Waits for anything a chapter's voice depends on to change. */
  #waits: (() => void)[] = [];
  /** The play whose wait for its voice the view's status shows. */
  #onItsWay: object | null = null;
  /** The play the user asked to begin without waiting for its voice. */
  #now: object | null = null;
  /** What the view was last told of the wait (`waiting`). */
  #toldWaiting = false;
  /**
   * The lines of the chapter playing that began without their audio, as
   * `beat/line`: it plays them with captions to its end, on the timing
   * it began with, even once their audio arrives.
   */
  #silent = new Set<string>();
  /**
   * The timing of lines whose audio arrived while their chapter played
   * them with captions, as `beat/line`: taken once that chapter is
   * left, so the next play of it is voiced.
   */
  readonly #deferred = new Set<string>();
  /** Whether the story can be seen (`visible`). */
  #visible = true;
  /** The animation frame asked for, until it comes. */
  #asked: number | null = null;
  /** While unseen and playing: when the chapter playing ends. */
  #timer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The last chapter a run that starts at chapter `from` plays through,
   * when the story is played from a moment in it. The viewer decides: a
   * view following the session plays to the story's end.
   */
  limit: (from: number) => number = () => this.entries.length - 1;

  constructor(
    player: Player,
    narration: Narration,
    renderer: Renderer,
    connection: Source,
    view: PlaybackView,
  ) {
    this.player = player;
    this.#narration = narration;
    this.#renderer = renderer;
    this.#connection = connection;
    this.#view = view;
    this.#request();
  }

  /**
   * Whether the story can be seen (visibility.ts). While it can't, it
   * draws nothing, works out no frame and asks for none: a picture
   * depends only on its moment, so there is nothing to keep up. Its
   * Tones go quiet, since they follow the picture. A run the person
   * set playing plays on, as a video does, by the audio's clock: its
   * narration sounds, and the one thing scheduled is a timer for the
   * end of the chapter playing, to start the next one's. When it can
   * be seen again, it draws the moment it is at then, at once, and
   * goes on from there.
   */
  get visible(): boolean {
    return this.#visible;
  }

  set visible(visible: boolean) {
    if (visible === this.#visible) {
      return;
    }
    this.#visible = visible;
    if (visible) {
      if (work !== undefined) {
        work.visible = true;
      }
      // Drawn now rather than at the next animation frame: told by the
      // page becoming shown or the stage taking a size, that is before
      // the browser paints, so the first picture it shows is now's.
      this.#follow();
      this.#frame();
      return;
    }
    if (this.#asked !== null) {
      cancelAnimationFrame(this.#asked);
      this.#asked = null;
    }
    this.#narration.quiet();
    this.#follow();
    if (work !== undefined) {
      work.visible = false;
    }
  }

  /** Asks for the next animation frame, while the story can be seen. */
  #request(): void {
    if (this.#visible && this.#asked === null) {
      this.#asked = requestAnimationFrame(() => {
        this.#asked = null;
        this.#frame();
      });
    }
  }

  /** One frame: the moment worked out, drawn and sounded. */
  #frame(): void {
    if (!this.#visible) {
      return;
    }
    if (work !== undefined) {
      work.ticks++;
    }
    this.#tick();
    // The Tones on screen sound with the picture: while a run plays,
    // and at rest only as the user moves them (tones.ts).
    this.#narration.tones(this.#tones, this.#run !== null);
    this.#request();
  }

  /**
   * While the story can't be seen and a run plays, sets the one timer
   * there is: for the end of the chapter playing, or, while the run
   * waits there for the next chapter's voice, for another look soon.
   * Otherwise, clears it.
   */
  #follow(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    const run = this.#run;
    // Held, nothing comes due until the hand lets go.
    if (this.#visible || run?.holdAt !== null) {
      return;
    }
    const left = run.waiting
      ? VOICE_LOOK
      : this.player.duration(run.index, this.#modeOf(run.index)) -
        this.#at(run);
    this.#timer = setTimeout(
      () => {
        this.#timer = null;
        this.#unseen();
      },
      Math.max(0.01, left) * 1000,
    );
  }

  /** The run, unseen, at its chapter's end or past it: on it goes. */
  #unseen(): void {
    const run = this.#run;
    if (this.#visible || run === null) {
      return;
    }
    const mode = this.#modeOf(run.index);
    const t = this.#at(run);
    const duration = this.player.duration(run.index, mode);
    if (t >= duration) {
      this.#past(run, t, duration);
    }
    this.#follow();
  }

  /**
   * Seconds into its chapter a run is: by the audio clock, or where it
   * holds while a control is in hand.
   */
  #at(run: Run): number {
    return run.holdAt ?? this.#narration.now() - run.origin;
  }

  get playing(): boolean {
    return this.#run !== null;
  }

  /**
   * The lines whose voice is on its way, as `beat/line`, as the server
   * says them: as a view opens or catches up, as they change, and as
   * none once the connection is lost, when the view can hear of none.
   * A play waiting for a voice no longer on its way begins at once.
   */
  set speaking(lines: readonly string[]) {
    this.#speaking = new Set(lines);
    this.#wake();
  }

  /**
   * Something a wait for a voice depends on changed outside the
   * playback, as the sound being muted: a play waiting looks again.
   */
  recheck(): void {
    this.#wake();
  }

  /**
   * Whether playback waits for a voice on its way: a play's first turn,
   * or the next turn of a run held at the end of the one before.
   */
  get waitingForVoice(): boolean {
    return this.#onItsWay !== null || this.#run?.waiting === true;
  }

  /**
   * A control taken in hand, or let go: a pointer down on a slider, a
   * switch, a button or a dragged node, or a drawing being turned
   * (controls.ts). While one is in hand the story holds where it is:
   * its narration stops and nothing in its script moves on, so it never
   * moves a param in the hand or takes the control away, while the
   * picture still answers the hand. Let go, it goes on from that moment.
   * It is no pause: the run plays on, so Play/Pause shows as before and
   * Claude hears of nothing, and a play begun while a control is in
   * hand begins held. A run already waiting at a chapter's end, for the
   * next one's voice, waits there until the hand lets go as well.
   */
  inHand(taken: boolean): void {
    const before = this.#inHand;
    this.#inHand = Math.max(0, this.#inHand + (taken ? 1 : -1));
    const run = this.#run;
    if (run === null) {
      return;
    }
    if (before === 0 && this.#inHand > 0 && run.holdAt === null) {
      run.holdAt = this.#narration.now() - run.origin;
      this.#narration.stop();
      this.#follow();
    } else if (before > 0 && this.#inHand === 0 && run.holdAt !== null) {
      run.origin = this.#narration.now() - run.holdAt;
      run.holdAt = null;
      this.#sound(run);
      this.#follow();
    }
  }

  /** How many controls are in hand now (inHand). */
  #inHand = 0;

  /**
   * The user pressed Play while playback waits for a voice: the turn
   * plays at once, with captions for the lines still without audio, on
   * the timing it has now. Their voice, once it arrives, plays the next
   * time the turn plays. Nothing else ends the wait early.
   */
  playNow(): void {
    if (this.#onItsWay !== null) {
      this.#now = this.#onItsWay;
      this.#wake();
    } else if (this.#run?.waiting === true) {
      this.#run.now = true;
      // At once, as a frame would find it, seen or not.
      this.#unseen();
      this.#tellWaiting();
    }
  }

  /** Tells the view whether playback waits for a voice, when that changed. */
  #tellWaiting(): void {
    const on = this.waitingForVoice;
    if (on !== this.#toldWaiting) {
      this.#toldWaiting = on;
      this.#view.waiting?.(on);
    }
  }

  /** Takes the timing put off while a chapter played its lines silent. */
  #settleTiming(): void {
    if (this.#deferred.size === 0) {
      return;
    }
    const keys = [...this.#deferred];
    this.#deferred.clear();
    for (const k of keys) {
      const [beat = "", line = ""] = k.split("/");
      // No longer played silent, so timing takes it.
      this.#silent.delete(k);
      this.timing(beat, line);
    }
  }

  /**
   * Whether line `lineId` of turn `beat` plays now with captions only:
   * it has no audio, or its chapter began playing before it had.
   */
  captionsOnly(beat: string, lineId: string): boolean {
    const line = this.entries
      .find((e) => e.id === beat)
      ?.lines.find((l) => l.id === lineId);
    return line?.audio === undefined || this.#silent.has(`${beat}/${lineId}`);
  }

  /** Resolves once a chapter's voice may have changed. */
  #changed(): Promise<void> {
    return new Promise((r) => this.#waits.push(r));
  }

  #wake(): void {
    for (const w of this.#waits.splice(0)) {
      w();
    }
  }

  /**
   * Whether a line of chapter `index` has no audio while its voice is
   * on its way.
   */
  #coming(index: number): boolean {
    const entry = this.entries[index];
    return (
      entry?.lines.some(
        (l) =>
          l.audio === undefined && this.#speaking.has(`${entry.id}/${l.id}`),
      ) === true
    );
  }

  /** Stopped part-way through a chapter, to resume. */
  get paused(): boolean {
    return this.#run === null && this.#held >= 0 && this.#pausedAt !== null;
  }

  /**
   * Lets the run playing (or paused) carry on through chapter `to`, after
   * the chapters it would have played. False when nothing is under way.
   */
  extend(to: number): boolean {
    if (this.#starting !== null) {
      this.#starting.to = Math.max(this.#starting.to, to);
      return true;
    }
    if (this.#run !== null) {
      this.#run.last = Math.max(this.#run.last, to);
      return true;
    }
    if (this.paused) {
      this.#pausedLast = Math.max(this.#pausedLast, this.#held, to);
      return true;
    }
    return false;
  }

  /** The chapter on screen: playing, or held. */
  get current(): number {
    return this.#run?.index ?? this.#held;
  }

  /**
   * Where the playhead is: `t` seconds into a chapter, as a pause keeps
   * it and `play` and `cue` take it, or a chapter's end. Before the
   * first chapter, the end of chapter -1.
   */
  get head(): { turn: number; t: number; end: boolean } {
    const run = this.#run;
    if (run !== null) {
      return {
        turn: run.index,
        t: Math.max(0, this.#at(run)),
        end: false,
      };
    }
    if (this.#held < 0) {
      return { turn: -1, t: 0, end: true };
    }
    return this.#pausedAt === null
      ? { turn: this.#held, t: 0, end: true }
      : { turn: this.#held, t: this.#pausedAt, end: false };
  }

  add(entry: BeatEntry, library: LibraryVersion | undefined): void {
    // A new turn is a need for any part that failed to load: a
    // script's fonts, MathJax.
    this.player.retryFailed();
    this.#timeline = null;
    this.entries.push(entry);
    this.#pictures(entry);
    this.#drawings(entry, library);
    this.player.push({
      id: entry.id,
      beat: entry.beat,
      library: this.#library(entry.id, library),
      ...(entry.audience === undefined ? {} : { audience: entry.audience }),
    });
    for (const line of entry.lines) {
      this.timing(entry.id, line.id);
    }
    this.#check(this.entries.length - 1);
  }

  /**
   * The components a turn draws with. A version whose code this build
   * can't run, as code compiled against a newer kit may be, leaves the
   * turn the standard components alone: its own nodes aren't drawn,
   * and the turn says why (`#check`).
   */
  #library(beat: string, version: LibraryVersion | undefined): Library {
    try {
      this.#unlinked.delete(beat);
      return libraryFor(version);
    } catch (err) {
      this.#unlinked.set(
        beat,
        `library v${version?.version ?? 0}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return libraryFor(undefined);
    }
  }

  /**
   * Starts loading the code of the drawings a turn needs, so it comes
   * while the story loads rather than when each is first drawn. A
   * failure is no one's to hear yet: the picture that draws one asks
   * for it again, and waits.
   */
  #drawings(entry: BeatEntry, library: LibraryVersion | undefined): void {
    loadComponents(
      drawingsOf(
        {
          beats: [entry.beat],
          libraries: library === undefined ? [] : [library],
        },
        lazyNames(),
      ),
    ).catch(() => undefined);
  }

  /**
   * Says what of chapter `index` this build can't draw, if anything.
   * What props a drawing takes is known once its code has loaded, so
   * then it is said again, whole.
   */
  #check(index: number): void {
    const entry = this.entries[index];
    if (entry === undefined) {
      return;
    }
    const { folded, library } = this.player.folded(index);
    const unlinked = this.#unlinked.get(entry.id);
    const waiting = new Set(lazyNames());
    for (const name of loadedNames()) {
      waiting.delete(name);
    }
    const uses = Object.entries(entry.standardProps ?? {});
    const unread = uses.flatMap(([name]) => (waiting.has(name) ? [name] : []));
    this.#view.unable?.(
      entry.id,
      [
        ...(unlinked === undefined ? [] : [unlinked]),
        ...cannotDraw(
          folded,
          library,
          Object.fromEntries(uses.filter(([name]) => !waiting.has(name))),
        ),
      ],
      true,
    );
    if (unread.length > 0) {
      loadComponents(unread).then(
        () => {
          // Of the turn as it is then, if it is still the story's.
          if (this.entries.includes(entry)) {
            this.#check(this.entries.indexOf(entry));
          }
        },
        // The picture that draws one says that it did not load.
        () => undefined,
      );
    }
  }

  /**
   * Takes the pictures a beat carries: the player draws their frames
   * at once, and each picture shows once its source has it. A session
   * never loses a picture, so the tables only grow.
   */
  #pictures(entry: BeatEntry): void {
    this.#assets(entry);
    if (entry.images === undefined) {
      return;
    }
    this.player.images = { ...this.player.images, ...entry.images };
    for (const { key } of Object.values(entry.images)) {
      if (this.#requested.has(key)) {
        continue;
      }
      this.#requested.add(key);
      this.#connection.image(key).then(
        (href) => this.#renderer.image(key, href),
        (err: unknown) =>
          this.#connection.report(
            `picture ${key} could not be loaded: ${err instanceof Error ? err.message : String(err)}`,
          ),
      );
    }
  }

  /**
   * Takes the versions of the assets a beat carries, as the anatomy
   * figures, and starts fetching those it draws, so they come while
   * the story loads rather than one by one as it plays. A story's pins
   * only grow, or all change together (core's "newest"), so the latest
   * table stands for every beat.
   */
  #assets(entry: BeatEntry): void {
    if (entry.assets === undefined) {
      return;
    }
    this.player.assets = { ...this.player.assets, ...entry.assets };
    for (const name of assetNames(entry.beat)) {
      const pin = entry.assets[name];
      if (pin !== undefined) {
        void preloadAsset(name, pin.version);
      }
    }
  }

  /** Applies a line's real timing, once it is known. */
  timing(beat: string, lineId: string): void {
    const entry = this.entries.find((e) => e.id === beat);
    const line = entry?.lines.find((l) => l.id === lineId);
    const k = `${beat}/${lineId}`;
    // The chapter under way: playing, or paused part-way to resume.
    const playing = this.#run?.index ?? (this.paused ? this.#held : -1);
    if (
      line?.alignment !== undefined &&
      this.#silent.has(k) &&
      this.entries[playing]?.id === beat
    ) {
      // Its chapter plays it with captions, on the timing it began with:
      // a voice joining part-way would move everything after it.
      this.#deferred.add(k);
      if (line.audio !== undefined) {
        void this.#narration.load(line.audio);
      }
      this.#wake();
      return;
    }
    this.#deferred.delete(k);
    this.#silent.delete(k);
    if (line?.alignment !== undefined) {
      this.#timeline = null;
      this.player.setTiming(
        beat,
        lineId,
        timingFromAlignment(line.text, line.alignment),
      );
      if (line.audio !== undefined) {
        void this.#narration.load(line.audio);
      }
    }
    this.#wake();
  }

  /**
   * Rests at a chapter's moment `at`, its first by default, ready to
   * play: a turn waiting for sound shows where it will begin, a view
   * opening where the user paused shows that moment, and the play button
   * goes on from there.
   */
  cue(index: number, at = 0): void {
    this.#settleTiming();
    this.#stop();
    this.#held = index;
    this.#pausedAt = at;
    this.#pausedLast = index;
    this.#pausedMode = "alone";
    this.#overrides = {};
    this.#view.chapter(index, false);
    this.#view.caption(null);
  }

  /**
   * Rests at chapter `first`'s start, ready to play through chapter
   * `last`, and shows the moment that stands for them meanwhile: chapter
   * `index` at `t` seconds into it, played alone. The scrubber reads the
   * start, where play begins, as a video's does under its poster image.
   */
  poster(index: number, t: number, first: number, last: number): void {
    this.cue(first);
    this.#pausedLast = last;
    this.#poster = { index, t };
  }

  /**
   * Puts new versions of turns in place: a turn Claude replaced, and
   * any later turn whose components changed with it. The player folds
   * every chapter after the earliest of them again, so a chapter that
   * follows an edit starts from what the edit leaves.
   *
   * On screen, the playhead stays where it is: a replaced chapter that
   * is playing plays on in its new version from the same moment, one
   * paused stays paused there, and one resting at its end shows its new
   * end. Anything else carries on as it was.
   *
   * Returns the earliest turn whose content changed, and whether the
   * view was resting at some chapter's end.
   */
  replace(
    changes: readonly {
      entry: BeatEntry;
      library: LibraryVersion | undefined;
    }[],
  ): { edited: number | null; idle: boolean } {
    let edited: number | null = null;
    const chapters: Chapter[] = [];
    for (const { entry, library } of changes) {
      const i = this.entries.findIndex((e) => e.id === entry.id);
      if (i < 0) {
        continue;
      }
      if (this.entries[i]!.committed !== entry.committed) {
        edited = Math.min(edited ?? i, i);
      }
      this.entries[i] = entry;
      this.#pictures(entry);
      this.#drawings(entry, library);
      chapters.push({
        id: entry.id,
        beat: entry.beat,
        library: this.#library(entry.id, library),
        ...(entry.audience === undefined ? {} : { audience: entry.audience }),
      });
    }
    if (chapters.length > 0) {
      this.#timeline = null;
      this.player.replace(chapters);
      for (const { entry } of changes) {
        for (const line of entry.lines) {
          this.timing(entry.id, line.id);
        }
      }
      // Every turn from the first replaced on is folded again, from
      // where the one before it now ends.
      const from = Math.min(
        ...chapters.map((c) => this.entries.findIndex((e) => e.id === c.id)),
      );
      for (let i = from; i < this.entries.length; i++) {
        this.#check(i);
      }
    }
    // A play still waiting for its voice reads the new version when it
    // begins, so it needs nothing here.
    if (edited === null || this.#starting !== null) {
      return { edited, idle: false };
    }
    const run = this.#run;
    if (run !== null) {
      if (run.index === edited) {
        // The user never loses their place: the new version plays on
        // from the same moment, or its end if it is shorter.
        const mode = this.#modeOf(edited);
        const t = Math.min(
          Math.max(0, this.#at(run)),
          this.player.duration(edited, mode),
        );
        const last = run.last;
        this.#stop();
        this.#overrides = {};
        this.#begin(edited, last, t, mode);
      }
      return { edited, idle: false };
    }
    if (this.#held === edited) {
      // The user's values were set on the old version; the new one
      // shows as its script says, as a chapter does when it starts.
      this.#overrides = {};
    }
    if (this.paused) {
      if (this.#held === edited && this.#pausedAt !== null) {
        // Paused at the same moment of the new version, within it.
        this.#pausedAt = Math.min(
          this.#pausedAt,
          this.player.duration(edited, "alone"),
        );
      }
      return { edited, idle: false };
    }
    return { edited, idle: this.#held >= 0 };
  }

  /**
   * Takes away the last turn. A view showing it shows the end of the
   * turn before it instead, or nothing if there is none, and a run that
   * would have played on into it stops before it.
   */
  removeLast(id: string): void {
    const index = this.entries.length - 1;
    if (index < 0 || this.entries[index]!.id !== id) {
      return;
    }
    const starting = this.#starting;
    let onScreen = this.current === index;
    if (starting !== null) {
      if (starting.from >= index) {
        // Superseded: the play sees this when its wait ends, and stops.
        this.#starting = null;
        onScreen = true;
      } else {
        starting.to = Math.min(starting.to, index - 1);
      }
    }
    if (this.#run !== null) {
      this.#run.last = Math.min(this.#run.last, index - 1);
    }
    this.#pausedLast = Math.min(this.#pausedLast, index - 1);
    this.#timeline = null;
    this.entries.pop();
    this.player.pop();
    this.#wake();
    if (onScreen) {
      if (index > 0) {
        this.#rest(index - 1);
      } else {
        this.blank();
      }
    }
  }

  /** Shows nothing, as before the first turn. */
  blank(): void {
    this.#stop();
    this.#held = -1;
    this.#pausedAt = null;
    this.#restedAt = null;
    this.#overrides = {};
    this.#holds = new Map();
    this.#renderer.draw([], { center: [0, 0], zoom: 1, rotate: 0 });
    this.#tones = [];
    this.#view.caption(null);
    this.#view.chapter(-1, false);
  }

  /** Shows a chapter's end, with only its clocks moving. */
  hold(index: number): void {
    this.#settleTiming();
    this.#overrides = {};
    this.#holds = new Map();
    this.#rest(index);
  }

  /**
   * Comes to rest at a chapter's end. The user's values and the holds
   * are kept, so a run that ends doesn't snap back what the user moved,
   * and a clock keeps counting on from where it was.
   */
  #rest(index: number): void {
    this.#stop();
    this.#held = index;
    this.#pausedAt = null;
    this.#restedAt = performance.now();
    this.#view.chapter(index, false);
    this.#view.caption(null);
  }

  /** The seconds the chapter on screen has rested at its end. */
  #rested(): number {
    return this.#restedAt === null
      ? 0
      : (performance.now() - this.#restedAt) / 1000;
  }

  /** The holds, with the rest of the chapter on screen so far. */
  #holdsNow(): Holds {
    return this.#restedAt === null
      ? this.#holds
      : new Map(this.#holds).set(this.#held, this.#rested());
  }

  /**
   * Plays from chapter `from` through `to`, straight through when they
   * differ, starting `at` seconds into `from`.
   */
  async play(from: number, to: number = from, at = 0): Promise<void> {
    // Played again, a turn plays the voice it went without.
    this.#settleTiming();
    // The turn after the one resting at its end follows on from it, so
    // its clocks carry on from what was shown; any other play starts
    // them afresh. Decided now, since the state changes below.
    const prior = this.#held;
    const follows =
      at === 0 &&
      from === prior + 1 &&
      this.#run === null &&
      this.#pausedAt === null &&
      this.#restedAt !== null;
    this.#stop();
    this.#overrides = {};
    this.#pausedAt = null;
    // Under way while it waits for its voice: a turn arriving meanwhile
    // extends it, and a later play supersedes it.
    const starting = { from, to };
    this.#starting = starting;
    // While it waits for its voice, the turn rests where it will begin,
    // so the picture and the scrubber show its start, not its end.
    this.#held = from;
    this.#pausedAt = at;
    this.#pausedMode = "alone";
    this.#view.chapter(from, false);
    if (at === 0) {
      await this.#awaitNarration(from, starting);
    }
    if (this.#starting !== starting) {
      return;
    }
    this.#starting = null;
    // The rest goes on while the voice is awaited, and counts too.
    if (follows) {
      this.#holds.set(prior, this.#rested());
    } else {
      this.#holds = new Map();
    }
    this.#begin(from, starting.to, at);
  }

  #begin(
    from: number,
    to: number,
    at: number,
    firstMode: PlayMode = from === to ? "alone" : "sequence",
  ): void {
    this.#poster = null;
    this.#restedAt = null;
    this.#run = {
      index: from,
      last: to,
      first: from,
      firstMode,
      origin: this.#narration.now() - at,
      ended: false,
      waiting: false,
      handed: false,
      now: false,
      // A control still in hand holds a play begun meanwhile, as a seek
      // its slider scrubs to, from the start (inHand).
      holdAt: this.#inHand > 0 ? at : null,
    };
    this.#startChapter();
  }

  /**
   * Pauses the chapter playing. Claude hears of a pause the user asked
   * for; not of one the viewer made itself, as when sound was cut off.
   */
  pause(byUser = true): void {
    const run = this.#run;
    const starting = this.#starting;
    if (run === null && starting !== null) {
      // A play still waiting for its voice never begins: it rests where
      // it would have begun, which `play` showed, to go on from there.
      this.#starting = null;
      this.#wake();
      this.#pausedLast = starting.to;
      this.#view.chapter(this.#held, false);
      if (byUser) {
        this.#connection.send({
          kind: "pause",
          beat: this.entries[this.#held]!.id,
        });
      }
      return;
    }
    if (run !== null) {
      this.#pausedAt = this.#at(run);
      this.#pausedLast = run.last;
      this.#pausedMode = this.#modeOf(run.index);
      this.#stop();
      this.#held = run.index;
      this.#view.chapter(run.index, false);
      if (byUser) {
        this.#connection.send({
          kind: "pause",
          beat: this.entries[run.index]!.id,
        });
      }
    }
  }

  /** Resumes a paused chapter, or plays a held one again from its start. */
  resume(): void {
    // A play waiting for its voice is superseded: the user wants it now,
    // through every turn it was to play.
    const pending = this.#starting?.to ?? -1;
    this.#starting = null;
    this.#wake();
    if (this.#run !== null || this.#held < 0) {
      return;
    }
    const paused = this.#pausedAt !== null;
    const at = this.#pausedAt ?? 0;
    const last = Math.max(
      paused ? Math.max(this.#held, this.#pausedLast) : this.#held,
      pending,
    );
    this.#pausedAt = null;
    if (!paused) {
      // Played again from its start: the script's values, not the user's.
      // The holds before it stay, so its clocks read as on its first play.
      this.#overrides = {};
    }
    this.#begin(this.#held, last, at, paused ? this.#pausedMode : "alone");
  }

  /**
   * The story's timeline: every turn end to end, as they play in
   * sequence.
   */
  timeline(): Timeline {
    this.#timeline ??= storyTimeline(this.player);
    return this.#timeline;
  }

  /**
   * Moves to story time `t`: the moment of whichever turn plays then,
   * in sequence, so a moment in a scene cut shows the cut. Playing, it
   * plays on from there through the story (as far as `limit` says);
   * paused or at rest, it rests there. The story's very end rests at
   * the last turn's end, where the play button replays.
   */
  seek(t: number): void {
    this.#settleTiming();
    const tl = this.timeline();
    const { index, offset } = locate(tl, t);
    if (index < 0 || (this.#held < 0 && this.#run === null)) {
      return;
    }
    const playing = this.#run !== null || this.#starting !== null;
    this.#poster = null;
    if (index !== this.current) {
      // Another turn's script takes the params back from the user, and
      // its clocks start afresh, as when it is played from the menu.
      this.#overrides = {};
      this.#holds = new Map();
    }
    const last = Math.max(index, this.limit(index));
    if (t >= tl.total) {
      this.#rest(index);
      return;
    }
    if (playing) {
      this.#stop();
      this.#begin(index, last, offset, "sequence");
      return;
    }
    this.#leaveSearch();
    this.#held = index;
    this.#restedAt = null;
    this.#pausedAt = offset;
    this.#pausedLast = last;
    this.#pausedMode = "sequence";
    this.#view.chapter(index, false);
  }

  /**
   * Where a node's anchor would be, in scene space, at the moment on
   * screen, for each value of a param, the user's other values kept: the
   * path a dragged node follows.
   */
  trace(
    node: string,
    anchor: string,
    param: string,
    values: readonly number[],
  ): (Vec | null)[] {
    const poster = this.#poster;
    if (poster !== null) {
      const user = this.#user(poster.index, poster.t);
      return values.map((v) =>
        this.#traced(node, anchor, () =>
          this.player.frame(
            poster.index,
            poster.t,
            "alone",
            { ...user.params, [param]: v },
            undefined,
            user.readings,
          ),
        ),
      );
    }
    const index = this.current;
    const local = this.#local();
    if (index < 0 || local === null) {
      return values.map(() => null);
    }
    const run = this.#run;
    const mode = this.#modeOf(index);
    const t = run !== null ? this.#at(run) : this.#pausedAt;
    const holds = this.#holdsNow();
    const user = this.#user(index, local);
    return values.map((v) => {
      const params = { ...user.params, [param]: v };
      return this.#traced(node, anchor, () =>
        t === null
          ? this.player.end(index, params, holds, user.readings)
          : this.player.frame(index, t, mode, params, holds, user.readings),
      );
    });
  }

  /**
   * Where an anchor is in a picture no one will see. What must be
   * searched for, where labels stand, is left out: it places no figure,
   * and to search at every value of a param would hold the page for as
   * many searches.
   */
  #traced(node: string, anchor: string, draw: () => PlayFrame): Vec | null {
    const f = this.player.without(draw);
    return f.nodes.get(node)?.anchors[anchor] ?? null;
  }

  /**
   * Where in the story a control asks to go when it sets `name` to
   * `value`, for a param that scrubs the story: the moment the param
   * first stands at that value, within the stretch the control is on
   * screen for, when the control is a node's. Null for any other param,
   * which the user's value sets instead (`setParam`).
   */
  scrub(name: string, value: number, node?: string): number | null {
    const index = this.current;
    if (index < 0) {
      return null;
    }
    const player = this.player;
    const tl = this.timeline();
    const scrubbed: Scrubbed = {
      scrubs: (i) => player.scrubs(i, name),
      value: (i, t) => player.valueAt(i, name, t) ?? Number.NaN,
      ...(node === undefined ? {} : { shown: (i) => player.shown(i, node) }),
    };
    const within = reach(tl, index, scrubbed);
    return within === null ? null : reaching(tl, scrubbed, value, within);
  }

  /** The length of the chapter on screen, in the mode it plays in. */
  duration(index: number = this.current): number {
    return index < 0 ? 0 : this.player.duration(index, this.#modeOf(index));
  }

  /**
   * A param moved by the user. The scene answers at once and playback goes
   * on: the user's value holds over the script's until the next chapter
   * starts, whose script takes over again.
   */
  setParam(name: string, value: number | boolean, glide?: Glide): void {
    const index = this.current;
    const local = this.#local() ?? 0;
    // Where the params that integrate a rate stand now, on the course
    // they have run so far, so they carry on from there at the rate the
    // new value gives, never jumping.
    const from = index < 0 ? {} : this.#integrals(index, local);
    // A glide sets out from where the param stands now: the user's
    // value, or the script's.
    const start =
      glide !== undefined && glide.seconds > 0 && index >= 0
        ? this.#standing(index, name, local)
        : undefined;
    this.#overrides = { ...this.#overrides, [name]: value };
    this.#setAt.set(name, local);
    if (start !== undefined && typeof value === "number") {
      this.#glides.set(name, { ...glide!, from: start });
    } else {
      this.#glides.delete(name);
    }
    this.#course =
      index < 0 || Object.keys(from).length === 0
        ? null
        : {
            overrides: this.#overrides,
            index,
            course: this.#courseFrom(index, local, from),
          };
  }

  /** The value the user last set param `name` to, while it holds. */
  held(name: string): number | boolean | undefined {
    return this.#overrides[name];
  }

  /**
   * The value the user would see param `name` at, `local` seconds into
   * chapter `index`: theirs, or the script's, drained where it drains.
   */
  #standing(index: number, name: string, local: number): number | undefined {
    const mine = this.#user(index, local, false).params?.[name];
    if (typeof mine === "number") {
      return mine;
    }
    const level = this.player.levels(index, local, this.#holdsNow())[name];
    return level ?? this.player.valueAt(index, name, local);
  }

  /**
   * Where each param of chapter `index` that integrates a rate stands
   * `local` seconds into it: on the user's course while their values
   * hold, otherwise as the script runs.
   */
  #integrals(index: number, local: number): Record<string, number> {
    const out: Record<string, number> = {};
    const holds = this.#holdsNow();
    const course = this.#courseOf(index);
    for (const [name, def] of Object.entries(this.player.params(index))) {
      if (integrandOf(def) !== undefined) {
        out[name] = this.player.integral(index, name, local, holds, course);
      }
    }
    return out;
  }

  /** The user's course through chapter `index`, while their values hold. */
  #courseOf(index: number): UserCourse | undefined {
    const c = this.#course;
    return c !== null && c.overrides === this.#overrides && c.index === index
      ? c.course
      : undefined;
  }

  /**
   * The course the user's values set from `local` seconds into chapter
   * `index` on, the params that integrate a rate standing at `from`
   * then: their values at each moment after, and where those change
   * course, when each was set and when a glide lands.
   */
  #courseFrom(
    index: number,
    local: number,
    from: Record<string, number>,
  ): UserCourse {
    const cuts: number[] = [];
    let continuous = false;
    const defs = this.player.params(index);
    for (const name of Object.keys(this.#overrides)) {
      const at = this.#setAt.get(name) ?? local;
      cuts.push(at);
      const glide = this.#glides.get(name);
      if (glide !== undefined) {
        cuts.push(at + glide.seconds);
      } else if (relaxOf(defs[name]) !== undefined || isClock(defs[name])) {
        continuous = true;
      }
    }
    return {
      at: local,
      from,
      cuts,
      continuous,
      values: (t) => {
        const user = this.#user(index, t, false);
        return { ...user.params, ...user.readings };
      },
    };
  }

  /**
   * Seconds into the chapter on screen, counted as the player counts a
   * chapter played alone: past any scene cut, and on past its end for
   * as long as it has rested there. So the time runs on unbroken from
   * a run into the rest it ends in, and stands still while paused.
   */
  #local(): number | null {
    if (this.#poster !== null) {
      return this.#poster.t;
    }
    const index = this.current;
    if (index < 0) {
      return null;
    }
    const run = this.#run;
    if (run !== null) {
      return this.#at(run) - this.#cutOf(index);
    }
    if (this.#pausedAt !== null) {
      return this.#pausedAt - this.#cutOf(index);
    }
    return this.player.schedule(index).duration + this.#rested();
  }

  /** How long the scene cut before a chapter runs, as it plays now. */
  #cutOf(index: number): number {
    return (
      this.player.duration(index, this.#modeOf(index)) -
      this.player.duration(index, "alone")
    );
  }

  /**
   * The user's values as the player takes them, at `local` seconds into
   * chapter `index` (as `#local` counts). A value on a param that
   * relaxes has drained since the user set it, and a clock the user
   * restarted reads the seconds since, as a reading, since nothing
   * else the user sets holds a clock. A value a Toggle glides to is on
   * its way there. And while the user's values hold, the params that
   * integrate a rate read as integrated on the user's course, as
   * readings too, unless `integrals` is false, for the course itself.
   */
  #user(
    index: number,
    local: number,
    integrals = true,
  ): {
    params: Record<string, number | boolean> | undefined;
    readings: Record<string, number> | undefined;
  } {
    const names = Object.keys(this.#overrides);
    if (names.length === 0) {
      return { params: undefined, readings: undefined };
    }
    const defs = this.player.params(index);
    const params: Record<string, number | boolean> = {};
    const readings: Record<string, number> = {};
    for (const name of names) {
      const value = this.#overrides[name]!;
      const def = defs[name];
      const since = local - (this.#setAt.get(name) ?? local);
      const relax = relaxOf(def);
      const glide = this.#glides.get(name);
      if (isClock(def)) {
        readings[name] = (typeof value === "number" ? value : 0) + since;
      } else if (glide !== undefined && typeof value === "number") {
        params[name] = lerp(
          glide.from,
          value,
          ease(glide.ease, since / glide.seconds),
        );
      } else if (relax !== undefined && typeof value === "number") {
        params[name] = relaxed(value, relax, since);
      } else {
        params[name] = value;
      }
    }
    const course = integrals ? this.#courseOf(index) : undefined;
    if (course !== undefined) {
      const holds = this.#holdsNow();
      for (const name of Object.keys(course.from)) {
        readings[name] = this.player.integral(
          index,
          name,
          local,
          holds,
          course,
        );
      }
    }
    return {
      params: Object.keys(params).length > 0 ? params : undefined,
      readings: Object.keys(readings).length > 0 ? readings : undefined,
    };
  }

  /**
   * How a chapter plays: within a run, every chapter after the first plays
   * in sequence, opening with the cut from the one before; the first plays
   * as the run began it. Anything else, alone.
   */
  #modeOf(index: number): PlayMode {
    const run = this.#run;
    if (run?.index !== index || index === 0) {
      return run === null && this.paused && index === this.#held
        ? this.#pausedMode
        : "alone";
    }
    return index === run.first ? run.firstMode : "sequence";
  }

  /** Whether a chapter's narration is in hand, or is not coming. */
  /**
   * Whether chapter `index` may play now as it will sound: none of its
   * lines is on its way, and the audio of those that have it is in hand
   * or failed for good. A line without audio that is not on its way,
   * never voiced, held back or failed, plays with captions.
   */
  #voiced(index: number): boolean {
    if (this.#quiet(index)) {
      return true;
    }
    return !this.#coming(index) && this.#narration.settled(this.#keys(index));
  }

  /** Whether chapter `index` has no voice to wait for at all. */
  #quiet(index: number): boolean {
    const entry = this.entries[index];
    return (
      entry === undefined ||
      entry.lines.length === 0 ||
      this.#narration.muted ||
      !this.speech
    );
  }

  /** The audio keys of chapter `index`'s lines that have audio. */
  #keys(index: number): string[] {
    return (this.entries[index]?.lines ?? []).flatMap((l) =>
      l.audio === undefined ? [] : [l.audio],
    );
  }

  #startChapter(): void {
    const run = this.#run!;
    const entry = this.entries[run.index]!;
    // Lines without audio as it begins play with captions to its end,
    // and so do lines whose timing was put off when their audio came
    // while it played them so (#deferred), until it is left.
    this.#silent = new Set(
      entry.lines
        .filter(
          (l) =>
            l.audio === undefined || this.#deferred.has(`${entry.id}/${l.id}`),
        )
        .map((l) => `${entry.id}/${l.id}`),
    );
    this.#announcing = { beat: entry.id, sent: false };
    if (run.holdAt === null) {
      this.#sound(run);
    } else {
      // Begun held, it sounds once the hand lets go; Claude hears it
      // began now, as it did, before how it sounds is known.
      this.#announce(this.#announcing, null);
    }
    this.#view.chapter(run.index, true);
    // Unseen, the chapter's end is the next thing to do.
    this.#follow();
  }

  /**
   * Sounds the run's chapter from where it is: its lines and notes on
   * the audio clock from the run's origin, those under way part-way
   * through. Its "play" goes to Claude once this is known, the first
   * time only.
   */
  #sound(run: Run): void {
    const entry = this.entries[run.index]!;
    const mode = this.#modeOf(run.index);
    const cut =
      mode === "sequence" && this.player.opens(run.index)
        ? this.player.duration(run.index, "sequence") -
          this.player.duration(run.index, "alone")
        : 0;
    const sched = this.player.schedule(run.index);
    const note = this.#announcing ?? { beat: entry.id, sent: true };
    // Whether the narration sounds is known once its lines are
    // scheduled, and goes with the "play" Claude hears of, so it can
    // tell the user why a turn was silent. A session without speech
    // has nothing to report.
    const voiced = this.speech && entry.lines.length > 0;
    this.#narration
      .play(
        sched.lines.map((l) => ({
          start: l.start + cut,
          end: l.end + cut,
          audio: this.#silent.has(`${entry.id}/${l.id}`)
            ? undefined
            : entry.lines.find((x) => x.id === l.id)?.audio,
        })),
        run.origin,
        // The turn's notes, on the same clock as its lines.
        this.player.notes(run.index).map((n) => ({
          ...n,
          start: n.start + cut,
          end: n.end + cut,
        })),
      )
      .then(
        (sounding) => this.#announce(note, voiced ? (sounding ?? null) : null),
        () => this.#announce(note, null),
      );
  }

  /**
   * The chapter playing, begun in silence, has taken up its sound: Claude
   * hears of its play again, now with sound.
   */
  heard(): void {
    const run = this.#run;
    if (run !== null) {
      this.#announce(
        { beat: this.entries[run.index]!.id, sent: false },
        { sound: "on" },
      );
    }
  }

  /** Sends a chapter's "play", once, with how it sounded where known. */
  #announce(
    note: { readonly beat: string; sent: boolean },
    sounding: Sounding | null,
  ): void {
    if (note.sent) {
      return;
    }
    note.sent = true;
    this.#connection.send({
      kind: "play",
      beat: note.beat,
      ...(sounding === null ? {} : { sound: sounding.sound }),
      ...(sounding?.why === undefined ? {} : { message: sounding.why }),
    });
  }

  /**
   * Waits, before play `starting` begins chapter `index`, for the
   * voice of each line the server says is on its way, however long it
   * takes, then for the audio in hand to load. It ends at once when the
   * server says a line is no longer on its way (held back, or failed),
   * or the connection is lost, which leaves that line to its captions;
   * and when the play is superseded. The turn is read afresh each time,
   * since it may be replaced or removed while it waits.
   */
  async #awaitNarration(index: number, starting: object): Promise<void> {
    const waiting = () => this.#starting === starting && !this.#quiet(index);
    while (waiting() && this.#now !== starting && this.#coming(index)) {
      this.#onItsWay = starting;
      this.#view.status(ON_ITS_WAY);
      this.#tellWaiting();
      await this.#changed();
    }
    if (waiting() && this.#now !== starting) {
      await this.#narration.ready(this.#keys(index));
    }
    if (this.#onItsWay === starting) {
      this.#onItsWay = null;
      this.#view.status(null);
      this.#tellWaiting();
    }
    if (this.#now === starting) {
      this.#now = null;
    }
  }

  /**
   * The playhead goes elsewhere: a picture waiting on a search is not
   * the one to show next.
   */
  #leaveSearch(): void {
    if (this.#searching) {
      this.#searching = false;
      this.#waitingOn = null;
    }
  }

  #stop(): void {
    this.#leaveSearch();
    this.#poster = null;
    this.#starting = null;
    // A play waiting for its voice sees it is superseded.
    this.#wake();
    this.#narration.stop();
    if (this.#run !== null) {
      this.#held = this.#run.index;
    }
    this.#run = null;
    this.#follow();
    this.#tellWaiting();
  }

  /**
   * A run at `t`, at or past the end of its chapter, `duration` long:
   * it says the chapter ended, once, then goes on to the next chapter,
   * or comes to rest at its last. True while it holds at the end for
   * the next chapter's voice instead, when a frame shown holds there.
   */
  #past(run: Run, t: number, duration: number): boolean {
    if (!run.ended) {
      run.ended = true;
      // Its "play" goes first, even when its sound is not yet known.
      if (this.#announcing !== null) {
        this.#announce(this.#announcing, null);
      }
      this.#connection.send({
        kind: "ended",
        beat: this.entries[run.index]!.id,
      });
    }
    if (run.index < run.last) {
      // A control in hand is never taken from it: the next chapter waits
      // for it to be let go (inHand).
      if (this.#inHand > 0) {
        run.handed = true;
        return true;
      }
      // A turn that just arrived may still be getting its voice: hold
      // the last frame while the server says it is on its way, rather
      // than play it silent.
      if (!run.now && !this.#voiced(run.index + 1)) {
        run.waiting = true;
        this.#view.status(ON_ITS_WAY);
        this.#tellWaiting();
        return true;
      }
      // Leaving the chapter: the voice it played without plays next time.
      this.#settleTiming();
      const waited = run.waiting || run.handed;
      if (run.waiting) {
        this.#view.status(null);
      }
      if (waited) {
        // The clocks ran on through the wait; the next chapter
        // carries on from there.
        this.#holds.set(run.index, t - duration);
      }
      run.index++;
      // The next chapter's script takes the params back from the user.
      this.#overrides = {};
      run.origin = waited ? this.#narration.now() : run.origin + duration;
      run.ended = false;
      run.waiting = false;
      run.handed = false;
      run.now = false;
      this.#tellWaiting();
      this.#startChapter();
      return false;
    }
    this.#settleTiming();
    this.#rest(run.index);
    // Rested from the moment it ended, not from this tick, which can
    // come late.
    this.#restedAt = performance.now() - (t - duration) * 1000;
    const tl = this.timeline();
    this.#view.position(tl.spans[run.index]!.end, tl.total, "ended");
    this.#view.rested?.(run.index, this.#restedAt);
    return false;
  }

  #tick(): void {
    // While the picture waits on a part still loading, the picture on
    // screen stays, and drawing it again each frame, to find it still
    // waiting, would only slow the part's arrival: the ticks resume,
    // where playback is by then, once it settles.
    if (this.#waitingOn !== null && !this.#searching) {
      return;
    }
    const tl = this.timeline();
    if (tl !== this.#shown) {
      this.#shown = tl;
      this.#view.timeline?.(tl);
    }
    const run = this.#run;
    let draw: (() => PlayFrame) | null = null;
    if (run !== null) {
      const mode = this.#modeOf(run.index);
      const t = this.#at(run);
      const duration = this.player.duration(run.index, mode);
      const { index } = run;
      const user = this.#user(index, t - this.#cutOf(index));
      const holds = this.#holds;
      draw = () =>
        this.player.frame(index, t, mode, user.params, holds, user.readings);
      if (t >= duration) {
        if (this.#past(run, t, duration)) {
          // Past its end, nothing but the clocks moves on.
          this.#show(draw);
        }
        return;
      }
      this.#view.caption({ caption: this.player.caption(index, t, mode) });
      this.#view.position(
        storyTime(tl, run.index, t, mode),
        tl.total,
        "playing",
      );
    } else if (this.#held >= 0) {
      const at = this.#pausedAt;
      const poster = this.#poster;
      const user = this.#user(poster?.index ?? this.#held, this.#local() ?? 0);
      const index = this.#held;
      const holds = at === null ? this.#holdsNow() : this.#holds;
      draw = () =>
        poster !== null
          ? this.player.frame(
              poster.index,
              poster.t,
              "alone",
              user.params,
              undefined,
              user.readings,
            )
          : at === null
            ? this.player.end(index, user.params, holds, user.readings)
            : this.player.frame(
                index,
                at,
                this.#modeOf(index),
                user.params,
                holds,
                user.readings,
              );
      this.#view.position(
        at === null
          ? tl.spans[this.#held]!.end
          : storyTime(tl, this.#held, at, this.#modeOf(this.#held)),
        tl.total,
        at === null ? "ended" : "paused",
      );
      // A poster is a picture, not a moment being said.
      if (at !== null && poster === null) {
        this.#view.caption({
          caption: this.player.caption(index, at, this.#modeOf(index)),
        });
      }
    }
    if (draw !== null) {
      this.#show(draw);
      this.#lookAhead();
    }
    if (this.#waitingOn === null && this.#onSettled.length > 0) {
      for (const f of this.#onSettled.splice(0)) {
        f();
      }
    }
  }

  /**
   * Resolves after the next tick that drew its picture whole, or had
   * none to draw, rather than wait on a part still loading: when a page
   * may show the view in place of its poster.
   */
  settled(): Promise<void> {
    return new Promise((resolve) => this.#onSettled.push(resolve));
  }

  /** Whether the picture waits on a part still loading. */
  get waiting(): boolean {
    return this.#waitingOn !== null;
  }

  /**
   * Has the searches of the turn playing, then of the turn after it,
   * made before their moments come (Player.ahead), so that a change that
   * brings labels finds them laid out. Only while a run plays or waits
   * for its voice: a page no one plays searches for nothing but what it
   * shows. And not at values the reader has set, which the pictures to
   * come may not have.
   */
  #lookAhead(): void {
    const { player } = this;
    if (
      player.searches?.busy !== false ||
      this.#waitingOn !== null ||
      Object.keys(this.#overrides).length > 0
    ) {
      return;
    }
    const run = this.#run;
    if (run === null) {
      if (this.#starting !== null) {
        player.ahead(this.#held, this.#pausedAt ?? 0, "alone");
      }
      return;
    }
    const mode = this.#modeOf(run.index);
    if (
      !player.ahead(run.index, this.#at(run), mode, undefined, this.#holds) &&
      run.index < run.last
    ) {
      player.ahead(run.index + 1, 0, "sequence", undefined, this.#holds);
    }
  }

  /**
   * Works out a picture and draws it, unless one is waiting on a search:
   * then what is on screen stays until that one is drawn.
   */
  #show(draw: () => PlayFrame): void {
    if (this.#waitingOn !== null) {
      return;
    }
    const frame = draw();
    if (work !== undefined) {
      work.evaluations++;
    }
    this.#present(frame, draw);
  }

  /**
   * Draws a frame, unless it is pending: a picture that lacks a part
   * still loading is never shown, and what is on screen stays until the
   * part arrives and a later tick draws it whole. A part that failed to
   * load is said in the view. One that waited on a search is drawn first,
   * by `draw`, the moment it was of: a param dragged or draining gives
   * every tick a picture with a search of its own, and waiting each time
   * for the newest would show none of them.
   */
  #present(frame: PlayFrame, draw: () => PlayFrame): void {
    if (frame.pending !== undefined) {
      if (this.#waitingOn === null) {
        const index = this.current;
        this.#searching = frame.searching === true;
        const waiting = frame.pending.then(
          () => {
            if (this.#waitingOn === waiting) {
              this.#waitingOn = null;
              if (this.#searching) {
                this.#searching = false;
                if (this.#visible && this.current === index) {
                  this.#show(draw);
                }
              }
            }
          },
          (error: unknown) => {
            if (this.#waitingOn === waiting) {
              this.#waitingOn = null;
            }
            const message =
              error instanceof Error ? error.message : String(error);
            this.#connection.report(`a picture could not be drawn: ${message}`);
            this.#view.failed?.(message);
            // What is shown now is the failure, said: the view is as
            // settled as it will be until a later try succeeds.
            for (const f of this.#onSettled.splice(0)) {
              f();
            }
          },
        );
        this.#waitingOn = waiting;
      }
      return;
    }
    this.#renderer.draw(this.#guard(frame), frame.view);
    if (work !== undefined) {
      work.draws++;
    }
    this.#tones = frame.tones ?? [];
    this.#view.drawn?.(frame);
    // A formula left out because a part of MathJax did not load: the
    // rest is drawn, and the view says why the formula is missing.
    const unloaded = frame.issues.find((i) => isUnloaded(i.message));
    if (unloaded !== undefined) {
      this.#view.failed?.(unloaded.message);
    }
  }

  /**
   * Freezes a node that fails, at its last good marks, so a param dragged
   * out of range never blanks the scene. The failure is reported once.
   */
  #guard(frame: PlayFrame): PlayFrame["marks"] {
    const failed = new Set(
      frame.issues
        .filter((i) => i.severity === "error" && i.node !== undefined)
        .map((i) => i.node!),
    );
    const byNode = new Map<string, PlayFrame["marks"][number][]>();
    for (const m of frame.marks) {
      const list = byNode.get(m.node) ?? [];
      list.push(m);
      byNode.set(m.node, list);
    }
    for (const [node, marks] of byNode) {
      if (!failed.has(node)) {
        this.#lastGood.set(node, marks);
      }
    }
    if (failed.size === 0) {
      return frame.marks;
    }
    const out = [...frame.marks];
    for (const node of failed) {
      const good = this.#lastGood.get(node);
      if (good !== undefined) {
        out.push(...good.map((m) => fadeNode(m, 0.55)));
      }
      const issue = frame.issues.find((i) => i.node === node)!;
      const key = `${node}:${issue.message}`;
      if (!this.#reported.has(key)) {
        this.#reported.add(key);
        const beat = this.entries[this.current]?.id ?? "";
        this.#connection.send({
          kind: "error",
          beat,
          node,
          message: issue.message,
        });
        // A node that fails as the script sets it, as one drawn by code
        // that calls on what this build's kit lacks, is the turn as
        // committed failing here. One failing at a value the user gave
        // it, or for want of a part that did not load, is not.
        if (
          Object.keys(this.#overrides).length === 0 &&
          !isUnloaded(issue.message)
        ) {
          this.#view.unable?.(beat, [`${node}: ${issue.message}`], false);
        }
      }
    }
    return out;
  }
}
