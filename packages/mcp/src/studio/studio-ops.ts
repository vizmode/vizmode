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
    return ask.views === undefined || ask.views === had.views
      ? had
      : StudioSql.upsertConversation(context.sql, { ...had, views: ask.views });
  }
  const storyId = await newExplainer(access);
  return StudioSql.upsertConversation(context.sql, {
    ...ref,
    storyId,
    views: ask.views ?? false,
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
  return storyId;
}

function explainerName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${stamp}-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export type { StudioContextAccess as ContextAccess };
