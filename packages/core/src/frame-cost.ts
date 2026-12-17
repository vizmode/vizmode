/**
 * What the renders a frame runs again cost, and the warning when they
 * cost more than a phone can draw at 60 frames a second (#199).
 *
 * A render runs again only when its props or what it reads changes
 * (scene's memo.ts). In a beat, what changes every frame is a clock, a
 * param that integrates a rate, and a param an animate carries, while
 * it does. A node whose render reads one of those, through its props'
 * expressions or `ctx.params`, renders again every frame: that is the
 * cost the check weighs. A part of a render kept apart (memo.ts's
 * `keptPart`), as a map's world beneath a turning territory, is weighed
 * only when the props it touched or what it read move (#217), and in
 * the frame that draws it, whatever it reads: whole in the first frame
 * that holds it, and in a frame that adds to it, as a fan worm's crowns
 * grow a step of opening at a time, what it gained. The player draws a
 * beat's moments before it plays (scene's warm.ts), so what those left
 * a part holding is credited, and no more (#240).
 *
 * The cost is counted, never timed: the loop iterations and calls a
 * component's own code runs (scene's guard.ts), the raster cells it
 * colors and the numbers of the drawing it returns that it built anew,
 * held neither by a part kept apart nor, by identity, by what the node
 * drew in the frame before (memo.ts's `Work`, made.ts). A
 * count is the same on every host and under any load, so the warning
 * never shows on a busy machine and not on an idle one, and on Workers,
 * whose clocks stand still while code runs, it is the only measure
 * there is. The counts are turned into time by rates fitted to the
 * renders of the local stories and the reports' cases on an Apple M1
 * Max, then slowed four times, as Lighthouse slows a desktop's processor
 * to stand for a mid-tier phone (notebooks/authoring.md, 2026-12-11).
 * A count cannot see what a step does, so the time is right within a
 * factor of about 3 either way: a loop of heavy arithmetic (the slit
 * field's, 0.7 µs a step) runs slower than it says, and one of plain
 * sums (the truss's, 0.03 µs) faster.
 */

import type { Folded, Frame, RenderCost, Work } from "@vizmode/scene";
import {
  isClock,
  madeEachFrame,
  paramsReadBy,
  paramsReadByProps,
  partsBuilt,
  withSources,
} from "@vizmode/scene/fold";

/** Nanoseconds a step of a component's own code takes on the M1 Max. */
const TICK_NS = 100;

/** Nanoseconds a raster cell takes on the M1 Max, its field sampled and colored. */
const CELL_NS = 180;

/** Nanoseconds a number of a returned drawing takes to build on the M1 Max. */
const SIZE_NS = 80;

/** How much slower a mid phone runs JavaScript: Lighthouse's mid-tier slowdown. */
const PHONE_SLOWDOWN = 4;

/**
 * Milliseconds of a mid phone's frame that the renders run again in it
 * may take between them: of the 16.7 ms a frame lasts at 60 frames a
 * second, the rest of the evaluation takes 4.5 ms in the median local
 * story and 8.5 ms at the 75th percentile (1.1 and 2.1 ms on the M1
 * Max), and the drawing and the browser's own work most of the rest.
 */
export const RENDER_BUDGET_MS = 4;

/** What a render costs on a mid phone, in milliseconds. */
export function phoneMs(work: Work): number {
  return (
    (PHONE_SLOWDOWN *
      (work.ticks * TICK_NS + work.cells * CELL_NS + work.size * SIZE_NS)) /
    1e6
  );
}

/** A node's renders that run again every frame, and why. */
export interface Again {
  readonly node: string;
  readonly use: string;
  readonly ms: number;
  readonly ticks: number;
  readonly cells: number;
  readonly size: number;
  /** The params that change every frame and that it reads. */
  readonly by: readonly string[];
  /** The parts it keeps apart that the frame draws, or draws into, and their props hold still. */
  readonly first: readonly string[];
  /**
   * Its component's hooks that the frame runs, as `anchors`: run with
   * every drawing of the node while anything in the beat moves, kept
   * render or not, and counted when they run code or make elements.
   */
  readonly hooks: readonly string[];
}

/**
 * Warnings for the renders the beat's frames run again every frame,
 * when they cost more than the budget between them: one per node that
 * takes a quarter of it or more, from the frame where the renders cost
 * most. `frames` are the beat's drawn states, the values its animates
 * pass through and its end, in the order they play, drawn for the
 * check, so they carry `renders`. `warmed` gives the parts the player
 * draws before the beat plays, by their drawings, with the numbers each
 * held then (scene's warm.ts).
 */
export function slowRenders(
  folded: Folded,
  frames: readonly { readonly frame: Frame; readonly scene: Folded["end"] }[],
  warmed: ReadonlyMap<object, number> = new Map(),
): string[] {
  const worst = worstFrame(folded, frames, warmed);
  if (worst === undefined || worst.total <= RENDER_BUDGET_MS) {
    return [];
  }
  const { total } = worst;
  return worst.again
    .filter((a) => a.ms >= RENDER_BUDGET_MS / 4)
    .sort((a, b) => b.ms - a.ms)
    .map((a) => slowLine(a, total, folded));
}

/**
 * The frame of `frames` whose renders cost most, as `slowRenders`
 * weighs them: its cost on a mid phone, and each node's renders in it
 * that run again or draw a part. Undefined when none do.
 */
export function worstFrame(
  folded: Folded,
  frames: readonly { readonly frame: Frame; readonly scene: Folded["end"] }[],
  warmed: ReadonlyMap<object, number> = new Map(),
): { readonly total: number; readonly again: readonly Again[] } | undefined {
  const animated = new Set(
    folded.cues.flatMap((c) => c.params ?? []).map((p) => p.split(".")[0]!),
  );
  // What each part held after the frames before, and before the beat.
  const held = new Map(warmed);
  let worst: { total: number; again: Again[] } | undefined;
  for (const [i, { frame, scene }] of frames.entries()) {
    if (frame.renders === undefined) {
      continue;
    }
    const moving = new Set(
      Object.keys(scene.params).filter(
        (name) => isClock(scene.params[name]) || animated.has(name),
      ),
    );
    const again: Again[] = [];
    for (const [id, costs] of frame.renders) {
      const node = scene.nodes.find((n) => n.id === id);
      if (node === undefined || costs.length === 0) {
        continue;
      }
      // The parts it draws here, whatever they read: the first time a
      // frame holds one, and what one that grows gains.
      const drawn = partsBuilt(costs, held);
      const reading = (names: Iterable<string>) =>
        [...withSources(names, scene.params)].filter((n) => moving.has(n));
      // The node's own renders run again when their props or their
      // reads move; the components their drawings use, then too, or
      // when their own reads move. A part of its own render kept apart
      // runs again only when the props it touched or its reads move,
      // as a map's world stays drawn while a territory on it turns.
      const ownBy = reading([
        ...paramsReadBy(node, new Map()),
        ...costs.filter((c) => c.own).flatMap((c) => c.params),
      ]);
      const run = new Set<number>();
      const moved = new Set<number>();
      const runsAgain = (k: number) => moved.has(k);
      const by = new Set<string>();
      const hooks = new Set<string>();
      for (const [k, c] of costs.entries()) {
        // A hook runs whenever the node is drawn, and while anything in
        // the beat moves, every frame draws every node.
        if (c.hook !== undefined) {
          if (moving.size > 0) {
            run.add(k);
            moved.add(k);
            hooks.add(c.hook);
          }
          continue;
        }
        const because =
          c.own && c.part !== undefined
            ? reading([...paramsReadByProps(node, c.props ?? []), ...c.params])
            : c.own
              ? ownBy
              : [...ownBy, ...reading(c.params)];
        if (because.length > 0) {
          moved.add(k);
        }
        if (because.length > 0 || (c.own && drawn.has(k))) {
          run.add(k);
          for (const n of because) {
            by.add(n);
          }
        }
      }
      if (run.size === 0) {
        continue;
      }
      // Each weighed by what it builds anew: only those that run again
      // are counted, as the count walks their drawings. A part drawn
      // for the first time builds all of it, and one that grew what it
      // gained.
      const first = [...drawn.keys()].filter(
        (k) => costs[k]!.own && run.has(k) && !runsAgain(k),
      );
      const built = madeEachFrame(costs, otherDrawing(frames, i, id))
        .map((c, k) => {
          const d = drawn.get(k);
          return d === undefined || !first.includes(k)
            ? c
            : d.first
              ? costs[k]!
              : { ...c, ticks: 0, cells: 0, size: d.size };
        })
        .filter((_, k) => run.has(k));
      const ticks = built.reduce((s, c) => s + c.ticks, 0);
      const cells = built.reduce((s, c) => s + c.cells, 0);
      const size = built.reduce((s, c) => s + c.size, 0);
      again.push({
        node: id,
        use: node.use,
        ms: phoneMs({ ticks, cells, size }),
        ticks,
        cells,
        size,
        by: [...by].sort(),
        first: first.map((k) => costs[k]!.part!),
        hooks: [...hooks].sort(),
      });
    }
    const total = again.reduce((s, a) => s + a.ms, 0);
    if (worst === undefined || total > worst.total) {
      worst = { total, again };
    }
  }
  return worst;
}

/**
 * The node's renders in the frame nearest frame `i` that drew it
 * otherwise, before it or else after it: what a render that runs again
 * may take from the frame before rather than build. The check draws
 * the beat's states, not the frames between them, so a state drawn at
 * another value stands for the frame before, as a shape a render keeps
 * from one value to another it keeps from one frame to the next. The
 * first state is weighed against the one after it, so that a node added
 * in the beat is weighed by what it builds every frame, not by the
 * frame it first appears in.
 */
function otherDrawing(
  frames: readonly { readonly frame: Frame }[],
  i: number,
  id: string,
): readonly RenderCost[] | undefined {
  const now = new Set(frames[i]!.frame.renders?.get(id)?.map((c) => c.drawing));
  const order = [
    ...frames
      .keys()
      .filter((j) => j < i)
      .toArray()
      .reverse(),
    ...frames.keys().filter((j) => j > i),
  ];
  for (const j of order) {
    const costs = frames[j]!.frame.renders?.get(id);
    if (costs?.some((c) => !now.has(c.drawing)) === true) {
      return costs;
    }
  }
  return undefined;
}

function slowLine(a: Again, total: number, folded: Folded): string {
  const clocks = a.by.filter((n) => isClock(folded.end.params[n]));
  const carried = a.by.filter((n) => !clocks.includes(n));
  const when = [
    ...(clocks.length === 0
      ? []
      : [
          `because it reads the clock${clocks.length > 1 ? "s" : ""} ${quoted(clocks)}`,
        ]),
    ...(carried.length === 0
      ? []
      : [`while an animate carries ${quoted(carried)}, which it reads`]),
  ].join(", and ");
  const parts = [
    { ms: phoneMs({ ticks: a.ticks, cells: 0, size: 0 }), n: a.ticks },
    { ms: phoneMs({ ticks: 0, cells: a.cells, size: 0 }), n: a.cells },
    { ms: phoneMs({ ticks: 0, cells: 0, size: a.size }), n: a.size },
  ];
  const work = [
    ...(a.hooks.length > 0
      ? [`its ${a.hooks.join(" and ")} worked out again with each drawing`]
      : []),
    ...(a.ticks > 0 ? [`${count(a.ticks)} steps of its code`] : []),
    ...(a.cells > 0 ? [`${count(a.cells)} raster cells`] : []),
    ...(parts[2]!.ms >= a.ms / 10
      ? [`a drawing of ${count(a.size)} numbers`]
      : []),
  ].join(", ");
  // What to cut: each kind of work that is a large share of the cost.
  const large = (k: number) => parts[k]!.n > 0 && parts[k]!.ms >= a.ms / 4;
  const cut = [
    ...(large(0) ? ["compute less in each render"] : []),
    ...(large(1)
      ? [
          "sample fewer cells (a smooth field needs about 6 across its finest ripple, so show fewer ripples or a smaller field)",
        ]
      : []),
    ...(large(2) ? ["draw fewer or simpler shapes"] : []),
  ].join(", ");
  const share =
    Math.abs(total - a.ms) < 0.05
      ? ""
      : `, ${ms(total)} with the other nodes drawn again`;
  const past = `past the ${ms(RENDER_BUDGET_MS)} a frame leaves for renders at 60 frames a second, so playback stutters`;
  // A part first drawn partway through: the player draws a beat's
  // moments before it plays, as many as it may, and this one it did not.
  const first =
    a.first.length === 0
      ? ""
      : `draws the part${a.first.length > 1 ? "s" : ""} it keeps apart ${quoted(a.first)} in a frame partway through the beat, more than the player draws before the beat plays`;
  const fewer =
    "animate fewer things in this beat, or spread them over beats, so that the player draws what they need before the beat plays";
  if (a.by.length === 0 && first === "") {
    return `node "${a.node}": ${a.use} is drawn again every frame while the beat moves, and that takes about ${ms(a.ms)} on a mid phone (${work})${share}, ${past}; show it in a beat where less moves, or move less while it shows`;
  }
  if (a.by.length === 0) {
    return `node "${a.node}": ${a.use} ${first}, and that frame takes about ${ms(a.ms)} on a mid phone (${work})${share}, ${past}; ${fewer}`;
  }
  return `node "${a.node}": ${a.use} renders again every frame ${when}${first === "" ? "" : `, and ${first}`}, and each render takes about ${ms(a.ms)} on a mid phone (${work})${share}, ${past}; ${cut}, or give what changes every frame a node of its own, so the rest is drawn once${first === "" ? "" : `, or ${fewer}`}`;
}

function quoted(names: readonly string[]): string {
  return names.map((n) => `"${n}"`).join(", ");
}

function ms(v: number): string {
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`;
}

function count(n: number): string {
  return n >= 1e6
    ? `${(n / 1e6).toFixed(1)} million`
    : n.toLocaleString("en-US");
}
