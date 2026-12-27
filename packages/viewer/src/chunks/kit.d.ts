/**
 * The scene's modules a player lends the chunks of its drawings, by
 * file, each with the exports they take: made by the player's build
 * (scripts/drawings.ts).
 */
declare module "vizmode:kit" {
  const kit: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  export default kit;
}
