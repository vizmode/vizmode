/**
 * The prop expression language.
 *
 * A prop may be written `{"$": "lr * 10"}` instead of a literal. Bare
 * names are params, `@id.anchor` reads another node's anchor or box, and
 * a fixed set of maths functions is available. Arithmetic works
 * elementwise on arrays, so points add and scale as vectors.
 *
 * Lists `[…]` and objects `{key: …}` are literals too, so an expression
 * can compute any JSON value a prop takes, such as a whole list of
 * emphasis marks that depends on a toggle. `@id[k]` reads the item at
 * index `k` of a layout, and `@id.line(k)` a numbered name a component
 * declares. A fractional index reads between two neighbors, so a
 * pointer driven by an animated param glides from one to the next.
 *
 * Expressions are parsed once and checked statically. A reference to an
 * unknown param or node is an error before anything is evaluated.
 */

import { formatColor, lerpColor, parseColor } from "./color.ts";
import { FormatError, formatAs, numberFormat } from "./format.ts";
import type { SeriesOptions } from "./interp.ts";
import { readSeries, seriesProblem } from "./interp.ts";
import {
  NumberError,
  chebyshevPsi,
  isPrime,
  logIntegral,
  mangoldt,
  primePi,
  zeta,
} from "./numbers.ts";
import { SoundError } from "./sound.ts";
import {
  chordOf,
  circleKey,
  nameOf,
  scaleOf,
  signatureOf,
  transposeName,
} from "./theory.ts";
import { UnitError, convertUnits, dualUnits } from "./units.ts";
import * as Kit from "./kit.ts";
import type { Ease } from "./beat.ts";
import * as libm from "./libm.ts";

/** The easings a window() takes, the beat's own. */
const EASES: readonly Ease[] = ["smooth", "linear", "in", "out", "snap"];

export type Value =
  | number
  | string
  | boolean
  | readonly Value[]
  | { readonly [key: string]: Value };

/** Narrows a value to a list, keeping its element type. */
export function isList(v: Value): v is readonly Value[] {
  return Array.isArray(v);
}

/** Narrows a value to what an object literal gives. */
export function isRecord(v: Value): v is { readonly [key: string]: Value } {
  return typeof v === "object" && !Array.isArray(v);
}

export type Expr =
  | { readonly kind: "num"; readonly value: number }
  | { readonly kind: "str"; readonly value: string }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "param"; readonly name: string }
  | {
      readonly kind: "ref";
      readonly node: string;
      /** `@mem[pc]`: the layout's item at this index. */
      readonly item?: Expr;
      /** `@code.line(pt)`: a numbered name, by its number. */
      readonly call?: { readonly name: string; readonly arg: Expr };
      readonly path: readonly string[];
    }
  | { readonly kind: "list"; readonly items: readonly Expr[] }
  | {
      readonly kind: "object";
      readonly entries: readonly (readonly [string, Expr])[];
    }
  | { readonly kind: "unary"; readonly op: string; readonly arg: Expr }
  | {
      readonly kind: "binary";
      readonly op: string;
      readonly left: Expr;
      readonly right: Expr;
    }
  | {
      readonly kind: "cond";
      readonly test: Expr;
      readonly then: Expr;
      readonly else: Expr;
    }
  | {
      readonly kind: "call";
      readonly fn: string;
      readonly args: readonly Expr[];
    }
  | { readonly kind: "member"; readonly object: Expr; readonly name: string }
  | { readonly kind: "index"; readonly object: Expr; readonly index: Expr };

/** A parse or evaluation failure, with the column it happened at. */
export class ExprError extends Error {
  readonly column: number | undefined;

  constructor(message: string, column?: number) {
    super(message);
    this.name = "ExprError";
    this.column = column;
  }
}

const CONSTANTS: Readonly<Record<string, number>> = {
  PI: Math.PI,
  TAU: 2 * Math.PI,
  E: Math.E,
  Infinity,
};

const BOOLEANS: Readonly<Record<string, boolean>> = {
  true: true,
  false: false,
};

type Fn = (...args: Value[]) => Value;

/**
 * A truth as a number: a comparison counts as 1 or 0 in arithmetic and
 * math, as the manual says ("(x > 1) * (y < 2)"), and stays true or
 * false where it stands alone, for a prop that takes either.
 */
const counted = (v: Value): Value => (typeof v === "boolean" ? (v ? 1 : 0) : v);

const num = (raw: Value, fn: string): number => {
  const v = counted(raw);
  if (typeof v !== "number") {
    throw new ExprError(`${fn}() expects a number, got ${describe(v)}`);
  }
  return v;
};

const vec = (v: Value, fn: string): readonly number[] => {
  if (!isList(v) || !v.every((x) => typeof x === "number")) {
    throw new ExprError(
      `${fn}() expects a point like [x, y], got ${describe(v)}`,
    );
  }
  return v;
};

const str = (v: Value, fn: string): string => {
  if (typeof v !== "string") {
    throw new ExprError(
      `${fn}() expects a note name in quotes, such as 'G' or 'C4', got ${describe(v)}`,
    );
  }
  return v;
};

/** A mode argument, "major" when left out. */
const optionalMode = (v: Value | undefined, fn: string): string => {
  if (v === undefined) {
    return "major";
  }
  if (typeof v !== "string") {
    throw new ExprError(
      `${fn}() takes the mode in quotes, such as 'minor', got ${describe(v)}`,
    );
  }
  return v;
};

/** A unit function, with its refusals as expression errors. */
const units = <T extends Value>(fn: string, f: () => T): T => {
  try {
    return f();
  } catch (err) {
    throw err instanceof UnitError
      ? new ExprError(`${fn}(): ${err.message}`)
      : err;
  }
};

/** A unit's name, in quotes. */
const unitName = (v: Value, fn: string): string => {
  if (typeof v !== "string") {
    throw new ExprError(
      `${fn}() takes units in quotes, such as 'F' and 'C', got ${describe(v)}`,
    );
  }
  return v;
};

const INTERP_USAGE =
  "interp(points, x) takes a list of [x, y] points and an x, such as interp([[0, 59], [7, 0], [365, -100]], d); interp(x, xs, ys) takes an x, a list of xs and a list of ys, as numpy's does; either may end with {xLog: true} to read the series as a log x axis draws it";

/**
 * interp(points, x) or interp(x, xs, ys), the second as numpy writes
 * it, with options {xLog, yLog} last to read the series as a Plot on
 * those axes draws it. Past either end it holds the end's value.
 */
function interp(args: readonly Value[]): number {
  const pair = (v: Value): readonly [number, number] => {
    if (
      !isList(v) ||
      v.length !== 2 ||
      typeof v[0] !== "number" ||
      typeof v[1] !== "number"
    ) {
      throw new ExprError(`${INTERP_USAGE}; a point is ${describe(v)}`);
    }
    return [v[0], v[1]];
  };
  const numbers = (v: Value | undefined, which: string): readonly number[] => {
    if (
      v === undefined ||
      !isList(v) ||
      !v.every((n) => typeof n === "number")
    ) {
      throw new ExprError(
        `${INTERP_USAGE}; its ${which} is ${v === undefined ? "missing" : describe(v)}`,
      );
    }
    return v;
  };
  let points: (readonly [number, number])[];
  let x: Value | undefined;
  let rest: readonly Value[];
  if (args[0] !== undefined && isList(args[0])) {
    points = args[0].map(pair);
    x = args[1];
    rest = args.slice(2);
  } else {
    x = args[0];
    const xs = numbers(args[1], "list of xs");
    const ys = numbers(args[2], "list of ys");
    if (xs.length !== ys.length) {
      throw new ExprError(
        `interp(x, xs, ys) has ${xs.length} xs and ${ys.length} ys; give one y for each x`,
      );
    }
    points = xs.map((v, i) => [v, ys[i]!]);
    rest = args.slice(3);
  }
  if (typeof x !== "number") {
    throw new ExprError(
      `${INTERP_USAGE}; its x is ${x === undefined ? "missing" : describe(x)}`,
    );
  }
  const given = rest[0];
  if (rest.length > 1 || (given !== undefined && !isRecord(given))) {
    throw new ExprError(
      `${INTERP_USAGE}; the last may only be options such as {xLog: true}, not ${describe(rest.at(-1)!)}`,
    );
  }
  const options: SeriesOptions = {
    xLog: given?.xLog === true,
    yLog: given?.yLog === true,
    beyond: "hold",
  };
  const problem = seriesProblem(points, options);
  if (problem !== null) {
    throw new ExprError(`interp(): ${problem}`);
  }
  if (options.xLog === true && x <= 0) {
    throw new ExprError(
      `interp(): on a log x axis x must be above 0, and it is ${formatNumber(x)}`,
    );
  }
  return readSeries(points, x, options);
}

/** A theory function, with its refusals as expression errors. */
const theory = <T extends Value>(fn: string, f: () => T): T => {
  try {
    return f();
  } catch (err) {
    throw err instanceof SoundError
      ? new ExprError(`${fn}(): ${err.message}`)
      : err;
  }
};

const unary =
  (fn: string, f: (x: number) => number): Fn =>
  (x) =>
    mapNumeric(x, (n) => f(n), fn);

/** A function of numbers.ts, with its refusals as expression errors. */
const special =
  (fn: string, f: (x: number) => number): Fn =>
  (x) => {
    try {
      return mapNumeric(x, f, fn);
    } catch (err) {
      throw err instanceof NumberError ? new ExprError(err.message) : err;
    }
  };

const FUNCTIONS: Readonly<Record<string, Fn>> = {
  sin: unary("sin", libm.sin),
  cos: unary("cos", libm.cos),
  tan: unary("tan", libm.tan),
  asin: unary("asin", libm.asin),
  acos: unary("acos", libm.acos),
  atan: unary("atan", libm.atan),
  sqrt: unary("sqrt", Math.sqrt),
  abs: unary("abs", Math.abs),
  exp: unary("exp", libm.exp),
  log: unary("log", libm.log),
  log10: unary("log10", libm.log10),
  floor: unary("floor", Math.floor),
  ceil: unary("ceil", Math.ceil),
  round: unary("round", Math.round),
  sign: unary("sign", Math.sign),
  deg: unary("deg", (r) => (r * 180) / Math.PI),
  rad: unary("rad", (d) => (d * Math.PI) / 180),
  atan2: (y, x) => libm.atan2(num(y, "atan2"), num(x, "atan2")),
  pow: (a, b) => libm.pow(num(a, "pow"), num(b, "pow")),
  min: (...a) => Math.min(...a.map((v) => num(v, "min"))),
  max: (...a) => Math.max(...a.map((v) => num(v, "max"))),
  // The component kit's (kit.ts), 0..1 unless given bounds: a bound
  // left out goes to it as undefined, which takes its default.
  clamp: (x, lo, hi) =>
    Kit.clamp(
      num(x, "clamp"),
      lo === undefined ? undefined : num(lo, "clamp"),
      hi === undefined ? undefined : num(hi, "clamp"),
    ),
  lerp: (a, b, t) => {
    const tt = num(t, "lerp");
    return combine(a, b, (p, q) => p + (q - p) * tt, "lerp");
  },
  // The component kit's timing functions (kit.ts), the same here, so a
  // phase is computed alike in a component and in a prop.
  smoothstep: (t) => Kit.smoothstep(num(t, "smoothstep")),
  remap: (x, a0, a1, b0, b1) =>
    Kit.remap(
      num(x, "remap"),
      num(a0, "remap"),
      num(a1, "remap"),
      b0 === undefined ? 0 : num(b0, "remap"),
      b1 === undefined ? 1 : num(b1, "remap"),
    ),
  window: (phase, a, b, easing) => {
    const kind = easing === undefined ? "smooth" : textOf(easing);
    if (!(EASES as readonly string[]).includes(kind)) {
      throw new ExprError(
        `window(phase, a, b, ease)'s ease is one of ${EASES.map((e) => `'${e}'`).join(", ")}; got '${kind}'`,
      );
    }
    return Kit.window(
      num(phase, "window"),
      num(a, "window"),
      num(b, "window"),
      kind as Ease,
    );
  },
  between: (s, a, b, fade) =>
    Kit.between(
      num(s, "between"),
      num(a, "between"),
      num(b, "between"),
      fade === undefined ? 0.05 : num(fade, "between"),
    ),
  wrap: (x, period) =>
    Kit.wrap(num(x, "wrap"), period === undefined ? 1 : num(period, "wrap")),
  triangle: (phase) => Kit.triangle(num(phase, "triangle")),
  square: (phase, duty) =>
    Kit.square(
      num(phase, "square"),
      duty === undefined ? 0.5 : num(duty, "square"),
    ),
  len: (v) => Math.hypot(...vec(v, "len")),
  dist: (a, b) => {
    const p = vec(a, "dist");
    const q = vec(b, "dist");
    return Math.hypot(...p.map((x, i) => x - (q[i] ?? 0)));
  },
  dot: (a, b) => {
    const p = vec(a, "dot");
    const q = vec(b, "dot");
    return p.reduce((s, x, i) => s + x * (q[i] ?? 0), 0);
  },
  norm: (v) => {
    const p = vec(v, "norm");
    const l = Math.hypot(...p) || 1;
    return p.map((x) => x / l);
  },
  polar: (r, a) => {
    const rr = num(r, "polar");
    const aa = num(a, "polar");
    return [rr * libm.cos(aa), rr * libm.sin(aa)];
  },
  // A complex number is a point [re, im], as a parametric curve takes
  // one, so zeta([0.5, t]) traces the image of the critical line.
  zeta: (s) => {
    if (typeof s === "number") {
      return zeta([s, 0])[0];
    }
    const p = vec(s, "zeta");
    if (p.length !== 2) {
      throw new ExprError(
        `zeta() takes a number, or a complex number as a point [re, im], got ${describe(s)}`,
      );
    }
    return zeta([p[0]!, p[1]!]);
  },
  primepi: special("primepi", primePi),
  psi: special("psi", chebyshevPsi),
  mangoldt: special("mangoldt", mangoldt),
  isprime: special("isprime", isPrime),
  li: unary("li", logIntegral),
  // Music theory, spelled as a musician spells it (theory.ts): names
  // with an octave give notes to play, names without give pitch
  // classes to light.
  scale: (tonic, mode) =>
    theory("scale", () =>
      scaleOf(str(tonic, "scale"), optionalMode(mode, "scale")).map(nameOf),
    ),
  chord: (numeral, key, mode) =>
    theory("chord", () =>
      chordOf(
        str(numeral, "chord"),
        str(key, "chord"),
        optionalMode(mode, "chord"),
      ).map(nameOf),
    ),
  transpose: (note, by) =>
    theory("transpose", () => {
      const n = num(by, "transpose");
      return isList(note)
        ? note.map((x) => transposeName(str(x, "transpose"), n))
        : transposeName(str(note, "transpose"), n);
    }),
  circle: (n) => circleKey(num(n, "circle")),
  signature: (tonic, mode) =>
    theory("signature", () =>
      signatureOf(str(tonic, "signature"), optionalMode(mode, "signature")),
    ),
  str: (v) => textOf(v),
  interp: (...args) => interp(args),
  convert: (v, from, to) =>
    units("convert", () =>
      convertUnits(
        num(v, "convert"),
        unitName(from, "convert"),
        unitName(to, "convert"),
      ),
    ),
  dual: (v, from, to, digits) =>
    units("dual", () =>
      dualUnits(
        num(v, "dual"),
        unitName(from, "dual"),
        unitName(to, "dual"),
        digits === undefined ? undefined : num(digits, "dual"),
      ),
    ),
  // A value that rounds to zero reads "0", never "-0": -0.3 to no
  // places is nothing, not a negative nothing.
  fixed: (v, d) => {
    const text = num(v, "fixed").toFixed(num(d, "fixed"));
    return /^-0(\.0*)?$/.test(text) ? text.slice(1) : text;
  },
  // As Intl.NumberFormat writes it for "en-US" (format.ts), the same in
  // every viewer and on the server.
  format: (v, options) => {
    if (typeof counted(v) !== "number") {
      throw new ExprError(
        `format(x, options) writes one number, such as format(balance, {style: 'currency', digits: 0}); its x is ${describe(v)}`,
      );
    }
    try {
      return formatAs(
        num(v, "format"),
        numberFormat(options === undefined ? {} : options),
      );
    } catch (err) {
      throw err instanceof FormatError
        ? new ExprError(`format(): ${err.message}`)
        : err;
    }
  },
  // Mixed in Oklab, as a set between two colors blends, so a mix
  // through the middle keeps its lightness rather than going muddy. The
  // amount is clamped, because a param driving it often runs past the
  // range the author had in mind.
  mix: (a, b, t) => {
    const color = (v: Value, which: string) => {
      if (typeof v !== "string") {
        throw new ExprError(
          `mix(a, b, t) takes two colors and a number from 0 to 1; its ${which} is ${describe(v)}, not a color`,
        );
      }
      try {
        return parseColor(v);
      } catch (err) {
        throw new ExprError(
          `mix(): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    };
    const amount = Math.min(1, Math.max(0, num(t, "mix")));
    return formatColor(
      lerpColor(color(a, "first"), color(b, "second"), amount),
    );
  },
};

/**
 * Reads between two neighbors of a numbered sequence, as `@mem[2.5]`
 * reads halfway between items 2 and 3: numbers and points interpolate,
 * and a whole index reads its own without any arithmetic, so it stays
 * exact.
 */
export function between(
  index: number,
  read: (k: number) => Value,
  what: string,
): Value {
  const lo = Math.floor(index + 1e-9);
  const t = index - lo;
  if (t < 1e-9) {
    return read(lo);
  }
  const a = read(lo);
  const b = read(lo + 1);
  try {
    return combine(a, b, (p, q) => p + (q - p) * t, what);
  } catch {
    throw new ExprError(
      `${what} reads between ${describe(a)} and ${describe(b)}, which do not blend; give it a whole number`,
    );
  }
}

/**
 * Formats a number for display,
 * without float noise such as 0.30000000000000004.
 */
export function formatNumber(v: number): string {
  return String(Number(v.toPrecision(6)));
}

/**
 * A value as text joined into a label: numbers without float noise, a
 * list's items joined by commas as JavaScript joins them, an object
 * written out.
 */
function textOf(v: Value): string {
  if (typeof v === "number") {
    return formatNumber(v);
  }
  if (typeof v === "string") {
    return v;
  }
  if (isList(v)) {
    return v.map(textOf).join(",");
  }
  if (isRecord(v)) {
    return describe(v);
  }
  return String(v);
}

export function describe(v: Value): string {
  if (isList(v)) {
    return `[${v.map(describe).join(", ")}]`;
  }
  if (isRecord(v)) {
    return `{${Object.entries(v)
      .map(([k, x]) => `${k}: ${describe(x)}`)
      .join(", ")}}`;
  }
  return typeof v === "string" ? JSON.stringify(v) : String(v);
}

function mapNumeric(raw: Value, f: (n: number) => number, op: string): Value {
  const v = counted(raw);
  if (typeof v === "number") {
    return f(v);
  }
  if (isList(v)) {
    return v.map((x: Value) => mapNumeric(x, f, op));
  }
  throw new ExprError(
    `"${op}" needs a number or a list of numbers, got ${describe(v)}`,
  );
}

/** Applies a numeric operation elementwise, broadcasting scalars. */
function combine(
  left: Value,
  right: Value,
  f: (p: number, q: number) => number,
  op: string,
): Value {
  const a = counted(left);
  const b = counted(right);
  if (typeof a === "number" && typeof b === "number") {
    return f(a, b);
  }
  if (isList(a) && isList(b)) {
    if (a.length !== b.length) {
      throw new ExprError(
        `"${op}" combines lists of different lengths (${a.length} and ${b.length})`,
      );
    }
    return a.map((x: Value, i) => combine(x, b[i]!, f, op));
  }
  if (isList(a) && typeof b === "number") {
    return a.map((x: Value) => combine(x, b, f, op));
  }
  if (typeof a === "number" && isList(b)) {
    return b.map((x: Value) => combine(a, x, f, op));
  }
  throw new ExprError(
    `"${op}" cannot combine ${describe(a)} and ${describe(b)}`,
  );
}

// ----- Parsing --------------------------------------------------------------

interface Token {
  readonly type: "num" | "str" | "name" | "ref" | "op" | "end";
  readonly text: string;
  readonly col: number;
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  const re =
    /\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(@[A-Za-z_][\w-]*)|([A-Za-z_]\w*)|(<=|>=|==|!=|&&|\|\||[-+*/%^()[\]{},.?:<>!]))/y;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) {
      break;
    }
    re.lastIndex = pos;
    const m = re.exec(src);
    if (m === null) {
      const col =
        pos + (src.slice(pos).length - src.slice(pos).trimStart().length);
      throw new ExprError(`unexpected "${src[col]}"`, col + 1);
    }
    const col = m.index + (m[0].length - m[0].trimStart().length) + 1;
    if (m[1] !== undefined) {
      tokens.push({ type: "num", text: m[1], col });
    } else if (m[2] !== undefined) {
      tokens.push({ type: "str", text: m[2], col });
    } else if (m[3] !== undefined) {
      tokens.push({ type: "ref", text: m[3].slice(1), col });
    } else if (m[4] !== undefined) {
      tokens.push({ type: "name", text: m[4], col });
    } else {
      tokens.push({ type: "op", text: m[5]!, col });
    }
    pos = re.lastIndex;
  }
  tokens.push({ type: "end", text: "", col: src.length + 1 });
  return tokens;
}

/**
 * Parses an expression.
 * Throws {@link ExprError} with a column on bad input.
 */
export function parse(src: string): Expr {
  const tokens = tokenize(src);
  let i = 0;
  const peek = () => tokens[i]!;
  const next = () => tokens[i++]!;
  const isOp = (text: string) => peek().type === "op" && peek().text === text;
  const expect = (text: string) => {
    const t = next();
    if (t.type !== "op" || t.text !== text) {
      throw new ExprError(
        t.type === "end"
          ? `expected "${text}" before the end`
          : `expected "${text}", found "${t.text}"`,
        t.col,
      );
    }
  };

  const ternary = (): Expr => {
    const test = or();
    if (isOp("?")) {
      next();
      const then = ternary();
      expect(":");
      return { kind: "cond", test, then, else: ternary() };
    }
    return test;
  };
  const binaryLevel = (ops: readonly string[], sub: () => Expr) => (): Expr => {
    let left = sub();
    while (peek().type === "op" && ops.includes(peek().text)) {
      const op = next().text;
      left = { kind: "binary", op, left, right: sub() };
    }
    return left;
  };
  const unaryExpr = (): Expr => {
    if (isOp("-") || isOp("!") || isOp("+")) {
      const op = next().text;
      const arg = unaryExpr();
      return op === "+" ? arg : { kind: "unary", op, arg };
    }
    return power();
  };
  const power = (): Expr => {
    const base = postfix();
    if (isOp("^")) {
      next();
      // Right-associative, and binds tighter than a unary minus on its left.
      return { kind: "binary", op: "^", left: base, right: unaryExpr() };
    }
    return base;
  };
  const mul = binaryLevel(["*", "/", "%"], unaryExpr);
  const add = binaryLevel(["+", "-"], mul);
  const cmp = binaryLevel(["<", "<=", ">", ">=", "==", "!="], add);
  const and = binaryLevel(["&&"], cmp);
  const or = binaryLevel(["||"], and);

  const list = (close: string): Expr[] => {
    const items: Expr[] = [];
    if (!isOp(close)) {
      items.push(ternary());
      while (isOp(",")) {
        next();
        items.push(ternary());
      }
    }
    expect(close);
    return items;
  };

  // {lines: 5, style: "squiggle"}: keys are names, or quoted strings for
  // any other key, as in JavaScript.
  const object = (): Expr => {
    const entries: [string, Expr][] = [];
    // At the end, "}" is what is missing, which expect says below.
    while (!isOp("}") && peek().type !== "end") {
      if (entries.length > 0) {
        expect(",");
      }
      const key = next();
      if (key.type !== "name" && key.type !== "str") {
        throw new ExprError(
          key.type === "end"
            ? `expected a key before the end`
            : `expected a key, such as {lines: 5}, found "${key.text}"`,
          key.col,
        );
      }
      const name =
        key.type === "str"
          ? key.text.slice(1, -1).replace(/\\(.)/g, "$1")
          : key.text;
      if (entries.some(([k]) => k === name)) {
        throw new ExprError(`the key "${name}" is given twice`, key.col);
      }
      expect(":");
      entries.push([name, ternary()]);
    }
    expect("}");
    return { kind: "object", entries };
  };

  const postfix = (): Expr => {
    let e = primary();
    while (true) {
      if (isOp(".")) {
        next();
        const t = next();
        if (t.type !== "name") {
          throw new ExprError(`expected a name after "."`, t.col);
        }
        e = { kind: "member", object: e, name: t.text };
      } else if (isOp("[")) {
        next();
        const index = ternary();
        expect("]");
        e = { kind: "index", object: e, index };
      } else {
        return e;
      }
    }
  };

  const primary = (): Expr => {
    const t = next();
    switch (t.type) {
      case "num":
        return { kind: "num", value: Number(t.text) };
      case "str":
        // A backslash escapes only a backslash or a quote: before
        // anything else it stays, so TeX in a string keeps its commands
        // ('\frac' is \frac, as '\\frac' is).
        return {
          kind: "str",
          value: t.text.slice(1, -1).replace(/\\([\\'"])/g, "$1"),
        };
      case "ref": {
        // `[` straight after the id indexes a layout's items; one after
        // a name, as in @a.top[0], indexes the point read, as before.
        let item: Expr | undefined;
        if (isOp("[")) {
          next();
          item = ternary();
          expect("]");
        }
        let call: { name: string; arg: Expr } | undefined;
        const path: string[] = [];
        while (isOp(".") && tokens[i + 1]?.type === "name") {
          next();
          const name = next();
          if (isOp("(")) {
            if (call !== undefined || path.length > 0) {
              throw new ExprError(
                `only the first name after @${t.text} may take a number, as in @${t.text}.${name.text}(k)`,
                name.col,
              );
            }
            next();
            const args = list(")");
            if (args.length !== 1) {
              throw new ExprError(
                `@${t.text}.${name.text}(…) takes one number, the one to read, as in @${t.text}.${name.text}(3)`,
                name.col,
              );
            }
            call = { name: name.text, arg: args[0]! };
          } else {
            path.push(name.text);
          }
        }
        return {
          kind: "ref",
          node: t.text,
          ...(item === undefined ? {} : { item }),
          ...(call === undefined ? {} : { call }),
          path,
        };
      }
      case "name": {
        if (isOp("(")) {
          next();
          if (t.text === "edge") {
            return edgeCall(list(")"), t.col);
          }
          if (FUNCTIONS[t.text] === undefined) {
            throw new ExprError(
              `unknown function "${t.text}"; available: ${[...Object.keys(FUNCTIONS), "edge"].join(", ")}`,
              t.col,
            );
          }
          return { kind: "call", fn: t.text, args: list(")") };
        }
        if (t.text in CONSTANTS) {
          return { kind: "num", value: CONSTANTS[t.text]! };
        }
        if (t.text in BOOLEANS) {
          return { kind: "bool", value: BOOLEANS[t.text]! };
        }
        return { kind: "param", name: t.text };
      }
      case "op":
        if (t.text === "(") {
          const e = ternary();
          expect(")");
          return e;
        }
        if (t.text === "[") {
          return { kind: "list", items: list("]") };
        }
        if (t.text === "{") {
          return object();
        }
        throw new ExprError(`unexpected "${t.text}"`, t.col);
      case "end":
        throw new ExprError("expression ends too early", t.col);
    }
  };

  const e = ternary();
  if (peek().type !== "end") {
    throw new ExprError(`unexpected "${peek().text}"`, peek().col);
  }
  return e;
}

/**
 * `edge(@node, toward)`: the point on a node's drawn outline, or a
 * part's ("@cell.nucleus"), on the line from its middle toward a point
 * or a direction in degrees. It reads the node's drawing rather than a
 * value, so its first argument must name the node itself, and that is
 * checked as it is parsed.
 */
function edgeCall(args: Expr[], col: number): Expr {
  const [of] = args;
  if (args.length !== 2) {
    throw new ExprError(
      `edge() takes a node and a point or a direction in degrees, such as edge(@shell, @label.left) or edge(@ring, 30); got ${args.length} argument${args.length === 1 ? "" : "s"}`,
      col,
    );
  }
  if (of?.kind !== "ref" || of.path.length > 1) {
    throw new ExprError(
      `edge() takes a node or a part of one first, such as @shell or @cell.nucleus, not a point or a value`,
      col,
    );
  }
  return { kind: "call", fn: "edge", args };
}

/** The params and node references an expression reads. */
export interface Dependencies {
  readonly params: ReadonlySet<string>;
  readonly nodes: ReadonlySet<string>;
  /**
   * The names it reads inside nodes, "nucleus.pore" for @nucleus.pore
   * and @nucleus.pore.top alike.
   */
  readonly names: ReadonlySet<string>;
  /**
   * The names it reads inside a layout's items, whichever item an index
   * picks: "mem.label" for @mem[pc].label. Only the evaluator knows the
   * items, so it resolves these.
   */
  readonly itemNames: ReadonlySet<string>;
}

export function dependencies(e: Expr): Dependencies {
  const params = new Set<string>();
  const nodes = new Set<string>();
  const names = new Set<string>();
  const itemNames = new Set<string>();
  const walk = (x: Expr): void => {
    switch (x.kind) {
      case "param":
        params.add(x.name);
        break;
      case "ref":
        nodes.add(x.node);
        if (x.item !== undefined) {
          walk(x.item);
        }
        if (x.call !== undefined) {
          // A numbered name is found when it is read; it names nothing
          // that must be measured beforehand.
          walk(x.call.arg);
        } else if (x.path.length > 0) {
          (x.item === undefined ? names : itemNames).add(
            `${x.node}.${x.path[0]!}`,
          );
        }
        break;
      case "list":
        x.items.forEach(walk);
        break;
      case "object":
        x.entries.forEach(([, v]) => walk(v));
        break;
      case "unary":
        walk(x.arg);
        break;
      case "binary":
        walk(x.left);
        walk(x.right);
        break;
      case "cond":
        walk(x.test);
        walk(x.then);
        walk(x.else);
        break;
      case "call":
        x.args.forEach(walk);
        break;
      case "member":
        walk(x.object);
        break;
      case "index":
        walk(x.object);
        walk(x.index);
        break;
      case "num":
      case "str":
      case "bool":
        break;
    }
  };
  walk(e);
  return { params, nodes, names, itemNames };
}

/** The functions whose result is text, or holds text. */
const TEXT_FUNCTIONS: ReadonlySet<string> = new Set([
  "scale",
  "chord",
  "transpose",
  "circle",
  "signature",
  "str",
  "fixed",
  "format",
  "mix",
]);

/**
 * Whether an expression could give text, read before it is evaluated:
 * whether it holds a quoted string, calls a function that gives text,
 * or reads a param that may, as a derived color does; `param` answers
 * that for a param, under a key or anywhere. A prop that names nodes
 * must not compute a name, since the names are read before any
 * expression is, and this finds one on every branch, not only on the
 * branch the params take now. With `key`, only text under that key of
 * the objects it gives counts: a computed list of labels names nodes
 * in its "to", not in its "text".
 */
export function mayGiveText(
  e: Expr,
  param: (name: string, key: string | undefined) => boolean,
  key?: string,
): boolean {
  const walk = (x: Expr, all: boolean): boolean => {
    switch (x.kind) {
      case "str":
        return all;
      case "param":
        return param(x.name, all ? undefined : key);
      case "call":
        return all && TEXT_FUNCTIONS.has(x.fn);
      case "list":
        return x.items.some((i) => walk(i, all));
      case "object":
        return x.entries.some(([k, v]) => walk(v, all || k === key));
      case "binary":
        // A comparison gives true or false, whatever it compares; the
        // others may give either side, or text joined by "+".
        return TESTS.has(x.op) && x.op !== "&&" && x.op !== "||"
          ? false
          : walk(x.left, all) || walk(x.right, all);
      case "cond":
        return walk(x.then, all) || walk(x.else, all);
      case "member":
      case "index":
        return walk(x.object, all);
      case "unary":
      case "ref":
      case "num":
      case "bool":
        return false;
    }
  };
  return walk(e, key === undefined);
}

/**
 * Whether a value holds text: anywhere, or with `key`, only under that
 * key of the objects in it.
 */
export function valueGivesText(
  v: Value | undefined,
  key: string | undefined,
): boolean {
  const holds = (x: Value | undefined, all: boolean): boolean =>
    typeof x === "string"
      ? all
      : typeof x === "object" &&
        Object.entries(x).some(([k, y]) =>
          holds(y, all || (!Array.isArray(x) && k === key)),
        );
  return holds(v, key === undefined);
}

// ----- Evaluation -----------------------------------------------------------

/** Where a reference points before its path: an item, a numbered name. */
export interface RefIndex {
  /** `@mem[pc]`: the index, which may fall between two items. */
  readonly item?: number;
  /** `@code.line(pt)`: the name and its number, which may fall between. */
  readonly call?: { readonly name: string; readonly arg: number };
}

export interface Env {
  /** A param's current value, or undefined when no such param exists. */
  param(name: string): Value | undefined;
  /**
   * Reads `@node.path`, or with `at`, `@node[k].path` or
   * `@node.name(k).path`. Throws an {@link ExprError} naming what is
   * missing.
   */
  ref(node: string, path: readonly string[], at?: RefIndex): Value;
  /**
   * `edge(@node.path, toward)`: where the outline of what the node, or
   * the part of it a one-name path names, draws meets the line from its
   * middle toward a point, or in a direction given in degrees. Absent
   * where no drawing is at hand, as in a Plot's function.
   */
  edge?(node: string, path: readonly string[], toward: Value): Value;
}

const truthy = (v: Value): boolean =>
  typeof v === "boolean"
    ? v
    : typeof v === "number"
      ? v !== 0
      : isList(v)
        ? v.length > 0
        : isRecord(v)
          ? true
          : v !== "";

/** An index an expression gives, which must be a finite number. */
function indexOf(e: Expr, env: Env, what: string): number {
  const v = evaluate(e, env);
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ExprError(`${what} must be a number, got ${describe(v)}`);
  }
  return v;
}

export function evaluate(e: Expr, env: Env): Value {
  switch (e.kind) {
    case "num":
    case "str":
    case "bool":
      return e.value;
    case "param": {
      const v = env.param(e.name);
      if (v === undefined) {
        throw new ExprError(`unknown param "${e.name}"`);
      }
      return v;
    }
    case "ref": {
      if (e.item === undefined && e.call === undefined) {
        return env.ref(e.node, e.path);
      }
      const at: RefIndex = {
        ...(e.item === undefined
          ? {}
          : { item: indexOf(e.item, env, `the index in @${e.node}[…]`) }),
        ...(e.call === undefined
          ? {}
          : {
              call: {
                name: e.call.name,
                arg: indexOf(
                  e.call.arg,
                  env,
                  `the number in @${e.node}.${e.call.name}(…)`,
                ),
              },
            }),
      };
      return env.ref(e.node, e.path, at);
    }
    case "list":
      return e.items.map((x) => evaluate(x, env));
    case "object":
      // Defined rather than assigned, so a key such as "__proto__" is a
      // key like any other.
      return Object.fromEntries(
        e.entries.map(([k, x]) => [k, evaluate(x, env)]),
      ) as Record<string, Value>;
    case "unary": {
      const v = evaluate(e.arg, env);
      return e.op === "!" ? !truthy(v) : mapNumeric(v, (n) => -n, "-");
    }
    case "binary": {
      if (e.op === "&&") {
        const l = evaluate(e.left, env);
        return truthy(l) ? evaluate(e.right, env) : l;
      }
      if (e.op === "||") {
        const l = evaluate(e.left, env);
        return truthy(l) ? l : evaluate(e.right, env);
      }
      const l = evaluate(e.left, env);
      const r = evaluate(e.right, env);
      switch (e.op) {
        case "+":
          if (typeof l === "string" || typeof r === "string") {
            return `${textOf(l)}${textOf(r)}`;
          }
          return combine(l, r, (p, q) => p + q, "+");
        case "-":
          return combine(l, r, (p, q) => p - q, "-");
        case "*":
          return combine(l, r, (p, q) => p * q, "*");
        case "/":
          return combine(l, r, (p, q) => p / q, "/");
        case "%":
          return combine(l, r, (p, q) => ((p % q) + q) % q, "%");
        case "^":
          return combine(l, r, (p, q) => libm.pow(p, q), "^");
        case "==":
          return JSON.stringify(l) === JSON.stringify(r);
        case "!=":
          return JSON.stringify(l) !== JSON.stringify(r);
        default: {
          const p = num(l, e.op);
          const q = num(r, e.op);
          return e.op === "<"
            ? p < q
            : e.op === "<="
              ? p <= q
              : e.op === ">"
                ? p > q
                : p >= q;
        }
      }
    }
    case "cond":
      return truthy(evaluate(e.test, env))
        ? evaluate(e.then, env)
        : evaluate(e.else, env);
    case "call": {
      if (e.fn === "edge") {
        const of = e.args[0]!;
        if (of.kind !== "ref" || env.edge === undefined) {
          throw new ExprError(
            "edge() reads a node's drawing, which only a node's props can",
          );
        }
        return env.edge(of.node, of.path, evaluate(e.args[1]!, env));
      }
      return FUNCTIONS[e.fn]!(...e.args.map((a) => evaluate(a, env)));
    }
    case "member": {
      const o = evaluate(e.object, env);
      if (isRecord(o) && Object.hasOwn(o, e.name)) {
        return o[e.name]!;
      }
      if (isList(o)) {
        const at =
          e.name === "x"
            ? 0
            : e.name === "y"
              ? 1
              : e.name === "length"
                ? -1
                : -2;
        if (at === -1) {
          return o.length;
        }
        if (at >= 0 && at < o.length) {
          return o[at]!;
        }
      }
      throw new ExprError(`cannot read ".${e.name}" of ${describe(o)}`);
    }
    case "index": {
      const o = evaluate(e.object, env);
      const k = evaluate(e.index, env);
      if (isList(o) && typeof k === "number") {
        const v = o[Math.floor(k)];
        if (v !== undefined) {
          return v;
        }
      }
      throw new ExprError(`cannot index ${describe(o)} with ${describe(k)}`);
    }
  }
}

const TESTS = new Set(["&&", "||", "<", "<=", ">", ">=", "==", "!="]);

/**
 * Numbers equal as `evaluate` compares them, as JSON, where every
 * number that is not finite is null, so those are all equal.
 */
function same(p: number, q: number): boolean {
  return p === q || (!Number.isFinite(p) && !Number.isFinite(q));
}

/** Math functions of numbers alone, as FUNCTIONS computes them. */
const NUMERIC: Readonly<Record<string, (...a: number[]) => number>> = {
  sin: libm.sin,
  cos: libm.cos,
  tan: libm.tan,
  asin: libm.asin,
  acos: libm.acos,
  atan: libm.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: libm.exp,
  log: libm.log,
  log10: libm.log10,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
  deg: (r) => (r * 180) / Math.PI,
  rad: (d) => (d * Math.PI) / 180,
  atan2: (y, x) => libm.atan2(y, x),
  pow: (a, b) => libm.pow(a, b),
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  clamp: (x, lo, hi) => Kit.clamp(x, lo, hi),
};

const ARITHMETIC: Readonly<Record<string, (p: number, q: number) => number>> = {
  "+": (p, q) => p + q,
  "-": (p, q) => p - q,
  "*": (p, q) => p * q,
  "/": (p, q) => p / q,
  "%": (p, q) => ((p % q) + q) % q,
  "^": (p, q) => libm.pow(p, q),
};

/**
 * An expression of numbers compiled to a function, for a formula
 * evaluated at every cell of a grid, where interpreting the tree each
 * time costs most of a frame. `variable` gives a reader for each name
 * the expression reads, or undefined for a name it cannot read as a
 * number. Only arithmetic, numeric math functions, comparisons and
 * conditionals compile, and they give exactly what `evaluate` gives;
 * anything else, a list, a string, an anchor, a comparison used as a
 * number, gives undefined, and the caller interprets instead, which
 * also words any error.
 */
export function compileNumeric(
  e: Expr,
  variable: (name: string) => (() => number) | undefined,
): (() => number) | undefined {
  const number = (e: Expr): (() => number) | undefined => {
    switch (e.kind) {
      case "num": {
        const v = e.value;
        return () => v;
      }
      case "param":
        return variable(e.name);
      case "unary": {
        if (e.op !== "-") {
          return undefined;
        }
        const a = number(e.arg);
        return a === undefined ? undefined : () => -a();
      }
      case "binary": {
        const f = ARITHMETIC[e.op];
        const l = number(e.left);
        const r = number(e.right);
        if (f === undefined || l === undefined || r === undefined) {
          return undefined;
        }
        return () => f(l(), r());
      }
      case "cond": {
        const test = truth(e.test);
        const a = number(e.then);
        const b = number(e.else);
        if (test === undefined || a === undefined || b === undefined) {
          return undefined;
        }
        return () => (test() ? a() : b());
      }
      case "call": {
        const f = Object.hasOwn(NUMERIC, e.fn) ? NUMERIC[e.fn] : undefined;
        const args = e.args.map(number);
        // Other counts of arguments go to `evaluate`, which says what
        // is wrong with them; min and max take any count.
        if (
          f === undefined ||
          (f.length > 0 && args.length !== f.length) ||
          args.some((a) => a === undefined)
        ) {
          return undefined;
        }
        const fs = args as (() => number)[];
        if (fs.length === 1) {
          const a = fs[0]!;
          return () => f(a());
        }
        if (fs.length === 2) {
          const [a, b] = fs as [() => number, () => number];
          return () => f(a(), b());
        }
        return () => f(...fs.map((a) => a()));
      }
      default:
        return undefined;
    }
  };
  // A test, giving what `truthy` makes of the expression's value:
  // comparisons of numbers, !, && and || of tests, or a number, true
  // unless 0. `a && b` is a or b, so its truth is that of both.
  const truth = (e: Expr): (() => boolean) | undefined => {
    if (e.kind === "unary" && e.op === "!") {
      const a = truth(e.arg);
      return a === undefined ? undefined : () => !a();
    }
    if (e.kind === "bool") {
      const v = e.value;
      return () => v;
    }
    if (e.kind !== "binary" || !TESTS.has(e.op)) {
      const n = number(e);
      return n === undefined ? undefined : () => n() !== 0;
    }
    if (e.op === "&&" || e.op === "||") {
      const l = truth(e.left);
      const r = truth(e.right);
      if (l === undefined || r === undefined) {
        return undefined;
      }
      return e.op === "&&" ? () => l() && r() : () => l() || r();
    }
    const l = number(e.left);
    const r = number(e.right);
    if (l === undefined || r === undefined) {
      return undefined;
    }
    switch (e.op) {
      case "<":
        return () => l() < r();
      case "<=":
        return () => l() <= r();
      case ">":
        return () => l() > r();
      case ">=":
        return () => l() >= r();
      case "==":
        return () => same(l(), r());
      default:
        return () => !same(l(), r());
    }
  };
  return number(e);
}

/** A prop written as an expression: `{"$": "…"}`. */
export function isExpression(v: unknown): v is { readonly $: string } {
  return (
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    typeof (v as { $?: unknown }).$ === "string" &&
    Object.keys(v).length === 1
  );
}
