/**
 * Patches: a committed beat changed by text edits to its JSON, rather
 * than sent whole (#134). `{"replace": "b4", "edits": [{"old": "\"gap\":
 * 0.4", "new": "\"gap\": 0.8"}]}` moves one node without the twenty
 * steps around it.
 *
 * A patch is only a way of writing a replacement. It resolves here, to
 * the whole beat, before anything else looks at it, and that beat goes
 * through the same check and commit as one sent whole: it commits
 * whole or is refused, and the beats after it are checked against it.
 * Nothing in the beat changes but what an edit changes, so every id
 * and key stays as it was.
 *
 * A patch's edits apply to the beat as committed, never to a draft of
 * it. Edits beside `"draft"` or `"commit"` and a draft's id are another
 * thing: they change that draft's beat (session.ts's Draft), through
 * editBeat here.
 *
 * An edit to a beat may name a step, `{"step": 6, "old", "new"}`, to
 * match only there, so two steps that say the same are told apart; and
 * `{"step": 6, "remove": true}` takes a step out, its comma with it.
 * Steps count from 1, as errors and pictures count them, and every
 * "step" of one call counts them as the beat stood before the call,
 * whatever the edits before it removed or changed (#188).
 */

import type { Beat } from "@vizmode/scene/fold";
import type { Bounds, EditWords, RegionEdit, Span } from "./edits.ts";
import {
  applyEdits,
  editError,
  editFailures,
  itemsOf,
  pathAt,
  placesOfOld,
  quoted,
} from "./edits.ts";

/** What a patch may carry beside its edits and the beat it replaces. */
const BESIDE = ["library", "story", "reach"];

/**
 * The text a patch's edits apply to: the beat's JSON as committed,
 * without its components, which edits of their own change. One step
 * per line, so it reads as the manual writes a beat; the spacing and
 * the order of keys mean nothing, since edits match it with both
 * ignored.
 */
export function beatText(beat: Beat): string {
  const { library: _, script, ...rest } = beat;
  const fields = [
    ...Object.entries(rest)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`),
    `"script": [\n${script.map((s) => `  ${JSON.stringify(s)}`).join(",\n")}\n ]`,
  ];
  return `{${fields.join(",\n ")}}`;
}

/**
 * The whole beat a patch stands for, with "replace" and whatever came
 * beside the edits, or errors that name the edit and say how to write
 * it again. Input that has no "edits" is returned as it came.
 */
export function resolvePatch(
  input: unknown,
  beats: readonly { readonly id: string; readonly beat: Beat }[],
  noBeat: (id: string) => string,
): { input: unknown } | { errors: string[] } {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    !("edits" in input)
  ) {
    return { input };
  }
  const { edits, replace, ...rest } = input as Record<string, unknown>;
  if (typeof replace !== "string") {
    return {
      errors: [
        `edits: they change a committed beat, so give "replace" with them, such as "replace": "b2"; to add a beat after the latest, send its whole "script" instead`,
      ],
    };
  }
  const entry = beats.find((b) => b.id === replace);
  if (entry === undefined) {
    return { errors: [noBeat(replace)] };
  }
  const errors = Object.keys(rest)
    .filter((k) => !BESIDE.includes(k))
    .map((k) =>
      k === "script"
        ? `script: send the whole "script", or "edits" to the one ${replace} has, not both`
        : `${k}: "edits" change ${replace}'s JSON, "${k}" included; put this change in an edit, or send the whole beat without "edits"`,
    );
  const names = {
    beat: replace,
    what: `${replace}'s JSON`,
    read: `scene_get with "beat": "${replace}" shows it as committed`,
  };
  errors.push(...editsShape(edits, names));
  if (errors.length > 0) {
    return { errors };
  }
  const edited = editBeat(beatText(entry.beat), edits, names);
  if ("errors" in edited) {
    return edited;
  }
  // Edits that take the beat's scene out drop it: a replacement with no
  // "scene" would keep it.
  const dropped =
    entry.beat.scene !== undefined && !("scene" in edited.value)
      ? { scene: null }
      : {};
  return { input: { ...edited.value, ...dropped, ...rest, replace } };
}

/** What names a beat's JSON in the errors of edits to it. */
export interface EditedText {
  /** The beat, as `b2` or `draft d3f9a2b`. */
  readonly beat: string;
  /** The text, as `b2's JSON`. */
  readonly what: string;
  /** Where to read it, as `scene_get with "beat": "b2" shows it`. */
  readonly read: string;
}

/** The keys an edit to a beat may have. */
const EDIT_KEYS = ["old", "new", "all", "step"];

/** What is wrong with a list of edits as written, if anything. */
function editsShape(edits: unknown, names: EditedText): string[] {
  if (!Array.isArray(edits) || edits.length === 0) {
    return [
      `edits: a list of {"old": "exact text of ${names.what}", "new": "what replaces it"}, applied in order; ${names.read}`,
    ];
  }
  return edits.flatMap((e: unknown, i) => {
    const wrong = editProblem(e, names);
    return wrong === undefined ? [] : [`edits[${i}]: ${wrong}`];
  });
}

/**
 * What is wrong with one edit to a beat as written, if anything: an
 * "old" and a "new", with "all" or a "step" to match in, or a "step"
 * with "remove": true.
 */
function editProblem(e: unknown, names: EditedText): string | undefined {
  const shape = `{"old": "exact text of ${names.what}", "new": "what replaces it"}, with "step": 3 to match only in step 3 or "all": true to change every place "old" occurs; or {"step": 3, "remove": true} to take step 3 out`;
  if (typeof e !== "object" || e === null || Array.isArray(e)) {
    return shape;
  }
  const edit = e as Record<string, unknown>;
  if (
    "step" in edit &&
    !(Number.isInteger(edit.step) && Number(edit.step) >= 1)
  ) {
    return `"step" is a step's number, counted from 1 as errors and pictures count them, such as "step": 3; got ${JSON.stringify(edit.step)}`;
  }
  if ("remove" in edit) {
    const rest = Object.keys(edit).filter(
      (k) => k !== "remove" && k !== "step",
    );
    return edit.remove === true && "step" in edit && rest.length === 0
      ? undefined
      : `"remove": true takes a whole step out, and comes with "step" alone: {"step": 3, "remove": true}; to change a step's text, give "old" and "new" with "step"`;
  }
  return typeof edit.old === "string" &&
    typeof edit.new === "string" &&
    (edit.all === undefined || typeof edit.all === "boolean") &&
    Object.keys(edit).every((k) => EDIT_KEYS.includes(k))
    ? undefined
    : shape;
}

/**
 * A beat's JSON text with edits applied, as the object it then is, or
 * errors that name the edit and say how to write it again: a patch's,
 * and those that change a draft's beat.
 */
export function editBeat(
  base: string,
  edits: unknown,
  names: EditedText,
): { value: Record<string, unknown> } | { errors: string[] } {
  const wrong = editsShape(edits, names);
  if (wrong.length > 0) {
    return { errors: wrong };
  }
  const steps = itemsOf(base, "script");
  const sent = edits as Record<string, unknown>[];
  const unknown = sent.flatMap((e, i) => {
    const step = e.step as number | undefined;
    if (step === undefined || (steps !== undefined && step <= steps.length)) {
      return [];
    }
    return [
      steps === undefined
        ? `edits[${i}]: "step" names a step of the beat's "script", and ${names.beat} has no list of steps`
        : `edits[${i}]: "step": ${step}, but ${names.beat} has ${steps.length} ${steps.length === 1 ? "step" : "steps"}; steps count from 1, as the beat stood before this call`,
    ];
  });
  if (unknown.length > 0) {
    return { errors: unknown };
  }
  const list = sent.map(asRegionEdit);
  const regions = steps ?? [];
  const applied = applyEdits(base, list, "json", regions);
  if (!applied.ok) {
    // Every edit that misses, at once, not one a call.
    return {
      errors: editFailures(base, list, "json", regions).map((failed) => {
        const edit = list[failed.index]!;
        const { failure } = failed;
        // Steps are named as the beat stood before the call, whatever
        // the edits before this one removed.
        const number: StepNumber =
          "bounds" in failure && failure.bounds !== undefined
            ? stepNumbers(failure.bounds)
            : (at) =>
                "text" in failure ? stepIn(failure.text, at) : undefined;
        const words: EditWords = {
          what: names.what,
          more: "text",
          read: names.read,
          locate: (text, at) => placeIn(text, at, number),
          pick: (_, at) => whichStep(at, number),
          region: (r) => `step ${r + 1}`,
          key: "step",
        };
        if (
          failure.kind === "missing" &&
          failure.region !== undefined &&
          "old" in edit
        ) {
          const elsewhere = stepsOf(
            placesOfOld(failure.text, edit.old, "json"),
            number,
          );
          if (elsewhere.length > 0) {
            return editError(`edits[${failed.index}]`, failed, {
              ...words,
              read: `"old" is in ${listSteps(elsewhere)}; "step" counts from 1, as the beat stood before this call. ${names.read}`,
            });
          }
        }
        return editError(`edits[${failed.index}]`, failed, words);
      }),
    };
  }
  const parsed = parse(applied.text);
  if (!("value" in parsed)) {
    return { errors: [unparsed(names.what, base, list, regions)] };
  }
  return { value: parsed.value };
}

/** An edit to a beat, its "step" counted from 1, as applyEdits takes it. */
function asRegionEdit(e: Record<string, unknown>): RegionEdit {
  const { step, remove: _, ...rest } = e;
  const region = step === undefined ? {} : { region: (step as number) - 1 };
  return e.remove === true
    ? { region: (step as number) - 1, remove: true }
    : { ...(rest as { old: string; new: string; all?: boolean }), ...region };
}

/**
 * The number of the step a character of a beat's JSON is in, counted
 * from 1; undefined for a character in no step the beat had.
 */
type StepNumber = (at: number) => number | undefined;

/** The step a character of a beat's JSON is in, as the text has it. */
function stepIn(text: string, at: number): number | undefined {
  const path = pathAt(text, at);
  return path[0] === "script" && typeof path[1] === "number"
    ? path[1] + 1
    : undefined;
}

/**
 * Steps numbered as the beat stood before a call's edits, from their
 * bounds as the edits before one have left them.
 */
function stepNumbers(bounds: readonly Bounds[]): StepNumber {
  return (at) => {
    const k = bounds.findIndex(
      (b) => b.gone === undefined && b.start <= at && at < b.end,
    );
    return k < 0 ? undefined : k + 1;
  };
}

/**
 * What to do of an "old" that occurs in two steps or more: name one
 * with "step". Undefined when some place is outside the steps.
 */
function whichStep(
  at: readonly number[],
  number: StepNumber,
): string | undefined {
  const steps = stepsOf(at, number);
  if (steps.length < 2 || at.some((a) => number(a) === undefined)) {
    return undefined;
  }
  const each = steps.map((n) => `"step": ${n}`).join(" or ");
  return steps.length === at.length
    ? `add ${each} to the edit to say which`
    : `add ${each} to the edit to say which step, and include more of the text around it to name one place there`;
}

/** The steps, each once and in order, that characters are in. */
function stepsOf(at: readonly number[], number: StepNumber): number[] {
  const steps = at.flatMap((a) => number(a) ?? []);
  return [...new Set(steps)].sort((a, b) => a - b);
}

/** Steps as a sentence names them: "step 3", "steps 3 and 7". */
function listSteps(steps: readonly number[]): string {
  return steps.length === 1
    ? `step ${steps[0]}`
    : `steps ${steps.slice(0, -1).join(", ")} and ${steps.at(-1)}`;
}

/** JSON text as an object, or why it is not one. */
function parse(
  text: string,
): { value: Record<string, unknown> } | { at: number | undefined } {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return { value: value as Record<string, unknown> };
    }
    return { at: undefined };
  } catch (err) {
    const at = /position (\d+)/.exec(String(err))?.[1];
    return { at: at === undefined ? undefined : Number(at) };
  }
}

/**
 * Names the edit that left the beat's JSON broken, the last after
 * which it no longer parsed, and quotes the text around where it
 * stopped parsing.
 */
function unparsed(
  what: string,
  base: string,
  edits: readonly RegionEdit[],
  regions: readonly Span[],
): string {
  let culprit = 0;
  let text = base;
  // Each edit after those before it, from the beat as it was, since a
  // step's bounds are known from there.
  for (const k of edits.keys()) {
    const was = "value" in parse(text);
    const step = applyEdits(base, edits.slice(0, k + 1), "json", regions);
    text = step.ok ? step.text : text;
    if (was && !("value" in parse(text))) {
      culprit = k;
    }
  }
  const broken = parse(text);
  const at = "at" in broken ? broken.at : undefined;
  const near =
    at === undefined
      ? ""
      : ` near ${quoted(text.slice(Math.max(0, at - 40), at + 40))}`;
  return `edits[${culprit}]: after it, ${what} no longer parses${near}; check the brackets, commas and quotes of its "new"`;
}

/**
 * Where a character of a beat's JSON is, as an error names it: `step 8
 * (node "m3", props.width)`, or `params.heat.max`. Steps count from 1,
 * as every other message counts them; `number`, when given, numbers
 * them as the beat stood before a call's edits.
 */
export function placeIn(
  text: string,
  at: number,
  number?: StepNumber,
): string | undefined {
  const path = pathAt(text, at);
  if (path.length === 0) {
    return undefined;
  }
  if (path[0] !== "script" || typeof path[1] !== "number") {
    return dotted(path);
  }
  const parts: string[] = [];
  let rest = path.slice(2);
  if (rest[0] === "add") {
    const add = stepOf(text, path[1])?.add;
    const listed = typeof rest[1] === "number";
    const node: unknown =
      listed && Array.isArray(add)
        ? (add as unknown[])[rest[1] as number]
        : add;
    const id = (node as { id?: unknown } | undefined)?.id;
    if (typeof id === "string" && (listed || !Array.isArray(add))) {
      parts.push(`node "${id}"`);
      rest = rest.slice(listed ? 2 : 1);
    }
  }
  if (rest.length > 0) {
    parts.push(dotted(rest));
  }
  const n = number === undefined ? path[1] + 1 : number(at);
  const step = n === undefined ? "a step this call adds" : `step ${n}`;
  return parts.length === 0 ? step : `${step} (${parts.join(", ")})`;
}

/** A step of a beat's JSON text, when the text parses. */
function stepOf(
  text: string,
  index: number,
): Record<string, unknown> | undefined {
  const parsed = parse(text);
  const script = "value" in parsed ? parsed.value.script : undefined;
  const step = Array.isArray(script) ? (script[index] as unknown) : undefined;
  return typeof step === "object" && step !== null
    ? (step as Record<string, unknown>)
    : undefined;
}

/** A path as `props.labels[0].side`. */
function dotted(path: readonly (string | number)[]): string {
  return path
    .map((p, i) => (typeof p === "number" ? `[${p}]` : i === 0 ? p : `.${p}`))
    .join("");
}
