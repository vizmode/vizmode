/**
 * A beat's drawings made ready before it plays (#240).
 *
 * A part a render keeps apart (memo.ts's `keptPart`) is drawn once and
 * taken after, but the frame that first needs it draws it: a fan worm's
 * crown at each step of its opening, each built the first time the
 * withdraw passes through it, costs that frame some 7 ms on a phone,
 * nine times over. What a beat's frames will draw is known once it is
 * folded, whatever its narration's timing, which only says when: the
 * scene after each step, every value an animate carries a param
 * through, every set node's props on their way. So the player draws
 * those moments before the beat plays, no one seeing them, and the
 * frames then take what they kept.
 *
 * The moments are each state and each motion at eighths of the way,
 * its ends included: the parts they hold are each made then, as are
 * those a render chooses by how far a motion has got where an eighth
 * lands on them. A part that grows while it is kept, drawing as frames
 * ask (memo.ts's `keepWarm`), says what the beat's frames will ask of
 * it, from how far the props of the render holding it go over those
 * moments, the least and the most each takes: a fan worm's crown each
 * step of opening between the two, a snake's body each point of its
 * crawl. Each is one more moment, a step it takes. The moments are
 * bounded, `WARM_MOMENTS` to a beat, states first and steps last, so
 * that a beat that moves too much leaves the last of its parts' steps
 * to its frames. A moment costs about what a frame of it costs, and
 * what it makes. A check credits a part only as these moments left it
 * (core's frame-cost.ts): they are drawn by the same function, so what
 * the check credits is what the player made.
 */

import type { Folded, Step } from "./beat.ts";
import { animateTargets, moveOf } from "./beat.ts";
import type { Library } from "./component.ts";
import type { Blend, EvaluateOptions } from "./evaluate.ts";
import { evaluateScene } from "./evaluate.ts";
import { madeAnew } from "./made.ts";
import type { Held } from "./memo.ts";
import { warmOf, withParts } from "./memo.ts";
import type { Scene } from "./scene.ts";
import { paramValue } from "./scene.ts";
import type { Shaper } from "./shape.ts";

/** Params that animate together, and the step after which they land. */
export interface Animation {
  readonly params: readonly {
    readonly name: string;
    /**
     * The values it passes through in order: where it starts, where it
     * turns or stops on the way, and where it lands.
     */
    readonly path: readonly number[];
    /** How it moves, for warnings: `to 65`, `through 1, 2`, `to 3 and back`. */
    readonly words: string;
  }[];
  /** The steps that move them. */
  readonly steps: readonly number[];
  readonly last: number;
  /** Whether every value jumps ("ease": "snap"), with no values between. */
  readonly snap: boolean;
}

/**
 * The beat's numeric param animations. Consecutive animate steps with
 * the same timing run at once, as yaw and pitch turning a camera
 * together, so they are sampled together: the frames between them are
 * the frames the viewer sees.
 */
export function animationsOf(folded: Folded): Animation[] {
  const groups: Folded["cues"][number][][] = [];
  for (const cue of folded.cues) {
    if (cue.params === undefined) {
      continue;
    }
    const group = groups.at(-1);
    const prior = group?.at(-1);
    if (
      group !== undefined &&
      prior !== undefined &&
      cue.step === prior.step + 1 &&
      cue.line === prior.line &&
      JSON.stringify([cue.start, cue.span]) ===
        JSON.stringify([prior.start, prior.span])
    ) {
      group.push(cue);
    } else {
      groups.push([cue]);
    }
  }
  const out: Animation[] = [];
  for (const group of groups) {
    const params: { name: string; path: number[]; words: string }[] = [];
    for (const [cue, name] of group.flatMap((c) =>
      c.params!.map((p) => [c, p] as const),
    )) {
      const step = moveOf(folded.script[cue.step], name);
      if (step === undefined) {
        continue;
      }
      const before = paramValue(
        (folded.states[cue.step - 1] ?? folded.start).params[name],
      );
      const after = paramValue(folded.states[cue.step]!.params[name]);
      if (typeof before !== "number" || typeof after !== "number") {
        continue;
      }
      const there = animateTargets(step).at(-1);
      const path =
        typeof step.to === "object"
          ? [before, ...step.to]
          : cue.times !== undefined && typeof there === "number"
            ? [before, there, before]
            : [before, after];
      if (path.every((v) => v === before)) {
        continue;
      }
      params.push({
        name,
        path,
        words:
          typeof step.to === "object"
            ? `through ${step.to.join(", ")}`
            : cue.times !== undefined
              ? `to ${there} and back`
              : `to ${after}`,
      });
    }
    if (params.length === 0) {
      continue;
    }
    out.push({
      params,
      steps: group.map((c) => c.step),
      snap: group.every((c) => c.ease === "snap"),
      last: group.at(-1)!.step,
    });
  }
  return out;
}

/**
 * The value `u` of the way along a path of values, from 0 at its first
 * to 1 at its last, each leg between two values taking an equal share.
 */
export function pathAt(path: readonly number[], u: number): number {
  const legs = path.length - 1;
  const x = Math.max(0, Math.min(1, u)) * legs;
  const k = Math.min(legs - 1, Math.floor(x));
  return path[k]! + (path[k + 1]! - path[k]!) * (x - k);
}

/**
 * A moment of a beat drawn before it plays: a scene, and how it is
 * caught; or a step a part kept apart said it will draw (memo.ts's
 * `Warm`).
 */
export type Moment =
  | {
      readonly scene: Scene;
      /** Params an animate has carried part of the way. */
      readonly params?: Readonly<Record<string, number>>;
      /** Nodes a set has carried part of the way, with the scene before it. */
      readonly blend?: ReadonlyMap<string, Blend>;
      readonly before?: Scene;
    }
  | { readonly step: () => void };

/** How finely a motion is drawn: at eighths of the way, its ends included. */
const GRID = 8;

/**
 * The most moments drawn for one beat: a beat of six states and three
 * motions draws 33, and a part's steps take the rest, a fan worm's
 * crown its nine steps of opening and a snake's crawl its 32 points.
 */
export const WARM_MOMENTS = 96;

/**
 * The moments to draw before a beat plays, in the order to draw them:
 * each state, then each motion at eighths of the way, then the steps
 * each part kept apart those held says its frames will draw, given how
 * far the props of the render holding it went over them. Each moment
 * drawn is answered, through `next`, with its renders (`partsOf`).
 */
export function* warming(
  folded: Folded,
): Generator<Moment, void, readonly Held[] | undefined> {
  let left = WARM_MOMENTS;
  // How far each node's numeric props went, the least and the most,
  // and the parts its renders held.
  const ranges = new Map<string, Map<string, [number, number]>>();
  const held = new Map<object, string>();
  // The props, by node, and the params, that a part held reads: a
  // motion that moves none of them makes no part.
  const partReads = new Map<string, Set<string>>();
  const partParams = new Set<string>();
  const hold = (renders: readonly Held[] | undefined) => {
    for (const { node, props, parts } of renders ?? []) {
      let r = ranges.get(node);
      if (r === undefined) {
        r = new Map();
        ranges.set(node, r);
      }
      for (const [name, v] of Object.entries(
        (props ?? {}) as Record<string, unknown>,
      )) {
        if (typeof v === "number" && Number.isFinite(v)) {
          const was = r.get(name);
          r.set(
            name,
            was === undefined
              ? [v, v]
              : [Math.min(was[0], v), Math.max(was[1], v)],
          );
        }
      }
      for (const { drawing, reads, params } of parts) {
        if (typeof drawing === "object" && drawing !== null) {
          held.set(drawing, node);
        }
        let read = partReads.get(node);
        if (read === undefined) {
          read = new Set();
          partReads.set(node, read);
        }
        for (const name of reads) {
          read.add(name);
        }
        for (const name of params) {
          partParams.add(name);
        }
      }
    }
  };
  // The parts each node holds at each state, and the nodes that hold
  // other parts at one state than at another.
  const atState = new Map<string, Set<object>>();
  const changing = new Set<string>();
  const states = [...new Set([folded.start, ...folded.states, folded.end])];
  for (const scene of states) {
    if (scene.nodes.length === 0) {
      continue;
    }
    if (left-- <= 0) {
      return;
    }
    const renders = yield { scene };
    hold(renders);
    const here = new Map<string, Set<object>>(
      scene.nodes.map((n) => [n.id, new Set()]),
    );
    for (const { node, parts } of renders ?? []) {
      for (const { drawing } of parts) {
        if (typeof drawing === "object" && drawing !== null) {
          here.get(node)?.add(drawing);
        }
      }
    }
    for (const [node, drawings] of here) {
      const was = atState.get(node);
      if (
        was !== undefined &&
        (was.size !== drawings.size || [...was].some((d) => !drawings.has(d)))
      ) {
        changing.add(node);
      }
      atState.set(node, drawings);
    }
  }
  // A motion is drawn only where it makes a part: where a part a state
  // held reads a param it carries or a prop that moves, or where a node
  // it moves holds other parts at one state than at another, as a
  // plant's leaves come as it grows and a sunflower's florets open. A
  // part that reads none of what moves is otherwise the same along the
  // motion, so its moments would only stall a still page for frames
  // that keep nothing. A part that changes along a motion without
  // reading it says its steps (memo.ts's `keepWarm`).
  const moves = (way: Way, node: string): boolean =>
    way.nodes === undefined || way.nodes.includes(node);
  const makesParts = (way: Way): boolean =>
    way.params.some((name) => partParams.has(name)) ||
    [...changing].some((node) => moves(way, node)) ||
    [...partReads].some(([node, reads]) => {
      const r = ranges.get(node);
      return (
        moves(way, node) &&
        [...reads].some((name) => {
          const range = r?.get(name);
          return range !== undefined && range[0] !== range[1];
        })
      );
    });
  for (const way of waysOf(folded)) {
    if (!makesParts(way)) {
      continue;
    }
    for (let k = 0; k <= way.grid; k++) {
      if (left-- <= 0) {
        return;
      }
      hold(yield way.at(k / way.grid));
    }
  }
  for (const [drawing, node] of held) {
    const r = ranges.get(node);
    for (const step of warmOf(drawing)?.((name) => r?.get(name)) ?? []) {
      if (left-- <= 0) {
        return;
      }
      yield { step };
    }
  }
}

/** A motion of a beat, drawn at a fraction of its way, and how finely. */
interface Way {
  readonly at: (f: number) => Moment;
  readonly grid: number;
  /** The params it carries. */
  readonly params: readonly string[];
  /** The nodes it moves, where it knows them: a set's. */
  readonly nodes?: readonly string[];
}

/** The beat's motions: each leg of each animate, and each set's nodes on their way. */
function waysOf(folded: Folded): Way[] {
  const ways: Way[] = [];
  for (const a of animationsOf(folded)) {
    const scene = folded.states[a.last]!;
    const legs = Math.max(...a.params.map((p) => p.path.length - 1));
    for (let leg = 0; leg < legs; leg++) {
      ways.push({
        at: (f) => ({
          scene,
          params: Object.fromEntries(
            a.params.map(({ name, path }) => [
              name,
              pathAt(path, (leg + f) / legs),
            ]),
          ),
        }),
        // A snap shows only the values it turns at, the ends of its legs.
        grid: a.snap ? 1 : GRID,
        params: a.params.map(({ name }) => name),
      });
    }
  }
  for (const cue of folded.cues) {
    const step: Step | undefined = folded.script[cue.step];
    if (step === undefined || !("set" in step)) {
      continue;
    }
    const before = folded.states[cue.step - 1] ?? folded.start;
    const after = folded.states[cue.step]!;
    const from = new Map(before.nodes.map((n) => [n.id, n]));
    const changed = after.nodes.filter(
      (n) =>
        cue.nodes.includes(n.id) &&
        from.has(n.id) &&
        JSON.stringify(from.get(n.id)!.props) !== JSON.stringify(n.props),
    );
    if (changed.length > 0) {
      ways.push({
        at: (f) => ({
          scene: after,
          before,
          blend: new Map(
            changed.map((n) => [n.id, { from: from.get(n.id)!.props, t: f }]),
          ),
        }),
        grid: GRID,
        params: [],
        nodes: changed.map((n) => n.id),
      });
    }
  }
  return ways;
}

/**
 * Draws a moment as a frame draws it, no one seeing it, or takes a
 * part's step, and gives the renders it ran or took, with the parts
 * they held.
 */
export function partsOf(
  m: Moment,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions,
): readonly Held[] {
  if ("step" in m) {
    m.step();
    return [];
  }
  const renders: Held[] = [];
  withParts(
    (h) => renders.push(h),
    () =>
      evaluateScene(m.scene, library, shaper, {
        ...options,
        lint: false,
        ...(m.params === undefined
          ? {}
          : { params: { ...options.params, ...m.params } }),
        ...(m.blend === undefined ? {} : { blend: m.blend }),
        ...(m.before === undefined ? {} : { before: m.before }),
      }),
  );
  return renders;
}

/**
 * What a check credits as made before the beat plays: each part every
 * moment of `warming` held, by its drawing, with the numbers it held
 * once they were all drawn, so that a part that grows as frames ask is
 * credited what it held then and no more (core's frame-cost.ts).
 */
export function warmedParts(
  folded: Folded,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions = {},
): Map<object, number> {
  const held = new Set<object>();
  const moments = warming(folded);
  let r = moments.next();
  while (r.done !== true) {
    const renders = partsOf(r.value, library, shaper, options);
    for (const { drawing } of renders.flatMap((h) => h.parts)) {
      if (typeof drawing === "object" && drawing !== null) {
        held.add(drawing);
      }
    }
    r = moments.next(renders);
  }
  return new Map([...held].map((d) => [d, madeAnew(d)]));
}
