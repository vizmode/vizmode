/**
 * vizmode-mcp's MemberRpc, as far as a work account's retention alarm
 * reaches it: named `vizmode-mcp`, it answers the alarm's `expire` as
 * the real one does once the stories are gone, by asking vizmode-auth
 * to delete the account's sign-in. The real one, stories and all, is
 * tested in vizmode-mcp's test/work-account.test.ts.
 */

import { WorkerEntrypoint } from "cloudflare:workers";

interface Env {
  readonly AUTH: Service & {
    closeMemberAccount(personId: string): Promise<boolean>;
  };
}

export class MemberRpc extends WorkerEntrypoint<Env, { caller?: string }> {
  async expire(personId: string): Promise<boolean> {
    if (this.ctx.props.caller !== "vizmode-auth") {
      throw new Error("not a caller of MemberRpc");
    }
    return this.env.AUTH.closeMemberAccount(personId);
  }
}

export default {
  fetch(): Response {
    return new Response("vizmode-mcp's stand-in for MemberRpc", {
      status: 404,
    });
  },
};
