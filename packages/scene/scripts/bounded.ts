/**
 * Parts whose shape is what bounds them (scripts/anatomy.ts's `ringed`,
 * `inside`, `round`, `sleeve` and `parted`): no source has a mesh of one,
 * and its edge is found from the meshes that do have one. A mask here is a
 * picture's pixels, row by row, 1 where a part is.
 */

import type { Mesh } from "./anatomy.ts";
import type { V } from "./course.ts";

/** What a part's spec rests on, where no source has it. */
interface Told {
  readonly after: readonly string[];
}

/**
 * The texts a part rests on, for one laid by landmark or by what bounds
 * it, as its asset says (src/catalog.ts's `laid`); none for one a source
 * has, or a space, which is only what its bone leaves.
 */
export const textsOf = (p: {
  readonly course?: Told;
  readonly inside?: Told;
  readonly round?: Told;
  readonly sleeve?: Told;
}): readonly string[] | undefined =>
  (p.course ?? p.inside ?? p.round ?? p.sleeve)?.after;

/**
 * The widest gap a mask closes round (PartSpec's `ringed`), as its
 * pixels: those it leaves that don't reach the picture's edge.
 */
export function gapIn(mask: Uint8Array, W: number, H: number): number[] {
  const seen = Uint8Array.from(mask);
  let widest: number[] = [];
  for (let from = 0; from < W * H; from++) {
    if (seen[from] !== 0) {
      continue;
    }
    const gap = [from];
    seen[from] = 1;
    let open = false;
    for (const k of gap) {
      const [x, y] = [k % W, Math.floor(k / W)];
      open ||= x === 0 || y === 0 || x === W - 1 || y === H - 1;
      for (const [on, next] of [
        [x > 0, k - 1],
        [x < W - 1, k + 1],
        [y > 0, k - W],
        [y < H - 1, k + W],
      ] as const) {
        if (on && seen[next] === 0) {
          seen[next] = 1;
          gap.push(next);
        }
      }
    }
    if (!open && gap.length > widest.length) {
      widest = gap;
    }
  }
  return widest;
}

/**
 * Each pixel's distance to the nearest one where `to` is 1, squared: the
 * least over its column, then the lower envelope of those along its row
 * (Felzenszwalb and Huttenlocher).
 */
function farFrom(to: Uint8Array, W: number, H: number): Float64Array {
  const NONE = (W + H) ** 2;
  const out = Float64Array.from(to, (is) => (is === 1 ? 0 : NONE));
  const pass = (at: (i: number) => number, n: number) => {
    const f = Float64Array.from({ length: n }, (_, i) => out[at(i)]!);
    const low = [0];
    const from = [-Infinity];
    for (let q = 1; q < n; q++) {
      const meets = () => {
        const p = low.at(-1)!;
        return (f[q]! + q * q - f[p]! - p * p) / (2 * (q - p));
      };
      while (low.length > 1 && meets() <= from.at(-1)!) {
        low.pop();
        from.pop();
      }
      from.push(meets());
      low.push(q);
    }
    for (let q = 0, k = 0; q < n; q++) {
      while (k + 1 < low.length && from[k + 1]! < q) {
        k++;
      }
      out[at(q)] = (q - low[k]!) ** 2 + f[low[k]!]!;
    }
  };
  for (let x = 0; x < W; x++) {
    pass((y) => y * W + x, H);
  }
  for (let y = 0; y < H; y++) {
    pass((x) => y * W + x, W);
  }
  return out;
}

/**
 * The middle of a mask (PartSpec's `inside`), as its pixels: those
 * farthest in from its edge, until they are `share` of it, so what is
 * left round them is a ring as thick on every side.
 */
export function coreOf(
  mask: Uint8Array,
  W: number,
  H: number,
  share: number,
): number[] {
  const far = farFrom(
    mask.map((is) => 1 - is),
    W,
    H,
  );
  const all = [...mask.keys()].filter((k) => mask[k] === 1);
  const least = all.map((k) => far[k]!).sort((a, b) => b - a)[
    Math.round(all.length * share)
  ]!;
  return all.filter((k) => far[k]! > least);
}

/** The pixels within `by` of a mask's edge and outside it (PartSpec's `round`). */
export function rimOf(
  mask: Uint8Array,
  W: number,
  H: number,
  by: number,
): number[] {
  const far = farFrom(mask, W, H);
  return [...mask.keys()].filter((k) => mask[k] === 0 && far[k]! <= by * by);
}

/** A sheet through rings of points, each joined to the next (PartSpec's `sleeve`). */
export function sleeveOf(rings: readonly (readonly V[])[]): Mesh {
  const n = rings[0]!.length;
  const idx = rings.slice(1).flatMap((_, i) =>
    Array.from({ length: n }, (__, k) => {
      const [a, b] = [i * n + k, i * n + ((k + 1) % n)];
      return [a, b, b + n, a, b + n, a + n];
    }).flat(),
  );
  return {
    pos: Float64Array.from(rings.flat(2)),
    idx: Uint32Array.from(idx),
  };
}

/** What of a mesh lies above z = at, or below it, cut straight across (PartSpec's `parted`). */
export function partedAt(m: Mesh, at: number, keep: "above" | "below"): Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const sign = keep === "above" ? 1 : -1;
  for (let t = 0; t < m.idx.length; t += 3) {
    const tri = [0, 1, 2].map((k) => {
      const i = m.idx[t + k]! * 3;
      return [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!] as const;
    });
    // The triangle's corners on the side kept, and where its edges cross.
    const kept = tri.flatMap((a, k) => {
      const b = tri[(k + 1) % 3]!;
      const [da, db] = [(a[2] - at) * sign, (b[2] - at) * sign];
      return [
        ...(da >= 0 ? [a] : []),
        ...(da >= 0 !== db >= 0
          ? [a.map((c, j) => c + ((b[j]! - c) * da) / (da - db))]
          : []),
      ];
    });
    const first = pos.length / 3;
    pos.push(...kept.flat());
    for (let k = 2; k < kept.length; k++) {
      idx.push(first, first + k - 1, first + k);
    }
  }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}
