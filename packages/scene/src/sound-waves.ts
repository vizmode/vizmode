/**
 * Sound and waves (notebooks/assets.md, "Sound and waves"): what sound is,
 * high and low, how loud, how fast, why two instruments differ, an echo, a
 * siren that passes, and what moves in a wave and what stays.
 *
 * What a sound does is worked out in sound-physics.ts, and the things it is
 * drawn with are in sound-art.ts. Air is dots, and is the darker the more
 * it is squeezed. Every wave goes on as `step` does, a few swings to a
 * step, so that nothing pulses fast.
 */

import { lined, part } from "./cell-draw.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  type Said,
  along,
  arc,
  comesIn,
  during,
  here,
  moving,
  row,
  toward,
} from "./light.ts";
import * as S from "./light-scene.ts";
import * as P from "./path.ts";
import { arrow, comes, into, saidAt, titles } from "./plates.ts";
import * as A from "./sound-art.ts";
import * as W from "./sound-physics.ts";
import { drawnKeys } from "./unseen.ts";

export const SOUND_VIEWS = [
  "air",
  "pitch",
  "loud",
  "speed",
  "notes",
  "echo",
  "doppler",
  "waves",
] as const;
export type SoundView = (typeof SOUND_VIEWS)[number];
export const LAST: Readonly<Record<SoundView, number>> = {
  air: 4,
  pitch: 2,
  loud: 2,
  speed: 3,
  notes: 3,
  echo: 2,
  doppler: 2,
  waves: 2,
};
export interface SoundBuild {
  readonly shows: SoundView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors, words and the panel --------------------------------------------------------------------------------

export const HUE = {
  plain: "#7b8490",
  air: "#4f86b5",
  one: "#c9562a",
  warn: "#c22f45",
  low: "#3f8a7a",
  high: "#8a5fb0",
  violin: "#b0652f",
  flute: "#64748a",
} as const;
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const ROOM: Box = [-7.45, -1.35, 7.45, 2.9];
/** The pale panel every picture is on, the same at every step. */
const panel = (): Element[] =>
  part("soundPanel", [
    A.patch(
      "base",
      [A.boxed(ROOM)],
      linear([0, ROOM[3]], [0, ROOM[1]], ["#d3e1ec", "#bfd3e2"]),
    ),
  ]);
/** A picture inside the panel, with a rim of it around. */
const INSET: Box = [-7.37, -1.27, 7.37, 2.82];
const say = (
  key: string,
  text: string,
  at: Vec,
  side: "left" | "center" | "right" = "left",
  hue: string = A.TINT.ink,
): Element => word(key, text, at, 0.25, side, hue);
/** A value that goes from one step's to the next's. */
const between = (values: readonly number[], t: number): number => {
  const i = Math.min(Math.floor(t), values.length - 2);
  return values.length === 1
    ? values[0]!
    : lerp(values[i]!, values[i + 1]!, t - i);
};
/** The blocks of words under a view's picture, a row to a step. */
const told = (t: number, rows: readonly (readonly Said[])[]): Element[] =>
  rows.flatMap((all, n) => {
    const words = during(t, n, n).words;
    return words < 0.004 ? [] : row(-1.95, all, words);
  });
/** Said with a thousands comma. */
const commas = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ",");

// ----- What sound is ----------------------------------------------------------------------------------------------

/** The wave in "air": where it starts, how long it is, and how far it moves each bit. */
export const TALK: W.Wave = { from: -5.72, long: 3.6, swing: 0.4 };
/** How many times the speaker has gone back and forth, by step. */
export const TURNS = [0, 0.8, 3.3, 4.3] as const;
/** The bit of air that is followed, by its place at rest. */
export const ONE = 1.35;
export const AIR_SAID = [
  "A bell is struck, and trembles. The air around it trembles too, and that is sound.",
  "Air is full of molecules. When it is quiet, they are spread evenly.",
  "A speaker moves out, and squeezes the air before it. The squeeze goes on, and the air doesn't.",
  "Out and back: squeezed, stretched, squeezed. Each bit of air goes back and forth about its place.",
  "Draw how squeezed the air is, and you get a line. Sound itself isn't shaped like that.",
] as const;
/** The bell, and the air's wave around it, in units: how long, and how far each bit moves. */
export const BELL = { at: [-3.5, 0.9], long: 1.75, swing: 0.17 } as const;
const LAND = -0.72;
function air({ step: t }: SoundBuild): Element[] {
  // The steps of the speaker come after the bell.
  const turns = between(TURNS, Math.max(0, t - 1));
  const box: Box = [-5.72, 0.38, 7.37, 2.55];
  const moved = (x: number): number => W.movedAt(TALK, x, turns);
  const squeezed = (x: number): number => W.squeezedAt(TALK, x, turns);
  // The crests and the gaps between them, at the last two steps.
  const crest = (n: number): number => TALK.from + TALK.long * (TURNS[2] - n);
  const one = ONE + moved(ONE);
  const y = 1.46;
  const graph = { y: -0.5, tall: 0.5 } as const;
  return [
    ...panel(),
    ...moving(
      "theBell",
      [
        S.clearSky(
          "bellSky",
          [ROOM[0], LAND, ROOM[2], ROOM[3]],
          S.duskShades(),
        ),
        ...S.sunIn(
          "bellSun",
          [ROOM[0], LAND, ROOM[2], ROOM[3]],
          [5.9, LAND + 0.3],
          0.24,
          "#ff9a3c",
          "#ffc47a",
          2.6,
        ),
        ...A.airAround(
          "bellAir",
          [ROOM[0], LAND + 0.05, ROOM[2], ROOM[3]],
          BELL.at,
          BELL.long,
          BELL.swing,
          0.25 + 1.6 * Math.min(t, 1),
        ),
        ...S.eveningLand(ROOM, LAND),
        ...A.house("village", [-5.95, LAND - 0.1], 0.72),
        ...A.tower("towerAll", BELL.at, LAND - 0.1, 1.05),
        ...A.person("hearer", [2.55, LAND - 0.12], 0.8, "#b8483a"),
        ...A.person("hearerToo", [2.95, LAND - 0.1], 0.58, "#3f8a7a"),
      ],
      during(t, 0),
    ),
    ...moving(
      "theAir",
      A.air("airAll", box, moved, squeezed, 3),
      during(t, 1, 4),
    ),
    ...moving(
      "theSpeaker",
      A.speaker("speakerAll", [-5.72, y], 0.98, 0.5 * moved(TALK.from + 0.02)),
      during(t, 1, 4),
    ),
    ...moving(
      "atRest",
      [say("restSays", "quiet air", [0.8, -0.2], "center")],
      during(t, 1),
    ),
    ...moving(
      "firstSqueeze",
      [
        say("goesSays", "the squeeze goes this way", [-2.9, -0.2], "center"),
        ...arrow("goesOn", [-4.6, -0.62], [-1.2, -0.62], HUE.air, 0.07),
      ],
      during(t, 2),
    ),
    ...moving(
      "oneBit",
      [
        A.pens(
          "itsWay",
          [
            [
              [ONE - TALK.swing, y - 0.24],
              [ONE - TALK.swing, y - 0.36],
              [ONE + TALK.swing, y - 0.36],
              [ONE + TALK.swing, y - 0.24],
            ],
          ],
          HUE.one,
          0.045,
        ),
        path(P.circle(one, y, 0.11), {
          fill: A.TINT.one,
          stroke: null,
          container: false,
          key: "itself",
        }),
      ],
      { pic: comesIn(comes(t, 3)), words: 1 },
    ),
    ...moving(
      "squeezeNames",
      [
        say("squeezedSays", "squeezed", [crest(1), 0.12], "center"),
        say("stretchedSays", "stretched", [crest(0.5), 0.12], "center"),
        say("alsoSays", "squeezed", [crest(2), 0.12], "center"),
        say("lastSays", "stretched", [crest(1.5), 0.12], "center"),
      ],
      { pic: 1, words: here(comes(t, 3)) },
    ),
    ...moving(
      "itsWords",
      [
        say(
          "oneSays",
          "this bit only goes back and forth",
          [ONE, -0.62],
          "center",
          "#9c3d17",
        ),
      ],
      during(t, 3),
    ),
    ...moving(
      "pressureLine",
      [
        A.pens(
          "usual",
          [
            [
              [TALK.from, graph.y],
              [7.37, graph.y],
            ],
          ],
          "#7f99ac",
          0.02,
        ),
        A.pens(
          "line",
          [
            Array.from({ length: 180 }, (_, i): Vec => {
              const x = lerp(TALK.from, 7.3, i / 179);
              return [x, graph.y + graph.tall * 0.85 * squeezed(x)];
            }),
          ],
          "#1f4f7a",
          0.055,
        ),
        say("lineSays", "squeezed", [-7.3, graph.y + 0.4]),
        say("lineToo", "stretched", [-7.3, graph.y - 0.4]),
      ],
      during(t, 4),
    ),
    ...told(t, [
      [
        [
          "somethingShakes",
          "Something trembles",
          [
            "A bell, a string, a drum, or the folds",
            "in your throat. It moves too fast to",
            "see, but you can often feel it.",
          ],
          HUE.plain,
        ],
        [
          "airShakes",
          "The air hands it on",
          [
            "Each dot stands for some air. Where they",
            "crowd it is squeezed, and is drawn",
            "darker. The rings spread every way.",
          ],
          HUE.air,
        ],
        [
          "earShakes",
          "And an ear trembles",
          [
            "When it gets to someone, their eardrums",
            "move with it. Real air is clear, and the",
            "rings are far longer than these.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "manyThere",
          "Air isn't nothing",
          [
            "One milliliter of it holds about 25",
            "billion billion molecules. Each dot here",
            "stands for very many.",
          ],
          HUE.plain,
        ],
        [
          "airPressure",
          "They push on everything",
          [
            "They fly about and hit whatever they",
            "meet. That is air pressure, and at rest",
            "it is the same all over.",
          ],
          HUE.plain,
        ],
        [
          "leftOut",
          "Drawn simply",
          [
            "Their own flying about is left out here.",
            "It goes every way at once, and sound is",
            "a small change on top of it.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "aPush",
          "A push",
          [
            "The speaker moves out, and the air just",
            "before it is squeezed. That air pushes",
            "on the air beyond it, and so on.",
          ],
          HUE.air,
        ],
        [
          "aPull",
          "And a pull",
          [
            "Then it moves back and leaves room. The",
            "air behind the squeeze is stretched, and",
            "that goes on as well.",
          ],
          HUE.air,
        ],
        [
          "needsAir",
          "Something has to be there",
          [
            "Air, water or steel will do. Where there",
            "is nothing to squeeze, there is no",
            "sound.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "itStays",
          "The air stays",
          [
            "No bit of air goes from the speaker to",
            "you. What gets to you is the squeeze,",
            "handed on from bit to bit.",
          ],
          HUE.one,
        ],
        [
          "alongIt",
          "Back and forth, not up and down",
          [
            "The air moves the same way as the sound",
            "goes. A rope's wave is another kind:",
            "there each bit moves across.",
          ],
          HUE.one,
        ],
        [
          "reallySmall",
          "Really, far less",
          [
            "Talk moves each bit of air about",
            "0.000025 mm to each side. Here it is",
            "drawn very much too large.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "highLine",
          "High is squeezed",
          [
            "The line is high where the air is",
            "squeezed, and low where it is stretched.",
            "In the middle it is as in quiet air.",
          ],
          HUE.air,
        ],
        [
          "notSnake",
          "It is a graph",
          [
            "Sound is often drawn as this wavy line.",
            "But nothing wiggles up and down in the",
            "air. It is squeezed and stretched.",
          ],
          HUE.plain,
        ],
        [
          "atEar",
          "Then it meets an ear",
          [
            "Each squeeze pushes the eardrum in, and",
            "each stretch lets it out. What is heard",
            "begins there.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("What sound is", AIR_SAID[saidAt(t)]!),
  ];
}

// ----- High and low -----------------------------------------------------------------------------------------------

/** How many meters a unit of "pitch" stands for. */
export const METERS = 0.45;
/** How long a wave of a pitch is, in units of the drawing. */
export const longOf = (hertz: number): number => W.SPEEDS.air / hertz / METERS;
/** The notes of the two stretches of air, and how hard each is squeezed, at steps 0 and 1. */
export const LANES = [
  { hertz: [220, 440], hard: [0.62, 0.16] },
  { hertz: [440, 440], hard: [0.62, 0.86] },
] as const;
/** Where a pitch is on the strip, 20 hertz at its left end, an octave to a step. */
const OCTAVE = 1.205;
export const pitchAt = (hertz: number): number =>
  -7.2 + OCTAVE * libm.log2(hertz / 20);
export const PITCH_SAID = [
  "Pitch is how often the air is squeezed. Twice as often is one octave higher.",
  "Loudness is how hard it is squeezed. The pitch stays the same.",
  "We hear from about 20 to 20,000 squeezes a second. A piano covers the middle of that.",
] as const;
function pitch({ step: t }: SoundBuild): Element[] {
  const g = into(t, 1);
  const turns = 9 + 1.5 * Math.min(t, 2);
  const shown = during(t, 0, 1);
  const lane = (i: 0 | 1): Element[] => {
    const { hertz, hard } = LANES[i];
    const long = lerp(longOf(hertz[0]), longOf(hertz[1]), g);
    const push = lerp(hard[0], hard[1], g);
    const wave: W.Wave = {
      from: -7.37,
      long,
      swing: (push * long) / (2 * Math.PI),
    };
    const top = i === 0 ? 2.4 : 0.36;
    return A.air(
      `lane${i}`,
      [-7.37, top - 1.3, 7.37, top],
      (x) => W.movedAt(wave, x, turns),
      (x) => push * W.squeezedAt(wave, x, turns),
      5 + i,
      0.15,
      0.027,
    );
  };
  // The piano, its keys where their pitches are.
  const C = (n: number): number =>
    pitchAt(27.5 * libm.pow(2, (n * 12 - 9) / 12));
  const white = OCTAVE / 7;
  const keys = Array.from({ length: 52 }, (_, i) => {
    const k = i + 5;
    return C(Math.floor(k / 7)) + (k % 7) * white - white * 0.45;
  });
  const blacks = Array.from({ length: 88 }, (_, i) => i)
    .filter((i) => [1, 4, 6, 9, 11].includes(i % 12))
    .map((i) => pitchAt(27.5 * libm.pow(2, i / 12)));
  const y = 0.35;
  const strip = during(t, 2);
  return [
    ...panel(),
    ...moving("lowerLane", lane(0), shown),
    ...moving("higherLane", lane(1), shown),
    ...moving(
      "pitchNames",
      [
        say(
          "lowSays",
          "220 squeezes a second (220 hertz): the A below middle C",
          [-7.25, 2.62],
        ),
        say(
          "highSays",
          "440 hertz: the next A, one octave higher",
          [-7.25, 0.62],
        ),
      ],
      during(t, 0),
    ),
    ...moving(
      "loudNames",
      [
        say("softSays", "440 hertz, soft", [-7.25, 2.62]),
        say(
          "loudSays",
          "440 hertz, loud: as often, but squeezed harder",
          [-7.25, 0.62],
        ),
      ],
      during(t, 1),
    ),
    ...moving(
      "pianoKeys",
      [
        A.patch(
          "keyBed",
          [
            A.boxed([
              keys[0]! - 0.05,
              y - 0.62,
              keys[51]! + white + 0.05,
              y + 0.72,
            ]),
          ],
          linear([0, y + 0.72], [0, y - 0.62], ["#5a3a28", "#3a251a"]),
        ),
        A.patch(
          "whiteKeys",
          keys.map((x) =>
            A.boxed([x + 0.006, y - 0.56, x + white - 0.006, y + 0.6]),
          ),
          linear(
            [0, y + 0.6],
            [0, y - 0.56],
            ["#e9e4d8", "#fbf9f3", "#d8d2c4"],
          ),
        ),
        A.patch(
          "blackKeys",
          blacks.map((x) => A.boxed([x - 0.035, y - 0.08, x + 0.035, y + 0.6])),
          linear([0, y + 0.6], [0, y - 0.08], ["#23211f", "#4a4642"]),
        ),
        A.patch(
          "thisKey",
          [
            A.boxed([
              keys[28]! + 0.006,
              y - 0.56,
              keys[28]! + white - 0.006,
              y - 0.12,
            ]),
          ],
          A.TINT.one,
        ),
      ],
      strip,
    ),
    ...moving(
      "weHear",
      [
        A.patch(
          "hearBar",
          [A.boxed([pitchAt(20), 1.5, pitchAt(20000), 1.78])],
          linear(
            [pitchAt(20), 0],
            [pitchAt(20000), 0],
            [HUE.low, "#4f86b5", HUE.high],
          ),
        ),
        A.patch(
          "aboveBar",
          [A.boxed([pitchAt(20000) + 0.06, 1.5, 7.3, 1.78])],
          "#8d9aa8",
        ),
        say("hearSays", "what people hear", [-0.6, 2.06], "center"),
        say("aboveSays", "too high for us", [7.25, 2.06], "right"),
        ...[20, 200, 2000, 20000].map((hz) =>
          say(
            `at${hz}`,
            hz === 20 ? "20 hertz" : commas(hz),
            [pitchAt(hz), 1.2],
            hz === 20 ? "left" : "center",
          ),
        ),
        say("lowestSays", "27.5: the lowest key", [pitchAt(27.5) - 0.1, -0.6]),
        say(
          "thisSays",
          "440: this A",
          [pitchAt(440), -0.6],
          "center",
          "#9c3d17",
        ),
        say(
          "highestSays",
          "4,186: the highest",
          [pitchAt(4186) + 0.2, -0.6],
          "right",
        ),
      ],
      strip,
    ),
    ...told(t, [
      [
        [
          "calledHertz",
          "Counted in hertz",
          [
            "One hertz is once a second. The low note",
            "squeezes your eardrum 220 times in a",
            "second, and the high one 440.",
          ],
          HUE.plain,
        ],
        [
          "shorterHigh",
          "Higher is shorter",
          [
            "All sounds go as fast. So the more often",
            "it is squeezed, the closer the squeezes:",
            "1.6 meters apart here, and 0.8.",
          ],
          HUE.air,
        ],
        [
          "anOctave",
          "An octave doubles it",
          [
            "220, 440 and 880 are all called A, as",
            "they sound alike. Other notes that go",
            "well together are 3 to 2, or 5 to 4.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "harderSqueeze",
          "Harder, not faster",
          [
            "A loud sound squeezes the air more, and",
            "moves each bit farther. It goes no",
            "faster, and its squeezes are as far apart.",
          ],
          HUE.air,
        ],
        [
          "twoThings",
          "Two separate things",
          [
            "How often and how hard have nothing to",
            "do with each other. A piano can play any",
            "key softly or loudly.",
          ],
          HUE.plain,
        ],
        [
          "earsDiffer",
          "But ears mix them a little",
          [
            "We hear best from about 2,000 to 5,000",
            "hertz. A very low note must be much",
            "stronger to seem as loud.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "sameStep",
          "Each octave is as wide",
          [
            "On this strip every doubling takes up",
            "the same room. That is how we hear it,",
            "and how a piano is laid out.",
          ],
          HUE.plain,
        ],
        [
          "withAge",
          "The top goes first",
          [
            "With age most people stop hearing the",
            "highest sounds. Children may hear a",
            "whine that their parents don't.",
          ],
          HUE.high,
        ],
        [
          "othersHear",
          "Others hear higher",
          [
            "Many bats and dolphins call far above",
            "20,000 hertz, and find their way by the",
            "echoes. It is called ultrasound.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("High and low, loud and soft", PITCH_SAID[saidAt(t)]!),
  ];
}

// ----- How loud ---------------------------------------------------------------------------------------------------

/** Sounds by their loudness in decibels, from the World Health Organization's list. */
export const SOUNDS = [
  [10, "breathing"],
  [30, "a whisper"],
  [60, "talking"],
  [80, "a doorbell"],
  [90, "shouting"],
  [105, "a car horn"],
  [120, "a siren, close"],
] as const;
/** How long a week is safe at a loudness, in seconds, from the same list, and how it is said. */
export const SAFE = [
  [80, 144000, "40 hours"],
  [85, 45000, "12 hours 30 minutes"],
  [90, 14400, "4 hours"],
  [95, 4500, "1 hour 15 minutes"],
  [100, 1200, "20 minutes"],
  [110, 150, "2½ minutes"],
  [120, 12, "12 seconds"],
] as const;
const DB = { x: -7.0, each: 0.1085, y: -0.55, tall: 0.0165 } as const;
const loudHue = (db: number): string =>
  db < 70 ? "#4b9a83" : db < 85 ? "#d0a53a" : db < 105 ? "#d9772f" : "#c23a3f";
export const LOUD_SAID = [
  "Loudness is measured in decibels. Zero is about the faintest sound that people hear.",
  "Every 10 decibels more is 10 times the energy. So 80 carries 100 times as much as 60.",
  "Loud sound can harm hearing for good, and it is a matter of how loud for how long.",
] as const;
function loud({ step: t }: SoundBuild): Element[] {
  const at = (db: number): number => DB.x + db * DB.each;
  const side = 0.37;
  const squares = [
    [60, -5.9],
    [70, -3.5],
    [80, 0.4],
  ] as const;
  const wideOf = (seconds: number): number =>
    0.35 + 1.62 * libm.log10(seconds / 6);
  return [
    ...panel(),
    ...moving(
      "loudScale",
      [
        ...Array.from({ length: 64 }, (_, i): Element => {
          const db = i * 2;
          return A.patch(
            `bar${i}`,
            [
              A.boxed([
                at(db) - 0.085,
                DB.y,
                at(db) + 0.085,
                DB.y + 0.06 + db * DB.tall,
              ]),
            ],
            loudHue(db),
            { opacity: 0.9 },
          );
        }),
        ...[0, 20, 40, 60, 80, 100, 120].map((db) =>
          say(
            `at${db}`,
            db === 120 ? "120 decibels" : String(db),
            [at(db), -0.85],
            "center",
          ),
        ),
        ...SOUNDS.flatMap(([db, what]) => {
          const foot = DB.y + 0.12 + db * DB.tall;
          const y = foot + (db === 90 ? 0.62 : 0.34);
          return [
            A.pens(
              `stem${db}`,
              [
                [
                  [at(db), foot],
                  [at(db), y - 0.2],
                ],
              ],
              "#55697a",
              0.025,
            ),
            say(`is${db}`, what, [at(db), y], "center"),
          ];
        }),
      ],
      during(t, 0),
    ),
    ...moving(
      "tenTimes",
      [
        ...squares.map(([db, x]): Element => {
          const s = side * libm.pow(10, (db - 60) / 20);
          return A.patch(
            `square${db}`,
            [A.boxed([x - s / 2, -0.95, x + s / 2, -0.95 + s])],
            linear(
              [0, -0.95 + s],
              [0, -0.95],
              ["#e0a04a", db === 80 ? "#c98a2f" : "#cf9338"],
            ),
          );
        }),
        say("is60", "60: talking", [-5.9, -0.3], "center"),
        say("is70", "70: 10 times", [-3.5, 0.5], "center"),
        say("is80", "80: 100 times", [0.4, 0.9], "center"),
        say("areaSays", "Each square's size is", [3.2, 1.9]),
        say("areaToo", "the energy a sound brings,", [3.2, 1.56]),
        say("areaLast", "against talking.", [3.2, 1.22]),
      ],
      during(t, 1),
    ),
    ...moving(
      "howLong",
      SAFE.flatMap(([db, seconds, says], i) => {
        const y = 2.3 - i * 0.52;
        return [
          say(`db${db}`, `${db} decibels`, [-5.6, y], "right"),
          A.patch(
            `time${db}`,
            [A.boxed([-5.4, y - 0.17, -5.4 + wideOf(seconds), y + 0.17])],
            loudHue(db),
          ),
          say(`for${db}`, says, [-5.2 + wideOf(seconds), y]),
        ];
      }),
      during(t, 2),
    ),
    ...moving(
      "aWeek",
      [
        say("weekSays", "Safe time in a week.", [7.25, 0.4], "right"),
        say("scaleSays", "The bars are on a scale that", [7.25, 0.06], "right"),
        say(
          "scaleToo",
          "counts in tens, as decibels do.",
          [7.25, -0.28],
          "right",
        ),
      ],
      during(t, 2),
    ),
    ...told(t, [
      [
        [
          "zeroNot",
          "Zero isn't silence",
          [
            "It is where most young ears begin to",
            "hear. There the air's pressure changes",
            "by 2 parts in 10 billion.",
          ],
          HUE.plain,
        ],
        [
          "fartherOff",
          "It depends how near",
          [
            "These are for someone close by. At twice",
            "the distance, in the open, a sound is",
            "about 6 decibels less.",
          ],
          HUE.plain,
        ],
        [
          "byHealth",
          "Where these are from",
          [
            "The World Health Organization's list. It",
            "gives a car horn at 5 meters, and a",
            "siren that you stand near.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "notAdd",
          "It counts in times",
          [
            "Decibels don't add up as meters do. Each",
            "10 more means 10 times the energy, each",
            "3 more about twice.",
          ],
          HUE.plain,
        ],
        [
          "earCopes",
          "Why count so?",
          [
            "From the faintest sound to one that",
            "hurts is about a million million times.",
            "Decibels make that 0 to 120.",
          ],
          HUE.plain,
        ],
        [
          "seemsTwice",
          "It doesn't seem 10 times",
          [
            "To most people 10 decibels more sounds",
            "about twice as loud. So it is easy to",
            "miss how much more it is.",
          ],
          HUE.warn,
        ],
      ],
      [
        [
          "halfEach",
          "3 more, half as long",
          [
            "These are the World Health",
            "Organization's times for a week. At 80",
            "it is 40 hours. Each 3 more halves it.",
          ],
          HUE.warn,
        ],
        [
          "whatToDo",
          "What helps",
          [
            "Turn it down, move away, take breaks, or",
            "wear earplugs or earmuffs. Keep phones",
            "at 60% of full volume or less.",
          ],
          HUE.low,
        ],
        [
          "howToTell",
          "How to tell",
          [
            "If you must raise your voice to someone",
            "at arm's length, it is too loud. Have",
            "ears that ring afterward checked.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("How loud is loud?", LOUD_SAID[saidAt(t)]!),
  ];
}

// ----- How fast ---------------------------------------------------------------------------------------------------

/** How many meters a unit of "speed", step 0, stands for. */
export const LANE = 430;
/** A kilometer in the storm, in units. */
export const STORM_KM = 3.1;
/** Where the lightning is, and the house. */
const BOLT: Vec = [-5.2, -0.72];
const HOME: Vec = [BOLT[0] + 3 * STORM_KM + 0.5, -0.72];
export const SPEED_SAID = [
  "In one second sound goes 343 meters in air, over 4 times as far in water, and 17 in steel.",
  "It is faster where things are harder to squeeze, and slower where they are heavier.",
  "Lightning and its thunder start together. Light gets here at once, and sound takes its time.",
  "In space there is next to nothing to squeeze. An engine burns there, and no one hears it.",
] as const;
function speed({ step: t }: SoundBuild): Element[] {
  const far = (what: keyof typeof W.SPEEDS): number =>
    -6.35 + W.SPEEDS[what] / LANE;
  const lanes = [
    ["air", 1.72, "air"],
    ["water", 0.55, "water"],
    ["steel", -0.62, "steel"],
  ] as const;
  const balls = (
    key: string,
    y: number,
    swift: number,
    r: number,
    ball: string,
    stiff: number,
  ): Element[] => {
    const n = 17;
    // A push that has gone on for a while, the same while in both.
    const front = swift * (0.4 + 1.1 * clamp(t));
    const off = (i: number): number => {
      const d = (i * 0.78 - front) / 0.95;
      return 0.3 * libm.exp(-d * d);
    };
    const at = Array.from({ length: n }, (_, i) => -6.1 + i * 0.78 + off(i));
    return [
      A.pens(
        `${key}Springs`,
        at.slice(1).map((x, i): Vec[] => {
          const a = at[i]! + r;
          const b = x - r;
          const turns = 5;
          return Array.from({ length: 4 * turns + 1 }, (_, j): Vec => [
            lerp(a, b, j / (4 * turns)),
            y + 0.13 * libm.sin((j * Math.PI) / 2),
          ]);
        }),
        stiff > 1 ? "#46525f" : "#7f93a5",
        0.02 + 0.022 * stiff,
      ),
      path(
        at.flatMap((x) => P.circle(x, y, r)),
        { fill: ball, stroke: null, container: false, key: `${key}Balls` },
      ),
      path(
        at.flatMap((x) => P.circle(x - 0.3 * r, y + 0.35 * r, 0.3 * r)),
        {
          fill: "#ffffff",
          opacity: 0.55,
          stroke: null,
          container: false,
          key: `${key}Shine`,
        },
      ),
    ];
  };
  const rings = [1, 2, 3].map((n) => n * 3);
  return [
    ...panel(),
    ...moving(
      "oneSecond",
      [
        A.patch(
          "lanesAhead",
          lanes.map(([, y]) => A.boxed([-6.35, y - 0.42, 7.37, y + 0.42])),
          "#dfe9f1",
        ),
        ...lanes.map(([what, y]): Element =>
          A.patch(
            `${what}Lane`,
            [A.boxed([-6.35, y - 0.42, far(what), y + 0.42])],
            linear(
              [0, y + 0.42],
              [0, y - 0.42],
              {
                air: ["#a9cbe3", "#86b2d2"],
                water: ["#6fb0d6", "#2f78a8"],
                steel: ["#aab3bd", "#e3e8ec", "#a5afb9", "#7f8a95"],
              }[what],
            ),
          ),
        ),
        ...lanes.flatMap(([what, y]): Element[] => [
          A.pens(
            `${what}Front`,
            [
              [
                [far(what), y - 0.46],
                [far(what), y + 0.46],
              ],
            ],
            A.TINT.one,
            0.07,
          ),
        ]),
        ...lanes.map(([what, y, says]) =>
          say(`${what}Says`, says, [-6.5, y], "right"),
        ),
        say("airFar", "343 meters in a second", [far("air") + 0.2, 1.72]),
        say("waterFar", "1,482 meters", [far("water") + 0.2, 0.55]),
        say("steelFar", "5,890 meters", [far("steel") - 0.2, -0.62], "right"),
        ...[0, 1, 2, 3, 4, 5].map((km) =>
          say(
            `km${km}`,
            km === 0 ? "0" : km === 1 ? "1 km" : String(km),
            [-6.35 + (km * 1000) / LANE, 2.45],
            "center",
            "#4a5a68",
          ),
        ),
      ],
      during(t, 0),
    ),
    ...moving(
      "looseAndStiff",
      [
        ...balls("loose", 1.75, 2.9, 0.16, "#4f86b5", 1),
        ...balls("stiff", 0.1, 7.2, 0.16, "#4f86b5", 2.2),
        say(
          "looseSays",
          "soft springs: the push has come this far",
          [-7.1, 2.45],
        ),
        say(
          "stiffSays",
          "stiff springs: much farther, in the same time",
          [-7.1, 0.8],
        ),
      ],
      during(t, 1),
    ),
    ...moving(
      "theStorm",
      [
        ...A.storm("stormAll", ROOM, BOLT),
        ...S.stormLand(ROOM, -0.72),
        ...A.house("home", HOME, 0.85),
        A.pens(
          "soundRings",
          A.within(
            rings.map((s) =>
              arc(
                [BOLT[0], BOLT[1]],
                ((s * W.SPEEDS.air) / 1000) * STORM_KM,
                0,
                180,
                160,
              ),
            ),
            [ROOM[0], -0.72, ROOM[2], 2.2],
          ),
          "#f3ead2",
          0.05,
        ),
        ...rings.map((s) =>
          say(
            `after${s}`,
            `${s} seconds`,
            [BOLT[0] + ((s * W.SPEEDS.air) / 1000) * STORM_KM - 0.14, 0.02],
            "right",
            "#f6f1e4",
          ),
        ),
        ...[1, 2, 3].map((km) =>
          say(
            `away${km}`,
            km === 1 ? "1 km" : `${km} km`,
            [BOLT[0] + km * STORM_KM, -1.1],
            "center",
            "#f6f1e4",
          ),
        ),
      ],
      during(t, 2),
    ),
    ...moving(
      "noSound",
      [
        ...A.space("spaceAll", INSET),
        say("spaceSays", "no air, no sound", [-6.9, 2.45], "left", "#f1efe8"),
      ],
      during(t, 3),
    ),
    ...told(t, [
      [
        [
          "warmFaster",
          "Warm air is faster",
          [
            "343 meters a second is at 20 °C (68 °F).",
            "At the freezing point it is 331. How high",
            "or loud a sound is makes no difference.",
          ],
          HUE.air,
        ],
        [
          "asPlane",
          "In other words",
          [
            "In air that is 1,235 km/h, or 768 miles",
            "an hour. Light is nearly a million times",
            "as fast.",
          ],
          HUE.plain,
        ],
        [
          "ownMakeup",
          "In a block, and in a rod",
          [
            "Steel differs a little by its kind, and",
            "in a thin rod sound goes about a seventh",
            "slower than in a thick block.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "likeSprings",
          "Like balls on springs",
          [
            "A push goes from one to the next. Stiff",
            "springs hand it on sooner. Heavy balls",
            "take longer to get going.",
          ],
          HUE.air,
        ],
        [
          "whySteel",
          "So why is steel fast?",
          [
            "It is 6,500 times as heavy as air. But",
            "it is about 2 million times as hard to",
            "squeeze, and that wins.",
          ],
          HUE.plain,
        ],
        [
          "notCloser",
          "It isn't being closer",
          [
            '"Its atoms are closer" is often said. But',
            "lead is dense too, and sound is slow in",
            "it, as it is soft.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "countThree",
          "Count the seconds",
          [
            "From flash to thunder, 3 seconds are",
            "about 1 km, and 5 about 1 mile. Here the",
            "house hears it after 9.",
          ],
          HUE.plain,
        ],
        [
          "goIn",
          "If you hear it, go in",
          [
            "Whoever hears thunder is near enough to",
            "be struck. Count from indoors, or from",
            "a car with a roof.",
          ],
          HUE.warn,
        ],
        [
          "longRoll",
          "Why it rolls",
          [
            "A bolt is kilometers long. The sound of",
            "its far parts comes later than that of",
            "its near ones.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "astronautsTalk",
          "How astronauts talk",
          [
            "In a spacecraft there is air, and they",
            "talk as we do. Outside they use radio,",
            "which needs no air.",
          ],
          HUE.plain,
        ],
        [
          "filmsLie",
          "Films add the noise",
          ["A blast that you hear across space would", "really be silent."],
          HUE.plain,
        ],
        [
          "almostNone",
          "Next to nothing",
          [
            "Space isn't quite empty. In some huge",
            "clouds of hot gas there are sound waves,",
            "far too low and faint for an ear.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("How fast sound goes", SPEED_SAID[saidAt(t)]!),
  ];
}

// ----- Why notes differ -------------------------------------------------------------------------------------------

/** The note both play, in hertz. */
export const NOTE = 440;
/** A swing pushed in time with its own swings, and one pushed a little too soon. */
export const PUSHES = {
  inTime: W.swingUp(14, 1),
  tooSoon: W.swingUp(14, 0.8),
} as const;
export const NOTES_SAID = [
  "A string can swing in shapes of its own: as a whole, in halves, in thirds. Each has its pitch.",
  "It swings in many of them at once. Their waves add up to one wave with a shape of its own.",
  "A violin and a flute on the same note have the same pitch, and other amounts of each overtone.",
  "Push a thing in time with its own swing, and it swings ever higher. That is resonance.",
] as const;
function notes({ step: t }: SoundBuild): Element[] {
  const turn = 0.5 * clamp(t) + 0.02;
  const string = (n: number): Element[] => {
    const y = 2.28 - (n - 1) * 1.0;
    const [a, b] = [-4.1, 6.9];
    const tall = 0.33;
    const curve = (k: number): Vec[] =>
      Array.from({ length: 91 }, (_, i): Vec => [
        lerp(a, b, i / 90),
        y + k * tall * libm.sin(n * Math.PI * (i / 90)),
      ]);
    return [
      A.patch(
        `swing${n}`,
        [[...curve(1), ...curve(-1).toReversed()]],
        "#dfe9f1",
      ),
      A.pens(
        `string${n}`,
        [curve(libm.cos(2 * Math.PI * turn))],
        HUE.violin,
        0.055,
      ),
      path(
        [a, b].flatMap((x) => P.circle(x, y, 0.085)),
        { fill: "#4b3a2c", stroke: null, container: false, key: `ends${n}` },
      ),
    ];
  };
  const parts = W.VIOLIN.slice(0, 4);
  const wave = (
    key: string,
    of: readonly (readonly [number, number])[],
    only: number | undefined,
    [x0, y]: Vec,
    wide: number,
    tall: number,
    turns: number,
    hue: string,
    thick = 0.05,
  ): Element =>
    A.pens(
      key,
      [
        Array.from({ length: 241 }, (_, i): Vec => {
          const u = (i / 240) * turns;
          const v =
            only === undefined
              ? W.together(of, u)
              : of[only]![0] *
                libm.sin(2 * Math.PI * (only + 1) * u + of[only]![1]);
          return [x0 + (i / 240) * wide, y + tall * v];
        }),
      ],
      hue,
      thick,
    );
  const bars = (
    key: string,
    of: readonly (readonly [number, number])[],
    x0: number,
    hue: string,
  ): Element[] =>
    of
      .slice(0, 10)
      .map(([much], i) =>
        A.patch(
          `${key}${i + 1}`,
          [
            A.boxed([
              x0 + i * 0.6,
              -0.92,
              x0 + i * 0.6 + 0.42,
              -0.92 + 0.02 + 0.9 * much,
            ]),
          ],
          hue,
        ),
      );
  const swings = (
    key: string,
    heights: readonly number[],
    x0: number,
    hue: string,
  ): Element[] =>
    heights.map((h, i) =>
      A.patch(
        `${key}${i}`,
        [
          A.boxed([
            x0 + i * 0.27,
            -0.92,
            x0 + i * 0.27 + 0.2,
            -0.92 + 0.27 * h,
          ]),
        ],
        hue,
      ),
    );
  const lean = 0.62 * libm.sin(2 * Math.PI * (t - 0.02));
  return [
    ...panel(),
    ...moving(
      "itsShapes",
      [
        ...[1, 2, 3, 4].flatMap(string),
        ...(
          [
            ["as a whole", 1],
            ["in halves", 2],
            ["in thirds", 3],
            ["in quarters", 4],
          ] as const
        ).map(([says, n]) =>
          say(`shape${n}`, `${commas(NOTE * n)} hertz, ${says}`, [
            -7.25,
            2.28 - (n - 1) * 1.0,
          ]),
        ),
      ],
      during(t, 0),
    ),
    ...moving(
      "addedUp",
      [
        ...parts.map((_, i) =>
          wave(
            `part${i + 1}`,
            W.VIOLIN,
            i,
            [-5.9, 2.28 - i * 1.0],
            4.6,
            0.33,
            2,
            "#4f86b5",
          ),
        ),
        ...parts.map((_, i) =>
          say(
            `partSays${i + 1}`,
            commas(NOTE * (i + 1)),
            [-6.1, 2.28 - i * 1.0],
            "right",
          ),
        ),
        ...arrow("makes", [-0.95, 0.78], [0.35, 0.78], HUE.plain, 0.09),
        wave(
          "theSum",
          W.VIOLIN,
          undefined,
          [0.8, 0.85],
          6.3,
          0.48,
          2,
          HUE.violin,
          0.065,
        ),
        say(
          "sumSays",
          "a violin's wave, with 8 more above these",
          [3.95, 2.5],
          "center",
        ),
        say(
          "moreSays",
          "two turns of the lowest: 1/220 of a second",
          [3.95, -0.95],
          "center",
        ),
      ],
      during(t, 1),
    ),
    ...moving(
      "twoPlayers",
      [
        ...A.violin("violinAll", [-6.5, 2.13], 4.1),
        ...A.flute("fluteAll", [0.7, 2.13], 6.2),
        wave(
          "violinWave",
          W.VIOLIN,
          undefined,
          [-7.1, 0.72],
          6.2,
          0.24,
          3,
          HUE.violin,
        ),
        wave(
          "fluteWave",
          W.FLUTE,
          undefined,
          [0.7, 0.72],
          6.2,
          0.24,
          3,
          HUE.flute,
        ),
        ...bars("violinBar", W.VIOLIN, -7.1, HUE.violin),
        ...bars("fluteBar", W.FLUTE, 0.7, HUE.flute),
        ...[-7.1, 0.7].flatMap((x, k) => [
          say(`first${k}`, "440", [x + 0.21, -1.13], "center"),
          say(`third${k}`, "1,320", [x + 1.41, -1.13], "center"),
          say(`sixth${k}`, "2,640", [x + 3.21, -1.13], "center"),
          say(`ninth${k}`, "3,960 hertz", [x + 5.2, -1.13], "center"),
        ]),
      ],
      during(t, 2),
    ),
    ...moving(
      "pushedSwing",
      [
        ...A.swing("swingAll", [-5.2, -1.1], 3.5, lean),
        ...swings("inTime", PUSHES.inTime, -2.5, "#4b9a83"),
        ...swings("tooSoon", PUSHES.tooSoon, 2.85, "#8d9aa8"),
        say("timeSays", "a push at every swing", [-0.6, 1.9], "center"),
        say("timeToo", "higher each time", [-0.6, 1.56], "center"),
        say("soonSays", "a push a bit too soon", [4.7, 1.9], "center"),
        say("soonToo", "it gets nowhere", [4.7, 1.56], "center"),
      ],
      during(t, 3),
    ),
    ...told(t, [
      [
        [
          "endsHeld",
          "Its ends can't move",
          [
            "So only whole numbers of bows fit on it:",
            "one, two, three. Each swings that many",
            "times as often as the first.",
          ],
          HUE.violin,
        ],
        [
          "overtoneNames",
          "Overtones",
          [
            "The lowest gives the note its name. The",
            "others above it are called overtones, or",
            "harmonics.",
          ],
          HUE.plain,
        ],
        [
          "shorterString",
          "To play higher",
          [
            "A finger makes the string shorter. A",
            "tighter or thinner string swings more",
            "often as well.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "allTogether",
          "One ear, one wave",
          [
            "The air can only be squeezed so much at",
            "a time. So all of them reach you as one",
            "wave, which is their sum.",
          ],
          HUE.violin,
        ],
        [
          "takesApart",
          "Your ear takes it apart",
          [
            "Each overtone moves its own place in the",
            "inner ear. The brain hears one note, and",
            "what kind of thing plays it.",
          ],
          HUE.plain,
        ],
        [
          "samePitch",
          "Still 440 times a second",
          [
            "The sum repeats as often as the lowest",
            "one does. That is why the note stays the",
            "same.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "violinHas",
          "A violin",
          [
            "The bow catches and lets go of the",
            "string at each turn. That gives many",
            "strong overtones, and a rich sound.",
          ],
          HUE.violin,
        ],
        [
          "fluteHas",
          "A flute",
          [
            "Here air swings in a tube. It has three",
            "strong ones and little above them, which",
            "sounds smooth.",
          ],
          HUE.flute,
        ],
        [
          "measuredHere",
          "Measured",
          [
            "From one recorded note of each, played",
            "loudly. Played softly, or on another",
            "instrument, they would differ.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "ownRate",
          "Its own rate",
          [
            "A swing, a glass, a string or a bridge",
            "has rates at which it likes to swing.",
            "Small pushes at that rate add up.",
          ],
          HUE.low,
        ],
        [
          "bodyOfViolin",
          "It makes things loud",
          [
            "A string alone is faint. It shakes the",
            "violin's wood and the air inside, which",
            "answer at many rates, and are heard.",
          ],
          HUE.plain,
        ],
        [
          "workedSwing",
          "Worked out",
          [
            "Each bar is how high it goes after one",
            "more push, if it loses a tenth of its",
            "height at each swing.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("Why a violin and a flute differ", NOTES_SAID[saidAt(t)]!),
  ];
}

// ----- An echo ----------------------------------------------------------------------------------------------------

/** How many meters a unit of "echo" stands for, where the caller is, and how far the cliff. */
export const ECHO = { meters: 16.7, mouth: [-5.0, 0.1], cliff: 171.6 } as const;
/** How long after the call it is, in seconds, by step. */
export const SINCE = [0.25, 0.5, 1] as const;
export const ECHO_SAID = [
  "Call toward a cliff. A quarter of a second later the sound is half of the way there.",
  "After half a second it gets to the cliff, 172 meters away, and bounces back.",
  "One second after the call you hear it again. That is an echo.",
] as const;
function echo({ step: t }: SoundBuild): Element[] {
  const since = between(SINCE, t);
  const ground = -0.72;
  const M = ECHO.mouth as Vec;
  const wall = M[0] + ECHO.cliff / ECHO.meters;
  const open: Box = [ROOM[0], ground, wall + 0.02, ROOM[3]];
  // Three squeezes, 12 meters apart.
  const radii = [0, 12, 24]
    .map((d) => (since * W.SPEEDS.air - d) / ECHO.meters)
    .filter((r) => r > 0.25);
  const rings = (from: Vec): Vec[][] =>
    A.within(
      radii.map((r) => arc(from, r, 0, 360, 360)),
      open,
    );
  const out = rings(M);
  const back = rings([2 * wall - M[0], M[1]]);
  return [
    ...panel(),
    ...part("outdoors", [
      S.clearSky("echoSky", [ROOM[0], ground, ROOM[2], ROOM[3]], S.dayShades()),
      ...S.country(ROOM, ground),
      ...A.cliff("theCliff", [ROOM[0], ground - 0.25, ROOM[2], 2.6], wall),
    ]),
    ...(out.length > 0
      ? part("goingOut", [
          A.pens("outRings", out, "#1f4f7a", 0.06, { opacity: 0.85 }),
        ])
      : []),
    ...(back.length > 0
      ? part("comingBack", [A.pens("backRings", back, A.TINT.one, 0.06)])
      : []),
    ...part(
      "caller",
      A.person("callerBody", [M[0] - 0.12, ground - 0.02], 0.95, "#b8483a"),
    ),
    ...[0, 1, 2].flatMap((n) =>
      moving(
        `time${n}`,
        [
          say(
            "timeSays",
            ["a quarter of a second", "half a second", "one second"][n]!,
            [-7.2, 2.62],
          ),
        ],
        during(t, n),
      ),
    ),
    ...part("howFar", [
      A.pens(
        "ruler",
        [
          [
            [M[0], -1.0],
            [M[0], -1.12],
            [wall, -1.12],
            [wall, -1.0],
          ],
        ],
        "#2f4a24",
        0.03,
      ),
      say("farSays", "172 meters", [(M[0] + wall) / 2, -0.92], "center"),
    ]),
    ...told(t, [
      [
        [
          "roundIt",
          "It goes every way",
          [
            "The call spreads out around the caller.",
            "The farther it goes, the thinner it is",
            "spread, and the fainter.",
          ],
          HUE.air,
        ],
        [
          "goesThere",
          "At 343 meters a second",
          [
            "A quarter of a second takes it 86",
            "meters. Each ring here is one squeeze,",
            "drawn much too far apart.",
          ],
          HUE.plain,
        ],
        [
          "wallFar",
          "The cliff is far enough",
          [
            "Nearer, the echo would come while you",
            "still call, and you would only hear a",
            "longer sound, as in a large hall.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "likeMirror",
          "As light off a mirror",
          [
            "It leaves the cliff as if it came from",
            "a caller as far behind it. Hard, flat",
            "walls send most of it back.",
          ],
          HUE.one,
        ],
        [
          "softTakes",
          "Soft things take it in",
          [
            "Curtains, carpets and snow swallow most",
            "of a sound. So an empty room rings, and",
            "a furnished one doesn't.",
          ],
          HUE.plain,
        ],
        [
          "halfWay",
          "Half of the trip",
          ["It has gone 172 meters, and has as far", "to go again."],
          HUE.plain,
        ],
      ],
      [
        [
          "howFarItIs",
          "You can measure by it",
          [
            "There and back in one second is 343",
            "meters, so the cliff is half of that",
            "away.",
          ],
          HUE.one,
        ],
        [
          "batsToo",
          "Bats do this",
          [
            "So do dolphins and whales with teeth.",
            "They call, and the echoes tell them what",
            "is there, and how far.",
          ],
          HUE.plain,
        ],
        [
          "babiesToo",
          "And so do machines",
          [
            "Ships find the sea's depth by echoes.",
            "Ultrasound draws a baby in the womb by",
            "echoes too high to hear.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("What an echo is", ECHO_SAID[saidAt(t)]!),
  ];
}

// ----- The Doppler effect -----------------------------------------------------------------------------------------

/** A siren's pitch, how fast it goes, in meters a second, and how far from the road you stand. */
export const SIREN = { hertz: 700, speed: 25, aside: 10 } as const;
/** How fast the one in the picture goes, as a share of the speed of sound. */
export const PICTURED = 0.35;
export const DOPPLER_SAID = [
  "A siren that stands still sends its squeezes out evenly. Everyone hears the same pitch.",
  "As it drives, it follows its own sound. Ahead the squeezes are closer, and behind farther apart.",
  "So as it passes you its pitch falls. It isn't the siren that changes, but what gets to you.",
] as const;
function doppler({ step: t }: SoundBuild): Element[] {
  const g = into(t, 1);
  const share = PICTURED * g;
  const road = -0.78;
  const van: Vec = [0.2 + 0.9 * g, road];
  const mouth: Vec = [van[0] + 0.1, road + 1.0];
  const long = 1.05;
  const phase = (1.6 * Math.min(t, 1)) % 1;
  const open: Box = [ROOM[0], road, ROOM[2], ROOM[3]];
  const rings = A.within(
    Array.from({ length: 16 }, (_, k): Vec[] => {
      const ago = k + phase;
      return arc(
        [mouth[0] - share * long * ago, mouth[1]],
        long * ago,
        0,
        360,
        360,
      );
    }).slice(1),
    open,
  );
  // What is heard, from 3 seconds before to 3 after.
  const chart = { x0: -5.9, x1: 6.9, y: 0.75, per: 0.0165 } as const;
  const at = (s: number, hz: number): Vec => [
    lerp(chart.x0, chart.x1, (s + 3) / 6),
    chart.y + (hz - SIREN.hertz) * chart.per,
  ];
  const heard = (s: number): number =>
    SIREN.hertz * W.heardAt(s, SIREN.speed, SIREN.aside);
  return [
    ...panel(),
    ...moving(
      "sirenRoad",
      [
        A.patch(
          "road",
          [A.boxed([ROOM[0], ROOM[1], ROOM[2], road])],
          linear([0, road], [0, ROOM[1]], ["#7d858d", "#5d656e"]),
        ),
        A.pens(
          "roadLine",
          Array.from({ length: 7 }, (_, i): Vec[] => [
            [-4.1 + i * 1.27, -1.08],
            [-3.5 + i * 1.27, -1.08],
          ]),
          "#eef1f4",
          0.045,
        ),
        A.pens("sirenRings", rings, "#1f4f7a", 0.05, { opacity: 0.8 }),
        ...A.ambulance("vanAll", [van[0], road - 0.02], 2.5),
        ...A.person("behindYou", [-6.4, road], 1.0, "#3f8a7a"),
        ...A.person("aheadYou", [6.5, road], 1.0, "#8a5fb0"),
      ],
      during(t, 0, 1),
    ),
    ...moving(
      "sameWords",
      [
        say("sameLeft", "the same here", [-5.9, -1.08], "center", "#ffffff"),
        say("sameRight", "and here", [5.9, -1.08], "center", "#ffffff"),
      ],
      during(t, 0),
    ),
    ...moving(
      "changedWords",
      [
        say("lowerSays", "lower here", [-5.9, -1.08], "center", "#ffffff"),
        say("higherSays", "higher here", [5.9, -1.08], "center", "#ffffff"),
      ],
      during(t, 1),
    ),
    ...moving(
      "heardPitch",
      [
        A.pens(
          "ownPitch",
          [[at(-3, SIREN.hertz), at(3, SIREN.hertz)]],
          "#7f99ac",
          0.025,
        ),
        A.pens(
          "heardLine",
          [
            Array.from({ length: 121 }, (_, i): Vec => {
              const s = lerp(-3, 3, i / 120);
              return at(s, heard(s));
            }),
          ],
          "#1f4f7a",
          0.07,
        ),
        say(
          "comingSays",
          `coming: ${Math.round(heard(-3))} hertz`,
          [-5.7, 2.15],
        ),
        say(
          "goingSays",
          `going: ${Math.round(heard(3))} hertz`,
          [6.9, -0.42],
          "right",
        ),
        say(
          "ownSays",
          "its own, 700",
          [6.9, chart.y + 0.24],
          "right",
          "#4a5a68",
        ),
        ...[-3, -2, -1, 0, 1, 2, 3].map((s) =>
          say(
            `at${s + 3}`,
            s === 0
              ? "nearest"
              : s === 3
                ? "3 seconds"
                : String(s).replace("-", "−"),
            [at(s, 0)[0] - (s === 3 ? 0.35 : 0), -1.05],
            "center",
          ),
        ),
      ],
      during(t, 2),
    ),
    ...told(t, [
      [
        [
          "evenRings",
          "One ring, one squeeze",
          [
            "Each ring has grown since it left. They",
            "are as far apart on every side, and so",
            "reach everyone as often.",
          ],
          HUE.air,
        ],
        [
          "sameSpeed",
          "All go as fast",
          [
            "How fast a sound goes is up to the air,",
            "and not to what made it. A moving siren",
            "doesn't throw its sound ahead faster.",
          ],
          HUE.plain,
        ],
        [
          "namedFor",
          "The Doppler effect",
          ["It is named for Christian Doppler, who", "worked it out in 1842."],
          HUE.plain,
        ],
      ],
      [
        [
          "closerAhead",
          "Closer is higher",
          [
            "Each squeeze starts a little nearer to",
            "the one before it. So they reach the one",
            "ahead more often, and sound higher.",
          ],
          HUE.high,
        ],
        [
          "fartherBehind",
          "Farther apart is lower",
          [
            "Behind, each starts a little farther",
            "off. They come less often, and sound",
            "lower.",
          ],
          HUE.low,
        ],
        [
          "drawnFast",
          "Drawn far too fast",
          [
            "Here it goes about a third as fast as",
            "sound, so that it shows. At 90 km/h (56",
            "mph) the change is 7 or 8 parts in 100.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "workedPass",
          "Worked out",
          [
            "For a siren of 700 hertz at 90 km/h that",
            "passes you 10 meters away. The fall is",
            "about two and a half keys on a piano.",
          ],
          HUE.plain,
        ],
        [
          "notNearer",
          "It doesn't rise as it comes",
          [
            "It gets louder, and that fools the ear.",
            "The pitch is high from the start, and",
            "only falls.",
          ],
          HUE.warn,
        ],
        [
          "lightToo",
          "Light does it too",
          [
            "From a star that moves away it is a",
            "little redder. Police radar tells a",
            "car's speed in the same way.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles(
      "Why a siren's pitch falls as it passes",
      DOPPLER_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- Waves in general -------------------------------------------------------------------------------------------

/** The wave on the sea in "waves", step 2: how long and how high, from its middle. */
export const SEA = { long: 5.2, high: 0.36 } as const;
export const WAVES_SAID = [
  "On a rope, the wave goes along, and each bit of rope goes across it, up and down.",
  "On a coil, each turn goes back and forth, the same way as the wave. Sound is of this kind.",
  "On the sea each bit of water goes around a circle. The wave goes on, and the water stays.",
] as const;
function waves({ step: t }: SoundBuild): Element[] {
  const turns = 1.15 * t;
  const k = (long: number): number => (2 * Math.PI) / long;
  const rope = (x: number): number =>
    0.75 + 0.72 * libm.sin(k(4.6) * (x + 7.2) - 2 * Math.PI * turns);
  const bead = 0.9;
  const coilAt = (u: number): number => {
    const x = lerp(-6.9, 6.9, u);
    return x + 0.42 * libm.sin(k(4.6) * x - 2 * Math.PI * turns);
  };
  const loops = 62;
  const coil = Array.from({ length: loops }, (_, i) =>
    coilAt((i + 0.5) / loops),
  );
  const marked = 36;
  const level = 1.35;
  const surface = Array.from({ length: 141 }, (_, i): Vec => {
    const p = W.waterAt(
      [lerp(-8.4, 8.4, i / 140), 0],
      SEA.long,
      SEA.high,
      turns,
    );
    return [p[0], level + p[1]];
  }).flatMap((q, i, all): Vec[] => {
    // Cut off at the panel's sides, where the line crosses them.
    const next = all[i + 1];
    const cut = [ROOM[0], ROOM[2]].flatMap((x): Vec[] =>
      next !== undefined && q[0] < x && next[0] >= x
        ? [[x, lerp(q[1], next[1], (x - q[0]) / (next[0] - q[0]))]]
        : [],
    );
    return [...(q[0] > ROOM[0] && q[0] < ROOM[2] ? [q] : []), ...cut];
  });
  const bits = [0, 0.45, 0.95, 1.55, 2.2].flatMap((deep) =>
    [-5.85, -3.9, -1.95, 0, 1.95, 3.9, 5.85].map((x) => ({ x, deep })),
  );
  const ofSea = (x: number, deep: number): Vec => {
    const p = W.waterAt([x, deep], SEA.long, SEA.high, turns);
    return [p[0], level + p[1]];
  };
  const float = ofSea(0, 0);
  const shownAt = (n: number) => during(t, n);
  return [
    ...panel(),
    ...moving(
      "theRope",
      [
        A.pens(
          "ropeShade",
          [
            Array.from({ length: 200 }, (_, i): Vec => {
              const x = lerp(-7.35, 7.35, i / 199);
              return [x, rope(x) - 0.03];
            }),
          ],
          "#7a5a36",
          0.15,
        ),
        A.pens(
          "ropeLine",
          [
            Array.from({ length: 200 }, (_, i): Vec => {
              const x = lerp(-7.35, 7.35, i / 199);
              return [x, rope(x) + 0.01];
            }),
          ],
          "#cda468",
          0.1,
        ),
        ...arrow("ropeGoes", [-6.6, -0.75], [-3.6, -0.75], HUE.air, 0.08),
        A.pens(
          "beadWay",
          [
            [
              [bead, 0.75 - 0.72],
              [bead, 0.75 + 0.72],
            ],
          ],
          HUE.one,
          0.03,
        ),
        path(P.circle(bead, rope(bead), 0.14), {
          fill: A.TINT.one,
          stroke: null,
          container: false,
          key: "bead",
        }),
        say("ropeSays", "the wave goes this way", [-3.35, -0.75]),
        say(
          "beadSays",
          "this bit goes up and down",
          [bead + 0.3, 2.55],
          "left",
          "#9c3d17",
        ),
      ],
      shownAt(0),
    ),
    ...moving(
      "theCoil",
      [
        A.pens(
          "coilBack",
          coil.map((x): Vec[] =>
            Array.from({ length: 9 }, (_, j): Vec => {
              const a = Math.PI * (j / 8) + Math.PI / 2;
              return [x + 0.1 * libm.cos(a), 0.85 + 0.72 * libm.sin(a)];
            }),
          ),
          "#6e7984",
          0.045,
        ),
        A.pens(
          "coilFront",
          coil.map((x): Vec[] =>
            Array.from({ length: 9 }, (_, j): Vec => {
              const a = -Math.PI * (j / 8) + Math.PI / 2;
              return [x + 0.1 * libm.cos(a), 0.85 + 0.72 * libm.sin(a)];
            }),
          ),
          "#aab6c1",
          0.055,
        ),
        A.pens(
          "markedTurn",
          [
            Array.from({ length: 17 }, (_, j): Vec => {
              const a = (j / 16) * 2 * Math.PI;
              return [
                coil[marked]! + 0.1 * libm.cos(a),
                0.85 + 0.72 * libm.sin(a),
              ];
            }),
          ],
          A.TINT.one,
          0.08,
        ),
        ...arrow("coilGoes", [-6.6, -0.75], [-3.6, -0.75], HUE.air, 0.08),
        say("coilSays", "the wave goes this way", [-3.35, -0.75]),
        say(
          "turnSays",
          "this turn goes back and forth",
          [1.2, 2.2],
          "center",
          "#9c3d17",
        ),
      ],
      shownAt(1),
    ),
    ...moving(
      "theSea",
      [
        A.patch(
          "seaSky",
          [A.boxed(ROOM)],
          linear([0, 2.9], [0, 1], ["#8fbfe4", "#dcebf3"]),
        ),
        A.patch(
          "seaBody",
          [
            [
              [ROOM[0], ROOM[1]],
              [ROOM[0], surface[0]![1]],
              ...surface,
              [ROOM[2], surface[surface.length - 1]![1]],
              [ROOM[2], ROOM[1]],
            ],
          ],
          linear([0, 1.7], [0, ROOM[1]], ["#5fa6cc", "#2f77a5", "#1b5078"]),
        ),
        A.pens("seaTop", [surface], "#e9f5fa", 0.05),
        path(
          bits
            .filter(({ deep }) => deep > 0)
            .flatMap(({ x, deep }) =>
              P.circle(
                x,
                level - deep,
                SEA.high * libm.exp(-k(SEA.long) * deep),
              ),
            ),
          {
            fill: null,
            stroke: "#a9d3e8",
            width: 0.02,
            key: "waterWays",
          },
        ),
        path(
          bits
            .filter(({ deep }) => deep > 0)
            .flatMap(({ x, deep }) => P.circle(...ofSea(x, deep), 0.06)),
          { fill: "#f2f8fb", stroke: null, container: false, key: "waterBits" },
        ),
        ...A.float("theFloat", float),
        ...arrow("seaGoes", [-6.9, 2.45], [-4.6, 2.45], HUE.air, 0.08),
        say("seaSays", "the wave goes this way", [-4.35, 2.45]),
        say("floatSays", "a float stays about here", [0.45, 2.45]),
      ],
      shownAt(2),
    ),
    ...told(t, [
      [
        [
          "acrossWave",
          "Across",
          [
            "A hand goes up and down, and a shape",
            "runs along the rope. The rope itself",
            "goes nowhere.",
          ],
          HUE.one,
        ],
        [
          "carriesEnergy",
          "What does go on",
          [
            "A wave carries energy, and news. It can",
            "shake the far end without bringing",
            "anything there.",
          ],
          HUE.plain,
        ],
        [
          "lightAcross",
          "Light is like this",
          [
            "Its waves are across, too, but of",
            "electric and magnetic fields. So it",
            "needs no rope, and no air.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "alongWave",
          "Along",
          [
            "Where turns crowd together, the coil is",
            "squeezed, and where they part, it is",
            "stretched, just as air is.",
          ],
          HUE.one,
        ],
        [
          "soundAlong",
          "Air has only this kind",
          [
            "Air doesn't pull back when it is pushed",
            "sideways. In something solid both kinds",
            "can travel.",
          ],
          HUE.plain,
        ],
        [
          "quakesBoth",
          "An earthquake sends both",
          [
            "The squeezing kind is faster, and is",
            "felt first. The shaking kind comes",
            "after it.",
          ],
          HUE.plain,
        ],
      ],
      [
        [
          "roundAndBack",
          "Around, and back",
          [
            "Forward on a crest and back in a trough.",
            "A float ends up about where it was, and",
            "so does the water.",
          ],
          HUE.one,
        ],
        [
          "deeperSmaller",
          "The deeper, the smaller",
          [
            "Half a wave's length down, the water",
            "hardly moves. Divers feel little of the",
            "waves above them.",
          ],
          HUE.plain,
        ],
        [
          "atBeach",
          "Until it breaks",
          [
            "In shallow water the circles don't fit.",
            "The wave grows steep and falls over, and",
            "then water does rush up the beach.",
          ],
          HUE.plain,
        ],
      ],
    ]),
    ...titles("What moves in a wave, and what stays", WAVES_SAID[saidAt(t)]!),
  ];
}

// ----- All of it --------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<SoundView, (b: SoundBuild) => readonly Element[]>> =
  { air, pitch, loud, speed, notes, echo, doppler, waves };
export const drawSound = (b: SoundBuild): Element[] => [
  group(
    { key: "soundDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, ["soundPanel"], ["base"]),
  ),
];
export const SOUND_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function soundAnchors(b: SoundBuild): Record<string, Vec> {
  const { step: t } = b;
  const near = (n: number): boolean => Math.abs(t - n) < 0.05;
  const when = (yes: boolean, to: Record<string, Vec>): Record<string, Vec> =>
    yes ? to : {};
  switch (b.shows) {
    case "air":
      return {
        ...when(near(0), { theBell: [-3.5, 0.95] }),
        ...when(t > 0.95, { theSpeaker: [-6.9, 2.35], theAir: [3, 2.0] }),
        ...when(t > 2.95, {
          oneBit: [
            ONE + W.movedAt(TALK, ONE, between(TURNS, Math.max(0, t - 1))),
            1.46,
          ],
        }),
        ...when(near(4), { pressureLine: [TALK.from + 0.02, -0.5] }),
      };
    case "pitch":
      return {
        ...when(t < 1.05, { lowerLane: [-3, 1.7], higherLane: [-3, -0.3] }),
        ...when(near(2), {
          pianoKeys: [pitchAt(440), 0.1],
          weHear: [0, 1.64],
        }),
      };
    case "loud":
      return {
        ...when(near(0), { loudScale: [DB.x + 80 * DB.each, 0] }),
        ...when(near(1), { tenTimes: [0.4, 0.3] }),
        ...when(near(2), { howLong: [-5, 2.3] }),
      };
    case "speed":
      return {
        ...when(near(0), { oneSecond: [-6.2, -0.62] }),
        ...when(near(1), { looseAndStiff: [-6.1, 1.75] }),
        ...when(near(2), { theStorm: [BOLT[0], BOLT[1] + 0.3] }),
        ...when(near(3), { noSound: [1.2, 1.5] }),
      };
    case "notes":
      return {
        ...when(near(0), { itsShapes: [1.4, 2.5] }),
        ...when(near(1), { addedUp: [0.8, 0.85] }),
        ...when(near(2), { twoPlayers: [-5.4, 2.2] }),
        ...when(near(3), { pushedSwing: [-5.2, 2.4] }),
      };
    case "echo":
      return {
        outdoors: [7, 1.2],
        caller: [-5.12, -0.1],
        ...when(t <= 1, {
          goingOut: along(
            ECHO.mouth,
            toward(5),
            (between(SINCE, t) * W.SPEEDS.air) / ECHO.meters,
          ),
        }),
        ...when(near(2), {
          comingBack: [ECHO.mouth[0] + 0.02, ECHO.mouth[1]],
        }),
      };
    case "doppler":
      return {
        ...when(t < 1.05, { sirenRoad: [0.6 + 0.9 * into(t, 1), -0.3] }),
        ...when(near(2), { heardPitch: [-5.9, 1.68] }),
      };
    default:
      return {
        ...when(near(0), { theRope: [0.9, 0.75] }),
        ...when(near(1), { theCoil: [-3, 1.5] }),
        ...when(near(2), { theSea: [5, -1] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("air")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  theBell: `${MAIN}, at step 0`,
  theSpeaker: `${MAIN}, from step 1`,
  theAir: `${MAIN}, from step 1`,
  oneBit: `${MAIN}, from step 3`,
  pressureLine: `${MAIN}, at step 4`,
  lowerLane: `${IN("pitch")} at step 0`,
  higherLane: `${IN("pitch")} at step 0`,
  pianoKeys: `${IN("pitch")} at step 2`,
  weHear: `${IN("pitch")} at step 2`,
  loudScale: `${IN("loud")} at step 0`,
  tenTimes: `${IN("loud")} at step 1`,
  howLong: `${IN("loud")} at step 2`,
  oneSecond: `${IN("speed")} at step 0`,
  looseAndStiff: `${IN("speed")} at step 1`,
  theStorm: `${IN("speed")} at step 2`,
  noSound: `${IN("speed")} at step 3`,
  itsShapes: `${IN("notes")} at step 0`,
  addedUp: `${IN("notes")} at step 1`,
  twoPlayers: `${IN("notes")} at step 2`,
  pushedSwing: `${IN("notes")} at step 3`,
  outdoors: IN("echo"),
  caller: IN("echo"),
  goingOut: `${IN("echo")} at step 0`,
  comingBack: `${IN("echo")} at step 2`,
  sirenRoad: `${IN("doppler")} at step 1`,
  heardPitch: `${IN("doppler")} at step 2`,
  theRope: `${IN("waves")} at step 0`,
  theCoil: `${IN("waves")} at step 1`,
  theSea: `${IN("waves")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "air" what sound is, in air drawn as dots; "pitch" high and low, loud and soft, and what we hear; "loud" decibels, and how long is safe; "speed" in air, water and steel, thunder, and space; "notes" a string's shapes, a violin and a flute, resonance; "echo" a call and a cliff; "doppler" a siren that passes; "waves" a rope, a coil and the sea. */
  shows: z.enum(SOUND_VIEWS).default("air"),
  /** "air": 0 a bell, 1 quiet air, 2 a squeeze, 3 back and forth, 4 the line. "pitch": 0 two pitches, 1 soft and loud, 2 the piano and what we hear. "loud": 0 the scale, 1 ten times, 2 how long a week is safe. "speed": 0 one second, 1 why, 2 thunder, 3 space. "notes": 0 a string's shapes, 1 added up, 2 two instruments, 3 a pushed swing. "echo": 0 a quarter of a second, 1 half, 2 one second. "doppler": 0 still, 1 moving, 2 what you hear. "waves": 0 a rope, 1 a coil, 2 the sea. Animate it a step at a time; the last as it comes. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SoundBuild {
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

export const SoundWaves = component({
  describe:
    "Sound: waves of squeezed air, pitch, loudness, speed, notes, echoes, a passing siren, and waves in water.",
  props,
  presets: "asset",
  render: (p: Props) => drawSound(buildOf(p)),
  anchors: (p: Props) => soundAnchors(buildOf(p)),
  bounds: () => SOUND_BOUNDS,
  absent: (p: Props) => {
    const drawn = drawnKeys(drawSound(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !drawn.has(k)),
    );
  },
});
