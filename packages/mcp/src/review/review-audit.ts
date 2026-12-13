/**
 * The billing audit, for the maintainer (scripts/review-audit.ts), under
 * the same token and checks as the rest of /review/ (review-api.ts):
 *
 *   GET  /review/audit
 *       vizmode-auth's log verified end to end, the anchors in the
 *       bucket checked against it, the latest daily runs, the
 *       discrepancies found, and the ledgers the log holds open
 *       (@vizmode/auth/audit's Report)
 *   POST /review/audit/people                  {"objects"}
 *       one batch of the visit: each PersonDomain (at most 100 ids, as
 *       Cloudflare's API lists them) checks its own chain against the
 *       log (Visited)
 *   POST /review/audit/tell                    {"objects"}
 *       one batch of the telling: each PersonDomain tells the log every
 *       entry of its ledger the log doesn't hold yet (Told)
 *   POST /review/audit/run
 *       the daily run now, as the schedule makes it: today's anchor,
 *       and the day two days back reconciled ({"runs"})
 *
 * Every request counts against a limit of its own, as the census's do.
 */

import { VISIT_BATCH, isObjects } from "../census/census-ops.ts";
import type { Env } from "../cloudflare.ts";
import { dailyAudit } from "../audit/audit-daily.ts";
import { HttpError, json } from "../util/http.ts";

export const AUDIT_PATH = "/review/audit";

/** The rate limit's key, apart from every person's. */
const AUDIT_KEY = "review audit";

export async function auditRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  const { success } = await env.MCP_LIMIT.limit({ key: AUDIT_KEY });
  if (!success) {
    throw new HttpError(429, "too many requests; wait a minute");
  }
  const path = url.pathname;
  if (path === AUDIT_PATH) {
    if (request.method !== "GET") {
      throw new HttpError(405, "read the audit with GET");
    }
    return json(await env.AUTH.audit());
  }
  if (request.method !== "POST") {
    throw new HttpError(405, "with POST");
  }
  if (path === `${AUDIT_PATH}/people`) {
    const body: unknown = await request.json().catch(() => null);
    const objects = (body as { objects?: unknown } | null)?.objects;
    if (!isObjects(objects)) {
      throw new HttpError(400, `objects: at most ${VISIT_BATCH} object ids`);
    }
    return json(await env.AUTH.auditPeople(objects));
  }
  if (path === `${AUDIT_PATH}/tell`) {
    const body: unknown = await request.json().catch(() => null);
    const objects = (body as { objects?: unknown } | null)?.objects;
    if (!isObjects(objects)) {
      throw new HttpError(400, `objects: at most ${VISIT_BATCH} object ids`);
    }
    return json(await env.AUTH.auditTellPeople(objects));
  }
  if (path === `${AUDIT_PATH}/run`) {
    return json({ runs: await dailyAudit(env, Date.now()) });
  }
  throw new HttpError(404, "no such audit path");
}
