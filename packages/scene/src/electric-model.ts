/**
 * The numbers of Electricity (electricity.ts), worked out from constants
 * and laws: how fast electrons drift in a real wire, what Ohm's law gives
 * bulbs in a row and side by side, how many atoms a battery uses, and
 * what a power line loses.
 */

import { clamp } from "./kit.ts";

/** The charge of an electron, in coulombs, and particles in a mole (CODATA, both exact). */
export const ELECTRON = 1.602176634e-19;
export const MOLE = 6.02214076e23;
/** Light's speed, in m/s (exact). */
export const LIGHT = 299792458;
/** Copper: grams in a cm³ (NBS Handbook 100), and grams in a mole (NIST). */
const COPPER = { density: 8.89, mole: 63.546 } as const;
/** Electrons free to move in a m³ of copper: one from each atom. */
export const FREE = ((COPPER.density * 1e6) / COPPER.mole) * MOLE;
/** A lamp cord's copper, 18 gauge: 0.00128 square inches (NBS Handbook 100), in m². */
export const CORD = 0.00128 * 0.0254 * 0.0254;

/** How fast electrons drift, in m/s, for so many amperes in so much copper. */
export const drift = (amperes: number, area = CORD): number =>
  amperes / (FREE * ELECTRON * area);
/** A 60-watt lamp on 120 volts: its current, in amperes. */
export const LAMP = 60 / 120;
/** Electrons that pass any point of its cord in a second. */
export const PASSING = LAMP / ELECTRON;
/** Centimeters an electron drifts in an hour in it. */
export const IN_AN_HOUR = drift(LAMP) * 3600 * 100;
/** Nanoseconds light takes for so many meters: the least the effect can take. */
export const atLeast = (meters: number): number => (meters / LIGHT) * 1e9;

/** Hertz of the US grid; most countries have 50. */
export const HERTZ = 60;
/**
 * How far an electron in the lamp's cord goes from side to side on
 * alternating current, in micrometers, end to end: its fastest drift is
 * root 2 of the average kind, and a swing is twice that over 2π times the
 * frequency.
 */
export const SWING =
  ((2 * Math.SQRT2 * drift(LAMP)) / (2 * Math.PI * HERTZ)) * 1e6;

// ----- Bulbs ----------------------------------------------------------------------------------------------

/** The battery and each bulb of the circuits drawn. */
export const VOLTS = 6;
export const OHMS = 12;
export type Kind = "one" | "row" | "side";
export interface Lit {
  /** Amperes from the battery. */
  readonly all: number;
  /** Each bulb's volts, amperes and watts; 0 where it is out. */
  readonly bulbs: readonly {
    readonly volts: number;
    readonly amperes: number;
    readonly watts: number;
  }[];
}
/** What Ohm's law gives each bulb, with the second taken out or not. */
export function lit(kind: Kind, out = false, volts = VOLTS, ohms = OHMS): Lit {
  const bulb = (amperes: number) => ({
    volts: amperes * ohms,
    amperes,
    watts: amperes * amperes * ohms,
  });
  if (kind === "one") {
    return { all: volts / ohms, bulbs: [bulb(volts / ohms)] };
  }
  if (kind === "row") {
    // One way around: the same current through both, or none.
    const i = out ? 0 : volts / (ohms + ohms);
    return { all: i, bulbs: [bulb(i), bulb(i)] };
  }
  const i = volts / ohms;
  const second = out ? 0 : i;
  return { all: i + second, bulbs: [bulb(i), bulb(second)] };
}

// ----- A cell ---------------------------------------------------------------------------------------------

/** Volts of zinc and copper against hydrogen (HyperPhysics' table), and of the cell they make. */
export const ZINC = -0.76;
export const COPPER_VOLTS = 0.34;
export const CELL = COPPER_VOLTS - ZINC;
/** Zinc atoms drawn on the plate, and copper ions in the water, to begin with. */
export const ATOMS = 12;
export interface Cell {
  /** Atoms still on the zinc, and how far the next has gone, from 0 to 1. */
  readonly zinc: number;
  /** Copper ions still in the water. */
  readonly copper: number;
  /** Electrons that have gone through the wire: two for each atom. */
  readonly electrons: number;
}
/** The cell when so much of it is used, from 0 to 1. */
export const cellAt = (used: number): Cell => {
  const gone = clamp(used) * ATOMS;
  return { zinc: ATOMS - gone, copper: ATOMS - gone, electrons: 2 * gone };
};

// ----- A power line ---------------------------------------------------------------------------------------

/** What is sent, in watts, and the ohms of the line: made up, and the same each way. */
export const SENT = 10e6;
export const LINE = 5;
export const SENDING = [10e3, 100e3] as const;
/** What a line loses as heat when so many watts are sent at so many volts. */
export function lost(volts: number): {
  readonly amperes: number;
  readonly watts: number;
  readonly share: number;
} {
  const amperes = SENT / volts;
  const watts = amperes * amperes * LINE;
  return { amperes, watts, share: watts / SENT };
}

/** Volts for a spark across each cm of air (HyperPhysics: 3.4 million for each meter). */
export const SPARK = 3.4e6 / 100;
