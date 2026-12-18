/**
 * Meshes that lie apart (scripts/body.ts --strays): boxes linked where
 * they come near, and every figure's parts checked by them.
 */

import type { FigureSpec, Mesh } from "../anatomy.ts";
import { partsOf, sideOf } from "../anatomy.ts";
import type { Box, Side } from "../bodyparts3d.ts";
import { headerOf } from "../bodyparts3d.ts";
import { meshesOfPart, readSpecs } from "../specs.ts";
import type { Sources } from "./common.ts";

/** The box round boxes. */
function around(boxes: Iterable<Box>): Box {
  const out: Box = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  for (const b of boxes) {
    for (let i = 0; i < 3; i++) {
      out[0][i] = Math.min(out[0][i]!, b[0][i]!);
      out[1][i] = Math.max(out[1][i]!, b[1][i]!);
    }
  }
  return out;
}

/** The box round meshes, by their headers. */
export function boxOf(data: string, els: Iterable<string>): Box {
  return around([...els].map((el) => headerOf(data, el).box));
}

/** How far apart two boxes are, in millimeters: 0 where they meet. */
function gap(a: Box, b: Box): number {
  let d = 0;
  for (let i = 0; i < 3; i++) {
    const g = Math.max(0, a[0][i]! - b[1][i]!, b[0][i]! - a[1][i]!);
    d += g * g;
  }
  return Math.sqrt(d);
}

/**
 * How far a mesh may lie from the rest of what it is drawn with before
 * it is taken for one in the wrong place: farther than any gap between
 * the parts of one structure, as the arm's arteries from the hand's.
 */
const STRAY = 75;

/**
 * Boxes in sets that lie together, linked where two come within STRAY,
 * the largest set first; each other set with its distance from the
 * largest.
 */
export function together(
  boxes: readonly Box[],
): (number[] & { distance: number })[] {
  const set = boxes.map((_, i) => i);
  const root = (i: number): number => {
    while (true) {
      if (set[i] === i) {
        return i;
      }
      i = set[i]!;
    }
  };
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (gap(boxes[i]!, boxes[j]!) <= STRAY) {
        set[root(j)] = root(i);
      }
    }
  }
  const sets = new Map<number, number[]>();
  boxes.forEach((_, i) => {
    sets.set(root(i), [...(sets.get(root(i)) ?? []), i]);
  });
  const all = [...sets.values()].sort((a, b) => b.length - a.length);
  const boxOfSet = (s: readonly number[]) => around(s.map((i) => boxes[i]!));
  return all.map((s, i) =>
    Object.assign(s, {
      distance: i === 0 ? 0 : gap(boxOfSet(s), boxOfSet(all[0]!)),
    }),
  );
}

/** How near a pair's two boxes are to each other's mirror image (mm). */
const PAIR = 10;

/**
 * Whether two boxes are a pair: one the other across the body's midline,
 * x = 0, as an artery of the right arm is the left's.
 */
export function paired(a: Box, b: Box): boolean {
  return [0, 1].every((end) =>
    [0, 1, 2].every((k) => {
      const over = k === 0 ? -b[1 - end]![0]! : b[end]![k]!;
      return Math.abs(a[end]![k]! - over) <= PAIR;
    }),
  );
}

/** A mesh's box, by the vertices it draws. */
function meshBox(m: Mesh): Box {
  return around(
    Array.from(m.idx, (v): Box => {
      const p = [...m.pos.subarray(v * 3, v * 3 + 3)];
      return [p, p];
    }),
  );
}

/** A part's pieces that can lie apart, each with its box. */
interface Placed {
  readonly key: string;
  readonly pieces: readonly { readonly name: string; readonly box: Box }[];
}

/**
 * Each part's meshes on one side: BodyParts3D's by their headers, the
 * Atlas's as drawn, a part's nodes, its piece, its band, its lining.
 */
function placed(
  name: string,
  spec: FigureSpec,
  side: Side | null,
  { lists, data }: Sources,
): Placed[] {
  if (spec.glb !== undefined) {
    const one = side === null ? spec : sideOf(spec, side);
    return partsOf(name, one, data)
      .parts.filter((p) => p.spec.system !== "context")
      .map((p) => ({
        key: p.spec.key,
        pieces: p.meshes
          .filter((m) => m.idx.length > 0)
          .map((m, i) => ({ name: `${i + 1}`, box: meshBox(m) })),
      }));
  }
  return spec.parts
    .filter((p) => p.system !== "context")
    .map((p) => ({
      key: p.key,
      pieces: meshesOfPart(lists, p, side).map((el) => ({
        name: el,
        box: headerOf(data, el).box,
      })),
    }));
}

/**
 * Every figure's meshes that lie far from the rest, in words: a mesh of
 * a part farther than STRAY from the part's other meshes, and a part
 * farther than STRAY from the rest of its figure. All but the largest
 * set that lies together are strays, however many lie together in one,
 * unless it is the largest's pair on the body's other side. A
 * misplaced mesh, as the source's right anterior segmental pulmonary
 * artery beside the right kidney, is drawn where it lies, named as what
 * it is not; this finds it in any figure, the skeleton's too.
 */
export function strays(ctx: Sources): string[] {
  const out: string[] = [];
  for (const { name, spec } of readSpecs()) {
    for (const side of spec.sides === true
      ? (["right", "left"] as const)
      : [null]) {
      const where = `${name}${side === null ? "" : ` (${side})`}`;
      const parts = placed(name, spec, side, ctx).filter(
        (p) => p.pieces.length > 0,
      );
      for (const { key, pieces } of parts) {
        const [most, ...rest] = together(pieces.map((p) => p.box));
        const whole = (set: readonly number[]) =>
          around(set.map((i) => pieces[i]!.box));
        for (const set of rest) {
          // A part that is a pair lies on both sides, and neither strays.
          if (paired(whole(set), whole(most!))) {
            continue;
          }
          out.push(
            `${where}.${key}: its meshes ${set.map((k) => pieces[k]!.name).join(", ")} lie ${set.distance.toFixed(0)} mm from the part's others`,
          );
        }
      }
      const boxes = parts.map((p) => around(p.pieces.map((q) => q.box)));
      for (const set of together(boxes).slice(1)) {
        out.push(
          `${where}: its parts ${set.map((k) => parts[k]!.key).join(", ")} lie ${set.distance.toFixed(0)} mm from the rest of the figure`,
        );
      }
    }
  }
  return out;
}
