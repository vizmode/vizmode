/**
 * Change sets: the one way scene_beat changes a story's beats (PLAN.md,
 * "Editing a story through change sets"). A call carries one operation,
 * or several in `"beats": [...]`, and the whole set is checked against
 * the story as it stood before the call and committed whole or not at
 * all (session.ts).
 *
 * - append: `{…a beat}`;
 * - insert: `{"before": "chip", …a beat}`;
 * - replace: `{"replace": "fetch", …a beat}` or `{"replace": "fetch", "edits": […]}`;
 * - remove: `{"remove": "adc"}`;
 * - move: `{"move": "stack", "before": "fetch"}`, or to the end without "before";
 * - undo: `{"undo": true}`, alone;
 * - story fields alone: `{"story": {…}}`.
 *
 * Every id in a call names a beat as the story stood before it, as step
 * numbers in "edits" do. This module reads the operations and works out
 * the order the story takes; it checks no beat.
 */

/** A beat as a call sends it, before its shape is checked. */
export type BeatInput = Readonly<Record<string, unknown>>;

/** One operation of a change set. */
export type Op =
  | { readonly kind: "append"; readonly beat: BeatInput; readonly id?: string }
  | {
      readonly kind: "insert";
      readonly before: string;
      readonly beat: BeatInput;
      readonly id?: string;
    }
  | {
      readonly kind: "replace";
      readonly target: string;
      /** The beat whole, or "edits" to it, "library" and "story" beside. */
      readonly body: BeatInput;
    }
  | { readonly kind: "remove"; readonly target: string }
  | {
      readonly kind: "move";
      readonly target: string;
      /** The beat it goes in front of; absent, it goes to the end. */
      readonly before?: string;
    }
  | { readonly kind: "story"; readonly story: unknown }
  | { readonly kind: "undo" };

/** The operations a call carries, and whether it listed them. */
export interface Ops {
  readonly ops: readonly Op[];
  /** Sent as `"beats": [...]`, so errors name each by its index. */
  readonly listed: boolean;
}

/**
 * A beat's slug: lowercase letters, digits and hyphens, starting with a
 * letter, as a node's id is a name the model gives.
 */
export const SLUG = /^[a-z][a-z0-9-]*$/;

/** The longest slug. */
export const SLUG_MAX = 32;

/** A draft's handle, which a beat's slug may not look like. */
const DRAFT_HANDLE = /^d[0-9a-f]{6}$/;

/** What a slug is, for an error to teach. */
const SLUG_SHAPE = `a short slug: lowercase letters, digits and hyphens, starting with a letter, at most ${SLUG_MAX} characters, as "fetch" or "memory-map"`;

/** The keys an operation may carry beside its verb, by verb. */
const BEAT_KEYS = ["script", "library", "params", "scene", "story"];

/**
 * The operations a call carries: its own keys as one operation, or its
 * `"beats"` list. `draft` and `commit` are the call's, not an
 * operation's, and are taken off before this.
 */
export function readOps(
  input: Readonly<Record<string, unknown>>,
): Ops | { errors: string[] } {
  if ("beats" in input) {
    const others = Object.keys(input).filter((k) => k !== "beats");
    if (others.length > 0) {
      return {
        errors: [
          `${others[0]}: a call with "beats" carries its operations in the list, so "${others[0]}" goes on the operation it belongs to, as {"beats": [{"replace": "fetch", "edits": [...]}, ...]}`,
        ],
      };
    }
    const list = input.beats;
    if (!Array.isArray(list) || list.length === 0) {
      return {
        errors: [
          `beats: a list of operations, applied together, as {"beats": [{"before": "chip", "script": [...]}, {"replace": "chip", "edits": [...]}]}; one operation goes without the list`,
        ],
      };
    }
    const ops: Op[] = [];
    const errors: string[] = [];
    list.forEach((item: unknown, i) => {
      const op = readOp(item, `beats[${i}]: `);
      if ("errors" in op) {
        errors.push(...op.errors);
      } else if (op.op.kind === "undo") {
        errors.push(
          `beats[${i}]: {"undo": true} goes alone, never in a list: it takes back the latest change set whole`,
        );
      } else {
        ops.push(op.op);
      }
    });
    return errors.length > 0 ? { errors } : { ops, listed: true };
  }
  const op = readOp(input, "");
  return "errors" in op ? op : { ops: [op.op], listed: false };
}

/** One operation, from its keys. */
function readOp(item: unknown, at: string): { op: Op } | { errors: string[] } {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return {
      errors: [
        `${at}an operation is an object: a beat, {"before": "chip", …a beat}, {"replace": "fetch", "edits": [...]}, {"remove": "adc"}, {"move": "stack", "before": "fetch"} or {"story": {...}}`,
      ],
    };
  }
  const o = item as Record<string, unknown>;
  const keys = Object.keys(o);
  const id = (v: unknown, key: string): string | { error: string } =>
    typeof v === "string" && v !== ""
      ? v
      : {
          error: `${at}${key}: the id of a beat, as the outline names it, such as "fetch" or "b3"`,
        };
  const extra = (allowed: readonly string[]): string[] =>
    keys
      .filter((k) => !allowed.includes(k))
      .map(
        (k) => `${at}${k}: ${verbOf(o)} takes ${listKeys(allowed)}, not "${k}"`,
      );
  if ("undo" in o) {
    if (o.undo !== true || keys.length > 1) {
      return {
        errors: [
          `${at}undo: {"undo": true}, alone, takes back the latest change set committed`,
        ],
      };
    }
    return { op: { kind: "undo" } };
  }
  if ("remove" in o) {
    const target = id(o.remove, "remove");
    const errors = [
      ...(typeof target === "string" ? [] : [target.error]),
      ...extra(["remove"]),
    ];
    return errors.length > 0
      ? { errors }
      : { op: { kind: "remove", target: target as string } };
  }
  if ("move" in o) {
    const target = id(o.move, "move");
    const before = "before" in o ? id(o.before, "before") : undefined;
    const errors = [
      ...(typeof target === "string" ? [] : [target.error]),
      ...(before === undefined || typeof before === "string"
        ? []
        : [before.error]),
      ...extra(["move", "before"]),
    ];
    return errors.length > 0
      ? { errors }
      : {
          op: {
            kind: "move",
            target: target as string,
            ...(before === undefined ? {} : { before: before as string }),
          },
        };
  }
  if ("replace" in o) {
    const target = id(o.replace, "replace");
    const errors = [
      ...(typeof target === "string" ? [] : [target.error]),
      ...("before" in o
        ? [
            `${at}before: a replacement takes the place of the beat it replaces; to put it elsewhere as well, add {"move": "${typeof o.replace === "string" ? o.replace : "fetch"}", "before": "…"} to the list`,
          ]
        : []),
      ...("id" in o
        ? [
            `${at}id: a replacement keeps the id of the beat it replaces, which names it for good; leave "id" out`,
          ]
        : []),
    ];
    if (errors.length > 0) {
      return { errors };
    }
    const { replace: _, ...body } = o;
    return { op: { kind: "replace", target: target as string, body } };
  }
  const named =
    "id" in o
      ? typeof o.id === "string"
        ? o.id
        : { error: `${at}id: ${SLUG_SHAPE}` }
      : undefined;
  if (typeof named === "object") {
    return { errors: [named.error] };
  }
  if ("before" in o) {
    const before = id(o.before, "before");
    if (typeof before !== "string") {
      return { errors: [before.error] };
    }
    const { before: _, id: __, ...beat } = o;
    return {
      op: {
        kind: "insert",
        before,
        beat,
        ...(named === undefined ? {} : { id: named }),
      },
    };
  }
  if (keys.length > 0 && keys.every((k) => k === "story")) {
    return { op: { kind: "story", story: o.story } };
  }
  const { id: _, ...beat } = o;
  return {
    op: { kind: "append", beat, ...(named === undefined ? {} : { id: named }) },
  };
}

/** The verb an operation is written with, for its errors. */
function verbOf(o: Record<string, unknown>): string {
  return "remove" in o ? '"remove"' : "move" in o ? '"move"' : "an operation";
}

/** Keys as an error lists them. */
function listKeys(keys: readonly string[]): string {
  const quoted = keys.map((k) => `"${k}"`);
  return quoted.length === 1
    ? `${quoted[0]} alone`
    : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`;
}

/**
 * How an error names an operation: by its index in the list and its
 * verb, or by its verb alone when it came alone. `beats` are the ids as
 * the story stood before the call.
 */
export function opLabel(
  op: Op,
  index: number,
  listed: boolean,
  beats: readonly string[],
): string {
  const what =
    op.kind === "append"
      ? `a new beat${op.id === undefined ? "" : ` "${op.id}"`}${beats.length === 0 ? "" : ` after ${beats.at(-1)}`}`
      : op.kind === "insert"
        ? `a new beat${op.id === undefined ? "" : ` "${op.id}"`} inserted before ${op.before}`
        : op.kind === "replace"
          ? `"replace": "${op.target}"`
          : op.kind === "remove"
            ? `"remove": "${op.target}"`
            : op.kind === "move"
              ? op.before === undefined
                ? `"move": "${op.target}"`
                : `"move": "${op.target}", "before": "${op.before}"`
              : op.kind === "story"
                ? `"story"`
                : `"undo"`;
  return listed ? `beats[${index}] (${what})` : what;
}

/**
 * Why a slug cannot name a new beat, with one to use instead, or
 * undefined when it can. `taken` are the story's beats' ids as the
 * story will stand, but for this one.
 */
export function slugProblem(
  slug: string,
  taken: ReadonlySet<string>,
  line: string | undefined,
): string | undefined {
  const good = SLUG.test(slug) && slug.length <= SLUG_MAX;
  if (!good || DRAFT_HANDLE.test(slug)) {
    const suggestion = suggestSlug(slug, line, taken);
    return `id: "${slug}" cannot name a beat: ${DRAFT_HANDLE.test(slug) ? "it reads as a draft's handle; " : ""}give ${SLUG_SHAPE}${suggestion === undefined ? "" : `, such as "${suggestion}"`}`;
  }
  if (taken.has(slug)) {
    const suggestion = freeSlug(slug, taken);
    return `id: the story already has a beat "${slug}", and a beat's id names one beat; give this one another, such as "${suggestion}", or send {"replace": "${slug}", …} to change that one`;
  }
  return undefined;
}

/** A slug made from what was sent, or from the beat's first line. */
function suggestSlug(
  sent: string,
  line: string | undefined,
  taken: ReadonlySet<string>,
): string | undefined {
  const from = (text: string, words: number): string =>
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(" ")
      .filter((w) => w !== "")
      .slice(0, words)
      .join("-")
      .replace(/^[^a-z]+/, "")
      .slice(0, SLUG_MAX)
      .replace(/-+$/, "");
  const made = from(sent, 6) || (line === undefined ? "" : from(line, 3));
  if (made === "" || DRAFT_HANDLE.test(made)) {
    return undefined;
  }
  return taken.has(made) ? freeSlug(made, taken) : made;
}

/** `slug-2`, `slug-3`, …: the first the story does not have. */
function freeSlug(slug: string, taken: ReadonlySet<string>): string {
  for (let n = 2; ; n++) {
    const tail = `-${n}`;
    const name = `${slug.slice(0, SLUG_MAX - tail.length)}${tail}`;
    if (!taken.has(name)) {
      return name;
    }
  }
}

/**
 * The id a new beat sent with none takes: the next `bN`, one past the
 * highest a beat of the story has now, so a story of b1 to b7 goes on
 * with b8, as stories always have. `taken` holds the ids the change set
 * gives already.
 */
export function nextBeatId(taken: ReadonlySet<string>): string {
  let n = 0;
  for (const id of taken) {
    const m = /^b(\d+)$/.exec(id);
    if (m !== null) {
      n = Math.max(n, Number(m[1]));
    }
  }
  return `b${n + 1}`;
}

/** A place in the story a change set leaves. */
export type Slot =
  | {
      readonly kind: "kept";
      /** Its id, as before the call. */
      readonly id: string;
      /** Moved by `op`, when it was. */
      readonly op?: number;
    }
  | {
      readonly kind: "new";
      readonly op: number;
      readonly id: string;
      readonly beat: BeatInput;
    }
  | {
      readonly kind: "replaced";
      readonly op: number;
      readonly id: string;
      readonly body: BeatInput;
    };

/**
 * The order a change set leaves the story in, or errors that name each
 * operation that cannot be placed. Positions are slots in the story as
 * it stood before the call: "before": "fetch" is the slot just before
 * fetch's place there, whatever else the call does to fetch, so a beat
 * inserted before one the call removes or moves takes its place, and
 * several sent before one id go there in the list's order. Appends go
 * after every beat, in the list's order. Each beat may be the subject
 * of one operation only.
 */
export function placeOps(
  ops: Ops,
  beats: readonly string[],
  ids: (op: number) => string,
): { slots: Slot[] } | { errors: string[] } {
  const errors: string[] = [];
  const label = (k: number): string =>
    opLabel(ops.ops[k]!, k, ops.listed, beats);
  const known = new Set(beats);
  const unknown = (id: string): string =>
    beats.length === 0
      ? `there is no beat "${id}": the story has none yet`
      : `there is no beat "${id}"; the beats are ${beats.join(", ")}`;
  const subject = new Map<string, number>();
  const before = new Map<string, number[]>();
  const appended: number[] = [];
  ops.ops.forEach((op, k) => {
    const claim = (id: string): void => {
      if (!known.has(id)) {
        errors.push(`${label(k)}: ${unknown(id)}`);
        return;
      }
      const had = subject.get(id);
      if (had !== undefined) {
        errors.push(
          `${label(had)} and ${label(k)} both change ${id}: give one operation per beat, as one "replace" with every change to it`,
        );
        return;
      }
      subject.set(id, k);
    };
    const slot = (id: string): void => {
      if (!known.has(id)) {
        errors.push(`${label(k)}: ${unknown(id)}`);
        return;
      }
      before.set(id, [...(before.get(id) ?? []), k]);
    };
    switch (op.kind) {
      case "append":
        appended.push(k);
        break;
      case "insert":
        slot(op.before);
        break;
      case "replace":
      case "remove":
        claim(op.target);
        break;
      case "move": {
        claim(op.target);
        if (op.before === undefined) {
          // To the end, as a beat with no place appends.
          if (beats.at(-1) === op.target) {
            errors.push(
              `${label(k)}: ${op.target} is the last beat already, so nothing would move; "before" names the beat it should go in front of`,
            );
            break;
          }
          appended.push(k);
          break;
        }
        if (op.before === op.target) {
          errors.push(
            `${label(k)}: a beat cannot go before itself; name the beat it should go in front of`,
          );
          break;
        }
        const i = beats.indexOf(op.target);
        if (i >= 0 && beats[i + 1] === op.before) {
          errors.push(
            `${label(k)}: ${op.target} is just before ${op.before} already, so nothing would move`,
          );
          break;
        }
        slot(op.before);
        break;
      }
      case "story":
      case "undo":
        break;
    }
  });
  if (errors.length > 0) {
    return { errors };
  }
  const placed = (k: number): Slot => {
    const op = ops.ops[k]!;
    if (op.kind === "move") {
      return { kind: "kept", id: op.target, op: k };
    }
    if (op.kind === "insert" || op.kind === "append") {
      return { kind: "new", op: k, id: ids(k), beat: op.beat };
    }
    throw new Error(`operation ${op.kind} has no slot of its own`);
  };
  const slots: Slot[] = [];
  for (const id of beats) {
    for (const k of before.get(id) ?? []) {
      slots.push(placed(k));
    }
    const k = subject.get(id);
    const op = k === undefined ? undefined : ops.ops[k];
    if (op === undefined) {
      slots.push({ kind: "kept", id });
    } else if (op.kind === "replace") {
      slots.push({ kind: "replaced", op: k!, id, body: op.body });
    }
  }
  for (const k of appended) {
    slots.push(placed(k));
  }
  return { slots };
}

/** Whether a set's operations change the order of the story's beats. */
export function structural(ops: readonly Op[]): boolean {
  return ops.some(
    (op) => op.kind === "insert" || op.kind === "remove" || op.kind === "move",
  );
}

export { BEAT_KEYS };

/**
 * What a change set did, in words, as its answer and the story's history
 * say it: `inserted a beat before chip; replaced chip`.
 */
export function describeSet(ops: Ops): string {
  return ops.ops
    .map((op) => {
      switch (op.kind) {
        case "append":
          return `added ${op.id ?? "a beat"} at the end`;
        case "insert":
          return `inserted ${op.id ?? "a beat"} before ${op.before}`;
        case "replace":
          return `replaced ${op.target}`;
        case "remove":
          return `removed ${op.target}`;
        case "move":
          return op.before === undefined
            ? `moved ${op.target} to the end`
            : `moved ${op.target} before ${op.before}`;
        case "story":
          return "set the story's fields";
        case "undo":
          return "undid the latest change";
      }
    })
    .join("; ");
}
