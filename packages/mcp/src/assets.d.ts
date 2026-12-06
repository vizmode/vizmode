/** Modules the bundlers and the Worker Loader supply, by kind. */

declare module "*.ttf" {
  const bytes: ArrayBuffer;
  export default bytes;
}

declare module "*.otf" {
  const bytes: ArrayBuffer;
  export default bytes;
}

/** WebAssembly, loaded into an isolate as a compiled module. */
declare module "*.wasm" {
  const module: WebAssembly.Module;
  export default module;
}

/** The bytes of a WebAssembly file, to load into another isolate. */
declare module "*.wasm.bin" {
  const bytes: ArrayBuffer;
  export default bytes;
}

/** A built isolate's code, as text to hand the Worker Loader. */
declare module "*.isolate.js" {
  const code: string;
  export default code;
}

/** MathJax's on-demand font modules, bundled; see scripts/build.ts. */
declare module "vizmode:math-fonts" {
  export const MATH_FONTS: Readonly<Record<string, () => Promise<unknown>>>;
}
