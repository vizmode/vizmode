/**
 * The site's story service (its contract, @vizmode/site/contract), over
 * this Worker's storage: what anyone may see is read from the read
 * model in D1 and the snapshots in R2 (reads/), never a Durable Object;
 * a person's own story is theirs to read from their studio and its
 * StoryDomain; and every change goes to the object that owns it, the
 * PublicDomain for what is public.
 *
 * Who may do what:
 *
 * - Every operation on a person's story first asks the person's studio
 *   whether the story is theirs, and answers a story that is not as
 *   one that does not exist. The PublicDomain then refuses a change to
 *   a row of any other studio, and the StoryDomain a call for one.
 * - A share link or gallery id is the only thing a stranger brings.
 *   It is looked up, never trusted for whose story it is: the
 *   PublicDomain's row says, and only what the page needs is answered.
 * - Publishing names a license and a credit, checked here against the
 *   fixed set and against what the story may take: a copy follows its
 *   original's license (core's licenses.ts), which this weighs from
 *   the copy's own record and the original's row, never from the
 *   request.
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { ForkOrigin } from "@vizmode/core/hosted";
import { contentKeys, isAssetKey } from "@vizmode/core/hosted";
import { categoryOf, isCategoryId } from "@vizmode/core/categories";
import type { StoryName } from "@vizmode/core/naming";
import { nameProblems } from "@vizmode/core/naming";
import type { LicenseId } from "@vizmode/core/licenses";
import {
  CREDIT_LIMIT,
  LICENSE_IDS,
  adaptationLicenses,
  creditOf,
  isLicenseId,
  licenseOf,
} from "@vizmode/core/licenses";
import type {
  Deletion,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
  MadeFrom,
  MediaOf,
  MediaPart,
  MyStory,
  MyStoryPage,
  Outcome,
  PublishRequest,
  Publishing,
  RenameOutcome,
  SharedStory,
  StoryView,
  Viewing,
  VoteOutcome,
} from "@vizmode/site/contract";
import { isVote } from "@vizmode/site/contract";
import type { StoryPlace } from "@vizmode/site/series";
import { GALLERY_NEEDS_NAME } from "@vizmode/site/naming";
import { isGallerySort } from "@vizmode/site/ranking";
import { UNTITLED } from "../card/card.ts";
import * as CardOps from "../card/card-ops.ts";
import type { Env } from "../cloudflare.ts";
import * as ExportR2 from "../export/export-r2.ts";
import * as ForkOps from "../fork/fork-ops.ts";
import * as MediaR2 from "../media/media-r2.ts";
import * as PosterR2 from "../poster/poster-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import type * as Publication from "../publication/publication.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import type { Db, Page, ReadEnv, Status } from "../reads/reads.ts";
import * as ReadsOps from "../reads/reads-ops.ts";
import { isPublicId } from "../share/share.ts";
import type * as Share from "../share/share.ts";
import * as ShareR2 from "../share/share-r2.ts";
import * as StoryClient from "../story/story-client.ts";
import * as SiteSeries from "./site-series.ts";
import type * as Story from "../story/story.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import type { ExplainerPage } from "../studio/studio-ops.ts";
import { voteRefused } from "../usage/usage-text.ts";

/** How many of a person's stories one page lists. */
export const MY_PAGE = 48;

/** What every refusal of a story that is not the person's says. */
export const NOT_YOURS = "There is no such story among yours.";

/** An explainer's name, as studios make them: never a path or a pattern. */
const STORY_ID = /^[\w-]{1,64}$/;

// ---- Public reads: anyone, by an id they were given. ----

export function listGallery(
  env: ReadEnv,
  query: GalleryQuery,
): Promise<GalleryPage> {
  return ReadsOps.gallery(ReadsOps.dbOf(env), cleanQuery(query));
}

/** The query as far as the gallery reads it: no field of another shape. */
function cleanQuery(query: GalleryQuery): GalleryQuery {
  const q = typeof query.q === "string" ? query.q.slice(0, 200) : undefined;
  const cursor =
    typeof query.cursor === "string" && query.cursor.length <= 200
      ? query.cursor
      : undefined;
  return {
    ...(q === undefined ? {} : { q }),
    ...(isCategoryId(query.category) ? { category: query.category } : {}),
    ...(isGallerySort(query.sort) ? { sort: query.sort } : {}),
    ...(cursor === undefined ? {} : { cursor }),
    ...(typeof query.limit === "number" && Number.isFinite(query.limit)
      ? { limit: query.limit }
      : {}),
  };
}

export async function galleryStory(
  env: ReadEnv,
  id: string,
): Promise<GalleryStory | null> {
  if (!isPublicId(id)) {
    return null;
  }
  return ReadsOps.galleryStory(ReadsOps.dbOf(env), id);
}

export async function sharedStory(
  env: ReadEnv,
  shareId: string,
): Promise<SharedStory | null> {
  if (!isPublicId(shareId)) {
    return null;
  }
  const db = ReadsOps.dbOf(env);
  const found = await ReadsOps.pageOf(db, shareId);
  return found === null || !found.shared ? null : sharedOf(db, found);
}

/**
 * A story shared by link as its snapshot shows it (shared-ops.ts): what
 * its page says besides the story, from the snapshot's words. One
 * shared a moment ago, whose first snapshot is still being kept, says
 * nothing yet but that it is there.
 */
async function sharedOf(db: Db, found: Page): Promise<SharedStory> {
  const about = found.snapshot?.about ?? null;
  return {
    shareId: found.page,
    title: about?.title ?? null,
    description: about?.description ?? null,
    audience: about?.audience ?? "general",
    sources: about?.sources ?? [],
    galleryId: found.galleryId,
    madeFrom: await creditedOriginal(db, about?.forkedFrom ?? null),
  };
}

/**
 * What a copy shared by link credits of its original: a link while it
 * is in the gallery, and the license and credit it was copied under.
 * Null where there is neither, as a published copy's forkedFrom is.
 */
async function creditedOriginal(
  db: Db,
  origin: Omit<ForkOrigin, "share"> | null,
): Promise<MadeFrom | null> {
  if (origin === null) {
    return null;
  }
  const live =
    origin.gallery === undefined || !isPublicId(origin.gallery)
      ? null
      : await ReadsOps.galleryStory(db, origin.gallery);
  const license = origin.license ?? null;
  if (live === null && license === null) {
    return null;
  }
  return {
    id: live?.id ?? null,
    title: live?.title ?? origin.title ?? null,
    license,
  };
}

/**
 * The story an id names for whoever brings it: a published one by its
 * gallery id, as the revision review approved; a shared one by its
 * link, as its snapshot shows it; the person's own by their studio, as
 * it stands. Null for one they may not see.
 */
type Seen =
  | {
      readonly kind: "published";
      readonly ref: Story.Ref;
      readonly revision: string;
      readonly galleryId: string;
    }
  | {
      readonly kind: "shared";
      readonly ref: Story.Ref;
      readonly studioId: string;
      readonly revision: string;
      readonly about: Share.About | null;
    }
  | {
      readonly kind: "live";
      readonly ref: Story.Ref;
      readonly caller: Story.Caller;
    };

async function seen(env: Env, of: MediaOf): Promise<Seen | null> {
  if ("gallery" in of) {
    if (typeof of.gallery !== "string" || !isPublicId(of.gallery)) {
      return null;
    }
    const kept = await ReadsOps.snapshotOf(ReadsOps.dbOf(env), of.gallery);
    return kept === null
      ? null
      : {
          kind: "published",
          ref: { storyId: kept.storyId },
          revision: kept.revision,
          galleryId: of.gallery,
        };
  }
  if ("share" in of) {
    if (typeof of.share !== "string" || !isPublicId(of.share)) {
      return null;
    }
    const found = await ReadsOps.pageOf(ReadsOps.dbOf(env), of.share);
    return found === null || !found.shared || found.snapshot === null
      ? null
      : {
          kind: "shared",
          ref: { storyId: found.storyId },
          studioId: found.studioId,
          revision: found.snapshot.revision,
          about: found.snapshot.about,
        };
  }
  const owner = await ownerOf(env, of.personId, of.story);
  return owner === null
    ? null
    : { kind: "live", ref: owner.ref, caller: owner.caller };
}

/**
 * A story's poster, content or page, for whoever may see it (`seen`).
 * Its public form, which a fork copies, only by a link: a person copies
 * their own story by sharing it first. Its content is what the site's
 * player, at its current build, plays and makes its video from. Its
 * page, one file that plays offline, is only ever a download: a
 * published story's, the page review saw.
 */
export async function media(
  env: Env,
  of: MediaOf,
  part: MediaPart,
  ifNoneMatch: string | null = null,
): Promise<Response | null> {
  if (part === "fork") {
    return "personId" in of ? null : ForkOps.serveForm(env, of);
  }
  const story = await seen(env, of);
  if (story === null) {
    return null;
  }
  if (story.kind !== "live") {
    if (part === "page") {
      return story.kind === "published"
        ? PublicationR2.serveSnapshot(
            env.media,
            story.ref,
            story.revision,
            "play",
            ifNoneMatch,
          )
        : sharedPage(env, story);
    }
    // By the story's own address, which follows its revision as that
    // changes, never kept for good: asked again each time, with its
    // ETag, while published; never kept at all while shared.
    const served = await revisionPart(env, story, part, ifNoneMatch);
    return served === null
      ? null
      : withCacheControl(
          served,
          story.kind === "published" ? "no-cache" : "no-store",
        );
  }
  if (part === "card") {
    return liveCard(env, story, ifNoneMatch);
  }
  const { ref, caller } = story;
  if (part === "story") {
    const content = await gone(StoryClient.content(env, ref, caller));
    return content === null
      ? null
      : new Response(JSON.stringify(content), {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
          },
        });
  }
  if (part === "page") {
    if ((await gone(StoryClient.exportPage(env, ref, caller))) === null) {
      return null;
    }
    return ExportR2.servePage(env.media, ref);
  }
  if ((await gone(StoryClient.poster(env, ref, caller))) === null) {
    return null;
  }
  const r = await PosterR2.servePoster(
    env.media,
    ref,
    ifNoneMatch,
    part === "poster-light" ? "light" : "dark",
  );
  return r.status === 404 ? null : r;
}

/**
 * A story shared by link, as one page to download: made by its
 * StoryDomain, as its owner's is, since a page is drawn by the engine
 * and kept in R2 by the story. The one part of a shared story a
 * visitor's request still reaches the story's own object for: a
 * download, rate limited per person, and never a page view.
 */
async function sharedPage(
  env: Env,
  story: Extract<Seen, { kind: "shared" }>,
): Promise<Response | null> {
  const caller = { studioId: story.studioId };
  if ((await gone(StoryClient.exportPage(env, story.ref, caller))) === null) {
    return null;
  }
  return ExportR2.servePage(env.media, story.ref);
}

/** A revision's part a visitor may see, by its page and revision. */
export type RevisionPart =
  | "story"
  | "poster"
  | "poster-light"
  | "card"
  | "fork";

/** Long-lived: what is kept under a revision never changes. */
const PUBLISHED_FOREVER = "public, max-age=31536000, immutable";

/**
 * A story shared by link alone is its owner's to unshare: no shared
 * cache downstream of the edge may keep it, though the visitor's
 * browser may, as the edge does until it is purged (purge/).
 */
const SHARED_FOREVER = "private, max-age=31536000, immutable";

/**
 * A dark poster answered for a light one the revision lacks
 * (PosterR2.SUBSTITUTED): asked again each time, with its ETag, and so
 * never kept at the edge (the site's edge-cache.ts keeps only what is
 * immutable), so the light one shows as soon as it is drawn.
 */
const STANDING_IN = "no-cache";

/**
 * The revision a page and revision name, for anyone: the one review
 * approved while the story is published, or a snapshot kept while it
 * is shared (share-r2.ts keeps the newest few, so a page loaded a
 * moment before a change still plays). Null for any other: a revision
 * of a story unshared or unpublished names nothing, whoever asks.
 */
async function revisionSeen(
  env: ReadEnv,
  pageId: string,
  revision: string,
): Promise<Exclude<Seen, { kind: "live" }> | null> {
  if (!isPublicId(pageId) || !/^[\w-]{1,128}$/.test(revision)) {
    return null;
  }
  const found = await ReadsOps.pageOf(ReadsOps.dbOf(env), pageId);
  if (found === null) {
    return null;
  }
  const ref = { storyId: found.storyId };
  if (found.galleryId !== null && found.published === revision) {
    return { kind: "published", ref, revision, galleryId: found.galleryId };
  }
  if (found.shared) {
    if (found.snapshot?.revision === revision) {
      return {
        kind: "shared",
        ref,
        studioId: found.studioId,
        revision,
        about: found.snapshot.about,
      };
    }
    if (await ShareR2.has(env.media, ref, revision)) {
      return {
        kind: "shared",
        ref,
        studioId: found.studioId,
        revision,
        about: null,
      };
    }
  }
  return null;
}

/**
 * A part of a story's revision, by its page and revision (the site's
 * /story/<page>/r/<revision>/): content, posters, card or public form,
 * as anyone may see it, from R2 alone. What is kept under a revision
 * never changes, so it may be kept for good, and the edge keeps it until
 * the story is unshared or unpublished (purge/).
 */
export async function revision(
  env: ReadEnv,
  pageId: string,
  revisionId: string,
  part: RevisionPart,
  ifNoneMatch: string | null = null,
): Promise<Response | null> {
  const story = await revisionSeen(env, pageId, revisionId);
  return story === null ? null : revisionPart(env, story, part, ifNoneMatch);
}

async function revisionPart(
  env: ReadEnv,
  story: Exclude<Seen, { kind: "live" }>,
  part: RevisionPart,
  ifNoneMatch: string | null,
): Promise<Response | null> {
  const forever =
    story.kind === "published" ? PUBLISHED_FOREVER : SHARED_FOREVER;
  if (part === "card") {
    return revisionCard(env, story, ifNoneMatch);
  }
  if (story.kind === "published") {
    const served =
      part === "story"
        ? await PublicationR2.serveContent(
            env.media,
            story.ref,
            story.revision,
            ifNoneMatch,
          )
        : part === "fork"
          ? await publishedForm(env.media, story)
          : await PublicationR2.serveSnapshot(
              env.media,
              story.ref,
              story.revision,
              part,
              ifNoneMatch,
            );
    return served === null
      ? null
      : withCacheControl(
          served,
          served.headers.has(PosterR2.SUBSTITUTED) ? STANDING_IN : forever,
        );
  }
  const kept = part === "story" ? "content" : part;
  let object = await ShareR2.get(env.media, story.ref, story.revision, kept);
  // A snapshot kept with no light poster answers with its dark one, as
  // a published revision does, until the backfill draws it.
  const substituted = object === null && part === "poster-light";
  if (substituted) {
    object = await ShareR2.get(env.media, story.ref, story.revision, "poster");
  }
  if (object === null) {
    return null;
  }
  const etag = `"${object.etag}"`;
  const headers = {
    "content-type":
      part === "story" || part === "fork"
        ? "application/json; charset=utf-8"
        : "image/png",
    "cache-control": substituted ? `private, ${STANDING_IN}` : forever,
    etag,
    ...(substituted ? { [PosterR2.SUBSTITUTED]: "dark" } : {}),
  };
  if (ifNoneMatch === etag) {
    await object.body.cancel();
    return new Response(null, { status: 304, headers });
  }
  return new Response(object.body, { headers });
}

/** A published revision's public form, as its fork copies it. */
async function publishedForm(
  media: R2Bucket,
  story: Extract<Seen, { kind: "published" }>,
): Promise<Response | null> {
  const form = await PublicationR2.getPublicStory(
    media,
    story.ref,
    story.revision,
  );
  return form === null
    ? null
    : new Response(JSON.stringify(form), {
        headers: { "content-type": "application/json; charset=utf-8" },
      });
}

function withCacheControl(r: Response, value: string): Response {
  const headers = new Headers(r.headers);
  headers.set("cache-control", value);
  return new Response(r.body, {
    status: r.status,
    statusText: r.statusText,
    headers,
  });
}

/**
 * A revision's share card (card-ops.ts), drawn if what it shows
 * changed: a published story's from what review approved (its title,
 * category, length and frozen poster), a shared one's from its
 * snapshot. Null when it can't be drawn, and the page's picture is then
 * the plain poster.
 */
async function revisionCard(
  env: ReadEnv,
  story: Exclude<Seen, { kind: "live" }>,
  ifNoneMatch: string | null,
): Promise<Response | null> {
  if (story.kind === "published") {
    const listed = await ReadsOps.galleryStory(
      ReadsOps.dbOf(env),
      story.galleryId,
    );
    if (listed === null) {
      return null;
    }
    const { ref, revision: kept } = story;
    const card = await CardOps.serve(
      env,
      ref,
      "gallery",
      {
        facts: {
          title: listed.title,
          category: categoryOf(listed.category)?.label ?? null,
          seconds: listed.durationSeconds,
        },
        // A revision's poster is frozen with it, and never changes.
        poster: kept,
      },
      () => PublicationR2.getPoster(env.media, ref, kept),
      ifNoneMatch,
    );
    return card === null ? null : withCacheControl(card, PUBLISHED_FOREVER);
  }
  const about = story.about;
  if (about?.poster == null) {
    return null;
  }
  const { ref, revision: kept } = story;
  const card = await CardOps.serve(
    env,
    ref,
    "live",
    {
      facts: {
        title: about.title ?? UNTITLED,
        category:
          about.category === null
            ? null
            : (categoryOf(about.category)?.label ?? null),
        seconds: about.durationSeconds,
      },
      poster: about.poster,
    },
    () => ShareR2.getPoster(env.media, ref, kept),
    ifNoneMatch,
  );
  return card === null ? null : withCacheControl(card, SHARED_FOREVER);
}

/**
 * The owner's own story's share card, from the story as it stands
 * (card-ops.ts); null when it can't be drawn.
 */
async function liveCard(
  env: Env,
  story: Extract<Seen, { kind: "live" }>,
  ifNoneMatch: string | null,
): Promise<Response | null> {
  const { ref, caller } = story;
  const source = await gone(StoryClient.cardSource(env, ref, caller));
  return source === null
    ? null
    : CardOps.serve(
        env,
        ref,
        "live",
        source,
        () => PosterR2.getPoster(env.media, ref),
        ifNoneMatch,
      );
}

/**
 * A story's answer, or null if the story is gone: a link's row can
 * outlive its story by a moment while the story is being deleted
 * (studio-ops.ts), and a page for it is then not found, as after.
 */
async function gone<T>(asked: Promise<T>): Promise<T | null> {
  try {
    return await asked;
  } catch (err) {
    if (StoryClient.isGone(err)) {
      return null;
    }
    throw err;
  }
}

/**
 * A narration or picture of a story, for whoever may see the story
 * (`seen`), by its key: of a published story, only a key the reviewed
 * revision's content names; of one shared, only a key its snapshot's
 * content names; of the owner's own, only a key the story holds (#77),
 * since R2 is keyed by content across everyone's stories.
 */
export async function asset(
  env: Env,
  of: MediaOf,
  key: string,
): Promise<Response | null> {
  if (typeof key !== "string" || !isAssetKey(key)) {
    return null;
  }
  const story = await seen(env, of);
  if (story === null) {
    return null;
  }
  if (story.kind === "live") {
    if (
      (await gone(
        StoryClient.holdsAsset(env, story.ref, story.caller, key),
      )) !== true
    ) {
      return null;
    }
    const r = await MediaR2.serveAsset(env.media, key);
    return r.status === 404 ? null : r;
  }
  return revisionAssetOf(env, story, key);
}

/**
 * A narration or picture of a revision, by its page, revision and key,
 * for anyone: only a key that revision's content names.
 */
export async function revisionAsset(
  env: ReadEnv,
  pageId: string,
  revisionId: string,
  key: string,
): Promise<Response | null> {
  if (typeof key !== "string" || !isAssetKey(key)) {
    return null;
  }
  const story = await revisionSeen(env, pageId, revisionId);
  return story === null ? null : revisionAssetOf(env, story, key);
}

async function revisionAssetOf(
  env: ReadEnv,
  story: Exclude<Seen, { kind: "live" }>,
  key: string,
): Promise<Response | null> {
  const content =
    story.kind === "published"
      ? await PublicationR2.getContent(env.media, story.ref, story.revision)
      : await ShareR2.getContent(env.media, story.ref, story.revision);
  if (content === null || !contentKeys(content).has(key)) {
    return null;
  }
  const r = await MediaR2.serveAsset(env.media, key);
  if (r.status === 404) {
    return null;
  }
  return withCacheControl(
    r,
    story.kind === "published" ? PUBLISHED_FOREVER : SHARED_FOREVER,
  );
}

// ---- A person's own stories: the studio says which are theirs. ----

/** The person's studio, and the story's ref, if the story is theirs. */
async function ownerOf(
  env: Env,
  personId: string,
  storyId: string,
): Promise<{
  readonly ref: Story.Ref;
  readonly caller: Story.Caller;
  readonly listed: Studio.ExplainerVal;
} | null> {
  if (typeof storyId !== "string" || !STORY_ID.test(storyId)) {
    return null;
  }
  const person: Studio.Ref = { studioId: personId };
  const s = studio(env, person);
  await s.ensure(person);
  const listed: unknown = await s.explainer(storyId);
  return listed === null
    ? null
    : {
        ref: { storyId },
        caller: person,
        listed: listed as Studio.ExplainerVal,
      };
}

/** A story's submission, as its owner's pages show it (MyStory's). */
export function publicationOf(status: Status): MyStory["publication"] {
  const p = status.publication;
  return p === null
    ? null
    : {
        state: p.state,
        category: p.category,
        submittedAt: p.submittedAt,
        galleryId: p.state === "published" ? p.galleryId : null,
        reason: p.reason,
        license: p.license,
        prepared: p.prepared,
        change: p.change,
      };
}

function mine(
  e: Studio.ExplainerVal,
  status: Status,
  series: StoryPlace | null,
): MyStory {
  return {
    series,
    id: e.storyId,
    page: status.page,
    title: e.title,
    opening: e.title !== null || e.opening === "" ? null : e.opening,
    description: e.description,
    audience: e.audience ?? "general",
    beats: e.beats,
    voiced: e.voiced,
    narration:
      e.lines === null || e.narrated === null
        ? null
        : { lines: e.lines, narrated: e.narrated },
    category: e.category,
    categoryChosen: e.categoryChosen,
    createdAt: new Date(e.listedAt ?? e.createdAt).toISOString(),
    updatedAt: new Date(e.updatedAt).toISOString(),
    share: status.share,
    tally: status.tally,
    publication: publicationOf(status),
  };
}

/**
 * Each story's page, link and submission, read from the read model; a
 * story listed for the first time has no page yet, and only then is
 * the PublicDomain asked, to make one.
 */
export async function statuses(
  env: Env,
  person: Studio.Ref,
  storyIds: readonly string[],
): Promise<Map<string, Status>> {
  const read = await ReadsOps.statuses(
    ReadsOps.dbOf(env),
    person.studioId,
    storyIds,
  );
  const made: unknown =
    read.missing.length === 0
      ? []
      : await publicDomain(env).statuses(person.studioId, read.missing);
  return new Map(
    [...read.found, ...(made as Status[])].map((s) => [s.storyId, s]),
  );
}

/**
 * One page of the person's stories, newest first, read by their studio
 * a page at a time (studio-ops.ts's explainerPage): the cursor names
 * the last story shown, and is opaque to the site. Only this page's
 * stories are read, and only their links and submissions asked for,
 * and what the untitled ones listed before their studio kept it say
 * first (withOpenings). A story nothing was ever shown in is not one
 * of the person's stories yet, and is not listed.
 */
export async function myStories(
  env: Env,
  personId: string,
  cursor?: string,
): Promise<MyStoryPage> {
  const person: Studio.Ref = { studioId: personId };
  const s = studio(env, person);
  await s.ensure(person);
  const page = (await s.explainerPage({
    ...(typeof cursor === "string" ? { cursor } : {}),
    limit: MY_PAGE,
  })) as unknown as ExplainerPage;
  const ids = page.explainers.map((e) => e.storyId);
  const [status, explainers, places] = await Promise.all([
    statuses(env, person, ids),
    withOpenings(env, person, page.explainers),
    SiteSeries.storyPlaces(env, personId, ids),
  ]);
  return {
    stories: explainers.map((e) =>
      mine(e, status.get(e.storyId)!, places.get(e.storyId) ?? null),
    ),
    next: page.next,
  };
}

/**
 * The explainers, each untitled one that its studio does not know the
 * opening of, as stories listed before it kept them, asked for it, and
 * the studio told: once each, since the story tells its studio itself
 * whenever it changes after. One that cannot say keeps none.
 */
async function withOpenings(
  env: Env,
  person: Studio.Ref,
  explainers: readonly Studio.ExplainerVal[],
): Promise<Studio.ExplainerVal[]> {
  const asked = await Promise.all(
    explainers.map(async (e) =>
      e.title !== null || e.opening !== null
        ? e
        : {
            ...e,
            opening: await StoryClient.opening(
              env,
              { storyId: e.storyId },
              person,
            ).catch(() => null),
          },
    ),
  );
  const told = asked.flatMap((e, i) =>
    e.opening !== null && explainers[i]!.opening === null
      ? [{ storyId: e.storyId, opening: e.opening }]
      : [],
  );
  if (told.length > 0) {
    // Not told, they are asked again next time; the page is shown now.
    await studio(env, person)
      .noteOpenings(told)
      .catch((err: unknown) => console.error(err));
  }
  return asked;
}

export async function myStory(
  env: Env,
  personId: string,
  storyId: string,
): Promise<MyStory | null> {
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return null;
  }
  const [status, [listed], places] = await Promise.all([
    statuses(env, owner.caller, [storyId]),
    withOpenings(env, owner.caller, [owner.listed]),
    SiteSeries.storyPlaces(env, personId, [storyId]),
  ]);
  return mine(listed!, status.get(storyId)!, places.get(storyId) ?? null);
}

/**
 * A story's page as the person looking may see it (the contract's
 * StoryView): its owner, always, as it stands; anyone else, only what
 * review approved while it is published, or its snapshot while it is
 * shared (visitorStory, from D1 and R2 alone); otherwise null, as for
 * an id that names no page at all.
 */
export async function story(
  env: Env,
  pageId: string,
  personId: string | null,
): Promise<StoryView | null> {
  if (!isPublicId(pageId)) {
    return null;
  }
  const db = ReadsOps.dbOf(env);
  const found = await ReadsOps.pageOf(db, pageId, personId);
  if (found === null) {
    return null;
  }
  if (personId === null || personId !== found.studioId) {
    return visitorStory(env, db, found);
  }
  {
    const owner = await ownerOf(env, personId, found.storyId);
    if (owner !== null) {
      const [own, about, publishing] = await Promise.all([
        myStory(env, personId, found.storyId),
        StoryClient.about(env, owner.ref, owner.caller),
        publishingOf(env, owner),
      ]);
      if (own !== null) {
        return withSeries(env, found, {
          access: "owner",
          story: own,
          sources: about.sources,
          publishing,
        });
      }
    }
  }
  // An owner whose studio no longer lists it sees what anyone does.
  return visitorStory(env, db, found);
}

/**
 * A story's page as anyone but its owner sees it, from D1 and R2 alone:
 * the revision review approved while it is published, else the snapshot
 * of it while it is shared, each naming the revision the page plays;
 * else null.
 */
export async function visitorStory(
  env: ReadEnv,
  db: Db,
  found: Page,
): Promise<StoryView | null> {
  if (found.galleryId !== null && found.published !== null) {
    const card = await ReadsOps.galleryStory(db, found.galleryId);
    if (card !== null) {
      return withSeries(env, found, {
        access: "published",
        story: card,
        revision: found.published,
        by: found.by,
        vote: found.vote,
      });
    }
  }
  if (found.shared) {
    return withSeries(env, found, {
      access: "shared",
      story: await sharedOf(db, found),
      revision: found.snapshot?.revision ?? null,
      by: found.by,
      vote: found.vote,
    });
  }
  return null;
}

/**
 * A story's page with its series, where the person looking may see it
 * (site-series.ts's storyInSeries). The page shows without it should
 * the series not answer: the story is the page.
 */
async function withSeries(
  env: ReadEnv | Env,
  found: {
    readonly page: string;
    readonly storyId: string;
    readonly studioId: string;
  },
  view: StoryView,
): Promise<StoryView> {
  try {
    const series = await SiteSeries.storyInSeries(env, view, found, found.page);
    return { ...view, series };
  } catch (err) {
    console.error("reading a story's series", err);
    return view;
  }
}

// ---- Votes and views: how people received what is public. ----

/** What a refusal of a vote on a story the person may not see says. */
export const NO_SUCH_STORY = "There is no such story to vote on.";

/** What a refusal of a vote on the person's own story says. */
export const OWN_STORY =
  "This story is yours, so it can't take your vote. Its totals are on its page.";

/**
 * What a work account is told if it asks to vote: auto-connect makes
 * them for any organization that turns it on, so cheaply that their
 * votes could not be trusted as ranking. The site shows them no vote.
 */
export const WORK_NO_VOTE = "Work accounts don't vote in the gallery.";

/**
 * What a work account is told if it asks to publish: an organization
 * doesn't expect one click to make its members' work public under a
 * Creative Commons license. The site shows them no Publish.
 */
export const WORK_NO_PUBLISH =
  "Work accounts don't publish to the gallery. You can still share this story by its link.";

/**
 * The person's vote on the story whose page this is (the contract's
 * vote). Whether they may is asked first, so a refusal costs nothing
 * of their limit; then their limit, in their own object in
 * vizmode-auth; then the PublicDomain checks again and casts it in one
 * step, which is what decides.
 */
export async function vote(
  env: Env,
  personId: string,
  pageId: string,
  asked: unknown,
): Promise<VoteOutcome> {
  if (asked !== null && !isVote(asked)) {
    return {
      ok: false,
      problems: ["Vote up, or down, or take your vote back."],
    };
  }
  if (typeof pageId !== "string" || !isPublicId(pageId)) {
    return { ok: false, problems: [NO_SUCH_STORY] };
  }
  if (await env.AUTH.isMemberAccount(personId)) {
    return { ok: false, problems: [WORK_NO_VOTE] };
  }
  const pd = publicDomain(env);
  const found = await ReadsOps.pageOf(ReadsOps.dbOf(env), pageId, personId);
  if (found === null || !(found.shared || found.galleryId !== null)) {
    return { ok: false, problems: [NO_SUCH_STORY] };
  }
  if (found.studioId === personId) {
    return { ok: false, problems: [OWN_STORY] };
  }
  if (found.vote === asked) {
    return { ok: true, vote: found.vote };
  }
  const admitted = await env.AUTH.admitWork(personId, {
    kind: "vote",
    amount: 1,
  });
  if (admitted.refusal !== null) {
    return {
      ok: false,
      problems: [voteRefused({ ...admitted.refusal }, Date.now())],
    };
  }
  const voted = await pd.vote(pageId, personId, asked);
  return voted.ok
    ? { ok: true, vote: voted.vote }
    : {
        ok: false,
        problems: [voted.refusal === "own" ? OWN_STORY : NO_SUCH_STORY],
      };
}

/**
 * That the story whose page this is started playing in a browser (the
 * contract's view): passed to the PublicDomain, which decides whether
 * it counts. Answers nothing, either way.
 */
export async function view(
  env: Env,
  pageId: string,
  viewing: Viewing,
  personId: string | null,
): Promise<void> {
  if (
    typeof pageId !== "string" ||
    !isPublicId(pageId) ||
    typeof viewing !== "object" ||
    viewing === null ||
    typeof viewing.address !== "string" ||
    typeof viewing.agent !== "string"
  ) {
    return;
  }
  await publicDomain(env).view(
    pageId,
    { address: viewing.address, agent: viewing.agent },
    personId,
  );
}

/** The story as it now stands, as an operation's answer. */
async function done(
  env: Env,
  personId: string,
  storyId: string,
): Promise<Outcome> {
  const story = await myStory(env, personId, storyId);
  return story === null
    ? { ok: false, problems: [NOT_YOURS] }
    : { ok: true, story };
}

function refused(...problems: string[]): {
  readonly ok: false;
  readonly problems: readonly string[];
} {
  return { ok: false, problems };
}

export async function share(
  env: Env,
  personId: string,
  storyId: string,
): Promise<Outcome> {
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  if ((await StoryClient.beats(env, owner.ref, owner.caller)) === 0) {
    return refused(
      "The story has no beats yet: there is nothing to share. Ask your assistant to show you something first.",
    );
  }
  await shareStory(env, { storyId, studioId: personId });
  return done(env, personId, storyId);
}

/**
 * Shares a story of the person's, from the site or the in-chat view:
 * its page is shared, then its story keeps the snapshot visitors play
 * before this answers, so the link plays as soon as its owner has it.
 * Should keeping fail, the PublicDomain's outbox tells the story again
 * (mirror-ops.ts), and its page says the story is being prepared.
 */
export async function shareStory(
  env: Env,
  owner: { readonly storyId: string; readonly studioId: string },
): Promise<void> {
  await publicDomain(env).share(owner);
  await StoryClient.keepShared(
    env,
    { storyId: owner.storyId },
    { studioId: owner.studioId },
  ).catch((err: unknown) => console.error("keeping a shared snapshot", err));
}

export async function unshare(
  env: Env,
  personId: string,
  storyId: string,
): Promise<Outcome> {
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  await publicDomain(env).unshare({ storyId, studioId: personId });
  return done(env, personId, storyId);
}

export async function setCategory(
  env: Env,
  personId: string,
  storyId: string,
  category: CategoryId,
): Promise<Outcome> {
  if (!isCategoryId(category)) {
    return refused("Choose one of the gallery's categories.");
  }
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  await StoryClient.setCategory(env, owner.ref, owner.caller, category);
  return done(env, personId, storyId);
}

/**
 * Names the story for the person (the contract's rename): theirs from
 * now on, field by field, as core's Session.rename keeps it. A story in
 * the gallery or in review goes to review again as it now stands, as
 * publishing it again would send it, under what it was last submitted
 * with; what stops that is said, and the rename stands.
 */
export async function rename(
  env: Env,
  personId: string,
  storyId: string,
  name: StoryName,
): Promise<RenameOutcome> {
  const given = (name ?? {}) as { title?: unknown; description?: unknown };
  if (
    (given.title !== undefined && typeof given.title !== "string") ||
    (given.description !== undefined && typeof given.description !== "string")
  ) {
    return refused("Give the story a title, a description, or both.");
  }
  const asked: StoryName = {
    ...(typeof given.title === "string" ? { title: given.title } : {}),
    ...(typeof given.description === "string"
      ? { description: given.description }
      : {}),
  };
  const problems = nameProblems(asked);
  if (problems.length > 0) {
    return refused(...problems);
  }
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  const p =
    (await statuses(env, owner.caller, [storyId])).get(storyId)?.publication ??
    null;
  const reviewed =
    p !== null && (p.state === "published" || p.state === "in-review");
  if (
    reviewed &&
    (asked.title?.trim() === "" || asked.description?.trim() === "")
  ) {
    return refused(GALLERY_NEEDS_NAME);
  }
  const changed = await StoryClient.rename(env, owner.ref, owner.caller, asked);
  const unsent = changed && reviewed ? await resubmit(env, personId, p) : [];
  const story = await myStory(env, personId, storyId);
  return story === null ? refused(NOT_YOURS) : { ok: true, story, unsent };
}

/**
 * Sends a renamed story to review again, as its author last submitted
 * it: on its shelf, under their license and credit, and with their word on its pictures, from
 * the change waiting on it if one is, otherwise from the version
 * submitted. Answers why it could not go, for the author; none if it
 * went.
 */
async function resubmit(
  env: Env,
  personId: string,
  standing: Status["publication"] & object,
): Promise<string[]> {
  const waiting =
    standing.change !== null && standing.change.state !== "declined"
      ? standing.change
      : null;
  const license = waiting?.license ?? standing.license;
  if (license === null) {
    return [
      "To send the new name to review, choose its license: Share, then Publish to the gallery, then Submit changes.",
    ];
  }
  // On the shelf it is on, as the share sheet sends it again.
  const sent = await publish(env, personId, standing.storyId, {
    category: standing.category,
    license: license.id,
    credit: license.credit,
    pictures: standing.vouched,
  });
  return sent.ok ? [] : [...sent.problems];
}

/** How many of the person's own copies weighing follows back, at most. */
const MAX_OWN_COPIES = 16;

/** What one link of a copy's ancestry says (weighOriginal). */
interface Weighed {
  readonly whose: string | null;
  /** The story the link names, where it is known. */
  readonly storyId: string | null;
  readonly origin: Publication.Origin;
  readonly galleryId: string | null;
  readonly live: boolean;
}

async function weighLink(env: Env, from: ForkOrigin): Promise<Weighed> {
  const db = ReadsOps.dbOf(env);
  const galleryId = await originalInGallery(env, from);
  const original =
    galleryId === null || !isPublicId(galleryId)
      ? null
      : await ReadsOps.originalOf(db, galleryId);
  const page =
    original === null && from.share !== undefined && isPublicId(from.share)
      ? await ReadsOps.pageOf(db, from.share)
      : null;
  const license = from.license ?? original?.license ?? null;
  return {
    whose: original?.studioId ?? page?.studioId ?? null,
    storyId: original?.storyId ?? page?.storyId ?? null,
    origin: { title: from.title ?? original?.title ?? null, license },
    galleryId,
    live: original?.published === true,
  };
}

/**
 * What a story's original, if it is a copy, allows it: the licenses it
 * may be published under (core's adaptationLicenses), the original as
 * the gallery will credit it, and the gallery page it has. The license
 * the copy recorded as it was made wins, since it was granted then and
 * can't be taken back; one copied before it was published takes the
 * license it has now. A copy of the person's own story is theirs to
 * license as they like; a copy of someone else's that was never
 * published has no license to publish it under, so none is allowed.
 *
 * A copy of the person's own story that is itself a copy is weighed by
 * what that one was copied from, and so on back, so copying a copy
 * again never frees it of its original's license: a copy records only
 * the story it was copied from, and without this, sharing one's own
 * copy and copying it by its link made a copy of someone else's story
 * "one's own", to publish under any license.
 */
export async function weighOriginal(
  env: Env,
  studioId: string,
  from: ForkOrigin | null,
): Promise<{
  readonly licenses: readonly LicenseId[];
  readonly origin: Publication.Origin | null;
  readonly galleryId: string | null;
  readonly live: boolean;
}> {
  if (from === null) {
    return {
      licenses: LICENSE_IDS,
      origin: null,
      galleryId: null,
      live: false,
    };
  }
  const first = await weighLink(env, from);
  let at = first;
  for (let hop = 0; at.whose === studioId; hop++) {
    const upstream =
      at.storyId === null || hop >= MAX_OWN_COPIES
        ? undefined
        : await ownOrigin(env, studioId, at.storyId);
    if (upstream === null) {
      // The person's own story, begun by them: theirs to license.
      return {
        licenses: LICENSE_IDS,
        origin: first.origin,
        galleryId: first.galleryId,
        live: first.live,
      };
    }
    if (upstream === undefined) {
      // Gone, or too far back to follow: what this copy recorded alone.
      const license = first.origin.license;
      return {
        licenses: license === null ? [] : adaptationLicenses(license.id),
        origin: first.origin,
        galleryId: first.galleryId,
        live: first.live,
      };
    }
    at = await weighLink(env, upstream);
  }
  return {
    licenses:
      at.origin.license === null
        ? []
        : adaptationLicenses(at.origin.license.id),
    origin: at.origin,
    galleryId: at.galleryId,
    live: at.live,
  };
}

/**
 * What one of the person's own stories was copied from: null for one
 * they began, undefined for one that is gone.
 */
async function ownOrigin(
  env: Env,
  studioId: string,
  storyId: string,
): Promise<ForkOrigin | null | undefined> {
  try {
    return (await StoryClient.publishing(env, { storyId }, { studioId }))
      .forkedFrom;
  } catch (err) {
    if (StoryClient.isGone(err)) {
      return undefined;
    }
    throw err;
  }
}

/** What the owner's Share sheet needs to publish the story (the contract's Publishing). */
async function publishingOf(
  env: Env,
  owner: { readonly ref: Story.Ref; readonly caller: Story.Caller },
): Promise<Publishing> {
  const kept = await StoryClient.publishing(env, owner.ref, owner.caller);
  const weighed = await weighOriginal(
    env,
    owner.caller.studioId,
    kept.forkedFrom,
  );
  const o = weighed.origin;
  return {
    madeFrom:
      o === null || (!weighed.live && o.license === null)
        ? null
        : {
            id: weighed.live ? weighed.galleryId : null,
            title: o.title,
            license: o.license,
          },
    licenses: weighed.licenses,
    pictures: kept.pictures,
  };
}

/** The names of licenses, as a refusal lists them: "CC BY 4.0 or CC BY-SA 4.0". */
function namesOf(ids: readonly LicenseId[]): string {
  const names = ids.map((id) => licenseOf(id)?.name ?? id);
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

/**
 * What publishing one of the person's stories asks, from its Share sheet
 * or for its series (contract's Publishing); null for a story not theirs.
 */
export async function publishingFor(
  env: Env,
  personId: string,
  storyId: string,
): Promise<Publishing | null> {
  const owner = await ownerOf(env, personId, storyId);
  return owner === null ? null : publishingOf(env, owner);
}

export async function publish(
  env: Env,
  personId: string,
  storyId: string,
  request: PublishRequest,
): Promise<Outcome> {
  if (await env.AUTH.isMemberAccount(personId)) {
    return refused(WORK_NO_PUBLISH);
  }
  return submitStory(env, personId, storyId, request, { counted: true });
}

/**
 * Submits one of the person's stories for the gallery, as `publish`
 * does, once the caller has refused a work account: from its own Share
 * sheet, `counted` against the publishing limit; or as its series is
 * published, not counted, since the series' publishing was, once for
 * all its stories. `orCategory` is the shelf a story with none takes:
 * its series'.
 */
export async function submitStory(
  env: Env,
  personId: string,
  storyId: string,
  request: PublishRequest,
  o: { readonly counted: boolean; readonly orCategory?: CategoryId | null },
): Promise<Outcome> {
  const given = (request ?? {}) as {
    category?: unknown;
    license?: unknown;
    credit?: unknown;
    pictures?: unknown;
  };
  const asked = given.category;
  if (asked !== undefined && !isCategoryId(asked)) {
    return refused("Choose one of the gallery's categories.");
  }
  if (!isLicenseId(given.license)) {
    return refused(
      "Choose the Creative Commons license to publish it under: CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA or CC0.",
    );
  }
  const chosen = licenseOf(given.license)!;
  const credit =
    typeof given.credit === "string" ? creditOf(given.credit) : null;
  if (credit === null) {
    return refused(
      `Say the name to credit you by: your own, or any you like, up to ${CREDIT_LIMIT} characters.`,
    );
  }
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  const kept = await StoryClient.publishing(env, owner.ref, owner.caller);
  const weighed = await weighOriginal(env, personId, kept.forkedFrom);
  if (weighed.licenses.length === 0) {
    return refused(
      "This story is a copy of someone else's that was shared by link and never published, so it has no license to publish it under. It can be published once its original is.",
    );
  }
  if (!weighed.licenses.includes(chosen.id)) {
    const from = weighed.origin?.license;
    const theirs =
      from === undefined || from === null
        ? undefined
        : licenseOf(from.id, from.version);
    return refused(
      `Its original is published under ${theirs?.name ?? "a license"}, which carries to copies: publish it under ${namesOf(weighed.licenses)}.`,
    );
  }
  if (kept.pictures.length > 0 && given.pictures !== true) {
    return refused(
      "Say that you have the right to publish the pictures it shows from outside VizMode.",
    );
  }
  // A shelf other than the story's is the person's choice from now on;
  // a story with none, published with its series, takes the series'.
  const shelf =
    asked ??
    (owner.listed.category === null ? (o.orCategory ?? undefined) : undefined);
  if (shelf !== undefined && shelf !== owner.listed.category) {
    await StoryClient.setCategory(env, owner.ref, owner.caller, shelf);
  }
  const submitted = await StoryClient.submit(
    env,
    owner.ref,
    owner.caller,
    o.counted,
  );
  if (!submitted.ok) {
    return refused(...submitted.problems);
  }
  const { superseded, prepare } = await publicDomain(env).submit({
    storyId,
    studioId: personId,
    category: submitted.category,
    revision: submitted.revision,
    entry: submitted.entry,
    forkedFrom: weighed.galleryId,
    license: { id: chosen.id, version: chosen.version, credit },
    pictures: kept.pictures.length > 0,
    origin: weighed.origin,
  });
  // Recorded, and in review: its story keeps what review will read in
  // the background, and the author is answered now. Should this ask be
  // lost, PublicDomain's alarm asks again.
  if (prepare) {
    await StoryClient.prepare(
      env,
      owner.ref,
      owner.caller,
      submitted.revision,
    ).catch((err: unknown) => console.error(err));
  }
  for (const revision of superseded) {
    await dropSnapshot(env, owner, revision);
  }
  return done(env, personId, storyId);
}

export async function unpublish(
  env: Env,
  personId: string,
  storyId: string,
): Promise<Outcome> {
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  const revisions = await publicDomain(env).withdraw({
    storyId,
    studioId: personId,
  });
  for (const revision of revisions) {
    await dropSnapshot(env, owner, revision);
  }
  return done(env, personId, storyId);
}

/**
 * Deletes the story, completely, if it is the person's (the contract's
 * deleteStory): their studio does it (studio-ops.ts), its link and
 * gallery page first. One that is not theirs, or is gone already, is
 * refused alike.
 */
export async function deleteStory(
  env: Env,
  personId: string,
  storyId: string,
): Promise<Deletion> {
  const owner = await ownerOf(env, personId, storyId);
  if (owner === null) {
    return refused(NOT_YOURS);
  }
  const deleted = await studio(env, owner.caller).deleteStory(storyId);
  return deleted ? { ok: true } : refused(NOT_YOURS);
}

/**
 * The gallery id a fork credits: the original's when it was copied
 * from the gallery or from a link to a story in it, or, copied from a
 * link before its story was published, the gallery page that story
 * has now. Null for a story begun by its author.
 */
async function originalInGallery(
  env: Env,
  origin: ForkOrigin | null,
): Promise<string | null> {
  if (origin === null) {
    return null;
  }
  if (origin.gallery !== undefined) {
    return origin.gallery;
  }
  if (origin.share === undefined || !isPublicId(origin.share)) {
    return null;
  }
  const found = await ReadsOps.pageOf(ReadsOps.dbOf(env), origin.share);
  return found?.shared === true ? found.galleryId : null;
}

/** Deletes a snapshot nothing needs; failing leaves only an orphan in R2. */
async function dropSnapshot(
  env: Env,
  owner: { readonly ref: Story.Ref; readonly caller: Story.Caller },
  revision: string,
): Promise<void> {
  try {
    await StoryClient.dropSnapshot(env, owner.ref, owner.caller, revision);
  } catch (err) {
    console.error(err);
  }
}
