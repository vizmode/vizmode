/**
 * Beats: the unit of change, written as a script.
 *
 * A beat's script interleaves narration lines with changes to the
 * scene. Folding a beat over a scene applies its changes in order and
 * gives the state after every step. Timing stays symbolic: a change
 * attaches to a line, a word of it, or the change before it. The
 * runtime turns that into seconds once the narration's real timing is
 * known, and never before.
 */

import type { Library } from "./component.ts";
import { arrangedItems } from "./component.ts";
import type {
  OrbitDef,
  DragDef,
  ClickDef,
  CameraDef,
  ParamDef,
  Place,
  PropValue,
  Scene,
  SceneNode,
} from "./scene.ts";
import { suggest } from "./evaluate.ts";
import type { PlaySpec } from "./sound.ts";
import { SoundError, resolvePlay } from "./sound.ts";
import { STANDARD_COMPONENTS } from "./std.ts";
import {
  ID_PATTERN,
  clockRefusal,
  derivedRefusal,
  isClock,
  isDerived,
  placeTargets,
  splitPart,
} from "./scene.ts";

/** How a change eases in and out. */
export type Ease = "smooth" | "linear" | "in" | "out" | "snap";

/** How an added node appears, or a removed one leaves. */
export type Entrance = "fade" | "draw" | "grow" | "write" | "none";

/** When a change starts and how long it runs, without seconds. */
export interface Timing {
  /**
   * Where in the current line the change starts: a word of the line
   * (`"gap"`, or `"gap#2"` for its second occurrence), `"start"`,
   * `"end"`, or `"after"` the previous change ends. A word of another
   * line is written `"l2:gap"`. Defaults to the start of the line.
   *
   * A change to a list of nodes may give one word per node instead,
   * and they then arrive one by one, each on its own word.
   */
  readonly at?: string | readonly string[];
  /**
   * How long it runs: `"line"` to the end of the line, or a word of the
   * line to end with that word. Defaults to a short, natural duration.
   */
  readonly over?: string;
  readonly ease?: Ease;
  /** For adds and removes. Defaults to "write" for text, "draw" for strokes. */
  readonly style?: Entrance;
  /** Spreads a change to a list of nodes so they go one after another. */
  readonly stagger?: boolean;
}

export interface SayStep {
  /** One line of narration: a sentence or two, spoken as written. */
  readonly say: string;
  /** Names the line, for references from other lines. Defaults to l1, l2, … */
  readonly id?: string;
}

export interface AddStep extends Timing {
  readonly add: SceneNode | readonly SceneNode[];
  /**
   * A layout to append the added nodes to, in the order given: a Row,
   * Column, Group or Graph grows by them in the same step, making room
   * as they arrive.
   */
  readonly into?: string;
  /** For a Graph named by `into`: edges to add with the nodes. */
  readonly edges?: readonly PropValue[];
}

export interface SetStep extends Timing {
  /** The node, or nodes, to change. */
  readonly set: string | readonly string[];
  /** Props to replace. A prop set to null is removed. */
  readonly props?: Readonly<Record<string, PropValue>>;
  /** Replaces the node's placement. Null removes it. */
  readonly place?: Place | readonly Place[] | null;
  /** Swaps the component, keeping the node's identity. */
  readonly use?: string;
  readonly z?: number;
  readonly opacity?: number;
  /** Tilts the node, in degrees; the change turns it there. */
  readonly rotate?: number;
  /** Makes the node draggable, or with null, no longer. */
  readonly drag?: DragDef | null;
  /** Makes the node orbitable, or with null, no longer. */
  readonly orbit?: OrbitDef | null;
  /** Makes the node clickable, or with null, no longer. */
  readonly click?: ClickDef | null;
  readonly fixed?: boolean;
  /** Declares the node it is drawn inside, or with null, none. */
  readonly within?: string | null;
  /** Marks the node as background texture, or with false, as content. */
  readonly backdrop?: boolean;
  /**
   * How the node travels to its new place: "arc" hops over, and a list
   * of names takes it along them in order, connectors and arrows along
   * their shafts, other nodes and parts through their centers. Straight
   * across by default.
   */
  readonly via?: "arc" | readonly string[];
}

export interface RemoveStep extends Timing {
  readonly remove: string | readonly string[];
}

export interface AnimateStep extends Timing {
  /** A param to move. Everything that reads it moves with it. */
  readonly animate: string;
  readonly to: number | boolean;
}

export interface CameraStep extends Timing {
  readonly camera: CameraDef;
}

/**
 * Dims every node but these, until the focus changes; null shows all.
 * A name may be a part of a node, "nucleus.nucleolus", which dims the
 * rest of its node too.
 */
export interface FocusStep extends Timing {
  readonly focus: string | readonly string[] | null;
}

/**
 * Swells the nodes, or parts of them ("nucleus.nucleolus"), and lets
 * them settle: "this one". Changes nothing.
 */
export interface PulseStep extends Timing {
  readonly pulse: string | readonly string[];
}

/**
 * Sends a packet along connectors or arrows, in order: a request walking
 * through a diagram. A name may be any other node, or a part of one,
 * which the packet passes through, so it can travel between parts with
 * no arrows drawn. Changes nothing.
 */
export interface FlowStep extends Timing {
  readonly flow: string | readonly string[];
  readonly color?: string;
  /** A node whose drawing travels in place of the packet. */
  readonly shape?: string;
}

/**
 * Plays notes: a chord at once, or, given a word per note or "stagger",
 * a sequence, each note on its word. Each note may pulse a node as it
 * sounds. Changes nothing in the picture.
 */
export interface PlayStep extends Timing {
  readonly play: PlaySpec;
}

export type ChangeStep =
  | AddStep
  | SetStep
  | RemoveStep
  | AnimateStep
  | CameraStep
  | FocusStep
  | PulseStep
  | FlowStep
  | PlayStep;
export type Step = SayStep | ChangeStep;

/** How a beat that opens a new scene gets there. */
export interface SceneOpening {
  readonly name: string;
  /** How the previous scene gives way, when playing straight through. */
  readonly transition?: "fade" | "slide" | "zoom" | "cut";
  /**
   * Text across the top of the new scene: the title node of the scene
   * being left, carried with its text changed, or a new one.
   */
  readonly title?: string;
  /** Nodes that cross into the new scene, keeping their identity. */
  readonly carry?: readonly string[];
}

export interface Beat {
  /** New or changed components: name to TypeScript source. */
  readonly library?: Readonly<Record<string, string>>;
  /** Present when this beat opens a new scene. */
  readonly scene?: SceneOpening;
  /** Params to declare or change. Null removes one. */
  readonly params?: Readonly<Record<string, ParamDef | null>>;
  readonly script: readonly Step[];
}

/** One narration line, as the scheduler sees it. */
export interface Line {
  readonly id: string;
  readonly text: string;
  /** The line's words, lower-cased, with their character offsets. */
  readonly words: readonly Word[];
}

export interface Word {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** Where a change starts. */
export type Anchor =
  | { readonly kind: "beat-start" }
  | { readonly kind: "line-start"; readonly line: string }
  | { readonly kind: "line-end"; readonly line: string }
  | { readonly kind: "word"; readonly line: string; readonly word: number }
  | { readonly kind: "after"; readonly step: number };

/** How long a change runs. */
export type Span =
  | { readonly kind: "default" }
  | { readonly kind: "line"; readonly line: string }
  | { readonly kind: "word"; readonly line: string; readonly word: number };

/** A change with its timing resolved to lines and words. */
export interface Cue {
  /** The step's index in the script. */
  readonly step: number;
  /** The line the change belongs to, or null before the first line. */
  readonly line: string | null;
  readonly start: Anchor;
  readonly span: Span;
  readonly ease: Ease;
  readonly style: Entrance | undefined;
  /** Present when the change goes over its items one after another. */
  readonly stagger: Stagger | null;
  /** The nodes the change touches; empty for a param or the camera. */
  readonly nodes: readonly string[];
  readonly param?: string;
  readonly camera?: boolean;
  /** A play step: its items are notes, which sound until the next begins. */
  readonly play?: boolean;
}

/**
 * A change that goes over its items one after another: nodes added,
 * set or removed, or names pulsed. A layout among them arrives with the
 * first item, since what shows is the items it lays out, and they
 * arrive on their own.
 */
export interface Stagger {
  /**
   * The step's names in the order they go, each group ending with the
   * item that takes a word: a layout comes with the first, and a layout's
   * own drawing for an item, or a connector, with the item it reaches.
   */
  readonly items: readonly (readonly string[])[];
  /** The names that take no word, for messages. */
  readonly riders?: readonly string[];
  /** Where each item starts, when "at" gives a word per item. */
  readonly starts?: readonly Anchor[];
}

/** A problem with a beat, written for its author. */
export interface BeatIssue {
  readonly step?: number;
  readonly message: string;
}

/** What folding a beat over a scene produced. */
export interface Folded {
  /** The beat's script, which `states` follows step by step. */
  readonly script: readonly Step[];
  /** The scene the beat starts from: after a scene cut and param changes. */
  readonly start: Scene;
  /** The scene after each step. Narration steps repeat the state before them. */
  readonly states: readonly Scene[];
  /** The scene at the end of the beat. */
  readonly end: Scene;
  readonly lines: readonly Line[];
  readonly cues: readonly Cue[];
  readonly issues: readonly BeatIssue[];
  /** What folding found that leaves the beat valid but likely wrong. */
  readonly warnings?: readonly BeatIssue[];
}

/**
 * Splits a line into words for anchoring:
 * letters and digits, with ' and - inside.
 */
export function wordsOf(text: string): Word[] {
  const out: Word[] = [];
  // Identifiers stay whole: scene_beat, Session.submit, evaluate.ts.
  for (const m of text.matchAll(/[\p{L}\p{N}_]+(?:['’._-][\p{L}\p{N}_]+)*/gu)) {
    out.push({
      text: m[0].toLowerCase(),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return out;
}

export function isSay(step: Step): step is SayStep {
  return "say" in step;
}

/** A short description of a step for messages: `step 3 (set "ball")`. */
export function describeStep(step: Step, index: number): string {
  const n = `step ${index + 1}`;
  if ("say" in step) {
    return `${n} (say)`;
  }
  if ("add" in step) {
    const ids = asList(step.add).map((node) => `"${node.id}"`);
    return `${n} (add ${ids.join(", ")})`;
  }
  if ("set" in step) {
    return `${n} (set ${asList(step.set)
      .map((id) => `"${id}"`)
      .join(", ")})`;
  }
  if ("remove" in step) {
    return `${n} (remove ${asList(step.remove)
      .map((id) => `"${id}"`)
      .join(", ")})`;
  }
  if ("animate" in step) {
    return `${n} (animate "${step.animate}")`;
  }
  if ("focus" in step) {
    return `${n} (focus${
      step.focus === null
        ? ""
        : ` ${asList(step.focus)
            .map((id) => `"${id}"`)
            .join(", ")}`
    })`;
  }
  if ("pulse" in step) {
    return `${n} (pulse ${asList(step.pulse)
      .map((id) => `"${id}"`)
      .join(", ")})`;
  }
  if ("flow" in step) {
    return `${n} (flow ${asList(step.flow)
      .map((id) => `"${id}"`)
      .join(", ")})`;
  }
  if ("play" in step) {
    const notes = (step.play as { notes?: unknown } | null)?.notes;
    const list = Array.isArray(notes) ? notes : [notes];
    return `${n} (play ${list
      .map((x) => (Array.isArray(x) ? x.join("+") : String(x)))
      .join(", ")})`;
  }
  return `${n} (camera)`;
}

function asList<T>(v: T | readonly T[]): readonly T[] {
  return Array.isArray(v) ? (v as readonly T[]) : [v as T];
}

/**
 * Applies a beat's opening:
 * a new scene keeps only carried nodes and the params.
 * Carrying a layout carries the nodes it arranges, and theirs in turn,
 * since a Row without its items has nothing to lay out. `library` says
 * which components are layouts.
 */
export function openScene(
  prev: Scene,
  opening: SceneOpening | undefined,
  issues: BeatIssue[],
  library: Library = STANDARD_COMPONENTS,
): Scene {
  if (opening === undefined) {
    return prev;
  }
  const carried: SceneNode[] = [];
  const seen = new Set<string>();
  const carry = (node: SceneNode): void => {
    if (seen.has(node.id)) {
      return;
    }
    seen.add(node.id);
    carried.push(node);
    const items = arrangedItems(library.get(node.use), node.props);
    for (const item of items ?? []) {
      const found = prev.nodes.find((n) => n.id === item);
      if (found !== undefined) {
        carry(found);
      }
    }
  };
  for (const id of opening.carry ?? []) {
    const node = prev.nodes.find((n) => n.id === id);
    if (node === undefined) {
      issues.push({
        message: `scene: carry names "${id}", which is not in the scene being left`,
      });
    } else {
      carry(node);
    }
  }
  if (opening.title !== undefined) {
    const title = sceneTitle(prev, opening.title, issues);
    if (title !== null) {
      const at = carried.findIndex((n) => n.id === title.id);
      if (at >= 0) {
        carried[at] = title;
      } else {
        carried.push(title);
      }
    }
  }
  // A carried node keeps its placement only if what it is placed against crossed too.
  const kept = new Set(carried.map((n) => n.id));
  const nodes = carried.map((n) => {
    const places = n.place === undefined ? [] : asList(n.place);
    const ok = places.every((p) =>
      placeTargets(p).every((r) => kept.has(r.split(".")[0]!)),
    );
    return ok ? n : withoutPlace(n);
  });
  return { name: opening.name, nodes, params: prev.params, camera: {} };
}

/** The id of the node a scene's "title" opens it with. */
export const TITLE = "title";

/**
 * The node a scene's "title" opens it with: the title of the scene
 * being left, carried across the cut with its text changed, so it stays
 * where it was, in the style it was given, and its words morph; or, in
 * the first scene to have one, a title across the top. It is fixed, so
 * a camera move leaves it in place, and drawn over the scene's other
 * nodes.
 */
function sceneTitle(
  prev: Scene,
  text: unknown,
  issues: BeatIssue[],
): SceneNode | null {
  if (typeof text !== "string") {
    issues.push({
      message: `scene: "title" is the text across the top of the new scene, such as "title": "2. The bound"`,
    });
    return null;
  }
  const had = prev.nodes.find((n) => n.id === TITLE);
  if (had === undefined) {
    return {
      id: TITLE,
      use: "Text",
      props: { text, size: 0.5, weight: "semibold" },
      place: { at: "top", margin: 0.35 },
      fixed: true,
      z: 1,
    };
  }
  if (had.use !== "Text") {
    issues.push({
      message: `scene: "title" opens the scene with a Text node "${TITLE}", but the scene being left has a ${had.use} by that id; rename that node, or leave "title" out and carry it`,
    });
    return null;
  }
  return { ...had, props: { ...had.props, text } };
}

function withoutPlace(n: SceneNode): SceneNode {
  const { place: _place, ...rest } = n;
  return rest;
}

/**
 * Folds a beat over the scene it starts from. Structural problems (an
 * unknown node, a duplicate id, a word that is not in its line) become
 * issues naming the step; the step is skipped and folding goes on, so
 * one pass reports every problem.
 *
 * `library` says which nodes are layouts. A staggered change brings a
 * layout in with its first item rather than giving it a turn of its
 * own, so without the library a beat that staggers a layout's items
 * does not fold as it was committed.
 */
export function foldBeat(
  prev: Scene,
  beat: Beat,
  library: Library = STANDARD_COMPONENTS,
): Folded {
  const issues: BeatIssue[] = [];
  let scene = openScene(prev, beat.scene, issues, library);
  if (beat.params !== undefined) {
    const params: Record<string, ParamDef> = { ...scene.params };
    for (const [name, def] of Object.entries(beat.params)) {
      if (!ID_PATTERN.test(name)) {
        issues.push({
          message: `params: "${name}" is not a valid name; use letters, digits and _`,
        });
      } else if (def === null) {
        delete params[name];
      } else {
        params[name] = def;
      }
    }
    scene = { ...scene, params };
  }
  const start = scene;
  const lines: Line[] = [];
  const lineIds = new Set<string>();
  // Where each node is added, so that a step naming a node before the
  // step that adds it can say which step that is.
  const adds: { step: number; id: string }[] = [];
  // Collect lines first, so a change may anchor to a later line by id.
  beat.script.forEach((step, i) => {
    if (isSay(step)) {
      const id = step.id ?? `l${lines.length + 1}`;
      if (lineIds.has(id)) {
        issues.push({
          step: i,
          message: `${describeStep(step, i)}: line id "${id}" is used twice`,
        });
      }
      lineIds.add(id);
      lines.push({ id, text: step.say, words: wordsOf(step.say) });
    } else if ("add" in step) {
      for (const node of asList(step.add)) {
        if (typeof node === "object" && node !== null) {
          adds.push({ step: i, id: node.id });
        }
      }
    }
  });
  const lineById = new Map(lines.map((l) => [l.id, l]));

  const states: Scene[] = [];
  const cues: Cue[] = [];
  // Nodes that failed steps would have added.
  const lost = new Set<string>();
  // Items whose layout a step removed, with the layout and the step.
  const leftBy = new Map<string, { layout: string; step: number }>();
  let current: Line | null = null;
  let lineCount = 0;
  let previousChange: number | null = null;
  beat.script.forEach((step, i) => {
    if (isSay(step)) {
      current = lines[lineCount++]!;
      states.push(scene);
      return;
    }
    const where = describeStep(step, i);
    const report = (err: unknown) => {
      const missing = err instanceof BeatError ? err.missing : undefined;
      // A node that an earlier, failed step would have added is missing
      // only because of that failure, which is already reported.
      if (missing !== undefined && lost.has(missing)) {
        return;
      }
      const later =
        missing !== undefined
          ? adds.find((a) => a.step > i && a.id === missing)
          : undefined;
      const message =
        later !== undefined
          ? `there is no node "${later.id}" yet: ${describeStep(beat.script[later.step]!, later.step)} adds it, later in this beat. Move this step after that one`
          : err instanceof BeatError
            ? err.message
            : String(err);
      issues.push({ step: i, message: `${where}: ${message}` });
    };
    let next: ReturnType<typeof applyChange>;
    try {
      next = applyChange(scene, step, library);
    } catch (err) {
      report(err);
      if ("add" in step) {
        for (const node of asList(step.add)) {
          if (
            typeof node?.id === "string" &&
            !scene.nodes.some((n) => n.id === node.id)
          ) {
            lost.add(node.id);
          }
        }
      }
      states.push(scene);
      return;
    }
    // A node as the step leaves it, or, for one it removes, as it was.
    const nodeOf = (id: string) =>
      next.scene.nodes.find((n) => n.id === id) ??
      scene.nodes.find((n) => n.id === id);
    try {
      const cue = cueFor(
        step,
        i,
        current,
        previousChange,
        lineById,
        (id) => memberOf(nodeOf(id), library),
        () => arrivalsOf(step, scene, next.scene, library),
      );
      cues.push({ ...cue, nodes: next.nodes });
      previousChange = i;
    } catch (err) {
      // Its timing is wrong, but what it changes is sound: the steps
      // after it go on from the scene it makes, so they do not report
      // its nodes missing as errors of their own.
      report(err);
    }
    if ("remove" in step) {
      const named = asList(step.remove);
      for (const layout of named) {
        for (const item of itemsOf(scene, layout, library)) {
          if (!named.includes(item)) {
            leftBy.set(item, { layout, step: i });
          }
        }
      }
    }
    scene = next.scene;
    states.push(scene);
  });
  return {
    script: beat.script,
    start,
    states,
    end: scene,
    lines,
    cues,
    issues,
    warnings: leftBehind(scene, leftBy, beat.script, library),
  };
}

/** The ids a layout node lists as its items, or none for other nodes. */
function itemsOf(scene: Scene, id: string, library: Library): string[] {
  const node = scene.nodes.find((n) => n.id === id);
  const items =
    node === undefined
      ? undefined
      : arrangedItems(library.get(node.use), node.props);
  return (items ?? []).filter((x): x is string => typeof x === "string");
}

/**
 * Warnings for the items of removed layouts that the beat leaves with
 * no place: a layout's items have none of their own, so each falls to
 * where its component draws it, on top of the others. Removing a
 * layout does not take its items with it, because they are nodes of
 * their own: a session removed a kit's Row to take one tool out of it
 * and place it on its own. But an item still left without a place at
 * the beat's end is a broken picture, which the overlap lint reports
 * without its cause; this names the cause and the fix.
 */
function leftBehind(
  end: Scene,
  leftBy: ReadonlyMap<string, { layout: string; step: number }>,
  script: readonly Step[],
  library: Library,
): BeatIssue[] {
  const arranged = new Set(
    end.nodes.flatMap((n) => itemsOf(end, n.id, library)),
  );
  const byStep = new Map<number, { layout: string; items: string[] }[]>();
  for (const [item, { layout, step }] of leftBy) {
    const node = end.nodes.find((n) => n.id === item);
    if (node === undefined || node.place !== undefined || arranged.has(item)) {
      continue;
    }
    const at = byStep.get(step) ?? [];
    const group = at.find((g) => g.layout === layout);
    if (group === undefined) {
      at.push({ layout, items: [item] });
    } else {
      group.items.push(item);
    }
    byStep.set(step, at);
  }
  const quoted = (ids: readonly string[]) =>
    ids.map((id) => `"${id}"`).join(", ");
  return [...byStep].flatMap(([step, groups]) =>
    groups.map(({ layout, items }) => {
      const removed = asList((script[step] as RemoveStep).remove);
      return {
        step,
        message: `${describeStep(script[step]!, step)}: removing the layout "${layout}" leaves ${items.length === 1 ? "its item" : "its items"} ${quoted(items)} with no place of ${items.length === 1 ? "its" : "their"} own, so ${items.length === 1 ? "it falls" : "they fall"} where ${items.length === 1 ? "its component draws it" : "their components draw them, onto one another"}; remove ${items.length === 1 ? "it" : "them"} too, {"remove": ${JSON.stringify([...removed, ...items])}}, or give ${items.length === 1 ? "it" : "each"} a "place"`,
      };
    }),
  );
}

/** A structural problem with a step. */
export class BeatError extends Error {
  /** The node the step names that the scene lacks, when that is the problem. */
  readonly missing: string | undefined;

  constructor(message: string, missing?: string) {
    super(message);
    this.name = "BeatError";
    this.missing = missing;
  }
}

/**
 * A step applied to a scene: the scene it makes, and the nodes it
 * touches. `library` says which nodes are layouts, for an add "into"
 * one.
 */
export function applyChange(
  scene: Scene,
  step: ChangeStep,
  library: Library = STANDARD_COMPONENTS,
): { scene: Scene; nodes: string[] } {
  const ids = new Set(scene.nodes.map((n) => n.id));
  if ("add" in step) {
    const added = asList(step.add);
    let nodes = [...scene.nodes];
    for (const node of added) {
      if (
        typeof node !== "object" ||
        node === null ||
        typeof node.id !== "string"
      ) {
        throw new BeatError(
          `add needs nodes like {"id": "ball", "use": "Dot", "props": {…}}`,
        );
      }
      if (!ID_PATTERN.test(node.id)) {
        throw new BeatError(
          `"${node.id}" is not a valid id; use letters, digits, _ and -, starting with a letter`,
        );
      }
      if (ids.has(node.id)) {
        throw new BeatError(
          `there is already a node "${node.id}"; use set to change it`,
        );
      }
      if (typeof node.use !== "string") {
        throw new BeatError(
          `node "${node.id}" needs "use": the name of a component`,
        );
      }
      ids.add(node.id);
      nodes.push(node);
    }
    const names = added.map((n) => n.id);
    if (step.into !== undefined || step.edges !== undefined) {
      const layout = addInto(scene, step, names, library);
      nodes = nodes.map((n) => (n.id === layout.id ? layout : n));
      return { scene: { ...scene, nodes }, nodes: [...names, layout.id] };
    }
    return { scene: { ...scene, nodes }, nodes: names };
  }
  if ("set" in step) {
    const targets = asList(step.set);
    for (const id of targets) {
      if (!ids.has(id)) {
        throw new BeatError(
          `there is no node "${id}"${addHint(scene, id)}`,
          id,
        );
      }
    }
    if (step.via !== undefined) {
      checkVia(step, ids);
    }
    const nodes = scene.nodes.map((n) =>
      targets.includes(n.id) ? setNode(n, step) : n,
    );
    return { scene: { ...scene, nodes }, nodes: [...targets] };
  }
  if ("remove" in step) {
    const targets = asList(step.remove);
    for (const id of targets) {
      if (!ids.has(id)) {
        throw new BeatError(
          `there is no node "${id}" to remove${suggest(id, [...ids])}`,
          id,
        );
      }
    }
    return {
      scene: {
        ...scene,
        nodes: scene.nodes.filter((n) => !targets.includes(n.id)),
      },
      nodes: [...targets],
    };
  }
  if ("animate" in step) {
    const def = scene.params[step.animate];
    if (def === undefined) {
      throw new BeatError(
        `there is no param "${step.animate}"; declare it in the beat's "params" first`,
      );
    }
    if (isDerived(def)) {
      throw new BeatError(derivedRefusal(step.animate, def, "animate"));
    }
    if (isClock(def)) {
      throw new BeatError(clockRefusal(step.animate, "animate"));
    }
    if (typeof def.value !== typeof step.to) {
      throw new BeatError(
        `param "${step.animate}" is a ${typeof def.value}, but "to" is ${JSON.stringify(step.to)}`,
      );
    }
    return {
      scene: {
        ...scene,
        params: { ...scene.params, [step.animate]: { ...def, value: step.to } },
      },
      nodes: [],
    };
  }
  if ("camera" in step) {
    return { scene: { ...scene, camera: step.camera }, nodes: [] };
  }
  // Names a part of a node may be given, "nucleus.nucleolus": the node
  // must be here, and evaluating says whether the part is.
  const known = (list: readonly string[], verb: string, parts: boolean) => {
    for (const name of list) {
      const { node: id, part } = splitPart(name);
      if (!ids.has(id)) {
        throw new BeatError(
          `there is no node "${id}" to ${verb}${suggest(id, [...ids])}`,
          id,
        );
      }
      if (part !== undefined && !parts) {
        throw new BeatError(
          `"${name}" names a part of "${id}"; ${verb} takes whole nodes`,
        );
      }
    }
  };
  if ("focus" in step) {
    // Every node may change how it is shown, so all of them take the cue.
    const all = scene.nodes.map((n) => n.id);
    if (step.focus === null) {
      const { focus: _, ...rest } = scene;
      return { scene: rest, nodes: all };
    }
    const list = asList(step.focus);
    known(list, "focus on", true);
    return { scene: { ...scene, focus: list }, nodes: all };
  }
  if ("pulse" in step) {
    const list = asList(step.pulse);
    known(list, "pulse", true);
    return {
      scene,
      nodes: [...new Set(list.map((name) => splitPart(name).node))],
    };
  }
  if ("flow" in step) {
    const list = asList(step.flow);
    known(list, "send a flow along", true);
    if (step.shape !== undefined) {
      if (!ids.has(step.shape)) {
        throw new BeatError(
          `flow carries "shape" "${step.shape}", but there is no such node${suggest(step.shape, [...ids])}; add the node whose drawing should travel, then name it`,
          step.shape,
        );
      }
      if (list.some((name) => splitPart(name).node === step.shape)) {
        throw new BeatError(
          `flow carries "${step.shape}" along a route that names it; the shape is what travels, so name only where it goes`,
        );
      }
    }
    return { scene, nodes: [] };
  }
  if ("play" in step) {
    const play = playOf(step);
    const names = [...new Set(play.pulses.flat())];
    known(names, "pulse", true);
    return {
      scene,
      nodes: [...new Set(names.map((name) => splitPart(name).node))],
    };
  }
  throw new BeatError(
    `is not a step this format knows; use say, add, set, remove, animate, camera, focus, pulse, flow or play`,
  );
}

/** A play step's notes resolved, or a BeatError saying what is wrong. */
export function playOf(step: PlayStep): ReturnType<typeof resolvePlay> {
  try {
    return resolvePlay(step.play);
  } catch (err) {
    if (err instanceof SoundError) {
      throw new BeatError(`play: ${err.message}`);
    }
    throw err;
  }
}

/**
 * The layout an add names with "into", with the added nodes appended
 * to its items, and for a Graph, the step's edges to its edges. Growing
 * a layout by one item a line otherwise takes an add and a set of the
 * whole list each time, the two timed alike, or the new node arrives
 * at no place and flies in from there.
 */
function addInto(
  scene: Scene,
  step: AddStep,
  added: readonly string[],
  library: Library,
): SceneNode {
  const into = step.into;
  if (into === undefined) {
    throw new BeatError(
      `"edges" adds edges to the Graph the nodes go into; name it with "into": {"add": …, "into": "cfg", "edges": ["bb2->bb4"]}`,
    );
  }
  if (typeof into !== "string") {
    throw new BeatError(
      `"into" names the layout to add the nodes to, by id, such as "into": "steps"`,
    );
  }
  // "levels.low" names a part of a layout that lists its items in
  // parts, as Tiers lists them by level.
  const { node: id, part } = splitPart(into);
  if (added.includes(id)) {
    throw new BeatError(
      `"into" names "${id}", which this step adds; list the nodes it holds in its own props instead`,
    );
  }
  const layout = scene.nodes.find((n) => n.id === id);
  if (layout === undefined) {
    throw new BeatError(
      `"into" names "${id}", but there is no such node${suggest(
        id,
        scene.nodes.map((n) => n.id),
      )}`,
      id,
    );
  }
  const comp = library.get(layout.use);
  const prop = comp?.arranges;
  const layouts = [...library]
    .filter(([, c]) => c.arranges !== undefined)
    .map(([name]) => name);
  if (prop === undefined) {
    throw new BeatError(
      `"into" names "${id}", a ${layout.use}, which lays nothing out; name a layout to grow: ${layouts.join(", ")}`,
    );
  }
  const parts = Object.keys(comp?.itemGroups?.(layout.props) ?? {});
  if (prop.includes(".") || part !== undefined) {
    if (comp?.addTo === undefined) {
      throw new BeatError(
        `"into" names "${into}", but a ${layout.use} keeps its items in one list; name the layout alone, "into": "${id}"`,
      );
    }
    if (part === undefined) {
      throw new BeatError(
        `a ${layout.use} lists its items in parts; name the one to add to, such as "into": "${id}.${parts[0] ?? "…"}"`,
      );
    }
    const grown = comp.addTo(layout.props ?? {}, part, added);
    if (typeof grown === "string") {
      throw new BeatError(`"into" names "${into}": ${grown}`);
    }
    if (step.edges !== undefined) {
      throw new BeatError(
        `"edges" adds edges to a Graph, but "${id}" is a ${layout.use}; leave "edges" out`,
      );
    }
    return { ...layout, props: grown };
  }
  const items = layout.props?.[prop];
  if (items !== undefined && !Array.isArray(items)) {
    throw new BeatError(
      `"into" adds to the "${prop}" of "${into}", which is not a list of node ids`,
    );
  }
  let props: Record<string, PropValue> = {
    ...layout.props,
    [prop]: [...((items ?? []) as readonly PropValue[]), ...added],
  };
  if (step.edges !== undefined) {
    const edges = layout.props?.edges;
    if (comp?.structure?.includes("edges") !== true) {
      throw new BeatError(
        `"edges" adds edges to a Graph, but "${into}" is a ${layout.use}; leave "edges" out`,
      );
    }
    if (!Array.isArray(step.edges)) {
      throw new BeatError(
        `"edges" is a list of edges, such as ["bb2->bb4", {"from": "bb2", "to": "bb5", "label": "Err"}]`,
      );
    }
    if (edges !== undefined && !Array.isArray(edges)) {
      throw new BeatError(
        `"edges" adds to the edges of "${into}", which are not a list`,
      );
    }
    props = {
      ...props,
      edges: [
        ...((edges ?? []) as readonly PropValue[]),
        ...(step.edges as readonly PropValue[]),
      ],
    };
  }
  return { ...layout, props };
}

/**
 * A travel path says how a node gets to a new place, so it goes with
 * one: "arc", or names of nodes and parts that are in the scene.
 */
function checkVia(step: SetStep, ids: ReadonlySet<string>): void {
  const via = step.via;
  if (step.place === undefined || step.place === null) {
    throw new BeatError(
      `"via" says how the node travels to a new place, so it needs "place" in the same step: {"set": "marker", "place": {"beside": "step3", "side": "above"}, "via": "arc"}`,
    );
  }
  if (via === "arc") {
    return;
  }
  if (
    !Array.isArray(via) ||
    via.length === 0 ||
    via.some((v) => typeof v !== "string")
  ) {
    throw new BeatError(
      `"via" is "arc", to hop over, or a list of what to travel along: connectors and arrows by id, other nodes or parts ("golgi.trans") to pass through`,
    );
  }
  for (const name of via as readonly string[]) {
    const { node } = splitPart(name);
    if (!ids.has(node)) {
      throw new BeatError(
        `"via" names "${name}", but there is no node "${node}"${suggest(node, [...ids])}`,
        node,
      );
    }
    if (asList(step.set).includes(node)) {
      throw new BeatError(
        `"via" names "${name}", which is the node travelling; name only what it passes along`,
      );
    }
  }
}

function setNode(n: SceneNode, step: SetStep): SceneNode {
  let props: Record<string, PropValue> = { ...(n.props ?? {}) };
  for (const [k, v] of Object.entries(step.props ?? {})) {
    if (v === null) {
      delete props[k];
    } else {
      props[k] = v;
    }
  }
  if (
    step.use !== undefined &&
    step.use !== n.use &&
    step.props === undefined
  ) {
    // A new component with no new props would inherit props it may not accept.
    props = {};
  }
  let out: SceneNode = { ...n, props };
  if (step.use !== undefined) {
    out = { ...out, use: step.use };
  }
  if (step.place === null) {
    out = withoutPlace(out);
  } else if (step.place !== undefined) {
    out = { ...out, place: step.place };
  }
  if (step.z !== undefined) {
    out = { ...out, z: step.z };
  }
  if (step.opacity !== undefined) {
    out = { ...out, opacity: step.opacity };
  }
  if (step.rotate !== undefined) {
    out = { ...out, rotate: step.rotate };
  }
  if (step.fixed !== undefined) {
    out = { ...out, fixed: step.fixed };
  }
  if (step.orbit === null) {
    const { orbit: _, ...rest } = out;
    out = rest;
  } else if (step.orbit !== undefined) {
    out = { ...out, orbit: step.orbit };
  }
  if (step.drag === null) {
    const { drag: _, ...rest } = out;
    out = rest;
  } else if (step.drag !== undefined) {
    out = { ...out, drag: step.drag };
  }
  if (step.click === null) {
    const { click: _, ...rest } = out;
    out = rest;
  } else if (step.click !== undefined) {
    out = { ...out, click: step.click };
  }
  if (step.within === null) {
    const { within: _, ...rest } = out;
    out = rest;
  } else if (step.within !== undefined) {
    out = { ...out, within: step.within };
  }
  if (step.backdrop !== undefined) {
    out = { ...out, backdrop: step.backdrop };
  }
  return out;
}

function addHint(scene: Scene, id: string): string {
  const hint = suggest(
    id,
    scene.nodes.map((n) => n.id),
  );
  return hint !== "" ? hint : "; add it first";
}

function cueFor(
  step: ChangeStep,
  index: number,
  current: Line | null,
  previousChange: number | null,
  lines: ReadonlyMap<string, Line>,
  member: (id: string) => Member,
  arrivals: () => readonly string[] | undefined,
): Omit<Cue, "nodes"> {
  const words: readonly string[] | undefined = Array.isArray(step.at)
    ? (step.at as readonly string[])
    : undefined;
  const flow = "flow" in step;
  let stagger =
    words !== undefined || step.stagger === true
      ? staggerOf(step, member, arrivals, words?.length)
      : null;
  let start: Anchor;
  if (words === undefined) {
    start = resolveStart(
      step.at as string | undefined,
      current,
      previousChange,
      lines,
    );
    // One item has nothing to go after.
    if (stagger !== null && stagger.items.length < 2) {
      stagger = null;
    }
  } else {
    if (stagger === null) {
      const one = `give one word, such as "at": ${JSON.stringify(words[0] ?? "start")}`;
      throw new BeatError(
        flow
          ? `"at" lists words, one per item of a list, but a flow already travels its list in order; ${one}, and "over" to set its pace`
          : `"at" lists words, one per item of a list of nodes, but this step has no list to go through; ${one}`,
      );
    }
    if (words.length !== stagger.items.length) {
      throw new BeatError(wordCountMessage(words, stagger, "play" in step));
    }
    const starts = walkWords(words, current, previousChange, lines);
    start = starts[0]!;
    stagger = { ...stagger, starts };
  }
  const span = resolveSpan(step, current, lines);
  return {
    step: index,
    line: current === null ? null : current.id,
    start,
    span,
    ease: step.ease ?? "smooth",
    style: step.style,
    stagger,
    ...("animate" in step ? { param: step.animate } : {}),
    ...("camera" in step ? { camera: true } : {}),
    ...("play" in step ? { play: true } : {}),
  };
}

/** What a stagger needs to know of a node a step names. */
interface Member {
  /** A layout: it takes no word, and comes with the first item. */
  readonly layout: boolean;
  /**
   * A layout's own drawing for each item it holds, by element key, that
   * comes in with that item: a Cycle's arrow into it, a Staircase's step.
   */
  readonly withItems?: ReadonlyMap<string, readonly string[]>;
  /** A Connector's ends, as node ids. */
  readonly ends?: readonly string[];
}

function memberOf(node: SceneNode | undefined, library: Library): Member {
  const comp = node === undefined ? undefined : library.get(node.use);
  if (node === undefined || comp === undefined) {
    return { layout: false };
  }
  if (comp.arranges !== undefined) {
    const items = arrangedItems(comp, node.props);
    const keys = comp.itemParts?.(node.props);
    const withItems = new Map<string, readonly string[]>();
    if (Array.isArray(items) && keys !== undefined) {
      items.forEach((item, k) => {
        if (typeof item === "string" && (keys[k]?.length ?? 0) > 0) {
          withItems.set(item, keys[k]!);
        }
      });
    }
    return { layout: true, withItems };
  }
  if (node.use === "Connector") {
    const ends = [node.props?.from, node.props?.to]
      .filter((e): e is string => typeof e === "string")
      .map((e) => splitPart(e).node);
    return { layout: false, ends };
  }
  return { layout: false };
}

/**
 * The items a change goes through one by one: the nodes it adds, sets
 * or removes, or the names it pulses. Null for a change with no list.
 *
 * Some names in an add take no word of their own. A layout comes with
 * the first item, and the drawing a layout makes for each item, such
 * as a Cycle's arrow into it or a Staircase's step under it, comes with
 * that item, not all of it with the first. A Connector between two of
 * the nodes added comes with the later of them, so a list of words can
 * time boxes and their connectors together, one word a box; this holds
 * when the words count the list without its connectors, and a list that
 * gives connectors words of their own times them as before.
 */
function staggerOf(
  step: ChangeStep,
  member: (id: string) => Member,
  arrivals: () => readonly string[] | undefined,
  words?: number,
): Stagger | null {
  // A play step goes through its notes, a chord counting as one.
  if ("play" in step) {
    return { items: playOf(step).entries.map((e) => [e.label]) };
  }
  // One node whose parts arrive one by one, as a Callouts node's new
  // labels: they are the list.
  const parts = "add" in step || "set" in step ? arrivals() : undefined;
  if (parts !== undefined && parts.length > 0) {
    return { items: parts.map((name) => [name]) };
  }
  const names =
    "add" in step
      ? asList(step.add).map((n) => n.id)
      : "set" in step
        ? asList(step.set)
        : "remove" in step
          ? asList(step.remove)
          : "pulse" in step
            ? asList(step.pulse)
            : null;
  if (names === null) {
    return null;
  }
  const whole = (n: string) => splitPart(n).part === undefined;
  const layouts = names.filter((n) => whole(n) && member(n).layout);
  let rest = names.filter((n) => !layouts.includes(n));
  // Connectors that ride with an end the step also adds.
  const riders = new Map<string, string>();
  if ("add" in step && words !== undefined) {
    for (const n of rest) {
      const ends = member(n).ends ?? [];
      const later = rest
        .filter((m) => ends.includes(m) && member(m).ends === undefined)
        .at(-1);
      if (later !== undefined) {
        riders.set(n, later);
      }
    }
    if (riders.size > 0 && words === rest.length - riders.size) {
      rest = rest.filter((n) => !riders.has(n));
    } else {
      riders.clear();
    }
  }
  const items = rest.map((n) => [n]);
  if (items.length === 0) {
    return { items: [layouts] };
  }
  items[0] = [...layouts, ...items[0]!];
  const before = (item: string, extra: readonly string[]) => {
    const group = items.find((g) => g.at(-1) === item);
    if (group !== undefined) {
      group.unshift(...extra);
    }
  };
  for (const [rider, end] of riders) {
    before(end, [rider]);
  }
  const drawn: string[] = [];
  if ("add" in step) {
    for (const layout of layouts) {
      for (const [item, keys] of member(layout).withItems ?? []) {
        const named = keys.map((k) => `${layout}.${k}`);
        before(item, named);
        drawn.push(...named);
      }
    }
  }
  const riding = [...layouts, ...riders.keys(), ...drawn];
  return riding.length === 0 ? { items } : { items, riders: riding };
}

/**
 * The parts that arrive when a step adds one node, or sets one, whose
 * component lists its arrivals: all of them for an add, those new to
 * the node for a set, as "labels.ears". Undefined when the step names
 * several nodes or the component lists none.
 */
function arrivalsOf(
  step: ChangeStep,
  before: Scene,
  after: Scene,
  library: Library,
): string[] | undefined {
  const ids =
    "add" in step
      ? asList(step.add).map((n) => n.id)
      : "set" in step
        ? asList(step.set)
        : [];
  if (ids.length !== 1) {
    return undefined;
  }
  const id = ids[0]!;
  const keysOf = (scene: Scene) => {
    const node = scene.nodes.find((n) => n.id === id);
    return node === undefined
      ? undefined
      : library.get(node.use)?.arrivals?.(node.props);
  };
  const now = keysOf(after);
  if (now === undefined) {
    return undefined;
  }
  const had = "add" in step ? [] : (keysOf(before) ?? []);
  return now.filter((k) => !had.includes(k)).map((k) => `${id}.${k}`);
}

/** Why a list of words does not fit the items it times. */
function wordCountMessage(
  words: readonly string[],
  stagger: Stagger,
  play = false,
): string {
  const items = stagger.items.map((group) => group.at(-1)!);
  const layouts = (stagger.riders ?? []).filter(
    (n) => !n.includes(".") && stagger.items[0]!.includes(n),
  );
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  const quoted = (list: readonly string[]) =>
    list.map((x) => `"${x}"`).join(", ");
  const besides =
    layouts.length === 0
      ? ""
      : ` The layout${layouts.length === 1 ? "" : "s"} ${quoted(layouts)} take${layouts.length === 1 ? "s" : ""} no word: ${layouts.length === 1 ? "it arrives" : "they arrive"} with the first item.`;
  if (play) {
    return `"at" lists ${plural(words.length, "word")} for ${items.length} ${items.length === 1 ? "entry" : "entries"} of "notes" (${quoted(items)}); give one word per note, a chord ["C4", "E4"] counting as one, in the same order, or one word and "stagger": true to spread them evenly`;
  }
  return `"at" lists ${plural(words.length, "word")} for ${plural(items.length, "item")} (${quoted(items)}); give one word per item, in the same order, or one word and "stagger": true to spread them evenly.${besides}`;
}

function resolveStart(
  at: string | undefined,
  current: Line | null,
  previousChange: number | null,
  lines: ReadonlyMap<string, Line>,
): Anchor {
  if (at === undefined || at === "start") {
    return current === null
      ? { kind: "beat-start" }
      : { kind: "line-start", line: current.id };
  }
  if (at === "after") {
    if (previousChange === null) {
      throw new BeatError(`at "after" needs an earlier change to follow`);
    }
    return { kind: "after", step: previousChange };
  }
  if (at === "end") {
    if (current === null) {
      throw new BeatError(
        `at "end" needs a line to end; put the change after a say`,
      );
    }
    return { kind: "line-end", line: current.id };
  }
  const { line, word } = findWord(at, current, lines);
  return { kind: "word", line: line.id, word };
}

/**
 * Resolves a list of words, one per item, walking forward: each plain
 * word is the first of its kind at or after the word before it, in the
 * current line or, past its end, in the lines after it, so a list can
 * follow the narration across lines without "l3:" on each later word.
 * The first word, and any given a line ("l3:cut"), an occurrence
 * ("the#2") or a keyword, resolve as one word alone does. A plain word
 * found nowhere ahead resolves as alone too, in the current line, so a
 * list that steps back keeps the times it always had.
 */
function walkWords(
  words: readonly string[],
  current: Line | null,
  previousChange: number | null,
  lines: ReadonlyMap<string, Line>,
): Anchor[] {
  const order = [...lines.values()];
  const out: Anchor[] = [];
  let at: { line: number; word: number } | null = null;
  for (const w of words) {
    const plain =
      !["start", "after", "end"].includes(w) &&
      !w.includes(":") &&
      !w.includes("#");
    let anchor: Anchor | undefined;
    if (plain && at !== null) {
      const target = w.toLowerCase();
      for (let l = at.line; l < order.length && anchor === undefined; l++) {
        const line = order[l]!;
        const from = l === at.line ? at.word : 0;
        for (let i = from; i < line.words.length; i++) {
          if (line.words[i]!.text === target) {
            anchor = { kind: "word", line: line.id, word: i };
            break;
          }
        }
      }
    }
    anchor ??= resolveStart(w, current, previousChange, lines);
    if (anchor.kind === "word") {
      const id = anchor.line;
      at = { line: order.findIndex((l) => l.id === id), word: anchor.word };
    }
    out.push(anchor);
  }
  return out;
}

function resolveSpan(
  step: ChangeStep,
  current: Line | null,
  lines: ReadonlyMap<string, Line>,
): Span {
  const over = step.over ?? ("animate" in step ? "line" : undefined);
  if (over === undefined) {
    return { kind: "default" };
  }
  if (over === "line") {
    if (current === null) {
      return { kind: "default" };
    }
    return { kind: "line", line: current.id };
  }
  const { line, word } = findWord(over, current, lines);
  return { kind: "word", line: line.id, word };
}

/** Finds `word`, `word#n` or `line:word` and returns its line and index. */
function findWord(
  ref: string,
  current: Line | null,
  lines: ReadonlyMap<string, Line>,
): { line: Line; word: number } {
  let line = current;
  let text = ref;
  const colon = ref.indexOf(":");
  if (colon > 0) {
    const id = ref.slice(0, colon);
    line = lines.get(id) ?? null;
    if (line === null) {
      throw new BeatError(
        `"${ref}" names line "${id}", which this beat does not say`,
      );
    }
    text = ref.slice(colon + 1);
  }
  if (line === null) {
    throw new BeatError(
      `"${ref}" names a word, but there is no line yet; put the change after a say`,
    );
  }
  return findAmong(ref, text, [line], `line ${line.id}`);
}

/**
 * Finds a word anchor in a whole beat's narration, for asking what the
 * scene looks like at that word. The grammar is a step's: `word`,
 * `word#n`, `line:word`. A step has a current line to search, but a
 * question about the beat has none, so a bare word is searched through
 * every line in order, and `#n` counts occurrences across them all.
 */
export function findBeatWord(
  ref: string,
  lines: readonly Line[],
): { line: Line; word: number } {
  if (ref.indexOf(":") > 0) {
    return findWord(ref, null, new Map(lines.map((l) => [l.id, l])));
  }
  return findAmong(ref, ref, lines, "the beat's narration");
}

/** Finds `word` or `word#n` in some lines, or says what words there are. */
function findAmong(
  ref: string,
  word: string,
  lines: readonly Line[],
  where: string,
): { line: Line; word: number } {
  let text = word;
  let occurrence = 1;
  const hash = text.lastIndexOf("#");
  if (hash > 0) {
    occurrence = Number(text.slice(hash + 1));
    text = text.slice(0, hash);
  }
  const target = text.toLowerCase();
  let seen = 0;
  for (const line of lines) {
    for (let i = 0; i < line.words.length; i++) {
      if (line.words[i]!.text === target && ++seen === occurrence) {
        return { line, word: i };
      }
    }
  }
  if (seen > 0) {
    throw new BeatError(
      `"${ref}": ${where} has "${text}" only ${seen} time${seen === 1 ? "" : "s"}`,
    );
  }
  const words = [...new Set(lines.flatMap((l) => l.words.map((w) => w.text)))];
  const hint = suggest(target, words);
  const one = /\s/.test(text.trim())
    ? " An anchor is one word; name the first word of the phrase."
    : "";
  throw new BeatError(
    `"${text}" is not a word of ${where}${hint}.${one} Its words: ${words.join(", ")}`,
  );
}

/** Folds a whole log of beats from an empty scene. */
export function foldBeats(
  beats: readonly Beat[],
  from: Scene,
  library: Library = STANDARD_COMPONENTS,
): Scene {
  let scene = from;
  for (const beat of beats) {
    scene = foldBeat(scene, beat, library).end;
  }
  return scene;
}
