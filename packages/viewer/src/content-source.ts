/**
 * A finished story, as a page of VizMode's site plays it: its content
 * (core's StoryContent) from `<base>/story.json`, and each narration
 * and picture from `<base>/assets/<key>`, all on the site's own origin.
 * The page around the player's sandboxed frame holds this source and
 * answers the frame's calls from it (relay.ts), since the frame itself
 * can reach nothing. The player is one static page for every story, so
 * a fix to it reaches every story at once, while each story's content
 * stays what its address serves: a gallery story's, the revision review
 * approved.
 *
 * Nothing changes after the story loads, and what the viewer does is
 * told to no one.
 */

import type { ViewerEvent, ViewerMessage } from "@vizmode/core";
import type { StoryContent } from "@vizmode/core/story";
import type { SessionState, Source } from "./source.ts";

export class ContentSource implements Source {
  readonly #base: string;
  readonly #played: boolean;
  #content: Promise<StoryContent> | undefined;

  /**
   * `base` is the story's path on the site (`/gallery/<id>`). `played`
   * treats every turn as played already, so a view pinned to one turn
   * rests on it rather than starting it by itself, as a reply's view in
   * a conversation does.
   */
  constructor(base: string, o: { readonly played?: boolean } = {}) {
    this.#base = base.replace(/\/+$/, "");
    this.#played = o.played === true;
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
      played: this.#played ? s.beats.map((b) => b.id) : [],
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

  image(key: string): Promise<string> {
    return Promise.resolve(this.#asset(key));
  }

  #asset(key: string): string {
    return `${this.#base}/assets/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  /** Nothing ever arrives: the story is whole. */
  listen(_onMessage: (m: ViewerMessage) => void, _onOpen: () => void): void {}

  send(_event: Omit<ViewerEvent, "at">): void {}

  report(_message: string): void {}
}
