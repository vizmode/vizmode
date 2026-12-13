/**
 * A story, embedded in someone else's page. The embed page
 * (/embed/<page>, by the story's page id) is VizMode's own: any site
 * may frame it, it reads no cookie and shows no account, and it plays
 * the story as anyone but its owner sees it (story-page.ts), in the
 * same sandboxed frame as everywhere else, so the story nests three
 * deep: the host's page, the embed page, the sandboxed player. Only a
 * story shared by link or published can be embedded, so unsharing it,
 * or taking it out of the gallery, breaks every embed at once.
 *
 * Here are the code a person copies to embed one, and what /oembed
 * answers for one, so other sites can embed a link pasted into them. A
 * published story's answer names its author, as they asked to be
 * credited (`author_name`), and its Creative Commons license
 * (`license`, `license_url`, as Flickr's oEmbed names them); a story
 * only shared by link has neither, since it was given no license.
 */

import type { UpNextStory } from "./up-next.ts";
import { upNextIn } from "./up-next.ts";
import type { SharedStory, StoryService } from "./contract/contract.ts";
import type { StoryLicense } from "./contract/licenses.ts";
import { licenseFor } from "./contract/licenses.ts";
import { CARD_SIZE } from "./social.ts";
import { isPageId } from "./story-paths.ts";

/**
 * The embed's natural size: the story's 16:9 stage at 960 wide, and room
 * beneath it for the player's bar, as the exported page lays itself out.
 */
export const EMBED_SIZE = { width: 960, height: 600 } as const;

/** What a story is called where it has no title. */
const UNTITLED = "A VizMode story";

/** The embed page's address for a shared story. */
export function embedUrl(origin: string, shareId: string): string {
  return new URL(`/embed/${encodeURIComponent(shareId)}`, origin).toString();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * The snippet a person copies: an iframe that fills the width it is
 * given at the embed's aspect ratio, named for screen readers by the
 * story's title, and loaded only when it comes near the screen.
 */
export function embedCode(
  origin: string,
  story: { readonly shareId: string; readonly title: string | null },
  size: { readonly width: number; readonly height: number } = EMBED_SIZE,
): string {
  const title = escapeHtml(story.title ?? UNTITLED);
  const src = escapeHtml(embedUrl(origin, story.shareId));
  return (
    `<iframe src="${src}" title="${title}" ` +
    `width="${size.width}" height="${size.height}" ` +
    `style="width: 100%; height: auto; aspect-ratio: ${EMBED_SIZE.width} / ${EMBED_SIZE.height}; border: 0;" ` +
    `allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>`
  );
}

/** The oEmbed answer for a shared story (oembed.com, type "rich"). */
export interface OEmbed {
  readonly version: "1.0";
  readonly type: "rich";
  readonly provider_name: "VizMode";
  readonly provider_url: string;
  readonly title: string;
  readonly html: string;
  readonly width: number;
  readonly height: number;
  readonly thumbnail_url: string;
  readonly thumbnail_width: number;
  readonly thumbnail_height: number;
  /** A published story's author, by the name they are credited by. */
  readonly author_name?: string;
  /** A published story's license, by its short name: "CC BY 4.0". */
  readonly license?: string;
  /** Its license's deed. */
  readonly license_url?: string;
}

/** A story an embed plays, and a published one's license. */
export interface Embeddable extends Pick<SharedStory, "shareId" | "title"> {
  readonly license: StoryLicense | null;
  /** The revision anyone plays (the contract's StoryView), or null while one is kept. */
  readonly revision: string | null;
  /** What it shows, as the edge's tags (edge-cache.ts). */
  readonly tags: readonly string[];
  /**
   * The stories after it in its series that its end offers (up-next.ts),
   * as anyone may see them; none where none follows.
   */
  readonly upNext: readonly UpNextStory[];
}

/**
 * The embed's size within a consumer's limits, the aspect ratio kept:
 * never larger than its natural size, and never under 1 pixel.
 */
export function fitEmbed(
  maxwidth?: number,
  maxheight?: number,
): { width: number; height: number } {
  const { width, height } = EMBED_SIZE;
  let scale = 1;
  if (maxwidth !== undefined && maxwidth > 0) {
    scale = Math.min(scale, maxwidth / width);
  }
  if (maxheight !== undefined && maxheight > 0) {
    scale = Math.min(scale, maxheight / height);
  }
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

export function oembed(
  origin: string,
  story: Pick<SharedStory, "shareId" | "title"> &
    Partial<Pick<Embeddable, "license">>,
  limits: {
    readonly maxwidth?: number | undefined;
    readonly maxheight?: number | undefined;
  } = {},
): OEmbed {
  const size = fitEmbed(limits.maxwidth, limits.maxheight);
  return {
    version: "1.0",
    type: "rich",
    provider_name: "VizMode",
    provider_url: new URL("/", origin).toString(),
    title: story.title ?? UNTITLED,
    html: embedCode(origin, story, size),
    width: size.width,
    height: size.height,
    // The story's share card, as its page's og:image is (social.ts).
    thumbnail_url: new URL(
      `/shared/${encodeURIComponent(story.shareId)}/card.png`,
      origin,
    ).toString(),
    thumbnail_width: CARD_SIZE.width,
    thumbnail_height: CARD_SIZE.height,
    ...licensed(story.license ?? null),
  };
}

/** What an oEmbed answer says of a license, if the story has one. */
function licensed(
  license: StoryLicense | null,
): Pick<OEmbed, "author_name" | "license" | "license_url"> {
  const l = license === null ? undefined : licenseFor(license);
  return license === null || l === undefined
    ? {}
    : { author_name: license.credit, license: l.name, license_url: l.deed };
}

/**
 * The page id an oEmbed request's `url` names: a story's page, an older
 * share link, or an embed page on this site, and nothing on any other
 * site.
 */
export function pageIdOf(url: string | null, origin: string): string | null {
  if (url === null) {
    return null;
  }
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.origin !== new URL(origin).origin) {
    return null;
  }
  const m = /^\/(?:story|shared|embed)\/([^/]+)\/?$/.exec(u.pathname);
  const id = m?.[1] ?? null;
  return id !== null && isPageId(id) ? id : null;
}

/**
 * The story an embed plays, as anyone but its owner sees it: one
 * shared by link or published, or null for any other, a private one
 * above all, which the embed answers with 404.
 */
export async function embeddable(
  stories: Pick<StoryService, "story">,
  page: string,
): Promise<Embeddable | null> {
  if (!isPageId(page)) {
    return null;
  }
  const view = await stories.story(page, null);
  return view === null || view.access === "owner"
    ? null
    : {
        shareId: page,
        title: view.story.title,
        license: view.access === "published" ? view.story.license : null,
        revision: view.revision,
        tags: [
          `p:${page}`,
          ...(view.by === null ? [] : [`h:${view.by.handle}`]),
          // A change to its series changes what its end offers.
          ...(view.series == null ? [] : [`s:${view.series.page}`]),
        ],
        upNext: upNextIn(view.series),
      };
}
