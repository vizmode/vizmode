/**
 * Text edits, `{"old": "…", "new": "…"}`, as a component's library entry
 * and a patched beat take them: each `old` must occur exactly once in
 * the text as the edits before it leave it, or, with `"all": true`, at
 * least once, so an edit never lands somewhere unmeant. When one does
 * not apply, the failure carries what its author needs to write it
 * again: the nearest text there is, and which earlier edit of the same
 * list changed it, if one did.
 *
 * A component's source is matched exactly. A beat's JSON is matched
 * with the spacing outside its strings ignored, on both sides, since a
 * model writes `"gap": 0.4` where the beat is stored as `"gap":0.4`,
 * and that spacing means nothing in JSON; inside a string every
 * character counts. A match never splits a number at either end. The
 * order of an object's keys is ignored too, since it means nothing in
 * JSON either, and a model never sees the order the beat is held in
 * until it reads it: an `old` that is an object, members of one or a
 * run of a list's items matches wherever the text says the same with
 * keys in any order, and counts once in each place it does, so an edit
 * that names two places is refused as before.
 *
 * Edits may also name a region of the text, one of a list's items given
 * as spans of it (a beat's steps, patch.ts): an edit with `region`
 * matches only there, and `{"region", "remove": true}` takes the item
 * out with the comma that joins it to the rest. A region is known by
 * where it stood when the list of edits began, its bounds moving as
 * each edit changes the text, so every edit of one list counts regions
 * as the text had them before any applied. An edit that writes across
 * a region's edge leaves that region with no bounds a later edit can
 * name, and is told so.
 */

/** One edit, as `isTextEdit` knows it. */
export interface TextEdit {
  readonly old: string;
  readonly new: string;
  /** Change every occurrence of `old`, rather than its only one. */
  readonly all?: boolean;
}

/** A stretch of a text, [start, end). */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * An edit as applyEdits takes it: a text edit, to the whole text or
 * only within the region it names, an index into the regions given; or
 * the removal of a region, a list's item, with its joining comma.
 */
export type RegionEdit =
  | (TextEdit & { readonly region?: number })
  | { readonly region: number; readonly remove: true };

/** How a region came to have no bounds an edit can name. */
export interface Gone {
  /** The edit that did it, counted from 0. */
  readonly by: number;
  /** Removed by that edit, or written across one of its edges. */
  readonly how: "removed" | "crossed";
}

/** A region as the edits before one have left it. */
export interface Bounds extends Span {
  /** Set once it has no bounds an edit can name. */
  readonly gone?: Gone;
}

/** How `old` is found: as written, or as JSON with free spacing. */
export type Matching = "exact" | "json";

/** Why an edit did not apply, with what its message needs. */
export type EditFailure =
  | { readonly kind: "empty" }
  | ({ readonly kind: "gone"; readonly region: number } & Gone)
  | {
      readonly kind: "missing";
      /** The region the edit is confined to, if one. */
      readonly region?: number;
      /** The text as the edits before this one left it. */
      readonly text: string;
      /** The regions, as the edits before this one left them. */
      readonly bounds?: readonly Bounds[];
      /** The earlier edit after which `old` no longer occurred. */
      readonly changedBy?: number;
      /** The stretch of `text` nearest `old`, when one is close. */
      readonly nearest?: { readonly start: number; readonly end: number };
      /** Whether `old` is there with only its whitespace different. */
      readonly loose: boolean;
    }
  | {
      readonly kind: "many";
      /** The region the edit is confined to, if one. */
      readonly region?: number;
      readonly text: string;
      readonly bounds?: readonly Bounds[];
      /** Where each occurrence starts in `text`. */
      readonly at: readonly number[];
    };

export type Applied =
  | { readonly ok: true; readonly text: string }
  | {
      readonly ok: false;
      /** The edit, counted from 0. */
      readonly index: number;
      readonly failure: EditFailure;
    };

/**
 * Whether a value is an edit: `old` and `new` strings and an optional
 * boolean `all`, nothing else.
 */
export function isTextEdit(value: unknown): value is TextEdit {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const e = value as Record<string, unknown>;
  return (
    typeof e.old === "string" &&
    typeof e.new === "string" &&
    (e.all === undefined || typeof e.all === "boolean") &&
    Object.keys(e).every((k) => k === "old" || k === "new" || k === "all")
  );
}

/**
 * Every edit of a list that does not apply, not only the first: each
 * against the text as the edits before it that do apply leave it, so a
 * list with three misses is answered with three errors at once. Indexes
 * count in the list as sent. Empty when every edit applies.
 */
export function editFailures(
  text: string,
  edits: readonly RegionEdit[],
  matching: Matching,
  regions: readonly Span[] = [],
): Extract<Applied, { ok: false }>[] {
  const out: Extract<Applied, { ok: false }>[] = [];
  const skipped = new Set<number>();
  while (true) {
    const live = edits.flatMap((_, i) => (skipped.has(i) ? [] : [i]));
    const applied = applyEdits(
      text,
      live.map((i) => edits[i]!),
      matching,
      regions,
    );
    if (applied.ok) {
      return out;
    }
    const index = live[applied.index]!;
    const failure = applied.failure;
    out.push({
      ok: false,
      index,
      failure:
        failure.kind === "missing" && failure.changedBy !== undefined
          ? { ...failure, changedBy: live[failure.changedBy]! }
          : failure.kind === "gone"
            ? { ...failure, by: live[failure.by]! }
            : failure,
    });
    skipped.add(index);
  }
}

/**
 * Applies edits in order, stopping at the first that does not apply.
 * `regions` are the spans of the text that edits with `region` name,
 * as the text is before the first edit.
 */
export function applyEdits(
  text: string,
  edits: readonly RegionEdit[],
  matching: Matching,
  regions: readonly Span[] = [],
): Applied {
  let spans: readonly Bounds[] = regions;
  // Writes `neu` over [start, end), moving each region's bounds with the
  // text; a write across one of a region's edges leaves it without any.
  const write = (start: number, end: number, neu: string, by: number) => {
    const delta = neu.length - (end - start);
    text = text.slice(0, start) + neu + text.slice(end);
    spans = spans.map((r): Bounds => {
      if (r.gone !== undefined || start >= r.end) {
        return r;
      }
      if (end <= r.start) {
        return { start: r.start + delta, end: r.end + delta };
      }
      return start >= r.start && end <= r.end
        ? { start: r.start, end: r.end + delta }
        : { ...r, gone: { by, how: "crossed" } };
    });
  };
  // The text and the regions before each edit, to tell which edit
  // changed a text that a later edit expected.
  const before: { text: string; spans: readonly Bounds[] }[] = [];
  for (const [index, edit] of edits.entries()) {
    before.push({ text, spans });
    const r = edit.region;
    const region = r === undefined ? undefined : spans[r];
    if (r !== undefined && region === undefined) {
      throw new RangeError(`no region ${r}: there are ${spans.length}`);
    }
    if (r !== undefined && region?.gone !== undefined) {
      return {
        ok: false,
        index,
        failure: { kind: "gone", region: r, ...region.gone },
      };
    }
    if ("remove" in edit) {
      const cut = removal(text, region!);
      write(cut.start, cut.end, "", index);
      spans = spans.map((s, i) =>
        i === r ? { ...s, gone: { by: index, how: "removed" } } : s,
      );
      continue;
    }
    if (edit.old.trim() === "" && (matching === "json" || edit.old === "")) {
      return { ok: false, index, failure: { kind: "empty" } };
    }
    // What the edit may match: its region, or the whole text.
    const scope = (t: string, s: readonly Bounds[]): Span =>
      r === undefined ? { start: 0, end: t.length } : s[r]!;
    const { start: from, end: to } = scope(text, spans);
    const hay = text.slice(from, to);
    const where = r === undefined ? {} : { region: r };
    const found = occurrencesOf(hay, edit.old, matching);
    if (found.length === 0) {
      let changedBy: number | undefined;
      for (let j = index - 1; j >= 0; j--) {
        const then = before[j]!;
        const was = scope(then.text, then.spans);
        const there = then.text.slice(was.start, was.end);
        if (occurrencesOf(there, edit.old, matching).length > 0) {
          changedBy = j;
          break;
        }
      }
      // What the changing edit wrote, with as much again as "old" either
      // side of it, is where to look first.
      const changer = changedBy === undefined ? undefined : edits[changedBy];
      const written =
        changer === undefined || "remove" in changer ? "" : changer.new;
      const wrote =
        written.trim() === "" ? [] : findAll(hay, written, matching);
      let near: { start: number; end: number } | undefined;
      if (wrote.length === 1) {
        const lo = Math.max(0, wrote[0]![0] - edit.old.length);
        const hi = Math.min(hay.length, wrote[0]![1] + edit.old.length);
        const there = nearestTo(hay.slice(lo, hi), edit.old);
        if (there !== undefined) {
          near = { start: lo + there.start, end: lo + there.end };
        }
      }
      near ??= nearestTo(hay, edit.old);
      const nearest =
        near === undefined || matching === "exact"
          ? near
          : wholeTokens(hay, near);
      return {
        ok: false,
        index,
        failure: {
          kind: "missing",
          ...where,
          text,
          ...(regions.length === 0 ? {} : { bounds: spans }),
          ...(changedBy === undefined ? {} : { changedBy }),
          ...(nearest === undefined
            ? {}
            : {
                nearest: {
                  start: from + nearest.start,
                  end: from + nearest.end,
                },
              }),
          loose: squash(hay).includes(squash(edit.old)),
        },
      };
    }
    if (found.length > 1 && edit.all !== true) {
      return {
        ok: false,
        index,
        failure: {
          kind: "many",
          ...where,
          text,
          ...(regions.length === 0 ? {} : { bounds: spans }),
          at: found.map((o) => from + o.at),
        },
      };
    }
    // Every occurrence, left to right, none overlapping the one before.
    const each: Occurrence[] = [];
    for (const o of found) {
      if (each.length === 0 || o.start >= each.at(-1)!.end) {
        each.push(o);
      }
    }
    for (const o of each.reverse()) {
      const w = o.write(edit.new);
      write(from + w.start, from + w.end, w.text, index);
    }
  }
  return { ok: true, text };
}

/**
 * What removing a list's item takes out: the item, and the comma after
 * it with the space up to the next, or, for the last, the comma before
 * it; the only item goes alone.
 */
function removal(text: string, item: Span): Span {
  let end = item.end;
  while (end < text.length && isSpace(text[end]!)) {
    end++;
  }
  if (text[end] === ",") {
    end++;
    while (end < text.length && isSpace(text[end]!)) {
      end++;
    }
    return { start: item.start, end };
  }
  let start = item.start;
  while (start > 0 && isSpace(text[start - 1]!)) {
    start--;
  }
  return text[start - 1] === "," ? { start: start - 1, end: item.end } : item;
}

/**
 * Where `old` occurs in a text, each place by where it starts, as an
 * edit's "old" is matched there.
 */
export function placesOfOld(
  text: string,
  old: string,
  matching: Matching,
): number[] {
  return occurrencesOf(text, old, matching).map((o) => o.at);
}

/**
 * The spans of the items of the list a JSON object's member `key`
 * holds, as `{"script": [...]}`'s steps, or undefined when the text is
 * not such an object.
 */
export function itemsOf(text: string, key: string): Span[] | undefined {
  const member = spanned(text)?.members?.find((m) => m.key === key);
  return member?.value.items?.map((v) => ({ start: v.start, end: v.end }));
}

/** A place `old` occurs, and what an edit there writes. */
interface Occurrence {
  /** Where a refusal places it: where its first key or value starts. */
  readonly at: number;
  /** The stretch of the text it takes, [start, end). */
  readonly start: number;
  readonly end: number;
  /** The stretch an edit's `new` replaces there, and what replaces it. */
  readonly write: (neu: string) => {
    readonly start: number;
    readonly end: number;
    readonly text: string;
  };
}

/** An occurrence that an edit's `new` replaces as it stands. */
function plain(at: number, start: number, end: number): Occurrence {
  return { at, start, end, write: (neu) => ({ start, end, text: neu }) };
}

/**
 * Where `old` occurs in `text`, in order: as written, or, in JSON, with
 * the keys of its objects in any order where that finds more places.
 * Each place counts once either way, since a place `old` occurs as
 * written is a place it occurs in some order.
 */
function occurrencesOf(
  text: string,
  old: string,
  matching: Matching,
): Occurrence[] {
  const found = findAll(text, old, matching).map(([start, end]) =>
    plain(start, start, end),
  );
  if (matching === "exact") {
    return found;
  }
  const any = inAnyOrder(text, old);
  return any === undefined || any.length <= found.length ? found : any;
}

/** Where `old` occurs in `text` as written, each as [start, end). */
function findAll(
  text: string,
  old: string,
  matching: Matching,
): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  if (matching === "exact") {
    for (let k = text.indexOf(old); k >= 0; k = text.indexOf(old, k + 1)) {
      out.push([k, k + old.length]);
    }
    return out;
  }
  const inside = stringContent(text);
  const free = (k: number): boolean =>
    isSpace(text[k]!) && inside[k] === STRUCTURE;
  // A number or literal is whole at each end of a match: "to":0.7 is
  // not in "to":0.75, where it would make 0.85 of an edit to 0.8.
  const atom = (k: number): boolean =>
    k >= 0 && k < text.length && inside[k] === STRUCTURE && ATOM.test(text[k]!);
  for (let s = 0; s < text.length; s++) {
    if (free(s) || (atom(s - 1) && atom(s))) {
      continue;
    }
    const end = matchAt(text, inside, old, s);
    if (end !== undefined && !(atom(end - 1) && atom(end))) {
      out.push([s, end]);
    }
  }
  return out;
}

/**
 * Where a match of `old` that starts at `s` ends, or undefined. Space
 * outside a string, in the text or in `old`, is passed over; inside a
 * string it must match. Whether a space of `old` is inside a string is
 * read from the text it is matched against: it is when the character
 * matched before it opens a string or is part of one.
 */
function matchAt(
  text: string,
  inside: Uint8Array,
  old: string,
  s: number,
): number | undefined {
  let c = s;
  let o = 0;
  while (o < old.length) {
    if (c < text.length && isSpace(text[c]!) && inside[c] === STRUCTURE) {
      c++;
      continue;
    }
    const ch = old[o]!;
    const quoted =
      c > 0 && (inside[c - 1] === CONTENT || inside[c - 1] === OPEN);
    if (isSpace(ch) && !quoted) {
      o++;
      continue;
    }
    // A number outside a string matches by its value, so 5.0 finds the
    // 5 a beat is stored with, and .50 its 0.5.
    const same = c < text.length && !quoted ? sameNumber(text, c, old, o) : 0;
    if (same > 0) {
      c += numberAt(text, c)!.length;
      o += same;
      continue;
    }
    if (c >= text.length || text[c] !== ch) {
      return undefined;
    }
    c++;
    o++;
  }
  return c;
}

/** A number as JSON writes it, or as a person might: 5, 5.0, .5, -2e3. */
const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

/**
 * The whole number written at `at`, or undefined when there is none, or
 * the number there runs on into a word or is only part of one.
 */
function numberAt(s: string, at: number): string | undefined {
  if (at > 0 && ATOM.test(s[at - 1]!)) {
    return undefined;
  }
  const found = NUMBER.exec(s.slice(at, at + 64))?.[0];
  if (found === undefined) {
    return undefined;
  }
  const after = s[at + found.length];
  return after !== undefined && ATOM.test(after) ? undefined : found;
}

/**
 * How many characters of `old`, from `o`, are a number that has the
 * value of the number in `text` at `c`, or 0. Only whole numbers on
 * both sides compare, so 5 never matches the start of 5.25.
 */
function sameNumber(text: string, c: number, old: string, o: number): number {
  const a = numberAt(old, o);
  const b = a === undefined ? undefined : numberAt(text, c);
  return a !== undefined && b !== undefined && Number(a) === Number(b)
    ? a.length
    : 0;
}

/** What a character of JSON text is, as `stringContent` marks it. */
const STRUCTURE = 0;
const CONTENT = 1;
const OPEN = 2;
const CLOSE = 3;

/**
 * Marks each character of JSON text as a string's contents (1), its
 * escapes included, its opening quote (2), its closing quote (3), or
 * anything else (0). Text that is not whole JSON, as an edit may leave
 * it, is marked as far as it goes.
 */
export function stringContent(text: string): Uint8Array {
  const inside = new Uint8Array(text.length);
  let open = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (!open) {
      if (ch === '"') {
        open = true;
        inside[i] = OPEN;
      }
      continue;
    }
    if (ch === '"') {
      open = false;
      inside[i] = CLOSE;
      continue;
    }
    inside[i] = CONTENT;
    if (ch === "\\" && i + 1 < text.length) {
      inside[++i] = CONTENT;
    }
  }
  return inside;
}

/** A character of a JSON number or literal: 0.75, -2e3, true, null. */
const ATOM = /[\w.+-]/;

function isSpace(ch: string): boolean {
  return ch === " " || ch === "\n" || ch === "\t" || ch === "\r";
}

/** A JSON value of a text, and where it stands there. */
interface Spanned {
  readonly start: number;
  readonly end: number;
  readonly value: unknown;
  /** An object's members, in the order the text holds them. */
  readonly members?: readonly Member[];
  /** A list's items. */
  readonly items?: readonly Spanned[];
}

/** An object's member, from its key's opening quote to its value's end. */
interface Member {
  readonly key: string;
  readonly start: number;
  readonly end: number;
  readonly value: Spanned;
}

/** JSON text read with where each value stands; undefined if not JSON. */
function spanned(text: string): Spanned | undefined {
  let i = 0;
  const fail = (): never => {
    throw new SyntaxError("not JSON");
  };
  const space = (): void => {
    while (i < text.length && isSpace(text[i]!)) {
      i++;
    }
  };
  const string = (): string => {
    const from = i++;
    while (i < text.length && text[i] !== '"') {
      i += text[i] === "\\" ? 2 : 1;
    }
    if (i >= text.length) {
      fail();
    }
    i++;
    return JSON.parse(text.slice(from, i)) as string;
  };
  // Each value's items or members, to a comma or the closing bracket.
  const list = (close: string, item: () => void): void => {
    i++;
    space();
    if (text[i] === close) {
      i++;
      return;
    }
    while (true) {
      item();
      space();
      const next = text[i++];
      if (next === close) {
        return;
      }
      if (next !== ",") {
        fail();
      }
    }
  };
  const value = (): Spanned => {
    space();
    const start = i;
    if (text[i] === "{") {
      const members: Member[] = [];
      list("}", () => {
        space();
        if (text[i] !== '"') {
          fail();
        }
        const from = i;
        const key = string();
        space();
        if (text[i++] !== ":") {
          fail();
        }
        const v = value();
        members.push({ key, start: from, end: v.end, value: v });
      });
      const held = Object.fromEntries(
        members.map((m) => [m.key, m.value.value]),
      );
      return { start, end: i, value: held, members };
    }
    if (text[i] === "[") {
      const items: Spanned[] = [];
      list("]", () => items.push(value()));
      return { start, end: i, value: items.map((v) => v.value), items };
    }
    if (text[i] === '"') {
      const held = string();
      return { start, end: i, value: held };
    }
    const atom =
      /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(
        text.slice(i, i + 64),
      )?.[0] ?? fail();
    i += atom.length;
    return { start, end: i, value: JSON.parse(atom) as unknown };
  };
  try {
    const root = value();
    space();
    return i === text.length ? root : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What an `old` says as JSON: members of an object, `"a": 1, "b": 2`,
 * or values, one or a run of a list's items, `{…}, {…}`, with whether a
 * comma comes before or after them.
 */
type Said =
  | { readonly kind: "members"; readonly members: Record<string, unknown> }
  | {
      readonly kind: "values";
      readonly values: readonly unknown[];
      readonly lead: boolean;
      readonly trail: boolean;
    };

/**
 * What `old` says as JSON, or undefined: for anything else, and for
 * what has no object of two keys in it, whose order cannot differ.
 */
function saidBy(old: string): Said | undefined {
  const t = old.trim();
  const lead = t.startsWith(",");
  const trail = t.length > 1 && t.endsWith(",");
  const core = t.slice(lead ? 1 : 0, trail ? -1 : undefined).trim();
  if (core === "") {
    return undefined;
  }
  const read = (s: string): unknown => {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      return undefined;
    }
  };
  const members = read(`{${core}}`);
  if (members !== undefined) {
    return keyed(members)
      ? { kind: "members", members: members as Record<string, unknown> }
      : undefined;
  }
  const values = read(`[${core}]`);
  return Array.isArray(values) && keyed(values)
    ? { kind: "values", values, lead, trail }
    : undefined;
}

/** Whether a JSON value has an object of two keys or more in it. */
function keyed(v: unknown): boolean {
  if (Array.isArray(v)) {
    return v.some(keyed);
  }
  return (
    typeof v === "object" &&
    v !== null &&
    (Object.keys(v).length > 1 || Object.values(v).some(keyed))
  );
}

/**
 * Where JSON text says what `old` says, with the keys of its objects in
 * any order: `"text":"Curve","side":"left"` in `{"side":"left","text":
 * "Curve"}`. Members are found in each object that has every one of
 * them, equal by value whatever the order of their own keys. Values
 * are found where the text holds a value equal to `old`'s, or a run of
 * a list's items equal to its run, with the commas `old` has before or
 * after them. Undefined when `old` or the text is not JSON of that kind.
 */
function inAnyOrder(text: string, old: string): Occurrence[] | undefined {
  const said = saidBy(old);
  const root = said === undefined ? undefined : spanned(text);
  if (said === undefined || root === undefined) {
    return undefined;
  }
  const out: Occurrence[] = [];
  // A stretch of values widened to the commas `old` has before and
  // after them, when the text has them there.
  const values = (start: number, end: number): void => {
    if (said.kind !== "values") {
      return;
    }
    let s = start;
    let e = end;
    if (said.lead) {
      do {
        s--;
      } while (s >= 0 && isSpace(text[s]!));
      if (text[s] !== ",") {
        return;
      }
    }
    if (said.trail) {
      while (e < text.length && isSpace(text[e]!)) {
        e++;
      }
      if (text[e] !== ",") {
        return;
      }
      e++;
    }
    out.push(plain(start, s, e));
  };
  const visit = (node: Spanned): void => {
    if (said.kind === "members") {
      const found =
        node.members === undefined
          ? undefined
          : membersIn(text, node.members, said.members);
      if (found !== undefined) {
        out.push(found);
      }
    } else if (said.values.length === 1) {
      if (sameJson(node.value, said.values[0])) {
        values(node.start, node.end);
      }
    } else {
      const items = node.items ?? [];
      const run = said.values.length;
      for (let k = 0; k + run <= items.length; k++) {
        if (said.values.every((v, j) => sameJson(items[k + j]!.value, v))) {
          values(items[k]!.start, items[k + run - 1]!.end);
        }
      }
    }
    node.members?.forEach((m) => visit(m.value));
    node.items?.forEach(visit);
  };
  visit(root);
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Where an object's members include each of `wanted`, equal by value:
 * the stretch from the first of them to the last, as the text holds
 * them. An edit there writes its `new`, without a comma at either end,
 * where the first of them stood, then the object's other members of
 * that stretch, joined as the object joins its members. When nothing
 * is left to write, a comma beside the stretch goes with it.
 */
function membersIn(
  text: string,
  members: readonly Member[],
  wanted: Record<string, unknown>,
): Occurrence | undefined {
  const hit = members.filter(
    (m) =>
      Object.hasOwn(wanted, m.key) && sameJson(m.value.value, wanted[m.key]),
  );
  if (hit.length !== Object.keys(wanted).length) {
    return undefined;
  }
  const first = members.indexOf(hit[0]!);
  const last = members.indexOf(hit.at(-1)!);
  const start = members[first]!.start;
  const end = members[last]!.end;
  const joint =
    members.length > 1 ? text.slice(members[0]!.end, members[1]!.start) : ",";
  return {
    at: start,
    start,
    end,
    write: (neu) => {
      const own = neu.trim().replace(/^,|,$/g, "").trim();
      const kept = members
        .slice(first, last + 1)
        .filter((m) => !hit.includes(m))
        .map((m) => text.slice(m.start, m.end));
      const pieces = own === "" ? kept : [own, ...kept];
      if (pieces.length > 0) {
        return { start, end, text: pieces.join(joint) };
      }
      if (first > 0) {
        return { start: members[first - 1]!.end, end, text: "" };
      }
      if (last < members.length - 1) {
        return { start, end: members[last + 1]!.start, text: "" };
      }
      return { start, end, text: "" };
    },
  };
}

/** Whether two JSON values are equal, whatever the order of their keys. */
function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => sameJson(x, b[i]))
    );
  }
  if (typeof a !== "object" || a === null) {
    return a === b;
  }
  if (typeof b !== "object" || b === null) {
    return false;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const kx = Object.keys(x);
  return (
    kx.length === Object.keys(y).length &&
    kx.every((k) => Object.hasOwn(y, k) && sameJson(x[k], y[k]))
  );
}

/** Text with every run of whitespace taken out, to spot a near miss. */
function squash(text: string): string {
  return text.replace(/\s+/g, "");
}

/** The longest `old` the nearest search reads, to bound its work. */
const NEAREST_READS = 400;

/**
 * The stretch of `text` nearest `old`: the fewest characters changed,
 * added or taken away to make one into the other, whitespace free
 * (Sellers' approximate substring match). None when even the nearest
 * differs in more than half of what `old` says. A long `old` is found
 * by its beginning, and the stretch runs on as far as `old` does.
 */
export function nearestTo(
  text: string,
  old: string,
): { start: number; end: number } | undefined {
  const a = old.slice(0, NEAREST_READS);
  const weight = (ch: string): number => (isSpace(ch) ? 0 : 1);
  const n = text.length;
  let prev = new Float64Array(n + 1);
  let prevStart = Int32Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Float64Array(n + 1);
  let curStart = new Int32Array(n + 1);
  for (let i = 1; i <= a.length; i++) {
    const ch = a[i - 1]!;
    cur[0] = prev[0]! + weight(ch);
    curStart[0] = 0;
    for (let j = 1; j <= n; j++) {
      const t = text[j - 1]!;
      let best = prev[j - 1]! + (t === ch ? 0 : 1);
      let from = prevStart[j - 1]!;
      const skipOld = prev[j]! + weight(ch);
      if (skipOld < best) {
        best = skipOld;
        from = prevStart[j]!;
      }
      const skipText = cur[j - 1]! + weight(t);
      if (skipText < best) {
        best = skipText;
        from = curStart[j - 1]!;
      }
      cur[j] = best;
      curStart[j] = from;
    }
    [prev, cur] = [cur, prev];
    [prevStart, curStart] = [curStart, prevStart];
  }
  // Of stretches as near, the one as long as what it stands for.
  const off = (j: number): number => Math.abs(j - prevStart[j]! - a.length);
  let end = 0;
  for (let j = 1; j <= n; j++) {
    if (prev[j]! < prev[end]! || (prev[j] === prev[end] && off(j) < off(end))) {
      end = j;
    }
  }
  const said = squash(a).length;
  if (said === 0 || prev[end]! > said / 2) {
    return undefined;
  }
  let start = prevStart[end]!;
  if (old.length > a.length) {
    end = Math.min(n, end + old.length - a.length);
  }
  while (start < end && isSpace(text[start]!)) {
    start++;
  }
  while (end > start && isSpace(text[end - 1]!)) {
    end--;
  }
  return start < end ? { start, end } : undefined;
}

/**
 * A stretch of JSON text widened to whole strings and numbers at its
 * ends, so a quoted nearest text never begins inside a key, `ver":`,
 * or ends inside a value, `"s`.
 */
function wholeTokens(
  text: string,
  span: { start: number; end: number },
): { start: number; end: number } {
  let { start, end } = span;
  const inside = stringContent(text);
  // Each string as [opening quote, closing quote].
  const strings: [number, number][] = [];
  for (let i = 0; i < text.length; i++) {
    if (inside[i] === OPEN) {
      strings.push([i, -1]);
    } else if (inside[i] === CLOSE) {
      strings.at(-1)![1] = i;
    }
  }
  const atom = (k: number): boolean =>
    k >= 0 && k < text.length && inside[k] === STRUCTURE && ATOM.test(text[k]!);
  const first = strings.find(([o, c]) => o < start && start <= c);
  if (first !== undefined) {
    start = first[0];
  } else {
    while (atom(start - 1) && atom(start)) {
      start--;
    }
  }
  const last = strings.find(([o, c]) => o <= end - 1 && end - 1 < c);
  if (last !== undefined) {
    end = last[1] + 1;
  } else {
    while (atom(end) && atom(end - 1)) {
      end++;
    }
  }
  return { start, end };
}

/** The most of a nearest text an error quotes. */
const QUOTED = 600;

/**
 * A stretch of text as an error quotes it: as a JSON string, so it can
 * go into an edit's "old" as it stands.
 */
export function quoted(text: string): string {
  return JSON.stringify(
    text.length > QUOTED ? `${text.slice(0, QUOTED)}…` : text,
  );
}

/**
 * The path to what a character of JSON text is part of, as keys and
 * indices: `["script", 3, "add", "props", "width"]` for a character of
 * that prop's key or value. Text that is not whole JSON is read as far
 * as it goes.
 */
export function pathAt(text: string, at: number): (string | number)[] {
  interface Frame {
    readonly object: boolean;
    key?: string;
    index: number;
    expectKey: boolean;
  }
  const stack: Frame[] = [];
  const readString = (from: number): { end: number; value: string } => {
    let j = from + 1;
    while (j < text.length && text[j] !== '"') {
      j += text[j] === "\\" ? 2 : 1;
    }
    let value: string;
    try {
      value = JSON.parse(text.slice(from, j + 1)) as string;
    } catch {
      value = text.slice(from + 1, j);
    }
    return { end: j + 1, value };
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    const top = stack.at(-1);
    if (ch === '"') {
      const keyed = top?.object === true && top.expectKey;
      // A key at or past `at` names what `at` is part of only when the
      // stretch begins on it.
      if (i >= at && !keyed) {
        break;
      }
      const s = readString(i);
      if (keyed) {
        top.key = s.value;
        top.expectKey = false;
      }
      if (s.end > at) {
        break;
      }
      i = s.end;
      continue;
    }
    if (i >= at && !isSpace(ch)) {
      break;
    }
    if (ch === "{" || ch === "[") {
      stack.push({ object: ch === "{", index: 0, expectKey: ch === "{" });
    } else if (ch === "}" || ch === "]") {
      stack.pop();
    } else if (ch === "," && top !== undefined) {
      if (top.object) {
        top.expectKey = true;
        delete top.key;
      } else {
        top.index++;
      }
    }
    i++;
  }
  const path: (string | number)[] = [];
  for (const f of stack) {
    if (f.object) {
      if (f.key === undefined) {
        break;
      }
      path.push(f.key);
    } else {
      path.push(f.index);
    }
  }
  return path;
}

/** What an edit's error says of the text it edits. */
export interface EditWords {
  /** The text, as "is not in …" names it: "Gear's source". */
  readonly what: string;
  /** What to include more of to name one place: "code". */
  readonly more: string;
  /** Where to read the text as it stands, said last. */
  readonly read: string;
  /** Names where in the text a character is, when that helps. */
  readonly locate?: (text: string, at: number) => string | undefined;
  /**
   * What to do of an "old" that occurs at each of `at`, said in place of
   * including more of the text around it, when there is better to say.
   */
  readonly pick?: (text: string, at: readonly number[]) => string | undefined;
  /** What a region is called, by its index: "step 6". */
  readonly region?: (index: number) => string;
  /** The key that names a region in an edit: "step". */
  readonly key?: string;
}

/** The most occurrences an error places one by one. */
const PLACED = 6;

/**
 * An edit's failure, written for the model that sent it: the edit, what
 * went wrong, and how to write it again, with the nearest text there is
 * quoted as it can go into "old", and the earlier edit that changed the
 * text, if one did.
 */
export function editError(
  where: string,
  failed: Extract<Applied, { ok: false }>,
  words: EditWords,
): string {
  const { index, failure } = failed;
  if (failure.kind === "empty") {
    return `${where}: "old" is empty; give the text to replace, enough of it to occur once`;
  }
  const named = (r: number): string => words.region?.(r) ?? `region ${r}`;
  if (failure.kind === "gone") {
    const it = named(failure.region);
    const key = words.key ?? "region";
    return failure.how === "removed"
      ? `${where}: edit ${failure.by} removes ${it}, so nothing of it is left to change; leave this edit out, or put it before edit ${failure.by}`
      : `${where}: edit ${failure.by} writes across an edge of ${it}, so ${it} has no bounds left to match in; keep edit ${failure.by} within one ${key}, or give this edit without "${key}"`;
  }
  const what =
    failure.region === undefined
      ? words.what
      : `${named(failure.region)} of ${words.what}`;
  const after =
    index === 0
      ? ""
      : index === 1
        ? " as edit 0 leaves it"
        : ` as edits 0 to ${index - 1} leave it`;
  if (failure.kind === "many") {
    const places = words.locate === undefined ? [] : placesOf(failure, words);
    const pick =
      failure.region === undefined
        ? words.pick?.(failure.text, failure.at)
        : undefined;
    return `${where}: "old" occurs ${failure.at.length} times in ${what}${after}${places.length === 0 ? "" : `: in ${places.join("; ")}`}; ${pick ?? `include more of the ${words.more} around it, so it names one place`}, or give "all": true to change every one`;
  }
  const changed =
    failure.changedBy === undefined
      ? ""
      : `; edit ${failure.changedBy} changed it`;
  const near = failure.nearest;
  let hint = "";
  if (near !== undefined) {
    const text = quoted(failure.text.slice(near.start, near.end));
    const place = words.locate?.(failure.text, near.start);
    hint =
      failure.loose && words.locate === undefined
        ? `; it is there with different spacing or line breaks, so copy it exactly: ${text}`
        : `. The nearest text there${failure.changedBy === undefined ? "" : " now"}${place === undefined ? "" : `, in ${place},`} is ${text}`;
  } else if (failure.loose && words.locate === undefined) {
    hint =
      "; it is there with different spacing or line breaks, so copy it exactly";
  }
  return `${where}: "old" is not in ${what}${after}${changed}${hint}. ${words.read}`;
}

/** Where the occurrences are, each place named once, the first few. */
function placesOf(
  failure: Extract<EditFailure, { kind: "many" }>,
  words: EditWords,
): string[] {
  const places: string[] = [];
  for (const at of failure.at) {
    const place = words.locate!(failure.text, at);
    if (place !== undefined && !places.includes(place)) {
      places.push(place);
    }
  }
  return places.length > PLACED
    ? [...places.slice(0, PLACED), `${places.length - PLACED} more`]
    : places;
}
