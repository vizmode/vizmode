/**
 * What a beat is taken to mean where a model wrote it loosely but
 * plainly, before anything checks it. Each case here is one the manual
 * eval found models writing (notebooks/authoring.md, 2026-12-12), whose
 * meaning is never in doubt and which no other reading could give. The
 * beat is kept as if written exactly, so a readout, a replacement's
 * edits and the committed JSON never show the loose form.
 *
 * - `"cite": null` and `"confidence": null` on a line or an added node
 *   cite nothing, as leaving them out does. On a set, null takes a
 *   citation away, so a set is left as it is.
 * - `"at": "start"` on a line: a line starts where it starts.
 * - `"over"` or `"at"` inside "play" belong to its step, which has
 *   neither: {"play": {"notes": […], "over": "line"}} is
 *   {"play": {"notes": […]}, "over": "line"}.
 * - `"place"` on a step adding one node that has no place of its own is
 *   that node's place.
 */

type Json = unknown;

function isObject(v: Json): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** An object without the keys given, where each is as `drop` says. */
function without(
  o: Record<string, Json>,
  drop: (key: string, value: Json) => boolean,
): Record<string, Json> {
  if (!Object.entries(o).some(([k, v]) => drop(k, v))) {
    return o;
  }
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => !drop(k, v)));
}

const nullCitation = (k: string, v: Json) =>
  (k === "cite" || k === "confidence") && v === null;

function step(s: Json): Json {
  if (!isObject(s)) {
    return s;
  }
  if ("say" in s) {
    return without(
      s,
      (k, v) => nullCitation(k, v) || (k === "at" && v === "start"),
    );
  }
  if ("play" in s && isObject(s["play"])) {
    const play = s["play"];
    const moved = (["over", "at"] as const).filter(
      (k) => k in play && !(k in s),
    );
    if (moved.length === 0) {
      return s;
    }
    return {
      ...s,
      play: without(play, (k) => (moved as readonly string[]).includes(k)),
      ...Object.fromEntries(moved.map((k) => [k, play[k]])),
    };
  }
  if ("add" in s) {
    const add = s["add"];
    const nodes: readonly Json[] = Array.isArray(add) ? add : [add];
    let fixed: Json[] = nodes.map((n) =>
      isObject(n) ? without(n, nullCitation) : n,
    );
    let out: Record<string, Json> = s;
    const only: Json = fixed.length === 1 ? fixed[0] : undefined;
    if ("place" in s && isObject(only) && !("place" in only)) {
      fixed = [{ ...only, place: s["place"] }];
      out = without(s, (k) => k === "place");
    }
    if (out === s && fixed.every((n, i) => n === nodes[i])) {
      return s;
    }
    return { ...out, add: Array.isArray(add) ? fixed : fixed[0] };
  }
  return s;
}

/**
 * A change as scene_beat takes it, a beat or {"beats": [...]}, with what
 * was written loosely written exactly. Anything else comes back as it is.
 */
export function tolerated(input: Json): Json {
  if (!isObject(input)) {
    return input;
  }
  let out = input;
  const script = input["script"];
  if (Array.isArray(script)) {
    const next = script.map(step);
    if (next.some((s, i) => s !== script[i])) {
      out = { ...out, script: next };
    }
  }
  const beats = input["beats"];
  if (Array.isArray(beats)) {
    const next = beats.map(tolerated);
    if (next.some((b, i) => b !== beats[i])) {
      out = { ...out, beats: next };
    }
  }
  return out;
}
