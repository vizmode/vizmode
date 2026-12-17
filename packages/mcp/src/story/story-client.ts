/** Reaching an explainer's StoryDomain from the Worker or its studio. */

import type { CategoryId } from "@vizmode/core/categories";
import type { StoryName } from "@vizmode/core/naming";
import type {
  Carried,
  ForkOrigin,
  LibraryVersion,
  PublicStory,
  SessionRecord,
  StoryContent,
  ViewerEvent,
} from "@vizmode/core/hosted";
import type { CardSource } from "../card/card.ts";
import type { Env } from "../cloudflare.ts";
import type { StoredPage } from "../export/export-r2.ts";
import type * as Poster from "../poster/poster.ts";
import type * as Story from "./story.ts";
import type { StoryDomain } from "./story-domain.ts";
import type { About, Publishing, Submitted } from "./story-ops.ts";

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

/**
 * The owner asked, from their player on the site, to narrate the story:
 * its narration as it stands, the request under way in it.
 */
export function narrate(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<Record<string, unknown>> {
  const answer: unknown = story(env, ref).narrate(caller);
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

/** What the story's share card shows, or null when it has no poster. */
export async function cardSource(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<CardSource | null> {
  return story(env, ref).cardSource(caller);
}

/** The story's page in R2, current, or null when it has no beats. */
export async function exportPage(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<StoredPage | null> {
  return story(env, ref).exportPage(caller);
}

/** The story as the site's player plays it, or null with no beats. */
export function content(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<StoryContent | null> {
  const answer: unknown = story(env, ref).content(caller);
  return answer as Promise<StoryContent | null>;
}

/** What a share link's page shows of the story besides the story. */
export function about(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<About> {
  const answer: unknown = story(env, ref).about(caller);
  return answer as Promise<About>;
}

/**
 * What the story says first, which stands in for a title it lacks
 * (core's openingOf).
 */
export function opening(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<string> {
  const answer: unknown = story(env, ref).opening(caller);
  return answer as Promise<string>;
}

/** What publishing weighs of the story, for its owner. */
export function publishing(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<Publishing> {
  const answer: unknown = story(env, ref).publishing(caller);
  return answer as Promise<Publishing>;
}

/** The story's public form, as a fork copies it. */
export function publicStory(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<PublicStory> {
  const answer: unknown = story(env, ref).publicStory(caller);
  return answer as Promise<PublicStory>;
}

/**
 * Makes a new explainer of the caller's a copy of a story's public
 * form: a fork, crediting where it came from, or, with `from` null, a
 * story the maintainer imported, crediting nothing.
 */
export async function fork(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  form: PublicStory,
  from: ForkOrigin | null,
): Promise<void> {
  await story(env, ref).fork(caller, form, from);
}

/**
 * Makes a story of the caller's a new revision of itself from a public
 * form: the maintainer's import into a curated story (review-ops.ts).
 */
export async function replace(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  form: PublicStory,
): Promise<void> {
  await story(env, ref).replace(caller, form);
}

/**
 * The story's own components and modules, as its latest beat renders
 * with them, sources and compiled code, and its name, for scene_new's
 * `library` to carry (fork-ops.ts); for its owner only.
 */
export function ownLibrary(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<OwnLibrary> {
  const answer: unknown = story(env, ref).ownLibrary(caller);
  return answer as Promise<OwnLibrary>;
}

/** What ownLibrary answers. */
export interface OwnLibrary {
  readonly title?: string;
  readonly library?: Pick<LibraryVersion, "sources" | "compiled">;
}

/**
 * Takes components and modules into this new explainer as pending
 * (core's Session.carry), from another of the caller's, for a request
 * to the sandbox or not.
 */
export async function carry(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  sources: Readonly<Record<string, string>>,
  sandbox = false,
): Promise<void> {
  await story(env, ref).carry(caller, sources, sandbox);
}

/** How many beats the story has committed. */
export async function beats(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<number> {
  return story(env, ref).beats(caller);
}

/** Sets the story's category as the person chose it. */
export async function setCategory(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  id: CategoryId,
): Promise<void> {
  await story(env, ref).setCategory(caller, id);
}

/**
 * Names the story as the person chose (core's Session.rename): whether
 * anything changed.
 */
export async function rename(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  name: StoryName,
): Promise<boolean> {
  return story(env, ref).rename(caller, name);
}

/**
 * Submits the story for the gallery as it stands, or says what stops it.
 * `counted` false: its series' publishing asked the publishing limit
 * once for all its stories.
 */
export function submit(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  counted = true,
): Promise<Submitted> {
  const answer: unknown = story(env, ref).submit(caller, counted);
  return answer as Promise<Submitted>;
}

/**
 * Asks the story to keep a submission's snapshot, in the background:
 * answers as soon as it is asked (StoryDomain's prepare).
 */
export async function prepare(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  revision: string,
): Promise<void> {
  await story(env, ref).prepare(caller, revision);
}

/** Asks the story to keep a submission's snapshot, and waits for its try. */
export async function prepareNow(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  revision: string,
): Promise<void> {
  await story(env, ref).prepareNow(caller, revision);
}

/** Deletes a submission's snapshot that nothing needs any more. */
export async function dropSnapshot(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  revision: string,
): Promise<void> {
  await story(env, ref).dropSnapshot(caller, revision);
}

/** Tells the story whether it is shared by link (StoryDomain's setShared). */
export async function setShared(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  shared: boolean,
): Promise<void> {
  await story(env, ref).setShared(caller, shared);
}

/**
 * Keeps the snapshot visitors play of a story just shared, and tells
 * the PublicDomain, before answering (StoryDomain's keepShared): the
 * revision they play, or null with no beat to play.
 */
export async function keepShared(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<string | null> {
  return story(env, ref).keepShared(caller);
}

/** Holds assets for a new story before they are stored (review-ops.ts). */
export async function holdAssets(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  keys: readonly string[],
): Promise<void> {
  await story(env, ref).holdAssets(caller, keys);
}

/**
 * Deletes the story, completely (StoryDomain's deleteStory). Answers
 * false where there is no story to delete: never made, or deleted
 * already, which a deletion asked again after a failure finds.
 */
export async function deleteStory(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
): Promise<boolean> {
  try {
    await story(env, ref).deleteStory(caller);
    return true;
  } catch (err) {
    if (isGone(err)) {
      return false;
    }
    throw err;
  }
}

/**
 * Whether an error from a story says it does not exist: its storage
 * gone, as after a deletion. Over RPC an error keeps only its message.
 */
export function isGone(err: unknown): boolean {
  return err instanceof Error && err.message.endsWith("no such explainer");
}

/**
 * Discards the story if nothing was made in it and it lay idle, or if
 * it never showed a beat and lay idle for `draftIdleMs`, as of `now`.
 */
export async function discardIfEmpty(
  env: Pick<Env, "StoryDomain">,
  ref: Story.Ref,
  caller: Story.Caller,
  idleMs: number,
  draftIdleMs: number,
  now: number,
): Promise<"discarded" | "recent" | "shown" | "kept"> {
  return story(env, ref).discardIfEmpty(caller, idleMs, draftIdleMs, now);
}

/** Headers the Worker adds to a request it passes into a story. */
export const CALLER_HEADER = "x-vizmode-studio";
/** The app's origin, which viewer and export links in answers point at. */
export const ORIGIN_HEADER = "x-vizmode-origin";
export const VIEWS_HEADER = "x-vizmode-views";
/** The MCP client's name, when the request or its conversation says it. */
export const CLIENT_HEADER = "x-vizmode-client";
/** The story's own name, when the Worker made it for this scene_new. */
export const NEW_HEADER = "x-vizmode-new";
/**
 * The story's own name, when the Worker found it as one of the person's
 * for this scene_open, by whatever its argument said (open-ops.ts).
 */
export const OPENED_HEADER = "x-vizmode-opened";
/**
 * "1" when the request came to the sandbox, `/sandbox`, which asks for
 * no speech and fetches nothing outside the service (sandbox.ts).
 */
export const SANDBOX_HEADER = "x-vizmode-sandbox";
/**
 * What scene_new's `library` carried into the story the Worker made for
 * it, without the sources, as JSON, URI-encoded, since a title may hold
 * what a header can't (carriedOf).
 */
export const CARRIED_HEADER = "x-vizmode-carried";

/** CARRIED_HEADER's value for what was carried. */
export function carriedHeader(carried: Carried): string {
  const { sources: _, ...said } = carried;
  return encodeURIComponent(JSON.stringify(said));
}

/** What CARRIED_HEADER says, if it says anything readable. */
export function carriedOf(
  header: string | null | undefined,
): Omit<Carried, "sources"> | undefined {
  if (header === null || header === undefined) {
    return undefined;
  }
  try {
    const v = JSON.parse(decodeURIComponent(header)) as Partial<Carried>;
    const names = (x: unknown): x is string[] =>
      Array.isArray(x) && x.every((n) => typeof n === "string");
    if (
      typeof v.from !== "string" ||
      !names(v.named) ||
      !names(v.needed) ||
      (v.title !== undefined && typeof v.title !== "string")
    ) {
      return undefined;
    }
    return {
      from: v.from,
      ...(v.title === undefined ? {} : { title: v.title }),
      named: v.named,
      needed: v.needed,
    };
  } catch {
    return undefined;
  }
}
