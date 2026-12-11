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
 * A patch's edits apply to the beat as committed, never to a version a
 * check tried, so a commit after a check sends the same edits. Edits
 * beside `"checked": true` are another thing: they change the beat the
 * latest check sent (session.ts's CheckedBeat), through editBeat here.
 */

import type { Beat } from "@vizmode/scene/fold";
import type { TextEdit } from "./edits.ts";
import {
  applyEdits,
  editError,
  editFailures,
  isTextEdit,
  pathAt,
  quoted,
} from "./edits.ts";

/** What a patch may carry beside its edits and the beat it replaces. */
const BESIDE = ["library", "story"];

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
  return { input: { ...edited.value, ...rest, replace } };
}

/** What names a beat's JSON in the errors of edits to it. */
export interface EditedText {
  /** The text, as `b2's JSON`. */
  readonly what: string;
  /** Where to read it, as `scene_get with "beat": "b2" shows it`. */
  readonly read: string;
}

/** What is wrong with a list of edits as written, if anything. */
function editsShape(edits: unknown, names: EditedText): string[] {
  const shape = `{"old": "exact text of ${names.what}", "new": "what replaces it"}`;
  if (!Array.isArray(edits) || edits.length === 0) {
    return [`edits: a list of ${shape}, applied in order; ${names.read}`];
  }
  const malformed = edits.findIndex((e: unknown) => !isTextEdit(e));
  return malformed < 0
    ? []
    : [
        `edits[${malformed}]: ${shape}, and "all": true to change every place "old" occurs`,
      ];
}

/**
 * A beat's JSON text with edits applied, as the object it then is, or
 * errors that name the edit and say how to write it again: a patch's,
 * and those that change the beat a check sent before it is committed.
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
  const list = edits as TextEdit[];
  const applied = applyEdits(base, list, "json");
  if (!applied.ok) {
    // Every edit that misses, at once, not one a call.
    return {
      errors: editFailures(base, list, "json").map((failed) =>
        editError(`edits[${failed.index}]`, failed, {
          what: names.what,
          more: "text",
          read: names.read,
          locate: placeIn,
        }),
      ),
    };
  }
  const parsed = parse(applied.text);
  if (!("value" in parsed)) {
    return { errors: [unparsed(names.what, base, list)] };
  }
  return { value: parsed.value };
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
  edits: readonly TextEdit[],
): string {
  let culprit = 0;
  let text = base;
  for (const [k, edit] of edits.entries()) {
    const was = "value" in parse(text);
    const step = applyEdits(text, [edit], "json");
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
 * as every other message counts them.
 */
export function placeIn(text: string, at: number): string | undefined {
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
  const step = `step ${path[1] + 1}`;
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
