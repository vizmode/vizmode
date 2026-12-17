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

/**
 * A built isolate's code, as the bytes of a Data module, decoded only
 * when the Worker Loader takes it (engine/isolates.ts).
 */
declare module "*.isolate.js" {
  const code: ArrayBuffer;
  export default code;
}

/**
 * An isolate built in modules, packed as the bytes of one Data module
 * (engine/isolates.ts's unpack).
 */
declare module "*.modules.bin" {
  const bytes: ArrayBuffer;
  export default bytes;
}

/** Text the build or the repository supplies: SQL, HTML, JSON. */
declare module "*.txt" {
  const text: string;
  export default text;
}

declare module "*.sql" {
  const text: string;
  export default text;
}

declare module "*.html" {
  const text: string;
  export default text;
}

/**
 * vizmode-auth's sign-in pages' drawings and fonts, which its own
 * bundle supplies (auth/src/page/page-assets.ts), declared here since
 * this Worker's check reads auth's source through its service's types.
 */
declare module "*.svg" {
  const text: string;
  export default text;
}

declare module "*.woff2" {
  const bytes: ArrayBuffer;
  export default bytes;
}

/** MathJax's on-demand font modules, bundled; see scripts/build.ts. */
declare module "vizmode:math-fonts" {
  export const MATH_FONTS: Readonly<Record<string, () => Promise<unknown>>>;
}
