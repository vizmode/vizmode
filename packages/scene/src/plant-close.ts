/**
 * One of a plant's organs up close (plant.ts, `organ`): a leaf laid flat
 * with its veins, a flower seen from a little above, a fruit, a seed,
 * which `grow` germinates from 0 (the seed) to 3 (a seedling). Each is
 * drawn by the organs' own code (plant-organs.ts, plant-flowers.ts) at
 * a scale that fits the organ, its largest measure about four units.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import {
  drawCapsule,
  drawHead,
  drawPeaFlower,
  drawPod,
  hullOf,
} from "./plant-flowers.ts";
import type { Blade, View } from "./plant-geom.ts";
import {
  acornOutline,
  bladeOutline,
  bladePath,
  bladeSide,
  DEG,
  lined,
  lookAt,
  oval,
  pageOf,
  through,
} from "./plant-geom.ts";
import type { FlowerSlot } from "./plant-herb.ts";
import {
  drawAreole,
  drawCactusEarly,
  drawCactusFlower,
  drawCactusFruit,
} from "./plant-cactus.ts";
import { drawFernEarly, drawFrondFlat, drawSoriClose } from "./plant-fern.ts";
import {
  drawCapsulesClose,
  drawMossEarly,
  drawMossLeaf,
} from "./plant-moss.ts";
import {
  drawEarClose,
  drawGrain,
  drawGrassEarly,
  drawGrassFlower,
  drawGrassLeaf,
} from "./plant-grass.ts";
import { leafYear } from "./plant-tree.ts";
import { drawTrapClose } from "./plant-trap.ts";
import {
  drawConeClose,
  drawConeFlowers,
  drawNeedles,
  drawWingedSeed,
} from "./plant-conifer.ts";
import { drawPadClose, stalked } from "./plant-aquatic.ts";
import { drawFloatingOrgan, floats } from "./plant-floating.ts";
import { drawRosetteOrgan } from "./plant-rosette-close.ts";
import { drawEpiphyteOrgan } from "./plant-epiphyte-close.ts";
import { drawVineOrgan } from "./plant-vine-close.ts";
import { drawKelpOrgan } from "./plant-kelp-close.ts";
import { drawPseudostemOrgan } from "./plant-pseudostem-close.ts";
import { drawBerries, drawHip, drawUrnFlowers } from "./plant-shrub-close.ts";
import {
  drawCerealGrain,
  drawHeadClose,
  drawSpikeletClose,
} from "./plant-cereal.ts";
import {
  drawBulb,
  drawCup,
  drawRoots,
  filled,
  leafletBlade,
  SOIL,
  stipuleBlade,
  stroked,
  veinLines,
} from "./plant-organs.ts";
import {
  drawAccessoryWhole,
  drawBerryWhole,
  drawPomeFlowers,
  drawPomeWhole,
} from "./plant-fruit.ts";
import { drawRotate } from "./plant-rotate.ts";
import {
  drawClock,
  drawDomedFlower,
  drawFlier,
  drawLigulateFlower,
} from "./plant-scapose.ts";
import {
  drawTuberClose,
  drawTuberEarly,
  PLANTED,
  sproutHeight,
} from "./plant-tuber.ts";
import type { Organ, PlantBuild, PlantState } from "./plant-types.ts";
import { drawStoma } from "./plant-water.ts";
import { drawCucurbitClose } from "./plant-cucurbit.ts";
import { shootTipSection } from "./plant-shoottip.ts";
import type { V3 } from "./tube.ts";
import { norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** The organ's largest measure in the drawing, in units. */
const SIZE = 4;

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  /** What it draws, without what frames it: a seedling's, without its soil. */
  readonly ink?: Vec[];
}

/** A blade laid flat on the page, its base at `o`, pointing `a` radians, `k` units a centimeter. */
function flat(b: Blade, o: Vec, a: number, k: number): (p: Vec) => Vec {
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return ([x, y]) => [o[0] + (x * c - y * s) * k, o[1] + (x * s + y * c) * k];
}

/** A blade's outline and veins laid flat. */
function flatBlade(
  b: PlantBuild,
  blade: Blade,
  o: Vec,
  a: number,
  k: number,
  color: string,
  key: string,
  ribbed = true,
): { els: Element[]; pts: Vec[] } {
  const on = flat(blade, o, a, k);
  const outline = bladeOutline(blade, 64).map(on);
  const t = tonesOf(color);
  const veins = veinLines(b.leaf, blade).map((l) => l.map(on));
  const mid = Array.from({ length: 13 }, (_, i) =>
    on([(i / 12) * blade.length * 0.98, 0]),
  );
  const wd = Math.max(0.012, blade.width * k * 0.012);
  // The half away from the light a shade darker, as a blade is never quite flat.
  const half: Vec[] = [
    ...(blade.toothDepth === undefined
      ? Array.from({ length: 33 }, (_, i) => {
          const s = i / 32;
          const pts = bladeOutline(blade, 64);
          return on(pts[Math.round(s * (pts.length / 2 - 1))]!);
        })
      : bladeSide(blade).map(on)),
    ...mid.slice().reverse(),
  ];
  return {
    els: [
      group({ key }, [
        path(bladePath(blade, outline), {
          key: "lamina",
          fill: t.base,
          stroke: null,
        }),
        path(bladePath(blade, half), {
          fill: t.shade,
          stroke: null,
          opacity: 0.35,
        }),
        // A needle shows no veins: its one bundle runs hidden inside it.
        ...(ribbed
          ? [
              path([...lined(mid), ...veins.flatMap((l) => lined(l))], {
                key: "veins",
                fill: null,
                stroke: toned(color, 0.1),
                width: wd,
                cap: "round",
                join: "round",
              }),
              stroked(mid, toned(color, 0.12), wd * 2.2, { key: "midrib" }),
            ]
          : []),
      ]),
    ],
    pts: outline,
  };
}

/** A leaf laid flat: a simple blade on its petiole, or a pea's compound leaf. */
function drawLeaf(b: PlantBuild, st: PlantState, colored: boolean): Whole {
  const leaf = b.leaf;
  const year = leafYear(colored ? st.year : 0);
  const color = mix(
    mix(leaf.color, "#a9c45a", year.young * 0.7),
    leaf.autumn,
    year.autumn,
  );
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const stem = tonesOf(b.stem.color).base;
  if (leaf.kind === "compound") {
    const reach = leaf.length + leaf.leaflet * 0.9;
    const k = SIZE / reach;
    const a = 90 * DEG;
    const rachis: Vec[] = through(
      [
        [0, 0],
        [0.1, leaf.length * 0.5],
        [0, leaf.length],
      ].map(([x, y]) => [x! * k, y! * k] as Vec),
      6,
    );
    els.push(stroked(rachis, stem, shootWidth(b) * k * 0.5, { key: "rachis" }));
    const leaflets: Element[] = [];
    const lb = leafletBlade(leaf, 1);
    const pairs = Math.max(1, leaf.leaflets);
    for (let j = 0; j < pairs; j++) {
      if (leaf.between && j < pairs - 1) {
        // The small leaflets between this pair and the next.
        const up =
          rachis[
            Math.round(
              lerp(
                Math.max(0.25, leaf.petiole / leaf.length),
                0.78,
                (j + 0.5) / (pairs - 1),
              ) *
                (rachis.length - 1),
            )
          ]!;
        for (const side of [1, -1]) {
          const f = flatBlade(
            b,
            leafletBlade(leaf, 0.26),
            up,
            a - side * 66 * DEG,
            k,
            color,
            `leafletSmall${j}${side > 0 ? "a" : "b"}`,
          );
          leaflets.push(...f.els);
          pts.push(...f.pts);
        }
      }
      // The pairs up the rachis to where its end begins: its tendrils,
      // or its end leaflet a little beyond the last pair.
      const end =
        leaf.tendrils > 0
          ? 0.65
          : 1 - Math.min(0.3, (leaf.leafletWidth * 0.9) / leaf.length);
      // From the petiole's end, a quarter of the way up at least.
      const start = Math.max(0.25, leaf.petiole / leaf.length);
      const t =
        pairs === 1
          ? leaf.terminal
            ? start
            : Math.min(0.5, end)
          : start + ((end - start) * j) / (pairs - 1);
      const at = rachis[Math.round(t * (rachis.length - 1))]!;
      for (const side of [1, -1]) {
        const f = flatBlade(
          b,
          lb,
          at,
          a - side * (leaf.terminal && pairs === 1 ? 82 : 58) * DEG,
          k,
          color,
          `leaflet${j}${side > 0 ? "a" : "b"}`,
        );
        leaflets.push(...f.els);
        pts.push(...f.pts);
      }
    }
    const tip = rachis.at(-1)!;
    // Without tendrils the rachis ends in a leaflet of its own.
    if (leaf.tendrils === 0) {
      const f = flatBlade(
        b,
        leaf.terminal ? leafletBlade(leaf, 1.12) : lb,
        tip,
        a,
        k,
        color,
        "leafletEnd",
      );
      leaflets.push(...f.els);
      pts.push(...f.pts);
    }
    els.push(group({ key: "leaflets" }, leaflets));
    const tendrils: Element[] = [];
    for (let j = 0; j < leaf.tendrils; j++) {
      const off = (j - (leaf.tendrils - 1) / 2) * 0.45;
      const line: Vec[] = [];
      let [x, y] = tip;
      let h = a + off;
      const len = leaf.length * 0.45 * k;
      for (let i = 0; i < 40; i++) {
        const u = (i + 0.5) / 40;
        h += (j % 2 === 0 ? 1 : -1) * u * u * 0.55;
        x += (len / 40) * libm.cos(h);
        y += (len / 40) * libm.sin(h);
        line.push([x, y]);
      }
      tendrils.push(
        stroked([tip, ...line], toned(color, 0.08), b.stem.width * k * 0.2),
      );
      pts.push(...line);
    }
    if (tendrils.length > 0) {
      els.push(group({ key: "tendrils" }, tendrils));
    }
    if (leaf.stipules > 0) {
      const sb = stipuleBlade(leaf, 1);
      const st2: Element[] = [];
      for (const side of [1, -1]) {
        const f = flatBlade(
          b,
          sb,
          [0, 0],
          -90 * DEG + side * 115 * DEG,
          k,
          color,
          `stipule${side > 0 ? "a" : "b"}`,
        );
        st2.push(...f.els);
        pts.push(...f.pts);
      }
      els.unshift(group({ key: "stipules" }, st2));
    }
    els.unshift(
      stroked(
        [
          [0, -leaf.stipules * k * 0.3],
          [0, 0],
        ],
        stem,
        shootWidth(b) * k,
        { key: "stem" },
      ),
    );
    anchors["rachis"] = rachis[Math.round(rachis.length * 0.4)]!;
    anchors["tip"] = tip;
    anchors["base"] = [0, 0];
    pts.push(...rachis, [0, -leaf.stipules * k * 0.3]);
    return { els: [group({ key: "leaf" }, els)], pts, anchors };
  }
  const total = leaf.length + leaf.petiole;
  const k = SIZE / total;
  const blade: Blade = leaf;
  const o: Vec = [0, leaf.petiole * k];
  if (leaf.petiole > 0) {
    const pet: Vec[] = [[0, 0], o];
    els.push(
      stroked(pet, toned(color, -0.04), Math.max(leaf.width * k * 0.03, 0.04), {
        key: "petiole",
      }),
    );
    pts.push(...pet);
  }
  const f = flatBlade(b, blade, o, 90 * DEG, k, color, "blade");
  els.push(...f.els);
  pts.push(...f.pts);
  anchors["base"] = [0, 0];
  anchors["blade"] = [
    leaf.width * k * 0.22,
    (leaf.petiole + leaf.length * 0.55) * k,
  ];
  anchors["midrib"] = [0, (leaf.petiole + leaf.length * 0.4) * k];
  anchors["tip"] = [0, total * k];
  return { els: [group({ key: "leaf" }, els)], pts, anchors };
}

/**
 * The width of the stem an organ up close is drawn on: an herb's stem,
 * and a shrub's young shoot, whose cane is many times thicker.
 */
function shootWidth(b: PlantBuild): number {
  return b.form === "shrub"
    ? Math.min(b.stem.width, b.leaf.length * 0.06, b.flower.length * 0.12)
    : b.stem.width;
}

/** A view from `elevation` degrees, `k` units a centimeter. */
const viewAt = (elevation: number, k: number): View => ({
  look: lookAt(elevation),
  k,
});

/** A flower as the whole plant has it, open, its stalk below. */
function slotOf(at: V3, axis: V3, open: number, fruit = 0): FlowerSlot {
  return {
    index: 0,
    s: 1,
    at,
    axis: norm3(axis),
    size: 1,
    open,
    fruit,
    green: 0,
  };
}

/** A flower up close. */
function drawFlower(
  b: PlantBuild,
  st: PlantState,
  ctx: RenderContext | undefined,
): Whole {
  const fl = b.flower;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  if (fl.type === "head") {
    const R = fl.disc / 2 + fl.length;
    const w = viewAt(20, SIZE / (2 * R));
    const slot = slotOf([0, 0, 0], [0, -0.75, 0.66], st.open);
    const d = drawHead(w, slot, b, st, true, ctx);
    const stalk: Vec[] = [pageOf(w, [0, 0, 0]), pageOf(w, [0, 1.5, -R * 1.3])];
    els.push(
      stroked(stalk, tonesOf(b.stem.color).base, b.stem.width * w.k, {
        key: "stem",
      }),
      ...d.els,
    );
    pts.push(...d.pts, ...stalk);
    anchors["disc"] = pageOf(w, [0, -fl.disc * 0.2, fl.disc * 0.25]);
    anchors["ray"] = pageOf(w, [
      fl.disc / 2 + fl.length * 0.6,
      -fl.disc * 0.1,
      fl.disc * 0.1,
    ]);
  } else if (fl.type === "pea") {
    const w = viewAt(15, SIZE / (fl.length * 1.6));
    const slot = slotOf([-fl.length * 0.55, 0, 0], [1, 0, 0], st.open);
    const d = drawPeaFlower(
      w,
      { ...slot, axis: [1, 0, 0] },
      { ...b, flower: { ...fl, pedicel: 0 } },
      true,
    );
    els.push(...d.els);
    pts.push(...d.pts);
    anchors["standard"] = pageOf(w, [-fl.length * 0.1, 0, fl.length * 0.5]);
    anchors["keel"] = pageOf(w, [fl.length * 0.2, 0, -fl.length * 0.08]);
  } else if (fl.type === "catkin") {
    return drawCatkins(b);
  } else if (fl.type === "urn") {
    return drawUrnFlowers(b, st);
  } else if (fl.type === "ligulate") {
    return drawLigulateFlower(b, st.open);
  } else if (b.fruit.type === "accessory") {
    return drawDomedFlower(b, st.open);
  } else if (b.fruit.type === "pome") {
    return drawPomeFlowers(b, st.open);
  } else if (fl.type === "rotate") {
    const w = viewAt(20, SIZE / (fl.length * 2.4));
    const d = drawRotate(w, [0, 0, 0], [0.78, -0.5, 0.06], fl, st.open, 1, 0);
    const stalk = through(
      [
        pageOf(w, [0, 0, 0]),
        pageOf(w, [-fl.length * 0.5, fl.length * 0.3, fl.length * 0.06]),
        pageOf(w, [-fl.length * 0.95, fl.length * 0.5, -fl.length * 0.5]),
      ],
      5,
    );
    els.push(
      stroked(stalk, tonesOf(b.stem.color).base, fl.length * 0.12 * w.k, {
        key: "pedicel",
      }),
      ...d.els,
    );
    pts.push(...d.pts, ...stalk);
    anchors["corolla"] = pageOf(w, [-fl.length * 0.5, -0.2, fl.length * 0.2]);
    anchors["anthers"] = pageOf(
      w,
      scale3(norm3([0.78, -0.5, 0.06]), fl.anther * 0.55),
    );
  } else {
    const w = viewAt(24, SIZE / (fl.length * 1.9));
    const d = drawCup(w, [0, 0, 0], [0, 0, 1], fl, st.open, 1, 0);
    const stalk: Vec[] = [
      pageOf(w, [0, 0, 0]),
      pageOf(w, [0, 0, -fl.length * 0.9]),
    ];
    els.push(
      stroked(stalk, tonesOf(b.stem.color).base, shootWidth(b) * w.k, {
        key: "stem",
      }),
      ...d.els,
    );
    pts.push(...d.pts, ...stalk);
    anchors["tepal"] = pageOf(w, [
      fl.width * 0.3,
      -fl.width * 0.4,
      fl.length * 0.6,
    ]);
    anchors["pistil"] = pageOf(w, [0, 0, fl.ovary * 0.8]);
  }
  return { els: [group({ key: "flower" }, els)], pts, anchors };
}

/**
 * An oak's flowers: male catkins hanging from the new shoot, strings of
 * small flowers whose anthers shed pollen, and a female flower, a tiny
 * bud with red stigmas, at the shoot's tip.
 */
function drawCatkins(b: PlantBuild): Whole {
  const fl = b.flower;
  const k = SIZE / (fl.length * 1.5);
  const twig: Vec[] = through(
    [
      [-0.6 * SIZE * 0.5, SIZE * 0.42],
      [0, SIZE * 0.47],
      [SIZE * 0.35, SIZE * 0.55],
    ],
    6,
  );
  const els: Element[] = [
    stroked(twig, tonesOf(b.trunk.color).lit, 0.06, { key: "twig" }),
  ];
  const pts: Vec[] = [...twig];
  const catkins: Element[] = [];
  const tone = tonesOf(fl.color);
  for (let c = 0; c < 3; c++) {
    const at = twig[4 + c * 3]!;
    const len = fl.length * k * (0.85 + 0.15 * c);
    const axis: Vec[] = through(
      [
        at,
        [at[0] + 0.1 + c * 0.05, at[1] - len * 0.5],
        [at[0] + 0.02 + c * 0.1, at[1] - len],
      ],
      8,
    );
    const beads: Element[] = [stroked(axis, toned(fl.color, -0.2), 0.025)];
    const n = Math.round(fl.length * 3.2);
    for (let i = 1; i <= n; i++) {
      const p = axis[Math.round((i / (n + 0.5)) * (axis.length - 1))]!;
      const r = fl.width * k * 0.5;
      beads.push(
        filled(
          oval([p[0] + (i % 2 ? 0.03 : -0.03), p[1]], r, r * 0.8, 10),
          i % 3 === 0 ? tone.shade : tone.base,
        ),
      );
      beads.push(
        filled(
          oval(
            [p[0] + (i % 2 ? r * 0.7 : -r * 0.7), p[1] - r * 0.3],
            r * 0.32,
            r * 0.26,
            8,
          ),
          toned(fl.color, 0.15),
        ),
      );
    }
    catkins.push(group({ key: `catkin${c}` }, beads));
    pts.push(
      ...axis.map(([x, y]) => [x + 0.15, y] as Vec),
      ...axis.map(([x, y]) => [x - 0.15, y] as Vec),
    );
  }
  els.push(group({ key: "catkins" }, catkins));
  // The female flower: a scaly bud, its three stigmas red.
  const tip = twig.at(-1)!;
  const fem: Element[] = [
    filled(oval([tip[0] + 0.05, tip[1] + 0.06], 0.07, 0.09, 12), "#7d8a4a", {
      key: "cupule",
    }),
    stroked(
      [
        [tip[0] + 0.03, tip[1] + 0.14],
        [tip[0] - 0.01, tip[1] + 0.2],
      ],
      "#b8323a",
      0.02,
    ),
    stroked(
      [
        [tip[0] + 0.06, tip[1] + 0.15],
        [tip[0] + 0.07, tip[1] + 0.21],
      ],
      "#b8323a",
      0.02,
    ),
    stroked(
      [
        [tip[0] + 0.08, tip[1] + 0.14],
        [tip[0] + 0.12, tip[1] + 0.19],
      ],
      "#b8323a",
      0.02,
    ),
  ];
  els.push(group({ key: "femaleFlower" }, fem));
  // Young leaves just opening beside them.
  const leaf: Blade = {
    ...b.leaf,
    length: b.leaf.length * 0.4,
    width: b.leaf.width * 0.4,
  };
  const f = flatBlade(
    b,
    leaf,
    tip,
    60 * DEG,
    k,
    mix(b.leaf.color, "#a9c45a", 0.6),
    "youngLeaf",
  );
  els.push(...f.els);
  pts.push(...f.pts, tip);
  return {
    els: [group({ key: "flower" }, els)],
    pts,
    anchors: { catkin: twig[7]!, female: tip },
  };
}

/** A fruit up close. */
function drawFruit(b: PlantBuild): Whole {
  const fr = b.fruit;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  if (fr.type === "achenes") {
    // A head in fruit, its disc packed with achenes.
    const R = b.flower.disc / 2 + b.flower.length * 0.6;
    const w = viewAt(20, SIZE / (2 * R));
    const d = drawHead(
      w,
      slotOf([0, 0, 0], [0, -0.75, 0.66], 0, 1),
      b,
      {
        grow: 6,
        open: 0,
        wilt: 0,
        bend: 0,
        swing: 0,
        day: 0,
        year: 0,
        light: null,
        catch: null,
      },
      true,
    );
    els.push(...d.els);
    pts.push(...d.pts);
    // One achene beside it, its stripes on the hull.
    const L = fr.length * w.k * 2.4;
    const c: Vec = [R * w.k * 1.25, -R * w.k * 0.55];
    const ach = through(
      [
        [c[0], c[1] + L / 2],
        [c[0] + L * 0.22, c[1] + L * 0.1],
        [c[0] + L * 0.12, c[1] - L * 0.45],
        [c[0] - L * 0.12, c[1] - L * 0.45],
        [c[0] - L * 0.22, c[1] + L * 0.1],
      ],
      5,
      true,
    );
    els.push(
      group({ key: "achene" }, [
        filled(ach, b.seed.color, { key: "hull" }),
        stroked(
          [
            [c[0], c[1] + L * 0.42],
            [c[0], c[1] - L * 0.38],
          ],
          b.seed.stripeColor,
          L * 0.05,
          { opacity: 0.8 },
        ),
        stroked(
          [
            [c[0] - L * 0.1, c[1] + L * 0.3],
            [c[0] - L * 0.08, c[1] - L * 0.36],
          ],
          b.seed.stripeColor,
          L * 0.04,
          { opacity: 0.7 },
        ),
        stroked(
          [
            [c[0] + L * 0.1, c[1] + L * 0.3],
            [c[0] + L * 0.08, c[1] - L * 0.36],
          ],
          b.seed.stripeColor,
          L * 0.04,
          { opacity: 0.7 },
        ),
      ]),
    );
    pts.push(...ach);
    anchors["achene"] = c;
    anchors["head"] = [0, 0];
  } else if (fr.type === "pod") {
    const w = viewAt(15, SIZE / (fr.length * 1.25));
    const slot = slotOf(
      [-fr.length * 0.55, 0, fr.length * 0.1],
      [1, 0, 0.0001],
      0,
      1,
    );
    const d = drawPod(
      w,
      slot,
      { ...b, flower: { ...b.flower, pedicel: 0 } },
      6 * DEG,
    );
    els.push(...d.els);
    pts.push(...d.pts);
    // The pod split along its seam, its seeds in a row on one valve.
    const valve = podOpen(b, w);
    els.push(...valve.els);
    pts.push(...valve.pts);
    anchors["pod"] = pageOf(w, [0, 0, 0]);
    anchors["seeds"] = valve.seed;
  } else if (fr.type === "acorn") {
    return drawAcorns(b);
  } else if (fr.type === "hip") {
    return drawHip(b);
  } else if (fr.type === "berry" && fr.calyx) {
    return drawBerries(b);
  } else if (fr.type === "pome") {
    return drawPomeWhole(b);
  } else if (fr.type === "accessory") {
    return drawAccessoryWhole(b);
  } else if (b.flower.type === "rotate") {
    return drawBerryWhole(b);
  } else {
    const w = viewAt(12, SIZE / (fr.length * 1.4));
    const d = drawCapsule(
      w,
      slotOf([0, 0, -fr.length * 0.5], [0, 0, 1], 0, 1),
      b,
    );
    const stalk: Vec[] = [
      pageOf(w, [0, 0, -fr.length * 0.5]),
      pageOf(w, [0, 0, -fr.length * 0.7]),
    ];
    els.push(
      stroked(stalk, tonesOf(b.stem.color).base, b.stem.width * w.k, {
        key: "stem",
      }),
      ...d.els,
    );
    pts.push(...d.pts, ...stalk);
    anchors[b.fruit.type === "berry" ? "berry" : "capsule"] = [0, 0];
  }
  return { els: [group({ key: "fruit" }, els)], pts, anchors };
}

/** A pod split open beneath the whole one: its seeds in a row. */
function podOpen(
  b: PlantBuild,
  w: View,
): { els: Element[]; pts: Vec[]; seed: Vec } {
  const fr = b.fruit;
  const L = fr.length * w.k;
  const H = fr.width * w.k;
  const y0 = -H * 2.2;
  const top: Vec[] = [];
  const bot: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    const x = -L * 0.55 + s * L;
    const h =
      H * 0.62 * libm.pow(libm.sin(Math.PI * clamp(s * 0.95 + 0.04)), 0.45);
    top.push([x, y0 + h]);
    bot.push([x, y0 - h]);
  }
  const outline = [...top, ...bot.reverse()];
  const inner = outline.map(([x, y]) => [x, y0 + (y - y0) * 0.8] as Vec);
  const tone = tonesOf(fr.color);
  const seeds: Element[] = [];
  const n = Math.min(fr.seeds, 10);
  const r = Math.min(b.seed.length * w.k * 0.5, (L * 0.85) / n / 2);
  for (let i = 0; i < n; i++) {
    const x = -L * 0.55 + L * (0.12 + (0.78 * (i + 0.5)) / n);
    seeds.push(
      filled(oval([x, y0], r, r * 0.96, 14), tonesOf(b.seed.color).base),
    );
    seeds.push(
      filled(
        oval([x - r * 0.3, y0 + r * 0.3], r * 0.35, r * 0.28, 10),
        tonesOf(b.seed.color).lit,
        { opacity: 0.7 },
      ),
    );
  }
  return {
    els: [
      group({ key: "openPod" }, [
        filled(outline, tone.base, { key: "valve" }),
        filled(inner, toned(fr.color, 0.18)),
        group({ key: "seeds" }, seeds),
      ]),
    ],
    pts: outline,
    seed: [-L * 0.55 + L * 0.3, y0],
  };
}

/** A pair of acorns on their long stalk, each a quarter to a third in its cup. */
function drawAcorns(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / (fr.stalk + fr.length * 1.4);
  const stalk: Vec[] = [
    [0, SIZE * 0.5],
    [0.05, SIZE * 0.5 - fr.stalk * k * 0.6],
    [0, SIZE * 0.5 - fr.stalk * k],
  ];
  const els: Element[] = [
    stroked(stalk, tonesOf(b.trunk.color).lit, 0.06, { key: "stalk" }),
  ];
  const pts: Vec[] = [...stalk];
  const end = stalk.at(-1)!;
  const acorns: Element[] = [];
  const n = Math.max(1, Math.min(fr.count, 3));
  // Each sits on the stalk's end, the first at its tip and the others a
  // little above it, turned to either side.
  for (let i = 0; i < n; i++) {
    const a = (-90 + (i === 0 ? 18 : i % 2 === 1 ? -52 : 62)) * DEG;
    const L = fr.length * k;
    const W = fr.width * k;
    const on: Vec = [end[0], end[1] + i * W * 0.8];
    const base: Vec = [
      on[0] + libm.cos(a) * W * 0.3,
      on[1] + libm.sin(a) * W * 0.3,
    ];
    const u: Vec = [libm.cos(a), libm.sin(a)];
    const v: Vec = [-u[1], u[0]];
    const at = (x: number, y: number): Vec => [
      base[0] + u[0] * x + v[0] * y,
      base[1] + u[1] * x + v[1] * y,
    ];
    const nut = through(
      [
        at(L * 0.15, W * 0.5),
        at(L * 0.6, W * 0.46),
        at(L * 0.95, W * 0.2),
        at(L * 1.02, 0),
        at(L * 0.95, -W * 0.2),
        at(L * 0.6, -W * 0.46),
        at(L * 0.15, -W * 0.5),
      ],
      5,
      true,
    );
    const cupL = L * fr.cup;
    const cup = through(
      [
        at(0, 0),
        at(cupL * 0.3, W * 0.5),
        at(cupL * 1.05, W * 0.56),
        at(cupL * 1.1, 0),
        at(cupL * 1.05, -W * 0.56),
        at(cupL * 0.3, -W * 0.5),
      ],
      5,
      true,
    );
    const nt = tonesOf(fr.color);
    const stripes = [-0.25, 0, 0.25].map((y) => [
      at(L * 0.35, W * y),
      at(L * 0.9, W * y * 0.6),
    ]);
    const scales: Element[] = [];
    for (let r = 0; r < 3; r++) {
      for (let j = -2; j <= 2; j++) {
        scales.push(
          filled(
            oval(
              at(cupL * (0.3 + r * 0.3), W * j * 0.19),
              W * 0.09,
              W * 0.06,
              8,
            ),
            toned(fr.cupColor, -0.08 + 0.04 * ((r + j) % 2)),
          ),
        );
      }
    }
    acorns.push(
      group({ key: `acorn${i}` }, [
        filled(nut, nt.base, { key: "nut" }),
        path(
          stripes.flatMap((l) => lined(l)),
          {
            fill: null,
            stroke: toned(b.seed.stripeColor, 0),
            width: W * 0.04,
            opacity: 0.6,
          },
        ),
        filled(
          through(
            [
              at(L * 0.3, W * 0.35),
              at(L * 0.7, W * 0.32),
              at(L * 0.85, W * 0.12),
              at(L * 0.5, W * 0.18),
            ],
            4,
            true,
          ),
          nt.lit,
          { opacity: 0.7 },
        ),
        filled(cup, tonesOf(fr.cupColor).base, { key: "cup" }),
        group({}, scales),
      ]),
    );
    pts.push(...nut, ...cup);
  }
  els.push(group({ key: "acorns" }, acorns));
  return {
    els: [group({ key: "fruit" }, els)],
    pts,
    anchors: {
      stalk: stalk[1]!,
      acorn: [end[0], end[1] - fr.length * k * 0.6],
    },
  };
}

/**
 * A seed, or with `grow` the seed germinating: 0 the seed, 1 its root
 * (radicle) out, 2 its shoot up, 3 a seedling with its first leaves; a
 * seed that lifts its cotyledons (epigeal) raises them on its stem, one
 * that leaves them below (hypogeal) sends up its shoot from between
 * them. A bulb sprouts instead.
 */
function drawSeed(b: PlantBuild, st: PlantState, growing: boolean): Whole {
  const sd = b.seed;
  const g = growing ? clamp(st.grow, 0, 3) : 0;
  if (!growing) {
    const k = SIZE / (Math.max(sd.length, sd.width) * 1.25);
    return {
      ...seedWhole(b, [0, 0], k),
      anchors: { seed: [0, 0], hilum: [-sd.length * k * 0.48, 0] },
    };
  }
  // The seed at its sowing depth, and the seedling it grows into.
  const top = seedlingHeight(b);
  const k = SIZE / (top + depthOf(b) + sd.length);
  const depth = depthOf(b) * k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const soilW = SIZE * 0.55;
  // Deep enough to hold the roots: a bulb's below its basal plate, a
  // seedling's radicle and the laterals off it.
  const under =
    b.root.type === "bulb"
      ? b.root.bulb * k * 1.7
      : Math.max(sd.length * k * 1.8, depth * 1.8);
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -depth - under],
    [-soilW, -depth - under],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  // The soil and the grown seedling's height frame it; the rest is what it draws.
  const frame: Vec[] = [...soil];
  const c: Vec = [0, -depth];
  const anchors: Record<string, Vec> = { seed: c };
  if (sd.germination === "bulb" || b.root.type === "bulb") {
    // A bulb sends roots from its basal plate, then its shoot up through its neck.
    const d = b.root.bulb * k;
    const r = drawRoots(
      { look: lookAt(0), k },
      [c[0], c[1] - d * 0.42],
      b.root,
      smoothstep(clamp(g / 2)) * 0.5,
      b.root.bulb * 0.3,
    );
    els.push(...r.els);
    const shoot = clamp(g - 1) * (top * 0.5) * k;
    if (shoot > 0) {
      const line: Vec[] = [
        [0, c[1] + d * 0.5],
        [0, c[1] + d * 0.5 + shoot + depth * clamp(g - 1)],
      ];
      els.push(
        stroked(line, tonesOf(b.leaf.color).lit, d * 0.16, { key: "shoot" }),
      );
      pts.push(...line);
      // Out of the ground, the shoot unrolls into its first leaves.
      const unroll = smoothstep(clamp(g - 2));
      if (unroll > 0) {
        const tip = line[1]!;
        const L = Math.min(b.leaf.length, top * 0.45) * unroll;
        const blade: Blade = {
          ...b.leaf,
          length: L,
          width: Math.min(b.leaf.width, L * 0.32),
        };
        const first: Element[] = [];
        for (const side of [1, -1]) {
          const f = flatBlade(
            b,
            blade,
            [tip[0], tip[1] - L * k * 0.25],
            (90 - side * lerp(4, 24, unroll)) * DEG,
            k,
            b.leaf.color,
            `firstLeaf${side > 0 ? "a" : "b"}`,
          );
          first.push(...f.els);
          pts.push(...f.pts);
        }
        els.push(group({ key: "firstLeaves" }, first));
        anchors["firstLeaves"] = [tip[0], tip[1] + L * k * 0.4];
      }
    }
    els.push(...drawBulb(c, d, b.root).els);
    pts.push(
      ...r.pts,
      [c[0] - d * 0.6, c[1] - d * 0.6],
      [c[0] + d * 0.6, c[1] + d * 0.7],
    );
  } else {
    const radicle =
      smoothstep(clamp(g)) * depth * 1.1 +
      smoothstep(clamp(g - 1)) * depth * 0.6;
    if (radicle > 0) {
      const line: Vec[] = through(
        [
          [c[0] + sd.length * k * 0.3, c[1]],
          [c[0] + sd.length * k * 0.45, c[1] - radicle * 0.5],
          [c[0] + sd.length * k * 0.3, c[1] - radicle],
        ],
        8,
      );
      els.push(
        stroked(line, b.root.color, sd.width * k * 0.16, { key: "radicle" }),
      );
      pts.push(...line);
      if (g > 1.5) {
        const laterals: Element[] = [];
        for (let i = 0; i < 6; i++) {
          const p = line[Math.round((0.3 + i * 0.1) * (line.length - 1))]!;
          const s = i % 2 === 0 ? 1 : -1;
          const len =
            sd.length * k * 0.7 * smoothstep(clamp(g - 1.5)) * (1 - i * 0.1);
          laterals.push(
            stroked(
              [p, [p[0] + s * len, p[1] - len * 0.4]],
              b.root.color,
              sd.width * k * 0.06,
            ),
          );
        }
        els.push(group({ key: "roots" }, laterals));
        anchors["roots"] = line[Math.round(line.length * 0.6)]!;
      }
      anchors["radicle"] = line.at(-1)!;
    }
    const rise = smoothstep(clamp(g - 1)) * top * k;
    const epigeal = sd.germination === "epigeal";
    // The shoot: from the seed (hypogeal) or carrying the seed leaves up (epigeal).
    if (rise > 0) {
      const hook = 1 - smoothstep(clamp((g - 1.6) / 0.6));
      const tipY = epigeal
        ? -depth + depth * 1.0 + rise
        : -depth + depth + rise;
      const from: Vec = [
        c[0] + sd.length * k * 0.25,
        c[1] + sd.width * k * 0.3,
      ];
      const line: Vec[] = through(
        [
          from,
          [from[0] + 0.05, (from[1] + tipY) / 2],
          [from[0] + hook * 0.25, tipY],
        ],
        8,
      );
      els.push(
        stroked(
          line,
          tonesOf(b.stem.color).lit,
          sd.width * k * (epigeal ? 0.2 : 0.14),
          { key: epigeal ? "hypocotyl" : "epicotyl" },
        ),
      );
      pts.push(...line);
      const tip = line.at(-1)!;
      anchors["shoot"] = line[Math.round(line.length * 0.7)]!;
      const open = smoothstep(clamp((g - 1.8) / 0.5));
      if (epigeal) {
        // Two seed leaves; or a conifer's whorl of several, narrow.
        const whorl = sd.cotyledons > 2;
        const L = sd.length * (whorl ? 4.5 : 2.6) * k * lerp(0.4, 1, open);
        const cots: Element[] = [];
        const sides = whorl
          ? Array.from(
              { length: sd.cotyledons },
              (_, i) => ((i + 0.5) / sd.cotyledons) * 2 - 1,
            )
          : [1, -1];
        for (const s of sides) {
          const a = (90 - s * lerp(10, whorl ? 70 : 62, open)) * DEG;
          const blade: Blade = {
            length: L / k,
            width: (L / k) * (whorl ? 0.1 : 0.45),
            widest: 0.5,
            base: "cuneate",
            apex: whorl ? "acute" : "obtuse",
            margin: "entire",
            teeth: 0,
            lobes: 0,
            sinus: 0,
            ears: 0,
          };
          const f = flatBlade(
            b,
            blade,
            tip,
            a,
            k,
            toned(b.leaf.color, 0.06),
            whorl
              ? `cotyledon${sides.indexOf(s)}`
              : `cotyledon${s > 0 ? "a" : "b"}`,
            !whorl,
          );
          cots.push(...f.els);
          pts.push(...f.pts);
        }
        els.push(group({ key: "cotyledons" }, cots));
        anchors["cotyledons"] = [
          tip[0] + sd.length * k,
          tip[1] + sd.length * k * 0.5,
        ];
      }
      const leaves = smoothstep(clamp((g - 2.2) / 0.8));
      if (leaves > 0 && b.leaf.kind === "needle") {
        // A pine's first leaves are single needles, a tuft of them up
        // out of the whorl of seed leaves, before any grow in pairs.
        const L = Math.min(b.leaf.length, sd.length * 5) * leaves;
        const lb: Blade = {
          length: L,
          width: L * 0.07,
          widest: 0.4,
          base: "cuneate",
          apex: "acute",
          margin: "entire",
          teeth: 0,
          lobes: 0,
          sinus: 0,
          ears: 0,
        };
        const at: Vec = [tip[0], tip[1] + sd.length * k * 0.8 * leaves];
        els.push(
          stroked([tip, at], tonesOf(b.stem.color).lit, sd.width * k * 0.12),
        );
        const first: Element[] = [];
        const n = 7;
        for (let i = 0; i < n; i++) {
          const s = (i / (n - 1)) * 2 - 1;
          const f = flatBlade(
            b,
            lb,
            at,
            (90 - s * 30) * DEG,
            k,
            b.leaf.color,
            `firstLeaf${i}`,
            false,
          );
          first.push(...f.els);
          pts.push(...f.pts);
        }
        els.push(group({ key: "firstLeaves" }, first));
        anchors["firstLeaves"] = [at[0], at[1] + L * k * 0.7];
      } else if (leaves > 0) {
        const lb: Blade =
          b.leaf.kind === "compound"
            ? leafletBlade(b.leaf, 0.7 * leaves)
            : {
                ...b.leaf,
                length: Math.min(b.leaf.length, sd.length * 4) * leaves,
                width: Math.min(b.leaf.width, sd.length * 3) * leaves,
              };
        const at: Vec = [
          tip[0],
          tip[1] + (epigeal ? sd.length * k * 1.8 * leaves : 0),
        ];
        if (epigeal) {
          els.push(
            stroked([tip, at], tonesOf(b.stem.color).lit, sd.width * k * 0.12),
          );
        }
        const first: Element[] = [];
        for (const s of [1, -1]) {
          const f = flatBlade(
            b,
            lb,
            at,
            (90 - s * 38) * DEG,
            k,
            b.leaf.color,
            `firstLeaf${s > 0 ? "a" : "b"}`,
          );
          first.push(...f.els);
          pts.push(...f.pts);
        }
        els.push(group({ key: "firstLeaves" }, first));
        anchors["firstLeaves"] = [at[0], at[1] + lb.length * k * 0.6];
      }
    }
    // The seed: below ground, or, epigeal, its coat shed as the seed leaves rise.
    const seedShown = epigeal ? 1 - smoothstep(clamp((g - 1.3) / 0.4)) : 1;
    if (seedShown > 0) {
      const s = seedWhole(b, c, k, 1 + 0.12 * clamp(g));
      els.push(
        group(
          { key: "seed", ...(seedShown < 1 ? { opacity: seedShown } : {}) },
          s.els,
        ),
      );
      pts.push(...s.pts);
    }
  }
  const ground: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -0.04],
    [-soilW, -0.04],
  ];
  els.push(filled(ground, "#8a6a4a", { key: "ground" }));
  frame.push([-soilW, top * k], [soilW, top * k]);
  return {
    els: [group({ key: "seedling" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}

/** How deep a seed is sown, in centimeters: two or three times its size. */
export function depthOf(b: PlantBuild): number {
  // A cactus's seed germinates on the soil, in the light; a rosette's
  // is barely covered (judged, as the cactus's); an epiphyte's on bark.
  if (b.form === "cactus" || b.form === "rosette" || b.form === "epiphyte") {
    return b.seed.length;
  }
  // A pitcher plant's thread of a seed lies on the surface, in the light.
  if (b.form === "vine") {
    return b.seed.width;
  }
  if (b.root.type === "tuber") {
    return PLANTED;
  }
  return b.root.type === "bulb"
    ? b.root.bulb * 2
    : Math.max(b.seed.length * 2.5, 1.5);
}

/** The seedling's height above ground at the end of germination. */
export function seedlingHeight(b: PlantBuild): number {
  return b.root.type === "bulb"
    ? b.root.bulb * 2.5
    : b.root.type === "tuber"
      ? sproutHeight(b)
      : b.seed.length * 7;
}

/** A seed whole: its coat, its hilum, its shine; `swell` as it takes up water. */
function seedWhole(
  b: PlantBuild,
  c: Vec,
  k: number,
  swell = 1,
): { els: Element[]; pts: Vec[] } {
  const sd = b.seed;
  const rx = (sd.length / 2) * k * swell;
  const ry = (sd.width / 2) * k * swell;
  const t = tonesOf(sd.color);
  const els: Element[] = [];
  let outline: Vec[];
  if (b.fruit.type === "acorn") {
    outline = acornOutline(c, rx, ry);
  } else if (b.fruit.type === "achenes") {
    outline = through(
      [
        [c[0] - rx, c[1]],
        [c[0] - rx * 0.3, c[1] + ry],
        [c[0] + rx * 0.7, c[1] + ry * 0.5],
        [c[0] + rx, c[1]],
        [c[0] + rx * 0.7, c[1] - ry * 0.5],
        [c[0] - rx * 0.3, c[1] - ry],
      ],
      6,
      true,
    );
  } else if (b.fruit.type === "pome") {
    // A pip, pointed where it joined its carpel.
    outline = through(
      [
        [c[0] - rx, c[1]],
        [c[0] - rx * 0.5, c[1] + ry * 0.55],
        [c[0] + rx * 0.2, c[1] + ry],
        [c[0] + rx * 0.85, c[1] + ry * 0.6],
        [c[0] + rx, c[1]],
        [c[0] + rx * 0.85, c[1] - ry * 0.6],
        [c[0] + rx * 0.2, c[1] - ry],
        [c[0] - rx * 0.5, c[1] - ry * 0.55],
      ],
      6,
      true,
    );
  } else {
    outline = oval(c, rx, ry, 28);
  }
  els.push(filled(outline, t.base, { key: "coat" }));
  if (sd.stripeColor !== sd.color) {
    const lines = [-0.5, -0.15, 0.2, 0.55].map(
      (y) =>
        [
          [c[0] - rx * 0.75, c[1] + ry * y * 0.9],
          [c[0] + rx * 0.8, c[1] + ry * y * 0.6],
        ] as Vec[],
    );
    els.push(
      path(
        lines.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: sd.stripeColor,
          width: ry * 0.08,
          opacity: 0.75,
          key: "stripes",
        },
      ),
    );
  }
  if (b.fruit.type === "acorn") {
    // The pale scar where it sat in its cup, and the point at its tip.
    els.push(
      filled(
        oval([c[0] - rx * 0.96, c[1]], rx * 0.07, ry * 0.62, 16),
        toned(sd.inner, -0.1),
        { key: "hilum" },
      ),
    );
    els.push(
      filled(
        oval([c[0] + rx * 0.99, c[1]], rx * 0.03, ry * 0.07, 8),
        toned(sd.color, -0.3),
      ),
    );
  } else if (sd.hilum > 0) {
    els.push(
      filled(
        oval([c[0] - rx * 0.92, c[1]], ry * 0.08, sd.hilum * k * 0.5, 10),
        toned(sd.color, -0.2),
        { key: "hilum" },
      ),
    );
  }
  els.push(
    filled(
      b.fruit.type === "pome"
        ? oval([c[0] + rx * 0.2, c[1] + ry * 0.45], rx * 0.4, ry * 0.2, 12)
        : oval(
            [c[0] - rx * 0.25, c[1] + ry * 0.4],
            rx * 0.4,
            ry * 0.22,
            12,
            -0.2,
          ),
      t.lit,
      { opacity: 0.6 },
    ),
  );
  return { els, pts: hullOf(outline) };
}

/** A fruit that flies, whole: the achene, its beak, its parachute. */
function drawFruitClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  // A strawberry's achene carries neither beak nor parachute.
  const k =
    b.flower.type === "ligulate"
      ? SIZE / (fr.length + fr.beak + fr.pappus)
      : SIZE / fr.length;
  const d = drawFlier(b, [0, 0], k);
  return {
    els: [group({ key: "fruit" }, d.els)],
    pts: d.pts,
    anchors: d.anchors,
  };
}

/** An organ up close; `growing` when its seed is given `grow`. */
export function drawOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
  growing: boolean,
  ctx?: RenderContext,
): Whole {
  if (organ === "stoma") {
    return drawStoma(b.leaf.color, st.climb?.open ?? 1);
  }
  if (floats(b)) {
    return drawFloatingOrgan(organ, b, st);
  }
  if (b.form === "rosette") {
    return drawRosetteOrgan(organ, b, st, growing);
  }
  if (b.form === "epiphyte") {
    return drawEpiphyteOrgan(organ, b, st, growing);
  }
  if (b.form === "vine") {
    return drawVineOrgan(organ, b, st, growing);
  }
  if (b.form === "pseudostem") {
    return drawPseudostemOrgan(organ, b, st);
  }
  if (b.form === "kelp") {
    return drawKelpOrgan(organ, b, st, growing);
  }
  if (b.form === "aquatic" && organ !== "leaf") {
    // Its stem is its rhizome: an organ up close is on its own stalk.
    b = stalked(b);
  }
  switch (organ) {
    case "leaf":
      return b.form === "fern"
        ? drawFrondFlat(b)
        : b.form === "grass"
          ? drawGrassLeaf(b)
          : b.form === "moss"
            ? drawMossLeaf(b)
            : b.form === "cactus"
              ? drawAreole(b)
              : b.leaf.kind === "trap"
                ? drawTrapClose(b, st)
                : b.leaf.kind === "needle"
                  ? drawNeedles(b)
                  : b.form === "aquatic"
                    ? drawPadClose(b)
                    : drawLeaf(b, st, b.deciduous);
    case "flower":
      if (b.flower.type === "cucurbit") {
        return drawCucurbitClose(b, st.pollen ?? 0, st.scent ?? 0);
      }
      if (b.flower.type === "cone") {
        return drawConeFlowers(b);
      }
      if (b.form === "grass" && b.flower.inflorescence !== "tassel") {
        return drawSpikeletClose(b, st.open);
      }
      return b.form === "grass"
        ? drawGrassFlower(b, st.open)
        : b.form === "cactus"
          ? drawCactusFlower(b, st.open)
          : drawFlower(b, st, ctx);
    case "fruit":
      if (b.fruit.type === "cone") {
        return drawConeClose(b, growing ? clamp(st.grow, 0, 3) : 3);
      }
      if (b.fruit.type === "grain") {
        return drawHeadClose(b);
      }
      if (b.flower.type === "ligulate") {
        return drawClock(b, st.scatter ?? 0);
      }
      return b.form === "grass"
        ? drawEarClose(b)
        : b.form === "cactus"
          ? drawCactusFruit(b)
          : drawFruit(b);
    case "seed":
      if (b.seed.wing > 0 && !growing) {
        return drawWingedSeed(b);
      }
      if (b.form === "cactus" && growing) {
        return drawCactusEarly(b, clamp(st.grow, 0, 3));
      }
      if (b.form === "grass") {
        return growing
          ? drawGrassEarly(b, clamp(st.grow, 0, 3), depthOf(b))
          : b.seed.crease || b.seed.hulled
            ? drawCerealGrain(b)
            : drawGrain(b);
      }
      if (b.root.type === "tuber" && growing) {
        return drawTuberEarly(b, st.grow);
      }
      if (b.fruit.pappus > 0 && !growing) {
        return drawFruitClose(b);
      }
      return drawSeed(b, st, growing);
    case "tuber":
      return drawTuberClose(b);
    case "apex":
      return shootTipSection(b, st.light, st.prune ?? null);
    case "spores":
      if (b.form === "moss") {
        return growing
          ? drawMossEarly(b, clamp(st.grow, 0, 3))
          : drawCapsulesClose(b);
      }
      return growing
        ? drawFernEarly(b, clamp(st.grow, 0, 3))
        : drawSoriClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

/** The organ a plant's first stages grow from: a seed, or a spore. */
export function earlyOrgan(b: PlantBuild): Organ {
  // A kelp's start is a zoospore, from the sori on its sporophylls.
  return b.form === "fern" || b.form === "moss" || b.form === "kelp"
    ? "spores"
    : "seed";
}

/** The box of an organ up close: the open flower's, the grown seedling's. */
export function organBounds(
  organ: Organ,
  b: PlantBuild,
  growing: boolean,
): [number, number, number, number] {
  const st: PlantState = {
    grow: 3,
    open: 1,
    wilt: 0,
    bend: 0,
    swing: 0,
    day: 0,
    year: 0,
    light: null,
    catch: null,
  };
  const pts = [...drawOrgan(organ, b, st, growing).pts];
  if (organ === "flower") {
    pts.push(...drawOrgan(organ, b, { ...st, open: 0 }, growing).pts);
  }
  if (organ === "leaf" && b.leaf.kind === "trap") {
    // A trap shut and sealed, and the prey on it while it is set.
    for (const c of [0, 1, 3, 4, 6]) {
      pts.push(...drawOrgan(organ, b, { ...st, catch: c }, growing).pts);
    }
  }
  if (organ === "apex") {
    // Bent toward a light from either side, and pruned, its tip lifted
    // away and its side bud grown out.
    for (const light of [-1, 1]) {
      pts.push(...drawOrgan(organ, b, { ...st, light }, growing).pts);
    }
    for (const prune of [0, 0.5, 2]) {
      pts.push(...drawOrgan(organ, b, { ...st, prune }, growing).pts);
    }
  }
  if (organ === "fruit" && b.flower.type === "ligulate") {
    // Its fruits on the wind, at each count and between.
    for (const s of [1, 1.5, 2, 2.5, 3, 4]) {
      pts.push(...drawOrgan(organ, b, { ...st, scatter: s }, growing).pts);
    }
  }
  if (
    (organ === "seed" ||
      organ === "spores" ||
      (organ === "fruit" && b.fruit.type === "cone")) &&
    growing
  ) {
    for (const g of [0, 1, 2]) {
      pts.push(...drawOrgan(organ, b, { ...st, grow: g }, growing).pts);
    }
  }
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05];
}
