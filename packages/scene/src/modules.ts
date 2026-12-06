/**
 * Session modules by name and by what imports them: plain string work
 * with nothing to load, so a fold (scene/fold) can tell modules from
 * components without the linker, which imports the standard library.
 */

/** A session module's name: a lower-case letter, then letters and digits. */
export const MODULE_NAME = /^[a-z][A-Za-z0-9]*$/;

/** Whether a library entry is a module of shared code, not a component. */
export function isModuleName(name: string): boolean {
  return MODULE_NAME.test(name);
}

/**
 * The session modules compiled code imports, read from its requires,
 * so a change to a module can be traced to the components it changes.
 */
export function moduleImports(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(
    /\brequire\(\s*["']\.\/([a-z][A-Za-z0-9]*)(?:\.ts)?["']\s*\)/g,
  )) {
    out.add(m[1]!);
  }
  return [...out];
}
