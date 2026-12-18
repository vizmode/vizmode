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
import {
  arrangedItems,
  heldItems,
  memberItems,
  standardLibrary,
} from "./component.ts";
import type {
  Citation,
  Confidence,
  OrbitDef,
  DragDef,
  ClickDef,
  CameraDef,
  Expression,
  ParamDef,
  PastScene,
  Place,
  PropValue,
  Scene,
  SceneNode,
  Version,
} from "./scene.ts";
import { parseColor } from "./color.ts";
import { dependencies, isExpression, parse } from "./expr.ts";
import {
  STEP_KEYS_NOT_READ,
  namesIn,
  paramsReadBy,
  paramsReadByParam,
  withSources,
} from "./param-use.ts";
import { captionOf } from "./say.ts";
import { suggest } from "./suggest.ts";
import type { PlaySpec } from "./sound.ts";
import { SoundError, resolvePlay } from "./sound.ts";
import {
  ID_PATTERN,
  citationOf,
  clockRate,
  clockRefusal,
  derivedRefusal,
  integrandOf,
  isClock,
  isDerived,
  isScrub,
  paramValue,
  placeTargets,
  pointEdges,
  splitPart,
  BOX_POINTS,
  RELATION_KINDS,
} from "./scene.ts";

/** How a change eases in and out. */
export type Ease = "smooth" | "linear" | "in" | "out" | "snap";

/**
 * How an added node appears, or a removed one leaves. "roll" slides
 * text up into place as an odometer's digits do, and on a set it rolls
 * only the characters that change, so a new value draws the eye.
 */
export type Entrance = "fade" | "draw" | "grow" | "write" | "roll" | "none";

/** When a change starts and how long it runs, without seconds. */
export interface Timing {
  /**
   * Where in the current line the change starts: a word of the line
   * (`"gap"`, or `"gap#2"` for its second occurrence), `"start"`,
   * `"end"`, or `"after"` the previous change ends. A word of another
   * line is written `"l2:gap"`. Defaults to the start of the line.
   *
   * A word is matched as said, in any case. One not said exactly so
   * matches the one word said with punctuation, a possessive or a
   * plural ending added or taken away ("Nvidia" for "Nvidia's"), and is
   * an error naming them when there are several.
   *
   * A change to a list of nodes may give one word per node instead,
   * and they then arrive one by one, each on its own word.
   */
  readonly at?: string | readonly string[];
  /**
   * How long it runs: `"line"` (or `"end"`) to the end of the line, or
   * a word of the line to end with that word. Defaults to a short,
   * natural duration. A word is matched as `at`'s are.
   */
  readonly over?: string;
  readonly ease?: Ease;
  /** For adds and removes. Defaults to "write" for text, "draw" for strokes. */
  readonly style?: Entrance;
  /**
   * Spreads a change to a list of nodes so they go one after another.
   * For a play step, "names" puts each note on the word that names it,
   * "C, G, D, … F sharp", found in the line in order.
   */
  readonly stagger?: boolean | "names";
}

export interface SayStep {
  /**
   * One line of narration: a sentence or two, spoken as written, but
   * where `<say ipa="ɑːn">an</say>` says one word otherwise (say.ts).
   */
  readonly say: string;
  /** Names the line, for references from other lines. Defaults to l1, l2, … */
  readonly id?: string;
  /** The story's sources the line's claim comes from; see `Citation`. */
  readonly cite?: string | readonly string[];
  readonly confidence?: Confidence;
  /**
   * A short quiet after the line, the scene live, for the viewer to
   * reach the control the line invites them to try. Its length is the
   * player's (`REST` in schedule.ts): the beat says only where it goes.
   */
  readonly rest?: boolean;
}

export interface AddStep extends Timing {
  /**
   * Nodes to add. A name, "toilet.brush", brings back a keyed part of a
   * node that a remove took away.
   */
  readonly add: AddItem | readonly AddItem[];
  /**
   * A layout to append the added nodes to, in the order given: a Row,
   * Column, Group or Graph grows by them in the same step, making room
   * as they arrive. A Bundle named here holds them.
   */
  readonly into?: string;
  /** For a Graph named by `into`: edges to add with the nodes. */
  readonly edges?: readonly PropValue[];
  /**
   * Nodes the added ones lie over or in on purpose, as a set's
   * "overlap" names them: a bill added inside its hopper. It holds
   * until a set gives the node a new place, or "overlap": null.
   */
  readonly overlap?: string | readonly string[];
}

/** A node to add, or the name of a removed part to bring back. */
export type AddItem = SceneNode | string;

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
  readonly rotate?: number | Expression;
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
  /** Puts the node in a 3D space drawn by depth, or with null, none. */
  readonly space?: string | null;
  /** Draws the node once per version, or with null, once. */
  readonly versions?: readonly Version[] | null;
  /** The sources the node's claim comes from, or with null, none. */
  readonly cite?: string | readonly string[] | null;
  /** How sure the node's claim is, or with null, no longer said. */
  readonly confidence?: Confidence | null;
  /** Where the node leads when clicked, or with null, nowhere. */
  readonly link?: string | null;
  /**
   * How the node travels to its new place: "arc" hops over, and a list
   * of names takes it along them in order, connectors and arrows along
   * their shafts, other nodes and parts through their centers. Straight
   * across by default.
   */
  readonly via?: "arc" | readonly string[];
  /**
   * Nodes it passes over or into on purpose, as Callouts' "open" names
   * what its leaders may cross: a bill dropped into a hopper, a copy
   * flown onto the one it merges with. The warnings of the two
   * overlapping are off from this step until a later set gives the node
   * a new place; null ends it sooner.
   */
  readonly overlap?: string | readonly string[] | null;
}

export interface RemoveStep extends Timing {
  /**
   * Nodes to remove. A name, "toilet.brush", removes only that keyed
   * part of the node's drawing; the node stays. A Bundle goes with
   * everything it holds.
   */
  readonly remove: string | readonly string[];
}

export interface AnimateStep extends Timing {
  /**
   * A param to move. Everything that reads it moves with it. A clock's
   * rate is named "t.rate": 0.1 is slow motion, 0 freezes it. Several
   * at once are written name to value, {"a": 1, "b": 0.5}, and then
   * there is no "to": each moves as a step of its own with this one's
   * timing would, together (#178).
   */
  readonly animate: string | Readonly<Record<string, number | boolean>>;
  /**
   * Where it goes. A list of numbers goes through each in turn, one
   * stage per value: on the words of an "at" list, one word each, or
   * spread evenly over the step's span. "@owl.prov" names a point: the
   * param goes to where the node riding a path by it comes nearest that
   * point, which a session works out and stores as the number before
   * the beat is folded. Absent when "animate" names several.
   */
  readonly to?: number | boolean | readonly number[] | `@${string}`;
  /** Goes to "to" and comes back to where it was: a flick, a nod. */
  readonly back?: boolean;
  /** How many times it goes there and back; implies "back". */
  readonly times?: number;
}

/** One param an animate moves, written as a step that moves it alone. */
export interface ParamMove extends AnimateStep {
  readonly animate: string;
  readonly to: number | boolean | readonly number[] | `@${string}`;
}

/**
 * The params an animate moves, each as a step that moved it alone with
 * the same timing would: the step itself when it names one.
 */
export function paramMoves(step: AnimateStep): readonly ParamMove[] {
  if (typeof step.animate === "string") {
    return [step as ParamMove];
  }
  const { animate, to: _to, ...timing } = step;
  return Object.entries(animate).map(([name, to]) => ({
    ...timing,
    animate: name,
    to,
  }));
}

/** How a step moves param `name` (or a clock's "t.rate"), if it does. */
export function moveOf(
  step: Step | undefined,
  name: string,
): ParamMove | undefined {
  return step !== undefined && "animate" in step
    ? paramMoves(step).find((m) => m.animate === name)
    : undefined;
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
  /** A value that travels in place of the packet, on a small tag: "A9". */
  readonly label?: string;
  /**
   * The share of the route (0 to 1) the packet gets before it is lost:
   * it stops there and fades out over the rest of the step, as a packet
   * dropped or a signal that never arrives.
   */
  readonly lost?: number;
}

/**
 * Shakes nodes, or parts of them, about where they are, or with true
 * the whole picture: a jolt that dies away, or with "over" a rattle
 * that lasts its span. Changes nothing.
 */
export interface ShakeStep extends Timing {
  readonly shake: true | string | readonly string[];
  /** How far it shakes, in scene units. */
  readonly amount?: number;
}

/**
 * Flashes nodes, or parts of them, in a color that fades back, or with
 * true the whole picture: an impact, or "this just changed". Changes
 * nothing.
 */
export interface FlashStep extends Timing {
  readonly flash: true | string | readonly string[];
  readonly color?: string;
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
  | PlayStep
  | ShakeStep
  | FlashStep;
export type Step = SayStep | ChangeStep;

/**
 * A scene cut that moves the camera through a node: a drill-down.
 * Without `out`, the camera dives into `zoom`, a node or part of the
 * scene being left, and the new scene, drawn inside it at the scale
 * it occupies there, grows to become the frame. With `out`, the same
 * move runs backward: `zoom` names a node or part of the new scene,
 * and the scene being left shrinks back into it.
 */
export interface ZoomTransition {
  readonly zoom: string;
  readonly out?: boolean;
}

/** How a beat that opens a new scene gets there. */
export interface SceneOpening {
  readonly name: string;
  /** How the previous scene gives way, when playing straight through. */
  readonly transition?: "fade" | "slide" | "zoom" | "cut" | ZoomTransition;
  /**
   * Text across the top of the new scene: the title node of the scene
   * being left, carried with its text changed, or a new one. Left out,
   * a title a scene's "title" made carries over as it is; null drops it.
   */
  readonly title?: string | null;
  /** Nodes that cross into the new scene, keeping their identity. */
  readonly carry?: readonly string[];
}

export interface Beat {
  /**
   * New or changed components: name to TypeScript source, or null to
   * drop a committed component from this beat on, when nothing uses it.
   */
  readonly library?: Readonly<Record<string, string | null>>;
  /** Present when this beat opens a new scene. */
  readonly scene?: SceneOpening;
  /** Params to declare or change. Null removes one. */
  readonly params?: Readonly<Record<string, ParamDef | null>>;
  readonly script: readonly Step[];
}

/** One narration line, as the scheduler sees it. */
export interface Line {
  readonly id: string;
  /** The line as captioned: its say, with any `<say>` markup dropped. */
  readonly text: string;
  /**
   * The line as its say writes it, `<say>` markup and all (say.ts), only
   * when it has markup: the voice is sent it as that says.
   */
  readonly say?: string;
  /** The line's words, lower-cased, with their character offsets. */
  readonly words: readonly Word[];
  /** Where the line's claim comes from, when it says. */
  readonly cite?: Citation;
  /** Whether a short quiet follows the line (`SayStep.rest`). */
  readonly rest?: true;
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
  /** For an animate, the params it moves, or "t.rate" for a clock's rate. */
  readonly params?: readonly string[];
  readonly camera?: boolean;
  /** A play step: its items are notes, which sound until the next begins. */
  readonly play?: boolean;
  /** For an animate that goes there and back: how many times. */
  readonly times?: number;
  /** For an animate through several values: one stage for each. */
  readonly stages?: Stages;
  /**
   * Done under the scene cut: a set before the first line of a beat
   * that opens a scene, on nodes that crossed into it. It is how the
   * new scene stands them, so they arrive there as the old scene goes,
   * rather than journey there once it has gone.
   */
  readonly cut?: boolean;
}

/**
 * The stages of an animate through several values. Each runs from its
 * start to the next one's, and the last to the end of the change.
 */
export interface Stages {
  readonly count: number;
  /** Where each stage starts, when "at" gives a word per value. */
  readonly starts?: readonly Anchor[];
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

/**
 * A word a step's "at" or "over" names that its line does not say,
 * though another form of it is said there, which it bound to: "reads"
 * where the line says "read" (#235).
 */
export interface InexactWord extends BeatIssue {
  /** The step that names it. */
  readonly step: number;
  /** The step that says its line. */
  readonly say: number;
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
  /**
   * What a check tells beside its warnings, which neither a commit nor
   * the warnings a check holds count: where an anchor said twice bound.
   */
  readonly notes?: readonly BeatIssue[];
  /**
   * What the beat is told, on a check and a commit alike, of the params
   * a node called back from an earlier scene brought back (#226).
   */
  readonly restored?: readonly BeatIssue[];
  /**
   * The words steps name that their lines say only in another form,
   * which a check refuses (#235). Folding binds each to that form, as
   * beats committed before the check was made did, so they play as
   * they did.
   */
  readonly inexact?: readonly InexactWord[];
  /**
   * For an opening that zooms through a node: the name, and the scene
   * it must be drawn in, so the check can find a part the fold cannot
   * see. That is the scene being left for a dive, and the new scene
   * once its steps before the first line are done for a pull back.
   */
  readonly zoom?: { readonly name: string; readonly scene: Scene };
  /**
   * The beat opens a scene: its start, the nodes it carries under the
   * new title, is no earlier beat's end, which the check has seen.
   */
  readonly opens?: true;
}

/** The node an opening zooms through, when its transition names one. */
export function zoomOf(
  opening: SceneOpening | undefined,
): ZoomTransition | undefined {
  const t = opening?.transition;
  return typeof t === "object" && t !== null ? t : undefined;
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
    const ids = asList(step.add).map((node) => `"${addedName(node)}"`);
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
    return `${n} (animate ${paramMoves(step)
      .map((m) => `"${m.animate}"`)
      .join(", ")})`;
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
  if ("shake" in step || "flash" in step) {
    const [verb, what] =
      "shake" in step ? ["shake", step.shake] : ["flash", step.flash];
    return `${n} (${verb}${
      what === true
        ? ""
        : ` ${asList(what)
            .map((id) => `"${id}"`)
            .join(", ")}`
    })`;
  }
  return `${n} (camera)`;
}

function asList<T>(v: T | readonly T[]): readonly T[] {
  return Array.isArray(v) ? (v as readonly T[]) : [v as T];
}

/** The id an add brings in: a new node's, or a part's name. */
export function addedName(item: AddItem): string {
  return typeof item === "string" ? item : item?.id;
}

/** The values an animate goes to, in order: one, or each of several. */
export function animateTargets(step: ParamMove): readonly (number | boolean)[] {
  return typeof step.to === "object"
    ? step.to
    : typeof step.to === "string"
      ? []
      : [step.to];
}

/**
 * A param a node called back from an earlier scene brought back with
 * it (#226): its name, as that scene ended, and the node and the scene.
 */
export interface Restored {
  readonly name: string;
  readonly def: ParamDef;
  readonly node: string;
  readonly scene: string;
}

/**
 * Applies a beat's opening:
 * a new scene keeps only carried nodes and the params.
 * Carrying a layout carries the nodes it arranges, and theirs in turn,
 * since a Row without its items has nothing to lay out; carrying a
 * holder, a Bundle, carries what it holds. `library` says which
 * components are layouts and holders.
 *
 * A node called back from an earlier scene brings back the params it
 * reads, and those they read in turn, as that scene ended (#226), each
 * listed in `restored`: one removed since, or declared afresh for
 * another use and dropped again, is as the node last drew with it. A
 * param the scene being left still reads never left, so it stays as it
 * is there; and the story's measure, which only rises, stays too.
 */
export function openScene(
  prev: Scene,
  opening: SceneOpening | undefined,
  issues: BeatIssue[],
  library: Library = standardLibrary(),
  restored: Restored[] = [],
): Scene {
  if (opening === undefined) {
    return prev;
  }
  const carried: SceneNode[] = [];
  const seen = new Set<string>();
  // The nodes called back from an earlier scene, with that scene.
  const recalled: [SceneNode, PastScene][] = [];
  // A node and what it arranges come from the same scene: the one being
  // left, or the earlier one it is recalled from.
  const carry = (
    node: SceneNode,
    from: readonly SceneNode[],
    earlier?: PastScene,
  ): void => {
    if (seen.has(node.id)) {
      return;
    }
    seen.add(node.id);
    carried.push(node);
    if (earlier !== undefined) {
      recalled.push([node, earlier]);
    }
    const items = memberItems(library.get(node.use), node.props);
    for (const item of items ?? []) {
      const found = from.find((n) => n.id === item);
      if (found !== undefined) {
        carry(found, from, earlier);
      }
    }
  };
  const past = prev.past ?? [];
  for (const id of opening.carry ?? []) {
    const node = prev.nodes.find((n) => n.id === id);
    if (node !== undefined) {
      carry(node, prev.nodes);
      continue;
    }
    // Not on screen: recalled from the latest earlier scene that ended
    // with it, as it was there, keeping its id so later changes to it
    // morph as they would have in that scene.
    const earlier = past.findLast((p) => p.nodes.some((n) => n.id === id));
    if (earlier === undefined) {
      issues.push({
        message: `scene: carry names "${id}", which is neither in the scene being left nor in an earlier scene${nearestIds(id, prev, past)}`,
      });
    } else {
      carry(
        earlier.nodes.find((n) => n.id === id)!,
        earlier.nodes,
        earlier,
      );
    }
  }
  const params = { ...prev.params };
  const dropped = new Set(prev.dropped ?? []);
  const back = new Set<string>();
  for (const [node, earlier] of recalled) {
    for (const name of withSources(namesIn(node), earlier.params)) {
      const def = earlier.params[name];
      if (
        def === undefined ||
        back.has(name) ||
        isScrub(def) ||
        (name in prev.params && !dropped.has(name))
      ) {
        continue;
      }
      back.add(name);
      params[name] = def;
      restored.push({ name, def, node: node.id, scene: earlier.name });
    }
  }
  const zoom = zoomOf(opening);
  if (zoom !== undefined && zoom.out !== true) {
    const base = splitPart(zoom.zoom).node;
    if (!prev.nodes.some((n) => n.id === base)) {
      issues.push({
        message: `scene.transition: "zoom" names "${zoom.zoom}", but the scene being left has no node "${base}"${suggest(
          base,
          prev.nodes.map((n) => n.id),
        )}; the camera dives into a node of the scene being left, or, with "out": true, pulls back out to a node of the new one`,
      });
    }
  }
  // The scene's title: given, it heads the new scene; left out, the one
  // a scene's "title" made carries over as it is (foldBeat drops it for
  // a beat that adds a "title" of its own); null drops it.
  let titled = false;
  let unchanged = false;
  if (opening.title === null) {
    if (seen.has(TITLE)) {
      issues.push({
        message: `scene: "title": null drops the title, but "carry" names "${TITLE}"; keep one`,
      });
    }
  } else if (opening.title !== undefined) {
    const title = sceneTitle(prev, opening.title, issues);
    if (title !== null) {
      titled = true;
      const at = carried.findIndex((n) => n.id === title.id);
      if (at >= 0) {
        carried[at] = title;
      } else {
        carried.push(title);
      }
    }
  } else if (prev.titled === true) {
    const had = prev.nodes.find((n) => n.id === TITLE);
    if (had !== undefined) {
      titled = true;
      if (!seen.has(TITLE)) {
        seen.add(TITLE);
        carried.push(had);
        unchanged = true;
      }
    }
  }
  // A carried node keeps each relation of its placement whose nodes
  // crossed too, by name or read in an expression ("@plot.marker"), and
  // drops the rest: one against a node left behind has nothing to hold
  // to. Its size, {"scale": 0.8}, holds to nothing, so it stays.
  const kept = new Set(carried.map((n) => n.id));
  const nodes = carried.map((n) => {
    if (n.place === undefined) {
      return n;
    }
    const places = asList(n.place);
    const holding = places.filter((p) =>
      relationNodes(p).every((id) => kept.has(id)),
    );
    if (holding.length === places.length) {
      return n;
    }
    return holding.length === 0
      ? withoutPlace(n)
      : { ...n, place: holding.length === 1 ? holding[0]! : holding };
  });
  return {
    name: opening.name,
    nodes,
    params,
    camera: {},
    // The scene being left joins the earlier ones, so a later scene can
    // still call back to what it showed, and the params it drew with.
    past:
      prev.nodes.length === 0
        ? past
        : [
            ...past,
            { name: prev.name, nodes: prev.nodes, params: prev.params },
          ],
    ...(titled ? { titled: true as const } : {}),
    ...(unchanged ? { titleCarried: true as const } : {}),
  };
}

/**
 * What a beat is told of the params its nodes called back brought back
 * with them (#226), but those it declares itself: one note a node.
 */
function restoredNotes(restored: readonly Restored[], beat: Beat): BeatIssue[] {
  const declared = beat.params ?? {};
  const byNode = new Map<string, Restored[]>();
  for (const r of restored) {
    if (!(r.name in declared)) {
      byNode.set(r.node, [...(byNode.get(r.node) ?? []), r]);
    }
  }
  return [...byNode].map(([node, list]) => {
    const values = list.map(({ name, def }) =>
      isDerived(def)
        ? `"${name}" as ${def.$}`
        : `"${name}" at ${JSON.stringify(paramValue(def))}`,
    );
    return {
      message: `scene: "${node}", called back from scene "${list[0]!.scene}", brings back the ${list.length === 1 ? "param it reads" : "params it reads"} as that scene ended: ${values.join(", ")}; declare ${list.length === 1 ? "it" : "one"} in this beat's "params" to start it otherwise`,
    };
  });
}

/**
 * The ids a carry might have meant, for its error: the scene being
 * left's and the earlier scenes', the closest first.
 */
function nearestIds(
  id: string,
  prev: Scene,
  past: readonly PastScene[],
): string {
  const ids = [
    ...new Set(
      [...prev.nodes, ...past.flatMap((p) => p.nodes)].map((n) => n.id),
    ),
  ];
  return suggest(id, ids);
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

/**
 * The nodes a relation holds to: those it names, and those its
 * expressions read, as an origin at {"$": "@plot.marker"} reads plot.
 */
function relationNodes(place: Place): string[] {
  const out = placeTargets(place).map((name) => splitPart(name).node);
  const walk = (v: unknown): void => {
    if (isExpression(v)) {
      try {
        out.push(...dependencies(parse(v.$)).nodes);
      } catch {
        // A relation that does not parse holds to nothing it names;
        // evaluating it says what is wrong with it.
      }
    } else if (Array.isArray(v)) {
      v.forEach(walk);
    } else if (typeof v === "object" && v !== null) {
      Object.values(v).forEach(walk);
    }
  };
  walk(place);
  return out;
}

/**
 * Whether every node a change's placement holds to is in `scene`, so
 * it can be placed there: always, for a change that places nothing.
 */
export function placeableIn(scene: Scene, step: ChangeStep): boolean {
  if (!("set" in step) || step.place === undefined || step.place === null) {
    return true;
  }
  return asList(step.place)
    .flatMap(relationNodes)
    .every((id) => scene.nodes.some((n) => n.id === id));
}

function withoutPlace(n: SceneNode): SceneNode {
  const { place: _place, ...rest } = n;
  return rest;
}

/**
 * The scene with the params it drops said (#178). A beat that opens a
 * scene drops every param that nothing in the scene reads: no node it
 * carries, no step of the beat, and no derived param or integral's rate
 * that those read; the beat's own declarations it keeps, as declared.
 * A param that scrubs the story is the story's measure, never one
 * scene's, and stays. Any later beat that declares or reads a dropped
 * param takes it back.
 *
 * A dropped param keeps its value: a beat committed before scenes
 * dropped params may read one again without declaring it, and must
 * draw as it did. What dropping changes is what the readout shows: a
 * declaration replaces a param whether or not it was dropped. What
 * reads a param is read generously (`namesIn`), so a param anything
 * might read is kept.
 */
function paramsInUse(scene: Scene, beat: Beat): Scene {
  const opens = beat.scene !== undefined;
  if (!opens && scene.dropped === undefined) {
    return scene;
  }
  const used = new Set<string>(Object.keys(beat.params ?? {}));
  for (const step of beat.script) {
    if (isSay(step)) {
      continue;
    }
    const read = Object.fromEntries(
      Object.entries(step).filter(([k]) => !STEP_KEYS_NOT_READ.has(k)),
    );
    if ("animate" in step) {
      delete read["animate"];
      for (const move of paramMoves(step)) {
        used.add(String(move.animate).replace(/\.rate$/, ""));
      }
    }
    namesIn(read, used);
  }
  if (opens) {
    for (const node of scene.nodes) {
      namesIn(node, used);
    }
  }
  const live = withSources(used, scene.params);
  const dropped = (
    opens ? Object.keys(scene.params) : (scene.dropped ?? [])
  ).filter(
    (name) =>
      name in scene.params && !live.has(name) && !isScrub(scene.params[name]),
  );
  const { dropped: _was, ...rest } = scene;
  return dropped.length === 0 ? rest : { ...rest, dropped: dropped.sort() };
}

/**
 * Nodes a scene's opening carries that read a param there is none of,
 * which a beat since removed (#178): each an error naming the node, as
 * the scene opens, and the declaration that would bring the param back.
 */
function carriedReads(scene: Scene, library: Library): BeatIssue[] {
  const out: BeatIssue[] = [];
  for (const node of scene.nodes) {
    for (const name of paramsReadBy(node, library)) {
      if (!(name in scene.params)) {
        out.push({
          message: `scene: "${node.id}", carried into this scene, reads param "${name}", which a beat since removed ("${name}": null); declare "${name}" again in this beat's "params", or leave "${node.id}" out of "carry"`,
        });
      }
    }
  }
  return out;
}

/**
 * The scene at the beat's end without the params the beat removes
 * (#178), and an issue for each thing that still reads one then: a node
 * a step of the beat adds, named with that step; one carried into the
 * scene, or on screen since an earlier beat; or another param. A param
 * goes as the beat ends, so the steps before may take its readers away.
 */
function removeParams(
  scene: Scene,
  removing: readonly string[],
  of: {
    readonly beat: Beat;
    readonly start: Scene;
    readonly adds: readonly { step: number; id: string }[];
    readonly library: Library;
    readonly issues: BeatIssue[];
  },
): Scene {
  const { beat, start, adds, library, issues } = of;
  const gone = new Set(removing);
  for (const node of scene.nodes) {
    const read = paramsReadBy(node, library);
    for (const name of removing.filter((n) => read.has(n))) {
      const added = adds.findLast((a) => a.id === node.id);
      if (added !== undefined) {
        issues.push({
          step: added.step,
          message: `${describeStep(beat.script[added.step]!, added.step)}: "${node.id}" reads param "${name}", which this beat removes ("${name}": null) as it ends; remove "${node.id}" in a later step, or keep "${name}"`,
        });
        continue;
      }
      const carried =
        beat.scene !== undefined && start.nodes.some((n) => n.id === node.id);
      issues.push({
        message: `params.${name}: null removes "${name}" as the beat ends, but "${node.id}"${carried ? ", carried into this scene," : ""} still reads it then; remove "${node.id}" in a step${carried ? `, or leave it out of "carry"` : ""}, or keep "${name}"`,
      });
    }
  }
  for (const [other, def] of Object.entries(scene.params)) {
    if (gone.has(other)) {
      continue;
    }
    for (const name of paramsReadByParam(def).filter((n) => gone.has(n))) {
      issues.push({
        message: `params.${name}: null removes "${name}", but param "${other}" reads it; remove "${other}" too, or keep "${name}"`,
      });
    }
  }
  const params = Object.fromEntries(
    Object.entries(scene.params).filter(([name]) => !gone.has(name)),
  );
  const dropped = (scene.dropped ?? []).filter((name) => !gone.has(name));
  const { dropped: _was, ...rest } = scene;
  return dropped.length === 0
    ? { ...rest, params }
    : { ...rest, params, dropped };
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
  library: Library = standardLibrary(),
): Folded {
  const issues: BeatIssue[] = [];
  const addsTitle = beat.script.some(
    (step) =>
      "add" in step &&
      asList(step.add).some((n) => typeof n === "object" && n?.id === TITLE),
  );
  const restored: Restored[] = [];
  let scene = openScene(prev, beat.scene, issues, library, restored);
  // A story committed before titles carried added a "title" of its own
  // where the title now carries in unchanged: the carried one goes as
  // the beat starts, so the beat plays as it was committed.
  if (scene.titleCarried === true && addsTitle) {
    const { titled: _t, titleCarried: _c, ...rest } = scene;
    scene = { ...rest, nodes: rest.nodes.filter((n) => n.id !== TITLE) };
  }
  // A param the beat removes goes as the beat ends, once its steps have
  // taken away what read it, and is checked there (#178).
  const removing: string[] = [];
  if (beat.params !== undefined) {
    const params: Record<string, ParamDef> = { ...scene.params };
    for (const [name, def] of Object.entries(beat.params)) {
      if (!ID_PATTERN.test(name)) {
        issues.push({
          message: `params: "${name}" is not a valid name; use letters, digits and _`,
        });
      } else if (def === null) {
        if (name in params) {
          removing.push(name);
        }
      } else {
        const was = params[name];
        if (
          isScrub(was) &&
          isScrub(def) &&
          (def as { value: number }).value < (paramValue(was) as number)
        ) {
          issues.push({
            message: `params.${name}: ${scrubFall(name, paramValue(was) as number, `this declares it at ${String(paramValue(def))}`)}; leaving it out keeps it as it stands`,
          });
        }
        // A param that integrates a rate counts from 0 unless it says.
        params[name] =
          integrandOf(def) !== undefined &&
          typeof (def as { value?: unknown }).value !== "number"
            ? { ...def, value: 0 }
            : def;
      }
    }
    scene = { ...scene, params };
  }
  scene = paramsInUse(scene, beat);
  if (beat.scene !== undefined) {
    issues.push(...carriedReads(scene, library));
  }
  const start = scene;
  const lines: Line[] = [];
  const lineIds = new Set<string>();
  // The step that says each line, by its id.
  const sayAt = new Map<string, number>();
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
      sayAt.set(id, i);
      const cite = citationOf(step.cite, step.confidence);
      // The words a step's "at" names are the caption's, whatever the
      // markup says of how they sound.
      const text = captionOf(step.say);
      lines.push({
        id,
        text,
        words: wordsOf(text),
        ...(text === step.say ? {} : { say: step.say }),
        ...(cite === undefined ? {} : { cite }),
        ...(step.rest === true ? { rest: true } : {}),
      });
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
            typeof node === "object" &&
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
      cues.push(
        underCut(beat, step, cue, current, start)
          ? {
              ...cue,
              nodes: next.nodes,
              ease: "snap",
              stagger: null,
              cut: true,
            }
          : { ...cue, nodes: next.nodes },
      );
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
  if (removing.length > 0) {
    scene = removeParams(scene, removing, {
      beat,
      start,
      adds,
      library,
      issues,
    });
  }
  const zoom = zoomScene(beat, prev, states, scene, issues);
  const inexact = inexactWords(beat.script, cues, lineById, sayAt);
  return {
    script: beat.script,
    start,
    states,
    end: scene,
    lines,
    cues,
    issues,
    warnings: [
      ...relationKeys(beat.script),
      ...leftBehind(scene, leftBy, beat.script, library),
    ],
    notes: ambiguousWords(beat.script, cues, lines),
    ...(restored.length === 0
      ? {}
      : { restored: restoredNotes(restored, beat) }),
    ...(inexact.length === 0 ? {} : { inexact }),
    ...(zoom === undefined ? {} : { zoom }),
    ...(beat.scene === undefined ? {} : { opens: true as const }),
  };
}

/**
 * The words steps name in "at" and "over" that their lines do not say,
 * each bound to another form the line does say (#235): a line reworded
 * from "reads" to "read" under a step still timed at "reads". A word
 * names its line's word in any case, with the punctuation around it or
 * a possessive's 's ("Nvidia" for "Nvidia's,"), and nothing looser: an
 * ending added or taken away makes another word.
 */
function inexactWords(
  script: readonly Step[],
  cues: readonly Cue[],
  lines: ReadonlyMap<string, Line>,
  sayAt: ReadonlyMap<string, number>,
): InexactWord[] {
  const out: InexactWord[] = [];
  for (const cue of cues) {
    const step = script[cue.step] as ChangeStep;
    const named: [key: "at" | "over", ref: string, anchor: Anchor | Span][] =
      [];
    if (typeof step.at === "string") {
      named.push(["at", step.at, cue.start]);
    } else if (Array.isArray(step.at)) {
      const starts = cue.stagger?.starts ?? cue.stages?.starts ?? [];
      (step.at as readonly string[]).forEach((ref, k) => {
        const anchor = starts[k];
        if (anchor !== undefined) {
          named.push(["at", ref, anchor]);
        }
      });
    }
    if (typeof step.over === "string") {
      named.push(["over", step.over, cue.span]);
    }
    for (const [key, ref, anchor] of named) {
      if (anchor.kind !== "word") {
        continue;
      }
      const line = lines.get(anchor.line);
      const said = line?.words[anchor.word]?.text;
      if (line === undefined || said === undefined) {
        continue;
      }
      const word = namedWord(ref);
      if (word === undefined || plainWord(word) === plainWord(said)) {
        continue;
      }
      const words = [...new Set(line.words.map((w) => w.text))];
      out.push({
        step: cue.step,
        say: sayAt.get(line.id) ?? cue.step,
        message: `${describeStep(step, cue.step)}: "${key}": "${ref}" is not a word of line ${line.id}, which says "${said}" there; name a word as its line says it. Its words: ${words.join(", ")}`,
      });
    }
  }
  return out;
}

/**
 * The word a reference names, without its line ("l3:") or occurrence
 * ("#2"); for a phrase, its first word, at which it is anchored.
 */
function namedWord(ref: string): string | undefined {
  const colon = ref.indexOf(":");
  const text = bare(colon > 0 ? ref.slice(colon + 1) : ref);
  return text
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .find((p) => p !== "");
}

/**
 * Steps whose "at" names a word said more than once in its line, with
 * no "#n" to say which: the step binds to the first, which is most
 * often the one meant, so the check notes where it bound and how to
 * name the others, and nothing warns. "word#1" says the first outright.
 * A list's later words walk forward from the one before, so only its
 * first is noted.
 */
function ambiguousWords(
  script: readonly Step[],
  cues: readonly Cue[],
  lines: readonly Line[],
): BeatIssue[] {
  // The steps on each ambiguous word, one warning for them all.
  const found = new Map<
    string,
    { steps: number[]; at: string; line: Line; text: string; said: number[] }
  >();
  for (const cue of cues) {
    const step = script[cue.step] as { at?: unknown } | undefined;
    const at: unknown = Array.isArray(step?.at)
      ? (step.at as readonly unknown[])[0]
      : step?.at;
    if (
      typeof at !== "string" ||
      at.includes("#") ||
      cue.start.kind !== "word"
    ) {
      continue;
    }
    const { line: id, word } = cue.start;
    const line = lines.find((l) => l.id === id);
    const text = line?.words[word]?.text;
    if (line === undefined || text === undefined) {
      continue;
    }
    const said = line.words.flatMap((w, k) => (w.text === text ? [k] : []));
    // Bound otherwise than to the first said so, as "--model" binds
    // to the "model" written with its dashes, it is not ambiguous.
    if (said.length < 2 || said[0] !== word) {
      continue;
    }
    const key = `${id}\u0000${at}`;
    const entry = found.get(key);
    if (entry === undefined) {
      found.set(key, { steps: [cue.step], at, line, text, said });
    } else if (!entry.steps.includes(cue.step)) {
      entry.steps.push(cue.step);
    }
  }
  return [...found.values()].map(({ steps, at, line, text, said }) => {
    // The words around each, as the line reads.
    const around = (k: number): string => {
      const from = line.words[Math.max(0, k - 2)]!.start;
      const to = line.words[Math.min(line.words.length - 1, k + 2)]!.end;
      return `"…${line.text.slice(from, to)}…"`;
    };
    const prefix = at.includes(":") ? `${line.id}:` : "";
    const others = said
      .slice(1, 4)
      .map((k, n) => `"${prefix}${text}#${n + 2}" for ${around(k)}`);
    const named = steps.map((i) => describeStep(script[i]!, i));
    return {
      step: steps[0]!,
      message: `${named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`}: "at": "${at}" bound to its first of ${said.length} in line ${line.id}, ${around(said[0]!)}; ${others.join(", ")}${said.length > 4 ? ", and so on" : ""} name the others`,
    };
  });
}

/**
 * Whether a change is done under the scene cut (`Cue.cut`): a set at
 * the start of a beat that opens a scene, before its first line, of
 * nodes the new scene starts with, those carried and its title. Set
 * there, a carried node's new place and look are how the scene opens,
 * so it takes them as the old scene goes; played after the cut, it
 * would journey across the new scene, perhaps out of the frame, before
 * anything was said.
 */
function underCut(
  beat: Beat,
  step: Step,
  cue: Omit<Cue, "nodes">,
  current: Line | null,
  start: Scene,
): boolean {
  if (beat.scene === undefined || current !== null || !("set" in step)) {
    return false;
  }
  if (cue.start.kind !== "beat-start") {
    return false;
  }
  return asList(step.set).every((id) => start.nodes.some((n) => n.id === id));
}

/**
 * The scene an opening's zoom names its node in. A dive goes into the
 * scene being left. A pull back lands on the new scene as it stands
 * when the first line starts, since the steps before it are done while
 * the camera moves, so the node must be there by then.
 */
function zoomScene(
  beat: Beat,
  prev: Scene,
  states: readonly Scene[],
  end: Scene,
  issues: BeatIssue[],
): Folded["zoom"] {
  const zoom = zoomOf(beat.scene);
  if (zoom === undefined || typeof zoom.zoom !== "string") {
    return undefined;
  }
  const base = splitPart(zoom.zoom).node;
  if (zoom.out !== true) {
    // openScene has said so already when the node is missing.
    return prev.nodes.some((n) => n.id === base)
      ? { name: zoom.zoom, scene: prev }
      : undefined;
  }
  const first = beat.script.findIndex(isSay);
  const scene = first < 0 ? end : (states[first] ?? end);
  if (!scene.nodes.some((n) => n.id === base)) {
    issues.push({
      message: `scene.transition: "zoom" with "out" names "${zoom.zoom}", but the new scene has no node "${base}" when its first line starts${suggest(
        base,
        scene.nodes.map((n) => n.id),
      )}; carry it, or add it in a step before the first line, so the scene being left has somewhere to shrink into`,
    });
    return undefined;
  }
  return { name: zoom.zoom, scene };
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
 * The nodes a remove takes: those it names, and everything a holder
 * among them holds, through layouts and holders it holds in turn.
 */
function withHeld(
  scene: Scene,
  named: readonly string[],
  library: Library,
): string[] {
  const out = [...named];
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const take = (id: string, all: boolean): void => {
    const node = byId.get(id);
    const comp = node === undefined ? undefined : library.get(node.use);
    const items =
      comp?.holds !== undefined
        ? heldItems(comp, node!.props)
        : all
          ? arrangedItems(comp, node?.props)
          : undefined;
    for (const item of items ?? []) {
      if (typeof item === "string" && byId.has(item) && !out.includes(item)) {
        out.push(item);
        take(item, true);
      }
    }
  };
  for (const id of named) {
    take(id, false);
  }
  return out;
}

/** A holder with the nodes a remove takes out of its list. */
function withoutHeld(
  node: SceneNode,
  gone: readonly string[],
  library: Library,
): SceneNode {
  const prop = library.get(node.use)?.holds;
  const list = prop === undefined ? undefined : node.props?.[prop];
  if (
    !Array.isArray(list) ||
    !list.some((x) => typeof x === "string" && gone.includes(x))
  ) {
    return node;
  }
  return {
    ...node,
    props: {
      ...node.props,
      [prop!]: list.filter((x) => !(typeof x === "string" && gone.includes(x))),
    },
  };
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

/**
 * What to say of each word in a relation that names no point or side:
 * the ones there are, what the layout reads it as, and what to write
 * instead. A warning and not a refusal, as committed stories have such
 * words and are drawn as they were.
 */
function unknownWords(relation: object): string[] {
  const { at, side, align } = relation as Record<string, unknown>;
  const word = (
    key: string,
    value: unknown,
    known: readonly string[],
    read: string,
    hint = "",
  ): string[] =>
    value === undefined ||
    (typeof value === "string" && known.includes(value)) ||
    // One computed is refused by the layout.
    (typeof value === "object" && value !== null && "$" in value)
      ? []
      : [
          `"${key}" is one of ${known.map((w) => `"${w}"`).join(", ")}, so ${JSON.stringify(value)} is read as "${read}"${hint !== "" ? hint : typeof value === "string" ? suggest(value, known) : ""}`,
        ];
  const point = Array.isArray(at) && at.length === 2 ? at : undefined;
  if ("inside" in relation || "at" in relation) {
    const { x, y } = pointEdges(String(at));
    const read =
      x === "centerX"
        ? y === "centerY"
          ? "center"
          : y
        : y === "centerY"
          ? x
          : `${y}${x === "left" ? "Left" : "Right"}`;
    return word(
      "at",
      at,
      BOX_POINTS,
      read,
      point === undefined
        ? ""
        : "inside" in relation
          ? ` (a distance from the box's center is its "offset": {"inside": ${JSON.stringify(relation.inside)}, "offset": ${JSON.stringify(point)}})`
          : ` (coordinates are a relation of their own: {"center": ${JSON.stringify(point)}})`,
    );
  }
  return "beside" in relation
    ? [
        ...word("side", side, SIDES, "below"),
        ...word("align", align, ["center", "start", "end"], "end"),
      ]
    : [];
}

const SIDES = ["right", "left", "above", "below"] as const;

/**
 * Warnings for what a placement relation says that the layout passes
 * over without a word: a key its kind does not take ("centerY": true
 * beside "at": "centerY", "gapp" for "gap", or "scale" beside "at"), and
 * a word that names no point or side ("at": [-5, 0]). As a prop a
 * component does not have is a warning, so is this; the node is still
 * placed, by what its relation does say. Each names the step, the node
 * and the relation, and lists what it takes.
 */
function relationKeys(script: readonly Step[]): BeatIssue[] {
  const out: BeatIssue[] = [];
  script.forEach((step, i) => {
    // The node of each, where the step's own name does not say it.
    const placed: { readonly node: string; readonly place: unknown }[] =
      "add" in step
        ? asList(step.add).flatMap((n) =>
            typeof n === "object" && n?.place !== undefined
              ? [{ node: ` node "${n.id}":`, place: n.place }]
              : [],
          )
        : "set" in step && step.place !== undefined && step.place !== null
          ? [{ node: "", place: step.place }]
          : [];
    for (const { node, place } of placed) {
      const list = Array.isArray(place);
      (list ? (place as unknown[]) : [place]).forEach((relation, k) => {
        if (
          typeof relation !== "object" ||
          relation === null ||
          Array.isArray(relation)
        ) {
          return;
        }
        // A relation of no kind is refused as one, by the layout.
        const kind = RELATION_KINDS.find((r) => r.kind in relation);
        if (kind === undefined) {
          return;
        }
        const where = `"place"${list ? `[${k}]` : ""} ${JSON.stringify(relation)}`;
        const takes = kind.keys.map((key) => `"${key}"`);
        const listed =
          takes.length === 1
            ? `only ${takes[0]}`
            : `${takes.slice(0, -1).join(", ")} and ${takes.at(-1)}`;
        const a = /^[aeiou]/.test(kind.kind) ? "an" : "a";
        for (const why of unknownWords(relation)) {
          out.push({
            step: i,
            message: `${describeStep(step, i)}:${node} ${where}: ${why}`,
          });
        }
        for (const key of Object.keys(relation)) {
          if (kind.keys.includes(key)) {
            continue;
          }
          const value = (relation as Record<string, unknown>)[key];
          const hint = RELATION_KINDS.some((r) => r.kind === key)
            ? ` ("${key}" is a relation of its own: give it apart, in a list with this one, as [${JSON.stringify(
                Object.fromEntries(
                  Object.entries(relation).filter(([k2]) => k2 !== key),
                ),
              )}, ${JSON.stringify({ [key]: value })}])`
            : (BOX_POINTS as readonly string[]).includes(key) &&
                kind.keys.includes("at")
              ? ` ("${key}" is a point, written as the value of "at": "at": "${key}")`
              : suggest(key, kind.keys);
          out.push({
            step: i,
            message: `${describeStep(step, i)}:${node} ${where}: "${key}" is not a key of ${a} "${kind.kind}" relation, so it is ignored${hint}; ${a} "${kind.kind}" relation takes ${listed}`,
          });
        }
      });
    }
  });
  return out;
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
  library: Library = standardLibrary(),
): { scene: Scene; nodes: string[] } {
  // A title carried in unchanged is the scene's own once a step sets
  // or removes it (foldBeat drops it for a beat that adds a "title").
  const names =
    "set" in step
      ? asList(step.set)
      : "remove" in step
        ? asList(step.remove)
        : [];
  if (
    scene.titleCarried === true &&
    names.some((name) => splitPart(name).node === TITLE)
  ) {
    const { titleCarried: _, ...own } = scene;
    return applyStep(own, step, library);
  }
  return applyStep(scene, step, library);
}

/** A step applied to a scene; see applyChange. */
function applyStep(
  scene: Scene,
  step: ChangeStep,
  library: Library,
): { scene: Scene; nodes: string[] } {
  const ids = new Set(scene.nodes.map((n) => n.id));
  if ("add" in step) {
    const added = asList(step.add);
    let nodes = [...scene.nodes];
    for (const node of added) {
      if (typeof node === "string") {
        nodes = restorePart(nodes, ids, node);
        continue;
      }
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
    // Parts brought back are not nodes, so only new nodes join a layout.
    const names = added.flatMap((n) => (typeof n === "string" ? [] : [n.id]));
    if (step.overlap !== undefined) {
      checkOverlap(step.overlap, names, ids, "added");
      nodes = nodes.map((n) =>
        names.includes(n.id) ? withOverlap(n, step.overlap!) : n,
      );
    }
    const touched = [
      ...new Set(added.map((n) => splitPart(addedName(n)).node)),
    ];
    if (step.into !== undefined || step.edges !== undefined) {
      const layout = addInto(scene, step, names, library);
      nodes = nodes.map((n) => (n.id === layout.id ? layout : n));
      return { scene: { ...scene, nodes }, nodes: [...touched, layout.id] };
    }
    return { scene: { ...scene, nodes }, nodes: touched };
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
    if (step.overlap !== undefined && step.overlap !== null) {
      checkOverlap(step.overlap, targets, ids, "set on");
    }
    const nodes = scene.nodes.map((n) =>
      targets.includes(n.id) ? setNode(n, step, library) : n,
    );
    return { scene: { ...scene, nodes }, nodes: [...targets] };
  }
  if ("remove" in step) {
    const named = asList(step.remove);
    for (const name of named) {
      const { node: id } = splitPart(name);
      if (!ids.has(id)) {
        throw new BeatError(
          `there is no node "${id}" to remove${suggest(id, [...ids])}`,
          id,
        );
      }
    }
    // A part goes from its node's drawing, and the node stays, unless
    // the same step removes the whole node. A holder, a Bundle, goes
    // with all it holds, and a layout among that with its items; a
    // node a holder holds leaves the holder's list as it goes.
    const whole = withHeld(
      scene,
      named.filter((name) => splitPart(name).part === undefined),
      library,
    );
    const parts = named.filter((name) => splitPart(name).part !== undefined);
    const nodes = scene.nodes
      .filter((n) => !whole.includes(n.id))
      .map((n) => {
        const gone = parts
          .filter((name) => splitPart(name).node === n.id)
          .map((name) => splitPart(name).part!);
        return gone.length === 0 ? n : hideParts(n, gone);
      })
      .map((n) => withoutHeld(n, whole, library));
    return {
      scene: { ...scene, nodes },
      nodes: [
        ...new Set([...named.map((name) => splitPart(name).node), ...whole]),
      ],
    };
  }
  if ("animate" in step) {
    return { scene: animateParam(scene, step), nodes: [] };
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
    checkColor(step.color);
    if (
      step.lost !== undefined &&
      (typeof step.lost !== "number" || !(step.lost > 0 && step.lost < 1))
    ) {
      throw new BeatError(
        `flow's "lost" is ${JSON.stringify(step.lost)}; give the share of the way the packet gets before it is lost, between 0 and 1, such as 0.6`,
      );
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
  if ("shake" in step || "flash" in step) {
    const [verb, what] =
      "shake" in step ? ["shake", step.shake] : ["flash", step.flash];
    if ("flash" in step) {
      checkColor(step.color);
    }
    if (what === true) {
      return { scene, nodes: [] };
    }
    const list = asList(what);
    known(list, verb, true);
    return {
      scene,
      nodes: [...new Set(list.map((name) => splitPart(name).node))],
    };
  }
  throw new BeatError(
    `is not a step this format knows; use say, add, set, remove, animate, camera, focus, pulse, flow, play, shake or flash`,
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
  const prop = comp?.arranges ?? comp?.holds;
  const layouts = [...library]
    .filter(([, c]) => c.arranges !== undefined || c.holds !== undefined)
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
 * A step's own color, which the player paints with while the step
 * runs: a wrong one is refused here, since nothing evaluates it before
 * the viewer would paint it.
 */
function checkColor(color: string | undefined): void {
  if (color === undefined) {
    return;
  }
  try {
    parseColor(color);
  } catch (err) {
    throw new BeatError(
      `"color": ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Takes keyed parts out of a node's drawing. The node keeps them in
 * "hidden", by name, so an add can bring them back and a later set
 * that changes its props does not bring them back unasked.
 */
function hideParts(n: SceneNode, parts: readonly string[]): SceneNode {
  const hidden = n.hidden ?? [];
  for (const part of parts) {
    if (hidden.includes(part)) {
      throw new BeatError(
        `"${n.id}.${part}" is removed already; {"add": "${n.id}.${part}"} brings it back`,
      );
    }
  }
  return { ...n, hidden: [...hidden, ...parts] };
}

/** Brings back a part a remove took out of its node's drawing. */
function restorePart(
  nodes: readonly SceneNode[],
  ids: ReadonlySet<string>,
  name: string,
): SceneNode[] {
  const { node: id, part } = splitPart(name);
  if (part === undefined) {
    throw new BeatError(
      `add takes nodes like {"id": "ball", "use": "Dot", "props": {…}}; a name, as "${name}" is, brings back a part a remove took away, written "node.part"`,
    );
  }
  if (!ids.has(id)) {
    throw new BeatError(
      `there is no node "${id}" to bring "${name}" back into${suggest(id, [...ids])}`,
      id,
    );
  }
  return nodes.map((n) => {
    if (n.id !== id) {
      return n;
    }
    const hidden = n.hidden ?? [];
    if (!hidden.includes(part)) {
      throw new BeatError(
        hidden.length === 0
          ? `"${name}" was not removed, so there is nothing to bring back; an add of a name brings back a part a remove took away`
          : `"${name}" was not removed; the parts of "${id}" removed are ${hidden.map((h) => `"${id}.${h}"`).join(", ")}`,
      );
    }
    const rest = hidden.filter((h) => h !== part);
    if (rest.length > 0) {
      return { ...n, hidden: rest };
    }
    const { hidden: _, ...out } = n;
    return out;
  });
}

/**
 * The scene after an animate: the param at its last value, or where
 * it was for one that goes there and back; for "t.rate", the clock t
 * at its new rate.
 */
function animateParam(scene: Scene, step: AnimateStep): Scene {
  if (typeof step.animate === "object" && step.animate !== null) {
    const several = `{"animate": {"a": 1, "b": 0.5}}`;
    if (step.to !== undefined) {
      throw new BeatError(
        `"animate" names its params with their values, ${several}, so it takes no "to"; to move one param, write {"animate": "a", "to": 1}`,
      );
    }
    const moves = paramMoves(step);
    if (moves.length === 0) {
      throw new BeatError(
        `"animate" names no param; give each its value, ${several}`,
      );
    }
    const many = moves.find(
      (m) => typeof m.to !== "number" && typeof m.to !== "boolean",
    );
    if (many !== undefined) {
      throw new BeatError(
        `"animate" gives "${many.animate}" ${JSON.stringify(many.to)}, but a step of several params gives each one value, a number or true/false; to go through several values, or to a point, give "${many.animate}" a step of its own`,
      );
    }
    return moves.reduce(moveParam, scene);
  }
  return moveParam(scene, step as ParamMove);
}

/** The scene after one param's move, as {@link animateParam} says. */
function moveParam(scene: Scene, step: ParamMove): Scene {
  const rate = step.animate.endsWith(".rate");
  const name = rate ? step.animate.slice(0, -".rate".length) : step.animate;
  const def = scene.params[name];
  if (def === undefined) {
    throw new BeatError(
      `there is no param "${name}"; declare it in the beat's "params" first`,
    );
  }
  if (isDerived(def)) {
    throw new BeatError(derivedRefusal(name, def, "animate"));
  }
  if (typeof step.to === "string") {
    throw new BeatError(
      `"to": "${step.to}" names a point, which the session turns into the number that stops "${name}" there before the beat is folded; fold the beat through a session, or give "to" a number`,
    );
  }
  const values = animateTargets(step);
  const back = step.back === true || step.times !== undefined;
  if (typeof step.to === "object") {
    if (
      values.length === 0 ||
      !values.every((v) => typeof v === "number" && Number.isFinite(v))
    ) {
      throw new BeatError(
        `"to" as a list goes through numbers in turn, such as [3, 4, 5]`,
      );
    }
    if (back) {
      throw new BeatError(
        `"to" lists values to go through in turn, so it cannot also go there and back; to return, end the list where it started, [3, 4, 3]`,
      );
    }
  }
  if (rate) {
    if (integrandOf(def) !== undefined) {
      throw new BeatError(clockRefusal(name, "animate", def));
    }
    if (!isClock(def)) {
      throw new BeatError(
        `"${step.animate}" is the rate of a clock, but param "${name}" is not a clock; animate "${name}" itself, or declare it {"value": 0, "clock": true}`,
      );
    }
    if (!values.every((v) => typeof v === "number")) {
      throw new BeatError(
        `a clock's rate is a number: 1 is real time, 0.1 slow motion, 0 a freeze`,
      );
    }
    const last = values.at(-1) as number;
    const rateNow = back ? (clockRate(def) ?? 1) : last;
    return {
      ...scene,
      params: { ...scene.params, [name]: { ...def, rate: rateNow } },
    };
  }
  if (isClock(def)) {
    throw new BeatError(clockRefusal(name, "animate", def));
  }
  if (!values.every((v) => typeof v === typeof def.value)) {
    throw new BeatError(
      `param "${name}" is a ${typeof def.value}, but "to" is ${JSON.stringify(step.to)}`,
    );
  }
  if (back && typeof def.value !== "number") {
    throw new BeatError(
      `param "${name}" is a ${typeof def.value}; only a number goes there and back`,
    );
  }
  if (isScrub(def)) {
    // Each value names one moment of the story only while the param
    // never comes back down.
    if (back) {
      throw new BeatError(
        `param "${name}" scrubs the story, so it only ever rises and cannot go there and back; animate it on to where the story takes it next, or give the gesture a param of its own`,
      );
    }
    let was = def.value as number;
    for (const v of values as number[]) {
      if (v < was) {
        throw new BeatError(scrubFall(name, was, `"to" takes it down to ${v}`));
      }
      was = v;
    }
  }
  const value = back ? def.value : values.at(-1)!;
  return {
    ...scene,
    params: { ...scene.params, [name]: { ...def, value } },
  };
}

/**
 * Why a param that scrubs the story cannot come down, for the errors
 * that refuse to take it lower: `how` says what would have.
 */
function scrubFall(name: string, was: number, how: string): string {
  return `param "${name}" scrubs the story, so it only ever rises: it stands at ${was} here, and ${how}. Keep it at ${was} or more, or give the fall a param of its own`;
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

/**
 * What a set or an add says its nodes pass over or lie in on purpose:
 * other nodes in the scene, whole, since the warnings it quiets are
 * between nodes. Of several nodes a step names, each may be named for
 * the others, and leaves itself out (withOverlap).
 */
function checkOverlap(
  named: unknown,
  own: readonly string[],
  ids: ReadonlySet<string>,
  verb: "set on" | "added",
): void {
  if (
    !(typeof named === "string" || Array.isArray(named)) ||
    asList(named as string | readonly string[]).some(
      (v) => typeof v !== "string",
    )
  ) {
    throw new BeatError(
      `"overlap" names the nodes it passes over or into on purpose, an id or a list of them: {"set": "bill", "place": {"inside": "hopper"}, "overlap": "hopper"}`,
    );
  }
  for (const name of asList(named as string | readonly string[])) {
    const { node, part } = splitPart(name);
    if (!ids.has(node)) {
      throw new BeatError(
        `"overlap" names "${name}", but there is no node "${node}"${suggest(node, [...ids])}`,
        node,
      );
    }
    if (part !== undefined) {
      throw new BeatError(
        `"overlap" names "${name}", a part; name the whole node, "${node}", since what it quiets is between nodes`,
      );
    }
    if (own.length === 1 && own[0] === node) {
      throw new BeatError(
        `"overlap" names "${name}", which is the node it is ${verb}; name the others it passes over or into`,
      );
    }
  }
}

/** A node with what it passes over or into on purpose, itself left out. */
function withOverlap(
  n: SceneNode,
  named: string | readonly string[],
): SceneNode {
  const others = asList(named).filter((id) => id !== n.id);
  if (others.length === 0) {
    const { overlap: _, ...rest } = n;
    return rest;
  }
  return { ...n, overlap: others };
}

/**
 * A set's change to a list of labels or notes, item by item rather
 * than the list sent again whole: {"add": [...], "drop": ["albumen"]}.
 * Only an object with nothing but those two keys is one, so no prop
 * that takes an object is mistaken for it.
 */
interface ListEdit {
  readonly add?: readonly PropValue[];
  readonly drop?: readonly string[];
}

function isListEdit(v: PropValue): v is ListEdit {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    return false;
  }
  const keys = Object.keys(v);
  return keys.length > 0 && keys.every((k) => k === "add" || k === "drop");
}

/**
 * An item's key in a keyed list, as Callouts and Notes key theirs: its
 * own "key", or the name of the part its "to" names, or that node.
 */
function itemKey(item: unknown): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const { key, to } = item as { key?: unknown; to?: unknown };
  if (typeof key === "string") {
    return key;
  }
  if (typeof to !== "string") {
    return undefined;
  }
  const { node, part } = splitPart(to);
  return part ?? node;
}

/**
 * The keys of a list's items: as the node's component keys them, if it
 * says (`itemKeys`), and otherwise each by `itemKey`.
 */
type ListKeys = (list: readonly PropValue[]) => (string | undefined)[];

function listKeys(n: SceneNode, prop: string, library: Library): ListKeys {
  const comp = library.get(n.use);
  return (list) => {
    const own = comp?.itemKeys?.({ ...(n.props ?? {}), [prop]: list }, prop);
    return own === undefined || own.length !== list.length
      ? list.map(itemKey)
      : [...own];
  };
}

/**
 * What to say of a key no item of a list has, where the name is near
 * one it has: "tab.tokens" for the item whose "to" it is, keyed
 * "tokens"; "cDist" for the item to "side.ext.cDist", keyed by its
 * whole name inside its node, "ext.cDist"; or a key spelled alike.
 */
function keyHint(name: string, have: readonly string[]): string {
  const own = name.slice(name.indexOf(".") + 1);
  if (name.includes(".") && have.includes(own)) {
    return ` (an item to a part is keyed by its "to" without the node: "${own}")`;
  }
  const within = have.filter((k) => k.endsWith(`.${name}`));
  if (within.length > 0) {
    return ` (an item to a part inside a version or a group is keyed by its "to" without the node, its whole name inside the node: ${within.map((k) => `"${k}"`).join(" or ")})`;
  }
  return suggest(name, have);
}

/**
 * Applies a list edit: drops the items keyed as "drop" lists, each by
 * its key in the list as it was, then adds each item of "add", in place
 * of the item with its key if there is one, so a label's text can
 * change where it stands, and at the end otherwise.
 *
 * It asks a list's keys once for the drops and once for each item
 * added, and never changes a list it asked about: a fold whose
 * components run elsewhere has each question answered in a round of
 * its own (core's manifest.ts).
 */
function editList(
  n: SceneNode,
  prop: string,
  current: PropValue | undefined,
  edit: ListEdit,
  keysOf: ListKeys = (list) => list.map(itemKey),
): PropValue {
  const where = `node "${n.id}": prop "${prop}"`;
  if (isRecord(current) || (current === undefined && isRecord(edit.add))) {
    return editRecord(where, prop, isRecord(current) ? current : {}, edit);
  }
  if (current !== undefined && !Array.isArray(current)) {
    throw new BeatError(
      `${where}: "add" and "drop" change a list of labels or notes item by item, but "${prop}" is not a list here; set it whole`,
    );
  }
  // As written, before it is trusted to hold what a list edit does.
  const { add, drop } = edit as { add?: unknown; drop?: unknown };
  if (
    (add !== undefined && !Array.isArray(add)) ||
    (drop !== undefined &&
      (!Array.isArray(drop) || drop.some((d) => typeof d !== "string")))
  ) {
    throw new BeatError(
      `${where}: a list edit is {"add": [items…], "drop": ["key", …]}: items to add, and the keys of items to take away`,
    );
  }
  let items: readonly PropValue[] = [
    ...((current ?? []) as readonly PropValue[]),
  ];
  if ((edit.drop ?? []).length > 0) {
    const keys = keysOf([...items]);
    const dropped = new Set<number>();
    for (const name of edit.drop ?? []) {
      const at = keys.findIndex((k, i) => k === name && !dropped.has(i));
      if (at < 0) {
        const have = keys.filter((k): k is string => k !== undefined);
        const hint = keyHint(name, have);
        throw new BeatError(
          `${where}: "drop" names "${name}", but no item of "${prop}" is keyed so${hint}; ${have.length > 0 ? `its keys are ${have.map((k) => `"${k}"`).join(", ")}` : items.length === 0 ? "it is empty" : "none of its items has a key"}`,
        );
      }
      dropped.add(at);
    }
    items = items.filter((_, i) => !dropped.has(i));
  }
  for (const item of edit.add ?? []) {
    // The keys with it at the end: the items' own, then its own.
    const keys = keysOf([...items, item]);
    const key = keys.at(-1);
    if (key === undefined) {
      throw new BeatError(
        `${where}: an item to add needs "to", the part it names, or a "key", so it can be found again; got ${JSON.stringify(item)}`,
      );
    }
    const at = keys.slice(0, -1).indexOf(key);
    items =
      at < 0 ? [...items, item] : items.map((x, i) => (i === at ? item : x));
  }
  return [...items];
}

function isRecord(v: unknown): v is Readonly<Record<string, PropValue>> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Applies an edit to a prop keyed by name, as a Map's lines, places and
 * territories are: drops the names "drop" lists, then adds each entry
 * of "add", an object of names, in place of the entry of that name if
 * there is one, to change it, and after the rest otherwise.
 */
function editRecord(
  where: string,
  prop: string,
  current: Readonly<Record<string, PropValue>>,
  edit: ListEdit,
): PropValue {
  const { add, drop } = edit as { add?: unknown; drop?: unknown };
  if (
    (add !== undefined && !isRecord(add)) ||
    (drop !== undefined &&
      (!Array.isArray(drop) || drop.some((d) => typeof d !== "string")))
  ) {
    // Not an edit, but entries that happen to be named "add" or "drop",
    // set whole as any other value is.
    return edit;
  }
  const out: Record<string, PropValue> = { ...current };
  for (const name of (drop ?? []) as readonly string[]) {
    if (!(name in out)) {
      const have = Object.keys(out);
      throw new BeatError(
        `${where}: "drop" names "${name}", but "${prop}" has no entry so named${suggest(name, have)}; ${have.length > 0 ? `its names are ${have.map((k) => `"${k}"`).join(", ")}` : "it is empty"}`,
      );
    }
    delete out[name];
  }
  return { ...out, ...((add ?? {}) as Record<string, PropValue>) };
}

/**
 * A set's value for a keyed list taken as changes to its entries rather
 * than the whole list: an object, not an expression, whose "add" (a
 * list of items) and "drop" (a list of keys) edit the list, and whose
 * other fields merge into the entries they name, as props merge,
 * {"labels": {"la": {"show": 1}}}. Any of the three may come with the
 * others: {"drop": ["yolk"], "la": {"show": 1}}. An entry keyed "add"
 * or "drop" merges as any other, {"add": {"show": 1}}, since its value
 * is no list. Undefined where the value stands for the whole list.
 */
function keyedChange(
  current: PropValue | undefined,
  v: PropValue,
):
  | {
      readonly edit: ListEdit;
      readonly merge: Readonly<Record<string, PropValue>>;
    }
  | undefined {
  if (!Array.isArray(current) || !isRecord(v) || isExpression(v)) {
    return undefined;
  }
  const edit: { add?: readonly PropValue[]; drop?: readonly string[] } = {};
  const merge: Record<string, PropValue> = {};
  for (const [name, value] of Object.entries(v)) {
    if (name === "add" && Array.isArray(value)) {
      edit.add = value;
    } else if (name === "drop" && Array.isArray(value)) {
      edit.drop = value as readonly string[];
    } else {
      merge[name] = value;
    }
  }
  return { edit, merge };
}

/**
 * Applies a keyed change to a list: its drops, then its merges, then
 * its additions, so a merge names an entry that stays and an item added
 * with the key of one merged replaces it where it stands. An entry both
 * dropped and merged into is refused, as the two contradict.
 */
function changeList(
  n: SceneNode,
  prop: string,
  current: readonly PropValue[],
  change: NonNullable<ReturnType<typeof keyedChange>>,
  keysOf: ListKeys,
): PropValue {
  const { edit, merge } = change;
  const both = (edit.drop ?? []).filter(
    (name) => typeof name === "string" && name in merge,
  );
  if (both.length > 0) {
    throw new BeatError(
      `node "${n.id}": prop "${prop}": "${both[0]}" is both dropped and changed in one set; drop it, or change it`,
    );
  }
  let list: PropValue = current;
  if (edit.drop !== undefined) {
    list = editList(n, prop, list, { drop: edit.drop }, keysOf);
  }
  if (Object.keys(merge).length > 0) {
    list = mergeEntries(n, prop, list as readonly PropValue[], merge, keysOf);
  }
  if (edit.add !== undefined) {
    list = editList(n, prop, list, { add: edit.add }, keysOf);
  }
  return list;
}

/**
 * Merges into entries of a keyed list by their keys, as a set merges
 * props: each entry named takes the fields given, a field set to null
 * goes, and an entry set to null is taken out. Each keeps its place,
 * so its key path, and what a transition matches on, holds. A key the
 * list lacks is refused, naming the keys it has; a new entry comes in
 * by "add". The list's keys are asked once, as `editList` asks them.
 */
function mergeEntries(
  n: SceneNode,
  prop: string,
  current: readonly PropValue[],
  merge: Readonly<Record<string, PropValue>>,
  keysOf: ListKeys = (list) => list.map(itemKey),
): PropValue {
  const where = `node "${n.id}": prop "${prop}"`;
  const keys = keysOf([...current]);
  const have = keys.filter((k): k is string => k !== undefined);
  const items: (PropValue | undefined)[] = [...current];
  for (const [name, change] of Object.entries(merge)) {
    const at = keys.indexOf(name);
    if (at < 0) {
      const hint = keyHint(name, have);
      throw new BeatError(
        `${where}: {"${prop}": {"${name}": {…}}} changes the item keyed "${name}", but no item of "${prop}" is keyed so${hint}; ${have.length > 0 ? `its keys are ${have.map((k) => `"${k}"`).join(", ")}` : current.length === 0 ? "it is empty" : "none of its items has a key"}. To put a new one in, {"${prop}": {"add": [{…}]}}`,
      );
    }
    if (change === null) {
      items[at] = undefined;
      continue;
    }
    const item = items[at];
    if (!isRecord(change) || isExpression(change) || !isRecord(item)) {
      throw new BeatError(
        `${where}: the item keyed "${name}" changes by the fields it is given, merged as props are, {"${prop}": {"${name}": {"show": 1}}}; null takes it out. To replace it whole, {"${prop}": {"add": [{…}]}}`,
      );
    }
    const out: Record<string, PropValue> = { ...item };
    for (const [field, value] of Object.entries(change)) {
      if (value === null) {
        delete out[field];
      } else {
        out[field] = value;
      }
    }
    items[at] = out;
  }
  return items.filter((x): x is PropValue => x !== undefined);
}

/**
 * Refuses a prop named as a path into a list, "labels.la.show", which
 * no prop is: one entry of a keyed list is changed by a merge into it.
 */
function dottedProp(n: SceneNode, name: string, value: PropValue): never {
  const [prop, ...path] = name.split(".");
  let nested: PropValue = value;
  for (const k of path.reverse()) {
    nested = { [k]: nested };
  }
  throw new BeatError(
    `node "${n.id}": "${name}" is no prop; to change one item of a keyed list, merge into it by its key: {"props": {"${prop}": ${JSON.stringify(nested)}}}`,
  );
}

function setNode(n: SceneNode, step: SetStep, library: Library): SceneNode {
  let props: Record<string, PropValue> = { ...(n.props ?? {}) };
  for (const [k, v] of Object.entries(step.props ?? {})) {
    if (k.includes(".") && !(k in props)) {
      dottedProp(n, k, v);
    }
    if (v === null) {
      delete props[k];
      continue;
    }
    const change = keyedChange(props[k], v);
    if (change !== undefined) {
      props[k] = changeList(
        n,
        k,
        props[k] as readonly PropValue[],
        change,
        listKeys(n, k, library),
      );
    } else if (isListEdit(v)) {
      props[k] = editList(n, k, props[k], v, listKeys(n, k, library));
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
  // An overlap declared holds through the step and where it lands the
  // node, until a later set sends it somewhere else.
  if (
    step.overlap === null ||
    (step.overlap === undefined && step.place !== undefined)
  ) {
    const { overlap: _, ...rest } = out;
    out = rest;
  } else if (step.overlap !== undefined) {
    out = withOverlap(out, step.overlap);
  }
  if (step.backdrop !== undefined) {
    out = { ...out, backdrop: step.backdrop };
  }
  if (step.space === null) {
    const { space: _, ...rest } = out;
    out = rest;
  } else if (step.space !== undefined) {
    out = { ...out, space: step.space };
  }
  if (step.versions === null) {
    const { versions: _, ...rest } = out;
    out = rest;
  } else if (step.versions !== undefined) {
    out = { ...out, versions: step.versions };
  }
  if (step.cite === null) {
    const { cite: _, ...rest } = out;
    out = rest;
  } else if (step.cite !== undefined) {
    out = { ...out, cite: step.cite };
  }
  if (step.confidence === null) {
    const { confidence: _, ...rest } = out;
    out = rest;
  } else if (step.confidence !== undefined) {
    out = { ...out, confidence: step.confidence };
  }
  if (step.link === null) {
    const { link: _, ...rest } = out;
    out = rest;
  } else if (step.link !== undefined) {
    out = { ...out, link: step.link };
  }
  return out;
}

function addHint(scene: Scene, id: string): string {
  if (id in scene.params) {
    return `; "${id}" is a param, which an animate moves: {"animate": {"${id}": 1}, "at": "word", "ease": "snap"} sets it at once on its word, and names several as readily`;
  }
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
  if ("animate" in step) {
    return animateCue(step, index, words, current, previousChange, lines);
  }
  const flow = "flow" in step;
  if (step.stagger === "names") {
    if (!("play" in step)) {
      throw new BeatError(
        `"stagger": "names" times a play step's notes by the words that name them; a step of nodes takes "stagger": true, or a word per node in "at"`,
      );
    }
    if (words !== undefined) {
      throw new BeatError(
        `"stagger": "names" finds each note's word in the line itself; leave "at" out, or give "at" a word per note and leave "stagger" out`,
      );
    }
    const starts = spokenNotes(step, current);
    const stagger = staggerOf(step, member, arrivals, starts.length)!;
    return {
      step: index,
      line: current === null ? null : current.id,
      start: starts[0]!,
      span: resolveSpan(step, current, lines),
      ease: step.ease ?? "smooth",
      style: step.style,
      stagger: starts.length < 2 ? null : { ...stagger, starts },
      play: true,
    };
  }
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
    ...("camera" in step ? { camera: true } : {}),
    ...("play" in step ? { play: true } : {}),
  };
}

/**
 * The cue of an animate. One through several values has a stage for
 * each: on its own word when "at" lists one per value, which must come
 * in the order they are said, or spread evenly over the span. One that
 * goes there and back runs its swings over its span, or, with no
 * "over", for as long as that many natural swings take.
 */
function animateCue(
  step: AnimateStep,
  index: number,
  words: readonly string[] | undefined,
  current: Line | null,
  previousChange: number | null,
  lines: ReadonlyMap<string, Line>,
): Omit<Cue, "nodes"> {
  const count =
    typeof step.to === "object" && step.to !== null
      ? step.to.length
      : undefined;
  let start: Anchor;
  let starts: Anchor[] | undefined;
  if (words === undefined) {
    start = resolveStart(
      step.at as string | undefined,
      current,
      previousChange,
      lines,
    );
  } else {
    if (count === undefined) {
      throw new BeatError(
        `"at" lists words, one per value, but "to" is one value; give "to" a list of values to go through, one per word, such as "to": [3, 4, 5], or give "at" one word`,
      );
    }
    if (words.length !== count) {
      throw new BeatError(
        `"at" lists ${words.length} word${words.length === 1 ? "" : "s"} for ${count} value${count === 1 ? "" : "s"} of "to"; give one word per value, in the same order, or one word and "over" to spread them evenly`,
      );
    }
    if (words.includes("after")) {
      throw new BeatError(
        `"at" lists the words each value is reached from, so each must be a word of the narration, "start" or "end"; "after" names no word`,
      );
    }
    starts = walkWords(words, current, previousChange, lines);
    const order = [...lines.keys()];
    const position = (a: Anchor): number => {
      switch (a.kind) {
        case "beat-start":
          return -1;
        case "line-start":
          return order.indexOf(a.line) * 1e4;
        case "line-end":
          return order.indexOf(a.line) * 1e4 + 9999;
        case "word":
          return order.indexOf(a.line) * 1e4 + 1 + a.word;
        case "after":
          return -1;
      }
    };
    for (let k = 1; k < starts.length; k++) {
      if (position(starts[k]!) < position(starts[k - 1]!)) {
        throw new BeatError(
          `"at" names "${words[k]}" for value ${k + 1}, but it is said before "${words[k - 1]}", the word for value ${k}; the values are reached in the order their words are said`,
        );
      }
    }
    start = starts[0]!;
  }
  const times =
    step.times ?? (step.back === true && count === undefined ? 1 : undefined);
  return {
    step: index,
    line: current === null ? null : current.id,
    start,
    span: resolveSpan(step, current, lines),
    ease: step.ease ?? "smooth",
    style: step.style,
    stagger: null,
    params: paramMoves(step).map((m) => m.animate),
    ...(times === undefined ? {} : { times }),
    ...(count === undefined
      ? {}
      : { stages: { count, ...(starts === undefined ? {} : { starts }) } }),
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
  if (comp.holds !== undefined) {
    return { layout: true };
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
      ? asList(step.add).map(addedName)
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
      ? asList(step.add).map(addedName)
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

/** A note's letter and accidental, as a play step names it. */
const NOTE_LABEL = /^([A-Ga-g])(#|♯|b|♭)?(-?\d)?$/;

/** The accidental a spoken or written sign stands for. */
function accidentalOf(sign: string | undefined): "" | "#" | "b" {
  return sign === "#" || sign === "♯" || sign === "sharp"
    ? "#"
    : sign === "b" || sign === "♭" || sign === "flat"
      ? "b"
      : "";
}

/**
 * Where each note of a play step is said in its line: the next word, in
 * order, that names it in capitals, "F sharp", "F#" and "F♯" alike, so
 * "C, G, D, A" times four notes without picking words by hand. A
 * capital A that starts a sentence and runs straight on into the next
 * word, "A fifth up", is the article, not the note.
 */
function spokenNotes(step: PlayStep, current: Line | null): Anchor[] {
  if (current === null) {
    throw new BeatError(
      `"stagger": "names" finds each note's name in the line, and this play step comes before any line; put it after the "say" that names the notes`,
    );
  }
  const text = current.text;
  const words = current.words;
  const out: Anchor[] = [];
  let from = 0;
  for (const entry of playOf(step).entries) {
    const m = NOTE_LABEL.exec(entry.label);
    if (m === null) {
      throw new BeatError(
        `"stagger": "names" times each note by its spoken name, and ${entry.label.includes("+") ? `the chord ${entry.label}` : `"${entry.label}"`} has none to find; give "at" a word per entry instead`,
      );
    }
    const letter = m[1]!.toUpperCase();
    const accidental = accidentalOf(m[2]);
    const spoken =
      letter +
      (accidental === "#" ? " sharp" : accidental === "b" ? " flat" : "");
    let found = -1;
    for (let i = from; i < words.length && found < 0; i++) {
      const w = words[i]!;
      const written = text.slice(w.start, w.end);
      const own = /^([A-G])(b)?$/.exec(written);
      if (own === null || own[1] !== letter) {
        continue;
      }
      // Its accidental: written into the word ("Bb"), signed right after
      // it ("F#", "B♭"), or said as the next word ("F sharp").
      const next = words[i + 1];
      const said =
        own[2] ??
        (/[#♯♭]/.test(text[w.end] ?? "") ? text[w.end] : undefined) ??
        (next !== undefined &&
        (next.text === "sharp" || next.text === "flat") &&
        /^\s+$/.test(text.slice(w.end, next.start))
          ? next.text
          : undefined);
      if (accidentalOf(said) !== accidental) {
        continue;
      }
      if (letter === "A" && accidental === "") {
        const before = text.slice(0, w.start);
        const after = text.slice(w.end, next?.start ?? text.length);
        if (/(^|[.!?]\s*)$/.test(before) && /^\s+$/.test(after)) {
          continue;
        }
      }
      found = i;
    }
    if (found < 0) {
      throw new BeatError(
        `"stagger": "names" finds no "${spoken}" for ${entry.label} ${out.length === 0 ? "in the line" : "after the previous note's name"}; say the notes in the order they play, each name in capitals ("${spoken}"), or give "at" a word per note`,
      );
    }
    out.push({ kind: "word", line: current.id, word: found });
    from = found + 1;
  }
  return out;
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
    let word = w;
    if (plain && at !== null) {
      const from = at;
      const ahead = (target: string): Anchor | undefined => {
        for (let l = from.line; l < order.length; l++) {
          const line = order[l]!;
          const i = line.words.findIndex(
            (x, k) => (l > from.line || k >= from.word) && x.text === target,
          );
          if (i >= 0) {
            return { kind: "word", line: line.id, word: i };
          }
        }
        return undefined;
      };
      anchor = ahead(w.toLowerCase());
      // Said nowhere exactly so, ahead or in the current line, where it
      // would be found alone: a looser form, if only one is said.
      if (
        anchor === undefined &&
        current?.words.some((x) => x.text === w.toLowerCase()) !== true
      ) {
        const scope = order.slice(from.line);
        if (current !== null && !scope.includes(current)) {
          scope.push(current);
        }
        const forms = looseForms(w, scope);
        if (forms.length === 1) {
          word = forms[0]!;
          anchor = ahead(word);
        }
      }
    }
    anchor ??= resolveStart(word, current, previousChange, lines);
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
  // An animate runs over its line unless told otherwise, but a gesture
  // there and back, a flick or a nod, has a natural pace of its own.
  const gesture =
    "animate" in step && (step.back === true || step.times !== undefined);
  const over =
    step.over ?? ("animate" in step && !gesture ? "line" : undefined);
  if (over === undefined) {
    return { kind: "default" };
  }
  // "end" runs to the end of the line as "line" does, unless the line
  // says the word "end", which it has always named.
  const toEnd =
    over === "line" ||
    (over === "end" && current?.words.some((w) => w.text === "end") !== true);
  if (toEnd) {
    return current === null
      ? { kind: "default" }
      : { kind: "line", line: current.id };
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
  // A word the step's own line never says but another line does: say
  // which, and how to name it there.
  const said = (l: Line) => l.words.some((w) => w.text === bare(text));
  const others =
    colon > 0 || said(line) ? [] : [...lines.values()].filter(said);
  return findAmong(
    ref,
    text,
    [line],
    `line ${line.id}`,
    others.map((l) => l.id),
  );
}

/** A word as a line has it, without "#n" or capitals. */
function bare(text: string): string {
  const hash = text.lastIndexOf("#");
  return (hash > 0 ? text.slice(0, hash) : text).toLowerCase();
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

/**
 * Finds `word` or `word#n` in some lines, or says what words there are,
 * or, for a word found nowhere there, which `elsewhere` lines say it.
 */
function findAmong(
  ref: string,
  word: string,
  lines: readonly Line[],
  where: string,
  elsewhere: readonly string[] = [],
): { line: Line; word: number } {
  let text = word;
  let occurrence = 1;
  const hash = text.lastIndexOf("#");
  if (hash > 0) {
    occurrence = Number(text.slice(hash + 1));
    text = text.slice(0, hash);
  }
  const target = text.toLowerCase();
  // A phrase the line says, word for word, is anchored at its first
  // word: "interest on interest" is the "interest" that begins it.
  const phrase = phraseAt(target, occurrence, lines);
  if (phrase !== undefined) {
    return phrase;
  }
  let seen = 0;
  for (const line of lines) {
    for (let i = 0; i < line.words.length; i++) {
      if (line.words[i]!.text === target && ++seen === occurrence) {
        return { line, word: i };
      }
    }
  }
  // A word written with the punctuation around it in the line, such as
  // "--model" or "/fast", is the word that punctuation leads: "--model"
  // is not the "model" said earlier without it.
  if (seen === 0) {
    const written = writtenWord(target, occurrence, lines);
    if (written !== undefined) {
      return written;
    }
  }
  // Only a word written exactly as said resolves as it always has. A
  // looser match is tried only where that found nothing, so no anchor
  // that resolved before moves.
  const forms = looseForms(text, lines).filter((f) => f !== target);
  if (seen > 0) {
    // Counting the other forms too, the occurrence asked for may be
    // there: say how to name it, rather than guess that it was meant.
    const prefix = ref.endsWith(word) ? ref.slice(0, -word.length) : "";
    const counts = new Map<string, number>();
    let k = 0;
    let named: string | undefined;
    for (const line of lines) {
      for (const w of line.words) {
        if (w.text !== target && !forms.includes(w.text)) {
          continue;
        }
        const n = (counts.get(w.text) ?? 0) + 1;
        counts.set(w.text, n);
        if (++k === occurrence) {
          named = `${prefix}${w.text}${n > 1 ? `#${n}` : ""}`;
        }
      }
    }
    const also =
      forms.length === 0
        ? ""
        : named === undefined
          ? `; with ${quoteWords(forms)} counted too, it is said only ${k} times`
          : `; it also says ${quoteWords(forms)}, and counting ${forms.length === 1 ? "that" : "those"} too, #${occurrence} is "${named}": write that to mean it`;
    throw new BeatError(
      `"${ref}": ${where} has "${text}" only ${seen} time${seen === 1 ? "" : "s"}${also}${reservedHint(ref, text, seen)}`,
    );
  }
  if (forms.length === 1) {
    return findAmong(
      ref,
      hash > 0 ? `${forms[0]}#${occurrence}` : forms[0]!,
      lines,
      where,
    );
  }
  if (forms.length > 1) {
    throw new BeatError(
      `"${text}" is not a word of ${where}, which says ${forms.length === 2 ? "both " : ""}${quoteWords(forms)}; name the one you mean`,
    );
  }
  if (elsewhere.length > 0) {
    const names = elsewhere.slice(0, 3).map((id) => `"${id}:${word}"`);
    throw new BeatError(
      `"${text}" is not a word of ${where}; it is in ${elsewhere.slice(0, 3).join(" and ")}, so write ${names.join(" or ")} to time it there`,
    );
  }
  const words = [...new Set(lines.flatMap((l) => l.words.map((w) => w.text)))];
  const hint = suggest(target, words);
  const one = /\s/.test(text.trim())
    ? " An anchor is one word, or a phrase its line says word for word; name the first word of the phrase."
    : /\d,\d/.test(text)
      ? ` A number's commas part it into words: "${text}" is ${quoteWords(text.split(",")).replace(/ and (?=[^,]*$)/, " then ")}; name the first.`
      : "";
  throw new BeatError(
    `"${text}" is not a word of ${where}${hint}.${one} Its words: ${words.join(", ")}`,
  );
}

/**
 * The `occurrence`th place where some lines say a phrase of several
 * words, in order with nothing between, as its first word; undefined
 * for a single word, or a phrase they never say so.
 */
function phraseAt(
  target: string,
  occurrence: number,
  lines: readonly Line[],
): { line: Line; word: number } | undefined {
  const parts = target
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((p) => p !== "");
  if (parts.length < 2) {
    return undefined;
  }
  let seen = 0;
  for (const line of lines) {
    for (let i = 0; i + parts.length <= line.words.length; i++) {
      if (
        parts.every((p, j) => line.words[i + j]!.text === p) &&
        ++seen === occurrence
      ) {
        return { line, word: i };
      }
    }
  }
  return undefined;
}

/**
 * The words "at" and "over" reserve: alone, "start" and "end" are the
 * line's own start and end and "after" is when the change before ends,
 * whatever the line says. The spoken word takes its occurrence,
 * "end#1", as any word may, so a line that says "to the end" is named
 * at its word with "end#1", or "l3:end#1" from another line.
 */
export const RESERVED_WORDS = ["start", "end", "after"] as const;

/**
 * For a reserved word asked for past the times its line says it, as
 * "start#2" where the line says "start" once: that "#1" is the word.
 */
function reservedHint(ref: string, text: string, seen: number): string {
  const word = text.toLowerCase();
  if (!(RESERVED_WORDS as readonly string[]).includes(word)) {
    return "";
  }
  const prefix = ref.slice(0, ref.length - ref.replace(/^[^:]*:/, "").length);
  const counted =
    seen === 1
      ? `"${prefix}${word}#1"`
      : `"${prefix}${word}#1" to "${prefix}${word}#${seen}"`;
  return `. "${word}" alone ${word === "after" ? "is when the change before ends" : `is the line's ${word}`}, not the word; the spoken "${word}" is ${counted}, counted from 1`;
}

/**
 * The `occurrence`th word whose text in its line, with the punctuation
 * just before and after it, is `target` (in lower case): "--model",
 * "/fast", "`-p`". Undefined for a target with no punctuation around a
 * word, or one written nowhere so.
 */
function writtenWord(
  target: string,
  occurrence: number,
  lines: readonly Line[],
): { line: Line; word: number } | undefined {
  const m = /^([^\p{L}\p{N}_]*)(.+?)([^\p{L}\p{N}_]*)$/u.exec(target);
  const before = m?.[1] ?? "";
  const core = m?.[2] ?? "";
  const after = m?.[3] ?? "";
  if (before === "" && after === "") {
    return undefined;
  }
  let seen = 0;
  for (const line of lines) {
    const text = line.text.toLowerCase();
    for (let i = 0; i < line.words.length; i++) {
      const w = line.words[i]!;
      if (
        w.text === core &&
        text.slice(w.start - before.length, w.start) === before &&
        w.start >= before.length &&
        text.slice(w.end, w.end + after.length) === after &&
        ++seen === occurrence
      ) {
        return { line, word: i };
      }
    }
  }
  return undefined;
}

/**
 * A word as said or written, for a loose match: in lower case, curly
 * apostrophes straight, punctuation around it gone, and a possessive's
 * 's or plural's ' dropped, so "Nvidia's," reads "nvidia".
 */
function plainWord(word: string): string {
  return word
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, "")
    .replace(/'s$/u, "");
}

/** Whether one plain word is the other with a plural ending: s, es, ies for y. */
function pluralOf(word: string, stem: string): boolean {
  // Shorter stems are other words: "as" is not "a" twice.
  if (stem.length < 3) {
    return false;
  }
  return (
    word === `${stem}s` ||
    word === `${stem}es` ||
    (stem.endsWith("y") && word === `${stem.slice(0, -1)}ies`)
  );
}

/**
 * The words of some lines a reference names loosely, each once, in the
 * order first said: the same word in any case, with punctuation, a
 * possessive or a plural ending added or taken away. "Nvidia" finds
 * "Nvidia's", and "column" finds "columns".
 */
function looseForms(ref: string, lines: readonly Line[]): string[] {
  const want = plainWord(ref);
  if (want === "") {
    return [];
  }
  const out: string[] = [];
  for (const line of lines) {
    for (const w of line.words) {
      const have = plainWord(w.text);
      if (
        !out.includes(w.text) &&
        (have === want || pluralOf(have, want) || pluralOf(want, have))
      ) {
        out.push(w.text);
      }
    }
  }
  return out;
}

function quoteWords(words: readonly string[]): string {
  const q = words.map((w) => `"${w}"`);
  return q.length === 1
    ? q[0]!
    : `${q.slice(0, -1).join(", ")} and ${q.at(-1)}`;
}

/** Folds a whole log of beats from an empty scene. */
export function foldBeats(
  beats: readonly Beat[],
  from: Scene,
  library: Library = standardLibrary(),
): Scene {
  let scene = from;
  for (const beat of beats) {
    scene = foldBeat(scene, beat, library).end;
  }
  return scene;
}
