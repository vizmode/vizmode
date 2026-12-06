/**
 * Cuts the fonts sign-in's pages use into assets/fonts/, as WOFF2:
 *
 * - Inter Regular and SemiBold, the brand's text faces, from the
 *   scene's own files, cut to Latin and its punctuation (a person's
 *   name or email in another script falls back to the system's face);
 * - Google Sans Medium, which Google's sign-in branding guidelines set
 *   the "Continue with Google" button in, cut to the letters of the
 *   provider buttons. It is not in the repository whole: pass the
 *   variable font from github.com/google/fonts (ofl/googlesans), which
 *   is under the SIL Open Font License with no reserved names.
 *
 *     node scripts/fonts.ts path/to/GoogleSans[GRAD,opsz,wght].ttf
 *
 * The outputs are committed, so the Worker and its tests need neither
 * the sources nor this script. Inter Display comes from brand/fonts as
 * it is.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "../../..");
const out = path.join(here, "../assets/fonts");

function range(from: number, to: number): string {
  let s = "";
  for (let c = from; c <= to; c++) {
    s += String.fromCodePoint(c);
  }
  return s;
}

/** Latin, Latin-1, Latin Extended-A, general punctuation, and a few signs. */
const TEXT =
  range(0x20, 0x7e) +
  range(0xa0, 0x17f) +
  range(0x2010, 0x2027) +
  range(0x2030, 0x203a) +
  "→←↗×−";

/** Every letter a provider button can show. */
const BUTTONS = "Continue with Google GitHub the stand-in";

const googleSans = process.argv[2];
if (googleSans === undefined) {
  console.error("usage: node scripts/fonts.ts path/to/GoogleSans.ttf");
  process.exit(2);
}

await fs.mkdir(out, { recursive: true });

for (const [from, to] of [
  ["Inter-Regular.ttf", "inter-400.woff2"],
  ["Inter-SemiBold.ttf", "inter-600.woff2"],
] as const) {
  const source = await fs.readFile(
    path.join(repo, "packages/scene/fonts", from),
  );
  const cut = await subsetFont(source, TEXT, { targetFormat: "woff2" });
  await fs.writeFile(path.join(out, to), cut);
  console.log(`${to}: ${cut.byteLength} bytes`);
}

const cut = await subsetFont(await fs.readFile(googleSans), BUTTONS, {
  targetFormat: "woff2",
  // Medium, at the smallest optical size the font has, as the
  // guidelines' 14 px text asks, and no grade.
  variationAxes: { wght: 500, opsz: 17, GRAD: 0 },
});
await fs.writeFile(path.join(out, "google-sans-500.woff2"), cut);
console.log(`google-sans-500.woff2: ${cut.byteLength} bytes`);
