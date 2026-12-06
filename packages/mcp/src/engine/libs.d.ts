/**
 * The library versions an engine isolate was loaded with, made by
 * modules.ts: each version's components and shared modules as
 * functions that run a compiled module in the scope they are given.
 */

type ComponentModule = (
  module: { exports: Record<string, unknown> },
  exports: Record<string, unknown>,
  require: (specifier: string) => unknown,
  math: Math,
  date: undefined,
  setTimeout: undefined,
  setInterval: undefined,
) => void;

declare const versions: readonly (readonly [
  number,
  readonly (readonly [string, ComponentModule])[],
])[];

export default versions;
