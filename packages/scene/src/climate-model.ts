/**
 * The greenhouse effect with one layer of gas for the whole air, and the
 * ways that heat takes through it: what Climate draws
 * (notebooks/assets.md, "The greenhouse effect").
 *
 * One state, how much carbon dioxide there is, sets how much of the
 * ground's heat the layer takes up. What it takes up it gives off again,
 * half up and half down. The ground settles where as much leaves for
 * space as comes in, and until it does it warms or cools.
 */

import * as libm from "./libm.ts";

/** What Earth takes in from the sun, in W for each square meter, after clouds and ground send 100 of 340 back. */
export const TAKEN_IN = 240;
/** Stefan and Boltzmann's constant. */
export const SIGMA = 5.670374e-8;
const KELVIN = 273.15;
/** Carbon dioxide before industry, in parts per million. */
export const BEFORE = 280;
/** About how warm the ground was then, in °C. */
export const WAS = 14;
/** How much warmer it gets for twice the carbon dioxide, in the end: the IPCC's best estimate. */
export const DOUBLED = 3;

/** How much heat ground at a temperature gives off. */
export function glow(celsius: number): number {
  const k = celsius + KELVIN;
  return SIGMA * k * k * k * k;
}
/** How warm ground is that gives off so much. */
export const warmth = (watts: number): number =>
  Math.sqrt(Math.sqrt(watts / SIGMA)) - KELVIN;
/** How many times carbon dioxide has doubled. */
const doublings = (ppm: number): number => libm.log(ppm / BEFORE) / libm.log(2);
/** How warm the ground settles with so much carbon dioxide. */
export const settled = (ppm: number): number => WAS + DOUBLED * doublings(ppm);
/** How much less leaves for space at once with twice the carbon dioxide, in W for each square meter (IPCC). */
export const HELD = 3.93;
/**
 * What leaves for space with so much carbon dioxide and the ground so warm:
 * less for the gas, more for the warmth. The warmth brings more water
 * vapor with it, which is why it takes 3 °C and not about 1 to make it up.
 */
export const leaves = (ppm: number, ground: number): number =>
  TAKEN_IN - HELD * doublings(ppm) + (HELD / DOUBLED) * (ground - WAS);
/** The share of the ground's heat that the gases take up, so that so much leaves. */
export const takenUp = (ppm: number, ground: number): number =>
  2 * (1 - leaves(ppm, ground) / glow(ground));

export interface Flows {
  /** The ground's temperature, and the heat it gives off. */
  readonly ground: number;
  readonly up: number;
  /** What goes by the gases straight to space. */
  readonly through: number;
  /** What the gases give off, as much up as down. */
  readonly back: number;
  /** All that leaves for space. */
  readonly out: number;
}
/** The flows with the ground at a temperature and the gases taking up a share. */
export function flows(ground: number, share: number): Flows {
  const up = glow(ground);
  const through = up * (1 - share);
  const back = (up * share) / 2;
  return { ground, up, through, back, out: through + back };
}

// ----- The ways heat takes ---------------------------------------------------------------------------------

/** One bit of heat's way: "gas" each time the layer takes it up, "ground" each time it comes back, and "space" at last. */
export type Way = readonly ("ground" | "gas" | "space")[];
/** A number from 0 to 1, the same each time for the same three. */
function luck(seed: number, who: number, k: number): number {
  let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(who + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ Math.imul(k + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** The way of each of `many` bits of heat that leave the ground, by chance. */
export function waysOf(seed: number, many: number, share: number): Way[] {
  return Array.from({ length: many }, (_, who) => {
    const way: ("ground" | "gas" | "space")[] = ["ground"];
    for (let k = 0; way.at(-1) !== "space"; k += 2) {
      if (luck(seed, who, k) >= share) {
        way.push("space");
      } else {
        way.push("gas", luck(seed, who, k + 1) < 0.5 ? "space" : "ground");
      }
    }
    return way;
  });
}
