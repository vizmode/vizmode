/**
 * A frog opened from below, on its back, as a dissection opens it: what
 * Anuran's `section` draws (notebooks/assets.md, "A frog cut open"). The
 * skin and the muscle under it are turned back to the sides, and the
 * organs lie as they are found: the heart at the front, over the top of
 * the liver, three brown lobes; the lungs beside and behind them; the
 * stomach curving out from under the liver on the frog's left, into the
 * small intestine's coils, the spleen in their folds; the large
 * intestine down the middle to the cloaca, with the bladder at its end;
 * and against the back, the kidneys, each with a testis and a spray of
 * fat bodies at its front.
 *
 * It faces right on its back, so its left side is the lower one. Every
 * place is a share of the trunk's length and width, so it fits any
 * build.
 */

import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { along, organs } from "./organs.ts";
import * as P from "./path.ts";

/** The body the cut is laid out in: its middle, and its half length and width. */
export interface Trunk {
  /** A point by its place along the body (1 the chest's front, -1 the vent) and across it (1 the frog's right, -1 its left). */
  readonly at: (along: number, across: number) => Vec;
  /** The body's length and width, for the organs' thickness. */
  readonly size: number;
  /** The skin's color underneath, at the edge of what is turned back. */
  readonly skin: string;
}

/** The tissues' own colors, the same in both themes. */
const TISSUE = {
  muscle: "#e6b8a6",
  cavity: "#f3dfd2",
  spine: "#e2d6b8",
  heart: "#a3262c",
  atrium: "#7e2d4c",
  vessel: "#c8434a",
  liver: "#7d4730",
  liverLit: "#8f553a",
  gall: "#5c8f3e",
  lung: "#e58f94",
  lungPit: "#cf6f78",
  stomach: "#e3b79c",
  gut: "#e8a98f",
  gutEdge: "#c57f68",
  colon: "#b98a6c",
  cloaca: "#95664c",
  spleen: "#7b2030",
  kidney: "#8c3438",
  testis: "#f1e4b4",
  fat: "#f2a93b",
  bladder: "#e9dcc6",
  mesentery: "#f1cdbd",
} as const;

/** What the cut draws over the body, from the skin in. */
export function frogCut(t: Trunk): Element[] {
  const { at, size } = t;
  const { blob, tube } = organs(at, size);

  // The skin and muscle turned back and pinned, a narrow flap to each
  // side, so the cavity is most of the trunk.
  const flap = (s: 1 | -1, wide: number, fill: string): Element =>
    blob(
      s === 1 ? "right" : "left",
      [
        [0.86, 0.3 * s],
        [0.8 + 0.12 * (wide - 1), 1.08 * wide * s],
        [0.36, 1.2 * wide * s],
        [-0.14, 1.19 * wide * s],
        [-0.62 - 0.12 * (wide - 1), 1.08 * wide * s],
        [-0.82, 0.3 * s],
      ],
      fill,
    );
  const out: Element[] = [
    group({ key: "skin" }, [flap(1, 1.1, t.skin), flap(-1, 1.1, t.skin)]),
    group({ key: "muscle" }, [
      flap(1, 1, TISSUE.muscle),
      flap(-1, 1, TISSUE.muscle),
    ]),
    blob(
      "bodyCavity",
      [
        [0.92, 0],
        [0.82, 0.55],
        [0.4, 0.92],
        [-0.15, 0.9],
        [-0.6, 0.66],
        [-0.9, 0],
        [-0.6, -0.66],
        [-0.15, -0.9],
        [0.4, -0.92],
        [0.82, -0.55],
      ],
      TISSUE.cavity,
    ),
    tube(
      "spine",
      [
        [0.75, 0],
        [0, 0],
        [-0.8, 0],
      ],
      0.035,
      TISSUE.spine,
    ),
  ];

  // Against the back: the kidneys, the testes at their fronts, and the
  // fat bodies' fingers.
  for (const s of [1, -1] as const) {
    const tag = s === 1 ? "" : "2";
    out.push(
      group(
        { key: `fatBody${tag}` },
        [0.6, 0.72, 0.84, 0.95].map((c, i) =>
          tube(
            `finger${i}`,
            [
              [-0.2, 0.2 * s],
              [-0.28 + 0.04 * i, 0.5 * c * s + 0.1 * s],
              [-0.62 + 0.14 * i, (0.6 + 0.09 * i) * s],
            ],
            (u) => 0.036 * (1 - 0.4 * u),
            TISSUE.fat,
          ),
        ),
      ),
      blob(
        `kidney${tag}`,
        [
          [-0.2, 0.2 * s],
          [-0.3, 0.36 * s],
          [-0.5, 0.36 * s],
          [-0.68, 0.22 * s],
          [-0.5, 0.14 * s],
          [-0.3, 0.12 * s],
        ],
        TISSUE.kidney,
      ),
      blob(
        `testis${tag}`,
        [
          [-0.14, 0.24 * s],
          [-0.22, 0.34 * s],
          [-0.3, 0.26 * s],
          [-0.22, 0.17 * s],
        ],
        TISSUE.testis,
      ),
    );
  }

  // The lungs, beside and behind the heart and the liver.
  out.push(
    group(
      { key: "lungs" },
      ([1, -1] as const).map((s) =>
        group({ key: s === 1 ? "lung" : "lung2" }, [
          blob(
            "sac",
            [
              [0.72, 0.4 * s],
              [0.66, 0.74 * s],
              [0.36, 0.95 * s],
              [0.08, 0.84 * s],
              [0.16, 0.6 * s],
              [0.46, 0.42 * s],
            ],
            TISSUE.lung,
          ),
          path(
            [
              [0.6, 0.66],
              [0.5, 0.76],
              [0.38, 0.84],
              [0.26, 0.82],
              [0.44, 0.7],
              [0.3, 0.72],
              [0.16, 0.76],
            ].flatMap(([a, c]) => {
              const [x, y] = at(a!, c! * s);
              return P.ellipse(x, y, 0.016 * size, 0.013 * size);
            }),
            { key: "air", fill: TISSUE.lungPit, stroke: null },
          ),
        ]),
      ),
    ),
  );

  // The gut: the stomach on the left, then the small intestine, its
  // first stretch straight and the rest in coils held by the mesentery,
  // the spleen in its folds, and the large intestine down the middle.
  out.push(
    blob(
      "mesentery",
      [
        [-0.04, 0.1],
        [-0.06, 0.5],
        [-0.3, 0.62],
        [-0.5, 0.36],
        [-0.46, 0],
        [-0.24, -0.16],
      ],
      TISSUE.mesentery,
    ),
    tube(
      "largeIntestine",
      [
        [-0.42, 0.12],
        [-0.56, 0.02],
        [-0.72, 0],
        [-0.88, 0],
      ],
      (u) => lerp(0.085, 0.06, u),
      TISSUE.colon,
    ),
  );
  const coil: (readonly [number, number])[] = [
    [-0.1, -0.2],
    [0.0, 0.08],
    [-0.02, 0.46],
    [-0.14, 0.66],
    [-0.24, 0.5],
    [-0.12, 0.2],
    [-0.2, 0.06],
    [-0.3, 0.26],
    [-0.36, 0.56],
    [-0.48, 0.5],
    [-0.4, 0.22],
    [-0.42, 0.1],
  ];
  const dense = along(
    coil.map(([a, c]) => at(a, c)),
    90,
  );
  out.push(
    group({ key: "smallIntestine" }, [
      path(P.polyline(ribbon(dense, 0.062 * size), true), {
        key: "under",
        fill: TISSUE.gutEdge,
        stroke: null,
      }),
      path(P.polyline(ribbon(dense, 0.044 * size), true), {
        key: "coils",
        fill: TISSUE.gut,
        stroke: null,
      }),
    ]),
    tube(
      "stomach",
      [
        [0.5, -0.12],
        [0.34, -0.5],
        [0.12, -0.68],
        [-0.08, -0.52],
        [-0.1, -0.2],
      ],
      (u) => 0.05 + 0.11 * libm.sin(Math.PI * Math.min(1, 0.1 + 0.95 * u)),
      TISSUE.stomach,
    ),
    blob(
      "spleen",
      [
        [-0.2, -0.02],
        [-0.25, 0.06],
        [-0.31, 0.0],
        [-0.25, -0.08],
      ],
      TISSUE.spleen,
    ),
    blob(
      "cloaca",
      [
        [-0.84, 0.07],
        [-0.96, 0.05],
        [-0.96, -0.05],
        [-0.84, -0.07],
      ],
      TISSUE.cloaca,
    ),
    group({ key: "bladder" }, [
      blob(
        "sac",
        [
          [-0.64, 0.02],
          [-0.67, 0.24],
          [-0.78, 0.26],
          [-0.82, 0.04],
          [-0.78, -0.26],
          [-0.67, -0.24],
        ],
        TISSUE.bladder,
      ),
    ]),
  );

  // The liver's three lobes, the right one and the left's two, with the
  // gall bladder between them.
  out.push(
    group({ key: "liver" }, [
      blob(
        "leftPosterior",
        [
          [0.44, -0.12],
          [0.36, -0.52],
          [0.16, -0.5],
          [0.1, -0.2],
          [0.24, -0.02],
        ],
        TISSUE.liver,
      ),
      blob(
        "leftAnterior",
        [
          [0.6, -0.08],
          [0.58, -0.42],
          [0.44, -0.52],
          [0.32, -0.34],
          [0.36, -0.06],
        ],
        TISSUE.liverLit,
      ),
      blob(
        "right",
        [
          [0.6, 0.1],
          [0.58, 0.48],
          [0.38, 0.66],
          [0.14, 0.56],
          [0.06, 0.26],
          [0.26, 0.04],
        ],
        TISSUE.liver,
      ),
    ]),
    blob(
      "gallBladder",
      [
        [0.24, 0.02],
        [0.17, 0.09],
        [0.1, 0.03],
        [0.16, -0.05],
      ],
      TISSUE.gall,
    ),
  );

  // The heart: a triangle, its two atria at the front and the one
  // ventricle's point toward the liver; the conus arteriosus leaves it
  // and parts to each side.
  out.push(
    group({ key: "heart" }, [
      blob(
        "atrium",
        [
          [0.82, 0.02],
          [0.8, 0.2],
          [0.7, 0.24],
          [0.66, 0.02],
        ],
        TISSUE.atrium,
      ),
      blob(
        "atrium2",
        [
          [0.82, -0.02],
          [0.8, -0.2],
          [0.7, -0.24],
          [0.66, -0.02],
        ],
        TISSUE.atrium,
      ),
      blob(
        "ventricle",
        [
          [0.73, 0],
          [0.69, 0.2],
          [0.58, 0.12],
          [0.48, 0],
          [0.58, -0.12],
          [0.69, -0.2],
        ],
        TISSUE.heart,
      ),
      tube(
        "conusArteriosus",
        [
          [0.66, 0.06],
          [0.76, 0.02],
          [0.88, 0],
        ],
        0.035,
        TISSUE.vessel,
      ),
      ...([1, -1] as const).map((s) =>
        tube(
          s === 1 ? "arch" : "arch2",
          [
            [0.86, 0],
            [0.92, 0.12 * s],
            [0.9, 0.3 * s],
          ],
          0.022,
          TISSUE.vessel,
        ),
      ),
    ]),
  );
  return out;
}
