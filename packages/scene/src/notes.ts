/**
 * Notes: a column of sentences beside a figure, each level with the
 * part it is about, joined to it by a straight leader: the job of each
 * line of an abstract, the role of each row of a table, what each stage
 * of a pipeline costs.
 *
 * Callouts label the parts of a drawing with short names, on whichever
 * side each part lies toward. Notes are for longer text in one margin,
 * read top to bottom in the order of the parts, so they line up in one
 * column at a common edge and wrap to its width. A note stays level with
 * its part; where wrapped notes would overlap, the later ones move down,
 * and their leaders bend once to reach them.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, FRAME, isEmpty, union } from "./geometry.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import * as P from "./path.ts";
import { RenderError } from "./flatten.ts";
import { splitPart } from "./scene.ts";

const noteSchema = z.object({
  /** What the note is about: "node.part", or a whole node. */
  to: z.string(),
  text: z.string(),
  /** The note's key, for focus and pulse; defaults to the part's name. */
  key: z.string().optional(),
  color: z.string().optional(),
  /**
   * Whether the note shows: true or false, or how much, from 0 to 1,
   * usually computed from a param, so notes come and go with a slider.
   */
  show: z.union([z.boolean(), z.number()]).optional(),
});

type Note = z.infer<typeof noteSchema>;

/**
 * What of a note as written gives its key, for the words that bring
 * notes in: its other fields may still be expressions, as "show" is.
 */
const keyedSchema = z.object({ to: z.string(), key: z.string().optional() });

const notesProps = z.object({
  notes: z.array(noteSchema),
  /** The figure the column stands beside; by default, the notes' nodes. */
  beside: z.union([z.string(), z.array(z.string()).min(1)]).optional(),
  side: z.enum(["right", "left"]).default("right"),
  /** Between the figure and the column of notes. */
  gap: z.number().nonnegative().default(0.6),
  /** The column's width, which the notes wrap to. */
  width: z.number().positive().optional(),
  size: z.number().positive().default(0.28),
  color: z.string().default("ink"),
  /** The color of the leaders. */
  line: z.string().default("gray"),
});

type NotesProps = z.infer<typeof notesProps>;

/** How much a note shows, from 0, hidden, to 1. */
function shown(note: Note): number {
  const s = note.show;
  return s === undefined
    ? 1
    : typeof s === "boolean"
      ? s
        ? 1
        : 0
      : Number.isFinite(s)
        ? Math.min(1, Math.max(0, s))
        : 0;
}

/** A note's key: its own, or the name of the part it is about. */
function noteKey(note: Pick<Note, "to" | "key">): string {
  const { node, part } = splitPart(note.to);
  return note.key ?? part ?? node;
}

/** Space left between a leader and what it joins. */
const CLEAR = 0.08;

/** Space kept between two notes, one under the other. */
const SPACING = 0.12;

/** The widest a column grows when not given a width. */
const MAX_WIDTH = 5.5;

export const Notes = component({
  describe:
    'A column of notes beside a figure, each level with the part it is about and joined to it by a straight leader, in the order of the parts. They give the job of each line of an abstract, or the role of each row of a table. notes: [{"to": "page.l2", "text": "Gap: what earlier work leaves open"}], where "to" names a part of a node, or a node. beside: the figure the column stands beside (default: the notes\' nodes); side: "right" or "left"; width: the column\'s width, which full sentences wrap to (default: the room to the frame\'s edge). A note keeps level with its part; where wrapped notes would overlap, the later move down. A note given "show": {"$": "s >= 2"} appears only while that holds, and only the notes showing take room. Each note is keyed by its "to" without the node ("page.l2" is keyed "l2"), or by its "key", so "focus": "notes.l2" lights one, and a step that adds them takes a word per note. Takes no place: it draws where its parts are.',
  props: notesProps,
  nodeProps: ["notes.*.to", "beside"],
  arrivals: (props) => {
    const notes = (props as { notes?: unknown } | undefined)?.notes;
    if (!Array.isArray(notes)) {
      return undefined;
    }
    const keys: string[] = [];
    for (const n of notes as unknown[]) {
      const parsed = keyedSchema.safeParse(n);
      if (!parsed.success) {
        return undefined;
      }
      keys.push(noteKey(parsed.data));
    }
    return keys;
  },
  labels: (p) =>
    Object.fromEntries(p.notes.map((note) => [noteKey(note), [note.to]])),
  render: (p, ctx) => drawNotes(p, ctx),
});

/** A note with the level of its part and the size of its text. */
interface Laid {
  readonly note: Note;
  readonly key: string;
  /** Where the leader starts: the part's edge on the column's side. */
  readonly from: Vec;
  /** Where its first line wants to be, level with the part. */
  readonly want: number;
  readonly height: number;
  readonly line: number;
  /** The top of its text, once the notes are spaced. */
  top: number;
}

function drawNotes(p: NotesProps, ctx: RenderContext): Element[] {
  const right = p.side === "right";
  const ends = p.notes.flatMap((note, i) => {
    const { node, part } = splitPart(note.to);
    const info = ctx.nodeInfo(node);
    if (info === undefined) {
      return [];
    }
    const box = part === undefined ? info.box : info.parts[part];
    const point = part === undefined ? undefined : info.anchors[part];
    if (box === undefined && point === undefined) {
      // The evaluator has already said the name is missing.
      return [];
    }
    return [{ note, i, info, box: box ?? at(point!) }];
  });
  const figure = besideBox(
    p,
    ctx,
    ends.map((e) => e.info.box),
  );
  if (figure === undefined) {
    return [];
  }
  const column = right ? figure.x1 + p.gap : figure.x0 - p.gap;
  const room = right
    ? FRAME.x1 - EDGE_ROOM - column - CLEAR
    : column - CLEAR - (FRAME.x0 + EDGE_ROOM);
  const width = p.width ?? Math.max(1, Math.min(MAX_WIDTH, room));
  const textOf = (note: Note, y: number): TextElement => ({
    kind: "text",
    key: "text",
    text: note.text,
    size: p.size,
    maxWidth: width,
    align: right ? "left" : "right",
    valign: "top",
    at: [right ? column + CLEAR : column - CLEAR, y],
    color: note.color ?? p.color,
  });
  // One line's height, to set a note's first line level with its part.
  const one = ctx.measure({ kind: "text", text: "Mg", size: p.size });
  const line = one.y1 - one.y0;
  const keys = new Set<string>();
  const laid: Laid[] = ends.map(({ note, i, box }) => {
    const key = noteKey(note);
    if (keys.has(key)) {
      throw new RenderError(
        `two notes are keyed "${key}"; give one of them a "key" of its own, such as "${key}2"`,
        `notes[${i}]`,
      );
    }
    keys.add(key);
    const m = ctx.measure(textOf(note, 0));
    const y = (box.y0 + box.y1) / 2;
    return {
      note,
      key,
      from: [right ? box.x1 + CLEAR : box.x0 - CLEAR, y],
      want: y + line / 2,
      height: m.y1 - m.y0,
      line,
      top: y + line / 2,
    };
  });
  // Only the notes that show take room in the column; a hidden one
  // keeps its key at its own level, ready to fade in there.
  laid.sort((a, b) => b.want - a.want);
  space(laid.filter((n) => shown(n.note) > 0));
  const moved = laid.filter(
    (n) => shown(n.note) > 0 && Math.abs(n.top - n.want) > line * 0.75,
  );
  if (moved.length > 0) {
    ctx.warn(
      `${moved.length === 1 ? "the note" : "the notes"} ${moved.map((n) => `"${n.key}"`).join(", ")} ${moved.length === 1 ? "is" : "are"} too tall to sit level with ${moved.length === 1 ? "its part" : "their parts"}, so ${moved.length === 1 ? "it moves" : "they move"} down and ${moved.length === 1 ? "its leader bends" : "their leaders bend"}; give the column a wider "width", a smaller "size", or shorter notes`,
      "notes",
    );
  }
  return laid.map((n): Element => {
    const end: Vec = [column, n.top - n.line / 2];
    const knee = right
      ? Math.max(n.from[0], column - p.gap / 2)
      : Math.min(n.from[0], column + p.gap / 2);
    const level = Math.abs(end[1] - n.from[1]) < 1e-6;
    const opacity = shown(n.note);
    const leader = level
      ? P.polyline([n.from, end])
      : P.polyline([n.from, [knee, n.from[1]], end]);
    return {
      kind: "group",
      key: n.key,
      ...(opacity < 1 ? { opacity } : {}),
      children: [
        {
          kind: "path",
          key: "leader",
          d: leader,
          color: p.line,
          width: 0.025,
          fill: null,
        },
        textOf(n.note, n.top),
      ],
    };
  });
}

/**
 * Moves notes down, in order, until none overlaps the one above; then,
 * if the last runs under the captions, moves the column back up as far
 * as the room above allows.
 */
function space(laid: Laid[]): void {
  laid.sort((a, b) => b.want - a.want);
  let floor = Infinity;
  for (const n of laid) {
    n.top = Math.min(n.want, floor);
    floor = n.top - n.height - SPACING;
  }
  const first = laid[0];
  const last = laid.at(-1);
  const bottom = FRAME.y0 + CAPTION_ROOM;
  if (
    first !== undefined &&
    last !== undefined &&
    last.top - last.height < bottom
  ) {
    const lift = Math.min(
      bottom - (last.top - last.height),
      Math.max(0, FRAME.y1 - EDGE_ROOM - first.top),
    );
    for (const n of laid) {
      n.top += lift;
    }
  }
}

/** The figure the column stands beside. */
function besideBox(
  p: NotesProps,
  ctx: RenderContext,
  own: readonly Box[],
): Box | undefined {
  let box = EMPTY_BOX;
  if (p.beside === undefined) {
    for (const b of own) {
      box = union(box, b);
    }
  } else {
    for (const id of typeof p.beside === "string" ? [p.beside] : p.beside) {
      const info = ctx.nodeInfo(id);
      if (info !== undefined) {
        box = union(box, info.box);
      }
    }
  }
  return isEmpty(box) ? undefined : box;
}

function at(q: Vec): Box {
  return { x0: q[0], y0: q[1], x1: q[0], y1: q[1] };
}
