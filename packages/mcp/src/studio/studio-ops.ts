/**
 * What a studio does: give each conversation its explainer, making a
 * new one for a conversation that has none, switch a conversation to
 * another of the person's explainers, and keep their viewer settings.
 */

import type { ViewerPrefs } from "@vizmode/core/hosted";
import { publicDomain } from "../public/public-client.ts";
import * as StoryClient from "../story/story-client.ts";
import {
  decodeKeyset,
  encodeKeyset,
  listScope,
  pageSize,
} from "../util/keyset.ts";
import type * as Studio from "./studio.ts";
import * as StudioSql from "./studio-sql.ts";

interface StudioContextAccess {
  readonly context: Studio.Context;
}

/** What a request says of its conversation, as the Worker read it. */
export interface ConversationAsk {
  readonly conversationId: string;
  /** Known at its start, from what the client said it renders. */
  readonly views?: boolean;
  /** The client's name, known when it said it, as views are. */
  readonly client?: string;
  /**
   * Give the conversation a new explainer if the person deleted its
   * own: for what reads nothing of one (lists, the view's page), never
   * a tool call, which is told its story was deleted (service.ts).
   */
  readonly renew?: boolean;
}

/**
 * The conversation's explainer. One that has none, a new conversation,
 * gets a new explainer, made here: a studio makes its explainers, so
 * no explainer exists that no studio lists. One whose explainer the
 * person deleted keeps its name, and says so, unless asked to renew.
 */
export async function conversation(
  access: StudioContextAccess,
  ask: ConversationAsk,
): Promise<Studio.ConversationAnswer> {
  const { context } = access;
  const studioId = context.entity.studioId;
  const ref = { studioId, conversationId: ask.conversationId };
  const had = StudioSql.selectConversation(context.sql, ref);
  if (had !== undefined) {
    const views = ask.views ?? had.views;
    const client = ask.client ?? had.client;
    const deleted = StudioSql.isDeleted(context.sql, {
      studioId,
      storyId: had.storyId,
    });
    if (deleted && ask.renew === true) {
      const storyId = await newExplainer(access);
      const renewed = StudioSql.upsertConversation(context.sql, {
        ...had,
        storyId,
        views,
        client,
      });
      return { ...renewed, deleted: false };
    }
    const val =
      views === had.views && client === had.client
        ? had
        : StudioSql.upsertConversation(context.sql, { ...had, views, client });
    return { ...val, deleted };
  }
  const storyId = await newExplainer(access);
  const made = StudioSql.upsertConversation(context.sql, {
    ...ref,
    storyId,
    views: ask.views ?? false,
    client: ask.client ?? null,
  });
  return { ...made, deleted: false };
}

/** Whether the person deleted an explainer by this name. */
export function deleted(access: StudioContextAccess, storyId: string): boolean {
  const { context } = access;
  return StudioSql.isDeleted(context.sql, {
    studioId: context.entity.studioId,
    storyId,
  });
}

/**
 * Deletes one of the person's explainers, completely, as they asked on
 * the site (site-ops.ts); false if they have none by that name. In
 * order, so that a failure part way leaves it listed, for the person
 * to delete again, and nothing public:
 *
 * 1. Its link and its submission go (the PublicDomain), so every link,
 *    embed, gallery page and search of it stops at once.
 * 2. The story deletes itself (StoryDomain's deleteStory): its storage,
 *    its own files in R2, and the assets no other story holds.
 * 3. The PublicDomain forgets it again, should a link have been made
 *    while it was being deleted.
 * 4. Its listing goes, and its name is kept as deleted, so that a
 *    conversation still working on it is told so.
 */
export async function deleteStory(
  access: StudioContextAccess,
  storyId: string,
): Promise<boolean> {
  const { context } = access;
  const studioId = context.entity.studioId;
  const ref = { studioId, storyId };
  if (StudioSql.selectExplainer(context.sql, ref) === undefined) {
    return false;
  }
  const pd = publicDomain(context.env);
  await pd.forget(ref);
  await StoryClient.deleteStory(context.env, { storyId }, { studioId });
  await pd.forget(ref);
  StudioSql.forgetExplainer(context.storage, ref);
  console.log(`vizmode studio ${studioId}: deleted ${storyId}`);
  return true;
}

/** How many of a closing account's stories one call deletes. */
export const CLOSE_BATCH = 25;

/**
 * Deletes the person's explainers as their account is deleted, a batch
 * at a time, each as the person deleting it on the site would
 * (deleteStory), so its link, gallery page and files go, and nothing
 * another story plays. Answers whether any is left, for the caller to
 * ask again: a batch is a bounded piece of work, however many stories
 * the person made, and a run that stops part way is finished by the
 * next. Each explainer is asked about in the order the person's list
 * shows them; one that is gone already is only unlisted.
 */
export async function closeStories(
  access: StudioContextAccess,
): Promise<boolean> {
  const { context } = access;
  const batch = StudioSql.selectExplainerPage(
    context.sql,
    context.entity,
    undefined,
    CLOSE_BATCH,
  );
  for (const e of batch) {
    try {
      await deleteStory(access, e.storyId);
    } catch (err) {
      if (!String(err).includes("no such explainer")) {
        throw err;
      }
      StudioSql.deleteExplainer(context.storage, e);
    }
  }
  return batch.length > 0;
}

/**
 * Empties the studio as the person's account is deleted, once its
 * explainers are (closeStories): every row it kept, their settings,
 * their conversations and the names of stories deleted before, and its
 * alarm. The object is left as if never made.
 */
export async function wipe(access: StudioContextAccess): Promise<void> {
  const { context } = access;
  await context.storage.deleteAlarm();
  await context.storage.deleteAll();
  console.log("vizmode studio: an account was deleted");
}

/** Sets the name publishing offers to credit the person by; null for their handle. */
export function setCredit(
  access: StudioContextAccess,
  credit: string | null,
): Studio.Val {
  access.context.entity = StudioSql.updateCredit(access.context.sql, {
    studioId: access.context.entity.studioId,
    credit,
  });
  return access.context.entity;
}

/**
 * A new explainer, for a tool call that names none from a client that
 * has no conversation to say whose it is (service.ts).
 */
export function start(access: StudioContextAccess): Promise<string> {
  return newExplainer(access);
}

/** Whether the person has an explainer by this name. */
export function has(access: StudioContextAccess, storyId: string): boolean {
  const { context } = access;
  return (
    StudioSql.selectExplainer(context.sql, {
      studioId: context.entity.studioId,
      storyId,
    }) !== undefined
  );
}

/**
 * Makes the conversation work on another of the person's explainers,
 * as scene_open asks. False when they have none by that name, and the
 * conversation stays where it was.
 */
export async function switchTo(
  access: StudioContextAccess,
  ask: ConversationAsk & { readonly storyId: string },
): Promise<boolean> {
  const { context } = access;
  const studioId = context.entity.studioId;
  if (
    StudioSql.selectExplainer(context.sql, {
      studioId,
      storyId: ask.storyId,
    }) === undefined
  ) {
    return false;
  }
  const ref = { studioId, conversationId: ask.conversationId };
  const had = StudioSql.selectConversation(context.sql, ref);
  StudioSql.upsertConversation(context.sql, {
    ...ref,
    storyId: ask.storyId,
    views: ask.views ?? had?.views ?? false,
    client: ask.client ?? had?.client ?? null,
  });
  return true;
}

/**
 * Notes what an explainer's listing shows as it changes: its name,
 * length, description, audience, category and voice.
 */
export function noteExplainer(
  access: StudioContextAccess,
  note: Studio.ExplainerNote,
): void {
  StudioSql.updateExplainer(access.context.sql, {
    studioId: access.context.entity.studioId,
    ...note,
  });
}

/** How many explainers a page lists unless asked for fewer. */
export const LIST_PAGE = 48;

/** The most explainers one page lists, whatever is asked. */
export const MAX_LIST_PAGE = 100;

/** What a page of the person's explainers is asked for. */
export interface PageAsk {
  /** Opaque, from the page before's `next`; none for the first page. */
  readonly cursor?: string;
  /** At most this many, up to MAX_LIST_PAGE; LIST_PAGE if not said. */
  readonly limit?: number;
}

/** One page of the person's explainers. */
export interface ExplainerPage {
  readonly explainers: readonly Studio.ExplainerVal[];
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

/**
 * One page of the person's explainers, newest first: by when each was
 * begun, then by name (studio-sql.ts). The cursor names the last
 * explainer shown (util/keyset.ts), and is the person's alone: a
 * cursor of another person's list, or one that cannot be read, starts
 * from the first page, and either way only this studio's rows are
 * read. A story begun after the first page is shown on a first page
 * again, never pushing one already shown onto the next.
 */
export function explainerPage(
  access: StudioContextAccess,
  ask: PageAsk,
): ExplainerPage {
  const { context } = access;
  const list = listScope("explainers", context.entity.studioId);
  const at = decodeKeyset(ask.cursor, list, ["int", "id"] as const);
  const limit = pageSize(ask.limit, LIST_PAGE, MAX_LIST_PAGE);
  // One more than the page, to know whether another follows.
  const found = StudioSql.selectExplainerPage(
    context.sql,
    context.entity,
    at === undefined ? undefined : { createdAt: at[0], storyId: at[1] },
    limit + 1,
  );
  const explainers = found.slice(0, limit);
  const last = explainers.at(-1);
  return {
    explainers,
    next:
      found.length > limit && last !== undefined
        ? encodeKeyset(list, [last.createdAt, last.storyId])
        : null,
  };
}

export function prefs(access: StudioContextAccess): ViewerPrefs | null {
  const { captionsOn, muted } = access.context.entity;
  return captionsOn === null || muted === null ? null : { captionsOn, muted };
}

export function savePrefs(
  access: StudioContextAccess,
  prefs: ViewerPrefs,
): void {
  access.context.entity = StudioSql.updatePrefs(access.context.sql, {
    studioId: access.context.entity.studioId,
    ...prefs,
  });
}

/**
 * A new explainer: named for the moment it began, as a local session
 * is, with a random suffix, since two may begin in the same second;
 * four bytes of it, since names are one space across everyone's
 * explainers. The name is not a secret: every route that takes one
 * checks it is the caller's. The story is made before the studio
 * lists it, so a listed explainer always exists.
 */
async function newExplainer(access: StudioContextAccess): Promise<string> {
  const { context } = access;
  const studioId = context.entity.studioId;
  const storyId = explainerName();
  await StoryClient.create(context.env, { storyId, studioId });
  StudioSql.insertExplainer(context.sql, { studioId, storyId });
  await scheduleSweep(access);
  return storyId;
}

/**
 * How long an explainer that nothing was made in is kept after anything
 * last reached it: a week. A conversation's first call makes one (a
 * call naming no explainer starts one, service.ts), and so does a
 * client that only connects, so many stay empty: the conversation
 * looked something up and moved on, or its first beat was refused and
 * its retry named nothing. Kept a week, one resumed days later still
 * finds its explainer; past that, a call naming it is told to leave the
 * name out, and starts anew, which loses nothing, since it held nothing.
 */
export const EMPTY_IDLE_MS = 7 * 24 * 60 * 60 * 1000;

/** How often the clean-up looks again while any explainer is empty. */
const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

/** The idle time, which only the tests shorten (cloudflare.ts). */
function emptyIdleMs(env: Studio.Context["env"]): number {
  const given = Number(env.VIZMODE_EMPTY_IDLE_MS);
  return Number.isFinite(given) && given > 0 ? given : EMPTY_IDLE_MS;
}

/** Sets the clean-up's alarm for when a new explainer could first go. */
async function scheduleSweep(access: StudioContextAccess): Promise<void> {
  const { storage, env } = access.context;
  if ((await storage.getAlarm()) === null) {
    await storage.setAlarm(Date.now() + emptyIdleMs(env));
  }
}

/** How many explainers the clean-up reads from its listing at once. */
const SWEEP_BATCH = 25;

/**
 * The most explainers one run of the clean-up asks about, each a call
 * to its own object: a person with more idle than this has the rest
 * asked about by the runs that follow, SWEEP_AGAIN_MS apart.
 */
export const SWEEP_RUN = 100;

/** How soon a run that stopped at SWEEP_RUN is followed by the next. */
const SWEEP_AGAIN_MS = 1000;

/** Where a run that stopped at SWEEP_RUN left off, in the studio's storage. */
const SWEEP_AT = "sweep-at";

/**
 * Discards the person's explainers that nothing was made in and that
 * lay idle (EMPTY_IDLE_MS), on the studio's alarm. The listing only
 * nominates: each explainer decides for itself, from its own storage,
 * and keeps anything holding a beat ever committed, a component, a
 * pending check, a picture, narration or a name (story-ops.ts).
 *
 * The listing is read a batch at a time, longest idle first, and a run
 * asks about SWEEP_RUN at most: past that, it keeps its place and the
 * next run, a moment later, starts there, so one that keeps every
 * explainer it asks about still reaches the end. At the end, the
 * alarm is set again while any explainer is still empty.
 */
export async function sweep(access: StudioContextAccess): Promise<void> {
  const { context } = access;
  const idle = emptyIdleMs(context.env);
  const before = Date.now() - idle;
  let after = await context.storage.get<StudioSql.IdlePlace>(SWEEP_AT);
  let asked = 0;
  for (;;) {
    const batch = StudioSql.listIdleEmpty(
      context.sql,
      context.entity,
      before,
      after,
      SWEEP_BATCH,
    );
    for (const e of batch) {
      await sweepOne(access, e, idle);
    }
    asked += batch.length;
    const last = batch.at(-1);
    after =
      last === undefined || batch.length < SWEEP_BATCH
        ? undefined
        : { updatedAt: last.updatedAt, storyId: last.storyId };
    if (after === undefined || asked >= SWEEP_RUN) {
      break;
    }
  }
  if (after !== undefined) {
    await context.storage.put(SWEEP_AT, after);
    await context.storage.setAlarm(Date.now() + SWEEP_AGAIN_MS);
    return;
  }
  await context.storage.delete(SWEEP_AT);
  if (StudioSql.hasEmpty(context.sql, context.entity)) {
    await context.storage.setAlarm(Date.now() + Math.min(idle, SWEEP_EVERY_MS));
  }
}

/** Asks one idle, empty explainer whether it may go, and forgets it if so. */
async function sweepOne(
  access: StudioContextAccess,
  e: Studio.ExplainerVal,
  idle: number,
): Promise<void> {
  const { context } = access;
  const studioId = context.entity.studioId;
  try {
    const verdict = await StoryClient.discardIfEmpty(
      context.env,
      e,
      { studioId },
      idle,
    );
    if (verdict === "discarded") {
      StudioSql.deleteExplainer(context.storage, e);
      console.log(`vizmode studio ${studioId}: discarded ${e.storyId}`);
    }
  } catch (err) {
    // An explainer whose storage went before its listing did (the
    // clean-up stopped between the two) is listed no longer.
    if (String(err).includes("no such explainer")) {
      StudioSql.deleteExplainer(context.storage, e);
    } else {
      console.error(err);
    }
  }
}

function explainerName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${stamp}-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export type { StudioContextAccess as ContextAccess };
