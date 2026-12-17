/**
 * Library versions: compiling a beat's components and loading them
 * beside the earlier ones. A version is immutable once committed; a
 * changed component makes a new version that later beats use.
 */

import type { Library } from "@vizmode/scene/fold";
import { isDataName } from "@vizmode/scene/fold";
import type { Compiler } from "./host.ts";
import type { TextEdit } from "./edits.ts";
import { applyEdits, editError, editFailures, isTextEdit } from "./edits.ts";
import { guardLoops, lowerPowers } from "./instrument.ts";

export { lowerPowers };
import type { LibraryVersion } from "./session.ts";

/**
 * Turns a beat's component edits into whole sources. A beat's library
 * may give, instead of a component's whole source, edits to the source
 * already committed: `{"Lockstitch": {"edits": [{"old": "…", "new":
 * "…"}]}}`. Moving one label should not mean sending ten kilobytes
 * back. Each `old` must occur exactly once in the source as the edits
 * before it left it, or with `"all": true` at least once, so an edit can
 * never land somewhere unmeant (edits.ts).
 *
 * The beat goes on with whole sources, as if they had been sent: what
 * is stored, compiled, checked again after an edit to an earlier beat,
 * and served to viewers is the same as for any other beat. `sources`
 * are the components as committed, the latest beat's; a component with
 * a source in `held`, a carried one the next commit takes or a draft's
 * own, is edited there instead, since that is its current source.
 * Errors name the component, which source the edits went to, the edit
 * and what to do.
 */
export function resolveEdits(
  library: unknown,
  sources: Readonly<Record<string, string>>,
  options: {
    /**
     * Sources that edits go to before the committed ones, and how an
     * edit that misses names them: `what`, the source, and `read`, where
     * edits go and how to read it.
     */
    readonly held?: {
      readonly sources: Readonly<Record<string, string>>;
      readonly what: (name: string) => string;
      readonly read: (name: string) => string;
    };
    /** The latest beat, which holds the committed sources. */
    readonly latest?: string;
  } = {},
): { library: unknown; edited: string[] } | { errors: string[] } {
  if (typeof library !== "object" || library === null) {
    return { library, edited: [] };
  }
  const errors: string[] = [];
  const out: Record<string, unknown> = {};
  const edited: string[] = [];
  for (const [name, entry] of Object.entries(
    library as Readonly<Record<string, unknown>>,
  )) {
    if (typeof entry !== "object" || entry === null) {
      out[name] = entry;
      continue;
    }
    const at = `library.${name}`;
    const edits = (entry as { edits?: unknown }).edits;
    const extra = Object.keys(entry).filter((k) => k !== "edits");
    if (!Array.isArray(edits) || edits.length === 0 || extra.length > 0) {
      errors.push(
        `${at}: give the whole TypeScript source as a string, or {"edits": [{"old": "exact text", "new": "its replacement"}, …]} to change the committed ${name}`,
      );
      continue;
    }
    const held = options.held?.sources[name];
    const source = held ?? sources[name];
    if (source === undefined) {
      const own = [
        ...new Set([
          ...Object.keys(sources),
          ...Object.keys(options.held?.sources ?? {}),
        ]),
      ];
      errors.push(
        `${at}: edits change a committed component, and this session has no ${name}${own.length > 0 ? ` (its components: ${own.join(", ")})` : ""}; send its whole source as a string`,
      );
      continue;
    }
    const malformed = edits.findIndex((e: unknown) => !isTextEdit(e));
    if (malformed >= 0) {
      errors.push(
        `${at}.edits[${malformed}]: {"old": "exact text of the source", "new": "what replaces it"}, and "all": true to change every place "old" occurs`,
      );
      continue;
    }
    const applied = applyEdits(source, edits as TextEdit[], "exact");
    if (!applied.ok) {
      // Every edit that misses, at once, not one a call.
      for (const failed of editFailures(source, edits as TextEdit[], "exact")) {
        errors.push(
          editError(`${at}.edits[${failed.index}]`, failed, {
            what:
              held !== undefined && options.held !== undefined
                ? options.held.what(name)
                : `${name}'s source`,
            more: "code",
            read:
              held !== undefined && options.held !== undefined
                ? options.held.read(name)
                : `Edits go to the committed source${options.latest === undefined ? "" : `, as ${options.latest} has it`}, whichever beat they come with; scene_library with "name": "${name}" shows it`,
          }),
        );
      }
      continue;
    }
    out[name] = applied.text;
    edited.push(name);
  }
  return errors.length > 0 ? { errors } : { library: out, edited };
}

/**
 * Compiles the changed components over the version before. Errors name
 * the component and, for compile errors, the line and column. Whether
 * every module then loads and exports a component is the engine's
 * check, made where components can run (Engine.library).
 */
export async function compileLibrary(
  changed: Readonly<Record<string, string | null>>,
  previous: LibraryVersion | undefined,
  compiler: Compiler,
  standard: Library,
): Promise<
  { version: Omit<LibraryVersion, "version"> } | { errors: string[] }
> {
  const errors: string[] = [];
  const sources: Record<string, string> = { ...(previous?.sources ?? {}) };
  const compiled: Record<string, string> = { ...(previous?.compiled ?? {}) };
  for (const [name, source] of Object.entries(changed)) {
    // Dropped from this version on; the versions before keep it.
    if (source === null) {
      delete sources[name];
      delete compiled[name];
      continue;
    }
    // The story's data is held by the key its JSON is stored under
    // (data.ts), as source and code alike: nothing to compile.
    if (isDataName(name)) {
      sources[name] = source;
      compiled[name] = source;
      continue;
    }
    // A retired name kept only for old stories is free to take: the
    // session's own component shadows it from this version on.
    if (standard.has(name) && standard.get(name)!.aliasOf === undefined) {
      errors.push(
        `library ${name}: "${name}" is a standard component; give yours another name`,
      );
      continue;
    }
    const result = await compiler.compile(name, source);
    if ("errors" in result) {
      for (const d of result.errors) {
        errors.push(
          `library ${name}: line ${d.line}:${d.column}: ${d.message}`,
        );
      }
      continue;
    }
    sources[name] = source;
    try {
      compiled[name] = guardLoops(lowerPowers(result.code));
    } catch (err) {
      errors.push(
        `library ${name}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return errors.length > 0 ? { errors } : { version: { sources, compiled } };
}

/**
 * A short mark of a component's source, "#3f9a2c1d": the same source
 * gives the same mark, so an author holding a copy of their own sees in
 * a readout when the committed one differs. FNV-1a over its UTF-16
 * units, the same on every host.
 */
export function sourceHash(source: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) {
    h ^= source.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `#${h.toString(16).padStart(8, "0")}`;
}

/** How many lines a source has, as scene_library numbers them. */
export function lineCount(source: string): number {
  return source.split("\n").length;
}
