/**
 * An epiphyte's organs up close and cut (plant-epiphyte.ts draws it
 * whole). The flower face on, its parts each keyed, its pedicel and
 * ovary twisted half a turn behind it so its lip hangs lowest, and a
 * frame magnifying its column from the side: the anther cap at its
 * tip, the pollinarium under it (two cleft pollinia on a stipe to a
 * sticky viscidium on the rostellum), the stigma's cavity behind. Its
 * capsule, green and ribbed with the withered flower at its tip, and a
 * ripe one split along its sides, its dust seed drifting out. A dust
 * seed: a spindle of testa, mostly air, round a small embryo with no
 * endosperm. In the lens, the seed germinating on bark with a fungus:
 * its embryo swelling into a protocorm, fed through the coils of
 * fungal hyphae in its cells, rhizoids under it, then its first leaf
 * and root. A leaf laid flat, and an aerial root cut across: the
 * velamen of dead cells round the exodermis and its passage cells,
 * the green cortex, the endodermis and pericycle round a vascular
 * cylinder of xylem arches and phloem strands about a pith.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { hashed, lined, oval, TAU, through } from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { CHLOROPLAST, PHLOEM, XYLEM, many, walls } from "./plant-sections.ts";
import {
  BARK,
  faceColors,
  faceElements,
  leafHalf,
  orchidFace,
} from "./plant-epiphyte.ts";
import type { Organ, PlantBuild, PlantState } from "./plant-types.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** The organ's largest measure in the drawing, in units. */
const SIZE = 4;

/** A frame's rim and the lines joining it to where it looks: a mid gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** A magnifying frame: its sky the page's, what it shows clipped to it, its rim, and a line to `from`. */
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

/** A curved body along `line`, `widths` across it at each point. */
function bodyAlong(line: readonly Vec[], widths: readonly number[]): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = line.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const h = widths[i]! / 2;
    left.push([line[i]![0] + nx * h, line[i]![1] + ny * h]);
    right.push([line[i]![0] - nx * h, line[i]![1] - ny * h]);
  }
  return [...left, ...right.reverse()];
}

// ----- The flower ----------------------------------------------------------------------------

/**
 * The flower face on, `open` from bud to open, its pedicel and ovary
 * behind it twisted half a turn (resupinate), and a frame on its
 * column from the side.
 */
function drawFlowerClose(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const span = Math.max(fl.length * 2.2, fl.sepal + fl.lip + fl.cirri);
  const k = SIZE / (span * 1.05);
  const c: Vec = [-1.1, 0];
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const col = faceColors(b);
  // The pedicel and ovary, from behind the flower up to the spike, a
  // twist down it marking its half turn.
  const stalk = through(
    [
      [c[0] - 0.1 * k, c[1] + 0.3 * k],
      [c[0] - 0.6 * k, c[1] + fl.pedicel * 0.55 * k],
      [c[0] - 1.3 * k, c[1] + (fl.pedicel + 0.4) * k],
    ],
    8,
  );
  const stalkW = 0.32 * k;
  const stalkBody = bodyAlong(
    stalk,
    stalk.map((_, i) => stalkW * lerp(1.15, 0.8, i / (stalk.length - 1))),
  );
  const twist: Vec[] = stalk.map((p, i) => {
    const t = i / (stalk.length - 1);
    return [p[0] + libm.sin(Math.PI * t * 2) * stalkW * 0.35, p[1]];
  });
  els.push(
    group({ key: "pedicelOvary" }, [
      filled(stalkBody, fl.pistilColor),
      stroked(twist, toned(fl.pistilColor, -0.15), 0.012),
      stroked([...stalkBody, stalkBody[0]!], col.edge!, 0.008),
    ]),
  );
  anchors["pedicelOvary"] = stalk[Math.round(stalk.length * 0.75)]!;
  pts.push(...stalkBody);
  if (open < 0.35) {
    const r =
      Math.max(fl.sepal, fl.length) * 0.42 * lerp(0.5, 1, open / 0.35) * k;
    const bud = oval(c, r * 0.85, r, 20);
    els.push(
      group({ key: "bud" }, [
        filled(bud, col.bud!),
        stroked([...bud, bud[0]!], col.edge!, 0.01),
      ]),
    );
    anchors["bud"] = c;
    anchors["flower"] = c;
    pts.push(...bud);
    return { els, pts, anchors };
  }
  const f = orchidFace(fl, c, k, 0, open);
  els.push(group({ key: "flower" }, faceElements(b, f, 0.008, true)));
  pts.push(...f.pts);
  Object.assign(anchors, f.at);
  anchors["flower"] = c;
  // The column from its side, magnified: its anther cap, the
  // pollinarium under it, the rostellum and the stigma's cavity.
  if (open >= 0.8) {
    const box: [number, number, number, number] = [1.35, -1.75, 3.95, 1.1];
    const kc = 1.9 / fl.column;
    const o: Vec = [1.65, 0.05];
    const at = (x: number, y: number): Vec => [o[0] + x * kc, o[1] + y * kc];
    const L = fl.column;
    const axis = through(
      [at(0, 0.02 * L), at(L * 0.5, 0.06 * L), at(L, -0.05 * L)],
      8,
    );
    const body = bodyAlong(
      axis,
      axis.map((_, i) => lerp(0.34, 0.5, i / (axis.length - 1)) * L * kc),
    );
    const foot = bodyAlong(
      through(
        [
          at(-0.05 * L, -0.15 * L),
          at(0.05 * L, -0.4 * L),
          at(0.2 * L, -0.55 * L),
        ],
        6,
      ),
      [
        0.22, 0.2, 0.18, 0.16, 0.14, 0.12, 0.1, 0.09, 0.08, 0.08, 0.08, 0.08,
        0.08,
      ].map((v) => v * L * kc),
    );
    const cap = oval(
      at(L * 0.86, L * 0.17),
      L * 0.2 * kc,
      L * 0.13 * kc,
      16,
      -0.35,
    );
    const pr = fl.pollinium / 2;
    const pollinia: Vec[][] = [];
    const clefts: Vec[][] = [];
    for (let i = 0; i < fl.pollinia; i++) {
      const p = at(L * 0.8 + i * pr * 1.3, L * 0.1 - i * pr * 0.2);
      pollinia.push(oval(p, pr * kc, pr * 1.1 * kc, 12));
      // Each cleft, unequally, so two can look like four halves.
      clefts.push([
        [p[0] - pr * kc * 0.15, p[1] + pr * kc * 0.9],
        [p[0] + pr * kc * 0.1, p[1] - pr * kc * 0.2],
      ]);
    }
    const stipeTop = at(L * 0.86, L * 0.03);
    const visc = at(L * 1.05, -L * 0.24);
    const stipe = bodyAlong(
      through([stipeTop, at(L * 0.97, -L * 0.1), visc], 4),
      [0.06, 0.055, 0.045, 0.035, 0.03, 0.025, 0.022, 0.02, 0.02].map(
        (v) => v * L * kc,
      ),
    );
    const viscidium = oval(visc, L * 0.07 * kc, L * 0.035 * kc, 10, 0.6);
    const rostellum: Vec[] = [
      at(L * 0.78, -L * 0.12),
      at(L * 1.0, -L * 0.18),
      at(L * 1.08, -L * 0.3),
      at(L * 0.98, -L * 0.24),
      at(L * 1.0, -L * 0.33),
      at(L * 0.82, -L * 0.24),
    ];
    const stigma = oval(
      at(L * 0.55, -L * 0.2),
      L * 0.16 * kc,
      L * 0.06 * kc,
      14,
      0.1,
    );
    const inner: Element[] = [
      group({ key: "column" }, [
        filled(foot, fl.columnColor),
        filled(body, fl.columnColor),
        stroked([...body, body[0]!], col.edge!, 0.01),
        stroked([...foot, foot[0]!], col.edge!, 0.01),
      ]),
      filled(stigma, mix(fl.columnColor, "#b9a985", 0.55), { key: "stigma" }),
      group({ key: "rostellum" }, [
        filled(rostellum, mix(fl.columnColor, "#e7dcc0", 0.6)),
        stroked([...rostellum, rostellum[0]!], col.edge!, 0.008),
      ]),
      filled(stipe, mix(fl.pollenColor, "#f3ead0", 0.65), {
        key: "pollinariumStipe",
      }),
      filled(viscidium, mix(fl.pollenColor, "#7a6446", 0.55), {
        key: "viscidium",
      }),
      group({ key: "pollinia" }, [
        many(pollinia, fl.pollenColor),
        ...clefts.map((x) => stroked(x, toned(fl.pollenColor, -0.25), 0.012)),
      ]),
      group({ key: "antherCap" }, [
        filled(cap, fl.antherColor, { opacity: 0.55 }),
        stroked([...cap, cap[0]!], toned(fl.antherColor, -0.3), 0.012),
      ]),
    ];
    els.push(frameOf(box, inner, f.at["column"]!, "columnFrame"));
    pts.push([box[0], box[1]], [box[2], box[3]]);
    anchors["pollinia"] = pollinia[0]![3]!;
    anchors["pollinariumStipe"] = at(L * 0.95, -L * 0.08);
    anchors["viscidium"] = visc;
    anchors["rostellum"] = at(L * 0.98, -L * 0.3);
    anchors["stigma"] = at(L * 0.5, -L * 0.22);
    anchors["antherCap"] = at(L * 0.9, L * 0.28);
  }
  return { els, pts, anchors };
}

// ----- The capsule -----------------------------------------------------------------------------

/** A capsule's outline at `c`, its length `L` along `ang` (from up), its width `W`: an elongate spindle. */
function capsuleOutline(c: Vec, L: number, W: number, ang: number): Vec[] {
  const out: Vec[] = [];
  const n = 18;
  const dx = libm.sin(ang);
  const dy = libm.cos(ang);
  const side = (sg: number): Vec[] => {
    const q: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const h =
        (W / 2) *
        libm.pow(libm.sin(Math.PI * t), 0.6) *
        lerp(0.6, 1, smoothstep(t / 0.3));
      const a = (t - 0.5) * L;
      q.push([c[0] + dx * a + dy * h * sg, c[1] + dy * a - dx * h * sg]);
    }
    return q;
  };
  out.push(...side(1), ...side(-1).reverse());
  return out;
}

/**
 * Its fruit: a green capsule on its pedicel, ribbed, the withered
 * flower at its tip; beside it a ripe one split along its sides
 * between its ribs, its valves parted, its dust seed drifting out.
 */
function drawCapsuleClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / (fr.length * 1.25);
  const L = fr.length * k;
  const W = fr.width * k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const ang = 0.35;
  const dx = libm.sin(ang);
  const dy = libm.cos(ang);
  const ribs = (c: Vec, tone: string): Element[] =>
    [-0.55, -0.15, 0.3].map((v) => {
      const q: Vec[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const h = (W / 2) * v * libm.pow(libm.sin(Math.PI * t), 0.6);
        const a = (t - 0.5) * L * 0.92;
        q.push([c[0] + dx * a + dy * h, c[1] + dy * a - dx * h]);
      }
      return stroked(q, toned(tone, -0.14), 0.014);
    });
  // The green one, its pedicel below and its withered flower above.
  const c1: Vec = [-1.1, 0];
  const green = capsuleOutline(c1, L, W, ang);
  const foot: Vec = [c1[0] - dx * L * 0.5, c1[1] - dy * L * 0.5];
  const stalk: Vec[] = [foot, [foot[0] - dx * 0.5, foot[1] - dy * 0.6]];
  const tip: Vec = [c1[0] + dx * L * 0.5, c1[1] + dy * L * 0.5];
  const relic = through(
    [
      [tip[0] - W * 0.25, tip[1]],
      [tip[0] - W * 0.35, tip[1] + W * 0.3],
      [tip[0] + W * 0.05, tip[1] + W * 0.55],
      [tip[0] + W * 0.35, tip[1] + W * 0.25],
      [tip[0] + W * 0.2, tip[1]],
    ],
    4,
    true,
  );
  els.push(
    stroked(stalk, mix(b.flower.pistilColor, fr.unripe, 0.55), W * 0.22, {
      key: "pedicel",
    }),
  );
  els.push(
    group({ key: "capsule" }, [
      filled(green, fr.unripe),
      ...ribs(c1, fr.unripe),
    ]),
  );
  els.push(filled(relic, "#9c835a", { key: "floralRelic" }));
  anchors["capsule"] = [c1[0] + dy * W * 0.2, c1[1]];
  anchors["floralRelic"] = [tip[0], tip[1] + W * 0.35];
  pts.push(...green, ...stalk, ...relic);
  // The ripe one, split: its valves apart along its middle, seed out.
  const c2: Vec = [1.0, -0.2];
  const ripe = fr.color;
  const valves: Vec[][] = [];
  const gap = W * 0.18;
  for (const sg of [-1, 1]) {
    const q: Vec[] = [];
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const h =
        (W / 2) *
        libm.pow(libm.sin(Math.PI * t), 0.6) *
        lerp(0.6, 1, smoothstep(t / 0.3));
      const a = (t - 0.5) * L;
      const open = gap * libm.pow(libm.sin(Math.PI * t), 1.5);
      q.push([
        c2[0] + dx * a + dy * (h + open) * sg,
        c2[1] + dy * a - dx * (h + open) * sg,
      ]);
    }
    for (let i = n; i >= 0; i--) {
      const t = i / n;
      const a = (t - 0.5) * L;
      const open = gap * libm.pow(libm.sin(Math.PI * t), 1.5);
      q.push([
        c2[0] + dx * a + dy * open * sg * 0.6,
        c2[1] + dy * a - dx * open * sg * 0.6,
      ]);
    }
    valves.push(q);
  }
  els.push(
    group({ key: "valves" }, [
      many(valves, ripe),
      ...valves.map((v) => stroked([...v, v[0]!], toned(ripe, -0.2), 0.012)),
    ]),
  );
  anchors["valves"] = [c2[0] + dy * W * 0.6, c2[1] - dx * W * 0.6];
  pts.push(...valves.flat());
  // The dust seed: specks drifting out of the slit and away.
  const seeds: Vec[][] = [];
  for (let i = 0; i < 90; i++) {
    const t = hashed(i, 51);
    const a = (t - 0.5) * L * 0.8;
    const drift = libm.pow(hashed(i, 52), 1.5);
    const p: Vec = [
      c2[0] + dx * a + drift * 1.4 + (hashed(i, 53) - 0.5) * 0.3,
      c2[1] + dy * a + drift * 0.5 + (hashed(i, 54) - 0.5) * 0.6,
    ];
    seeds.push(oval(p, 0.018, 0.006, 6, hashed(i, 55) * 3));
  }
  els.push(many(seeds, toned(b.seed.color, -0.15), "dustSeeds"));
  anchors["dustSeeds"] = [c2[0] + 0.9, c2[1] + 0.3];
  pts.push(...seeds.flat());
  return { els, pts, anchors };
}

// ----- The seed ---------------------------------------------------------------------------------

/** A dust seed's outline: a spindle, pointed at both ends. */
function spindle(c: Vec, L: number, W: number, turn: number): Vec[] {
  const out: Vec[] = [];
  const n = 14;
  const cs = libm.cos(turn);
  const sn = libm.sin(turn);
  for (const sg of [1, -1]) {
    for (let i = 0; i <= n; i++) {
      const t = sg > 0 ? i / n : 1 - i / n;
      const x = (t - 0.5) * L;
      const y = sg * (W / 2) * libm.pow(libm.sin(Math.PI * t), 0.9);
      out.push([c[0] + x * cs - y * sn, c[1] + x * sn + y * cs]);
    }
  }
  return out;
}

/** The dust seed: a testa of one layer of long cells, mostly air, round a small embryo with no endosperm. */
function drawSeedClose(b: PlantBuild): Whole {
  const sd = b.seed;
  const k = SIZE / (sd.length * 1.1);
  const L = sd.length * k;
  const W = Math.max(sd.width * k, L * 0.17);
  const testa = spindle([0, 0], L, W, 0);
  const eL = sd.embryo * L;
  const eW = Math.min(W * 0.9, eL * 0.45);
  const embryo = oval([L * 0.02, 0], eL / 2, eW / 2, 18);
  // The testa's cells: long, their walls a net along the seed.
  const net: Vec[][] = [];
  for (let r = -2; r <= 2; r++) {
    const q: Vec[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      q.push([
        (t - 0.5) * L * 0.96,
        (r / 2.6) * (W / 2) * libm.pow(libm.sin(Math.PI * t), 0.9),
      ]);
    }
    net.push(q);
  }
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const h = (W / 2) * libm.pow(libm.sin(Math.PI * t), 0.9);
    const x = (t - 0.5) * L + (hashed(i, 61) - 0.5) * L * 0.03;
    net.push([
      [x, h * 0.95],
      [x, -h * 0.95],
    ]);
  }
  return {
    els: [
      group({ key: "seed" }, [
        filled(testa, mix(sd.color, "#f1e6d2", 0.55), { key: "airSpace" }),
        group({ key: "seedCoat" }, [
          ...net.map((q) => stroked(q, toned(sd.color, -0.05), 0.01)),
          stroked([...testa, testa[0]!], toned(sd.color, -0.15), 0.02),
        ]),
        filled(embryo, mix(sd.color, "#d8b46a", 0.5), { key: "embryo" }),
      ]),
    ],
    pts: testa,
    anchors: {
      seed: [L * 0.3, W * 0.3],
      seedCoat: [-L * 0.38, W * 0.1],
      airSpace: [L * 0.32, 0],
      embryo: [L * 0.02, eW * 0.2],
    },
  };
}

/** A fungal hypha's color, a pale gray-white (judged), and its coils' in the cells, darker. */
const HYPHA = "#cfc6b0";
const PELOTON = "#8a6a45";

/**
 * The seed germinating on bark, `g` from 0 to 3: a fungus's hyphae
 * reach it and enter; its embryo swells, splits its testa and grows
 * into a protocorm, the hyphae coiling (pelotons) in its lower cells,
 * where they are digested and feed it; rhizoids grow from its foot and
 * its top greens; then its first leaf from its top and its first root
 * from its side, along the bark (judged sizes, from the general scheme
 * of orchid germination; none are measured for this species).
 */
function drawEarly(b: PlantBuild, g: number): Whole {
  const sd = b.seed;
  // The frame spans a seedling's first half centimeter.
  const k = SIZE / 0.65;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const w = SIZE * 0.5;
  const depth = 0.35;
  const bark: Vec[] = [
    [-w, 0],
    [w, 0],
    [w, -depth],
    [-w, -depth],
  ];
  els.push(filled(bark, BARK, { key: "bark" }));
  const L = sd.length * k;
  const W = Math.max(sd.width * k, L * 0.17);
  const swell = smoothstep(clamp(g - 0.4));
  const proto = smoothstep(clamp((g - 1) / 1.2));
  // The protocorm's size: the embryo's at first, a millimeter and a
  // half by 2, two by 3 (judged).
  const pw =
    lerp(sd.embryo * L * 0.5, 0.17 * k, proto) *
    lerp(1, 1.2, smoothstep(clamp(g - 2)));
  const ph = pw * lerp(0.6, 0.95, proto);
  const pc: Vec = [0, ph * 0.95];
  // The hyphae, along the bark and into it.
  const reach = smoothstep(clamp(g / 0.8));
  if (reach > 0) {
    const lines: Vec[][] = [];
    for (let i = 0; i < 4; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      // From a little way off along the bark, as far again as the seed or protocorm is wide.
      const span =
        Math.max(L, pw) * (1.6 + i * 0.4) +
        0.08 * k * smoothstep(clamp(g - 1.5));
      const from: Vec = [s * span, 0.004 + i * 0.006];
      const to: Vec = [s * pw * 0.4, pc[1] - ph * 0.5];
      const q: Vec[] = [];
      for (let j = 0; j <= 16; j++) {
        const t = (j / 16) * reach;
        q.push([
          lerp(from[0], to[0], t),
          lerp(from[1], to[1], t) +
            Math.min(0.012, pw * 0.1) * libm.sin(14 * t + i),
        ]);
      }
      lines.push(q);
    }
    els.push(
      group(
        { key: "hyphae" },
        lines.map((q) =>
          stroked(q, HYPHA, Math.max(0.004, Math.min(0.012, pw * 0.08))),
        ),
      ),
    );
    anchors["hyphae"] = lines[0]![5]!;
    pts.push(...lines.flat());
  }
  if (g < 1.2) {
    // The seed, its embryo swelling as it takes up water.
    const testa = spindle([0, W * 0.55], L, W, 0.04);
    const eL = sd.embryo * L * lerp(1, 1.3, swell);
    const embryo = oval(
      [0, W * 0.55],
      eL / 2,
      Math.min(W * 0.48, eL * 0.25) * lerp(1, 1.4, swell),
      14,
    );
    els.push(
      group({ key: "seed" }, [
        filled(testa, mix(sd.color, "#f1e6d2", 0.55), {
          opacity: 1 - clamp((g - 1) / 0.2),
        }),
        stroked([...testa, testa[0]!], toned(sd.color, -0.15), 0.01),
        filled(embryo, mix(sd.color, "#d8b46a", 0.5)),
      ]),
    );
    anchors["seed"] = [L * 0.3, W * 0.6];
    pts.push(...testa);
  }
  if (g >= 1) {
    // The protocorm: an ovoid of cells, green at its top as it grows.
    const scaled = oval(pc, pw / 2, ph / 2, 24);
    const green = smoothstep(clamp((g - 1.6) / 0.6));
    const tone = mix("#efe3c2", "#7da24c", green * 0.85);
    const cells: Vec[][] = [];
    const cr = pw * 0.09;
    for (let i = 0; i < 26; i++) {
      const a = hashed(i, 71) * TAU;
      const r = libm.pow(hashed(i, 72), 0.6) * 0.42;
      cells.push(
        oval(
          [pc[0] + libm.cos(a) * pw * r, pc[1] + libm.sin(a) * ph * r],
          cr,
          cr * 0.85,
          8,
        ),
      );
    }
    const coils: Vec[][] = [];
    for (let i = 0; i < 7; i++) {
      const a = lerp(-2.6, -0.5, hashed(i, 73));
      const r = lerp(0.2, 0.38, hashed(i, 74));
      const c: Vec = [
        pc[0] + libm.cos(a) * pw * r,
        pc[1] + libm.sin(a) * ph * r,
      ];
      const q: Vec[] = [];
      for (let j = 0; j <= 18; j++) {
        const t = j / 18;
        q.push([
          c[0] + libm.cos(t * 4 * TAU) * cr * 0.45 * (1 - t * 0.4),
          c[1] + libm.sin(t * 4 * TAU) * cr * 0.35,
        ]);
      }
      coils.push(q);
    }
    els.push(
      group({ key: "protocorm" }, [
        filled(scaled, tone),
        walls(cells, toned(tone, -0.12), 0.008),
        stroked([...scaled, scaled[0]!], toned(tone, -0.25), 0.012),
      ]),
    );
    anchors["protocorm"] = [pc[0] + pw * 0.25, pc[1] + ph * 0.2];
    pts.push(...scaled);
    els.push(
      group(
        { key: "pelotons" },
        coils.map((q) => stroked(q, PELOTON, 0.01)),
      ),
    );
    anchors["pelotons"] = coils[0]![9]!;
    // Its split testa, cast aside.
    if (g < 2.2) {
      const shell = spindle([pw * 0.75, 0.03], L, W * 0.6, -0.15);
      els.push(
        stroked(shell, toned(sd.color, -0.1), 0.01, {
          opacity: 1 - clamp((g - 1.8) / 0.4),
          key: "seedCoat",
        }),
      );
      anchors["seedCoat"] = shell[4]!;
    }
    const hairs = smoothstep(clamp((g - 1.4) / 0.6));
    if (hairs > 0) {
      const rh: Vec[][] = [];
      for (let i = 0; i < 9; i++) {
        const x = lerp(-0.4, 0.4, i / 8) * pw;
        const foot: Vec = [
          x,
          pc[1] - ph * 0.45 * Math.sqrt(1 - libm.pow(x / (pw * 0.5), 2)),
        ];
        rh.push([
          foot,
          [
            foot[0] + (hashed(i, 75) - 0.5) * pw * 0.3,
            Math.max(0.004, foot[1] - ph * 0.5 * hairs),
          ],
        ]);
      }
      els.push(
        group(
          { key: "rhizoids" },
          rh.map((q) => stroked(q, "#e6dfcc", 0.008)),
        ),
      );
      anchors["rhizoids"] = rh[2]![1]!;
    }
  }
  const leaf = smoothstep(clamp((g - 2.2) / 0.8));
  if (leaf > 0) {
    const len = 0.35 * k * leaf;
    const foot: Vec = [pc[0], pc[1] + ph * 0.45];
    const q: Vec[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      q.push([foot[0] + len * 0.15 * t * t, foot[1] + len * t]);
    }
    const body = bodyAlong(
      q,
      q.map(
        (_, i) => 2 * lerp(0.05, 0.1, leaf) * k * leafHalf(i / 12, 1, 0.65),
      ),
    );
    els.push(
      group({ key: "firstLeaves" }, [
        filled(body, b.leaf.color),
        stroked([...body, body[0]!], toned(b.leaf.color, -0.2), 0.01),
      ]),
    );
    anchors["firstLeaves"] = q[8]!;
    pts.push(...body);
  }
  const root = smoothstep(clamp((g - 2.5) / 0.5));
  if (root > 0) {
    const len = 0.3 * k * root;
    const foot: Vec = [pc[0] + pw * 0.45, pc[1] - ph * 0.1];
    const q: Vec[] = through(
      [foot, [foot[0] + len * 0.5, 0.03], [foot[0] + len, 0.02]],
      5,
    );
    // A seedling's root a third of a millimeter across (judged).
    const rw = 0.035 * k;
    const tipLen = Math.max(1, Math.round(q.length * 0.3));
    els.push(
      group({ key: "root" }, [
        stroked(q, toned(b.root.color, -0.25), rw * 1.3),
        stroked(q, b.root.color, rw),
        stroked(q.slice(-tipLen - 1), b.root.tipColor, rw),
      ]),
    );
    anchors["root"] = q[Math.round(q.length * 0.5)]!;
    pts.push(...q);
  }
  els.push(
    filled(
      [
        [-w, 0],
        [w, 0],
        [w, -0.03],
        [-w, -0.03],
      ],
      toned(BARK, 0.1),
      { key: "barkSurface" },
    ),
  );
  const frame: Vec[] = [...bark, [-w, 0.5 * k], [w, 0.5 * k]];
  return {
    els: [group({ key: "seedling" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}

// ----- The leaf -----------------------------------------------------------------------------------

/** A leaf laid flat, its upper face up: its sheath round the stem at its foot, its keeled midrib. */
function drawLeafClose(b: PlantBuild): Whole {
  const lf = b.leaf;
  const k = SIZE / (lf.length * 1.12);
  const L = lf.length * k;
  const n = 30;
  const left: Vec[] = [];
  const right: Vec[] = [];
  const y0 = -L / 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const h = leafHalf(t, lf.width, lf.widest) * k;
    left.push([-h, y0 + L * t]);
    right.push([h, y0 + L * t]);
  }
  const blade = [...left, ...right.reverse()];
  const half = [...left, ...left.map((p): Vec => [0, p[1]]).reverse()];
  const sheathH = L * 0.09;
  const sw = leafHalf(0, lf.width, lf.widest) * k;
  const sheath: Vec[] = [
    [-sw * 1.05, y0 - sheathH],
    [sw * 1.05, y0 - sheathH],
    [sw, y0 + sheathH * 0.15],
    [-sw, y0 + sheathH * 0.15],
  ];
  const midrib: Vec[] = [
    [0, y0 - sheathH * 0.5],
    [0, y0 + L * 0.93],
  ];
  return {
    els: [
      group({ key: "blade" }, [
        filled(blade, lf.color),
        filled(half, toned(lf.color, 0.06), { opacity: 0.7 }),
        stroked([...blade, blade[0]!], toned(lf.color, -0.2), 0.012),
      ]),
      group({ key: "sheath" }, [
        filled(sheath, toned(lf.color, -0.08)),
        stroked([...sheath, sheath[0]!], toned(lf.color, -0.25), 0.01),
      ]),
      stroked(midrib, toned(lf.color, -0.16), 0.03, { key: "midrib" }),
    ],
    pts: [...blade, ...sheath],
    anchors: {
      blade: [-leafHalf(0.6, lf.width, lf.widest) * k * 0.55, y0 + L * 0.6],
      midrib: [0, y0 + L * 0.35],
      tip: [0, y0 + L],
      sheath: [sw * 0.6, y0 - sheathH * 0.5],
    },
  };
}

/** An epiphyte's organ up close. */
export function drawEpiphyteOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
  growing: boolean,
): Whole {
  switch (organ) {
    case "leaf":
      return drawLeafClose(b);
    case "flower":
      return drawFlowerClose(b, st.open);
    case "fruit":
      return drawCapsuleClose(b);
    case "seed":
      return growing ? drawEarly(b, clamp(st.grow, 0, 3)) : drawSeedClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

// ----- The aerial root cut across -----------------------------------------------------------------

/** The velamen's dead cells, white with air (judged, from its silvery look). */
const VELAMEN = "#f2f2ec";
/** The cortex's green at its outside, fading inward (judged). */
const CORTEX_OUT = "#5f8f3e";
const CORTEX_IN = "#a9c48a";

/**
 * An aerial root cut across, at its true proportions: the velamen of
 * `velamenLayers` dead cells `velamen` µm deep, the exodermis of one
 * layer of large cells with a thin-walled passage cell among them, the
 * cortex of `cortex` layers, green in its outer layers, the endodermis
 * and pericycle, and the vascular cylinder (`stele` of the radius) of
 * `arches` xylem arches with phloem strands between them, about a pith;
 * the root flattened by `flat`. A frame magnifies its outer tissues.
 */
export function aerialRootSection(b: PlantBuild): Whole {
  const a = b.root.anatomy ?? {};
  const D = (a.diameter ?? 4) * 1000;
  const R = D / 2;
  const flat = a.flat ?? 1;
  const k = 1.8 / R;
  const c: Vec = [-1.2, 0];
  const at = (x: number, y: number): Vec => [c[0] + x * k, c[1] + y * k * flat];
  const ring = (r: number, n = 64): Vec[] =>
    Array.from({ length: n }, (_, i) =>
      at(r * libm.cos((i / n) * TAU), r * libm.sin((i / n) * TAU)),
    );
  const vel = a.velamen ?? 100;
  const layers = a.velamenLayers ?? 3;
  const exo = a.exodermis ?? 50;
  const steleR = (a.stele ?? 0.38) * R;
  const arches = a.arches ?? 12;
  const cortexLayers = a.cortex ?? 12;
  const rExo = R - vel;
  const rCortex = rExo - exo;
  const endo = Math.max(20, steleR * 0.05);
  const rEndo = steleR + endo;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The velamen, its outer ring and the exodermis's.
  els.push(filled(ring(R), VELAMEN, { key: "velamen" }));
  const radial: Vec[][] = [];
  const nv = 120;
  for (let i = 0; i < nv; i++) {
    const t = (i / nv) * TAU;
    radial.push([
      at(rExo * libm.cos(t), rExo * libm.sin(t)),
      at(R * libm.cos(t), R * libm.sin(t)),
    ]);
  }
  els.push(
    path(
      radial.flatMap((l) => lined(l)),
      { fill: null, stroke: "#c9c9bd", width: 0.004 },
    ),
  );
  els.push(
    filled(ring(rExo), mix(CORTEX_OUT, "#d6dcc8", 0.55), { key: "exodermis" }),
  );
  // The cortex: rings of rounded cells, green outside, paler in.
  const cells: { pts: Vec[]; tone: number }[] = [];
  const depth = rCortex - rEndo;
  const step = depth / cortexLayers;
  for (let l = 0; l < cortexLayers; l++) {
    const r = rCortex - step * (l + 0.5);
    const n = Math.max(8, Math.floor((TAU * r) / (step * 1.05)));
    for (let i = 0; i < n; i++) {
      const t = ((i + (l % 2) * 0.5) / n) * TAU;
      const cx = r * libm.cos(t);
      const cy = r * libm.sin(t);
      cells.push({
        pts: oval(at(cx, cy), step * k * 0.46, step * k * flat * 0.46, 7, t),
        tone: l / Math.max(1, cortexLayers - 1),
      });
    }
  }
  els.push(
    filled(ring(rCortex), mix(CORTEX_IN, "#eef2e4", 0.4), { key: "cortex" }),
  );
  const bands = 4;
  for (let i = 0; i < bands; i++) {
    const these = cells
      .filter((x) => Math.min(bands - 1, Math.floor(x.tone * bands)) === i)
      .map((x) => x.pts);
    els.push(many(these, mix(CORTEX_OUT, CORTEX_IN, i / (bands - 1))));
  }
  els.push(
    walls(
      cells.map((x) => x.pts),
      toned(CORTEX_OUT, -0.15),
      0.004,
    ),
  );
  // Chloroplasts in the outer layers.
  const plastids: Vec[][] = [];
  for (let i = 0; i < 160; i++) {
    const t = hashed(i, 81) * TAU;
    const r = rCortex - step * lerp(0.3, 4.5, hashed(i, 82));
    plastids.push(
      oval(at(r * libm.cos(t), r * libm.sin(t)), 0.012, 0.008, 6, t),
    );
  }
  els.push(many(plastids, CHLOROPLAST, "chloroplasts"));
  // The endodermis and pericycle, the stele inside them.
  els.push(filled(ring(rEndo), "#e9e1b8", { key: "endodermis" }));
  els.push(stroked([...ring(rEndo), ring(rEndo)[0]!], "#a8923c", 0.014));
  els.push(filled(ring(steleR), "#f2edd6", { key: "pericycle" }));
  els.push(filled(ring(steleR * 0.94), "#f6f2e2", { key: "stele" }));
  // The xylem arches, each a wedge of vessels narrowing outward, the
  // phloem strands between them, the pith at the middle.
  const xylem: Vec[][] = [];
  const phloem: Vec[][] = [];
  const pith = steleR * 0.42;
  for (let i = 0; i < arches; i++) {
    const t = (i / arches) * TAU;
    for (let j = 0; j < 4; j++) {
      const r = lerp(steleR * 0.86, pith * 1.15, j / 3);
      const s = lerp(steleR * 0.045, steleR * 0.1, j / 3);
      xylem.push(
        oval(at(r * libm.cos(t), r * libm.sin(t)), s * k, s * k * flat, 10),
      );
    }
    const tp = ((i + 0.5) / arches) * TAU;
    const rp = steleR * 0.78;
    phloem.push(
      oval(
        at(rp * libm.cos(tp), rp * libm.sin(tp)),
        steleR * 0.1 * k,
        steleR * 0.07 * k * flat,
        10,
        tp,
      ),
    );
  }
  els.push(
    group({ key: "xylem" }, [
      many(xylem, XYLEM),
      walls(xylem, toned(XYLEM, -0.2), 0.005),
    ]),
  );
  els.push(many(phloem, PHLOEM, "phloem"));
  els.push(filled(ring(pith), "#fbf8ec", { key: "pith" }));
  const pcell: Vec[][] = [];
  for (let i = 0; i < 18; i++) {
    const t = hashed(i, 85) * TAU;
    const r = libm.pow(hashed(i, 86), 0.5) * pith * 0.8;
    pcell.push(
      oval(
        at(r * libm.cos(t), r * libm.sin(t)),
        pith * 0.16 * k,
        pith * 0.16 * k * flat,
        8,
      ),
    );
  }
  els.push(walls(pcell, "#d9d2b6", 0.005));
  els.push(stroked([...ring(R), ring(R)[0]!], "#8a8a80", 0.012));
  anchors["velamen"] = at(0, R - vel * 0.5);
  anchors["exodermis"] = at(rExo * 0.7071, -rExo * 0.7071);
  anchors["cortex"] = at(-(rCortex + rEndo) / 2, 0);
  anchors["chloroplasts"] = at(
    (rCortex - step) * 0.7071,
    (rCortex - step) * 0.7071,
  );
  anchors["endodermis"] = at(0, -rEndo);
  anchors["pericycle"] = at(steleR * 0.98, 0);
  anchors["stele"] = at(-steleR * 0.7, steleR * 0.3);
  anchors["xylem"] = at(
    steleR * 0.86 * libm.cos(TAU / arches),
    steleR * 0.86 * libm.sin(TAU / arches),
  );
  anchors["phloem"] = at(
    steleR * 0.78 * libm.cos((1.5 * TAU) / arches),
    steleR * 0.78 * libm.sin((1.5 * TAU) / arches),
  );
  anchors["pith"] = at(0, 0);
  // The frame: the outer tissues magnified at the root's top, its
  // velamen's layers of dead cells with banded walls, the exodermis's
  // large cells with a passage cell, the green cortex under them.
  const box: [number, number, number, number] = [1.0, -1.6, 3.9, 1.6];
  const kf = ((box[2] - box[0]) / (vel + exo + step * 2.6)) * 0.98;
  const top = box[3] - 0.08;
  const yv = (d: number): number => top - d * kf;
  const inner: Element[] = [];
  const vcells: Vec[][] = [];
  const bands2: Vec[][] = [];
  const lh = vel / layers;
  for (let l = 0; l < layers; l++) {
    let x = box[0] + (l % 2) * lh * kf * 0.4;
    while (x < box[2]) {
      const cw =
        lh * kf * lerp(0.75, 1.05, hashed(Math.round(x * 100) + l, 87));
      const y1 = yv(l * lh);
      const y0 = yv((l + 1) * lh);
      const q: Vec[] = [
        [x, y0],
        [x + cw, y0],
        [x + cw, y1],
        [x, y1],
      ];
      vcells.push(q);
      // Its banded wall thickenings, a few bars across each.
      for (let m = 1; m < 4; m++) {
        const yy = lerp(y0, y1, m / 4);
        bands2.push([
          [x + cw * 0.12, yy],
          [x + cw * 0.88, yy + (y1 - y0) * 0.08],
        ]);
      }
      x += cw;
    }
  }
  inner.push(
    group({ key: "velamenCells" }, [
      many(vcells, VELAMEN),
      walls(vcells, "#a5a596", 0.012),
      path(
        bands2.flatMap((l) => lined(l)),
        { fill: null, stroke: "#bdbdae", width: 0.008 },
      ),
    ]),
  );
  const ecells: Vec[][] = [];
  let passage: Vec[] | undefined;
  {
    let x = box[0];
    let i = 0;
    while (x < box[2]) {
      const cw = exo * kf * lerp(1.1, 1.4, hashed(i, 88));
      const q: Vec[] = [
        [x + 0.01, yv(vel + exo) + 0.01],
        [x + cw - 0.01, yv(vel + exo) + 0.01],
        [x + cw - 0.01, yv(vel) - 0.01],
        [x + 0.01, yv(vel) - 0.01],
      ];
      if (i === 2) {
        passage = q;
      } else {
        ecells.push(q);
      }
      x += cw;
      i++;
    }
  }
  inner.push(
    group({ key: "exodermisCells" }, [
      many(ecells, mix(CORTEX_OUT, "#d6dcc8", 0.55)),
      walls(ecells, "#6d6a4e", 0.03),
    ]),
  );
  if (passage !== undefined) {
    inner.push(
      group({ key: "passageCells" }, [
        filled(passage, mix(CORTEX_OUT, "#d6dcc8", 0.35)),
        walls([passage], "#6d6a4e", 0.008),
      ]),
    );
  }
  const ccells: Vec[][] = [];
  const cplast: Vec[][] = [];
  for (let l = 0; l < 3; l++) {
    let x = box[0] + (l % 2) * step * kf * 0.5;
    const yc = yv(vel + exo + step * (l + 0.5));
    while (x < box[2] + step * kf) {
      const r = step * kf * 0.47;
      ccells.push(oval([x, yc], r, r * 0.92, 14));
      for (let m = 0; m < 5; m++) {
        const t = (m / 5) * TAU + l;
        cplast.push(
          oval(
            [x + libm.cos(t) * r * 0.72, yc + libm.sin(t) * r * 0.72],
            r * 0.13,
            r * 0.08,
            6,
            t,
          ),
        );
      }
      x += step * kf;
    }
  }
  inner.push(
    group({ key: "cortexCells" }, [
      many(ccells, mix(CORTEX_OUT, "#eef2e4", 0.35)),
      walls(ccells, toned(CORTEX_OUT, -0.15), 0.01),
      many(cplast, CHLOROPLAST),
    ]),
  );
  els.push(frameOf(box, inner, at(0, R * 0.98), "outerFrame"));
  anchors["velamenCells"] = [lerp(box[0], box[2], 0.3), yv(vel * 0.5)];
  anchors["exodermisCells"] = [lerp(box[0], box[2], 0.7), yv(vel + exo * 0.5)];
  if (passage !== undefined) {
    anchors["passageCells"] = [
      (passage[0]![0] + passage[1]![0]) / 2,
      yv(vel + exo * 0.5),
    ];
  }
  anchors["cortexCells"] = [
    lerp(box[0], box[2], 0.5),
    yv(vel + exo + step * 1.5),
  ];
  const pts: Vec[] = [...ring(R), [box[0], box[1]], [box[2], box[3]]];
  return { els, pts, anchors };
}
