/**
 * StudioDomain: one per person. Its methods are called by RPC, from the
 * Worker and from the person's StoryDomains, never from the network.
 */

import { DurableObject } from "cloudflare:workers";
import type { ViewerPrefs } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import { HttpError } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Studio from "./studio.ts";
import type { ConversationAsk } from "./studio-ops.ts";
import * as StudioOps from "./studio-ops.ts";
import * as StudioSql from "./studio-sql.ts";

export class StudioDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Studio.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /**
   * Makes the studio if it is not made yet, and answers with it. The
   * Worker makes a person's on their first signed-in request, MCP or
   * viewer, with the person's id from vizmode-auth as the studio's.
   * Their account begins then, so they are given their handle then too
   * (the PublicDomain's index); should that fail, they are given it
   * the first time anything asks for it instead.
   */
  async ensure(ref: Studio.Ref): Promise<Studio.Val> {
    const context = initStudioDomain(this);
    if (context !== undefined) {
      if (context.entity.studioId !== ref.studioId) {
        throw new HttpError(409, `this studio is ${context.entity.studioId}`);
      }
      return context.entity;
    }
    applyAspectMigrations(this.ctx.storage.sql, migrations());
    const entity = StudioSql.insert(this.ctx.storage.sql, ref);
    const made = initStudioContext(this, entity).entity;
    try {
      await publicDomain(this.env).handleOf(ref.studioId);
    } catch (err) {
      console.error(err);
    }
    return made;
  }

  async conversation(ask: ConversationAsk): Promise<Studio.ConversationAnswer> {
    return StudioOps.conversation({ context: required(this) }, ask);
  }

  /** The name publishing offers to credit the person by; null for their handle. */
  credit(): string | null {
    return required(this).entity.credit;
  }

  setCredit(credit: string | null): string | null {
    return StudioOps.setCredit({ context: required(this) }, credit).credit;
  }

  /**
   * Deletes a batch of the person's explainers as their account is
   * deleted (studio-ops.ts's closeStories); true while any is left. A
   * studio never made has none.
   */
  async closeStories(): Promise<boolean> {
    const context = initStudioDomain(this);
    return context === undefined ? false : StudioOps.closeStories({ context });
  }

  /**
   * Empties the studio once its explainers are deleted: nothing of the
   * person's is left in it, and it is as if never made.
   */
  async wipe(): Promise<void> {
    const context = initStudioDomain(this);
    if (context !== undefined) {
      await StudioOps.wipe({ context });
    }
    this.context = undefined;
  }

  /** Deletes one of the person's explainers; false if there is none. */
  async deleteStory(storyId: string): Promise<boolean> {
    return StudioOps.deleteStory({ context: required(this) }, storyId);
  }

  /** Whether the person deleted an explainer by this name. */
  deleted(storyId: string): boolean {
    return StudioOps.deleted({ context: required(this) }, storyId);
  }

  start(): Promise<string> {
    return StudioOps.start({ context: required(this) });
  }

  has(storyId: string): boolean {
    return StudioOps.has({ context: required(this) }, storyId);
  }

  /** The explainer a conversation is on, if it has one; changes nothing. */
  conversationStory(conversationId: string): string | null {
    return StudioOps.conversationStory(
      { context: required(this) },
      conversationId,
    );
  }

  async switchTo(
    ask: ConversationAsk & { readonly storyId: string },
  ): Promise<boolean> {
    return StudioOps.switchTo({ context: required(this) }, ask);
  }

  noteExplainer(note: Studio.ExplainerNote): void {
    StudioOps.noteExplainer({ context: required(this) }, note);
  }

  noteOpenings(
    openings: readonly { readonly storyId: string; readonly opening: string }[],
  ): void {
    StudioOps.noteOpenings({ context: required(this) }, openings);
  }

  /** One page of the person's list, newest first (studio-ops.ts). */
  explainerPage(ask: StudioOps.PageAsk): StudioOps.ExplainerPage {
    return StudioOps.explainerPage({ context: required(this) }, ask);
  }

  /**
   * How many stories My stories lists for the person: for their
   * organization's admin, through the maintainer. None for a studio
   * never made. Only reads.
   */
  storyCount(): number {
    const context = initStudioDomain(this);
    return context === undefined
      ? 0
      : StudioSql.countShown(context.sql, context.entity);
  }

  /** The person's explainer with something to show that changed last. */
  latest(): Studio.ExplainerVal | null {
    const context = required(this);
    return StudioSql.selectLatestShown(context.sql, context.entity) ?? null;
  }

  /** One of the person's explainers, as their list shows it, or null. */
  explainer(storyId: string): Studio.ExplainerVal | null {
    const context = required(this);
    return (
      StudioSql.selectExplainer(context.sql, {
        studioId: context.entity.studioId,
        storyId,
      }) ?? null
    );
  }

  prefs(): ViewerPrefs | null {
    return StudioOps.prefs({ context: required(this) });
  }

  savePrefs(prefs: ViewerPrefs): void {
    StudioOps.savePrefs({ context: required(this) }, prefs);
  }

  /** The clean-up of explainers nothing was made in (studio-ops.ts). */
  override async alarm(): Promise<void> {
    const context = initStudioDomain(this);
    if (context !== undefined) {
      await StudioOps.sweep({ context });
    }
  }
}

function migrations() {
  return StudioSql.migrations;
}

function initStudioDomain(domain: StudioDomain): Studio.Context | undefined {
  if (domain.context !== undefined) {
    return domain.context;
  }
  const entity = StudioSql.select(domain.ctx.storage.sql);
  return entity === undefined ? undefined : initStudioContext(domain, entity);
}

function initStudioContext(
  domain: StudioDomain,
  entity: Studio.Val,
): Studio.Context {
  applyAspectMigrations(domain.ctx.storage.sql, migrations());
  domain.context = {
    env: domain.env,
    state: domain.ctx,
    storage: domain.ctx.storage,
    sql: domain.ctx.storage.sql,
    entity,
  };
  return domain.context;
}

function required(domain: StudioDomain): Studio.Context {
  const context = initStudioDomain(domain);
  if (context === undefined) {
    throw new HttpError(404, "no such studio");
  }
  return context;
}
