/**
 * The prop expression language.
 *
 * A prop may be written `{"$": "lr * 10"}` instead of a literal. Bare
 * names are params, `@id.anchor` reads another node's anchor or box, and
 * a fixed set of maths functions is available. Arithmetic works
 * elementwise on arrays, so points add and scale as vectors.
 *
 * Expressions are parsed once and checked statically. A reference to an
 * unknown param or node is an error before anything is evaluated.
 */

export type Value = number | string | boolean | readonly Value[];

/** Narrows a value to a list, keeping its element type. */
export function isList(v: Value): v is readonly Value[] {
  return Array.isArray(v);
}

export type Expr =
  | { readonly kind: "num"; readonly value: number }
  | { readonly kind: "str"; readonly value: string }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "param"; readonly name: string }
  | {
      readonly kind: "ref";
      readonly node: string;
      readonly path: readonly string[];
    }
  | { readonly kind: "list"; readonly items: readonly Expr[] }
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
};

const BOOLEANS: Readonly<Record<string, boolean>> = {
  true: true,
  false: false,
};

type Fn = (...args: Value[]) => Value;

const num = (v: Value, fn: string): number => {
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

const unary =
  (fn: string, f: (x: number) => number): Fn =>
  (x) =>
    mapNumeric(x, (n) => f(n), fn);

const FUNCTIONS: Readonly<Record<string, Fn>> = {
  sin: unary("sin", Math.sin),
  cos: unary("cos", Math.cos),
  tan: unary("tan", Math.tan),
  asin: unary("asin", Math.asin),
  acos: unary("acos", Math.acos),
  atan: unary("atan", Math.atan),
  sqrt: unary("sqrt", Math.sqrt),
  abs: unary("abs", Math.abs),
  exp: unary("exp", Math.exp),
  log: unary("log", Math.log),
  log10: unary("log10", Math.log10),
  floor: unary("floor", Math.floor),
  ceil: unary("ceil", Math.ceil),
  round: unary("round", Math.round),
  sign: unary("sign", Math.sign),
  deg: unary("deg", (r) => (r * 180) / Math.PI),
  rad: unary("rad", (d) => (d * Math.PI) / 180),
  atan2: (y, x) => Math.atan2(num(y, "atan2"), num(x, "atan2")),
  pow: (a, b) => num(a, "pow") ** num(b, "pow"),
  min: (...a) => Math.min(...a.map((v) => num(v, "min"))),
  max: (...a) => Math.max(...a.map((v) => num(v, "max"))),
  clamp: (x, lo, hi) =>
    Math.min(num(hi, "clamp"), Math.max(num(lo, "clamp"), num(x, "clamp"))),
  lerp: (a, b, t) => {
    const tt = num(t, "lerp");
    return combine(a, b, (p, q) => p + (q - p) * tt, "lerp");
  },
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
    return [rr * Math.cos(aa), rr * Math.sin(aa)];
  },
  str: (v) => (typeof v === "number" ? formatNumber(v) : String(v)),
  fixed: (v, d) => num(v, "fixed").toFixed(num(d, "fixed")),
};

/**
 * Formats a number for display,
 * without float noise such as 0.30000000000000004.
 */
export function formatNumber(v: number): string {
  return String(Number(v.toPrecision(6)));
}

function describe(v: Value): string {
  if (isList(v)) {
    return `[${v.map(describe).join(", ")}]`;
  }
  return typeof v === "string" ? JSON.stringify(v) : String(v);
}

function mapNumeric(v: Value, f: (n: number) => number, op: string): Value {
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
  a: Value,
  b: Value,
  f: (p: number, q: number) => number,
  op: string,
): Value {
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
    /\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(@[A-Za-z_][\w-]*)|([A-Za-z_]\w*)|(<=|>=|==|!=|&&|\|\||[-+*/%^()[\],.?:<>!]))/y;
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

  const postfix = (): Expr => {
    let e = primary();
    for (;;) {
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
        return {
          kind: "str",
          value: t.text.slice(1, -1).replace(/\\(.)/g, "$1"),
        };
      case "ref": {
        const path: string[] = [];
        while (isOp(".") && tokens[i + 1]?.type === "name") {
          next();
          path.push(next().text);
        }
        return { kind: "ref", node: t.text, path };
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
}

export function dependencies(e: Expr): Dependencies {
  const params = new Set<string>();
  const nodes = new Set<string>();
  const names = new Set<string>();
  const walk = (x: Expr): void => {
    switch (x.kind) {
      case "param":
        params.add(x.name);
        break;
      case "ref":
        nodes.add(x.node);
        if (x.path.length > 0) {
          names.add(`${x.node}.${x.path[0]!}`);
        }
        break;
      case "list":
        x.items.forEach(walk);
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
  return { params, nodes, names };
}

// ----- Evaluation -----------------------------------------------------------

export interface Env {
  /** A param's current value, or undefined when no such param exists. */
  param(name: string): Value | undefined;
  /** Reads `@node.path`. Throws an {@link ExprError} naming what is missing. */
  ref(node: string, path: readonly string[]): Value;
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
        : v !== "";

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
    case "ref":
      return env.ref(e.node, e.path);
    case "list":
      return e.items.map((x) => evaluate(x, env));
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
            return `${typeof l === "number" ? formatNumber(l) : String(l)}${typeof r === "number" ? formatNumber(r) : String(r)}`;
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
          return combine(l, r, (p, q) => p ** q, "^");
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
