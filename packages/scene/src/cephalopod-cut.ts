/**
 * A squid's mantle opened from below, as a dissection opens it: what
 * Cephalopod's `section` draws of a squid (notebooks/assets.md, "A squid
 * cut open"). The mantle is slit along its underside and spread, and the
 * organs lie as they are found: the long digestive gland down the middle
 * from the head, the rectum over it with the ink sac beside it, the two
 * feathery gills at the sides with a heart at the base of each and the
 * third heart between them, the stomach on the right and the larger
 * cecum on the left behind them, the testis at the back, and the pen
 * along the back wall under them all.
 *
 * The squid lies on its back facing right, so its left side is the lower
 * one. Every place is a share of the mantle's length and width.
 */

import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import { organs } from "./organs.ts";
import * as P from "./path.ts";

/** The mantle the cut is laid out in. */
export interface Mantle {
  /** A point by its place along the mantle (1 its opening, -1 its tip) and across it (1 its right edge whole, -1 its left). */
  readonly at: (along: number, across: number) => Vec;
  /** The mantle's width whole, for the organs' thickness. */
  readonly size: number;
  readonly skin: string;
}

/** How far out the opened mantle's edges lie, in half widths of it whole. */
export const SPREAD = 2.5;

/** The tissues' own colors, the same in both themes. */
const TISSUE = {
  mantle: "#f1dfd6",
  pen: "#c9a75e",
  penLit: "#dcc283",
  retractor: "#ffffff",
  digestive: "#d9c49c",
  rectum: "#c98f6e",
  ink: "#22252c",
  sheen: "#7d8b9c",
  gill: "#dd8c8c",
  gillStem: "#b65460",
  heart: "#a3262c",
  branchial: "#7e2d4c",
  renal: "#b9a3c4",
  stomach: "#d58f72",
  cecum: "#e8b98f",
  testis: "#fbf7ea",
} as const;

/** What the cut draws over the body, from the skin in. */
export function squidCut(t: Mantle): Element[] {
  const { at, size } = t;
  const { blob, tube } = organs(at, size);
  const spread = (k: number): (readonly [number, number])[] => {
    const side: (readonly [number, number])[] = [
      [1, 0.7 * k],
      [0.94, 0.94 * k],
      [0.5, k],
      [0, 0.92 * k],
      [-0.45, 0.6 * k],
      [-0.75, 0.28 * k],
      [-0.93, 0.09 * k],
    ];
    return [...side, ...side.toReversed().map(([a, c]) => [a, -c] as const)];
  };
  const out: Element[] = [
    blob("mantleWall", spread(SPREAD), t.skin),
    blob(
      "mantleCavity",
      spread(SPREAD * 0.9).map(([a, c]) => [a * 0.985, c] as const),
      TISSUE.mantle,
    ),
    // The pen, a feather along the back, its broad vane behind.
    group({ key: "pen" }, [
      blob(
        "vane",
        [
          [0.1, 0.06],
          [-0.3, 0.46],
          [-0.62, 0.44],
          [-0.9, 0.04],
          [-0.9, -0.04],
          [-0.62, -0.44],
          [-0.3, -0.46],
          [0.1, -0.06],
        ],
        TISSUE.penLit,
      ),
      tube(
        "shaft",
        [
          [0.98, 0],
          [0, 0],
          [-0.9, 0],
        ],
        (u) => 0.09 * (1 - 0.6 * u),
        TISSUE.pen,
      ),
    ]),
    blob(
      "testis",
      [
        [-0.36, 0.02],
        [-0.46, 0.26],
        [-0.64, 0.22],
        [-0.8, 0],
        [-0.64, -0.22],
        [-0.46, -0.26],
      ],
      TISSUE.testis,
    ),
    // The cords that draw the funnel in.
    group(
      { key: "funnelRetractor" },
      ([1, -1] as const).map((s) =>
        tube(
          s === 1 ? "right" : "left",
          [
            [0.94, 0.42 * s],
            [0.55, 0.62 * s],
            [0.2, 0.74 * s],
          ],
          (u) => 0.1 * (1 - 0.45 * u),
          TISSUE.retractor,
        ),
      ),
    ),
    blob(
      "digestiveGland",
      [
        [0.97, 0.3],
        [0.6, 0.46],
        [0.22, 0.4],
        [0.06, 0.1],
        [0.06, -0.1],
        [0.22, -0.4],
        [0.6, -0.46],
        [0.97, -0.3],
      ],
      TISSUE.digestive,
    ),
  ];

  // The gills: each a plume of lamellae on a stem, its base behind.
  out.push(
    group(
      { key: "gills" },
      ([1, -1] as const).map((s) => {
        const stem = (u: number): readonly [number, number] => [
          0.02 + 0.56 * u,
          (0.95 + 0.62 * libm.sin(Math.PI * Math.min(1, 0.12 + 0.75 * u))) * s,
        ];
        const plume: P.Path[] = [];
        for (let i = 1; i <= 18; i++) {
          const u = i / 18.5;
          const [a, c] = stem(u);
          const long = 0.42 * libm.sin(Math.PI * Math.min(1, 0.16 + 0.82 * u));
          for (const way of [1, -1] as const) {
            plume.push(P.polyline([at(a, c), at(a + 0.035, c + way * long)]));
          }
        }
        return group({ key: s === 1 ? "gill" : "gill2" }, [
          path(plume.flat(), {
            key: "lamellae",
            color: TISSUE.gill,
            width: 0.055 * size,
            cap: "round",
            fill: null,
          }),
          tube(
            "stem",
            [0, 0.25, 0.5, 0.75, 1].map(stem),
            (u) => 0.07 * (1 - 0.6 * u),
            TISSUE.gillStem,
          ),
        ]);
      }),
    ),
  );

  out.push(
    // The stomach on the right, and the cecum it opens into on the left.
    blob(
      "cecum",
      [
        [-0.08, 0.06],
        [-0.1, -0.36],
        [-0.3, -0.52],
        [-0.54, -0.3],
        [-0.46, 0.02],
        [-0.24, 0.12],
      ],
      TISSUE.cecum,
    ),
    blob(
      "stomach",
      [
        [-0.06, 0.2],
        [-0.1, 0.52],
        [-0.24, 0.56],
        [-0.36, 0.34],
        [-0.26, 0.1],
        [-0.12, 0.06],
      ],
      TISSUE.stomach,
    ),
  );
  for (const s of [1, -1] as const) {
    const tag = s === 1 ? "" : "2";
    out.push(
      blob(
        `renalSac${tag}`,
        [
          [0.26, 0.06 * s],
          [0.24, 0.32 * s],
          [0.12, 0.38 * s],
          [0.06, 0.08 * s],
        ],
        TISSUE.renal,
      ),
      // From each gill's heart its vessel runs out to the gill.
      blob(
        `branchialHeart${tag}`,
        [
          [0.08, 0.72 * s],
          [0.04, 0.98 * s],
          [-0.05, 0.92 * s],
          [-0.04, 0.66 * s],
        ],
        TISSUE.branchial,
      ),
    );
  }
  out.push(
    group({ key: "systemicHeart" }, [
      tube(
        "vessels",
        [
          [0.05, 0.86],
          [0.02, 0.4],
          [0.01, 0],
          [0.02, -0.4],
          [0.05, -0.86],
        ],
        0.07,
        TISSUE.heart,
      ),
      blob(
        "ventricle",
        [
          [0.1, 0],
          [0.04, 0.26],
          [-0.06, 0.14],
          [-0.1, 0],
          [-0.06, -0.14],
          [0.04, -0.26],
        ],
        TISSUE.heart,
      ),
    ]),
    // The rectum up the middle to the anus, near the funnel, and the ink
    // sac beside it, which empties there too.
    tube(
      "rectum",
      [
        [0.14, 0.02],
        [0.45, 0.06],
        [0.76, 0.02],
      ],
      0.1,
      TISSUE.rectum,
    ),
    group({ key: "inkSac" }, [
      tube(
        "sac",
        [
          [0.28, -0.14],
          [0.46, -0.18],
          [0.6, -0.1],
          [0.76, -0.04],
        ],
        (u) => 0.03 + 0.2 * libm.pow(1 - u, 0.7) * Math.min(1, 0.45 + 3 * u),
        TISSUE.ink,
      ),
      tube(
        "sheen",
        [
          [0.34, -0.2],
          [0.44, -0.23],
          [0.52, -0.19],
        ],
        0.03,
        TISSUE.sheen,
      ),
    ]),
    tube(
      "anus",
      [
        [0.75, 0.02],
        [0.79, 0.01],
      ],
      0.13,
      mix(TISSUE.rectum, "#5a2d20", 0.45),
    ),
  );
  return out;
}
