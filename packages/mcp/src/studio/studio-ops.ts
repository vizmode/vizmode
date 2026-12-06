/**
 * What a studio does: give each conversation its explainer, making a
 * new one for a conversation that has none, switch a conversation to
 * another of the person's explainers, and keep their viewer settings.
 */

import type { ViewerPrefs } from "@vizmode/core/hosted";
import * as StoryClient from "../story/story-client.ts";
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
}

/**
 * The conversation's explainer. One that has none, a new conversation,
 * gets a new explainer, made here: a studio makes its explainers, so
 * no explainer exists that no studio lists.
 */
export async function conversation(
  access: StudioContextAccess,
  ask: ConversationAsk,
): Promise<Studio.ConversationVal> {
  const { context } = access;
  const ref = {
    studioId: context.entity.studioId,
    conversationId: ask.conversationId,
  };
  const had = StudioSql.selectConversation(context.sql, ref);
  if (had !== undefined) {
    const views = ask.views ?? had.views;
    const client = ask.client ?? had.client;
    return views === had.views && client === had.client
      ? had
      : StudioSql.upsertConversation(context.sql, { ...had, views, client });
  }
  const storyId = await newExplainer(access);
  return StudioSql.upsertConversation(context.sql, {
    ...ref,
    storyId,
    views: ask.views ?? false,
    client: ask.client ?? null,
  });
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

/** Notes an explainer's name and length as they change, for its listing. */
export function noteExplainer(
  access: StudioContextAccess,
  note: {
    readonly storyId: string;
    readonly title: string | null;
    readonly beats: number;
  },
): void {
  StudioSql.updateExplainer(access.context.sql, {
    studioId: access.context.entity.studioId,
    ...note,
  });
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

/**
 * Discards the person's explainers that nothing was made in and that
 * lay idle (EMPTY_IDLE_MS), on the studio's alarm. The listing only
 * nominates: each explainer decides for itself, from its own storage,
 * and keeps anything holding a beat ever committed, a component, a
 * pending check, a picture, narration or a name (story-ops.ts). Then
 * the alarm is set again while any explainer is still empty.
 */
export async function sweep(access: StudioContextAccess): Promise<void> {
  const { context } = access;
  const studioId = context.entity.studioId;
  const idle = emptyIdleMs(context.env);
  for (const e of StudioSql.listIdleEmpty(
    context.sql,
    context.entity,
    Date.now() - idle,
  )) {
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
  if (StudioSql.hasEmpty(context.sql, context.entity)) {
    await context.storage.setAlarm(Date.now() + Math.min(idle, SWEEP_EVERY_MS));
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
