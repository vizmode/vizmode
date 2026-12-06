/**
 * Validating a folded beat: every state it passes through must
 * evaluate without errors, because the viewer shows every one of them.
 */

import type {
  ChangeStep,
  Cue,
  EvaluateOptions,
  Folded,
  Frame,
  ImageTable,
  Issue,
  Library,
  PlayStep,
  Scene,
  Shaper,
} from "@vizmode/scene";
import {
  applyChange,
  describeStep,
  evaluateScene,
  formatIssue,
  partMarks,
  playOf,
  schedule,
  paramValue,
  splitPart,
} from "@vizmode/scene";

/** Lines longer than this delay the voice and tire the listener. */
const LONG_LINE = 280;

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

export async function validateStates(
  folded: Folded,
  library: Library,
  shaper: Shaper,
  options: {
    /**
     * How a state broken only as played is reported. A beat being
     * committed must not have one; a beat committed before the check
     * existed, checked again after an edit, keeps it as a warning, so
     * an old problem does not block an edit that did not cause it.
     */
    readonly playOrder?: "error" | "warning";
    /** The session's pictures, for Image nodes. */
    readonly images?: ImageTable;
  } = {},
): Promise<{ errors: string[]; warnings: string[] }> {
  const images = options.images === undefined ? {} : { images: options.images };
  const errors: string[] = [];
  const seen = new Set<string>();
  const report = (where: string, frame: Frame) => {
    for (const issue of frame.issues) {
      if (issue.severity !== "error") {
        continue;
      }
      const line = formatIssue(issue);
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
      await settle(folded.start, library, shaper, images),
    );
  }
  const animations = animationsOf(folded);
  const ends = new Map<number, Frame>();
  let previous: Scene = folded.start;
  let latest: Frame | undefined;
  const script = folded.script;
  for (let i = 0; i < folded.states.length; i++) {
    const state = folded.states[i]!;
    const step = script[i]!;
    if (state !== previous) {
      previous = state;
      latest = await settle(state, library, shaper, images);
      report(`after ${describeStep(step, i)}`, latest);
      if (animations.some((a) => a.last === i)) {
        ends.set(i, latest);
      }
    }
    // A pulse changes nothing, so no state shows it: check the parts it
    // names against the scene it swells them in. Notes pulse too.
    const pulsed =
      "pulse" in step
        ? typeof step.pulse === "string"
          ? [step.pulse]
          : step.pulse
        : "play" in step
          ? pulsesOf(step)
          : [];
    for (const name of pulsed) {
      const { node, part } = splitPart(name);
      if (part === undefined) {
        continue;
      }
      latest ??= await settle(state, library, shaper, images);
      const info = latest.nodes.get(node);
      const found =
        info === undefined
          ? undefined
          : partMarks(node, part, info, latest.marks);
      if (typeof found === "string") {
        errors.push(`${describeStep(step, i)}: pulse: ${found}`);
      }
    }
  }
  // The viewer applies steps in the order their words come, which can
  // differ from the script's: a step written last but timed at "start"
  // plays first. Those states are shown too, so they are checked too.
  const asPlayed =
    errors.length === 0 ? await playOrderErrors(folded, library, shaper) : [];
  if (options.playOrder !== "warning") {
    errors.push(...asPlayed);
  }
  const end = await settle(folded.end, library, shaper, images);
  const warnings = new Warnings();
  warnings.add(end.issues);
  // The viewer shows every value an animated param passes through, but
  // the states above hold only the value it lands on. Lint a few values
  // on the way too, unless errors already stop the beat; a param nothing
  // reads moves nothing, and is skipped.
  if (errors.length === 0) {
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
      for (const t of SAMPLES) {
        const params: Record<string, number> = {};
        for (const { name, from, to } of a.params) {
          params[name] = from + (to - from) * t;
        }
        warnings.add(
          (await settle(state, library, shaper, { ...images, params })).issues,
          a.label,
        );
      }
    }
  }
  // The causes the fold names go first, before the symptoms they bring.
  const lines = [
    ...(folded.warnings ?? []).map((w) => w.message),
    ...warnings.lines(),
    ...(options.playOrder === "warning" ? asPlayed : []),
  ];
  for (const line of folded.lines) {
    if (line.text.length > LONG_LINE) {
      lines.push(
        `line ${line.id} is ${line.text.length} characters; split it into shorter lines so each change can follow its sentence`,
      );
    }
  }
  lines.push(...briefChanges(folded));
  if (folded.lines.length === 0 && folded.cues.length > 0) {
    lines.push("the beat has no narration, so it plays silently");
  }
  return { errors, warnings: lines };
}

/** Params that animate together, and the step after which they land. */
interface Animation {
  readonly params: readonly {
    readonly name: string;
    readonly from: number;
    readonly to: number;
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
    const params: { name: string; from: number; to: number }[] = [];
    for (const cue of group) {
      const name = cue.param!;
      const before = paramValue(
        (folded.states[cue.step - 1] ?? folded.start).params[name],
      );
      const after = paramValue(folded.states[cue.step]!.params[name]);
      if (
        typeof before === "number" &&
        typeof after === "number" &&
        before !== after
      ) {
        params.push({ name, from: before, to: after });
      }
    }
    if (params.length === 0) {
      continue;
    }
    const moves = params
      .map((p, i) =>
        i === 0 ? `${p.name} animates to ${p.to}` : `${p.name} to ${p.to}`,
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

/** The names a play step pulses with its notes; none if it is wrong. */
function pulsesOf(step: PlayStep): string[] {
  try {
    return [...new Set(playOf(step).pulses.flat())];
  } catch {
    // The fold already reported what is wrong with it.
    return [];
  }
}

/**
 * Changes whose span the author set, with "over", that run shorter than
 * BRIEF at the narration's estimated pace: an animate starting on a
 * line's last word and running "over" the line runs to that line's end,
 * a few tenths of a second, and the viewer sees it jump. A change left
 * to its default span runs long enough, and a snap is meant to jump, so
 * neither is named.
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
    if (
      step === undefined ||
      "play" in step ||
      c.cue.span.kind === "default" ||
      c.cue.ease === "snap" ||
      c.end - c.start >= BRIEF
    ) {
      continue;
    }
    const over = "over" in step ? step.over : undefined;
    out.push(
      `${describeStep(step, c.cue.step)} runs ${(c.end - c.start).toFixed(1)} s${over === undefined ? "" : ` over "${over}"`}, too quick to follow; start it at an earlier word, or let it run over a later one`,
    );
  }
  return out;
}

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
        : `; it plays before ${later.map((o) => describeStep(folded.script[o]!, o)).join(" and ")}, written ahead of it. Time it later, or move what it needs earlier`;
    try {
      scene = applyChange(scene, step).scene;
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
