/**
 * Session modules by name and by what imports them: plain string work
 * with nothing to load, so a fold (scene/fold) can tell modules from
 * components without the linker, which imports the standard library.
 *
 * A library holds three kinds of entry. Components, named in
 * PascalCase; modules of shared code, named in camelCase; and the
 * story's data, named "data:coasts", which a component imports as
 * `import coasts from "data:coasts"` and reads as JSON, frozen. At rest
 * a data entry is the key its JSON is stored under, by its content
 * (core's data.ts); where code runs it is a module that gives the JSON
 * (dataModule).
 */

/** A session module's name: a lower-case letter, then letters and digits. */
export const MODULE_NAME = /^[a-z][A-Za-z0-9]*$/;

/** What a data entry's name begins with, as a component imports it. */
export const DATA_PREFIX = "data:";

/** A data entry's name: "data:" and a word or a few, joined by dashes. */
export const DATA_NAME = /^data:[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Whether a library entry is a module of shared code, not a component. */
export function isModuleName(name: string): boolean {
  return MODULE_NAME.test(name);
}

/** Whether a library entry is the story's data, "data:coasts". */
export function isDataName(name: string): boolean {
  return name.startsWith(DATA_PREFIX);
}

/** Whether a library entry is a component: neither a module nor data. */
export function isComponentName(name: string): boolean {
  return !isModuleName(name) && !isDataName(name);
}

/**
 * The session modules and data compiled code imports, read from its
 * requires, so a change to a module or to data can be traced to the
 * components it changes: "palette" for "./palette", "data:coasts" for
 * "data:coasts".
 */
export function moduleImports(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(
    /\brequire\(\s*["'](?:\.\/([a-z][A-Za-z0-9]*)(?:\.ts)?|(data:[A-Za-z0-9][A-Za-z0-9._-]*))["']\s*\)/g,
  )) {
    out.add(m[1] ?? m[2]!);
  }
  return [...out];
}

/**
 * The code of a data entry where components run: a module whose
 * default export is the JSON, so `import coasts from "data:coasts"`
 * reads it the same under every compiler. The JSON goes in as a string
 * that JSON.parse reads, which parses faster than a literal and keeps
 * any text in it from being read as code. The linker freezes it.
 */
export function dataModule(json: string): string {
  return `module.exports = { __esModule: true, default: JSON.parse(${JSON.stringify(json)}) };`;
}

/** Whether a data entry's code is its stored key rather than its module. */
export function isDataKey(code: string): boolean {
  return /^data-[0-9a-f]+\.json$/.test(code);
}
