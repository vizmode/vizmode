/**
 * Units for readouts: `convert(v, 'F', 'C')` and `dual(v, 'F', 'C', 0)`
 * in expressions, so a temperature in Fahrenheit can say its Celsius
 * beside it without the author writing (T - 32) * 5 / 9 by hand, and a
 * slip in that arithmetic cannot put a wrong number on screen.
 *
 * Each unit is a scale and an offset onto its dimension's base unit,
 * which is the SI one: x base = x * scale + offset. Only temperature
 * needs an offset.
 */

interface Unit {
  readonly dimension: string;
  readonly scale: number;
  readonly offset?: number;
  /** How it is written after a number. */
  readonly symbol: string;
}

const DAY = 86400;

/** Units by every name they answer to, the symbol first. */
const UNITS: ReadonlyMap<string, Unit> = (() => {
  const table: [string[], Unit][] = [
    // Temperature, onto kelvin.
    [
      ["°F", "F", "degF", "fahrenheit"],
      {
        dimension: "temperature",
        scale: 5 / 9,
        offset: 273.15 - (32 * 5) / 9,
        symbol: "°F",
      },
    ],
    [
      ["°C", "C", "degC", "celsius"],
      { dimension: "temperature", scale: 1, offset: 273.15, symbol: "°C" },
    ],
    [["K", "kelvin"], { dimension: "temperature", scale: 1, symbol: "K" }],
    // Length, onto meters.
    [["m", "meter", "meters"], { dimension: "length", scale: 1, symbol: "m" }],
    [["km"], { dimension: "length", scale: 1000, symbol: "km" }],
    [["cm"], { dimension: "length", scale: 0.01, symbol: "cm" }],
    [["mm"], { dimension: "length", scale: 0.001, symbol: "mm" }],
    [["µm", "um"], { dimension: "length", scale: 1e-6, symbol: "µm" }],
    [["nm"], { dimension: "length", scale: 1e-9, symbol: "nm" }],
    [
      ["mi", "mile", "miles"],
      { dimension: "length", scale: 1609.344, symbol: "mi" },
    ],
    [
      ["ft", "foot", "feet"],
      { dimension: "length", scale: 0.3048, symbol: "ft" },
    ],
    [
      ["in", "inch", "inches"],
      { dimension: "length", scale: 0.0254, symbol: "in" },
    ],
    [
      ["yd", "yard", "yards"],
      { dimension: "length", scale: 0.9144, symbol: "yd" },
    ],
    [["au", "AU"], { dimension: "length", scale: 149597870700, symbol: "AU" }],
    [["ly"], { dimension: "length", scale: 9460730472580800, symbol: "ly" }],
    // Mass, onto kilograms.
    [["kg"], { dimension: "mass", scale: 1, symbol: "kg" }],
    [["g"], { dimension: "mass", scale: 0.001, symbol: "g" }],
    [["mg"], { dimension: "mass", scale: 1e-6, symbol: "mg" }],
    [["t", "tonne", "tonnes"], { dimension: "mass", scale: 1000, symbol: "t" }],
    [
      ["lb", "lbs", "pound", "pounds"],
      { dimension: "mass", scale: 0.45359237, symbol: "lb" },
    ],
    [
      ["oz", "ounce", "ounces"],
      { dimension: "mass", scale: 0.028349523125, symbol: "oz" },
    ],
    // Time, onto seconds; a month and a year are the calendar's means.
    [
      ["s", "sec", "second", "seconds"],
      { dimension: "time", scale: 1, symbol: "s" },
    ],
    [["ms"], { dimension: "time", scale: 0.001, symbol: "ms" }],
    [
      ["min", "minute", "minutes"],
      { dimension: "time", scale: 60, symbol: "min" },
    ],
    [
      ["h", "hr", "hour", "hours"],
      { dimension: "time", scale: 3600, symbol: "h" },
    ],
    [["day", "days", "d"], { dimension: "time", scale: DAY, symbol: "days" }],
    [
      ["week", "weeks", "wk"],
      { dimension: "time", scale: 7 * DAY, symbol: "weeks" },
    ],
    [
      ["month", "months"],
      { dimension: "time", scale: (365.25 / 12) * DAY, symbol: "months" },
    ],
    [
      ["year", "years", "yr"],
      { dimension: "time", scale: 365.25 * DAY, symbol: "years" },
    ],
    // Speed, onto meters a second.
    [["m/s"], { dimension: "speed", scale: 1, symbol: "m/s" }],
    [
      ["km/h", "kph"],
      { dimension: "speed", scale: 1000 / 3600, symbol: "km/h" },
    ],
    [["mph"], { dimension: "speed", scale: 1609.344 / 3600, symbol: "mph" }],
    [
      ["knot", "knots", "kn"],
      { dimension: "speed", scale: 1852 / 3600, symbol: "kn" },
    ],
    // Energy, onto joules.
    [["J"], { dimension: "energy", scale: 1, symbol: "J" }],
    [["kJ"], { dimension: "energy", scale: 1000, symbol: "kJ" }],
    [["MJ"], { dimension: "energy", scale: 1e6, symbol: "MJ" }],
    [["cal"], { dimension: "energy", scale: 4.184, symbol: "cal" }],
    [["kcal", "Cal"], { dimension: "energy", scale: 4184, symbol: "kcal" }],
    [["Wh"], { dimension: "energy", scale: 3600, symbol: "Wh" }],
    [["kWh"], { dimension: "energy", scale: 3.6e6, symbol: "kWh" }],
    [["eV"], { dimension: "energy", scale: 1.602176634e-19, symbol: "eV" }],
    // Power, onto watts.
    [["W"], { dimension: "power", scale: 1, symbol: "W" }],
    [["kW"], { dimension: "power", scale: 1000, symbol: "kW" }],
    [["MW"], { dimension: "power", scale: 1e6, symbol: "MW" }],
    [["GW"], { dimension: "power", scale: 1e9, symbol: "GW" }],
    [["hp"], { dimension: "power", scale: 745.6998715822702, symbol: "hp" }],
    // Pressure, onto pascals.
    [["Pa"], { dimension: "pressure", scale: 1, symbol: "Pa" }],
    [["kPa"], { dimension: "pressure", scale: 1000, symbol: "kPa" }],
    [["bar"], { dimension: "pressure", scale: 1e5, symbol: "bar" }],
    [["atm"], { dimension: "pressure", scale: 101325, symbol: "atm" }],
    [
      ["psi"],
      { dimension: "pressure", scale: 6894.757293168361, symbol: "psi" },
    ],
    [["mmHg"], { dimension: "pressure", scale: 133.322387415, symbol: "mmHg" }],
    // Volume, onto liters.
    [
      ["L", "l", "liter", "liters"],
      { dimension: "volume", scale: 1, symbol: "L" },
    ],
    [["mL", "ml"], { dimension: "volume", scale: 0.001, symbol: "mL" }],
    [["m3", "m³"], { dimension: "volume", scale: 1000, symbol: "m³" }],
    [
      ["gal", "gallon", "gallons"],
      { dimension: "volume", scale: 3.785411784, symbol: "gal" },
    ],
    // Area, onto square meters.
    [["m2", "m²"], { dimension: "area", scale: 1, symbol: "m²" }],
    [["km2", "km²"], { dimension: "area", scale: 1e6, symbol: "km²" }],
    [
      ["ha", "hectare", "hectares"],
      { dimension: "area", scale: 1e4, symbol: "ha" },
    ],
    [
      ["acre", "acres"],
      { dimension: "area", scale: 4046.8564224, symbol: "acres" },
    ],
    [
      ["mi2", "mi²"],
      { dimension: "area", scale: 2589988.110336, symbol: "mi²" },
    ],
    [["ft2", "ft²"], { dimension: "area", scale: 0.09290304, symbol: "ft²" }],
  ];
  const out = new Map<string, Unit>();
  for (const [names, unit] of table) {
    for (const name of names) {
      out.set(name, unit);
    }
  }
  return out;
})();

/** A refusal written for the author, which expressions report as theirs. */
export class UnitError extends Error {}

function unitOf(name: string): Unit {
  const unit = UNITS.get(name);
  if (unit === undefined) {
    const like = [...UNITS.keys()].filter(
      (k) => k.toLowerCase() === name.toLowerCase(),
    );
    throw new UnitError(
      `no unit "${name}"${like.length > 0 ? `; did you mean "${like[0]}"?` : ""}; units include 'F', 'C', 'K', 'm', 'km', 'mi', 'ft', 'kg', 'lb', 'day', 'year', 'km/h', 'mph', 'J', 'kWh', 'W', 'atm', 'L' and 'acre'`,
    );
  }
  return unit;
}

/** A value in one unit, in another of the same dimension. */
export function convertUnits(v: number, from: string, to: string): number {
  const a = unitOf(from);
  const b = unitOf(to);
  if (a.dimension !== b.dimension) {
    throw new UnitError(
      `cannot convert "${from}", a ${a.dimension}, to "${to}", a ${b.dimension}`,
    );
  }
  const base = v * a.scale + (a.offset ?? 0);
  return (base - (b.offset ?? 0)) / b.scale;
}

/** How a unit is written after a number: "°F" for 'F'. */
export function unitSymbol(name: string): string {
  return unitOf(name).symbol;
}

/**
 * A number for a readout: to `digits` places, or, without them, to
 * three significant figures, and never "-0".
 */
export function readout(v: number, digits?: number): string {
  const text =
    digits === undefined
      ? String(Number(v.toPrecision(3)))
      : v.toFixed(Math.max(0, Math.min(20, Math.round(digits))));
  return /^-0(\.0*)?$/.test(text) ? text.replace("-", "") : text;
}

/** A value in one unit with the same in another beside it: "52 °F (11 °C)". */
export function dualUnits(
  v: number,
  from: string,
  to: string,
  digits?: number,
): string {
  const other = convertUnits(v, from, to);
  return `${readout(v, digits)} ${unitSymbol(from)} (${readout(other, digits)} ${unitSymbol(to)})`;
}
