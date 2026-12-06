/** Modules the bundler supplies, by kind (wrangler.jsonc's rules). */

/** A migration's SQL, as a Text module. */
declare module "*.sql" {
  const text: string;
  export default text;
}

/** A drawing a page loads, as a Text module. */
declare module "*.svg" {
  const text: string;
  export default text;
}

/** A font a page loads, as a Data module. */
declare module "*.woff2" {
  const bytes: ArrayBuffer;
  export default bytes;
}
