/**
 * Magnetism (notebooks/assets.md, "Magnets, motors and generators"), in
 * eight views, by "shows":
 *
 * - "magnet": two poles, a magnet cut up, filings, lines, and the field
 *   between two magnets (0 to 4);
 * - "iron": why iron, what undoes a magnet, other metals, and how far
 *   "spinning electrons" goes (0 to 4);
 * - "earth": a compass, the pole in the north, its wandering and the
 *   field's flips (0 to 3);
 * - "current": a needle beside a wire, a coil, an electromagnet (0 to 3);
 * - "motor": a loop that turns, and why its current must swap (0 to 3);
 * - "generator": the same machine turned by hand (0 to 2);
 * - "induction": a magnet through a coil (0 to 2);
 * - "safety": swallowed magnets and implants (0).
 *
 * Every line, filing, needle and number is worked out in magnet-model.ts.
 * "time", 0 to 100, turns the motor or the generator once around, or moves
 * the magnet through the coil. Nothing flashes, and everything turns slowly.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { SPACE, globe } from "./earth-sun.ts";
import { TINT, battery, dial, knife, wire } from "./electric-art.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { lerp } from "./kit.ts";
import { cos, sin } from "./libm.ts";
import {
  POLE,
  atoms,
  barMagnet,
  bolt,
  brushesOf,
  clips,
  coilBehind,
  coilEnds,
  coilInFront,
  compass,
  fieldLines,
  filings,
  flames,
  frame,
  hammer,
  ironPatches,
  machine,
  needleArrow,
  rimmed,
} from "./magnet-art.ts";
import type { Wound } from "./magnet-art.ts";
import {
  AROUND,
  BOLT,
  COIL,
  FULL_IRON,
  GROUND,
  LEANS,
  OERSTED,
  PASSING,
  PATCHES,
  TOO_HOT,
  WANDERED,
  changeAt,
  dipoleLine,
  fed,
  fieldAt,
  filingsOn,
  inCoil,
  kmBetween,
  linedUp,
  linesOf,
  mostVolts,
  needleAt,
  tens,
  timesIron,
  torqueAt,
  widthsAt,
} from "./magnet-model.ts";
import type { Bar, Filing } from "./magnet-model.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { earth } from "./earth-ground.ts";
import { clipToDisc, viewFrom } from "./sphere.ts";
import { patch } from "./storm-cloud.ts";
import { drawnKeys } from "./unseen.ts";

export const MAGNET_VIEWS = [
  "magnet",
  "iron",
  "earth",
  "current",
  "motor",
  "generator",
  "induction",
  "safety",
] as const;
export type MagnetView = (typeof MAGNET_VIEWS)[number];
/** The last step of each view. */
export const LAST: Readonly<Record<MagnetView, number>> = {
  magnet: 4,
  iron: 4,
  earth: 3,
  current: 3,
  motor: 3,
  generator: 2,
  induction: 2,
  safety: 0,
};
export const HUE = {
  urgent: "#c22f45",
  onUrgent: "#ffffff",
  card: "#f2ece0",
  cardRim: "#d9cdb5",
  line: "#7a5bb0",
  warm: "#d2622f",
  cool: "#3f86b5",
  quiet: "#9aa4ae",
} as const;
const SMALL = 0.25;
const SAID = 0.28;
const TAU = 2 * Math.PI;

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const fixed = (n: number, d: number): string => n.toFixed(d);
const whole = (n: number): string =>
  `${Math.round(n)}`.replace(/\B(?=(\d{3})+$)/g, ",");
/** What the coil makes, alone and with its bolt, in teslas. */
export const BARE = inCoil(COIL);
export const CORED = BARE * timesIron(BOLT.long / BOLT.thick);

/** What a view says. Each number is worked out from the model. */
export function saidOf(shows: MagnetView): readonly Said[] {
  switch (shows) {
    case "magnet":
      return [
        [
          "A magnet has two poles",
          "A north pole and a south pole pull each other together. Two of the same kind push each other apart.",
          "They do it without touching, and through paper, wood or your hand.",
        ],
        [
          "Cut a magnet in half, and you have two magnets",
          "Each piece has a north and a south pole of its own. Cut them again, and so do those.",
          "However small the piece, nobody has ever found one pole alone.",
        ],
        [
          "Iron filings show what is around it",
          "Each bit of iron turns into a small magnet, and lines up with the magnet's pull and push where it lies.",
          "What fills the space around a magnet is called its magnetic field.",
        ],
        [
          "Lines are a way to draw the field",
          "Follow a line, and it goes where a compass's north end would point. Where lines crowd, the field is strong.",
          "There are no threads there. The field is between the lines too, and it goes all around, not only on this page.",
        ],
        [
          "Two magnets make one field",
          "Opposite poles: lines run from one magnet into the other. Like poles: the lines turn aside.",
          "",
        ],
      ];
    case "iron":
      return [
        [
          "Iron is full of tiny magnets",
          "In each small patch of it, countless atoms line up the same way. But the patches point every way.",
          "In all they cancel out, so a plain nail isn't a magnet.",
        ],
        [
          "A magnet lines them up",
          "Patches that already point its way grow, and the others shrink. Now the iron is a magnet too.",
          "Its near end is the opposite pole, so it is pulled in. That goes for either end of the magnet.",
        ],
        [
          "Heat or hard knocks undo it",
          "Heat shakes the atoms. In iron, above a certain heat they no longer line up at all.",
          "A hard knock can turn patches out of line, and a magnet gets weaker.",
        ],
        [
          "Why not copper or aluminum?",
          "In iron, nickel and cobalt, neighboring atoms hold each other in line. In most metals, they don't.",
          "Aluminum is pulled and copper is pushed away, but so weakly that you never notice.",
        ],
        [
          'How far "spinning electrons" goes',
          "Each electron is a tiny magnet. Scientists named that spin, but no little ball is turning around.",
          "Why neighbors in iron hold each other in line has no honest everyday picture. It takes quantum mechanics.",
        ],
      ];
    case "earth":
      return [
        [
          "The Earth is a magnet too",
          "A compass needle is a small magnet that can turn. It lines up with the Earth's field where you are.",
          "So it points roughly north, and not right at the pole. Maps say how far off it is in each place.",
        ],
        [
          "The pole in the north is a south pole",
          "The needle's north end is pulled north. Opposites pull, so up there must be a magnetic south pole.",
          "There is no bar inside. Currents in the core's moving, melted iron make the field.",
        ],
        [
          "The north pole of the field wanders",
          "It was first found in 1831, in the north of Canada. Since then it has crossed the Arctic toward Siberia.",
          "So maps and phones have to be told again and again where a compass points.",
        ],
        [
          "The whole field has flipped, many times",
          "The last time was about 780,000 years ago. Before that, this compass would have pointed south.",
          "Over the last 83 million years it flipped 183 times, and never on a schedule. A flip takes thousands of years.",
        ],
      ];
    case "current":
      return [
        [
          "A wire with no current does nothing to a compass",
          "The wire runs north and south, just above the needle. Copper isn't magnetic, and the needle points north.",
          "",
        ],
        [
          "Switch the current on, and the needle turns",
          "Hans Christian Oersted saw it in 1820. An electric current makes a magnetic field around itself.",
          `Worked out for ${OERSTED.amperes} amps, ${OERSTED.far * 100} cm (2 inches) above the needle: it turns about ${fixed(needleAt(1), 0)} degrees.`,
        ],
        [
          "Wind the wire into a coil",
          "The fields of all the turns add up inside. Outside, it looks just like a bar magnet's field.",
          `With ${COIL.turns} turns and ${COIL.amperes} amp, this one is about ${fixed(BARE / GROUND, 0)} times as strong as the Earth's field at the ground.`,
        ],
        [
          "Put iron inside, and it is an electromagnet",
          `The iron's patches line up and add their own field: here, about ${fixed(CORED / BARE, 0)} times as much.`,
          "Switch off the current, and most of it is gone. That is what makes it so useful.",
        ],
      ];
    case "motor":
      return [
        [
          "A magnet pushes on a wire with a current in it",
          "The current goes away from you on one side of the loop, and comes back on the other.",
          "So one side is pushed up and the other down, and the loop turns.",
        ],
        [
          "With nothing more, it would stop here",
          "The pushes are still there, but now they only stretch the loop. They don't turn it.",
          "If it went past this point, they would turn it back. It would rock, and come to rest upright.",
        ],
        [
          "So the current has to swap",
          "The ring is cut in two, and each half turns with its own side of the loop. The brushes stay where they are.",
          "As the loop passes upright, each half meets the other brush. Now the current goes the other way around the loop.",
        ],
        [
          "Now the push always turns it the same way",
          "Whichever side is on the right is pushed up. This split ring is called a commutator.",
          "The push fades twice in each turn. Real motors have many loops, so that one is always in a good place.",
        ],
      ];
    case "generator":
      return [
        [
          "Turn the same loop by hand, and it makes a current",
          "No battery now. The wire moves through the field, and that pushes the charge in it along.",
          "It is a motor run backward: that used current to turn, and this is turned to make current.",
        ],
        [
          "The current goes back and forth",
          "Each side goes up through the field for half a turn, and down for the other half. So the push reverses.",
          "Two whole rings let it out just as it comes: alternating current.",
        ],
        [
          "This is where the grid's current comes from",
          "Steam, falling water or wind turns big generators. Turn twice as fast, and you get twice the volts, twice as often.",
          `This loop makes up to ${fixed(mostVolts(1), 1)} volts at one turn a second. At 60, as often as the US grid goes back and forth, ${fixed(mostVolts(60), 0)}.`,
        ],
      ];
    case "induction":
      return [
        [
          "A magnet at rest makes no current",
          "It is strong, and it is right inside the coil. Yet the meter shows nothing.",
          "",
        ],
        [
          "It is the change that counts",
          "Going in, the magnet sends more and more of its field through the coil, and that pushes a current one way.",
          "Coming out, the field through it shrinks, and the current goes the other way. This is called induction.",
        ],
        [
          "Twice as fast, twice the push",
          "The voltage goes by how fast the field through the coil changes, times the number of turns.",
          "It isn't free. The current's own field always works against the change, so you have to push.",
        ],
      ];
    default:
      return [["Staying safe around strong magnets", "", ""]];
  }
}

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
const from = (step: number, k: number): number => ramp(step, k - 0.35, k);
/** How clear a scene is that ends after step `k`, or begins at it: one is gone before the next comes. */
const leaves = (step: number, k: number): number =>
  1 - ramp(step, k + 0.25, k + 0.48);
const comes = (step: number, k: number): number =>
  ramp(step, k - 0.48, k - 0.25);
const written = (shows: MagnetView, step: number): Element[] =>
  saidOf(shows).flatMap(([title, first, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      ...(first === ""
        ? []
        : [word("said", first, [-7.45, 3.46], SAID, "left")]),
      ...(two === ""
        ? []
        : [word("saidToo", two, [-7.45, 3.09], SAID, "left")]),
    ]),
  );
/** A line under a step, for as long as its own words are there. */
const notes = (
  shows: MagnetView,
  step: number,
  all: readonly string[],
): Element[] =>
  all.flatMap((s, i) =>
    s === ""
      ? []
      : shown(`note${i}`, only(step, i, LAST[shows]), () => [
          word("note", s, [-7.45, -3.33], SMALL, "left"),
        ]),
  );

// ----- Shapes ---------------------------------------------------------------------------------------------

const arrow = (
  key: string,
  [ax, ay]: Vec,
  [bx, by]: Vec,
  wide: number,
  fill: string,
): Element =>
  facets(
    [
      needleArrow(
        [(ax + bx) / 2, (ay + by) / 2],
        Math.hypot(bx - ax, by - ay),
        // Every one of these is level or upright.
        by === ay
          ? bx > ax
            ? 0
            : Math.PI
          : ((by > ay ? 1 : -1) * Math.PI) / 2,
        wide,
      ),
    ],
    fill,
    { key },
  );
/** A sheet of paper that filings or lines lie on. */
const sheet = (key: string, [x0, y0, x1, y1]: Four): Element[] =>
  rimmed(facets([box(x0, y0, x1, y1)], "#fbf8f0", { key }), HUE.cardRim, 0.02);
type Four = readonly [x0: number, y0: number, x1: number, y1: number];
/** Work done once, when it is first needed. */
const once = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
/** Lines above an axis, and the same below it. */
const both = (
  above: readonly (readonly Vec[])[],
  put: (p: Vec) => Vec,
): Vec[][] => [
  ...above.map((l) => l.map(put)),
  ...above.map((l) => l.map(([x, y]) => put([x, -y]))),
];
const onBars =
  (bars: readonly Bar[]) =>
  ([x, y]: Vec): boolean =>
    bars.some(
      (b) =>
        Math.abs(x - b.x) < b.long / 2 + 0.12 && Math.abs(y) < b.half + 0.12,
    );

// ----- "magnet" -------------------------------------------------------------------------------------------

export const ONE: Bar = { x: 0, long: 4, half: 0.55, way: 1 };
export const PAGE: Four = [-7.3, -2.85, 7.3, 2.85];
export const oneField = once(() => linesOf([ONE], 7, PAGE));
export const oneFilings = once((): readonly Filing[] =>
  filingsOn([ONE], [-7.1, -2.65, 7.1, 2.65], 0.3, 5),
);
/** Two magnets end to end, on a page of their own. */
export const PAIR: Four = [-3.55, -2.3, 3.55, 2.3];
export const UNLIKE: readonly Bar[] = [
  { x: -1.7, long: 2, half: 0.42, way: 1 },
  { x: 1.7, long: 2, half: 0.42, way: 1 },
];
export const LIKE: readonly Bar[] = [
  UNLIKE[0]!,
  { x: 1.7, long: 2, half: 0.42, way: -1 },
];
const pairLines = once(() =>
  [UNLIKE, LIKE].map((bars) => linesOf(bars, 7, PAIR)),
);
/** Where small compasses lie on the page with lines. */
export const COMPASSES: readonly Vec[] = [
  [3.6, 0],
  [2.9, 1.75],
  [0, 1.35],
  [-2.9, 1.75],
  [-3.6, 0],
  [0, -1.35],
];
/** How far to the left of the top a needle there turns, in degrees. */
export const needleOn = (bars: readonly Bar[], at: Vec): number => {
  const [bx, by] = fieldAt(bars, at);
  const long = Math.hypot(bx, by);
  // The angle from straight up, by its sine and cosine.
  const a = turnOf(bx / long, by / long);
  return (a * 180) / Math.PI - 90;
};
const turnOf = (x: number, y: number): number => {
  let [low, high] = [0, Math.PI];
  for (let i = 0; i < 40; i++) {
    const a = (low + high) / 2;
    if (cos(a) > x) {
      low = a;
    } else {
      high = a;
    }
  }
  return y < 0 ? -low : low;
};
const magnet = (step: number): Element[] => {
  const turned = ramp(step, 1.78, 2);
  const faint = 1 - 0.8 * ramp(step, 2.55, 2.9);
  const same = (p: Vec): Vec => p;
  return [
    ...shown("twoPoles", leaves(step, 0), () =>
      ([true, false] as const).flatMap((pulls) => {
        const y = pulls ? 1.55 : -1.15;
        const near = pulls ? 1.1 : 1.6;
        const left: Bar = { x: -near - 2.2, long: 4.4, half: 0.66, way: 1 };
        const right: Bar = {
          x: near + 2.2,
          long: 4.4,
          half: 0.66,
          way: pulls ? 1 : -1,
        };
        const name = pulls ? "pull" : "push";
        const tip = pulls ? 0.15 : near - 0.15;
        const tail = pulls ? near - 0.15 : 0.15;
        return [
          ...barMagnet(`${name}Left`, left, y),
          ...barMagnet(`${name}Right`, right, y),
          arrow(`${name}1`, [-tail, y], [-tip, y], 0.2, POLE.push),
          arrow(`${name}2`, [tail, y], [tip, y], 0.2, POLE.push),
          word(
            `${name}Is`,
            pulls
              ? "north and south: pulled together"
              : "north and north, or south and south: pushed apart",
            [0, y - 1.25],
            0.32,
          ),
        ];
      }),
    ),
    ...shown("cutUp", comes(step, 1) * leaves(step, 1), () =>
      [1, 2, 4].flatMap((n, row) => {
        const y = 1.75 - 1.75 * row;
        const long = 6.4 / n;
        const gap = 0.45;
        return Array.from({ length: n }, (_, i) =>
          barMagnet(
            `piece${n}n${i}`,
            {
              x: (i - (n - 1) / 2) * (long + gap),
              long,
              half: 0.46,
              way: 1,
            },
            y,
          ),
        ).flat();
      }),
    ),
    ...shown("aroundIt", comes(step, 2) * leaves(step, 3), () => [
      ...sheet("page", PAGE),
      group({ key: "iron", opacity: faint }, [
        filings("filings", oneFilings(), turned, same),
      ]),
      ...shown("fieldIs", ramp(step, 2.6, 2.95), () => [
        ...fieldLines("field", both(oneField(), same), HUE.line, {
          within: PAGE,
          plain: (p) =>
            onBars([ONE])(p) ||
            COMPASSES.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 0.5),
        }),
      ]),
      ...barMagnet("bar", ONE),
      ...shown("littleCompasses", ramp(step, 2.6, 2.95), () =>
        COMPASSES.flatMap((c, i) =>
          compass(`compass${i}`, c, 0.33, needleOn([ONE], c), ""),
        ),
      ),
    ]),
    ...shown("twoMagnets", comes(step, 4), () =>
      [UNLIKE, LIKE].flatMap((bars, i) => {
        const x = i === 0 ? -3.72 : 3.72;
        const put = ([u, v]: Vec): Vec => [x + u, v + 0.38];
        return [
          ...sheet(`page${i}`, [
            x + PAIR[0],
            0.38 + PAIR[1],
            x + PAIR[2],
            2.68,
          ]),
          ...fieldLines(
            i === 0 ? "joined" : "turnedAside",
            both(pairLines()[i]!, put),
            HUE.line,
            {
              within: [x + PAIR[0], 0.38 + PAIR[1], x + PAIR[2], 2.68],
              apart: 1.9,
              plain: ([u, v]) => onBars(bars)([u - x, v - 0.38]),
            },
          ),
          ...bars.flatMap((b, j) =>
            barMagnet(`pair${i}n${j}`, { ...b, x: b.x + x }, 0.38),
          ),
          word(
            `pairIs${i}`,
            i === 0 ? "opposite poles: a pull" : "like poles: a push",
            [x, -2.5],
            0.32,
          ),
        ];
      }),
    ),
    ...notes("magnet", step, [
      "Red is north and blue is south here, as on many school magnets. Real ones are often not marked at all.",
      "",
      "Worked out for a bar magnet, in the flat slice through its middle. Real filings also clump, and pull on one another.",
      "Worked out, with an equal share of the field between each two lines. The small compasses' red ends follow them.",
      "Worked out for two equal magnets, in the flat slice through both.",
    ]),
  ];
};

// ----- "iron" ---------------------------------------------------------------------------------------------

const BLOCK: Four = [-3.7, -1.9, 7.2, 2.1];
/** How far patches that point along the field have grown, by step. */
export const grownAt = (step: number): number => ramp(step, 0.55, 1);
const HOT: Four = [-7.2, -0.9, -0.6, 2.2];
const KNOCKED: Four = [0.9, -1.6, 7.2, 0.9];
const grid = ([x0, y0, x1, y1]: Four, across: number, up: number): Vec[] =>
  Array.from({ length: across * up }, (_, i): Vec => [
    lerp(x0, x1, ((i % across) + 0.5) / across),
    lerp(y0, y1, (Math.floor(i / across) + 0.5) / up),
  ]);
const IRON = [POLE.ironDark, POLE.iron, POLE.ironLit] as const;
const METALS: readonly {
  readonly key: string;
  readonly name: string;
  readonly says: readonly [string, string, string];
  readonly tint: readonly [string, string, string];
  readonly way: (i: number) => number | null;
}[] = [
  {
    key: "ironLike",
    name: "Iron, nickel, cobalt",
    says: [
      "Neighbors hold each other in",
      "line, patch by patch.",
      "Strongly pulled.",
    ],
    tint: IRON,
    way: () => 0,
  },
  {
    key: "aluminum",
    name: "Aluminum",
    says: [
      "Each on its own. A magnet lines",
      "them up only a tiny bit.",
      "Pulled, too weakly to notice.",
    ],
    tint: ["#8b959d", "#c3ccd3", "#f3f6f8"],
    way: (i) => TAU * hashed(i, 12),
  },
  {
    key: "copper",
    name: "Copper",
    says: [
      "Its electrons' magnetism all",
      "but cancels out.",
      "Pushed away, weaker still.",
    ],
    tint: [TINT.copperDark, TINT.copper, TINT.copperLit],
    way: () => null,
  },
];
const METAL = { x: -7.35, w: 4.75, apart: 4.98, y0: -2.35, y1: 2.6 } as const;
const iron = (step: number): Element[] => {
  const grown = grownAt(step);
  const inAll = linedUp(grown);
  const near = comes(step, 1);
  return [
    ...shown("insideIron", leaves(step, 1), () => [
      ...shown("nail", leaves(step, 0), () => [
        patch(
          [
            [
              [-6.55, 1.5],
              [-5.65, 1.5],
              [-5.65, 1.3],
              [-5.97, 1.24],
              [-5.97, -1.2],
              [-6.1, -1.75],
              [-6.23, -1.2],
              [-6.23, 1.24],
              [-6.55, 1.3],
            ],
          ],
          linear(
            [-6.24, 0],
            [-5.96, 0],
            [
              [0, POLE.ironLit],
              [0.4, POLE.iron],
              [1, POLE.ironDark],
            ],
          ),
          { key: "nailBody" },
        ),
        lines(
          [
            [
              [-5.98, 0.16],
              [BLOCK[0], BLOCK[3]],
            ],
            [
              [-5.98, -0.06],
              [BLOCK[0], BLOCK[1]],
            ],
          ],
          0.025,
          { key: "closer" },
        ),
        word("nailIs", "a nail", [-6.1, -2.25], SAID),
      ]),
      ...shown("magnetBy", near, () => [
        ...barMagnet(
          "byIt",
          { x: -5.8, long: 2.9, half: 0.6, way: 1 },
          (BLOCK[1] + BLOCK[3]) / 2,
        ),
      ]),
      ...ironPatches(
        "patches",
        BLOCK,
        PATCHES.map((ways) => ({ ways, widths: widthsAt(ways, grown) })),
      ),
      ...shown("cancels", leaves(step, 0), () => [
        word("inAll", "in all: no magnet", [1.75, -2.48], 0.32),
      ]),
      ...shown("addsUp", ramp(step, 0.6, 0.95), () => [
        arrow(
          "allTogether",
          [1.75 - 2.4 * inAll, -2.3],
          [1.75 + 2.4 * inAll, -2.3],
          0.2,
          POLE.push,
        ),
        word("nearEnd", "S", [BLOCK[0] + 0.3, -2.48], 0.42, "center"),
        word("farEnd", "N", [BLOCK[2] - 0.3, -2.48], 0.42, "center"),
      ]),
    ]),
    ...shown("undone", comes(step, 2) * leaves(step, 2), () => [
      ...flames("fire", [-3.9, -2.05], 5.6, 1.0),
      facets([box(...HOT)], "#e8793a", { key: "hotIron" }),
      ...(() => {
        const at = grid(HOT, 9, 4);
        return atoms(
          "hotAtoms",
          at,
          0.15,
          at.map((_, i) => TAU * hashed(i, 31)),
          ["#9c3f16", "#f2a04e", "#ffe0a8"],
        );
      })(),
      word(
        "hotIs",
        `iron above ${TOO_HOT} °C (${whole((TOO_HOT * 9) / 5 + 32)} °F)`,
        [-3.9, -2.55],
        0.3,
      ),
      ...ironPatches(
        "jolted",
        KNOCKED,
        PATCHES.slice(0, 3).map((ways) => ({
          ways,
          widths: widthsAt(ways, 0.22),
        })),
      ),
      ...hammer("hammer", [3.0, 1.02], 1.5),
      word("knockedIs", "after hard knocks", [4.05, -2.1], 0.3),
    ]),
    ...shown("metals", comes(step, 3) * leaves(step, 3), () =>
      METALS.flatMap(({ key, name, says, tint, way }, i) => {
        const x = METAL.x + i * METAL.apart;
        const at = grid([x + 0.25, 0.1, x + METAL.w - 0.25, 1.95], 6, 3);
        return [
          group({ key }, [
            facets([box(x, METAL.y0, x + METAL.w, METAL.y1)], HUE.card, {
              key: "paper",
            }),
            word("name", name, [x + 0.25, 2.14], 0.32, "left", INK),
            ...atoms(
              "atoms",
              at,
              0.22,
              at.map((_, j) => way(j)),
              tint,
            ),
            ...says.map((s, l) =>
              word(
                `line${l}`,
                s,
                [x + 0.25, -0.5 - 0.46 * l - (l === 2 ? 0.2 : 0)],
                0.28,
                "left",
                INK,
              ),
            ),
          ]),
        ];
      }),
    ),
    ...shown("spin", comes(step, 4), () => [
      group({ key: "oneElectron" }, [
        facets([box(-7.35, -2.9, -0.2, 2.6)], HUE.card, { key: "paper" }),
        word("name", "One electron", [-7.1, 2.14], 0.32, "left", INK),
        ...fieldLines(
          "itsField",
          [34, 48, 60].flatMap((l) =>
            [1, -1].map((s) =>
              dipoleLine(l).map(([x, y]): Vec => [
                -3.78 + 0.62 * s * x,
                0.05 - 0.62 * y,
              ]),
            ),
          ),
          HUE.line,
          { head: 0.1, apart: 3 },
        ),
        dots([[-3.78, 0.05, 0.42]], "#1f4f8a", { key: "rim" }),
        path(P.circle(-3.78, 0.05, 0.38), {
          fill: radial([-3.9, 0.2], 0.5, [
            [0, TINT.electronLit],
            [0.6, TINT.electron],
            [1, "#235a96"],
          ]),
          stroke: null,
          key: "ball",
        }),
        facets([needleArrow([-3.78, 0.05], 1.7, Math.PI / 2, 0.13)], INK, {
          key: "itsWay",
        }),
        word(
          "fieldIs",
          "a field like a tiny bar magnet's",
          [-3.78, -2.1],
          0.28,
          "center",
          INK,
        ),
        word(
          "notTurning",
          "no size anyone has found, and nothing turning",
          [-3.78, -2.55],
          0.28,
          "center",
          INK,
        ),
      ]),
      group({ key: "neighbors" }, [
        facets([box(0.2, -2.9, 7.35, 2.6)], HUE.card, { key: "paper" }),
        word("name", "Neighbors in iron", [0.45, 2.14], 0.32, "left", INK),
        ...(() => {
          const at = grid([0.9, -1.4, 6.65, 1.8], 6, 4);
          return atoms(
            "inLine",
            at,
            0.27,
            at.map(() => Math.PI / 2),
            IRON,
          );
        })(),
        word(
          "holdIs",
          "They hold each other in line, and that isn't",
          [3.78, -2.1],
          0.28,
          "center",
          INK,
        ),
        word(
          "holdToo",
          "the pull of one small magnet on the next.",
          [3.78, -2.55],
          0.28,
          "center",
          INK,
        ),
      ]),
    ]),
    ...notes("iron", step, [
      "Patches, called domains, are from a tenth of a millimeter to a few millimeters wide. Only a few are drawn.",
      "Steel stays lined up when the magnet is gone, and is then a magnet itself. Soft iron mostly goes back.",
      "This is the Curie temperature. Each magnetic metal has its own: nickel's is 354 °C (669 °F).",
      "Each ball is an atom and its arrow is its own magnetism. Stainless steel may be pulled or not, by its kind.",
      "An electron's ball is only a sign for it. Its arrow is the way it is magnetic.",
    ]),
  ];
};

// ----- "earth" --------------------------------------------------------------------------------------------

/** From above Africa the magnetic axis is seen leaning its whole way, to the left. */
const ABOVE = 17.24;
const tilted =
  ([x, y]: Vec, r: number, lean: number) =>
  ([u, v]: Vec): Vec => {
    const a = (lean * Math.PI) / 180;
    return [
      x + r * (u * cos(a) - v * sin(a)),
      y + r * (u * sin(a) + v * cos(a)),
    ];
  };
/** The Earth's lines outside it, each way around, going north or, flipped, south. */
const earthLines = (
  at: Vec,
  r: number,
  lats: readonly number[],
  flipped: boolean,
): Vec[][] =>
  lats.flatMap((l) =>
    [1, -1].map((s) => {
      const line = dipoleLine(l).map(([x, y]) =>
        tilted(at, r, LEANS)([s * x, y]),
      );
      return flipped ? line.toReversed() : line;
    }),
  );
const world = (key: string, at: Vec, r: number): Element =>
  globe({
    key,
    at,
    r,
    tilt: 0,
    latitude: 0,
    longitude: ABOVE,
    night: 0,
    sun: [0, 0, 1],
  });
const MAP = { at: [-4.0, -0.15] as Vec, r: 2.85, scale: 5.7 } as const;
/** A place on the map from over the pole, Canada at the bottom. */
export const onMap = (lon: number, lat: number): Vec => {
  const [x, y] = viewFrom(-100, 90)(lon, lat);
  return [MAP.at[0] + MAP.scale * x, MAP.at[1] + MAP.scale * y];
};
/** How fast the pole went between each two of its places from 1900 on, in km a year. */
export const SPEEDS: readonly (readonly [
  from: number,
  to: number,
  km: number,
])[] = WANDERED.slice(1, -1).map((a, i) => {
  const b = WANDERED[i + 2]!;
  return [a[0], b[0], kmBetween(a, b) / (b[0] - a[0])];
});
const FAST = { x: [0.9, 7.1], y: [-2.2, 1.55], most: 60 } as const;
const yearAt = (y: number): number =>
  lerp(FAST.x[0], FAST.x[1], (y - 1900) / 125);
const kmAt = (k: number): number => lerp(FAST.y[0], FAST.y[1], k / FAST.most);
const mapOf = (): Element[] => {
  const view = viewFrom(-100, 90);
  const [cx, cy] = MAP.at;
  return [
    group({ key: "arcticMap", clip: P.circle(cx, cy, MAP.r) }, [
      dots([[cx, cy, MAP.r]], SPACE.ocean, { key: "sea" }),
      ...earth().map((layer) =>
        path(
          layer.polygons
            .flatMap((p) => clipToDisc(p, view))
            .filter((l) => l.length >= 3)
            .map((l) =>
              l.map(([x, y]): Vec => [cx + MAP.scale * x, cy + MAP.scale * y]),
            )
            // What lies wholly outside the map isn't drawn.
            .filter((l) =>
              l.some(([x, y]) => Math.hypot(x - cx, y - cy) < 1.15 * MAP.r),
            )
            .flatMap((l) => P.polyline(l, true)),
          {
            key: `${layer.key}Map`,
            fill: layer.key === "ice" ? SPACE.ice : SPACE.land,
            stroke: null,
          },
        ),
      ),
    ]),
    strokes(
      [WANDERED.map(([, lon, lat]) => onMap(lon, lat))],
      "#7a1f2c",
      0.13,
      { key: "trackUnder" },
    ),
    strokes(
      [WANDERED.map(([, lon, lat]) => onMap(lon, lat))],
      "#ffd35c",
      0.07,
      { key: "track" },
    ),
    ...rimmed(
      dots(
        [WANDERED[0]!, WANDERED.at(-1)!].map(([, lon, lat]) => {
          const [x, y] = onMap(lon, lat);
          return [x, y, 0.11] as const;
        }),
        "#ffd35c",
        { key: "trackEnds" },
      ),
      "#7a1f2c",
      0.025,
    ),
    path(
      [
        ...P.polyline([
          [cx - 0.1, cy],
          [cx + 0.1, cy],
        ]),
        ...P.polyline([
          [cx, cy - 0.1],
          [cx, cy + 0.1],
        ]),
      ],
      { fill: null, stroke: "#ffffff", width: 0.04, key: "truePole" },
    ),
  ];
};
const tag = (
  key: string,
  s: string,
  [x, y]: Vec,
  align: "left" | "right" | "center" = "left",
): Element => word(key, s, [x, y], SMALL, align, "#ffffff");
const earthView = (step: number): Element[] => {
  const mid: Vec = [3.1, -0.05];
  const r = 1.3;
  const inside = ramp(step, 0.55, 0.8);
  const axis = (at: Vec, far: number): Vec[] => [
    [at[0], at[1] - far],
    [at[0], at[1] + far],
  ];
  return [
    ...shown("earthField", leaves(step, 1), () => [
      ...fieldLines(
        "earthLines",
        earthLines(mid, r, [32, 42, 51, 59, 67], false),
        HUE.line,
        { within: [-1.6, -2.85, 7.5, 2.85], apart: 2.6 },
      ),
      lines([axis(mid, 1.75)], 0.03, { key: "turnsOn" }),
      world("globe", mid, r),
      ...shown("asIfBar", inside, () => [
        group(
          { key: "leaned", at: mid, rotate: 90 + LEANS, opacity: 0.94 },
          barMagnet(
            "barInside",
            { x: 0, long: 1.9, half: 0.2, way: -1 },
            0,
            1,
            false,
          ),
        ),
      ]),
      ...shown("itsEnds", ramp(step, 0.8, 0.98), () => [
        word(
          "southUp",
          "S",
          [mid[0] - 0.13, mid[1] + 0.58],
          0.3,
          "center",
          "#ffffff",
        ),
        word(
          "northDown",
          "N",
          [mid[0] + 0.13, mid[1] - 0.8],
          0.3,
          "center",
          "#ffffff",
        ),
      ]),
      ...compass("needle", [-5.1, 0.05], 1.75, 8),
      word("pointsIs", "north, roughly", [-5.1, 2.05], 0.3),
      word("northIs", "north", [mid[0] - 0.12, mid[1] + 1.95], 0.3),
      word("southIs", "south", [mid[0] + 0.12, mid[1] - 2.15], 0.3),
    ]),
    ...shown("wanders", comes(step, 2) * leaves(step, 2), () => [
      ...mapOf(),
      tag("canadaIs", "Canada", [-4.15, -2.55], "center"),
      tag("siberiaIs", "Siberia", [-3.65, 2.1], "center"),
      tag("poleIs", "North Pole", [MAP.at[0] + 0.18, MAP.at[1] - 0.08]),
      tag("firstIs", "1831", [
        onMap(261.93, 70.41)[0] + 0.2,
        onMap(261.93, 70.41)[1] - 0.1,
      ]),
      tag(
        "nowIs",
        "2025",
        [onMap(138.06, 85.78)[0] - 0.05, onMap(138.06, 85.78)[1] + 0.2],
        "right",
      ),
      word(
        "speedIs",
        "Its speed, in km a year (60 km is 37 miles)",
        [FAST.x[0], 2.15],
        0.3,
        "left",
      ),
      facets(
        SPEEDS.map(([a, b, k]) =>
          box(yearAt(a) + 0.03, kmAt(0), yearAt(b) - 0.03, kmAt(k)),
        ),
        HUE.warm,
        { key: "speeds" },
      ),
      frame(
        "speedFrame",
        FAST.x[0],
        FAST.x[1],
        kmAt(0),
        FAST.y[1] + 0.1,
        kmAt(0),
      ),
      ...[20, 40, 60].map((k) =>
        word(
          `km${k}`,
          `${k}`,
          [FAST.x[0] - 0.12, kmAt(k) - 0.09],
          SMALL,
          "right",
        ),
      ),
      ...[1900, 1950, 2000].map((y) =>
        word(`year${y}`, `${y}`, [yearAt(y), kmAt(0) - 0.36], SMALL),
      ),
    ]),
    ...shown("flips", comes(step, 3), () =>
      ([false, true] as const).flatMap((flipped, i) => {
        const at: Vec = [i === 0 ? -4.9 : 2.5, 0.2];
        const turn: Vec = [at[0] + 3.0, 0.2];
        return [
          ...fieldLines(
            `flipLines${i}`,
            earthLines(at, 1.0, [35, 47, 57, 67], flipped),
            HUE.line,
            {
              within: [at[0] - 2.35, -2.2, at[0] + 2.0, 2.6],
              apart: 2.4,
            },
          ),
          world(`globe${i}`, at, 1.0),
          ...compass(`needle${i}`, turn, 0.85, flipped ? 180 : 0),
          word(
            `flipIs${i}`,
            flipped ? "before the last flip" : "now",
            [at[0] + 1.0, -2.72],
            0.32,
          ),
        ];
      }),
    ),
    ...notes("earth", step, [
      `The field's axis leans about ${Math.round(LEANS)} degrees from the one the Earth turns on. Many migrating birds sense this field too.`,
      "The core is far too hot for iron to be a magnet. How its currents keep the field going isn't known in full.",
      "US National Oceanic and Atmospheric Administration: 1831 to 2025, found on the ground or worked out from models.",
      "Right: the same field, turned over. During a flip it is weaker and tangled, but it isn't gone.",
    ]),
  ];
};

// ----- "current" ------------------------------------------------------------------------------------------

/** How far the switch is shut, and how much of the current flows. */
const shutTo = (step: number): number => ramp(step, 0.35, 0.72);
export const flowsAt = (step: number): number => ramp(step, 0.68, 1);
export const WOUND: Wound = { at: [-3.2, 0.1], long: 4.6, r: 0.92, turns: 11 };
/** The coil as the model has it, and the page its field is drawn on. */
const COILED: Bar = { x: 0, long: 4.6, half: 0.92, way: 1 };
const COIL_PAGE: Four = [-4.1, -2.75, 4.1, 2.75];
const coilLines = once(() => linesOf([COILED], 5, COIL_PAGE));
const SCALE = { x: [1.75, 7.1], low: -5, high: 1 } as const;
/** Where a strength is on the chart: each step across is ten times as much. */
export const strengthAt = (tesla: number): number =>
  lerp(
    SCALE.x[0],
    SCALE.x[1],
    (tens(tesla) - SCALE.low) / (SCALE.high - SCALE.low),
  );
const STRENGTHS: readonly (readonly [
  key: string,
  says: string,
  tesla: number,
  value: string,
  step: number,
])[] = [
  ["ground", "the Earth's field at the ground", GROUND, "0.05 milliteslas", 2],
  ["bare", "this coil", BARE, `${fixed(BARE * 1e3, 1)} milliteslas`, 2],
  [
    "cored",
    "the coil with its bolt",
    CORED,
    `${fixed(CORED * 1e3, 0)} milliteslas`,
    3,
  ],
  [
    "full",
    "iron, all of it lined up",
    FULL_IRON,
    `${whole(FULL_IRON * 1e3)} milliteslas`,
    3,
  ],
];
const current = (step: number): Element[] => {
  const on = flowsAt(step);
  const c: Vec = [-2.6, 0];
  const ends = coilEnds(WOUND);
  const [cx, cy] = WOUND.at;
  const put = ([x, y]: Vec): Vec => [cx + x, cy + y];
  return [
    ...shown("oersted", leaves(step, 1), () => [
      ...compass("needle", c, 2.0, -needleAt(on), "EW"),
      ...wire(
        "overIt",
        [
          [
            [c[0], 2.6],
            [c[0], -2.55],
            [1.2, -2.55],
          ],
          [
            [c[0], 2.6],
            [5.6, 2.6],
            [5.6, 0.75],
          ],
          [
            [5.6, -0.15],
            [5.6, -2.55],
            [1.2, -2.55],
          ],
        ],
        0.15,
      ),
      group({ key: "switchAt", at: [5.6, 0.3], rotate: -90 }, [
        ...knife("switch", [0, 0], 0.9, shutTo(step)),
      ]),
      ...battery("cell", [2.6, -2.55], 2.0, 0.68),
      ...shown("flowIs", ramp(step, 0.72, 1), () => [
        ...rimmed(
          facets(
            [
              needleArrow([c[0], 1.35], 0.62, -Math.PI / 2, 0.16),
              needleArrow([c[0], -1.35], 0.62, -Math.PI / 2, 0.16),
            ],
            "#fff6d6",
            { key: "flowHeads" },
          ),
          "#5a3a1a",
          0.015,
        ),
        word("flowSays", "current", [c[0] + 2.2, 1.0], 0.3, "left"),
      ]),
    ]),
    ...shown("wound", comes(step, 2), () => {
      const cored = comes(step, 3);
      return [
        ...fieldLines("coilField", both(coilLines(), put), HUE.line, {
          within: [-7.4, -2.75, 1.0, 2.85],
          plain: ([x, y]) => Math.abs(y - cy) < 1.1 && Math.abs(x - cx) < 2.6,
        }),
        coilBehind("behind", WOUND, 0.13),
        ...shown("iron", cored, () => [
          ...bolt("bolt", [cx + 0.3, cy], 5.5, 0.72),
          clips("clips", [cx + 2.82, cy - 0.32], 3, 0.72),
        ]),
        ...coilInFront("coil", WOUND, 0.15),
        ...wire(
          "leads",
          [
            [ends[0], [ends[0][0], -2.5]],
            [ends[1], [ends[1][0], -2.5]],
          ],
          0.12,
        ),
        word(
          "strengthIs",
          "How strong: each mark is ten times the last",
          [SCALE.x[0] - 0.35, 2.3],
          0.25,
          "left",
        ),
        ...STRENGTHS.flatMap(([key, says, tesla, value, at], i) =>
          shown(`${key}Strength`, at === 2 ? 1 : cored, () => {
            const y = 1.5 - 1.1 * i;
            return [
              facets(
                [box(SCALE.x[0], y - 0.32, strengthAt(tesla), y)],
                key === "ground"
                  ? HUE.cool
                  : key === "full"
                    ? HUE.quiet
                    : HUE.warm,
                { key: "strongBar" },
              ),
              word(
                "strongIs",
                `${says}: ${value}`,
                [SCALE.x[0], y + 0.12],
                SMALL,
                "left",
              ),
            ];
          }),
        ),
        lines(
          [
            [
              [SCALE.x[0], -2.35],
              [SCALE.x[1], -2.35],
            ],
            ...Array.from({ length: 7 }, (_, i): Vec[] => {
              const x = lerp(SCALE.x[0], SCALE.x[1], i / 6);
              return [
                [x, -2.35],
                [x, -2.22],
              ];
            }),
          ],
          0.025,
          { key: "tensMarks" },
        ),
      ];
    }),
    ...notes("current", step, [
      "Seen from above. By custom, a current is drawn from plus to minus.",
      `The level part of the Earth's field here is taken as ${OERSTED.level * 1e6} microteslas.`,
      `Worked out: ${COIL.turns} turns (fewer are drawn), ${COIL.long * 100} cm (4 inches) long and ${COIL.radius * 200} cm wide.`,
      `Worked out for a soft iron bolt ${BOLT.long * 100} cm long and ${BOLT.thick * 100} cm thick. A coil gets hot: try it with a battery, and briefly.`,
    ]),
  ];
};

// ----- "motor" and "generator" ----------------------------------------------------------------------------

const STAGE = { at: [-3.05, 0.72] as Vec, k: 1.1 } as const;
const PLOT = { x: [2.2, 7.1], y: 0.25, tall: 1.35 } as const;
const across = (turn: number): number => lerp(PLOT.x[0], PLOT.x[1], turn);
const curve = (f: (turn: number) => number, n = 96): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => [
    across(i / n),
    PLOT.y + PLOT.tall * f(i / n),
  ]);
/** The loop's angle from flat, by step and time, in turns. */
export const motorTurn = (step: number, time: number): number =>
  0.25 * ramp(step, 0.15, 0.95) +
  0.11 * ramp(step, 1.35, 1.95) +
  (time / 100) * ramp(step, 2.4, 2.95);
/** The current around the loop, by step and turn: as the battery sends it, until the ring is cut. */
export const motorCurrent = (step: number, turn: number): number =>
  lerp(1, fed(TAU * turn, true), ramp(step, 1.1, 1.35));
const part = (t: number): number => t - Math.floor(t);
const motor = (step: number, time: number): Element[] => {
  const turn = motorTurn(step, time);
  const now = motorCurrent(step, turn);
  const swaps = ramp(step, 1.55, 1.9);
  const push = now * cos(TAU * turn);
  return [
    ...machine("machine", {
      ...STAGE,
      angle: TAU * turn,
      current: now,
      pushes: 1,
      rings: "split",
      ends: "battery",
      crank: false,
    }),
    ...shown("ringIs", from(step, 2), () => [
      word("splitIs", "split ring,", [-5.58, -1.24], SAID, "right"),
      word("brushIs", "two brushes", [-5.58, -1.6], SAID, "right"),
    ]),
    word(
      "plotIs",
      "How hard it is turned, over one turn",
      [PLOT.x[0] - 0.1, 2.2],
      0.28,
      "left",
    ),
    frame(
      "pushFrame",
      PLOT.x[0],
      PLOT.x[1],
      PLOT.y - PLOT.tall - 0.1,
      PLOT.y + PLOT.tall + 0.1,
      PLOT.y,
    ),
    strokes([curve((t) => torqueAt(TAU * t, false))], HUE.quiet, 0.06, {
      key: "unswapped",
    }),
    ...shown("swapped", swaps, () => [
      strokes([curve((t) => torqueAt(TAU * t, true), 192)], HUE.warm, 0.08, {
        key: "pushLine",
      }),
    ]),
    ...rimmed(
      dots([[across(part(turn)), PLOT.y + PLOT.tall * push, 0.12]], INK, {
        key: "here",
      }),
      "#ffffff",
      0.03,
    ),
    word(
      "onward",
      "on",
      [PLOT.x[0] - 0.14, PLOT.y + PLOT.tall - 0.3],
      SMALL,
      "right",
    ),
    word(
      "backward",
      "back",
      [PLOT.x[0] - 0.14, PLOT.y - PLOT.tall + 0.1],
      SMALL,
      "right",
    ),
    word(
      "plainIs",
      "gray: with the current never swapped",
      [PLOT.x[0], -1.75],
      SMALL,
      "left",
    ),
    ...shown("swappedIs", swaps, () => [
      word(
        "swapIs",
        "orange: swapped every half turn",
        [PLOT.x[0], -2.12],
        SMALL,
        "left",
      ),
    ]),
    ...notes("motor", step, [
      "Yellow heads: the current, from plus to minus. Orange arrows: the push. The sides are painted to tell them apart.",
      "Here the loop's sides are right above and below each other.",
      "For a moment each brush touches both halves. In a motor with one loop, turning on carries it over that gap.",
      "Drawn very slowly. Motors that run on alternating current turn by the same push, and can do without a split ring.",
    ]),
  ];
};
const generator = (step: number, time: number): Element[] => {
  const turn = time / 100;
  const volts = cos(TAU * turn);
  const meter: Vec = [-3.5, -2.05];
  const [bl, br] = brushesOf({ ...STAGE, rings: "whole" });
  const fast = ramp(step, 1.6, 1.95);
  // With a faster one beside it, the first is drawn half as tall.
  const tall = lerp(1, 0.5, fast);
  return [
    ...machine("machine", {
      ...STAGE,
      angle: TAU * turn,
      // Turned this way, it drives the current against the motor's.
      current: -volts,
      pushes: 0,
      rings: "whole",
      ends: "none",
      crank: true,
    }),
    ...wire(
      "toMeter",
      [
        [bl, [-5.0, bl[1]], [-5.0, meter[1]], [meter[0], meter[1]]],
        [br, [-1.5, br[1]], [-1.5, meter[1]], [meter[0], meter[1]]],
      ],
      0.1,
    ),
    ...dial("meter", meter, 0.72, 0.5 + 0.42 * volts),
    ...shown("perTurn", 1 - ramp(step, 1.3, 1.6), () => [
      word(
        "turnIs",
        "Volts, over one turn",
        [PLOT.x[0] - 0.1, 2.2],
        SAID,
        "left",
      ),
    ]),
    ...shown("perSecond", fast, () => [
      word(
        "secondIs",
        "Volts, over one second",
        [PLOT.x[0] - 0.1, 2.2],
        SAID,
        "left",
      ),
    ]),
    frame(
      "voltFrame",
      PLOT.x[0],
      PLOT.x[1],
      PLOT.y - PLOT.tall - 0.1,
      PLOT.y + PLOT.tall + 0.1,
      PLOT.y,
    ),
    ...shown("faster", fast, () => [
      strokes([curve((t) => cos(2 * TAU * t), 192)], HUE.cool, 0.06, {
        key: "fasterLine",
      }),
      word(
        "fasterIs",
        "blue: two turns a second",
        [PLOT.x[0], -2.12],
        SMALL,
        "left",
      ),
      word(
        "slowerIs",
        "orange: one turn a second",
        [PLOT.x[0], -1.75],
        SMALL,
        "left",
      ),
    ]),
    strokes([curve((t) => tall * cos(TAU * t))], HUE.warm, 0.08, {
      key: "voltLine",
    }),
    ...rimmed(
      dots(
        [[across(part(turn)), PLOT.y + PLOT.tall * tall * volts, 0.12]],
        INK,
        { key: "here" },
      ),
      "#ffffff",
      0.03,
    ),
    word(
      "oneWay",
      "one",
      [PLOT.x[0] - 0.14, PLOT.y + PLOT.tall - 0.24],
      SMALL,
      "right",
    ),
    word(
      "oneWayToo",
      "way",
      [PLOT.x[0] - 0.14, PLOT.y + PLOT.tall - 0.56],
      SMALL,
      "right",
    ),
    word(
      "otherWay",
      "the",
      [PLOT.x[0] - 0.14, PLOT.y - PLOT.tall + 0.38],
      SMALL,
      "right",
    ),
    word(
      "otherWayToo",
      "other",
      [PLOT.x[0] - 0.14, PLOT.y - PLOT.tall + 0.06],
      SMALL,
      "right",
    ),
    ...notes("generator", step, [
      "Yellow heads: the current it makes. Magnets push back on it, which is why a generator is hard to turn when it is in use.",
      "With a split ring in place of the two whole ones, the current would always come out the same way.",
      "Worked out for 100 turns of wire, 10 cm (4 inches) on a side, in a field of 100 milliteslas.",
    ]),
  ];
};

// ----- "induction" ----------------------------------------------------------------------------------------

const U = 1.25;
const THROUGH: Wound = {
  at: [0, 1.4],
  long: AROUND.long * U,
  r: AROUND.radius * U,
  turns: AROUND.turns,
};
/** Where the magnet's middle is at a time, in the model's units. */
export const passAt = (time: number): number => lerp(-3.6, 3.6, time / 100);
/** The most the coil gives as the magnet passes at the first speed. */
export const mostChange = once(() =>
  Math.max(
    ...Array.from({ length: 73 }, (_, i) => Math.abs(changeAt(-3.6 + i / 10))),
  ),
);
const WAVE = { y: -2.0, tall: 0.42 } as const;
const passed = once(() =>
  Array.from({ length: 121 }, (_, i): Vec => {
    const x = passAt((100 * i) / 120);
    return [x * U, changeAt(x) / mostChange()];
  }),
);
const induction = (step: number, time: number): Element[] => {
  const moving = ramp(step, 0.3, 0.9);
  const x = lerp(0, passAt(time), moving);
  const fast = ramp(step, 1.55, 1.95);
  const rate = (changeAt(x) / mostChange()) * ramp(step, 0.9, 1) * (1 + fast);
  const meter: Vec = [0, -0.45];
  const ends = coilEnds(THROUGH);
  const wave = (k: number): Vec[] =>
    passed().map(([u, v]) => [u, WAVE.y + k * WAVE.tall * v]);
  return [
    coilBehind("behind", THROUGH, 0.13),
    ...barMagnet("moved", { ...PASSING, x }, THROUGH.at[1], U, false),
    ...coilInFront("coil", THROUGH, 0.15),
    ...wire(
      "toMeter",
      [
        [ends[0], [ends[0][0], meter[1]], meter],
        [ends[1], [ends[1][0], meter[1]], meter],
      ],
      0.11,
    ),
    ...dial("meter", meter, 0.58, 0.5 + 0.23 * rate),
    word("southEnd", "S", [x * U - 0.95, 2.42], 0.36, "center", POLE.south),
    word("northEnd", "N", [x * U + 0.95, 2.42], 0.36, "center", POLE.north),
    ...shown("still", leaves(step, 0), () => [
      word("zeroIs", "nothing", [1.1, -0.55], 0.32, "left"),
    ]),
    ...shown("moves", ramp(step, 0.85, 1), () => [
      frame("waveFrame", -4.6, 4.6, WAVE.y - 0.9, WAVE.y + 0.9, WAVE.y),
      ...shown("double", fast, () => [
        strokes([wave(2)], HUE.warm, 0.08, { key: "doubleLine" }),
        word("doubleIs", "twice as fast", [4.75, WAVE.y + 0.25], SMALL, "left"),
      ]),
      strokes([wave(1)], fast > 0.5 ? HUE.quiet : HUE.warm, 0.07, {
        key: "waveLine",
      }),
      ...rimmed(
        dots([[x * U, WAVE.y + WAVE.tall * rate, 0.12]], INK, { key: "here" }),
        "#ffffff",
        0.03,
      ),
      word("waveIs", "volts, by where", [-4.75, WAVE.y + 0.25], SMALL, "right"),
      word("waveToo", "the magnet is", [-4.75, WAVE.y - 0.1], SMALL, "right"),
      arrow(
        "goes",
        [x * U - 0.45, 2.56],
        [x * U + 0.45, 2.56],
        0.13,
        POLE.push,
      ),
    ]),
    ...notes("induction", step, [
      "Michael Faraday's law. What counts is the change in the field through the coil, and how fast it comes.",
      "Worked out from the magnet's own field. In the middle of the coil it is at its most, so for a moment it isn't changing.",
      "Generators and transformers work this way. The change can come from a magnet that moves, or a current that changes.",
    ]),
  ];
};

// ----- "safety" -------------------------------------------------------------------------------------------

/** What the red bar says. */
export const FIRST =
  "A child may have swallowed a magnet? Go to an emergency room now. Trouble breathing: call 911.";
export const CARDS: readonly {
  readonly key: string;
  readonly name: string;
  readonly says: readonly string[];
}[] = [
  {
    key: "magnetInside",
    name: "Why it can't wait",
    says: [
      "Two or more pull together inside",
      "the body, with the bowel caught",
      "between, and can make holes in",
      "it. At first there may be only",
      "belly ache, fever or vomiting.",
    ],
  },
  {
    key: "atHome",
    name: "At home",
    says: [
      "Keep sets of small, strong",
      "magnets away from children.",
      "If one is missing, look for it.",
      "Never use them in the mouth or",
      "nose as pretend piercings.",
    ],
  },
  {
    key: "implants",
    name: "Pacemakers and implants",
    says: [
      "A strong magnet can change",
      "how one works, until it is moved",
      "away. Keep phones, watches and",
      "magnets 6 inches (15 cm) off,",
      "and out of a chest pocket.",
    ],
  },
];
const CARD = { x: -7.35, w: 4.75, apart: 4.98, y0: -2.95, y1: 2.5 } as const;
/** Two loops of bowel side by side, and the magnets that pinch them. */
const pinched = (x: number): Element[] => {
  const loopOf = (s: 1 | -1): Vec[] =>
    Array.from({ length: 25 }, (_, i): Vec => {
      const t = i / 24;
      return [
        x + 2.37 + s * (0.25 + 1.5 * (2 * t - 1) * (2 * t - 1)),
        0.35 + 1.35 * t,
      ];
    });
  const tube = (wide: number, color: string, key: string, up = 0): Element =>
    strokes(
      ([1, -1] as const).map((s) =>
        loopOf(s).map(([u, v]): Vec => [u - up, v + 0.5 * up]),
      ),
      color,
      wide,
      { key },
    );
  const ball = (s: 1 | -1): readonly [number, number, number] => [
    x + 2.37 + s * 0.2,
    1.025,
    0.17,
  ];
  return [
    group({ key: "bowel" }, [
      tube(0.5, "#b8645c", "wallDark"),
      tube(0.44, "#e29a8e", "wall"),
      tube(0.14, "#f4c6bc", "wallLit", 0.07),
    ]),
    dots([ball(1), ball(-1)], "#3d444b", { key: "magnets" }),
    dots(
      [ball(1), ball(-1)].map(
        ([u, v, r]) => [u - 0.05, v + 0.06, 0.3 * r] as const,
      ),
      "#d8dee4",
      { key: "magnetsLit" },
    ),
    arrow("pinch1", [x + 1.25, 1.025], [x + 1.85, 1.025], 0.1, HUE.urgent),
    arrow("pinch2", [x + 3.49, 1.025], [x + 2.89, 1.025], 0.1, HUE.urgent),
  ];
};
/** A set of magnet balls stuck together in a block, and two that came off. */
const ballSet = (x: number): Element[] => {
  const at: (readonly [number, number, number])[] = [
    ...Array.from(
      { length: 20 },
      (_, i) =>
        [
          x + 1.3 + 0.27 * (i % 5),
          0.5 + 0.27 * Math.floor(i / 5),
          0.135,
        ] as const,
    ),
    [x + 3.15, 0.5, 0.135],
    [x + 3.72, 0.5, 0.135],
  ];
  return [
    dots(at, "#4a525b", { key: "balls" }),
    dots(
      at.map(([u, v, r]) => [u - 0.01, v + 0.012, 0.84 * r] as const),
      "#98a3ad",
      { key: "ballsMid" },
    ),
    dots(
      at.map(([u, v, r]) => [u - 0.045, v + 0.05, 0.32 * r] as const),
      "#f4f7f9",
      { key: "ballsLit" },
    ),
  ];
};
/** A pacemaker and its lead, and a phone kept off from it. */
const implant = (x: number): Element[] => [
  path(
    P.smooth([
      [x + 1.25, 1.35],
      [x + 1.55, 1.6],
      [x + 1.9, 1.3],
      [x + 1.75, 0.85],
      [x + 1.45, 0.55],
      [x + 1.6, 0.35],
    ]),
    { fill: null, stroke: "#5f7f9c", width: 0.06, cap: "round", key: "lead" },
  ),
  path(P.rect(x + 0.45, 0.7, 0.95, 0.75, 0.3), {
    fill: linear([x + 0.45, 1.45], [x + 1.4, 0.7], ["#f2f5f7", "#9aa6b1"]),
    stroke: null,
    key: "pacemaker",
  }),
  path(P.rect(x + 0.62, 1.2, 0.6, 0.16, 0.05), {
    fill: "#6c7985",
    stroke: null,
    key: "pacemakerTop",
  }),
  path(P.rect(x + 3.5, 0.4, 0.78, 1.35, 0.1), {
    fill: "#353c43",
    stroke: null,
    key: "phone",
  }),
  path(P.rect(x + 3.56, 0.5, 0.66, 1.15, 0.05), {
    fill: linear([0, 1.65], [0, 0.5], ["#8fbfe0", "#4d7fae"]),
    stroke: null,
    key: "screen",
  }),
  lines(
    [
      [
        [x + 2.05, 0.85],
        [x + 3.4, 0.85],
      ],
      [
        [x + 2.05, 0.74],
        [x + 2.05, 0.96],
      ],
      [
        [x + 3.4, 0.74],
        [x + 3.4, 0.96],
      ],
    ],
    0.03,
    { key: "keepOff", stroke: HUE.urgent },
  ),
  word("offIs", "6 inches", [x + 2.72, 1.05], SMALL, "center", INK),
];
const safety = (step: number): Element[] => {
  const art = [pinched, ballSet, implant] as const;
  return [
    group({ key: "rightNow" }, [
      facets([box(-7.35, 2.78, 7.35, 3.44)], HUE.urgent, { key: "bar" }),
      word("first", FIRST, [-7.15, 3.01], 0.3, "left", HUE.onUrgent),
    ]),
    ...CARDS.flatMap(({ key, name, says }, i) => {
      const x = CARD.x + i * CARD.apart;
      return [
        group({ key }, [
          facets([box(x, CARD.y0, x + CARD.w, CARD.y1)], HUE.card, {
            key: "paper",
          }),
          word("name", name, [x + 0.22, CARD.y1 - 0.42], 0.32, "left", INK),
          ...art[i]!(x),
          ...says.map((s, l) =>
            word(`line${l}`, s, [x + 0.22, -0.3 - 0.46 * l], 0.28, "left", INK),
          ),
        ]),
      ];
    }),
    ...notes("safety", step, [
      "American Academy of Pediatrics, Children's Hospital Colorado and the FDA. Elsewhere, go by your own country's advice.",
    ]),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface MagnetBuild {
  readonly shows: MagnetView;
  readonly step: number;
  /** 0 to 100: one turn of the machine, or the magnet's way through the coil. */
  readonly time: number;
  readonly outline?: string | undefined;
}
const VIEWS: Readonly<
  Record<MagnetView, (step: number, time: number) => Element[]>
> = {
  magnet,
  iron,
  earth: earthView,
  current,
  motor,
  generator,
  induction,
  safety,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "twoPoles",
  "cutUp",
  "aroundIt",
  "twoMagnets",
  "insideIron",
  "undone",
  "metals",
  "spin",
  "earthField",
  "wanders",
  "flips",
  "oersted",
  "wound",
  "machine",
  "moved",
  "coil",
  "meter",
  ...CARDS.map((c) => c.key),
];
const INKED = [
  "leftHalf",
  "rightHalf",
  "case",
  "card",
  "page",
  "page0",
  "page1",
  "paper",
  "hotIron",
  "nailBody",
  "strongBar",
  "patches0",
  "ocean",
  "sea",
  "shank",
  "boltHead",
  "blockTop",
  "blockSide",
  "blockFace",
  "can",
  "face",
  "pacemaker",
  "phone",
];
export const drawMagnetism = (b: MagnetBuild): Element[] => [
  group(
    { key: "magnetism", trueColor: true, scaleWidth: true },
    lined(
      [...VIEWS[b.shows](b.step, b.time), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const MAGNET_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.5, 7.6, 4.25,
];

const VIEW = (v: MagnetView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  twoPoles: VIEW("magnet", ", the default, at step 0"),
  cutUp: VIEW("magnet", ", the default, at step 1"),
  aroundIt: VIEW("magnet", ", the default, at steps 2 and 3"),
  filings: VIEW("magnet", ", the default, at steps 2 and 3"),
  field: VIEW("magnet", ", the default, at step 3"),
  twoMagnets: VIEW("magnet", ", the default, at step 4"),
  insideIron: VIEW("iron", " at steps 0 and 1"),
  patches: VIEW("iron", " at steps 0 and 1"),
  undone: VIEW("iron", " at step 2"),
  metals: VIEW("iron", " at step 3"),
  spin: VIEW("iron", " at step 4"),
  earthField: VIEW("earth", " at steps 0 and 1"),
  barInside: VIEW("earth", " at step 1"),
  wanders: VIEW("earth", " at step 2"),
  arcticMap: VIEW("earth", " at step 2"),
  flips: VIEW("earth", " at step 3"),
  oersted: VIEW("current", " at steps 0 and 1"),
  needle: VIEW("current", " to step 1") + ', or "earth" to step 1',
  wound: VIEW("current", " at steps 2 and 3"),
  bolt: VIEW("current", " at step 3"),
  coil: VIEW("current", " at steps 2 and 3") + ', or "induction"',
  machine: VIEW("motor") + ', or "generator"',
  ring: VIEW("motor"),
  swapped: VIEW("motor", " from step 2"),
  nearRing: VIEW("generator"),
  faster: VIEW("generator", " at step 2"),
  meter: VIEW("generator") + ', or "induction"',
  moved: VIEW("induction"),
  magnetInside: VIEW("safety"),
  atHome: VIEW("safety"),
  implants: VIEW("safety"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "magnet" poles, a magnet cut up, filings and lines; "iron" why iron and what undoes a magnet; "earth" a compass and the Earth's field; "current" a wire, a coil and an electromagnet; "motor" a loop that turns; "generator" the same one turned by hand; "induction" a magnet through a coil; "safety" swallowed magnets and implants. */
  shows: z.enum(MAGNET_VIEWS).default("magnet"),
  /** "magnet": 0 pull and push, 1 cut up, 2 filings, 3 lines, 4 two magnets. "iron": 0 every way, 1 lined up, 2 heat and knocks, 3 other metals, 4 spin. "earth": 0 a compass, 1 the pole in the north, 2 it wanders, 3 it flips. "current": 0 off, 1 on, 2 a coil, 3 iron in it. "motor": 0 pushed, 1 stuck upright, 2 the ring swaps, 3 it turns. "generator": 0 by hand, 1 back and forth, 2 the grid. "induction": 0 at rest, 1 through, 2 twice as fast. "safety": 0. The first unless given. */
  step: z.number().default(0),
  /** 0 to 100: once around for "motor" at step 3 and "generator", or the magnet's way through the coil for "induction" from step 1. */
  time: z.number().min(0).max(100).default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MagnetBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" ${last === 0 ? "is only 0" : `goes from 0 to ${last}`}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    time: p.time,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Magnetism = component({
  describe:
    "How magnets work: poles, fields, compasses, motors and generators.",
  props,
  presets: "asset",
  render: (p: Props) => drawMagnetism(buildOf(p)),
  bounds: () => MAGNET_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawMagnetism(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
