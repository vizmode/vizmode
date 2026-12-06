/**
 * StoryDomain: one per explainer. It keeps the explainer's record, holds
 * its viewers' sockets, speaks its narration, and serves its MCP tools,
 * all through core's Session, unchanged.
 *
 * Its RPC methods and its fetch are reached only through the Worker and
 * the person's studio, never from the network directly, and each call
 * names the studio it acts for, which must be the story's own.
 */

import { DurableObject } from "cloudflare:workers";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import type {
  Host,
  Session,
  SessionRecord,
  ViewerEvent,
} from "@vizmode/core/hosted";
import { Session as SessionClass } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import * as EngineSql from "../engine/engine-sql.ts";
import { mcpHandler } from "../mcp/mcp-ops.ts";
import { HttpError, toHttpErrorResponse } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import * as ViewerOps from "../viewer/viewer-ops.ts";
import type * as Story from "./story.ts";
import { CALLER_HEADER } from "./story-client.ts";
import * as StoryOps from "./story-ops.ts";
import * as StorySql from "./story-sql.ts";

export class StoryDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Story.Context | undefined;
  #host: Host | undefined;
  #session: Promise<Session> | undefined;
  #mcp: McpHttpHandler | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /** Makes the explainer; its studio calls this, and nothing else does. */
  create(def: Story.Def): Story.Val {
    if (initStoryDomain(this) !== undefined) {
      throw new HttpError(409, `the explainer ${def.storyId} exists`);
    }
    applyAspectMigrations(this.ctx.storage.sql, migrations());
    const entity = StorySql.insert(this.ctx.storage.sql, def);
    return initStoryContext(this, entity).entity;
  }

  /** The record as stored, for a view of it that another story serves. */
  record(caller: Story.Caller): SessionRecord {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return record;
  }

  events(caller: Story.Caller): ViewerEvent[] {
    const context = this.#check(caller);
    return StorySql.selectEvents(context.sql, context.entity);
  }

  appendEvent(caller: Story.Caller, event: ViewerEvent): void {
    const context = this.#check(caller);
    StorySql.appendEvent(context.sql, context.entity, event);
  }

  /** What a viewer page loads first, as the local server answers it. */
  async viewerState(caller: Story.Caller): Promise<Record<string, unknown>> {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return StoryOps.viewerState(this.#hostOf(context), record);
  }

  /**
   * The MCP endpoint, `/mcp`, and a viewer's live socket, `/live`, as
   * the Worker passes them in with the caller's studio in a header.
   */
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    try {
      const studioId = request.headers.get(CALLER_HEADER);
      if (studioId === null) {
        throw new HttpError(403, "a request into a story names its studio");
      }
      const context = this.#check({ studioId });
      if (url.pathname === "/live") {
        return ViewerOps.accept(this.ctx, request);
      }
      if (url.pathname === "/mcp") {
        this.#mcp ??= mcpHandler({
          env: this.env,
          caller: { studioId: context.entity.studioId },
          session: () => this.#sessionOf(context),
        });
        return await this.#mcp.fetch(request);
      }
      throw new HttpError(404, "not found");
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error(error);
      }
      return toHttpErrorResponse(error);
    } finally {
      if (!request.bodyUsed) {
        await request.body?.pipeTo(new WritableStream());
      }
    }
  }

  /** A viewer's event or diagnostic, waking the object if it slept. */
  override async webSocketMessage(
    _ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const context = initStoryDomain(this);
    const parsed = ViewerOps.parse(message);
    if (context === undefined || parsed === null) {
      return;
    }
    if ("report" in parsed) {
      console.log(
        `vizmode view ${context.entity.storyId}: ${parsed.report.slice(0, 500)}`,
      );
      return;
    }
    const session = await this.#sessionOf(context);
    await session.receive(parsed);
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    // Closed from the other end: close this end too, as the protocol
    // asks, unless the code is one that may not be sent.
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // Already closed.
    }
  }

  /** The story, if the caller's studio is the one whose it is. */
  #check(caller: Story.Caller): Story.Context {
    const context = initStoryDomain(this);
    if (context === undefined) {
      throw new HttpError(404, "no such explainer");
    }
    if (context.entity.studioId !== caller.studioId) {
      throw new HttpError(403, "this explainer is another person's");
    }
    return context;
  }

  #hostOf(context: Story.Context): Host {
    this.#host ??= StoryOps.hostOf({ context }, () => this.#opened);
    return this.#host;
  }

  /** The record of the session open in memory, if one is. */
  #opened: SessionRecord | undefined;

  #sessionOf(context: Story.Context): Promise<Session> {
    if (this.#session === undefined) {
      const opening = SessionClass.open(
        context.entity.storyId,
        this.#hostOf(context),
      );
      this.#session = opening.then((s) => {
        this.#opened = s.record;
        return s;
      });
      // A session that failed to open is opened again next time.
      this.#session.catch(() => {
        this.#session = undefined;
      });
    }
    return this.#session;
  }
}

function migrations() {
  return [...StorySql.migrations, ...EngineSql.migrations];
}

function initStoryDomain(domain: StoryDomain): Story.Context | undefined {
  if (domain.context !== undefined) {
    return domain.context;
  }
  const entity = StorySql.select(domain.ctx.storage.sql);
  return entity === undefined ? undefined : initStoryContext(domain, entity);
}

function initStoryContext(
  domain: StoryDomain,
  entity: Story.Val,
): Story.Context {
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
