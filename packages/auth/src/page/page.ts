/**
 * The frame every page of sign-in and consent is drawn in: VizMode's
 * lockup, one card, and the links to the site's privacy and terms
 * pages, in the brand's type and colors, light or dark as the system
 * is. No script, and nothing from another origin (util/http.ts).
 */

import { escapeHtml, pageHeaders } from "../util/http.ts";
import { ICONS, LOCKUP } from "./page-marks.ts";
import type { IconName } from "./page-marks.ts";
import { STYLE } from "./page-style.ts";

export interface PageOptions {
  /** The tab's title, before " · VizMode". */
  readonly title: string;
  /** The card's contents, every value in it already escaped. */
  readonly body: string;
  readonly status?: number;
  /** Headers to send too, such as the cookies a page sets. */
  readonly headers?: Headers;
  /** Where the page's form may be redirected, beyond this origin. */
  readonly formTargets?: readonly string[];
  /** Fonts the page shows before anything else, to fetch early. */
  readonly preload?: readonly string[];
}

const FONTS = ["inter-400", "inter-600", "inter-display-600"] as const;

export function page(o: PageOptions): Response {
  const preload = [...FONTS, ...(o.preload ?? [])]
    .map(
      (f) =>
        `<link rel="preload" href="/signin/assets/${f}.woff2" as="font" type="font/woff2" crossorigin>`,
    )
    .join("\n");
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#191919" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="robots" content="noindex">
<title>${escapeHtml(o.title)} · VizMode</title>
<link rel="icon" href="/signin/assets/favicon.svg" type="image/svg+xml">
${preload}
<style>${STYLE}</style>
</head>
<body>
<header class="masthead">${LOCKUP}</header>
<main class="card">
${o.body}
</main>
<footer class="foot"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>
</body>
</html>
`,
    {
      status: o.status ?? 200,
      headers: pageHeaders(o.headers, o.formTargets),
    },
  );
}

/** How a provider is named to a person, by its name in a Profile. */
export function providerName(provider: string): string {
  switch (provider) {
    case "google":
      return "Google";
    case "github":
      return "GitHub";
    case "standin":
      return "the stand-in";
    case "claude":
    case "organization":
      return "Work account";
    default:
      return provider;
  }
}

/** Who is signed in: what the signed-in person's row shows of them. */
export interface Account {
  readonly email: string;
  readonly name: string | null;
  readonly provider: string;
}

/**
 * The signed-in person's row: their initial, their name and email, the
 * provider they came through, and `aside`, such as a way to switch.
 */
export function accountRow(who: Account, aside = ""): string {
  const name = who.name === null || who.name.trim() === "" ? null : who.name;
  const first = escapeHtml(initial(name ?? who.email));
  const via = `<span class="via"> · ${escapeHtml(providerName(who.provider))}</span>`;
  const email = breakableEmail(who.email);
  const lines =
    name === null
      ? `<span class="line"><b>${email}</b>${via}</span>`
      : `<span class="line"><b>${escapeHtml(clip(name, 60))}</b>${via}</span><span class="line dim">${email}</span>`;
  return `<div class="account"><span class="avatar" aria-hidden="true">${first}</span><p class="who"><span class="vh">Signed in as </span>${lines}</p>${aside}</div>`;
}

/** An email, escaped, that a narrow line breaks after its "@" first. */
export function breakableEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return at <= 0
    ? escapeHtml(email)
    : `${escapeHtml(email.slice(0, at + 1))}<wbr>${escapeHtml(email.slice(at + 1))}`;
}

/** A state's icon in its ring, above the heading. */
export function stateIcon(name: IconName): string {
  return `<div class="state">${ICONS[name]}</div>`;
}

/**
 * The first character a person would call the first letter of `text`,
 * capitalized, for a monogram: an app's tile, a person's avatar.
 */
export function initial(text: string): string {
  const first = new Intl.Segmenter("en", { granularity: "grapheme" })
    .segment(text.trim())
    [Symbol.iterator]()
    .next();
  return first.done === true ? "?" : first.value.segment.toUpperCase();
}

/**
 * Text a client or a person chose, cut to `max` characters, so that a
 * name cannot push the page's own words out of view.
 */
export function clip(text: string, max: number): string {
  const graphemes = [
    ...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(
      text.trim(),
    ),
  ].map((s) => s.segment);
  return graphemes.length <= max
    ? graphemes.join("")
    : `${graphemes.slice(0, max - 1).join("")}…`;
}
