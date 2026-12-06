/** Reaching an explainer's StoryDomain from the Worker or its studio. */

import type { SessionRecord, ViewerEvent } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import type { StoredPage } from "../export/export-r2.ts";
import type * as Poster from "../poster/poster.ts";
import type * as Story from "./story.ts";
import type { StoryDomain } from "./story-domain.ts";

/** The story's Durable Object, by its id. */
export function story(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
): DurableObjectStub<StoryDomain> {
  return env.StoryDomain.get(env.StoryDomain.idFromName(ref.storyId));
}

/** Makes a new explainer, for the studio whose it is. */
export async function create(
  env: Pick<Env, "StoryDomain">,
  def: Story.Def,
): Promise<Story.Val> {
  return story(env, def).create(def);
}

// The RPC stub types a method by whether its result can be cloned, which
// it cannot tell of core's record types, written as interfaces: they are
// plain data, so these say what the calls return.

/** The story's record, as stored. */
export function record(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<SessionRecord> {
  const answer: unknown = story(env, ref).record(caller);
  return answer as Promise<SessionRecord>;
}

export function events(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<ViewerEvent[]> {
  const answer: unknown = story(env, ref).events(caller);
  return answer as Promise<ViewerEvent[]>;
}

export async function appendEvent(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  event: ViewerEvent,
): Promise<void> {
  await story(env, ref).appendEvent(caller, event);
}

/** What a viewer page loads first. */
export function viewerState(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<Record<string, unknown>> {
  const answer: unknown = story(env, ref).viewerState(caller);
  return answer as Promise<Record<string, unknown>>;
}

/** Whether the story may serve the asset by this key (#77). */
export async function holdsAsset(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  key: string,
): Promise<boolean> {
  return story(env, ref).holdsAsset(caller, key);
}

/** The story's poster, current, or null when it has none. */
export async function poster(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<Poster.Served | null> {
  return story(env, ref).poster(caller);
}

/** The story's page in R2, current, or null when it has no beats. */
export async function exportPage(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<StoredPage | null> {
  return story(env, ref).exportPage(caller);
}

/** Discards the story if nothing was made in it and it lay idle. */
export async function discardIfEmpty(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  idleMs: number,
): Promise<"discarded" | "recent" | "kept"> {
  return story(env, ref).discardIfEmpty(caller, idleMs);
}

/** Headers the Worker adds to a request it passes into a story. */
export const CALLER_HEADER = "x-vizmode-studio";
/** The app's origin, which viewer and export links in answers point at. */
export const ORIGIN_HEADER = "x-vizmode-origin";
export const VIEWS_HEADER = "x-vizmode-views";
/** The MCP client's name, when the request or its conversation says it. */
export const CLIENT_HEADER = "x-vizmode-client";
