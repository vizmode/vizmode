/**
 * What the renders a frame runs again cost, and the warning when they
 * take longer than a whole frame at 60 frames a second (#199).
 *
 * A render runs again only when its props or what it reads changes
 * (scene's memo.ts). In a beat, what changes every frame is a clock, a
 * param that integrates a rate, and a param an animate carries, while
 * it does. A node whose render reads one of those, through its props'
 * expressions or `ctx.params`, renders again every frame: that is the
 * cost the check weighs. A part of a render kept apart (memo.ts's
 * `keptPart`), as a map's world beneath a turning territory, is weighed
 * only when the props it touched or what it read move (#217).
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
 * Max. They stand for no phone: none was measured, and a recent phone
 * runs JavaScript about as fast as the M1, so the check warns only of
 * renders that take longer than a whole frame there, where playback
 * stutters for certain (notebooks/authoring.md, 2026-12-17). A count
 * cannot see what a step does, so the time is right within a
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
  withSources,
} from "@vizmode/scene/fold";

/** Nanoseconds a step of a component's own code takes on the M1 Max. */
const TICK_NS = 100;

/** Nanoseconds a raster cell takes on the M1 Max, its field sampled and colored. */
const CELL_NS = 180;

/** Nanoseconds a number of a returned drawing takes to build on the M1 Max. */
const SIZE_NS = 80;

/**
 * Milliseconds the renders a frame runs again may take between them
 * before the warning: the whole of a frame at 60 frames a second. Past
 * it, nothing else of the frame has time.
 */
export const RENDER_BUDGET_MS = 1000 / 60;

/** What a render costs at the fitted rates, in milliseconds. */
export function renderMs(work: Work): number {
  return (
    (work.ticks * TICK_NS + work.cells * CELL_NS + work.size * SIZE_NS) / 1e6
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
 * check, so they carry `renders`.
 */
export function slowRenders(
  folded: Folded,
  frames: readonly { readonly frame: Frame; readonly scene: Folded["end"] }[],
): string[] {
  const worst = worstFrame(folded, frames);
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
 * weighs them: its cost, and each node's renders in it
 * that run again. Undefined when none do.
 */
export function worstFrame(
  folded: Folded,
  frames: readonly { readonly frame: Frame; readonly scene: Folded["end"] }[],
): { readonly total: number; readonly again: readonly Again[] } | undefined {
  const animated = new Set(
    folded.cues.flatMap((c) => c.params ?? []).map((p) => p.split(".")[0]!),
  );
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
      const by = new Set<string>();
      const hooks = new Set<string>();
      for (const [k, c] of costs.entries()) {
        // A hook runs whenever the node is drawn, and while anything in
        // the beat moves, every frame draws every node.
        if (c.hook !== undefined) {
          if (moving.size > 0) {
            run.add(k);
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
      // are counted, as the count walks their drawings.
      const built = madeEachFrame(costs, otherDrawing(frames, i, id)).filter(
        (_, k) => run.has(k),
      );
      const ticks = built.reduce((s, c) => s + c.ticks, 0);
      const cells = built.reduce((s, c) => s + c.cells, 0);
      const size = built.reduce((s, c) => s + c.size, 0);
      again.push({
        node: id,
        use: node.use,
        ms: renderMs({ ticks, cells, size }),
        ticks,
        cells,
        size,
        by: [...by].sort(),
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
    { ms: renderMs({ ticks: a.ticks, cells: 0, size: 0 }), n: a.ticks },
    { ms: renderMs({ ticks: 0, cells: a.cells, size: 0 }), n: a.cells },
    { ms: renderMs({ ticks: 0, cells: 0, size: a.size }), n: a.size },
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
  const past = `longer than a whole frame at 60 frames a second, so playback stutters`;
  if (a.by.length === 0) {
    return `node "${a.node}": ${a.use} is drawn again every frame while the beat moves, and that takes about ${ms(a.ms)} (${work})${share}, ${past}; show it in a beat where less moves, or move less while it shows`;
  }
  return `node "${a.node}": ${a.use} renders again every frame ${when}, and each render takes about ${ms(a.ms)} (${work})${share}, ${past}; ${cut}, or give what changes every frame a node of its own, so the rest is drawn once`;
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
