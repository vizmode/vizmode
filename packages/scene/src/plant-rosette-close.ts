/**
 * A rosette's organs up close and its leaf cut (plant.ts, `form:
 * "rosette"`; plant-rosette.ts draws it whole).
 *
 * Up close, `organ: "leaf"` lays a leaf flat, its sheathing foot, its
 * pale spots and waxy bloom, its margin magnified in a frame to its
 * teeth; `organ: "flower"` a tube of six tepals hanging from its pedicel
 * above its bract on the raceme's axis, its six stamens and its style
 * out of its mouth; `organ: "fruit"` a capsule, three-angled, whole and
 * split down each of its three locules (loculicidal) to its seeds;
 * `organ: "seed"` the seed, and with `grow` its germinating, a single
 * seed leaf up and its first leaves.
 *
 * Cut, `organ: "leaf"` takes the leaf across at its middle: its outline
 * flat or shallowly hollowed above and convex below, its green rind
 * (chlorenchyma) under a skin with stomata on both faces, one ring of
 * vascular bundles at the rind's inner edge and the colorless
 * water-storage parenchyma (hydrenchyma, the gel) filling the rest. One
 * frame magnifies its upper skin to a stoma, its guard cells, pore and
 * substomatal chamber over the rind's first cells; another the rind's
 * inner edge, a bundle with its xylem, phloem and the pericyclic cells
 * holding the latex, and the large cells of the water store.
 *
 * Its hours (`days`) are CAM's: the stomata stand open by night and
 * shut by day, and the cells' vacuoles fill with malic acid overnight
 * and empty by day, drawn as a tint whose strength follows the leaf's
 * titratable acidity, measured at dusk and at dawn. Short of water
 * (`wilt`), its water store gives water up: the leaf thins and its
 * margins rise, its upper face's hollow deepening.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { hashed, lined, oval, TAU, through, TOL } from "./plant-geom.ts";
import { filled, SOIL, stroked } from "./plant-organs.ts";
import {
  CHLOROPLAST,
  cell,
  many,
  PHLOEM,
  WALL,
  walls,
  XYLEM,
} from "./plant-sections.ts";
import { DROUGHT_HOLLOW, leafHalfWidth } from "./plant-rosette.ts";
import type { Organ, PlantBuild, PlantState } from "./plant-types.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** An outline with corners kept sharp, as a leaf's cut foot and a tube's mouth: no curve through them. */
const sharp = (pts: readonly Vec[]): P.Path =>
  P.polyline(P.simplified(pts, TOL), true);

/** A shape filled, its corners kept. */
const solid = (
  pts: readonly Vec[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element => path(sharp(pts), { fill, stroke: null, ...extra });

/** The organ's largest measure in the drawing, in units. */
const SIZE = 4;

/** A frame's rim and the lines joining it to where it looks: a mid gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** A thin dark line round a pale part, so it reads on a white page. */
const EDGE = "#8a8470";

/** A magnifying frame: its sky the page's, what it shows clipped to it, its rim, and lines to `from`. */
function frameOf(
  box: readonly [number, number, number, number],
  inner: Element[],
  from: Vec,
  key: string,
): Element {
  const [x0, y0, x1, y1] = box;
  const corners: Vec[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  return group({ key }, [
    path(lined(corners, true), {
      fill: "background",
      stroke: null,
      trueColor: false,
    }),
    group({ clip: [x0, y0, x1, y1] }, inner),
    path(lined(corners, true), { fill: null, stroke: RIM, width: 0.012 }),
    path([...lined([from, [x0, y1]]), ...lined([from, [x0, y0]])], {
      fill: null,
      stroke: RIM,
      width: 0.008,
    }),
    filled(oval(from, 0.03, 0.03, 12), RIM),
  ]);
}

// ----- The leaf up close ------------------------------------------------------------------

/** A leaf's foot that sheathes the ones inside it, of its length (judged from drawings: no flora measures it). */
const SHEATH = 0.07;

/** A leaf laid flat, its upper face up, its margin magnified to its teeth. */
function drawLeafClose(b: PlantBuild): Whole {
  const lf = b.leaf;
  const k = SIZE / (lf.length * 1.04);
  const L = lf.length * k;
  const y0 = -L / 2;
  const cx = -0.75;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const hw = (s: number): number => leafHalfWidth(s, lf.width) * k;
  // Its outline, a tooth stood out of its margin every `toothSpacing`.
  const n = 80;
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    right.push([cx + hw(s), y0 + s * L]);
  }
  const outline: Vec[] = [
    ...right,
    ...right
      .slice(0, -1)
      .reverse()
      .map(([x, y]): Vec => [2 * cx - x, y]),
  ];
  const face = lf.color;
  els.push(solid(outline, face, { key: "blade" }));
  // Its hollow down the middle, a shade darker, where the faces meet it.
  const hollow: Vec[] = [];
  for (let i = 0; i <= 20; i++) {
    const s = 0.05 + (i / 20) * 0.85;
    hollow.push([cx + hw(s) * 0.28, y0 + s * L]);
  }
  for (let i = 20; i >= 0; i--) {
    const s = 0.05 + (i / 20) * 0.85;
    hollow.push([cx - hw(s) * 0.28, y0 + s * L]);
  }
  els.push(solid(hollow, toned(face, -0.05)));
  // Its sheathing foot, pale where the leaves outside it covered it.
  const sh = SHEATH * L;
  const foot: Vec[] = [
    ...through(
      [
        [cx - hw(0), y0],
        [cx, y0 - sh * 0.25],
        [cx + hw(0), y0],
      ],
      6,
    ),
    [cx + hw(SHEATH), y0 + sh],
    [cx - hw(SHEATH), y0 + sh],
  ];
  els.push(solid(foot, mix(lf.under, "#f2f0e0", 0.55), { key: "sheath" }));
  anchors["sheath"] = [cx + hw(0) * 0.6, y0 + sh * 0.4];
  // A few pale spots: a grown leaf keeps few (judged: a third of a young one's).
  const spots: Vec[][] = [];
  for (let i = 0; i < Math.round(lf.spots / 3); i++) {
    const s = 0.15 + 0.6 * hashed(i, 21);
    const u = (hashed(i, 23) - 0.5) * 1.3;
    spots.push(oval([cx + u * hw(s), y0 + s * L], 0.11 * k, 0.25 * k, 8));
  }
  if (spots.length > 0) {
    els.push(many(spots, lf.spotColor, "spots"));
    anchors["spots"] = spots[0]![0]!;
  }
  // Its waxy bloom over it.
  if (lf.bloom > 0) {
    els.push(
      solid(outline, lf.bloomColor, { key: "bloom", opacity: lf.bloom }),
    );
    anchors["bloom"] = [cx - hw(0.35) * 0.5, y0 + 0.35 * L];
  }
  // Its teeth at their true size along both margins.
  const teeth: Vec[][] = [];
  const t = lf.tooth * k;
  const gap = lf.toothSpacing * k;
  for (let y = y0 + sh + gap; y < y0 + L * 0.95; y += gap) {
    const s = (y - y0) / L;
    for (const side of [1, -1]) {
      const x = cx + side * hw(s);
      teeth.push([
        [x, y - t * 0.5],
        [x + side * t, y + t * 0.4],
        [x, y + t * 0.5],
      ]);
    }
  }
  els.push(many(teeth, lf.toothColor));
  els.push(
    path(sharp(outline), {
      fill: null,
      stroke: toned(face, -0.18),
      width: 0.01,
    }),
  );
  anchors["blade"] = [cx - hw(0.5) * 0.55, y0 + 0.5 * L];
  anchors["tip"] = [cx, y0 + L];
  anchors["base"] = [cx, y0];
  // The margin magnified: a stretch at its middle, its teeth deltoid.
  const fx0 = 0.15;
  const fx1 = 2.05;
  const fy0 = -1.25;
  const fy1 = 1.25;
  // Two teeth and a little: their size and spacing at one scale.
  const span = Math.max(lf.toothSpacing * 1.9, lf.tooth * 8);
  const m = (fy1 - fy0) / span;
  const edgeX = (fx0 + fx1) / 2 + 0.3;
  const inner: Element[] = [];
  const blade: Vec[] = [
    [fx0, fy0],
    [edgeX, fy0],
    [edgeX, fy1],
    [fx0, fy1],
  ];
  inner.push(filled(blade, face));
  inner.push(filled(blade, lf.bloomColor, { opacity: lf.bloom }));
  const big: Vec[][] = [];
  const T = lf.tooth * m;
  const G = lf.toothSpacing * m;
  for (let y = fy0 + G * 0.45; y < fy1; y += G) {
    big.push([
      [edgeX - T * 0.05, y - T * 0.55],
      [edgeX + T, y + T * 0.45],
      [edgeX - T * 0.05, y + T * 0.55],
    ]);
  }
  inner.push(
    group({ key: "marginalTeeth" }, [
      many(big, lf.toothColor),
      walls(big, EDGE, 0.008),
    ]),
  );
  inner.push(
    stroked(
      [
        [edgeX, fy0],
        [edgeX, fy1],
      ],
      toned(face, -0.18),
      0.012,
    ),
  );
  const from: Vec = [cx + hw(0.5), y0 + 0.5 * L];
  els.push(frameOf([fx0, fy0, fx1, fy1], inner, from, "margin"));
  anchors["marginalTeeth"] = [edgeX + T * 0.5, fy0 + G * 1.45 + T * 0.2];
  return {
    els: [group({ key: "leaf" }, els)],
    pts: [...outline, [fx1 + 0.05, fy1 + 0.05], [fx0, fy0 - 0.05]],
    anchors,
  };
}

// ----- The flower up close ----------------------------------------------------------------

/**
 * How far the raceme's axis is across, of a flower's length, and how
 * far its stamens' anthers and its stigma stand: judged from drawings,
 * no flora measuring them.
 */
const AXIS = 0.17;
const ANTHER_W = 0.35;

/**
 * A bud's turn from hanging, radians, its share of the open tube's
 * length and how far its color is toward the leaf's green: it stands
 * out from the axis and droops as it opens (judged from drawings, as
 * the whole plant's buds).
 */
const BUD_TURN = 140 * (Math.PI / 180);
const BUD_LENGTH = 0.62;
const BUD_GREEN = 0.45;

/** How far open a flower is before its stamens and style show at its mouth. */
const SHOWN = 0.3;

/**
 * A flower on its stretch of the raceme: the axis, the floral bract
 * where its pedicel leaves it, the pedicel, and the tube hanging from
 * it, its six tepals joined, the outer three free at their tips; its
 * six stamens and its style out of its mouth as it opens.
 */
function drawTubeClose(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const out = Math.max(fl.filament, fl.style) - fl.length;
  const total = fl.pedicel * 2 + fl.length + Math.max(out, 0) + fl.anther;
  const k = SIZE / (total * 1.15);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const L = fl.length * k;
  const W = fl.width * k;
  const top = SIZE * 0.47;
  const ax = -W * 1.6;
  const axW = Math.max(fl.length * AXIS * k, 0.05);
  // The axis, upright at the left.
  const axis: Vec[] = [
    [ax - axW / 2, top - fl.pedicel * k * 4],
    [ax + axW / 2, top - fl.pedicel * k * 4],
    [ax + axW / 2, top + 0.2],
    [ax - axW / 2, top + 0.2],
  ];
  const stalk = mix(b.stem.color, b.leaf.bloomColor, b.leaf.bloom);
  els.push(filled(axis, stalk, { key: "axis" }));
  anchors["axis"] = [ax, top - fl.pedicel * k * 3];
  // The pedicel out from it, turning down.
  const p0: Vec = [ax + axW / 2, top - fl.pedicel * k * 0.6];
  const p1: Vec = [
    ax + axW / 2 + fl.pedicel * k * 0.9,
    top - fl.pedicel * k * 1.4,
  ];
  const p2: Vec = [0, top - fl.pedicel * k * 2];
  const ped = through([p0, p1, p2], 6);
  els.push(
    stroked(ped, toned(stalk, 0.04), Math.max(W * 0.16, 0.025), {
      key: "pedicel",
    }),
  );
  anchors["pedicel"] = ped[6]!;
  // Its bract, papery, below the pedicel against the axis: as long as
  // the pedicel (judged; no source measured it).
  const bl = fl.pedicel * k * 1.6;
  const bract: Vec[] = through(
    [
      [ax + axW / 2, p0[1] - bl * 0.05],
      [ax + axW / 2 + bl * 0.42, p0[1] - bl * 0.35],
      [ax + axW / 2 + bl * 0.12, p0[1] - bl],
      [ax + axW / 2, p0[1] - bl * 0.6],
    ],
    5,
    true,
  );
  els.push(
    group({ key: "floralBract" }, [
      filled(bract, fl.bractColor),
      path(lined(bract, true), { fill: null, stroke: EDGE, width: 0.008 }),
    ]),
  );
  anchors["floralBract"] = [ax + axW / 2 + bl * 0.25, p0[1] - bl * 0.45];
  // The tube from the pedicel: narrow where its ovary sits, swelling a
  // little, narrowing to its mouth; a bud standing out, shorter and
  // greener, turning down to hang as it opens. Drawn hanging, then
  // turned about the pedicel's end.
  const phi = BUD_TURN * (1 - open);
  const [co, si] = [libm.cos(phi), libm.sin(phi)];
  const turn = ([x, y]: Vec): Vec => {
    const [dx, dy] = [x - p2[0], y - p2[1]];
    return [p2[0] + dx * co - dy * si, p2[1] + dx * si + dy * co];
  };
  const turned = (pts: readonly Vec[]): Vec[] => pts.map(turn);
  const len = L * lerp(BUD_LENGTH, 1, open);
  const y0 = p2[1];
  const y1 = y0 - len;
  const half = (u: number): number =>
    (W / 2) *
    lerp(0.8, 1, open) *
    (u < 0.12
      ? lerp(0.55, 0.9, u / 0.12)
      : u < 0.75
        ? 1
        : lerp(1, lerp(0.55, 0.82, open), (u - 0.75) / 0.25));
  const sideR: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    sideR.push([half(u), y0 - u * len]);
  }
  const tube: Vec[] = [
    ...sideR,
    ...sideR
      .slice()
      .reverse()
      .map(([x, y]): Vec => [-x, y]),
  ];
  const color = mix(fl.color, b.leaf.color, BUD_GREEN * (1 - open));
  const tones = tonesOf(color);
  // The stamens and the style first, inside the tube until it opens,
  // then out of its mouth.
  const mouth = y1 - len * 0.04;
  const inside = len * 0.2 * (1 - open);
  const filaments: Vec[][] = [];
  const anthers: Vec[][] = [];
  const reach = Math.max(0, fl.filament - fl.length) * k * open;
  for (let i = 0; i < fl.stamens; i++) {
    const x = ((i + 0.5) / fl.stamens - 0.5) * W * 0.62;
    const tip: Vec = [
      x * 1.25,
      mouth + inside - reach - (i % 2) * reach * 0.15,
    ];
    filaments.push(turned([[x * 0.7, mouth + len * 0.3], tip]));
    anthers.push(
      turned(
        oval(
          [tip[0], tip[1] - fl.anther * k * 0.4],
          fl.anther * k * ANTHER_W * 0.5,
          fl.anther * k * 0.5,
          10,
        ),
      ),
    );
  }
  const style = Math.max(0, fl.style - fl.length) * k * open;
  const styleTip = turn([0, mouth + inside - style]);
  // Hidden in the tube until it opens, they are drawn only as it does.
  const shows = open >= SHOWN;
  if (shows) {
    els.push(
      group({ key: "stamens" }, [
        path(
          filaments.flatMap((s) => lined(s)),
          {
            key: "filaments",
            fill: null,
            stroke: mix(fl.color, "#fff6d0", 0.4),
            width: 0.016,
            cap: "round",
          },
        ),
        group({ key: "anthers" }, [
          many(anthers, fl.antherColor),
          walls(anthers, toned(fl.antherColor, -0.25), 0.006),
        ]),
      ]),
    );
    els.push(
      stroked(
        [turn([0, mouth + len * 0.3]), styleTip],
        mix(fl.color, "#fff6d0", 0.6),
        0.014,
        { key: "style" },
      ),
    );
    els.push(
      filled(oval(styleTip, 0.022, 0.022, 10), toned(fl.color, 0.1), {
        key: "stigma",
      }),
    );
  }
  els.push(solid(turned(tube), tones.base, { key: "perianthTube" }));
  // Its shaded side, and the seams between its tepals, the outer three
  // free toward their tips.
  const shade: Vec[] = [
    ...sideR,
    ...sideR
      .slice()
      .reverse()
      .map(([x, y]): Vec => [x * 0.45, y]),
  ];
  els.push(solid(turned(shade), tones.shade));
  const seams: Vec[][] = [-0.38, 0.32].map((f) =>
    turned([
      [f * W, y0 - len * 0.1],
      [f * W * 1.05, y1 + len * 0.02],
    ]),
  );
  els.push(
    path(
      seams.flatMap((s) => lined(s)),
      { fill: null, stroke: toned(color, -0.22), width: 0.01 },
    ),
  );
  anchors["perianthTube"] = turn([W * 0.45, y0 - len * 0.35]);
  // The tepals' tips at its mouth, flaring as it opens.
  const flare = lerp(0, 0.18, open) * W;
  const tw = half(1) / 0.82 / 2.5;
  const tips: Vec[][] = [-1, 0, 1].map((j) => {
    const c = j * tw * 1.65;
    return turned(
      through(
        [
          [c - tw, y1 + len * 0.04],
          [c - tw + j * flare, y1 - len * 0.03],
          [c + j * flare, y1 - len * 0.06 - flare * 0.3],
          [c + tw + j * flare, y1 - len * 0.03],
          [c + tw, y1 + len * 0.04],
        ],
        4,
      ),
    );
  });
  els.push(
    group({ key: "tepal" }, [
      many(tips, tones.lit),
      walls(tips, toned(color, -0.2), 0.008),
    ]),
  );
  anchors["tepal"] = tips[2]![8]!;
  if (shows) {
    anchors["stamens"] = filaments[0]![1]!;
    anchors["filaments"] = turn([
      filaments.length > 4 ? ((4 + 0.5) / fl.stamens - 0.5) * W * 0.8 : 0,
      mouth - reach * 0.5,
    ]);
    anchors["anthers"] = anthers[1]![0]!;
    anchors["style"] = turn([0, mouth - style * 0.6]);
    anchors["stigma"] = styleTip;
  }
  const pts: Vec[] = [
    ...axis,
    ...bract,
    ...turned(tube),
    turn([W * 1.2, y1 - reach - fl.anther * k]),
    turn([-W * 1.2, y1 - style - 0.05]),
  ];
  return { els: [group({ key: "flower" }, els)], pts, anchors };
}

// ----- The fruit and the seed up close ---------------------------------------------------

/** A capsule's outline about `c`, three-angled: an ovoid, its foot narrower. */
function capsuleOutline(c: Vec, L: number, W: number): Vec[] {
  return through(
    [
      [c[0], c[1] - L * 0.5],
      [c[0] + W * 0.34, c[1] - L * 0.42],
      [c[0] + W * 0.5, c[1] - L * 0.15],
      [c[0] + W * 0.5, c[1] + L * 0.22],
      [c[0] + W * 0.36, c[1] + L * 0.44],
      [c[0], c[1] + L * 0.5],
      [c[0] - W * 0.36, c[1] + L * 0.44],
      [c[0] - W * 0.5, c[1] + L * 0.22],
      [c[0] - W * 0.5, c[1] - L * 0.15],
      [c[0] - W * 0.34, c[1] - L * 0.42],
    ],
    5,
    true,
  );
}

/** A seed in a capsule or on the page: angular, flattened, black with a sheen. */
function seedShape(c: Vec, L: number, W: number, turn: number): Vec[] {
  const pts: Vec[] = [
    [-0.5, -0.05],
    [-0.22, -0.48],
    [0.3, -0.4],
    [0.5, 0.02],
    [0.25, 0.46],
    [-0.28, 0.4],
  ];
  const [co, si] = [libm.cos(turn), libm.sin(turn)];
  return pts.map(([x, y]) => {
    const [px, py] = [x * L, y * W];
    return [c[0] + px * co - py * si, c[1] + px * si + py * co];
  });
}

/**
 * A capsule whole, its three angles showing, and one ripe and split
 * from its top down each locule's back into three valves, its seeds
 * stacked in them.
 */
function drawCapsuleClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / (fr.length * 1.35);
  const L = fr.length * k;
  const W = fr.width * k;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const unripe = tonesOf(fr.unripe);
  const ripe = tonesOf(fr.color);
  // The capsule whole, green: a front angle down its middle, a face either side.
  const a: Vec = [-W * 0.95, 0];
  const whole = capsuleOutline(a, L, W);
  els.push(
    group({ key: "capsule" }, [
      filled(whole, unripe.base),
      filled(
        whole.map(([x, y]): Vec => [Math.min(x, a[0] + W * 0.02), y]),
        unripe.shade,
      ),
      path(
        [
          ...lined([
            [a[0] + W * 0.03, a[1] - L * 0.48],
            [a[0] + W * 0.05, a[1] + L * 0.48],
          ]),
        ],
        { fill: null, stroke: unripe.lit, width: 0.02 },
      ),
    ]),
  );
  anchors["capsule"] = [a[0] + W * 0.3, a[1] + L * 0.1];
  // The style's dry remains at its tip.
  els.push(
    stroked(
      [
        [a[0], a[1] + L * 0.5],
        [a[0] + W * 0.03, a[1] + L * 0.62],
      ],
      toned(fr.unripe, -0.2),
      W * 0.05,
    ),
  );
  // Its stalk below it.
  const stalk: Vec[] = [
    [a[0], a[1] - L * 0.5],
    [a[0] - W * 0.05, a[1] - L * 0.62],
  ];
  els.push(stroked(stalk, toned(fr.unripe, -0.1), W * 0.1));
  // The ripe one, split: three valves spread from its foot, the seeds
  // between them.
  const c: Vec = [W * 0.95, 0];
  const seeds: Vec[][] = [];
  // Its seeds flat, stacked in its locule like coins, seen edgewise:
  // their true length across, a third of their width thick (judged).
  const sl = b.seed.length * k;
  const sw = b.seed.width * k * 0.34;
  for (let y = c[1] - L * 0.36; y < c[1] + L * 0.32; y += sw * 1.25) {
    seeds.push(
      seedShape(
        [c[0], y],
        sl,
        sw,
        (hashed(Math.round(y * 100), 5) - 0.5) * 0.25,
      ),
    );
  }
  const valves: Vec[][] = [-1, 0, 1].map((j) => {
    const spread = j * 0.42;
    const foot: Vec = [c[0] + j * W * 0.12, c[1] - L * 0.46];
    const tip: Vec = [
      foot[0] + libm.sin(spread) * L * 0.95,
      foot[1] + libm.cos(spread) * L * 0.95,
    ];
    const nx = libm.cos(spread);
    const ny = -libm.sin(spread);
    const w0 = W * (j === 0 ? 0.2 : 0.13);
    return through(
      [
        foot,
        [(foot[0] + tip[0]) / 2 + nx * w0, (foot[1] + tip[1]) / 2 + ny * w0],
        tip,
        [(foot[0] + tip[0]) / 2 - nx * w0, (foot[1] + tip[1]) / 2 - ny * w0],
      ],
      5,
      true,
    );
  });
  // The back valve first, the seeds, then the side valves before them.
  els.push(
    group({ key: "valves" }, [
      many([valves[1]!], ripe.shade),
      walls([valves[1]!], toned(fr.color, -0.25), 0.01),
    ]),
  );
  els.push(
    group({ key: "seeds" }, [
      many(seeds, b.seed.color),
      walls(seeds, toned(b.seed.color, 0.3), 0.01),
    ]),
  );
  els.push(
    group({}, [
      many([valves[0]!, valves[2]!], ripe.base),
      walls([valves[0]!, valves[2]!], toned(fr.color, -0.25), 0.01),
    ]),
  );
  els.push(
    stroked(
      [
        [c[0], c[1] - L * 0.48],
        [c[0] + W * 0.05, c[1] - L * 0.62],
      ],
      toned(fr.color, -0.1),
      W * 0.1,
    ),
  );
  anchors["valves"] = valves[2]![7]!;
  anchors["seeds"] = seeds[4]![0]!;
  anchors["fruit"] = anchors["capsule"]!;
  return {
    els: [group({ key: "fruit" }, els)],
    pts: [
      ...whole,
      ...valves.flat(),
      ...stalk,
      [a[0] + W * 0.05, a[1] + L * 0.64],
    ],
    anchors,
  };
}

/** The seed alone, angular and black, with neither wing nor aril (the sources disagree; neither is drawn). */
function drawSeedClose(b: PlantBuild): Whole {
  const sd = b.seed;
  const k = SIZE / (Math.max(sd.length, sd.width) * 1.3);
  const L = sd.length * k;
  const W = sd.width * k;
  const outline = seedShape([0, 0], L, W, 0.15);
  const t = tonesOf(sd.color);
  const facet: Vec[] = through(
    [
      [-L * 0.3, W * 0.05],
      [-L * 0.05, W * 0.38],
      [L * 0.28, W * 0.25],
      [L * 0.1, -W * 0.05],
    ],
    4,
    true,
  );
  return {
    els: [
      group({ key: "seed" }, [
        filled(outline, t.base),
        filled(facet, t.lit),
        path(
          [
            ...lined([
              [-L * 0.48, -W * 0.02],
              [L * 0.1, -W * 0.05],
              [L * 0.48, W * 0.1],
            ]),
          ],
          { fill: null, stroke: toned(sd.color, 0.25), width: 0.02 },
        ),
      ]),
    ],
    pts: outline,
    anchors: { seed: [L * 0.2, -W * 0.15] },
  };
}

/**
 * The seed germinating on the soil, `g` from 0 to 3: its root down,
 * then its one seed leaf up out of the seed, slender and green, then
 * its first leaves either side of it, thick, pale-spotted and
 * soft-toothed (judged from the form; the sources describe no seedling).
 */
function drawEarly(b: PlantBuild, g: number): Whole {
  const sd = b.seed;
  const tall = sd.length * 7;
  const k = SIZE / (tall * 1.7);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const soilW = SIZE * 0.45;
  const depth = tall * 0.55 * k;
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -depth],
    [-soilW, -depth],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  const L = sd.length * k;
  const W = sd.width * k;
  const seedAt: Vec = [L * 0.35, -W * 0.25];
  const root = smoothstep(clamp(g));
  const cot = smoothstep(clamp(g - 1));
  const first = smoothstep(clamp((g - 2.1) / 0.9));
  const leafColor = mix(b.leaf.color, b.leaf.bloomColor, b.leaf.bloom);
  if (root > 0) {
    const len = depth * 0.8 * root;
    const r = through(
      [
        [0, -W * 0.1],
        [L * 0.08, -len * 0.5],
        [-L * 0.06, -len],
      ],
      5,
    );
    els.push(
      stroked(r, b.root.color, Math.max(W * 0.16, 0.02), { key: "radicle" }),
    );
    anchors["radicle"] = r.at(-1)!;
    pts.push(...r);
    if (g > 1.5) {
      const lat: Vec[][] = [];
      const grown = smoothstep(clamp(g - 1.5));
      for (let i = 0; i < 4; i++) {
        const p = r[Math.round((0.35 + i * 0.15) * (r.length - 1))]!;
        const s = i % 2 === 0 ? 1 : -1;
        const l = L * 0.9 * grown * (1 - i * 0.12);
        lat.push([p, [p[0] + s * l, p[1] - l * 0.5]]);
      }
      els.push(
        path(
          lat.flatMap((l) => lined(l)),
          {
            key: "roots",
            fill: null,
            stroke: b.root.color,
            width: Math.max(W * 0.07, 0.01),
            cap: "round",
          },
        ),
      );
      anchors["roots"] = lat[1]![1]!;
      pts.push(...lat.flat());
    }
  }
  if (cot > 0) {
    // The seed leaf: slender, rising from the seed, bent at first.
    const h = tall * 0.6 * k * cot;
    const bend = 1 - smoothstep(clamp((g - 1.4) / 0.6));
    const line = through(
      [
        [0, 0],
        [W * 0.1 + bend * L * 0.3, h * 0.5],
        [W * 0.2 + bend * L * 0.9, h * (1 - bend * 0.4)],
      ],
      6,
    );
    els.push(
      stroked(line, toned(leafColor, 0.1), Math.max(W * 0.32, 0.02), {
        key: "cotyledon",
      }),
    );
    anchors["cotyledon"] = line[Math.round(line.length * 0.7)]!;
    pts.push(...line);
  }
  if (first > 0) {
    // Its first leaves, two, opposite in one plane, thick and pointed.
    const leaves: Vec[][] = [];
    const teeth: Vec[][] = [];
    const spots: Vec[][] = [];
    const len = tall * 0.48 * k * first;
    const wd = len * 0.32;
    for (const side of [-1, 1]) {
      const ang = side * 0.42;
      const dx = libm.sin(ang);
      const dy = libm.cos(ang);
      const nx = dy;
      const ny = -dx;
      const at = (u: number, v: number): Vec => [
        dx * len * u + nx * wd * v * side,
        dy * len * u + ny * wd * v * side,
      ];
      const shape: Vec[] = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        shape.push(at(u, 0.5 * libm.pow(1 - u, 0.8)));
      }
      for (let i = 9; i >= 0; i--) {
        const u = i / 10;
        shape.push(at(u, -0.5 * libm.pow(1 - u, 0.8)));
      }
      leaves.push(shape);
      for (let i = 1; i <= 4; i++) {
        const u = i / 5;
        const hw = 0.5 * libm.pow(1 - u, 0.8);
        for (const e of [-1, 1]) {
          const p = at(u, e * hw);
          const q = at(u + 0.04, e * (hw + 0.12));
          const r = at(u + 0.06, e * hw);
          teeth.push([p, q, r]);
        }
        spots.push(
          oval(
            at(u - 0.08, 0.15 * (i % 2 === 0 ? 1 : -1)),
            wd * 0.06,
            wd * 0.12,
            6,
            ang,
          ),
        );
      }
    }
    els.push(
      group({ key: "firstLeaves" }, [
        many(teeth, b.leaf.toothColor),
        many(leaves, leafColor),
        walls(leaves, toned(leafColor, -0.18), 0.008),
        many(spots, b.leaf.spotColor),
      ]),
    );
    anchors["firstLeaves"] = [
      libm.sin(0.42) * len * 0.6,
      libm.cos(0.42) * len * 0.6,
    ];
    pts.push(...leaves.flat());
  }
  const seed = seedShape(seedAt, L, W, 0.3);
  els.push(
    group({ key: "seed" }, [
      filled(seed, sd.color),
      filled(
        oval(
          [seedAt[0] - L * 0.1, seedAt[1] + W * 0.12],
          L * 0.18,
          W * 0.1,
          8,
          0.3,
        ),
        toned(sd.color, 0.45),
      ),
    ]),
  );
  anchors["seed"] = seedAt;
  pts.push(...seed);
  els.push(
    filled(
      [
        [-soilW, 0],
        [soilW, 0],
        [soilW, -0.04],
        [-soilW, -0.04],
      ],
      "#8a6a4a",
      { key: "ground" },
    ),
  );
  const frame: Vec[] = [...soil, [-soilW, tall * k], [soilW, tall * k]];
  return {
    els: [group({ key: "seedling" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}

/** A rosette's organ up close. */
export function drawRosetteOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
  growing: boolean,
): Whole {
  switch (organ) {
    case "leaf":
      return drawLeafClose(b);
    case "flower":
      return drawTubeClose(b, st.open);
    case "fruit":
      return drawCapsuleClose(b);
    case "seed":
      return growing ? drawEarly(b, clamp(st.grow, 0, 3)) : drawSeedClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

// ----- Cut --------------------------------------------------------------------------------

/** The green rind's color and the gel's, judged for a chloroplast-bearing layer and a colorless, watery one. */
const RIND = "#4e7a3c";
const GEL = "#eef2e8";

/**
 * How much of the gel's tint shows: it is colorless and nearly all
 * water, so the page shows through it, as through the air in a
 * chamber, which is drawn as the page.
 */
const GEL_TINT = 0.3;

/** The page's own color, for what is clear: air, and under the gel. */
const PAGE = { fill: "background", stroke: null, trueColor: false } as const;

/** What a vacuole is tinted toward as it fills with malic acid: a drawing's convention, not the acid's color. */
const ACID = "#c2569b";

/** The bundle's width across, of the rind cells' widths (judged from figures: the sources do not measure it). */
const BUNDLE_CELLS = 5;

/**
 * A CAM leaf's acidity over its day `d` (0 midday, 0.25 dusk, 0.5
 * midnight, 0.75 dawn), as a share of its dawn acidity: least at dusk,
 * filling through the night to its most at dawn, spent through the day
 * (eased between its measured ends; the curve between is judged).
 */
export function acidityOf(dusk: number, dawn: number, d: number): number {
  const t = ((d % 1) + 1) % 1;
  const night = t >= 0.25 && t < 0.75;
  const f = night ? (t - 0.25) / 0.5 : ((t < 0.25 ? t + 1 : t) - 0.75) / 0.5;
  const filled = night ? smoothstep(f) : 1 - smoothstep(f);
  return lerp(dusk, dawn, filled) / Math.max(dawn, 1e-6);
}

/**
 * How open a CAM leaf's stomata stand over its day, 0 shut to 1: open
 * through the night (phase I), closing over the early morning (II),
 * shut through the middle of the day (III), opening again late in the
 * afternoon (IV). The phases are measured; their hours here are judged.
 */
export function apertureOf(d: number): number {
  const t = ((d % 1) + 1) % 1;
  if (t >= 0.3 && t <= 0.75) {
    return 1;
  }
  if (t > 0.75 && t < 0.86) {
    return 1 - smoothstep((t - 0.75) / 0.11);
  }
  if (t >= 0.16 && t < 0.3) {
    return smoothstep((t - 0.16) / 0.14);
  }
  return 0;
}

/** A section's outline at full resolution, as `sectionOutline`'s, its upper face first. */
function denseOutline(hw: number, th: number, channel: number): Vec[] {
  const ch = channel * th;
  const pts: Vec[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    pts.push([u * hw, -ch * (1 - u * u)]);
  }
  for (let i = n - 1; i >= 1; i--) {
    const u = -1 + (2 * i) / n;
    const f = libm.pow(Math.max(0, 1 - u * u), 0.55);
    pts.push([u * hw, -(ch + th) * f]);
  }
  return pts;
}

/**
 * The rind's inner edge: inside the outline by the rind's thickness
 * along each face, ending where the leaf thins to less than twice it
 * toward its margins.
 */
function innerOutline(
  hw: number,
  th: number,
  channel: number,
  rind: number,
): Vec[] {
  const ch = channel * th;
  const top: Vec[] = [];
  const bottom: Vec[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    const yt = -ch * (1 - u * u) - rind;
    const yb = -(ch + th) * libm.pow(Math.max(0, 1 - u * u), 0.55) + rind;
    if (yt - yb > rind * 0.05) {
      top.push([u * hw, yt]);
      bottom.push([u * hw, yb]);
    }
  }
  const pts = [...top, ...bottom.reverse()];
  return pts;
}

/** Points every `step` along a closed outline, and the outward normal at each. */
function along(pts: readonly Vec[], step: number): { at: Vec; out: Vec }[] {
  const out: { at: Vec; out: Vec }[] = [];
  let carry = step / 2;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const c = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len === 0) {
      continue;
    }
    // Clockwise: outward is to the left of the way along.
    const nrm: Vec = [-(c[1] - a[1]) / len, (c[0] - a[0]) / len];
    let t = carry;
    while (t < len) {
      out.push({
        at: [
          a[0] + ((c[0] - a[0]) * t) / len,
          a[1] + ((c[1] - a[1]) * t) / len,
        ],
        out: nrm,
      });
      t += step;
    }
    carry = t - len;
  }
  return out;
}

/**
 * The leaf cut across at its middle, magnified; `wilt` its drought,
 * `day` its hour.
 */
export function rosetteLeafSection(
  b: PlantBuild,
  wilt: number,
  day: number,
): Whole {
  const lf = b.leaf;
  const a = lf.anatomy;
  if (
    a?.chlorenchyma === undefined ||
    a.cuticle === undefined ||
    a.epidermis === undefined ||
    a.rindCell === undefined ||
    a.rindCellWidth === undefined ||
    a.storageCell === undefined ||
    lf.thickness <= 0
  ) {
    throw new RenderError(
      `this species' leaf has no measured section (its thickness, cuticle, epidermis, green rind and the cells of its rind and its water store); leave "section" out to draw the leaf whole`,
      "section",
    );
  }
  const cam = a.acidDusk !== undefined && a.acidDawn !== undefined;
  const acid = cam ? acidityOf(a.acidDusk, a.acidDawn, day) : undefined;
  const open = cam ? apertureOf(day) : 1;
  const T = lerp(lf.thickness, lf.dry > 0 ? lf.dry : lf.thickness, wilt);
  const channel = lf.channel + DROUGHT_HOLLOW * wilt;
  const hw = leafHalfWidth(0.5, lf.width);
  const k = 2.1 / (hw * 2);
  const c: Vec = [-1.05, 0.3];
  const place = ([x, y]: Vec): Vec => [c[0] + x * k, c[1] + y * k];
  const outline = denseOutline(hw, T, channel).map(place);
  const rind = a.chlorenchyma / 10;
  const inner = innerOutline(hw, T, channel, rind).map(place);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const green = tonesOf(RIND);
  els.push(filled(outline, RIND, { key: "chlorenchyma" }));
  els.push(
    group({ key: "hydrenchyma" }, [
      path(lined(inner, true), PAGE),
      filled(inner, GEL, { opacity: GEL_TINT }),
    ]),
  );
  // Its skin, a thin pale line round it.
  els.push(
    path(lined(outline, true), {
      fill: null,
      stroke: mix(lf.color, "#f4f2e0", 0.5),
      width: 0.012,
    }),
  );
  // One ring of bundles at the rind's inner edge, `veinSpacing` apart.
  const spacing = (a.veinSpacing ?? 600) / 10000;
  const ring = along(inner, spacing * k);
  const bundles: Vec[][] = [];
  const caps: Vec[][] = [];
  const r = Math.max(spacing * k * 0.32, 0.006);
  for (const { at, out } of ring) {
    const ang = libm.atan2(out[1], out[0]);
    bundles.push(
      oval(
        [at[0] - out[0] * r * 0.2, at[1] - out[1] * r * 0.2],
        r,
        r * 0.8,
        8,
        ang,
      ),
    );
    if (a.latex !== undefined) {
      caps.push(
        oval(
          [at[0] + out[0] * r * 0.8, at[1] + out[1] * r * 0.8],
          r * 0.7,
          r * 0.45,
          6,
          ang + Math.PI / 2,
        ),
      );
    }
  }
  els.push(many(bundles, toned(PHLOEM, -0.25), "bundles"));
  if (caps.length > 0) {
    els.push(many(caps, a.latex!));
  }
  const pick = ring[Math.floor(ring.length * 0.18)];
  if (pick !== undefined) {
    anchors["bundles"] = pick.at;
  }
  // Stomata in both faces: a few marks for the many (about twenty a
  // square millimeter, too close to draw at this scale).
  const pores: Vec[][] = [];
  const marks = along(outline, (hw * 2 * k) / 9);
  for (const { at, out } of marks) {
    pores.push(
      oval(at, 0.012, 0.006, 6, libm.atan2(out[1], out[0]) + Math.PI / 2),
    );
  }
  els.push(many(pores, green.shade, "stomata"));
  anchors["stomata"] = marks[Math.floor(marks.length * 0.75)]?.at ?? c;
  // A tooth at each margin.
  const teeth: Vec[][] = [];
  const t = lf.tooth * k;
  for (const side of [-1, 1]) {
    const m = outline[side < 0 ? 0 : 40]!;
    const dir: Vec = [side, 0];
    const nrm: Vec = [-dir[1], dir[0]];
    teeth.push([
      [m[0] + nrm[0] * t * 0.4, m[1] + nrm[1] * t * 0.4],
      [m[0] + dir[0] * t, m[1] + dir[1] * t],
      [m[0] - nrm[0] * t * 0.4, m[1] - nrm[1] * t * 0.4],
    ]);
  }
  els.push(
    group({ key: "marginalTeeth" }, [
      many(teeth, lf.toothColor),
      walls(teeth, EDGE, 0.006),
    ]),
  );
  anchors["marginalTeeth"] = teeth[1]![1]!;
  anchors["chlorenchyma"] = [outline[50]![0], outline[50]![1] + rind * k * 0.5];
  anchors["hydrenchyma"] = [
    c[0] - hw * k * 0.1,
    c[1] - (channel * T + T / 2) * k,
  ];
  // The two frames: the upper skin to a stoma, and the rind's inner
  // edge to a bundle and the water store.
  const fx0 = 0.4;
  const fx1 = 2.15;
  const skin = skinFrame(b, open, acid, [fx0, 0.08, fx1, 1.28]);
  const fromSkin = place([hw * 0.35, -channel * T * (1 - 0.35 * 0.35)]);
  els.push(frameOf([fx0, 0.08, fx1, 1.28], skin.els, fromSkin, "skin"));
  Object.assign(anchors, skin.anchors);
  const deep = bundleFrame(b, acid ?? 0, [fx0, -1.28, fx1, -0.12]);
  // From the rind's inner edge under the upper face, right of the middle.
  const aim = place([hw * 0.5, -channel * T * 0.75 - rind]);
  const fromDeep = ring.reduce(
    (best, p) =>
      Math.hypot(p.at[0] - aim[0], p.at[1] - aim[1]) <
      Math.hypot(best[0] - aim[0], best[1] - aim[1])
        ? p.at
        : best,
    ring[0]?.at ?? aim,
  );
  els.push(frameOf([fx0, -1.28, fx1, -0.12], deep.els, fromDeep, "rindEdge"));
  Object.assign(anchors, deep.anchors);
  const pts: Vec[] = [
    [c[0] - hw * k - 0.15, -1.33],
    [fx1 + 0.05, 1.33],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/** A rind cell: its wall, its vacuole tinted by `acid`, its chloroplasts round its edge. */
function rindCells(
  x0: number,
  x1: number,
  yTop: number,
  yBottom: number,
  cw: number,
  ch: number,
  skip: (x: number, y: number) => boolean,
): { cells: Vec[][]; vacuoles: Vec[][]; dots: Vec[][] } {
  const cells: Vec[][] = [];
  const vacuoles: Vec[][] = [];
  const dots: Vec[][] = [];
  let row = 0;
  for (let y = yTop - ch; y > yBottom - ch; y -= ch) {
    const off = (row % 2) * cw * 0.5;
    for (let x = x0 - off; x < x1; x += cw) {
      if (skip(x + cw / 2, y + ch / 2)) {
        continue;
      }
      cells.push(
        cell(x + cw * 0.04, y + ch * 0.03, cw * 0.92, ch * 0.94, cw * 0.3),
      );
      vacuoles.push(oval([x + cw / 2, y + ch / 2], cw * 0.3, ch * 0.38, 10));
      for (let j = 0; j < 6; j++) {
        const th = (j / 6) * TAU + row;
        dots.push(
          oval(
            [
              x + cw / 2 + libm.cos(th) * cw * 0.37,
              y + ch / 2 + libm.sin(th) * ch * 0.43,
            ],
            cw * 0.07,
            ch * 0.05,
            6,
          ),
        );
      }
    }
    row++;
  }
  return { cells, vacuoles, dots };
}

/** The vacuoles' fill: pale, tinted toward the acid's color as they fill with it. */
const vacuoleTone = (acid: number): string =>
  mix("#eef3df", ACID, 0.75 * clamp(acid));

/**
 * The upper skin magnified: the cuticle, the epidermis's cells with
 * thick outer walls, a stoma barely sunk among them, its guard cells
 * either side of its pore, open by `open`, the substomatal chamber under
 * it, and the rind's first cells, their vacuoles holding `acid`.
 */
function skinFrame(
  b: PlantBuild,
  open: number,
  acid: number | undefined,
  box: readonly [number, number, number, number],
): { els: Element[]; anchors: Record<string, Vec> } {
  const a = b.leaf.anatomy!;
  const [x0, y0, x1, y1] = box;
  // The depth shown: the skin and the rind's first cells under it, the air above.
  const cutU = a.cuticle!;
  const epU = a.epidermis!;
  const cellL = a.rindCell!;
  const cellW = a.rindCellWidth!;
  const depthU = 20 + cutU + epU + cellL * 1.35;
  const m = (y1 - y0) / depthU;
  const surf = y1 - 20 * m;
  const cut = cutU * m;
  const ep = epU * m;
  const yEp = surf - cut;
  const yRind = yEp - ep;
  const mid = (x0 + x1) / 2;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The guard cells about 55 µm across, the pore 4 to 6 µm wide when
  // open (measured); the stoma sits barely below the surface (judged).
  const guard = 55 * m;
  const pore = 5 * m * open;
  const sunk = ep * 0.25;
  const chamberW = guard * 1.6;
  const chamberH = cellL * 0.55 * m;
  // The rind's cells, under the chamber left clear.
  const rc = rindCells(
    x0,
    x1,
    yRind,
    y0,
    cellW * m,
    cellL * m,
    (x, y) => Math.abs(x - mid) < chamberW * 0.6 && y > yRind - chamberH * 1.1,
  );
  els.push(
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, yRind],
        [x0, yRind],
      ],
      toned(RIND, 0.25),
    ),
  );
  els.push(
    group({ key: "rindCells" }, [
      many(rc.cells, mix(RIND, "#d8e8b8", 0.55)),
      walls(rc.cells, toned(RIND, -0.1), 0.006),
    ]),
  );
  // Its vacuoles, named for the acid they store only in a CAM leaf.
  els.push(
    many(
      rc.vacuoles,
      vacuoleTone(acid ?? 0),
      acid === undefined ? undefined : "vacuoles",
    ),
  );
  els.push(many(rc.dots, CHLOROPLAST, "chloroplasts"));
  const v = rc.vacuoles[Math.floor(rc.vacuoles.length * 0.3)];
  if (v !== undefined && acid !== undefined) {
    anchors["vacuoles"] = v[0]!;
  }
  const d = rc.dots[Math.floor(rc.dots.length * 0.75)];
  if (d !== undefined) {
    anchors["chloroplasts"] = d[0]!;
  }
  // The substomatal chamber: air under the pore.
  const chamber = oval(
    [mid, yRind - chamberH * 0.35],
    chamberW * 0.5,
    chamberH * 0.6,
    16,
  );
  els.push(path(lined(chamber, true), { ...PAGE, key: "substomatal" }));
  anchors["substomatal"] = [mid + chamberW * 0.25, yRind - chamberH * 0.4];
  // The epidermis's cells, but where the stoma is.
  const epCells: Vec[][] = [];
  const ew = ep * 1.4;
  for (let x = x0; x < x1; x += ew) {
    if (Math.abs(x + ew / 2 - mid) < guard * 1.15) {
      continue;
    }
    epCells.push(
      cell(x + ew * 0.03, yRind + ep * 0.04, ew * 0.94, ep * 0.92, ep * 0.25),
    );
  }
  els.push(
    group({ key: "epidermis" }, [
      many(epCells, WALL),
      walls(epCells, toned(b.leaf.color, -0.15), 0.006),
    ]),
  );
  anchors["epidermis"] = [x0 + ew * 2.5, yRind + ep * 0.5];
  // The cuticle over it, dipping a little to the stoma.
  const cuticle: Vec[] = [
    [x0, surf],
    [mid - guard * 1.2, surf],
    [mid - guard * 0.6, surf - sunk],
    [mid - pore / 2 - guard * 0.05, surf - sunk],
    [mid - pore / 2 - guard * 0.05, surf - sunk - cut],
    [mid - guard * 0.6, surf - sunk - cut],
    [mid - guard * 1.2, yEp],
    [x0, yEp],
  ];
  const mirror = cuticle.map(([x, y]): Vec => [2 * mid - x, y]).reverse();
  els.push(
    group({ key: "cuticle" }, [
      filled(cuticle, "#e9d98a"),
      filled(mirror, "#e9d98a"),
    ]),
  );
  anchors["cuticle"] = [x0 + (mid - guard * 1.2 - x0) * 0.4, surf - cut * 0.5];
  // The guard cells, either side of the pore.
  const gy = surf - sunk - cut - ep * 0.45;
  const gr = guard * 0.28;
  // Turgid and bowed apart when open, slack when shut.
  const swell = lerp(0.85, 1.1, open);
  const guards = [-1, 1].map((s) =>
    oval(
      [mid + s * (pore / 2 + gr * swell), gy],
      gr * swell,
      ep * 0.5 * lerp(0.8, 1, open),
      14,
    ),
  );
  els.push(
    group({ key: "guardCells" }, [
      many(guards, mix(RIND, "#d8e8b8", 0.35)),
      walls(guards, toned(RIND, -0.15), 0.008),
    ]),
  );
  anchors["guardCells"] = [mid + pore / 2 + gr * 1.6, gy];
  // The pore, open or shut, through to the chamber.
  if (pore > 1e-4) {
    els.push(
      filled(
        [
          [mid - pore / 2, surf - sunk],
          [mid + pore / 2, surf - sunk],
          [mid + pore / 2, yRind],
          [mid - pore / 2, yRind],
        ],
        "background",
        { key: "pore", trueColor: false },
      ),
    );
  } else {
    els.push(
      stroked(
        [
          [mid, surf - sunk - cut],
          [mid, yRind],
        ],
        toned(RIND, -0.2),
        0.006,
        { key: "pore" },
      ),
    );
  }
  anchors["pore"] = [mid, surf - sunk - cut * 0.5];
  return { els, anchors };
}

/**
 * The rind's inner edge magnified: its last rows of cells, a vascular
 * bundle at the edge, its cap of pericyclic cells holding the latex
 * toward the rind, its phloem, its xylem toward the gel, and the large
 * thin-walled cells of the water store under it.
 */
function bundleFrame(
  b: PlantBuild,
  acid: number,
  box: readonly [number, number, number, number],
): { els: Element[]; anchors: Record<string, Vec> } {
  const a = b.leaf.anatomy!;
  const [x0, y0, x1, y1] = box;
  const cellL = a.rindCell!;
  const cellW = a.rindCellWidth!;
  const store = a.storageCell!;
  const bundleW = cellW * BUNDLE_CELLS;
  // The depth shown: two rows of rind, the bundle, the store's cells.
  const depthU = cellL * 2 + bundleW * 0.5 + store * 1.4;
  const m = (y1 - y0) / depthU;
  const edge = y1 - cellL * 2 * m;
  const mid = (x0 + x1) / 2;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The water store: large cells, thin-walled, clear.
  els.push(
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, edge],
        [x0, edge],
      ],
      GEL,
      { opacity: GEL_TINT },
    ),
  );
  const big: Vec[][] = [];
  const S = store * m;
  let row = 0;
  for (let y = edge - S; y > y0 - S; y -= S * 0.9) {
    for (let x = x0 - (row % 2) * S * 0.5; x < x1; x += S) {
      big.push(
        oval(
          [x + S / 2, y + S / 2],
          S * (0.47 + 0.03 * hashed(row * 31 + Math.round(x * 10), 3)),
          S * 0.45,
          14,
        ),
      );
    }
    row++;
  }
  els.push(
    group({ key: "storageCells" }, [
      group({ opacity: GEL_TINT }, [many(big, mix(GEL, "#ffffff", 0.3))]),
      walls(big, "#9fae92", 0.008),
    ]),
  );
  anchors["storageCells"] = [x0 + S * 0.8, y0 + S * 0.6];
  // The rind's last rows.
  const B = bundleW * m;
  const bundleAt: Vec = [mid, edge];
  const rc = rindCells(
    x0,
    x1,
    y1,
    edge,
    cellW * m,
    cellL * m,
    (x, y) =>
      Math.hypot((x - bundleAt[0]) / B, (y - bundleAt[1]) / (B * 0.9)) < 0.62,
  );
  els.push(
    group({}, [
      many(rc.cells, mix(RIND, "#d8e8b8", 0.55)),
      walls(rc.cells, toned(RIND, -0.1), 0.005),
      many(rc.vacuoles, vacuoleTone(acid)),
      many(rc.dots, CHLOROPLAST),
    ]),
  );
  // The bundle: the pericyclic cap toward the rind, phloem, xylem toward the gel.
  const cap: Vec[][] = [];
  const phloem: Vec[][] = [];
  const xylem: Vec[][] = [];
  const cc = B * 0.16;
  for (let i = -2; i <= 2; i++) {
    cap.push(
      oval(
        [
          bundleAt[0] + i * cc * 1.05,
          bundleAt[1] + B * 0.32 - Math.abs(i) * cc * 0.25,
        ],
        cc * 0.55,
        cc * 0.6,
        10,
      ),
    );
  }
  for (let i = -2; i <= 2; i++) {
    for (const dy of [0.1, -0.02]) {
      phloem.push(
        oval(
          [bundleAt[0] + i * cc * 0.8 + dy * cc, bundleAt[1] + B * dy],
          cc * 0.34,
          cc * 0.3,
          8,
        ),
      );
    }
  }
  for (let i = -1; i <= 1; i++) {
    xylem.push(
      oval(
        [
          bundleAt[0] + i * cc * 1.1,
          bundleAt[1] - B * 0.2 - Math.abs(i) * cc * 0.2,
        ],
        cc * 0.45,
        cc * 0.45,
        12,
      ),
    );
  }
  const sheath = oval(
    [bundleAt[0], bundleAt[1] + B * 0.04],
    B * 0.56,
    B * 0.5,
    24,
  );
  els.push(filled(sheath, mix(WALL, GEL, 0.5)));
  els.push(
    group({ key: "phloem" }, [
      many(phloem, PHLOEM),
      walls(phloem, toned(PHLOEM, -0.3), 0.005),
    ]),
  );
  els.push(
    group({ key: "xylem" }, [
      many(xylem, "#f4ece8"),
      walls(xylem, XYLEM, 0.012),
    ]),
  );
  if (a.latex !== undefined) {
    els.push(
      group({ key: "pericyclic" }, [
        many(cap, a.latex),
        walls(cap, toned(a.latex, -0.25), 0.006),
      ]),
    );
    anchors["pericyclic"] = [bundleAt[0] + cc * 2.1, bundleAt[1] + B * 0.3];
  }
  anchors["phloem"] = [bundleAt[0] - cc * 2, bundleAt[1] + B * 0.04];
  anchors["xylem"] = [bundleAt[0] + cc * 1.1, bundleAt[1] - B * 0.2];
  return { els, anchors };
}
