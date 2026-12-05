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
