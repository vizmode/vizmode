/**
 * Validating a folded beat: every state it passes through must
 * evaluate without errors, because the viewer shows every one of them.
 */

import type {
  Audience,
  Box,
  ChangeStep,
  Cue,
  EvaluateOptions,
  FlowStep,
  Folded,
  Frame,
  AssetTable,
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
  CLEARANCE_CLAUSE,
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
  isClock,
  isDerived,
  isRingMark,
  isEmpty,
  markBox,
  meantClause,
  movedPulses,
  nameBox,
  STANDARD_COMPONENTS,
  animateTargets,
  moveOf,
  paramMoves,
  arrangedItems,
  flowPacket,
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
import { Causes, asLinted } from "./causes.ts";
import { wordsOnly } from "./drawing.ts";
import { slowRenders } from "./frame-cost.ts";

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
 * Where a travel is caught on its way: finer than SAMPLES, so how long
 * a traveller covers words can be told, a sixth of the way at a time.
 */
const TRAVEL_SAMPLES = [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6];

/**
 * How long, in seconds at the narration's pace, a traveller may cover
 * words on its way before they are missed: the corpus's tokens hop
 * across a label in under a fifth of a second.
 */
const PASSING = 0.4;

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
    /** The versions of the assets the story draws. */
    readonly assets?: AssetTable;
    /** Who the story is told to: its pace, text size and line length. */
    readonly audience?: Audience;
  } = {},
): Promise<{ errors: string[]; warnings: string[] }> {
  const audience = audienceSettings(options.audience);
  // How every state is evaluated: with the session's pictures, and the
  // smallest text the audience reads.
  const base: EvaluateOptions = {
    ...(options.images === undefined ? {} : { images: options.images }),
    ...(options.assets === undefined ? {} : { assets: options.assets }),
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
      const fix =
        step === undefined ? undefined : placedOnRemoved(issue, folded, step);
      const line =
        told !== undefined
          ? formatIssue({ ...issue, message: told })
          : fix !== undefined
            ? formatIssue({ ...issue, message: `${issue.message}; ${fix}` })
            : formatIssue(issue);
      if (!seen.has(line)) {
        seen.add(line);
        errors.push(`${where}: ${line}`);
      }
    }
  };
  // A library change can break nodes already in the scene. Those errors
  // are reported once, at the start.
  const opening =
    folded.start.nodes.length > 0
      ? await settle(folded.start, library, shaper, base)
      : undefined;
  if (opening !== undefined) {
    report("at the start of the beat", opening);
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
      const frame = (latest ??= await settle(state, library, shaper, base));
      const over = tagOver(step, i, frame, tag.marks);
      if (over !== undefined) {
        tagWarnings.push(`${describeStep(step, i)}: ${over}`);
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
  // A layout warning names the node another node's change pushed, so
  // each is told what pushed it, where that can be traced.
  const causes = new Causes(folded, library, opening, (k) =>
    drawn.get(folded.states[k]!),
  );
  warnings.add(
    causes.explain(end.issues, end, folded.end, folded.script.length - 1),
  );
  if (errors.length === 0) {
    let timed: Schedule | undefined;
    try {
      timed = schedule(folded, new Map(), options.audience);
    } catch {
      timed = undefined;
    }
    if (timed !== undefined) {
      await lintPlayed(
        folded,
        timed,
        drawn,
        library,
        shaper,
        warnings,
        base,
        causes,
      );
      lintOpening(folded, timed, opening, end, warnings);
      await lintTravels(folded, timed, drawn, library, shaper, warnings, base);
    }
    // The viewer shows every value an animated param passes through, but
    // the states above hold only the value it lands on. Lint a few values
    // on the way too, unless errors already stop the beat; a param nothing
    // reads moves nothing, and is skipped. The values an animate turns
    // at, going through several or there and back, are shown, so they
    // are checked as states are, for errors too.
    for (const a of animations) {
      const last = ends.get(a.last);
      // A snap jumps from one value to the next: there is nothing in
      // between to see, only the values it turns at.
      const between = a.snap ? [] : SAMPLES;
      if (
        last === undefined ||
        !a.params.some(({ name }) => last.paramsRead.has(name))
      ) {
        continue;
      }
      const state = folded.states[a.last]!;
      warnings.add(causes.explain(last.issues, last, state, a.last), a.label);
      const legs = Math.max(...a.params.map((p) => p.path.length - 1));
      for (let leg = 0; leg < legs; leg++) {
        const at = leg === legs - 1 ? between : [...between, 1];
        for (const t of at) {
          const params: Record<string, number> = {};
          // Each param's leg too, as the viewer carries labels along it.
          const travel: Record<string, readonly [number, number]> = {};
          for (const { name, path } of a.params) {
            params[name] = along(path, (leg + t) / legs);
            travel[name] = legAlong(path, (leg + t) / legs);
          }
          const frame = await settle(state, library, shaper, {
            ...base,
            params,
            travel,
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
            causes.explain(
              frame.issues.filter(
                (issue) => !passing(issue) || stood(issue, frame, last),
              ),
              frame,
              state,
              a.last,
            ),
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
  // Renders that run again every frame, weighed against a phone's frame.
  lines.push(
    ...slowRenders(folded, [
      ...[...drawn].map(([scene, frame]) => ({ scene, frame })),
      { scene: folded.end, frame: end },
    ]),
  );
  if (errors.length === 0) {
    lines.push(...(await labelsThatShake(folded.end, library, shaper, base)));
  }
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
 * Where a flow's tag, travelling its route, lies on words of the scene
 * at a quarter, half and three quarters of its way: the labels along a
 * connector it rides, or a node's name beside the route. A letter is
 * covered when its middle lies under the tag. Undefined where it
 * passes clear.
 */
/** Nodes a flow rides along, by their shafts, rather than passes through. */
const RIDDEN: ReadonlySet<string> = new Set(["Connector", "Arrow", "Line"]);

function tagOver(
  step: FlowStep,
  index: number,
  frame: Frame,
  tag: readonly Mark[],
): string | undefined {
  // The nodes it passes through, other than a line it rides, hold the
  // words it arrives at and leaves: a register's name beside the
  // register, the line of code it starts from and the comment beside.
  // Those are where it is meant to be.
  const through = (typeof step.flow === "string" ? [step.flow] : step.flow)
    .map((name) => splitPart(name))
    .filter(({ node }) => !RIDDEN.has(frame.nodes.get(node)?.component ?? ""));
  const at = (m: Mark) => through.some(({ node }) => m.node === node);
  const hit = new Map<string, { node: string; at: string[] }>();
  for (const p of SAMPLES) {
    const packet = flowPacket(step, index, frame, p, () => tag);
    if (packet.length === 0) {
      continue;
    }
    const box = packet.reduce((b, m) => union(b, markBox(m)), EMPTY_BOX);
    for (const m of frame.marks) {
      if (m.glyph === undefined || m.opacity <= 0.05 || at(m)) {
        continue;
      }
      const b = markBox(m);
      const x = (b.x0 + b.x1) / 2;
      const y = (b.y0 + b.y1) / 2;
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) {
        continue;
      }
      const element = m.key.slice(0, m.key.lastIndexOf("/"));
      const entry = hit.get(element) ?? { node: m.node, at: [] };
      const pct = `${Math.round(p * 100)}%`;
      if (!entry.at.includes(pct)) {
        entry.at.push(pct);
      }
      hit.set(element, entry);
    }
  }
  if (hit.size === 0) {
    return undefined;
  }
  // What each text covered reads, as its glyphs say it.
  const words = (element: string) =>
    frame.marks
      .filter((m) => m.glyph !== undefined && m.key.startsWith(`${element}/`))
      .map((m) => m.glyph)
      .join("");
  const named = [...hit].slice(0, 3).map(([element, { node, at }]) => {
    const said = words(element);
    return `"${said.length > 30 ? `${said.slice(0, 29)}…` : said}" of "${node}" (${at.join(", ")} of the way)`;
  });
  return `its tag "${step.label}" passes over the text ${named.join(", ")}${hit.size > 3 ? ` and ${hit.size - 3} more` : ""}; send it by other waypoints, or move the words off its route`;
}

/**
 * Whether a warning is one that motion makes in passing, which a frame
 * caught on the way may show but no picture keeps: a drawing hidden
 * behind another as it moves, as a moon passes behind its planet or a
 * root grows out from inside its seed, a part crossing another of a
 * color close to its own on the way, a component's own parts sweeping
 * over its words or out of its boxes, as a playhead crosses the labels
 * of a track, or words on their way from one box to another, judged
 * against the box they are leaving. Only states at rest are held to
 * them.
 */
function passing(issue: Issue): boolean {
  const subject = issue.measure?.subject ?? "";
  return (
    subject.startsWith("hidden under ") ||
    subject.startsWith("contrast ") ||
    subject.startsWith("crosses ") ||
    subject.startsWith("outgrows ") ||
    subject.startsWith("overflow ")
  );
}

/**
 * Whether the words a warning of overflow names stand where they stand
 * at the motion's end: a box fading or shrinking under words that hold
 * still is no motion of theirs, and words running out of it then are
 * seen as they are, as a container faded out by the beat's end hid an
 * overflow its middle showed. Only words carried somewhere are passing.
 */
function stood(issue: Issue, frame: Frame, end: Frame): boolean {
  const subject = issue.measure?.subject ?? "";
  if (!subject.startsWith("overflow ")) {
    return false;
  }
  const key = `${subject.slice("overflow ".length)}/`;
  const glyph = (f: Frame) =>
    f.marks.find((m) => m.glyph !== undefined && m.key.startsWith(key));
  const now = glyph(frame);
  const then = glyph(end);
  if (now === undefined || then === undefined) {
    return false;
  }
  const a = markBox(now);
  const b = markBox(then);
  return Math.abs(a.x0 - b.x0) + Math.abs(a.y0 - b.y0) < 1e-3;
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
  causes: Causes,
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
      causes.explain(
        frame.issues.filter((i) => i.measure?.subject !== "out of the shot"),
        frame,
        own ?? scene,
        last,
      ),
      `from ${from}${until === from ? "" : ` until ${until}`} (after step${steps.length > 1 ? "s" : ""} ${steps.join(", ")})`,
    );
  }
}

/**
 * A beat that opens a scene rests first on its opening, the nodes it
 * carries in as they stood and the new title, until its first change.
 * That state is no earlier beat's end, so it is linted here: a carried
 * node left where the title now stands is seen until a later word moves
 * it, though the beat's end, after the move, is clear. What the end
 * shows too is said there already. A state held for less than REST is
 * passed through, as between changes.
 */
function lintOpening(
  folded: Folded,
  timed: Schedule,
  opening: Frame | undefined,
  end: Frame,
  warnings: Warnings,
): void {
  if (
    folded.opens !== true ||
    opening === undefined ||
    opening.issues.some((i) => i.severity === "error")
  ) {
    return;
  }
  // A pulse, a flow or a note changes nothing: the opening holds on.
  const first = timed.changes
    .filter((c) => {
      const step = folded.script[c.cue.step]!;
      return !("pulse" in step) && !("flow" in step) && !("play" in step);
    })
    .sort((a, b) => a.start - b.start || a.cue.step - b.cue.step)[0];
  if (first === undefined || first.start < REST) {
    return;
  }
  const atEnd = new Set(end.issues.map(formatIssue));
  warnings.add(
    opening.issues
      .filter(
        (i) =>
          i.measure?.subject !== "out of the shot" &&
          !atEnd.has(formatIssue(i)),
      )
      .map((i) => ({
        ...i,
        message: `${i.message}; it stands as carried in until then, and a step before the first line places a carried node as the scene opens`,
      })),
    `as the scene opens, until ${wordAt(timed, first.start)} (step ${first.cue.step + 1})`,
  );
}

/**
 * Checks the way of each node a set sends to a new place, as the player
 * moves it, as the values an animated param passes through are checked:
 * running off the edge of the view, as a node can on an arc, or while
 * it grows by a param animated over the same words; and what the lint
 * finds between a traveller and what it passes, its words over
 * another's, a line of it through them, its fill over them. Each
 * travel is caught a quarter, half and three quarters of the way, with
 * the params animating then at their values then. What motion makes
 * in passing (`passing`), a drawing gone behind another for a moment,
 * is left alone, as it is for a param. A snap jumps, and has no way.
 *
 * A warning past an edge is measured as the lint measures a node past
 * an edge, the room it should keep plus how far past it runs, so the
 * worse of the way and the end is the one reported.
 */
async function lintTravels(
  folded: Folded,
  timed: Schedule,
  drawn: ReadonlyMap<Scene, Frame>,
  library: Library,
  shaper: Shaper,
  warnings: Warnings,
  base: EvaluateOptions,
): Promise<void> {
  for (const change of timed.changes) {
    const index = change.cue.step;
    const step = folded.script[index] as ChangeStep;
    if (!("set" in step)) {
      continue;
    }
    const before = folded.states[index - 1] ?? folded.start;
    const after = folded.states[index]!;
    const placed = change.cue.nodes.filter((id) => {
      const was = before.nodes.find((n) => n.id === id);
      const now = after.nodes.find((n) => n.id === id);
      return (
        was !== undefined &&
        now !== undefined &&
        JSON.stringify(was.place) !== JSON.stringify(now.place)
      );
    });
    // As the player moves them: what a set sends to a new place, and
    // the items of a layout that reflows, one the set changes or one an
    // item it moves is held by, so text sliding past text as a layout
    // reorders is seen as a travel is.
    const items = (id: string): string[] =>
      [before, after].flatMap((scene) => {
        const node = scene.nodes.find((n) => n.id === id);
        return (
          arrangedItems(library.get(node?.use ?? ""), node?.props) ?? []
        ).filter((x): x is string => typeof x === "string");
      });
    const reflowing = new Set<string>();
    for (const id of change.cue.nodes) {
      if (
        library.get(after.nodes.find((n) => n.id === id)?.use ?? "")
          ?.arranges !== undefined
      ) {
        reflowing.add(id);
      }
    }
    for (const id of placed) {
      for (const n of after.nodes) {
        if (items(n.id).includes(id)) {
          reflowing.add(n.id);
        }
      }
    }
    const moving = [
      ...new Set([...placed, ...[...reflowing].flatMap(items)]),
    ].filter(
      (id) =>
        before.nodes.some((n) => n.id === id) &&
        after.nodes.some((n) => n.id === id),
    );
    if (moving.length === 0 || change.cue.ease === "snap") {
      continue;
    }
    const start =
      drawn.get(before) ?? (await settle(before, library, shaper, base));
    if (!showsWholeFrame(start)) {
      continue;
    }
    // Only what goes somewhere travels: an item a reflow leaves where
    // it stood is at rest, and what it lies on is the state's to say.
    const end =
      drawn.get(after) ?? (await settle(after, library, shaper, base));
    const travellers = moving.filter((id) => {
      const was = start.nodes.get(id)?.box;
      const now = end.nodes.get(id)?.box;
      return (
        was === undefined ||
        now === undefined ||
        Math.hypot(
          (was.x0 + was.x1 - now.x0 - now.x1) / 2,
          (was.y0 + was.y1 - now.y0 - now.y1) / 2,
        ) > TOUCH
      );
    });
    if (travellers.length === 0) {
      continue;
    }
    // The nodes whose words each traveller lies on, over or under, on
    // its way, at how many of the moments, and the words said when it
    // does: one warning a travel, for what it covers a while.
    const met = new Map<
      string,
      { nodes: Map<string, number>; at: Map<string, string[]> }
    >();
    for (const t of TRAVEL_SAMPLES) {
      const when = change.start + (change.end - change.start) * t;
      const move = travelMoves(
        travellers,
        start,
        ease(change.cue.ease, t),
        step.via,
      );
      const frame = await settle(after, library, shaper, {
        ...base,
        params: animatedAt(folded, timed, when),
        move,
      });
      if (!showsWholeFrame(frame)) {
        continue;
      }
      const where = `${Math.round(t * 100)}% of the way through its travel in ${describeStep(step, index)}, at ${wordAt(timed, when)}`;
      const way = `${where}; keep its way in view: give it another "via", or a place that keeps the path in the frame`;
      // Whose words a traveller lies on, as the lint finds between
      // nodes: words on words, a fill over them, a line through them.
      for (const issue of frame.issues) {
        const other = obscured(issue, travellers, after);
        if (other === undefined) {
          continue;
        }
        const entry = met.get(other.traveller) ?? {
          nodes: new Map<string, number>(),
          at: new Map<string, string[]>(),
        };
        const seen = entry.at.get(other.node) ?? [];
        const word = wordAt(timed, when);
        // One moment counted once, however many warnings it gave.
        if (!seen.includes(`${t}`)) {
          seen.push(`${t}`);
          entry.nodes.set(other.node, (entry.nodes.get(other.node) ?? 0) + 1);
        }
        if (!seen.includes(word)) {
          seen.push(word);
        }
        entry.at.set(other.node, seen);
        met.set(other.traveller, entry);
      }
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
    // A pass over words for a moment is motion, as a token hops across
    // the cells it is not bound for; words covered for over a third of
    // the way, or for longer than PASSING, are hidden long enough to be
    // missed. Where it comes to rest on them, the state it rests in says
    // so.
    const span = change.end - change.start;
    for (const [id, entry] of met) {
      const long = [...entry.nodes].filter(([, n]) => {
        const share = n / TRAVEL_SAMPLES.length;
        return share > 1 / 3 || share * span > PASSING;
      });
      if (long.length === 0) {
        continue;
      }
      const nodes = long.map(([n]) => n);
      const at = [
        ...new Set(
          nodes.flatMap((n) =>
            (entry.at.get(n) ?? []).filter((w) => Number.isNaN(Number(w))),
          ),
        ),
      ];
      const names = nodes.map((n) => `"${n}"`);
      const listed =
        names.length === 1
          ? names[0]!
          : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
      warnings.add([
        {
          severity: "warning",
          node: id,
          message: `on its way in ${describeStep(step, index)} it crosses ${listed} where there are words, its own or theirs (at ${at.join(", ")}), so they are hidden for much of its way; give it a "via" that goes around, or set the "z"s so the words stay on top${meantClause(nodes)}`,
          measure: { subject: `travels over ${index}`, excess: nodes.length },
        },
      ]);
    }
  }
}

/**
 * The traveller and the other node of a warning that a traveller's
 * drawing lies on another's words, or theirs on its: their words on
 * each other, a fill over words, a line through them. Undefined for
 * any other warning, or one between two nodes that both stand still.
 */
function obscured(
  issue: Issue,
  travellers: readonly string[],
  scene: Scene,
): { traveller: string; node: string } | undefined {
  const subject = issue.measure?.subject;
  const kind =
    subject?.startsWith("under ") === true ||
    (subject === undefined &&
      (/ overlaps the /.test(issue.message) ||
        / runs (through|over) the (haloed )?text /.test(issue.message) ||
        / lie (on|over) the text /.test(issue.message)));
  if (issue.severity !== "warning" || !kind || issue.node === undefined) {
    return undefined;
  }
  const named = [...issue.message.matchAll(/"([^"]+)"/g)]
    .map((m) => m[1]!)
    .filter((n) => n !== issue.node && scene.nodes.some((x) => x.id === n));
  const other = named[0];
  if (other === undefined) {
    return undefined;
  }
  // Two travellers sliding past each other, as items of a layout
  // reordering do, are told of on the first.
  const moving = travellers.includes(issue.node);
  if (!moving && !travellers.includes(other)) {
    return undefined;
  }
  return moving
    ? { traveller: issue.node, node: other }
    : { traveller: other, node: issue.node };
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
    if (when < c.start || when >= c.end) {
      continue;
    }
    for (const name of c.cue.params ?? []) {
      const from = paramValue(
        (folded.states[c.cue.step - 1] ?? folded.start).params[name],
      );
      const to = paramValue(folded.states[c.cue.step]!.params[name]);
      if (typeof from === "number" && typeof to === "number") {
        const p = ease(c.cue.ease, (when - c.start) / (c.end - c.start));
        out[name] = from + (to - from) * p;
      }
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
  /** Whether every value jumps ("ease": "snap"), with no values between. */
  readonly snap: boolean;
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
    if (cue.params === undefined) {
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
    for (const [cue, name] of group.flatMap((c) =>
      c.params!.map((p) => [c, p] as const),
    )) {
      const step = moveOf(folded.script[cue.step], name);
      if (step === undefined) {
        continue;
      }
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
      snap: group.every((c) => c.ease === "snap"),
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

/**
 * The leg of a path of values that `u` of the way along it is on: the
 * values either side, as `along` reads between them. At a value it
 * turns at, the leg it sets out on from there.
 */
function legAlong(path: readonly number[], u: number): [number, number] {
  const legs = path.length - 1;
  const k = Math.min(
    legs - 1,
    Math.floor(Math.max(0, Math.min(1, u)) * legs + 1e-9),
  );
  return [path[k]!, path[k + 1]!];
}

/** Labelers whose words stand still beside what they label, rather than on it. */
const STILL_LABELS: ReadonlySet<string> = new Set(["Callouts", "Notes"]);

/**
 * How far a label's words may move as the clocks run, every other
 * param held, before they read as shaking: a hair of a letter.
 */
const SHAKE = 0.05;

/**
 * Readings past each clock's start to read the end of the beat at: odd
 * spans, so a clock that turns little comes back to no earlier reading.
 */
const SHAKE_READINGS = [0, 0.37, 1.3, 2.9];

/**
 * Warnings for the words of Callouts' labels and Notes that move while
 * only the clocks run, as the beat ends: read at a few readings of the
 * clocks, every other param held, each label standing more than SHAKE
 * from where it stood at the first. Callouts lay their labels out from
 * the drawing at rest, so their words hold still while the drawing
 * jitters; this names a label that does not, the eye unable to read
 * words that shake.
 */
async function labelsThatShake(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  base: EvaluateOptions,
): Promise<string[]> {
  const clocks = Object.entries(scene.params).filter(([, def]) => isClock(def));
  if (
    clocks.length === 0 ||
    !scene.nodes.some((n) => STILL_LABELS.has(n.use))
  ) {
    return [];
  }
  // Each label's words, by node and key: where they stand, and whether
  // they show at every reading.
  const at = new Map<string, { first: Box; most: number; shows: boolean }>();
  for (const shift of SHAKE_READINGS) {
    const params: Record<string, number> = {};
    for (const [name, def] of clocks) {
      const start = isDerived(def) ? 0 : paramValue(def);
      params[name] = (typeof start === "number" ? start : 0) + shift;
    }
    const frame = await settle(scene, library, shaper, { ...base, params });
    const words = new Map<string, { box: Box; shows: boolean }>();
    for (const m of frame.marks) {
      const [, label, element] = m.key.split("/");
      if (
        m.glyph === undefined ||
        element !== "text" ||
        label === undefined ||
        !STILL_LABELS.has(frame.nodes.get(m.node)?.component ?? "")
      ) {
        continue;
      }
      const name = `${m.node}/${label}`;
      const was = words.get(name);
      words.set(name, {
        box: union(was?.box ?? EMPTY_BOX, markBox(m)),
        shows: (was?.shows ?? true) && m.opacity > 0.05,
      });
    }
    for (const [name, { box, shows }] of words) {
      const seen = at.get(name);
      if (seen === undefined) {
        at.set(name, { first: box, most: 0, shows });
        continue;
      }
      const moved = Math.max(
        Math.abs(box.x0 - seen.first.x0),
        Math.abs(box.y0 - seen.first.y0),
        Math.abs(box.x1 - seen.first.x1),
        Math.abs(box.y1 - seen.first.y1),
      );
      at.set(name, {
        first: seen.first,
        most: Math.max(seen.most, moved),
        shows: seen.shows && shows,
      });
    }
  }
  const out: string[] = [];
  for (const [name, { most, shows }] of at) {
    if (!shows || most <= SHAKE) {
      continue;
    }
    const [node, label] = name.split("/") as [string, string];
    const notes = scene.nodes.find((n) => n.id === node)?.use === "Notes";
    out.push(
      notes
        ? `node "${node}": its note "${label}" moves by up to ${round(most)} as the clock runs, with every other param held, so its words shake; a note stays level with its part, so point it at a part the clock does not move, or at the whole drawing`
        : `node "${node}": its label "${label}" moves by up to ${round(most)} as the clock runs, with every other param held, so its words shake; point it at a part the clock does not move, or give the Callouts "numbered": true, whose legend holds still`,
    );
  }
  return out;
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

/** A node's error for a place against a node that is not in the scene. */
const PLACED_MISSING =
  /^is placed relative to "([^"]+)", but there is no such node/;

/**
 * For an error that a node is placed against one step `at` removes, how
 * to keep it placed: a set later in the script that places it anew is
 * written after the remove, so the state between them has it placed
 * against nothing, whatever their words. It must be written first, and
 * timed no later than the remove, as steps on one word play in the
 * order written. With no such set, it needs a place first, or to go.
 */
function placedOnRemoved(
  issue: Issue,
  folded: Folded,
  at: number,
): string | undefined {
  const target = PLACED_MISSING.exec(issue.message)?.[1];
  const step = folded.script[at];
  const id = issue.node;
  if (
    target === undefined ||
    id === undefined ||
    step === undefined ||
    !("remove" in step) ||
    ![step.remove].flat().includes(splitPart(target).node)
  ) {
    return undefined;
  }
  const later = folded.script.findIndex(
    (s, k) =>
      k > at && "set" in s && [s.set].flat().includes(id) && "place" in s,
  );
  return later >= 0
    ? `${describeStep(folded.script[later]!, later)} places it anew, but is written after this remove; write that set before the remove, at the remove's word or an earlier one`
    : `place "${id}" against another node in a step before this remove, or remove it too`;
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
        `give it "over": "line" to run to the line's end, or start it at an earlier word${
          // A short span is how a change at once is first guessed at.
          "animate" in step
            ? `; to set ${paramMoves(step).length > 1 ? "them" : "it"} at once on the word, with no motion, give it "ease": "snap" instead of "over"`
            : ""
        }`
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
      // An unmeasured warning is one by its words, less what differs
      // from frame to frame: its cause, and how far its words clear.
      const key =
        issue.measure === undefined
          ? formatIssue(asLinted(issue)).replace(CLEARANCE_CLAUSE, "")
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
  assets?: AssetTable,
): Promise<string[]> {
  const frame = await settle(scene, library, shaper, {
    ...(images === undefined ? {} : { images }),
    ...(assets === undefined ? {} : { assets }),
  });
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
    // Each step named with the word it starts on, so the two words
    // that put them out of order are plain.
    const starting = (k: number) =>
      `${describeStep(folded.script[k]!, k)}${startedAt(folded, timed, k)}`;
    const own = startedAt(folded, timed, index);
    const when =
      later.length === 0
        ? ""
        : `; it ${own === "" ? "" : `starts${own}, so it `}plays before ${later.map(starting).join(" and ")}, written ahead of it.${laterWord(folded, timed, index, later)} Time it later, or move what it needs earlier`;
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
 * Where a step starts, as a clause after its name: ` at "refers" (word
 * 3 of l2)`, ` as l2 begins`; empty when it follows the change before
 * it or starts the beat.
 */
function startedAt(folded: Folded, timed: Schedule, index: number): string {
  const start = timed.changes.find((c) => c.cue.step === index)?.cue.start;
  switch (start?.kind) {
    case "word": {
      const word = folded.lines.find((l) => l.id === start.line)?.words[
        start.word
      ]?.text;
      return word === undefined
        ? ""
        : ` at "${word}" (word ${start.word + 1} of ${start.line})`;
    }
    case "line-start":
      return ` as ${start.line} begins`;
    case "line-end":
      return ` as ${start.line} ends`;
    default:
      return "";
  }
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
