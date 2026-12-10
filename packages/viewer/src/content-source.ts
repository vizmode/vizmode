/**
 * A finished story, as a page of VizMode's site plays it: its content
 * (core's StoryContent) from `<base>/story.json`, and each narration
 * and picture from `<base>/assets/<key>`, all on the site's own origin.
 * The page around the player's sandboxed frame holds this source and
 * answers the frame's calls from it (relay.ts), since the frame itself
 * can reach nothing: it hands the frame each narration's and picture's
 * bytes, never an address. The player is one static page for every
 * story, so a fix to it reaches every story at once, while each story's
 * content stays what its address serves: a gallery story's, the
 * revision review approved.
 *
 * Nothing changes after the story loads, and what the viewer does is
 * told to no one.
 */

import type { ViewerEvent, ViewerMessage } from "@vizmode/core";
import type { StoryContent } from "@vizmode/core/story";
import { PictureUrls } from "./pictures.ts";
import type { Picture, SessionState, Source } from "./source.ts";

export class ContentSource implements Source {
  readonly #base: string;
  readonly #urls = new PictureUrls();
  #content: Promise<StoryContent> | undefined;

  /** `base` is the story's path on the site (`/gallery/<id>`). */
  constructor(base: string) {
    this.#base = base.replace(/\/+$/, "");
  }

  /** The story's content, fetched once. */
  content(): Promise<StoryContent> {
    this.#content ??= fetch(`${this.#base}/story.json`).then(async (r) => {
      if (!r.ok) {
        throw new Error(`the story did not load (${r.status})`);
      }
      return (await r.json()) as StoryContent;
    });
    // A failed load is tried again on the next call.
    this.#content.catch(() => {
      this.#content = undefined;
    });
    return this.#content;
  }

  async state(): Promise<SessionState> {
    const s = await this.content();
    return {
      id: "story",
      beats: s.beats,
      libraries: s.libraries,
      played: [],
      speech: s.beats.some((b) => b.lines.some((l) => l.audio !== undefined)),
      ...(s.title === undefined ? {} : { title: s.title }),
      ...(s.description === undefined ? {} : { description: s.description }),
      ...(s.poster === undefined ? {} : { poster: s.poster }),
    };
  }

  async audio(key: string): Promise<ArrayBuffer> {
    // Behind what the first picture needs, such as the player's chunks
    // (relay.ts): narration is heard only once the story plays.
    const r = await fetch(this.#asset(key), { priority: "low" });
    if (!r.ok) {
      throw new Error(`narration ${key}: ${r.status}`);
    }
    return r.arrayBuffer();
  }

  /**
   * A blob: URL made from the picture's bytes, never its address: what
   * draws it may be a frame that can load nothing (relay.ts), which is
   * handed the bytes (picture), not this.
   */
  image(key: string): Promise<string> {
    return this.#urls.url(key, () => this.picture(key));
  }

  /** A picture's bytes, fetched by the page, as narration's are. */
  async picture(key: string): Promise<Picture> {
    const r = await fetch(this.#asset(key));
    if (!r.ok) {
      throw new Error(`picture ${key}: ${r.status}`);
    }
    return {
      bytes: await r.arrayBuffer(),
      type: r.headers.get("content-type") ?? "",
    };
  }

  #asset(key: string): string {
    return `${this.#base}/assets/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  /** Nothing ever arrives: the story is whole. */
  listen(_onMessage: (m: ViewerMessage) => void, _onOpen: () => void): void {}

  send(_event: Omit<ViewerEvent, "at">): void {}

  report(_message: string): void {}
}
