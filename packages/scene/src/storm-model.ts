/**
 * What makes a storm cloud, for Storms (storms.ts): a bubble of warm air
 * that rises through the air around it, by the laws of rising air.
 *
 * Air that rises swells and cools by 9.8 °C for each km. Once it is cold
 * enough for its vapor to turn to drops, the heat that gives off slows
 * the cooling. It rises for as long as it is warmer than the air around
 * it. The day is made up; the laws aren't.
 */

import { clamp, lerp } from "./kit.ts";
import { exp, pow } from "./libm.ts";

/** °C at the ground: of the air around, of the warmed bubble, and where its vapor would turn to dew. */
export const DAY = { around: 30, warmed: 33, dew: 25 } as const;
/** How much colder the air around is for each km up, and how high that goes on. */
export const COLDER = 7;
export const STORM_TOP = 12;
/** °C that dry air cools by for each km it rises: gravity over its heat capacity. */
export const DRY = 9.8;

const KELVIN = 273.15;
/** J/kg/K: of dry air, and its heat capacity; J/kg, the heat of turning water to vapor. */
const AIR_GAS = 287;
const HEAT = 1004;
const VAPOR_HEAT = 2.5e6;
const LIGHTER = 0.622;
const GRAVITY = 9.81;

/** The pressure of vapor over water, in hPa, at °C (Bolton 1980). */
export const vaporPressure = (c: number): number =>
  6.112 * exp((17.67 * c) / (c + 243.5));
/** The most vapor a kg of air has in it without drops, in kg. */
export const mostVapor = (c: number, hPa: number): number => {
  const e = vaporPressure(c);
  return (LIGHTER * e) / (hPa - e);
};
/** °C of the air around, so many km up. */
export const around = (km: number): number =>
  DAY.around - COLDER * Math.min(km, STORM_TOP);

export interface Lifted {
  readonly km: number;
  readonly c: number;
  readonly hPa: number;
  /** The share of its vapor that has turned to drops. */
  readonly drops: number;
}
/** km in a step of the sum. */
const STEP = 0.01;
/** A bubble on its way up, every 10 meters, to where it is no warmer than the air around it. */
export function lifted(damp: boolean): readonly Lifted[] {
  const vapor = mostVapor(DAY.dew, 1000);
  const out: Lifted[] = [];
  let [c, hPa]: [number, number] = [DAY.warmed, 1000];
  for (let i = 0; i < 2000; i++) {
    const km = i * STEP;
    if (c < around(km)) {
      break;
    }
    const most = mostVapor(c, hPa);
    const wet = damp && most < vapor;
    out.push({ km, c, hPa, drops: wet ? 1 - most / vapor : 0 });
    const k = c + KELVIN;
    const less = wet
      ? (DRY * (1 + (VAPOR_HEAT * most) / (AIR_GAS * k))) /
        (1 +
          (VAPOR_HEAT * VAPOR_HEAT * most * LIGHTER) / (HEAT * AIR_GAS * k * k))
      : DRY;
    hPa -= (hPa * GRAVITY * STEP * 1000) / (AIR_GAS * (around(km) + KELVIN));
    c -= less * STEP;
  }
  return out;
}
export const DAMP_WAY = lifted(true);
export const DRY_WAY = lifted(false);
/** km up: where the cloud begins, where it ends, and where dry air stops. */
export const BASE = DAMP_WAY.find((l) => l.drops > 0)!.km;
export const TOP = DAMP_WAY.at(-1)!.km;
export const DRY_TOP = DRY_WAY.at(-1)!.km;

/** A bubble so many km up. */
export function bubbleAt(way: readonly Lifted[], km: number): Lifted {
  const i = clamp(km / STEP, 0, way.length - 1);
  const [a, b] = [way[Math.floor(i)]!, way[Math.ceil(i)]!];
  const t = i - Math.floor(i);
  return {
    km: lerp(a.km, b.km, t),
    c: lerp(a.c, b.c, t),
    hPa: lerp(a.hPa, b.hPa, t),
    drops: lerp(a.drops, b.drops, t),
  };
}
/** How many times as wide as at the ground, by its pressure and warmth. */
export const swollen = (l: Lifted): number =>
  pow(((1000 / l.hPa) * (l.c + KELVIN)) / (DAY.warmed + KELVIN), 1 / 3);

// ----- Thunder --------------------------------------------------------------------------------------------

/** Seconds that sound takes for a mile, as the US National Weather Service rounds it. */
export const PER_MILE = 5;
export const KM = 1.609344;
/** Nautical miles in miles. */
export const NAUTICAL = 1.852 / KM;

// ----- The cone -------------------------------------------------------------------------------------------

/** Hours ahead, and the radius of the cone's circle then in nautical miles: the Atlantic's, 2026 (NHC). */
export const CONE: readonly (readonly [hours: number, radius: number])[] = [
  [0, 0],
  [12, 25],
  [24, 39],
  [36, 49],
  [48, 62],
  [60, 77],
  [72, 95],
  [96, 134],
  [120, 200],
];
export function coneAt(hours: number): number {
  const i = CONE.findIndex(([h]) => h >= hours);
  if (i <= 0) {
    return CONE[0]![1];
  }
  const [[h0, r0], [h1, r1]] = [CONE[i - 1]!, CONE[i]!];
  return lerp(r0, r1, (hours - h0) / (h1 - h0));
}
/**
 * How far the storm's middle was from where it was forecast, on average, in
 * nautical miles, one to three days ahead: each ten years from 1970, and
 * 2020 to 2025 (worked out from the NHC's error database for the Atlantic).
 */
export const MISSES: readonly {
  readonly from: number;
  readonly days: readonly [number, number, number];
}[] = [
  { from: 1970, days: [115.8, 252.8, 384.2] },
  { from: 1980, days: [111.1, 226.3, 344.8] },
  { from: 1990, days: [85.4, 157.2, 233.5] },
  { from: 2000, days: [57.0, 103.8, 154.4] },
  { from: 2010, days: [39.0, 67.7, 98.8] },
  { from: 2020, days: [32.2, 55.2, 86.5] },
];
