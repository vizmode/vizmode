/**
 * SeaOtter: a sea otter afloat on its back, cracking a mussel on a stone
 * on its chest, from the side (notebooks/assets.md, "A sea otter cracks
 * a shell"). On its back its belly and chest are up, its head is bent up
 * out of the water to face its chest, its short forelegs hold its food,
 * and its long, flat, webbed hind feet lie up at the surface.
 *
 * - `crack` takes the whole of it, 0 to 1: the mussel held in both
 *   forepaws is brought down on the stone, its seam to the stone, again
 *   and again, cracking a little more at each blow, until its shell is
 *   broken open, and then lifted to the mouth. A true one takes about 35
 *   blows; the drawing shows six.
 *
 * x is along it, its head to the right facing right; y is up, the
 * water's surface at 0.
 */

import { mirrored } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  add,
  darker,
  dots,
  facets,
  lighter,
  mid,
  ramp,
  ribbon,
  soft,
  strokes,
} from "./cell-geom.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { turning } from "./posing.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE = {
  body: "#5f4535",
  head: "#b79d80",
  feet: "#4a352a",
  nose: "#2a1f1b",
  whiskers: "#a8977f",
  stone: "#8d9196",
  mussel: "#3d4763",
  flesh: "#e0934f",
  water: "#4f93b5",
} as const;
export type OtterColors = Readonly<Record<keyof typeof PALETTE, string>>;

export interface OtterBuild {
  readonly crack: number;
  readonly water: boolean;
  readonly facing: "right" | "left";
  readonly colors: OtterColors;
  readonly outline?: string;
  readonly squash: number;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
  readonly pts: Vec[];
}

// ----- What is judged --------------------------------------------------------------
//
// Its sources give its build, its colors, that it floats on its back,
// the stone on its chest, how it holds a mussel and strikes it, and how
// many blows it takes. The shapes, how high it lifts the mussel, and how
// few of the blows are shown are judged, and the notebook says so.

/** How many blows are drawn, and when the last one lands. */
export const BLOWS = 6;
const LANDED = 0.72;
/** When the broken mussel is at the mouth. */
const EATEN = 0.94;
/** How high the mussel is lifted between blows. */
const LIFT = 0.085;

const BODY: readonly Vec[] = [
  [-0.64, -0.03],
  [-0.5, 0.075],
  [-0.24, 0.145],
  [0.08, 0.165],
  [0.36, 0.155],
  [0.54, 0.152],
  [0.66, 0.13],
  [0.75, 0.03],
  [0.69, -0.1],
  [0.5, -0.18],
  [0.22, -0.225],
  [-0.12, -0.22],
  [-0.4, -0.17],
  [-0.58, -0.1],
];
/** The paler fur of its chest and throat, in two steps. */
const CHEST: readonly (readonly Vec[])[] = [
  [
    [0.28, 0.158],
    [0.42, 0.155],
    [0.54, 0.152],
    [0.66, 0.13],
    [0.75, 0.03],
    [0.69, -0.07],
    [0.56, -0.06],
    [0.4, 0.02],
  ],
  [
    [0.42, 0.155],
    [0.54, 0.152],
    [0.66, 0.13],
    [0.75, 0.03],
    [0.7, -0.04],
    [0.6, -0.01],
    [0.5, 0.06],
  ],
];
const HEAD: readonly Vec[] = [
  [0.72, 0.02],
  [0.83, 0.05],
  [0.9, 0.15],
  [0.895, 0.27],
  [0.82, 0.355],
  [0.71, 0.365],
  [0.63, 0.32],
  [0.565, 0.265],
  [0.535, 0.215],
  [0.55, 0.165],
  [0.61, 0.13],
  [0.65, 0.07],
];
const EAR: readonly Vec[] = [
  [0.855, 0.285],
  [0.888, 0.305],
  [0.895, 0.262],
  [0.872, 0.235],
  [0.85, 0.25],
];
/** A hind foot along x from its ankle at 0 to its longest toe at 1, webbed between its toes. */
const FOOT: readonly Vec[] = [
  [0, 0.1],
  [0.3, 0.2],
  [0.62, 0.31],
  [0.82, 0.33],
  [0.84, 0.22],
  [0.93, 0.18],
  [0.9, 0.08],
  [0.98, 0.0],
  [0.93, -0.08],
  [1.0, -0.2],
  [0.92, -0.28],
  [0.6, -0.2],
  [0.3, -0.12],
  [0, -0.1],
];
const TOES: readonly (readonly Vec[])[] = [
  [
    [0.3, 0.13],
    [0.79, 0.27],
  ],
  [
    [0.3, 0.06],
    [0.88, 0.15],
  ],
  [
    [0.3, 0],
    [0.92, 0],
  ],
  [
    [0.3, -0.06],
    [0.93, -0.18],
  ],
];
/** A mussel broadside on, its seam down and its hinge up, from its middle, 1 high. */
const MUSSEL: readonly Vec[] = [
  [-0.12, 0.5],
  [0.12, 0.46],
  [0.3, 0.2],
  [0.34, -0.12],
  [0.22, -0.4],
  [0, -0.5],
  [-0.22, -0.4],
  [-0.32, -0.1],
  [-0.26, 0.25],
];
/** How its near valve cracks, blow by blow, and the hole the last one leaves. */
const CRACKS: readonly (readonly Vec[])[] = [
  [
    [0, -0.48],
    [0.03, -0.32],
    [-0.04, -0.2],
  ],
  [
    [-0.04, -0.2],
    [-0.17, -0.1],
    [-0.28, -0.08],
  ],
  [
    [-0.04, -0.2],
    [0.08, -0.06],
    [0.2, -0.04],
  ],
  [
    [0.08, -0.06],
    [0.05, 0.1],
    [0.12, 0.22],
  ],
  [
    [0.2, -0.04],
    [0.28, -0.1],
    [0.33, -0.12],
  ],
];
const HOLE: readonly Vec[] = [
  [0, -0.5],
  [0.22, -0.4],
  [0.33, -0.14],
  [0.2, -0.04],
  [0.08, 0.04],
  [-0.06, -0.06],
  [-0.17, -0.08],
  [-0.3, -0.1],
  [-0.22, -0.4],
];

const STONE: Vec = [0.24, 0.2];
const HIGH = 0.15;

const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const rot = ([x, y]: Vec, deg: number): Vec => {
  const c = libm.cos(deg * DEG);
  const s = libm.sin(deg * DEG);
  return [x * c - y * s, x * s + y * c];
};

/** Where the mussel is: lifted and brought down, then taken to the mouth. */
function musselAt(crack: number): {
  at: Vec;
  tilt: number;
  blows: number;
  eat: number;
} {
  const k = Math.min(1, crack / LANDED) * (BLOWS - 0.5) + 0.5;
  // Lifted at 0.5, 1.5, …; on the stone at each whole number: quick down, slower up.
  const phase = k - Math.floor(k);
  const high =
    phase < 0.5
      ? smoothstep(phase / 0.5)
      : 1 - libm.pow((phase - 0.5) / 0.5, 2);
  const on = k >= BLOWS ? 0 : high;
  const rest: Vec = [STONE[0], STONE[1] + 0.042 + HIGH / 2];
  const struck: Vec = [rest[0] + 0.025 * on, rest[1] + LIFT * on];
  const eat = smoothstep(ramp(crack, LANDED + 0.06, EATEN));
  const mouth: Vec = [0.487, 0.225];
  const over = 0.05 * libm.sin(Math.PI * eat);
  return {
    at: [lerp(struck[0], mouth[0], eat), lerp(struck[1], mouth[1], eat) + over],
    tilt: lerp(-6 * on, 62, eat),
    blows: Math.floor(k + 1e-9),
    eat,
  };
}

export function drawOtter(b: OtterBuild): Drawing {
  const c = b.colors;
  const m = musselAt(b.crack);
  const place = (q: Vec): Vec => add(m.at, rot(times(q, HIGH), m.tilt));
  const broken = m.blows >= BLOWS;

  // Both forelegs, from the chest to the mussel, a paw on each flat side.
  const arm = (shoulder: Vec, paw: Vec, bow: number): Vec[][] => {
    const half = mid(shoulder, paw, 0.5);
    // At the mouth the elbow drops toward the stone, clear of the mussel.
    const elbow: Vec = [
      half[0] + lerp(0.03, -0.1, m.eat),
      half[1] + lerp(bow, -0.005, m.eat),
    ];
    return [ribbon([shoulder, elbow, paw], (u) => lerp(0.058, 0.034, u))];
  };
  const nearPaw = place([0.1, lerp(0.22, 0.42, m.eat)]);
  const farPaw = place([0.2, 0.3]);
  const near = arm([0.5, 0.06], nearPaw, 0.055);
  const far = arm([0.47, 0.12], farPaw, 0.06);
  const pawOf = (p: Vec): Vec[] =>
    [
      [-0.055, 0.005],
      [-0.045, 0.038],
      [0, 0.045],
      [0.045, 0.03],
      [0.045, -0.025],
      [0, -0.04],
      [-0.045, -0.03],
    ].map((q) => add(p, rot([q[0]!, q[1]!], m.tilt * 0.4)));
  const fingers = [-0.02, 0.0, 0.02].map((dy): Vec[] => [
    add(nearPaw, rot([-0.048, dy], m.tilt * 0.4)),
    add(nearPaw, rot([-0.022, dy], m.tilt * 0.4)),
  ]);

  // Its hind feet, up at the surface, and its tail along it.
  const foot = (ankle: Vec, long: number, tilt: number) => {
    const set = (q: Vec): Vec =>
      add(ankle, rot([q[0] * long, q[1] * long], tilt));
    return { pad: FOOT.map(set), toes: TOES.map((t) => t.map(set)) };
  };
  const legNear = ribbon(
    [
      [-0.44, -0.02],
      [-0.56, 0.06],
      [-0.66, 0.09],
    ],
    (u) => lerp(0.1, 0.04, u),
  );
  const legFar = ribbon(
    [
      [-0.46, 0.02],
      [-0.56, 0.1],
      [-0.63, 0.14],
    ],
    (u) => lerp(0.08, 0.036, u),
  );
  const footNear = foot([-0.65, 0.09], 0.33, 161);
  const footFar = foot([-0.62, 0.14], 0.31, 140);
  const tail = ribbon(
    [
      [-0.55, -0.07],
      [-0.75, -0.1],
      [-0.93, -0.09],
      [-1.04, -0.05],
    ],
    (u) => lerp(0.075, 0.03, u),
  );

  const eye: Vec = [0.668, 0.272];
  const whiskers = [
    [0.572, 0.2, 0.47, 0.165],
    [0.578, 0.19, 0.49, 0.125],
    [0.588, 0.182, 0.525, 0.095],
    [0.57, 0.21, 0.455, 0.205],
  ].map(([x0, y0, x1, y1]): Vec[] => [
    [x0!, y0!],
    [(x0! + x1!) / 2, (y0! + y1!) / 2 + 0.008],
    [x1!, y1!],
  ]);
  const grizzle: [number, number, number][] = [];
  for (let i = 0; i < 34; i++) {
    const u = (i * 0.7549 + 0.2) % 1;
    const v = (i * 0.5698 + 0.5) % 1;
    const x = lerp(-0.5, 0.36, u);
    const half =
      0.17 * Math.sqrt(1 - ((x + 0.05) / 0.62) * ((x + 0.05) / 0.62));
    grizzle.push([x, lerp(-half * 1.05, half * 0.75, v), 0.0055]);
  }

  const stone: Vec[] = [
    [-0.095, -0.03],
    [-0.085, 0.02],
    [-0.04, 0.043],
    [0.03, 0.04],
    [0.085, 0.022],
    [0.1, -0.02],
    [0.05, -0.045],
    [-0.05, -0.045],
  ].map((q) => add(STONE, [q[0]!, q[1]!]));
  const shards: Vec[][] = broken
    ? [
        [
          [0.08, 0.16],
          [0.095, 0.182],
          [0.115, 0.162],
        ],
        [
          [0.345, 0.153],
          [0.362, 0.175],
          [0.38, 0.152],
        ],
      ]
    : [];
  const wave = (y: number): Vec[] =>
    Array.from({ length: 25 }, (_, i): Vec => {
      const x = lerp(-1.16, 1.02, i / 24);
      return [x, y + 0.009 * libm.sin(x * 11)];
    });
  const corner = (at: Vec, from: number): Vec[] =>
    Array.from({ length: 7 }, (_, i) => add(at, rot([0.05, 0], from - i * 15)));
  const pool: Vec[] = [
    ...wave(0),
    ...corner([0.97, -0.3], 0),
    ...corner([-1.11, -0.3], -90),
  ];

  const light = mix(c.body, c.head, 0.45);
  const els: Element[] = [
    ...(b.water
      ? part("water", [
          facets([pool], lighter(c.water, 0.06), { opacity: 0.55 }),
        ])
      : []),
    ...part("tail", [soft([tail], darker(c.body, 0.03))]),
    ...part("hindFootFar", [
      soft([legFar], darker(c.body, 0.06)),
      soft([footFar.pad], darker(c.feet, 0.03), { key: "plate" }),
      strokes(footFar.toes, lighter(c.feet, 0.06), 0.008),
    ]),
    ...part("forelegFar", [
      soft(far, darker(c.body, 0.05)),
      soft([pawOf(farPaw)], darker(c.feet, 0.02)),
    ]),
    ...part("body", [
      soft([BODY], c.body, { key: "plate" }),
      soft([CHEST[0]!], light),
      soft([CHEST[1]!], c.head),
      dots(grizzle, lighter(c.body, 0.2), { opacity: 0.55 }),
    ]),
    ...part("hindFoot", [
      soft([legNear], c.body),
      soft([footNear.pad], c.feet, { key: "plate" }),
      strokes(footNear.toes, lighter(c.feet, 0.1), 0.009),
    ]),
    ...part("head", [
      soft([HEAD], c.head, { key: "plate" }),
      soft([EAR], darker(c.head, 0.1)),
      strokes(
        [
          [
            [0.555, 0.172],
            [0.585, 0.178],
            [0.62, 0.168],
          ],
        ],
        darker(c.head, 0.22),
        0.008,
      ),
    ]),
    ...part("nose", [
      soft(
        [
          [
            [0.53, 0.235],
            [0.556, 0.257],
            [0.575, 0.243],
            [0.558, 0.22],
            [0.535, 0.212],
          ],
        ],
        c.nose,
      ),
    ]),
    ...part("eye", [
      dots([[eye[0], eye[1], 0.02]], c.nose),
      dots([[eye[0] - 0.006, eye[1] + 0.007, 0.006]], "#ffffff", {
        opacity: 0.85,
      }),
    ]),
    ...part("whiskers", [strokes(whiskers, c.whiskers, 0.005)]),
    ...part("stone", [
      soft([stone], c.stone, { key: "plate" }),
      soft(
        [
          [
            [-0.08, 0.01],
            [-0.04, 0.036],
            [0.03, 0.033],
            [0.08, 0.012],
            [0.02, 0.014],
          ].map((q) => add(STONE, [q[0]!, q[1]!])),
        ],
        lighter(c.stone, 0.1),
      ),
    ]),
    ...part("mussel", [
      ...(broken ? [soft([MUSSEL.map(place)], lighter(c.mussel, 0.28))] : []),
      ...(broken
        ? []
        : [soft([MUSSEL.map(place)], c.mussel, { key: "plate" })]),
      ...(broken
        ? [
            soft(
              [
                [
                  [-0.2, -0.16],
                  [0.02, -0.1],
                  [0.22, -0.14],
                  [0.14, -0.36],
                  [-0.02, -0.42],
                  [-0.16, -0.34],
                ].map((q) => place([q[0]!, q[1]!])),
              ],
              c.flesh,
            ),
            facets(
              [
                [
                  ...MUSSEL.slice(0, 3),
                  [0.33, -0.12] as Vec,
                  ...HOLE.slice(3, 8),
                  ...MUSSEL.slice(8),
                ].map(place),
              ],
              c.mussel,
            ),
          ]
        : []),
      strokes(
        [
          [
            [-0.16, 0.3],
            [0.04, 0.26],
            [0.2, 0.12],
          ],
          [
            [-0.22, 0.12],
            [0.02, 0.1],
            [0.24, -0.02],
          ],
        ].map((l) => l.map((q) => place([q[0]!, q[1]!]))),
        lighter(c.mussel, 0.14),
        0.005,
      ),
      ...(broken || m.blows < 1
        ? []
        : [
            strokes(
              CRACKS.slice(0, m.blows).map((l) => l.map(place)),
              lighter(c.mussel, 0.45),
              0.006,
            ),
          ]),
      ...(shards.length > 0 ? [facets(shards, c.mussel)] : []),
    ]),
    ...part("foreleg", [
      soft(near, c.body, { key: "plate" }),
      soft([pawOf(nearPaw)], c.feet),
      strokes(fingers, lighter(c.feet, 0.12), 0.006),
    ]),
    ...(b.water
      ? part("surface", [
          facets([pool], c.water, { opacity: 0.38 }),
          strokes([wave(0)], lighter(c.water, 0.2), 0.011, { opacity: 0.8 }),
        ])
      : []),
  ];
  return {
    els,
    anchors: {
      body: [-0.1, 0.04],
      belly: [-0.2, 0.14],
      chest: [0.36, 0.15],
      back: [0.1, -0.2],
      head: [0.78, 0.2],
      mouth: [0.55, 0.18],
      eye,
      nose: [0.55, 0.235],
      whiskers: whiskers[0]![1]!,
      foreleg: mid([0.5, 0.06], nearPaw, 0.55),
      paw: nearPaw,
      hindFoot: footNear.pad[6]!,
      tail: [-0.85, -0.095],
      stone: STONE,
      mussel: m.at,
      ...(b.water ? { water: [-0.9, -0.22] as Vec } : {}),
    },
    pts: [
      ...BODY,
      ...HEAD,
      ...tail,
      ...footNear.pad,
      ...footFar.pad,
      ...near.flat(),
      ...far.flat(),
      ...MUSSEL.map(place),
      ...pawOf(farPaw),
      ...(b.water ? pool : []),
    ],
  };
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** Its room: the same through all it does. */
function boundsRight(b: OtterBuild): readonly [number, number, number, number] {
  const key = b.water ? "water" : "dry";
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts = Array.from({ length: 41 }, (_, i) => i / 40).flatMap(
      (crack) => drawOtter({ ...b, crack }).pts,
    );
    const pad = 0.04;
    box = [
      Math.min(...pts.map((p) => p[0])) - pad,
      Math.min(...pts.map((p) => p[1])) - pad,
      Math.max(...pts.map((p) => p[0])) + pad,
      Math.max(...pts.map((p) => p[1])) + pad,
    ];
    BOUNDS.set(key, box);
  }
  return box;
}

export function otterBounds(
  b: OtterBuild,
): readonly [number, number, number, number] {
  const box = boundsRight(b);
  return b.facing === "left" ? mirrored([...box]) : box;
}

const middleOf = (b: OtterBuild): number => {
  const [x0, , x1] = otterBounds(b);
  return (x0 + x1) / 2;
};

/** A place in the drawing facing right, where it is as it faces or turns. */
function turned(b: OtterBuild, [x, y]: Vec): Vec {
  const way = b.facing === "left" ? -1 : 1;
  const about = middleOf({ ...b, facing: "right" });
  return [middleOf(b) + way * b.squash * (x - about), y];
}

function figure(b: OtterBuild): Element[] {
  const way = b.facing === "left" ? -1 : 1;
  return [
    group(
      {
        key: "scene",
        trueColor: true,
        scaleWidth: true,
        ...(way * b.squash === 1
          ? {}
          : {
              at: [turned(b, [0, 0])[0], 0] as Vec,
              scale: [way * b.squash, 1] as Vec,
            }),
      },
      lined(
        drawOtter(b).els,
        b.outline,
        [
          "body",
          "head",
          "tail",
          "hindFoot",
          "hindFootFar",
          "foreleg",
          "forelegFar",
          "stone",
          "mussel",
        ],
        ["plate"],
      ),
    ),
  ];
}

// ----- Props -------------------------------------------------------------------------

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  crack: z.number().default(0),
  water: z.boolean().default(true),
  facing: z.enum(["right", "left"]).default("right"),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof typeof PALETTE, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): OtterBuild {
  if (p.crack < 0 || p.crack > 1) {
    throw new RenderError(
      `"crack" goes from the mussel lifted over the stone, 0, through the blows that break it, to its meat at the mouth, 1, not ${p.crack}`,
      "crack",
    );
  }
  return {
    crack: p.crack,
    water: p.water,
    facing: p.facing,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    squash: 1,
  };
}

/** The build a sea otter's props make, for its tests. */
export const otterBuild = (given: Record<string, unknown>): OtterBuild =>
  buildOf(props.parse(given));

function buildIn(p: Props, ctx: RenderContext | undefined): OtterBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    (was.from as Props).facing,
    p.facing,
    was.t,
  );
  return { ...buildOf({ ...p, facing }), squash };
}

/** What isn't drawn now, and the prop that draws it. */
function absentOf(b: OtterBuild): Record<string, string> {
  const here = drawnKeys(drawOtter(b).els);
  return Object.fromEntries(
    ["water", "surface"].flatMap((k) =>
      here.has(k) ? [] : [[k, `the water is left out: give "water": true`]],
    ),
  );
}

export const SeaOtter = component({
  describe:
    "A sea otter afloat on its back, from the side, a stone on its chest: cracking a mussel on it with both forepaws, blow by blow, then eating.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx): Element[] => figure(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return Object.fromEntries(
      Object.entries(drawOtter(b).anchors).map(([k, v]) => [k, turned(b, v)]),
    );
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => otterBounds(buildOf(p)),
});
