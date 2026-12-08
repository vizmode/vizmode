/**
 * Fetches the home page's featured stories (src/featured.ts) from the
 * live gallery, once, for a maintainer to commit after changing the
 * list:
 *
 *   pnpm --filter @vizmode/site featured
 *
 * It walks the public gallery's pages (/gallery.json, what the search
 * island reads) for each id's card, a story's or a series', and refuses,
 * writing nothing, if any id is not there: only a published story, or a
 * series shown in the gallery, is. Then it fetches each one's posters,
 * dark and light, as the gallery's cards show them
 * (/gallery/<id>/poster.png, a series' its cover's), and writes
 * src/featured.json, the compact cards in the list's order, and
 * featured/<id>.png and featured/<id>-light.png, removing posters no
 * longer listed. The build copies the posters to public/featured/ and
 * never touches the network.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CompactSeries,
  CompactStory,
  GalleryPage,
} from "../src/contract/contract.ts";
import { FEATURED, featuredPoster } from "../src/featured.ts";
import { lightPoster } from "../src/poster.ts";

const SITE = "https://vizmode.ai";
const site = fileURLToPath(new URL("../", import.meta.url));
const posters = path.join(site, "featured");
const cardsFile = path.join(site, "src/featured.json");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fail(message: string): never {
  console.error(`vizmode site featured: ${message}`);
  process.exit(1);
}

const twice = FEATURED.filter((id, i) => FEATURED.indexOf(id) !== i);
if (twice.length > 0) {
  fail(`listed more than once in src/featured.ts: ${twice.join(", ")}`);
}

// Every page of the gallery, until each listed id is found.
const found = new Map<string, CompactStory | CompactSeries>();
/** Where each listed id's poster is in the gallery: a series' cover's. */
const posterOf = new Map<string, string>();
let cursor: string | null = null;
do {
  const url = new URL("/gallery.json", SITE);
  if (cursor !== null) {
    url.searchParams.set("cursor", cursor);
  }
  const res = await fetch(url);
  if (!res.ok) {
    fail(`${url.href} answered ${res.status}; try again later`);
  }
  const page = (await res.json()) as GalleryPage;
  for (const s of page.stories) {
    if (!FEATURED.includes(s.id)) {
      continue;
    }
    if (s.kind === "series") {
      found.set(s.id, {
        kind: "series",
        id: s.id,
        title: s.title,
        stories: s.stories,
        cover: s.cover,
      });
      posterOf.set(s.id, s.cover.id);
    } else {
      found.set(s.id, {
        id: s.id,
        page: s.page,
        title: s.title,
        durationSeconds: s.durationSeconds,
      });
      posterOf.set(s.id, s.id);
    }
  }
  cursor = page.next;
} while (cursor !== null && found.size < FEATURED.length);

const missing = FEATURED.filter((id) => !found.has(id));
if (missing.length > 0) {
  fail(
    `not published in the gallery at ${SITE}, so it can't be featured; nothing was written: ${missing.join(", ")}`,
  );
}

// Each story's posters, dark and light, checked to be PNGs.
const files = new Map<string, Buffer>();
for (const id of FEATURED) {
  for (const [from, to] of [
    [`/gallery/${posterOf.get(id)}/poster.png`, featuredPoster(id)],
    [
      `/gallery/${posterOf.get(id)}/poster-light.png`,
      lightPoster(featuredPoster(id)),
    ],
  ] as const) {
    const res = await fetch(new URL(from, SITE));
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!res.ok || !bytes.subarray(0, PNG.length).equals(PNG)) {
      fail(
        `${SITE}${from} answered ${res.status} without a PNG; try again later`,
      );
    }
    files.set(path.basename(to), bytes);
  }
}

await fs.mkdir(posters, { recursive: true });
for (const name of await fs.readdir(posters)) {
  if (!files.has(name)) {
    await fs.rm(path.join(posters, name));
  }
}
for (const [name, bytes] of files) {
  await fs.writeFile(path.join(posters, name), bytes);
}
const cards = FEATURED.map((id) => found.get(id));
await fs.writeFile(cardsFile, `${JSON.stringify(cards, null, 2)}\n`);

for (const id of FEATURED) {
  console.log(`${id}  ${found.get(id)?.title}`);
}
console.log(
  `wrote ${path.relative(site, cardsFile)} and ${files.size} posters in featured/; commit them and deploy`,
);
