/**
 * Whether the figures are what their generators draw. The sources are
 * far too large for the repository, so nothing but a computer that has
 * them can draw a figure again (redraw.ts). What the repository can say
 * is that nothing a drawing comes from has changed since it was drawn:
 * anatomy/drawn.json holds a digest of the generators' code, taken when
 * every figure was last drawn with it, and one of each figure's spec and
 * drawing, taken when it was written. A test takes them again
 * (test/drawn.test.ts).
 *
 * It can't see a change to the sources, whose releases are fixed, nor to
 * what Node computes.
 */

import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import type { FigureSpec } from "./anatomy.ts";
import { versionOf } from "./figure-asset.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(HERE, "..", "anatomy", "drawn.json");

/** The commands that draw figures. */
const GENERATORS = ["body.ts", "skeleton.ts", "anatomy.ts"].map((f) =>
  path.join(HERE, f),
);

/** What anatomy/drawn.json holds. */
export interface Drawn {
  /** The generators' digest when every figure was last drawn; "" midway. */
  readonly code: string;
  /** Each figure's, of its spec and its drawing. */
  readonly figures: Readonly<Record<string, string>>;
}

export function readDrawn(): Drawn {
  return JSON.parse(fs.readFileSync(FILE, "utf8")) as Drawn;
}

export function writeDrawn({ code, figures }: Drawn): void {
  const sorted = Object.entries(figures).sort(([a], [b]) => (a < b ? -1 : 1));
  fs.writeFileSync(
    FILE,
    `${JSON.stringify({ code, figures: Object.fromEntries(sorted) }, null, 2)}\n`,
  );
}

/** A figure's digest: of its spec, as it is on disk, and its drawing. */
export function drawnOf(spec: FigureSpec, body: unknown): string {
  return versionOf(JSON.stringify([spec, body]));
}

/** Records that a figure was drawn. */
export function recordDrawn(
  name: string,
  spec: FigureSpec,
  body: unknown,
): void {
  const { code, figures } = readDrawn();
  writeDrawn({ code, figures: { ...figures, [name]: drawnOf(spec, body) } });
}

/**
 * A digest of the modules the commands run, themselves and what they
 * import within their folder: what a figure is drawn with. It is of
 * their tokens, so a comment, a type or a line's length is no change.
 *
 * Nothing they import from ../src decides a drawing: only how an outline
 * is encoded, an asset's format and its sources' credits. An import from
 * there that did would have to be followed too.
 */
export function codeOf(commands: readonly string[] = GENERATORS): string {
  const folder = path.dirname(commands[0]!) + path.sep;
  const todo = [...commands];
  const seen = new Map<string, string>();
  while (todo.length > 0) {
    const file = todo.pop()!;
    if (seen.has(file) || !file.startsWith(folder)) {
      continue;
    }
    const code = stripTypeScriptTypes(fs.readFileSync(file, "utf8"));
    const tokens: string[] = [];
    const { body } = parse(code, {
      ecmaVersion: "latest",
      sourceType: "module",
      allowHashBang: true,
      onToken: (t) => tokens.push(code.slice(t.start, t.end)),
    });
    seen.set(file, tokens.join("\n"));
    for (const s of body) {
      const from = "source" in s ? s.source?.value : undefined;
      if (typeof from === "string" && from.startsWith(".")) {
        todo.push(path.resolve(path.dirname(file), from));
      }
    }
  }
  return versionOf(
    JSON.stringify(
      [...seen]
        .map(([file, code]) => [
          file.slice(folder.length).replaceAll(path.sep, "/"),
          code,
        ])
        .sort(([a], [b]) => (a! < b! ? -1 : 1)),
    ),
  );
}
