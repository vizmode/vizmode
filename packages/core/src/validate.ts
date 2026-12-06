/**
 * Validating a folded beat: every state it passes through must
 * evaluate without errors, because the viewer shows every one of them.
 */

import type { Folded, Frame, Library, Scene, Shaper } from "@vizmode/scene";
import { describeStep, evaluateScene, formatIssue } from "@vizmode/scene";

/** Lines longer than this delay the voice and tire the listener. */
const LONG_LINE = 280;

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
  let previous: Scene = folded.start;
  const script = folded.script;
  for (let i = 0; i < folded.states.length; i++) {
    const state = folded.states[i]!;
    if (state === previous) {
      continue;
    }
    previous = state;
    report(
      `after ${describeStep(script[i]!, i)}`,
      await settle(state, library, shaper),
    );
  }
  const warnings = await warningsAt(folded.end, library, shaper);
  for (const line of folded.lines) {
    if (line.text.length > LONG_LINE) {
      warnings.push(
        `line ${line.id} is ${line.text.length} characters; split it into shorter lines so each change can follow its sentence`,
      );
    }
  }
  if (folded.lines.length === 0 && folded.cues.length > 0) {
    warnings.push("the beat has no narration, so it plays silently");
  }
  return { errors, warnings };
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
  params: Readonly<Record<string, number | boolean>> = {},
): Promise<Frame> {
  let frame = evaluateScene(scene, library, shaper, { params });
  for (let tries = 0; frame.pending !== undefined && tries < 5; tries++) {
    await frame.pending;
    frame = evaluateScene(scene, library, shaper, { params });
  }
  return frame;
}
