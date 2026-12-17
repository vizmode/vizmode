/**
 * Guarding compiled component code against work that never ends: a call
 * to the loop budget at the top of every loop body and of every
 * function, so a loop that never ends, a recursion that never bottoms
 * out, or a callback run endlessly by `map` or `forEach` throws an error
 * Claude can read instead of hanging whoever evaluates it. A guard on
 * loops alone left the others free: a component that recursed through
 * 2^40 calls ran no loop at all. Runs on the compiled JavaScript, on
 * every host.
 *
 * And lowering a component's `**` to the scene's own `pow` (lowerPowers),
 * which every runtime computes to the same bits, as it does Math's.
 */

import { parse } from "acorn";
import type { Node, Token } from "acorn";

const LOOPS = new Set([
  "WhileStatement",
  "DoWhileStatement",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
]);

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);

const TICK = "__vz_loop";

type Body = Node & { body?: Node[]; directive?: string };

/** Where a block's statements start, after any directive prologue. */
function afterDirectives(block: Body): number {
  let at = block.start + 1;
  for (const stmt of block.body ?? []) {
    if ((stmt as Body).directive === undefined) {
      break;
    }
    at = stmt.end;
  }
  return at;
}

export function guardLoops(code: string): string {
  const program = parse(code, { ecmaVersion: "latest", sourceType: "script" });
  const inserts: [number, string][] = [];
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const n = node as Node & { body?: Node; [k: string]: unknown };
    if (typeof n.type !== "string") {
      return;
    }
    if (LOOPS.has(n.type) && n.body !== undefined) {
      const body = n.body;
      if (body.type === "BlockStatement") {
        inserts.push([body.start + 1, `${TICK}();`]);
      } else {
        inserts.push([body.start, `{${TICK}();`], [body.end, "}"]);
      }
    } else if (FUNCTIONS.has(n.type) && n.body !== undefined) {
      const body = n.body;
      if (body.type === "BlockStatement") {
        inserts.push([afterDirectives(body), `${TICK}();`]);
      } else {
        // An arrow's expression: the tick, then the value, as one.
        inserts.push([body.start, `(${TICK}(), `], [body.end, ")"]);
      }
    }
    for (const [key, value] of Object.entries(n)) {
      if (
        key !== "type" &&
        key !== "start" &&
        key !== "end" &&
        key !== "loc" &&
        key !== "range"
      ) {
        visit(value);
      }
    }
  };
  visit(program.body);
  let out = code;
  // From the end back, so each place is where it was. Places shared by
  // two inserts take them in the order they were found, outer first,
  // which puts an inner node's closing before its outer node's.
  for (const [at, text] of inserts.sort((a, b) => b[0] - a[0])) {
    out = out.slice(0, at) + text + out.slice(at);
  }
  // Declare the tick after any directive prologue ("use strict"), so the
  // directive keeps its meaning.
  let after = 0;
  for (const stmt of program.body) {
    if ((stmt as Node & { directive?: string }).directive === undefined) {
      break;
    }
    after = stmt.end;
  }
  const decl = `\nvar ${TICK} = require("vizmode").__loop;\n`;
  return out.slice(0, after) + decl + out.slice(after);
}

const POW = "__vz_pow";
const POW_ASSIGN = "__vz_powAssign";

type AnyNode = Node & { readonly [key: string]: unknown };

/**
 * One change to the code: `text` in place of [start, end). An insertion
 * has start === end; `depth` is its node's, and `opens` whether it
 * stands before its node (a call's name) or after (its closing).
 */
interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly depth: number;
  readonly opens: boolean;
}

/** Applies edits that never overlap but may share a place. */
function applyEdits(code: string, edits: Edit[]): string {
  // From the end back, so each place is where it was. At one place, a
  // replacement first, then the insertions, each landing before the
  // last, so that they read: closings innermost first, then openings
  // outermost first.
  const rank = (e: Edit): number =>
    e.end > e.start ? -Infinity : e.opens ? -e.depth : 1e6 + e.depth;
  const sorted = [...edits].sort(
    (a, b) => b.start - a.start || rank(a) - rank(b),
  );
  let out = code;
  for (const e of sorted) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

/**
 * Rewrites compiled component code so that `a ** b` is a call of the
 * scene's `pow` (libm.ts's powOperator, through the "vizmode" module),
 * and `x **= b` an assignment of one. JavaScript's own ** is the
 * runtime's pow, which V8 on Arm and on x86-64 compute to different last
 * bits (notebooks/ci.md, "2026-12-17: one picture, two runtimes").
 * Code with no ** comes back as it was, so lowering twice is lowering
 * once, and code stored before this pass existed can be lowered when it
 * is loaded. Throws, quoting it, for the one form it cannot lower:
 * **= on a private field of an object that is more than a name.
 */
export function lowerPowers(code: string): string {
  if (!code.includes("**")) {
    return code;
  }
  const tokens: Token[] = [];
  const program = parse(code, {
    ecmaVersion: "latest",
    sourceType: "script",
    onToken: tokens,
  });
  /** The first token of this kind in [from, to). */
  const tokenIn = (from: number, to: number, kind: string): Token => {
    let lo = 0;
    let hi = tokens.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tokens[mid]!.start < from) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    for (let i = lo; i < tokens.length && tokens[i]!.start < to; i++) {
      const t = tokens[i]!;
      if (
        t.type.label === kind ||
        (t.type.label === "_=" &&
          (t as Token & { value?: unknown }).value === kind)
      ) {
        return t;
      }
    }
    throw new Error(`no "${kind}" between ${from} and ${to}`);
  };
  const edits: Edit[] = [];
  let usesPow = false;
  let usesAssign = false;
  const insert = (at: number, text: string, depth: number, opens: boolean) =>
    edits.push({ start: at, end: at, text, depth, opens });
  const replace = (t: Token, text: string, depth: number) =>
    edits.push({ start: t.start, end: t.end, text, depth, opens: false });
  const simple = (n: AnyNode): boolean =>
    n.type === "Identifier" ||
    n.type === "ThisExpression" ||
    n.type === "Super";
  const visit = (node: unknown, depth: number): void => {
    if (typeof node !== "object" || node === null) {
      return;
    }
    if (Array.isArray(node)) {
      for (const n of node) {
        visit(n, depth);
      }
      return;
    }
    const n = node as AnyNode;
    if (typeof n.type !== "string") {
      return;
    }
    if (n.type === "BinaryExpression" && n.operator === "**") {
      const left = n.left as AnyNode;
      const right = n.right as AnyNode;
      usesPow = true;
      insert(n.start, `${POW}(`, depth, true);
      replace(tokenIn(left.end, right.start, "**"), ",", depth);
      insert(n.end, ")", depth, false);
    } else if (n.type === "AssignmentExpression" && n.operator === "**=") {
      const left = n.left as AnyNode;
      const right = n.right as AnyNode;
      const op = tokenIn(left.end, right.start, "**=");
      const property = left.property as AnyNode | undefined;
      const object = left.object as AnyNode | undefined;
      const plain =
        left.type === "Identifier" ||
        (left.type === "MemberExpression" &&
          simple(object!) &&
          (left.computed !== true ||
            property!.type === "Identifier" ||
            property!.type === "Literal"));
      if (plain) {
        // Read twice, which for a name and a plain key changes nothing.
        usesPow = true;
        const target = code.slice(left.start, left.end);
        replace(op, `= ${POW}(${target}, `, depth);
        insert(n.end, ")", depth, false);
      } else if (property!.type === "PrivateIdentifier") {
        throw new Error(
          `"${code.slice(left.start, left.end)} **=": a power assigned to a private field of an expression; give the object a name first, or write it with Math.pow`,
        );
      } else {
        // The object is evaluated once, as the operator evaluates it.
        usesAssign = true;
        insert(n.start, `${POW_ASSIGN}(`, depth, true);
        if (left.computed === true) {
          replace(tokenIn(object!.end, property!.start, "["), ", ", depth);
          replace(tokenIn(property!.end, left.end, "]"), "", depth);
        } else {
          replace(tokenIn(object!.end, property!.start, "."), ', "', depth);
          insert(property!.end, '"', depth + 1, false);
        }
        replace(op, ",", depth);
        insert(n.end, ")", depth, false);
      }
    }
    for (const [key, value] of Object.entries(n)) {
      if (
        key !== "type" &&
        key !== "start" &&
        key !== "end" &&
        key !== "loc" &&
        key !== "range"
      ) {
        visit(value, depth + 1);
      }
    }
  };
  visit(program.body, 0);
  if (!usesPow && !usesAssign) {
    return code;
  }
  const out = applyEdits(code, edits);
  let after = 0;
  for (const stmt of program.body) {
    if ((stmt as Node & { directive?: string }).directive === undefined) {
      break;
    }
    after = stmt.end;
  }
  const decls =
    (usesPow ? `\nvar ${POW} = require("vizmode").__pow;` : "") +
    (usesAssign
      ? `\nvar ${POW_ASSIGN} = require("vizmode").__powAssign;`
      : "") +
    "\n";
  return out.slice(0, after) + decls + out.slice(after);
}
