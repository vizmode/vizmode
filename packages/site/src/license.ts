/**
 * How the site words a story's Creative Commons license: on the publish
 * step, where the author chooses one; on the story's page, its embed's
 * oEmbed answer and the gallery's card, where everyone else reads it;
 * and in the downloads, as the notice a copy carries. The licenses and
 * their rules are core's (contract/licenses.ts); the words are here.
 *
 * The notices follow Creative Commons' own license chooser: "Title ©
 * 2026 by Name is licensed under CC BY 4.0", or "is marked with CC0
 * 1.0", with the license's name linking its deed.
 */

import type { MadeFrom } from "./contract/contract.ts";
import type { LicenseId, StoryLicense } from "./contract/licenses.ts";
import { licenseFor, licenseOf } from "./contract/licenses.ts";

/** A license's short name, "CC BY-SA 4.0", for one of the fixed set. */
export function licenseName(id: LicenseId): string {
  return licenseOf(id)?.name ?? id;
}

/**
 * A story's license as a gallery card says it, quietly: its short code,
 * "CC BY-SA", and, on hover, its name and credit. Undefined for none.
 */
export function cardLicense(
  license: StoryLicense | null,
): { readonly code: string; readonly title: string } | undefined {
  const l = license === null ? undefined : licenseFor(license);
  return license === null || l === undefined
    ? undefined
    : {
        code: l.name.replace(/ [\d.]+$/, ""),
        title: `${l.name}, by ${license.credit}`,
      };
}

/**
 * What each license lets everyone else do, in plain words, for the
 * person choosing one: the publish step's line beneath its choice.
 */
export const LICENSE_WORDS: Readonly<Record<LicenseId, string>> = {
  by: "Anyone may share and adapt it, even commercially, as long as they credit you.",
  "by-sa":
    "Anyone may share and adapt it, even commercially, if they credit you and share what they make under the same license.",
  "by-nc":
    "Anyone may share and adapt it, but not commercially, as long as they credit you.",
  "by-nc-sa":
    "Anyone may share and adapt it, but not commercially, if they credit you and share what they make under the same license.",
  cc0: "You give up your rights to it: anyone may use it for anything, without crediting you.",
};

/** Each license as the publish step's choice lists it: its name, and what it is. */
export const LICENSE_OPTIONS: Readonly<Record<LicenseId, string>> = {
  by: "CC BY 4.0 · Attribution",
  "by-sa": "CC BY-SA 4.0 · ShareAlike",
  "by-nc": "CC BY-NC 4.0 · NonCommercial",
  "by-nc-sa": "CC BY-NC-SA 4.0 · NonCommercial, ShareAlike",
  cc0: "CC0 1.0 · No rights reserved",
};

/**
 * Where a copy came from and what that asks of it, said once beneath
 * the license choice: "Made from “Title” by Name under CC BY-SA 4.0,
 * which carries to copies." Null where its original asks nothing, as a
 * CC0 one, or the person's own, which leaves every license open.
 */
export function carriedWords(
  made: MadeFrom | null,
  allowed: readonly LicenseId[],
): string | null {
  const given = made?.license ?? null;
  const license = given === null ? undefined : licenseFor(given);
  if (
    made === null ||
    given === null ||
    license === undefined ||
    allowed.length === 0 ||
    allowed.length === LICENSE_COUNT
  ) {
    return null;
  }
  const title = made.title === null ? "another story" : `“${made.title}”`;
  const from = `Made from ${title} by ${given.credit} under ${license.name}`;
  return license.shareAlike
    ? `${from}, which carries to copies.`
    : license.nonCommercial
      ? `${from}, so this copy stays noncommercial.`
      : `${from}, so this copy keeps crediting it.`;
}

/** How many licenses there are to choose from, when nothing limits them. */
const LICENSE_COUNT = Object.keys(LICENSE_WORDS).length;

/** The year a notice gives, from an ISO time. */
function yearOf(iso: string): string {
  return String(new Date(iso).getUTCFullYear());
}

/**
 * The notice a story's copies carry, as words: "“Title” © 2026 by Name
 * is licensed under CC BY 4.0", or, for CC0, "“Title” by Name is marked
 * with CC0 1.0".
 */
export function noticeText(
  title: string,
  license: StoryLicense,
  publishedAt: string,
): string {
  const l = licenseFor(license);
  if (l === undefined) {
    return `“${title}” by ${license.credit}`;
  }
  return l.attribution
    ? `“${title}” © ${yearOf(publishedAt)} by ${license.credit} is licensed under ${l.name}`
    : `“${title}” by ${license.credit} is marked with ${l.name}`;
}

/** The credit a copy gives its original: "Made from “Title” by Name, CC BY 4.0". */
export function madeFromText(made: MadeFrom): string {
  const title = made.title === null ? "another story" : `“${made.title}”`;
  const l = made.license;
  const license = l === null ? undefined : licenseFor(l);
  return l === null || license === undefined
    ? `Made from ${title}`
    : `Made from ${title} by ${l.credit}, ${license.name}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** What a downloaded page is given to carry its license (licensedPage). */
export interface PageLicense {
  readonly title: string;
  /** The story's page on the site: where it is from, as CC's notice links it. */
  readonly url: string;
  readonly license: StoryLicense;
  readonly publishedAt: string;
  readonly madeFrom: MadeFrom | null;
  /** The site's origin, for a link to the original's page. */
  readonly origin: string;
}

/**
 * The markup a downloaded page's head gains: the license as a link
 * machines read (rel="license"), and the author's name.
 */
export function licenseHead(p: PageLicense): string {
  const l = licenseFor(p.license);
  if (l === undefined) {
    return "";
  }
  return [
    `<link rel="license" href="${escapeHtml(l.deed)}" />`,
    `<meta name="author" content="${escapeHtml(p.license.credit)}" />`,
    `<meta name="dcterms.license" content="${escapeHtml(l.deed)}" />`,
    `<meta name="dcterms.rightsHolder" content="${escapeHtml(p.license.credit)}" />`,
  ].join("\n    ");
}

/**
 * The visible notice a downloaded page gains, as Creative Commons'
 * chooser marks a work up (RDFa: cc:attributionName, rel="license"),
 * and the style that sets it in a strip beneath the player. Its colors
 * are the player's own (packages/viewer's style.css), in either theme.
 */
export function licenseFooter(p: PageLicense): string {
  const l = licenseFor(p.license);
  if (l === undefined) {
    return "";
  }
  const title = `<a property="dct:title" rel="cc:attributionURL" href="${escapeHtml(p.url)}">${escapeHtml(p.title)}</a>`;
  const by = `<span property="cc:attributionName">${escapeHtml(p.license.credit)}</span>`;
  const name = `<a rel="license" href="${escapeHtml(l.deed)}">${escapeHtml(l.name)}</a>`;
  const notice = l.attribution
    ? `${title} © ${yearOf(p.publishedAt)} by ${by} is licensed under ${name}`
    : `${title} by ${by} is marked with ${name}`;
  const original =
    p.madeFrom === null
      ? ""
      : ` <span class="vizmode-made-from">· ${madeFromHtml(p.madeFrom, p.origin)}</span>`;
  return `<style>${FOOTER_STYLE}</style>
    <footer class="vizmode-license" xmlns:cc="http://creativecommons.org/ns#" xmlns:dct="http://purl.org/dc/terms/"><p>${notice}${original}</p></footer>
  `;
}

/** A copy's credit to its original, as markup: its page linked while it has one. */
function madeFromHtml(made: MadeFrom, origin: string): string {
  const named = made.title === null ? "another story" : `“${made.title}”`;
  const title =
    made.id === null
      ? escapeHtml(named)
      : `<a href="${escapeHtml(new URL(`/gallery/${encodeURIComponent(made.id)}`, origin).toString())}">${escapeHtml(named)}</a>`;
  const l = made.license;
  const license = l === null ? undefined : licenseFor(l);
  return l === null || license === undefined
    ? `Made from ${title}`
    : `Made from ${title} by ${escapeHtml(l.credit)}, <a href="${escapeHtml(license.deed)}">${escapeHtml(license.name)}</a>`;
}

/**
 * The strip: the page becomes a column, the player above and the
 * notice beneath it, each in the player's colors. Old pages' players
 * are styled by the same names, so a page published before this reads
 * the same. Hidden in fullscreen, where only the story shows.
 */
const FOOTER_STYLE = `
body { position: fixed; inset: 0; display: flex; flex-direction: column; }
body > .viewer:not(.framed) { position: relative; inset: auto; flex: 1; min-height: 0; }
.vizmode-license { order: 1; flex: none; padding: 7px 16px calc(7px + env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: var(--bar); color: var(--dim); font: 12px/1.45 "Inter", system-ui, sans-serif; text-align: center; }
.vizmode-license p { margin: 0; }
.vizmode-license a { color: inherit; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
.vizmode-license a:hover { color: var(--ink); text-decoration-color: currentColor; }
:fullscreen .vizmode-license, :root:fullscreen .vizmode-license { display: none; }
`
  .trim()
  .replace(/\s*\n\s*/g, " ");

/** What a video's file says of its rights (packages/viewer's video/rights.ts). */
export interface VideoRights {
  readonly credit: string;
  /** Its copyright notice: who holds it, the license, and the deed. */
  readonly copyright: string;
  /** The license's deed, for players and tools that read a license tag. */
  readonly license: string;
}

/** A published story's video rights, from its license. */
export function videoRights(
  license: StoryLicense,
  publishedAt: string,
  madeFrom: MadeFrom | null,
): VideoRights | undefined {
  const l = licenseFor(license);
  if (l === undefined) {
    return undefined;
  }
  const own = l.attribution
    ? `© ${yearOf(publishedAt)} ${license.credit}. Licensed under ${l.name}: ${l.deed}`
    : `${license.credit} marked this work with ${l.name}: ${l.deed}`;
  return {
    credit: license.credit,
    copyright: madeFrom === null ? own : `${own}. ${madeFromText(madeFrom)}.`,
    license: l.deed,
  };
}
