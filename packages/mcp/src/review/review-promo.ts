/**
 * Promo codes, for the maintainer (vizmode-auth's promo/), under the
 * same token as the rest of /review/ (review-api.ts). A code is only
 * ever in a request's body, never its path or query, so no request log
 * holds one:
 *
 *   GET  /review/promo                        every code, with its uses
 *       counted: {"promos": [summary]}
 *   POST /review/promo                        {"code", "kind", "amount",
 *        "maxUses", "maxPerAccount"?, "startsAt"?, "endsAt"?, "work"?,
 *        "note"?, "minutesExpireDays"?}
 *       makes a code: `kind` minutes, percent or amount (cents off);
 *       times in ms; 409 if one by the name exists
 *   POST /review/promo/show                   {"code"}
 *       the code and each use, newest first, with the handle of the
 *       account that used it: {"promo", "uses"}
 *   POST /review/promo/change                 {"code", "paused"?,
 *        "endsAt"?, "maxUses"?}
 *       pauses or resumes it, or changes its end (null for never) or
 *       its count of uses
 */

import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import { HttpError, json } from "../util/http.ts";

export const PROMO_PATH = "/review/promo";

/** The largest body read: a code's definition is a few lines. */
const MAX_BODY = 4096;

/**
 * vizmode-auth's answer, or its refusal, as the status it gave where
 * one was given (409 for a code that exists, 404 for none), else 400,
 * with its words: an RPC error keeps its message.
 */
async function asked<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = /exists already/.test(message)
      ? 409
      : /^no such code$/.test(message)
        ? 404
        : 400;
    throw new HttpError(status, message);
  }
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY) {
    throw new HttpError(413, "a code's request is a few lines");
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (typeof body !== "object" || body === null) {
    throw new HttpError(400, "a JSON object");
  }
  return body as Record<string, unknown>;
}

export async function promoRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  if (url.pathname === PROMO_PATH && request.method === "GET") {
    return json({ promos: await asked(env.AUTH.listPromos()) });
  }
  if (url.pathname === PROMO_PATH && request.method === "POST") {
    const b = await bodyOf(request);
    return json(
      await asked(
        env.AUTH.createPromo({
          code: b["code"],
          kind: b["kind"],
          amount: b["amount"],
          maxUses: b["maxUses"],
          maxPerAccount: b["maxPerAccount"],
          startsAt: b["startsAt"],
          endsAt: b["endsAt"],
          work: b["work"],
          note: b["note"],
          minutesExpireDays: b["minutesExpireDays"],
        }),
      ),
    );
  }
  if (url.pathname === `${PROMO_PATH}/show` && request.method === "POST") {
    const shown = await asked(
      env.AUTH.promoUses((await bodyOf(request))["code"] as string),
    );
    const people = [
      ...new Set(shown.uses.map((u) => u.personId).filter((p) => p !== "")),
    ];
    const handles: Readonly<Record<string, string | null>> =
      people.length === 0 ? {} : await publicDomain(env).handlesKnown(people);
    return json({
      promo: shown.promo,
      uses: shown.uses.map((u) => ({
        ...u,
        handle: handles[u.personId] ?? null,
      })),
    });
  }
  if (url.pathname === `${PROMO_PATH}/change` && request.method === "POST") {
    const b = await bodyOf(request);
    const endsAt = b["endsAt"];
    const maxUses = b["maxUses"];
    if (endsAt !== undefined && endsAt !== null && typeof endsAt !== "number") {
      throw new HttpError(400, "endsAt: a time in ms, or null for never");
    }
    if (maxUses !== undefined && typeof maxUses !== "number") {
      throw new HttpError(400, "maxUses: a whole number");
    }
    return json(
      await asked(
        env.AUTH.changePromo({
          code: b["code"] as string,
          ...(typeof b["paused"] === "boolean" ? { paused: b["paused"] } : {}),
          ...(endsAt === undefined ? {} : { endsAt }),
          ...(maxUses === undefined ? {} : { maxUses }),
        }),
      ),
    );
  }
  throw new HttpError(404, "no such promo path");
}
