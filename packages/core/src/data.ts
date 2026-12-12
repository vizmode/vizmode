/**
 * A story's data: JSON a component imports by name, `import coasts
 * from "data:coasts"`, such as a coastline's coordinates or a dataset,
 * so that what a component draws from need not be pasted into its
 * source, and a fix to the drawing need not send the data again (#200).
 *
 * A beat sends it beside "library": `"data": {"coasts": <any JSON>}`,
 * or, where the server reads the person's files, `{"file":
 * "/abs/coasts.json"}`, so its bytes never pass through the model; and
 * `null` removes it. It is stored with the story by its content, in the
 * same store as pictures, under a key that is a digest of its JSON, so
 * the same data sent twice is stored once; never by reference to where
 * it came from.
 *
 * In the library it is an entry like a component's, "data:coasts",
 * whose source is that key (scene's modules.ts). So it has the rules of
 * components: sending it again replaces it from that beat on, and the
 * beats before keep theirs; a draft holds its own until it commits;
 * sent with a replace of an earlier beat, it holds from there. Where components run, the
 * entry is a module giving the JSON (runnable), never the key.
 *
 * Pure: no Node or DOM APIs. Reading files is the host's
 * (Host.dataFiles).
 */

import {
  DATA_NAME,
  DATA_PREFIX,
  dataModule,
  isDataKey,
  isDataName,
} from "@vizmode/scene/fold";
import { MAX_IMAGE_BYTES } from "./images.ts";
import type { LibraryVersion } from "./session.ts";

/**
 * The most bytes a story's data may have, as JSON: the most a picture
 * may, since both are stored, and carried by every view and every
 * exported page, the same way.
 */
export const MAX_DATA_BYTES = MAX_IMAGE_BYTES;

/** The type data is stored under. */
export const DATA_TYPE = "application/json";

/** The key data is stored under: a digest of its JSON. */
export function dataKey(hex: string): string {
  return `data-${hex.slice(0, 20)}.json`;
}

/** The short mark of data's content a readout gives: "#a1b2c3". */
export function dataHash(key: string): string {
  return `#${key.slice("data-".length, "data-".length + 6)}`;
}

/** The library entry a story's data is held under: "data:coasts". */
export function dataEntry(name: string): string {
  return `${DATA_PREFIX}${name}`;
}

/** Data's own name from its library entry: "coasts". */
export function dataNameOf(entry: string): string {
  return entry.slice(DATA_PREFIX.length);
}

/**
 * Why a name cannot name data, or null: a word or a few joined by
 * dashes, as an import names it after "data:".
 */
export function dataNameProblem(name: string): string | null {
  return DATA_NAME.test(dataEntry(name))
    ? null
    : `"${name.slice(0, 64)}" cannot name data: use a word or two joined by dashes, such as "coasts" or "sea-level": letters, digits, dashes, dots and underscores, up to 64 characters, as a component imports it, "data:coasts"`;
}

/** A size as a readout gives it: "812 B", "21.4 KB", "3.2 MB". */
export function sizeLabel(bytes: number): string {
  return bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Why data this large is not taken, or null. */
export function dataSizeProblem(bytes: number): string | null {
  return bytes > MAX_DATA_BYTES
    ? `it is ${sizeLabel(bytes)} as JSON, more than the ${sizeLabel(MAX_DATA_BYTES)} data may be (as a picture may be); send less of it, such as fewer points or rounded coordinates`
    : null;
}

/** What one name in a beat's "data" asks for. */
export type DataGiven =
  | { readonly kind: "remove" }
  | { readonly kind: "file"; readonly path: string }
  | { readonly kind: "value"; readonly value: unknown };

/**
 * What a beat's "data" gives for one name: null removes it; an object
 * whose one key is "file", a string, reads a file; anything else is
 * the JSON itself.
 */
export function dataGiven(value: unknown): DataGiven {
  if (value === null) {
    return { kind: "remove" };
  }
  if (
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as { file?: unknown }).file === "string"
  ) {
    return { kind: "file", path: (value as { file: string }).file };
  }
  return { kind: "value", value };
}

/**
 * Why a path is not one the server reads data from, or null: only an
 * absolute one, "/Users/ada/coasts.json", or its file:/// address.
 */
export function dataPathProblem(path: string): string | null {
  return path.startsWith("/") || /^file:\/\/(localhost)?\//i.test(path)
    ? null
    : `it is not a whole path; give the file's absolute path, as {"file": "/Users/ada/coasts.json"}`;
}

/** The data entries of a version's sources, by their own names, with their keys. */
export function dataOf(
  sources: Readonly<Record<string, string>>,
): { readonly name: string; readonly key: string }[] {
  return Object.entries(sources)
    .filter(([entry]) => isDataName(entry))
    .map(([entry, key]) => ({ name: dataNameOf(entry), key }));
}

/**
 * A version's compiled modules as components run them: each data entry
 * the module that gives its JSON, in place of its key. `json` gives the
 * JSON stored under a key; one it does not have leaves the key, which
 * the linker refuses, naming the entry.
 */
export function runnable(
  compiled: Readonly<Record<string, string>>,
  json: (key: string) => string | undefined,
): Readonly<Record<string, string>> {
  let out: Record<string, string> | undefined;
  for (const [name, code] of Object.entries(compiled)) {
    if (!isDataName(name)) {
      continue;
    }
    const text = json(code);
    if (text !== undefined) {
      out ??= { ...compiled };
      out[name] = dataModule(text);
    }
  }
  return out ?? compiled;
}

/**
 * A library version as it leaves the server for a view or a page: its
 * compiled data entries the modules that give their JSON (runnable), so
 * whatever runs it needs nothing else.
 */
export function servedVersion(
  version: LibraryVersion,
  json: (key: string) => string | undefined,
): LibraryVersion {
  const compiled = runnable(version.compiled, json);
  return compiled === version.compiled ? version : { ...version, compiled };
}

/**
 * Library versions as they leave the server (servedVersion), for a
 * story read from its store rather than held by a session, whose data
 * is read from the store here: by `known` first, as a session holds it.
 */
export async function servedFromStore(
  libraries: readonly LibraryVersion[],
  getAsset: (key: string) => Promise<{ readonly bytes: Uint8Array } | null>,
  known: (key: string) => string | undefined = () => undefined,
): Promise<LibraryVersion[]> {
  const json = new Map<string, string>();
  for (const key of dataKeys(libraries)) {
    const text = known(key);
    if (text !== undefined) {
      json.set(key, text);
      continue;
    }
    const asset = await getAsset(key);
    if (asset !== null) {
      json.set(key, new TextDecoder().decode(asset.bytes));
    }
  }
  return libraries.map((v) => servedVersion(v, (key) => json.get(key)));
}

/**
 * Every data key the versions name, once each: from their sources, or
 * from their compiled code where a form carries no sources (story.ts's
 * StoryContent), each as stored rather than served.
 */
export function dataKeys(
  libraries: readonly Pick<LibraryVersion, "sources" | "compiled">[],
): string[] {
  const keys = new Set<string>();
  for (const v of libraries) {
    for (const [name, key] of [
      ...Object.entries(v.sources),
      ...Object.entries(v.compiled),
    ]) {
      if (isDataName(name) && isDataKey(key)) {
        keys.add(key);
      }
    }
  }
  return [...keys];
}
