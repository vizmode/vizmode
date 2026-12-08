/**
 * What vizmode-auth asks of this Worker about a work account, over a
 * service binding to this named entrypoint; nothing on the network
 * reaches it. Only vizmode-auth may call, as its binding's props name
 * it, which only a Worker's own configuration can set:
 *
 *   "services": [{ "binding": "MEMBERS", "service": "vizmode-mcp",
 *                  "entrypoint": "MemberRpc",
 *                  "props": { "caller": "vizmode-auth" } }]
 *
 * A work account's retention alarm calls `expire` once the account has
 * gone 180 days with no assertion vouching for it (vizmode-auth's
 * person-domain.ts): the account is deleted as the maintainer's
 * `review member delete` deletes it (account-ops.ts's deleteMember).
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import { HttpError } from "../util/http.ts";
import * as AccountOps from "./account-ops.ts";

/** The one Worker allowed to call, as its binding's props name it. */
const CALLER = "vizmode-auth";

/** A person id, as vizmode-auth makes them: 32 hex digits. */
const PERSON = /^[0-9a-f]{32}$/;

export class MemberRpc extends WorkerEntrypoint<Env, { caller?: string }> {
  /**
   * Deletes the work account whose retention ran out, its stories
   * first: true once it is gone, false if a step stopped, which the
   * alarm tries again later.
   */
  async expire(personId: string): Promise<boolean> {
    if (this.ctx.props.caller !== CALLER) {
      throw new HttpError(403, "not a caller of vizmode-mcp's member service");
    }
    if (typeof personId !== "string" || !PERSON.test(personId)) {
      throw new HttpError(400, "not a person id");
    }
    const done = await AccountOps.deleteMember(this.env, personId);
    if (!done.deleted) {
      console.error(
        `vizmode account: a work account's retention deletion stopped: ${done.problem}`,
      );
    }
    return done.deleted;
  }
}
