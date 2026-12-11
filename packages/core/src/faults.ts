/**
 * Faults in VizMode, kept apart from what the model reads. A fault's
 * stack goes to the server log, for VizMode's developers; the model is
 * told in words what failed, whether anything changed, and what to do,
 * and never reads a stack frame (CLAUDE.md: "never stack internals").
 */

import type { McpServer } from "@modelcontextprotocol/server";
import type { Host } from "./host.ts";

/**
 * A stack frame or a source position, as no text a model reads may
 * hold: "    at fold (file:///…/session.ts:12:3)", "engine.js:40".
 */
export const STACK_FRAME: RegExp =
  /^\s*at\s.*(?:\d+:\d+\)?|\(native\)|<anonymous>\)?)\s*$|\.(?:[cm]?[jt]sx?|wasm):\d+/m;

/**
 * Everything the server log keeps of a fault: what failed, and the
 * error's stack, with the stack of whatever caused it.
 */
export function faultLine(what: string, err: unknown): string {
  const lines = [`${what}: ${whole(err)}`];
  for (
    let cause = err instanceof Error ? err.cause : undefined, depth = 0;
    cause !== undefined && depth < 4;
    cause = cause instanceof Error ? cause.cause : undefined, depth++
  ) {
    lines.push(`caused by: ${whole(cause)}`);
  }
  return lines.join("\n");
}

function whole(err: unknown): string {
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
}

/**
 * Records a line on the host's error log (Host.fault), or on its log
 * where it keeps none. Never throws: a log that fails tells no one,
 * and the answer still goes.
 */
export function recordFault(
  host: Pick<Host, "fault" | "log"> | undefined,
  line: string,
): void {
  try {
    if (host?.fault !== undefined) {
      host.fault(line);
    } else {
      host?.log?.(line);
    }
  } catch {
    // Nothing else depends on it.
  }
}

/**
 * Whether an error is VizMode's own failure rather than a verdict
 * written for the model: a JavaScript engine's error (a TypeError
 * reading a property of undefined), or a system's (a file or socket
 * with its `code`). VizMode's verdicts are Errors, or the scene's own
 * kinds, thrown with words for the model. Told by name, so an error
 * from another realm, such as a component's sandbox, is told alike.
 */
export function isInternal(err: unknown): boolean {
  if (
    typeof err !== "object" ||
    err === null ||
    typeof (err as { message?: unknown }).message !== "string"
  ) {
    return true;
  }
  const { name, code } = err as { name?: unknown; code?: unknown };
  return typeof code === "string" || ENGINE_ERRORS.has(String(name));
}

const ENGINE_ERRORS: ReadonlySet<string> = new Set([
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "EvalError",
  "URIError",
  "AggregateError",
  "InternalError",
]);

/**
 * An error's message as a model may read it: the lines of it that are
 * not stack frames, and none of a stack itself.
 */
export function withoutFrames(message: string): string {
  const kept = message
    .split("\n")
    .filter((line) => !STACK_FRAME.test(line))
    .join("\n")
    .trim();
  return kept === "" ? "VizMode failed, a fault in VizMode" : kept;
}

/**
 * What a tool answers for an error it caught: a verdict written for the
 * model as it was written, its frames left out; VizMode's own failure
 * as a sentence, with its stack recorded on the host's error log.
 * `doing` says what failed, in the model's terms: "drawing the frame".
 */
export function toModel(
  err: unknown,
  doing: string,
  host: Pick<Host, "fault" | "log"> | undefined,
): string {
  if (!isInternal(err)) {
    return withoutFrames((err as { message: string }).message);
  }
  recordFault(host, faultLine(`fault while ${doing}`, err));
  return `VizMode failed while ${doing}, a fault in VizMode and not in what you asked. Nothing was changed. Try once more, or another way; if it fails again, report it with scene_feedback.`;
}

/**
 * Work stopped because it asked for more computation than one call may
 * take: a hosted isolate's CPU limit. It is the size of what was asked,
 * not a fault in VizMode, and its message says so for the model, and
 * that nothing was changed.
 */
export class WorkLimit extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WorkLimit";
  }
}

/**
 * A picture the renderer could not draw. resvg panics on some pictures:
 * locally in its own process, which dies alone (host-local's
 * rasterizer.ts), and hosted in its WebAssembly, which traps with
 * "unreachable". Either way the call goes on, and the model is told
 * what could not be drawn and what to try, in this error's message; the
 * renderer's own words, which name its source files, are its cause, for
 * the error log (#214).
 */
export class Undrawn extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "Undrawn";
  }
}

/**
 * What the model is told when the renderer failed on a picture: `what`
 * it was ("the picture of b2 at its end"), and the region of the frame
 * it showed, if it showed one.
 */
export function undrawn(
  what: string,
  region?: readonly [number, number, number, number],
): string {
  const where = region === undefined ? "" : `, region [${region.join(", ")}],`;
  return `${what}${where} could not be drawn: the renderer failed on it, a fault in VizMode and not in the scene. Nothing was changed. ${region === undefined ? "Draw another moment, or at another width" : "Draw another region of it, or the whole frame"}; if it fails again, report it with scene_feedback.`;
}

/**
 * What the model is told when a call into an isolate was stopped at its
 * limit of `seconds` of computation, `doing` what.
 */
export function tooMuchWork(doing: string, seconds: number): string {
  return `${doing} took more than the ${seconds} seconds of computation one call may use, so it was stopped and nothing was changed. That is the size of what was asked, not a fault: make it lighter (fewer nodes or frames, shorter text or code, simpler components) or split it over several beats, then try again.`;
}

/**
 * The WorkLimit an error is, or was caused by, if any: by its name as
 * well as its class, since an error carried over RPC may lose its class.
 */
export function workLimitOf(err: unknown): WorkLimit | undefined {
  for (
    let e: unknown = err, depth = 0;
    e instanceof Error && depth < 5;
    e = e.cause, depth++
  ) {
    if (e instanceof WorkLimit) {
      return e;
    }
    if (e.name === "WorkLimit") {
      return new WorkLimit(e.message);
    }
  }
  return undefined;
}

/**
 * Makes every tool registered on `server` from now on answer a failure
 * that escapes it as a sentence, never as the error's own message: a
 * stack, a file's path or a property of undefined is no answer for the
 * model. The stack goes to `fault`, the server's error log. Register
 * it before anything else wraps the tools, so it wraps them too.
 */
export function guardTools(
  server: McpServer,
  fault: (line: string) => void,
): void {
  type Handler = (...args: unknown[]) => unknown;
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: unknown,
    handler: Handler,
  ) => unknown;
  const patched = (name: string, config: unknown, handler: Handler) =>
    register(name, config, async (...args: unknown[]) => {
      try {
        return await handler(...args);
      } catch (err) {
        // Work past its limit is the size of what was asked: said as such.
        const limit = workLimitOf(err);
        if (limit !== undefined) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: limit.message }],
          };
        }
        recordFault({ fault }, faultLine(`fault in ${name}`, err));
        return {
          isError: true,
          content: [{ type: "text" as const, text: escaped(name) }],
        };
      }
    });
  server.registerTool = patched as unknown as typeof server.registerTool;
}

/** What a tool answers when a failure escapes it (guardTools). */
export function escaped(tool: string): string {
  return `${tool} failed inside VizMode, a fault in VizMode and not in what you sent. Try it once more; if it fails again, report it with scene_feedback, and scene_get reads the scene as it stands.`;
}
