/**
 * The `<meta>` tags of a page's HTML, read the way a link unfurler
 * reads them: every tag with a `property` or `name` and a `content`,
 * in order, its entities decoded. A parser of the tests' own, so the
 * tags a page sends are checked as a crawler finds them, not as the
 * code that wrote them meant them.
 */

export interface MetaTag {
  /** Its `property` (Open Graph) or `name` (Twitter, and the rest). */
  readonly key: string;
  readonly content: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decoded(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, e: string) => {
    if (e[0] === "#") {
      const n =
        e[1] === "x" || e[1] === "X"
          ? Number.parseInt(e.slice(2), 16)
          : Number.parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[e.toLowerCase()] ?? whole;
  });
}

/** The page's meta tags that carry a property or name and a content. */
export function metaTags(html: string): MetaTag[] {
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? html;
  const tags: MetaTag[] = [];
  for (const [, attrs] of head.matchAll(/<meta\b([^>]*)>/gi)) {
    const a = new Map<string, string>();
    for (const [, name, dq, sq, bare] of attrs!.matchAll(
      /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
    )) {
      a.set(name!.toLowerCase(), decoded(dq ?? sq ?? bare ?? ""));
    }
    const key = a.get("property") ?? a.get("name");
    const content = a.get("content");
    if (key !== undefined && content !== undefined) {
      tags.push({ key, content });
    }
  }
  return tags;
}

/** The one tag by this key's content; fails if there is none or several. */
export function metaOf(tags: readonly MetaTag[], key: string): string {
  const found = tags.filter((t) => t.key === key);
  if (found.length !== 1) {
    throw new Error(`${found.length} tags named ${key}`);
  }
  return found[0]!.content;
}

/** A PNG's width and height, from its header; null if it is not a PNG. */
export function pngSize(
  bytes: Uint8Array,
): { readonly width: number; readonly height: number } | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (
    bytes.length < 24 ||
    signature.some((b, i) => bytes[i] !== b) ||
    String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR"
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
