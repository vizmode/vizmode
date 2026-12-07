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

import { categoryOf, isCategoryId } from "../contract/categories.ts";
import type { CategoryId } from "../contract/categories.ts";
import type {
  Deletion,
  GalleryEntry,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
  MediaOf,
  MediaPart,
  MyStory,
  MyStoryPage,
  Outcome,
  PublicationState,
  PublishRequest,
  SharedStory,
  StoryService,
} from "../contract/contract.ts";
import { indexEntry, searchGallery, toStory } from "../contract/search.ts";
import { lightPoster } from "../poster.ts";
import { FIXTURE_STORIES } from "./catalog.ts";
import { FIXTURE_PLAY_PATH } from "./paths.ts";
import type { FixtureRecord } from "./catalog.ts";
import records from "./stories.json" with { type: "json" };

/** A story of the fixture person's, as the service would keep it. */
interface Kept {
  readonly id: string;
  readonly record: FixtureRecord;
  /** Its poster under public/stories/, or null for one never drawn. */
  readonly poster: string | null;
  readonly createdAt: string;
  readonly publishedAt: string;
  /** The story's category, as the model set it or the person chose. */
  category: { id: GalleryStory["category"]; chosen: boolean } | null;
  share: { shareId: string; sharedAt: string } | null;
  publication: {
    state: PublicationState;
    category: GalleryStory["category"];
    submittedAt: string;
    reason: string | null;
  } | null;
}

/** A story only begun: two beats, no title, no voice. */
const DRAFT: Kept = {
  id: "untitled-draft",
  record: {
    slug: "untitled-draft",
    title: "",
    description: "",
    audience: "general",
    sources: [],
    narration: [],
    beats: 2,
    durationSeconds: 31,
    voiced: false,
  },
  poster: null,
  createdAt: "2026-12-06T09:12:00Z",
  publishedAt: "2026-12-06T09:12:00Z",
  category: null,
  share: null,
  publication: null,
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
      share:
        f.mine.shareId === undefined
          ? null
          : { shareId: f.mine.shareId, sharedAt: f.publishedAt },
      publication:
        p === undefined
          ? null
          : {
              state: p.state,
              category: f.category,
              submittedAt: f.createdAt,
              reason: p.reason ?? null,
            },
    });
  }
  kept.push({ ...DRAFT });
  return kept;
}

/** What every refusal of a story that is not the person's says. */
const NOT_YOURS = "There is no such story among yours.";

function nonEmpty(text: string): string | null {
  return text.trim() === "" ? null : text;
}

export class FixtureStories implements StoryService {
  readonly #kept: Kept[] = keptOf();
  /** Shares made here get ids in order; a real service's are random. */
  #shares = 0;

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
      title: r.title,
      description: r.description,
      category: k.publication!.category,
      audience: r.audience,
      beats: r.beats,
      durationSeconds: r.durationSeconds,
      sources: r.sources,
      publishedAt: k.publishedAt,
      forkedFrom: null,
      narration: r.narration,
    };
  }

  #mine(k: Kept): MyStory {
    const r = k.record;
    return {
      id: k.id,
      title: nonEmpty(r.title),
      description: nonEmpty(r.description),
      audience: r.audience,
      beats: r.beats,
      voiced: r.voiced,
      category: k.category?.id ?? null,
      categoryChosen: k.category?.chosen ?? false,
      createdAt: k.createdAt,
      updatedAt: k.publishedAt,
      share: k.share,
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
    return Promise.resolve(searchGallery(entries, query));
  }

  galleryStory(id: string): Promise<GalleryStory | null> {
    const k = this.#published(id);
    return Promise.resolve(k === undefined ? null : toStory(this.#entry(k)));
  }

  sharedStory(shareId: string): Promise<SharedStory | null> {
    const k = this.#find((s) => s.share?.shareId === shareId);
    if (k === undefined) {
      return Promise.resolve(null);
    }
    return Promise.resolve({
      shareId,
      title: nonEmpty(k.record.title),
      description: nonEmpty(k.record.description),
      audience: k.record.audience,
      sources: k.record.sources,
      galleryId: k.publication?.state === "published" ? k.id : null,
    });
  }

  /**
   * Redirects to the files `pnpm dev` serves: the README's frames under
   * /stories/, and the exported pages under FIXTURE_PLAY_PATH. The draft
   * has neither, as a story whose poster isn't drawn yet would not.
   */
  media(of: MediaOf, part: MediaPart): Promise<Response | null> {
    // The fixtures are pages, not records: there is no form to copy.
    if (part === "fork") {
      return Promise.resolve(null);
    }
    const k =
      "gallery" in of
        ? this.#published(of.gallery)
        : "share" in of
          ? this.#find((s) => s.share?.shareId === of.share)
          : this.#find((s) => s.id === of.story);
    if (k?.poster == null) {
      return Promise.resolve(null);
    }
    const to =
      part === "poster"
        ? `/stories/${k.poster}`
        : part === "poster-light"
          ? lightPoster(`/stories/${k.poster}`)
          : `${FIXTURE_PLAY_PATH}${k.id}.html`;
    return Promise.resolve(
      new Response(null, { status: 302, headers: { location: to } }),
    );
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
      k.share ??= {
        shareId: `fx${(++this.#shares).toString().padStart(8, "0")}`,
        sharedAt: new Date().toISOString(),
      };
      return [];
    });
  }

  unshare(_personId: string, storyId: string): Promise<Outcome> {
    return this.#change(storyId, (k) => {
      k.share = null;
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
      if (asked !== undefined && asked !== k.category?.id) {
        k.category = { id: asked, chosen: true };
      }
      const problems = publishProblems(k.record, k.category?.id);
      if (problems.length > 0) {
        return problems;
      }
      const category = k.category!.id;
      if (k.publication?.state === "published") {
        // Already in the gallery and unchanged here: only its shelf changes.
        k.publication.category = category;
        return [];
      }
      k.publication = {
        state: "in-review",
        category,
        submittedAt: new Date().toISOString(),
        reason: null,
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
    problems.push("The story needs a title: ask your assistant to name it.");
  }
  if (record.description.trim() === "") {
    problems.push(
      "The story needs a description, a sentence on what it explains: ask your assistant for one.",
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
