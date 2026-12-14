/**
 * The story service the pages use, by VIZMODE_STORIES (env.ts): the
 * fixtures in development, vizmode-mcp's SiteRpc in production, or its
 * ViewerRpc alone, which shares and publishes nothing.
 *
 * A call that fails, because vizmode-mcp is down or a method is missing,
 * becomes a ServiceUnavailable, which the pages show as such rather
 * than as an error page with a stack.
 */

import type { StoryService } from "./contract/contract.ts";
import type { Env } from "./env.ts";
import { FixtureStories } from "./fixtures/service.ts";
import { ViewerStories } from "./viewer-stories.ts";

/** The service could not be reached; the page says so plainly. */
export class ServiceUnavailable extends Error {
  override readonly name = "ServiceUnavailable";
}

/** One per isolate, so what a person does in `pnpm dev` persists a while. */
let fixtures: FixtureStories | undefined;

const METHODS = [
  "listGallery",
  "galleryStory",
  "sharedStory",
  "story",
  "media",
  "asset",
  "revision",
  "revisionAsset",
  "catalog",
  "myStories",
  "myStory",
  "share",
  "unshare",
  "setCategory",
  "rename",
  "publish",
  "unpublish",
  "deleteStory",
  "vote",
  "view",
  "handleOf",
  "account",
  "checkHandle",
  "changeHandle",
  "setCredit",
  "profile",
  "deleteAccount",
] as const satisfies readonly (keyof StoryService)[];

/** Each method of a service, its failures turned into ServiceUnavailable. */
export function guarded<T extends object>(
  service: T,
  methods: readonly (keyof T & string)[],
): T {
  const out: Partial<Record<keyof T, unknown>> = {};
  for (const name of methods) {
    out[name] = async (...args: unknown[]) => {
      try {
        // Called as a method, never through `.apply`: on a service
        // binding, `service[name]` is a stub whose every property is a
        // remote call, `apply` included.
        const methods = service as unknown as Record<
          string,
          (...a: unknown[]) => Promise<unknown>
        >;
        return await methods[name]!(...args);
      } catch (error) {
        console.error(`vizmode stories: ${name}`, error);
        throw new ServiceUnavailable(name);
      }
    };
  }
  return out as T;
}

/** Whether sharing and publishing work with this source. */
export function canShare(env: Env): boolean {
  return env.VIZMODE_STORIES !== "viewer";
}

export function storiesOf(env: Env): StoryService {
  switch (env.VIZMODE_STORIES) {
    case "fixtures":
      fixtures ??= new FixtureStories();
      return fixtures;
    case "viewer":
      return guarded(new ViewerStories(env.VIEWER), METHODS);
    case "service":
      if (env.STORIES === undefined) {
        throw new Error(
          "VIZMODE_STORIES is service, but the STORIES binding is missing",
        );
      }
      return guarded<StoryService>(env.STORIES, METHODS);
  }
}
