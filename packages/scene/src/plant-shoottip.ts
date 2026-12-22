/**
 * A herb's shoot tip cut along its length (plant.ts, `organ: "apex"`),
 * as a plate draws what auxin does: the apex's dome of small dividing
 * cells, the leaf primordia on its flanks and a pair of young leaves
 * arching over it; below, the elongation zone, where the cells
 * lengthen; and below that the grown stem, a node with its leaf's
 * stalk and a side bud in its axil. Across it run the epidermis, the
 * cortex, the procambium's strands and the pith. Auxin, made at the
 * tip, runs down both flanks past the bud.
 *
 * A light from one side (`light`, -1 the left to 1 the right, as on
 * the whole plant) is sensed at the tip; auxin moves from the lit
 * flank to the shaded one, the cells of the shaded flank lengthen more
 * than those of the lit, and so the shoot bends toward the light
 * (Liscum et al. 2014; Life's tutorial on tropisms). The bend is the
 * whole plant's at the same light, made in the elongation zone, and
 * each cell's length there follows from it: a file of cells on the
 * outer, shaded side of the bend is longer than one on the inner, lit
 * side by the bend's curvature times their distance apart.
 *
 * Pruned (`prune`, 0 to 2), the tip is cut away above the node. The
 * growing tip drew the leaves' sugar up the stem past the bud; cut, the
 * sugar goes to the bud, which starts to grow (1) while the stem by it
 * still holds the auxin the tip sent down, as Mason et al. (2014) found
 * in the pea; then the auxin drains down the stem and the bud grows out
 * into a shoot (2). The proportions are a plate's, judged, not a
 * species' measures (notebooks/assets.md).
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { PHOTO_BOW } from "./plant-herb.ts";
import { filled, stroked } from "./plant-organs.ts";
import { many, walls } from "./plant-sections.ts";
import type { PlantBuild } from "./plant-types.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** The shoot's half width, in units; its length shown, from the section's foot to the apex's top. */
const R = 0.6;
const S = 4.3;
/** The apex's dome: its height over its shoulders. */
const DOME = R * 0.75;
/** The elongation zone, from its foot to its top, units from the foot. */
const ZONE: readonly [number, number] = [1.95, 3.1];
/** Where the meristem's small cells give way to the lengthening ones. */
const MERISTEM = S - DOME - 0.45;
/** The node, its leaf's stalk and its bud on the left flank; and where a pruning cuts, above it. */
const NODE = 1.15;
const CUT = 1.85;
/** The side bud's axis: up and out from its axil. */
const BUD_TURN = 16 * (Math.PI / 180);

/** The tissues' colors: pale, as a stained plate's. */
const EPIDERMIS = "#e8f1cf";
const CORTEX = "#d6e7b6";
const PROCAMBIUM = "#b9d38a";
const PITH = "#f5f2e2";
const DENSE = "#d6e4b2";
const NUCLEUS = "#6f7f3c";
/** Auxin and sugar, colors no tissue has, so they read against all of them and apart. */
export const AUXIN = "#e0662b";
export const SUGAR = "#7b5cd6";
const RAY = "#f0b62a";
const WOUND = "#a08a52";

type On = (s: number, u: number) => Vec;

/** A file of cells along the shoot: its edges across, -R to R. */
interface File {
  readonly u0: number;
  readonly u1: number;
  readonly tissue: "epidermis" | "cortex" | "procambium" | "pith";
}

const PITH_HALF = R * 0.42;
const STRAND = R * 0.12;

/** The files across the shoot, the pith's, then each flank's out to its epidermis. */
function filesAcross(): File[] {
  const out: File[] = [];
  const epi = R * 0.12;
  const cortex = R - epi - PITH_HALF - STRAND;
  for (let i = 0; i < 4; i++) {
    const u0 = -PITH_HALF + (2 * PITH_HALF * i) / 4;
    out.push({ u0, u1: u0 + (2 * PITH_HALF) / 4, tissue: "pith" });
  }
  for (const s of [1, -1]) {
    const band = (a: number, b: number, tissue: File["tissue"]) =>
      out.push({
        u0: Math.min(s * a, s * b),
        u1: Math.max(s * a, s * b),
        tissue,
      });
    band(PITH_HALF, PITH_HALF + STRAND, "procambium");
    for (let i = 0; i < 3; i++) {
      band(
        PITH_HALF + STRAND + (cortex * i) / 3,
        PITH_HALF + STRAND + (cortex * (i + 1)) / 3,
        "cortex",
      );
    }
    band(R - epi, R, "epidermis");
  }
  return out;
}

/** The shoot's half width at a height: a dome over its top. */
function halfAt(s: number): number {
  const top = S - DOME;
  if (s <= top) {
    return R;
  }
  const v = clamp((s - top) / DOME);
  return R * Math.sqrt(Math.max(0, 1 - v * v));
}

/**
 * The shoot's midline bent toward a light, as a map from a point of
 * the shoot straight (`s` up from the foot, `u` across, + to the
 * right) to the page. The bend is made through the elongation zone and
 * holds above it.
 */
function bentBy(bow: number): On {
  const n = 240;
  const step = S / n;
  const mids: Vec[] = [[0, -S / 2]];
  const turns: number[] = [0];
  const turnAt = (s: number): number =>
    bow * smoothstep(clamp((s - ZONE[0]) / (ZONE[1] - ZONE[0])));
  for (let i = 1; i <= n; i++) {
    const a = turnAt((i - 0.5) * step);
    const [x, y] = mids[i - 1]!;
    mids.push([x + libm.sin(a) * step, y + libm.cos(a) * step]);
    turns.push(turnAt(i * step));
  }
  return (s, u) => {
    const at = clamp(s, 0, S);
    const i = Math.min(n - 1, Math.floor(at / step));
    const f = at / step - i;
    const [x0, y0] = mids[i]!;
    const [x1, y1] = mids[i + 1]!;
    const a = lerp(turns[i]!, turns[i + 1]!, f);
    const [tx, ty] = [libm.sin(a), libm.cos(a)];
    const beyond = s - at;
    return [
      lerp(x0, x1, f) + tx * beyond + ty * u,
      lerp(y0, y1, f) + ty * beyond - tx * u,
    ];
  };
}

/** A shape given straight, as [u, s] along the shoot, laid on the page by `on`. */
function laid(on: On, pts: readonly Vec[]): Vec[] {
  return pts.map(([u, s]) => on(s, u));
}

/** A cell of a file, from `s0` to `s1`, inset a little, its sides sampled so it bends with the shoot. */
function cellOf(on: On, u0: number, u1: number, s0: number, s1: number): Vec[] {
  const iu = (u1 - u0) * 0.05;
  const is = Math.min((s1 - s0) * 0.05, iu);
  const [a, b, c, d] = [u0 + iu, u1 - iu, s0 + is, s1 - is];
  const out: Vec[] = [];
  const k = 4;
  for (let i = 0; i <= k; i++) {
    out.push(on(lerp(c, d, i / k), b));
  }
  for (let i = 0; i <= k; i++) {
    out.push(on(lerp(d, c, i / k), a));
  }
  return out;
}

/** Shapes drawn below the cut and above it: the stem kept, and the tip a pruning takes away. */
interface Halves {
  readonly below: Vec[][];
  readonly above: Vec[][];
}
const halves = (): Halves => ({ below: [], above: [] });

export function shootTipSection(
  b: PlantBuild,
  light: number | null,
  prune: number | null,
): Whole {
  const L = clamp(light ?? 0, -1, 1);
  const cut = clamp(prune ?? 0, 0, 2);
  // Toward the light: the whole plant's bend of its top at this light.
  const on = bentBy(PHOTO_BOW * L);
  // The tip a pruning cuts away, lifted off as it goes and gone at 1.
  const going = clamp(cut);
  const away: Vec = [going * 0.35, going * 0.9];
  const onAbove: On = (s, u) => {
    const [x, y] = on(s, u);
    return [x + away[0], y + away[1]];
  };
  const tipShown = going < 1;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // Which side is lit: + the right, as the light shines from; the
  // other is shaded. With the light above, neither.
  const lit = L === 0 ? 1 : Math.sign(L);
  const thin = 0.012;
  const leaf = tonesOf(b.leaf.color);

  // The two halves of the outline, the stem's from the foot to the cut
  // and the tip's from the cut to the top, each filled under its cells.
  // Drawn point to point: a curve through them would round the corners
  // and swing wide of the flanks.
  const sideOf = (from: number, to: number, place: On): Vec[] => {
    const right: Vec[] = [];
    const left: Vec[] = [];
    const m = Math.max(8, Math.round(((to - from) / S) * 60));
    for (let i = 0; i <= m; i++) {
      const s = lerp(from, to, i / m);
      right.push(place(s, halfAt(s)));
      left.push(place(s, -halfAt(s)));
    }
    return [...right, ...left.reverse()];
  };
  // At rest the halves meet with no seam: the stem's runs a little into
  // the tip's, under it.
  const stemTop = tipShown && going === 0 ? CUT + 0.03 : CUT;
  const stemRim = sideOf(0, stemTop, on);
  const tipRim = sideOf(CUT, S, onAbove);
  els.push(path(P.polyline(stemRim, true), { fill: EPIDERMIS, stroke: null }));

  // The node's leaf: its stalk out and up from the left flank, cut off
  // at the section's edge.
  const stalk: Vec[] = laid(on, [
    [-R + 0.02, NODE - 0.1],
    [-R - 0.3, NODE + 0.1],
    [-R - 1.05, NODE + 0.62],
    [-R - 1.13, NODE + 0.5],
    [-R - 0.42, NODE - 0.02],
    [-R + 0.02, NODE - 0.24],
  ]);
  els.push(
    path(P.polyline(stalk, true), {
      key: "petiole",
      fill: leaf.base,
      stroke: leaf.shade,
      width: thin * 1.5,
      join: "round",
    }),
  );
  anchors["petiole"] = on(NODE + 0.5, -R - 0.65);

  // The cells, file by file from the foot up, each file starting again
  // at the cut, so a pruning parts no cell. A cell's length along the
  // shoot, over its file's width: square in the meristem, lengthening
  // down through the elongation zone to some four times its width.
  const grownBy = (s: number): number =>
    s >= MERISTEM
      ? 1
      : lerp(4, 1, smoothstep(clamp((s - ZONE[0]) / (MERISTEM - ZONE[0]))));
  const cells: Record<File["tissue"], Halves> = {
    epidermis: halves(),
    cortex: halves(),
    procambium: halves(),
    pith: halves(),
  };
  const meristem: Vec[][] = [];
  const nuclei = halves();
  for (const [fi, f] of filesAcross().entries()) {
    const w = f.u1 - f.u0;
    const mid = (f.u0 + f.u1) / 2;
    for (const [from, to] of [
      [0, CUT],
      [CUT, S],
    ] as const) {
      const place = from === 0 ? on : onAbove;
      let s = from - w * 0.5 * hashed(fi + from * 7, 3);
      while (s < to) {
        const len =
          w *
          grownBy(s) *
          (0.88 + 0.24 * hashed(fi * 97 + Math.round(s * 50), 5));
        const top = Math.min(s + len, to);
        const foot = Math.max(s, from);
        const edge = Math.min(halfAt(foot), halfAt(top));
        if (Math.abs(mid) + w * 0.3 < edge && top - foot > w * 0.4) {
          const u0 = Math.max(f.u0, -edge);
          const u1 = Math.min(f.u1, edge);
          const shape = cellOf(place, u0, u1, foot, top);
          const young = foot >= MERISTEM - w * 0.5;
          if (young) {
            meristem.push(shape);
          } else {
            (from === 0 ? cells[f.tissue].below : cells[f.tissue].above).push(
              shape,
            );
          }
          if (young || foot > ZONE[1]) {
            const nr = w * (young ? 0.24 : 0.17);
            const c = place((foot + top) / 2, mid);
            nuclei.above.push(oval(c, nr, nr * 0.9, 8, fi + foot));
          }
        }
        s = top;
      }
    }
  }
  // What the tip holds, faded as a pruning takes it away.
  const tipped = (shown: Element[]): Element[] =>
    !tipShown
      ? []
      : going > 0
        ? [group({ opacity: 1 - smoothstep(going) }, shown)]
        : shown;
  if (tipShown) {
    els.push(
      ...tipped([
        path(P.polyline(tipRim, true), { fill: EPIDERMIS, stroke: null }),
      ]),
    );
  }
  for (const [key, fill] of [
    ["pith", PITH],
    ["procambium", PROCAMBIUM],
    ["cortex", CORTEX],
    ["epidermis", EPIDERMIS],
  ] as const) {
    const wall = toned(fill, -0.22);
    els.push(
      group({ key }, [
        many(cells[key].below, fill),
        walls(cells[key].below, wall, thin),
        ...tipped([
          many(cells[key].above, fill),
          walls(cells[key].above, wall, thin),
        ]),
      ]),
    );
  }
  if (tipShown) {
    els.push(
      group({ key: "meristem" }, [
        ...tipped([
          many(meristem, DENSE),
          walls(meristem, toned(DENSE, -0.25), thin),
        ]),
      ]),
    );
    els.push(group({ key: "nuclei" }, tipped([many(nuclei.above, NUCLEUS)])));
  }
  // The flanks' edges, and once cut, the wound across the stem's top.
  const flank = (place: On, side: number, from: number, to: number): Vec[] =>
    Array.from({ length: 41 }, (_, i) => {
      const s = lerp(from, to, i / 40);
      return place(s, side * halfAt(s));
    });
  const rimColor = toned(EPIDERMIS, -0.35);
  for (const side of [-1, 1]) {
    els.push(stroked(flank(on, side, 0, CUT), rimColor, thin * 1.5));
  }
  if (tipShown) {
    els.push(
      ...tipped([
        stroked(
          [
            ...flank(onAbove, 1, CUT, S),
            ...flank(onAbove, -1, CUT, S).reverse(),
          ],
          rimColor,
          thin * 1.5,
        ),
      ]),
    );
  }
  if (going > 0) {
    els.push(
      stroked([on(CUT, -R), on(CUT, R)], WOUND, thin * 2.5, {
        key: "pruningCut",
        opacity: smoothstep(going),
      }),
    );
    anchors["pruningCut"] = on(CUT, R * 0.3);
  }

  // The leaf primordia, bumps on the apex's flanks, and the pair of
  // young leaves below them arching up over it, cut along.
  const shoulder = S - DOME;
  if (tipShown) {
    const primordia: Vec[][] = [];
    for (const side of [-1, 1]) {
      const s0 = shoulder - 0.12;
      const bump: Vec[] = [];
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (i / 10);
        bump.push([
          side * (R * 0.92 + 0.13 * libm.sin(a)),
          s0 - 0.14 + 0.28 * (i / 10) + 0.05 * libm.sin(a),
        ]);
      }
      primordia.push(laid(onAbove, bump));
    }
    els.push(
      group({ key: "leafPrimordia" }, [
        ...tipped([
          many(primordia, mix(leaf.lit, "#ffffff", 0.35)),
          walls(primordia, leaf.base, thin * 1.5),
        ]),
      ]),
    );
    const young: Vec[][] = [];
    for (const side of [-1, 1]) {
      const s0 = shoulder - 0.75;
      const spine = through(
        [
          [side * (R - 0.04), s0],
          [side * (R + 0.26), s0 + 0.5],
          [side * (R + 0.2), S - 0.05],
          [side * 0.22, S + 0.38],
        ],
        6,
      );
      const outer: Vec[] = [];
      const inner: Vec[] = [];
      spine.forEach(([u, s], i) => {
        const t = i / (spine.length - 1);
        const half = lerp(0.12, 0.02, libm.pow(t, 0.8));
        outer.push([u + side * half, s]);
        inner.push([u - side * half, s - half * 0.4 * t]);
      });
      young.push(laid(onAbove, [...outer, ...inner.reverse()]));
    }
    els.push(
      group({ key: "youngLeaves" }, [
        ...tipped([
          many(young, leaf.base),
          walls(young, leaf.shade, thin * 1.5),
        ]),
      ]),
    );
    anchors["youngLeaves"] = onAbove(shoulder - 0.2, R + 0.25);
    anchors["leafPrimordia"] = onAbove(shoulder - 0.1, -R * 1.05);
    anchors["meristem"] = onAbove(S - DOME * 0.5, 0);
  }

  // The side bud in the node's axil: dormant while the tip grows;
  // pruned, it swells (1), then grows out into a shoot with its first
  // two leaves (2).
  const base = on(NODE + 0.2, -R + 0.02);
  const dir: Vec = [-libm.sin(BUD_TURN), libm.cos(BUD_TURN)];
  const nrm: Vec = [dir[1], -dir[0]];
  const at = (along: number, across: number): Vec => [
    base[0] + dir[0] * along + nrm[0] * across,
    base[1] + dir[1] * along + nrm[1] * across,
  ];
  const swell = smoothstep(clamp(cut));
  const grown = smoothstep(clamp(cut - 1));
  const long = lerp(lerp(0.3, 0.38, swell), 1.7, grown);
  const wide = lerp(lerp(0.1, 0.12, swell), 0.075, grown);
  const tipLong = lerp(0.3, 0.2, grown);
  const body: Vec[] = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const along = t * long;
    // A stalk below a rounded tip, the tip a dormant bud's whole length.
    const fromTip = long - along;
    const half =
      fromTip < tipLong
        ? wide * Math.sqrt(Math.max(0, 1 - libm.pow(1 - fromTip / tipLong, 2)))
        : wide;
    body.push(at(along, half));
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const along = t * long;
    const fromTip = long - along;
    const half =
      fromTip < tipLong
        ? wide * Math.sqrt(Math.max(0, 1 - libm.pow(1 - fromTip / tipLong, 2)))
        : wide;
    body.push(at(along, -half));
  }
  // Its scales, closed round the dormant bud, opening into its first
  // leaves as it grows.
  const budLeaves: Vec[][] = [];
  for (const side of [-1, 1]) {
    const from = lerp(0.04, long * 0.55, grown);
    const size = lerp(0.24, 0.6, grown);
    const spread = lerp(0.12, 1.05, grown) * side;
    const a = spread - BUD_TURN;
    const d: Vec = [libm.sin(a), libm.cos(a)];
    const o = at(from, side * wide * 0.8);
    const tipP: Vec = [o[0] + d[0] * size, o[1] + d[1] * size];
    const sideN: Vec = [d[1], -d[0]];
    const w = size * lerp(0.28, 0.32, grown);
    const outline = through(
      [
        o,
        [
          (o[0] + tipP[0]) / 2 + sideN[0] * w,
          (o[1] + tipP[1]) / 2 + sideN[1] * w,
        ],
        tipP,
        [
          (o[0] + tipP[0]) / 2 - sideN[0] * w,
          (o[1] + tipP[1]) / 2 - sideN[1] * w,
        ],
      ],
      5,
      true,
    );
    budLeaves.push(outline);
  }
  els.push(
    group({ key: "sideBud" }, [
      filled(body, leaf.lit),
      many(budLeaves, leaf.base),
      walls([body, ...budLeaves], leaf.shade, thin * 1.5),
    ]),
  );
  anchors["sideBud"] = at(long * 0.7, 0);

  // Auxin, made at the tip and carried down both flanks. Lit from one
  // side, it moves from the lit flank to the shaded: at a light full
  // to the side, half of the lit flank's has gone across (judged).
  // Pruned, what is above the cut goes with the tip, and what is below
  // it drains down the stem after the bud has started (1 to 2).
  const auxin = halves();
  const rows = 17;
  let k = 0;
  const drained = lerp(CUT + 0.2, -0.3, clamp(cut - 1));
  for (let row = 0; row < rows; row++) {
    const s = 0.2 + ((S - DOME * 0.6 - 0.2) * row) / (rows - 1);
    for (const side of [1, -1]) {
      for (const where of [0.62, 0.8]) {
        const u = side * R * where;
        const i = k++;
        if (Math.abs(u) > halfAt(s) - 0.06) {
          continue;
        }
        // Half of the lit flank's go across, each at its own light.
        const goes = side === lit && hashed(i, 11) < 0.5;
        const when = hashed(i, 13) * 0.6;
        const moved = goes ? smoothstep(clamp((Math.abs(L) - when) / 0.35)) : 0;
        const s1 = s + moved * 0.11;
        const u1 = lerp(u, -u * lerp(1, 0.88, hashed(i, 17)), moved);
        if (s < CUT) {
          // Drained from the top down, each going as the front passes.
          const r = 0.042 * clamp((drained - s) / 0.25);
          if (r > 0.004) {
            auxin.below.push(oval(on(s1, u1), r, r, 8));
          }
        } else {
          auxin.above.push(oval(onAbove(s1, u1), 0.042, 0.042, 8));
        }
      }
    }
  }
  els.push(
    group({ key: "auxin" }, [
      many(auxin.below, AUXIN),
      ...tipped([many(auxin.above, AUXIN)]),
    ]),
  );

  // Sugar, from the leaves, carried in the strands: up past the bud to
  // the growing tip, the strongest call on it; pruned, into the bud.
  if (prune !== null) {
    const sugar: Vec[][] = [];
    const r = 0.036;
    for (const side of [-1, 1]) {
      const u = side * (PITH_HALF + STRAND / 2);
      for (let s = 0.12; s < MERISTEM; s += 0.24) {
        const above = s >= CUT;
        // The left strand's, by the node, turn into the bud once cut.
        const toBud = side < 0 && s > NODE - 0.4 && !above;
        const from = (above ? onAbove : on)(s, u);
        let p = from;
        if (toBud) {
          const into = at(
            lerp(0.08, 0.6, clamp((s - NODE + 0.4) / (CUT - NODE + 0.4))) *
              lerp(0.45, 1, grown) *
              long,
            0,
          );
          p = [lerp(from[0], into[0], swell), lerp(from[1], into[1], swell)];
        }
        if (!above || tipShown) {
          sugar.push(oval(p, r, r, 8));
        }
      }
    }
    els.push(many(sugar, SUGAR, "sugar"));
    anchors["sugar"] = on(NODE + 0.9, -(PITH_HALF + STRAND / 2));
  }

  // The light, its rays coming in from its side to the tip.
  const reach: Vec[] = [];
  if (prune === null) {
    const a = L * 70 * (Math.PI / 180);
    const from: Vec = [libm.sin(a), libm.cos(a)];
    const across: Vec = [from[1], -from[0]];
    const aim = on(S - DOME * 1.2, 0);
    const rays: Element[] = [];
    for (const j of [-1, 0, 1]) {
      const end: Vec = [
        aim[0] + from[0] * (R + 0.55) + across[0] * j * 0.55,
        aim[1] + from[1] * (R + 0.55) + across[1] * j * 0.55,
      ];
      const start: Vec = [end[0] + from[0] * 0.9, end[1] + from[1] * 0.9];
      reach.push(start, end);
      const head = 0.09;
      const back: Vec = [end[0] + from[0] * head, end[1] + from[1] * head];
      rays.push(
        stroked([start, end], RAY, 0.03),
        filled(
          [
            end,
            [
              back[0] + across[0] * head * 0.6,
              back[1] + across[1] * head * 0.6,
            ],
            [
              back[0] - across[0] * head * 0.6,
              back[1] - across[1] * head * 0.6,
            ],
          ],
          RAY,
        ),
      );
      if (j === 0) {
        anchors["lightRays"] = [
          (start[0] + end[0]) / 2,
          (start[1] + end[1]) / 2,
        ];
      }
    }
    els.push(group({ key: "lightRays" }, rays));
  }

  const zoneMid = (ZONE[0] + ZONE[1]) / 2;
  anchors["tip"] = tipShown ? onAbove(S, 0) : on(CUT, 0);
  anchors["node"] = on(NODE, -R);
  if (tipShown) {
    anchors["elongationZone"] = onAbove(zoneMid, 0);
    anchors["shadedSide"] = onAbove(zoneMid, -lit * R);
    anchors["litSide"] = onAbove(zoneMid, lit * R);
    anchors["auxin"] = onAbove(zoneMid + 0.3, -lit * R * 0.7);
  } else {
    anchors["auxin"] = on(NODE + 0.2, R * 0.7);
  }
  anchors["epidermis"] = on(NODE * 0.5, R * 0.94);
  anchors["cortex"] = on(NODE * 0.5, R * 0.72);
  anchors["procambium"] = on(NODE * 0.5, R * 0.48);
  anchors["pith"] = on(NODE * 0.5, 0);
  const pts: Vec[] = [...stemRim, ...tipRim, ...stalk, ...body, ...reach];
  return {
    els: [group({ key: "shootTip" }, els)],
    pts,
    anchors,
  };
}
