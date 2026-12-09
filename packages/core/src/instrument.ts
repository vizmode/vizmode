/**
 * Guarding compiled component code against work that never ends: a call
 * to the loop budget at the top of every loop body and of every
 * function, so a loop that never ends, a recursion that never bottoms
 * out, or a callback run endlessly by `map` or `forEach` throws an error
 * Claude can read instead of hanging whoever evaluates it. A guard on
 * loops alone left the others free: a component that recursed through
 * 2^40 calls ran no loop at all. Runs on the compiled JavaScript, on
 * every host.
 */

import { parse } from "acorn";
import type { Node } from "acorn";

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
