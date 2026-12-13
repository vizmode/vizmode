/**
 * Up next as the page in the browser hands it to the player's frame
 * (up-next.ts says which stories): each with its poster as a data: URL,
 * since the frame can fetch nothing.
 */

import type { UpNext } from "@vizmode/viewer/up-next";
import { LIGHT_MEDIA, lightPoster } from "./poster.ts";
import type { UpNextStory } from "./up-next.ts";

/**
 * Up next as the frame shows it (relay.ts's `{"stories": [...]}`): each
 * story's poster in the person's light or dark, as a data: URL, since
 * the frame can fetch nothing. A poster that does not load leaves its
 * story without one.
 */
export async function upNextForPlayer(
  stories: readonly UpNextStory[],
): Promise<{ readonly stories: readonly UpNext[] }> {
  const light = matchMedia(LIGHT_MEDIA).matches;
  return {
    stories: await Promise.all(
      stories.map(async (s) => ({
        title: s.title,
        label: s.label,
        length: s.length,
        poster: await dataUrl(light ? lightPoster(s.poster) : s.poster),
      })),
    ),
  };
}

async function dataUrl(src: string): Promise<string | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
