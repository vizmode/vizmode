/**
 * Validating a folded beat: every state it passes through must
 * evaluate without errors, because the viewer shows every one of them.
 */

import type {
  AnimateStep,
  Audience,
  ChangeStep,
  Cue,
  EvaluateOptions,
  Folded,
  Frame,
  ImageTable,
  Issue,
  Library,
  Mark,
  PlayStep,
  Step,
  Scene,
  Schedule,
  ScheduledChange,
  Shaper,
} from "@vizmode/scene";
import {
  BeatError,
  CAPTION_ROOM,
  EDGE_ROOM,
  EMPTY_BOX,
  FRAME,
  MIN_TEXT_SIZE,
  RESERVED_WORDS,
  applyChange,
  audienceSettings,
  describeStep,
  ease,
  evaluateScene,
  formatIssue,
  intersects,
  isCiteMark,
  isRingMark,
  isEmpty,
  markBox,
  movedPulses,
  nameBox,
  STANDARD_COMPONENTS,
  animateTargets,
  flowTagScene,
  isBareAnchor,
  partMarks,
  playOf,
  schedule,
  paramValue,
  splitPart,
  travelMoves,
  union,
  viewBox,
  wordsOf,
  unremovable,
} from "@vizmode/scene";
import { wordsOnly } from "./drawing.ts";

/** Lines longer than this delay the voice and tire the listener. */
const LONG_LINE = 280;

/** The length a line split to follow is aimed at, well under LONG_LINE. */
const SPLIT_TO = 200;

/** The most words a split names to say where it falls. */
const SPLIT_QUOTE = 5;

/** The most breaks the advice names; a longer line is told how many more. */
const SPLIT_NAMED = 12;

/**
 * Where to split a line too long to follow, said by the words a piece
 * would end on: into pieces of about SPLIT_TO characters, each break
 * at the end of a sentence near its mark if there is one, else after a
 * semicolon, colon or dash, else a comma, else any space.
 */
function splitAdvice(text: string): string {
  const pieces = Math.max(2, Math.ceil(text.length / SPLIT_TO));
  const reach = text.length / pieces / 2;
  // How good a break the space at i makes, by what ends before it.
  const rank = (i: number): number => {
    const before = text.slice(Math.max(0, i - 2), i);
    return /[.!?]["”’)]?$/.test(before)
      ? 3
      : /[;:—–]$/.test(before)
        ? 2
        : before.endsWith(",")
          ? 1
          : 0;
  };
  const breaks: number[] = [];
  for (let k = 1; k < pieces; k++) {
    const mark = (text.length * k) / pieces;
    let best: number | undefined;
    // Only the spaces within reach of the mark, so a line of any length
    // is read about once in all, never once a piece.
    const last = Math.min(text.length - 1, Math.floor(mark + reach));
    for (let i = Math.max(1, Math.ceil(mark - reach)); i <= last; i++) {
      if (text[i] !== " ") {
        continue;
      }
      const better =
        best === undefined ||
        rank(i) > rank(best) ||
        (rank(i) === rank(best) && Math.abs(i - mark) < Math.abs(best - mark));
      if (better) {
        best = i;
      }
    }
    if (best !== undefined && !breaks.includes(best)) {
      breaks.push(best);
    }
  }
  const ends = breaks.map((i) => {
    // The words just before the break: a piece's worth is plenty to
    // quote its last few from, less the first, which may be cut.
    const from = Math.max(0, i - SPLIT_TO);
    const words = text.slice(from, i).trim().split(/\s+/);
    if (from > 0 && words.length > 1) {
      words.shift();
    }
    return `"${words.slice(-SPLIT_QUOTE).join(" ")}"`;
  });
  // Past the breaks named, the rest of the line is this many pieces.
  const more = ends.length + 1 - SPLIT_NAMED;
  return ends.length === 0
    ? "split it between sentences"
    : `end one after ${ends.slice(0, SPLIT_NAMED).join(", and one after ")}${ends.length > SPLIT_NAMED ? `, and ${more} more pieces of about ${SPLIT_TO} characters after that` : ""}`;
}

/**
 * A change given a span ("over") that runs shorter than this, in
 * seconds at the narration's pace, passes in a blink.
 */
const BRIEF = 0.5;

/**
 * Where an animated param is sampled between its two values, besides
 * the end, which is a state of its own. Three catch a drawing that
 * swings out and back, such as a corner turning toward the viewer.
 */
const SAMPLES = [0.25, 0.5, 0.75];

/**
 * How long, in seconds at the narration's pace, a state must hold
 * still between changes to be held to the lint. A token set down on a
 * box for half a second on its way elsewhere reads as part of its
 * motion; a ring drawn round a town for a breath, or a label left on a
 * slider for a sentence, is a picture.
 */
const REST = 0.7;

export async function validateStates(
  folded: Folded,
  library: Library,
  shaper: Shaper,
  options: {
    /**
     * How a state broken only in motion is reported: one shown only as
     * played, in the order its words come, or one an animated param
     * passes through on its way. A beat being committed must not have
     * one; a beat committed before these checks existed, checked again
     * after an edit, keeps it as a warning, so an old problem does not
     * block an edit that did not cause it.
     */
    readonly inMotion?: "error" | "warning";
    /** The session's pictures, for Image nodes. */
    readonly images?: ImageTable;
    /** Who the story is told to: its pace, text size and line length. */
    readonly audience?: Audience;
  } = {},
): Promise<{ errors: string[]; warnings: string[] }> {
  const audience = audienceSettings(options.audience);
  // How every state is evaluated: with the session's pictures, and the
  // smallest text the audience reads.
  const base: EvaluateOptions = {
    ...(options.images === undefined ? {} : { images: options.images }),
    ...(audience.minText === MIN_TEXT_SIZE
      ? {}
      : { minTextSize: audience.minText }),
  };
  const errors: string[] = [];
  const seen = new Set<string>();
  // Layouts told to come in with their items, said once, at the first.
  const toldLayouts = new Set<string>();
  const report = (where: string, frame: Frame, step?: number) => {
    const early =
      step === undefined
        ? new Map<string, string>()
        : layoutsBeforeItems(frame.issues, folded, step);
    for (const issue of frame.issues) {
      if (issue.severity !== "error") {
        continue;
      }
      const told =
        issue.node === undefined || !ARRANGES_MISSING.test(issue.message)
          ? undefined
          : early.get(issue.node);
      if (told !== undefined) {
        if (toldLayouts.has(issue.node!)) {
          continue;
        }
        toldLayouts.add(issue.node!);
      }
      const line =
        told !== undefined
          ? formatIssue({ ...issue, message: told })
          : formatIssue(issue);
      if (!seen.has(line)) {
        seen.add(line);
        errors.push(`${where}: ${line}`);
      }
    }
  };
  // A library change can break nodes already in the scene. Those errors
  // are reported once, at the start.
  if (folded.start.nodes.length > 0) {
    report(
      "at the start of the beat",
      await settle(folded.start, library, shaper, base),
    );
  }
  // A zoom frames its node as drawn, so a part it names must be drawn.
  if (folded.zoom !== undefined) {
    const { name, scene } = folded.zoom;
    const where = await settle(scene, library, shaper, base);
    const found = nameBox(name, where.nodes, where.marks);
    if (typeof found === "string") {
      errors.push(`scene.transition: "zoom" names "${name}", ${found}`);
    } else if (isEmpty(found)) {
      errors.push(
        `scene.transition: "zoom" names "${name}", which draws nothing to frame; name a node or part with a drawing`,
      );
    }
  }
  const animations = animationsOf(folded);
  const ends = new Map<number, Frame>();
  // Each state as drawn, for the warnings of the states that play.
  const drawn = new Map<Scene, Frame>();
  const tagWarnings: string[] = [];
  let previous: Scene = folded.start;
  let latest: Frame | undefined;
  const script = folded.script;
  // What a step itself must satisfy, beyond its state drawing cleanly.
  const checkStep = async (i: number): Promise<void> => {
    const state = folded.states[i]!;
    const step = script[i]!;
    // The parts a remove takes away must be in the drawing it takes
    // them from, the scene before the step.
    if ("remove" in step) {
      const names =
        typeof step.remove === "string" ? [step.remove] : step.remove;
      const parts = names.filter((n) => splitPart(n).part !== undefined);
      if (parts.length > 0) {
        const before =
          latest ?? (await settle(previous, library, shaper, base));
        for (const name of parts) {
          const { node, part } = splitPart(name);
          const info = before.nodes.get(node);
          const why =
            info === undefined
              ? undefined
              : unremovable(node, part!, info, before.marks);
          if (why !== undefined) {
            errors.push(`${describeStep(step, i)}: remove: ${why}`);
          }
        }
      }
    }
    if (state !== previous) {
      previous = state;
      latest = await settle(state, library, shaper, base);
      drawn.set(state, latest);
      report(`after ${describeStep(step, i)}`, latest, i);
      if (animations.some((a) => a.last === i)) {
        ends.set(i, latest);
      }
    }
    // A pulse, a shake, a flash or a flow changes nothing, so no state
    // shows it: check the parts it names against the scene it moves
    // them in. Notes pulse too.
    const emphasis =
      "pulse" in step
        ? { verb: "pulse", names: step.pulse }
        : "flow" in step
          ? { verb: "flow", names: step.flow }
          : "play" in step
            ? { verb: "pulse", names: pulsesOf(step) }
            : "shake" in step
              ? { verb: "shake", names: step.shake }
              : "flash" in step
                ? { verb: "flash", names: step.flash }
                : undefined;
    // A note a whole node does not draw swells its key in another
    // octave: say so, as the picture then shows another note.
    const play = "play" in step ? playIn(step) : undefined;
    if (play !== undefined) {
      const frame = (latest ??= await settle(state, library, shaper, base));
      const shown = new Set<string>();
      play.pulses.forEach((names, k) => {
        for (const name of names) {
          if (splitPart(name).part !== undefined) {
            continue;
          }
          for (const m of movedPulses(name, play.entries[k]!.label, frame)) {
            const line = `${describeStep(step, i)}: pulse "${name}": ${m.note} is not on ${name}, so ${m.key} swells for it; widen its range to take ${m.note}, or play within it`;
            if (!shown.has(line)) {
              shown.add(line);
              tagWarnings.push(line);
            }
          }
        }
      });
    }
    if (emphasis !== undefined && emphasis.names !== true) {
      const names =
        typeof emphasis.names === "string" ? [emphasis.names] : emphasis.names;
      for (const name of names) {
        const { node, part } = splitPart(name);
        if (part === undefined) {
          continue;
        }
        latest ??= await settle(state, library, shaper, base);
        const info = latest.nodes.get(node);
        // A set of a layout's items, as a grid's row, swells its items,
        // and an anchor, a point, is ringed.
        const found =
          info === undefined ||
          info.groups?.[part] !== undefined ||
          (emphasis.verb !== "shake" &&
            emphasis.verb !== "flash" &&
            isBareAnchor(node, part, info, latest.marks))
            ? undefined
            : partMarks(node, part, info, latest.marks);
        if (typeof found === "string") {
          errors.push(`${describeStep(step, i)}: ${emphasis.verb}: ${found}`);
        }
      }
    }
    // A flow's tag is drawn only while it travels: a value no font can
    // write is said here, since no state shows it.
    if ("flow" in step && step.label !== undefined) {
      const tag = await settle(
        flowTagScene(step.label, step.color ?? "yellow"),
        STANDARD_COMPONENTS,
        shaper,
      );
      for (const issue of tag.issues) {
        const line = `${describeStep(step, i)}: label: ${issue.message}`;
        (issue.severity === "error" ? errors : tagWarnings).push(line);
      }
    }
  };
  for (let i = 0; i < folded.states.length; i++) {
    try {
      await checkStep(i);
    } catch (err) {
      // A mistake in a step is the author's, said by the step, never a
      // crash; when the step failed in the fold, the fold has said it.
      if (!(err instanceof BeatError)) {
        throw err;
      }
      if (!folded.issues.some((issue) => issue.step === i)) {
        errors.push(`${describeStep(script[i]!, i)}: ${err.message}`);
      }
    }
  }
  // The viewer applies steps in the order their words come, which can
  // differ from the script's: a step written last but timed at "start"
  // plays first. Those states are shown too, so they are checked too.
  const asPlayed =
    errors.length === 0 ? await playOrderErrors(folded, library, shaper) : [];
  if (options.inMotion !== "warning") {
    errors.push(...asPlayed);
  }
  // Broken partway through an animation: a value the param passes
  // through on its way, though it neither starts nor lands there.
  const midway: string[] = [];
  const end = await settle(folded.end, library, shaper, base);
  const warnings = new Warnings();
  warnings.add(end.issues);
  if (errors.length === 0) {
    let timed: Schedule | undefined;
    try {
      timed = schedule(folded, new Map(), options.audience);
    } catch {
      timed = undefined;
    }
    if (timed !== undefined) {
      await lintPlayed(folded, timed, drawn, library, shaper, warnings, base);
      await lintTravels(folded, timed, drawn, library, shaper, warnings);
    }
    // The viewer shows every value an animated param passes through, but
    // the states above hold only the value it lands on. Lint a few values
    // on the way too, unless errors already stop the beat; a param nothing
    // reads moves nothing, and is skipped. The values an animate turns
    // at, going through several or there and back, are shown, so they
    // are checked as states are, for errors too.
    for (const a of animations) {
      const last = ends.get(a.last);
      if (
        last === undefined ||
        !a.params.some(({ name }) => last.paramsRead.has(name))
      ) {
        continue;
      }
      const state = folded.states[a.last]!;
      warnings.add(last.issues, a.label);
      const legs = Math.max(...a.params.map((p) => p.path.length - 1));
      for (let leg = 0; leg < legs; leg++) {
        const at = leg === legs - 1 ? SAMPLES : [...SAMPLES, 1];
        for (const t of at) {
          const params: Record<string, number> = {};
          for (const { name, path } of a.params) {
            params[name] = along(path, (leg + t) / legs);
          }
          const frame = await settle(state, library, shaper, {
            ...base,
            params,
          });
          if (t === 1) {
            report(a.label, frame);
          }
          // Named with the values it happens at, so the author can tell
          // an overlap that holds from one the motion only passes through.
          const at = Object.entries(params)
            .map(([name, v]) => `${name} = ${round(v)}`)
            .join(", ");
          warnings.add(
            frame.issues.filter((issue) => !passing(issue)),
            `${a.label}, at ${at}`,
          );
          // The viewer draws every value on the way, so an error at one
          // of them is a broken picture on screen, the node gone for as
          // long as the motion passes through it.
          if (t !== 1) {
            for (const issue of frame.issues) {
              const line = formatIssue(issue);
              if (issue.severity === "error" && !seen.has(line)) {
                seen.add(line);
                midway.push(`${a.label}, at ${at}: ${line}`);
              }
            }
          }
        }
      }
    }
  }
  // The causes the fold names go first, before the symptoms they bring.
  const lines = [
    ...(folded.warnings ?? []).map((w) => w.message),
    ...warnings.lines(),
    ...tagWarnings,
    ...(options.inMotion === "warning" ? [...asPlayed, ...midway] : []),
  ];
  if (options.inMotion !== "warning") {
    errors.push(...midway);
  }
  for (const line of folded.lines) {
    if (line.text.length > LONG_LINE) {
      lines.push(
        `line ${line.id} is ${line.text.length} characters; split it into shorter lines so each change can follow its sentence: ${splitAdvice(line.text)}`,
      );
    }
    const words = line.words.length;
    if (audience.maxWords !== undefined && words > audience.maxWords) {
      lines.push(
        `line ${line.id} has ${words} words; for a ${options.audience} keep a line to about ${audience.maxWords}, one idea in plain words, and split the rest into lines of their own`,
      );
    }
  }
  lines.push(...briefChanges(folded));
  const undrawn = wordsOnly(folded.end);
  if (undrawn !== undefined) {
    lines.push(undrawn);
  }
  if (folded.lines.length === 0 && folded.cues.length > 0) {
    lines.push("the beat has no narration, so it plays silently");
  }
  return { errors, warnings: lines };
}

/**
 * Whether a warning is one that motion makes in passing, which a frame
 * caught on the way may show but no picture keeps: a drawing hidden
 * behind another as it moves, as a moon passes behind its planet or a
 * root grows out from inside its seed, or a part crossing another of a
 * color close to its own on the way. Only states at rest are held to
 * them.
 */
function passing(issue: Issue): boolean {
  const subject = issue.measure?.subject ?? "";
  return subject.startsWith("hidden under ") || subject.startsWith("contrast ");
}

/**
 * Lints the states the viewer rests on between changes, in the order
 * they play: each one from the word its changes start at. The end of
 * the beat is linted already; these are the states before it, such as
 * a label added on one word and taken away on a later one, which the
 * end never shows. Changes that start together make one state, since
 * none shows without the others, and a state that holds still for less
 * than REST before the next change begins is passed through, not seen.
 * A state the script also reaches is drawn once.
 *
 * The note on what a close-up crops is left to the end: a camera that
 * moves in mid-beat frames its subject on purpose.
 */
async function lintPlayed(
  folded: Folded,
  timed: Schedule,
  drawn: ReadonlyMap<Scene, Frame>,
  library: Library,
  shaper: Shaper,
  warnings: Warnings,
  base: EvaluateOptions,
): Promise<void> {
  // A pulse, a flow or a note changes nothing: the state before it
  // holds on.
  const changing = timed.changes.filter((c) => {
    const step = folded.script[c.cue.step]!;
    return !("pulse" in step) && !("flow" in step) && !("play" in step);
  });
  const played = [...changing].sort(
    (a, b) => a.start - b.start || a.cue.step - b.cue.step,
  );
  const groups: ScheduledChange[][] = [];
  for (const change of played) {
    const group = groups.at(-1);
    if (group !== undefined && change.start - group[0]!.start < 1e-6) {
      group.push(change);
    } else {
      groups.push([change]);
    }
  }
  // The steps that change the scene, in script order: the state after
  // step k is the script's own when exactly the steps up to k have
  // played.
  const changes = changing.map((c) => c.cue.step);
  let scene = folded.start;
  const applied = new Set<number>();
  // The last group's state is the end of the beat.
  for (let g = 0; g < groups.length - 1; g++) {
    const group = groups[g]!;
    for (const { cue } of group) {
      try {
        scene = applyChange(scene, folded.script[cue.step] as ChangeStep).scene;
      } catch {
        // The play-order check has reported it.
        return;
      }
      applied.add(cue.step);
    }
    const next = groups[g + 1]![0]!.start;
    if (next - Math.max(...group.map((c) => c.end)) < REST) {
      continue;
    }
    const last = Math.max(...applied);
    const own =
      changes.filter((s) => s <= last).length === applied.size
        ? folded.states[last]!
        : undefined;
    const frame =
      (own === undefined ? undefined : drawn.get(own)) ??
      (await settle(own ?? scene, library, shaper, base));
    // A state broken as played is the play-order check's to report; what
    // a broken state draws is no picture to lint.
    if (frame.issues.some((i) => i.severity === "error")) {
      continue;
    }
    const steps = group.map((c) => c.cue.step + 1).sort((a, b) => a - b);
    const from = wordAt(timed, group[0]!.start);
    const until = wordAt(timed, next);
    warnings.add(
      frame.issues.filter((i) => i.measure?.subject !== "out of the shot"),
      `from ${from}${until === from ? "" : ` until ${until}`} (after step${steps.length > 1 ? "s" : ""} ${steps.join(", ")})`,
    );
  }
}

/**
 * Checks the way of each node a set sends to a new place, as the player
 * moves it, for the one fault motion cannot excuse: running off the
 * edge of the view, as a node can on an arc, or while it grows by a
 * param animated over the same words. Each travel is caught a quarter,
 * half and three quarters of the way, with the params animating then
 * at their values then. What it passes over on the way is motion, and
 * is not warned of, so the moments are drawn without the lint and only
 * the travellers' edges are measured. A snap jumps, and has no way.
 *
 * A warning is measured as the lint measures a node past an edge, the
 * room it should keep plus how far past it runs, so the worse of the
 * way and the end is the one reported.
 */
async function lintTravels(
  folded: Folded,
  timed: Schedule,
  drawn: ReadonlyMap<Scene, Frame>,
  library: Library,
  shaper: Shaper,
  warnings: Warnings,
): Promise<void> {
  for (const change of timed.changes) {
    const index = change.cue.step;
    const step = folded.script[index] as ChangeStep;
    if (!("set" in step)) {
      continue;
    }
    const before = folded.states[index - 1] ?? folded.start;
    const after = folded.states[index]!;
    const travellers = change.cue.nodes.filter((id) => {
      const was = before.nodes.find((n) => n.id === id);
      const now = after.nodes.find((n) => n.id === id);
      return (
        was !== undefined &&
        now !== undefined &&
        JSON.stringify(was.place) !== JSON.stringify(now.place)
      );
    });
    if (travellers.length === 0 || change.cue.ease === "snap") {
      continue;
    }
    const start = drawn.get(before) ?? (await settle(before, library, shaper));
    if (!showsWholeFrame(start)) {
      continue;
    }
    for (const t of SAMPLES) {
      const when = change.start + (change.end - change.start) * t;
      const move = travelMoves(
        travellers,
        start,
        ease(change.cue.ease, t),
        step.via,
      );
      const frame = await settle(after, library, shaper, {
        params: animatedAt(folded, timed, when),
        move,
        lint: false,
      });
      if (!showsWholeFrame(frame)) {
        continue;
      }
      const way = `${Math.round(t * 100)}% of the way through its travel in ${describeStep(step, index)}, at ${wordAt(timed, when)}; keep its way in view: give it another "via", or a place that keeps the path in the frame`;
      for (const id of travellers) {
        const box = frame.marks
          .filter(
            (m) =>
              m.node === id && shows(m) && !isCiteMark(m) && !isRingMark(m),
          )
          .reduce((b, m) => union(b, markBox(m)), EMPTY_BOX);
        const area =
          frame.nodes.get(id)?.fixed === true ? FRAME : viewBox(frame.view);
        if (isEmpty(box)) {
          continue;
        }
        const issues: Issue[] = [];
        if (!intersects(box, area)) {
          issues.push({
            severity: "warning",
            node: id,
            message: `it leaves the camera's view entirely ${way}`,
            measure: { subject: "frame outside", excess: Infinity },
          });
        } else {
          for (const [edge, past] of [
            ["left", area.x0 - box.x0],
            ["right", box.x1 - area.x1],
            ["bottom", area.y0 - box.y0],
            ["top", box.y1 - area.y1],
          ] as const) {
            if (past > TOUCH) {
              issues.push({
                severity: "warning",
                node: id,
                message: `it runs ${round(past)} past the ${edge} edge of the camera's view ${way}`,
                measure: {
                  subject: `frame ${edge}`,
                  excess: (edge === "bottom" ? CAPTION_ROOM : EDGE_ROOM) + past,
                },
              });
            }
          }
        }
        warnings.add(issues);
      }
    }
  }
}

/** How far past an edge a drawing may reach before it counts. */
const TOUCH = 0.02;

/** Whether a mark puts paint on screen, as the lint counts it. */
function shows(m: Mark): boolean {
  return (
    m.halo !== true &&
    m.opacity > 0.05 &&
    ((m.fill !== null && m.fill[3] > 0) ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0))
  );
}

/** Whether a frame's camera shows the whole frame, as the lint frames it. */
function showsWholeFrame(frame: Frame): boolean {
  const v = frame.view;
  return (
    v.zoom <= 1 + 1e-9 &&
    Math.abs(v.center[0]) < 1e-9 &&
    Math.abs(v.center[1]) < 1e-9 &&
    v.rotate === 0
  );
}

/**
 * The params that are animating at a moment, at their values then, as
 * the player has them: each from its value before its step to its
 * value after, eased over its span.
 */
function animatedAt(
  folded: Folded,
  timed: Schedule,
  when: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of timed.changes) {
    const name = c.cue.param;
    if (name === undefined || when < c.start || when >= c.end) {
      continue;
    }
    const from = paramValue(
      (folded.states[c.cue.step - 1] ?? folded.start).params[name],
    );
    const to = paramValue(folded.states[c.cue.step]!.params[name]);
    if (typeof from === "number" && typeof to === "number") {
      const p = ease(c.cue.ease, (when - c.start) / (c.end - c.start));
      out[name] = from + (to - from) * p;
    }
  }
  return out;
}

/**
 * The word being said at a moment, quoted, as a step's "at" names it:
 * the last word begun by then, or "the start" before the first line.
 */
function wordAt(timed: Schedule, when: number): string {
  const line = timed.lines.filter((l) => l.start <= when + 1e-6).at(-1);
  if (line === undefined) {
    return "the start";
  }
  const words = wordsOf(line.text);
  let index = 0;
  line.words.forEach((start, i) => {
    if (start <= when + 1e-6) {
      index = i;
    }
  });
  const word = words[index];
  return word === undefined
    ? `line ${line.id}`
    : `"${line.text.slice(word.start, word.end)}"`;
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Params that animate together, and the step after which they land. */
interface Animation {
  readonly params: readonly {
    readonly name: string;
    /**
     * The values it passes through in order: where it starts, where it
     * turns or stops on the way, and where it lands.
     */
    readonly path: readonly number[];
  }[];
  readonly last: number;
  /** When it happens, for warnings: `while yaw animates to 65 (step 4)`. */
  readonly label: string;
}

/**
 * The beat's numeric param animations. Consecutive animate steps with
 * the same timing run at once, as yaw and pitch turning a camera
 * together, so they are sampled together: the frames between them are
 * the frames the viewer sees.
 */
function animationsOf(folded: Folded): Animation[] {
  const groups: Cue[][] = [];
  for (const cue of folded.cues) {
    if (cue.param === undefined) {
      continue;
    }
    const group = groups.at(-1);
    const prior = group?.at(-1);
    if (
      group !== undefined &&
      prior !== undefined &&
      cue.step === prior.step + 1 &&
      cue.line === prior.line &&
      JSON.stringify([cue.start, cue.span]) ===
        JSON.stringify([prior.start, prior.span])
    ) {
      group.push(cue);
    } else {
      groups.push([cue]);
    }
  }
  const out: Animation[] = [];
  for (const group of groups) {
    const params: { name: string; path: number[]; words: string }[] = [];
    for (const cue of group) {
      const name = cue.param!;
      const step = folded.script[cue.step] as AnimateStep;
      const before = paramValue(
        (folded.states[cue.step - 1] ?? folded.start).params[name],
      );
      const after = paramValue(folded.states[cue.step]!.params[name]);
      if (typeof before !== "number" || typeof after !== "number") {
        continue;
      }
      const there = animateTargets(step).at(-1);
      const path =
        typeof step.to === "object"
          ? [before, ...step.to]
          : cue.times !== undefined && typeof there === "number"
            ? [before, there, before]
            : [before, after];
      if (path.every((v) => v === before)) {
        continue;
      }
      params.push({
        name,
        path,
        words:
          typeof step.to === "object"
            ? `through ${step.to.join(", ")}`
            : cue.times !== undefined
              ? `to ${there} and back`
              : `to ${after}`,
      });
    }
    if (params.length === 0) {
      continue;
    }
    const moves = params
      .map((p, i) =>
        i === 0 ? `${p.name} animates ${p.words}` : `${p.name} ${p.words}`,
      )
      .join(" and ");
    const steps = group.map((c) => c.step + 1);
    out.push({
      params,
      last: group.at(-1)!.step,
      label: `while ${moves} (step${steps.length > 1 ? "s" : ""} ${steps.join(", ")})`,
    });
  }
  return out;
}

/**
 * A play step's notes, or none when they do not resolve: the fold has
 * already rejected the step, saying what is wrong with them.
 */
function playIn(step: PlayStep): ReturnType<typeof playOf> | undefined {
  try {
    return playOf(step);
  } catch {
    return undefined;
  }
}

/** The names a play step pulses with its notes; none if it is wrong. */
function pulsesOf(step: PlayStep): string[] {
  return [...new Set(playIn(step)?.pulses.flat() ?? [])];
}

/**
 * The value `u` of the way along a path of values, from 0 at its first
 * to 1 at its last, each leg between two values taking an equal share.
 */
function along(path: readonly number[], u: number): number {
  const legs = path.length - 1;
  const x = Math.max(0, Math.min(1, u)) * legs;
  const k = Math.min(legs - 1, Math.floor(x));
  return path[k]! + (path[k + 1]! - path[k]!) * (x - k);
}

/** A layout's error for an item that is not in the scene. */
const ARRANGES_MISSING = /^arranges "([^"]+)", but there is no such node/;

/**
 * For each layout that a state after step `at` finds arranging nodes
 * a later step of the beat adds, the error that says so and shows the
 * one way to bring its items in over several lines: the layout and all
 * its items in one add, a word for each item, across the lines.
 */
function layoutsBeforeItems(
  issues: readonly Issue[],
  folded: Folded,
  at: number,
): Map<string, string> {
  const missing = new Map<string, string[]>();
  for (const issue of issues) {
    const item = ARRANGES_MISSING.exec(issue.message)?.[1];
    if (
      issue.severity === "error" &&
      issue.node !== undefined &&
      item !== undefined
    ) {
      missing.set(issue.node, [...(missing.get(issue.node) ?? []), item]);
    }
  }
  // Where each node is added, and the line it is added in.
  const added = new Map<string, { step: number; line: number }>();
  let line = -1;
  folded.script.forEach((step, k) => {
    if ("say" in step) {
      line++;
    } else if ("add" in step && k > at) {
      for (const node of [step.add].flat()) {
        if (typeof node === "object" && node !== null && !added.has(node.id)) {
          added.set(node.id, { step: k, line });
        }
      }
    }
  });
  const out = new Map<string, string>();
  for (const [layout, items] of missing) {
    if (!items.every((id) => added.has(id))) {
      continue;
    }
    const quoted = (ids: readonly string[]) => {
      const q = ids.map((id) => `"${id}"`);
      return q.length === 1
        ? q[0]!
        : `${q.slice(0, -1).join(", ")} and ${q.at(-1)!}`;
    };
    const steps = items.map((id) => {
      const k = added.get(id)!.step;
      return describeStep(folded.script[k]!, k);
    });
    const words = items.map((id) => {
      const l = folded.lines[Math.max(0, added.get(id)!.line)];
      return l === undefined ? "word" : `${l.id}:${l.words[0]?.text ?? "word"}`;
    });
    out.set(
      layout,
      `arranges ${quoted(items)}, which ${steps.join(" and ")} add${items.length === 1 ? "s" : ""} later in this beat, but a layout comes in with its items, never before them. To bring them in on different lines, add the layout and all its items in one step, one word per item across the lines and none for the layout, which arrives with its first: {"add": [${items.map((id) => `{"id": "${id}", …}`).join(", ")}, {"id": "${layout}", …}], "at": [${words.map((w) => `"${w}"`).join(", ")}]}`,
    );
  }
  return out;
}

/**
 * Why a change runs short when its timing uses a reserved word its line
 * also says, as "at": "end" in a line that says "to the end": "at"
 * reads the word alone as the line's end, so the change starts as the
 * line stops, while "over": "end" reads it as the spoken word when the
 * line says one, so it ends there.
 */
function reservedClash(
  step: Step,
  line: Folded["lines"][number] | undefined,
): string | undefined {
  const says = (w: unknown): w is string =>
    typeof w === "string" &&
    (RESERVED_WORDS as readonly string[]).includes(w) &&
    line?.words.some((x) => x.text === w) === true;
  const at = "at" in step ? step.at : undefined;
  const over = "over" in step ? step.over : undefined;
  const told: string[] = [];
  if (says(at)) {
    told.push(
      `"at": "${at}" is ${at === "after" ? "when the change before ends" : `the line's ${at}`}, not the word "${at}" the line says, so to start on that word write "at": "${at}#1"`,
    );
  }
  if (over === "end" && says(over)) {
    told.push(
      `"over": "end" is the word "end" the line says, since it says one, so to run to the line's end write "over": "line"`,
    );
  }
  return told.length === 0 ? undefined : told.join("; and ");
}

/**
 * Changes whose span the author set, with "over", that run shorter than
 * BRIEF at the narration's estimated pace: one "over" a word inside a
 * line ends as the next word starts, and the viewer sees it jump. A
 * change left to its default span runs long enough, and so does one
 * run to a line's end, which goes on past it when it starts late; a
 * snap is meant to jump. None of those is named. Values an animate
 * goes through on words too close together, and swings there and back
 * too many for their span, are.
 */
function briefChanges(folded: Folded): string[] {
  const out: string[] = [];
  let timed: ReturnType<typeof schedule>;
  try {
    timed = schedule(folded, new Map());
  } catch {
    return out;
  }
  for (const c of timed.changes) {
    const step = folded.script[c.cue.step];
    // A snap is a jump by intent: its span is only when it happens. A
    // short note is a note, not motion too quick to follow.
    if (step === undefined || "play" in step || c.cue.ease === "snap") {
      continue;
    }
    // A step through several values whose words come too close moves
    // between them in a blink, wherever its span runs.
    const stage = (c.stages ?? []).findIndex(
      (s, k) => k > 0 && s.start - c.stages![k - 1]!.start < BRIEF / 2,
    );
    if (stage > 0 && "animate" in step && typeof step.to === "object") {
      const gap = c.stages![stage]!.start - c.stages![stage - 1]!.start;
      out.push(
        `${describeStep(step, c.cue.step)} goes on to ${step.to[stage]} only ${gap.toFixed(1)} s after reaching ${step.to[stage - 1]}, too quick to follow; name a later word for it`,
      );
      continue;
    }
    // Swings there and back squeezed into a short span flicker.
    const times = c.cue.times;
    if (times !== undefined && (c.end - c.start) / times < MIN_SWING) {
      out.push(
        `${describeStep(step, c.cue.step)} goes there and back ${times} times in ${(c.end - c.start).toFixed(1)} s, too fast to see each one; let it run "over" a later word, or go fewer times`,
      );
      continue;
    }
    // A change left to its default span runs long enough.
    if (c.cue.span.kind === "default" || c.end - c.start >= BRIEF) {
      continue;
    }
    // A span to a line's end runs long enough however late it starts
    // (schedule.ts), so the fix that always works is that one.
    const over = "over" in step ? step.over : undefined;
    out.push(
      `${describeStep(step, c.cue.step)}${c.cue.line === null ? "" : ` in line ${c.cue.line}`} runs ${(c.end - c.start).toFixed(1)} s${over === undefined ? "" : ` over "${over}"`}, too quick to follow; ${
        reservedClash(
          step,
          folded.lines.find((l) => l.id === c.cue.line),
        ) ??
        `give it "over": "line" to run to the line's end, or start it at an earlier word`
      }`,
    );
  }
  return out;
}

/**
 * The shortest a swing there and back may take, in seconds, and still
 * be seen as a movement rather than a flicker.
 */
const MIN_SWING = 0.2;

/**
 * The beat's warnings, each reported once. A measured warning seen in
 * several frames is reported from the frame where it is worst, with
 * when that happens; the end of the beat wins a tie.
 */
class Warnings {
  readonly #byKey = new Map<string, { line: string; excess: number }>();

  add(issues: readonly Issue[], when?: string): void {
    for (const issue of issues) {
      if (issue.severity !== "warning") {
        continue;
      }
      const line = formatIssue(issue);
      const key =
        issue.measure === undefined
          ? line
          : `${issue.node ?? ""}\u0000${issue.measure.subject}`;
      const excess = issue.measure?.excess ?? 0;
      const prior = this.#byKey.get(key);
      if (prior === undefined || excess > prior.excess) {
        this.#byKey.set(key, {
          line: when === undefined ? line : `${when}: ${line}`,
          excess,
        });
      }
    }
  }

  lines(): string[] {
    return [...this.#byKey.values()].map((w) => w.line);
  }
}

/** The warnings a state draws with, as a beat's end shows them. */
export async function warningsAt(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  images?: ImageTable,
): Promise<string[]> {
  const frame = await settle(
    scene,
    library,
    shaper,
    images === undefined ? {} : { images },
  );
  return frame.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

/**
 * Evaluates a state, waiting for any font it needs. `params` sets
 * values over the declared ones, such as the clocks at a moment.
 */
export async function settle(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions = {},
): Promise<Frame> {
  let frame = evaluateScene(scene, library, shaper, options);
  for (let tries = 0; frame.pending !== undefined && tries < 5; tries++) {
    await frame.pending;
    frame = evaluateScene(scene, library, shaper, options);
  }
  return frame;
}

/**
 * Errors in the states the viewer shows when a beat's steps play in a
 * different order than they are written. The script's own states are
 * checked already; this checks the scene after each step as played,
 * when any step plays before one written ahead of it.
 */
async function playOrderErrors(
  folded: Folded,
  library: Library,
  shaper: Shaper,
): Promise<string[]> {
  let timed: ReturnType<typeof schedule>;
  try {
    timed = schedule(folded, new Map());
  } catch {
    return [];
  }
  const played = [...timed.changes]
    .sort((a, b) => a.start - b.start || a.cue.step - b.cue.step)
    .map((c) => c.cue.step);
  const written = [...played].sort((a, b) => a - b);
  if (played.every((step, i) => step === written[i])) {
    return [];
  }
  const errors: string[] = [];
  const seen = new Set<string>();
  let scene = folded.start;
  for (const [k, index] of played.entries()) {
    const step = folded.script[index] as ChangeStep;
    // The steps written ahead of this one that play after it.
    const later = played.slice(k + 1).filter((other) => other < index);
    const when =
      later.length === 0
        ? ""
        : `; it plays before ${later.map((o) => describeStep(folded.script[o]!, o)).join(" and ")}, written ahead of it.${laterWord(folded, timed, index, later)} Time it later, or move what it needs earlier`;
    try {
      scene = applyChange(scene, step, library).scene;
    } catch (err) {
      errors.push(
        `as played, ${describeStep(step, index)}: ${err instanceof Error ? err.message : String(err)}${when}`,
      );
      continue;
    }
    if (later.length === 0) {
      continue;
    }
    const frame = await settle(scene, library, shaper);
    for (const issue of frame.issues) {
      if (issue.severity !== "error") {
        continue;
      }
      const line = `as played, after ${describeStep(step, index)}: ${formatIssue(issue)}${when}`;
      if (!seen.has(line)) {
        seen.add(line);
        errors.push(line);
      }
    }
  }
  return errors;
}

/**
 * When a step's "at" is a word said more than once and it caught an
 * occurrence too early, the occurrence it likely meant: the first said
 * after every step it plays ahead of has started, written as a step
 * names it, "effort#2" in its own line or "l3:effort" in another.
 */
function laterWord(
  folded: Folded,
  timed: Schedule,
  index: number,
  later: readonly number[],
): string {
  const at = (folded.script[index] as { at?: unknown }).at;
  if (typeof at !== "string" || at.includes("#") || at.includes(":")) {
    return "";
  }
  const start = timed.changes.find((c) => c.cue.step === index)?.cue.start;
  if (start?.kind !== "word") {
    return "";
  }
  const own = folded.lines.find((l) => l.id === start.line);
  const word = own?.words[start.word]?.text;
  if (word === undefined) {
    return "";
  }
  const after = Math.max(
    ...timed.changes
      .filter((c) => later.includes(c.cue.step))
      .map((c) => c.start),
  );
  for (const line of timed.lines) {
    const words = folded.lines.find((l) => l.id === line.id)?.words ?? [];
    let seen = 0;
    for (const [k, w] of words.entries()) {
      if (w.text !== word) {
        continue;
      }
      seen++;
      if ((line.words[k] ?? -Infinity) >= after) {
        const here = line.id === start.line;
        const name = `${here ? "" : `${line.id}:`}${word}${seen > 1 ? `#${seen}` : ""}`;
        return ` "${at}" is the first "${word}" in line ${start.line}, before it; write "${name}" for the one after.`;
      }
    }
  }
  return "";
}
