/**
 * Guarding loops in compiled component code: a call to the loop budget
 * at the top of every loop body, so a loop that never ends throws an
 * error Claude can read instead of hanging whoever evaluates it. Runs on
 * the compiled JavaScript, on every host.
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

const TICK = "__vz_loop";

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
