/**
 * A drawing that a count moves only in part (#240).
 *
 * A sponge's water, a jellyfish's bell or a sea star's tube feet move
 * with a count that runs every frame while it is animated, and the rest
 * of the drawing holds still. Drawn whole each frame, the drawing would
 * be built anew each frame, and the frame-cost check weighs what a frame
 * builds (made.ts). So the drawing is built once, kept apart from the
 * count (memo.ts's `keptPart`), with each shape the count moves left as
 * a slot: a place in the drawing and how to draw that shape at a value.
 * Posed at a value, the drawing is the kept one with each slot filled;
 * every other shape is the same object as before, so a frame builds the
 * moving shapes and the groups that hold them, and nothing else.
 *
 * A slot draws what a whole drawing at that value would hold in its
 * place, so the posed drawing is the drawing, shape for shape.
 */

import type { Element } from "./element.ts";
import { madeBy, makerOf } from "./element.ts";

/** How to draw a slot's shape at a value; nothing leaves it out. */
export type SlotDraw<A> = (at: A) => Element | readonly Element[] | undefined;

const isList = (
  d: Element | readonly Element[] | undefined,
): d is readonly Element[] => Array.isArray(d);

/** The slots of one drawing, each a place among its elements. */
export class Slots<A> {
  readonly #draws = new Map<Element, SlotDraw<A>>();
  /** Whether an element or a list holds a slot, at any depth. */
  readonly #holds = new WeakMap<object, boolean>();

  /**
   * A place for a shape drawn at each value, to put among the elements.
   * It holds `rest`, what it draws at rest, when what it draws at a value
   * reuses that: so the drawing kept apart holds it, and a frame that
   * reuses it builds none of it.
   */
  slot(draw: SlotDraw<A>, rest: readonly Element[] = []): Element {
    const place: Element = { kind: "group", children: [...rest] };
    this.#draws.set(place, draw);
    return place;
  }

  /** Whether an element is a slot. */
  has(e: Element): boolean {
    return this.#draws.has(e);
  }

  /** Whether an element is a slot or holds one, at any depth. */
  holds(e: Element): boolean {
    let h = this.#holds.get(e);
    if (h === undefined) {
      h =
        this.#draws.has(e) ||
        (e.kind === "group" && e.children.some((c) => this.holds(c)));
      this.#holds.set(e, h);
    }
    return h;
  }

  /** The elements at `at`: each slot drawn, every other element the same. */
  posed(els: readonly Element[], at: A): Element[] {
    if (!els.some((e) => this.holds(e))) {
      return els as Element[];
    }
    const out: Element[] = [];
    for (const e of els) {
      const draw = this.#draws.get(e);
      if (draw !== undefined) {
        const drawn = draw(at);
        if (isList(drawn)) {
          out.push(...drawn);
        } else if (drawn !== undefined) {
          out.push(drawn);
        }
      } else if (e.kind === "group" && this.holds(e)) {
        out.push(
          madeBy(
            { ...e, children: this.posed(e.children, at) },
            makerOf(e) ?? e.kind,
          ),
        );
      } else {
        out.push(e);
      }
    }
    return out;
  }
}

/**
 * `f`, asked again at the value it was last asked at, giving what it
 * gave then: the slots of one drawing that a count moves together, its
 * legs, are drawn from one solve of the count.
 */
export function lastOf<A, T>(
  f: (x: A) => T,
  same: (a: A, b: A) => boolean = Object.is,
): (x: A) => T {
  let at: A | undefined;
  let was: T | undefined;
  return (x) => {
    if (was === undefined || at === undefined || !same(x, at)) {
      at = x;
      was = f(x);
    }
    return was;
  };
}
