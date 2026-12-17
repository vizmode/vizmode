/**
 * Sequence: who sends what to whom, in order. Participants stand side
 * by side, each a head over a dashed lifeline running down; messages
 * are arrows between the lifelines, one row each, read top to bottom.
 *
 * A call has a solid line and a filled head and starts a bar on its
 * receiver, who is busy until the reply that answers it comes back,
 * dashed. An asynchronous message has an open head and waits for no
 * answer, a message to oneself loops back to its own lifeline, and a
 * lost one stops short of its receiver at an x. Notes sit over one
 * lifeline or across several, and a group draws a labeled frame round
 * a run of rows: a loop, alternatives, an optional part.
 *
 * Everything is laid out from the words. Lifelines stand as far apart
 * as their heads and the labels between them need; rows are evenly
 * spaced, a row whose label wraps growing to hold it; and a diagram
 * wider than the frame wraps its longest labels first.
 *
 * Identity: the lifelines are drawn in a group keyed "lifelines", each
 * keyed by its name; each message or note is a group keyed by its key
 * (its own, or m1, m2, … and n1, n2, … by place), holding its shaft,
 * head and label, and the bar the message starts, so a focus on a call
 * lights the work it sets going. A group's frame is drawn with the row
 * it begins at, keyed by the group's key. Those keys are the arrivals,
 * the lifelines first, so a step that adds the diagram takes a word for
 * the lifelines and one per row, and a set that adds rows takes a word
 * per new row; rows already there keep their keys and only move.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError, knockout } from "./flatten.ts";
import type { Box } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  boxHeight,
  boxWidth,
  union,
} from "./geometry.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

/**
 * A name for a piece of the diagram, so "node.name" reaches it: a
 * word, with no dots or dashes for an expression to read otherwise.
 */
const nameSchema = z
  .string()
  .regex(
    /^[A-Za-z_][A-Za-z0-9_]*$/,
    'a key is letters, digits and "_", starting with a letter, such as "login" or "step_2"',
  );

const lifelineSchema = z.union([
  z.string().min(1),
  z.object({
    label: z.string().min(1),
    /** Its key, which messages name it by; by default its label. */
    name: z.string().optional(),
    /** An icon over its head, by name, as the Icon component takes. */
    icon: z.string().optional(),
    color: z.string().optional(),
  }),
]);

const KINDS = ["call", "async", "reply", "lost", "rejected"] as const;

type Kind = (typeof KINDS)[number];

/**
 * A row as written: a message, with "from" and "to", or a note, with
 * "note" and "over". One shape for both, checked by hand, so a mistake
 * is told in a row's own terms rather than as a union's failure.
 */
const rowSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  label: z.string().optional(),
  kind: z.enum(KINDS).optional(),
  /** Whether a call starts a bar on its receiver; true for a call. */
  activate: z.boolean().optional(),
  /**
   * How many rows later it arrives, for a message that takes time on
   * the way: its arrow slants down to that row.
   */
  lag: z.number().int().positive().optional(),
  note: z.string().optional(),
  over: z.union([z.string(), z.array(z.string()).min(1)]).optional(),
  key: nameSchema.optional(),
  color: z.string().optional(),
});

const elseSchema = z.object({
  /** The row the branch begins at, by key. */
  at: z.string(),
  label: z.string().optional(),
});

const groupSchema = z.object({
  /** What kind of group, written in its tab: "loop", "alt", "opt", "par". */
  kind: z.string().min(1).default("loop"),
  /** Its condition, written beside the tab: "every minute". */
  label: z.string().optional(),
  /** The first and last rows it holds, by key. */
  from: z.string(),
  to: z.string().optional(),
  /** Where another branch begins, for alternatives, each with its condition. */
  else: z.array(elseSchema).default([]),
  key: nameSchema.optional(),
  color: z.string().optional(),
});

const sequenceProps = z.object({
  lifelines: z.array(lifelineSchema).min(1),
  messages: z.array(rowSchema).default([]),
  groups: z.array(groupSchema).default([]),
  /** Numbers the messages, 1, 2, …, before their labels. */
  numbers: z.boolean().default(false),
  /**
   * Room held for this many rows, so a diagram that grows row by row
   * keeps its size, and a fit placed once holds as rows arrive.
   */
  rows: z.number().int().positive().optional(),
  /** The size of the labels' text. */
  size: z.number().positive().default(0.28),
  /** The diagram's width; by default, as wide as its words need, up to the frame's. */
  width: z.number().positive().optional(),
  /** One color for every lifeline; by default each takes its own. */
  color: z.string().optional(),
  /** The color of the messages' lines and heads. */
  line: z.string().default("gray-light"),
});

type SequenceProps = z.infer<typeof sequenceProps>;
type Row = z.infer<typeof rowSchema>;
type Group = z.infer<typeof groupSchema>;

/** The lifelines' colors, in turn, when the diagram names none. */
const HUES = ["blue", "teal", "purple", "orange", "green", "pink", "gold"];

/** The frame inside its edges and above the captions. */
const ROOM_WIDTH = FRAME_WIDTH - 2 * EDGE_ROOM;
const ROOM_HEIGHT = FRAME_HEIGHT - CAPTION_ROOM - 2 * EDGE_ROOM;

/** A head's text: a little larger than the labels, and bold. */
const NAME_SCALE = 1.1;
/** Inside a head, across and up and down. */
const HEAD_PAD_X = 0.2;
const HEAD_PAD_Y = 0.12;
/** An icon over a head, and the room between them. */
const ICON = 0.5;
const ICON_GAP = 0.06;
/** The least distance between two lifelines, and between their heads. */
const MIN_SPACING = 1.5;
const HEAD_GAP = 0.35;
/** Room a label keeps from each end of its arrow. */
const LABEL_ROOM = 0.2;
/** Room a label keeps from a busy bar its arrow passes. */
const LABEL_CLEAR = 0.08;
/** Between a label's foot and its arrow. */
const LABEL_LIFT = 0.07;
/** Between one row and the next, and the least it shrinks to. */
const ROW_SPACE = 0.17;
const MIN_ROW_SPACE = 0.1;
/** From the heads to the first row, and from the last row to the lifelines' ends. */
const FIRST_GAP = 0.25;
const TAIL = 0.25;
/** A message to oneself: how far out its loop goes, and how far down. */
const SELF_WIDTH = 0.42;
const SELF_HEIGHT = 0.34;
const SELF_LABEL_GAP = 0.12;
/** The narrowest, in ems, a message to itself wraps its label to. */
const SELF_WRAP = 12;
/** A busy bar's width, and how far a bar inside another stands over. */
const BAR = 0.16;
const BAR_NEST = 0.09;
/** How far a bar runs past its arrow when nothing follows the call up. */
const BAR_TAIL = 0.15;
/** An arrowhead's length. */
const ARROWHEAD = 0.15;
/** How much of the way to its receiver a lost message gets. */
const LOST_REACH = 0.62;
/** The x a lost message ends in, half its size. */
const CROSS = 0.08;
/** Inside a note, its folded corner, how wide it wraps, and how far it reaches past the lifelines it spans. */
const NOTE_PAD = 0.12;
const NOTE_FOLD = 0.12;
const NOTE_WRAP = 3.4;
const NOTE_OVER = 0.35;
/** Room kept clear around a note over one lifeline, from its neighbors. */
const NOTE_CLEAR = 0.25;
/** Between a busy bar and a note set beside it. */
const NOTE_BAR_GAP = 0.08;
/**
 * The most two lifelines stand apart in a diagram that holds room for
 * its rows, before any width it is given spreads them: room for a label
 * of about 25 letters at the default size on one line.
 */
const RESERVED_GAP = 4.5;
/** A group's frame: past its outer lifelines, more for each group inside it, and below its last row. */
const FRAME_PAD = 0.4;
const FRAME_NEST = 0.2;
const FRAME_FOOT = 0.16;
/** Inside a group's tab, across. */
const TAB_PAD = 0.1;
/** How small labels wrap before the diagram is too wide even so. */
const WRAP_STEPS = 12;

// ----- Reading the props ----------------------------------------------------

interface Lifeline {
  readonly key: string;
  readonly label: string;
  readonly icon: string | undefined;
  readonly color: string;
}

interface Message {
  readonly kind: "message";
  readonly key: string;
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly label: string | undefined;
  readonly type: Kind;
  readonly activate: boolean;
  readonly color: string;
  /** Its number among the messages, from 1. */
  readonly number: number;
  /** How many rows later it arrives: 0 for one that arrives in its own row. */
  readonly lag: number;
}

interface Note {
  readonly kind: "note";
  readonly key: string;
  readonly index: number;
  readonly text: string;
  /** The first and last lifeline it spans. */
  readonly lo: number;
  readonly hi: number;
  readonly color: string;
}

type Item = Message | Note;

interface Frame {
  readonly key: string;
  readonly index: number;
  readonly kind: string;
  readonly label: string | undefined;
  readonly first: number;
  readonly last: number;
  readonly elses: readonly {
    readonly row: number;
    readonly label: string | undefined;
  }[];
  readonly color: string;
}

/** A lifeline's key: its own name, or its label with every run of other characters made "_". */
function lifelineKey(l: z.infer<typeof lifelineSchema>, i: number): string {
  if (typeof l === "object" && l.name !== undefined) {
    return l.name;
  }
  const label = typeof l === "string" ? l : l.label;
  const key = label
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return key === "" ? `l${i + 1}` : /^[0-9]/.test(key) ? `_${key}` : key;
}

/** The keys every row and group arrives and is reached by, as written. */
function rowKeys(rows: readonly unknown[]): string[] {
  let messages = 0;
  let notes = 0;
  return rows.map((row) => {
    const r = (typeof row === "object" && row !== null ? row : {}) as {
      key?: unknown;
      note?: unknown;
    };
    const isNote = r.note !== undefined;
    const n = isNote ? ++notes : ++messages;
    return typeof r.key === "string" ? r.key : `${isNote ? "n" : "m"}${n}`;
  });
}

/** Names the drawing takes for pieces of its own, which no key may take. */
const RESERVED = [
  "lifelines",
  "head",
  "line",
  "box",
  "name",
  "icon",
  "shaft",
  "label",
  "bar",
  "cross",
  "text",
  "fold",
  "frame",
  "tab",
  "kind",
  "knockout",
];

interface Read {
  readonly lifelines: readonly Lifeline[];
  readonly items: readonly Item[];
  readonly frames: readonly Frame[];
}

function read(p: SequenceProps): Read {
  const keys = new Map<string, string>();
  const claim = (key: string, what: string, prop: string) => {
    if (RESERVED.includes(key)) {
      throw new RenderError(
        `the key "${key}" names a piece the diagram draws itself; give ${what} another key`,
        prop,
      );
    }
    const had = keys.get(key);
    if (had !== undefined) {
      throw new RenderError(
        `${what} and ${had} are both keyed "${key}"; give each its own key, so "node.${key}" names one`,
        prop,
      );
    }
    keys.set(key, what);
  };
  const lifelines = p.lifelines.map((l, i): Lifeline => {
    const key = lifelineKey(l, i);
    const label = typeof l === "string" ? l : l.label;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new RenderError(
        `the lifeline "${label}" has the name "${key}", but a name is letters, digits and "_", starting with a letter`,
        `lifelines[${i}].name`,
      );
    }
    claim(key, `the lifeline "${label}"`, `lifelines[${i}]`);
    const own = typeof l === "string" ? undefined : l;
    return {
      key,
      label,
      icon: own?.icon,
      color: own?.color ?? p.color ?? HUES[i % HUES.length]!,
    };
  });
  const names = lifelines.flatMap((l) => [l.key, l.label]);
  const lifeline = (name: string, prop: string): number => {
    let at = lifelines.findIndex((l) => l.key === name || l.label === name);
    if (at < 0) {
      const lower = name.toLowerCase();
      at = lifelines.findIndex(
        (l) => l.key.toLowerCase() === lower || l.label.toLowerCase() === lower,
      );
    }
    if (at < 0) {
      throw new RenderError(
        `names "${name}", but there is no lifeline so${suggest(name, names)}; the lifelines are ${lifelines.map((l) => `"${l.key}"`).join(", ")}`,
        prop,
      );
    }
    return at;
  };
  const ids = rowKeys(p.messages);
  let count = 0;
  const items = p.messages.map((row: Row, i): Item => {
    const key = ids[i]!;
    const where = `messages[${i}]`;
    if (row.note !== undefined) {
      if (row.from !== undefined || row.to !== undefined) {
        throw new RenderError(
          `a row is a message, with "from" and "to", or a note, with "note" and "over"; this one has both`,
          where,
        );
      }
      if (row.over === undefined) {
        throw new RenderError(
          `the note "${row.note}" needs "over": the lifeline it sits over, or a list of the lifelines it spans`,
          where,
        );
      }
      claim(key, `the note "${row.note}"`, where);
      const over = (typeof row.over === "string" ? [row.over] : row.over).map(
        (name) => lifeline(name, `${where}.over`),
      );
      return {
        kind: "note",
        key,
        index: i,
        text: row.note,
        lo: Math.min(...over),
        hi: Math.max(...over),
        color: row.color ?? "gold",
      };
    }
    if (row.from === undefined || row.to === undefined) {
      throw new RenderError(
        `${row.label === undefined ? "a message" : `the message "${row.label}"`} needs "from" and "to", the lifelines it goes between, or is a note, with "note" and "over"`,
        where,
      );
    }
    if (row.over !== undefined) {
      throw new RenderError(
        `"over" places a note; a message goes "from" one lifeline "to" another`,
        `${where}.over`,
      );
    }
    claim(
      key,
      row.label === undefined
        ? `message ${i + 1}`
        : `the message "${row.label}"`,
      where,
    );
    const from = lifeline(row.from, `${where}.from`);
    const to = lifeline(row.to, `${where}.to`);
    const type = row.kind ?? "call";
    if ((type === "lost" || type === "rejected") && from === to) {
      throw new RenderError(
        type === "lost"
          ? `a lost message goes toward another lifeline and stops short of it; this one goes from "${lifelines[from]!.key}" to itself`
          : `a rejected message goes to another lifeline, which turns it away; this one goes from "${lifelines[from]!.key}" to itself`,
        `${where}.to`,
      );
    }
    if (row.lag !== undefined && from === to) {
      throw new RenderError(
        `a message to itself loops back in its own row, so it takes no "lag"; leave it out, or send it to another lifeline`,
        `${where}.lag`,
      );
    }
    return {
      kind: "message",
      key,
      index: i,
      from,
      to,
      label: row.label,
      type,
      activate: row.activate ?? (type === "call" && from !== to),
      color:
        row.color ?? (type === "lost" || type === "rejected" ? "red" : p.line),
      number: ++count,
      lag: row.lag ?? 0,
    };
  });
  const rowOf = (name: string, prop: string): number => {
    const at = ids.indexOf(name);
    if (at < 0) {
      throw new RenderError(
        `names the row "${name}", but there is none so${suggest(name, ids)}; ${ids.length === 0 ? "there are no rows yet" : `the rows are ${ids.map((k) => `"${k}"`).join(", ")}`}`,
        prop,
      );
    }
    return at;
  };
  const frames = p.groups.map((g: Group, i): Frame => {
    const where = `groups[${i}]`;
    const key = g.key ?? `g${i + 1}`;
    claim(key, `the group "${g.kind}"`, where);
    const first = rowOf(g.from, `${where}.from`);
    const last = g.to === undefined ? first : rowOf(g.to, `${where}.to`);
    if (last < first) {
      throw new RenderError(
        `the group runs from "${g.from}" to "${g.to}", but "${g.to}" comes before it; "from" is its first row and "to" its last`,
        where,
      );
    }
    const elses = g.else.map((e, j) => {
      const row = rowOf(e.at, `${where}.else[${j}].at`);
      if (row <= first || row > last) {
        throw new RenderError(
          `a branch begins at "${e.at}", which is not inside the group after its first row; give a row from after "${g.from}" to "${g.to ?? g.from}"`,
          `${where}.else[${j}].at`,
        );
      }
      return { row, label: e.label };
    });
    return {
      key,
      index: i,
      kind: g.kind,
      label: g.label,
      first,
      last,
      elses: elses.sort((a, b) => a.row - b.row),
      color: g.color ?? "gray",
    };
  });
  // Groups nest or keep apart: a frame half inside another would cross it.
  frames.forEach((a, i) => {
    for (const b of frames.slice(0, i)) {
      const apart = a.last < b.first || b.last < a.first;
      const nested =
        (a.first >= b.first && a.last <= b.last) ||
        (b.first >= a.first && b.last <= a.last);
      if (!apart && !nested) {
        throw new RenderError(
          `this group (rows ${ids[a.first]} to ${ids[a.last]}) and groups[${b.index}] (rows ${ids[b.first]} to ${ids[b.last]}) overlap without one holding the other; make one hold the other, or keep them apart`,
          `groups[${a.index}]`,
        );
      }
    }
  });
  return { lifelines, items, frames };
}

// ----- Laying it out ---------------------------------------------------------

/** A busy bar: on which lifeline, from which row to which, how deep. */
interface Busy {
  readonly opener: number;
  readonly on: number;
  readonly from: number;
  /**
   * The row that ends it: the reply that answers it, or for a call no
   * reply answers, the last row of the work it sets going
   * (`unanswered`). Equal to `from` for a call nothing follows up,
   * whose bar is a stub below its arrow. Undefined only while the bars
   * are being found.
   */
  readonly until: number | undefined;
  readonly depth: number;
}

/**
 * Bars from calls, each ended by the first reply back to its caller.
 * A call no reply answers ends where its receiver's part in it ends
 * (`unanswered`), never at the foot of the diagram: a git server that
 * answers a request with an asynchronous message is not still busy
 * with it three exchanges later.
 */
function busyBars(items: readonly Item[]): Busy[] {
  const bars: Busy[] = [];
  const open: { bar: number; caller: number }[][] = [];
  items.forEach((item, k) => {
    if (item.kind !== "message") {
      return;
    }
    if (item.type === "reply" && item.from !== item.to) {
      const stack = (open[item.from] ??= []);
      for (let j = stack.length - 1; j >= 0; j--) {
        if (stack[j]!.caller === item.to) {
          const bar = bars[stack[j]!.bar]!;
          bars[stack[j]!.bar] = { ...bar, until: k };
          stack.splice(j, 1);
          break;
        }
      }
    }
    if (item.activate && item.from !== item.to) {
      const stack = (open[item.to] ??= []);
      bars.push({
        opener: k,
        on: item.to,
        from: k + item.lag,
        until: undefined,
        depth: stack.length,
      });
      stack.push({ bar: bars.length - 1, caller: item.from });
    }
  });
  // Every call ended, its depth among the bars still running on its
  // lifeline where it starts: an unanswered call that has ended holds
  // no later one out from the line.
  const ended = bars.map((b) =>
    b.until === undefined ? { ...b, until: unanswered(items, b) } : b,
  );
  return ended.map((b) => ({
    ...b,
    depth: ended.filter(
      (o) =>
        o.on === b.on &&
        o.opener < b.opener &&
        o.from <= b.from &&
        o.until! >= b.from,
    ).length,
  }));
}

/**
 * The last row of a call no reply answers: the first message its
 * receiver sends back to the caller that asks for no work in turn, an
 * asynchronous answer; failing that, the last row in which the receiver sends or
 * receives a message before the caller calls it again; failing that,
 * its own row, where its bar is a stub.
 */
function unanswered(items: readonly Item[], bar: Busy): number {
  const caller = (items[bar.opener] as Message).from;
  let last = bar.from;
  for (let k = bar.opener + 1; k < items.length; k++) {
    const item = items[k]!;
    if (item.kind !== "message") {
      continue;
    }
    if (item.from === bar.on && item.to === caller && !item.activate) {
      return Math.max(bar.from, k);
    }
    if (item.from === caller && item.to === bar.on && item.activate) {
      break;
    }
    if (item.from === bar.on || item.to === bar.on) {
      last = Math.max(last, k);
    }
  }
  return last;
}

/** A lifeline's head, as measured. */
interface Head {
  readonly name: TextElement;
  readonly width: number;
  readonly height: number;
  readonly nameHeight: number;
}

/** A row's texts and sizes, as measured at one wrap width. */
interface Sized {
  readonly text: TextElement | null;
  readonly width: number;
  readonly height: number;
}

interface Placed {
  /** Each lifeline's x, the first at 0. */
  readonly xs: readonly number[];
  /** Each row's top and bottom, down from the heads' top. */
  readonly tops: readonly number[];
  readonly bottoms: readonly number[];
  /** Where each message's arrow runs, down from the top. */
  readonly arrows: readonly number[];
  /**
   * Where each message's arrow arrives, down from the top: its own
   * row's, or for one with a lag the row it arrives at, or where that
   * row will stand when it has yet to be added.
   */
  readonly arrivals: readonly number[];
  readonly frameTops: readonly number[];
  readonly frameBottoms: readonly number[];
  /** Where each branch's divider runs, by group, in order. */
  readonly elseLines: readonly (readonly number[])[];
  /** The heads' foot, where the lifelines start. */
  readonly headFoot: number;
  /** The lifelines' end. */
  readonly foot: number;
}

interface Laid {
  readonly read: Read;
  readonly heads: readonly Head[];
  readonly sized: readonly Sized[];
  readonly bars: readonly Busy[];
  readonly placed: Placed;
  readonly frameXs: readonly (readonly [number, number])[];
  readonly tabs: readonly {
    readonly kind: TextElement;
    readonly label: TextElement | null;
    readonly height: number;
    readonly width: number;
    /** The condition's size, beside the tab. */
    readonly labelWidth: number;
    readonly labelHeight: number;
  }[];
  readonly elseTexts: readonly (readonly (TextElement | null)[])[];
  /** Each branch's condition's size. */
  readonly elseSizes: readonly (readonly { width: number; height: number }[])[];
  /** Where each group's condition starts, and each branch's. */
  readonly tabLabelXs: readonly number[];
  readonly elseLabelXs: readonly (readonly number[])[];
  /** The drawing's box, in the coordinates the layout worked in. */
  readonly box: Box;
  /** The width it may take: its "width", or the frame's. */
  readonly room: number;
  /** What makes it too wide for the frame, for the warning. */
  readonly tooWide: string | undefined;
  /** Where each message's label is centered across; undefined for a row with none. */
  readonly labelXs: readonly (number | undefined)[];
  /** Labels left on a busy bar, for the warning. */
  readonly clashes: readonly {
    readonly message: string;
    readonly prop: string;
  }[];
}

function measureText(
  ctx: RenderContext,
  el: TextElement,
): { width: number; height: number } {
  const b = ctx.measure({ ...el, at: [0, 0] });
  return { width: boxWidth(b), height: boxHeight(b) };
}

/** A label's text for a message, numbered if the diagram numbers them. */
function messageText(p: SequenceProps, m: Message): string | undefined {
  if (!p.numbers) {
    return m.label;
  }
  return m.label === undefined ? `${m.number}.` : `${m.number}. ${m.label}`;
}

function layOut(p: SequenceProps, ctx: RenderContext): Laid {
  const r = read(p);
  const n = r.lifelines.length;
  const heads = r.lifelines.map((l): Head => {
    const name: TextElement = {
      kind: "text",
      key: "name",
      text: l.label,
      size: p.size * NAME_SCALE,
      weight: "semibold",
      align: "center",
      valign: "middle",
      color: "ink",
      maxWidth: 3.2,
    };
    const m = measureText(ctx, name);
    return {
      name,
      width: m.width + 2 * HEAD_PAD_X,
      height: m.height + 2 * HEAD_PAD_Y,
      nameHeight: m.height,
    };
  });
  const bars = busyBars(r.items);
  const target = p.width ?? ROOM_WIDTH;
  let wrap = Infinity;
  let laid = arrange(p, ctx, r, heads, bars, wrap, ROW_SPACE);
  // Too wide: wrap the labels narrower until it fits, or they can wrap
  // no further.
  const widest = Math.max(
    0,
    ...r.items.map((item) => {
      const t = rowText(p, item, ctx, Infinity);
      return t.width;
    }),
  );
  wrap = widest;
  // A diagram that holds room for its rows wraps each row to its room
  // as it lays it out, and its lifelines stand still.
  const reserved = p.rows !== undefined && n > 1;
  for (
    let k = 0;
    !reserved && k < WRAP_STEPS && boxWidth(laid.box) > target + 1e-6;
    k++
  ) {
    wrap = Math.max(p.size * 2.5, wrap * 0.82);
    laid = arrange(p, ctx, r, heads, bars, wrap, ROW_SPACE);
    if (wrap <= p.size * 2.5) {
      break;
    }
  }
  // Too tall: close the rows up, down to a floor.
  const rows = Math.max(r.items.length, p.rows ?? 0);
  if (boxHeight(laid.box) > ROOM_HEIGHT + 1e-6 && rows > 1) {
    const over = boxHeight(laid.box) - ROOM_HEIGHT;
    const gaps = rows - 1;
    const space = Math.max(MIN_ROW_SPACE, ROW_SPACE - over / gaps);
    laid = arrange(p, ctx, r, heads, bars, wrap, space);
  }
  // A width given and wider than needed: the lifelines spread to fill it.
  if (
    !reserved &&
    p.width !== undefined &&
    boxWidth(laid.box) < p.width - 1e-6 &&
    n > 1
  ) {
    const spare = p.width - boxWidth(laid.box);
    laid = arrange(p, ctx, r, heads, bars, wrap, ROW_SPACE, spare / (n - 1));
  }
  return laid;
}

/** A row's text, measured at a wrap width. */
function rowText(
  p: SequenceProps,
  item: Item,
  ctx: RenderContext,
  wrap: number,
  noteWrap = NOTE_WRAP,
): Sized {
  if (item.kind === "note") {
    const text: TextElement = {
      kind: "text",
      key: "text",
      text: item.text,
      size: p.size,
      align: "center",
      valign: "top",
      color: "ink",
      maxWidth: Math.min(noteWrap, wrap),
    };
    return { text, ...measureText(ctx, text) };
  }
  const value = messageText(p, item);
  if (value === undefined) {
    return { text: null, width: 0, height: 0 };
  }
  const text: TextElement = {
    kind: "text",
    key: "label",
    text: value,
    size: p.size,
    color:
      item.type === "lost" || item.type === "rejected"
        ? light(item.color)
        : "ink",
    halo: true,
    ...(Number.isFinite(wrap) ? { maxWidth: wrap } : {}),
  };
  return { text, ...measureText(ctx, text) };
}

function light(color: string): string {
  return PALETTE[`${color}-light`] === undefined ? color : `${color}-light`;
}

/** The first and last lifeline a row reaches across. */
function reachOf(item: Item): { lo: number; hi: number } {
  return item.kind === "note"
    ? { lo: item.lo, hi: item.hi }
    : {
        lo: Math.min(item.from, item.to),
        hi: Math.max(item.from, item.to),
      };
}

/**
 * Lays the diagram out with labels wrapped at `wrap`: the lifelines
 * spaced to hold their heads and what each row needs between them, the
 * rows stacked down `space` apart.
 */
function arrange(
  p: SequenceProps,
  ctx: RenderContext,
  r: Read,
  heads: readonly Head[],
  bars: readonly Busy[],
  wrap: number,
  space: number,
  spread = 0,
): Laid {
  const n = r.lifelines.length;
  const sized = r.items.map((item) => rowText(p, item, ctx, wrap));
  // How far apart each pair of neighbors stands.
  const gaps = Array.from({ length: Math.max(0, n - 1) }, (_, i) =>
    Math.max(
      MIN_SPACING,
      (heads[i]!.width + heads[i + 1]!.width) / 2 + HEAD_GAP,
    ),
  );
  // A diagram that holds room for rows to come holds its width too: its
  // lifelines stand where their heads and its width put them, and each
  // row wraps its words to the room it finds there, rather than pushing
  // apart the lifelines drawn before it came (#234).
  const reserved = p.rows !== undefined && n > 1;
  if (reserved) {
    const span =
      (p.width ?? ROOM_WIDTH) - (heads[0]!.width + heads[n - 1]!.width) / 2;
    const even =
      p.width === undefined
        ? Math.min(RESERVED_GAP, span / (n - 1))
        : span / (n - 1);
    for (let i = 0; i < n - 1; i++) {
      gaps[i] = Math.max(gaps[i]!, even);
    }
  }
  const needs: { lo: number; hi: number; need: number }[] = [];
  // Messages to themselves short of the last lifeline, by row.
  const selves: number[] = [];
  r.items.forEach((item, k) => {
    const s = sized[k]!;
    if (item.kind === "note") {
      const w = s.width + 2 * NOTE_PAD;
      const beside = noteBeside(item, bars, k);
      if (beside !== undefined) {
        // Beside a busy bar: clear of the next lifeline on its right.
        if (item.lo < n - 1) {
          needs.push({
            lo: item.lo,
            hi: item.lo + 1,
            need: beside + w + NOTE_CLEAR,
          });
        }
      } else if (item.lo === item.hi) {
        // Over one lifeline: clear of its neighbors' lifelines.
        if (item.lo > 0) {
          needs.push({
            lo: item.lo - 1,
            hi: item.lo,
            need: w / 2 + NOTE_CLEAR,
          });
        }
        if (item.lo < n - 1) {
          needs.push({
            lo: item.lo,
            hi: item.lo + 1,
            need: w / 2 + NOTE_CLEAR,
          });
        }
      } else {
        needs.push({ lo: item.lo, hi: item.hi, need: w - 2 * NOTE_OVER });
      }
      return;
    }
    if (item.from === item.to) {
      // Fitted once the other rows have set the gap it stands in.
      if (item.from < n - 1) {
        selves.push(k);
      }
      return;
    }
    const lo = Math.min(item.from, item.to);
    const hi = Math.max(item.from, item.to);
    const label = s.width + 2 * LABEL_ROOM + BAR;
    needs.push({
      lo,
      hi,
      need: item.type === "lost" ? label / LOST_REACH : label,
    });
  });
  // A group's tab and condition fit across its frame.
  const tabs = r.frames.map((f) => {
    const kind: TextElement = {
      kind: "text",
      key: "kind",
      text: f.kind,
      size: p.size * 0.9,
      weight: "semibold",
      align: "left",
      valign: "middle",
      color: light(f.color),
    };
    const label: TextElement | null =
      f.label === undefined
        ? null
        : {
            kind: "text",
            key: "label",
            text: `[${f.label}]`,
            size: p.size * 0.9,
            align: "left",
            valign: "middle",
            color: "gray-light",
            halo: true,
          };
    const km = measureText(ctx, kind);
    const lm =
      label === null ? { width: 0, height: 0 } : measureText(ctx, label);
    return {
      kind,
      label,
      width: km.width + 2 * TAB_PAD + NOTE_FOLD,
      labelWidth: lm.width,
      labelHeight: lm.height,
      height: Math.max(km.height, lm.height) + 0.1,
    };
  });
  const elseTexts = r.frames.map((f) =>
    f.elses.map((e): TextElement | null =>
      e.label === undefined
        ? null
        : {
            kind: "text",
            key: "label",
            text: `[${e.label}]`,
            size: p.size * 0.9,
            align: "left",
            valign: "top",
            color: "gray-light",
            halo: true,
          },
    ),
  );
  // Which lifelines each group's rows reach, and how many groups it holds.
  const reach = r.items.map((item) => reachOf(item));
  const spans = r.frames.map((f) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = f.first; k <= f.last; k++) {
      lo = Math.min(lo, reach[k]!.lo);
      hi = Math.max(hi, reach[k]!.hi);
    }
    return { lo, hi };
  });
  const inner = r.frames.map((f) => nestedDepth(r.frames, f));
  r.frames.forEach((f, i) => {
    const { lo, hi } = spans[i]!;
    const pad = FRAME_PAD + FRAME_NEST * inner[i]!;
    const need = tabs[i]!.width + 0.15 + tabs[i]!.labelWidth + 0.2 - 2 * pad;
    if (hi > lo) {
      needs.push({ lo, hi, need });
    }
  });
  // Narrow spans first, so a wide one shares out only what is left.
  needs.sort((a, b) => a.hi - a.lo - (b.hi - b.lo));
  for (let pass = 0; pass < (reserved ? 0 : 2); pass++) {
    for (const { lo, hi, need } of needs) {
      let have = 0;
      for (let i = lo; i < hi; i++) {
        have += gaps[i]!;
      }
      if (have < need) {
        const add = (need - have) / (hi - lo);
        for (let i = lo; i < hi; i++) {
          gaps[i] = gaps[i]! + add;
        }
      }
    }
  }
  // A message to itself sets its label beside its loop, in the gap to
  // the next lifeline. A label longer than that gap wraps to it, or to
  // SELF_WRAP ems if that is narrower, and the gap widens only by what
  // the wrapped label still needs, rather than to the whole line.
  for (const k of selves) {
    const from = (r.items[k] as { from: number }).from;
    const loop = BAR + SELF_WIDTH + SELF_LABEL_GAP + LABEL_ROOM;
    let s = sized[k]!;
    const room = reserved
      ? Math.max(gaps[from]! - loop, p.size * 2.5)
      : Math.max(gaps[from]! - loop, p.size * SELF_WRAP);
    if (s.width > room + 1e-6) {
      s = rowText(p, r.items[k]!, ctx, Math.min(wrap, room));
      sized[k] = s;
    }
    if (!reserved) {
      gaps[from] = Math.max(gaps[from]!, loop + s.width);
    }
  }
  const xs = [0];
  for (const g of gaps) {
    xs.push(xs.at(-1)! + g + spread);
  }
  // In a diagram that holds its width, each message's label and each
  // note over one lifeline wraps to the room between the lifelines.
  if (reserved) {
    const least = p.size * 2.5;
    r.items.forEach((item, k) => {
      let room: number;
      if (item.kind === "note") {
        if (item.lo !== item.hi) {
          return;
        }
        const beside = noteBeside(item, bars, k);
        const right = item.lo < n - 1 ? gaps[item.lo]! : Infinity;
        const left = item.lo > 0 ? gaps[item.lo - 1]! : Infinity;
        room =
          beside !== undefined
            ? right - NOTE_CLEAR - beside - 2 * NOTE_PAD
            : 2 * (Math.min(left, right) - NOTE_CLEAR) - 2 * NOTE_PAD;
        if (!Number.isFinite(room) || sized[k]!.width <= room + 1e-6) {
          return;
        }
        sized[k] = rowText(p, item, ctx, Math.max(least, room));
        return;
      }
      if (item.from === item.to) {
        return;
      }
      const lo = Math.min(item.from, item.to);
      const hi = Math.max(item.from, item.to);
      room = xs[hi]! - xs[lo]! - 2 * LABEL_ROOM - BAR;
      if (item.type === "lost") {
        room = room * LOST_REACH;
      }
      if (sized[k]!.width > room + 1e-6) {
        sized[k] = rowText(p, item, ctx, Math.max(least, Math.min(wrap, room)));
      }
    });
  }
  // A note across several lifelines wraps to the room they give it,
  // rather than to a narrow column in the middle of them.
  r.items.forEach((item, k) => {
    if (item.kind === "note" && item.hi > item.lo) {
      const room = xs[item.hi]! - xs[item.lo]! + 2 * NOTE_OVER - 2 * NOTE_PAD;
      if (room > NOTE_WRAP) {
        sized[k] = rowText(p, item, ctx, wrap, room);
      }
    }
  });
  // Down the page: heads, then rows, groups opening and closing round them.
  const anyIcon = r.lifelines.some((l) => l.icon !== undefined);
  const headHeight = Math.max(...heads.map((h) => h.height));
  const headFoot = headHeight + (anyIcon ? ICON + ICON_GAP : 0);
  const tops: number[] = [];
  const bottoms: number[] = [];
  const arrows: number[] = [];
  const frameTops: number[] = r.frames.map(() => 0);
  const frameBottoms: number[] = r.frames.map(() => 0);
  const elseLines: number[][] = r.frames.map(() => []);
  let d = headFoot + FIRST_GAP;
  r.items.forEach((item, k) => {
    if (k > 0) {
      d += space;
    }
    // Groups beginning here, outermost first.
    const opening = r.frames
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.first === k)
      .sort((a, b) => b.f.last - a.f.last || a.i - b.i);
    for (const { i } of opening) {
      frameTops[i] = d;
      d += tabs[i]!.height + 0.12;
    }
    r.frames.forEach((f, i) => {
      f.elses.forEach((e, j) => {
        if (e.row === k) {
          elseLines[i]![j] = d - space / 2;
          const t = elseTexts[i]![j] ?? null;
          d += t === null ? 0.05 : measureText(ctx, t).height + 0.08;
        }
      });
    });
    const s = sized[k]!;
    tops.push(d);
    if (item.kind === "note") {
      d += s.height + 2 * NOTE_PAD;
      arrows.push(d);
    } else if (item.from === item.to) {
      const h = Math.max(SELF_HEIGHT, s.height);
      arrows.push(d + (h - SELF_HEIGHT) / 2);
      d += h;
    } else {
      d += s.height + (s.text === null ? 0.1 : LABEL_LIFT);
      arrows.push(d);
    }
    bottoms.push(d);
    // Groups ending here, innermost first.
    const closing = r.frames
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => f.last === k)
      .sort((a, b) => b.f.first - a.f.first || b.i - a.i);
    for (const { i } of closing) {
      d += FRAME_FOOT;
      frameBottoms[i] = d;
    }
  });
  // Room held for rows still to come, each a one-line message's, so a
  // diagram that grows row by row is its full size from the start.
  // A row taller than one line takes its extra room from the rows still
  // to come, so the lifelines hold their length as it arrives (#234).
  const held = Math.max(0, (p.rows ?? 0) - r.items.length);
  if (p.rows !== undefined) {
    const one = measureText(ctx, {
      kind: "text",
      text: "M",
      size: p.size,
    }).height;
    const all =
      headFoot + FIRST_GAP + p.rows * (one + LABEL_LIFT) + (p.rows - 1) * space;
    d = Math.max(d, all + (r.items.length === 0 ? space : 0));
  }
  // Where each message arrives: a lag's row, or past the last row by
  // as many one-line rows as it has yet to come.
  const step =
    measureText(ctx, { kind: "text", text: "M", size: p.size }).height +
    LABEL_LIFT +
    space;
  const arrivals = r.items.map((item, k) => {
    const lag = item.kind === "message" ? item.lag : 0;
    const at = k + lag;
    return at < arrows.length
      ? arrows[at]!
      : arrows.at(-1)! + (at - (arrows.length - 1)) * step;
  });
  const foot = Math.max(
    d + (r.items.length === 0 && held === 0 ? FIRST_GAP : TAIL),
    ...arrivals.map((a) => a + TAIL),
  );
  const placed: Placed = {
    xs,
    tops,
    bottoms,
    arrows,
    arrivals,
    frameTops,
    frameBottoms,
    elseLines,
    headFoot,
    foot,
  };
  // Each group's frame across: its lifelines, padded, and what its rows
  // draw past the last of them.
  const frameXs = r.frames.map((f, i): [number, number] => {
    const { lo, hi } = spans[i]!;
    const pad = FRAME_PAD + FRAME_NEST * inner[i]!;
    let x0 = xs[lo]! - pad;
    let x1 = xs[hi]! + pad;
    for (let k = f.first; k <= f.last; k++) {
      const item = r.items[k]!;
      const extent = rowExtent(item, sized[k]!, xs, bars, k);
      x0 = Math.min(x0, extent.x0 - pad + FRAME_PAD * 0.5);
      x1 = Math.max(x1, extent.x1 + pad - FRAME_PAD * 0.5);
    }
    // The tab stands clear of a bar running down through the frame's top.
    const crossing = barsCrossing(bars, xs, f.first);
    for (let pass = 0; pass < 3; pass++) {
      const hit = crossing.find(
        ([a, b]) => a < x0 + tabs[i]!.width + 0.05 && b > x0,
      );
      if (hit === undefined) {
        break;
      }
      x0 = hit[0] - 0.08 - tabs[i]!.width;
    }
    const want = tabs[i]!.width + 0.15 + tabs[i]!.labelWidth + 0.2;
    if (x1 - x0 < want) {
      x1 = x0 + want;
    }
    return [x0, x1];
  });
  // Each group's condition, and each branch's, set clear of bars.
  const tabLabelXs = r.frames.map((f, i) =>
    clearOf(
      barsCrossing(bars, xs, f.first),
      frameXs[i]![0] + tabs[i]!.width + 0.15,
      tabs[i]!.labelWidth,
    ),
  );
  const elseLabelXs = r.frames.map((f, i) =>
    f.elses.map((e, j) => {
      const t = elseTexts[i]![j];
      return clearOf(
        barsCrossing(bars, xs, e.row),
        frameXs[i]![0] + TAB_PAD,
        t === null || t === undefined ? 0 : measureText(ctx, t).width,
      );
    }),
  );
  // The box: heads, rows and frames.
  let box: Box = EMPTY_BOX;
  r.lifelines.forEach((l, i) => {
    const h = heads[i]!;
    box = union(box, {
      x0: xs[i]! - h.width / 2,
      x1: xs[i]! + h.width / 2,
      y0: -foot,
      y1: 0,
    });
  });
  r.items.forEach((item, k) => {
    const e = rowExtent(item, sized[k]!, xs, bars, k);
    box = union(box, { x0: e.x0, x1: e.x1, y0: -bottoms[k]!, y1: -tops[k]! });
  });
  frameXs.forEach(([x0, x1], i) => {
    box = union(box, { x0, x1, y0: -frameBottoms[i]!, y1: -frameTops[i]! });
  });
  const tooWide =
    boxWidth(box) > (p.width ?? ROOM_WIDTH) + 1e-6
      ? widestNeed(r, sized)
      : undefined;
  const laid = {
    read: r,
    heads,
    sized,
    bars,
    placed,
    frameXs,
    tabs,
    elseTexts,
    elseSizes: elseTexts.map((texts) =>
      texts.map((t) =>
        t === null || t === undefined
          ? { width: 0, height: 0 }
          : measureText(ctx, t),
      ),
    ),
    tabLabelXs,
    elseLabelXs,
    box,
    room: p.width ?? ROOM_WIDTH,
    tooWide,
  };
  const places = labelPlaces(laid);
  return { ...laid, labelXs: places.xs, clashes: places.clashes };
}

/** How many groups deep the groups inside a group go. */
function nestedDepth(frames: readonly Frame[], f: Frame): number {
  let depth = 0;
  for (const g of frames) {
    if (
      g !== f &&
      g.first >= f.first &&
      g.last <= f.last &&
      !(g.first === f.first && g.last === f.last && g.index < f.index)
    ) {
      depth = Math.max(
        depth,
        1 +
          nestedDepth(
            frames.filter((x) => x !== f),
            g,
          ),
      );
    }
  }
  return depth;
}

/** What makes the diagram wide, said for the warning. */
function widestNeed(r: Read, sized: readonly Sized[]): string {
  let worst: { k: number; width: number } | undefined;
  r.items.forEach((item, k) => {
    const w = sized[k]!.width;
    if (worst === undefined || w > worst.width) {
      worst = { k, width: w };
    }
  });
  if (worst === undefined) {
    return `its ${r.lifelines.length} lifelines' heads`;
  }
  const item = r.items[worst.k]!;
  const what =
    item.kind === "note"
      ? `the note "${item.text}" (messages[${item.index}])`
      : `the label "${item.label ?? ""}" of messages[${item.index}], from "${r.lifelines[item.from]!.key}" to "${r.lifelines[item.to]!.key}"`;
  return `its widest row is ${what}`;
}

/**
 * The bars that run down past the top of a row, from a row above it to
 * this one or later, as spans across: what a group's tab or a branch's
 * condition, set just above that row, must keep clear of.
 */
function barsCrossing(
  bars: readonly Busy[],
  xs: readonly number[],
  row: number,
): [number, number][] {
  return bars
    .filter((b) => b.from < row && (b.until === undefined || b.until >= row))
    .map((b): [number, number] => {
      const x = xs[b.on]! + b.depth * BAR_NEST;
      return [x - BAR / 2, x + BAR / 2];
    })
    .sort((a, b) => a[0] - b[0]);
}

/** Where text `width` wide may start, from `x` on, clear of the spans. */
function clearOf(
  spans: readonly (readonly [number, number])[],
  x: number,
  width: number,
): number {
  let at = x;
  for (const [a, b] of spans) {
    if (a < at + width + 0.08 && b > at - 0.08) {
      at = b + 0.1;
    }
  }
  return at;
}

/** A lifeline's busy bars at a row, the deepest last. */
function barsAt(bars: readonly Busy[], on: number, k: number): Busy[] {
  return bars
    .filter(
      (b) =>
        b.on === on && b.from <= k && (b.until === undefined || b.until >= k),
    )
    .sort((a, b) => a.depth - b.depth);
}

/** Where a lifeline's side faces at a row: the edge of its deepest bar, or the line. */
function edgeAt(
  xs: readonly number[],
  bars: readonly Busy[],
  on: number,
  k: number,
  side: 1 | -1,
): number {
  const deepest = barsAt(bars, on, k).at(-1);
  const x = xs[on]!;
  return deepest === undefined
    ? x
    : x + deepest.depth * BAR_NEST + (side * BAR) / 2;
}

/**
 * Where a note over one lifeline starts, from the line, when a busy
 * bar runs down past it there: just right of the bar, so the note sits
 * beside the work going on rather than over it. Undefined for a note
 * over a lifeline at rest, centered on it, or over several.
 */
function noteBeside(
  item: Note,
  bars: readonly Busy[],
  k: number,
): number | undefined {
  if (item.lo !== item.hi) {
    return undefined;
  }
  let deepest = -1;
  for (const b of bars) {
    if (
      b.on === item.lo &&
      b.from < k &&
      (b.until === undefined || b.until > k)
    ) {
      deepest = Math.max(deepest, b.depth);
    }
  }
  return deepest < 0 ? undefined : deepest * BAR_NEST + BAR / 2 + NOTE_BAR_GAP;
}

/**
 * How far below its row's arrow a row's message comes back: a message
 * to oneself loops down, and a bar it ends runs to the loop's foot.
 */
function selfDrop(item: Item): number {
  return item.kind === "message" && item.from === item.to ? SELF_HEIGHT : 0;
}

/** How far across a row draws, left and right. */
function rowExtent(
  item: Item,
  s: Sized,
  xs: readonly number[],
  bars: readonly Busy[],
  k: number,
): { x0: number; x1: number } {
  if (item.kind === "note") {
    const w = s.width + 2 * NOTE_PAD;
    const a = xs[item.lo]!;
    const b = xs[item.hi]!;
    const beside = noteBeside(item, bars, k);
    if (beside !== undefined) {
      return { x0: a + beside, x1: a + beside + w };
    }
    const width = item.lo === item.hi ? w : Math.max(w, b - a + 2 * NOTE_OVER);
    const mid = (a + b) / 2;
    return { x0: mid - width / 2, x1: mid + width / 2 };
  }
  if (item.from === item.to) {
    const x = edgeAt(xs, bars, item.from, k, 1);
    return {
      x0: xs[item.from]! - BAR / 2,
      x1: x + SELF_WIDTH + SELF_LABEL_GAP + s.width,
    };
  }
  const a = xs[item.from]!;
  const b = xs[item.to]!;
  return { x0: Math.min(a, b), x1: Math.max(a, b) };
}

/**
 * Where each message's label goes across, and the labels left on a
 * busy bar. A label sits over the middle of its arrow, but where the
 * arrow passes a lifeline busy at that row, the label moves along the
 * arrow to the clear stretch nearest its middle that holds it; where
 * none does, it stays in the middle, on the bar, and the check says so.
 */
function labelPlaces(laid: Omit<Laid, "labelXs" | "clashes">): {
  xs: (number | undefined)[];
  clashes: { message: string; prop: string }[];
} {
  const xs: (number | undefined)[] = [];
  const clashes: { message: string; prop: string }[] = [];
  const { read: r, placed, sized, bars } = laid;
  r.items.forEach((item, k) => {
    const s = sized[k]!;
    if (item.kind !== "message" || item.from === item.to || s.text === null) {
      xs.push(undefined);
      return;
    }
    const right = item.to > item.from;
    const x0 = edgeAt(placed.xs, bars, item.from, k, right ? 1 : -1);
    const reach = edgeAt(placed.xs, bars, item.to, k, right ? -1 : 1);
    const x1 = item.type === "lost" ? x0 + (reach - x0) * LOST_REACH : reach;
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);
    const mid = (x0 + x1) / 2;
    const busy = barsCrossing(bars, placed.xs, k).filter(
      ([a, b]) => a > lo + 1e-6 && b < hi - 1e-6,
    );
    const half = s.width / 2 + LABEL_CLEAR;
    const covers = busy.some(([a, b]) => a < mid + half && b > mid - half);
    if (!covers) {
      xs.push(mid);
      return;
    }
    // The clear stretches between the bars, and the place in each
    // nearest the middle.
    const edges = [lo, ...busy.flatMap(([a, b]) => [a, b]), hi];
    let best: number | undefined;
    for (let i = 0; i + 1 < edges.length; i += 2) {
      const a = edges[i]! + half;
      const b = edges[i + 1]! - half;
      if (a <= b) {
        const at = Math.min(b, Math.max(a, mid));
        if (best === undefined || Math.abs(at - mid) < Math.abs(best - mid)) {
          best = at;
        }
      }
    }
    xs.push(best ?? mid);
    if (best === undefined) {
      const on = r.lifelines.find(
        (_, i) =>
          i !== item.from &&
          i !== item.to &&
          busy.some(
            ([a, b]) => a < placed.xs[i]! + BAR && b > placed.xs[i]! - BAR,
          ),
      );
      clashes.push({
        message: `the label "${item.label ?? ""}" sits on the busy bar of "${on?.key ?? "?"}", which its arrow from "${r.lifelines[item.from]!.key}" to "${r.lifelines[item.to]!.key}" passes, and no clear stretch of the arrow holds it; shorten it, or give a larger "width"`,
        prop: `messages[${item.index}]`,
      });
    }
  });
  return { xs, clashes };
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

// ----- Drawing it -------------------------------------------------------------

/** A color blended toward another, as a hex color: `t` 0 is `a`. */
function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), t));
}

/** A tint of a color, faint enough that what sits on it stays legible. */
function tint(color: string, strength: number): string {
  return mix(color, PALETTE.background!, 1 - strength);
}

function line(
  key: string,
  points: readonly (readonly [number, number])[],
  style: Partial<PathElement>,
): PathElement {
  return {
    kind: "path",
    key,
    d: P.polyline(points.map(([x, y]) => [x, y])),
    fill: null,
    ...style,
  };
}

/** An arrowhead at `tip`, pointing along x (`dir` 1 right, -1 left): filled, or open as two strokes. */
function arrowhead(
  tip: [number, number],
  dir: 1 | -1,
  open: boolean,
  color: string,
): PathElement {
  const [x, y] = tip;
  const back = x - dir * ARROWHEAD;
  const half = ARROWHEAD * 0.5;
  if (open) {
    return {
      kind: "path",
      key: "head",
      // Drawn from the tip, as every head is, so its first point is it.
      d: new P.PathBuilder()
        .moveTo(x, y)
        .lineTo(back, y + half)
        .moveTo(x, y)
        .lineTo(back, y - half)
        .build(),
      fill: null,
      stroke: color,
      width: 0.035,
      cap: "round",
    };
  }
  return {
    kind: "path",
    key: "head",
    d: P.polyline(
      [
        [x, y],
        [back, y + half],
        [back, y - half],
      ],
      true,
    ),
    fill: color,
    stroke: null,
  };
}

/**
 * Where the drawing's middle is, in the layout's coordinates, and its
 * half width and height about it. Across, the middle is the lifelines'
 * own, and the box reaches as far each way as the drawing does on its
 * wider side, so a label that grows past the last lifeline, or a note
 * past the first, never slides the lifelines across as rows arrive.
 */
function frameOf(laid: Laid): { cx: number; cy: number; w: number; h: number } {
  const { xs } = laid.placed;
  const cy = (laid.box.y0 + laid.box.y1) / 2;
  const h = boxHeight(laid.box) / 2;
  const cx = (xs[0]! + xs.at(-1)!) / 2;
  const w = Math.max(cx - laid.box.x0, laid.box.x1 - cx);
  // Where that would not fit, its own box's middle.
  if (2 * w > laid.room + 1e-6) {
    return {
      cx: (laid.box.x0 + laid.box.x1) / 2,
      cy,
      w: boxWidth(laid.box) / 2,
      h,
    };
  }
  return { cx, cy, w, h };
}

function drawSequence(p: SequenceProps, laid: Laid): Element[] {
  const { read: r, placed, heads, sized, bars } = laid;
  const { xs } = placed;
  // Centered across on its lifelines, and down on its box: see `frameOf`.
  const { cx, cy } = frameOf(laid);
  const X = (x: number) => x - cx;
  const Y = (down: number) => -down - cy;
  const out: Element[] = [];
  const headHeight = Math.max(...heads.map((h) => h.height));
  const boxTop = placed.headFoot - headHeight;
  // The lifelines: each a head over a dashed line down.
  out.push({
    kind: "group",
    key: "lifelines",
    children: r.lifelines.map((l, i): Element => {
      const h = heads[i]!;
      const x = X(xs[i]!);
      const children: Element[] = [
        {
          kind: "path",
          key: "box",
          d: P.rect(
            x - h.width / 2,
            Y(placed.headFoot),
            h.width,
            headHeight,
            0.1,
          ),
          fill: tint(l.color, 0.2),
          stroke: l.color,
          width: 0.035,
        },
        { ...h.name, at: [x, Y(placed.headFoot - headHeight / 2)] },
      ];
      if (l.icon !== undefined) {
        children.push({
          kind: "use",
          key: "icon",
          component: "Icon",
          props: { name: l.icon, size: ICON, color: l.color },
          at: [x, Y(boxTop - ICON_GAP - ICON / 2)],
        });
      }
      return {
        kind: "group",
        key: l.key,
        children: [
          { kind: "group", key: "head", children },
          line(
            "line",
            [
              [x, Y(placed.headFoot)],
              [x, Y(placed.foot)],
            ],
            { stroke: "gray", width: 0.025, dash: [0.09, 0.07] },
          ),
        ],
      };
    }),
  });
  // The rows, in order, each with the frames that open at it.
  r.items.forEach((item, k) => {
    const children: Element[] = [];
    r.frames.forEach((f, i) => {
      if (f.first === k) {
        children.push(drawFrame(laid, i, X, Y));
      }
      f.elses.forEach((e, j) => {
        if (e.row === k) {
          children.push(drawElse(laid, i, j, X, Y));
        }
      });
    });
    const s = sized[k]!;
    if (item.kind === "note") {
      children.push(...drawNote(item, s, laid, k, X, Y));
    } else {
      // The bar this message starts, behind its arrow.
      const bar = bars.find((b) => b.opener === k);
      if (bar !== undefined) {
        const end =
          bar.until === undefined
            ? placed.bottoms.at(-1)! + BAR_TAIL
            : bar.until > bar.from
              ? placed.arrows[bar.until]! + selfDrop(r.items[bar.until]!)
              : placed.arrivals[k]! + BAR_TAIL;
        const bx = X(xs[bar.on]! + bar.depth * BAR_NEST);
        const color = r.lifelines[bar.on]!.color;
        children.push({
          kind: "path",
          key: "bar",
          d: P.rect(
            bx - BAR / 2,
            Y(end),
            BAR,
            Math.max(0.05, end - placed.arrivals[k]!),
            0,
          ),
          fill: tint(color, 0.45),
          stroke: color,
          width: 0.03,
        });
      }
      children.push(...drawMessage(item, s, laid, k, X, Y));
    }
    out.push({ kind: "group", key: item.key, children });
  });
  return out;
}

function drawMessage(
  m: Message,
  s: Sized,
  laid: Laid,
  k: number,
  X: (x: number) => number,
  Y: (down: number) => number,
): Element[] {
  const { placed, bars } = laid;
  const y = Y(placed.arrows[k]!);
  const dashed = m.type === "reply" ? { dash: [0.12, 0.08] } : {};
  const open = m.type !== "call";
  const out: Element[] = [];
  if (m.from === m.to) {
    const x0 = X(edgeAt(placed.xs, bars, m.from, k, 1));
    const x1 = x0 + SELF_WIDTH;
    const y1 = y - SELF_HEIGHT;
    const r = 0.06;
    const d = new P.PathBuilder()
      .moveTo(x0, y)
      .lineTo(x1 - r, y)
      .quadTo(x1, y, x1, y - r)
      .lineTo(x1, y1 + r)
      .quadTo(x1, y1, x1 - r, y1)
      .lineTo(x0 + (open ? 0.02 : ARROWHEAD), y1)
      .build();
    out.push({
      kind: "path",
      key: "shaft",
      d,
      fill: null,
      stroke: m.color,
      width: 0.035,
      ...dashed,
    });
    out.push(arrowhead([x0, y1], -1, open, m.color));
    if (s.text !== null) {
      const lx = x1 + SELF_LABEL_GAP;
      const cy = (y + y1) / 2;
      out.push(
        knockout(lx, cy - s.height / 2, lx + s.width, cy + s.height / 2),
        { ...s.text, align: "left", valign: "middle", at: [lx, cy] },
      );
    }
    return out;
  }
  const right: 1 | -1 = m.to > m.from ? 1 : -1;
  const x0 = X(edgeAt(placed.xs, bars, m.from, k, right));
  const reach = X(
    edgeAt(placed.xs, bars, m.to, k + m.lag, right === 1 ? -1 : 1),
  );
  const x1 = m.type === "lost" ? x0 + (reach - x0) * LOST_REACH : reach;
  if (m.lag > 0) {
    return [
      ...out,
      ...drawLagged(m, s, laid, k, x0, reach, x1, Y, X(laid.labelXs[k] ?? 0)),
    ];
  }
  const shaftEnd =
    m.type === "lost" || m.type === "rejected"
      ? x1
      : m.type === "call"
        ? x1 - right * ARROWHEAD * 0.9
        : x1 - right * 0.02;
  out.push(
    line(
      "shaft",
      [
        [x0, y],
        [shaftEnd, y],
      ],
      { stroke: m.color, width: 0.035, ...dashed },
    ),
  );
  if (m.type === "lost" || m.type === "rejected") {
    out.push({
      kind: "path",
      key: "cross",
      d: new P.PathBuilder()
        .moveTo(x1 - CROSS, y - CROSS)
        .lineTo(x1 + CROSS, y + CROSS)
        .moveTo(x1 - CROSS, y + CROSS)
        .lineTo(x1 + CROSS, y - CROSS)
        .build(),
      fill: null,
      stroke: m.color,
      width: 0.045,
      cap: "round",
    });
  } else {
    out.push(arrowhead([x1, y], right, open, m.color));
  }
  if (s.text !== null) {
    const cx = X(laid.labelXs[k] ?? 0);
    const foot = y + LABEL_LIFT;
    out.push(
      knockout(cx - s.width / 2, foot, cx + s.width / 2, foot + s.height),
      { ...s.text, align: "center", valign: "bottom", at: [cx, foot] },
    );
  }
  return out;
}

/**
 * A message that arrives rows after it leaves: its arrow slants down
 * from its own row to the row it arrives at, its head or its x turned
 * along it, and its label level over where it leaves, at `labelX`.
 */
function drawLagged(
  m: Message,
  s: Sized,
  laid: Laid,
  k: number,
  x0: number,
  reach: number,
  x1: number,
  Y: (down: number) => number,
  labelX: number,
): Element[] {
  const { placed } = laid;
  const y0 = Y(placed.arrows[k]!);
  const yReach = Y(placed.arrivals[k]!);
  // A lost message stops short along the slant, as it does level.
  const y1 = y0 + ((yReach - y0) * (x1 - x0)) / (reach - x0 || 1);
  const length = Math.hypot(x1 - x0, y1 - y0);
  const dir: [number, number] = [(x1 - x0) / length, (y1 - y0) / length];
  const dashed = m.type === "reply" ? { dash: [0.12, 0.08] } : {};
  const ends = m.type === "lost" || m.type === "rejected";
  const back = ends ? 0 : m.type === "call" ? ARROWHEAD * 0.9 : 0.02;
  const out: Element[] = [
    line(
      "shaft",
      [
        [x0, y0],
        [x1 - dir[0] * back, y1 - dir[1] * back],
      ],
      { stroke: m.color, width: 0.035, ...dashed },
    ),
  ];
  if (ends) {
    out.push({
      kind: "path",
      key: "cross",
      d: new P.PathBuilder()
        .moveTo(x1 - CROSS, y1 - CROSS)
        .lineTo(x1 + CROSS, y1 + CROSS)
        .moveTo(x1 - CROSS, y1 + CROSS)
        .lineTo(x1 + CROSS, y1 - CROSS)
        .build(),
      fill: null,
      stroke: m.color,
      width: 0.045,
      cap: "round",
    });
  } else {
    // The level head, turned to lie along the slant.
    const angle = (libm.atan2(dir[1], dir[0]) * 180) / Math.PI;
    const level = arrowhead([0, 0], 1, m.type !== "call", m.color);
    out.push({ ...level, at: [x1, y1], rotate: angle });
  }
  if (s.text !== null) {
    // Level, in its own row's room over where the arrow leaves, as
    // every label sits: set along the slant, it fell in the rows the
    // arrow crosses, on their labels.
    const foot = y0 + LABEL_LIFT;
    out.push(
      knockout(
        labelX - s.width / 2,
        foot,
        labelX + s.width / 2,
        foot + s.height,
      ),
      { ...s.text, align: "center", valign: "bottom", at: [labelX, foot] },
    );
  }
  return out;
}

function drawNote(
  note: Note,
  s: Sized,
  laid: Laid,
  k: number,
  X: (x: number) => number,
  Y: (down: number) => number,
): Element[] {
  const { placed } = laid;
  const e = rowExtent(note, s, placed.xs, laid.bars, k);
  const x0 = X(e.x0);
  const x1 = X(e.x1);
  const top = Y(placed.tops[k]!);
  const bottom = Y(placed.bottoms[k]!);
  const f = NOTE_FOLD;
  return [
    {
      kind: "path",
      key: "box",
      d: P.polyline(
        [
          [x0, bottom],
          [x0, top],
          [x1 - f, top],
          [x1, top - f],
          [x1, bottom],
        ],
        true,
      ),
      fill: tint(note.color, 0.22),
      stroke: note.color,
      width: 0.03,
    },
    {
      kind: "path",
      key: "fold",
      d: P.polyline([
        [x1 - f, top],
        [x1 - f, top - f],
        [x1, top - f],
      ]),
      fill: null,
      stroke: note.color,
      width: 0.025,
    },
    { ...s.text!, at: [(x0 + x1) / 2, top - NOTE_PAD] },
  ];
}

function drawFrame(
  laid: Laid,
  i: number,
  X: (x: number) => number,
  Y: (down: number) => number,
): Element {
  const { read: r, placed } = laid;
  const f = r.frames[i]!;
  const [fx0, fx1] = laid.frameXs[i]!;
  const x0 = X(fx0);
  const x1 = X(fx1);
  const top = Y(placed.frameTops[i]!);
  const bottom = Y(placed.frameBottoms[i]!);
  const tab = laid.tabs[i]!;
  const tabBottom = top - tab.height;
  const tx1 = x0 + tab.width;
  const children: Element[] = [
    {
      kind: "path",
      key: "frame",
      d: P.rect(x0, bottom, x1 - x0, top - bottom, 0.06),
      fill: null,
      stroke: f.color,
      width: 0.03,
    },
    {
      kind: "path",
      key: "tab",
      d: P.polyline(
        [
          [x0, top],
          [tx1, top],
          [tx1, tabBottom + NOTE_FOLD],
          [tx1 - NOTE_FOLD, tabBottom],
          [x0, tabBottom],
        ],
        true,
      ),
      fill: tint(f.color, 0.3),
      stroke: f.color,
      width: 0.03,
    },
    { ...tab.kind, at: [x0 + TAB_PAD, top - tab.height / 2] },
  ];
  if (tab.label !== null) {
    const lx = X(laid.tabLabelXs[i]!);
    const cy = top - tab.height / 2;
    children.push(
      knockout(
        lx,
        cy - tab.labelHeight / 2,
        lx + tab.labelWidth,
        cy + tab.labelHeight / 2,
      ),
      { ...tab.label, at: [lx, cy] },
    );
  }
  return { kind: "group", key: f.key, children };
}

function drawElse(
  laid: Laid,
  i: number,
  j: number,
  X: (x: number) => number,
  Y: (down: number) => number,
): Element {
  const { read: r, placed } = laid;
  const f = r.frames[i]!;
  const [fx0, fx1] = laid.frameXs[i]!;
  const y = Y(placed.elseLines[i]![j]!);
  const text = laid.elseTexts[i]![j] ?? null;
  const children: Element[] = [
    line(
      "line",
      [
        [X(fx0), y],
        [X(fx1), y],
      ],
      { stroke: f.color, width: 0.025, dash: [0.12, 0.08] },
    ),
  ];
  if (text !== null) {
    const lx = X(laid.elseLabelXs[i]![j]!);
    const { width, height } = laid.elseSizes[i]![j]!;
    children.push(knockout(lx, y - 0.06 - height, lx + width, y - 0.06), {
      ...text,
      at: [lx, y - 0.06],
    });
  }
  return { kind: "group", key: `${f.key}_else${j + 1}`, children };
}

export const Sequence = component({
  describe:
    'A sequence diagram: who sends what to whom, in order. "lifelines": the participants, left to right ("Sender", or {"label", "name", "icon", "color"}). "messages": rows, top to bottom: {"from", "to", "label", "kind"}, kind "call" (filled head; the receiver is busy, a bar, until its "reply", dashed), "async" (open head), "reply", "lost" (stops short at an x) or "rejected" (turned away at the receiver, an x); "color" per message; "lag": n arrives n rows later, its arrow slanting down; from and to alike loops back. {"note", "over": a lifeline or a list} is a note. "groups": [{"kind": "loop", "label", "from", "to", "else"}] frames rows by key. "rows": n holds room for rows to come. Rows are keyed m1, m2, … and n1, … (or "key"), lifelines by name, for focus, pulse and flow. A step adding it takes a word for the lifelines, then one per row; a set adding rows, one per new row.',
  props: sequenceProps,
  fixes: { sizes: { label: "size", name: "size", text: "size", kind: "size" } },
  arrivals: (props) => {
    const rows = (props as { messages?: unknown } | undefined)?.messages;
    return [
      "lifelines",
      ...(Array.isArray(rows) ? rowKeys(rows as unknown[]) : []),
    ];
  },
  itemKeys: (props, prop) => {
    const list = (props as Record<string, unknown> | undefined)?.[prop];
    if (!Array.isArray(list)) {
      return undefined;
    }
    if (prop === "messages") {
      return rowKeys(list as unknown[]);
    }
    if (prop === "groups") {
      let count = 0;
      return (list as unknown[]).map((g) => {
        const key = (g as { key?: unknown } | null)?.key;
        count++;
        return typeof key === "string" ? key : `g${count}`;
      });
    }
    if (prop === "lifelines") {
      return (list as unknown[]).map((l, i) => {
        const parsed = lifelineSchema.safeParse(l);
        return parsed.success ? lifelineKey(parsed.data, i) : undefined;
      });
    }
    return undefined;
  },
  render: (p, ctx) => {
    const laid = layOut(p, ctx);
    if (laid.tooWide !== undefined) {
      ctx.warn(
        `it needs ${round(boxWidth(laid.box))} across, more than the ${round(p.width ?? ROOM_WIDTH)} ${p.width === undefined ? "the frame has" : "of its width"}, even with its labels wrapped; ${laid.tooWide}; shorten the longest labels, give a smaller "size", or split the lifelines across two diagrams`,
        p.width === undefined ? "messages" : "width",
      );
    }
    for (const c of laid.clashes) {
      ctx.warn(c.message, c.prop);
    }
    return drawSequence(p, laid);
  },
  bounds: (p, ctx) => {
    const { w, h } = frameOf(layOut(p, ctx));
    return [-w, -h, w, h];
  },
});
