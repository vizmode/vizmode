/**
 * Sharing by link, as a story's MCP endpoint does it, for both who ask:
 * the in-chat view's Share popover, through its app-only tools
 * (share-tools.ts), and the model, through scene_share (core's
 * sharing.ts), which does what the popover does and no more. Who may
 * change what is decided here, once, for both.
 *
 * The Worker sent the call to this story only because the `session` it
 * names is the person's (service.ts), and the story let it in only for
 * its own studio (story-domain.ts). Each operation asks the person's
 * studio again, as the site does (site-ops.ts), before the
 * PublicDomain, which refuses a change to any other studio's row, is
 * asked to change anything. The link and the embed are the site's, as
 * its own share sheet makes them.
 *
 * A series is shared as the site's own series sheet shares it
 * (site-series.ts's shareSeries): its link alone, never its stories,
 * and it has no embed.
 */

import type {
  AccountKind,
  Session,
  SeriesSharing,
  Sharer,
  SharingRefusal,
  StorySharing,
} from "@vizmode/core/hosted";
import { embedCode } from "@vizmode/site/embed";
import type { MyStory } from "@vizmode/site/contract";
import type { SeriesOutcome } from "@vizmode/site/series";
import { seriesUrl } from "@vizmode/site/series-paths";
import { storyUrl } from "@vizmode/site/story-paths";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import * as SiteOps from "../site/site-ops.ts";
import * as SiteSeries from "../site/site-series.ts";
import type * as Story from "../story/story.ts";

/** The story an MCP request reached, and whose call it is. */
export interface SharingStory {
  readonly env: Env;
  readonly caller: Story.Caller;
  session(): Promise<Session>;
}

/**
 * The story this request is for, as the site lists it to the person,
 * or null: a story their studio does not hold.
 */
export async function ownStory(s: SharingStory): Promise<MyStory | null> {
  const current = await s.session();
  return SiteOps.myStory(s.env, s.caller.studioId, current.record.id);
}

/** Whose account this is, asked of vizmode-auth once per call. */
export async function accountOf(s: SharingStory): Promise<AccountKind> {
  return (await s.env.AUTH.isMemberAccount(s.caller.studioId))
    ? "work"
    : "personal";
}

/** A story's link, and whether it is shared or in the gallery. */
export async function storyLink(
  s: SharingStory,
  story: MyStory,
): Promise<Omit<StorySharing, "embed">> {
  return {
    url: storyUrl(s.env.VIZMODE_APP_ORIGIN, story.page),
    shared: story.share !== null,
    published: story.publication?.state === "published",
    account: await accountOf(s),
  };
}

/**
 * Turns the story's link on or off, and answers the story as it then
 * stands; one with no beats is not shared.
 */
export async function setStorySharing(
  s: SharingStory,
  story: MyStory,
  shared: boolean,
): Promise<MyStory | SharingRefusal> {
  const owner = { storyId: story.id, studioId: s.caller.studioId };
  if (shared) {
    if ((await s.session()).record.beats.length === 0) {
      return "empty";
    }
    await SiteOps.shareStory(s.env, owner);
  } else {
    await publicDomain(s.env).unshare(owner);
  }
  return (
    (await SiteOps.myStory(s.env, owner.studioId, owner.storyId)) ?? "unknown"
  );
}

/**
 * The code that embeds the story in a web page, which plays from its
 * link: null while it is neither shared nor published.
 */
export function embedOf(env: Env, story: MyStory): string | null {
  return story.share === null && story.publication?.state !== "published"
    ? null
    : embedCode(env.VIZMODE_APP_ORIGIN, {
        shareId: story.page,
        title: story.title,
      });
}

/** A series of the person's sharing, read, or changed when `shared` is given. */
async function seriesSharing(
  s: SharingStory,
  page: string,
  shared: boolean | undefined,
): Promise<SeriesSharing | SharingRefusal> {
  const person = s.caller.studioId;
  let outcome: SeriesOutcome;
  if (shared === undefined) {
    const owned = await SiteSeries.ownSeries(s.env, person, page);
    if (owned === null) {
      return "unknown";
    }
    outcome = await SiteSeries.done(s.env, owned);
  } else {
    outcome = await SiteSeries.shareSeries(s.env, person, page, shared);
  }
  if (!outcome.ok) {
    return "unknown";
  }
  const view = outcome.series;
  const published = view.own?.publication?.state === "published";
  const isShared = view.own?.shared === true;
  return {
    url: seriesUrl(s.env.VIZMODE_APP_ORIGIN, view.page),
    shared: isShared,
    published,
    account: await accountOf(s),
    // As the site's sheet says them: while shared and not in the
    // gallery, the stories people with the link won't see.
    hidden:
      isShared && !published
        ? view.stories.flatMap((st) =>
            st.narrower === "private" && st.id !== undefined ? [st.id] : [],
          )
        : [],
  };
}

/** scene_share's sharing (core's Sharer), through the same checks as the view's. */
export function sharerOf(s: SharingStory): Sharer {
  return {
    async story(_session, shared) {
      const was = await ownStory(s);
      if (was === null) {
        return "unknown";
      }
      const story =
        shared === undefined ? was : await setStorySharing(s, was, shared);
      if (typeof story === "string") {
        return story;
      }
      return { ...(await storyLink(s, story)), embed: embedOf(s.env, story) };
    },
    series: (id, shared) => seriesSharing(s, id, shared),
  };
}
