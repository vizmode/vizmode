/**
 * Validating a folded beat: every state it passes through must
 * evaluate without errors, because the viewer shows every one of them.
 */

import type {
  Cue,
  EvaluateOptions,
  Folded,
  Frame,
  Issue,
  Library,
  Scene,
  Shaper,
} from "@vizmode/scene";
import {
  describeStep,
  evaluateScene,
  formatIssue,
  partMarks,
  schedule,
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
): Promise<{ errors: string[]; warnings: string[] }> {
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
      await settle(folded.start, library, shaper),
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
      latest = await settle(state, library, shaper);
      report(`after ${describeStep(step, i)}`, latest);
      if (animations.some((a) => a.last === i)) {
        ends.set(i, latest);
      }
    }
    // A pulse changes nothing, so no state shows it: check the parts it
    // names against the scene it swells them in.
    if ("pulse" in step) {
      const names = typeof step.pulse === "string" ? [step.pulse] : step.pulse;
      for (const name of names) {
        const { node, part } = splitPart(name);
        if (part === undefined) {
          continue;
        }
        latest ??= await settle(state, library, shaper);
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
  }
  const end = await settle(folded.end, library, shaper);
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
          (await settle(state, library, shaper, { params })).issues,
          a.label,
        );
      }
    }
  }
  // The causes the fold names go first, before the symptoms they bring.
  const lines = [
    ...(folded.warnings ?? []).map((w) => w.message),
    ...warnings.lines(),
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
      const before = (folded.states[cue.step - 1] ?? folded.start).params[name]
        ?.value;
      const after = folded.states[cue.step]!.params[name]?.value;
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

/**
 * Changes whose span the author set, with "over", that run shorter than
 * BRIEF at the narration's estimated pace: an animate starting on a
 * line's last word and running "over" the line runs to that line's end,
 * a few tenths of a second, and the viewer sees it jump. A change left
 * to its default span runs long enough, and is not named.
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
    if (
      step === undefined ||
      c.cue.span.kind === "default" ||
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
): Promise<string[]> {
  const frame = await settle(scene, library, shaper);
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
