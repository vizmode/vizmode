/**
 * What happens in sleep apnea (notebooks/assets.md, "Sleep apnea"). A
 * person asleep on their back, cut down the middle, and their throat up
 * close: the same shapes drawn twice, so the two can't disagree. The
 * throat is open awake, narrower asleep, and closed when the tongue and
 * the soft palate meet its back wall.
 *
 * "shows" picks the picture, and "step" goes through it: "night" follows
 * two rounds of it over their breath and their oxygen, "hour" counts how
 * often it comes, "cpap" holds the throat open with air, and "who" is how
 * many people have it, and how many of them know.
 *
 * One clock says how open the throat is (`openAt`). The breath's line,
 * the oxygen's line, the arrows, the words and the throat all read it:
 * no air passes a closed throat, the oxygen falls for as long as it is
 * closed and rises for as long as it is open.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, ramp, soft, strokes } from "./cell-geom.ts";
import { arrows, HUE as BODY } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const APNEA_VIEWS = ["night", "hour", "cpap", "who"] as const;
export type ApneaView = (typeof APNEA_VIEWS)[number];
export const LAST: Readonly<Record<ApneaView, number>> = {
  night: 8,
  hour: 3,
  cpap: 2,
  who: 2,
};
export interface ApneaBuild {
  readonly shows: ApneaView;
  readonly step: number;
  readonly outline?: string | undefined;
}

export const HUE = {
  ...BODY,
  said: "#8a8f98",
  blanket: "#7c93b8",
  pillow: "#d9dfe6",
  palate: "#8f3a4a",
  tongue: "#dd7480",
  flesh: "#b35a62",
  bone: "#ecdcb8",
  spine: "#e8d3a4",
  lid: "#e8a9a0",
  // The breath and the oxygen, each one color in every picture.
  breath: "#2f8fc4",
  oxygen: "#d8452f",
  closed: "#8d6cc0",
  lit: "#f5c21b",
  mask: "#4f9d8b",
  women: "#8a63b8",
  men: "#2f8f9d",
  mild: "#e0b13c",
  moderate: "#dd8436",
  severe: "#c4473a",
  rest: "#9aa3ad",
} as const;

// ----- The clock ----------------------------------------------------------------------------------

/** How many seconds a step of "night" is, in this example. */
export const SECONDS = 15;
/** How open the throat is asleep, of what it is awake. */
export const NARROW = 0.42;
/** When the throat closes and opens, in steps: a round is four of them. */
const ROUND = 4;
export const CLOSES = 1.6;
export const OPENS = 3.6;
const ROUNDS = [0, 1] as const;

/** How open the throat is: 1 as awake, 0 closed. */
export const openAt = (t: number): number => {
  const asleep = lerp(1, NARROW, ramp(t, 0.25, 0.85));
  return ROUNDS.reduce((open, r) => {
    const u = t - r * ROUND;
    if (u <= CLOSES - 0.2) {
      return open;
    }
    return u < CLOSES
      ? lerp(NARROW, 0, ramp(u, CLOSES - 0.2, CLOSES))
      : u <= OPENS
        ? 0
        : u < OPENS + 0.7
          ? ramp(u, OPENS, OPENS + 0.15)
          : lerp(1, NARROW, ramp(u, OPENS + 0.7, OPENS + 1.2));
  }, asleep);
};
/** How roused the brain is, for a moment at the end of each pause. */
export const rousedAt = (t: number): number =>
  Math.max(
    ...ROUNDS.map((r) => {
      const u = t - r * ROUND;
      return ramp(u, OPENS - 0.3, OPENS - 0.05) * (1 - ramp(u, 4.3, 4.6));
    }),
  );

/** Of the blood's oxygen, what is there awake, and how fast it falls. */
export const FULL = 97;
const FALLS = 0.36;
const RISES = 0.2;
const TICK = 0.01;
/** The oxygen at each hundredth of a step, from the one before it. */
const OXYGEN: readonly number[] = (() => {
  const out = [FULL];
  for (let i = 1; i <= LAST.night / TICK; i++) {
    const was = out[i - 1]!;
    const open = openAt((i - 0.5) * TICK);
    const s = SECONDS * TICK;
    out.push(open === 0 ? was - FALLS * s : was + (FULL - was) * RISES * s);
  }
  return out;
})();
export const oxygenAt = (t: number): number => {
  const i = Math.min(Math.floor(t / TICK), OXYGEN.length - 2);
  return lerp(OXYGEN[i]!, OXYGEN[i + 1]!, t / TICK - i);
};

/** Seconds from one breath in to the next: a breath is under way at every step. */
const BREATH = 4;
const STARTS = 0.9;
/** How large a breath is: none through a closed throat, and a gasp when it opens. */
const depthAt = (t: number): number => {
  const open = openAt(t);
  const gasp = ROUNDS.some((r) => {
    const u = t - r * ROUND;
    return u > OPENS && u < OPENS + 0.7;
  });
  return open === 0 ? 0 : (gasp ? 1.35 : 1) * lerp(0.3, 1, open);
};
/** The breath: in is more than 0, out is less, and 0 is none. */
export const breathAt = (t: number): number =>
  depthAt(t) * libm.sin((2 * Math.PI * t * SECONDS) / BREATH + STARTS);

// ----- The head, cut down the middle ----------------------------------------------------------------

/*
 * Given upright and facing left, down the page, in the pixels of the
 * figure throat_inside, whose outlines the tongue, the palate, the throat
 * and the face's lower half are taken from. The rest of the head is round
 * them. `lying` turns it on its back.
 */
type Put = (p: Vec) => Vec;
/** Face up, the head to the left: down the body is right, and the front is up. */
const lying =
  (k: number, [x, y]: Vec): Put =>
  ([a, b]) => [x + k * b, y - k * a];

/** Where the back wall of the throat is, from behind the nose down. */
const WALL: readonly Vec[] = [
  [700, 62],
  [752, 78],
  [783, 125],
  [796, 210],
  [803, 300],
  [806, 440],
  [814, 550],
  [826, 668],
  [838, 780],
  [844, 930],
  [848, 1060],
];
const NOSE_ROOF: readonly Vec[] = [
  [140, 258],
  [138, 226],
  [168, 176],
  [236, 104],
  [350, 62],
  [480, 44],
  [620, 48],
];
const NOSE_FLOOR: readonly Vec[] = [
  [610, 262],
  [560, 246],
  [400, 236],
  [260, 238],
  [176, 262],
];
/** The shelves in the nose that the air goes between. */
const SHELVES: readonly (readonly Vec[])[] = [
  [
    [270, 196],
    [420, 192],
    [590, 206],
  ],
  [
    [320, 134],
    [450, 122],
    [590, 136],
  ],
];
const PIPE_FRONT: readonly Vec[] = [
  [752, 1060],
  [748, 930],
  [744, 800],
  [722, 700],
  [700, 610],
  [672, 480],
  [650, 360],
];
/** All the air there is room for, the tongue and the palate laid over it. */
const AIRWAY = through(
  [...NOSE_ROOF, ...WALL, ...PIPE_FRONT, ...NOSE_FLOOR],
  5,
  true,
);

const FACE: readonly Vec[] = [
  [590, 960],
  [572, 800],
  [540, 727],
  [458, 680],
  [341, 684],
  [262, 660],
  [216, 610],
  [226, 520],
  [226, 485],
  [190, 434],
  [204, 400],
  [172, 352],
  [178, 300],
  [150, 250],
  [94, 216],
  [78, 180],
  [92, 128],
  [170, 0],
  [196, -70],
  [172, -130],
  [166, -260],
  [214, -440],
  [360, -620],
  [600, -740],
  [860, -770],
  [1130, -700],
  [1360, -520],
  [1490, -280],
  [1500, -40],
  [1410, 160],
  [1320, 330],
  [1300, 500],
  [1320, 680],
  [1400, 960],
];
const HAIR: readonly Vec[] = [
  [176, -330],
  [200, -500],
  [350, -690],
  [600, -812],
  [870, -840],
  [1160, -766],
  [1410, -570],
  [1552, -300],
  [1562, -30],
  [1470, 190],
  [1372, 330],
  [1330, 300],
  [1400, 60],
  [1380, -160],
  [1240, -420],
  [1000, -580],
  [760, -640],
  [520, -600],
  [330, -480],
  [240, -330],
];
const BRAIN: readonly Vec[] = [
  [300, -120],
  [290, -260],
  [350, -440],
  [520, -580],
  [760, -640],
  [1010, -600],
  [1230, -460],
  [1350, -260],
  [1350, -60],
  [1230, 50],
  [1080, 60],
  [960, -20],
  [820, -70],
  [600, -80],
  [430, -90],
];
const CREASES: readonly (readonly Vec[])[] = [
  [
    [430, -480],
    [500, -360],
    [440, -240],
  ],
  [
    [700, -600],
    [690, -460],
    [780, -350],
    [720, -220],
  ],
  [
    [970, -570],
    [930, -430],
    [1010, -310],
    [950, -180],
  ],
  [
    [1220, -430],
    [1140, -320],
    [1200, -180],
  ],
];
const SPINE: readonly (readonly [number, number])[] = [
  [902, 340],
  [900, 480],
  [898, 610],
  [906, 740],
  [918, 870],
];
const HARD_PALATE: readonly Vec[] = [
  [240, 244],
  [420, 246],
  [560, 256],
  [618, 266],
  [612, 296],
  [540, 290],
  [400, 292],
  [300, 318],
  [252, 296],
];
const TONGUE: readonly Vec[] = [
  [311, 404],
  [322, 368],
  [396, 324],
  [502, 304],
  [580, 318],
  [628, 348],
  [664, 398],
  [686, 460],
  [690, 520],
  [680, 552],
  [630, 560],
  [560, 520],
  [450, 524],
  [380, 470],
];
/** The soft palate, hung from the hard one's end. */
const PALATE: readonly Vec[] = [
  [596, 262],
  [655, 258],
  [706, 284],
  [738, 330],
  [746, 384],
  [730, 398],
  [712, 360],
  [676, 318],
  [600, 298],
];
const LID: readonly Vec[] = [
  [688, 612],
  [692, 540],
  [706, 470],
  [718, 462],
  [722, 480],
  [714, 550],
  [708, 616],
];
/** How far the tongue and the palate go to close the throat, in pixels. */
const TO_WALL = 119;
const PALATE_TO_WALL = 59;

/** Where a point of the tongue is, its back going back as the throat closes. */
const fallen =
  (open: number): Put =>
  ([x, y]) => [
    x + TO_WALL * (1 - open) * ramp(x, 430, 690) * ramp(y, 290, 420),
    y,
  ];
const hung =
  (open: number): Put =>
  ([x, y]) => [
    x + PALATE_TO_WALL * (1 - open) * ramp(x, 600, 735),
    y + 6 * (1 - open) * ramp(x, 600, 735),
  ];
const lidded =
  (open: number): Put =>
  ([x, y]) => [x + 70 * (1 - open) * ramp(620 - y, 0, 150), y];
export const tongueAt = (open: number): Vec[] =>
  through(TONGUE.map(fallen(open)), 5, true);
export const palateAt = (open: number): Vec[] =>
  through(PALATE.map(hung(open)), 5, true);
export const WALL_LINE: readonly Vec[] = through(WALL, 5);

interface Look {
  readonly open: number;
  readonly lit: number;
  /** How far the eye is shut. */
  readonly shut: number;
}

/** The throat and what closes it, wherever it is put. */
const throat = (to: Put, k: number, { open }: Look): Element[] => [
  soft([AIRWAY.filter((_, i) => i % 2 === 0).map(to)], HUE.air, { key: "air" }),
  strokes(
    SHELVES.map((l) => l.map(to)),
    HUE.lining,
    30 * k,
    { key: "shelves" },
  ),
  soft([HARD_PALATE.map(to)], HUE.bone, { key: "hardPalate" }),
  soft([LID.map(lidded(open)).map(to)], HUE.lid, { key: "lid" }),
  soft([TONGUE.map(fallen(open)).map(to)], HUE.tongue, { key: "tongue" }),
  soft([PALATE.map(hung(open)).map(to)], HUE.palate, { key: "softPalate" }),
];

const EYE: Vec = [262, -58];
/** The edge of a shut lid. */
const LASHES: readonly Vec[] = [
  [226, -98],
  [262, -84],
  [270, -48],
  [246, -20],
];
/** Where the lips meet. */
const LIPS: readonly Vec[] = [
  [200, 404],
  [250, 398],
  [300, 402],
];
const eye = (to: Put, k: number, shut: number): Element[] =>
  shut > 0.5
    ? [strokes([LASHES.map(to)], HUE.eye, 20 * k, { key: "lashes" })]
    : [
        soft([oval(EYE, 46, 60, 20).map(to)], "#ffffff", { key: "white" }),
        soft([oval([246, -58], 28, 30, 16).map(to)], HUE.eye, { key: "iris" }),
      ];

/** The head on its pillow, and the shoulders under a blanket. */
export const K = 0.0026;
const AT: Vec = [-5.15, 2.93];
const inHead = lying(K, AT);
const sleeper = (look: Look): Element[] => [
  group({ key: "bed" }, [
    soft(
      [
        [
          [-7.3, -0.72],
          [-6.2, -0.86],
          [-4.9, -0.84],
          [-3.9, -0.5],
          [-3.2, -0.62],
          [-3.0, -1.0],
          [-3.6, -1.22],
          [-5.2, -1.26],
          [-6.9, -1.22],
          [-7.42, -1.02],
        ],
      ],
      HUE.pillow,
      { key: "pillow" },
    ),
  ]),
  group({ key: "sleeper" }, [
    soft([FACE.map(inHead)], HUE.skin, { key: "face" }),
    soft([HAIR.map(inHead)], HUE.hair, { key: "hair" }),
    soft(
      [
        [
          [-2.95, 1.2],
          [-2.5, 1.62],
          [-1.7, 1.86],
          [-1.05, 1.8],
          [-0.72, 1.4],
          [-0.62, 0.4],
          [-0.72, -0.7],
          [-1.05, -1.12],
          [-1.9, -1.24],
          [-2.7, -1.2],
          [-3.05, -0.9],
          [-3.0, 0.1],
        ],
      ],
      HUE.blanket,
      { key: "blanket" },
    ),
  ]),
  group({ key: "brain" }, [
    ...part(
      "glow",
      [
        strokes([[...BRAIN, BRAIN[0]!].map(inHead)], HUE.lit, 0.16, {
          key: "ring",
        }),
      ],
      look.lit,
    ),
    soft([BRAIN.map(inHead)], HUE.brain, { key: "body" }),
    strokes(
      CREASES.map((l) => l.map(inHead)),
      HUE.crease,
      0.045,
      {
        key: "creases",
      },
    ),
  ]),
  group({ key: "airway" }, throat(inHead, K, look)),
  group({ key: "mouth" }, [
    strokes([LIPS.map(inHead)], HUE.ink, 0.035, { key: "lips" }),
  ]),
  group({ key: "eye" }, eye(inHead, K, look.shut)),
];

// ----- Up close -----------------------------------------------------------------------------------

const LENS: Vec = [0.95, 0.72];
const WIDE = 1.92;
const RIM = "#64757f";
const ROUND_PANE = oval(LENS, WIDE, WIDE, 72);
export const ZOOM = 0.0072;
/** How deep the lining is, between the air and what is behind the throat. */
const LINING = 34;
export const WALL_LIES = LINING * ZOOM;
/** What the lens is over: the throat behind the palate and the tongue. */
const OVER: Vec = [690, 400];
const inLens = lying(ZOOM, [
  LENS[0] - ZOOM * OVER[1],
  LENS[1] + ZOOM * OVER[0],
]);
/** The middle of the way the air goes, by how far down it is. */
const wayOf = (open: number): Vec[] => {
  const wall = [206, 260, 310, 370, 440, 510, 596].map((y): Vec => [
    wallAt(y),
    y,
  ]);
  return wall.map(([x, y]): Vec => [x - lerp(16, 52, open), y]);
};
const wallAt = (y: number): number => {
  const i = WALL.findIndex((p, k) => k > 1 && p[1] >= y);
  const [a, b] = [WALL[i - 1]!, WALL[i]!];
  return lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]));
};
const closeUp = (look: Look, more: readonly Element[] = []): Element[] => [
  group({ key: "closeUp" }, [
    group({ key: "pane", clip: ROUND_PANE, container: false }, [
      facets([ROUND_PANE], HUE.flesh, { key: "flesh" }),
      facets(
        [
          [
            ...WALL_LINE.map(([x, y]): Vec => [x + LINING, y]),
            [1300, 1060],
            [1300, 60],
          ].map(([x, y]) => inLens([x, y])),
        ],
        HUE.lining,
        { key: "behind" },
      ),
      ...SPINE.map(([x, y], i) =>
        soft([oval([x + LINING, y], 44, 56, 12).map(inLens)], HUE.spine, {
          key: `bone${i + 1}`,
        }),
      ),
      ...throat(inLens, ZOOM, look),
      ...more,
    ]),
    path(P.polyline(ROUND_PANE, true), {
      key: "rim",
      fill: null,
      stroke: RIM,
      width: 0.07,
    }),
  ]),
];

// ----- Words --------------------------------------------------------------------------------------

const BEHIND = { container: false } as const;
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, HUE.said),
  );
/** A name and the thin line from it to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: "left" | "center" | "right",
  from: Vec,
  to: Vec,
): Element[] => [
  word(key, s, at, 0.25, align, HUE.said),
  lines([[from, to]], 0.018, { key: `${key}Lead`, stroke: RIM }),
];
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);

// ----- Its breath and its oxygen, as lines ----------------------------------------------------------

export const TRACE = {
  x: -5.55,
  /** How wide a step is, and where each line is. */
  per: 1.6,
  bar: -1.66,
  breath: -2.05,
  tall: 0.24,
  /** Where 100% is, and how far down each hundredth of it is. */
  full: -2.42,
  each: 0.058,
} as const;
const oxygenY = (o: number): number => TRACE.full - (100 - o) * TRACE.each;

interface Traced {
  readonly key: string;
  /** Where it starts on the page, and from which moment to which. */
  readonly x: number;
  readonly from: number;
  readonly to: number;
  readonly open: (t: number) => number;
  readonly breath: (t: number) => number;
  readonly oxygen: (t: number) => number;
}
const traced = (l: Traced): Element[] => {
  const n = Math.max(1, Math.round((l.to - l.from) * 40));
  const at = Array.from(
    { length: n + 1 },
    (_, i) => l.from + ((l.to - l.from) * i) / n,
  );
  const x = (t: number): number => l.x + (t - l.from) * TRACE.per;
  return [
    group({ key: l.key }, [
      lines(
        [at.map((t): Vec => [x(t), TRACE.breath + TRACE.tall * l.breath(t)])],
        0.035,
        { key: "breathLine", stroke: HUE.breath },
      ),
      lines([at.map((t): Vec => [x(t), oxygenY(l.oxygen(t))])], 0.05, {
        key: "oxygenLine",
        stroke: HUE.oxygen,
      }),
      dots([[x(l.to), oxygenY(l.oxygen(l.to)), 0.08]], HUE.oxygen, {
        key: "now",
      }),
    ]),
  ];
};
/** A bar over each stretch the throat is closed, as far as it has got. */
const pauses = (
  x: number,
  from: number,
  to: number,
  spans: readonly (readonly [number, number])[],
): Element[] => {
  const got = spans
    .map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as const)
    .filter(([a, b]) => b > a);
  return got.length === 0
    ? []
    : [
        facets(
          got.map(([a, b]) =>
            box(
              x + (a - from) * TRACE.per,
              TRACE.bar - 0.05,
              x + (b - from) * TRACE.per,
              TRACE.bar + 0.05,
            ),
          ),
          HUE.closed,
          { key: "pauses" },
        ),
      ];
};
export const PAUSES: readonly (readonly [number, number])[] = ROUNDS.map(
  (r) => [CLOSES + r * ROUND, OPENS + r * ROUND],
);
/** How long a pause is in this example, in whole seconds. */
export const PAUSE = Math.round((OPENS - CLOSES) * SECONDS);
const gutter = (): Element[] => [
  ...small("breathSaid", ["breath"], [-7.45, TRACE.breath - 0.08]),
  ...small("oxygenSaid", ["oxygen in", "the blood"], [-7.45, -2.66]),
];

// ----- "night" --------------------------------------------------------------------------------------

export const NIGHT_SAID = [
  "Awake, muscles hold the throat open, and air goes in and out.",
  "Asleep, they relax. The throat narrows, and the air shakes its soft walls: that is a snore.",
  "The tongue and the soft palate fall against the back of the throat, and breathing stops.",
  "The chest still tries to breathe, but no air passes, and the oxygen in the blood falls.",
  "Often the brain rouses for a moment. The throat opens, and breath comes back with a gasp.",
  "Asleep again, the throat narrows again.",
  "It closes again. This can happen many times an hour, all night.",
  "The oxygen falls again, until the throat opens.",
  "Not drawn, less common: central sleep apnea. The throat is open but the brain sends no signal to breathe.",
] as const;

const awakeAt = (t: number): number => 1 - ramp(t, 0.1, 0.35);
const lookAt = (t: number): Look => ({
  open: openAt(t),
  lit: rousedAt(t),
  shut: 1 - awakeAt(t),
});
/** How open the throat is, in a word. */
export const stateOf = (open: number): string =>
  open === 0 ? "closed" : open < 0.75 ? "narrowed" : "open";
const snoring = (t: number): boolean => {
  const open = openAt(t);
  return open > 0.2 && open < 0.75 && t > 0.6;
};

/** The arrows of the air: through an open throat, and as far as a closed one. */
const airIn = (t: number): Element[] => {
  const open = openAt(t);
  if (open === 0) {
    const stop: Vec[] = [
      [650, 128],
      [715, 160],
      [752, 212],
    ];
    return [
      group({ key: "stopped" }, arrows([stop.map(inLens)], HUE.breath, 0.09)),
    ];
  }
  const b = breathAt(t);
  if (Math.abs(b) < 0.12) {
    return [];
  }
  const way = wayOf(open).map(inLens);
  return [
    group(
      { key: "passing" },
      arrows(
        [b > 0 ? way : way.toReversed()],
        HUE.breath,
        lerp(0.04, 0.12, open),
      ),
    ),
  ];
};
/** The shaking of the palate that is a snore. */
const shaking = (t: number): Element[] =>
  snoring(t)
    ? [
        strokes(
          [0, 1].map((i) =>
            [
              [700 + 2 * i, 412 + 26 * i],
              [738, 420 + 30 * i],
              [776 - 2 * i, 412 + 26 * i],
            ].map(([x, y]) => inLens([x!, y!])),
          ),
          HUE.palate,
          0.035,
          { key: "snore" },
        ),
      ]
    : [];

const readout = (t: number): Element[] => {
  const open = openAt(t);
  const rows: readonly (readonly [string, string, string])[] = [
    ["throat", stateOf(open), open === 0 ? HUE.closed : HUE.said],
    [
      "breath",
      open === 0 ? "stopped" : snoring(t) ? "snoring" : "in and out",
      HUE.breath,
    ],
    ["oxygen", `${Math.round(oxygenAt(t))}%`, HUE.oxygen],
  ];
  return [
    group(
      { key: "readout" },
      rows.flatMap(([k, v, color], i) => [
        word(`${k}Name`, k, [3.3, 2.1 - i * 0.6], 0.28, "left", HUE.said),
        word(`${k}Now`, v, [4.75, 2.1 - i * 0.6], 0.36, "left", color),
      ]),
    ),
  ];
};
const named3 = (): Element[] => [
  ...pointed(
    "palateSaid",
    "soft palate",
    [-0.55, 2.76],
    "center",
    [-0.4, 2.68],
    [0.12, 0.98],
  ),
  ...pointed(
    "tongueSaid",
    "tongue",
    [1.75, 2.76],
    "center",
    [1.7, 2.68],
    [1.4, 1.75],
  ),
  ...pointed(
    "wallSaid",
    "back of the throat",
    [3.3, -0.42],
    "left",
    [3.22, -0.34],
    [2.3, -0.24],
  ),
];

function night({ step: t }: ApneaBuild): Element[] {
  const look = lookAt(t);
  return [
    ...sleeper(look),
    ...closeUp(look, [...shaking(t), ...airIn(t)]),
    ...named3(),
    ...part(
      "roused",
      [
        word(
          "rousedSaid",
          "the brain rouses",
          [-7.45, 2.72],
          0.25,
          "left",
          HUE.said,
        ),
      ],
      look.lit,
    ),
    ...readout(t),
    ...small("example", ["One example. Real pauses differ."], [3.3, -0.85]),
    group({ key: "lines" }, [
      ...gutter(),
      ...pauses(TRACE.x, 0, t, PAUSES),
      ...PAUSES.flatMap(([a, b], i) =>
        part(
          `pause${i + 1}`,
          [
            word(
              "long",
              `${i === 0 ? "closed" : "closed again"}, ${PAUSE} seconds`,
              [TRACE.x + ((a + b) / 2) * TRACE.per, TRACE.bar + 0.13],
              0.24,
              "center",
              HUE.said,
            ),
          ],
          ramp(t, b - 0.1, b + 0.1),
        ),
      ),
      ...PAUSES.flatMap(([, b], i) =>
        part(
          `low${i + 1}`,
          [
            word(
              "percent",
              `${Math.round(oxygenAt(b))}%`,
              [TRACE.x + b * TRACE.per + 0.22, oxygenY(oxygenAt(b)) - 0.1],
              0.24,
              "left",
              HUE.said,
            ),
          ],
          ramp(t, b, b + 0.2),
        ),
      ),
      ...traced({
        key: "traces",
        x: TRACE.x,
        from: 0,
        to: Math.max(t, 0.01),
        open: openAt,
        breath: breathAt,
        oxygen: oxygenAt,
      }),
    ]),
    ...titles(
      "Sleep apnea: a throat that closes in sleep",
      NIGHT_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- "hour" ---------------------------------------------------------------------------------------

export const HOUR_SAID = [
  "A sleep study counts each time breathing stops, or turns shallow, for 10 seconds or more.",
  "Mild: from 5 to fewer than 15 times in an hour of sleep.",
  "Moderate: from 15 to fewer than 30 times in an hour of sleep.",
  "Severe: 30 times an hour or more, which is at least once every 2 minutes.",
] as const;
/** An example of each, and where it is counted from and to, in adults. */
export const GRADES = [
  { key: "usual", says: "fewer than 5", n: 2, from: 0, color: HUE.rest },
  { key: "mild", says: "mild: 5 to 14", n: 10, from: 5, color: HUE.mild },
  {
    key: "moderate",
    says: "moderate: 15 to 29",
    n: 20,
    from: 15,
    color: HUE.moderate,
  },
  {
    key: "severe",
    says: "severe: 30 or more",
    n: 45,
    from: 30,
    color: HUE.severe,
  },
] as const;
export const HOUR = { x0: -3.4, x1: 7.2 } as const;
const ROW = (i: number): number => 2.2 - i * 1.25;
/** Where each pause starts in its hour, in minutes. */
export const startsOf = (n: number): number[] =>
  Array.from(
    { length: n },
    (_, i) => ((i + 0.5 + 0.22 * libm.sin(5 * i + 1)) * 60) / n,
  );
const minuteX = (m: number): number => HOUR.x0 + ((HOUR.x1 - HOUR.x0) * m) / 60;
function hour({ step: t }: ApneaBuild): Element[] {
  const wide = ((HOUR.x1 - HOUR.x0) * PAUSE) / 3600;
  return [
    ...GRADES.flatMap((g, i) =>
      part(
        g.key,
        [
          word("says", g.says, [-7.45, ROW(i) + 0.04], 0.32, "left", HUE.said),
          ...small(
            "count",
            [`here ${g.n} in the hour`],
            [-7.45, ROW(i) - 0.36],
          ),
          facets(
            [box(HOUR.x0, ROW(i) - 0.3, HOUR.x1, ROW(i) + 0.3)],
            "#dfe5ec",
            { key: "asleep", ...BEHIND },
          ),
          facets(
            startsOf(g.n).map((m) =>
              box(
                minuteX(m) - wide / 2,
                ROW(i) - 0.3,
                minuteX(m) + wide / 2,
                ROW(i) + 0.3,
              ),
            ),
            g.color,
            { key: "times", ...BEHIND },
          ),
        ],
        comes(t, i),
      ),
    ),
    group({ key: "minutes" }, [
      ...[0, 15, 30, 45, 60].map((m) =>
        word(`at${m}`, String(m), [minuteX(m), -2.3], 0.25, "center", HUE.said),
      ),
      word(
        "unit",
        "minutes asleep",
        [(HOUR.x0 + HOUR.x1) / 2, -2.7],
        0.25,
        "center",
        HUE.said,
      ),
    ]),
    ...small(
      "note",
      [
        `Each mark is as wide as ${PAUSE} seconds. Examples: real ones are not so even. In children, fewer count.`,
      ],
      [-7.45, -3.25],
    ),
    ...titles("How often it happens", HOUR_SAID[saidAt(t)]!),
  ];
}

// ----- "cpap" ---------------------------------------------------------------------------------------

export const CPAP_SAID = [
  "Asleep with nothing to hold it, this throat closes again and again.",
  "CPAP: a small machine blows air through a mask, and the pressure holds the throat open.",
  "While it is on, breath goes in and out. In a 1981 test it kept five people's throats open all night.",
] as const;
/** How open the throat is with the air on: a little more than awake. */
export const HELD = 1.12;
/** From when on "night" the picture is taken with nothing to hold it. */
const WITHOUT = { from: 1.2, to: 5.2 } as const;
const pressedAt = (step: number): number => ramp(step, 0.35, 0.85);
/** The breath and the oxygen with the air on, from the moment it is. */
const heldBreath = (t: number): number =>
  0.95 * libm.sin((2 * Math.PI * t * SECONDS) / BREATH + STARTS);
const heldOxygen = (): number => FULL;

const maskOn = (plain: number): Element[] =>
  part(
    "mask",
    [
      strokes(
        [
          [
            [-4.55, 2.86],
            [-4.1, 3.02],
            [-3.55, 2.9],
            [-3.1, 2.55],
          ],
        ],
        "#b9c4cf",
        0.15,
        { key: "hose" },
      ),
      soft(
        [
          [
            [-4.98, 2.62],
            [-4.86, 2.88],
            [-4.6, 2.98],
            [-4.34, 2.82],
            [-4.26, 2.56],
            [-4.4, 2.5],
            [-4.62, 2.5],
            [-4.84, 2.52],
          ],
        ],
        HUE.mask,
        { key: "cup" },
      ),
      facets([box(-3.35, 1.95, -2.15, 2.62)], "#5b6b7d", { key: "machine" }),
      dots([[-2.45, 2.28, 0.14]], "#b9c4cf", { key: "dial" }),
    ],
    plain,
  );
/** Arrows from the air to the walls it holds apart. */
const pressing = (open: number, plain: number): Element[] =>
  part(
    "pressure",
    arrows(
      [330, 440, 540].flatMap((y): Vec[][] => {
        const wall = wallAt(y);
        const middle = wall - 62;
        return [
          [
            [middle - 8, y],
            [middle - 66, y],
          ],
          [
            [middle + 8, y],
            [middle + 58, y],
          ],
        ].map((l) => l.map(([x, y]) => inLens([x!, y!])));
      }),
      HUE.mask,
      0.06,
    ),
    open > 0.9 ? plain : 0,
  );

function cpap({ step }: ApneaBuild): Element[] {
  const on = pressedAt(step);
  const open = lerp(0, HELD, on);
  const look: Look = { open, lit: 0, shut: 1 };
  const x2 = TRACE.x + 6.55;
  const ran = 3.9 * ramp(step, 1, 2);
  return [
    ...sleeper(look),
    ...closeUp(look, pressing(open, ramp(on, 0.85, 1))),
    ...maskOn(comes(step, 1)),
    ...named3(),
    ...part(
      "machineSaid",
      [
        word("says", "air pump,", [-2.0, 2.36], 0.25, "left", HUE.said),
        word("where", "by the bed", [-2.0, 2.04], 0.25, "left", HUE.said),
      ],
      comes(step, 1),
    ),
    ...small(
      "stateSaid",
      open === 0
        ? ["closed: no air passes"]
        : on < 1
          ? ["opening"]
          : ["held open by", "the air's pressure"],
      [3.3, 1.5],
    ),
    group({ key: "lines" }, [
      ...gutter(),
      ...pauses(TRACE.x, WITHOUT.from, WITHOUT.to, PAUSES),
      word(
        "withoutSaid",
        "asleep without it",
        [TRACE.x, -3.34],
        0.24,
        "left",
        HUE.said,
      ),
      ...traced({
        key: "without",
        x: TRACE.x,
        from: WITHOUT.from,
        to: WITHOUT.to,
        open: openAt,
        breath: breathAt,
        oxygen: oxygenAt,
      }),
      ...(ran > 0.02
        ? [
            word(
              "withSaid",
              "asleep with it on",
              [x2, -3.34],
              0.24,
              "left",
              HUE.said,
            ),
            ...traced({
              key: "with",
              x: x2,
              from: 0,
              to: ran,
              open: () => HELD,
              breath: heldBreath,
              oxygen: heldOxygen,
            }),
          ]
        : []),
    ]),
    ...titles("CPAP: air that holds the throat open", CPAP_SAID[saidAt(step)]!),
  ];
}

// ----- "who" ----------------------------------------------------------------------------------------

export const WHO_SAID = [
  "Wisconsin, US: 1,520 adults slept in a lab, and the share of US adults was worked out for 2007 to 2010.",
  "Lausanne, Switzerland: 2,121 people of 40 to 85, measured asleep at home, by newer rules that count more.",
  "Many don't know. In a 1997 Wisconsin study, most people with moderate or severe apnea hadn't been told.",
] as const;
/** Of 100 people, how many have 15 or more an hour. */
export const SHARES = [
  { key: "men30", says: "men, 30 to 49", n: 10, color: HUE.men },
  { key: "men50", says: "men, 50 to 70", n: 17, color: HUE.men },
  { key: "women30", says: "women, 30 to 49", n: 3, color: HUE.women },
  { key: "women50", says: "women, 50 to 70", n: 9, color: HUE.women },
] as const;
export const LAUSANNE = [
  { key: "menL", says: "men", n: 49.7, color: HUE.men },
  { key: "womenL", says: "women", n: 23.4, color: HUE.women },
] as const;
export const UNKNOWN = [
  { key: "menU", says: "men", n: 82, color: HUE.men },
  { key: "womenU", says: "women", n: 93, color: HUE.women },
] as const;
/** How long a bar is for one person of 100. */
export const PER = 0.054;
const bar = (
  r: { key: string; says: string; n: number; color: string },
  x: number,
  y: number,
): Element =>
  group({ key: r.key }, [
    word("says", r.says, [x - 0.12, y - 0.09], 0.25, "right", HUE.said),
    facets([box(x, y - 0.17, x + r.n * PER, y + 0.17)], r.color, {
      key: "bar",
      ...BEHIND,
    }),
    word(
      "n",
      `${Math.round(r.n)}`,
      [x + r.n * PER + 0.1, y - 0.09],
      0.27,
      "left",
      HUE.said,
    ),
  ]);
/** A hundred people, those who hadn't been told filled in. */
const hundred = (r: (typeof UNKNOWN)[number], [x, y]: Vec): Element =>
  group({ key: r.key }, [
    word("says", r.says, [x + 0.99, y + 0.3], 0.27, "center", HUE.said),
    dots(
      Array.from({ length: r.n }, (_, i): [number, number, number] => [
        x + (i % 10) * 0.22,
        y - Math.floor(i / 10) * 0.22,
        0.085,
      ]),
      r.color,
      { key: "untold" },
    ),
    dots(
      Array.from({ length: 100 - r.n }, (_, k): [number, number, number] => {
        const i = r.n + k;
        return [x + (i % 10) * 0.22, y - Math.floor(i / 10) * 0.22, 0.085];
      }),
      HUE.rest,
      { key: "told" },
    ),
    word(
      "n",
      `${r.n} had not been told`,
      [x + 0.99, y - 2.42],
      0.25,
      "center",
      HUE.said,
    ),
  ]);
function who({ step: t }: ApneaBuild): Element[] {
  return [
    word(
      "head",
      "Of 100 people, how many stop or nearly stop breathing 15 times an hour or more",
      [-7.45, 2.75],
      0.28,
      "left",
      HUE.said,
    ),
    group({ key: "wisconsin" }, [
      word("place", "US, 2007 to 2010", [-7.45, 2.15], 0.29, "left"),
      ...SHARES.map((r, i) => bar(r, -5.35, 1.65 - i * 0.5)),
    ]),
    ...part(
      "lausanne",
      [
        word("place", "Lausanne, 2009 to 2013", [-7.45, -0.75], 0.29, "left"),
        ...LAUSANNE.map((r, i) => bar(r, -5.35, -1.25 - i * 0.5)),
        ...small(
          "why",
          [
            "More than in the US: older people,",
            "and rules and sensors that catch more.",
          ],
          [-7.45, -2.5],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "unknown",
      [
        word(
          "place",
          "Of 100 with moderate or severe apnea, Wisconsin, 1997",
          [-0.35, 2.15],
          0.27,
          "left",
        ),
        hundred(UNKNOWN[0], [0.25, 1.35]),
        hundred(UNKNOWN[1], [4.1, 1.35]),
        ...small(
          "why",
          [
            "4,925 working adults were asked if a doctor had found it,",
            "and 1,090 of them were measured asleep.",
          ],
          [-0.35, -1.85],
        ),
      ],
      comes(t, 2),
    ),
    ...titles("Who has it, and who knows", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- The component --------------------------------------------------------------------------------

const VIEW: Readonly<Record<ApneaView, (b: ApneaBuild) => readonly Element[]>> =
  { night, hour, cpap, who };
const SOLID: Readonly<Record<ApneaView, readonly string[]>> = {
  night: ["bed", "sleeper"],
  hour: ["usual", "mild", "moderate", "severe"],
  cpap: ["bed", "sleeper"],
  who: ["wisconsin", "lausanne"],
};
const INKED = [
  "face",
  "blanket",
  "tongue",
  "softPalate",
  "asleep",
  "bar",
] as const;
export const drawSleepApnea = (b: ApneaBuild): Element[] => [
  group(
    { key: "apneaDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const APNEA_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.65, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function sleepApneaAnchors(b: ApneaBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, at: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? at : {};
  switch (b.shows) {
    case "night":
    case "cpap": {
      const open = b.shows === "night" ? openAt(t) : HELD * pressedAt(t);
      return {
        sleeper: inHead([240, 560]),
        brain: inHead([800, -400]),
        closeUp: [LENS[0], LENS[1] + 1.8],
        tongue: inLens([560, 420]),
        softPalate: inLens(hung(open)([726, 350])),
        ...(b.shows === "night"
          ? { traces: [TRACE.x + t * TRACE.per, oxygenY(oxygenAt(t))] as Vec }
          : {
              without: [TRACE.x, oxygenY(oxygenAt(WITHOUT.from))] as Vec,
              ...from(1, { mask: [-4.6, 2.75] }),
            }),
      };
    }
    case "hour":
      return {
        usual: [HOUR.x0 + 0.1, ROW(0)],
        ...from(1, { mild: [HOUR.x0 + 0.1, ROW(1)] }),
        ...from(2, { moderate: [HOUR.x0 + 0.1, ROW(2)] }),
        ...from(3, { severe: [HOUR.x0 + 0.1, ROW(3)] }),
      };
    default:
      return {
        wisconsin: [-5.2, 1.65],
        ...from(1, { lausanne: [-5.2, -1.25] }),
        ...from(2, { unknown: [0.25, 1.35] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const BOTH = `is drawn with "shows": "night" or "cpap"`;
const DRAWN: Readonly<Record<string, string>> = {
  sleeper: BOTH,
  brain: BOTH,
  closeUp: BOTH,
  tongue: BOTH,
  softPalate: BOTH,
  traces: `${IN("night")}, the default`,
  mask: `${IN("cpap")} from step 1`,
  without: IN("cpap"),
  usual: IN("hour"),
  mild: `${IN("hour")} from step 1`,
  moderate: `${IN("hour")} from step 2`,
  severe: `${IN("hour")} at step 3`,
  wisconsin: IN("who"),
  lausanne: `${IN("who")} from step 1`,
  unknown: `${IN("who")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "night" a throat closing and opening again, over the breath and the oxygen; "hour" how often it comes, mild, moderate and severe; "cpap" the throat held open by air; "who" how many have it, and how many don't know. */
  shows: z.enum(APNEA_VIEWS).default("night"),
  /** "night": 0 awake, 1 asleep and snoring, 2 closed, 3 the oxygen falling, 4 the brain roused and the throat open, 5 to 8 the same again. "hour": 0 what counts, 1 mild, 2 moderate, 3 severe. "cpap": 0 without it, 1 the mask on, 2 a while on. "who": 0 the US, 1 Lausanne, 2 how many didn't know. The last unless given, but "night" starts at 0. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ApneaBuild {
  const last = LAST[p.shows];
  const step = p.step ?? (p.shows === "night" ? 0 : last);
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const SleepApnea = component({
  describe:
    "What happens in sleep apnea: a throat that narrows and closes in sleep while the oxygen falls, how often in an hour, how CPAP's air holds it open, and how many people have it without knowing.",
  props,
  presets: "asset",
  render: (p: Props) => drawSleepApnea(buildOf(p)),
  anchors: (p: Props) => sleepApneaAnchors(buildOf(p)),
  bounds: () => APNEA_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawSleepApnea(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
