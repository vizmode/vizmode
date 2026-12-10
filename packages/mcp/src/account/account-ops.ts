/**
 * A person's account as the site's Account page and public pages ask
 * for it (the contract's Account, ProfileView), over this Worker's
 * objects: their handle is the PublicDomain's (handle/), their credit
 * name their studio's, and their public page is their stories in the
 * gallery. Every `personId` is the site's, taken on the trust SiteRpc
 * says.
 *
 * Deleting an account (deleteAccount) deletes everything this Worker
 * keeps of the person. Their sign-in is vizmode-auth's to end, which
 * the site asks for after this (its account.ts).
 */

import { withoutControls } from "@vizmode/core/naming";
import { CREDIT_LIMIT, creditOf } from "@vizmode/core/licenses";
import { isHandleForm } from "@vizmode/site/handles";
import type {
  Account,
  AccountOutcome,
  Deletion,
  HandleCheck,
  ProfileView,
} from "@vizmode/site/contract";
import type { MemberAccount } from "@vizmode/auth/service";
import type { Env } from "../cloudflare.ts";
import * as FeedbackR2 from "../feedback/feedback-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import type { Handles, ReadEnv } from "../reads/reads.ts";
import * as ReadsOps from "../reads/reads-ops.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import { lastSweepFails } from "../util/test-faults.ts";
import type { CloseHook } from "./account-hooks.ts";
import { closeHooks } from "./account-hooks.ts";

/** The most batches one deletion runs of each kind before it says to try again. */
const CLOSE_ROUNDS = 400;

/** The person's studio, made now if it is not: their account's settings live there. */
async function studioOf(env: Env, personId: string) {
  const ref: Studio.Ref = { studioId: personId };
  const s = studio(env, ref);
  await s.ensure(ref);
  return s;
}

function accountOf(handles: Handles, credit: string | null): Account {
  return {
    handle: handles.handle,
    claimedAt: handles.claimedAt,
    previous: handles.previous,
    credit,
    profile: handles.profile,
  };
}

/**
 * The person's handle, from the read model; one who has none yet is
 * given one by the PublicDomain, which only then is asked.
 */
export async function handleOf(env: Env, personId: string): Promise<string> {
  return (
    (await ReadsOps.handleOf(ReadsOps.dbOf(env), personId)) ??
    publicDomain(env).handleOf(personId)
  );
}

/**
 * The person's handles as their account page shows them, from the read
 * model, after the PublicDomain gives them one if they have none (and
 * mirrors it, before answering).
 */
async function handlesOf(env: Env, personId: string): Promise<Handles> {
  const db = ReadsOps.dbOf(env);
  const read = await ReadsOps.handles(db, personId);
  if (read !== null) {
    return read;
  }
  await publicDomain(env).handleOf(personId);
  const made = await ReadsOps.handles(ReadsOps.dbOf(env), personId);
  if (made === null) {
    throw new Error("the read model has no handle of the person's yet");
  }
  return made;
}

/**
 * The person's credit name as their studio keeps it following their
 * handles (StudioOps.followCredit): null for the handle.
 */
function creditFollowing(
  s: Awaited<ReturnType<typeof studioOf>>,
  handles: Handles,
): Promise<string | null> {
  return s.followCredit(
    handles.handle,
    handles.previous.map((h) => h.handle),
  );
}

export async function account(env: Env, personId: string): Promise<Account> {
  const [s, handles] = await Promise.all([
    studioOf(env, personId),
    handlesOf(env, personId),
  ]);
  return accountOf(handles, await creditFollowing(s, handles));
}

/**
 * The name publishing offers to credit the person by, as the publish
 * sheets fill it in: their credit name, or their handle now.
 */
export async function creditName(env: Env, personId: string): Promise<string> {
  const { handle, credit } = await account(env, personId);
  return credit ?? handle;
}

export async function checkHandle(
  env: Env,
  personId: string,
  handle: string,
): Promise<HandleCheck> {
  if (typeof handle !== "string") {
    return { ok: false, problems: ["Choose a handle."] };
  }
  handle = withoutControls(handle);
  const problems = await publicDomain(env).checkHandle(personId, handle);
  return problems.length === 0 ? { ok: true, handle } : { ok: false, problems };
}

export async function changeHandle(
  env: Env,
  personId: string,
  handle: string,
): Promise<AccountOutcome> {
  if (typeof handle !== "string") {
    return { ok: false, problems: ["Choose a handle."] };
  }
  handle = withoutControls(handle);
  const s = await studioOf(env, personId);
  const claimed = await publicDomain(env).claimHandle(personId, handle);
  if (!claimed.ok) {
    return { ok: false, problems: claimed.problems };
  }
  const credit =
    claimed.previous === null
      ? await creditFollowing(s, claimed.handles)
      : await s.followHandle(claimed.previous, claimed.handles.handle);
  return { ok: true, account: accountOf(claimed.handles, credit) };
}

export async function setCredit(
  env: Env,
  personId: string,
  credit: string | null,
): Promise<AccountOutcome> {
  let kept: string | null = null;
  if (credit !== null) {
    kept = typeof credit === "string" ? creditOf(credit) : null;
    if (kept === null) {
      return {
        ok: false,
        problems: [
          `Say the name to credit you by: any you like, up to ${CREDIT_LIMIT} characters, or your handle.`,
        ],
      };
    }
  }
  const s = await studioOf(env, personId);
  const handles = await handlesOf(env, personId);
  // Their handle, written out, is the default: kept as the default, so
  // it follows the handle as it changes.
  const saved = await s.setCredit(kept === handles.handle ? null : kept);
  return { ok: true, account: accountOf(handles, saved) };
}

/** A handle's public page, from the read model alone. */
export async function profile(
  env: ReadEnv,
  handle: string,
  cursor?: string,
): Promise<ProfileView | null> {
  if (!isHandleForm(handle)) {
    return null;
  }
  return ReadsOps.profile(
    ReadsOps.dbOf(env),
    handle,
    typeof cursor === "string" && cursor.length <= 200 ? cursor : undefined,
  );
}

/** A work account's deletion, as `review member delete` and retention ask it. */
export type MemberDeletion =
  | { readonly deleted: true }
  | {
      readonly deleted: false;
      /** 409: not a work account; 503: stopped part way, run it again. */
      readonly status: 409 | 503;
      readonly problem: string;
    };

/**
 * Deletes a work account, one auto-connect made: as the maintainer's
 * `review member delete` does when a member or their organization asks,
 * and as the account's own retention alarm in vizmode-auth does once
 * it has gone unused for 180 days (MemberRpc). In the order the site's
 * Account page deletes an account: their stories and everything this
 * Worker keeps, then their sign-in (vizmode-auth), then a last sweep.
 * Refused for any other account, whose person deletes it themselves.
 */
export async function deleteMember(
  env: Env,
  personId: string,
): Promise<MemberDeletion> {
  if (!(await env.AUTH.isMemberAccount(personId))) {
    return {
      deleted: false,
      status: 409,
      problem:
        "not an account auto-connect made; its person deletes it on their Account page",
    };
  }
  const first = await deleteAccount(env, personId);
  if (!first.ok) {
    return { deleted: false, status: 503, problem: first.problems.join(" ") };
  }
  if (!(await env.AUTH.closeMemberAccount(personId))) {
    return {
      deleted: false,
      status: 503,
      problem: "the sign-in was not deleted; run it again",
    };
  }
  const after = await finishDeletion(env, personId);
  return after.ok
    ? { deleted: true }
    : { deleted: false, status: 503, problem: after.problems.join(" ") };
}

/**
 * The last sweep of an account whose sign-in is gone: deleteAccount
 * once more, for whatever an assistant made in the moment between, and
 * run again on the person's studio's alarm until it succeeds
 * (StudioDomain's closeLater). Asked first, so a sweep that fails, or
 * whose answer never arrives, is finished there: after the sign-in is
 * gone, no one is left to ask again.
 */
export async function finishDeletion(
  env: Env,
  personId: string,
): Promise<Deletion> {
  await studio(env, { studioId: personId }).closeLater(personId);
  if (lastSweepFails(env)) {
    return { ok: false, problems: [UNFINISHED] };
  }
  return deleteAccount(env, personId);
}

/** One of an organization's accounts, with what it holds, for its proven admin. */
export interface MemberSummary extends MemberAccount {
  /** The stories My stories lists for them. */
  readonly stories: number;
  /** How many of those anyone with the link may watch now. */
  readonly shared: number;
}

/**
 * Every account an issuer's assertions made, with its email, when it
 * was made and last used, and how many stories and shared links it
 * has: what the organization's admin may have once proven (vizmode-
 * auth's issuer-ops.ts), through the maintainer.
 */
export async function membersOf(
  env: Env,
  issuer: string,
): Promise<MemberSummary[]> {
  const accounts = await env.AUTH.issuerMembers(issuer);
  const pd = publicDomain(env);
  const out: MemberSummary[] = [];
  for (const a of accounts) {
    out.push({
      ...a,
      stories: await studio(env, { studioId: a.personId }).storyCount(),
      shared: await pd.sharedCount(a.personId),
    });
  }
  return out;
}

/** What deleting says when it stopped before it was done. */
export const UNFINISHED =
  "Your account isn't fully deleted yet. Try again, and it will finish where it stopped.";

/**
 * Deletes everything of the person's this Worker keeps, in an order
 * that leaves nothing public of them once it has begun, and that a
 * second run finishes should the first stop part way:
 *
 * 1. The close hooks (account-hooks.ts): billing's subscription, so
 *    nothing is charged for an account that is going. A hook that
 *    fails stops everything here, with nothing deleted.
 * 2. Their stories, each as the person deleting it on the site would
 *    (studio-ops.ts's deleteStory): its link, its gallery page, its
 *    search row, its storage and files, and the narration and pictures
 *    no other story uses, so a copy someone else made keeps playing.
 * 3. Whatever the PublicDomain still holds of their studio, and their
 *    handles, which are held a while for no one, so no one else can
 *    pass as them by taking their handle at once.
 * 4. The feedback reports filed for them: each one triage has not
 *    cleared is cleared in the index as `deleted`, keeping a record
 *    that names neither its words nor them, and its content is deleted
 *    from R2. Records cleared before already name no one, and stay.
 * 5. Their studio itself: their settings, conversations, and the names
 *    of stories they deleted before.
 *
 * Nothing it does needs the person's studio to be made first, and a
 * person who never made one has nothing to delete.
 */
export async function deleteAccount(
  env: Env,
  personId: string,
  hooks: readonly CloseHook[] = closeHooks(env),
): Promise<Deletion> {
  for (const hook of hooks) {
    try {
      await hook.close(personId);
    } catch (err) {
      console.error(`vizmode account: ${hook.name} did not close`, err);
      return {
        ok: false,
        problems: [
          "Your account couldn't be deleted just now, and nothing was deleted. Try again in a minute.",
        ],
      };
    }
  }
  const s = studio(env, { studioId: personId });
  const pd = publicDomain(env);
  let rounds = 0;
  while (await s.closeStories()) {
    if (++rounds >= CLOSE_ROUNDS) {
      return { ok: false, problems: [UNFINISHED] };
    }
  }
  rounds = 0;
  while (await pd.forgetStudio(personId)) {
    if (++rounds >= CLOSE_ROUNDS) {
      return { ok: false, problems: [UNFINISHED] };
    }
  }
  await pd.forgetFeedbackOf(personId);
  await FeedbackR2.deleteFeedbackOf(env.media, personId);
  await s.wipe();
  return { ok: true };
}
