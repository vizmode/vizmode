/**
 * Machines (notebooks/assets.md, "Simple machines, work and energy"), in
 * nine views, by "shows":
 *
 * - "trade": the one idea: a stone lifted by a plank whose pivot moves, and
 *   the work, which stays the same (0 to 2);
 * - "lever": a seesaw, a crowbar, scissors and a forearm (0 to 3);
 * - "ramp": a ramp, a wedge, a ramp wound into a screw, and a bolt (0 to 3);
 * - "wheel": a crank over a well, and a bicycle in low and high gear (0 to 2);
 * - "pulley": one, two and four ropes (0 to 2);
 * - "losses": what friction takes from real machines (0 to 1);
 * - "energy": a roller coaster without and with friction, and a pendulum
 *   (0 to 2);
 * - "forms": forms of energy, and real things on one scale (0 to 1);
 * - "power": the same stairs walked and run (0).
 *
 * Every force, place and number is worked out in machine-model.ts. "time",
 * 0 to 100, works the machine, by the law it goes by. One picture comes back
 * in most views: a force times a distance is a rectangle, and the one put in
 * is as large as the one that comes out.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { battery } from "./electric-art.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import { asin, cos, sin } from "./libm.ts";
import {
  STUFF,
  arm,
  arrowTo,
  candy,
  chainAround,
  coasterCar,
  cog,
  crate,
  floor,
  fuel,
  nucleus,
  pivot,
  plank,
  rod,
  rope,
  scissorHalf,
  sheave,
  someone,
  spanOf,
  splitLog,
  spoked,
  spring,
  stairs,
  stone,
  strike,
  sunDisk,
} from "./machine-art.ts";
import * as M from "./machine-model.ts";
import { flames, hammer } from "./magnet-art.ts";
import * as P from "./path.ts";
import { patch } from "./storm-cloud.ts";
import { drawnKeys } from "./unseen.ts";

export const MACHINE_VIEWS = [
  "trade",
  "lever",
  "ramp",
  "wheel",
  "pulley",
  "losses",
  "energy",
  "forms",
  "power",
] as const;
export type MachineView = (typeof MACHINE_VIEWS)[number];
/** The last step of each view. */
export const LAST: Readonly<Record<MachineView, number>> = {
  trade: 2,
  lever: 3,
  ramp: 3,
  wheel: 2,
  pulley: 2,
  losses: 1,
  energy: 2,
  forms: 1,
  power: 0,
};
const SMALL = 0.25;
const SAID = 0.28;
const TAU = 2 * Math.PI;

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const fixed = (n: number, d: number): string => n.toFixed(d);
const plain = (n: number, d = 2): string => `${Number(n.toFixed(d))}`;
const whole = (n: number): string =>
  `${Math.round(n)}`.replace(/\B(?=(\d{3})+$)/g, ",");
/** A number to two figures, as a person would say it. */
const about = (n: number): string => {
  const d = Math.max(0, Math.floor(M.tens(n)) - 1);
  const by = [1, 10, 100, 1000, 1e4, 1e5, 1e6, 1e7, 1e8][d]!;
  return whole(Math.round(n / by) * by);
};
const pct = (n: number): string => `${plain(100 * n, 1)}%`;

/** What a view says. Each number is worked out from the model. */
export function saidOf(shows: MachineView): readonly Said[] {
  switch (shows) {
    case "trade": {
      const [, two, three] = M.PIVOTS.map(M.pushOn);
      return [
        [
          "Lifting a stone takes work",
          "Work is a force times how far it goes. With the pivot in the middle, you push as hard as the stone is heavy.",
          "You push your end down just as far as the stone goes up.",
        ],
        [
          "Move the pivot closer, and you push less",
          `Now ${plain(two!.force)} newtons lift ${M.PLANK.load}. But your end has to go ${plain(two!.far / M.PLANK.rise)} times as far as the stone.`,
          "The two rectangles are force times distance. They have the same area: the work is the same.",
        ],
        [
          "You trade force for distance, and never get work for nothing",
          `Closer still: ${plain(three!.force)} newtons, a ${plain(M.PLANK.load / three!.force)}th of the stone's weight, and ${plain(three!.far / M.PLANK.rise)} times as far.`,
          "Every simple machine does this. How many times it multiplies your force is its mechanical advantage.",
        ],
      ];
    }
    case "lever":
      return [
        [
          "A seesaw: the pivot is between you",
          "Someone half as heavy balances you from twice as far away.",
          "What counts is the force times its distance from the pivot, and it is the same on both sides.",
        ],
        [
          "A crowbar: the pivot is close to the load",
          `The long end is ${M.CROWBAR.effortArm / M.CROWBAR.loadArm} times as long as the short one, so your push comes out ${M.CROWBAR.effortArm / M.CROWBAR.loadArm} times as strong.`,
          "Your hand goes a long way, and the lid comes up a little.",
        ],
        [
          "Scissors: two levers that share a pivot",
          `Close to the pivot, this cord is squeezed ${M.SCISSORS.effortArm / M.SCISSORS.loadArm} times as hard as you squeeze the handles.`,
          `At the tips it would be only ${plain((M.effortOf(M.SCISSORS) * M.SCISSORS.effortArm) / M.TIP)} newtons. So cut what is tough close to the pivot.`,
        ],
        [
          "Your forearm trades the other way",
          `The muscle pulls close to the elbow, so it pulls ${M.FOREARM.loadArm / M.FOREARM.effortArm} times as hard as what you hold weighs.`,
          `What you get for that is distance and speed: your hand goes ${M.FOREARM.loadArm / M.FOREARM.effortArm} times as far as the muscle shortens.`,
        ],
      ];
    case "ramp":
      return [
        [
          "A ramp: a small push over a long way",
          `Lifted straight up, ${whole(M.RAMP.load)} newtons over half a meter. Up this ramp, ${whole(M.upRamp.force)} newtons, over ${fixed(M.upRamp.far, 0)} meters.`,
          "Either way it is the same work. In the US a wheelchair ramp may be this steep, 1 up for 12 along, and no steeper.",
        ],
        [
          "A wedge: a ramp that moves",
          `This one is ${M.WEDGE.long} cm long and ${M.WEDGE.thick} cm thick. Driven ${M.WEDGE.long} cm down, it pushes the wood ${M.WEDGE.thick} cm apart, ${M.WEDGE.long / M.WEDGE.thick} times as hard.`,
          "Axes, knives and your front teeth are wedges.",
        ],
        [
          "A screw: a ramp wound around a stick",
          "Wind a paper ramp around a stick, and its edge is a screw's thread.",
          "Each turn of the screw climbs the ramp a little way.",
        ],
        [
          "So a bolt squeezes very hard",
          `One turn of this wrench takes your hand ${whole(TAU * M.BOLT.wrench)} mm. The bolt moves ${M.BOLT.pitch} mm.`,
          `With nothing lost, that is about ${about(M.SQUEEZE)} times your push. Rubbing takes over half of it, and keeps the bolt tight.`,
        ],
      ];
    case "wheel":
      return [
        [
          "Wheel and axle: a lever that goes all the way around",
          `The handle is ${M.WELL.crank / M.WELL.drum} times as far from the middle as the rope is, so you push with a ${["", "", "half", "third", "fourth"][M.WELL.crank / M.WELL.drum]} of the bucket's weight.`,
          "A doorknob, a screwdriver and a steering wheel work like this.",
        ],
        [
          "Low gear: easy to push, and not far",
          `${M.LOW.front} teeth in front, ${M.LOW.back} at the back. One turn of the pedals turns the wheel ${plain(M.turnsOf(M.LOW))} times, ${fixed(M.alongRoad(M.LOW), 1)} meters along the road.`,
          "It is the one for a hill: more of your push gets to the road.",
        ],
        [
          "High gear: hard to push, and far",
          `${M.HIGH.front} teeth in front, ${M.HIGH.back} at the back. Now one turn of the pedals is ${plain(M.turnsOf(M.HIGH))} turns of the wheel, and ${fixed(M.alongRoad(M.HIGH), 1)} meters.`,
          "Less of your push gets to the road, so it is the one for flat ground. Gears don't add work. They let you choose.",
        ],
      ];
    case "pulley":
      return [
        [
          "One wheel turns the force around",
          "You pull down, and the load goes up. It is as heavy as before, and you pull as much rope as it rises.",
          "What you gain is the direction. You can hang your own weight on the rope.",
        ],
        [
          "Two ropes hold the load, so each holds half",
          "One wheel now goes up with the load. You pull half as hard.",
          "To lift the load by 1 meter, both ropes have to get 1 meter shorter, so you pull 2 meters.",
        ],
        [
          "Four ropes, a fourth of the force, four times the rope",
          "It is one rope all the way, and it pulls as hard in every part. Count the parts that hold the load.",
          "The work is still the same. Nothing is gained but ease.",
        ],
      ];
    case "losses":
      return [
        [
          "Real machines lose some work to rubbing",
          `If each wheel takes ${pct(M.HELD_BACK)}, you pull ${whole(M.realPull().force)} newtons here, and not ${whole(M.pullOn(4).force)}.`,
          `So you put in ${whole(M.workOf(M.realPull()))} joules, and the load gets ${whole(M.HOIST.load * M.HOIST.rise)}. The rest warms the rope and the wheels.`,
        ],
        [
          "No machine gives back all that you put in",
          "Some lose little, and some lose most of it. What is lost turns into heat.",
          "None can give back more. That is why no machine can run forever and do work on its own.",
        ],
      ];
    case "energy":
      return [
        [
          "Height turns into speed, and back",
          "High up, the car has potential energy. Going down, that turns into energy of motion, called kinetic energy.",
          "With no rubbing, the two always add up to the same total.",
        ],
        [
          "With rubbing, some turns into heat on the way",
          "So no later hill can be as high as the first. At the end the brakes turn the rest into heat.",
          "All of it is still there, in slightly warmer rails, wheels and air. Energy isn't used up. It ends where we can't use it.",
        ],
        [
          "A pendulum trades the same way",
          "High up at each end it stops for a moment. At the bottom it is fastest. The total never changes.",
          "A real one rubs on the air, and each swing is a little lower.",
        ],
      ];
    case "forms":
      return [
        [
          "Energy takes many forms",
          "What has energy can do work. It changes from one form into another, and the total stays the same.",
          "",
        ],
        [
          "How much is in a few real things",
          "Each mark is ten times the last. We can't use all of it: a car moves on only 12% to 30% of its gasoline's energy.",
          "And much of a bolt of lightning's goes into heat, light and thunder.",
        ],
      ];
    default:
      return [
        [
          "Power is how fast you do the work",
          `Someone of ${M.STAIRS.mass} kg (${whole(M.STAIRS.mass * 2.20462)} pounds) goes up ${M.STAIRS.tall} meters, walking, then running. Either way it is about ${about(M.CLIMB)} joules.`,
          `Running takes a ${["", "", "half", "third"][M.STAIRS.walk / M.STAIRS.run]} of the time, so ${M.STAIRS.walk / M.STAIRS.run} times the power. Power is work divided by time, in watts.`,
        ],
      ];
  }
}

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
/** How clear a scene is that ends after step `k`, or begins at it: one is gone before the next comes. */
const leaves = (step: number, k: number): number =>
  1 - ramp(step, k + 0.25, k + 0.48);
const comes = (step: number, k: number): number =>
  ramp(step, k - 0.48, k - 0.25);
/** One scene of a view, there at its own step alone. */
const scene = (
  key: string,
  step: number,
  k: number,
  last: number,
  els: () => readonly Element[],
): Element[] =>
  shown(
    key,
    (k === 0 ? 1 : comes(step, k)) * (k === last ? 1 : leaves(step, k)),
    els,
  );
const written = (shows: MachineView, step: number): Element[] =>
  saidOf(shows).flatMap(([title, first, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", first, [-7.45, 3.46], SAID, "left"),
      ...(two === ""
        ? []
        : [word("saidToo", two, [-7.45, 3.09], SAID, "left")]),
    ]),
  );
/** A line under a step, for as long as its own words are there. */
const notes = (
  shows: MachineView,
  step: number,
  all: readonly string[],
): Element[] =>
  all.flatMap((s, i) =>
    shown(`note${i}`, only(step, i, LAST[shows]), () => [
      word("note", s, [-7.45, -3.33], SMALL, "left"),
    ]),
  );

// ----- Work as a rectangle --------------------------------------------------------------------------------

interface Area {
  readonly key: string;
  readonly up: number;
  readonly along: number;
  readonly color: string;
  readonly name: string;
  readonly upSays: string;
  readonly alongSays: string;
}
/** Rectangles side by side on one scale, each filled as far as it has gone. */
const areas = (
  key: string,
  [x, y]: Vec,
  [sx, sy]: readonly [along: number, up: number],
  all: readonly Area[],
  done: number,
  says: string,
  gap = 0.75,
): Element => {
  let at = x;
  const wide = all.reduce((sum, a) => sum + a.along * sx, 0) + gap;
  return group({ key }, [
    lines(
      [
        [
          [x - 0.2, y],
          [x + wide + 0.2, y],
        ],
      ],
      0.03,
      { key: "baseline" },
    ),
    ...all.flatMap((a) => {
      const [w, h] = [a.along * sx, a.up * sy];
      const x0 = at;
      at += w + gap;
      const mid = x0 + w / 2;
      const share = clamp(done);
      return [
        group({ key: a.key }, [
          facets([box(x0, y, x0 + w, y + h)], a.color, {
            key: "whole",
            opacity: 0.28,
          }),
          ...(share > 0.004
            ? [
                facets([box(x0, y, x0 + w * share, y + h)], a.color, {
                  key: "done",
                }),
              ]
            : []),
          word("upSays", a.upSays, [mid, y + h + 0.14], SAID),
          word("alongSays", a.alongSays, [mid, y - 0.34], SAID),
          word("name", a.name, [mid, y - 0.68], SMALL),
        ]),
      ];
    }),
    word("says", says, [x + wide / 2, y - 1.08], SAID),
  ]);
};
/** A load's work and yours, on one scale. */
const both = (
  out: M.Work,
  put: M.Work,
  {
    at,
    scale,
    done,
    gap,
    out: outIs = "the load",
    put: putIs = "you",
    digits = 1,
  }: {
    readonly at: Vec;
    readonly scale: readonly [number, number];
    readonly done: number;
    readonly gap?: number;
    readonly out?: string;
    readonly put?: string;
    readonly digits?: number;
  },
): Element =>
  areas(
    "sameWork",
    at,
    scale,
    [
      {
        key: "workOut",
        up: out.force,
        along: out.far,
        color: STUFF.load,
        name: outIs,
        upSays: `${whole(out.force)} N`,
        alongSays: `${plain(out.far, digits)} m`,
      },
      {
        key: "workIn",
        up: put.force,
        along: put.far,
        color: STUFF.effort,
        name: putIs,
        upSays: `${whole(put.force)} N`,
        alongSays: `${plain(put.far, digits)} m`,
      },
    ],
    done,
    `the same work: ${whole(M.workOf(out))} joules`,
    gap,
  );

// ----- "trade" --------------------------------------------------------------------------------------------

/** Units of the picture in a meter, and where the plank's end and the ground are. */
const YARD = { k: 3.1, end: -1.0, ground: -2.5 } as const;
/** The plank's pivot and its two ends, for a pivot so far from the stone, and a share of the lift. */
export function plankAt(
  b: number,
  done: number,
): {
  readonly on: Vec;
  readonly stone: Vec;
  readonly push: Vec;
  readonly turn: number;
} {
  const { k, end, ground } = YARD;
  const a = M.PLANK.long - b;
  const high = (M.PLANK.rise * a) / M.PLANK.long;
  const s = (M.PLANK.rise * clamp(done) - high) / b;
  const c = Math.sqrt(1 - s * s);
  const on: Vec = [end - b * k, ground + high * k];
  return {
    on,
    stone: [on[0] + b * k * c, on[1] + b * k * s],
    push: [on[0] - a * k * c, on[1] - a * k * s],
    turn: asin(s),
  };
}
const FORCE = 1.5 / M.PLANK.load;
const trade = (step: number, time: number): Element[] => {
  const b = M.pivotAt(step);
  const done = time / 100;
  const at = plankAt(b, done);
  const put = M.pushOn(b);
  const [px, py] = at.push;
  const top = at.stone[1] + 0.98;
  return [
    floor("ground", -7.3, 0.3, YARD.ground),
    pivot("pivot", at.on, YARD.ground, 0.5),
    plank(
      "plank",
      [
        at.push,
        [at.stone[0] + 0.62 * cos(at.turn), at.stone[1] + 0.62 * sin(at.turn)],
      ],
      0.14,
    ),
    stone("stone", [at.stone[0], at.stone[1] + 0.07], 1.2, 0),
    arrowTo(
      "weight",
      [at.stone[0], top + FORCE * M.PLANK.load],
      [at.stone[0], top],
      0.16,
      STUFF.load,
    ),
    arrowTo(
      "yourPush",
      [px + 0.1, py + 0.12 + FORCE * put.force],
      [px + 0.1, py + 0.12],
      0.16,
      STUFF.effort,
    ),
    word("weightIs", "weight", [at.stone[0] + 0.22, top + 0.85], SAID, "left"),
    word(
      "pushIs",
      "your push",
      [px + 0.32, Math.max(py + 0.34, py + 0.02 + 0.5 * FORCE * put.force)],
      SAID,
      "left",
    ),
    both({ force: M.PLANK.load, far: M.PLANK.rise }, put, {
      at: [1.9, -1.75],
      scale: [2.5, 3.6 / M.PLANK.load],
      done,
    }),
    ...notes("trade", step, [
      "A newton (N) is about the weight of a small apple. One newton through one meter is one joule of work.",
      "Worked out with the plank's own weight, and what the pivot rubs away, left out.",
      "A real plank bends and its pivot rubs a little, so you would put in slightly more than the stone gets.",
    ]),
  ];
};

// ----- "lever" --------------------------------------------------------------------------------------------

/** Both sides of a lever's law, as a line of words. */
const balance = (
  l: M.Lever,
  unit: string,
  [a, b]: readonly [string, string],
  at: Vec,
): Element =>
  group({ key: "balance" }, [
    word(
      "loadSide",
      `${a}: ${whole(l.load)} N × ${l.loadArm} ${unit}`,
      [at[0] - 0.45, at[1]],
      0.3,
      "right",
      STUFF.load,
    ),
    word("equals", "=", at, 0.3),
    word(
      "effortSide",
      `${b}: ${whole(M.effortOf(l))} N × ${l.effortArm} ${unit}`,
      [at[0] + 0.45, at[1]],
      0.3,
      "left",
      STUFF.effort,
    ),
  ]);
const seesaw = (time: number): Element[] => {
  const k = 1.75;
  const on: Vec = [-0.9, -1.25];
  const turn = 0.16 * sin((TAU * time) / 100);
  const [c, s] = [cos(turn), sin(turn)];
  const at = (u: number): Vec => [on[0] + u * k * c, on[1] + u * k * s];
  const { loadArm: a, effortArm: b } = M.SEESAW;
  const sit = (
    key: string,
    u: number,
    tall: number,
    build: Record<string, unknown>,
  ): Element => {
    const [x, y] = at(u);
    return someone(
      key,
      [x, y - (build.age === undefined ? 0.17 : 0.12) * tall],
      tall,
      {
        pose: "sit",
        facing: u < 0 ? "right" : "left",
        ...build,
      },
    );
  };
  const pull = 1.05 / M.SEESAW.load;
  const under = (key: string, u: number, n: number, color: string): Element => {
    const [x, y] = at(u);
    return arrowTo(key, [x, y - 0.14], [x, y - 0.14 - n * pull], 0.15, color);
  };
  return [
    floor("ground", -6.4, 4.6, -2.35),
    pivot("pivot", on, -2.35, 0.9),
    plank("plank", [at(-2.45), at(2.45)], 0.15),
    sit("grownUp", -a, 2.9, { color: "#3f86b5", mood: "happy" }),
    sit("child", b, 3.0, {
      color: "#d9822b",
      mood: "happy",
      age: 9,
      hair: "long",
    }),
    under("heavyPull", -a - 0.24, M.SEESAW.load, STUFF.load),
    under("lightPull", b + 0.2, M.effortOf(M.SEESAW), STUFF.effort),
    spanOf("nearArm", [on[0] - a * k, -2.62], [on[0], -2.62], STUFF.load),
    spanOf("farArm", [on[0], -2.62], [on[0] + b * k, -2.62], STUFF.effort),
    balance(M.SEESAW, "m", ["60 kg", "30 kg"], [-0.9, 2.45]),
  ];
};
const crowbar = (time: number): Element[] => {
  const k = 0.095;
  const on: Vec = [1.45, -0.72];
  const turn = lerp(-0.3, -0.02, time / 100);
  const [c, s] = [cos(turn), sin(turn)];
  const at = (u: number, v = 0): Vec => [
    on[0] + k * (u * c - v * s),
    on[1] + k * (u * s + v * c),
  ];
  const { loadArm: a, effortArm: b } = M.CROWBAR;
  const claw = at(a);
  const hand = at(-b);
  const pull = 2.1 / M.CROWBAR.load;
  // The lid turns about its far edge as the claw lifts it.
  const hinge: Vec = [6.1, -0.66];
  const lift = claw[1] + 0.07;
  const near: Vec = [
    1.62,
    lerp(hinge[1], lift, (hinge[0] - 1.62) / (hinge[0] - claw[0])),
  ];
  return [
    floor("ground", -6.4, 6.9, -2.55),
    crate("box", [3.85, -2.55], 4.7, 1.82),
    plank(
      "lid",
      [
        [near[0], near[1] + 0.09],
        [hinge[0], hinge[1] + 0.09],
      ],
      0.17,
    ),
    rod(
      "bar",
      [[hand, at(-0.5 * b), at(-4), at(-1, 0.1), at(2, -0.1), claw]],
      0.2,
      ["#7d3027", "#c4513f", "#eda08f"],
    ),
    dots([[on[0], on[1] - 0.14, 0.13]], STUFF.steelLit, { key: "pivot" }),
    arrowTo(
      "holdsDown",
      [claw[0], near[1] + 0.22 + pull * M.CROWBAR.load],
      [claw[0], near[1] + 0.22],
      0.17,
      STUFF.load,
    ),
    arrowTo(
      "yourPush",
      [hand[0] + 0.1, hand[1] + 0.16 + pull * M.effortOf(M.CROWBAR)],
      [hand[0] + 0.1, hand[1] + 0.16],
      0.15,
      STUFF.effort,
    ),
    word("pushIs", "your push", [hand[0] + 0.3, hand[1] + 0.34], SAID, "left"),
    word(
      "holdIs",
      "what holds the lid down",
      [claw[0] + 0.25, near[1] + 1.55],
      SAID,
      "left",
    ),
    balance(M.CROWBAR, "cm", ["lid", "you"], [-0.9, 2.45]),
  ];
};
const scissors = (time: number): Element[] => {
  const k = 0.39;
  const on: Vec = [-1.2, 0.1];
  const open = lerp(0.33, 0.13, time / 100);
  const pull = 1.4 / M.SCISSORS.load;
  const { loadArm: a, effortArm: b, load } = M.SCISSORS;
  const effort = M.effortOf(M.SCISSORS);
  const cord: Vec = [on[0] + a * k, on[1]];
  const half = k * a * sin(open);
  const grip = (up: 1 | -1): Vec => {
    // The handle's middle, 8 cm from the pivot.
    const [u, v] = [-b * k, -2.1 * k * up];
    const t = up * open;
    return [on[0] + u * cos(t) - v * sin(t), on[1] + u * sin(t) + v * cos(t)];
  };
  return [
    dots([[cord[0], cord[1], Math.max(0.1, half * 0.95)]], STUFF.ropeDark, {
      key: "cordDark",
    }),
    dots(
      [[cord[0] - 0.02, cord[1] + 0.02, Math.max(0.08, half * 0.8)]],
      STUFF.rope,
      { key: "cord" },
    ),
    scissorHalf("lowerHalf", on, -open, k, -1, ["#4b93c4", "#2b628c"]),
    scissorHalf("upperHalf", on, open, k, 1, ["#57a3d4", "#2f6b98"]),
    dots([[...on, 0.16]], STUFF.steelLit, { key: "pivot" }),
    ...([1, -1] as const).flatMap((up) => {
      const g = grip(up);
      // The upper blade's handle is the lower one.
      const way = -up;
      const edge = g[1] + way * 0.82;
      return [
        arrowTo(
          up === 1 ? "squeezeBelow" : "squeezeAbove",
          [g[0], edge + way * pull * effort],
          [g[0], edge],
          0.15,
          STUFF.effort,
        ),
        arrowTo(
          up === 1 ? "cutAbove" : "cutBelow",
          [cord[0], cord[1] + up * (half + 0.5 + pull * load)],
          [cord[0], cord[1] + up * (half + 0.5)],
          0.17,
          STUFF.load,
        ),
      ];
    }),
    balance(M.SCISSORS, "cm", ["cord", "you"], [3.6, -2.5]),
  ];
};
const forearm = (time: number): Element[] => {
  const k = 0.15;
  const elbow: Vec = [-2.9, -1.15];
  const turn = lerp(-0.12, 0.42, time / 100);
  const { loadArm: a, effortArm: b, load } = M.FOREARM;
  const at = (u: number, v = 0): Vec => [
    elbow[0] + k * u * cos(turn) - v * sin(turn),
    elbow[1] + k * u * sin(turn) + v * cos(turn),
  ];
  const pull = 2.1 / M.effortOf(M.FOREARM);
  const hand = at(a, 0.52);
  const held = at(a);
  const on = at(b);
  return [
    arm("arm", elbow, turn, { upper: 3.1, hand: k * a, pull: k * b }),
    dots([[hand[0], hand[1], 0.36]], STUFF.steelDark, { key: "ballDark" }),
    dots([[hand[0] - 0.03, hand[1] + 0.03, 0.31]], STUFF.steel, {
      key: "ball",
    }),
    dots([[hand[0] - 0.12, hand[1] + 0.12, 0.1]], STUFF.steelLit, {
      key: "ballLit",
    }),
    arrowTo(
      "musclePull",
      [on[0] + 0.75, on[1] + 0.45],
      [on[0] + 0.75, on[1] + 0.45 + pull * M.effortOf(M.FOREARM)],
      0.17,
      STUFF.effort,
    ),
    word(
      "muscleIs",
      "the muscle's pull",
      [on[0] + 0.62, on[1] + 2.72],
      SAID,
      "left",
    ),
    arrowTo(
      "weight",
      [held[0] + 0.75, held[1] + 0.5],
      [held[0] + 0.75, held[1] + 0.5 - pull * load],
      0.15,
      STUFF.load,
    ),
    word("weightIs", "1 kg", [held[0] + 1.05, held[1] + 0.26], SAID, "left"),
    spanOf(
      "nearArm",
      [elbow[0], -2.25],
      [elbow[0] + b * k, -2.25],
      STUFF.effort,
    ),
    spanOf("farArm", [elbow[0], -2.55], [elbow[0] + a * k, -2.55], STUFF.load),
    balance(M.FOREARM, "cm", ["ball", "muscle"], [1.9, 2.45]),
  ];
};
const lever = (step: number, time: number): Element[] => [
  ...scene("seesaw", step, 0, 3, () => seesaw(time)),
  ...scene("crowbar", step, 1, 3, () => crowbar(time)),
  ...scene("scissors", step, 2, 3, () => scissors(time)),
  ...scene("forearm", step, 3, 3, () => forearm(time)),
  ...notes("lever", step, [
    "Arrows are to scale with each other. 60 kg weighs 588 newtons, by the Earth's pull at the ground.",
    "Blue is the load, and orange is what you do, in all of these.",
    "The pivot is between the load and your hand in all three so far. A nutcracker has it at one end, and tweezers too.",
    "Taken for an arm held level, with the forearm's own weight left out. Most of the body's levers trade force for speed.",
  ]),
];

// ----- "ramp" ---------------------------------------------------------------------------------------------

const HILL = { k: 2.15, x: -6.95, y: -2.05 } as const;
const wheelchair = (at: Vec, turn: number): Element => {
  const k = HILL.k;
  const put = ([u, v]: Vec): Vec => [
    at[0] + k * (u * cos(turn) - v * sin(turn)),
    at[1] + k * (u * sin(turn) + v * cos(turn)),
  ];
  const seat = put([0.02, 0.52]);
  return group({ key: "wheelchair" }, [
    rod(
      "chairFrame",
      [
        [
          put([-0.24, 0.95]),
          put([-0.2, 0.5]),
          put([0.26, 0.5]),
          put([0.38, 0.12]),
          put([0.52, 0.1]),
        ],
      ],
      0.07,
    ),
    someone(
      "rider",
      [seat[0] + 0.02, seat[1] - 0.62],
      1.62 * k,
      {
        pose: "sit",
        facing: "right",
        color: "#8a5fb0",
        mood: "happy",
        hair: "short",
      },
      0,
    ),
    path(P.circle(...put([-0.02, 0.3]), 0.3 * k), {
      fill: null,
      stroke: "#616a72",
      width: 0.07,
      key: "bigWheel",
    }),
    path(P.circle(...put([-0.02, 0.3]), 0.25 * k), {
      fill: null,
      stroke: "#c9d0d6",
      width: 0.03,
      key: "pushRim",
    }),
    dots([[...put([-0.02, 0.3]), 0.06]], STUFF.steelLit, { key: "hubs" }),
    path(P.circle(...put([0.42, 0.08]), 0.08 * k), {
      fill: null,
      stroke: "#616a72",
      width: 0.06,
      key: "smallWheel",
    }),
  ]);
};
const upHill = (time: number): Element[] => {
  const { k, x, y } = HILL;
  const { rise, run, load } = M.RAMP;
  const turn = asin(rise / M.SLOPE);
  const u = lerp(1.05, M.SLOPE - 0.45, time / 100);
  const at: Vec = [x + k * u * cos(turn), y + k * u * sin(turn)];
  const end: Vec = [x + k * run, y + k * rise];
  const pull = 2.0 / load;
  const back: Vec = [at[0] - 0.95, at[1] + 1.4];
  return [
    patch(
      [[[x, y], [end[0], y], end]],
      linear([0, end[1]], [0, y], ["#c8bda9", "#998d78"]),
      { key: "incline" },
    ),
    wheelchair(at, turn),
    arrowTo(
      "yourPush",
      back,
      [back[0] + 0.02 + pull * M.upRamp.force * 1.0, back[1] + 0.015],
      0.15,
      STUFF.effort,
    ),
    word(
      "pushIs",
      `push: ${whole(M.upRamp.force)} N`,
      [back[0] - 0.12, back[1] - 0.08],
      SAID,
      "right",
    ),
    arrowTo(
      "straightUp",
      [end[0] + 0.45, y],
      [end[0] + 0.45, y + pull * load],
      0.18,
      STUFF.load,
    ),
    word("upIs", `${whole(load)} N`, [end[0] + 0.45, y + 2.12], SAID),
    spanOf("slopeLong", [x, y - 0.3], [end[0], y - 0.3], STUFF.effort),
    word(
      "slopeIs",
      `${fixed(M.SLOPE, 0)} meters along, and half a meter up`,
      [x + (k * run) / 2, y - 0.68],
      SAID,
    ),
  ];
};
const wedge = (time: number): Element[] => {
  const foot: Vec = [-3.4, -2.75];
  const k = 0.11;
  const { long, thick } = M.WEDGE;
  const deep = 0.75 * (time / 100) * long + 0.1 * long;
  const open = ((thick * deep) / long) * k;
  const top = foot[1] + 2.6;
  const tip: Vec = [foot[0], top - deep * k];
  const head = tip[1] + long * k;
  const pull = 2.0 / M.SPREADS;
  const mid = top - 0.45 * deep * k - 0.1;
  return [
    floor("ground", -7.3, 0.6, foot[1]),
    splitLog("log", foot, 3.1, 2.6, open, Math.max(0.2, deep * k + 0.35)),
    patch(
      [
        [
          tip,
          [tip[0] + (thick * k) / 2, head],
          [tip[0] - (thick * k) / 2, head],
        ],
      ],
      linear(
        [tip[0] - 0.25, head],
        [tip[0] + 0.25, tip[1]],
        [STUFF.steelLit, STUFF.steel, STUFF.steelDark],
      ),
      { key: "wedge" },
    ),
    ...hammer("sledge", [tip[0], head + 0.02], 0.85),
    arrowTo(
      "leftPush",
      [foot[0] - 1.75, mid],
      [foot[0] - 1.75 - pull * M.SPREADS, mid],
      0.2,
      STUFF.load,
    ),
    arrowTo(
      "rightPush",
      [foot[0] + 1.75, mid],
      [foot[0] + 1.75 + pull * M.SPREADS, mid],
      0.2,
      STUFF.load,
    ),
    arrowTo(
      "drive",
      [foot[0] - 0.72, head + 0.1 + pull * M.WEDGE.drive],
      [foot[0] - 0.72, head + 0.1],
      0.18,
      STUFF.effort,
    ),
    word(
      "driveIs",
      `down: ${whole(M.WEDGE.drive)} N`,
      [foot[0] - 0.98, head + 0.22],
      SAID,
      "right",
    ),
    word(
      "sideIs",
      `each way: ${whole(M.SPREADS)} N`,
      [foot[0] + 1.85, mid + 0.35],
      SAID,
      "left",
    ),
    both(
      { force: M.SPREADS, far: thick / 100 },
      { force: M.WEDGE.drive, far: long / 100 },
      {
        at: [2.75, -1.75],
        scale: [14, 3.2 / M.SPREADS],
        done: deep / long,
        out: "sideways",
        put: "down",
        digits: 2,
      },
    ),
  ];
};
/** The paper ramp as it winds: how much of it is on the stick. */
export const woundAt = (time: number): number => clamp(time / 100);
const winding = (time: number): Element[] => {
  const { turns, tall, radius: r } = M.WOUND;
  const stick: Vec = [-4.4, -2.6];
  const on = woundAt(time);
  const long = turns * TAU * r;
  const left = long * (1 - on);
  const edge = (round: number): number =>
    stick[1] + tall * (1 - round / (turns * TAU));
  // The thread where it is in front: wound from the tall end.
  const front: Vec[][] = [[]];
  const n = 240;
  const all = on * turns * TAU;
  for (let i = 0; i <= n; i++) {
    const a = (all * i) / n;
    // The latest part leaves at the right edge, so count back from there.
    const turn = all - a;
    if (cos(turn - Math.PI / 2) >= -1e-9) {
      front.at(-1)!.push([stick[0] + r * cos(turn), edge(a)]);
    } else if (front.at(-1)!.length > 0) {
      front.push([]);
    }
  }
  const threads = front.filter((l) => l.length > 1);
  return [
    path(P.rect(stick[0] - r, stick[1], 2 * r, tall + 0.75, 0.08), {
      fill: linear(
        [stick[0] - r, 0],
        [stick[0] + r, 0],
        [STUFF.woodLit, STUFF.wood, STUFF.woodDark],
      ),
      stroke: null,
      key: "stick",
    }),
    ...(left > 0.02
      ? [
          patch(
            [
              [
                [stick[0] + r, stick[1]],
                [stick[0] + r + left, stick[1]],
                [stick[0] + r, edge(all)],
              ],
            ],
            linear([stick[0], 0], [stick[0] + long, 0], ["#f4ecdc", "#dccfb4"]),
            { key: "paperRamp" },
          ),
          strokes(
            [
              [
                [stick[0] + r, edge(all)],
                [stick[0] + r + left, stick[1]],
              ],
            ],
            STUFF.effort,
            0.07,
            { key: "rampTop" },
          ),
        ]
      : []),
    ...(threads.length === 0
      ? []
      : [strokes(threads, STUFF.effort, 0.09, { key: "thread" })]),
    word(
      "rampIs",
      "the ramp's edge",
      [stick[0] + r + 1.9, stick[1] + tall - 0.1],
      SAID,
      "left",
    ),
    word(
      "threadIs",
      "becomes the thread",
      [stick[0] + r + 1.9, stick[1] + tall - 0.5],
      SAID,
      "left",
    ),
  ];
};
const boltUp = (time: number): Element[] => {
  const x = -5.0;
  const turn = (TAU * time) / 100;
  const r = 0.42;
  const pitch = 0.24;
  const [lo, hi] = [-2.55, 1.25];
  const c: Vec = [2.2, -0.4];
  const spin = -turn;
  const hex = (o: Vec, size: number, a: number): Vec[] =>
    Array.from({ length: 6 }, (_, i): Vec => {
      const t = a + (TAU * i) / 6;
      return [o[0] + size * cos(t), o[1] + size * sin(t)];
    });
  const out = 2.25;
  const hand: Vec = [
    c[0] + out * cos(spin + 0.5),
    c[1] + out * sin(spin + 0.5),
  ];
  const u: Vec = [cos(spin + 0.5), sin(spin + 0.5)];
  const jaw = (v: number, w: number): Vec => [
    c[0] + v * u[0] - w * u[1],
    c[1] + v * u[1] + w * u[0],
  ];
  const threads: Vec[][] = [];
  for (let y = lo + 0.1; y < hi - 0.25; y += pitch) {
    // It climbs as it turns, a turn for a thread.
    const at = y + pitch * (time / 100);
    if (at < hi - 0.15) {
      threads.push([
        [x - r, at],
        [x + r, at + pitch / 2],
      ]);
    }
  }
  return [
    path(P.rect(x - r, lo, 2 * r, hi - lo, 0.06), {
      fill: linear(
        [x - r, 0],
        [x + r, 0],
        [STUFF.steelLit, STUFF.steel, STUFF.steelDark],
      ),
      stroke: null,
      key: "shank",
    }),
    strokes(threads, STUFF.steelDark, 0.05, { key: "threads" }),
    plank(
      "upperBoard",
      [
        [-7.1, -0.1],
        [-2.9, -0.1],
      ],
      0.62,
    ),
    plank(
      "lowerBoard",
      [
        [-7.1, -0.78],
        [-2.9, -0.78],
      ],
      0.62,
    ),
    path([...P.rect(x - 0.86, 0.24, 1.72, 0.62, 0.08)], {
      fill: linear(
        [x - 0.86, 0],
        [x + 0.86, 0],
        [STUFF.steelLit, "#c3ccd4", STUFF.steel, STUFF.steelDark],
      ),
      stroke: null,
      key: "nut",
    }),
    path([...P.rect(x - 0.86, -1.68, 1.72, 0.55, 0.08)], {
      fill: linear(
        [x - 0.86, 0],
        [x + 0.86, 0],
        [STUFF.steelLit, "#c3ccd4", STUFF.steel, STUFF.steelDark],
      ),
      stroke: null,
      key: "boltHead",
    }),
    arrowTo("squeezeDown", [x + 1.55, 1.45], [x + 1.55, 0.3], 0.18, STUFF.load),
    arrowTo("squeezeUp", [x + 1.55, -2.35], [x + 1.55, -1.2], 0.18, STUFF.load),
    path(P.circle(c[0], c[1], out), {
      fill: null,
      stroke: STUFF.effort,
      width: 0.03,
      dash: [0.14, 0.12],
      key: "handGoes",
    }),
    rod("wrench", [[jaw(0.72, 0), hand]], 0.34),
    strokes(
      [
        [jaw(0.75, 0.56), jaw(0.12, 0.66), jaw(-0.28, 0.6)],
        [jaw(0.75, -0.56), jaw(0.12, -0.66), jaw(-0.28, -0.6)],
        [jaw(0.75, 0.56), jaw(0.9, 0), jaw(0.75, -0.56)],
      ],
      STUFF.steel,
      0.3,
      { key: "jaws" },
    ),
    patch(
      [hex(c, 0.56, spin + 0.5)],
      linear(
        [c[0] - 0.5, c[1] + 0.5],
        [c[0] + 0.5, c[1] - 0.5],
        [STUFF.steelLit, STUFF.steelDark],
      ),
      { key: "nutAbove" },
    ),
    dots([[...c, 0.27]], "#8d98a3", { key: "boltEnd" }),
    arrowTo(
      "yourPush",
      [hand[0], hand[1]],
      [hand[0] + 0.9 * u[1], hand[1] - 0.9 * u[0]],
      0.17,
      STUFF.effort,
    ),
    word(
      "turnIs",
      "from above: your hand goes around",
      [c[0], 2.35],
      SAID,
      "center",
    ),
    word("sideOn", "from the side", [-5.0, 2.35], SAID),
  ];
};
const rampView = (step: number, time: number): Element[] => [
  ...scene("upTheRamp", step, 0, 3, () => upHill(time)),
  ...scene("splitting", step, 1, 3, () => wedge(time)),
  ...scene("winding", step, 2, 3, () => winding(time)),
  ...scene("bolted", step, 3, 3, () => boltUp(time)),
  ...notes("ramp", step, [
    "Drawn to scale, for 80 kg in all. Worked out with rolling left out, which adds a little.",
    "Worked out with nothing lost. In wood a lot is: much of the blow goes to rubbing.",
    "Long and low is easier and slower, on a hill as on a screw.",
    "An 8 mm bolt with a common thread, and a wrench 20 cm (8 inches) long. The bolt is drawn much larger than the wrench.",
  ]),
];

// ----- "wheel" --------------------------------------------------------------------------------------------

const windlass = (time: number): Element[] => {
  const k = 4.3;
  const c: Vec = [-3.6, 0.55];
  const done = time / 100;
  const turn = TAU * done + 0.5;
  const [r, big] = [M.WELL.drum * k, M.WELL.crank * k];
  const hand: Vec = [c[0] + big * cos(turn), c[1] + big * sin(turn)];
  const pull = 1.5 / M.WELL.load;
  const low = c[1] - 3.0 + k * M.wellRise * done;
  const x = c[0] + r;
  return [
    rod(
      "posts",
      [
        [
          [c[0] - 1.9, -2.5],
          [c[0] - 1.9, 2.4],
        ],
        [
          [c[0] + 2.1, -2.5],
          [c[0] + 2.1, 2.4],
        ],
        [
          [c[0] - 2.1, 2.4],
          [c[0] + 2.3, 2.4],
        ],
      ],
      0.2,
      [STUFF.woodDark, STUFF.wood, STUFF.woodLit],
    ),
    path(P.circle(c[0], c[1], big), {
      fill: null,
      stroke: STUFF.effort,
      width: 0.025,
      dash: [0.14, 0.12],
      key: "handGoes",
    }),
    rope(
      "wellRope",
      [
        [
          [x, c[1]],
          [x, low + 0.42],
        ],
      ],
      k * M.wellRise * done,
      0.1,
    ),
    dots([[...c, r]], STUFF.woodDark, { key: "drumDark" }),
    dots([[...c, 0.84 * r]], STUFF.wood, { key: "drum" }),
    rod("crank", [[c, hand]], 0.15),
    dots([[...hand, 0.16]], "#b98d4f", { key: "handle" }),
    strokes(
      [
        [
          [x - 0.34, low + 0.02],
          [x, low + 0.45],
          [x + 0.34, low + 0.02],
        ],
      ],
      "#77818b",
      0.05,
      { key: "bail" },
    ),
    patch(
      [
        [
          [x - 0.36, low + 0.03],
          [x + 0.36, low + 0.03],
          [x + 0.28, low - 0.6],
          [x - 0.28, low - 0.6],
        ],
      ],
      linear(
        [x - 0.36, 0],
        [x + 0.36, 0],
        [STUFF.steelLit, STUFF.steel, STUFF.steelDark],
      ),
      { key: "bucket" },
    ),
    patch(
      [box(c[0] - 1.75, -2.85, c[0] + 1.95, -2.1)],
      linear([0, -2.1], [0, -2.85], [STUFF.stoneLit, STUFF.stoneDark]),
      { key: "wellWall" },
    ),
    lines(
      [
        ...[-2.35, -2.6].map((y): Vec[] => [
          [c[0] - 1.72, y],
          [c[0] + 1.92, y],
        ]),
        ...[0, 1, 2].flatMap((row) =>
          [0, 1, 2, 3, 4].map((i): Vec[] => {
            const u = c[0] - 1.35 + 0.74 * i - 0.3 * (row % 2);
            return [
              [u, -2.12 - 0.25 * row],
              [u, -2.33 - 0.25 * row],
            ];
          }),
        ),
      ],
      0.03,
      { key: "joins", stroke: STUFF.stoneDark },
    ),
    arrowTo(
      "yourPush",
      hand,
      [
        hand[0] - 0.02 - 1.0 * sin(turn) * pull * M.wellPush.force * 1.6,
        hand[1] + 1.0 * cos(turn) * pull * M.wellPush.force * 1.6,
      ],
      0.16,
      STUFF.effort,
    ),
    both({ force: M.WELL.load, far: M.wellRise }, M.wellPush, {
      at: [1.9, -1.75],
      scale: [1.55, 3.4 / M.WELL.load],
      done,
      digits: 2,
    }),
  ];
};
const bicycle = (gear: M.Gear, time: number): Element[] => {
  const k = 5.7;
  const back: Vec = [-5.2, -0.55];
  const front: Vec = [back[0] + M.BIKE.base * k, back[1]];
  const crank: Vec = [back[0] + M.BIKE.stay * k, back[1] - 0.06];
  const turned = -TAU * (time / 100);
  const wheels = turned * M.turnsOf(gear);
  const r = M.BIKE.wheel * k;
  const [ring, small] = [M.toothed(gear.front) * k, M.toothed(gear.back) * k];
  const seat: Vec = [crank[0] - 0.75, crank[1] + 2.25];
  const headTop: Vec = [front[0] - 0.85, back[1] + 2.5];
  const arms = ([1, -1] as const).map((s): Vec => [
    crank[0] + s * M.BIKE.crank * k * cos(turned + 0.35),
    crank[1] + s * M.BIKE.crank * k * sin(turned + 0.35),
  ]);
  const [pedal, other] = arms as [Vec, Vec];
  const tube = ["#1f6f68", "#3f9c92", "#a6dad3"] as const;
  return [
    floor("road", -7.35, 2.5, back[1] - r - 0.02),
    spoked("backWheel", back, r, wheels),
    spoked("frontWheel", front, r, wheels),
    rod("farCrank", [[crank, other]], 0.11),
    dots([[...other, 0.12]], "#6b7682", { key: "farPedal" }),
    rod(
      "frame",
      [
        [back, crank],
        [back, seat],
        [crank, seat],
        [seat, headTop],
        [crank, [headTop[0] + 0.08, headTop[1] - 0.45]],
        [headTop, [headTop[0] + 0.16, headTop[1] - 0.6], front],
      ],
      0.15,
      tube,
    ),
    rod(
      "bars",
      [
        [seat, [seat[0] - 0.1, seat[1] + 0.3]],
        [
          headTop,
          [headTop[0] - 0.05, headTop[1] + 0.22],
          [headTop[0] + 0.42, headTop[1] + 0.2],
          [headTop[0] + 0.45, headTop[1] - 0.08],
        ],
      ],
      0.09,
    ),
    path(P.rect(seat[0] - 0.5, seat[1] + 0.27, 0.75, 0.13, 0.06), {
      fill: "#7a5a45",
      stroke: null,
      key: "saddle",
    }),
    cog("backCog", back, gear.back, small, wheels, [
      STUFF.steelLit,
      STUFF.steelDark,
    ]),
    cog("frontRing", crank, gear.front, ring, turned, ["#f0c98a", "#b07a35"]),
    chainAround(
      "chain",
      back,
      small,
      crank,
      ring,
      -turned * ring,
      M.BIKE.tooth * k,
    ),
    rod("nearCrank", [[crank, pedal]], 0.13),
    path(P.rect(pedal[0] - 0.2, pedal[1] - 0.06, 0.4, 0.12, 0.03), {
      fill: "#8d97a1",
      stroke: null,
      key: "pedal",
    }),
    both(
      { force: M.onRoad(gear), far: M.alongRoad(gear) },
      { force: M.BIKE.push, far: TAU * M.BIKE.crank },
      {
        at: [3.35, -1.75],
        scale: [0.35, 3.3 / M.BIKE.push],
        done: time / 100,
        out: "the road",
        put: "you",
        gap: 0.6,
      },
    ),
  ];
};
const wheelView = (step: number, time: number): Element[] => [
  ...scene("well", step, 0, 2, () => windlass(time)),
  ...scene("lowGear", step, 1, 2, () => bicycle(M.LOW, time)),
  ...scene("highGear", step, 2, 2, () => bicycle(M.HIGH, time)),
  ...notes("wheel", step, [
    "Worked out with nothing lost. The push is straight along the handle's circle all the way.",
    "Every tooth is drawn. A road bike with a 33 mm tire and 17 cm cranks, pushed steadily along the pedals' circle.",
    "Count turns by the orange spoke. Gears here are named by their teeth, front and back.",
  ]),
];

// ----- "pulley" -------------------------------------------------------------------------------------------

const BLOCK = { r: 0.3, top: 1.85, low: -1.05, k: 2.0 } as const;
/** Where the rope goes with so many parts that hold the load, when it is lifted by a share: its points, its wheels and the load's hook. */
export function ropeAt(
  ropes: number,
  done: number,
  x: number,
): {
  readonly line: Vec[];
  readonly upper: Vec[];
  readonly lower: Vec[];
  readonly hook: Vec;
  readonly hand: Vec;
} {
  const { r, top, low, k } = BLOCK;
  const up = M.HOIST.rise * k * done;
  const y = low + up;
  const at = (i: number): number => x + (i - ropes / 2 + 0.5) * 2 * r;
  const upper: Vec[] = [];
  const lower: Vec[] = [];
  const line: Vec[] =
    ropes === 1 ? [[at(0), y - r - 0.12]] : [[at(0), top + 0.45]];
  const over = (a: number, b: number, h: number, way: 1 | -1): void => {
    for (let i = 0; i <= 14; i++) {
      const t = Math.PI * (1 - i / 14);
      line.push([(a + b) / 2 + r * cos(t), h + way * r * sin(t)]);
    }
  };
  for (let i = 0; i < ropes; i++) {
    // From part i to the next: under a wheel that rises with the load, or over one that stays.
    const stays = (ropes - i) % 2 === 1;
    const [a, b] = [at(i), at(i + 1)];
    (stays ? upper : lower).push([(a + b) / 2, stays ? top : y]);
    over(a, b, stays ? top : y, stays ? 1 : -1);
  }
  const hand: Vec = [at(ropes), top - 0.55 - up * ropes];
  line.push(hand);
  return {
    line,
    upper,
    lower,
    hook: [ropes === 1 ? at(0) : (at(0) + at(ropes - 1)) / 2, y - r - 0.12],
    hand,
  };
}
const tackle = (
  ropes: number,
  done: number,
  x: number,
  pull: M.Work,
): Element[] => {
  const { r, top } = BLOCK;
  const p = ropeAt(ropes, done, x);
  const slid = M.HOIST.rise * BLOCK.k * done;
  const scale = 1.35 / M.HOIST.load;
  const [hx, hy] = p.hook;
  const wheels = [
    ...p.lower.map((w) => [w, false] as const),
    ...p.upper.map((w) => [w, true] as const),
  ];
  const left = x - 1.9;
  return [
    floor("ground", left, x + 2.2, -2.75),
    rod(
      "beam",
      [
        [
          [left, 2.5],
          [x + 2.2, 2.5],
        ],
      ],
      0.24,
      [STUFF.woodDark, STUFF.wood, STUFF.woodLit],
    ),
    strokes(
      p.upper.map(
        ([a, b]) =>
          [
            [a, 2.4],
            [a, b],
          ] as Vec[],
      ),
      STUFF.steelDark,
      0.12,
      { key: "hangers" },
    ),
    ...(p.lower.length === 0
      ? []
      : [
          strokes(
            [
              ...p.lower.map(
                ([a, b]) =>
                  [
                    [a, b],
                    [a, hy + 0.06],
                    [hx, hy + 0.06],
                  ] as Vec[],
              ),
            ],
            STUFF.steelDark,
            0.12,
            { key: "yoke" },
          ),
        ]),
    rope("rope", [p.line], slid * ropes),
    ...wheels.map(([w, stays], i) => {
      // How much rope has gone over it, by how many parts are beyond it.
      const at = Math.round(
        (w[0] - (x + (0.5 - ropes / 2) * 2 * r) - r) / (2 * r),
      );
      const passed = slid * (at + 1);
      return sheave(
        `${stays ? "upperWheel" : "lowerWheel"}${i}`,
        w,
        r - 0.03,
        ((stays ? -1 : 1) * passed) / r,
      );
    }),
    strokes(
      [
        [
          [hx, hy],
          [hx, hy - 0.3],
        ],
      ],
      STUFF.steelDark,
      0.1,
      { key: "hookDown" },
    ),
    crate("crate", [hx, hy - 1.28], 1.25, 1.0),
    arrowTo(
      "weight",
      [hx - 0.95, hy - 0.25],
      [hx - 0.95, hy - 0.25 - scale * M.HOIST.load],
      0.16,
      STUFF.load,
    ),
    arrowTo(
      "yourPull",
      p.hand,
      [p.hand[0], p.hand[1] - Math.max(0.2, scale * pull.force)],
      0.17,
      STUFF.effort,
    ),
    // The fixed end of the rope.
    ...(ropes === 1
      ? []
      : [
          dots([[p.line[0]![0], top + 0.47, 0.09]], STUFF.steelLit, {
            key: "tied",
          }),
        ]),
  ];
};
const COUNTS = [1, 2, 4] as const;
const pulley = (step: number, time: number): Element[] => [
  ...COUNTS.flatMap((ropes, i) =>
    scene(["oneRope", "twoRopes", "fourRopes"][i]!, step, i, 2, () => [
      ...tackle(ropes, time / 100, -3.7, M.pullOn(ropes)),
      both({ force: M.HOIST.load, far: M.HOIST.rise }, M.pullOn(ropes), {
        at: [1.6, -1.75],
        scale: [1.75, 3.5 / M.HOIST.load],
        done: time / 100,
      }),
    ]),
  ),
  ...notes("pulley", step, [
    "Worked out with nothing lost, and with the wheels' own weight left out.",
    "The wheel that moves with the load is what saves force. The one on the beam only turns the rope around.",
    "Sailors and riggers call this a block and tackle.",
  ]),
];

// ----- "losses" -------------------------------------------------------------------------------------------

const REAL: readonly (readonly [
  key: string,
  name: string,
  from: number,
  to: number,
  says: string,
])[] = [
  [
    "chainGives",
    "A bicycle's chain, by how it is loaded",
    0.81,
    0.986,
    "81% to 98.6%",
  ],
  [
    "tackleGives",
    "Four ropes on pulleys, each wheel taking 5%",
    M.TACKLE_GIVES,
    M.TACKLE_GIVES,
    `${whole(100 * M.TACKLE_GIVES)}%`,
  ],
  ["boltGives", "A bolt that stays tight by itself", 0, 0.5, "under half"],
  [
    "carGives",
    "A gasoline car, from its fuel to the road",
    0.12,
    0.3,
    "12% to 30%",
  ],
];
/** The chart of what comes back, in the picture's units. */
export const GIVES = { x0: -6.9, x1: 5.1, y: 1.75, apart: 1.13 } as const;
const losses = (step: number, time: number): Element[] => {
  const real = M.realPull();
  const [put, got] = [M.workOf(real), M.HOIST.load * M.HOIST.rise];
  const k = 6.6 / put;
  const done = time / 100;
  return [
    ...scene("rubbed", step, 0, 1, () => [
      ...tackle(4, done, -4.3, real),
      word(
        "putIs",
        `you put in ${whole(put)} joules`,
        [0.1, 1.72],
        0.3,
        "left",
      ),
      facets([box(0.1, 0.85, 0.1 + k * put, 1.55)], STUFF.effort, {
        key: "putIn",
      }),
      facets([box(0.1, -0.85, 0.1 + k * got, -0.15)], STUFF.load, {
        key: "gotOut",
      }),
      facets([box(0.1 + k * got, -0.85, 0.1 + k * put, -0.15)], STUFF.heat, {
        key: "toHeat",
      }),
      strokes(
        [
          [
            [0.1, 0.78],
            [0.1, -0.08],
          ],
          [
            [0.1 + k * got, 0.78],
            [0.1 + k * got, -0.08],
          ],
          [
            [0.1 + k * put, 0.78],
            [0.1 + k * put, -0.08],
          ],
        ],
        "#98a2ab",
        0.02,
        { key: "fromTo" },
      ),
      word("gotIs", `the load gets ${whole(got)}`, [0.1, -1.25], 0.3, "left"),
      word(
        "heatIs",
        `heat: ${whole(put - got)}`,
        [0.1 + k * put, -1.25],
        0.3,
        "right",
      ),
      word(
        "shareIs",
        `${whole(100 * M.TACKLE_GIVES)}% of the work comes out as work`,
        [0.1, -1.95],
        0.3,
        "left",
      ),
    ]),
    ...scene("givesBack", step, 1, 1, () => {
      const at = (s: number): number => lerp(GIVES.x0, GIVES.x1, s);
      return [
        ...REAL.flatMap(([key, name, from, to, says], i) => {
          const y = GIVES.y - GIVES.apart * i;
          return [
            group({ key }, [
              facets([box(at(0), y - 0.5, at(1), y)], STUFF.heat, {
                key: "lost",
                opacity: 0.3,
              }),
              ...(from > 0
                ? [
                    facets([box(at(0), y - 0.5, at(from), y)], STUFF.load, {
                      key: "always",
                    }),
                  ]
                : []),
              ...(to > from
                ? [
                    facets([box(at(from), y - 0.5, at(to), y)], STUFF.load, {
                      key: "atBest",
                      opacity: 0.55,
                    }),
                  ]
                : []),
              word("givesIs", says, [at(1) + 0.2, y - 0.36], SAID, "left"),
              word("name", name, [at(0), y + 0.13], SAID, "left"),
            ]),
          ];
        }),
        word("zero", "0", [at(0), -2.65], SMALL),
        word("half", "half", [at(0.5), -2.65], SMALL),
        word("all", "all of it", [at(1), -2.65], SMALL),
        lines(
          [
            [
              [at(0), -2.25],
              [at(1), -2.25],
            ],
            ...[0, 0.5, 1].map((s): Vec[] => [
              [at(s), -2.25],
              [at(s), -2.36],
            ]),
          ],
          0.025,
          { key: "shares" },
        ),
      ];
    }),
    ...notes("losses", step, [
      "A rigger's rule for steel rope is 3% to 5% at each wheel. Better bearings lose less.",
      "Blue comes back as work, faded blue depends, and red is heat. The chain: Johns Hopkins University, 1999.",
    ]),
  ];
};

// ----- "energy" -------------------------------------------------------------------------------------------

/** The track's place on the page: units across and up for a meter. */
const RIDE = { x: -7.25, y: -2.55, across: 0.073, up: 0.148 } as const;
export const onRide = (x: number): Vec => [
  RIDE.x + RIDE.across * x,
  RIDE.y + 0.12 + RIDE.up * M.trackAt(x),
];
const railLine = M.once(() => Array.from({ length: 131 }, (_, i) => onRide(i)));
/** Height, speed and heat as one column that always comes to the same. */
const column = (
  has: M.Share,
  total: number,
  unit: string,
  per: number,
  heats: boolean,
): Element => {
  const [x0, x1, y0, y1] = [3.55, 4.6, -2.55, 2.3];
  const at = (e: number): number => y0 + ((y1 - y0) * e) / total;
  const rows = [
    ["byHeight", "height", has.height, STUFF.load],
    ["bySpeed", "speed", has.speed, STUFF.effort],
    ...(heats ? [["byHeat", "heat", has.heat, STUFF.heat] as const] : []),
  ] as const;
  // Rounded, they still add up to the total: the largest takes what is left.
  const tenth = (e: number): number => Math.round((10 * e) / per) / 10;
  const most = Math.max(...rows.map(([, , e]) => e));
  const rest = rows.reduce(
    (left, [, , e]) => left - (e === most ? 0 : tenth(e)),
    tenth(total),
  );
  let sum = 0;
  return group({ key: "adding" }, [
    ...rows.flatMap(([key, , e, color]) => {
      const [a, b] = [at(sum), at(sum + e)];
      sum += e;
      // Never quite nothing, so that none comes at once.
      return [facets([box(x0, a, x1, Math.max(b, a + 0.002))], color, { key })];
    }),
    lines([[...box(x0, y0, x1, y1), [x0, y0]]], 0.03, { key: "wholeOfIt" }),
    ...rows.flatMap(([key, name, e, color], i) => [
      facets([box(4.95, 1.5 - 0.95 * i, 5.2, 1.75 - 0.95 * i)], color, {
        key: `${key}Key`,
      }),
      word(`${key}Is`, name, [5.35, 1.54 - 0.95 * i], SAID, "left"),
      word(
        `${key}Has`,
        `${fixed(e === most ? rest : tenth(e), 1)} ${unit}`,
        [5.35, 1.16 - 0.95 * i],
        SAID,
        "left",
      ),
    ]),
    word(
      "totalIs",
      `total: ${fixed(tenth(total), 1)} ${unit}`,
      [4.95, -2.5],
      SAID,
      "left",
    ),
  ]);
};
const coaster = (rubs: boolean, time: number): Element[] => {
  const x = M.carTo(time / 100, rubs);
  const at = onRide(x);
  const [a, b] = [onRide(Math.max(0, x - 0.3)), onRide(Math.min(130, x + 0.3))];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const has = M.carAt(x, rubs);
  const rail = railLine();
  const posts = Array.from({ length: 19 }, (_, i) => rail[2 + 7 * i]!);
  return [
    floor("ground", -7.35, 2.5, RIDE.y),
    strokes(
      posts.map(
        ([u, v]) =>
          [
            [u, RIDE.y],
            [u, v],
          ] as Vec[],
      ),
      "#8d97a1",
      0.045,
      { key: "posts" },
    ),
    strokes(
      posts.slice(1).map(
        ([u, v], i) =>
          [
            [posts[i]![0], RIDE.y],
            [u, Math.min(v, posts[i]![1])],
          ] as Vec[],
      ),
      "#8d97a1",
      0.025,
      { key: "braces" },
    ),
    strokes([rail], "#7d3027", 0.13, { key: "railDark" }),
    strokes([rail], "#d9604f", 0.07, { key: "rail" }),
    coasterCar("car", at, [(b[0] - a[0]) / long, (b[1] - a[1]) / long], 0.62),
    ...(rubs
      ? [
          word(
            "brakesIs",
            "brakes",
            [onRide(124)[0], onRide(124)[1] + 0.55],
            SMALL,
          ),
        ]
      : []),
    column(has, M.TOTAL, "kJ", 1000, rubs),
  ];
};
const pendulum = (time: number): Element[] => {
  const on: Vec = [-2.6, 2.35];
  const k = 4.1;
  const at = (a: number): Vec => [on[0] + k * sin(a), on[1] - k * cos(a)];
  const angle = M.swingAt(time / 100);
  const bob = at(angle);
  const arc = Array.from({ length: 41 }, (_, i) =>
    at(lerp(-M.SWING.from, M.SWING.from, i / 40)),
  );
  return [
    strokes([arc], "#98a2ab", 0.025, { key: "arc" }),
    // Where it is at even times, half a swing's worth.
    dots(
      Array.from(
        { length: 13 },
        (_, i) => [...at(M.swingAt(i / 24)), 0.13] as const,
      ),
      "#98a2ab",
      { key: "evenTimes", opacity: 0.55 },
    ),
    rod(
      "hanger",
      [
        [
          [on[0] - 1.1, on[1] + 0.06],
          [on[0] + 1.1, on[1] + 0.06],
        ],
      ],
      0.16,
      [STUFF.woodDark, STUFF.wood, STUFF.woodLit],
    ),
    strokes([[on, bob]], "#a39478", 0.04, { key: "string" }),
    dots([[...bob, 0.34]], STUFF.steelDark, { key: "bobDark" }),
    dots([[bob[0] - 0.03, bob[1] + 0.03, 0.29]], STUFF.steel, { key: "bob" }),
    dots([[bob[0] - 0.11, bob[1] + 0.11, 0.09]], STUFF.steelLit, {
      key: "bobLit",
    }),
    column(M.swingHas(angle), M.swingHas(M.SWING.from).height, "J", 1, false),
  ];
};
const energy = (step: number, time: number): Element[] => [
  ...scene("noRubbing", step, 0, 2, () => coaster(false, time)),
  ...scene("rubbing", step, 1, 2, () => coaster(true, time)),
  ...scene("pendulum", step, 2, 2, () => pendulum(time)),
  ...notes("energy", step, [
    "A car of 500 kg from 30 meters (98 feet) up, moved by the laws. Heights are drawn twice as large as lengths.",
    `The same car, held back by ${pct(M.COASTER.drag)} of its weight. That share is made up. kJ is a thousand joules.`,
    `A 1 kg ball on a 1 meter string. There and back takes ${fixed(M.swingTime(), 1)} seconds. Gray dots are even times apart: close is slow.`,
  ]),
];

// ----- "forms" --------------------------------------------------------------------------------------------

const TILE = {
  x: -7.35,
  w: 3.55,
  gx: 0.167,
  y: 2.75,
  h: 2.72,
  gy: 0.16,
} as const;
const FORMS: readonly (readonly [
  key: string,
  name: string,
  says: string,
  art: (x: number, y: number) => readonly Element[],
])[] = [
  [
    "moving",
    "Motion",
    "kinetic energy",
    (x, y) => [
      strokes(
        [
          [
            [x - 1.3, y - 0.42],
            [x + 1.3, y - 0.42],
          ],
        ],
        "#98a2ab",
        0.06,
        { key: "railOf" },
      ),
      strokes(
        [0, 1, 2].map(
          (i) =>
            [
              [x - 1.25, y - 0.05 + 0.22 * i],
              [x - 0.72, y - 0.05 + 0.22 * i],
            ] as Vec[],
        ),
        "#8d97a1",
        0.045,
        { key: "rush" },
      ),
      coasterCar("movingCar", [x + 0.25, y - 0.4], [1, 0], 1.25),
    ],
  ],
  [
    "high",
    "Height",
    "potential energy",
    (x, y) => [
      patch(
        [box(x - 1.3, y - 0.55, x + 0.35, y + 0.0)],
        linear([0, y], [0, y - 0.55], [STUFF.stoneLit, STUFF.stoneDark]),
        { key: "ledge" },
      ),
      stone("highStone", [x - 0.2, y + 0.0], 0.95),
      arrowTo(
        "couldFall",
        [x + 0.85, y + 0.5],
        [x + 0.85, y - 0.45],
        0.13,
        STUFF.load,
      ),
    ],
  ],
  [
    "squeezed",
    "A spring",
    "pressed or stretched",
    (x, y) => [
      spring("coilSpring", [x, y - 0.5], 0.72, 0.85),
      plank(
        "presses",
        [
          [x - 0.7, y + 0.3],
          [x + 0.7, y + 0.3],
        ],
        0.13,
      ),
      arrowTo("pressing", [x, y + 0.78], [x, y + 0.42], 0.13, STUFF.effort),
    ],
  ],
  [
    "heat",
    "Heat",
    "atoms shaking",
    (x, y) => flames("fire", [x, y - 0.5], 2.1, 1.05),
  ],
  [
    "light",
    "Light",
    "sunlight, from far away",
    (x, y) => [sunDisk("sun", [x, y + 0.1], 0.43)],
  ],
  [
    "electric",
    "Electricity",
    "charge pushed along",
    (x, y) => battery("cell", [x, y + 0.1], 1.9, 0.68),
  ],
  [
    "chemical",
    "Chemical energy",
    "food, fuel, batteries",
    (x, y) => [candy("bar", [x, y + 0.1], 1.15)],
  ],
  [
    "nuclear",
    "Nuclear energy",
    "inside atoms, as in the Sun",
    (x, y) => [nucleus("nucleus", [x, y + 0.1], 0.58)],
  ],
];
/** The scale of ten: where an energy is along it. */
export const SCALE = { x0: -6.7, x1: 6.7, from: 3, to: 11, y: -0.35 } as const;
export const alongScale = (joules: number): number =>
  lerp(
    SCALE.x0,
    SCALE.x1,
    (M.tens(joules) - SCALE.from) / (SCALE.to - SCALE.from),
  );
const forms = (step: number): Element[] => [
  ...scene("cards", step, 0, 1, () =>
    FORMS.map(([key, name, says, art], i) => {
      const x = TILE.x + (i % 4) * (TILE.w + TILE.gx);
      const top = TILE.y - Math.floor(i / 4) * (TILE.h + TILE.gy);
      return group({ key }, [
        facets([box(x, top - TILE.h, x + TILE.w, top)], STUFF.paper, {
          key: "paper",
        }),
        ...art(x + TILE.w / 2, top - 0.95),
        word("name", name, [x + TILE.w / 2, top - 2.02], 0.32, "center", INK),
        word("line0", says, [x + TILE.w / 2, top - 2.42], SMALL, "center", INK),
      ]);
    }),
  ),
  ...scene("onOneScale", step, 1, 1, () => {
    const y = SCALE.y;
    const marks = [
      ["1,000", 3],
      ["a million", 6],
      ["a billion", 9],
      ["100 billion", 11],
    ] as const;
    const at = (
      key: string,
      joules: number,
      up: 1 | -1,
      name: string,
      says: string,
      art: (x: number, y: number) => readonly Element[],
    ): Element => {
      const x = alongScale(joules);
      return group({ key }, [
        lines(
          [
            [
              [x, y + up * 0.08],
              [x, y + up * 0.62],
            ],
          ],
          0.03,
          { key: "stem" },
        ),
        dots([[x, y, 0.09]], STUFF.effort, { key: "spot" }),
        ...art(x, y + up * 1.22),
        word(
          `${key}Name`,
          name,
          [x, y + up * 2.02 + (up > 0 ? 0.3 : -0.1)],
          SAID,
        ),
        word(
          `${key}Says`,
          says,
          [x, y + up * 2.02 + (up > 0 ? -0.06 : -0.45)],
          SMALL,
        ),
      ]);
    };
    return [
      lines(
        [
          [
            [SCALE.x0, y],
            [SCALE.x1, y],
          ],
          ...Array.from(
            { length: SCALE.to - SCALE.from + 1 },
            (_, i): Vec[] => {
              const x = lerp(SCALE.x0, SCALE.x1, i / (SCALE.to - SCALE.from));
              return [
                [x, y - 0.1],
                [x, y + 0.1],
              ];
            },
          ),
        ],
        0.03,
        { key: "tenfold" },
      ),
      strokes(
        [
          [
            [alongScale(M.STRIKE[0]), y],
            [alongScale(M.STRIKE[1]), y],
          ],
        ],
        "#dd9f2c",
        0.16,
        { key: "strikeRange" },
      ),
      ...marks.map(([s, n]) =>
        word(
          `mark${n}`,
          s,
          [
            lerp(
              SCALE.x0,
              SCALE.x1,
              (n - SCALE.from) / (SCALE.to - SCALE.from),
            ),
            y - 0.42,
          ],
          SMALL,
        ),
      ),
      at(
        "stairsHas",
        M.CLIMB,
        1,
        "a floor of stairs",
        `${about(M.CLIMB)} J`,
        (x, v) => [
          stairs("flightOf", [x - 0.45, v - 0.42], 4, 0.22, 0.2, 0.05),
        ],
      ),
      at(
        "batteryHas",
        M.AA,
        -1,
        "an AA battery",
        `about ${about(M.AA)} J`,
        (x, v) => battery("smallCell", [x, v], 1.0, 0.34),
      ),
      at(
        "candyHas",
        M.BAR,
        1,
        "a chocolate bar",
        `210 Calories: ${about(M.BAR)} J`,
        (x, v) => [candy("barOf", [x, v], 0.62)],
      ),
      at(
        "tankHas",
        M.TANK,
        1,
        "a car's tank",
        "15 gallons: 1.8 billion J",
        (x, v) => [fuel("canOf", [x, v], 0.85)],
      ),
      at(
        "strikeHas",
        Math.sqrt(M.STRIKE[0] * M.STRIKE[1]),
        -1,
        "a bolt of lightning",
        "1 to 10 billion J",
        (x, v) => [strike("boltOf", [x, v], 0.95)],
      ),
    ];
  }),
  ...notes("forms", step, [
    "Other words for the same things: what is high, pressed or stretched has potential energy, stored up.",
    "In joules. A food Calorie is 4,184 of them. The battery is worked out from its maker's chart, for a slow drain.",
  ]),
];

// ----- "power" --------------------------------------------------------------------------------------------

/** The stairs on the page, and how far up each climber is at a time. */
export const FLIGHT = {
  x: -6.9,
  y: -2.6,
  tread: 0.255,
  rise: 0.19,
  landing: 1.55,
} as const;
export const climbed = (time: number, takes: number): number =>
  clamp(((time / 100) * M.STAIRS.walk) / takes);
const power = (step: number, time: number): Element[] => {
  const { x, y, tread, rise, landing } = FLIGHT;
  const n = M.STAIRS.steps;
  const climber = (
    key: string,
    takes: number,
    strides: number,
    off: number,
    build: Record<string, unknown>,
  ): Element => {
    const p = climbed(time, takes);
    // Then a few more steps along the landing.
    const on = clamp((((time / 100) * M.STAIRS.walk - takes) * 0.9) / 1);
    const at: Vec = [x - 0.2 + p * n * tread + on * off, y + p * n * rise];
    return someone(key, at, 1.62, {
      pose: "walk",
      facing: "right",
      stride: p * strides + on,
      // Standing once there.
      amount: 1 - clamp(on * 1.6 - 0.6),
      ...build,
    });
  };
  const [walk, run] = [M.CLIMB / M.STAIRS.walk, M.CLIMB / M.STAIRS.run];
  return [
    stairs("stairs", [x, y], n, tread, rise, landing),
    climber("runner", M.STAIRS.run, n / 2, 1.25, {
      color: "#d9822b",
      joints: { tilt: -7 },
      hair: "bun",
    }),
    climber("walker", M.STAIRS.walk, n, 0.55, { color: "#3f86b5" }),
    spanOf(
      "upBy",
      [x + n * tread + landing + 0.3, y],
      [x + n * tread + landing + 0.3, y + n * rise],
      "#98a2ab",
    ),
    word(
      "upIs",
      "3 m",
      [x + n * tread + landing + 0.5, y + (n * rise) / 2 - 0.1],
      SAID,
      "left",
    ),
    areas(
      "sameWork",
      [1.9, -1.75],
      [0.235, 3.5 / run],
      [
        {
          key: "walking",
          up: walk,
          along: M.STAIRS.walk,
          color: STUFF.load,
          name: "walking",
          upSays: `${about(walk)} W`,
          alongSays: `${M.STAIRS.walk} seconds`,
        },
        {
          key: "running",
          up: run,
          along: M.STAIRS.run,
          color: STUFF.effort,
          name: "running",
          upSays: `${about(run)} W`,
          alongSays: `${M.STAIRS.run} seconds`,
        },
      ],
      1,
      "the same area: the same work",
      1.0,
    ),
    ...notes("power", step, [
      `A horsepower is ${whole(M.HORSE)} watts, so the run is about ${fixed(run / M.HORSE, 1)} of one. Your body uses several times this, and most of it turns to heat.`,
    ]),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface MachineBuild {
  readonly shows: MachineView;
  readonly step: number;
  /** 0 to 100: how far the machine has gone. */
  readonly time: number;
  readonly outline?: string | undefined;
}
const VIEWS: Readonly<
  Record<MachineView, (step: number, time: number) => Element[]>
> = {
  trade,
  lever,
  ramp: rampView,
  wheel: wheelView,
  pulley,
  losses,
  energy,
  forms,
  power,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "plank",
  "stone",
  "sameWork",
  "seesaw",
  "crowbar",
  "scissors",
  "forearm",
  "upTheRamp",
  "splitting",
  "winding",
  "bolted",
  "well",
  "lowGear",
  "highGear",
  "oneRope",
  "twoRopes",
  "fourRopes",
  "rubbed",
  "givesBack",
  "noRubbing",
  "rubbing",
  "pendulum",
  "cards",
  "onOneScale",
  "stairs",
];
const INKED = [
  "board",
  "bulk",
  "box",
  "blade",
  "biceps",
  "incline",
  "wedge",
  "bark",
  "stick",
  "paperRamp",
  "nut",
  "boltHead",
  "drum",
  "bucket",
  "wellWall",
  "teeth",
  "saddle",
  "disk",
  "putIn",
  "gotOut",
  "lost",
  "body",
  "bob",
  "paper",
  "flight",
  "canBody",
  "wrapper",
];
export const drawMachines = (b: MachineBuild): Element[] => [
  group(
    { key: "machines", trueColor: true, scaleWidth: true },
    lined(
      [...VIEWS[b.shows](b.step, b.time), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const MACHINE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.5, 7.6, 4.25,
];

const VIEW = (v: MachineView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  plank: VIEW("trade", ", the default") + ', or "lever" at step 0',
  stone: VIEW("trade", ", the default"),
  pivot: VIEW("trade", ", the default") + ', or "lever" to step 2',
  sameWork: VIEW("trade", ", the default") + ', "wheel", "pulley" or "power"',
  seesaw: VIEW("lever", " at step 0"),
  crowbar: VIEW("lever", " at step 1"),
  scissors: VIEW("lever", " at step 2"),
  forearm: VIEW("lever", " at step 3"),
  biceps: VIEW("lever", " at step 3"),
  incline: VIEW("ramp", " at step 0"),
  wheelchair: VIEW("ramp", " at step 0"),
  wedge: VIEW("ramp", " at step 1"),
  paperRamp: VIEW("ramp", ' at step 2, before "time" is 100'),
  thread: VIEW("ramp", ' at step 2, once "time" is past 0'),
  bolted: VIEW("ramp", " at step 3"),
  wrench: VIEW("ramp", " at step 3"),
  well: VIEW("wheel", " at step 0"),
  crank: VIEW("wheel", " at step 0"),
  lowGear: VIEW("wheel", " at step 1"),
  highGear: VIEW("wheel", " at step 2"),
  frontRing: VIEW("wheel", " at steps 1 and 2"),
  backCog: VIEW("wheel", " at steps 1 and 2"),
  chain: VIEW("wheel", " at steps 1 and 2"),
  oneRope: VIEW("pulley", " at step 0"),
  twoRopes: VIEW("pulley", " at step 1"),
  fourRopes: VIEW("pulley", " at step 2"),
  rope: VIEW("pulley") + ', or "losses" at step 0',
  toHeat: VIEW("losses", " at step 0"),
  givesBack: VIEW("losses", " at step 1"),
  rail: VIEW("energy", " at steps 0 and 1"),
  car: VIEW("energy", " at steps 0 and 1"),
  adding: VIEW("energy"),
  pendulum: VIEW("energy", " at step 2"),
  cards: VIEW("forms", " at step 0"),
  onOneScale: VIEW("forms", " at step 1"),
  stairs: VIEW("power"),
  runner: VIEW("power"),
  walker: VIEW("power"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "trade" force for distance, with a plank and a stone; "lever" a seesaw, a crowbar, scissors, a forearm; "ramp" a ramp, a wedge and a screw; "wheel" a crank, and a bicycle's gears; "pulley" one, two and four ropes; "losses" what friction takes; "energy" a roller coaster and a pendulum; "forms" kinds of energy, and how much is in things; "power" stairs walked and run. */
  shows: z.enum(MACHINE_VIEWS).default("trade"),
  /** "trade": the pivot in the middle, 1 closer, 2 closer still. "lever": 0 seesaw, 1 crowbar, 2 scissors, 3 forearm. "ramp": 0 ramp, 1 wedge, 2 a ramp wound up, 3 a bolt. "wheel": 0 a crank, 1 low gear, 2 high gear. "pulley": 0 one rope, 1 two, 2 four. "losses": 0 a real pulley, 1 real machines. "energy": 0 no rubbing, 1 rubbing, 2 a pendulum. "forms": 0 kinds, 1 how much. "power": 0. The first unless given. */
  step: z.number().default(0),
  /** 0 to 100: works the machine, moves the car or swings the pendulum once, by the law it goes by. 60 unless given. Nothing moves in "forms" or "losses" at step 1. */
  time: z.number().min(0).max(100).default(60),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MachineBuild {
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
export const Machines = component({
  describe: "Simple machines, work, energy and power, worked out.",
  props,
  presets: "asset",
  render: (p: Props) => drawMachines(buildOf(p)),
  bounds: () => MACHINE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawMachines(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
