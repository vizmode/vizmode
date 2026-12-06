/**
 * A story carried inside the page, as an exported page carries it: the
 * beats, components and narration are all here, so nothing is fetched,
 * nothing changes after the page opens, and what the user does is told
 * to no one.
 */

import type { ViewerEvent, ViewerMessage } from "@vizmode/core";
import type { StoryBundle } from "@vizmode/core/story";
import type { SessionState, Source } from "./source.ts";

export class StaticSource implements Source {
  readonly #story: StoryBundle;
  readonly #played: readonly string[];

  /**
   * `played` names turns to treat as played already, so a view of one
   * of them rests on it rather than starting it by itself.
   */
  constructor(story: StoryBundle, played: readonly string[] = []) {
    this.#story = story;
    this.#played = played;
  }

  state(): Promise<SessionState> {
    const s = this.#story;
    return Promise.resolve({
      id: "story",
      beats: s.beats,
      libraries: s.libraries,
      played: [...this.#played],
      speech: Object.keys(s.audio).length > 0,
      ...(s.title === undefined ? {} : { title: s.title }),
      ...(s.description === undefined ? {} : { description: s.description }),
    });
  }

  audio(key: string): Promise<ArrayBuffer> {
    const asset = this.#story.audio[key];
    if (asset === undefined) {
      return Promise.reject(new Error(`the page carries no audio ${key}`));
    }
    return Promise.resolve(decode(asset.data).buffer);
  }

  image(key: string): Promise<string> {
    const asset = this.#story.images?.[key];
    if (asset === undefined) {
      return Promise.reject(new Error(`the page carries no picture ${key}`));
    }
    return Promise.resolve(`data:${asset.type};base64,${asset.data}`);
  }

  /** Nothing ever arrives: the story is whole. */
  listen(_onMessage: (m: ViewerMessage) => void, _onOpen: () => void): void {}

  send(_event: Omit<ViewerEvent, "at">): void {}

  report(_message: string): void {}
}

/** Base64 to bytes. */
export function decode(data: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
