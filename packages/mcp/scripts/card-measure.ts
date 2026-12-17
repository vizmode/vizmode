/**
 * Measures drawing share cards as the card isolate draws them: fontkit
 * composing the SVG, then resvg's WebAssembly build, the one workerd
 * runs, rather than the native one scripts/cards.ts uses.
 *
 *   node scripts/card-measure.ts <stories.json>
 *
 * Prints each card's time to compose and to rasterize, after a first,
 * cold card, and the median of each.
 */

import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import type { CardFacts } from "../src/card/card.ts";
import { cardKit, cardSvg } from "../src/card/card-draw.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const require = createRequire(import.meta.url);

const [list] = process.argv.slice(2);
if (list === undefined) {
  console.error("usage: node scripts/card-measure.ts <stories.json>");
  process.exit(2);
}
const stories = JSON.parse(await fs.readFile(list, "utf8")) as (CardFacts & {
  readonly name: string;
  readonly poster: string;
})[];
await initWasm(
  await fs.readFile(
    path.join(
      path.dirname(require.resolve("@resvg/resvg-wasm")),
      "index_bg.wasm",
    ),
  ),
);
const t0 = performance.now();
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
console.log(`faces parsed in ${(performance.now() - t0).toFixed(1)} ms`);
const compose: number[] = [];
const raster: number[] = [];
const sizes: number[] = [];
for (const [i, story] of stories.entries()) {
  const poster = await fs.readFile(
    path.resolve(path.dirname(list), story.poster),
  );
  const a = performance.now();
  const svg = cardSvg(story, poster, kit);
  const b = performance.now();
  const resvg = new Resvg(svg, { font: { loadSystemFonts: false } });
  const image = resvg.render();
  resvg.free();
  const png = image.asPng();
  image.free();
  const c = performance.now();
  console.log(
    `${story.name.padEnd(28)} compose ${(b - a).toFixed(1).padStart(6)} ms  rasterize ${(c - b).toFixed(1).padStart(6)} ms  ${(png.length / 1024).toFixed(0)} KiB`,
  );
  if (i > 0) {
    compose.push(b - a);
    raster.push(c - b);
    sizes.push(png.length);
  }
}
const median = (xs: number[]) => [...xs].sort((x, y) => x - y)[xs.length >> 1]!;
console.log(
  `median, after the first: compose ${median(compose).toFixed(1)} ms, rasterize ${median(raster).toFixed(1)} ms, ${(median(sizes) / 1024).toFixed(0)} KiB`,
);
