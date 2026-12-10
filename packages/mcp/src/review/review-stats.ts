/**
 * The census, for the maintainer (scripts/review-stats.ts), under the
 * same token and checks as the rest of /review/ (review-api.ts):
 *
 *   GET  /review/stats
 *       both Workers' totals (census/census.ts's Stats): accounts and
 *       usage from vizmode-auth, stories, series and the queues from
 *       the PublicDomain, and the gate from the VoiceDomain; bare
 *       numbers, never whose
 *   POST /review/stats/backfill                {"family", "objects"}
 *       one batch of the backfill: each object of the family's ("people",
 *       PersonDomain ids; "studios", StudioDomain ids; at most 100, as
 *       Cloudflare's API lists them) tells the census what it lacks:
 *       {"asked", "changed", "failed", "errors"}
 *   POST /review/stats/backfill                {"done": family}
 *       notes that the backfill reached every object of the family, from
 *       when its totals are exact: {"backfilledAt"}
 *   POST /review/stats/active                  {"objects", "days"?}
 *       of these PersonDomain ids, how many hold a person, and how many
 *       signed in or did costly work in the last `days` (7 unless said):
 *       {"people", "active", "failed"}
 *
 * Every request, the maintainer's too, counts against a limit of its
 * own (STATS_KEY): each reads every total, and a backfill reaches up to
 * a hundred objects.
 */

import type { Family } from "@vizmode/auth/census";
import { FAMILIES, windowStartMs } from "@vizmode/auth/census";
import type { Stats } from "../census/census.ts";
import { VISIT_BATCH, isObjects, visitStudios } from "../census/census-ops.ts";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import { HttpError, json } from "../util/http.ts";
import { voiceDomain } from "../voice/voice-client.ts";

export const STATS_PATH = "/review/stats";

/**
 * The rate limit's key: MCP_LIMIT's allowance of 300 a minute, apart
 * from every person's, which a backfill of 30,000 objects a minute
 * stays within.
 */
const STATS_KEY = "review stats";

/** The longest look back an activity count takes, in days. */
const MAX_DAYS = 90;

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "a JSON object");
  }
  return body as Record<string, unknown>;
}

/** vizmode-auth's answer, or its refusal as a 400 in its words. */
async function asked<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    throw new HttpError(
      400,
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function statsRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  const { success } = await env.MCP_LIMIT.limit({ key: STATS_KEY });
  if (!success) {
    throw new HttpError(429, "too many requests; wait a minute");
  }
  const path = url.pathname;
  if (path === STATS_PATH) {
    if (request.method !== "GET") {
      throw new HttpError(405, "read the totals with GET");
    }
    const now = Date.now();
    const [people, stories, gate] = await Promise.all([
      env.AUTH.census(),
      publicDomain(env).storiesCensus(now),
      voiceDomain(env).gateStatus(),
    ]);
    const stats: Stats = {
      at: new Date(now).toISOString(),
      people,
      stories,
      voice: { gate },
    };
    return json(stats);
  }
  if (request.method !== "POST") {
    throw new HttpError(405, "with POST");
  }
  if (path === `${STATS_PATH}/backfill`) {
    const body = await bodyOf(request);
    if (body["done"] !== undefined) {
      const done = body["done"] as Family;
      if (!FAMILIES.includes(done)) {
        throw new HttpError(400, `done: one of ${FAMILIES.join(", ")}`);
      }
      const backfilledAt =
        done === "people"
          ? await env.AUTH.censusBackfilled()
          : await publicDomain(env).censusBackfilled();
      return json({ backfilledAt });
    }
    const family = body["family"] as Family;
    const objects = body["objects"];
    if (!FAMILIES.includes(family) || !isObjects(objects)) {
      throw new HttpError(
        400,
        `family: one of ${FAMILIES.join(", ")}; objects: at most ${VISIT_BATCH} object ids`,
      );
    }
    return json(
      family === "people"
        ? await asked(env.AUTH.censusPeople(objects))
        : await visitStudios(env, objects),
    );
  }
  if (path === `${STATS_PATH}/active`) {
    const body = await bodyOf(request);
    const objects = body["objects"];
    const days = body["days"] ?? 7;
    if (
      !isObjects(objects) ||
      typeof days !== "number" ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > MAX_DAYS
    ) {
      throw new HttpError(
        400,
        `objects: at most ${VISIT_BATCH} PersonDomain ids; days: 1 to ${MAX_DAYS}`,
      );
    }
    return json(
      await asked(
        env.AUTH.activePeople(objects, windowStartMs(Date.now(), days)),
      ),
    );
  }
  throw new HttpError(404, "no such stats path");
}
