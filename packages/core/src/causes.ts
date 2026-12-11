/**
 * The cause of a layout warning, when another node made it: a node
 * that grew or moved in the beat and pushed a node placed against it,
 * or took the room a set of labels stood in. A warning names the nodes
 * it sees, the victims; this names the node whose change brought it
 * about, what changed and in which step, so the author fixes the cause
 * rather than nudging the victim.
 *
 * It is said only where it can be traced. A victim is a node that no
 * step has changed since it was placed, which moved all the same
 * without changing its size, and of what it is drawn from, placed
 * against or arranged with, something changed since. A set of labels,
 * which keeps clear of its neighbors, moved off one that came near
 * where it stood, or followed what it labels, never both. The cause is
 * followed back to the node a step changed, or that changed with
 * nothing it depends on changing, as a plot does when a param it reads
 * animates. Anything less certain is left unsaid.
 */

import type {
  Box,
  Folded,
  Frame,
  Issue,
  Library,
  Mark,
  Scene,
  SceneNode,
} from "@vizmode/scene";
import {
  arrangedItems,
  describeStep,
  intersects,
  isEmpty,
  markBox,
  textsOf,
} from "@vizmode/scene";

/** How far a box may shift before it counts as moved. */
const TOUCH = 0.02;

/**
 * How near a neighbor must come to where a set of labels stood to be
 * the one it made room for.
 */
const CROWD = 0.3;

/** How many links a cause is followed through. */
const DEPTH = 4;

/**
 * What was found to change a node since its victim stood still: the
 * node, and what it did, as `grew 0.7 taller in step 4 (animate "r")`.
 */
interface Change {
  readonly node: string;
  readonly did: string;
}

/** Each issue told its cause, to the issue as the lint gave it. */
const untold = new WeakMap<Issue, Issue>();

/**
 * An issue as the lint gave it, before its cause was told: the same
 * warning in two frames is one, whatever moved its node in each.
 */
export function asLinted(issue: Issue): Issue {
  return untold.get(issue) ?? issue;
}

export class Causes {
  readonly #folded: Folded;
  readonly #library: Library;
  readonly #start: Frame | undefined;
  readonly #frameOf: (step: number) => Frame | undefined;

  /**
   * `frameOf` gives the state after a step of the script as drawn,
   * undefined where it was not drawn; `start`, the beat's start.
   */
  constructor(
    folded: Folded,
    library: Library,
    start: Frame | undefined,
    frameOf: (step: number) => Frame | undefined,
  ) {
    this.#folded = folded;
    this.#library = library;
    this.#start = start;
    this.#frameOf = frameOf;
  }

  /**
   * The issues, each warning a node another node pushed told so: what
   * pushed it, and how. `scene` is the state `frame` draws, and `last`
   * the last step of the script it has taken.
   */
  explain(
    issues: readonly Issue[],
    frame: Frame,
    scene: Scene,
    last: number,
  ): Issue[] {
    return issues.map((issue) => {
      if (
        issue.severity !== "warning" ||
        issue.node === undefined ||
        issue.prop !== undefined
      ) {
        return issue;
      }
      const named = [
        issue.node,
        ...[...issue.message.matchAll(/"([^"]+)"/g)].map((m) => m[1]!),
      ].filter(
        (id, k, all) =>
          all.indexOf(id) === k && scene.nodes.some((n) => n.id === id),
      );
      for (const id of named) {
        const said = this.#pushed(id, frame, scene, last);
        if (said !== undefined) {
          const told = { ...issue, message: `${issue.message}; ${said}` };
          untold.set(told, issue);
          return told;
        }
      }
      return issue;
    });
  }

  /** The frame of the state after step `k`, or the start for -1. */
  #at(k: number): Frame | undefined {
    return k < 0 ? this.#start : this.#frameOf(k);
  }

  /** A node as the state after step `k` has it, or the start for -1. */
  #spec(k: number, id: string): SceneNode | undefined {
    const scene = k < 0 ? this.#folded.start : this.#folded.states[k];
    return scene?.nodes.find((n) => n.id === id);
  }

  /**
   * The last step up to `last` that added or changed the node itself,
   * or -1 when none did; undefined when the node is not in the scene
   * then.
   */
  #placedAt(id: string, last: number): number | undefined {
    let now = this.#spec(last, id);
    if (now === undefined) {
      return undefined;
    }
    for (let k = last; k >= 0; k--) {
      const before = this.#spec(k - 1, id);
      if (before === undefined || !same(before, now)) {
        return k;
      }
      now = before;
    }
    return -1;
  }

  /**
   * Why a node the beat left as it was stands elsewhere in `frame` than
   * where it stood, said as a clause; undefined unless it can be traced.
   */
  #pushed(
    id: string,
    frame: Frame,
    scene: Scene,
    last: number,
  ): string | undefined {
    const from = this.#placedAt(id, last);
    const was = from === undefined ? undefined : this.#at(from);
    const spec = scene.nodes.find((n) => n.id === id);
    const before = was?.nodes.get(id)?.box;
    const now = frame.nodes.get(id)?.box;
    if (
      from === undefined ||
      was === undefined ||
      spec === undefined ||
      before === undefined ||
      now === undefined ||
      !same(this.#spec(from, id), spec)
    ) {
      return undefined;
    }
    const keepsClear = this.#library.get(spec.use)?.neighbors === true;
    if (keepsClear) {
      // The same labels, moved: a label that comes or goes as a param
      // shows it moves the others for a reason of its own.
      const said = (f: Frame) =>
        [...elementsOf(id, f).values()]
          .flatMap((e) => (e.text === undefined ? [] : [e.text]))
          .sort()
          .join("\n");
      if (!moved(before, now) || said(was) !== said(frame)) {
        return undefined;
      }
      // Labels follow the drawing they label, and move off a neighbor
      // that comes near where they stood. Where both changed, which
      // moved them is not known, and nothing is said.
      const drawn = this.#dependsOn(id, frame, scene);
      const followed = drawn.filter((d) =>
        moved(was.nodes.get(d)?.box, frame.nodes.get(d)?.box),
      );
      const room = grow(before, CROWD);
      const near = [...frame.nodes]
        .filter(
          ([other, info]) =>
            other !== id &&
            !drawn.includes(other) &&
            intersects(info.box, room) &&
            moved(was.nodes.get(other)?.box, info.box),
        )
        .map(([other]) => other);
      if (followed.length > 0 && near.length > 0) {
        return undefined;
      }
      const causes = this.#roots(
        followed.length > 0 ? followed : near,
        from,
        frame,
        scene,
        last,
        new Set([id]),
      );
      return causes.length === 0
        ? undefined
        : `"${id}" ${followed.length > 0 ? "follows" : "makes room for"} ${list(causes, ", which ")}`;
    }
    const dx = (now.x0 + now.x1 - before.x0 - before.x1) / 2;
    const dy = (now.y0 + now.y1 - before.y0 - before.y1) / 2;
    const resized =
      Math.abs(now.x1 - now.x0 - (before.x1 - before.x0)) > TOUCH ||
      Math.abs(now.y1 - now.y0 - (before.y1 - before.y0)) > TOUCH;
    if (resized || Math.hypot(dx, dy) <= TOUCH) {
      return undefined;
    }
    const causes = this.#roots(
      this.#dependsOn(id, frame, scene).filter((d) =>
        moved(was.nodes.get(d)?.box, frame.nodes.get(d)?.box),
      ),
      from,
      frame,
      scene,
      last,
      new Set([id]),
    );
    return causes.length === 0
      ? undefined
      : `"${id}" moved ${direction(dx, dy)} because ${list(causes, " ")}`;
  }

  /**
   * What changed each of `nodes`, which changed since step `from`: the
   * node itself, when a step changed it or nothing it depends on
   * changed; else what changed that, followed back. Nothing is given
   * for a chain past DEPTH links.
   */
  #roots(
    nodes: readonly string[],
    from: number,
    frame: Frame,
    scene: Scene,
    last: number,
    seen: Set<string>,
    depth = 0,
  ): Change[] {
    const was = this.#at(from)!;
    const out: Change[] = [];
    for (const node of nodes) {
      if (seen.has(node)) {
        continue;
      }
      seen.add(node);
      const own = !same(
        this.#spec(from, node),
        scene.nodes.find((n) => n.id === node),
      );
      const deeper = own
        ? []
        : this.#dependsOn(node, frame, scene).filter((d) =>
            moved(was.nodes.get(d)?.box, frame.nodes.get(d)?.box),
          );
      // Past DEPTH links the chain is not followed, and nothing is
      // claimed for it.
      if (deeper.length > 0 && depth >= DEPTH) {
        continue;
      }
      // Moved by what it depends on: that is the cause, if it can be
      // told, and this node is not.
      if (deeper.length > 0) {
        out.push(
          ...this.#roots(deeper, from, frame, scene, last, seen, depth + 1),
        );
        continue;
      }
      const did = this.#change(node, from, frame, last);
      if (did !== undefined) {
        out.push({ node, did });
      }
    }
    return out;
  }

  /**
   * The nodes whose place a node's depends on: those it is drawn from
   * or placed against, and the layouts that arrange it with the other
   * items they arrange.
   */
  #dependsOn(id: string, frame: Frame, scene: Scene): string[] {
    const out = new Set(frame.drawnFrom?.get(id) ?? []);
    for (const n of scene.nodes) {
      const items = arrangedItems(this.#library.get(n.use), n.props);
      if (items?.includes(id) === true) {
        out.add(n.id);
        for (const item of items) {
          if (typeof item === "string" && item !== id) {
            out.add(item);
          }
        }
        for (const d of frame.drawnFrom?.get(n.id) ?? []) {
          out.add(d);
        }
      }
    }
    out.delete(id);
    return [...out];
  }

  /**
   * How a node changed between the state after step `from` and `frame`,
   * with the steps that changed it: `grew 0.7 taller in step 4 (animate
   * "r")`.
   */
  #change(
    node: string,
    from: number,
    frame: Frame,
    last: number,
  ): string | undefined {
    const was = this.#at(from)!;
    const before = was.nodes.get(node)?.box;
    const now = frame.nodes.get(node)?.box;
    if (now === undefined) {
      return undefined;
    }
    // The steps after `from` in whose states its box changed.
    const steps: number[] = [];
    for (let k = from + 1; k <= last; k++) {
      const a = this.#at(k - 1)?.nodes.get(node)?.box;
      const b = this.#at(k)?.nodes.get(node)?.box;
      if (b !== undefined && (a === undefined || moved(a, b))) {
        steps.push(k);
      }
    }
    const script = this.#folded.script;
    const when =
      steps.length === 0 || steps.length > 2
        ? ""
        : ` in ${steps.map((k) => describeStep(script[k]!, k)).join(" and ")}`;
    if (before === undefined) {
      // The first is the step that added it; any later ones changed it.
      const [added, ...changed] = steps;
      return added === undefined
        ? undefined
        : `was added in ${describeStep(script[added]!, added)}${changed.length === 0 || changed.length > 2 ? "" : ` and changed in ${changed.map((k) => describeStep(script[k]!, k)).join(" and ")}`}`;
    }
    const dw = now.x1 - now.x0 - (before.x1 - before.x0);
    const dh = now.y1 - now.y0 - (before.y1 - before.y0);
    const sizes = [
      ...(Math.abs(dw) > TOUCH
        ? [`${round(Math.abs(dw))} ${dw > 0 ? "wider" : "narrower"}`]
        : []),
      ...(Math.abs(dh) > TOUCH
        ? [`${round(Math.abs(dh))} ${dh > 0 ? "taller" : "shorter"}`]
        : []),
    ];
    if (sizes.length === 0) {
      const dx = (now.x0 + now.x1 - before.x0 - before.x1) / 2;
      const dy = (now.y0 + now.y1 - before.y0 - before.y1) / 2;
      return `moved ${direction(dx, dy)}${when}`;
    }
    const grew = dw > TOUCH || dh > TOUCH ? "grew" : "became";
    const part = outgrown(node, was, frame, before);
    return `${grew} ${sizes.join(" and ")}${when}${part === undefined ? "" : `, ${part}`}`;
  }
}

/**
 * The words of a node that went past its old box as it grew, said as a
 * clause: `its text "real value" now 0.7 below its old box`. The rest
 * of the drawing tells where the old box went: most of the elements
 * the node draws in both frames keep their size and shift alike, as a
 * plot's axes and ticks shift when a label of it grows its box and its
 * place moves it. Undefined unless that holds and some text went past.
 */
function outgrown(
  node: string,
  was: Frame,
  now: Frame,
  box: Box,
): string | undefined {
  const before = elementsOf(node, was);
  const after = elementsOf(node, now);
  // Each element kept in both, at its own size, votes for its shift.
  const shifts: [number, number][] = [];
  for (const [key, b] of before) {
    const a = after.get(key);
    if (
      a !== undefined &&
      Math.abs(a.box.x1 - a.box.x0 - (b.box.x1 - b.box.x0)) < TOUCH &&
      Math.abs(a.box.y1 - a.box.y0 - (b.box.y1 - b.box.y0)) < TOUCH
    ) {
      shifts.push([a.box.x0 - b.box.x0, a.box.y0 - b.box.y0]);
    }
  }
  const agree = (s: [number, number], t: [number, number]) =>
    Math.abs(s[0] - t[0]) < TOUCH && Math.abs(s[1] - t[1]) < TOUCH;
  const shift = shifts.find(
    (s) => shifts.filter((t) => agree(s, t)).length * 2 > before.size,
  );
  if (shift === undefined || shifts.length < 2) {
    return undefined;
  }
  const old = {
    x0: box.x0 + shift[0],
    y0: box.y0 + shift[1],
    x1: box.x1 + shift[0],
    y1: box.y1 + shift[1],
  };
  let worst: { text: string; side: string; by: number } | undefined;
  for (const [key, { box: b, text }] of after) {
    const kept = before.get(key);
    if (
      text === undefined ||
      (kept !== undefined &&
        agree([b.x0 - kept.box.x0, b.y0 - kept.box.y0], shift))
    ) {
      continue;
    }
    for (const [side, by] of [
      ["left of", old.x0 - b.x0],
      ["right of", b.x1 - old.x1],
      ["below", old.y0 - b.y0],
      ["above", b.y1 - old.y1],
    ] as const) {
      if (by > TOUCH && (worst === undefined || by > worst.by)) {
        worst = { text, side, by };
      }
    }
  }
  return worst === undefined
    ? undefined
    : `its text "${worst.text}" now ${round(worst.by)} ${worst.side} its old box`;
}

/**
 * A node's elements as drawn: each text as one, by the key its glyphs
 * share, with what it says, and each other mark on its own.
 */
function elementsOf(
  node: string,
  frame: Frame,
): Map<string, { box: Box; text?: string }> {
  const out = new Map<string, { box: Box; text?: string }>();
  const own = frame.marks.filter((m) => m.node === node && paints(m));
  for (const m of own) {
    if (m.glyph === undefined && !isEmpty(markBox(m))) {
      out.set(m.key, { box: markBox(m) });
    }
  }
  for (const { key, text, box } of textsOf(own)) {
    out.set(key, { box, text });
  }
  return out;
}

/** Whether a mark puts paint on screen. */
function paints(m: Mark): boolean {
  return (
    m.halo !== true &&
    m.opacity > 0.05 &&
    ((m.fill !== null && m.fill[3] > 0) ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0))
  );
}

/** Whether two specs of a node are the same; two absent ones are. */
function same(a: SceneNode | undefined, b: SceneNode | undefined): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Whether a box is new or moved from where it was, past TOUCH. */
function moved(before: Box | undefined, now: Box | undefined): boolean {
  if (now === undefined) {
    return false;
  }
  return (
    before === undefined ||
    Math.abs(now.x0 - before.x0) > TOUCH ||
    Math.abs(now.y0 - before.y0) > TOUCH ||
    Math.abs(now.x1 - before.x1) > TOUCH ||
    Math.abs(now.y1 - before.y1) > TOUCH
  );
}

function grow(b: Box, d: number): Box {
  return { x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d };
}

/** A shift said in words: "0.7 up", "0.5 left and 0.3 down". */
function direction(dx: number, dy: number): string {
  const parts = [
    ...(Math.abs(dx) > TOUCH
      ? [`${round(Math.abs(dx))} ${dx > 0 ? "right" : "left"}`]
      : []),
    ...(Math.abs(dy) > TOUCH
      ? [`${round(Math.abs(dy))} ${dy > 0 ? "up" : "down"}`]
      : []),
  ];
  return parts.join(" and ");
}

/**
 * Changes said as a clause, at most two of them, each its node and,
 * after `joint`, what it did: `"plot" grew 0.7 taller`.
 */
function list(changes: readonly Change[], joint: string): string {
  return changes
    .slice(0, 2)
    .map((c) => `"${c.node}"${joint}${c.did}`)
    .join(", and ");
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}
