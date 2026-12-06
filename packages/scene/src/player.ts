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
 * there.
 */

import type { Beat, ChangeStep, FlowStep, Folded } from "./beat.ts";
import { applyChange, foldBeat, isSay } from "./beat.ts";
import type { Library } from "./component.ts";
import type { Blend } from "./evaluate.ts";
import { evaluateScene, partMarks } from "./evaluate.ts";
import { parseColor } from "./color.ts";
import type { Vec } from "./geometry.ts";
import {
  IDENTITY,
  lerp,
  lerpAngle,
  multiply,
  scale,
  translate,
} from "./geometry.ts";
import type { Path } from "./path.ts";
import {
  circle as circlePath,
  pathLength,
  pointAt,
  transformPath,
} from "./path.ts";
import type { Frame, Mark, NodeInfo, View } from "./mark.ts";
import type { Scene, SceneNode } from "./scene.ts";
import { EMPTY_SCENE, isClock, splitPart } from "./scene.ts";
import { marksBox } from "./parts.ts";
import type { LineTiming, Schedule, ScheduledChange } from "./schedule.ts";
import { schedule } from "./schedule.ts";
import type { Shaper } from "./shape.ts";
import {
  MorphCache,
  carryHeads,
  ease,
  enterMark,
  exitMark,
  tweenMarks,
  tweenMembership,
} from "./tween.ts";

/** How long the cut between two scenes takes when playing straight through. */
export const SCENE_TRANSITION = 1.1;

/**
 * How long a viewer held chapters at their ends before going on, in
 * seconds by chapter index. Clocks ran on meanwhile, so they count it.
 */
export type Holds = ReadonlyMap<number, number>;

const NO_HOLDS: Holds = new Map();

/** One committed beat, as the player needs it. */
export interface Chapter {
  readonly id: string;
  readonly beat: Beat;
  readonly library: Library;
}

/**
 * Alone: a chapter by itself.
 * In sequence: after the one before, with any scene cut.
 */
export type PlayMode = "alone" | "sequence";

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
  } | null;
  readonly issues: Frame["issues"];
  /** The params the picture reads, for showing only the controls that matter. */
  readonly paramsRead: ReadonlySet<string>;
  readonly pending?: Promise<unknown>;
}

interface Loaded {
  readonly chapter: Chapter;
  readonly before: Scene;
  readonly folded: Folded;
  readonly timing: Map<string, LineTiming>;
  schedule: Schedule;
}

export class Player {
  readonly #shaper: Shaper;
  readonly #chapters: Loaded[] = [];
  readonly #morphs = new MorphCache();

  constructor(shaper: Shaper) {
    this.#shaper = shaper;
  }

  get length(): number {
    return this.#chapters.length;
  }

  ids(): string[] {
    return this.#chapters.map((c) => c.chapter.id);
  }

  /** Adds the next chapter, folded from where the last one ended. */
  push(chapter: Chapter): void {
    const before = this.#chapters.at(-1)?.folded.end ?? EMPTY_SCENE;
    const folded = foldBeat(before, chapter.beat, chapter.library);
    const timing = new Map<string, LineTiming>();
    this.#chapters.push({
      chapter,
      before,
      folded,
      timing,
      schedule: schedule(folded, timing),
    });
  }

  /**
   * Puts new versions of chapters in place, matched by id, and folds
   * every chapter from the earliest of them on again, since each one
   * starts where the one before it ends. A replaced chapter loses its
   * narration timing, which belonged to the lines it had; the caller
   * sets the timing its new lines have.
   */
  replace(chapters: readonly Chapter[]): void {
    let from = this.#chapters.length;
    const replaced = new Map<number, Chapter>();
    for (const chapter of chapters) {
      const i = this.index(chapter.id);
      if (i < 0) {
        throw new Error(`there is no chapter ${chapter.id} to replace`);
      }
      replaced.set(i, chapter);
      from = Math.min(from, i);
    }
    for (let i = from; i < this.#chapters.length; i++) {
      const old = this.#chapters[i]!;
      const chapter = replaced.get(i) ?? old.chapter;
      const timing = replaced.has(i)
        ? new Map<string, LineTiming>()
        : old.timing;
      const before = this.#chapters[i - 1]?.folded.end ?? EMPTY_SCENE;
      const folded = foldBeat(before, chapter.beat, chapter.library);
      this.#chapters[i] = {
        chapter,
        before,
        folded,
        timing,
        schedule: schedule(folded, timing),
      };
    }
  }

  /** Takes the last chapter away. */
  pop(): void {
    this.#chapters.pop();
  }

  /** Records a line's real timing and reschedules its chapter. */
  setTiming(id: string, line: string, timing: LineTiming): void {
    const c = this.#chapters.find((x) => x.chapter.id === id);
    if (c !== undefined) {
      c.timing.set(line, timing);
      c.schedule = schedule(c.folded, c.timing);
    }
  }

  index(id: string): number {
    return this.#chapters.findIndex((c) => c.chapter.id === id);
  }

  schedule(index: number): Schedule {
    return this.#chapters[index]!.schedule;
  }

  /** The params as they stand at the end of a chapter. */
  params(index: number): Scene["params"] {
    return this.#chapters[index]!.folded.end.params;
  }

  /** Whether a chapter opens a new scene (and so has a cut before it in sequence). */
  opens(index: number): boolean {
    return index > 0 && this.#chapters[index]!.chapter.beat.scene !== undefined;
  }

  /** The time a chapter takes to play, including its scene cut in sequence. */
  duration(index: number, mode: PlayMode): number {
    const c = this.#chapters[index]!;
    return (
      c.schedule.duration +
      (mode === "sequence" && this.opens(index) ? SCENE_TRANSITION : 0)
    );
  }

  /**
   * The picture at time `t` into chapter `index`. `holds` tells how long
   * a viewer held earlier chapters at their ends, which their clocks
   * counted, so that a clock carries on from what was last shown.
   */
  frame(
    index: number,
    t: number,
    mode: PlayMode,
    params?: Readonly<Record<string, number | boolean>>,
    holds: Holds = NO_HOLDS,
  ): PlayFrame {
    let local = t;
    if (mode === "sequence" && this.opens(index)) {
      if (t < SCENE_TRANSITION) {
        return this.#cut(index, t / SCENE_TRANSITION, params, holds);
      }
      local = t - SCENE_TRANSITION;
    }
    return this.#within(index, local, params, holds);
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
  ): PlayFrame {
    const c = this.#chapters[index]!;
    const t = c.schedule.duration + (holds.get(index) ?? 0);
    return this.#within(index, t, params, holds);
  }

  /**
   * When step `step` (from 0) of chapter `index` is done: a change's end,
   * or a line's start. A still of the state after a step shows its clocks
   * at this time.
   */
  stepTime(index: number, step: number): number {
    const c = this.#chapters[index]!;
    const change = c.schedule.changes.find((s) => s.cue.step === step);
    if (change !== undefined) {
      return change.end;
    }
    const says = c.folded.script.slice(0, step + 1).filter(isSay).length;
    const line = c.folded.lines[says - 1];
    return c.schedule.lines.find((l) => l.id === line?.id)?.start ?? 0;
  }

  /** The clock params of chapter `index` at time `t` into it. */
  clocks(
    index: number,
    t: number,
    holds: Holds = NO_HOLDS,
  ): Record<string, number> {
    const out: Record<string, number> = {};
    const params = this.#chapters[index]!.folded.start.params;
    for (const [name, def] of Object.entries(params)) {
      if (isClock(def) && typeof def.value === "number") {
        out[name] = def.value + this.#counted(index, name, holds) + t;
      }
    }
    return out;
  }

  /**
   * The seconds a clock counted before chapter `index`: the lengths of
   * the chapters back to the one that declared it, and any time they
   * were held at their ends.
   */
  #counted(index: number, name: string, holds: Holds): number {
    let total = 0;
    for (let i = index; i > 0; i--) {
      const before = this.#chapters[i - 1]!;
      if (
        this.#chapters[i]!.chapter.beat.params?.[name] !== undefined ||
        !isClock(before.folded.end.params[name])
      ) {
        break;
      }
      total += before.schedule.duration + (holds.get(i - 1) ?? 0);
    }
    return total;
  }

  #within(
    index: number,
    t: number,
    overrides: Readonly<Record<string, number | boolean>> | undefined,
    holds: Holds,
  ): PlayFrame {
    const c = this.#chapters[index]!;
    const script = c.folded.script;
    let done = c.folded.start;
    let target = c.folded.start;
    const live: {
      s: ScheduledChange;
      p: number;
      /** A node's or pulsed name's own progress, which a stagger sets. */
      of: (name: string) => number;
    }[] = [];
    for (const s of c.schedule.changes) {
      const step = script[s.cue.step] as ChangeStep;
      const raw = (t - s.start) / Math.max(1e-6, s.end - s.start);
      if (raw < 0) {
        continue;
      }
      const p = ease(s.cue.ease, raw);
      if ("animate" in step && typeof step.to === "number" && raw < 1) {
        // A param caught mid-way takes its in-between value in both scenes.
        const from = target.params[step.animate]?.value;
        const value =
          typeof from === "number" ? lerp(from, step.to, p) : step.to;
        const partial = { ...step, to: value };
        done = safeApply(done, partial);
        target = safeApply(target, partial);
        continue;
      }
      target = safeApply(target, step);
      if (raw >= 1) {
        done = safeApply(done, step);
      } else {
        live.push({ s, p, of: itemProgress(s, t, p) });
      }
    }
    // A clock comes last: nothing the user does can set one.
    const params = { ...overrides, ...this.clocks(index, t, holds) };
    const doneFrame = evaluateScene(done, c.chapter.library, this.#shaper, {
      params,
      lint: false,
    });
    // Nodes that a live change sets are blended between their props
    // before and after it.
    const blend = new Map<string, Blend>();
    const structural = new Set<string>();
    for (const { s, of } of live) {
      const step = script[s.cue.step] as ChangeStep;
      if ("focus" in step) {
        // A focus fades every node between how bright it was and will be.
        for (const id of s.cue.nodes) {
          structural.add(id);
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
          JSON.stringify(before.place) !== JSON.stringify(after.place) ||
          before.opacity !== after.opacity ||
          before.z !== after.z
        ) {
          structural.add(id);
        }
        // A turn is blended too, so the node swings round rather than
        // morphing straight across to where it ends.
        blend.set(id, {
          from: before.props,
          ...((before.rotate ?? 0) === (after.rotate ?? 0)
            ? {}
            : { rotate: before.rotate ?? 0 }),
          t: of(id),
        });
      }
    }
    const targetFrame = evaluateScene(target, c.chapter.library, this.#shaper, {
      params,
      lint: false,
      blend,
    });
    const progress = new Map<
      string,
      { p: number; style: ScheduledChange["cue"]["style"] }
    >();
    // Emphasis changes no node, so it must not hold back one that another
    // change is bringing in or taking out: a pulse or a flow sets no
    // progress, and a focus only where nothing else is under way.
    const emphasis = (step: ChangeStep) =>
      "pulse" in step || "flow" in step || "focus" in step;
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
    const morphing = new Set<string>([
      ...structural,
      ...(targetFrame.unblended ?? []),
    ]);
    const doneMarks = groupByNode(doneFrame.marks);
    const targetMarks = groupByNode(targetFrame.marks);
    const marks: Mark[] = [];
    // Leaving nodes first, so what arrives draws over what goes.
    for (const [id, ms] of doneMarks) {
      if (!targetMarks.has(id)) {
        const pr = progress.get(id);
        const p = pr?.p ?? 1;
        const leaving: Mark[] = [];
        ms.forEach((m, i) => {
          const e = exitMark(m, p, pr?.style ?? "auto", i, ms.length);
          if (e !== null) {
            leaving.push(e);
          }
        });
        marks.push(...carryHeads(leaving, ms));
      }
    }
    for (const [id, ms] of targetMarks) {
      const pr = progress.get(id);
      if (pr === undefined) {
        marks.push(...ms);
      } else if (!doneMarks.has(id)) {
        const arriving: Mark[] = [];
        ms.forEach((m, i) => {
          const e = enterMark(m, pr.p, pr.style ?? "auto", i, ms.length);
          if (e !== null) {
            arriving.push(e);
          }
        });
        marks.push(...carryHeads(arriving, ms));
      } else if (morphing.has(id)) {
        marks.push(
          ...tweenMarks(
            doneMarks.get(id)!,
            ms,
            pr.p,
            pr.style ?? "auto",
            this.#morphs,
          ),
        );
      } else {
        // Props blended: what both sides draw moves with the blend, and
        // pieces that appear or vanish arrive and leave instead of popping.
        marks.push(
          ...tweenMembership(doneMarks.get(id)!, ms, pr.p, pr.style ?? "auto"),
        );
      }
    }
    // Emphasis that changes nothing: drawn only while its step runs.
    for (const { s, p, of } of live) {
      const step = script[s.cue.step] as ChangeStep;
      if ("pulse" in step) {
        const names =
          typeof step.pulse === "string" ? [step.pulse] : step.pulse;
        for (const name of names) {
          const k = 1 + PULSE * Math.sin(Math.PI * of(name));
          const swell = pulseOf(name, targetFrame);
          if (swell === null) {
            continue;
          }
          const [cx, cy] = swell.center;
          const around = multiply(
            translate(cx, cy),
            multiply(scale(k), translate(-cx, -cy)),
          );
          for (let i = 0; i < marks.length; i++) {
            const m = marks[i]!;
            if (m.node === swell.node && !m.fixed && swell.swells(m)) {
              marks[i] = { ...m, matrix: multiply(around, m.matrix) };
            }
          }
        }
      } else if ("flow" in step) {
        marks.push(...flowPacket(step, s.cue.step, targetFrame, p));
      }
    }
    let view = targetFrame.view;
    const camera = live.find(({ s }) => s.cue.camera === true);
    if (camera !== undefined) {
      view = lerpView(doneFrame.view, targetFrame.view, camera.p);
    }
    const caption = captionAt(c.schedule, t);
    const pending = targetFrame.pending ?? doneFrame.pending;
    return {
      marks,
      view,
      nodes: targetFrame.nodes,
      caption,
      issues: targetFrame.issues,
      paramsRead: targetFrame.paramsRead,
      ...(pending === undefined ? {} : { pending }),
    };
  }

  /** The cut into chapter `index` from the end of the one before, at progress `u`. */
  #cut(
    index: number,
    u: number,
    params: Readonly<Record<string, number | boolean>> | undefined,
    holds: Holds,
  ): PlayFrame {
    const prev = this.end(index - 1, params, holds);
    const next = this.#within(index, 0, params, holds);
    const kind =
      this.#chapters[index]!.chapter.beat.scene?.transition ?? "fade";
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
      if (kind === "slide") {
        out.push({
          ...m,
          matrix: multiply(translate(-16 * q, 0), m.matrix),
          opacity: m.opacity * (1 - q),
        });
      } else if (kind === "zoom") {
        out.push({
          ...m,
          matrix: multiply(scale(1 + q), m.matrix),
          opacity: m.opacity * (1 - q),
        });
      } else {
        out.push({ ...m, opacity: m.opacity * (1 - q) });
      }
    }
    const prevByNode = groupByNode(prev.marks);
    for (const [id, ms] of groupByNode(next.marks)) {
      const old = prevByNode.get(id);
      out.push(
        ...(old === undefined
          ? ms
          : tweenMarks(old, ms, p, "fade", this.#morphs)),
      );
    }
    return {
      marks: out,
      view: lerpView(prev.view, next.view, p),
      nodes: next.nodes,
      caption: null,
      issues: next.issues,
      paramsRead: next.paramsRead,
    };
  }
}

function safeApply(scene: Scene, step: ChangeStep): Scene {
  try {
    return applyChange(scene, step).scene;
  } catch {
    // Committed beats were validated; a step that no longer applies is skipped.
    return scene;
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

function findNode(scene: Scene, id: string): SceneNode | undefined {
  return scene.nodes.find((n) => n.id === id);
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
    zoom: a.zoom * (b.zoom / a.zoom) ** t,
    rotate:
      (lerpAngle((a.rotate * Math.PI) / 180, (b.rotate * Math.PI) / 180, t) *
        180) /
      Math.PI,
  };
}

function captionAt(s: Schedule, t: number): PlayFrame["caption"] {
  for (const line of s.lines) {
    if (t >= line.start && t < line.end) {
      let word = 0;
      for (let i = 0; i < line.words.length; i++) {
        if (line.words[i]! <= t) {
          word = i;
        }
      }
      return { line: line.id, text: line.text, word };
    }
  }
  return null;
}

/** How much a pulse swells a node at its height. */
const PULSE = 0.12;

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
    return {
      node,
      center: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
      swells: () => true,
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
    swells: (m) => keys.has(m.key),
  };
}

/**
 * The packet of a flow at progress `p`: a dot with a halo, travelling the
 * shafts of the listed connectors or arrows in order, by arc length. A
 * node's shaft is its longest stroked open path.
 */
function flowPacket(
  step: FlowStep,
  index: number,
  frame: Frame,
  p: number,
): Mark[] {
  const ids = typeof step.flow === "string" ? [step.flow] : step.flow;
  const paths: { path: Path; length: number }[] = [];
  for (const id of ids) {
    let best: { path: Path; length: number } | null = null;
    for (const m of frame.marks) {
      if (m.node !== id || m.stroke === null || m.fill !== null || m.fixed) {
        continue;
      }
      const path = transformPath(m.path, m.matrix);
      const length = pathLength(path);
      if (best === null || length > best.length) {
        best = { path, length };
      }
    }
    if (best !== null && best.length > 0) {
      paths.push(best);
    }
  }
  const total = paths.reduce((t, x) => t + x.length, 0);
  if (total === 0) {
    return [];
  }
  let at = p * total;
  let point: Vec | null = null;
  for (const x of paths) {
    if (at <= x.length || x === paths.at(-1)) {
      point = pointAt(x.path, Math.min(1, at / x.length));
      break;
    }
    at -= x.length;
  }
  if (point === null) {
    return [];
  }
  const color = parseColor(step.color ?? "yellow");
  const fade = Math.min(1, p * 10, (1 - p) * 10);
  const dot = (key: string, r: number, opacity: number): Mark => ({
    key: `${ids[0]}/flow${index}/${key}`,
    node: ids[0]!,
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
