/**
 * What a studio does: give each conversation its explainer, making a
 * new one for a conversation that has none, switch a conversation to
 * another of the person's explainers, and keep their viewer settings.
 */

import type { StoryFind, ViewerPrefs } from "@vizmode/core/hosted";
import { findStories as findAmong } from "@vizmode/core/hosted";
import { publicDomain } from "../public/public-client.ts";
import * as SeriesOps from "../series/series-ops.ts";
import * as QueueSql from "../series-queue/series-queue-sql.ts";
import * as StoryClient from "../story/story-client.ts";
import { alarmBy } from "../util/alarm.ts";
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

/**
 * The conversation of a client that names none, for what is not a tool
 * call (service.ts), and whose explainer serves what reads nothing of
 * one for a conversation that has none yet.
 */
export const DEFAULT_CONVERSATION = "default";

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
  /**
   * Whether the request works on the conversation's own explainer, as a
   * tool call does, unless it is a guide's; true unless said. Only such
   * a request gives a conversation that has none its explainer.
   */
  readonly binds?: boolean;
}

/**
 * The conversation's explainer, to send its request to.
 *
 * A conversation that has none, a new one, gets one, made here, with
 * its first request that works on one (`binds`): a studio makes its
 * explainers, so no explainer exists that no studio lists. Until then
 * it is recorded with none, keeping what its client said as it began,
 * and what it asks is served by the person's default conversation's
 * explainer: a client begins a conversation as it connects, as Claude
 * on the web and Claude Desktop do for every chat with VizMode on, and
 * most never call a tool. Each began an explainer of its own before,
 * which stayed empty.
 *
 * One whose explainer the person deleted keeps its name, and says so,
 * unless asked to renew.
 */
export async function conversation(
  access: StudioContextAccess,
  ask: ConversationAsk,
): Promise<Studio.ConversationAnswer> {
  const { context } = access;
  const studioId = context.entity.studioId;
  const ref = { studioId, conversationId: ask.conversationId };
  const had = StudioSql.selectConversation(context.sql, ref);
  if (had?.storyId === null && ask.binds === false) {
    const views = ask.views ?? had.views;
    const client = ask.client ?? had.client;
    const val =
      views === had.views && client === had.client
        ? had
        : StudioSql.upsertConversation(context.sql, { ...had, views, client });
    return { ...val, storyId: await defaultExplainer(access), deleted: false };
  }
  if (had?.storyId === null) {
    const storyId = await newExplainer(access);
    // Another request of the conversation's may have given it one
    // meanwhile; that one stays, and this one, empty, is never listed.
    const now = StudioSql.selectConversation(context.sql, ref);
    const val = StudioSql.upsertConversation(context.sql, {
      ...had,
      storyId: now?.storyId ?? storyId,
      views: ask.views ?? now?.views ?? had.views,
      client: ask.client ?? now?.client ?? had.client,
    });
    return { ...val, storyId: val.storyId ?? storyId, deleted: false };
  }
  if (had !== undefined && had.storyId !== null) {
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
      return { ...renewed, storyId, deleted: false };
    }
    const val =
      views === had.views && client === had.client
        ? had
        : StudioSql.upsertConversation(context.sql, { ...had, views, client });
    return { ...val, storyId: had.storyId, deleted };
  }
  if (ask.binds === false) {
    const made = StudioSql.upsertConversation(context.sql, {
      ...ref,
      storyId: null,
      views: ask.views ?? false,
      client: ask.client ?? null,
    });
    return { ...made, storyId: await defaultExplainer(access), deleted: false };
  }
  const storyId = await newExplainer(access);
  const made = StudioSql.upsertConversation(context.sql, {
    ...ref,
    storyId,
    views: ask.views ?? false,
    client: ask.client ?? null,
  });
  return { ...made, storyId, deleted: false };
}

/**
 * The default conversation's explainer, which serves what reads nothing
 * of one for a conversation that has none: made once, and again only
 * after the clean-up discards it or the person deletes it.
 */
async function defaultExplainer(access: StudioContextAccess): Promise<string> {
  return (
    await conversation(access, {
      conversationId: DEFAULT_CONVERSATION,
      renew: true,
    })
  ).storyId;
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
  // Out of its series, the rest closing up (series-ops.ts); the
  // PublicDomain dropped its place there as it forgot it.
  StudioSql.forgetExplainer(context.storage, ref);
  const left = context.storage.transactionSync(() =>
    SeriesOps.forgetStoryRows(context.sql, studioId, storyId, Date.now()),
  );
  if (left !== null) {
    await SeriesOps.tell(access, [left], []).catch((err: unknown) =>
      console.error(err),
    );
  }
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
  const batch = StudioSql.selectNewest(
    context.sql,
    context.entity,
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
 * The name publishing offers to credit the person by, null for their
 * handle, kept following it: a credit that is exactly the handle they
 * hold is the default, as setCredit keeps it. So is, the first time it
 * is read, a credit stored before the Account page followed a changed
 * handle (migration 0008) that is exactly one they held: that page
 * still showed their old handle, and saving it kept that. Any other
 * credit is theirs, and stays.
 */
export function followCredit(
  access: StudioContextAccess,
  handle: string,
  held: readonly string[],
): Studio.Val {
  const { context } = access;
  const { credit, creditChecked } = context.entity;
  if (
    credit !== null &&
    (credit === handle || (!creditChecked && held.includes(credit)))
  ) {
    return setCredit(access, null);
  }
  if (!creditChecked) {
    context.entity = StudioSql.updateCreditChecked(context.sql, context.entity);
  }
  return context.entity;
}

/**
 * Follows the person's handle from `from` to `to`, as they change it:
 * their stories waiting in a series' queue credited by `from` exactly
 * are credited by `to`, as the PublicDomain credits those submitted
 * already (PublicationSql's renameCredit), and their credit name keeps
 * following it (followCredit).
 */
export function followHandle(
  access: StudioContextAccess,
  from: string,
  to: string,
): Studio.Val {
  const { context } = access;
  QueueSql.renameCredit(context.sql, context.entity.studioId, from, to);
  return followCredit(access, to, [from]);
}

/**
 * A new explainer, for a tool call that names none from a client that
 * has no conversation to say whose it is (service.ts).
 */
export function start(access: StudioContextAccess): Promise<string> {
  return newExplainer(access);
}

/** Whether the person has an explainer by this name. */
/**
 * The explainer a conversation is on, if it has one and it is not
 * deleted: what scene_new's `library` copies from for a conversation
 * that names none (fork-ops.ts). Reads only, unlike conversation.
 */
export function conversationStory(
  access: StudioContextAccess,
  conversationId: string,
): string | null {
  const { context } = access;
  const studioId = context.entity.studioId;
  const storyId =
    StudioSql.selectConversation(context.sql, { studioId, conversationId })
      ?.storyId ?? null;
  return storyId === null ||
    StudioSql.isDeleted(context.sql, { studioId, storyId })
    ? null
    : storyId;
}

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
 * The person's stories that scene_open's words name, among those their
 * list shows (core's findStories): one, several, or none and their
 * latest. This studio's alone, so no one else's story is ever searched.
 * Reads only.
 */
export function findStories(
  access: StudioContextAccess,
  text: string,
): StoryFind {
  const { context } = access;
  return findAmong(StudioSql.selectOpenable(context.sql, context.entity), text);
}

/**
 * Notes what an explainer's listing shows as it changes: its name,
 * length, description, audience, category, voice and opening; and lists
 * it once it has a beat.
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

/**
 * Notes what each of the person's stories listed before their studio
 * kept openings says first, as the list asked them (site-ops.ts).
 */
export function noteOpenings(
  access: StudioContextAccess,
  openings: readonly { readonly storyId: string; readonly opening: string }[],
): void {
  const { context } = access;
  for (const o of openings) {
    StudioSql.updateOpening(context.sql, {
      studioId: context.entity.studioId,
      storyId: o.storyId,
      opening: o.opening,
    });
  }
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
 * One page of the person's list, newest first: only the explainers
 * that ever had a beat to show, by when each first had one, then by
 * name (studio-sql.ts). An explainer nothing was ever shown in is not
 * the person's to see: a conversation began it, and may never use it.
 * The cursor names the last explainer shown (util/keyset.ts), and is
 * the person's alone: a cursor of another person's list, or one that
 * cannot be read, starts from the first page, and either way only this
 * studio's rows are read. A story first shown after the first page is
 * shown on a first page again, never pushing one already shown onto
 * the next. A cursor from before the list kept when each was first
 * shown names the same place, since those listed then are placed by
 * when they were begun.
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
  const found = StudioSql.selectListedPage(
    context.sql,
    context.entity,
    at === undefined ? undefined : { listedAt: at[0], storyId: at[1] },
    limit + 1,
  );
  const explainers = found.slice(0, limit);
  const last = explainers.at(-1);
  return {
    explainers,
    next:
      found.length > limit && last?.listedAt != null
        ? encodeKeyset(list, [last.listedAt, last.storyId])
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
 * records it, so a recorded explainer always exists; the person's list
 * shows it from its first beat.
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
 * last reached it: a day. A conversation's first tool call makes one (a
 * call naming no explainer starts one, service.ts), and so does
 * scene_new, so many stay empty: the conversation looked something up
 * and moved on, or its retry of a refused first beat named nothing.
 * The person never sees one (explainerPage). Every request to an
 * explainer reaches it, so one a conversation is working in is never
 * idle, and one holding anything at all, a component or a check
 * waiting to commit, is kept however long it waits (story-ops.ts's
 * emptiness). Past a day, a call naming it is told to leave the name
 * out, and starts anew, which loses nothing, since it held nothing.
 */
export const EMPTY_IDLE_MS = 24 * 60 * 60 * 1000;

/**
 * How often the clean-up looks again while any explainer is empty: an
 * empty explainer goes within EMPTY_IDLE_MS and this of going idle.
 */
const SWEEP_EVERY_MS = 6 * 60 * 60 * 1000;

/** The idle time, which only the tests shorten (cloudflare.ts). */
function emptyIdleMs(env: Studio.Context["env"]): number {
  const given = Number(env.VIZMODE_EMPTY_IDLE_MS);
  return Number.isFinite(given) && given > 0 ? given : EMPTY_IDLE_MS;
}

/**
 * How long a draft is kept after anything last reached it: an
 * explainer that never showed a beat but holds something, a component
 * checked and never committed, a library, a picture or a name. The
 * person's list never shows one, so they could never delete it
 * themselves; past this, its conversation is long over, and it is
 * deleted as the person deleting a story would (story-ops.ts).
 */
export const DRAFT_IDLE_MS = 30 * 24 * 60 * 60 * 1000;

/** The draft idle time, which only the tests shorten (cloudflare.ts). */
function draftIdleMs(env: Studio.Context["env"]): number {
  const given = Number(env.VIZMODE_DRAFT_IDLE_MS);
  return Number.isFinite(given) && given > 0 ? given : DRAFT_IDLE_MS;
}

/**
 * Sets the clean-up's alarm for when a new explainer could first go,
 * unless it is set sooner: one set for later, by a longer idle time
 * before, is brought forward.
 */
async function scheduleSweep(access: StudioContextAccess): Promise<void> {
  const { storage, env } = access.context;
  const at = Date.now() + emptyIdleMs(env);
  await alarmBy(storage, at);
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
 * lay idle (EMPTY_IDLE_MS), as of `now`, on the studio's alarm. The listing only
 * nominates those never listed: each explainer decides for itself, from
 * its own storage, and keeps anything holding a beat ever committed, a
 * component, a pending check, a picture, narration or a name
 * (story-ops.ts), until such a draft, never shown, lies idle for
 * DRAFT_IDLE_MS, when it is deleted whole. One that committed a beat is
 * listed, should its listing not say so: it showed one before its
 * studio kept when.
 *
 * The listing is read a batch at a time, longest idle first, and a run
 * asks about SWEEP_RUN at most: past that, it keeps its place and the
 * next run, a moment later, starts there, so one that keeps every
 * explainer it asks about still reaches the end. At the end, the
 * alarm is set again while any explainer is still empty.
 */
export async function sweep(
  access: StudioContextAccess,
  now: number,
): Promise<void> {
  const { context } = access;
  const idle = emptyIdleMs(context.env);
  const before = now - idle;
  let after = await context.storage.get<StudioSql.IdlePlace>(SWEEP_AT);
  let asked = 0;
  while (true) {
    const batch = StudioSql.listIdleEmpty(
      context.sql,
      context.entity,
      before,
      after,
      SWEEP_BATCH,
    );
    for (const e of batch) {
      await sweepOne(access, e, idle, now);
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
    await alarmBy(context.storage, Date.now() + SWEEP_AGAIN_MS);
    return;
  }
  await context.storage.delete(SWEEP_AT);
  if (StudioSql.hasEmpty(context.sql, context.entity)) {
    await alarmBy(context.storage, Date.now() + Math.min(idle, SWEEP_EVERY_MS));
  }
}

/**
 * Asks one idle explainer never listed whether it may go, and forgets
 * it if so, and its place in any series.
 */
async function sweepOne(
  access: StudioContextAccess,
  e: Studio.ExplainerVal,
  idle: number,
  now: number,
): Promise<void> {
  const { context } = access;
  const studioId = context.entity.studioId;
  try {
    const verdict = await StoryClient.discardIfEmpty(
      context.env,
      e,
      { studioId },
      idle,
      draftIdleMs(context.env),
      now,
    );
    if (verdict === "discarded") {
      StudioSql.deleteExplainer(context.storage, e);
      const left = context.storage.transactionSync(() =>
        SeriesOps.forgetStoryRows(context.sql, studioId, e.storyId, Date.now()),
      );
      if (left !== null) {
        await SeriesOps.tell(access, [left], []);
      }
      console.log(`vizmode studio ${studioId}: discarded ${e.storyId}`);
    } else if (verdict === "shown") {
      StudioSql.markListed(context.sql, e);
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
