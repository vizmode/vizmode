/**
 * How ants tell each other where the food is: by a scent trail, in the
 * Argentine ant (rigs/specs/argentine_ant.json). Its foragers lay trail
 * scent both going to food and coming back to the nest, nearly all of
 * them on every trip (Aron, Beckers, Deneubourg and Pasteels, Insectes
 * Sociaux 40:369, 1993, figure 2), and others follow it; the scent
 * evaporates quickly, so it lasts only as long as ants keep laying it
 * (Animal Diversity Web, "Linepithema humile"). Given a bridge of two
 * branches between the nest and food, one twice as long, a colony
 * usually took the shorter within a few minutes, the first ants home
 * being those that took it both ways, with no ant supervising (Bonabeau
 * and Théraulaz, "Swarm Smarts", Scientific American, 2008, reporting
 * Deneubourg and colleagues).
 *
 * `ways` 1 draws one way: the first ant searching, wandering, finding
 * the food and coming home along its own scent; and the others
 * following it out and back, laying it again, so the way it wandered
 * becomes the trail. `ways` 2 draws the bridge's two branches.
 *
 * The ants are worked out one by one, not drawn to taste. They leave the
 * nest at an even pace, on one way the more the stronger the trail is;
 * where there are two ways each takes one, at the nest and again at the
 * food, with the chance (k + S)^2 / ((k + S)^2 + (k + L)^2), S and L the
 * scent on the shorter and the longer. Each lays a little scent going
 * out, and more coming home if it found food, and none coming home if
 * it found none. The scent on a way is what its ants laid, fading by
 * half in a time. The rule's form, the pace, the scent laid each way, k,
 * the scent at which every ant follows, and the fading are judged, and
 * so is time, counted in round trips of the trail or of the shorter
 * branch, as the ways are not drawn to any scale.
 */

import { lined } from "./cell-draw.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { Insect } from "./insect.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ----- The ways ---------------------------------------------------------------------------------------------

function lengthOf(pts: readonly Vec[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) {
    n += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  return n;
}

/** The point a share of the way along, and the direction on. */
function along(pts: readonly Vec[], share: number): { at: Vec; dir: Vec } {
  const total = lengthOf(pts);
  let left = clamp(share, 0, 1) * total;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= d || i === pts.length - 1) {
      const t = d === 0 ? 0 : clamp(left / d, 0, 1);
      return {
        at: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
        dir: [(b[0] - a[0]) / d, (b[1] - a[1]) / d],
      };
    }
    left -= d;
  }
  return { at: pts[pts.length - 1]!, dir: [1, 0] };
}

/** The points of a way from a share of it to another. */
function between(pts: readonly Vec[], from: number, to: number): Vec[] {
  return Array.from({ length: 49 }, (_, i) =>
    along(pts, lerp(from, to, i / 48)),
  ).map(({ at }) => at);
}

/** A smooth way through every mark, by a Catmull-Rom curve, sampled. */
function through(marks: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const p0 = marks[Math.max(0, i - 1)]!;
    const p1 = marks[i]!;
    const p2 = marks[i + 1]!;
    const p3 = marks[Math.min(marks.length - 1, i + 2)]!;
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (j: 0 | 1): number =>
        0.5 *
        (2 * p1[j] +
          (-p0[j] + p2[j]) * t +
          (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
          (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  out.push(marks[marks.length - 1]!);
  return out;
}

/** One way: its nest, its food, and the way the first ant wandered between them, which becomes the trail. */
const NEST1: Vec = [-6.1, -1.7];
const FOOD1: Vec = [6.1, -1.7];
const TRAIL_PTS: Vec[] = through([
  NEST1,
  [-5.6, -0.2],
  [-4.4, 0.5],
  [-3.8, 2.3],
  [-2.3, 3.0],
  [-1.0, 1.6],
  [0.3, 0.6],
  [1.4, 1.6],
  [2.2, 3.0],
  [3.9, 2.9],
  [4.6, 1.3],
  [5.7, 0.4],
  FOOD1,
]);

/** Two ways: the nest and food, the shorter way low, the longer arching over and out, twice as long. */
const NEST2: Vec = [-4.6, -1.5];
const FOOD2: Vec = [4.6, -1.5];
const SHORT_PTS: Vec[] = Array.from({ length: 65 }, (_, i) => {
  const t = i / 64;
  return [lerp(NEST2[0], FOOD2[0], t), NEST2[1] - 0.4 * libm.sin(Math.PI * t)];
});
/** Half the width the longer way swings out to. */
const LONG_HALF = 5.8;
/** The longer way: part of an ellipse through the nest and the food, `tall` its half height. */
function longPts(tall: number): Vec[] {
  const below = libm.acos(FOOD2[0] / LONG_HALF);
  const middle = NEST2[1] + tall * libm.sin(below);
  return Array.from({ length: 129 }, (_, i): Vec => {
    const a = Math.PI + below - ((Math.PI + 2 * below) * i) / 128;
    return [LONG_HALF * libm.cos(a), middle + tall * libm.sin(a)];
  });
}
/** The longer's half height, found so it is twice the shorter's length. */
const LONG_PTS = (() => {
  const want = 2 * lengthOf(SHORT_PTS);
  let lo = 0.5;
  let hi = 8;
  for (let n = 0; n < 50; n++) {
    const mid = (lo + hi) / 2;
    if (lengthOf(longPts(mid)) < want) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return longPts((lo + hi) / 2);
})();
const LONG_TOP = Math.max(...LONG_PTS.map(([, y]) => y));

/** The lengths of the ways, for the tests. */
export const LENGTHS = {
  short: lengthOf(SHORT_PTS),
  long: lengthOf(LONG_PTS),
} as const;

// ----- The ants ---------------------------------------------------------------------------------------------

export type Way = "trail" | "short" | "long";
const PTS: Record<Way, readonly Vec[]> = {
  trail: TRAIL_PTS,
  short: SHORT_PTS,
  long: LONG_PTS,
};
/** One way's time from end to end: the trail's, or the shorter way's, round trip is one. */
const LEG: Record<Way, number> = { trail: 0.5, short: 0.5, long: 1 };
/** The first ant's search out, as long as it wanders. */
export const SEARCH = 1.5;
/** When the first ant is home. */
export const FIRST_HOME = SEARCH + LEG.trail;
/** Ants leaving the nest in a round trip, judged. */
const PACE = 8;
/** Scent one ant lays going out, and coming home fed, judged: a fed ant's way home is marked more. */
const LAY_OUT = 0.05;
const LAY_HOME = 0.55;
/** The choice's constant, judged. */
const K = 1;
/** Round trips for a way's scent to fade by half, judged. */
export const HALF_LIFE = 3;
/** The scent at which every ant at the nest follows the trail out; below it, fewer do, judged. */
const FOLLOWED = 4;
/** The step the scent is worked out by. */
const STEP = 0.01;

export interface Ant {
  readonly left: number;
  /** The way it went out by. */
  readonly out: Way;
  /** The way it came home by, chosen at the food; until then, the way out. */
  readonly back: Way;
  /** Whether there was food when it got there. */
  readonly fed: boolean;
  /** The first, which searched for the food. */
  readonly first: boolean;
}

/** A stable number in [0, 1) for a choice: where its chance falls. */
function hashed(i: number): number {
  const s = libm.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return s - Math.floor(s);
}

/** The chance an ant at a fork takes the shorter way. */
export function chance(short: number, long: number): number {
  const a = (K + short) * (K + short);
  const b = (K + long) * (K + long);
  return a / (a + b);
}

/** How long an ant is on its way out. */
const outFor = (a: Ant): number => (a.first ? SEARCH : LEG[a.out]);

/**
 * The ants that have left by a time, and the scent on each way then.
 * On one way, the first ant searches, and from when it is home the
 * others leave, each as likely as the trail is strong; on two, they
 * leave at an even pace and choose a way at the nest and again at the
 * food. Each lays its scent evenly over its way out, and over its way
 * home if it found food.
 */
export function worked(
  time: number,
  gone: number,
  ways: 1 | 2,
): { ants: Ant[]; scent: Record<Way, number> } {
  const ants: (Ant & { back: Way; chosen: boolean })[] = [];
  const scent: Record<Way, number> = { trail: 0, short: 0, long: 0 };
  const fade = libm.exp((-STEP * Math.LN2) / HALF_LIFE);
  const steps = Math.max(0, Math.round(time / STEP));
  const start = ways === 1 ? FIRST_HOME : 0;
  let slot = 0;
  if (ways === 1) {
    ants.push({
      left: 0,
      out: "trail",
      back: "trail",
      fed: SEARCH < gone,
      first: true,
      chosen: true,
    });
  }
  for (let s = 0; s <= steps; s++) {
    const t = s * STEP;
    while (start + slot / PACE <= t + 1e-9) {
      const leaves = start + slot / PACE;
      const i = slot;
      slot += 1;
      const way: Way =
        ways === 1
          ? "trail"
          : hashed(i) < chance(scent.short, scent.long)
            ? "short"
            : "long";
      if (ways === 2 || hashed(i) < Math.min(1, scent.trail / FOLLOWED)) {
        ants.push({
          left: leaves,
          out: way,
          back: way,
          fed: leaves + LEG[way] < gone,
          first: false,
          chosen: ways === 1,
        });
      }
    }
    if (s === steps) {
      break;
    }
    scent.trail *= fade;
    scent.short *= fade;
    scent.long *= fade;
    ants.forEach((a, i) => {
      const away = t - a.left;
      const going = outFor(a);
      if (away < 0) {
        return;
      }
      if (away < going) {
        scent[a.out] += (LAY_OUT * STEP) / going;
        return;
      }
      if (!a.chosen) {
        // At the food, it takes a way home by the scent on each then.
        a.back =
          hashed(i + 7919) < chance(scent.short, scent.long) ? "short" : "long";
        a.chosen = true;
      }
      const back = away - going;
      if (a.fed && back < LEG[a.back]) {
        scent[a.back] += (LAY_HOME * STEP) / LEG[a.back];
      }
    });
  }
  return {
    ants: ants.map(({ left, out, back, fed, first }) => ({
      left,
      out,
      back,
      fed,
      first,
    })),
    scent,
  };
}

interface Place {
  readonly way: Way;
  readonly pts: readonly Vec[];
  readonly share: number;
  readonly home: boolean;
  readonly going: boolean;
}

/** Where an ant is at a time: on which way, the share along it from the nest, whether going out, and if home. */
function placeOf(a: Ant, time: number): Place {
  const away = time - a.left;
  const going = outFor(a);
  if (away <= going) {
    return {
      way: a.out,
      pts: PTS[a.out],
      share: away / going,
      home: false,
      going: true,
    };
  }
  const back = away - going;
  const leg = LEG[a.back];
  return {
    way: a.back,
    pts: PTS[a.back],
    share: 1 - back / leg,
    home: back > leg,
    going: false,
  };
}

// ----- Colors -----------------------------------------------------------------------------------------------

const INK = "#c9d1da";
/** The scent, drawn where nothing shows: a violet in either theme. */
const SCENT = "#9b7be0";
/** The nest's soil and its dark entrance, and a cookie: colors of their own, in either theme. */
const SOIL = ["#8b6b4c", "#a5835e", "#6f5139"] as const;
const HOLE = "#1d1510";
const COOKIE = "#c9974f";
const CHIP = "#4a2d1c";

// ----- Drawing ----------------------------------------------------------------------------------------------

/** The library's Argentine ant (rigs/specs/argentine_ant.json), seen from above. */
export const ANT = {
  antennae: "elbowed",
  mouth: "mandibles",
  wings: "none",
  waist: "node",
  abdomen: "oval",
  proportions: { head: 1, mandibles: 0.8, eye: 0.8, legs: 1, girth: 0.85 },
  color: "#8a5a36",
  abdomenColor: "#76492b",
  legs: "#8f6040",
} as const;
const DRAWN_ANT = borrowed("antTrail-ant", Insect, { ...ANT, view: "above" });
/** The library's ant from above, from its gaster's end to its jaws, in its own units, measured; its head is to +x. */
export const ANT_SPAN = [-1.29, 0.7] as const;
/** How long an ant is drawn, jaws to gaster, on one way and on two: far larger than it is beside the ways, judged. */
export const ANT_LONG = { 1: 1.0, 2: 0.72 } as const;
/** How far either side of a way its ants walk, going out and coming home. */
const LANE = { 1: 0.24, 2: 0.17 } as const;

/** An ant on its way, its head along `dir`; a crumb of cookie in its jaws if it carries one. */
function antEl(
  key: string,
  at: Vec,
  dir: Vec,
  long: number,
  carrying: boolean,
): Element {
  const angle = (libm.atan2(dir[1], dir[0]) * 180) / Math.PI;
  const scale = long / (ANT_SPAN[1] - ANT_SPAN[0]);
  const shift: Vec = [(-scale * (ANT_SPAN[0] + ANT_SPAN[1])) / 2, 0];
  return group({ key, at, rotate: angle }, [
    group({ key: "ant", scale, at: shift }, [...DRAWN_ANT]),
    ...(carrying
      ? [
          circle(0.075 * (long / 0.72), {
            key: "crumb",
            trueColor: true,
            at: [long / 2 + 0.03, 0],
            fill: COOKIE,
            stroke: null,
          }),
        ]
      : []),
  ]);
}

/** How strong a way's scent looks, none to full. */
export const strength = (s: number): number => 1 - libm.exp(-s / 10);
/** Scent too little to draw. */
const NONE = 1e-4;

/** A way's scent, drawn over a stretch of it, as wide and as deep as it is strong; the least laid still shows. */
function scentEl(key: string, pts: readonly Vec[], s: number): Element[] {
  if (s < NONE || pts.length < 2) {
    return [];
  }
  const k = strength(s);
  // The scent is violet in either theme: it is drawn, not seen.
  return [
    group({ key, trueColor: true }, [
      path(P.smooth(pts), {
        key: "band",
        color: SCENT,
        width: 0.07 + 0.32 * k,
        fill: null,
        opacity: 0.35 + 0.55 * k,
        cap: "round",
      }),
    ]),
  ];
}

export interface TrailBuild {
  readonly ways: 1 | 2;
  readonly time: number;
  /** When the food runs out, or never. */
  readonly gone: number;
  readonly outline?: string | undefined;
}

function words(
  key: string,
  w: string,
  at: Vec,
  size = 0.27,
  fill = INK,
): Element {
  return text(w, {
    key,
    at,
    size,
    fill,
    align: "center",
    valign: "middle",
    ...(fill === SCENT ? { trueColor: true } : {}),
  });
}

/** The soil grains round the nest's entrance, where each is and how large. */
const GRAINS: readonly (readonly [Vec, number])[] = Array.from(
  { length: 13 },
  (_, i) => {
    const a = (2 * Math.PI * i) / 13 + 0.3;
    const r = 0.36 + 0.06 * hashed(i + 31);
    return [
      [r * libm.cos(a) * 1.25, r * libm.sin(a) * 0.85],
      0.07 + 0.04 * hashed(i + 57),
    ] as const;
  },
);

/** The nest: a dark entrance in a ring of soil grains, the same in either theme. */
function nestEl(at: Vec): Element {
  return group({ key: "nest", at, trueColor: true }, [
    ellipse(0.5, 0.34, { key: "soil", fill: SOIL[2], stroke: null }),
    ...GRAINS.map(([c, r], i) =>
      circle(r, {
        key: `grain${i}`,
        at: c,
        fill: SOIL[i % SOIL.length]!,
        stroke: null,
      }),
    ),
    ellipse(0.24, 0.16, { key: "entrance", fill: HOLE, stroke: null }),
  ]);
}

/** The chocolate chips in the cookie, each where it is. */
const CHIPS: readonly Vec[] = [
  [-0.18, 0.12],
  [0.14, 0.2],
  [0.2, -0.12],
  [-0.08, -0.2],
  [0.0, 0.02],
];
/** Crumbs fallen beside it. */
const CRUMBS: readonly (readonly [Vec, number])[] = [
  [[-0.62, -0.18], 0.06],
  [[0.6, -0.26], 0.05],
  [[0.52, 0.34], 0.045],
];

/** The food: a cookie, as much of it as is left. */
function foodEl(at: Vec, left: number): Element {
  const k = Math.max(left, 0.0001);
  const shown = left > 0 ? 1 : 0;
  return group({ key: "food", at, trueColor: true }, [
    ...CRUMBS.map(([c, r], i) =>
      circle(r * k, {
        key: `crumb${i}`,
        at: [c[0] * k, c[1] * k],
        fill: COOKIE,
        stroke: null,
        opacity: shown,
      }),
    ),
    circle(0.45 * k, {
      key: "cookie",
      fill: COOKIE,
      stroke: null,
      opacity: shown,
    }),
    ...CHIPS.map((c, i) =>
      circle(0.055 * k, {
        key: `chip${i}`,
        at: [c[0] * k, c[1] * k],
        fill: CHIP,
        stroke: null,
        opacity: shown,
      }),
    ),
  ]);
}

/**
 * Where an ant is drawn, and the way it faces along: out on one side of
 * its way and home on the other, so two that pass are both seen.
 */
function laned(p: Place, ways: 1 | 2): { at: Vec; dir: Vec } {
  const { at: on, dir } = along(p.pts, p.share);
  const lane = (p.going ? 1 : -1) * LANE[ways];
  return { at: [on[0] - dir[1] * lane, on[1] + dir[0] * lane], dir };
}

/** Each ant out, drawn where it is, and how many are out on each way. */
function antsOut(b: TrailBuild): {
  els: Record<Way | "first", Element[]>;
  count: Record<Way, number>;
} {
  const { ants } = worked(b.time, b.gone, b.ways);
  const els: Record<Way | "first", Element[]> = {
    first: [],
    trail: [],
    short: [],
    long: [],
  };
  const count: Record<Way, number> = { trail: 0, short: 0, long: 0 };
  ants.forEach((a, i) => {
    const p = placeOf(a, b.time);
    if (b.time < a.left || p.home) {
      return;
    }
    const { at, dir } = laned(p, b.ways);
    const el = antEl(
      `ant${i}`,
      at,
      p.going ? dir : [-dir[0], -dir[1]],
      ANT_LONG[b.ways],
      !p.going && a.fed,
    );
    if (a.first && b.time < FIRST_HOME) {
      els.first.push(el);
    } else {
      els[p.way].push(el);
      count[p.way] += 1;
    }
  });
  return { els, count };
}

/** The scent's name, in the scent's own color. */
const SCENT_WORDS = "the scent, drawn: no one can see it";
const fadeBy = (t: number): number => libm.exp((-t * Math.LN2) / HALF_LIFE);

/** Where the first ant is along the way, from the nest, while it is out. */
function scoutShare(time: number): number {
  return time < SEARCH ? time / SEARCH : 1 - (time - SEARCH) / LEG.trail;
}

function oneWay(b: TrailBuild): Element[] {
  const { scent } = worked(b.time, b.gone, 1);
  const { els, count } = antsOut(b);
  const food = clamp(1 - (b.time - b.gone), 0, 1);
  const out = b.time < FIRST_HOME;
  const share = scoutShare(b.time);
  // While the first ant is out, its way out is marked faintly, as far
  // as it has walked, and its way home more, from the food to it.
  const laidOut =
    b.time < SEARCH
      ? scent.trail
      : worked(SEARCH, b.gone, 1).scent.trail * fadeBy(b.time - SEARCH);
  const marks: Element[] = out
    ? [
        group({ key: "search" }, [
          ...scentEl(
            "searchScent",
            between(TRAIL_PTS, 0, b.time < SEARCH ? share : 1),
            laidOut,
          ),
          ...(b.time < SEARCH && share <= 0.12
            ? []
            : [
                words(
                  "searchWord",
                  "the first ant's scent, going out",
                  [-2.4, -0.15],
                  0.25,
                  SCENT,
                ),
              ]),
        ]),
        ...(b.time >= SEARCH
          ? scentEl("scent", between(TRAIL_PTS, share, 1), scent.trail)
          : []),
      ]
    : scentEl("scent", TRAIL_PTS, scent.trail);
  const shown = b.time >= SEARCH && scent.trail >= NONE;
  return [
    ...marks,
    nestEl(NEST1),
    foodEl(FOOD1, food),
    group({ key: "scout" }, els.first),
    group({ key: "foragers" }, els.trail),
    words("nestWord", "nest", [NEST1[0], NEST1[1] - 0.88]),
    words("foodWord", food > 0 ? "food" : "the food is gone", [
      FOOD1[0],
      FOOD1[1] - 0.88,
    ]),
    ...(shown
      ? [words("scentWord", SCENT_WORDS, [0, -0.85], 0.25, SCENT)]
      : []),
    words(
      "counted",
      b.time < SEARCH
        ? "one ant searches; the others wait in the nest"
        : out
          ? "it found food, and comes home by its own scent"
          : `out on the trail now: ${count.trail} ${count.trail === 1 ? "ant" : "ants"}`,
      [0, -3.05],
    ),
    words(
      "drawn",
      "Argentine ants, from above; none is in charge: each follows the scent where it is",
      [0, -3.55],
      0.25,
    ),
  ];
}

/**
 * How much of each way has been marked: from the nest as far as an ant
 * has gone out on it, and from the food as far as one has come home by
 * it; once they meet, all of it.
 */
function marked(b: TrailBuild): Record<Way, [number, number] | "all"> {
  const { ants } = worked(b.time, b.gone, b.ways);
  const fromNest: Record<Way, number> = { trail: 0, short: 0, long: 0 };
  const fromFood: Record<Way, number> = { trail: 1, short: 1, long: 1 };
  for (const a of ants) {
    if (b.time < a.left) {
      continue;
    }
    const p = placeOf(a, b.time);
    if (p.going) {
      fromNest[a.out] = Math.max(fromNest[a.out], p.share);
    } else {
      fromNest[a.out] = 1;
      fromFood[a.back] = Math.min(fromFood[a.back], Math.max(p.share, 0));
    }
  }
  const of = (w: Way): [number, number] | "all" =>
    fromNest[w] >= fromFood[w] ? "all" : [fromNest[w], fromFood[w]];
  return { trail: of("trail"), short: of("short"), long: of("long") };
}

function twoWays(b: TrailBuild): Element[] {
  const { scent } = worked(b.time, b.gone, 2);
  const { els, count } = antsOut(b);
  const food = clamp(1 - (b.time - b.gone), 0, 1);
  const laid = marked(b);
  const way = (key: string, pts: readonly Vec[], s: number): Element => {
    const m = laid[key === "longer" ? "long" : "short"];
    return group(
      { key },
      m === "all"
        ? scentEl("scent", pts, s)
        : [
            ...(m[0] > 0.01 ? scentEl("scent", between(pts, 0, m[0]), s) : []),
            ...(m[1] < 0.99
              ? scentEl("scentHome", between(pts, m[1], 1), s)
              : []),
          ],
    );
  };
  return [
    way("longer", LONG_PTS, scent.long),
    way("shorter", SHORT_PTS, scent.short),
    nestEl(NEST2),
    foodEl(FOOD2, food),
    group({ key: "foragers" }, [
      group({ key: "onShorter" }, els.short),
      group({ key: "onLonger" }, els.long),
    ]),
    words("nestWord", "nest", [NEST2[0], NEST2[1] - 0.72]),
    words("foodWord", food > 0 ? "food" : "the food is gone", [
      FOOD2[0],
      FOOD2[1] - 0.72,
    ]),
    ...(scent.short >= NONE
      ? [words("shorterWord", "the shorter way", [0, NEST2[1] - 1.05])]
      : []),
    ...(scent.long >= NONE
      ? [words("longerWord", "a way twice as long", [0, LONG_TOP + 0.58])]
      : []),
    ...(Math.max(scent.short, scent.long) >= NONE
      ? [
          words(
            "scentWord",
            SCENT_WORDS,
            [0, (LONG_TOP + NEST2[1]) / 2],
            0.25,
            SCENT,
          ),
        ]
      : []),
    words(
      "counted",
      `out now: ${count.short} on the shorter way, ${count.long} on the longer`,
      [0, NEST2[1] - 1.55],
    ),
    words(
      "drawn",
      "Argentine ants given two such ways usually took the shorter in minutes",
      [0, NEST2[1] - 2.05],
      0.25,
    ),
  ];
}

/** The ways, as they are laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
const FIT = 0.92;
const LIFT = 0.47 - (FIT * (LAID[1] + LAID[3])) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const TRAIL_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws its heavy line round: the nest and the food. */
const SOLID = ["nest", "food"];
/** What an outline draws a thin line round inside. */
const INKED = ["entrance", "cookie"];

export function drawTrail(b: TrailBuild): Element[] {
  return [
    group(
      { key: "antTrail", at: [0, LIFT], scale: FIT, scaleWidth: true },
      lined(b.ways === 1 ? oneWay(b) : twoWays(b), b.outline, SOLID, INKED),
    ),
  ];
}

/** The ants out, each as a line from its gaster to its jaws. */
function antLines(b: TrailBuild): [Vec, Vec][] {
  const { ants } = worked(b.time, b.gone, b.ways);
  const half = ANT_LONG[b.ways] / 2;
  return ants.flatMap((a): [Vec, Vec][] => {
    const p = placeOf(a, b.time);
    if (b.time < a.left || p.home) {
      return [];
    }
    const { at, dir } = laned(p, b.ways);
    return [
      [
        [at[0] - dir[0] * half, at[1] - dir[1] * half],
        [at[0] + dir[0] * half, at[1] + dir[1] * half],
      ],
    ];
  });
}

/** How far a point is from a line between two points. */
function offLine(q: Vec, [a, b]: [Vec, Vec]): number {
  const d: Vec = [b[0] - a[0], b[1] - a[1]];
  const n = d[0] * d[0] + d[1] * d[1];
  const t =
    n === 0
      ? 0
      : clamp(((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / n, 0, 1);
  return Math.hypot(q[0] - a[0] - t * d[0], q[1] - a[1] - t * d[1]);
}

/** Of some points, the one farthest from every ant out, so its own ink is there. */
function clearest(b: TrailBuild, points: readonly Vec[]): Vec {
  const lines = antLines(b);
  let best = points[0]!;
  let room = -1;
  for (const q of points) {
    const near = Math.min(Infinity, ...lines.map((l) => offLine(q, l)));
    if (near > room + 1e-9) {
      best = q;
      room = near;
    }
  }
  return best;
}

/** A point on a way's scent clear of every ant on it: the nearest the middle at least an ant's length from each. */
function clearOn(
  b: TrailBuild,
  pts: readonly Vec[],
  lo: number,
  hi: number,
): Vec {
  const lines = antLines(b);
  const room = ANT_LONG[b.ways] * 0.75;
  const mid = (lo + hi) / 2;
  for (let k = 0; k <= 60; k++) {
    // From the middle out, either side in turn.
    const share = mid + ((k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2)) / 80;
    if (share < lo || share > hi) {
      continue;
    }
    const at = along(pts, share).at;
    if (lines.every((l) => offLine(at, l) > room)) {
      return at;
    }
  }
  return along(pts, mid).at;
}

/** Each part's place, and why a part not drawn is not. */
function partsOf(b: TrailBuild): {
  at: Record<string, Vec>;
  absent: Record<string, string>;
} {
  const at: Record<string, Vec> = {};
  const absent: Record<string, string> = {};
  // On a grain or the entrance, clear of the ants leaving it.
  const nest = b.ways === 1 ? NEST1 : NEST2;
  at.nest = clearest(b, [
    nest,
    ...GRAINS.map(([c]): Vec => [nest[0] + c[0], nest[1] + c[1]]),
  ]);
  const food = b.ways === 1 ? FOOD1 : FOOD2;
  const left = clamp(1 - (b.time - b.gone), 0, 1);
  if (left > 0.3) {
    at.food = clearest(
      b,
      [-0.3, 0, 0.3].flatMap((x) =>
        [-0.25, 0, 0.25].map((y): Vec => [
          food[0] + x * left,
          food[1] + y * left,
        ]),
      ),
    );
  } else {
    absent.food = `the food runs out at "gone" ${b.gone} and is eaten within a round trip; a "time" before ${b.gone + 0.7} draws it`;
  }
  const { ants, scent } = worked(b.time, b.gone, b.ways);
  const others = ants.filter((a) => {
    const p = placeOf(a, b.time);
    return b.time >= a.left && !p.home && !(a.first && b.time < FIRST_HOME);
  });
  if (others.length > 0) {
    at.foragers = laned(placeOf(others[0]!, b.time), b.ways).at;
  } else {
    absent.foragers =
      b.ways === 1
        ? `the others follow from when the first ant is home, at "time" ${FIRST_HOME}, while the trail lasts`
        : `no ant is out at this "time"`;
  }
  if (b.ways === 1) {
    absent.shorter = `the two ways are drawn with "ways" 2`;
    absent.longer = absent.shorter;
    const share = scoutShare(b.time);
    if (b.time < FIRST_HOME) {
      at.scout = laned(placeOf(ants[0]!, b.time), 1).at;
    } else {
      absent.scout = `the first ant is home at "time" ${FIRST_HOME}, and goes on among the rest`;
    }
    const reach = b.time < SEARCH ? share : 1;
    if (b.time < FIRST_HOME && reach > 0.12) {
      at.search = clearOn(b, TRAIL_PTS, 0.04, reach - 0.04);
    } else {
      absent.search =
        b.time < FIRST_HOME
          ? `the first ant's way out is drawn as it walks it, from "time" 0`
          : `the first ant's way out is the trail once it is home, at "time" ${FIRST_HOME}`;
    }
    if (b.time >= SEARCH + 0.08 && b.time < FIRST_HOME) {
      at.scent = clearOn(b, TRAIL_PTS, share + 0.03, 0.97);
    } else if (b.time >= FIRST_HOME && scent.trail >= NONE) {
      at.scent = clearOn(b, TRAIL_PTS, 0.08, 0.92);
    } else {
      absent.scent =
        b.time < SEARCH + 0.08
          ? `the first ant marks its way home from the food, from "time" ${SEARCH}`
          : `the scent has faded`;
    }
  } else {
    absent.scout = `the first ant's search is drawn with "ways" 1`;
    absent.search = absent.scout;
    const laid = marked(b);
    // On the marked stretch of a way, clear of its ants.
    const on = (w: "short" | "long", pts: readonly Vec[]): Vec | undefined => {
      const m = laid[w];
      if (scent[w] < NONE) {
        return undefined;
      }
      if (m === "all") {
        return clearOn(b, pts, 0.15, 0.85);
      }
      if (m[0] > 0.15) {
        return clearOn(b, pts, 0.03, m[0] - 0.05);
      }
      return m[1] < 0.85 ? clearOn(b, pts, m[1] + 0.05, 0.97) : undefined;
    };
    const shorter = on("short", SHORT_PTS);
    const longer = on("long", LONG_PTS);
    const none = `no ant has marked it far enough to name yet at this "time"`;
    if (shorter !== undefined) {
      at.shorter = shorter;
      at.scent = shorter;
    } else {
      absent.shorter = none;
      absent.scent = none;
    }
    if (longer !== undefined) {
      at.longer = longer;
    } else {
      absent.longer = none;
    }
  }
  return {
    at: Object.fromEntries(Object.entries(at).map(([k, v]) => [k, placed(v)])),
    absent,
  };
}

const props = z.object({
  /** The trail by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1, one way, from the first ant's search; 2, two ways to the same food, one twice as long. */
  ways: z.number().default(1),
  /** Time, in round trips of the trail or of the shorter way: ants leave the nest eight a round trip, on one way as the trail calls them. */
  time: z.number().default(0),
  /** When the food runs out, in the same round trips; by default, never. */
  gone: z.number().optional(),
  /** A cartoon line round the nest and the food. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

/** The latest time drawn. */
export const LATEST = 40;

function buildOf(p: Props): TrailBuild {
  if (p.ways !== 1 && p.ways !== 2) {
    throw new RenderError(
      `"ways" is 1, one trail from the first ant's search, or 2, two ways to the same food; not ${p.ways}`,
      "ways",
    );
  }
  if (p.time < 0 || p.time > LATEST) {
    throw new RenderError(
      `"time" counts round trips, from 0 to ${LATEST}, not ${p.time}`,
      "time",
    );
  }
  if (p.gone !== undefined && p.gone < 0) {
    throw new RenderError(
      `"gone" is when the food runs out, 0 or later, not ${p.gone}`,
      "gone",
    );
  }
  return {
    ways: p.ways,
    time: p.time,
    gone: p.gone ?? Infinity,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const AntTrail = component({
  describe:
    "How ants tell each other where the food is: Argentine ants lay scent going out and coming home fed, follow it and lay it again; the shorter of two ways wins, and it fades once the food is gone.",
  props,
  presets: "asset",
  render: (p: Props) => drawTrail(buildOf(p)),
  anchors: (p: Props) => partsOf(buildOf(p)).at,
  absent: (p: Props) => partsOf(buildOf(p)).absent,
  bounds: () => TRAIL_BOUNDS,
});
