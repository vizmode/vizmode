/**
 * The Creative Commons licenses a published story may carry, and the
 * rules for the copies made from it (PLAN.md, "Published stories carry
 * a Creative Commons license").
 *
 * Only the licenses that allow adaptation are offered: CC BY, BY-SA,
 * BY-NC and BY-NC-SA, all 4.0, and the CC0 1.0 dedication. Never
 * NoDerivatives, since copying a story to change it is what the
 * gallery is for. CC BY is the default.
 *
 * A story made from another (a fork) may take only a license Creative
 * Commons' own compatibility chart allows for an adaptation of its
 * original: ShareAlike keeps the original's license, NonCommercial
 * carries forward, and CC0 imposes nothing. Attribution carries too,
 * so a copy of any attributed work can't be dedicated with CC0.
 *
 * Facts only: ids, versions, names, addresses and rules. How a page
 * words a license for a person is the page's (the site's license.ts).
 * It imports only naming.ts, which imports nothing, so the site and the
 * viewer load it alone.
 */

import { withoutControls } from "./naming.ts";

/** A license, by Creative Commons' own short code for it. */
export type LicenseId = "by" | "by-sa" | "by-nc" | "by-nc-sa" | "cc0";

/** One license, at one version. */
export interface License {
  readonly id: LicenseId;
  readonly version: string;
  /** Its short name: "CC BY 4.0". */
  readonly name: string;
  /** Its full title, as its legal code is headed. */
  readonly title: string;
  /** Its SPDX identifier, for machines. */
  readonly spdx: string;
  /** Its deed: the page that says it in plain words, and links the legal code. */
  readonly deed: string;
  /** Whether a copy must credit the author. */
  readonly attribution: boolean;
  /** Whether an adaptation must carry the same license. */
  readonly shareAlike: boolean;
  /** Whether it rules out commercial use. */
  readonly nonCommercial: boolean;
}

function cc(
  id: Exclude<LicenseId, "cc0">,
  title: string,
  shareAlike: boolean,
  nonCommercial: boolean,
): License {
  const code = id.toUpperCase();
  return {
    id,
    version: "4.0",
    name: `CC ${code} 4.0`,
    title: `Creative Commons ${title} 4.0 International`,
    spdx: `CC-${code}-4.0`,
    deed: `https://creativecommons.org/licenses/${id}/4.0/`,
    attribution: true,
    shareAlike,
    nonCommercial,
  };
}

/** Every license publishing offers, the default first, as a choice lists them. */
export const LICENSES: readonly License[] = [
  cc("by", "Attribution", false, false),
  cc("by-sa", "Attribution-ShareAlike", true, false),
  cc("by-nc", "Attribution-NonCommercial", false, true),
  cc("by-nc-sa", "Attribution-NonCommercial-ShareAlike", true, true),
  {
    id: "cc0",
    version: "1.0",
    name: "CC0 1.0",
    title: "CC0 1.0 Universal",
    spdx: "CC0-1.0",
    deed: "https://creativecommons.org/publicdomain/zero/1.0/",
    attribution: false,
    shareAlike: false,
    nonCommercial: false,
  },
];

export const LICENSE_IDS: readonly LicenseId[] = LICENSES.map((l) => l.id);

/** What publishing offers first: CC BY 4.0. */
export const DEFAULT_LICENSE: LicenseId = "by";

export function isLicenseId(value: unknown): value is LicenseId {
  return (LICENSE_IDS as readonly unknown[]).includes(value);
}

/**
 * A license by its id, at the version given, or the one offered now;
 * undefined for any other.
 */
export function licenseOf(id: unknown, version?: string): License | undefined {
  return LICENSES.find(
    (l) => l.id === id && (version === undefined || l.version === version),
  );
}

/**
 * A story's license as its publication records it: which, at which
 * version, and the name its author asked to be credited by. A copy
 * made from it records the same, as the license its original gave it.
 */
export interface StoryLicense {
  readonly id: LicenseId;
  readonly version: string;
  readonly credit: string;
}

/** The license a StoryLicense names: the fixed set's, or undefined. */
export function licenseFor(
  license: Pick<StoryLicense, "id" | "version">,
): License | undefined {
  return licenseOf(license.id, license.version);
}

/** A StoryLicense read from elsewhere, or undefined for anything else. */
export function readStoryLicense(value: unknown): StoryLicense | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const o = value as Record<string, unknown>;
  const credit = typeof o["credit"] === "string" ? creditOf(o["credit"]) : null;
  if (
    typeof o["version"] !== "string" ||
    licenseOf(o["id"], o["version"]) === undefined ||
    credit === null
  ) {
    return undefined;
  }
  return { id: o["id"] as LicenseId, version: o["version"], credit };
}

/**
 * The licenses a story made from one under `original` may be published
 * under, in LICENSES' order, as Creative Commons' compatibility chart
 * allows an adaptation: anything of a CC0 original, or with no
 * original at all (null), or of one the author owns themselves.
 */
export function adaptationLicenses(
  original: LicenseId | null,
): readonly LicenseId[] {
  const from = original === null ? undefined : licenseOf(original);
  if (from === undefined || !from.attribution) {
    return LICENSE_IDS;
  }
  if (from.shareAlike) {
    return [from.id];
  }
  return LICENSES.filter(
    (l) => l.attribution && (!from.nonCommercial || l.nonCommercial),
  ).map((l) => l.id);
}

/** The license to offer first among those allowed: CC BY where it may be. */
export function defaultLicense(allowed: readonly LicenseId[]): LicenseId {
  return allowed.includes(DEFAULT_LICENSE)
    ? DEFAULT_LICENSE
    : (allowed[0] ?? DEFAULT_LICENSE);
}

/**
 * The license a story is published under when its author chose
 * `chosen` for many stories at once (a series): `chosen` where the
 * story may take it; otherwise the allowed one nearest it, the one
 * differing in the fewest of attribution, ShareAlike and NonCommercial,
 * the earlier in LICENSES' order on a tie. Undefined where the story may
 * take none (a copy of a story never published).
 */
export function closestLicense(
  chosen: LicenseId,
  allowed: readonly LicenseId[],
): LicenseId | undefined {
  if (allowed.includes(chosen)) {
    return chosen;
  }
  const want = licenseOf(chosen);
  if (want === undefined) {
    return undefined;
  }
  const apart = (id: LicenseId): number => {
    const l = licenseOf(id)!;
    return (
      Number(l.attribution !== want.attribution) +
      Number(l.shareAlike !== want.shareAlike) +
      Number(l.nonCommercial !== want.nonCommercial)
    );
  };
  let best: LicenseId | undefined;
  for (const id of LICENSE_IDS) {
    if (
      allowed.includes(id) &&
      (best === undefined || apart(id) < apart(best))
    ) {
      best = id;
    }
  }
  return best;
}

/** The longest name an author may be credited by. */
export const CREDIT_LIMIT = 80;

/**
 * Characters a credit may not hold: controls, and the marks that turn
 * text around or hide it (bidirectional overrides and isolates, zero
 * widths), which could make a name read as another.
 */
const UNSAFE = /[\p{Cc}\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/u;

/**
 * The name an author asked to be credited by, as it is kept: trimmed,
 * its spaces single, at most CREDIT_LIMIT characters; or null for one
 * that is empty, too long, or holds characters a credit may not.
 * Pseudonyms are welcome: it need not be the account's name.
 */
export function creditOf(text: string): string | null {
  const clean = withoutControls(text.normalize("NFC"))
    .replace(/\s+/g, " ")
    .trim();
  if (clean === "" || UNSAFE.test(clean) || clean.length > CREDIT_LIMIT) {
    return null;
  }
  return clean;
}
