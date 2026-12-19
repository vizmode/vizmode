/**
 * Reads an account of the Animal Diversity Web, kept as it came, for what
 * its keywords say of a species (ways.ts).
 */

/** The lists of an account that say where and how its species lives. */
const READ: ReadonlySet<string> = new Set([
  "Biogeographic Regions",
  "Other Geographic Terms",
  "Habitat Regions",
  "Terrestrial Biomes",
  "Aquatic Biomes",
  "Other Habitat Features",
  "Key Behaviors",
  "Primary Diet",
  "Foraging Behavior",
  "Ecosystem Impact",
  "Development - Life Cycle",
]);

/** The rank of what an account is of, as its page says: "Species". */
export function rankOf(html: string): string | undefined {
  return /<h1 class="rank--(\w+)"/.exec(html)?.[1];
}

/**
 * The keywords of an account's lists that are read; none unless the
 * account is of a species. A genus's, a family's or a phylum's lists
 * wherever any of it lives: the water bears' has every habitat there is,
 * and says nothing of one water bear.
 */
export function keywordsOf(html: string): Set<string> {
  const out = new Set<string>();
  if (rankOf(html) !== "Species") {
    return out;
  }
  for (const [, list] of html.matchAll(
    /<ul class="keywords[^"]*">(.*?)<\/ul>/gs,
  )) {
    const head = /keywords-header">\s*(.*?)\s*<\/li>/s.exec(list!)?.[1];
    if (head === undefined || !READ.has(head)) {
      continue;
    }
    for (const [, item] of list!.matchAll(/<li>(.*?)<\/li>/gs)) {
      const word =
        /<a[^>]*>\s*(.*?)\s*<\/a>/s.exec(item!)?.[1] ??
        /<span>\s*(.*?)\s*<\/span>/s.exec(item!)?.[1];
      if (word !== undefined) {
        out.add(word.replace(/\s+/g, " "));
      }
    }
  }
  return out;
}
