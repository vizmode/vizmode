/**
 * The gallery's review, by the maintainer, until an agent does it
 * (#103): the submissions waiting, what each shows, and the decision
 * on each. scripts/review.ts is its client.
 *
 *   GET  /review/submissions?state=in-review   the submissions in a state
 *   GET  /review/submissions/:galleryId         one, whatever its state
 *   GET  /review/submissions/:galleryId/play    its page, as review sees it
 *   GET  /review/submissions/:galleryId/poster.png
 *   POST /review/submissions/:galleryId         {"decision", "reason"?}
 *   POST /review/import                         {"story", "category"?, "again"?}
 *       a story from the maintainer's computer, into review (review-ops.ts)
 *
 * Every request carries `Authorization: Bearer <VIZMODE_REVIEW_TOKEN>`,
 * a secret only the maintainer holds. Without the secret set (or set
 * too short to be one), none of this exists: every path answers 404.
 * A wrong token answers 404 too, so the routes say nothing to anyone
 * else, and attempts without the token are rate limited by address.
 */

import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import type * as Publication from "../publication/publication.ts";
import type { Decided, Submission } from "../publication/publication-ops.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import { isPublicId } from "../share/share.ts";
import { HttpError, json } from "../util/http.ts";
import { importStory } from "./review-ops.ts";
import { authorized } from "./review-token.ts";
import type { Upload } from "./review-upload.ts";
import { MAX_UPLOAD_BYTES, UploadError, readUpload } from "./review-upload.ts";

export const REVIEW_PREFIX = "/review/";

const STATES: readonly Publication.State[] = [
  "in-review",
  "held",
  "published",
  "declined",
];

const DECISIONS: readonly Publication.Decision[] = [
  "approve",
  "hold",
  "decline",
];

const PATH =
  /^\/review\/submissions(?:\/([\w-]{1,64})(\/play|\/poster\.png)?)?$/;

const IMPORT_PATH = "/review/import";

/**
 * The maintainer's import (review-ops.ts): a story's public form with
 * its assets, at most MAX_UPLOAD_BYTES, read and checked as
 * review-upload.ts says before anything is made of it.
 */
async function importRoute(env: Env, request: Request): Promise<Response> {
  if (request.method !== "POST") {
    throw new HttpError(405, "import with POST");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(declared) || declared > MAX_UPLOAD_BYTES) {
    throw new HttpError(413, `an upload is at most ${MAX_UPLOAD_BYTES} bytes`);
  }
  let value: unknown;
  try {
    value = JSON.parse(await boundedText(request, MAX_UPLOAD_BYTES));
  } catch (err) {
    if (err instanceof HttpError) {
      throw err;
    }
    throw new HttpError(400, "the body is not JSON");
  }
  let upload: Upload;
  try {
    upload = await readUpload(value);
  } catch (err) {
    if (err instanceof UploadError) {
      throw new HttpError(400, err.message);
    }
    throw err;
  }
  const imported = await importStory(env, upload);
  if (!imported.ok) {
    throw new HttpError(imported.status, imported.error);
  }
  return json(imported.submission, 201);
}

/** A request's body as text, refused past `limit` bytes as it arrives. */
async function boundedText(request: Request, limit: number): Promise<string> {
  if (request.body === null) {
    return "";
  }
  const reader = (request.body as ReadableStream<Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, `an upload is at most ${limit} bytes`);
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** Answers a request under /review/, for the maintainer alone. */
export async function serve(env: Env, request: Request): Promise<Response> {
  // Only attempts without the token count against the limit: the
  // maintainer seeding the gallery makes dozens of calls in a minute.
  if (
    !(await authorized(
      env.VIZMODE_REVIEW_TOKEN,
      request.headers.get("authorization"),
    ))
  ) {
    const { success } = await env.SIGNIN_LIMIT.limit({
      key: `review ${request.headers.get("cf-connecting-ip") ?? "unknown"}`,
    });
    if (!success) {
      throw new HttpError(429, "too many requests; wait a minute");
    }
    throw new HttpError(404, "not found");
  }
  const url = new URL(request.url);
  if (url.pathname === IMPORT_PATH) {
    return importRoute(env, request);
  }
  const m = PATH.exec(url.pathname);
  if (m === null) {
    throw new HttpError(404, "no such review path");
  }
  const [, galleryId, part] = m;
  const pd = publicDomain(env);
  if (galleryId === undefined) {
    if (request.method !== "GET") {
      throw new HttpError(405, "list submissions with GET");
    }
    const state = url.searchParams.get("state") ?? "in-review";
    if (!STATES.includes(state as Publication.State)) {
      throw new HttpError(400, `state: one of ${STATES.join(", ")}`);
    }
    return json(await pd.submissions(state as Publication.State));
  }
  if (!isPublicId(galleryId)) {
    throw new HttpError(404, "no such submission");
  }
  if (request.method === "POST" && part === undefined) {
    const body = (await request.json().catch(() => null)) as {
      decision?: unknown;
      reason?: unknown;
    } | null;
    const decision = body?.decision;
    if (!DECISIONS.includes(decision as Publication.Decision)) {
      throw new HttpError(400, `decision: one of ${DECISIONS.join(", ")}`);
    }
    const reason = typeof body?.reason === "string" ? body.reason : null;
    const decided = (await pd.decide(
      galleryId,
      decision as Publication.Decision,
      reason,
    )) as Decided;
    if (!decided.ok) {
      throw new HttpError(decided.status, decided.error);
    }
    return json(decided.submission);
  }
  if (request.method !== "GET") {
    throw new HttpError(405, "decide with POST, read with GET");
  }
  const found = (await pd.submission(galleryId)) as Submission | null;
  if (found === null) {
    throw new HttpError(404, "no such submission");
  }
  if (part === undefined) {
    return json(found);
  }
  const served = await PublicationR2.serveSnapshot(
    env.media,
    { storyId: found.storyId },
    found.revision,
    part === "/play" ? "play" : "poster",
  );
  if (served === null) {
    throw new HttpError(404, "its snapshot is gone");
  }
  if (part !== "/play") {
    return served;
  }
  // A story's page runs code Claude wrote: never as this origin, and
  // only ever as a file the maintainer opens.
  const headers = new Headers(served.headers);
  headers.set("content-security-policy", "sandbox allow-scripts");
  headers.set(
    "content-disposition",
    `attachment; filename="${galleryId}.html"`,
  );
  headers.set("x-content-type-options", "nosniff");
  return new Response(served.body, { headers });
}
