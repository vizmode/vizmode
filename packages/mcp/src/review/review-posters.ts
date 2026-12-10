/**
 * Kept revisions' posters, for the maintainer (scripts/review.ts's
 * `review posters`), under the same token and checks as the rest of
 * /review/ (review-api.ts):
 *
 *   GET  /review/posters
 *       every revision kept for the gallery or for a link that lacks a
 *       look of its poster, and how many have both:
 *       {"whole", "missing": [{kind, storyId, revision, looks}]}
 *   POST /review/posters/draw         {"kind", "storyId", "revision", "dryRun"?}
 *       draws the looks one revision lacks from its own content, and
 *       keeps them under it (poster/poster-backfill.ts):
 *       {"drawn", "lacked", "bytes"}; 404 for a revision with no
 *       content to draw from
 *
 * One revision a call, so each drawing has a request of its own.
 */

import type { Env } from "../cloudflare.ts";
import type { Kind } from "../poster/poster-backfill.ts";
import { KINDS, drawRevision, findMissing } from "../poster/poster-backfill.ts";
import { HttpError, json } from "../util/http.ts";

export const POSTERS_PATH = "/review/posters";

/** A story's id or a revision, as R2's keys spell them. */
const ID = /^[\w-]{1,128}$/;

export async function postersRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  if (url.pathname === POSTERS_PATH) {
    if (request.method !== "GET") {
      throw new HttpError(405, "list with GET");
    }
    return json(await findMissing(env.media));
  }
  if (url.pathname !== `${POSTERS_PATH}/draw`) {
    throw new HttpError(404, "not found");
  }
  if (request.method !== "POST") {
    throw new HttpError(405, "draw with POST");
  }
  const body = (await request.json().catch(() => null)) as {
    kind?: unknown;
    storyId?: unknown;
    revision?: unknown;
    dryRun?: unknown;
  } | null;
  const kind = body?.kind as Kind;
  const { storyId, revision } = body ?? {};
  if (
    !KINDS.includes(kind) ||
    typeof storyId !== "string" ||
    !ID.test(storyId) ||
    typeof revision !== "string" ||
    !ID.test(revision)
  ) {
    throw new HttpError(
      400,
      `kind: one of ${KINDS.join(", ")}; storyId and revision as R2 keeps them`,
    );
  }
  const drawn = await drawRevision(
    env,
    kind,
    storyId,
    revision,
    body?.dryRun === true,
  );
  if (drawn === null) {
    throw new HttpError(
      404,
      `${kind} ${storyId} at ${revision} keeps no content to draw from`,
    );
  }
  return json(drawn);
}
