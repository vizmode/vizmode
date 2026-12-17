/**
 * What a frame's renders build anew, counted in numbers.
 *
 * A render that runs every frame costs what it builds, not what its
 * drawing holds: a drawing may take most of its shapes, by identity,
 * from a part kept apart (memo.ts's `keptPart`) or from what the same
 * render drew the frame before, and only its other shapes are built
 * each frame. So the count walks the drawing and stops at every object
 * already held, and an object the drawing holds twice counts once, as
 * it was built once. Subtracting the sizes of whole drawings would
 * instead read near nothing for a drawing posed each frame from a kept
 * one, however much of it is new.
 *
 * A part kept apart is drawn in the first frame that needs it, whatever
 * it reads, and taken after: that frame builds the whole part, and a
 * part that grows as frames ask builds in each what it gains, unless
 * it was made before the beat played (warm.ts), so a check counts it
 * there (`partsBuilt`).
 */

import type { RenderCost } from "./memo.ts";

/** Every object the drawings hold, at any depth. */
export function heldBy(
  drawings: Iterable<unknown>,
  into: Set<object> = new Set(),
): Set<object> {
  const stack: unknown[] = [...drawings];
  while (stack.length > 0) {
    const v = stack.pop();
    if (v === null || typeof v !== "object" || into.has(v)) {
      continue;
    }
    into.add(v);
    if (!ArrayBuffer.isView(v)) {
      for (const x of Array.isArray(v) ? v : Object.values(v)) {
        if (x !== null && typeof x === "object") {
          stack.push(x);
        }
      }
    }
  }
  return into;
}

/**
 * The numbers a drawing holds that no object of `held` holds: its
 * points and sizes, and its text by the word, 8 letters to one, each
 * object counted once. Raster colors count as cells, not here.
 */
export function madeAnew(
  drawing: unknown,
  held: ReadonlySet<object> = new Set(),
): number {
  const seen = new Set<object>();
  let n = 0;
  const stack: unknown[] = [drawing];
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v === "number") {
      n += 1;
    } else if (typeof v === "string") {
      n += Math.ceil(v.length / 8);
    } else if (
      v !== null &&
      typeof v === "object" &&
      !held.has(v) &&
      !seen.has(v) &&
      !ArrayBuffer.isView(v)
    ) {
      seen.add(v);
      for (const x of Array.isArray(v) ? v : Object.values(v)) {
        stack.push(x);
      }
    }
  }
  return n;
}

/**
 * A node's renders in a frame, each with the size it builds anew when
 * the frame before it is `before`, the node's renders then: what none
 * of those drawings holds, and for a render's own drawing, what no part
 * kept apart holds either, as a part's cost is told apart; for a hook's
 * (memo.ts's `measureHook`), what no render of this frame holds either,
 * and nothing if it worked nothing out in the frame before. With no
 * frame before, a render builds whatever its parts do not hold, as
 * `size` already says.
 */
export function madeEachFrame(
  now: readonly RenderCost[],
  before: readonly RenderCost[] | undefined,
): RenderCost[] {
  if (before === undefined || before.length === 0) {
    return [...now];
  }
  const held = heldBy(before.map((c) => c.drawing));
  const parts = heldBy(
    now.filter((c) => c.part !== undefined).map((c) => c.drawing),
    new Set(held),
  );
  // A hook makes anew what no render of the frame holds either. One
  // that worked nothing out in the frame before keeps what it works out,
  // as a component's box is kept by its build: that is the node's
  // arrival, which the player makes before the beat plays, not a
  // frame's work.
  const drawn = heldBy(
    now.filter((c) => c.hook === undefined).map((c) => c.drawing),
    new Set(parts),
  );
  const ran = new Set(before.map((c) => c.hook));
  return now.map((c) =>
    c.hook !== undefined
      ? ran.has(c.hook)
        ? { ...c, size: madeAnew(c.drawing, drawn) }
        : { ...c, ticks: 0, size: 0 }
      : {
          ...c,
          size: madeAnew(c.drawing, c.part === undefined ? parts : held),
        },
  );
}

/**
 * What each part kept apart among a node's renders in a frame builds
 * there, the beat's frames taken in the order they play: all of it the
 * first time a frame holds it, and otherwise what it gained, as a part
 * that draws as frames ask for it grows (memo.ts's `keepWarm`); none
 * where it holds no more. `held` gives the numbers each part held, by
 * its drawing, after the frames before and what was made before the
 * beat played, and takes this frame's. By index in `now`.
 */
export function partsBuilt(
  now: readonly RenderCost[],
  held: Map<object, number>,
): Map<number, { readonly first: boolean; readonly size: number }> {
  const built = new Map<number, { first: boolean; size: number }>();
  for (const [k, c] of now.entries()) {
    if (
      c.part === undefined ||
      typeof c.drawing !== "object" ||
      c.drawing === null
    ) {
      continue;
    }
    const was = held.get(c.drawing);
    if (was === undefined) {
      built.set(k, { first: true, size: c.size });
    } else if (c.size > was) {
      built.set(k, { first: false, size: c.size - was });
    }
    held.set(c.drawing, Math.max(was ?? 0, c.size));
  }
  return built;
}
