/** Modules the bundler supplies, by kind. */

/** A migration's SQL, as a Text module. */
declare module "*.sql" {
  const text: string;
  export default text;
}
