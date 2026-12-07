/**
 * The contract over vizmode-mcp's ViewerRpc alone, without its SiteRpc
 * (VIZMODE_STORIES=viewer). A person's own stories are real: their
 * explainers, with posters. Nothing is shared or published yet, so the
 * gallery is empty, share links find nothing, and sharing and
 * publishing say plainly that they are not available. With nothing
 * public, a story's page is known by the story's own id, and shows
 * only to its owner.
 */

import type {
  Deletion,
  GalleryPage,
  GalleryStory,
  MediaOf,
  MediaPart,
  MyStory,
  MyStoryPage,
  Outcome,
  SharedStory,
  StoryService,
  StoryView,
} from "./contract/contract.ts";
import type { ExplainerSummary, ViewerBinding } from "./env.ts";
import { PERSON_HEADER } from "./person.ts";

/** What sharing and publishing answer until vizmode-mcp has them. */
export const NOT_YET =
  "Sharing by link and publishing to the gallery are not available yet. For now, download the story as one web page from its player, and share that.";

/** What deleting answers where the service behind is the viewer's alone. */
export const NOT_YET_DELETE =
  "Deleting a story is not available yet. Write to vizmodeai@gmail.com from the email you sign in with, and we will delete it for you.";

function mine(e: ExplainerSummary): MyStory {
  return {
    id: e.id,
    page: e.id,
    title: e.title,
    description: null,
    audience: "general",
    beats: e.beats,
    voiced: null,
    category: null,
    categoryChosen: false,
    createdAt: e.created,
    updatedAt: e.updated,
    share: null,
    publication: null,
  };
}

export class ViewerStories implements StoryService {
  readonly #viewer: ViewerBinding;

  constructor(viewer: ViewerBinding) {
    this.#viewer = viewer;
  }

  listGallery(): Promise<GalleryPage> {
    return Promise.resolve({ stories: [], counts: {}, total: 0, next: null });
  }

  galleryStory(): Promise<GalleryStory | null> {
    return Promise.resolve(null);
  }

  sharedStory(): Promise<SharedStory | null> {
    return Promise.resolve(null);
  }

  /** One of the person's own, by its id; nothing else has a page. */
  async story(
    page: string,
    personId: string | null,
  ): Promise<StoryView | null> {
    if (personId === null) {
      return null;
    }
    const own = await this.myStory(personId, page);
    // This source publishes nothing, so there is nothing to weigh.
    return own === null
      ? null
      : {
          access: "owner",
          story: own,
          sources: [],
          publishing: { madeFrom: null, licenses: [], pictures: [] },
        };
  }

  /** A person's own poster or exported page, through the viewer API. */
  async media(of: MediaOf, part: MediaPart): Promise<Response | null> {
    if (
      !("personId" in of) ||
      !/^[\w-]+$/.test(of.story) ||
      (part !== "poster" && part !== "page")
    ) {
      return null;
    }
    const path = part === "poster" ? "poster.png" : "export.html";
    const r = await this.#viewer.fetch(
      new Request(`https://app/api/sessions/${of.story}/${path}`, {
        headers: { [PERSON_HEADER]: of.personId },
      }),
    );
    return r.status === 404 ? null : r;
  }

  /** Nothing is shared or published, and own stories play live. */
  asset(): Promise<Response | null> {
    return Promise.resolve(null);
  }

  async myStories(personId: string, cursor?: string): Promise<MyStoryPage> {
    const page = await this.#viewer.explainers(personId, cursor);
    return { stories: page.explainers.map(mine), next: page.next };
  }

  async myStory(personId: string, storyId: string): Promise<MyStory | null> {
    const found = await this.#viewer.explainer(personId, storyId);
    return found === null ? null : mine(found);
  }

  #notYet(): Promise<Outcome> {
    return Promise.resolve({ ok: false, problems: [NOT_YET] });
  }

  share(): Promise<Outcome> {
    return this.#notYet();
  }

  unshare(): Promise<Outcome> {
    return this.#notYet();
  }

  setCategory(): Promise<Outcome> {
    return this.#notYet();
  }

  publish(): Promise<Outcome> {
    return this.#notYet();
  }

  unpublish(): Promise<Outcome> {
    return this.#notYet();
  }

  deleteStory(): Promise<Deletion> {
    return Promise.resolve({ ok: false, problems: [NOT_YET_DELETE] });
  }
}
