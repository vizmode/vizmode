/**
 * The player: what is on screen at any moment of any beat.
 *
 * A session plays as one continuous narrative, each beat a chapter. The
 * picture at a moment is a pure function of the chapter, the time within
 * it, and the narration's timing, so seeking, playing straight through
 * and rendering to video are one mechanism.
 *
 * Within a chapter, the scene at time t is built from the changes that
 * have started. Changes caught mid-way are shown part-done:
 *  - an animated param takes its in-between value, and everything that
 *    reads it is evaluated at that value;
 *  - a changed node whose props interpolate (numbers, points, colors)
 *    is evaluated at in-between props, so a ball whose x changes rolls
 *    along its curve and an arrow aimed at it follows;
 *  - any other change morphs the node's marks, matched by key;
 *  - added nodes arrive, removed nodes leave.
 *
 * A clock param counts seconds of playback from its declared value, as
 * if the session had played straight through from the start of the
 * chapter that declared it: each chapter between counts its own length,
 * and the chapter on screen adds its time t. So a clock carries on
 * across chapters without a jump, and a chapter played alone shows what
 * it shows in sequence. Declaring the param again restarts it. A scene
 * cut stands the clocks still while it runs, since it shows the end of
 * one chapter and the start of the next, which read the same time. A
 * viewer that holds a chapter's end keeps its clocks running, and says
 * for how long through `Holds`, so the next chapter carries on from
 * there. A clock counts at its rate, 1 unless a beat animates it, so
 * what each chapter counts is its rate summed over its time, and a
 * frame is still a pure function of chapter and time.
 *
 * A relaxing param drains on the same time: from its declared value,
 * across the chapters after it, held ends included, and from wherever
 * an animate leaves it. The user's values hold over it, and the viewer
 * drains those itself from when the user set them.
 */

import type {
  AnimateStep,
  ParamMove,
  ChangeStep,
  FlowStep,
  PlayStep,
  SetStep,
} from "./beat.ts";
import type { ZoomTransition } from "./beat.ts";
import {
  applyChange,
  paramMoves,
  placeableIn,
  playOf,
  zoomOf,
} from "./beat.ts";
import type { AssetTable } from "./catalog.ts";
import type { ImageTable, Library } from "./component.ts";
import { arrangedItems } from "./component.ts";
import type { Blend, EvaluateOptions, Move } from "./evaluate.ts";
import {
  anchorRing,
  evaluateScene,
  isBareAnchor,
  nameBox,
  partMarks,
} from "./evaluate.ts";
import type { RGBA } from "./color.ts";
import { lerpColor, parseColor } from "./color.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  IDENTITY,
  boxHeight,
  boxWidth,
  invert,
  isEmpty,
  lerp,
  lerpAngle,
  multiply,
  rotate,
  scale,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import { animateValue, envelope, shakeOffset } from "./motion.ts";
import type { Path } from "./path.ts";
import {
  circle as circlePath,
  pathLength,
  pointAt,
  rect as rectPath,
  reversePath,
  smooth,
  transformPath,
} from "./path.ts";
import { STANDARD_COMPONENTS } from "./std.ts";
import type { Clip, Frame, Mark, NodeInfo, View } from "./mark.ts";
import { markBox, moveMark } from "./mark.ts";
import type { Citation, Scene, SceneNode } from "./scene.ts";
import { clockRate, paramValue, splitPart } from "./scene.ts";
import { elementKeys, elementMarks, inElement, marksBox } from "./parts.ts";
import {
  keyedAs,
  keysBelow,
  windowClip,
  windowGrowth,
  windowOf,
} from "./cutaway.ts";
import { viewBox } from "./lint.ts";
import type { Schedule, ScheduledChange } from "./schedule.ts";
import { REST } from "./schedule.ts";
import type { ToneState } from "./sound.ts";
import { noteNumber } from "./sound.ts";
import { canonicalNote, pitchClassName } from "./music.ts";
import type { Shaper } from "./shape.ts";
import type { Searches } from "./steps.ts";
import { SearchPending } from "./steps.ts";
import { fadeNode } from "./composite.ts";
import type { Arrival } from "./tween.ts";
import type { Holds, PlayMode } from "./timeline.ts";
import { NO_HOLDS, Timeline } from "./timeline.ts";
import type { Held } from "./memo.ts";
import type { Moment } from "./warm.ts";
import { partsOf, warming } from "./warm.ts";

// The timeline's names, where they were before it was split out.
export type { Chapter, Holds, PlayMode, UserCourse } from "./timeline.ts";
export { SCENE_TRANSITION, Timeline, ZOOM_TRANSITION } from "./timeline.ts";
import {
  MorphCache,
  carryHeads,
  carryLabels,
  ease,
  enterMark,
  entries,
  exitMark,
  tweenMarks,
  tweenMembership,
  writeOrder,
} from "./tween.ts";
import * as libm from "./libm.ts";

/** What to draw at a moment, and what is being said. */
export interface PlayFrame {
  readonly marks: readonly Mark[];
  readonly view: View;
  readonly nodes: ReadonlyMap<string, NodeInfo>;
  /** The line being spoken, with the index of its current word. */
  readonly caption: {
    readonly line: string;
    readonly text: string;
    readonly word: number;
    /** Where the line's claim comes from, when it says. */
    readonly cite?: Citation;
  } | null;
  readonly issues: Frame["issues"];
  /** The params the picture reads, for showing only the controls that matter. */
  readonly paramsRead: ReadonlySet<string>;
  readonly pending?: Promise<unknown>;
  /**
   * Whether what it waits for is a search (steps.ts), and nothing is
   * drawn but its caption. The search is of this moment's picture, at
   * these params, so whoever draws it draws the same moment again once
   * `pending` settles, before one that may need a search of its own.
   */
  readonly searching?: true;
  /** The notes play steps are sounding, by their labels, when any are. */
  readonly notes?: readonly string[];
  /** What each Tone in the scene sounds now, when there are any. */
  readonly tones?: readonly ToneState[];
}

export class Player extends Timeline {
  readonly #shaper: Shaper;
  readonly #morphs = new MorphCache();
  /** The tags flows carry their values on, drawn once each. */
  readonly #tags = new Map<string, readonly Mark[]>();

  constructor(shaper: Shaper) {
    super();
    this.#shaper = shaper;
  }

  /**
   * The session's pictures, for Image nodes in any chapter. Pictures
   * are never taken from a session, so the latest table holds every one
   * an earlier chapter shows.
   */
  images: ImageTable = {};

  /**
   * The story's assets, by name: the versions it draws (catalog.ts).
   * Every beat carries the table as it stood when it was committed, and
   * a story's pins hold for all of it, so the latest table serves every
   * chapter.
   */
  assets: AssetTable = {};

  /**
   * Runs the searches a picture needs (steps.ts) between a page's other
   * work, the picture pending until they are done. Absent, as in an
   * engine, they are made as it is drawn.
   */
  searches: Searches | undefined;

  /** How searches are made in the picture being drawn; see `without`. */
  #left = false;

  /** The moments `ahead` has found ready, by chapter as folded. */
  readonly #ready = new WeakMap<object, Set<string>>();

  /** Whether a moment `ahead` drew waits on a part still loading. */
  #loading = false;

  /**
   * What `look` finds in the pictures it asks for, drawn without the
   * nodes whose searches are not made yet: where the rest is, for
   * pictures no one sees, at no wait.
   */
  without<T>(look: () => T): T {
    this.#left = this.searches !== undefined;
    try {
      return look();
    } finally {
      this.#left = false;
    }
  }

  /** How a picture's searches are made (`EvaluateOptions.searches`). */
  #searching(): Pick<EvaluateOptions, "searches"> {
    return this.searches === undefined
      ? {}
      : { searches: this.#left ? "none" : this.searches };
  }

  /**
   * Draws a picture, or where a search it needs is not done, gives its
   * caption alone, pending.
   */
  #whole(
    index: number,
    t: number,
    mode: PlayMode,
    draw: () => PlayFrame,
  ): PlayFrame {
    try {
      return draw();
    } catch (err) {
      if (!(err instanceof SearchPending)) {
        throw err;
      }
      return {
        marks: [],
        view: { center: [0, 0], zoom: 1, rotate: 0 },
        nodes: new Map(),
        caption: this.caption(index, t, mode),
        issues: [],
        paramsRead: new Set(),
        pending: err.ready,
        searching: true,
      };
    }
  }

  /**
   * Makes ready the searches the rest of chapter `index` needs after
   * `t`, a moment at a time, so that none is left to make when its
   * moment comes. Each call draws at most one moment no one sees, which
   * starts a search or finds it made, and answers true; call it while no
   * search is under way. False when there is nothing more to make ready.
   * The moments are one between each two starts or ends of changes,
   * since a search is of the picture at rest on either side of a change.
   * A chapter with a relaxing param has none ready: its picture at rest
   * is another at every moment.
   */
  ahead(
    index: number,
    t: number,
    mode: PlayMode,
    params?: Readonly<Record<string, number | boolean>>,
    holds: Holds = NO_HOLDS,
  ): boolean {
    const c = this.chapters[index];
    if (
      this.searches === undefined ||
      this.#loading ||
      c === undefined ||
      ![c.folded.start, ...c.folded.states].some((scene) =>
        scene.nodes.some((n) => c.chapter.library.get(n.use)?.inSteps === true),
      ) ||
      Object.keys(this.levels(index, 0, holds)).length > 0
    ) {
      return false;
    }
    let ready = this.#ready.get(c.folded);
    if (ready === undefined) {
      ready = new Set();
      this.#ready.set(c.folded, ready);
    }
    const local = t - (mode === "sequence" ? this.cut(index) : 0);
    const times = [
      ...new Set([
        0,
        ...c.schedule.changes.flatMap((s) => [s.start, s.end]),
        c.schedule.duration,
      ]),
    ].sort((a, b) => a - b);
    for (const [i, from] of times.entries()) {
      const to = times[i + 1] ?? from;
      const at = (from + to) / 2;
      // The changes over, under way and to come then, whatever the
      // narration's timing, which may arrive meanwhile.
      const key = JSON.stringify([
        c.schedule.changes.map((s) => (at < s.start ? 0 : at < s.end ? 1 : 2)),
        params ?? {},
      ]);
      if (to < local || ready.has(key)) {
        continue;
      }
      const made = ready;
      try {
        const f = this.#within(index, at, params, holds);
        if (f.pending === undefined) {
          made.add(key);
        } else {
          this.#loading = true;
          void f.pending
            .catch(() => made.add(key))
            .finally(() => {
              this.#loading = false;
            });
        }
      } catch (err) {
        if (!(err instanceof SearchPending)) {
          throw err;
        }
      }
      return true;
    }
    return false;
  }

  /** The moments each chapter has still to draw before it plays, by chapter as folded. */
  readonly #warming = new WeakMap<
    object,
    {
      readonly moments: Generator<Moment, void, readonly Held[] | undefined>;
      next: IteratorResult<Moment, void>;
    }
  >();

  /**
   * Draws the next moment chapter `index` needs drawn before it plays
   * (warm.ts), no one seeing it, so that each part a render keeps
   * apart that its frames will need is made then rather than in the
   * frame that first needs it; answers true, or false when none is
   * left. A moment costs about what a frame of it costs, and the parts
   * it makes: call it while the picture holds still, one at a time.
   */
  warm(index: number): boolean {
    const c = this.chapters[index];
    if (c === undefined) {
      return false;
    }
    let w = this.#warming.get(c.folded);
    if (w === undefined) {
      const moments = warming(c.folded);
      w = { moments, next: moments.next() };
      this.#warming.set(c.folded, w);
    }
    if (w.next.done === true) {
      return false;
    }
    let parts: readonly Held[] | undefined;
    try {
      parts = partsOf(w.next.value, c.chapter.library, this.#shaper, {
        images: this.images,
        assets: this.assets,
        ...(this.searches === undefined ? {} : { searches: "none" }),
      });
    } catch (err) {
      if (!(err instanceof SearchPending)) {
        throw err;
      }
    }
    w.next = w.moments.next(parts);
    return true;
  }

  /**
   * Draws whatever chapter `index` has left to draw before it plays, at
   * most `WARM_MOMENTS` moments, all at once: for drawing no one waits
   * on, as a test does. A viewer never calls it, as it would hold the
   * page still for as long as a beat's moments take; it calls `warm`
   * one tick at a time while the picture holds still.
   */
  warmAll(index: number): void {
    while (this.warm(index)) {
      // Each draws one.
    }
  }

  /**
   * Whether nothing moves at time `t` into chapter `index`: no change
   * under way, no clock counting and nothing relaxing, so that its
   * frames take what was drawn, with time to spare for `warm`.
   */
  still(index: number, t: number, mode: PlayMode): boolean {
    const c = this.chapters[index];
    const local = this.#local(index, t, mode);
    return (
      c !== undefined &&
      local !== null &&
      !c.schedule.changes.some((s) => s.start <= local && local < s.end) &&
      Object.keys(this.clocks(index, local)).length === 0 &&
      Object.keys(this.levels(index, local)).length === 0
    );
  }

  /** What is being said at time `t` into chapter `index`, as `frame` gives it. */
  caption(index: number, t: number, mode: PlayMode): PlayFrame["caption"] {
    const local = this.#local(index, t, mode);
    return local === null
      ? null
      : captionAt(this.chapters[index]!.schedule, local);
  }

  /**
   * Time `t` into chapter `index` as seconds into it played alone, or
   * null in the scene cut before it.
   */
  #local(index: number, t: number, mode: PlayMode): number | null {
    if (mode !== "sequence" || !this.opens(index)) {
      return t;
    }
    const cut = this.cut(index);
    if (t < cut) {
      return null;
    }
    return zoomOf(this.chapters[index]!.chapter.beat.scene) === undefined
      ? t - cut
      : Math.max(t - cut, this.settled(index));
  }

  /**
   * The drawing of a value a flow carries: a small Box around its 0,0
   * with the value as its label, drawn once and kept. A tag that cannot
   * be drawn yet, waiting on a font, is drawn when asked again.
   */
  #tag(label: string, color: string): readonly Mark[] {
    const key = `${color}\u0000${label}`;
    const kept = this.#tags.get(key);
    if (kept !== undefined) {
      return kept;
    }
    const frame = evaluateScene(
      flowTagScene(label, color),
      STANDARD_COMPONENTS,
      this.#shaper,
      { lint: false },
    );
    if (frame.pending === undefined) {
      this.#tags.set(key, frame.marks);
    }
    return frame.marks;
  }

  /**
   * The picture at time `t` into chapter `index`. `holds` tells how long
   * a viewer held earlier chapters at their ends, which their clocks
   * counted, so that a clock carries on from what was last shown.
   * `params` are the user's values, which hold over the script's, and
   * over where a relaxing param has drained to. `readings` set clocks
   * to readings of their own: for a still or a film that asks how
   * things stand at one, and for a clock the user restarted.
   */
  frame(
    index: number,
    t: number,
    mode: PlayMode,
    params?: Readonly<Record<string, number | boolean>>,
    holds: Holds = NO_HOLDS,
    readings?: Readonly<Record<string, number>>,
  ): PlayFrame {
    const local = this.#local(index, t, mode);
    return this.#whole(index, t, mode, () =>
      local === null
        ? this.#cut(index, t / this.cut(index), params, holds, readings)
        : this.#within(index, local, params, holds, readings),
    );
  }

  /**
   * Tries again the parts that failed to load, the scripts' fonts and
   * MathJax (Shaper's retryFailed), at a real need: a new turn, the
   * connection's return, a press of Play.
   */
  retryFailed(): boolean {
    return this.#shaper.retryFailed();
  }

  /**
   * The end of a chapter, settled: what its view holds when it is done.
   * Its clocks run on past the end for as long as `holds` says this
   * chapter has been held there.
   */
  end(
    index: number,
    params?: Readonly<Record<string, number | boolean>>,
    holds: Holds = NO_HOLDS,
    readings?: Readonly<Record<string, number>>,
  ): PlayFrame {
    const c = this.chapters[index]!;
    const t = c.schedule.duration + (holds.get(index) ?? 0);
    return this.#whole(index, t, "alone", () =>
      this.#within(index, t, params, holds, readings),
    );
  }

  #within(
    index: number,
    t: number,
    overrides: Readonly<Record<string, number | boolean>> | undefined,
    holds: Holds,
    readings?: Readonly<Record<string, number>>,
  ): PlayFrame {
    const c = this.chapters[index]!;
    const script = c.folded.script;
    let done = c.folded.start;
    let target = c.folded.start;
    // Params an animate is carrying, each with the ends of the leg it is
    // on, so what holds still at rest travels between them
    // (EvaluateOptions.travel).
    const legs: Record<string, readonly [number, number]> = {};
    const live: {
      s: ScheduledChange;
      p: number;
      /** A node's or pulsed name's own progress, which a stagger sets. */
      of: (name: string) => number;
    }[] = [];
    // Sets done under the scene cut (Cue.cut) are done from the start.
    // One may place a node against another the opening adds, which is
    // not done yet, so it waits to be done until that one is, and its
    // node, not live, is drawn as the scene with every change makes it.
    const waiting: ChangeStep[] = [];
    const settle = () => {
      for (let i = 0; i < waiting.length; i++) {
        const next = placeableIn(done, waiting[i]!)
          ? tryApply(done, waiting[i]!, c.chapter.library)
          : undefined;
        if (next !== undefined) {
          done = next;
          waiting.splice(i--, 1);
        }
      }
    };
    for (const s of c.schedule.changes) {
      const step = script[s.cue.step] as ChangeStep;
      const raw = (t - s.start) / Math.max(1e-6, s.end - s.start);
      if (raw < 0) {
        continue;
      }
      if (s.cue.cut === true) {
        target = safeApply(target, step, c.chapter.library);
        waiting.push(step);
        settle();
        continue;
      }
      const p = ease(s.cue.ease, raw);
      if ("animate" in step && raw < 1) {
        // A param caught mid-way takes its in-between value in both
        // scenes, as a plain animate to that value, which a step going
        // there and back, or through several values, is not. A step of
        // several params does so for each number; a true/false param,
        // as a step of its own would, flips in the target and is live.
        const moves = paramMoves(step);
        let flips = false;
        for (const move of moves) {
          if (typeof move.to === "boolean") {
            flips = true;
            continue;
          }
          const from = animatedFrom(target, move.animate);
          const partial: AnimateStep =
            from === undefined
              ? move
              : { animate: move.animate, to: animateValue(move, s, from, t) };
          const leg = from === undefined ? undefined : legOf(move, s, from, t);
          if (leg !== undefined) {
            legs[move.animate] = leg;
          }
          done = safeApply(done, partial, c.chapter.library);
          target = safeApply(target, partial, c.chapter.library);
        }
        if (!flips) {
          continue;
        }
        for (const move of moves.filter((m) => typeof m.to === "boolean")) {
          target = safeApply(target, move, c.chapter.library);
        }
        live.push({ s, p, of: itemProgress(s, t, p) });
        continue;
      }
      target = safeApply(target, step, c.chapter.library);
      if (raw >= 1) {
        done = safeApply(done, step, c.chapter.library);
        settle();
      } else {
        live.push({ s, p, of: itemProgress(s, t, p) });
      }
    }
    // A relaxing param stands where it has drained to, unless the user
    // set it. Nothing the user sets holds a clock, so a clock reads as
    // its time, unless it has a reading of its own: a still's, or the
    // time since the user restarted it.
    const params = {
      ...this.levels(index, t, holds),
      ...overrides,
      ...this.clocks(index, t, holds),
      ...readings,
    };
    // A param the user holds goes nowhere.
    for (const name of Object.keys(overrides ?? {})) {
      delete legs[name];
    }
    const moving = Object.keys(legs).length === 0 ? {} : { travel: legs };
    const doneFrame = evaluateScene(done, c.chapter.library, this.#shaper, {
      params,
      lint: false,
      images: this.images,
      assets: this.assets,
      ...this.#searching(),
      ...moving,
    });
    // Nodes that a live change sets are blended between their props
    // before and after it. Nodes it sends to a new place travel there,
    // and so do the items of a layout it changes, so the layout reflows
    // over the same span instead of snapping.
    const blend = new Map<string, Blend>();
    const structural = new Set<string>();
    const move = new Map<string, Move>();
    const library = c.chapter.library;
    // A route is read as it stands when the traveller sets out. One
    // still being drawn, as a route drawn over the same line a marker
    // travels it in, is not yet in the frame of finished changes, and
    // the marker went straight past it: read it then from the scene the
    // live changes make, drawn once, without their motion.
    let made: Frame | undefined;
    const routes = (name: string): Waypoint | null =>
      waypoint(name, doneFrame, true) ??
      waypoint(
        name,
        (made ??= evaluateScene(target, c.chapter.library, this.#shaper, {
          params,
          lint: false,
          images: this.images,
          assets: this.assets,
          ...this.#searching(),
          ...moving,
        })),
        true,
      );
    const travel = (
      id: string,
      p: number,
      via?: SetStep["via"],
      layout?: boolean,
    ) => {
      const was = doneFrame.nodes.get(id);
      if (was === undefined || move.has(id)) {
        return;
      }
      const from = boxCenter(was.box);
      move.set(id, {
        from,
        scale: was.scale,
        t: p,
        ...(layout === true
          ? {
              size: {
                width: (was.box.x1 - was.box.x0) / was.scale,
                height: (was.box.y1 - was.box.y0) / was.scale,
              },
            }
          : // Growing as it goes, it keeps the edge it is pinned by.
            { box: was.box }),
        ...(via === undefined
          ? {}
          : { at: (to: Vec) => travelPoint(via, from, to, p, routes) }),
      });
    };
    const reflows: { id: string; p: number }[] = [];
    for (const { s, of } of live) {
      const step = script[s.cue.step] as ChangeStep;
      if ("focus" in step) {
        // A focus fades every node between how bright it was and will be.
        for (const id of s.cue.nodes) {
          structural.add(id);
        }
        continue;
      }
      if ("add" in step && step.into !== undefined) {
        // The layout grown makes room with its first new item, so every
        // item it gains arrives in its place, as in a staggered add of a
        // layout and its items.
        const first = (Array.isArray(step.add) ? step.add[0] : step.add) as
          | SceneNode
          | undefined;
        const layout = splitPart(step.into).node;
        if (findNode(done, layout) !== undefined && first !== undefined) {
          reflows.push({ id: layout, p: of(first.id) });
        }
        continue;
      }
      if (!("set" in step)) {
        continue;
      }
      for (const id of s.cue.nodes) {
        const before = findNode(done, id);
        const after = findNode(target, id);
        if (before === undefined || after === undefined) {
          continue;
        }
        if (
          before.use !== after.use ||
          JSON.stringify(before.opacity) !== JSON.stringify(after.opacity) ||
          before.z !== after.z
        ) {
          structural.add(id);
        }
        if (JSON.stringify(before.place) !== JSON.stringify(after.place)) {
          travel(id, of(id), step.via);
          // An item's place is only its size, and its layout makes room
          // for it as it grows, rather than opening the gap at once.
          const holder = layoutOf(target, id, library);
          if (holder !== undefined) {
            reflows.push({ id: holder, p: of(id) });
          }
        }
        if (library.get(after.use)?.arranges !== undefined) {
          reflows.push({ id, p: of(id) });
        }
        // A turn is blended too, so the node swings round rather than
        // morphing straight across to where it ends.
        blend.set(id, {
          from: before.props,
          ...(JSON.stringify(before.rotate ?? 0) ===
          JSON.stringify(after.rotate ?? 0)
            ? {}
            : { rotate: before.rotate ?? 0 }),
          t: of(id),
        });
      }
    }
    // A layout that changes reflows: it grows or shrinks, and its items,
    // those it held and those it holds now, slide to their new places.
    for (const { id, p } of reflows) {
      const comp = library.get(findNode(target, id)!.use);
      travel(id, p, undefined, true);
      for (const scene of [done, target]) {
        const node = findNode(scene, id);
        for (const item of arrangedItems(comp, node?.props) ?? []) {
          if (typeof item !== "string") {
            continue;
          }
          travel(item, p);
          // An item new to the layout arrives where it will end, not
          // where its place in the layout lies while the layout is still
          // on its way, which for a column growing down from a title
          // would be over the item above it.
          if (!move.has(item) && doneFrame.nodes.get(item) === undefined) {
            made ??= evaluateScene(target, c.chapter.library, this.#shaper, {
              params,
              lint: false,
              images: this.images,
              assets: this.assets,
              ...this.#searching(),
              ...moving,
            });
            const end = made.nodes.get(item);
            if (end !== undefined) {
              // Pinned where it ends: no way to go, so no progress along it.
              move.set(item, {
                from: boxCenter(end.box),
                scale: end.scale,
                t: 0,
                pinned: true,
              });
            }
          }
        }
      }
    }
    const targetFrame = evaluateScene(target, c.chapter.library, this.#shaper, {
      params,
      lint: false,
      blend,
      move,
      before: done,
      images: this.images,
      assets: this.assets,
      ...this.#searching(),
      ...moving,
    });
    const progress = new Map<
      string,
      { p: number; style: ScheduledChange["cue"]["style"] }
    >();
    // Emphasis changes no node, so it must not hold back one that another
    // change is bringing in or taking out: a pulse or a flow sets no
    // progress, and a focus only where nothing else is under way.
    const emphasis = (step: ChangeStep) =>
      "pulse" in step ||
      "flow" in step ||
      "focus" in step ||
      "play" in step ||
      "shake" in step ||
      "flash" in step;
    for (const { s, of } of live) {
      if (!emphasis(script[s.cue.step] as ChangeStep)) {
        for (const id of s.cue.nodes) {
          progress.set(id, { p: of(id), style: s.cue.style });
        }
      }
    }
    for (const { s, of } of live) {
      if ("focus" in (script[s.cue.step] as ChangeStep)) {
        for (const id of s.cue.nodes) {
          if (!progress.has(id)) {
            progress.set(id, { p: of(id), style: s.cue.style });
          }
        }
      }
    }
    // Parts of a node that arrive one by one, as a Callouts node's
    // labels each on its own word: how far each has got.
    const parts = new Map<string, Map<string, number>>();
    for (const { s, of } of live) {
      if (emphasis(script[s.cue.step] as ChangeStep)) {
        continue;
      }
      for (const name of (s.items ?? []).flatMap((item) => item.names)) {
        const { node, part } = splitPart(name);
        if (part !== undefined) {
          const own = parts.get(node) ?? new Map<string, number>();
          own.set(part, of(name));
          parts.set(node, own);
        }
      }
    }
    const arrival: Arrival = (m) => {
      const own = parts.get(m.node);
      const part = elementKeys(m).find((k) => own?.has(k) === true);
      return part === undefined ? undefined : { part, t: own!.get(part)! };
    };
    const morphing = new Set<string>([
      ...structural,
      ...(targetFrame.unblended ?? []),
    ]);
    const doneMarks = groupByNode(doneFrame.marks);
    const targetMarks = groupByNode(targetFrame.marks);
    // A node no change touches, drawn from one whose marks morph, as a
    // brace under a term of a formula being rewritten: the target frame
    // has it where that node ends up, so it moves along with the morph,
    // at its progress, rather than jumping there as the morph begins.
    // A node drawn from one that blends or travels needs nothing: the
    // target frame already draws it from that node along the way.
    const follows = new Map<string, { p: number } | null>();
    const follow = (id: string, seen: Set<string>): { p: number } | null => {
      if (follows.has(id)) {
        return follows.get(id)!;
      }
      let found: { p: number } | null = null;
      seen.add(id);
      for (const source of targetFrame.drawnFrom?.get(id) ?? []) {
        if (seen.has(source)) {
          continue;
        }
        const own = progress.get(source);
        found =
          own !== undefined && morphing.has(source)
            ? { p: own.p }
            : progress.has(source)
              ? null
              : follow(source, seen);
        if (found !== null) {
          break;
        }
      }
      follows.set(id, found);
      return found;
    };
    const marks: Mark[] = [];
    // A layer that goes or comes with its node, as a Bundle removed or
    // added with what it holds: what it holds fades within it, as one.
    const leaves = (layer: string) => !targetFrame.nodes.has(layer);
    const arrives = (layer: string) => !doneFrame.nodes.has(layer);
    // Leaving nodes first, so what arrives draws over what goes.
    for (const [id, ms] of doneMarks) {
      if (!targetMarks.has(id)) {
        const pr = progress.get(id);
        const p = pr?.p ?? 1;
        const leaving: Mark[] = [];
        const order = writeOrder(ms);
        const style = pr?.style ?? "auto";
        for (const m of ms) {
          // What leaves by fading, as a node does unless told otherwise,
          // fades as one picture.
          const e =
            style === "auto" || style === "fade"
              ? p >= 1
                ? null
                : fadeNode(m, 1 - Math.max(0, p), leaves)
              : exitMark(m, p, style, order.index(m), order.count);
          if (e !== null) {
            leaving.push(e);
          }
        }
        marks.push(...carryLabels(carryHeads(leaving, ms), ms));
      }
    }
    // A node no change touches, drawn in the layer of one whose look
    // changes, as a Bundle fading what it holds: it changes with that
    // one, at its progress, rather than jumping to where it ends.
    const inLayer = (ms: readonly Mark[], id: string): { p: number } | null => {
      for (const l of ms[0]?.layers ?? []) {
        const own = l.id === id ? undefined : progress.get(l.id);
        if (own !== undefined && morphing.has(l.id)) {
          return { p: own.p };
        }
      }
      return null;
    };
    for (const [id, ms] of targetMarks) {
      const pr = progress.get(id);
      const along =
        pr === undefined && doneMarks.has(id)
          ? (follow(id, new Set()) ?? inLayer(ms, id))
          : null;
      if (along !== null) {
        marks.push(
          ...tweenMarks(doneMarks.get(id)!, ms, along.p, "auto", this.#morphs),
        );
      } else if (pr === undefined) {
        marks.push(...ms);
      } else if (!doneMarks.has(id)) {
        const arriving: Mark[] = [];
        const entering = entries(ms, pr.p, arrival);
        for (const m of ms) {
          const { t: q, index, count } = entering.get(m)!;
          // A node told to fade in fades in as one picture.
          const e =
            pr.style === "fade"
              ? q <= 0
                ? null
                : fadeNode(m, q, arrives)
              : enterMark(m, q, pr.style ?? "auto", index, count);
          if (e !== null) {
            arriving.push(e);
          }
        }
        marks.push(...carryLabels(carryHeads(arriving, ms), ms));
      } else if (morphing.has(id)) {
        // A node that both changes shape and travels morphs where it is
        // along the way, not from where it started.
        const m = move.get(id);
        const now = targetFrame.nodes.get(id);
        const from =
          m === undefined || now === undefined
            ? doneMarks.get(id)!
            : shifted(doneMarks.get(id)!, m.from, boxCenter(now.box));
        marks.push(
          ...tweenMarks(
            from,
            ms,
            pr.p,
            pr.style ?? "auto",
            this.#morphs,
            arrival,
            pr.style === "roll" || pr.style === "fade",
          ),
        );
      } else {
        // Props blended: what both sides draw moves with the blend, and
        // pieces that appear or vanish arrive and leave instead of popping.
        marks.push(
          ...tweenMembership(
            doneMarks.get(id)!,
            ms,
            pr.p,
            pr.style ?? "auto",
            arrival,
          ),
        );
      }
    }
    // Emphasis that changes nothing: drawn only while its step runs.
    const pings: Mark[] = [];
    const swellAt = (name: string, q: number) => {
      const k = 1 + PULSE * libm.sin(Math.PI * q);
      const swell = pulseOf(name, targetFrame);
      if (swell === null) {
        const ping = pingOf(name, q, targetFrame);
        if (ping !== null) {
          pings.push(ping);
        }
        return;
      }
      const [cx, cy] = swell.center;
      const around = multiply(
        translate(cx, cy),
        multiply(scale(k), translate(-cx, -cy)),
      );
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i]!;
        if (!m.fixed && swell.swells(m)) {
          marks[i] = moveMark(m, around);
        }
      }
    };
    const notes: string[] = [];
    for (const { s, p, of } of live) {
      const step = script[s.cue.step] as ChangeStep;
      if ("pulse" in step) {
        const names =
          typeof step.pulse === "string" ? [step.pulse] : step.pulse;
        for (const name of names) {
          swellAt(name, of(name));
        }
      } else if ("flow" in step) {
        marks.push(
          ...flowPacket(step, s.cue.step, targetFrame, p, (label, color) =>
            this.#tag(label, color),
          ),
        );
      } else if ("play" in step) {
        notes.push(
          ...playing(step, s, t, (name, label, q) => {
            for (const n of notePulses(name, label, targetFrame)) {
              swellAt(n, q);
            }
          }),
        );
      }
    }
    // Shakes and flashes, after the pulses, so a node can swell and
    // shake at once. A shake of the whole picture moves the view.
    let jolt: Vec = [0, 0];
    const screen: Mark[] = [];
    for (const { s } of live) {
      const step = script[s.cue.step] as ChangeStep;
      if (!("shake" in step || "flash" in step)) {
        continue;
      }
      const local = t - s.start;
      const k = envelope(local, s.end - s.start, s.cue.span.kind !== "default");
      if (k <= 0) {
        continue;
      }
      if ("shake" in step) {
        if (step.shake === true) {
          const [dx, dy] = shakeOffset(local);
          const a = k * (step.amount ?? SHAKE_VIEW);
          jolt = [jolt[0] + dx * a, jolt[1] + dy * a];
          continue;
        }
        const names =
          typeof step.shake === "string" ? [step.shake] : step.shake;
        names.forEach((name, n) => {
          // Each node shakes on its own phase, so two never move as one.
          const [dx, dy] = shakeOffset(local + 0.37 * n);
          const a = k * (step.amount ?? SHAKE_NODE);
          const which = emphasized(name, targetFrame);
          if (which !== null) {
            const by = translate(dx * a, dy * a);
            for (let i = 0; i < marks.length; i++) {
              if (which(marks[i]!)) {
                marks[i] = moveMark(marks[i]!, by);
              }
            }
          }
        });
        continue;
      }
      const color = parseColor(
        step.color ?? (step.flash === true ? "white" : "yellow"),
      );
      if (step.flash === true) {
        screen.push(screenFlash(s.cue.step, color, k));
        continue;
      }
      const names = typeof step.flash === "string" ? [step.flash] : step.flash;
      names.forEach((name, n) => {
        const which = emphasized(name, targetFrame);
        if (which === null) {
          return;
        }
        const lit: Mark[] = [];
        for (let i = 0; i < marks.length; i++) {
          if (which(marks[i]!)) {
            marks[i] = tint(marks[i]!, color, k);
            lit.push(marks[i]!);
          }
        }
        const ring = flashRing(lit, color, k, `flash${s.cue.step}/${n}`);
        if (ring !== null) {
          screen.push(ring);
        }
      });
    }
    marks.push(...pings, ...screen);
    let view = targetFrame.view;
    const camera = live.find(({ s }) => s.cue.camera === true);
    if (camera !== undefined) {
      view = lerpView(doneFrame.view, targetFrame.view, camera.p);
    }
    if (jolt[0] !== 0 || jolt[1] !== 0) {
      // In the view's own units, so a close-up shakes no harder.
      view = {
        ...view,
        center: [
          view.center[0] + jolt[0] / view.zoom,
          view.center[1] + jolt[1] / view.zoom,
        ],
      };
    }
    const caption = captionAt(c.schedule, t);
    const pending = targetFrame.pending ?? doneFrame.pending;
    // A Tone fades in as it is added and out as it is removed, over the
    // step that does it, as a drawn node would.
    const tones: ToneState[] = [];
    const sounding = (id: string, info: NodeInfo, level: number) => {
      if (info.sound !== undefined && level > 0) {
        tones.push({
          node: id,
          freq: info.sound.freq,
          partials: info.sound.partials,
          gain: info.sound.gain * level,
          ...(info.sound.pluck === true ? { pluck: true as const } : {}),
        });
      }
    };
    for (const [id, info] of targetFrame.nodes) {
      const pr = progress.get(id);
      const arriving = pr !== undefined && findNode(done, id) === undefined;
      sounding(id, info, arriving ? pr.p : 1);
    }
    for (const [id, info] of doneFrame.nodes) {
      if (!targetFrame.nodes.has(id)) {
        sounding(id, info, 1 - (progress.get(id)?.p ?? 1));
      }
    }
    return {
      marks,
      view,
      nodes: targetFrame.nodes,
      caption,
      issues: targetFrame.issues,
      paramsRead: targetFrame.paramsRead,
      ...(pending === undefined ? {} : { pending }),
      ...(notes.length === 0 ? {} : { notes: [...new Set(notes)] }),
      ...(tones.length === 0 ? {} : { tones }),
    };
  }

  /** The cut into chapter `index` from the end of the one before, at progress `u`. */
  #cut(
    index: number,
    u: number,
    params: Readonly<Record<string, number | boolean>> | undefined,
    holds: Holds,
    readings: Readonly<Record<string, number>> | undefined,
  ): PlayFrame {
    const before = this.chapters[index - 1]!.schedule.duration;
    const prev = this.#within(
      index - 1,
      before + (holds.get(index - 1) ?? 0),
      params,
      holds,
    );
    const opening = this.chapters[index]!.chapter.beat.scene;
    const zoom = zoomOf(opening);
    if (zoom !== undefined) {
      const next = this.#within(
        index,
        this.settled(index),
        params,
        holds,
        readings,
      );
      const dive = zoomThrough(prev, next, zoom, u, this.#morphs);
      if (dive !== null) {
        return dive;
      }
      // The node is not drawn after all, as when a param hides it: the
      // scenes cross-fade instead.
      return this.#crossCut(prev, next, "fade", u);
    }
    const next = this.#within(index, 0, params, holds, readings);
    const kind = (opening?.transition ?? "fade") as SceneCut;
    return this.#crossCut(prev, next, kind, u);
  }

  /** A cut that fades, slides or zooms the old scene away. */
  #crossCut(
    prev: PlayFrame,
    next: PlayFrame,
    kind: SceneCut,
    u: number,
  ): PlayFrame {
    const p = ease("smooth", u);
    const carried = new Set(next.marks.map((m) => m.node));
    const out: Mark[] = [];
    for (const m of prev.marks) {
      if (carried.has(m.node)) {
        continue;
      }
      // The old scene goes first, in the first part of the cut.
      const q = Math.min(1, p * 1.6);
      if (kind === "cut") {
        continue;
      }
      // Each node goes as one picture.
      if (kind === "slide") {
        out.push(fadeNode(moveMark(m, translate(-16 * q, 0)), 1 - q));
      } else if (kind === "zoom") {
        out.push(fadeNode(moveMark(m, scale(1 + q)), 1 - q));
      } else {
        out.push(fadeNode(m, 1 - q));
      }
    }
    const prevByNode = groupByNode(prev.marks);
    // What opens the new scene without having been in the old one, a
    // node carried back from an earlier scene or a first title, comes
    // in as the old scene goes, in the second part of the cut; at once
    // in a hard cut, as the old scene goes at once.
    const r = kind === "cut" ? 1 : Math.max(0, p * 1.6 - 0.6);
    for (const [id, ms] of groupByNode(next.marks)) {
      const old = prevByNode.get(id);
      out.push(
        ...(old === undefined
          ? ms.map((m) => fadeNode(m, r))
          : tweenMarks(old, ms, p, "fade", this.#morphs)),
      );
    }
    const tones = cutTones(prev, next, p);
    const pending = next.pending ?? prev.pending;
    return {
      marks: out,
      view: lerpView(prev.view, next.view, p),
      nodes: next.nodes,
      caption: null,
      issues: next.issues,
      paramsRead: next.paramsRead,
      ...(pending === undefined ? {} : { pending }),
      ...(tones.length === 0 ? {} : { tones }),
    };
  }
}

/** The ways a scene cut that names no node can go. */
type SceneCut = "fade" | "slide" | "zoom" | "cut";

/**
 * The tones sounding through a cut at progress `p`: a Tone carried
 * across goes on, and the rest fade out and in with their scenes.
 */
function cutTones(prev: PlayFrame, next: PlayFrame, p: number): ToneState[] {
  const carried = new Set(next.marks.map((m) => m.node));
  const nextTones = new Set((next.tones ?? []).map((tone) => tone.node));
  return [
    ...(prev.tones ?? [])
      .filter((tone) => !nextTones.has(tone.node))
      .map((tone) => ({ ...tone, gain: tone.gain * (1 - p) })),
    ...(next.tones ?? []).map((tone) =>
      carried.has(tone.node) ||
      prev.tones?.some((x) => x.node === tone.node) === true
        ? tone
        : { ...tone, gain: tone.gain * p },
    ),
  ].filter((tone) => tone.gain > 0);
}

/**
 * The smallest box a zoom frames, in scene units, so that a dot on a
 * map or a point still has a size for the scene inside it to grow
 * from.
 */
const ZOOM_MIN = 0.3;

/**
 * How much of its node the scene inside fills at the start of a dive,
 * leaving a margin of the node's own drawing round it, so the inside
 * reads as being within the box rather than over its border.
 */
const ZOOM_FILL = 0.82;

/**
 * A cut that moves the camera through a node, at progress `u`.
 *
 * Two scenes take part: the outer one, which holds the node and which
 * the camera moves in, and the inner one, which is set inside the
 * node's box at the scale it would have there, and shown in the outer
 * scene's coordinates. Diving in, the outer scene is the one being
 * left; pulling back out, it is the new one, and the move is the dive
 * played backward. The camera's path keeps the node's growth even:
 * its zoom is geometric about the point that stays put on screen.
 *
 * Nodes in both scenes by the same id, a box and the group that
 * stands for its inside, morph from one picture to the other, so an
 * id given to both keeps their identity through the move. The rest of
 * the outer scene fades as the camera passes it, the node's own words
 * first so they clear the way for the inside, and the inner scene
 * fades in while it is still small.
 *
 * Null when the node draws nothing to frame, which the check reports
 * before a beat commits.
 */
function zoomThrough(
  prev: PlayFrame,
  next: PlayFrame,
  zoom: ZoomTransition,
  u: number,
  morphs: MorphCache,
): PlayFrame | null {
  const out = zoom.out === true;
  const outer = out ? next : prev;
  const inner = out ? prev : next;
  const found = nameBox(zoom.zoom, outer.nodes, outer.marks);
  if (typeof found === "string" || isEmpty(found)) {
    return null;
  }
  const box = atLeast(found, ZOOM_MIN);
  const content = screenContent(inner);
  // The view of the outer scene in which the node's box holds what the
  // inner scene shows, centered and fitted.
  const fit = Math.min(
    (boxWidth(box) * ZOOM_FILL) / boxWidth(content),
    (boxHeight(box) * ZOOM_FILL) / boxHeight(content),
  );
  const insideZoom = 1 / fit;
  const inside: View = {
    center: [
      (box.x0 + box.x1) / 2 - (content.x0 + content.x1) / 2 / insideZoom,
      (box.y0 + box.y1) / 2 - (content.y0 + content.y1) / 2 / insideZoom,
    ],
    zoom: insideZoom,
    rotate: 0,
  };
  const p = ease("smooth", u);
  // How far in the camera is: 0 at the outer scene's own view, 1 inside.
  const depth = out ? 1 - p : p;
  const view = zoomView(outer.view, inside, depth);
  // The inner scene's marks in outer coordinates: what `inside` shows of
  // them is what the inner scene's own view shows of it. Widths are in
  // scene units the view scales, so they shrink with the geometry.
  const carry = multiply(invert(viewMatrix(inside)), viewMatrix(inner.view));
  const ratio = inner.view.zoom / insideZoom;
  const moved = new Map<Clip, Clip>();
  const { node: target, part } = splitPart(zoom.zoom);
  // Through a cutaway, the inside shows only through its window, which
  // widens past the frame's edges by the time the camera is through.
  const window = windowOf(outer.marks, target, part);
  const through =
    window === undefined
      ? undefined
      : windowClip(
          window,
          libm.pow(
            windowGrowth(window.path, viewBox(inside)),
            ramp(depth, 0.45, 1),
          ),
        );
  const nested = inner.marks.map((m) => {
    if (m.fixed) {
      return m;
    }
    const n = scaleMark(moveMark(m, carry, moved), ratio);
    return through === undefined
      ? n
      : { ...n, clip: [...(n.clip ?? []), through] };
  });
  const shared = new Set(
    outer.marks.filter((m) => inner.nodes.has(m.node)).map((m) => m.node),
  );
  // A part the inside scene has as a node of its name, the gut drawn
  // small in the owl and drawn large inside, grows into that node.
  const grows =
    part !== undefined &&
    !shared.has(target) &&
    !shared.has(part) &&
    inner.nodes.has(part) &&
    !outer.nodes.has(part);
  const isPart = (m: Mark): boolean =>
    grows && m.node === target && m.opening === undefined && inElement(m, part);
  // The part growing, keyed alike on both sides; drawn where the part
  // is in the outside's order, so what lies over it there, the mouse in
  // the gut, stays over it.
  let grown: Mark[] = [];
  if (grows) {
    const small = keyedAs(outer.marks.filter(isPart), part, (m) =>
      keysBelow(m, part),
    );
    const large = keyedAs(
      nested.filter((m) => m.node === part),
      part,
      (m) => m.key.split("/").slice(1),
    );
    grown = (
      out
        ? tweenMarks(large, small, p, "fade", morphs)
        : tweenMarks(small, large, p, "fade", morphs)
    ).map((m) => ({ ...m, node: part }));
  }
  const marks: Mark[] = [];
  for (const m of outer.marks) {
    if (isPart(m)) {
      marks.push(...grown);
      grown = [];
      continue;
    }
    if (shared.has(m.node)) {
      continue;
    }
    // What a cutaway shows of the outside's own drawing gives way to the
    // inside early, as words do, so the two are not seen over each other.
    const shown =
      window !== undefined &&
      m.opening === undefined &&
      m.key.startsWith(`${window.prefix}/`);
    const fade =
      m.node !== target
        ? ramp(depth, 0.35, 0.85)
        : m.glyph !== undefined || m.halo === true || shown
          ? ramp(depth, 0.03, 0.28)
          : ramp(depth, 0.45, 0.95);
    if (fade < 1) {
      // The node dived into gives way part by part; the rest go whole.
      marks.push(
        m.node !== target
          ? fadeNode(m, 1 - fade)
          : { ...m, opacity: m.opacity * (1 - fade) },
      );
    }
  }
  const outerByNode = groupByNode(outer.marks);
  const innerByNode = groupByNode(inner.marks);
  const appear = ramp(depth, 0.12, 0.45);
  for (const [id, ms] of groupByNode(nested)) {
    if (grows && id === part) {
      continue;
    }
    let own = outerByNode.get(id);
    if (own === undefined) {
      if (appear > 0) {
        marks.push(...ms.map((m) => fadeNode(m, appear)));
      }
      continue;
    }
    let mine = ms;
    if (id === target) {
      // The node's words go early even when its drawing morphs, or
      // they would sprawl across the inside as the camera nears them.
      const words = 1 - ramp(depth, 0.03, 0.28);
      own = own.map((m) =>
        m.glyph !== undefined || m.halo === true
          ? { ...m, opacity: m.opacity * words }
          : m,
      );
    } else {
      // Any other node in both scenes, a timeline carried across or a
      // heading, keeps to the screen and glides to its new place there,
      // as it would through a fade, rather than flying past the camera.
      own = heldOnScreen(own, outer.view, view);
      mine = heldOnScreen(innerByNode.get(id)!, inner.view, view);
    }
    // From the scene being left to the new one, whichever is outer.
    marks.push(
      ...(out
        ? tweenMarks(mine, own, p, "fade", morphs)
        : tweenMarks(own, mine, p, "fade", morphs)),
    );
  }
  const tones = cutTones(prev, next, p);
  const pending = next.pending ?? prev.pending;
  return {
    marks,
    view,
    nodes: next.nodes,
    caption: null,
    issues: next.issues,
    paramsRead: next.paramsRead,
    ...(pending === undefined ? {} : { pending }),
    ...(tones.length === 0 ? {} : { tones }),
  };
}

/**
 * Marks drawn under view `own`, moved so that `view` shows them where
 * `own` did.
 */
function heldOnScreen(marks: readonly Mark[], own: View, view: View): Mark[] {
  const m = multiply(invert(viewMatrix(view)), viewMatrix(own));
  const k = own.zoom / view.zoom;
  const moved = new Map<Clip, Clip>();
  return marks.map((x) => (x.fixed ? x : scaleMark(moveMark(x, m, moved), k)));
}

/** A box grown about its center to at least `min` on each side. */
function atLeast(box: Box, min: number): Box {
  const w = Math.max(0, min - boxWidth(box)) / 2;
  const h = Math.max(0, min - boxHeight(box)) / 2;
  return { x0: box.x0 - w, y0: box.y0 - h, x1: box.x1 + w, y1: box.y1 + h };
}

/**
 * What a frame shows, in screen units: the box round the marks drawn
 * under its camera, cut to the frame's 16 by 9 about its center, or
 * the whole frame when it shows nothing that the camera moves.
 */
function screenContent(frame: PlayFrame): Box {
  const toScreen = viewMatrix(frame.view);
  let box = EMPTY_BOX;
  for (const m of frame.marks) {
    if (!m.fixed && m.opacity > 0) {
      box = union(box, transformBox(toScreen, markBox(m)));
    }
  }
  const cut: Box = {
    x0: Math.max(box.x0, FRAME.x0),
    y0: Math.max(box.y0, FRAME.y0),
    x1: Math.min(box.x1, FRAME.x1),
    y1: Math.min(box.y1, FRAME.y1),
  };
  return isEmpty(cut) || boxWidth(cut) < 1e-6 || boxHeight(cut) < 1e-6
    ? FRAME
    : cut;
}

/** From scene space to screen units, as a camera's view sees it. */
function viewMatrix(view: View): Matrix {
  return multiply(
    multiply(scale(view.zoom), rotate((-view.rotate * Math.PI) / 180)),
    translate(-view.center[0], -view.center[1]),
  );
}

/**
 * A mark drawn `k` times its size: what the view scales of a mark
 * besides its geometry, its stroke, dashes, blur and glow, follows.
 */
function scaleMark(m: Mark, k: number): Mark {
  return {
    ...m,
    width: m.width * k,
    ...(m.dash === null ? {} : { dash: m.dash.map((d) => d * k) }),
    ...(m.blur === undefined ? {} : { blur: m.blur * k }),
    ...(m.glow === undefined ? {} : { glow: m.glow * k }),
  };
}

/**
 * The camera `t` of the way from view `a` to view `b`, zooming
 * geometrically about the one point of the screen the move leaves in
 * place, so a node the camera dives into grows evenly and drifts only
 * as far as it must to end up framed.
 */
function zoomView(a: View, b: View, t: number): View {
  const r = b.zoom / a.zoom;
  if (Math.abs(1 - r) < 1e-6) {
    return lerpView(a, b, t);
  }
  const grow = libm.pow(r, t);
  const zoom = a.zoom * grow;
  // The fixed point, in screen units: the point of the screen that the
  // move from a to b maps onto itself.
  const px = ((a.center[0] - b.center[0]) * b.zoom) / (1 - r);
  const py = ((a.center[1] - b.center[1]) * b.zoom) / (1 - r);
  return {
    center: [
      a.center[0] - (px * (1 - grow)) / zoom,
      a.center[1] - (py * (1 - grow)) / zoom,
    ],
    zoom,
    rotate:
      (lerpAngle((a.rotate * Math.PI) / 180, (b.rotate * Math.PI) / 180, t) *
        180) /
      Math.PI,
  };
}

/** 0 before `a`, 1 after `b`, and eased between. */
function ramp(x: number, a: number, b: number): number {
  return ease("smooth", Math.min(1, Math.max(0, (x - a) / (b - a))));
}

/**
 * The notes of a play step sounding at `t`, by their labels, swelling
 * the nodes each pulses while it sounds: a chord's all at once, a
 * sequence's each over its own note. `swell` hears which entry's notes
 * it swells for, by its label ("C4+E4+G4").
 */
function playing(
  step: PlayStep,
  s: ScheduledChange,
  t: number,
  swell: (name: string, label: string, q: number) => void,
): string[] {
  let play: ReturnType<typeof playOf>;
  try {
    play = playOf(step);
  } catch {
    return [];
  }
  const out: string[] = [];
  play.entries.forEach((entry, i) => {
    const item = s.items?.[i] ?? s;
    if (t < item.start || t >= item.end) {
      return;
    }
    out.push(...entry.label.split("+"));
    const q = ease(s.cue.ease, (t - item.start) / (item.end - item.start));
    for (const name of play.pulses[i] ?? []) {
      swell(name, entry.label, q);
    }
  });
  return out;
}

/** A key that names a note or a pitch class, as music.ts keys them. */
const NOTE_KEY = /^[A-G]#?(-?\d)?$/;

/**
 * What a play step's pulse of a name swells while one entry of its
 * notes sounds. A whole node that draws notes by name, as a Keyboard's
 * keys "C4" or a PitchClock's classes "C" are keyed, swells only those
 * sounding, so a scale lights key after key. A note it does not draw
 * swells the same note an octave or more away, nearest first, so a
 * tune running past a keyboard's top still lights as it goes; the
 * check warns of it (`movedPulses`). Any other node, and a part, swell
 * as named.
 */
function notePulses(name: string, label: string, frame: Frame): string[] {
  return pulsedNotes(name, label, frame).names;
}

/**
 * The notes of one entry a play step's pulse of a whole node finds only
 * in another octave: each as played, and the key that swells for it.
 */
export function movedPulses(
  name: string,
  label: string,
  frame: Frame,
): { note: string; key: string }[] {
  return pulsedNotes(name, label, frame).moved;
}

function pulsedNotes(
  name: string,
  label: string,
  frame: Frame,
): { names: string[]; moved: { note: string; key: string }[] } {
  const { node, part } = splitPart(name);
  const info = frame.nodes.get(node);
  if (
    part !== undefined ||
    info === undefined ||
    !frame.marks.some(
      (m) => m.node === node && elementKeys(m).some((k) => NOTE_KEY.test(k)),
    )
  ) {
    return { names: [name], moved: [] };
  }
  const found: string[] = [];
  const moved: { note: string; key: string }[] = [];
  const has = (n: string) =>
    typeof partMarks(node, n, info, frame.marks) !== "string";
  for (const note of label.split("+")) {
    let midi: number;
    try {
      midi = noteNumber(note);
    } catch {
      // A frequency or a ratio has no name to find.
      continue;
    }
    const named = [canonicalNote(midi), pitchClassName(midi)].find(has);
    if (named !== undefined) {
      found.push(`${node}.${named}`);
      continue;
    }
    for (let octaves = 1; octaves <= 8; octaves++) {
      const near = [midi - 12 * octaves, midi + 12 * octaves]
        .map(canonicalNote)
        .find(has);
      if (near !== undefined) {
        found.push(`${node}.${near}`);
        moved.push({ note: note.trim(), key: near });
        break;
      }
    }
  }
  return { names: found, moved };
}

function safeApply(scene: Scene, step: ChangeStep, library: Library): Scene {
  return tryApply(scene, step, library) ?? scene;
}

/** A step applied, or undefined where it does not apply to `scene`. */
function tryApply(
  scene: Scene,
  step: ChangeStep,
  library: Library,
): Scene | undefined {
  try {
    return applyChange(scene, step, library).scene;
  } catch {
    // Committed beats were validated; a step that no longer applies is skipped.
    return undefined;
  }
}

/**
 * How far each name has got through a live change. A staggered change
 * gives each item its own progress, so an item not yet begun shows as
 * before the change and one finished shows as after it; otherwise every
 * name has the change's own.
 */
function itemProgress(
  s: ScheduledChange,
  t: number,
  p: number,
): (name: string) => number {
  if (s.items === undefined) {
    return () => p;
  }
  const byName = new Map<string, number>();
  for (const item of s.items) {
    const raw = (t - item.start) / Math.max(1e-6, item.end - item.start);
    const q = raw <= 0 ? 0 : raw >= 1 ? 1 : ease(s.cue.ease, raw);
    for (const name of item.names) {
      byName.set(name, q);
    }
  }
  return (name) => byName.get(name) ?? p;
}

function boxCenter(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** Marks moved by the offset from one point to another. */
function shifted(marks: readonly Mark[], from: Vec, to: Vec): Mark[] {
  const m = translate(to[0] - from[0], to[1] - from[1]);
  return marks.map((mark) => ({ ...mark, matrix: multiply(m, mark.matrix) }));
}

/**
 * Where a travelling node's center is at progress `t`, on its way from
 * `from` to `to`. "arc" hops over, bowing up and to the side, as a
 * marker climbing a step would. A list of names is a route: the node
 * passes through each in order, along connectors and arrows by their
 * shafts, as they stood when it set out.
 */
function travelPoint(
  via: "arc" | readonly string[],
  from: Vec,
  to: Vec,
  t: number,
  waypointOf: (name: string) => Waypoint | null,
): Vec {
  if (via === "arc") {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) {
      return to;
    }
    // The normal on the upper side; straight up or down, the left.
    let nx = -dy / length;
    let ny = dx / length;
    if (ny < -1e-9) {
      nx = -nx;
      ny = -ny;
    }
    // A quadratic peaks at half its control point's offset.
    const bow = 0.6 * length;
    const c: Vec = [
      (from[0] + to[0]) / 2 + nx * bow,
      (from[1] + to[1]) / 2 + ny * bow,
    ];
    const u = 1 - t;
    return [
      u * u * from[0] + 2 * u * t * c[0] + t * t * to[0],
      u * u * from[1] + 2 * u * t * c[1] + t * t * to[1],
    ];
  }
  const points: Vec[] = [from];
  for (const name of via) {
    const w = waypointOf(name);
    if (w === null) {
      continue;
    }
    if ("shafts" in w) {
      for (const shaft of w.shafts) {
        const last = points.at(-1)!;
        let samples = sampled(shaft);
        if (shaft.some((sub) => sub.closed)) {
          // Round a loop once, from the point of it nearest, back to it.
          const near = samples.reduce(
            (best, q, k) =>
              distance(last, q) < distance(last, samples[best]!) ? k : best,
            0,
          );
          samples = [...samples.slice(near, -1), ...samples.slice(0, near + 1)];
        } else {
          const a = samples[0]!;
          const b = samples.at(-1)!;
          // Travelled from whichever end is nearer.
          if (distance(last, b) < distance(last, a)) {
            samples.reverse();
          }
        }
        points.push(...samples);
      }
    } else {
      points.push(w.at);
    }
  }
  points.push(to);
  return pointAt(smooth(points), t) ?? to;
}

/**
 * Where the player has nodes that a set sends to new places at
 * progress `t` of their travel: from where each stood in `before`,
 * straight or by the set's way, for evaluating a moment of the travel
 * as `evaluateScene`'s `move`. A route's names are read in `before`.
 */
export function travelMoves(
  ids: readonly string[],
  before: Frame,
  t: number,
  via?: SetStep["via"],
): Map<string, Move> {
  const moves = new Map<string, Move>();
  for (const id of ids) {
    const was = before.nodes.get(id);
    if (was === undefined) {
      continue;
    }
    const from = boxCenter(was.box);
    moves.set(id, {
      from,
      box: was.box,
      scale: was.scale,
      t,
      ...(via === undefined
        ? {}
        : {
            at: (to: Vec) =>
              travelPoint(via, from, to, t, (name) =>
                waypoint(name, before, true),
              ),
          }),
    });
  }
  return moves;
}

/** A path as points along it, evenly by arc length. */
function sampled(path: Path, n = 32): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const q = pointAt(path, i / n);
    if (q !== null) {
      out.push(q);
    }
  }
  return out;
}

function distance(a: Vec, b: Vec): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** What a name in a flow or a travel path stands for: paths, or a point. */
type Waypoint = { shafts: Path[] } | { at: Vec };

/**
 * What a name in a flow or a travel path stands for in a frame: the
 * shafts of a connector, an arrow or a Cycle, in order, or a point, the
 * center of a node with none, or of a part, or an anchor. A node's
 * shafts are its marks keyed "shaft"; failing those, its longest
 * stroked open path, the curve of a Line or a Plot. A part drawn only
 * as open strokes, a keyed curve, is its longest stroke likewise.
 *
 * A route a node travels may also be an outline: with `outlines`, a
 * node that draws paths and no text stands for its longest path, open
 * or closed, stroked or filled, as a closed Shape or a Blob traced as
 * a route. A labeled shape, such as a Box, still stands for its center,
 * since a route through a box goes through it, not round it; and a
 * flow, which carries a copy through boxes, keeps to centers too.
 */
function waypoint(
  name: string,
  frame: Frame,
  outlines = false,
): Waypoint | null {
  const { node, part } = splitPart(name);
  const info = frame.nodes.get(node);
  if (info === undefined) {
    return null;
  }
  if (part !== undefined) {
    const box = info.parts[part];
    if (box !== undefined) {
      return { at: boxCenter(box) };
    }
    const anchor = info.anchors[part];
    if (anchor !== undefined) {
      return { at: anchor };
    }
    const marks = elementMarks(frame.marks, node, part);
    // A part that is an arrow of its own, as a graph's edge or a
    // cycle's arc is, is traveled along its shaft like a connector.
    const shafts = marks
      .filter((m) => m.key.endsWith("/shaft"))
      .map((m) => transformPath(m.path, m.matrix))
      .filter((path) => pathLength(path) > 0);
    if (shafts.length > 0) {
      return { shafts };
    }
    // A part that is a line, a keyed curve such as an intestine drawn
    // as a stroke, is travelled along as drawn, start to end, rather
    // than through its middle, which a winding line need not pass near.
    const lines = marks
      .filter(
        (m) =>
          m.glyph === undefined &&
          m.fill === null &&
          m.stroke !== null &&
          m.path.every((sub) => !sub.closed),
      )
      .map((m) => transformPath(m.path, m.matrix))
      .filter((path) => pathLength(path) > 0);
    if (lines.length > 0 && lines.length === marks.length) {
      return {
        shafts: [
          lines.reduce((a, b) => (pathLength(b) > pathLength(a) ? b : a)),
        ],
      };
    }
    const drawn = marksBox(marks);
    return drawn === undefined ? null : { at: boxCenter(drawn) };
  }
  const own = frame.marks.filter((m) => m.node === node && !m.fixed);
  const shape =
    outlines && own.length > 0 && own.every((m) => m.glyph === undefined);
  const drawn = own.filter((m) =>
    shape
      ? m.stroke !== null || m.fill !== null
      : m.stroke !== null && m.fill === null,
  );
  const keyed = drawn.filter((m) => m.key.endsWith("/shaft"));
  const paths = (keyed.length > 0 ? keyed : drawn)
    .map((m) => transformPath(m.path, m.matrix))
    .filter((path) => pathLength(path) > 0);
  if (paths.length === 0) {
    return { at: boxCenter(info.box) };
  }
  return keyed.length > 0
    ? { shafts: paths }
    : {
        shafts: [
          paths.reduce((a, b) => (pathLength(b) > pathLength(a) ? b : a)),
        ],
      };
}

function findNode(scene: Scene, id: string): SceneNode | undefined {
  return scene.nodes.find((n) => n.id === id);
}

/** The layout that arranges a node, if one does. */
function layoutOf(
  scene: Scene,
  id: string,
  library: Library,
): string | undefined {
  return scene.nodes.find((n) => {
    const items = arrangedItems(library.get(n.use), n.props);
    return items?.includes(id) === true;
  })?.id;
}

function groupByNode(marks: readonly Mark[]): Map<string, Mark[]> {
  const out = new Map<string, Mark[]>();
  for (const m of marks) {
    let list = out.get(m.node);
    if (list === undefined) {
      list = [];
      out.set(m.node, list);
    }
    list.push(m);
  }
  return out;
}

function lerpView(a: View, b: View, t: number): View {
  // Zoom interpolates geometrically, so a zoom in feels even all the way.
  return {
    center: [
      lerp(a.center[0], b.center[0], t),
      lerp(a.center[1], b.center[1], t),
    ],
    zoom: a.zoom * libm.pow(b.zoom / a.zoom, t),
    rotate:
      (lerpAngle((a.rotate * Math.PI) / 180, (b.rotate * Math.PI) / 180, t) *
        180) /
      Math.PI,
  };
}

/**
 * The line captioned at `t`: the one being said, or one that rests,
 * through its rest, so the invitation stays to read while the viewer
 * tries what it invites them to.
 */
function captionAt(s: Schedule, t: number): PlayFrame["caption"] {
  for (const line of s.lines) {
    if (t >= line.start && t < line.end + (line.rest === true ? REST : 0)) {
      let word = 0;
      for (let i = 0; i < line.words.length; i++) {
        if (line.words[i]! <= t) {
          word = i;
        }
      }
      return {
        line: line.id,
        text: line.text,
        word,
        ...(line.cite === undefined ? {} : { cite: line.cite }),
      };
    }
  }
  return null;
}

/** How much a pulse swells a node at its height. */
const PULSE = 0.12;

/**
 * The ring a pulse of an anchor draws, `q` of the way through: a point
 * has nothing to swell, so the ring a focus would draw there comes in,
 * swells as a pulsed node does but more, settles and goes. Null for any
 * other name.
 */
function pingOf(name: string, q: number, frame: Frame): Mark | null {
  const { node, part } = splitPart(name);
  const info = frame.nodes.get(node);
  if (
    part === undefined ||
    info === undefined ||
    !isBareAnchor(node, part, info, frame.marks)
  ) {
    return null;
  }
  const k = libm.sin(Math.PI * q);
  return anchorRing(
    node,
    part,
    info.anchors[part]!,
    info.fixed,
    1 + PING * k,
    Math.min(1, 3 * k),
  );
}

/** How much a pulse swells the ring round an anchor at its height. */
const PING = 0.4;

/**
 * What a pulse swells, and about which point: a whole node about the
 * center of its box, or a part of one ("nucleus.nucleolus") about the
 * center of the part. A part's marks are matched by key, so the marks
 * of the frame being drawn, which may be mid-change, still match.
 */
function pulseOf(
  name: string,
  frame: Frame,
): { node: string; center: Vec; swells: (m: Mark) => boolean } | null {
  const { node, part } = splitPart(name);
  const info = frame.nodes.get(node);
  if (info === undefined) {
    return null;
  }
  if (part === undefined) {
    const b = info.box;
    // A Bundle draws nothing; what it holds swells, about their middle.
    const held = info.holds === undefined ? null : new Set(info.holds);
    return {
      node,
      center: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
      swells: (m) => m.node === node || held?.has(m.node) === true,
    };
  }
  // A set of a layout's items, as a grid's row, swells together about
  // the middle of the set.
  const group = info.groups?.[part];
  if (group !== undefined) {
    const members = new Set(group);
    const b =
      info.parts[part] ??
      marksBox(frame.marks.filter((m) => members.has(m.node)));
    if (b === undefined) {
      return null;
    }
    return {
      node,
      center: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
      swells: (m) => members.has(m.node),
    };
  }
  const found = partMarks(node, part, info, frame.marks);
  if (typeof found === "string") {
    return null;
  }
  const keys = new Set(found.map((m) => m.key));
  const b = info.parts[part] ?? marksBox(found)!;
  return {
    node,
    center: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
    swells: (m) => m.node === node && keys.has(m.key),
  };
}

/**
 * Which marks a shake or a flash of a name takes: a whole node's, a
 * Bundle's with all it holds, or a part's, as a pulse finds them. Null
 * when the frame has no such name.
 */
function emphasized(name: string, frame: Frame): ((m: Mark) => boolean) | null {
  const found = pulseOf(name, frame);
  if (found === null) {
    return null;
  }
  const held = frame.nodes.get(found.node)?.holds;
  return (m) =>
    (m.node === found.node || held?.includes(m.node) === true) &&
    found.swells(m);
}

/** How far a shake moves a node at its height, in scene units. */
const SHAKE_NODE = 0.08;

/** How far a shake of the whole picture moves it, in scene units. */
const SHAKE_VIEW = 0.15;

/** How far a flash takes lines and letters toward its color, at its height. */
const FLASH = 0.85;

/** The highest a flash of the whole picture covers it. */
const SCREEN_FLASH = 0.85;

/**
 * A mark lit by a flash at strength `k`: its lines and letters taken
 * most of the way toward the flash's color, and the fills behind them
 * only a little, so a flashed label stays legible on its box.
 */
function tint(m: Mark, color: RGBA, k: number): Mark {
  const toward = (paint: RGBA | null, by: number): RGBA | null =>
    paint === null
      ? null
      : lerpColor(paint, [color[0], color[1], color[2], paint[3]], by);
  const fill = m.glyph === undefined ? FLASH_FILL : FLASH;
  return {
    ...m,
    fill: toward(m.fill, fill * k),
    stroke: toward(m.stroke, FLASH * k),
  };
}

/** How far a flash takes the fills of shapes toward its color. */
const FLASH_FILL = 0.3;

/** How far outside what it flashes a flash's ring runs. */
const RING_PAD = 0.12;

/**
 * The ring a flash draws round what it lights, at strength `k`: a
 * rounded outline in the flash's color just outside the marks' box.
 */
function flashRing(
  lit: readonly Mark[],
  color: RGBA,
  k: number,
  key: string,
): Mark | null {
  const box = marksBox(lit);
  if (box === undefined) {
    return null;
  }
  const node = lit[0]!.node;
  return {
    key: `${node}/${key}`,
    node,
    path: rectPath(
      box.x0 - RING_PAD,
      box.y0 - RING_PAD,
      box.x1 - box.x0 + 2 * RING_PAD,
      box.y1 - box.y0 + 2 * RING_PAD,
      RING_PAD * 1.5,
    ),
    matrix: IDENTITY,
    fill: null,
    stroke: color,
    width: 0.05,
    dash: null,
    opacity: k,
    cap: "round",
    join: "round",
    fixed: lit[0]!.fixed,
  };
}

/**
 * A flash of the whole picture: a sheet of color over the frame, in
 * screen space so the camera does not move it, at strength `k`.
 */
function screenFlash(index: number, color: RGBA, k: number): Mark {
  return {
    key: `${FLASH_NODE}/flash${index}`,
    node: FLASH_NODE,
    // Twice the frame, so a view of any shape is covered.
    path: rectPath(
      -FRAME_WIDTH,
      -FRAME_HEIGHT,
      2 * FRAME_WIDTH,
      2 * FRAME_HEIGHT,
    ),
    matrix: IDENTITY,
    fill: color,
    stroke: null,
    width: 0,
    dash: null,
    opacity: SCREEN_FLASH * k,
    cap: "round",
    join: "round",
    fixed: true,
  };
}

/**
 * The node a flash of the whole picture is drawn as. It names no node
 * of the scene, so nothing an author writes can collide with it.
 */
const FLASH_NODE = "$flash";

/** The scene a flow's tag is drawn from: one small Box at 0,0. */
export function flowTagScene(label: string, color: string): Scene {
  return {
    name: "tag",
    nodes: [
      {
        id: "tag",
        use: "Box",
        props: { label, color, size: 0.3, pad: 0.12, radius: 0.08 },
      },
    ],
    params: {},
    camera: {},
  };
}

/**
 * Where an animate starts from in a scene: a param's value, or for
 * "t.rate" the clock's rate. Undefined for one that is not a number.
 */
/**
 * The leg an animated param is on at time `t`, from the value it set
 * out from to the one it lands on: for a step through several values,
 * the stage under way; for one out and home, the way out or the way
 * back. Undefined between stages, at rest, and for a clock's rate.
 */
function legOf(
  step: ParamMove,
  s: ScheduledChange,
  from: number,
  t: number,
): readonly [number, number] | undefined {
  if (step.animate.endsWith(".rate")) {
    return undefined;
  }
  if (typeof step.to === "object") {
    const values = step.to;
    const k = (s.stages ?? []).findIndex(
      (stage) => stage.start <= t && t < stage.end,
    );
    return k < 0 || values[k] === undefined
      ? undefined
      : [k === 0 ? from : values[k - 1]!, values[k]];
  }
  const to = step.to as number;
  if (s.cue.times !== undefined) {
    const raw = (t - s.start) / Math.max(1e-6, s.end - s.start);
    const u = raw * s.cue.times;
    return u - Math.floor(u) < 0.5 ? [from, to] : [to, from];
  }
  return [from, to];
}

function animatedFrom(scene: Scene, name: string): number | undefined {
  if (name.endsWith(".rate")) {
    return clockRate(scene.params[name.slice(0, -".rate".length)]);
  }
  const value = paramValue(scene.params[name]);
  return typeof value === "number" ? value : undefined;
}

/**
 * The packet of a flow at progress `p`: a dot with a halo, a value on
 * a tag, or the drawing of the flow's shape, travelling its route by
 * arc length. The route runs along each connector's or arrow's shafts
 * in order, jumping the nodes between them as a request passes through,
 * and through each point (a node with no shaft, a part, an anchor) on
 * a smooth curve. A shaft is travelled from whichever end is nearer
 * where the route has got to, so a value read along a double-headed
 * bus and one written along it go opposite ways.
 */
export function flowPacket(
  step: FlowStep,
  index: number,
  frame: Frame,
  p: number,
  tag: (label: string, color: string) => readonly Mark[],
): Mark[] {
  const ids = typeof step.flow === "string" ? [step.flow] : step.flow;
  const legs: { path: Path; length: number }[] = [];
  let run: Vec[] = [];
  const leg = (path: Path) => {
    const length = pathLength(path);
    if (length > 0) {
      legs.push({ path, length });
    }
  };
  for (const name of ids) {
    const w = waypoint(name, frame);
    if (w === null) {
      continue;
    }
    if ("at" in w) {
      const last = legs.at(-1);
      if (run.length === 0 && last !== undefined) {
        // From the end of the shaft before.
        const end = pointAt(last.path, 1);
        if (end !== null) {
          run.push(end);
        }
      }
      run.push(w.at);
      continue;
    }
    for (const drawn of w.shafts) {
      // Where the route has got to: the last point passed through, or
      // the end of the shaft before.
      const last = legs.at(-1);
      const here =
        run.at(-1) ?? (last === undefined ? null : pointAt(last.path, 1));
      const a = pointAt(drawn, 0);
      const b = pointAt(drawn, 1);
      const shaft =
        here !== null &&
        a !== null &&
        b !== null &&
        distance(here, b) < distance(here, a)
          ? reversePath(drawn)
          : drawn;
      if (run.length > 0) {
        const start = pointAt(shaft, 0);
        if (start !== null) {
          run.push(start);
        }
        leg(smooth(run));
        run = [];
      }
      leg(shaft);
    }
  }
  if (run.length > 1) {
    leg(smooth(run));
  }
  const total = legs.reduce((t, x) => t + x.length, 0);
  if (total === 0) {
    return [];
  }
  // A packet lost stops where it is lost, and fades there.
  const lost = step.lost;
  let at = (lost === undefined ? p : Math.min(p, lost)) * total;
  let point: Vec | null = null;
  for (const x of legs) {
    if (at <= x.length || x === legs.at(-1)) {
      point = pointAt(x.path, Math.min(1, at / x.length));
      break;
    }
    at -= x.length;
  }
  if (point === null) {
    return [];
  }
  const fade =
    lost === undefined || p <= lost
      ? Math.min(1, p * 10, lost === undefined ? (1 - p) * 10 : 1)
      : Math.max(0, 1 - (p - lost) / (1 - lost));
  const owner = splitPart(ids[0]!).node;
  if (step.label !== undefined) {
    const m = translate(point[0], point[1]);
    return tag(step.label, step.color ?? "yellow").map((mark) => ({
      ...mark,
      key: `${owner}/flow${index}/${mark.key}`,
      node: owner,
      matrix: multiply(m, mark.matrix),
      opacity: mark.opacity * fade,
    }));
  }
  if (step.shape !== undefined) {
    const shape = frame.nodes.get(step.shape);
    if (shape === undefined) {
      return [];
    }
    const c = boxCenter(shape.box);
    const m = translate(point[0] - c[0], point[1] - c[1]);
    return frame.marks
      .filter((mark) => mark.node === step.shape && !mark.fixed)
      .map((mark) => ({
        ...mark,
        key: `${owner}/flow${index}/${mark.key}`,
        node: owner,
        matrix: multiply(m, mark.matrix),
        opacity: mark.opacity * fade,
      }));
  }
  const color = parseColor(step.color ?? "yellow");
  const dot = (key: string, r: number, opacity: number): Mark => ({
    key: `${owner}/flow${index}/${key}`,
    node: owner,
    path: circlePath(point[0], point[1], r),
    matrix: IDENTITY,
    fill: color,
    stroke: null,
    width: 0,
    dash: null,
    opacity: opacity * fade,
    cap: "round",
    join: "round",
    fixed: false,
  });
  return [dot("halo", 0.22, 0.3), dot("core", 0.1, 1)];
}
