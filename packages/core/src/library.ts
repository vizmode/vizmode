/**
 * Library versions: compiling a beat's components and loading them
 * beside the earlier ones. A version is immutable once committed; a
 * changed component makes a new version that later beats use.
 */

import type { Library } from "@vizmode/scene";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import type { Host } from "./host.ts";
import { guardLoops } from "./instrument.ts";
import type { LibraryVersion } from "./session.ts";

/**
 * Turns a beat's component edits into whole sources. A beat's library
 * may give, instead of a component's whole source, edits to the source
 * already committed: `{"Lockstitch": {"edits": [{"old": "…", "new":
 * "…"}]}}`. Moving one label should not mean sending ten kilobytes
 * back. Each `old` must occur exactly once in the source as the edits
 * before it left it, so an edit can never land somewhere unmeant.
 *
 * The beat goes on with whole sources, as if they had been sent: what
 * is stored, compiled, checked again after an edit to an earlier beat,
 * and served to viewers is the same as for any other beat. `sources`
 * are the components as the beat would see them, the version it builds
 * on. Errors name the component, the edit and what to do.
 */
export function resolveEdits(
  library: unknown,
  sources: Readonly<Record<string, string>>,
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
    let source = sources[name];
    if (source === undefined) {
      const own = Object.keys(sources);
      errors.push(
        `${at}: edits change a committed component, and this session has no ${name}${own.length > 0 ? ` (its components: ${own.join(", ")})` : ""}; send its whole source as a string`,
      );
      continue;
    }
    let failed = false;
    edits.forEach((edit: unknown, i) => {
      const where = `${at}.edits[${i}]`;
      const e = edit as { old?: unknown; new?: unknown } | null;
      if (
        typeof e !== "object" ||
        e === null ||
        typeof e.old !== "string" ||
        typeof e.new !== "string" ||
        Object.keys(e).some((k) => k !== "old" && k !== "new")
      ) {
        errors.push(
          `${where}: {"old": "exact text of the source", "new": "what replaces it"}`,
        );
        failed = true;
        return;
      }
      if (failed) {
        return;
      }
      if (e.old === "") {
        errors.push(
          `${where}: "old" is empty; give the text to replace, enough of it to occur once`,
        );
        failed = true;
        return;
      }
      const count = occurrences(source!, e.old);
      const after =
        i === 0
          ? ""
          : i === 1
            ? " as edit 0 leaves it"
            : ` as edits 0 to ${i - 1} leave it`;
      if (count === 0) {
        const loose = squash(source!).includes(squash(e.old));
        errors.push(
          `${where}: "old" is not in ${name}'s source${after}${loose ? "; it is there with different spacing or line breaks, so copy it exactly" : ""}. scene_library with "name": "${name}" shows the committed source`,
        );
        failed = true;
        return;
      }
      if (count > 1) {
        errors.push(
          `${where}: "old" occurs ${count} times in ${name}'s source${after}; include more of the code around it, so it names one place`,
        );
        failed = true;
        return;
      }
      const k = source!.indexOf(e.old);
      source = source!.slice(0, k) + e.new + source!.slice(k + e.old.length);
    });
    if (!failed) {
      out[name] = source;
      edited.push(name);
    }
  }
  return errors.length > 0 ? { errors } : { library: out, edited };
}

function occurrences(text: string, part: string): number {
  let count = 0;
  for (let k = text.indexOf(part); k >= 0; k = text.indexOf(part, k + 1)) {
    count++;
  }
  return count;
}

/** Text with every run of whitespace taken out, to spot a near miss. */
function squash(text: string): string {
  return text.replace(/\s+/g, "");
}

/**
 * Compiles the changed components, then loads the whole candidate
 * library to check every module exports a component. Errors name the
 * component and, for compile errors, the line and column.
 */
export async function compileLibrary(
  changed: Readonly<Record<string, string>>,
  previous: LibraryVersion | undefined,
  host: Host,
): Promise<
  | { version: Omit<LibraryVersion, "version">; library: Library }
  | { errors: string[] }
> {
  const errors: string[] = [];
  const sources: Record<string, string> = { ...(previous?.sources ?? {}) };
  const compiled: Record<string, string> = { ...(previous?.compiled ?? {}) };
  for (const [name, source] of Object.entries(changed)) {
    if (STANDARD_COMPONENTS.has(name)) {
      errors.push(
        `library ${name}: "${name}" is a standard component; give yours another name`,
      );
      continue;
    }
    const result = await host.compiler.compile(name, source);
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
      compiled[name] = guardLoops(result.code);
    } catch (err) {
      errors.push(
        `library ${name}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  if (errors.length > 0) {
    return { errors };
  }
  let own: Library;
  try {
    own = host.loader.load(new Map(Object.entries(compiled)));
  } catch (err) {
    return { errors: [err instanceof Error ? err.message : String(err)] };
  }
  return {
    version: { sources, compiled },
    library: new Map([...STANDARD_COMPONENTS, ...own]),
  };
}
