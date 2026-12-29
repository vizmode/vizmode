/**
 * Osteoarthritis of the knee (notebooks/assets.md, "Osteoarthritis of the
 * knee"): a knee cut through from side to side, and what changes in it.
 *
 * "shows" picks the picture, and "step" goes through it: "changes" is the
 * whole joint changing, "pain" what in it can hurt, and how little an
 * X-ray says of that, "who" how many have it, what makes it likelier and
 * the load a knee bears, and "helps" what treatment aims at.
 *
 * One number, 0 to 1, changes the knee (`kneeAt`), and the amounts beside
 * it are measured from what is drawn (`amountsOf`), so they can't differ.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, ramp, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import type { Knee } from "./knee-change.ts";
import { boneAt, heightAt, kneeAt, liningAt } from "./knee-change.ts";
import { clamp } from "./kit.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

export const KNEE_VIEWS = ["changes", "pain", "who", "helps"] as const;
export type KneeView = (typeof KNEE_VIEWS)[number];
export const LAST: Readonly<Record<KneeView, number>> = {
  changes: 3,
  pain: 2,
  who: 2,
  helps: 2,
};
export interface KneeBuild {
  readonly shows: KneeView;
  readonly step: number;
  readonly outline?: string | undefined;
}

export const HUE = {
  said: "#8a8f98",
  bone: "#ecd9a8",
  cartilage: "#f4f8fb",
  fluid: "#8fc3df",
  calm: "#e8a7a2",
  sore: "#cf5161",
  capsule: "#8a776c",
  meniscus: "#5d8fb4",
  patch: "#d9785f",
  edge: "#6f6355",
  nerve: "#f0b21c",
  metal: "#8fa0b0",
  plastic: "#dfe9f2",
  men: "#2f8f9d",
  women: "#8a63b8",
  risk: "#c47a2c",
  load: "#4a7fb5",
  hurts: "#cf5161",
  not: "#9aa3ad",
  helps: "#2f8f88",
  part: "#7c93b8",
} as const;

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
  color: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, color),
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
  lines([[from, to]], 0.018, { key: `${key}Lead`, stroke: "#64727e" }),
];
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);

// ----- The knee --------------------------------------------------------------------------------------

/** Where the knee is drawn, and how large a millimeter is. */
export const K = 0.063;
const AT: Vec = [-3.75, -0.12];
export const put = ([x, y]: Vec): Vec => [AT[0] + x * K, AT[1] + y * K];
/** How far changed the knee is at each step of "changes". */
export const changeAt = (step: number): number => clamp(step / LAST.changes);
/** How far changed the knee of "pain" is. */
export const SORE = 0.8;

const layersOf = (k: Knee): Vec[][] =>
  k.layers.map((l) => [...l.on, ...l.face.toReversed()].map(put));
const sides = ["outer", "inner"] as const;

/** The joint this far changed, all its parts named. */
const joint = (c: number): Element[] => {
  const k = kneeAt(c);
  const red = (liningAt(c) - liningAt(0)) / (liningAt(1) - liningAt(0));
  const bone = (key: "femur" | "tibia"): Element =>
    group({ key }, [
      facets([k[key].map(put)], HUE.bone, { key: "body" }),
      path(P.polyline(k[key].map(put), true), {
        key: "edge",
        fill: null,
        stroke: HUE.edge,
        width: 0.022,
      }),
    ]);
  return [
    ...part("lining", [
      facets(
        sides.map((s) =>
          [...k.capsule[s], ...k.lining[s].toReversed()].map(put),
        ),
        mix(HUE.calm, HUE.sore, red),
        { key: "body" },
      ),
    ]),
    ...part("fluid", [facets([k.within.map(put)], HUE.fluid, { key: "body" })]),
    bone("femur"),
    bone("tibia"),
    ...part(
      "boneChange",
      k.patch.length === 0
        ? []
        : [
            soft([k.patch.map(put)], HUE.patch, {
              key: "body",
              opacity: 0.3 + 0.5 * boneAt(c),
            }),
          ],
    ),
    ...part("cartilage", [
      facets(layersOf(k), HUE.cartilage, { key: "body" }),
      lines(
        k.layers.map((l) => l.face.map(put)),
        0.016,
        { key: "face", stroke: "#8fa3b5" },
      ),
    ]),
    ...part("menisci", [
      facets(
        sides.map((s) => k.menisci[s].map(put)),
        HUE.meniscus,
        { key: "body" },
      ),
    ]),
    ...part("capsule", [
      lines(
        sides.map((s) => k.capsule[s].map(put)),
        0.045,
        { key: "line", stroke: HUE.capsule },
      ),
    ]),
  ];
};

const areaOf = (loop: readonly Vec[]): number =>
  Math.abs(
    loop.reduce((n, [x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length]!;
      return n + x * v - u * y;
    }, 0),
  ) / 2;
export interface Amounts {
  /** Both cartilages where the bones meet on the inner side, in millimeters. */
  readonly cartilage: number;
  /** Between the bones there. */
  readonly space: number;
  /** How far the largest spur stands out over the healthy edge. */
  readonly spur: number;
  /** The lining's area, and the fluid's beside the bones, as times what they are in a healthy knee. */
  readonly lining: number;
  readonly fluid: number;
}
const MEET = 24;
function measured(k: Knee): Omit<Amounts, "spur"> & { edge: number } {
  const of = (bone: "femur" | "tibia"): number => {
    const l = k.layers.find((q) => q.bone === bone && q.side === "inner")!;
    return Math.abs(heightAt(l.on, MEET) - heightAt(l.face, MEET));
  };
  const lining = sides.reduce(
    (n, s) => n + areaOf([...k.capsule[s], ...k.lining[s].toReversed()]),
    0,
  );
  return {
    cartilage: of("femur") + of("tibia"),
    space: k.space.inner,
    edge: Math.max(...k.tibia.map((p) => p[0])),
    lining,
    // What the lining closes in at the sides, less the bones' own edges.
    fluid: sides.reduce((n, s) => {
      const line = k.lining[s];
      return n + areaOf(line);
    }, 0),
  };
}
/** What is drawn, measured from it. */
export function amountsOf(c: number): Amounts {
  const [now, first] = [measured(kneeAt(c)), measured(kneeAt(0))];
  return {
    cartilage: now.cartilage,
    space: now.space,
    spur: Math.max(0, now.edge - first.edge),
    lining: now.lining / first.lining,
    fluid: now.fluid / first.fluid,
  };
}

// ----- "changes" ---------------------------------------------------------------------------------------

export const CHANGES_SAID = [
  "A healthy right knee, cut through from side to side. Smooth cartilage covers the ends of the bones.",
  "Cartilage thins and roughens, here on the inner side, and bone starts to grow at the edges.",
  "The lining thickens, more fluid gathers, and the bone under the worn place changes too.",
  "Late: little cartilage is left in places, the bones lie close, and spurs stand out at their edges.",
] as const;
const PANEL = 0.85;
/** The rows of amounts: how full each bar can get, and what it says. */
export const ROWS: readonly {
  readonly key: keyof Amounts;
  readonly name: string;
  readonly most: number;
  readonly says: (v: number) => string;
  readonly hue: string;
}[] = [
  {
    key: "cartilage",
    name: "cartilage, inner side",
    most: 6,
    says: (v) => `${v.toFixed(1)} mm`,
    hue: "#8fa9c0",
  },
  {
    key: "space",
    name: "space between the bones",
    most: 6,
    says: (v) => `${v.toFixed(1)} mm`,
    hue: "#7a8794",
  },
  {
    key: "spur",
    name: "largest bone spur",
    most: 6,
    says: (v) => (v < 0.05 ? "none" : `${v.toFixed(1)} mm`),
    hue: "#c9a24e",
  },
  {
    key: "lining",
    name: "lining",
    most: 6,
    says: (v) => (v < 1.05 ? "as usual" : `${v.toFixed(1)} times`),
    hue: HUE.sore,
  },
  {
    key: "fluid",
    name: "fluid at the sides",
    most: 6,
    says: (v) => (v < 1.05 ? "as usual" : `${v.toFixed(1)} times`),
    hue: "#5fa5cc",
  },
];
export const BAR = { x: 4.1, per: 0.33 } as const;

function changes({ step }: KneeBuild): Element[] {
  const c = changeAt(step);
  const a = amountsOf(c);
  const k = kneeAt(c);
  const onLining = k.capsule.outer[34]!;
  const onCartilage = k.layers.find(
    (l) => l.bone === "femur" && l.side === "outer",
  )!;
  const m = k.menisci.outer;
  return [
    ...joint(c),
    ...pointed(
      "femurSaid",
      "thigh bone",
      [-3.75, 2.72],
      "center",
      [-3.75, 2.6],
      put([0, 26]),
    ),
    ...pointed(
      "tibiaSaid",
      "shin bone",
      [-3.75, -3.32],
      "center",
      [-3.75, -3.08],
      put([-4, -32]),
    ),
    ...pointed(
      "cartilageSaid",
      "cartilage",
      [-7.45, 2.15],
      "left",
      [-6.75, 2.07],
      put(
        onCartilage.on[Math.floor(onCartilage.on.length * 0.42)]!.map(
          (v, i) => v - (i === 1 ? 0.8 : 0),
        ) as unknown as Vec,
      ),
    ),
    ...pointed(
      "liningSaid",
      "lining",
      [-7.45, 1.25],
      "left",
      [-7.1, 1.17],
      put(onLining),
    ),
    ...pointed(
      "meniscusSaid",
      "meniscus",
      [-7.45, -2.3],
      "left",
      [-6.95, -2.04],
      put([(m[10]![0] + m[18]![0]) / 2, (m[10]![1] + m[18]![1]) / 2]),
    ),
    group(
      { key: "amounts" },
      ROWS.flatMap((r, i) => {
        const y = 2.45 - i * 0.62;
        const v = a[r.key];
        return [
          group({ key: `${r.key}Row` }, [
            word(
              "name",
              r.name,
              [BAR.x - 0.15, y - 0.09],
              0.26,
              "right",
              HUE.said,
            ),
            ...(v < 0.05
              ? []
              : [
                  facets(
                    [box(BAR.x, y - 0.16, BAR.x + v * BAR.per, y + 0.16)],
                    r.hue,
                    {
                      key: "bar",
                    },
                  ),
                ]),
            word(
              "n",
              r.says(v),
              [BAR.x + (v < 0.05 ? 0 : v * BAR.per) + 0.12, y - 0.09],
              0.27,
              "left",
              HUE.said,
            ),
          ]),
        ];
      }),
    ),
    ...small(
      "note",
      [
        "The first 3.6 mm is the mean of 686 US adults without it",
        "(Eckstein 2010). The rest is one example: knees differ,",
        "and it doesn't always get worse (NHS).",
      ],
      [PANEL, -0.75],
    ),
    ...small(
      "wear",
      [
        "It isn't simply wear. The joint also tries to mend itself,",
        "and inflammation plays a part.",
      ],
      [PANEL, -1.95],
    ),
    ...small(
      "other",
      [
        "Rheumatoid arthritis is another illness: there the body's",
        "own defenses attack the lining.",
      ],
      [PANEL, -2.8],
    ),
    ...titles(
      "Osteoarthritis of the knee: the whole joint changes",
      CHANGES_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "pain" ------------------------------------------------------------------------------------------------

export const PAIN_SAID = [
  "Cartilage has no nerves, so it can't hurt itself. The bone, the lining and other parts can.",
  "Pain tends to come and go with changed places in the bone, and with an inflamed lining.",
  "An X-ray doesn't say how much a knee hurts. In a US survey of 6,880 people of 25 to 74 (Hannan 2000):",
] as const;
/** The nerves drawn: each to a part that can hurt, in the knee's millimeters. */
export const nervesTo = (k: Knee): { to: string; way: Vec[] }[] => {
  const m = k.menisci;
  const at = (s: "inner" | "outer", i: number): Vec => {
    const [a, b] = [k.capsule[s][i]!, k.lining[s][i]!];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const rim = (s: "inner" | "outer"): Vec => {
    const l = m[s];
    const t = s === "inner" ? 1 : -1;
    const far = l.toSorted((p, q) => t * (q[0] - p[0]))[0]!;
    return [far[0] - t * 1.4, far[1]];
  };
  return [
    { to: "lining", way: [[56, 27], [57, 17], at("inner", 34)] },
    { to: "lining", way: [[-57, 27], [-57, 17], at("outer", 34)] },
    { to: "lining", way: [[60, -30], [57, -24], at("inner", 66)] },
    { to: "menisci", way: [[-59, -20], [-54, -14], rim("outer")] },
    { to: "menisci", way: [[60, -22], [52, -16], rim("inner")] },
    {
      to: "tibia",
      way: [
        [60, -36],
        [44, -32],
        [30, -24],
        [25, -18.5],
      ],
    },
    {
      to: "tibia",
      way: [
        [-60, -36],
        [-46, -31],
        [-32, -24],
        [-26, -17],
      ],
    },
    {
      to: "femur",
      way: [
        [58, 34],
        [42, 26],
        [30, 12],
        [24, 1],
      ],
    },
    {
      to: "femur",
      way: [
        [-58, 34],
        [-42, 27],
        [-30, 14],
        [-25, 3],
      ],
    },
  ];
};
/** Of 100 people, how many: with it on an X-ray, those whose knee hurt; with knee pain, those with it on an X-ray. */
export const XRAY = [
  {
    key: "onXray",
    who: "Of 100 with it on an X-ray",
    n: 47,
    yes: "47 had knee pain",
    no: "53 had none",
  },
  {
    key: "inPain",
    who: "Of 100 with knee pain",
    n: 15,
    yes: "15 had it on an X-ray",
    no: "85 didn't",
  },
] as const;
const hundred = (n: number, [x, y]: Vec, on: string): Element[] => {
  const at = (i: number): [number, number, number] => [
    x + (i % 10) * 0.33,
    y - Math.floor(i / 10) * 0.33,
    0.13,
  ];
  return [
    dots(
      Array.from({ length: n }, (_, i) => at(i)),
      on,
      { key: "yes" },
    ),
    dots(
      Array.from({ length: 100 - n }, (_, i) => at(i + n)),
      HUE.not,
      {
        key: "no",
      },
    ),
  ];
};

function pain({ step }: KneeBuild): Element[] {
  const k = kneeAt(SORE);
  const here = 1 - ramp(step, 1.05, 1.4);
  const nerves = 1 - 0.75 * ramp(step, 0.2, 0.8);
  const sore = ramp(step, 0.3, 0.9);
  const counts = ramp(step, 1.4, 1.9);
  const all = nervesTo(k);
  return [
    ...part(
      "knee",
      [
        ...joint(SORE),
        ...part(
          "nerves",
          [
            strokes(
              all.map((n) => n.way.map(put)),
              HUE.nerve,
              0.045,
              { key: "lines" },
            ),
            dots(
              all.map((n): [number, number, number] => {
                const [x, y] = put(n.way.at(-1)!);
                return [x, y, 0.085];
              }),
              HUE.nerve,
              { key: "ends" },
            ),
          ],
          nerves,
        ),
        ...part(
          "soreBone",
          [
            path(P.smooth(k.patch.map(put), true), {
              key: "ring",
              fill: null,
              stroke: HUE.hurts,
              width: 0.07,
            }),
          ],
          sore,
        ),
        ...part(
          "soreLining",
          [
            lines(
              sides.map((s) => k.capsule[s].map(put)),
              0.085,
              { key: "ring", stroke: HUE.hurts },
            ),
          ],
          sore,
        ),
      ],
      here,
    ),
    ...part(
      "nervesSaid",
      [
        word(
          "has",
          "nerves, drawn yellow",
          [0.85, 2.35],
          0.32,
          "left",
          mix(HUE.nerve, "#7a5a10", 0.35),
        ),
        ...small(
          "hasToo",
          [
            "in the bone, the lining, the capsule,",
            "the ligaments and the menisci",
          ],
          [0.85, 1.95],
        ),
        word("none", "no nerves", [0.85, 0.95], 0.32, "left", HUE.said),
        ...small("noneToo", ["in the cartilage, drawn white"], [0.85, 0.55]),
        ...small(
          "dye",
          [
            "One surgeon, awake, had both knees probed from inside.",
            "Cartilage behind the kneecap felt nothing. The lining",
            "at the front hurt badly (Dye 1998).",
          ],
          [0.85, -0.3],
        ),
      ],
      1 - ramp(step, 0.2, 0.55),
    ),
    ...part(
      "soreSaid",
      [
        word(
          "bone",
          "a changed place in the bone",
          [0.85, 2.35],
          0.32,
          "left",
          HUE.hurts,
        ),
        word(
          "lining",
          "an inflamed lining",
          [0.85, 1.8],
          0.32,
          "left",
          HUE.hurts,
        ),
        ...small(
          "zhang",
          [
            "In 570 people with it, scanned three times in 30 months,",
            "a knee hurt more often when these had grown, and pain",
            "went more often when the place in the bone had shrunk",
            "(Zhang 2011).",
          ],
          [0.85, 1.1],
        ),
        ...small(
          "nerve",
          [
            "Nerves can also grow more sensitive, so that a knee",
            "hurts more than what is seen in it would explain.",
          ],
          [0.85, -0.65],
        ),
      ],
      ramp(step, 0.5, 0.9) * (1 - ramp(step, 1.05, 1.4)),
    ),
    ...part(
      "xray",
      XRAY.map((x, i) => {
        const at = i === 0 ? -6.9 : 0.85;
        return group({ key: x.key }, [
          word("who", x.who, [at, 2.45], 0.32, "left"),
          ...hundred(x.n, [at + 0.15, 1.95], HUE.hurts),
          word("yesSaid", x.yes, [at + 3.65, 1.25], 0.29, "left", HUE.hurts),
          word("noSaid", x.no, [at + 3.65, 0.8], 0.29, "left", HUE.said),
        ]);
      }),
      counts,
    ),
    ...part(
      "still",
      small(
        "still",
        [
          "Still, it isn't unrelated: where one of a person's knees hurt and the other didn't,",
          "the one that hurt was more often the more changed (Neogi 2009).",
        ],
        [-6.9, -1.75],
      ),
      counts,
    ),
    ...small(
      "urgent",
      [
        "A joint that is suddenly very painful, hot and swollen can be infected: it needs urgent help.",
      ],
      [-7.45, -3.3],
    ),
    ...titles(
      "Why it hurts, and what an X-ray can't say",
      PAIN_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "who" ---------------------------------------------------------------------------------------------------

/** Of 100 people in France, 2007 to 2009, with pain and on an X-ray: the youngest looked at, and the oldest. */
export const AGES = [
  { key: "menYoung", name: "men, youngest group", n: 2.1, men: true },
  { key: "menOld", name: "men, oldest group", n: 10.1, men: true },
  { key: "womenYoung", name: "women, youngest group", n: 1.6, men: false },
  { key: "womenOld", name: "women, oldest group", n: 14.9, men: false },
] as const;
/** How many times the odds of new knee pain or osteoarthritis, over 50: Silverwood 2015, 46 studies. */
export const RISKS = [
  { key: "injury", name: "an earlier knee injury", n: 2.83 },
  { key: "obesity", name: "obesity", n: 2.66 },
  { key: "overweight", name: "overweight", n: 1.98 },
  { key: "female", name: "being a woman", n: 1.68 },
] as const;
/** The most a knee bears, in times the body's weight: measured in five people by a new knee that measures (Kutzner 2010). */
export const LOADS = [
  { key: "standing", name: "standing on both legs", n: 1.07 },
  { key: "walking", name: "walking", n: 2.61 },
  { key: "up", name: "going up stairs", n: 3.16 },
  { key: "down", name: "going down stairs", n: 3.46 },
] as const;
export const PER = { ages: 0.36, risks: 1.35, loads: 1.35 } as const;
export const WHO_SAID = [
  "It is more common with age, and in women over 50. France, 2007 to 2009, ages 40 to 75 (Guillemin 2011):",
  "What raises the odds, in people over 50: 46 studies together (Silverwood 2015).",
  "Every knee bears a load. It was measured inside the new knees of five people (Kutzner 2010).",
] as const;
function chart(
  key: string,
  head: string,
  rows: readonly { key: string; name: string; n: number; hue: string }[],
  per: number,
  says: (n: number) => string,
  opacity: number,
  whole?: number,
): Element[] {
  return part(
    key,
    [
      word("head", head, [-7.45, 2.6], 0.29, "left"),
      ...rows.map((r, i) => {
        const y = 1.85 - i * 0.8;
        const x = -3.6;
        return group({ key: r.key }, [
          word("name", r.name, [x - 0.18, y - 0.1], 0.29, "right", HUE.said),
          facets([box(x, y - 0.25, x + r.n * per, y + 0.25)], r.hue, {
            key: "bar",
          }),
          ...(whole === undefined
            ? []
            : [
                lines(
                  Array.from({ length: Math.floor(r.n) }, (_, j): Vec[] => [
                    [x + (j + 1) * per, y - 0.25],
                    [x + (j + 1) * per, y + 0.25],
                  ]),
                  0.03,
                  { key: "wholes", stroke: "#ffffff", cap: "butt" },
                ),
              ]),
          word(
            "n",
            says(r.n),
            [x + r.n * per + 0.15, y - 0.11],
            0.31,
            "left",
            HUE.said,
          ),
        ]);
      }),
    ],
    opacity,
  );
}
/** One chart gives way to the next. */
const turn = (step: number, n: number): number =>
  Math.min(
    n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15),
    1 - ramp(step, n + 0.05, n + 0.42),
  );
function who({ step }: KneeBuild): Element[] {
  return [
    ...chart(
      "ages",
      "Of 100 people, how many had it, with pain and on an X-ray",
      AGES.map((a) => ({ ...a, hue: a.men ? HUE.men : HUE.women })),
      PER.ages,
      (n) => n.toFixed(1),
      turn(step, 0),
    ),
    ...part(
      "agesNote",
      small(
        "note",
        [
          "How many are counted depends on the rule: on an X-ray alone, 37 of 100 US adults of 60 and older",
          "had it, and 12 of 100 had it with pain (Dillon 2006). Never one person's own chance.",
        ],
        [-7.45, -1.75],
      ),
      turn(step, 0),
    ),
    ...chart(
      "risks",
      "How many times the odds of a painful knee starting",
      RISKS.map((r) => ({ ...r, hue: HUE.risk })),
      PER.risks,
      (n) => `${n.toFixed(1)} times`,
      turn(step, 1),
    ),
    ...part(
      "risksNote",
      small(
        "note",
        [
          "By these studies about 1 in 4 new cases had to do with weight and 1 in 20 with an injury, so most had",
          "to do with neither. Age and family matter too, and so can work that strains the knee (NHS). These",
          "are the odds of many people together, never one person's own, and no one's fault.",
        ],
        [-7.45, -1.75],
      ),
      turn(step, 1),
    ),
    ...chart(
      "loads",
      "The most one knee bears, in times the body's whole weight",
      LOADS.map((r) => ({ ...r, hue: HUE.load })),
      PER.loads,
      (n) => `${n.toFixed(1)} times`,
      turn(step, 2),
      1,
    ),
    ...part(
      "loadsNote",
      small(
        "note",
        [
          "These are times each person's own weight, the mean of the five.",
          "In 142 older adults with it and overweight, each kilogram lost took about 4 kilograms off the knee at each step",
          "(Messier 2005).",
        ],
        [-7.45, -1.75],
      ),
      turn(step, 2),
    ),
    ...titles(
      "Who gets it, and the load a knee bears",
      WHO_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "helps" ---------------------------------------------------------------------------------------------------

/** Points less pain, of 100, just after the training: Lawford 2024, 139 trials together. */
export const EASED = [
  { key: "usual", name: "than with usual care or none", n: 13.14 },
  { key: "sham", name: "than with attention or a sham", n: 8.7 },
] as const;
/** The least a person is taken to notice, on the same scale. */
export const NOTICED = 12;
/** Of 100 new knees, how many are still in place after 25 years: 14 registries, Evans 2019. */
export const LASTS = [
  { key: "whole", name: "whole new knees", n: 82.3 },
  { key: "partial", name: "part of the knee", n: 69.8 },
] as const;
export const HELPS_SAID = [
  "Nothing yet undoes it. Treatment aims to keep the knee moving, with stronger muscles, and to ease the pain.",
  "For some, when that isn't enough: a new joint. The bones' worn ends are covered with metal and plastic.",
  "How long a new knee lasts: of 100, how many were still in place after 25 years (Evans 2019).",
] as const;
export const SCALE = { x: -6.9, wide: 13.2 } as const;
const onScale = (n: number): number => SCALE.x + (n / 100) * SCALE.wide;

/** The new joint: how much of each bone's end is cut away, and the parts put on, in the knee's millimeters. */
function newJoint(): { bones: Element[]; parts: Element[] } {
  const k = kneeAt(0);
  // Cut level: the thigh bone 1 mm up from its lowest place, the shin bone 13 mm below its top.
  const [up, down] = [6, -14.5];
  const keep = (loop: readonly Vec[], y: number, above: boolean): Vec[] =>
    loop.flatMap((p, i): Vec[] => {
      const q = loop[(i + 1) % loop.length]!;
      const [a, b] = [
        above ? p[1] >= y : p[1] <= y,
        above ? q[1] >= y : q[1] <= y,
      ];
      const cross: Vec[] =
        a === b
          ? []
          : [[p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]), y]];
      return a ? [p, ...cross] : cross;
    });
  const bone = (key: "femur" | "tibia", loop: Vec[]): Element =>
    group({ key }, [
      facets([loop.map(put)], HUE.bone, { key: "body" }),
      path(P.polyline(loop.map(put), true), {
        key: "edge",
        fill: null,
        stroke: HUE.edge,
        width: 0.022,
      }),
    ]);
  // The cap follows the thigh bone's own two rounds.
  const cap: Vec[] = [
    [-38, 12],
    [-38.5, 4],
    [-36, -3],
    [-30, -5.6],
    [-22, -5.6],
    [-14, -2.6],
    [-8, 1],
    [-4, 3.4],
    [4, 3.4],
    [8, 1],
    [14, -2.6],
    [22, -5.6],
    [31, -5.6],
    [37, -2.6],
    [41, 4],
    [42.5, 12],
    [39.5, 12],
    [38.5, up],
    [-35.5, up],
    [-35.5, 12],
  ];
  const plastic: Vec[] = [
    [-39, -3.2],
    [-34, -4.6],
    [-26, -6.1],
    [-18, -4.6],
    [-9, 0],
    [-4, 1.6],
    [4, 1.6],
    [9, 0],
    [18, -4.6],
    [26, -6.1],
    [33, -4.6],
    [36.5, -3.2],
    [36.5, -11],
    [-39, -11],
  ];
  const tray: Vec[] = [
    [-39.5, -11],
    [37, -11],
    [37, down],
    [6, down],
    [4, -33],
    [-6, -33],
    [-8, down],
    [-39.5, down],
  ];
  return {
    bones: [
      facets([box(-12, -4, 12, 9).map(put)], HUE.fluid, { key: "between" }),
      bone("femur", keep(k.femur, up, true)),
      bone("tibia", keep(k.tibia, down, false)),
    ],
    parts: [
      ...part("metal", [
        facets([cap.map(put), tray.map(put)], HUE.metal, { key: "body" }),
      ]),
      ...part("plastic", [
        facets([plastic.map(put)], HUE.plastic, { key: "body" }),
        path(P.polyline(plastic.map(put), true), {
          key: "edge",
          fill: null,
          stroke: "#8fa3b5",
          width: 0.02,
        }),
      ]),
    ],
  };
}

function helps({ step }: KneeBuild): Element[] {
  const fitted = newJoint();
  return [
    ...part(
      "moving",
      [
        word(
          "head",
          "After exercise programs, how much less pain, on a scale of 100",
          [-7.45, 2.6],
          0.29,
          "left",
        ),
        ...EASED.map((e, i) => {
          const y = 1.6 - i * 1.15;
          return group({ key: e.key }, [
            facets(
              [box(SCALE.x, y - 0.24, onScale(100), y + 0.24)],
              "#d5dce3",
              {
                key: "scale",
              },
            ),
            facets(
              [box(SCALE.x, y - 0.24, onScale(e.n), y + 0.24)],
              HUE.helps,
              {
                key: "bar",
              },
            ),
            word(
              "n",
              `${Math.round(e.n)} points less ${e.name}`,
              [SCALE.x, y + 0.36],
              0.29,
              "left",
              HUE.helps,
            ),
          ]);
        }),
        lines(
          EASED.map((_, i): Vec[] => {
            const y = 1.6 - i * 1.15;
            return [
              [onScale(NOTICED), y - 0.34],
              [onScale(NOTICED), y + 0.24],
            ];
          }),
          0.035,
          { key: "noticed", stroke: "#4d5863", dash: [0.1, 0.07], cap: "butt" },
        ),
        ...pointed(
          "noticedSaid",
          "about the least a person would notice: 12",
          [-4.4, -0.35],
          "left",
          [-4.45, -0.27],
          [onScale(NOTICED), 0.11],
        ),
        ...small(
          "sure",
          [
            "139 trials with 12,468 people, together (Lawford 2024). Moving got easier too, by about as much. How sure:",
            "low for pain, moderate for moving. It was measured just after the programs, and people knew what they got,",
            "which can make a difference look larger. No kind of exercise did better than another.",
          ],
          [-7.45, -1.35],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "replacement",
      [
        ...fitted.bones,
        ...fitted.parts,
        ...pointed(
          "metalSaid",
          "metal",
          [0.85, 1.35],
          "left",
          [0.78, 1.42],
          put([40.5, 6]),
        ),
        ...pointed(
          "plasticSaid",
          "plastic",
          [0.85, 0.35],
          "left",
          [0.78, 0.4],
          put([34, -7]),
        ),
        ...pointed(
          "traySaid",
          "metal",
          [0.85, -0.65],
          "left",
          [0.78, -0.6],
          put([35, -12.8]),
        ),
        ...small(
          "partial",
          [
            "In some knees only one side is replaced. Most people",
            "find daily life better with it, but some still have pain",
            "or stiffness, and any operation has risks (NHS).",
          ],
          [0.85, -1.75],
        ),
      ],
      turn(step, 1),
    ),
    ...part(
      "lasts",
      [
        ...LASTS.map((l, i) => {
          const at = i === 0 ? -6.9 : 0.85;
          const n = Math.round(l.n);
          return group({ key: l.key }, [
            word("name", l.name, [at, 2.45], 0.32, "left"),
            dots(
              Array.from({ length: n }, (_, j): [number, number, number] => [
                at + 0.15 + (j % 10) * 0.33,
                1.95 - Math.floor(j / 10) * 0.33,
                0.13,
              ]),
              HUE.helps,
              { key: "yes" },
            ),
            dots(
              Array.from(
                { length: 100 - n },
                (_, j): [number, number, number] => [
                  at + 0.15 + ((j + n) % 10) * 0.33,
                  1.95 - Math.floor((j + n) / 10) * 0.33,
                  0.13,
                ],
              ),
              HUE.not,
              { key: "no" },
            ),
            word(
              "yesSaid",
              `${n} still in place`,
              [at + 3.65, 1.25],
              0.29,
              "left",
              HUE.helps,
            ),
            word(
              "noSaid",
              `${100 - n} redone`,
              [at + 3.65, 0.8],
              0.29,
              "left",
              HUE.said,
            ),
          ]);
        }),
        ...small(
          "note",
          [
            "From 14 joint registries for whole knees, and 4 for part. These knees were put in",
            "25 years or more ago, and newer ones may last a different time.",
          ],
          [-6.9, -1.75],
        ),
      ],
      turn(step, 2),
    ),
    ...titles("What treatment aims at", HELPS_SAID[saidAt(step)]!),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<KneeView, (b: KneeBuild) => readonly Element[]>> = {
  changes,
  pain,
  who,
  helps,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<KneeView, readonly string[]>> = {
  changes: ["femur", "tibia"],
  pain: ["knee", "xray"],
  who: ["ages", "risks", "loads"],
  helps: ["moving", "replacement", "lasts"],
};
const INKED = ["body", "bar", "yes"] as const;
export const drawKneeOsteoarthritis = (b: KneeBuild): Element[] => [
  group(
    { key: "kneeDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const KNEE_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function kneeAnchors(b: KneeBuild): Record<string, Vec> {
  const c = b.shows === "changes" ? changeAt(b.step) : SORE;
  const k = kneeAt(c);
  const middle = (loop: readonly Vec[]): Vec => [
    loop.reduce((n, p) => n + p[0], 0) / loop.length,
    loop.reduce((n, p) => n + p[1], 0) / loop.length,
  ];
  const layer = k.layers.find((l) => l.bone === "femur" && l.side === "outer")!;
  const i = Math.floor(layer.on.length / 2);
  const [on, face] = [layer.on[i]!, layer.face[i]!];
  const half = (s: "inner" | "outer", j: number): Vec => {
    const [p, q] = [k.capsule[s][j]!, k.lining[s][j]!];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  };
  const parts: Record<string, Vec> = {
    femur: put([0, 26]),
    tibia: put([0, -32]),
    cartilage: put([(on[0] + face[0]) / 2, (on[1] + face[1]) / 2]),
    menisci: put(middle(k.menisci.outer)),
    lining: put(half("outer", 40)),
    fluid: put([k.lining.outer[48]![0] + 1.2, k.lining.outer[48]![1]]),
    capsule: put(k.capsule.outer[48]!),
    boneChange: put([25, -17.2]),
  };
  const all: Readonly<Record<KneeView, Record<string, Vec>>> = {
    changes: { ...parts, amounts: [BAR.x + 0.1, 2.45] },
    pain: {
      ...parts,
      knee: parts.femur!,
      nerves: put([24, 1]),
      xray: [-6.75, 1.95],
    },
    who: {
      ages: [-3.5, 1.85],
      risks: [-3.5, 1.85],
      loads: [-3.5, 1.85],
    },
    helps: {
      moving: [SCALE.x + 0.1, 1.6],
      replacement: put([0, 26]),
      metal: put([41, 9]),
      plastic: put([30, -8]),
      lasts: [-6.75, 1.95],
    },
  };
  const here = drawnKeys(drawKneeOsteoarthritis({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: KneeView): string => `is drawn with "shows": "${view}"`;
const KNEE = `${IN("changes")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  femur: KNEE,
  tibia: KNEE,
  cartilage: KNEE,
  menisci: KNEE,
  lining: KNEE,
  fluid: KNEE,
  capsule: KNEE,
  boneChange: `${IN("changes")} at step 3`,
  amounts: KNEE,
  nerves: `${IN("pain")} at step 0`,
  xray: `${IN("pain")} at step 2`,
  ages: `${IN("who")} at step 0`,
  risks: `${IN("who")} at step 1`,
  loads: `${IN("who")} at step 2`,
  moving: `${IN("helps")} at step 0`,
  replacement: `${IN("helps")} at step 1`,
  metal: `${IN("helps")} at step 1`,
  plastic: `${IN("helps")} at step 1`,
  lasts: `${IN("helps")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "changes" a knee cut through, healthy and as it changes; "pain" what in it can hurt, and what an X-ray doesn't say; "who" how many have it, what makes it likelier, and the load on a knee; "helps" what treatment aims at, a new joint, and how long one lasts. */
  shows: z.enum(KNEE_VIEWS).default("changes"),
  /** "changes": 0 healthy, 1 cartilage thinner and rough, 2 the lining, the fluid and the bone too, 3 late. "pain": 0 where nerves are, 1 what goes with the pain, 2 X-rays against pain. "who": 0 by age and sex, 1 what makes it likelier, 2 the load. "helps": 0 exercise, 1 a new joint, 2 how long it lasts. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): KneeBuild {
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

export const KneeOsteoarthritis = component({
  describe:
    "What osteoarthritis of the knee is: a knee cut through as its cartilage, bone and lining change, why it hurts, how little an X-ray says of that, who gets it, and what treatment aims at.",
  props,
  presets: "asset",
  render: (p: Props) => drawKneeOsteoarthritis(buildOf(p)),
  anchors: (p: Props) => kneeAnchors(buildOf(p)),
  bounds: () => KNEE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawKneeOsteoarthritis(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
