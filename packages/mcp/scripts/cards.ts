/**
 * Draws share cards (src/card/card-draw.ts) from posters on disk, to
 * look at while the card's design changes, with resvg-js as the local
 * host rasterizes:
 *
 *   node scripts/cards.ts <stories.json> <out-dir>
 *
 * `stories.json` lists `{ "poster": "<png path>", "title", "category",
 * "seconds", "name" }`, a poster's path relative to the file. Each card
 * is written to `<out-dir>/<name>.png`, with how long it took to draw.
 */

import { renderAsync } from "@resvg/resvg-js";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { CardFacts } from "../src/card/card.ts";
import { cardKit, cardSvg } from "../src/card/card-draw.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));

interface Listed extends CardFacts {
  readonly name: string;
  readonly poster: string;
}

const [list, out] = process.argv.slice(2);
if (list === undefined || out === undefined) {
  console.error("usage: node scripts/cards.ts <stories.json> <out-dir>");
  process.exit(2);
}
const stories = JSON.parse(await fs.readFile(list, "utf8")) as Listed[];
const kit = cardKit({
  display: await fs.readFile(
    path.join(repo, "brand/fonts/InterDisplay-SemiBold.woff2"),
  ),
  strong: await fs.readFile(
    path.join(repo, "packages/scene/fonts/Inter-SemiBold.ttf"),
  ),
  text: await fs.readFile(
    path.join(repo, "packages/scene/fonts/Inter-Regular.ttf"),
  ),
  symbols: await fs.readFile(
    path.join(repo, "packages/scene/fonts/JetBrainsMono-Bold.ttf"),
  ),
  lockup: await fs.readFile(
    path.join(repo, "brand/kit/svg/vizmode-lockup-dark.svg"),
    "utf8",
  ),
});
await fs.mkdir(out, { recursive: true });
for (const story of stories) {
  const poster = await fs.readFile(
    path.resolve(path.dirname(list), story.poster),
  );
  const t0 = performance.now();
  const svg = cardSvg(story, poster, kit);
  const t1 = performance.now();
  const png = (
    await renderAsync(svg, { font: { loadSystemFonts: false } })
  ).asPng();
  const t2 = performance.now();
  await fs.writeFile(path.join(out, `${story.name}.png`), png);
  console.log(
    `${story.name.padEnd(28)} svg ${(t1 - t0).toFixed(1).padStart(6)} ms  png ${(t2 - t1).toFixed(1).padStart(6)} ms  ${(png.length / 1024).toFixed(0)} KiB`,
  );
}
