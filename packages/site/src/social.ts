/**
 * What a page tells the sites a link to it is pasted into (X, Slack,
 * iMessage, LinkedIn, Discord and the rest): Open Graph and Twitter
 * card tags, written once here and set in every page's head by
 * Layout.astro.
 *
 * Every page shows a picture of 1200 × 630, the size each of them crops
 * least. The site's own pages show the site's card (brand/kit). A
 * story's page shows the story's own card, drawn by the story service
 * (the contract's `card`, story-page.ts's serveStoryCard): its poster
 * framed as a player, with its title, category and running time. A
 * story is a video page (`video.other`), with its length where it is
 * known.
 *
 * X's player card, which would play the story in the timeline, is left
 * out on purpose: X shows one only for a site with an X account named
 * in `twitter:site`, and only once X has approved the domain, and
 * VizMode has neither. A page asking for a player card without them
 * gets no card at all, where `summary_large_image` always shows the
 * story's card. The oEmbed link (oembed.ts) carries the playable embed
 * for every site that reads it.
 */

import { storyPath } from "./story-paths.ts";

/** The size of every card this site shows, the site's and each story's. */
export const CARD_SIZE = { width: 1200, height: 630 } as const;

/** The site's own card, a path on the site. */
export const SITE_CARD = "/social-card.png";

/** What the site's card shows, for whoever can't see it. */
export const SITE_CARD_ALT =
  "VizMode: Claude explains with a live, narrated scene.";

/** A story's card, a path on the site, for whoever asks. */
export function storyCardPath(page: string): string {
  return `${storyPath(page)}/card.png`;
}

/** What a story's card shows, for whoever can't see it. */
export function storyCardAlt(title: string): string {
  return `${title}: a narrated, animated VizMode story`;
}

/** What a page says of itself to a site its link is pasted into. */
export interface Social {
  /** A story's page is a video's (`video.other`); any other, a website. */
  readonly type: "website" | "video.other";
  readonly title: string;
  readonly description: string;
  /** The page's canonical address. */
  readonly url: string;
  /** Its card: an absolute address, and what it shows. */
  readonly image: { readonly url: string; readonly alt: string };
  /** A story's length, in seconds, where it is known. */
  readonly seconds?: number;
}

/** One tag: Open Graph's by `property`, Twitter's by `name`. */
export type SocialTag =
  | { readonly property: string; readonly content: string }
  | { readonly name: string; readonly content: string };

/** The tags, in the order a page's head lists them. */
export function socialTags(page: Social): SocialTag[] {
  const og = (property: string, content: string) => ({ property, content });
  const tw = (name: string, content: string) => ({ name, content });
  const seconds =
    page.type === "video.other" &&
    page.seconds !== undefined &&
    page.seconds >= 1
      ? [og("video:duration", String(Math.round(page.seconds)))]
      : [];
  return [
    og("og:type", page.type),
    og("og:site_name", "VizMode"),
    og("og:title", page.title),
    og("og:description", page.description),
    og("og:url", page.url),
    og("og:image", page.image.url),
    og("og:image:type", "image/png"),
    og("og:image:width", String(CARD_SIZE.width)),
    og("og:image:height", String(CARD_SIZE.height)),
    og("og:image:alt", page.image.alt),
    ...seconds,
    tw("twitter:card", "summary_large_image"),
    tw("twitter:title", page.title),
    tw("twitter:description", page.description),
    tw("twitter:image", page.image.url),
    tw("twitter:image:alt", page.image.alt),
  ];
}
