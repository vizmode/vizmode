/**
 * Numbers written as people read them: "$43,219", "5.0%", "1.2M".
 *
 * It writes what Intl.NumberFormat writes for "en-US", with the options
 * an author needs: a style (a plain number, money or a percentage), a
 * fixed count of digits after the point, and compact notation. It is
 * written here rather than calling Intl because the same text must come
 * out wherever a story is drawn: the viewer, the server's checks,
 * frames and videos, and an exported page in whatever browser opens
 * it. Intl's output follows the CLDR data each engine ships, which
 * changes between versions; this reads only the number's shortest
 * decimal form (Number.prototype.toString), which the language fixes.
 *
 * It differs from Intl in one way, on purpose: a negative value that
 * rounds to zero reads "0", never "-0", as fixed() reads it.
 */

import type { Value } from "./expr.ts";
import * as libm from "./libm.ts";

export type NumberStyle = "number" | "currency" | "percent";

/** How a number is written. */
export interface NumberFormat {
  readonly style: NumberStyle;
  /**
   * Digits after the point, exactly; left out, the style's own: up to 3
   * for a number, none for a percentage, the currency's for money (2
   * for dollars), and for compact notation, whole numbers past 10 and
   * 2 significant digits below.
   */
  readonly digits?: number;
  /** 43K, 1.2M, 3.4B and 5T, as Intl's "compact" notation writes them. */
  readonly compact: boolean;
  /** The currency's ISO code, "USD" unless given. */
  readonly currency: string;
}

/** A refusal of a format's options, in words for the author. */
export class FormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormatError";
  }
}

/**
 * The currencies it writes, each with its symbol and its usual digits
 * after the point, as Intl writes them for "en-US".
 */
const CURRENCIES: Readonly<
  Record<string, { readonly symbol: string; readonly digits: number }>
> = {
  USD: { symbol: "$", digits: 2 },
  EUR: { symbol: "€", digits: 2 },
  GBP: { symbol: "£", digits: 2 },
  JPY: { symbol: "¥", digits: 0 },
  CNY: { symbol: "CN¥", digits: 2 },
  INR: { symbol: "₹", digits: 2 },
  KRW: { symbol: "₩", digits: 0 },
  CAD: { symbol: "CA$", digits: 2 },
  AUD: { symbol: "A$", digits: 2 },
  MXN: { symbol: "MX$", digits: 2 },
  BRL: { symbol: "R$", digits: 2 },
  CHF: { symbol: "CHF ", digits: 2 },
};

const STYLES: readonly NumberStyle[] = ["number", "currency", "percent"];

/** The most digits after the point an author may ask for. */
const MAX_DIGITS = 20;

/** Compact notation's units, a thousand apart. */
const UNITS = ["", "K", "M", "B", "T"];

/**
 * A format's options checked, from an object such as {style: "percent",
 * digits: 1}. A currency given without a style makes it money.
 */
export function numberFormat(options: Value): NumberFormat {
  if (typeof options !== "object" || Array.isArray(options)) {
    throw new FormatError(
      `the options are an object, such as {style: "percent", digits: 1}, not ${JSON.stringify(options)}`,
    );
  }
  const o = options as { readonly [key: string]: Value };
  for (const key of Object.keys(o)) {
    if (!["style", "digits", "compact", "currency"].includes(key)) {
      throw new FormatError(unknownOption(key));
    }
  }
  const { style, digits, compact, currency } = o;
  if (
    style !== undefined &&
    (typeof style !== "string" ||
      !(STYLES as readonly string[]).includes(style))
  ) {
    throw new FormatError(
      style === "compact"
        ? `"compact" is not a style; add compact: true to any style, such as {style: "currency", compact: true} for "$43K"`
        : style === "decimal"
          ? `style is "number", not "decimal", for a plain number`
          : `style is "number", "currency" or "percent", not ${JSON.stringify(style)}`,
    );
  }
  if (
    digits !== undefined &&
    (typeof digits !== "number" ||
      !Number.isInteger(digits) ||
      digits < 0 ||
      digits > MAX_DIGITS)
  ) {
    throw new FormatError(
      `digits is how many digits follow the point, a whole number from 0 to ${MAX_DIGITS}, not ${JSON.stringify(digits)}`,
    );
  }
  if (compact !== undefined && typeof compact !== "boolean") {
    throw new FormatError(
      `compact is true or false, not ${JSON.stringify(compact)}`,
    );
  }
  let code = "USD";
  if (currency !== undefined) {
    const known = Object.keys(CURRENCIES);
    if (
      typeof currency !== "string" ||
      !known.includes(currency.toUpperCase())
    ) {
      throw new FormatError(
        `currency is one of ${known.map((c) => `"${c}"`).join(", ")}, not ${JSON.stringify(currency)}`,
      );
    }
    if (style !== undefined && style !== "currency") {
      throw new FormatError(
        `currency is for style "currency", and the style is "${style}"; leave one out`,
      );
    }
    code = currency.toUpperCase();
  }
  return {
    style:
      (style as NumberStyle | undefined) ??
      (currency === undefined ? "number" : "currency"),
    ...(digits === undefined ? {} : { digits }),
    compact: compact === true,
    currency: code,
  };
}

/** Why an option is not one, with what was likely meant. */
function unknownOption(key: string): string {
  if (key === "locale") {
    return `numbers are written as in American English, "43,219.5"; there is no "locale" option`;
  }
  if (/fractiondigits|significantdigits/i.test(key)) {
    return `"${key}" is Intl's; here digits gives the digits after the point, such as digits: 2`;
  }
  if (key === "notation") {
    return `"notation" is Intl's; here compact: true writes "43K"`;
  }
  return `"${key}" is not an option; the options are style, digits, compact and currency`;
}

/**
 * The digits after the point a control or an axis shows for a step,
 * so each value it lands on reads differently from its neighbors: as
 * many as the step needs, up to 6, scaled for a percentage. Compact
 * notation rounds as it does whatever the step, so it has none.
 */
export function stepDigits(
  step: number,
  format: NumberFormat,
): number | undefined {
  if (format.digits !== undefined || format.compact) {
    return format.digits;
  }
  return decimalsOf(format.style === "percent" ? step * 100 : step);
}

/** How many digits after the point a value needs, up to 6. */
export function decimalsOf(v: number): number {
  for (let d = 0; d < 6; d++) {
    const scaled = Math.abs(v) * libm.pow(10, d);
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9 * Math.max(1, scaled)) {
      return d;
    }
  }
  return 6;
}

/** A number written as `format` says. */
export function formatAs(x: number, format: NumberFormat): string {
  const money =
    format.style === "currency" ? CURRENCIES[format.currency]! : null;
  const prefix = money === null ? "" : money.symbol;
  const suffix = format.style === "percent" ? "%" : "";
  // Intl writes these with no space after a symbol such as "CHF ".
  if (Number.isNaN(x)) {
    return `${prefix.trimEnd()}NaN${suffix}`;
  }
  if (!Number.isFinite(x)) {
    return `${x < 0 ? "-" : ""}${prefix.trimEnd()}∞${suffix}`;
  }
  let d = decimal(Math.abs(x));
  if (format.style === "percent" && d.digits !== "") {
    d = { digits: d.digits, point: d.point + 2 };
  }
  // Compact notation rounds money as it rounds any number, "$43K".
  const fixed = format.digits ?? (format.compact ? undefined : money?.digits);
  let written: { int: string; frac: string };
  let unit = 0;
  if (format.compact) {
    // The unit by the value's size, then the next one up if rounding
    // carried it to a thousand of this one, as 999,999 reads "1M".
    const magnitude = d.digits === "" ? 0 : d.point - 1;
    unit = Math.min(UNITS.length - 1, Math.max(0, Math.floor(magnitude / 3)));
    const at = (u: number) => {
      const scaled = { digits: d.digits, point: d.point - 3 * u };
      // Without digits, whole numbers from 10 up and 2 significant
      // digits below, as Intl rounds a compact number.
      const places = fixed ?? (scaled.point >= 2 ? 0 : 2 - scaled.point);
      return write(round(scaled, places), places, fixed ?? 0);
    };
    written = at(unit);
    if (written.int.length > 3 && unit < UNITS.length - 1) {
      unit++;
      written = at(unit);
    }
  } else {
    const max = fixed ?? (format.style === "number" ? 3 : 0);
    written = write(round(d, max), max, fixed ?? 0);
  }
  const zero = /^0*$/.test(written.int + written.frac);
  const sign = x < 0 && !zero ? "-" : "";
  // Compact notation groups only from five digits, as Intl does:
  // "1200T", but "12,000T".
  const int =
    format.compact && written.int.length < 5 ? written.int : group(written.int);
  const body = written.frac === "" ? int : `${int}.${written.frac}`;
  return `${sign}${prefix}${body}${UNITS[unit]!}${suffix}`;
}

/**
 * A number at or above 0 as its digits and where the point falls in
 * them: 43.21 is {digits: "4321", point: 2}, 0.05 is {"5", -1}. Zero is
 * no digits. Read from the shortest decimal that is the number, as Intl
 * reads it, so 1.005 rounds up as it is written.
 */
function decimal(v: number): { digits: string; point: number } {
  const m = /^(\d+)(?:\.(\d+))?(?:e([-+]\d+))?$/.exec(String(v))!;
  const int = m[1]!;
  const frac = m[2] ?? "";
  const exp = Number(m[3] ?? 0);
  const all = int + frac;
  const lead = all.length - all.replace(/^0+/, "").length;
  const digits = all.slice(lead).replace(/0+$/, "");
  return { digits, point: digits === "" ? 0 : int.length + exp - lead };
}

/**
 * Rounds to `places` digits after the point, half away from zero, as
 * Intl's default rounding does.
 */
function round(
  d: { digits: string; point: number },
  places: number,
): { digits: string; point: number } {
  const keep = d.point + places;
  if (keep >= d.digits.length) {
    return d;
  }
  if (keep < 0) {
    return { digits: "", point: 0 };
  }
  const kept = Array.from(d.digits.slice(0, keep), Number);
  let point = d.point;
  if (d.digits.charCodeAt(keep) >= "5".charCodeAt(0)) {
    let i = kept.length - 1;
    while (i >= 0 && kept[i] === 9) {
      kept[i] = 0;
      i--;
    }
    if (i < 0) {
      kept.unshift(1);
      point++;
    } else {
      kept[i]!++;
    }
  }
  const digits = kept.join("").replace(/0+$/, "");
  return digits === "" ? { digits: "", point: 0 } : { digits, point };
}

/**
 * Rounded digits written out: the whole part, and after the point at
 * least `min` digits and at most `max`, the zeros past `min` dropped.
 */
function write(
  d: { digits: string; point: number },
  max: number,
  min: number,
): { int: string; frac: string } {
  const int =
    d.point <= 0 || d.digits === ""
      ? "0"
      : d.digits.slice(0, d.point).padEnd(d.point, "0");
  const after =
    d.point >= 0 ? d.digits.slice(d.point) : "0".repeat(-d.point) + d.digits;
  let frac = after.slice(0, max);
  while (frac.length > min && frac.endsWith("0")) {
    frac = frac.slice(0, -1);
  }
  return { int, frac: frac.padEnd(min, "0") };
}

/** A whole number's digits with commas between each three. */
function group(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
