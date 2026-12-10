/**
 * A story carried inside the page, as an exported page carries it: the
 * beats, components and narration are all here, so nothing is fetched,
 * nothing changes after the page opens, and what the user does is told
 * to no one, but for the captions and sound they choose, which a page
 * framed on the site asks the page around it to keep.
 */

import type { ViewerEvent, ViewerMessage } from "@vizmode/core";
import type { StoryBundle } from "@vizmode/core/story";
import type { Prefs } from "./prefs.ts";
import type { Picture, SessionState, Source } from "./source.ts";

/**
 * Where a page keeps the person's settings for the story it carries,
 * when it can't keep them itself: a frame asks the page around it.
 */
export interface PrefsKeeper {
  send(prefs: Prefs): void;
  listen(onPrefs: (prefs: Prefs) => void): void;
}

export class StaticSource implements Source {
  readonly #story: StoryBundle;
  readonly #prefs: PrefsKeeper | undefined;

  constructor(story: StoryBundle, prefs?: PrefsKeeper) {
    this.#story = story;
    this.#prefs = prefs;
  }

  state(): Promise<SessionState> {
    const s = this.#story;
    return Promise.resolve({
      id: "story",
      beats: s.beats,
      libraries: s.libraries,
      played: [],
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

  /** The picture the page carries, as a data: URL of its own bytes. */
  image(key: string): Promise<string> {
    const asset = this.#story.images?.[key];
    if (asset === undefined) {
      return Promise.reject(new Error(`the page carries no picture ${key}`));
    }
    return Promise.resolve(`data:${asset.type};base64,${asset.data}`);
  }

  picture(key: string): Promise<Picture> {
    const asset = this.#story.images?.[key];
    if (asset === undefined) {
      return Promise.reject(new Error(`the page carries no picture ${key}`));
    }
    return Promise.resolve({
      bytes: decode(asset.data).buffer,
      type: asset.type,
    });
  }

  /**
   * Nothing of the story ever arrives: it is whole. Only the person's
   * settings may, from the page around the frame that keeps them.
   */
  listen(onMessage: (m: ViewerMessage) => void, _onOpen: () => void): void {
    this.#prefs?.listen((p) =>
      onMessage({ type: "prefs", captionsOn: p.captionsOn, muted: p.muted }),
    );
  }

  /** What the user does is told to no one, but the settings they chose are kept. */
  send(event: Omit<ViewerEvent, "at">): void {
    if (
      event.kind === "prefs" &&
      typeof event.captionsOn === "boolean" &&
      typeof event.muted === "boolean"
    ) {
      this.#prefs?.send({ captionsOn: event.captionsOn, muted: event.muted });
    }
  }

  report(_message: string): void {}
}

/** Base64 to bytes. */
export function decode(data: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
