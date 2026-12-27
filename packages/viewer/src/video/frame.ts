/**
 * A page opened to make videos of a story: an exported page, with the
 * story it carries (`#video`), or the site's player, with the story the
 * page around it relays (`#relay&video`). It loads the story into a
 * player, as the viewer does, says it is ready, and makes a video each
 * time the page around it asks, sending back progress and then the
 * file. It draws nothing on screen and plays nothing aloud.
 *
 * Only the window that framed it is answered, and nothing leaves but
 * the messages protocol.ts names: the page has no network, and the
 * bytes go to the page around it, which saves them.
 */

import type { BeatEntry, LibraryVersion } from "@vizmode/core";
import { playerOf } from "@vizmode/core/engine";
import { storyFileName } from "@vizmode/core/story";
import type { ImageTable } from "@vizmode/scene";
import {
  Searches,
  createShaper,
  drawingsOf,
  lazyNames,
  loadComponents,
} from "@vizmode/scene";
import { libraryFor } from "../library.ts";
import { pictureDataUrl } from "../pictures.ts";
import type { Source } from "../source.ts";
import { pageTurns } from "../turns.ts";
import type { ViewerOptions } from "../viewer.ts";
import { makeVideo, videoUnsupported } from "./encode.ts";
import type { VideoReply, VideoRequest } from "./protocol.ts";

/** The story a video is made of: what a player plays. */
export interface VideoStory {
  readonly title?: string;
  readonly description?: string;
  readonly beats: readonly BeatEntry[];
  readonly libraries: readonly LibraryVersion[];
}

export interface VideoPageOptions {
  readonly fonts: Readonly<Record<string, Uint8Array>>;
  readonly loadMathModule: (specifier: string) => Promise<unknown>;
  /**
   * Loads MathJax once the story first typesets (viewer.ts has the
   * same); each frame of the video waits until it can be drawn whole.
   */
  readonly loadMathEngine: ViewerOptions["loadMathEngine"];
  /**
   * Loads a face of a script's fonts once a frame draws from it
   * (viewer.ts has the same).
   */
  readonly scriptFace?: ViewerOptions["scriptFace"];
  /** Where the story's narration and pictures come from. */
  readonly source: Pick<Source, "audio" | "picture">;
}

/** Serves video requests from the window that framed this page. */
export async function serveVideo(
  story: VideoStory,
  o: VideoPageOptions,
): Promise<void> {
  const host = parent;
  const tell = (reply: VideoReply, transfer: Transferable[] = []) =>
    host.postMessage(reply, "*", transfer);
  if (host === window) {
    document.body.textContent =
      "This page makes videos for the page that frames it.";
    return;
  }
  const unsupported = await videoUnsupported();
  if (unsupported !== null) {
    tell({ vizmode: "video-unsupported", reason: unsupported });
    return;
  }
  const shaper = await createShaper({
    fonts: o.fonts,
    loadMathModule: o.loadMathModule,
    loadMathEngine: o.loadMathEngine,
    lazyMath: true,
    ...(o.scriptFace === undefined ? {} : { loadScriptFace: o.scriptFace }),
  });
  const libraries = new Map<number, LibraryVersion>(
    story.libraries.map((v) => [v.version, v]),
  );
  const table: ImageTable = {};
  for (const beat of story.beats) {
    Object.assign(table, beat.images ?? {});
  }
  // The same player the viewer builds: every chapter folded from the one
  // before, with its narration's real timing.
  const player = playerOf(
    story.beats,
    (version) => libraryFor(libraries.get(version)),
    shaper,
    table,
  );
  player.searches = new Searches(pageTurns());
  // The code of every drawing it uses, at once. One that fails to load
  // is asked for again by the frame that draws it, which waits for it,
  // and fails, saying so, if it fails again.
  await loadComponents(drawingsOf(story, lazyNames())).catch(() => undefined);
  const { source } = o;
  // Each picture as a data: URL of its bytes: a frame is drawn as an
  // SVG image, which loads nothing from outside itself, a blob: URL
  // included.
  const hrefs = new Map<string, string>();
  for (const key of new Set(Object.values(table).map((i) => i.key))) {
    const picture = await source.picture(key).catch(() => null);
    if (picture !== null) {
      hrefs.set(key, pictureDataUrl(picture));
    }
  }
  const name = storyFileName(story.title, "story", "mp4");
  const running = new Map<number, AbortController>();
  addEventListener("message", (e: MessageEvent) => {
    if (e.source !== host) {
      return;
    }
    const request = e.data as VideoRequest | null;
    if (request?.vizmode === "video-cancel") {
      running.get(request.id)?.abort();
      return;
    }
    if (request?.vizmode !== "video-make" || typeof request.id !== "number") {
      return;
    }
    const { id } = request;
    if (running.size > 0) {
      tell({
        vizmode: "video-failed",
        id,
        message: "a video of this story is already being made",
      });
      return;
    }
    const stop = new AbortController();
    running.set(id, stop);
    makeVideo(
      {
        player,
        beats: story.beats,
        images: (key) => hrefs.get(key),
        shaper,
        audio: (key) => source.audio(key),
        ...(story.title === undefined ? {} : { title: story.title }),
        ...(story.description === undefined
          ? {}
          : { description: story.description }),
      },
      {
        ...request.options,
        signal: stop.signal,
        progress: (p) => tell({ vizmode: "video-progress", id, ...p }),
      },
    )
      .then(
        (made) => {
          const bytes = made.bytes.buffer.slice(
            made.bytes.byteOffset,
            made.bytes.byteOffset + made.bytes.byteLength,
          ) as ArrayBuffer;
          console.info(
            `vizmode: video of ${made.frames} frames (${made.drawn} drawn) in ${made.seconds.total.toFixed(1)} s: picture ${made.seconds.picture.toFixed(1)} s, sound ${made.seconds.sound.toFixed(1)} s, ${(made.bytes.length / 1e6).toFixed(1)} MB`,
          );
          tell({ vizmode: "video-made", id, bytes, name }, [bytes]);
        },
        (err: unknown) =>
          tell({
            vizmode: "video-failed",
            id,
            message: err instanceof Error ? err.message : String(err),
          }),
      )
      .finally(() => running.delete(id));
  });
  tell({ vizmode: "video-ready" });
}
