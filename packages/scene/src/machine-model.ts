/**
 * The machines and energies of Machines (machines.ts), all worked out.
 * Forces are in newtons, lengths in meters, energies in joules.
 *
 * A machine with nothing lost gives out the work put in, so the force it
 * saves is the distance it adds. Friction is then its own share. A roller
 * coaster and a pendulum go by their energy: how fast is what height has
 * given up, and where they are at a time is that speed added up.
 */

import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { atan2, cos, log, sin, tan } from "./libm.ts";

/** Gravity at the ground, in m/s² (the standard value). */
export const G = 9.80665;
const TAU = 2 * Math.PI;
/** Work done once, when it is first needed. */
export const once = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
/** A force through a distance, and the work it does. */
export interface Work {
  readonly force: number;
  readonly far: number;
}
export const workOf = (w: Work): number => w.force * w.far;

// ----- Levers ---------------------------------------------------------------------------------------------

/** The plank that lifts a stone: how long, the stone's weight and how high it goes. */
export const PLANK = { long: 2, load: 210, rise: 0.2 } as const;
/** How far the pivot is from the stone, by step. */
export const PIVOTS = [1, 0.5, 0.25] as const;
export const pivotAt = (step: number): number => {
  const i = Math.min(PIVOTS.length - 2, Math.max(0, Math.floor(step)));
  return lerp(PIVOTS[i]!, PIVOTS[i + 1]!, clamp(step - i));
};
/** What you push with, and how far, for a pivot so far from the stone. */
export const pushOn = (b: number): Work => {
  const a = PLANK.long - b;
  return { force: (PLANK.load * b) / a, far: (PLANK.rise * a) / b };
};
/** A lever: its two forces and how far from the pivot each is. */
export interface Lever {
  readonly load: number;
  readonly loadArm: number;
  readonly effortArm: number;
}
export const effortOf = (l: Lever): number =>
  (l.load * l.loadArm) / l.effortArm;
/** A 60 kg and a 30 kg person on a seesaw, in meters. */
export const SEESAW: Lever = { load: 60 * G, loadArm: 1, effortArm: 2 };
/** A crowbar that lifts a lid, and scissors that cut a cord near their pivot, in centimeters. */
export const CROWBAR: Lever = { load: 600, loadArm: 5, effortArm: 60 };
export const SCISSORS: Lever = { load: 80, loadArm: 2, effortArm: 8 };
/** How far from the scissors' pivot their tips are. */
export const TIP = 10;
/** A forearm that holds 10 newtons, about 1 kg: the hand 35 cm from the elbow, the muscle 5. */
export const FOREARM: Lever = { load: 10, loadArm: 35, effortArm: 5 };

// ----- Ramps ----------------------------------------------------------------------------------------------

/** A wheelchair ramp at the steepest the US allows, 1 up for 12 along, with 80 kg on it. */
export const RAMP = { rise: 0.5, run: 6, load: 80 * G } as const;
export const SLOPE = Math.hypot(RAMP.rise, RAMP.run);
/** The push along it, with nothing lost. */
export const upRamp: Work = {
  force: (RAMP.load * RAMP.rise) / SLOPE,
  far: SLOPE,
};
/** A splitting wedge, in centimeters, and the blow that drives it, in newtons. */
export const WEDGE = { long: 20, thick: 4, drive: 2000 } as const;
export const SPREADS = (WEDGE.drive * WEDGE.long) / WEDGE.thick;
/** The paper ramp wound on a stick: turns, and in the picture's units its height and the stick's radius. */
export const WOUND = { turns: 3, tall: 3.3, radius: 0.42 } as const;
/** A common bolt, 8 mm across: how far it goes in a turn, across its thread's middle, and the wrench, in millimeters. */
export const BOLT = { pitch: 1.25, across: 7.19, wrench: 200 } as const;
export const SQUEEZE = (TAU * BOLT.wrench) / BOLT.pitch;
/**
 * The share of the work a screw gives back, by how steep its thread is and
 * how rough, both as angles. One that doesn't undo itself is at least as
 * rough as it is steep, so it gives back under half.
 */
export const screwGives = (steep: number, rough: number): number =>
  tan(steep) / tan(steep + rough);
export const STEEP = atan2(BOLT.pitch, Math.PI * BOLT.across);

// ----- Wheels ---------------------------------------------------------------------------------------------

/** A crank on a drum over a well. */
export const WELL = { crank: 0.36, drum: 0.09, load: 120 } as const;
export const wellPush: Work = {
  force: (WELL.load * WELL.drum) / WELL.crank,
  far: TAU * WELL.crank,
};
export const wellRise = TAU * WELL.drum;
/** A road bike: its wheel's radius with a 33 mm tire, its crank, a tooth's length on the chain, its push on the pedal. */
export const BIKE = {
  wheel: 0.311 + 0.033,
  crank: 0.17,
  tooth: 0.0127,
  push: 300,
  stay: 0.41,
  base: 1.0,
} as const;
export interface Gear {
  readonly front: number;
  readonly back: number;
}
export const LOW: Gear = { front: 39, back: 26 };
export const HIGH: Gear = { front: 52, back: 13 };
/** Turns of the wheel for one of the pedals. */
export const turnsOf = (g: Gear): number => g.front / g.back;
/** Meters along the road for one turn of the pedals. */
export const alongRoad = (g: Gear): number => TAU * BIKE.wheel * turnsOf(g);
/** The push on the road for a steady push on the pedal. */
export const onRoad = (g: Gear): number =>
  (BIKE.push * BIKE.crank) / (turnsOf(g) * BIKE.wheel);
/** The radius of a wheel with so many teeth. */
export const toothed = (n: number): number => (n * BIKE.tooth) / TAU;

// ----- Pulleys --------------------------------------------------------------------------------------------

export const HOIST = { load: 400, rise: 0.5 } as const;
/** What you pull with, and how far, when so many ropes hold the load. */
export const pullOn = (ropes: number): Work => ({
  force: HOIST.load / ropes,
  far: HOIST.rise * ropes,
});
/** What each wheel takes of the rope's pull: up to a twentieth. */
export const HELD_BACK = 0.05;
/** The pull with four ropes when each wheel the rope goes over holds it back. */
export const realPull = (ropes = 4): Work => {
  let [sum, pull] = [0, 1];
  for (let i = 0; i < ropes; i++) {
    pull *= 1 - HELD_BACK;
    sum += pull;
  }
  return { force: HOIST.load / sum, far: HOIST.rise * ropes };
};
export const TACKLE_GIVES =
  workOf({ force: HOIST.load, far: HOIST.rise }) / workOf(realPull());

// ----- The roller coaster -----------------------------------------------------------------------------------

/** The track: how high it is at places along the ground, level at each. */
const KNOTS: readonly Vec[] = [
  [0, 30],
  [1, 30],
  [30, 4],
  [52, 20],
  [74, 3],
  [96, 13],
  [116, 2],
  [130, 2],
];
export const COASTER = {
  mass: 500,
  /** Its speed as it leaves the top. */
  start: 3,
  /** The share of its weight that holds it back. */
  drag: 0.05,
  /** Where the brakes begin, and where it stands. */
  brakes: 116,
  stop: 128,
} as const;
export const trackAt = (x: number): number => {
  const i = Math.min(
    KNOTS.length - 2,
    Math.max(
      0,
      KNOTS.findIndex(
        ([k], n) => x >= k && x < (KNOTS[n + 1]?.[0] ?? Infinity),
      ),
    ),
  );
  const [[a, p], [b, q]] = [KNOTS[i]!, KNOTS[i + 1]!];
  const t = clamp((x - a) / (b - a));
  return lerp(p, q, t * t * t * (t * (6 * t - 15) + 10));
};
/** What the car has at a place: for its height, for its speed, and gone to heat. */
export interface Share {
  readonly height: number;
  readonly speed: number;
  readonly heat: number;
}
export const TOTAL =
  COASTER.mass * (G * trackAt(0) + (COASTER.start * COASTER.start) / 2);
export function carAt(x: number, rubs: boolean): Share {
  const height = COASTER.mass * G * trackAt(x);
  // It is pressed on the track by its weight across the slope, so what is
  // rubbed away goes by how far along the ground it has come.
  const rubbed = (to: number): number =>
    rubs ? COASTER.drag * COASTER.mass * G * to : 0;
  if (!rubs || x <= COASTER.brakes) {
    const heat = rubbed(x);
    return { height, speed: TOTAL - height - heat, heat };
  }
  const left =
    TOTAL - COASTER.mass * G * trackAt(COASTER.brakes) - rubbed(COASTER.brakes);
  const speed =
    left * clamp((COASTER.stop - x) / (COASTER.stop - COASTER.brakes));
  return { height, speed, heat: TOTAL - height - speed };
}
/** Where the car is at each of its times, from the top on, and how long it takes. */
const rides = ([false, true] as const).map((rubs) =>
  once(() => {
    const out: (readonly [time: number, x: number])[] = [[0, 0]];
    const end = rubs ? COASTER.stop : 130;
    const n = 2600;
    let time = 0;
    const fast = (x: number): number =>
      Math.sqrt((2 * carAt(x, rubs).speed) / COASTER.mass);
    for (let i = 0; i < n; i++) {
      const [a, b] = [(end * i) / n, (end * (i + 1)) / n];
      const far = Math.hypot(b - a, trackAt(b) - trackAt(a));
      // At a steady push or brake, the time is by the mean of both speeds.
      time += (2 * far) / (fast(a) + fast(b));
      out.push([time, b]);
    }
    return out;
  }),
);
export const rideTime = (rubs: boolean): number =>
  rides[rubs ? 1 : 0]!().at(-1)![0];
/** How far along the ground the car is, at a share of its ride. */
export function carTo(share: number, rubs: boolean): number {
  const all = rides[rubs ? 1 : 0]!();
  const want = clamp(share) * all.at(-1)![0];
  let [low, high] = [0, all.length - 1];
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (all[mid]![0] <= want) {
      low = mid;
    } else {
      high = mid;
    }
  }
  const [[a, p], [b, q]] = [all[low]!, all[high]!];
  return lerp(p, q, clamp((want - a) / (b - a)));
}

// ----- The pendulum ---------------------------------------------------------------------------------------

/** A 1 kg ball on a 1 m string, let go from 60 degrees. */
export const SWING = { mass: 1, long: 1, from: Math.PI / 3 } as const;
/** One whole swing, there and back: its time, and its angle at even times, by Runge and Kutta's steps. */
const swung = once(() => {
  const k = G / SWING.long;
  const h = 0.002;
  const out = [SWING.from];
  let [a, w] = [SWING.from, 0];
  const go = (x: number): number => -k * sin(x);
  for (let i = 0; i < 4000; i++) {
    const [a1, w1] = [w, go(a)];
    const [a2, w2] = [w + (h / 2) * w1, go(a + (h / 2) * a1)];
    const [a3, w3] = [w + (h / 2) * w2, go(a + (h / 2) * a2)];
    const [a4, w4] = [w + h * w3, go(a + h * a3)];
    const before = w;
    a += (h * (a1 + 2 * a2 + 2 * a3 + a4)) / 6;
    w += (h * (w1 + 2 * w2 + 2 * w3 + w4)) / 6;
    out.push(a);
    if (i > 10 && before > 0 && w <= 0) {
      return { period: h * (i + before / (before - w)), h, out };
    }
  }
  return { period: 4000 * h, h, out };
});
export const swingTime = (): number => swung().period;
/** Its angle from straight down, in radians, at a share of a whole swing. */
export function swingAt(share: number): number {
  const { period, h, out } = swung();
  const at = ((share - Math.floor(share)) * period) / h;
  const i = Math.min(out.length - 2, Math.floor(at));
  return lerp(out[i]!, out[i + 1]!, at - i);
}
/** What it has, by its angle: for height over its lowest, and for speed. */
export function swingHas(angle: number): Share {
  const up = (a: number): number => SWING.mass * G * SWING.long * (1 - cos(a));
  const height = up(angle);
  return { height, speed: Math.max(0, up(SWING.from) - height), heat: 0 };
}

// ----- Energies and power ---------------------------------------------------------------------------------

/** A person of 70 kg up a flight of stairs 3 m high, walking and running. */
export const STAIRS = {
  mass: 70,
  tall: 3,
  walk: 12,
  run: 4,
  steps: 15,
} as const;
export const CLIMB = STAIRS.mass * G * STAIRS.tall;
export const HORSE = 745.7;
/** Joules: a fresh AA battery, about; a bar of milk chocolate, 210 Calories; 15 gallons of gasoline; a lightning bolt, from and to. */
export const AA = 2.9 * 3600 * 1.2;
export const BAR = 210 * 4184;
export const TANK = 15 * ((112114 + 116090) / 2) * 1055.056;
export const STRIKE = [1e9, 1e10] as const;
/** Powers of ten. */
export const tens = (n: number): number => log(n) / log(10);
