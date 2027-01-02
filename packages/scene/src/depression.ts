/**
 * What depression is (notebooks/assets.md, "Depression"): how it differs
 * from sadness, and what it isn't; how it can go, down and back; how it
 * can look; related kinds; what is known of the cause; who has it, how
 * long it lasts and how often it comes back; what treatments do; finding
 * one that works, and starting and stopping medicine; and what someone
 * close can do.
 *
 * Every view says where help is now (`HELP_NOW`). No view, and nothing
 * beside it, names a way of ending a life.
 *
 * In `course` one state (`levelAt`) moves the path, the person's bearing
 * and the four signs. Dots and bars are as many, or as long, as the
 * numbers beside them.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const DEPRESSION_VIEWS = [
  "what",
  "course",
  "looks",
  "kinds",
  "cause",
  "who",
  "treated",
  "finding",
  "close",
] as const;
export type DepressionView = (typeof DEPRESSION_VIEWS)[number];
export const LAST: Readonly<Record<DepressionView, number>> = {
  what: 2,
  course: 4,
  looks: 2,
  kinds: 2,
  cause: 2,
  who: 2,
  treated: 3,
  finding: 2,
  close: 2,
};
export interface DepressionBuild {
  readonly shows: DepressionView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  help: "#2b6f77",
  onHelp: "#ffffff",
  low: "#5b6b94",
  usual: "#e6c87f",
  high: "#b0689a",
  again: "#8fbde0",
  sign: "#4f86a8",
  ground: "#b7c4b1",
  path: "#7f9077",
  person: "#5b6b94",
  friend: "#bd8447",
  bench: "#a08a72",
  plain: "#6b8fb0",
  counted: "#5f7f98",
  gain: "#3f8f86",
  harm: "#b3563c",
  without: "#8b95a1",
  track: "#d3d8de",
  none: "#aeb9c4",
  line: "#64727e",
} as const;
const BEHIND = { container: false } as const;

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, "left", fill),
  );
const head = (says: string, at: Vec): Element =>
  word("head", says, at, 0.29, "left");
/** Under every picture, at every step: that help is there now. */
export const HELP_NOW =
  "Struggling, or thinking of suicide? Help is there now: call or text 988 (US), your emergency number, or a crisis line.";
const helpNow = (): Element =>
  group({ key: "helpNow" }, [
    facets([box(-7.45, -3.4, 7.45, -2.94)], HUE.help, { key: "helpBand" }),
    word("helpSays", HELP_NOW, [-7.25, -3.26], 0.25, "left", HUE.onHelp),
  ]);
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: slowly, over most of it. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 0.9) / 0.8);
const bars = (
  ls: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  key: string,
): Element => lines(ls, width, { key, stroke });
const EACH = 0.145;
/** Some of a hundred as ten rows of ten dots, the rest gray. */
function hundred(
  key: string,
  parts: readonly (readonly [key: string, n: number, fill: string])[],
  [x, y]: Vec,
): Element {
  let from = 0;
  const some = (k: string, n: number, hue: string): Element => {
    const first = from;
    from += n;
    return dots(
      Array.from(
        { length: n },
        (_, j) =>
          [
            x + EACH * ((first + j) % 10),
            y - EACH * Math.floor((first + j) / 10),
            0.06,
          ] as const,
      ),
      hue,
      { key: k, ...BEHIND },
    );
  };
  const all = parts.map(([k, n, fill]) => some(k, n, fill));
  return group({ key }, [
    ...all,
    ...(from < 100 ? [some("rest", 100 - from, HUE.none)] : []),
  ]);
}
/** Part of a track that stands for the whole of a scale, its number after it. */
const gauge = (
  key: string,
  [x, y]: Vec,
  whole: number,
  share: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.11, x + whole, y + 0.11)], HUE.track, {
    key: `${key}Of`,
    ...BEHIND,
  }),
  facets([box(x, y - 0.11, x + whole * share, y + 0.11)], fill, {
    key,
    ...BEHIND,
  }),
  word(`${key}Says`, says, [x + whole + 0.1, y - 0.09], 0.25, "left"),
];
/** A heading under a colored band, with lines under it. */
const listed = (
  key: string,
  heading: string,
  says: readonly string[],
  [x, y]: Vec,
  wide: number,
  fill: string,
  plain = 1,
  more: readonly Element[] = [],
): Element[] =>
  part(
    key,
    [
      facets([box(x, y + 0.33, x + wide, y + 0.4)], fill, {
        key: "band",
        ...BEHIND,
      }),
      head(heading, [x, y - 0.05]),
      ...small("says", says, [x, y - 0.43]),
      ...more,
    ],
    plain,
  );
const COL = [-7.45, -2.4, 2.65] as const;
const WIDE = 4.7;

// ----- What it is, and isn't --------------------------------------------------------------------------------------

/** Four weeks, day by day: in which the low mood is there most of the day. Drawn by hand. */
export const DAYS = 28;
export const LOW_DAYS = {
  sadness: [4, 5, 6, 8, 11, 12, 17],
  depression: Array.from({ length: DAYS }, (_, i) => i).filter(
    (i) => i >= 4 && i !== 9 && i !== 20,
  ),
} as const satisfies Record<string, readonly number[]>;
const CELL = { side: 0.44, gap: 0.08 } as const;
function weeks(low: readonly number[], [x, y]: Vec): Element[] {
  const cell = (i: number): Vec[] => {
    const [c, r] = [i % 7, Math.floor(i / 7)];
    const [x0, y0] = [
      x + c * (CELL.side + CELL.gap),
      y - r * (CELL.side * 0.72 + CELL.gap),
    ];
    return box(x0, y0 - CELL.side * 0.72, x0 + CELL.side, y0);
  };
  const all = Array.from({ length: DAYS }, (_, i) => i);
  return [
    facets(all.filter((i) => !low.includes(i)).map(cell), HUE.usual, {
      key: "usualDays",
      ...BEHIND,
    }),
    facets(low.map(cell), HUE.low, { key: "lowDays", ...BEHIND }),
  ];
}
export const WHAT_SAID = [
  "Everyone is sad at times. It comes and goes, and there are good hours in between.",
  "Depression is an illness. It is there most of the day, nearly every day, for two weeks or longer.",
  "It isn't a weakness, and nobody chooses it. Most people get better with the right help.",
] as const;
function what({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed("sadness", "A hard time", [], [COL[0], 2.4], WIDE, HUE.usual, 1, [
      ...weeks(LOW_DAYS.sadness, [COL[0], 1.92]),
      ...small("under", ["Four weeks. Blue: a low day."], [COL[0], -0.02]),
    ]),
    ...listed(
      "depression",
      "Depression",
      [],
      [COL[1], 2.4],
      WIDE,
      HUE.low,
      comes(t, 1),
      [
        ...weeks(LOW_DAYS.depression, [COL[1], 1.92]),
        ...small("under", ["Blue: low for most of that day."], [COL[1], -0.02]),
      ],
    ),
    ...listed(
      "goesWith",
      "What goes with it",
      [
        "• sadness, emptiness or irritability",
        "• no interest or joy in things",
        "• sleeping badly, or far too much",
        "• no energy",
        "• eating much less, or more",
        "• trouble thinking and deciding",
        "• feeling worthless or guilty",
      ],
      [COL[2], 2.4],
      WIDE,
      HUE.low,
      comes(t, 1),
    ),
    ...part(
      "isNot",
      [
        facets([box(-7.45, -0.75, 7.35, -0.68)], HUE.plain, {
          key: "band",
          ...BEHIND,
        }),
        head("What it isn't", [-7.45, -1.13]),
        ...small(
          "weakness",
          [
            "Not weakness. Strong, loved and",
            "successful people get it too. It is",
            "an illness, with real signs in the",
            "body as well as in the mood.",
          ],
          [COL[0], -1.52],
        ),
        ...small(
          "lazy",
          [
            "Not laziness. When nothing gives",
            "energy or joy, getting up and",
            "washing can take all there is.",
          ],
          [COL[1], -1.52],
        ),
        ...small(
          "choice",
          [
            "Not a choice. Nobody can snap out",
            "of it by pulling themselves together,",
            "and nobody has to manage alone.",
          ],
          [COL[2], -1.52],
        ),
      ],
      comes(t, 2),
    ),
    helpNow(),
    ...titles("What depression is", WHAT_SAID[saidAt(t)]!),
  ];
}

// ----- How it can go ----------------------------------------------------------------------------------------------

/** How things are, 0 to 1, by month: one way it can go, drawn by hand. */
const LEVELS: readonly Vec[] = [
  [-1, 0.92],
  [0.8, 0.9],
  [2, 0.42],
  [3.2, 0.15],
  [4, 0.3],
  [4.7, 0.58],
  [5.3, 0.42],
  [6.5, 0.78],
  [7.7, 0.92],
  [9, 0.92],
];
export const MONTHS = 8;
export const levelAt = (month: number): number => {
  const i = Math.max(
    1,
    LEVELS.findIndex(([m]) => month <= m),
  );
  const [[a, x], [b, y]] = [LEVELS[i - 1]!, LEVELS[i]!];
  return lerp(x, y, eased((month - a) / (b - a), 0, 1));
};
/** The four signs follow the one state, each so many months behind it. */
export const SIGNS = [
  { key: "sleeping", name: "Sleep", behind: 0, worst: "bad, or far too much" },
  { key: "strength", name: "Energy", behind: 0.15, worst: "all is an effort" },
  { key: "joy", name: "Interest", behind: 0.3, worst: "little gives any joy" },
  { key: "hoping", name: "Hope", behind: 0.45, worst: "hard to find" },
] as const;
export const signAt = (behind: number, month: number): number =>
  levelAt(month - behind);
export const MOMENTS = [0.3, 2, 3.5, 6.1, 7.8] as const;
export const monthAt = (step: number): number => {
  const i = Math.min(Math.floor(step), MOMENTS.length - 2);
  return lerp(MOMENTS[i]!, MOMENTS[i + 1]!, eased(step - i, 0.02, 0.98));
};
const WAY = {
  x0: -7.45,
  x1: 7.45,
  foot: -2.86,
  y0: -2.52,
  tall: 2.25,
} as const;
export const wayAt = (month: number): Vec => [
  lerp(WAY.x0, WAY.x1, month / MONTHS),
  WAY.y0 + WAY.tall * levelAt(month),
];
export const COURSE_SAID = [
  "One way it can go, over some months. Each person's is different, and this is no forecast.",
  "It often comes on slowly. Sleep, energy, interest and hope sink together.",
  "Feeling that nothing will ever change is part of the illness. It doesn't say what comes next.",
  "It lifts, sometimes with weeks that slip back. Sleep often returns before hope does.",
  "Most people get better with the right treatment and support. What was lost comes back.",
] as const;
/** Someone walking, more bowed the lower things are. */
function walker(
  key: string,
  [x, y]: Vec,
  level: number,
  color: string,
): Element {
  const lean = 0.05 + 0.5 * (1 - level);
  const hip: Vec = [x, y + 0.56];
  const neck: Vec = [
    hip[0] + 0.44 * libm.sin(lean),
    hip[1] + 0.44 * libm.cos(lean),
  ];
  const nod = lean * 1.9;
  return group({ key }, [
    bars(
      [
        [[x - 0.16, y + 0.06], hip],
        [hip, [x + 0.17, y + 0.06]],
      ],
      color,
      0.12,
      "legs",
    ),
    bars([[hip, neck]], color, 0.22, "torso"),
    bars(
      [
        [
          neck,
          [neck[0] + 0.07, neck[1] - 0.2],
          [neck[0] + 0.13, neck[1] - 0.4],
        ],
      ],
      color,
      0.09,
      "arm",
    ),
    dots(
      [[neck[0] + 0.25 * libm.sin(nod), neck[1] + 0.25 * libm.cos(nod), 0.15]],
      color,
      { key: "face" },
    ),
  ]);
}
const signSays = (value: number, worst: string, rising: boolean): string =>
  value > 0.74
    ? "as usual"
    : value < 0.36
      ? worst
      : rising
        ? "coming back"
        : "less than usual";
function course({ step: t }: DepressionBuild): Element[] {
  const now = monthAt(t);
  const said = saidAt(t);
  const at = MOMENTS[said]!;
  const way = Array.from({ length: 97 }, (_, i) => wayAt((i / 96) * MONTHS));
  const here = wayAt(now);
  return [
    ...part(
      "signs",
      SIGNS.map(({ key, name, behind, worst }, i) => {
        const x = -7.45 + 3.78 * i;
        return group({ key }, [
          head(name, [x, 2.35]),
          facets([box(x, 1.87, x + 3.4, 2.13)], HUE.track, {
            key: "signOf",
            ...BEHIND,
          }),
          facets(
            [box(x, 1.87, x + 3.4 * signAt(behind, now), 2.13)],
            HUE.sign,
            { key: "sign", ...BEHIND },
          ),
          ...small(
            "signSays",
            [signSays(signAt(behind, at), worst, said > 2)],
            [x, 1.5],
          ),
        ]);
      }),
    ),
    ...part("way", [
      facets([[...way, [WAY.x1, WAY.foot], [WAY.x0, WAY.foot]]], HUE.ground, {
        key: "ground",
      }),
      bars([way], HUE.path, 0.05, "path"),
      ...[1, 2, 3, 4, 5, 6, 7].map((m) =>
        word(
          `month${m}`,
          m === 1 ? "month 1" : String(m),
          [wayAt(m)[0], -2.78],
          0.25,
          "center",
          INK,
        ),
      ),
    ]),
    walker("someone", here, levelAt(now), HUE.person),
    ...part(
      "besideThem",
      [walker("friend", wayAt(now - 0.34), 0.95, HUE.friend)],
      comes(t, 2),
    ),
    helpNow(),
    ...titles("How it can go, and come back", COURSE_SAID[said]!),
  ];
}

// ----- How it can look --------------------------------------------------------------------------------------------

export const LOOKS_SAID = [
  "It doesn't always look sad. In many men it looks like anger.",
  "In children and teens it can look like trouble at school.",
  "In older people it can look like tiredness, pain or poor memory.",
] as const;
function looks({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed(
      "inMen",
      "Often in men",
      [
        "• angry or irritable more than sad",
        "• drinking more, or using drugs",
        "• taking more risks",
        "• going to the doctor about the body:",
        "   headaches, the stomach, a racing",
        "   heart",
        "Men are less likely to notice it, talk",
        "about it or ask for help, so it is",
        "missed more often.",
      ],
      [COL[0], 2.4],
      WIDE,
      HUE.plain,
    ),
    ...listed(
      "inTeens",
      "Often in children and teens",
      [
        "• irritable, sulking, easily frustrated",
        "• trouble at school, or not wanting",
        "   to go",
        "• thinking badly of themselves",
        "• sleeping and eating much more",
        "• in young children: clinging, being",
        "   worried, saying they are ill",
      ],
      [COL[1], 2.4],
      WIDE,
      HUE.plain,
      comes(t, 1),
    ),
    ...listed(
      "laterYears",
      "Often in older people",
      [
        "• feeling little, more than feeling sad",
        "• tired, aching, sleeping badly",
        "• trouble with memory and thinking",
        "• grief, or being alone a lot",
        "It is easily taken for age, or for",
        "another illness. It can be treated",
        "at any age.",
      ],
      [COL[2], 2.4],
      WIDE,
      HUE.plain,
      comes(t, 2),
    ),
    ...part("noTest", [
      facets([box(-7.45, -1.52, 7.35, -1.45)], HUE.none, {
        key: "band",
        ...BEHIND,
      }),
      ...small(
        "says",
        [
          "Anyone can have any of these, and few have all of them. This isn't a test. When something like it has lasted two weeks",
          "or gets in the way of everyday life, a doctor can find out what it is. Some illnesses and medicines look the same.",
        ],
        [-7.45, -1.95],
      ),
    ]),
    helpNow(),
    ...titles("It can look different", LOOKS_SAID[saidAt(t)]!),
  ];
}

// ----- Related kinds ----------------------------------------------------------------------------------------------

export const KINDS_SAID = [
  "After having a baby, it is more than the baby blues, and it can be treated.",
  "For some people it comes back every winter, and lifts in spring.",
  "With times of very high mood as well, it is another illness, with other care.",
] as const;
const CHART = { wide: 4.4, y: 1.0, tall: 0.62 } as const;
/** A mood through time, drawn by hand, above and below a line that stands for the usual. */
function mood(
  [x]: Vec,
  at: (u: number) => number,
  marks: readonly (readonly [u: number, says: string])[],
): Element[] {
  const curve = Array.from({ length: 121 }, (_, i): Vec => {
    const u = i / 120;
    return [x + u * CHART.wide, CHART.y + CHART.tall * at(u)];
  });
  return [
    ...(
      [
        ["lowMood", -1, HUE.low],
        ["highMood", 1, HUE.high],
      ] as const
    ).flatMap(([key, way, fill]) => {
      const side = curve.map(([px, py]): Vec => [
        px,
        way < 0 ? Math.min(py, CHART.y) : Math.max(py, CHART.y),
      ]);
      return side.some(([, py]) => py !== CHART.y)
        ? [facets([side], fill, { key, ...BEHIND })]
        : [];
    }),
    bars(
      [
        [
          [x, CHART.y],
          [x + CHART.wide, CHART.y],
        ],
      ],
      HUE.line,
      0.025,
      "usualMood",
    ),
    ...marks.map(([u, says], i) =>
      word(
        `mark${i}`,
        says,
        [x + u * CHART.wide, CHART.y - CHART.tall - 0.42],
        0.25,
        "left",
        HUE.said,
      ),
    ),
  ];
}
/** One dip or rise, `deep` at its middle. */
const swell = (u: number, a: number, b: number, deep: number): number =>
  u <= a || u >= b
    ? 0
    : (deep * (1 - libm.cos((2 * Math.PI * (u - a)) / (b - a)))) / 2;
function kinds({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed(
      "afterBaby",
      "After having a baby",
      [],
      [COL[0], 2.4],
      WIDE,
      HUE.plain,
      1,
      [
        ...mood([COL[0], 0], (u) => swell(u, 0.16, 0.94, -0.95), [
          [0.02, "birth"],
          [0.5, "months later"],
        ]),
        ...small(
          "says",
          [
            "More than 10 of 100 women have",
            "depression in pregnancy or after",
            "birth (World Health Organization).",
            "Fathers and partners can too. The",
            "baby blues pass within two weeks;",
            "this lasts, and there is good help.",
            "It is no sign of a bad parent.",
          ],
          [COL[0], -0.52],
        ),
      ],
    ),
    ...listed(
      "darkMonths",
      "In winter",
      [],
      [COL[1], 2.4],
      WIDE,
      HUE.plain,
      comes(t, 1),
      [
        ...mood(
          [COL[1], 0],
          (u) =>
            swell(u, 0.02, 0.28, -0.9) +
            swell(u, 0.37, 0.63, -0.9) +
            swell(u, 0.72, 0.98, -0.9),
          [
            [0.05, "winter"],
            [0.4, "winter"],
            [0.75, "winter"],
          ],
        ),
        ...small(
          "says",
          [
            "Seasonal affective disorder: low in",
            "the dark months, and gone in spring",
            "and summer. Many people sleep and",
            "eat more. It is thought to have to",
            "do with less daylight; just how",
            "isn't known.",
          ],
          [COL[1], -0.52],
        ),
      ],
    ),
    ...listed(
      "highsToo",
      "Bipolar disorder",
      [],
      [COL[2], 2.4],
      WIDE,
      HUE.plain,
      comes(t, 2),
      [
        ...mood(
          [COL[2], 0],
          (u) =>
            swell(u, 0.04, 0.3, 0.85) +
            swell(u, 0.36, 0.66, -0.95) +
            swell(u, 0.76, 0.97, 0.7),
          [
            [0.11, "high"],
            [0.47, "low"],
            [0.81, "high"],
          ],
        ),
        ...small(
          "says",
          [
            "Lows like depression, and also",
            "highs: little need for sleep, racing",
            "thoughts, a lot of energy, risks",
            "someone wouldn't usually take. It",
            "needs different medicines, so it",
            "matters to tell a doctor about the",
            "highs too.",
          ],
          [COL[2], -0.52],
        ),
      ],
    ),
    helpNow(),
    ...titles("Related kinds", KINDS_SAID[saidAt(t)]!),
  ];
}

// ----- What is known of the cause ---------------------------------------------------------------------------------

/** How many times as likely, or as high the odds, compared with people without it. */
export const RAISES = [
  {
    key: "hardEvent",
    name: "a hard event, in the month it happens",
    times: 5.6,
  },
  {
    key: "inFamily",
    name: "a parent, brother or sister who had it",
    times: 2.8,
  },
  { key: "alone", name: "often feeling lonely", times: 2.3 },
  { key: "sleepless", name: "lasting trouble sleeping", times: 2.3 },
] as const;
export const PER_TIME = 0.56;
export const CAUSE_SAID = [
  "Many things raise the odds. None of them decides it, and often several come together.",
  "“A chemical imbalance” is too simple. So is saying that serotonin has no part in it.",
  "A lot isn't known yet. Having it is nothing to be ashamed of.",
] as const;
function cause({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed(
      "raises",
      "What raises the odds",
      [],
      [COL[0], 2.4],
      WIDE,
      HUE.counted,
      1,
      [
        ...RAISES.flatMap(({ key, name, times }, i) => {
          const y = 1.97 - i * 0.66;
          return [
            word(`${key}Name`, name, [COL[0], y], 0.25, "left", HUE.said),
            facets(
              [box(COL[0], y - 0.33, COL[0] + times * PER_TIME, y - 0.11)],
              HUE.counted,
              { key, ...BEHIND },
            ),
            word(
              `${key}Says`,
              `${times} times`,
              [COL[0] + times * PER_TIME + 0.1, y - 0.31],
              0.25,
              "left",
            ),
          ];
        }),
        ...small(
          "from",
          [
            "The odds, compared with people",
            "without it: twin sisters in the US",
            "(1999), and reviews of studies (2000,",
            "2022 and 2016). Abuse and long",
            "illness raise them too. In 60 countries",
            "9 to 23 of 100 people with a long",
            "illness had depression (2007).",
          ],
          [COL[0], -0.72],
        ),
      ],
    ),
    ...listed(
      "imbalance",
      "Is it too little serotonin?",
      [
        "On the whole, people with depression haven't been found to have less of it: a",
        "2023 review put 17 earlier reviews and large studies together, and found no",
        "steady link. Other researchers answer that it left much out, and that serotonin",
        "does have a part. In one small study from 2023, the brains of 17 people with",
        "depression released less of it than those of 20 without.",
      ],
      [-2.0, 2.4],
      9.35,
      HUE.plain,
      comes(t, 1),
    ),
    ...listed(
      "notTheMedicine",
      "That says nothing against the medicines",
      [
        "Whether a medicine helps is found out by comparing it with a placebo, and",
        "some people are helped. That doesn't have to mean that it fixes the cause.",
      ],
      [-2.0, -0.05],
      9.35,
      HUE.gain,
      comes(t, 1),
    ),
    ...listed(
      "notKnown",
      "What isn't known",
      [
        "• why one person gets it after a hard time, and another doesn't",
        "• just how it changes the brain: there is no scan or blood test for it",
        "• how the medicines work, and whom which treatment will help",
      ],
      [-2.0, -1.5],
      9.35,
      HUE.none,
      comes(t, 2),
    ),
    helpNow(),
    ...titles("What is known of the cause", CAUSE_SAID[saidAt(t)]!),
  ];
}

// ----- Who has it -------------------------------------------------------------------------------------------------

/** Of 100 adults in the world in 2023 (World Health Organization). */
export const HAVE = { men: 4, women: 6 } as const;
/** Of 100 people with a new episode, how many had recovered by then (Spijker and others 2002). */
export const RECOVERED = [
  { key: "months3", name: "3 months", n: 50 },
  { key: "months6", name: "6 months", n: 63 },
  { key: "months12", name: "12 months", n: 76 },
  { key: "months24", name: "24 months", n: 80 },
] as const;
/** Of 100 people after a first episode, over up to 23 years (Eaton and others 2008). */
export const AFTERWARDS = { never: 50, again: 35, stays: 15 } as const;
export const WHO_SAID = [
  "It is one of the most common illnesses there are: about 322 million people have it.",
  "For half of the people it is over within three months. For some it takes much longer.",
  "It can come back, and for about half it doesn't.",
] as const;
function who({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed("haveIt", "Who has it", [], [COL[0], 2.4], WIDE, HUE.counted, 1, [
      hundred(
        "men",
        [["counted", HAVE.men, HUE.counted]],
        [COL[0] + 0.07, 1.88],
      ),
      hundred(
        "women",
        [["counted", HAVE.women, HUE.counted]],
        [COL[0] + 2.47, 1.88],
      ),
      word("menSays", "4 of 100 men", [COL[0], 0.12], 0.25, "left"),
      word("womenSays", "6 of 100 women", [COL[0] + 2.4, 0.12], 0.25, "left"),
      ...small(
        "says",
        [
          "Adults, worldwide, in 2023 (World",
          "Health Organization). At 70 and older",
          "it is about 5 of 100. It may be missed",
          "more often in men. In countries with",
          "high incomes only about a third get",
          "any treatment.",
        ],
        [COL[0], -0.4],
      ),
    ]),
    ...listed(
      "howLong",
      "How many of 100 were over it",
      [],
      [COL[1], 2.4],
      WIDE,
      HUE.gain,
      comes(t, 1),
      [
        ...RECOVERED.flatMap(({ key, name, n }, i) => {
          const y = 1.78 - i * 0.42;
          return [
            word(
              `${key}Name`,
              name,
              [COL[1], y - 0.09],
              0.25,
              "left",
              HUE.said,
            ),
            ...gauge(
              key,
              [COL[1] + 1.35, y],
              2.75,
              n / 100,
              HUE.gain,
              String(n),
            ),
          ];
        }),
        ...small(
          "says",
          [
            "Adults in the Netherlands with a new",
            "episode, treated or not, followed for",
            "two years (2002). Nearly 20 of 100",
            "still had it then. That is a reason",
            "to get help early, and to go back for",
            "more when it doesn't lift.",
          ],
          [COL[1], -0.06],
        ),
      ],
    ),
    ...listed(
      "comesBack",
      "After a first time",
      [],
      [COL[2], 2.4],
      WIDE,
      HUE.plain,
      comes(t, 2),
      [
        hundred(
          "years23",
          [
            ["never", AFTERWARDS.never, HUE.gain],
            ["again", AFTERWARDS.again, HUE.again],
            ["stays", AFTERWARDS.stays, HUE.low],
          ],
          [COL[2] + 0.07, 1.88],
        ),
        ...small(
          "neverSays",
          ["50 got over it, and", "it never came back"],
          [COL[2] + 1.65, 1.8],
        ),
        ...small("againSays", ["35 had it again"], [COL[2] + 1.65, 1.06]),
        ...small(
          "staysSays",
          ["15 were never free", "of it for a whole year"],
          [COL[2] + 1.65, 0.66],
        ),
        ...small(
          "says",
          [
            "Of 100: worked out from 92 people in",
            "Baltimore, US, followed for up to",
            "23 years (2008). Treatment that goes",
            "on for a while after feeling better",
            "makes it less likely to come back.",
          ],
          [COL[2], -0.06],
        ),
      ],
    ),
    helpNow(),
    ...titles("Who has it, and how long it lasts", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- What treatments do -----------------------------------------------------------------------------------------

/** Of 100: at least half of the signs gone, and worse than before, with talking therapy and with usual care (Cuijpers and others 2021). */
export const THERAPY = {
  better: 41,
  usual: 17,
  worse: 5,
  worseUsual: 12,
} as const;
/** Of 100: much better in trials (Stone and others 2022), and signs after stopping (Henssler and others 2024), with a medicine and with a placebo. */
export const MEDICINE = {
  much: 24.5,
  muchPlacebo: 9.6,
  stopping: 31,
  stoppingPlacebo: 17,
} as const;
/** Of 100: at least half of the signs gone with magnetic stimulation and with a sham (Berlim and others 2014), and stopped for its side effects (Janicak and others 2008). */
export const MAGNETIC = { better: 29, sham: 10, stopped: 4.5 } as const;
export const TREATED_SAID = [
  "Compared directly, talking therapy does about as well as medicine, and the gain tends to last.",
  "Medicine helps some people a lot. It has side effects, and stopping it can bring symptoms.",
  "Exercise may help too, and about as much as talking therapy does.",
  "When other treatments haven't helped, stimulating the brain can.",
] as const;
const GAUGE = 2.85;
interface Bar {
  readonly key: string;
  readonly name: string;
  readonly n: number;
  readonly fill: string;
}
function treated({ step: t }: DepressionBuild): Element[] {
  const side = (
    k: string,
    [x, y]: Vec,
    rows: readonly Bar[],
    words: readonly string[] = [],
  ): Element =>
    group({ key: k }, [
      ...rows.flatMap((b, i) => [
        word(
          `${b.key}Name`,
          b.name,
          [x, y - 0.5 - i * 0.62],
          0.25,
          "left",
          HUE.said,
        ),
        ...gauge(
          b.key,
          [x, y - 0.72 - i * 0.62],
          GAUGE,
          b.n / 100,
          b.fill,
          String(b.n),
        ),
      ]),
      ...(words.length === 0
        ? []
        : [
            facets(
              [box(x, y - 0.6, x + 0.07, y - 1.48)],
              k === "gain" ? HUE.gain : HUE.harm,
              {
                key: "sideMark",
                ...BEHIND,
              },
            ),
            ...small("words", words, [x + 0.2, y - 0.77]),
          ]),
    ]);
  const panel = (
    key: string,
    heading: string,
    [x, y]: Vec,
    gain: Element,
    harm: Element,
    says: readonly string[],
    plain: number,
  ): Element[] =>
    part(
      key,
      [
        facets([box(x, y + 0.33, x + 7.0, y + 0.4)], HUE.plain, {
          key: "band",
          ...BEHIND,
        }),
        head(heading, [x, y - 0.05]),
        gain,
        harm,
        ...small("says", says, [x, y - 1.76]),
      ],
      plain,
    );
  const [L, R, A, B] = [-7.45, 0.3, 2.4, -0.3];
  const H = 3.65;
  return [
    ...panel(
      "talking",
      "Talking therapy, of 100 people",
      [L, A],
      side(
        "gain",
        [L, A],
        [
          {
            key: "talkBetter",
            name: "half of it gone, or more",
            n: THERAPY.better,
            fill: HUE.gain,
          },
          {
            key: "talkUsual",
            name: "with usual care",
            n: THERAPY.usual,
            fill: HUE.without,
          },
        ],
      ),
      side(
        "harm",
        [L + H, A],
        [
          {
            key: "talkWorse",
            name: "got worse",
            n: THERAPY.worse,
            fill: HUE.harm,
          },
          {
            key: "talkWorseUsual",
            name: "with usual care",
            n: THERAPY.worseUsual,
            fill: HUE.without,
          },
        ],
      ),
      [
        "After about two months, in 228 trials (a 2021 review).",
        "No kind of therapy did clearly better than the others.",
      ],
      1,
    ),
    ...panel(
      "byMedicine",
      "Medicine, of 100 people",
      [R, A],
      side(
        "gain",
        [R, A],
        [
          {
            key: "medMuch",
            name: "much better",
            n: MEDICINE.much,
            fill: HUE.gain,
          },
          {
            key: "medPlacebo",
            name: "with a placebo",
            n: MEDICINE.muchPlacebo,
            fill: HUE.without,
          },
        ],
      ),
      side(
        "harm",
        [R + H, A],
        [
          {
            key: "medStopping",
            name: "symptoms on stopping it",
            n: MEDICINE.stopping,
            fill: HUE.harm,
          },
          {
            key: "medStoppingPlacebo",
            name: "stopping a placebo",
            n: MEDICINE.stoppingPlacebo,
            fill: HUE.without,
          },
        ],
      ),
      [
        "73,388 people in trials (2022); 21,002 who stopped (2024).",
        "Also: nausea, headaches, poor sleep, trouble with sex.",
      ],
      comes(t, 1),
    ),
    ...panel(
      "moving",
      "Exercise",
      [L, B],
      side(
        "gain",
        [L, B],
        [],
        ["about as much help as", "talking therapy, in ten", "small trials"],
      ),
      side(
        "harm",
        [L + H, B],
        [],
        ["not common: sore or", "hurt muscles and", "joints"],
      ),
      [
        "73 trials, 4,985 people (a 2026 review). How much it helps",
        "is uncertain: the most careful trials found a smaller gain.",
      ],
      comes(t, 2),
    ),
    ...panel(
      "stimulating",
      "Magnetic stimulation, of 100 people",
      [R, B],
      side(
        "gain",
        [R, B],
        [
          {
            key: "magBetter",
            name: "half of it gone, or more",
            n: MAGNETIC.better,
            fill: HUE.gain,
          },
          {
            key: "magSham",
            name: "with a sham",
            n: MAGNETIC.sham,
            fill: HUE.without,
          },
        ],
      ),
      side(
        "harm",
        [R + H, B],
        [
          {
            key: "magStopped",
            name: "stopped: side effects",
            n: MAGNETIC.stopped,
            fill: HUE.harm,
          },
        ],
      ),
      [
        "1,371 people (2014); 325 people (2008), often a headache.",
        "Electric (ECT), under anesthesia: 41 of 100, in 170 people",
        "(US, 2023). Memory is worse, mostly for days to weeks.",
      ],
      comes(t, 3),
    ),
    word(
      "measures",
      "Measures differ: compare a bar with the one below it.",
      [-7.45, -2.77],
      0.25,
      "left",
      HUE.said,
    ),
    helpNow(),
    ...titles("What treatments do", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- Finding what works -----------------------------------------------------------------------------------------

/** Of 100 who took each treatment in turn, in how many hardly a sign was left (Rush and others 2006). */
export const TRIES = [
  { key: "first", name: "the 1st treatment", n: 37 },
  { key: "second", name: "the 2nd, for the rest", n: 31 },
  { key: "third", name: "the 3rd", n: 14 },
  { key: "fourth", name: "the 4th", n: 13 },
] as const;
/** Of 100, depressed again within a year: those who stayed on their medicine and those who stopped (Lewis and others 2021). */
export const STAYED = { on: 39, off: 56 } as const;
export const FINDING_SAID = [
  "The first treatment often isn't the one that works. That says nothing about the person.",
  "In the first weeks on a medicine, someone should watch closely, especially with young people.",
  "A medicine is stopped slowly, together with a doctor, and not as soon as things are better.",
] as const;
function finding({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed(
      "nextTry",
      "Hardly a sign left, of 100",
      [],
      [COL[0], 2.4],
      WIDE,
      HUE.gain,
      1,
      [
        ...TRIES.flatMap(({ key, name, n }, i) => {
          const y = 1.97 - i * 0.62;
          return [
            word(`${key}Name`, name, [COL[0], y], 0.25, "left", HUE.said),
            ...gauge(
              key,
              [COL[0], y - 0.22],
              4.0,
              n / 100,
              HUE.gain,
              String(n),
            ),
          ];
        }),
        ...small(
          "says",
          [
            "3,671 adults in the US, each next step",
            "for those not well yet (2006). Counted",
            "again in 2023, by stricter rules,",
            "35 of 100 got there in all, not 67.",
          ],
          [COL[0], -0.62],
        ),
      ],
    ),
    ...listed(
      "firstWeeks",
      "The first weeks",
      [
        "Most take 4 to 8 weeks to work. Sleep,",
        "appetite and concentration often get",
        "better before the mood does.",
        "“In some cases, children, teenagers,",
        "and young adults under 25 years may",
        "experience an increase in suicidal",
        "thoughts or behavior when taking",
        "antidepressants, especially in the",
        "first few weeks after starting or when",
        "the dose is changed.”",
        "(National Institute of Mental Health)",
        "If that happens: a doctor at once, or",
        "the help below.",
      ],
      [COL[1], 2.4],
      WIDE,
      HUE.harm,
      comes(t, 1),
    ),
    ...listed(
      "stoppingIt",
      "Depressed again in a year, of 100",
      [],
      [COL[2], 2.4],
      WIDE,
      HUE.plain,
      comes(t, 2),
      [
        word(
          "onName",
          "stayed on their medicine",
          [COL[2], 1.97],
          0.25,
          "left",
          HUE.said,
        ),
        ...gauge(
          "on",
          [COL[2], 1.75],
          4.0,
          STAYED.on / 100,
          HUE.sign,
          String(STAYED.on),
        ),
        word(
          "offName",
          "stopped it, over some weeks",
          [COL[2], 1.35],
          0.25,
          "left",
          HUE.said,
        ),
        ...gauge(
          "off",
          [COL[2], 1.13],
          4.0,
          STAYED.off / 100,
          HUE.sign,
          String(STAYED.off),
        ),
        ...small(
          "says",
          [
            "478 adults in the UK who felt well",
            "after long treatment (2021). So nearly",
            "half of those who stopped stayed well.",
            "Stopping suddenly can bring dizziness,",
            "nausea and bad sleep. That isn't",
            "addiction, and it is less likely when it",
            "is taken down step by step.",
            "When and how: that is planned",
            "together with a doctor.",
          ],
          [COL[2], 0.62],
        ),
      ],
    ),
    helpNow(),
    ...titles("Finding what works", FINDING_SAID[saidAt(t)]!),
  ];
}

// ----- What someone close can do ----------------------------------------------------------------------------------

export const CLOSE_SAID = [
  "Afraid for someone? Asking about suicide doesn't put the thought there. It opens a door.",
  "Small, ordinary things count. You don't have to have the answer.",
  "Say that you are there. You don't have to cheer them up.",
] as const;
/** Two people sitting on a bench, from the front, one a little bowed, the other's arm around them. */
function bench([x, y]: Vec): Element[] {
  const across = (up: number): Vec[] => [
    [x - 1.35, y + up],
    [x + 1.35, y + up],
  ];
  const sitting = (
    key: string,
    at: number,
    bow: number,
    color: string,
  ): Element =>
    group({ key }, [
      bars(
        [-1, 1].map((s): Vec[] => [
          [at + s * 0.12, y + 0.5],
          [at + s * 0.21, y + 0.4],
          [at + s * 0.2, y + 0.06],
        ]),
        color,
        0.17,
        "legs",
      ),
      bars(
        [
          [
            [at, y + 0.66],
            [at + bow * 0.5, y + 0.96],
          ],
        ],
        color,
        0.46,
        "torso",
      ),
      dots([[at + bow, y + 1.4 - Math.abs(bow) * 0.35, 0.19]], color, {
        key: "face",
      }),
    ]);
  return [
    bars(
      [
        across(0.92),
        across(0.7),
        ...[-1, 1].map((s): Vec[] => [
          [x + s * 1.2, y + 0.98],
          [x + s * 1.2, y + 0.04],
        ]),
      ],
      HUE.bench,
      0.1,
      "back",
    ),
    bars([across(0.42)], HUE.bench, 0.15, "seat"),
    sitting("bowed", x - 0.33, 0.1, HUE.person),
    sitting("friend", x + 0.33, -0.03, HUE.friend),
    bars(
      [
        [
          [x + 0.2, y + 1.0],
          [x - 0.2, y + 1.04],
          [x - 0.52, y + 0.9],
        ],
      ],
      HUE.friend,
      0.12,
      "armAround",
    ),
  ];
}
function close({ step: t }: DepressionBuild): Element[] {
  return [
    ...listed(
      "afraidForThem",
      "If you are afraid for them",
      [
        "• ask plainly: “Are you thinking",
        "   about suicide?”",
        "• listen, and don't judge or argue",
        "• don't keep it a secret",
        "• stay with them, and help them call",
        "   988, a crisis line or a doctor",
        "• a life in danger: the emergency",
        "   number, at once. Don't leave them",
        "   alone.",
        "• stay in touch afterward",
      ],
      [COL[0], 2.4],
      WIDE,
      HUE.help,
    ),
    ...listed(
      "ordinaryDays",
      "On ordinary days",
      [
        "• cook, shop or clean with them",
        "• ask them along for a walk, and ask",
        "   again another day",
        "• offer to go with them to the doctor",
        "• be patient: it takes time",
        "• don't push them to talk",
        "• take care of yourself too, and",
        "   talk to someone about it",
      ],
      [COL[1], 2.4],
      WIDE,
      HUE.friend,
      comes(t, 1),
    ),
    ...listed(
      "whatToSay",
      "What can help to hear",
      [
        "• “How are you, really?”",
        "• “I have time. I'm listening.”",
        "• “I can see how hard this is.”",
        "• “You don't have to deal with this",
        "   alone.”",
        "And what doesn't:",
        "• “Snap out of it.”",
        "• “Pull yourself together.”",
      ],
      [COL[2], 2.4],
      WIDE,
      HUE.friend,
      comes(t, 2),
    ),
    ...part("sideBySide", bench([0.05, -2.72])),
    helpNow(),
    ...titles("What someone close can do", CLOSE_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<DepressionView, (b: DepressionBuild) => readonly Element[]>
> = { what, course, looks, kinds, cause, who, treated, finding, close };
const SILHOUETTE: Readonly<Record<DepressionView, readonly string[]>> = {
  what: ["sadness"],
  course: ["way"],
  looks: ["inMen"],
  kinds: ["afterBaby"],
  cause: ["raises"],
  who: ["haveIt"],
  treated: ["talking"],
  finding: ["nextTry"],
  close: ["afraidForThem"],
};
const INKED = ["ground", "band"] as const;
export const drawDepression = (b: DepressionBuild): Element[] => [
  group(
    { key: "depressionDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const DEPRESSION_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function depressionAnchors(b: DepressionBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  const top = (i: number): Vec => [COL[i]! + 0.45, 2.76];
  const all: Record<string, Vec> = { helpNow: [0, -2.98] };
  switch (b.shows) {
    case "what":
      return {
        ...all,
        sadness: [COL[0] + 0.2, 1.8],
        ...from(1, { depression: [COL[1] + 0.2, 1.8], goesWith: top(2) }),
        ...from(2, { isNot: [-7.0, -0.72] }),
      };
    case "course": {
      const [x, y] = wayAt(monthAt(t));
      const [u, v] = wayAt(monthAt(t) - 0.34);
      return {
        ...all,
        signs: [-7.2, 2.0],
        way: wayAt(4),
        someone: [x, y + 0.6],
        ...from(2, { besideThem: [u, v + 0.6] }),
      };
    }
    case "looks":
      return {
        ...all,
        inMen: top(0),
        noTest: [-7.0, -1.49],
        ...from(1, { inTeens: top(1) }),
        ...from(2, { laterYears: top(2) }),
      };
    case "kinds":
      return {
        ...all,
        afterBaby: [COL[0] + 0.55 * CHART.wide, 0.8],
        ...from(1, { darkMonths: [COL[1] + 0.5 * CHART.wide, 0.8] }),
        ...from(2, { highsToo: [COL[2] + 0.51 * CHART.wide, 0.8] }),
      };
    case "cause":
      return {
        ...all,
        raises: [COL[0] + 0.5, 1.75],
        ...from(1, { imbalance: [-1.5, 2.76], notTheMedicine: [-1.5, 0.31] }),
        ...from(2, { notKnown: [-1.5, -1.14] }),
      };
    case "who":
      return {
        ...all,
        haveIt: [COL[0] + 0.07, 1.88],
        ...from(1, { howLong: [COL[1] + 1.6, 1.78] }),
        ...from(2, { comesBack: [COL[2] + 0.07, 1.88] }),
      };
    case "treated":
      return {
        ...all,
        talking: [-7.2, 1.68],
        ...from(1, { byMedicine: [0.5, 1.68] }),
        ...from(2, { moving: [-7.0, 0.06] }),
        ...from(3, { stimulating: [0.5, -1.02] }),
      };
    case "finding":
      return {
        ...all,
        nextTry: [COL[0] + 0.3, 1.75],
        ...from(1, { firstWeeks: top(1) }),
        ...from(2, { stoppingIt: [COL[2] + 0.3, 1.75] }),
      };
    default:
      return {
        ...all,
        afraidForThem: top(0),
        sideBySide: [0.05, -2.3],
        ...from(1, { ordinaryDays: top(1) }),
        ...from(2, { whatToSay: top(2) }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("what")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  sadness: MAIN,
  depression: `${MAIN}, from step 1`,
  goesWith: `${MAIN}, from step 1`,
  isNot: `${MAIN}, at step 2`,
  signs: IN("course"),
  way: IN("course"),
  someone: IN("course"),
  besideThem: `${IN("course")} from step 2`,
  inMen: IN("looks"),
  noTest: IN("looks"),
  inTeens: `${IN("looks")} from step 1`,
  laterYears: `${IN("looks")} at step 2`,
  afterBaby: IN("kinds"),
  darkMonths: `${IN("kinds")} from step 1`,
  highsToo: `${IN("kinds")} at step 2`,
  raises: IN("cause"),
  imbalance: `${IN("cause")} from step 1`,
  notTheMedicine: `${IN("cause")} from step 1`,
  notKnown: `${IN("cause")} at step 2`,
  haveIt: IN("who"),
  howLong: `${IN("who")} from step 1`,
  comesBack: `${IN("who")} at step 2`,
  talking: IN("treated"),
  byMedicine: `${IN("treated")} from step 1`,
  moving: `${IN("treated")} from step 2`,
  stimulating: `${IN("treated")} at step 3`,
  nextTry: IN("finding"),
  firstWeeks: `${IN("finding")} from step 1`,
  stoppingIt: `${IN("finding")} at step 2`,
  afraidForThem: IN("close"),
  sideBySide: IN("close"),
  ordinaryDays: `${IN("close")} from step 1`,
  whatToSay: `${IN("close")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "what" sadness beside depression, day by day, and what depression isn't; "course" one way it can go, sleep, energy, interest and hope sinking together and coming back; "looks" how it can look in men, in teens and in older people; "kinds" after having a baby, in winter, and bipolar disorder; "cause" what raises the odds, serotonin, and what isn't known; "who" who has it, how long it lasts and how often it comes back; "treated" what talking therapy, medicine, exercise and stimulation gain and harm; "finding" when the first treatment doesn't work, the first weeks of a medicine, and stopping one; "close" what someone close can do and say, first if they are afraid for them. */
  shows: z.enum(DEPRESSION_VIEWS).default("what"),
  /** "what": 0 sadness, 1 depression, 2 what it isn't. "course": 0 before, 1 sinking, 2 at its lowest, 3 lifting, 4 well again. "looks": 0 men, 1 children and teens, 2 older people. "kinds": 0 after a baby, 1 winter, 2 bipolar disorder. "cause": 0 what raises the odds, 1 serotonin, 2 what isn't known. "who": 0 how many, 1 how long, 2 whether it comes back. "treated": 0 talking therapy, 1 medicine, 2 exercise, 3 stimulation. "finding": 0 one try after another, 1 the first weeks, 2 stopping. "close": 0 if they may be in danger, 1 ordinary days, 2 what to say. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): DepressionBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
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

export const Depression = component({
  describe:
    "What depression is and isn't, how it can go and come back, what is known of the cause, who has it, what treatments do, and what someone close can do. Every view says where to get help now.",
  props,
  presets: "asset",
  render: (p: Props) => drawDepression(buildOf(p)),
  anchors: (p: Props) => depressionAnchors(buildOf(p)),
  bounds: () => DEPRESSION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawDepression(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
