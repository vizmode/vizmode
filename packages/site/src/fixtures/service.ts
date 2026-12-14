/**
 * The contract over fixtures: the site's own stand-in for vizmode-mcp,
 * for development and tests, as vizmode-mcp's SiteRpc is in production.
 * It keeps the contract's rules (sharing and publishing apart, what
 * publishing requires, one person's stories only theirs to change) so
 * the pages meet the answers the real service will give, refusals
 * included.
 *
 * Every person who signs in sees the same fixture stories as their own.
 * What they do to them lasts as long as the object does: in `pnpm dev`,
 * until the server restarts.
 */

import { openingOf } from "@vizmode/core/story";
import { categoryOf, isCategoryId } from "../contract/categories.ts";
import type { CategoryId } from "../contract/categories.ts";
import type {
  Account,
  AccountOutcome,
  Byline,
  Deletion,
  GalleryEntry,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
  HandleCheck,
  HeldHandle,
  MadeFrom,
  MediaOf,
  MediaPart,
  RevisionPart,
  MyStory,
  MyStoryPage,
  Outcome,
  PublicationChange,
  PublicationState,
  Picture,
  ProfileView,
  PublishRequest,
  RenameOutcome,
  Publishing,
  SharedStory,
  StoryService,
  StoryView,
  Viewing,
  Vote,
  VoteOutcome,
} from "../contract/contract.ts";
import { isVote } from "../contract/contract.ts";
import type { Tally } from "../contract/ranking.ts";
import { NO_TALLY } from "../contract/ranking.ts";
import type { StoryName } from "../contract/naming.ts";
import { GALLERY_NEEDS_NAME, nameProblems } from "../contract/naming.ts";
import type { StoryLicense } from "../contract/licenses.ts";
import {
  CREDIT_LIMIT,
  LICENSE_IDS,
  adaptationLicenses,
  creditOf,
  isLicenseId,
  licenseOf,
} from "../contract/licenses.ts";
import {
  HANDLE_HELD_MAX,
  HANDLE_HOLD_MS,
  handleProblem,
} from "../contract/handles.ts";
import { indexEntry, searchGallery, toStory } from "../contract/search.ts";
import { lightPoster } from "../poster.ts";
import { FIXTURE_STORIES } from "./catalog.ts";
import { FIXTURE_PLAY_PATH } from "./paths.ts";
import type { FixtureRecord } from "./catalog.ts";
import records from "./stories.json" with { type: "json" };

/** The one revision of every fixture story: none ever changes. */
export const FIXTURE_REVISION = "fixture";

/** A story of the fixture person's, as the service would keep it. */
interface Kept {
  readonly id: string;
  readonly record: FixtureRecord;
  /**
   * The name its owner gave it, as it now stands; absent for the
   * record's. The gallery goes on showing the record's, the name review
   * approved.
   */
  name?: { readonly title: string; readonly description: string };
  /** Its poster under public/stories/, or null for one never drawn. */
  readonly poster: string | null;
  readonly createdAt: string;
  readonly publishedAt: string;
  /** The story's category, as the model set it or the person chose. */
  category: { id: GalleryStory["category"]; chosen: boolean } | null;
  /** Its page's id, for good: the id its link shares it by. */
  readonly page: string;
  /** When it was shared by link, while it is. */
  sharedAt: string | null;
  publication: {
    state: PublicationState;
    category: GalleryStory["category"];
    submittedAt: string;
    reason: string | null;
    license: StoryLicense | null;
    /** Kept for review at once here: there is nothing to prepare. */
    prepared: boolean;
    change: PublicationChange | null;
  } | null;
  /** The story it was made from, if it stands in for a copy. */
  readonly madeFrom: MadeFrom | null;
  /** Its pictures from outside VizMode, as its owner sees them. */
  readonly pictures: readonly Picture[];
  /** Its votes and views, stand-ins (catalog.ts's reception). */
  readonly tally: Tally;
}

/** What the curated stories are published under, as the fixtures are. */
const CURATED: StoryLicense = { id: "by", version: "4.0", credit: "VizMode" };

/** A story only begun: two beats, no title, no voice. */
const DRAFT: Kept = {
  id: "untitled-draft",
  record: {
    slug: "untitled-draft",
    title: "",
    description: "",
    audience: "general",
    sources: [],
    narration: [
      "Bread rises because yeast breathes out gas.",
      "Every bubble in a loaf began as one breath.",
    ],
    beats: 2,
    durationSeconds: 31,
    voiced: false,
  },
  poster: null,
  createdAt: "2026-12-06T09:12:00Z",
  publishedAt: "2026-12-06T09:12:00Z",
  category: null,
  page: "Xr2dK9wLq4bNz7cV1mT0aE",
  sharedAt: null,
  publication: null,
  madeFrom: null,
  pictures: [],
  tally: NO_TALLY,
};

function keptOf(): Kept[] {
  const bySlug = new Map(
    (records as readonly FixtureRecord[]).map((r) => [r.slug, r]),
  );
  const kept: Kept[] = [];
  for (const f of FIXTURE_STORIES) {
    const record = bySlug.get(f.slug);
    if (record === undefined) {
      continue;
    }
    const p = f.mine.publication;
    kept.push({
      id: f.slug,
      record,
      poster: f.poster,
      createdAt: f.createdAt,
      publishedAt: f.publishedAt,
      // As the model would have set it, for every story.
      category: { id: f.category, chosen: false },
      page: f.mine.shareId ?? pageIdOf(f.slug),
      sharedAt: f.mine.shareId === undefined ? null : f.publishedAt,
      publication:
        p === undefined
          ? null
          : {
              state: p.state,
              category: f.category,
              // As the story stands: nothing changed since it was sent.
              submittedAt: f.publishedAt,
              reason: p.reason ?? null,
              license: p.license ?? CURATED,
              prepared: true,
              change: p.change ?? null,
            },
      madeFrom: f.mine.madeFrom ?? null,
      pictures: f.mine.pictures ?? [],
      tally: f.reception ?? NO_TALLY,
    });
  }
  kept.push({ ...DRAFT });
  return kept;
}

/**
 * A page id for a fixture never shared, made from its slug so it is the
 * same on every run, and shaped as the service's are: 22 characters of
 * base64url.
 */
function pageIdOf(slug: string): string {
  const ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let h = 2166136261;
  let id = "";
  for (let i = 0; id.length < 22; i++) {
    h = Math.imul(h ^ slug.charCodeAt(i % slug.length) ^ i, 16777619) >>> 0;
    id += ALPHABET[h & 63];
  }
  return id;
}

/** What every refusal of a story that is not the person's says. */
const NOT_YOURS = "There is no such story among yours.";

/** The fixtures' published stories are VizMode's own, shared by its handle. */
const CURATED_BY: Byline = { handle: "vizmode", profile: true };

/** The handles the fixtures hold for no one: as if others had them. */
const OTHERS = new Set(["ada", "grace", "quiet-otter-101"]);

/** The fixture person's account: one for everyone signed in. */
interface FixtureAccount {
  handle: string;
  claimedAt: string;
  previous: HeldHandle[];
  credit: string | null;
}

function nonEmpty(text: string): string | null {
  return text.trim() === "" ? null : text;
}

export class FixtureStories implements StoryService {
  readonly #kept: Kept[] = keptOf();
  #account: FixtureAccount = {
    handle: "quiet-otter-482",
    claimedAt: "2026-12-06T09:00:00Z",
    previous: [],
    credit: null,
  };

  #find(test: (k: Kept) => boolean): Kept | undefined {
    return this.#kept.find(test);
  }

  #published(id: string): Kept | undefined {
    return this.#find(
      (k) => k.id === id && k.publication?.state === "published",
    );
  }

  #entry(k: Kept): GalleryEntry {
    const r = k.record;
    return {
      id: k.id,
      page: k.page,
      revision: FIXTURE_REVISION,
      title: r.title,
      description: r.description,
      category: k.publication!.category,
      audience: r.audience,
      beats: r.beats,
      durationSeconds: r.durationSeconds,
      sources: r.sources,
      publishedAt: k.publishedAt,
      views: k.tally.views,
      license: k.publication!.license,
      forkedFrom: k.madeFrom,
      narration: r.narration,
    };
  }

  #mine(k: Kept): MyStory {
    const r = { ...k.record, ...k.name };
    return {
      id: k.id,
      page: k.page,
      title: nonEmpty(r.title),
      opening:
        nonEmpty(r.title) === null
          ? nonEmpty(
              openingOf([{ lines: r.narration.map((text) => ({ text })) }]),
            )
          : null,
      description: nonEmpty(r.description),
      audience: r.audience,
      beats: r.beats,
      voiced: r.voiced,
      narration: null,
      category: k.category?.id ?? null,
      categoryChosen: k.category?.chosen ?? false,
      createdAt: k.createdAt,
      updatedAt: k.publishedAt,
      share:
        k.sharedAt === null ? null : { shareId: k.page, sharedAt: k.sharedAt },
      tally: k.tally,
      series: null,
      publication:
        k.publication === null
          ? null
          : {
              ...k.publication,
              galleryId: k.publication.state === "published" ? k.id : null,
            },
    };
  }

  listGallery(query: GalleryQuery): Promise<GalleryPage> {
    const entries = this.#kept
      .filter((k) => k.publication?.state === "published")
      .map((k) => indexEntry(this.#entry(k)));
    const tallies = new Map(this.#kept.map((k) => [k.id, k.tally]));
    return Promise.resolve(
      searchGallery(entries, query, (e) => tallies.get(e.id) ?? NO_TALLY),
    );
  }

  galleryStory(id: string): Promise<GalleryStory | null> {
    const k = this.#published(id);
    return Promise.resolve(k === undefined ? null : toStory(this.#entry(k)));
  }

  sharedStory(shareId: string): Promise<SharedStory | null> {
    const k = this.#find((s) => s.page === shareId && s.sharedAt !== null);
    return Promise.resolve(k === undefined ? null : this.#shared(k));
  }

  #shared(k: Kept): SharedStory {
    return {
      shareId: k.page,
      title: nonEmpty(k.name?.title ?? k.record.title),
      description: nonEmpty(k.name?.description ?? k.record.description),
      audience: k.record.audience,
      sources: k.record.sources,
      galleryId: k.publication?.state === "published" ? k.id : null,
      madeFrom: k.madeFrom,
    };
  }

  /** What publishing asks of a story, as the service weighs it. */
  #publishing(k: Kept): Publishing {
    const from = k.madeFrom?.license ?? null;
    return {
      madeFrom: k.madeFrom,
      licenses:
        k.madeFrom === null
          ? LICENSE_IDS
          : from === null
            ? []
            : adaptationLicenses(from.id),
      pictures: k.pictures,
    };
  }

  /** Everyone signed in is every fixture story's owner. */
  story(page: string, personId: string | null): Promise<StoryView | null> {
    const k = this.#find((s) => s.page === page);
    if (k === undefined) {
      return Promise.resolve(null);
    }
    if (personId !== null) {
      return Promise.resolve({
        access: "owner",
        story: this.#mine(k),
        sources: k.record.sources,
        publishing: this.#publishing(k),
      });
    }
    if (k.publication?.state === "published") {
      return Promise.resolve({
        access: "published",
        story: toStory(this.#entry(k)),
        revision: FIXTURE_REVISION,
        by: CURATED_BY,
        vote: null,
      });
    }
    return Promise.resolve(
      k.sharedAt === null
        ? null
        : {
            access: "shared",
            story: this.#shared(k),
            revision: FIXTURE_REVISION,
            by: { handle: this.#account.handle, profile: false },
            vote: null,
          },
    );
  }

  /**
   * Redirects to the files `pnpm dev` serves: the README's frames under
   * /stories/, and each story's content under FIXTURE_PLAY_PATH. The draft has neither, as a story whose poster
   * isn't drawn yet would not.
   */
  media(of: MediaOf, part: MediaPart): Promise<Response | null> {
    // There is no form to copy: the fixtures keep no records. Nor is
    // there a share card, so a page's picture is its plain poster, as
    // when the service can't draw one.
    if (part === "fork" || part === "card") {
      return Promise.resolve(null);
    }
    const k = this.#of(of);
    if (k?.poster == null) {
      return Promise.resolve(null);
    }
    const to =
      part === "poster"
        ? `/stories/${k.poster}`
        : part === "poster-light"
          ? lightPoster(`/stories/${k.poster}`)
          : part === "page"
            ? `${FIXTURE_PLAY_PATH}${k.id}.html`
            : `${FIXTURE_PLAY_PATH}${k.id}/story.json`;
    return Promise.resolve(
      new Response(null, { status: 302, headers: { location: to } }),
    );
  }

  /**
   * A fixture story's one revision, as anyone sees it: its parts, as
   * `media` gives them by its gallery id or link.
   */
  revision(
    page: string,
    revision: string,
    part: RevisionPart,
  ): Promise<Response | null> {
    const of = this.#revisionOf(page, revision);
    return of === null ? Promise.resolve(null) : this.media(of, part);
  }

  revisionAsset(
    page: string,
    revision: string,
    key: string,
  ): Promise<Response | null> {
    const of = this.#revisionOf(page, revision);
    return of === null ? Promise.resolve(null) : this.asset(of, key);
  }

  #revisionOf(page: string, revision: string): MediaOf | null {
    const k = this.#find((s) => s.page === page);
    if (k === undefined || revision !== FIXTURE_REVISION) {
      return null;
    }
    if (k.publication?.state === "published") {
      return { gallery: k.id };
    }
    return k.sharedAt === null ? null : { share: page };
  }

  /** Redirects to the asset among the story's files `pnpm dev` serves. */
  asset(of: MediaOf, key: string): Promise<Response | null> {
    const k = this.#of(of);
    if (
      k?.poster == null ||
      !/^[\w][\w./-]{0,200}$/.test(key) ||
      key.includes("..")
    ) {
      return Promise.resolve(null);
    }
    return Promise.resolve(
      new Response(null, {
        status: 302,
        headers: { location: `${FIXTURE_PLAY_PATH}${k.id}/assets/${key}` },
      }),
    );
  }

  /** The fixtures publish no catalog. */
  catalog(): Promise<Response | null> {
    return Promise.resolve(null);
  }

  #of(of: MediaOf): Kept | undefined {
    return "gallery" in of
      ? this.#published(of.gallery)
      : "share" in of
        ? this.#find((s) => s.page === of.share && s.sharedAt !== null)
        : this.#find((s) => s.id === of.story);
  }

  myStories(_personId: string, _cursor?: string): Promise<MyStoryPage> {
    const stories = [...this.#kept]
      .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1))
      .map((k) => this.#mine(k));
    return Promise.resolve({ stories, next: null });
  }

  myStory(_personId: string, storyId: string): Promise<MyStory | null> {
    const k = this.#find((s) => s.id === storyId);
    return Promise.resolve(k === undefined ? null : this.#mine(k));
  }

  #change(storyId: string, change: (k: Kept) => string[]): Promise<Outcome> {
    const k = this.#find((s) => s.id === storyId);
    if (k === undefined) {
      return Promise.resolve({ ok: false, problems: [NOT_YOURS] });
    }
    const problems = change(k);
    return Promise.resolve(
      problems.length > 0
        ? { ok: false, problems }
        : { ok: true, story: this.#mine(k) },
    );
  }

  share(_personId: string, storyId: string): Promise<Outcome> {
    return this.#change(storyId, (k) => {
      k.sharedAt ??= new Date().toISOString();
      return [];
    });
  }

  unshare(_personId: string, storyId: string): Promise<Outcome> {
    return this.#change(storyId, (k) => {
      k.sharedAt = null;
      return [];
    });
  }

  setCategory(
    _personId: string,
    storyId: string,
    category: CategoryId,
  ): Promise<Outcome> {
    return this.#change(storyId, (k) => {
      if (!isCategoryId(category)) {
        return ["Choose one of the gallery's categories."];
      }
      k.category = { id: category, chosen: true };
      return [];
    });
  }

  /**
   * Renamed as the service renames: a story in the gallery, or in
   * review, goes to review again with its new name, while the gallery
   * keeps the record's, the name review approved.
   */
  rename(
    _personId: string,
    storyId: string,
    name: StoryName,
  ): Promise<RenameOutcome> {
    const k = this.#find((s) => s.id === storyId);
    if (k === undefined) {
      return Promise.resolve({ ok: false, problems: [NOT_YOURS] });
    }
    const problems = nameProblems(name);
    if (problems.length > 0) {
      return Promise.resolve({ ok: false, problems });
    }
    const was = { ...k.record, ...k.name };
    const next = {
      title: name.title?.trim() ?? was.title,
      description: name.description?.trim() ?? was.description,
    };
    const p = k.publication;
    const reviewed = p?.state === "published" || p?.state === "in-review";
    if (reviewed && (next.title === "" || next.description === "")) {
      return Promise.resolve({ ok: false, problems: [GALLERY_NEEDS_NAME] });
    }
    const changed =
      next.title !== was.title || next.description !== was.description;
    k.name = next;
    if (changed && p !== null && reviewed) {
      const now = new Date().toISOString();
      if (p.state === "published") {
        p.change = {
          state: "in-review",
          submittedAt: now,
          reason: null,
          license: p.change?.license ?? p.license,
          // Kept for review at once here: there is nothing to prepare.
          prepared: true,
        };
      } else {
        p.submittedAt = now;
      }
    }
    return Promise.resolve({ ok: true, story: this.#mine(k), unsent: [] });
  }

  publish(
    _personId: string,
    storyId: string,
    request: PublishRequest,
  ): Promise<Outcome> {
    return this.#change(storyId, (k) => {
      const asked = request.category;
      if (asked !== undefined && !isCategoryId(asked)) {
        return ["Choose one of the gallery's categories."];
      }
      if (!isLicenseId(request.license)) {
        return [
          "Choose the Creative Commons license to publish it under: CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA or CC0.",
        ];
      }
      const credit =
        typeof request.credit === "string" ? creditOf(request.credit) : null;
      if (credit === null) {
        return [
          `Say the name to credit you by: your own, or any you like, up to ${CREDIT_LIMIT} characters.`,
        ];
      }
      const allowed = this.#publishing(k).licenses;
      if (!allowed.includes(request.license)) {
        return allowed.length === 0
          ? [
              "This story is a copy of someone else's that was shared by link and never published, so it has no license to publish it under. It can be published once its original is.",
            ]
          : [
              `Its original's license carries to copies: publish it under ${allowed.map((id) => licenseOf(id)?.name ?? id).join(" or ")}.`,
            ];
      }
      if (k.pictures.length > 0 && request.pictures !== true) {
        return [
          "Say that you have the right to publish the pictures it shows from outside VizMode.",
        ];
      }
      const chosen = licenseOf(request.license)!;
      const license: StoryLicense = {
        id: chosen.id,
        version: chosen.version,
        credit,
      };
      if (asked !== undefined && asked !== k.category?.id) {
        k.category = { id: asked, chosen: true };
      }
      const problems = publishProblems(
        { ...k.record, ...k.name },
        k.category?.id,
      );
      if (problems.length > 0) {
        return problems;
      }
      const category = k.category!.id;
      if (k.publication?.state === "published") {
        // Already in the gallery and unchanged here: only its shelf
        // changes, and its license, granted already, stays; nothing
        // waits for review.
        k.publication.category = category;
        k.publication.change = null;
        return [];
      }
      k.publication = {
        state: "in-review",
        category,
        submittedAt: new Date().toISOString(),
        reason: null,
        license,
        prepared: true,
        change: null,
      };
      return [];
    });
  }

  unpublish(_personId: string, storyId: string): Promise<Outcome> {
    return this.#change(storyId, (k) => {
      k.publication = null;
      return [];
    });
  }

  /**
   * Forgets the story, and with it its link and its gallery page, as
   * the service deletes one: gone for every person here, since they
   * all see the same stories, until the server restarts.
   */
  deleteStory(_personId: string, storyId: string): Promise<Deletion> {
    const at = this.#kept.findIndex((k) => k.id === storyId);
    if (at === -1) {
      return Promise.resolve({ ok: false, problems: [NOT_YOURS] });
    }
    this.#kept.splice(at, 1);
    return Promise.resolve({ ok: true });
  }

  /**
   * Everyone signed in owns every fixture story, so every vote is on
   * their own and refused, as the service refuses one; a page anyone
   * else may not see is refused as one that does not exist.
   */
  vote(
    _personId: string,
    page: string,
    vote: Vote | null,
  ): Promise<VoteOutcome> {
    if (vote !== null && !isVote(vote)) {
      return Promise.resolve({
        ok: false,
        problems: ["Vote up, or down, or take your vote back."],
      });
    }
    const k = this.#find((s) => s.page === page);
    const seen =
      k !== undefined &&
      (k.sharedAt !== null || k.publication?.state === "published");
    return Promise.resolve({
      ok: false,
      problems: [
        seen
          ? "This story is yours, so it can't take your vote. Its totals are on its page."
          : "There is no such story to vote on.",
      ],
    });
  }

  /** Views are stand-ins here: a play counts for nothing. */
  view(
    _page: string,
    _viewing: Viewing,
    _personId: string | null,
  ): Promise<void> {
    return Promise.resolve();
  }

  // ---- The account: one for everyone signed in, as the stories are. ----

  #accountNow(): Account {
    const now = Date.now();
    this.#account.previous = this.#account.previous.filter(
      (h) => Date.parse(h.until) > now,
    );
    return {
      handle: this.#account.handle,
      claimedAt: this.#account.claimedAt,
      previous: [...this.#account.previous],
      credit: this.#account.credit,
      profile: false,
    };
  }

  handleOf(_personId: string): Promise<string> {
    return Promise.resolve(this.#account.handle);
  }

  account(_personId: string): Promise<Account> {
    return Promise.resolve(this.#accountNow());
  }

  #problems(handle: string): string[] {
    const form = handleProblem(handle);
    if (form !== null) {
      return [form];
    }
    const a = this.#accountNow();
    const theirs =
      handle === a.handle || a.previous.some((h) => h.handle === handle);
    if (!theirs && OTHERS.has(handle)) {
      return ["That handle is taken."];
    }
    if (!theirs && a.previous.length >= HANDLE_HELD_MAX) {
      return [
        `You've changed your handle ${HANDLE_HELD_MAX} times recently. You can change it again later.`,
      ];
    }
    return [];
  }

  checkHandle(_personId: string, handle: string): Promise<HandleCheck> {
    const problems = this.#problems(handle);
    return Promise.resolve(
      problems.length > 0 ? { ok: false, problems } : { ok: true, handle },
    );
  }

  changeHandle(_personId: string, handle: string): Promise<AccountOutcome> {
    const problems = this.#problems(handle);
    if (problems.length > 0) {
      return Promise.resolve({ ok: false, problems });
    }
    const a = this.#account;
    if (handle !== a.handle) {
      const now = Date.now();
      a.previous = [
        ...a.previous.filter((h) => h.handle !== handle),
        {
          handle: a.handle,
          until: new Date(now + HANDLE_HOLD_MS).toISOString(),
        },
      ];
      a.handle = handle;
      a.claimedAt = new Date(now).toISOString();
    }
    return Promise.resolve({ ok: true, account: this.#accountNow() });
  }

  setCredit(_personId: string, credit: string | null): Promise<AccountOutcome> {
    const kept = credit === null ? null : creditOf(credit);
    if (credit !== null && kept === null) {
      return Promise.resolve({
        ok: false,
        problems: [
          `Say the name to credit you by: any you like, up to ${CREDIT_LIMIT} characters, or your handle.`,
        ],
      });
    }
    this.#account.credit = kept === this.#account.handle ? null : kept;
    return Promise.resolve({ ok: true, account: this.#accountNow() });
  }

  /** VizMode's own page, of the published fixtures; the person's has none. */
  profile(handle: string, _cursor?: string): Promise<ProfileView | null> {
    if (handle !== CURATED_BY.handle) {
      return Promise.resolve(null);
    }
    const stories = this.#kept
      .filter((k) => k.publication?.state === "published")
      .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1))
      .map((k) => toStory(this.#entry(k)));
    return Promise.resolve({
      kind: "profile",
      page: { handle, stories, total: stories.length, next: null },
    });
  }

  /** Forgets everything the fixtures hold, until the server restarts. */
  deleteAccount(_personId: string): Promise<Deletion> {
    this.#kept.splice(0, this.#kept.length);
    return Promise.resolve({ ok: true });
  }
}

/**
 * What stands between a story and the gallery, each said for its
 * author, as the contract has publish refuse it.
 */
export function publishProblems(
  record: Pick<FixtureRecord, "title" | "description" | "voiced" | "beats">,
  category: string | undefined,
): string[] {
  if (record.beats === 0) {
    return ["The story has no beats yet: there is nothing to show."];
  }
  const problems: string[] = [];
  if (record.title.trim() === "") {
    problems.push("The story needs a title: give it one, then submit again.");
  }
  if (record.description.trim() === "") {
    problems.push(
      "The story needs a description, a sentence or two on what it explains: write one, then submit again.",
    );
  }
  if (category === undefined || categoryOf(category) === undefined) {
    problems.push("Choose a category for the gallery.");
  }
  if (!record.voiced) {
    problems.push(
      "Gallery stories are always voiced, and some of its lines have no voice yet. It is being made now: publish again in a minute.",
    );
  }
  return problems;
}
