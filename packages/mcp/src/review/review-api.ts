/**
 * The gallery's review, by the maintainer, until an agent does it
 * (#103): the submissions waiting, what each shows, and the decision
 * on each. scripts/review.ts is its client.
 *
 *   GET  /review/submissions?state=in-review[&cursor=&limit=]
 *       one page of what is in a state, oldest first: stories' own
 *       submissions and changes waiting on published ones, each with
 *       its `target`, and the cursor of the next: {"submissions",
 *       "next"} (publication-ops.ts)
 *   GET  /review/submissions/:galleryId[?target=story|change]
 *       one, whatever its state: the change waiting on the story while
 *       one waits, else the story's own, unless `target` says
 *   GET  /review/submissions/:galleryId/play    its page, as review sees it
 *   GET  /review/submissions/:galleryId/poster.png
 *   GET  /review/submissions/:galleryId/verdicts
 *       the review agent's verdicts and the maintainer's decisions on
 *       it, newest first, and the pictures the latest agent verdict
 *       was shown: {"verdicts", "pictures"} (verdict/)
 *   GET  /review/submissions/:galleryId/frames/:n.png
 *       one of those pictures, as the agent saw it
 *   POST /review/submissions/:galleryId/rerun
 *       asks the agent again, reusing no earlier verdict; it costs
 *   GET  /review/agent
 *       the agent's mode, ceiling, this month's spend, and agreement
 *       with the maintainer's decisions
 *   POST /review/agent                          {"mode"?, "ceilingDollars"?}
 *       sets them; assist and auto need ANTHROPIC_API_KEY set
 *   GET  /review/agent/disagreements
 *       the maintainer's decisions of the last 90 days that differ from
 *       the agent's verdict on the same revision: {"disagreements"}
 *   POST /review/agent/withdrawn                {"galleryIds"}
 *       marks the maintainer's declines of these as withdrawn, judging
 *       nothing of their content, so agreement leaves them out: {"marked"}
 *   POST /review/submissions/:galleryId         {"decision", "reason"?, "target"?, "withdrawn"?}
 *       a decision on what the GET answers, or on `target`; approving a
 *       change puts it in the gallery in place of the version there
 *   GET  /review/series[?state=], POST /review/series, GET|DELETE
 *        /review/series/:page, POST /review/series/:page/order|words
 *       series in review, and the curated studio's own (review-series.ts);
 *       a decision on a series is made here, by its page's id, as on a
 *       story by its gallery id
 *   POST /review/import       {"story", "category"?, "again"?, "into"?, "dryRun"?}
 *       a story from the maintainer's computer, into review, or `into`
 *       a curated story as its new revision (review-ops.ts); a dry run
 *       answers what would change
 *   POST /review/shelve       {"id", "category", "dryRun"?}
 *       a published story (by gallery id) or series (by page id) moved
 *       to another shelf at once, as its owner would move it
 *       (review-shelve.ts)
 *   GET  /review/assets                         the asset registry's counts
 *   POST /review/assets/backfill                {"objects": [StoryDomain ids]}
 *   POST /review/assets/seal
 *       the registry's backfill and seal (asset/asset.ts, assetsRoute)
 *   GET  /review/minutes/:personId               a person's voice minutes
 *   POST /review/minutes/:personId               {"grant": minutes, "note"?}
 *       minutes given by hand, which never expire (minutesRoute)
 *   GET  /review/promo, POST /review/promo, POST /review/promo/show,
 *   POST /review/promo/change
 *       promo codes: listed, made, shown with each use, and paused,
 *       resumed or changed; a code only ever in a body (review-promo.ts)
 *   GET  /review/issuers, POST /review/issuers, POST /review/issuers/remove
 *   GET  /review/members?email=…, POST /review/members/:personId/delete
 *       auto-connect's issuers and the accounts it made (review-issuers.ts)
 *   GET  /review/posters, POST /review/posters/draw
 *       kept revisions that lack a look of their poster, and one drawn
 *       from its own content (review-posters.ts)
 *   GET  /review/stats, POST /review/stats/backfill, POST /review/stats/active
 *       the census: bare totals of accounts, stories, series, usage and
 *       the queues, its backfill, and a count of people active lately
 *       (review-stats.ts), limited even for the maintainer
 *   GET  /review/audit, POST /review/audit/people, POST /review/audit/run
 *       the billing audit: the log verified, the anchors checked, the
 *       discrepancies found, each person's chain against the log, and
 *       the daily run on demand (review-audit.ts)
 *   GET  /review/feedback?state=new[&cursor=&limit=]
 *       one page of a state's feedback reports (new, acknowledged or
 *       escalated), oldest filed first, each with its content:
 *       {"reports", "next", "backfilled"} (feedback-ops.ts, feedbackRoute)
 *   GET  /review/feedback/dispositions[?cursor=&limit=]
 *       one page of the records of reports cleared or escalated, the
 *       newest first, never with a word of a report: {"records", "next"}
 *   GET  /review/feedback/:reportId             one, whatever its state
 *   POST /review/feedback/:reportId/acknowledge
 *   POST /review/feedback/:reportId/clear
 *       {"disposition": "issue", "issue": url}, or {"disposition":
 *       "dismissed" | "escalated", "reason"}, with "resolve": true to
 *       clear an escalated report; each answers the step's outcome, 409
 *       when the report has gone past the step, 404 when there is none
 *   POST /review/feedback/backfill              {"phase"?, "cursor"?}
 *       one page of the backfill, which indexes what R2 holds that the
 *       index lacks: {"indexed", "applied", "deleted", "forgotten",
 *       "next"}, `next`
 *       the body of the next call, or null once it is done
 *
 * Every request carries `Authorization: Bearer <VIZMODE_REVIEW_TOKEN>`,
 * a secret only the maintainer holds. Without the secret set (or set
 * too short to be one), none of this exists: every path answers 404.
 * A wrong token answers 404 too, so the routes say nothing to anyone
 * else, and attempts without the token are rate limited by address.
 * A feedback report's content, which may quote a person's story, is
 * answered to that token and to nothing else.
 */

import { shelve } from "./review-shelve.ts";
import * as AssetClient from "../asset/asset-client.ts";
import type { Env } from "../cloudflare.ts";
import * as Feedback from "../feedback/feedback.ts";
import { publicDomain } from "../public/public-client.ts";
import type * as Publication from "../publication/publication.ts";
import type {
  Decided,
  Submission,
  SubmissionPage,
} from "../publication/publication-ops.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import type { Mode } from "../reviewer/reviewer.ts";
import { MODES } from "../reviewer/reviewer.ts";
import { agentConfigured, modelOf } from "../reviewer/reviewer-env.ts";
import { isPublicId } from "../share/share.ts";
import type * as Verdict from "../verdict/verdict.ts";
import * as VerdictR2 from "../verdict/verdict-r2.ts";
import { HttpError, json } from "../util/http.ts";
import {
  ISSUERS_PATH,
  MEMBERS_PATH,
  issuersRoute,
  membersRoute,
} from "./review-issuers.ts";
import type { Reviewing } from "./review-ops.ts";
import { importStory } from "./review-ops.ts";
import { POSTERS_PATH, postersRoute } from "./review-posters.ts";
import { PROMO_PATH, promoRoute } from "./review-promo.ts";
import { SERIES_PATH, decideSeries, seriesRoute } from "./review-series.ts";
import { STATS_PATH, statsRoute } from "./review-stats.ts";
import { AUDIT_PATH, auditRoute } from "./review-audit.ts";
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

const TARGETS: readonly Publication.Target[] = ["story", "change"];

/**
 * What a read or decision names it is on (Publication.Target): the
 * story's own submission or its change; undefined for what waits.
 */
function targetOf(given: unknown): Publication.Target | undefined {
  if (given === undefined || given === null) {
    return undefined;
  }
  if (!TARGETS.includes(given as Publication.Target)) {
    throw new HttpError(400, `target: one of ${TARGETS.join(", ")}`);
  }
  return given as Publication.Target;
}

const PATH =
  /^\/review\/submissions(?:\/([\w-]{1,64})(\/play|\/poster\.png|\/verdicts|\/rerun|\/frames\/(\d{1,3})\.png)?)?$/;

const AGENT_PATH = "/review/agent";

/** The most a monthly ceiling may be set to, in dollars: a guard on typos. */
const MAX_CEILING_DOLLARS = 1000;

/**
 * The review agent's settings and standing (verdict/verdict-ops.ts):
 * read, or set by the maintainer. Assist and auto, which change
 * submissions, are refused while the agent has no key.
 */
async function agentRoute(env: Env, request: Request): Promise<Response> {
  const pd = publicDomain(env);
  if (request.method === "GET") {
    return json({ ...(await pd.reviewAgent()), model: modelOf(env) });
  }
  if (request.method !== "POST") {
    throw new HttpError(405, "read the agent with GET, set it with POST");
  }
  const body = (await request.json().catch(() => null)) as {
    mode?: unknown;
    ceilingDollars?: unknown;
  } | null;
  const change: { mode?: Mode; ceilingMicros?: number } = {};
  if (body?.mode !== undefined) {
    if (!MODES.includes(body.mode as Mode)) {
      throw new HttpError(400, `mode: one of ${MODES.join(", ")}`);
    }
    if (
      (body.mode === "assist" || body.mode === "auto") &&
      !agentConfigured(env)
    ) {
      throw new HttpError(
        409,
        `the agent has no ANTHROPIC_API_KEY, so it can't ${body.mode === "auto" ? "decide" : "hold or decline"}; set the secret first`,
      );
    }
    change.mode = body.mode as Mode;
  }
  if (body?.ceilingDollars !== undefined) {
    const d = body.ceilingDollars;
    if (
      typeof d !== "number" ||
      !Number.isFinite(d) ||
      d < 0 ||
      d > MAX_CEILING_DOLLARS
    ) {
      throw new HttpError(
        400,
        `ceilingDollars: from 0 to ${MAX_CEILING_DOLLARS}`,
      );
    }
    change.ceilingMicros = Math.round(d * 1_000_000);
  }
  if (change.mode === undefined && change.ceilingMicros === undefined) {
    throw new HttpError(400, "give mode, ceilingDollars, or both");
  }
  return json(await pd.setReviewAgent(change));
}

/** The most submissions one `review agent withdrawn` marks. */
const MAX_WITHDRAWN = 100;

/**
 * Marks the maintainer's declines of the submissions named as
 * withdrawn, judging nothing of their content, so the agent's agreement
 * leaves them out: for declines made before `decline --withdrawn` was.
 */
async function withdrawnRoute(env: Env, request: Request): Promise<Response> {
  if (request.method !== "POST") {
    throw new HttpError(405, "mark declines withdrawn with POST");
  }
  const body = (await request.json().catch(() => null)) as {
    galleryIds?: unknown;
  } | null;
  const ids = body?.galleryIds;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > MAX_WITHDRAWN ||
    !ids.every((id) => typeof id === "string" && /^[\w-]{1,64}$/.test(id))
  ) {
    throw new HttpError(400, `galleryIds: 1 to ${MAX_WITHDRAWN} gallery ids`);
  }
  return json({
    marked: await publicDomain(env).reviewWithdrawn(ids as string[]),
  });
}

/** What `review list` shows of the agent's latest verdict on each. */
function agentSummary(v: Verdict.Val) {
  return {
    recommendation: v.verdict?.recommendation ?? null,
    confidence: v.verdict?.confidence ?? null,
    decision: v.decision,
    applied: v.applied,
    flagged: (v.verdict?.items ?? [])
      .filter((i) => i.finding !== "clear")
      .map((i) => `${i.policy}${i.finding === "violation" ? "!" : ""}`),
    urgent: v.verdict?.urgent === true,
    injection: v.verdict?.injection_suspected === true,
    failure: v.failure,
  };
}

const IMPORT_PATH = "/review/import";
const SHELVE_PATH = "/review/shelve";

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
  // Who decides it, so the maintainer is told whether to approve it
  // or to wait for the agent's verdict.
  const agent = await publicDomain(env).reviewAgent();
  const review: Reviewing = { mode: agent.mode, agent: agent.configured };
  return "plan" in imported
    ? json({ ...imported.plan, review })
    : json({ ...imported.submission, review }, 201);
}

const ASSETS_PREFIX = "/review/assets";

/** The most stories one backfill request asks. */
const BACKFILL_BATCH = 100;

/** A Durable Object id, as Cloudflare's API lists a namespace's objects. */
const OBJECT_ID = /^[0-9a-f]{64}$/;

/**
 * The asset registry, for the maintainer (asset/asset.ts): its counts;
 * the backfill, which has each story made before the registry say what
 * it holds, by its object's id as Cloudflare's API lists them; and the
 * seal, run only once the backfill reached every story, after which no
 * asset is legacy and each that no story holds is deleted.
 */
async function assetsRoute(
  env: Env,
  request: Request,
  path: string,
): Promise<Response> {
  if (path === ASSETS_PREFIX) {
    if (request.method !== "GET") {
      throw new HttpError(405, "read the registry with GET");
    }
    return json(await AssetClient.assetStatus(env));
  }
  if (request.method !== "POST") {
    throw new HttpError(405, "change the registry with POST");
  }
  if (path === `${ASSETS_PREFIX}/backfill`) {
    const body = (await request.json().catch(() => null)) as {
      objects?: unknown;
    } | null;
    const objects = body?.objects;
    if (
      !Array.isArray(objects) ||
      objects.length > BACKFILL_BATCH ||
      !objects.every((o) => typeof o === "string" && OBJECT_ID.test(o))
    ) {
      throw new HttpError(
        400,
        `objects: at most ${BACKFILL_BATCH} StoryDomain object ids`,
      );
    }
    const held = [];
    for (const object of objects as string[]) {
      const stub = env.StoryDomain.get(env.StoryDomain.idFromString(object));
      try {
        held.push({ object, keys: await stub.holdAll() });
      } catch (err) {
        held.push({ object, error: String(err) });
      }
    }
    return json(held);
  }
  if (path === `${ASSETS_PREFIX}/seal`) {
    return json(await AssetClient.sealAssets(env));
  }
  throw new HttpError(404, "no such review path");
}

/** A request's body as text, refused past `limit` bytes as it arrives. */
async function boundedText(request: Request, limit: number): Promise<string> {
  if (request.body === null) {
    return "";
  }
  const reader = (request.body as ReadableStream<Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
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

const MINUTES_PATH = /^\/review\/minutes\/([0-9a-f]{32})$/;

/**
 * A person's voice minutes, read by the maintainer, and minutes given
 * by hand: the one way besides Stripe's verified payments that minutes
 * are added (vizmode-auth's credits/).
 */
async function minutesRoute(
  env: Env,
  request: Request,
  personId: string,
): Promise<Response> {
  if (request.method === "GET") {
    return json(await env.AUTH.creditsOf(personId));
  }
  if (request.method !== "POST") {
    throw new HttpError(405, "read minutes with GET, give them with POST");
  }
  const body = (await request.json().catch(() => null)) as {
    grant?: unknown;
    note?: unknown;
  } | null;
  const grant = body?.grant;
  if (typeof grant !== "number" || !Number.isInteger(grant) || grant < 1) {
    throw new HttpError(400, "grant: a whole number of minutes, from 1");
  }
  const note = typeof body?.note === "string" ? body.note : null;
  return json(await env.AUTH.grantMinutes(personId, grant, note));
}

const FEEDBACK_PREFIX = "/review/feedback";

const FEEDBACK_PATH = /^\/review\/feedback\/([^/]+)(?:\/(acknowledge|clear))?$/;

/** The largest body a feedback route reads: a disposition is a few lines. */
const FEEDBACK_BODY = 8 * 1024;

/** The longest R2 cursor the backfill carries back. */
const MAX_R2_CURSOR = 1024;

/**
 * Triage of the feedback Claude files (feedback-ops.ts, in the
 * PublicDomain): its lists, one report, its steps, and the backfill.
 */
async function feedbackRoute(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  const pd = publicDomain(env);
  const path = url.pathname;
  if (path === FEEDBACK_PREFIX) {
    if (request.method !== "GET") {
      throw new HttpError(405, "list reports with GET");
    }
    const state = url.searchParams.get("state") ?? "new";
    if (!Feedback.LISTED.includes(state as Feedback.State)) {
      throw new HttpError(400, `state: one of ${Feedback.LISTED.join(", ")}`);
    }
    return json(
      await pd.feedbackReports(state as Feedback.State, pageAsk(url)),
    );
  }
  if (path === `${FEEDBACK_PREFIX}/dispositions`) {
    if (request.method !== "GET") {
      throw new HttpError(405, "list dispositions with GET");
    }
    return json(await pd.feedbackDispositions(pageAsk(url)));
  }
  if (path === `${FEEDBACK_PREFIX}/backfill`) {
    if (request.method !== "POST") {
      throw new HttpError(405, "run the backfill with POST");
    }
    const body = await feedbackBody(request);
    const phase = body["phase"] ?? "reports";
    const cursor = body["cursor"] ?? null;
    if (
      (phase !== "reports" && phase !== "records") ||
      (cursor !== null &&
        (typeof cursor !== "string" ||
          cursor === "" ||
          cursor.length > MAX_R2_CURSOR))
    ) {
      throw new HttpError(
        400,
        'phase: "reports" or "records"; cursor: the one the last call answered',
      );
    }
    const step: Feedback.BackfillStep =
      typeof cursor === "string" ? { phase, cursor } : { phase };
    return json(await pd.backfillFeedback(step));
  }
  const m = FEEDBACK_PATH.exec(path);
  if (m === null) {
    throw new HttpError(404, "no such review path");
  }
  const reportId = decoded(m[1]!);
  if (!Feedback.isReportId(reportId)) {
    return json({ ok: false, error: "there is no such report" }, 404);
  }
  const action = m[2];
  if (action === undefined) {
    if (request.method !== "GET") {
      throw new HttpError(405, "read a report with GET");
    }
    const view = await pd.feedbackReport(reportId);
    return view === null
      ? json({ ok: false, id: reportId, error: "there is no such report" }, 404)
      : json(view);
  }
  if (request.method !== "POST") {
    throw new HttpError(405, `${action} with POST`);
  }
  if (action === "acknowledge") {
    return outcome(await pd.acknowledgeFeedback(reportId));
  }
  const body = await feedbackBody(request);
  const how = dispositionOf(body);
  const resolve = body["resolve"];
  if (resolve !== undefined && typeof resolve !== "boolean") {
    throw new HttpError(400, "resolve: true or false");
  }
  if (how.disposition === "escalated" && resolve === true) {
    throw new HttpError(400, "resolve goes with a final issue or dismissed");
  }
  return outcome(await pd.clearFeedback(reportId, how, resolve === true));
}

/** The disposition a clear asks for, or a 400 saying what is wrong. */
function dispositionOf(body: Record<string, unknown>): Feedback.Disposition {
  const disposition = body["disposition"];
  const note = disposition === "issue" ? body["issue"] : body["reason"];
  if (
    (disposition !== "issue" &&
      disposition !== "dismissed" &&
      disposition !== "escalated") ||
    typeof note !== "string"
  ) {
    throw new HttpError(
      400,
      'disposition: "issue" with "issue", its URL, or "dismissed" or "escalated" with "reason"',
    );
  }
  const how: Feedback.Disposition =
    disposition === "issue"
      ? { disposition, issue: note }
      : { disposition, reason: note };
  const problem = Feedback.dispositionProblem(how);
  if (problem !== undefined) {
    throw new HttpError(400, problem);
  }
  return how;
}

/** A step's outcome: 200 if taken, 409 if past it, 404 if no report. */
function outcome(o: Feedback.Outcome): Response {
  return json(o, o.ok ? 200 : o.state === undefined ? 404 : 409);
}

/** A feedback route's JSON body: an object, at most FEEDBACK_BODY bytes. */
async function feedbackBody(
  request: Request,
): Promise<Record<string, unknown>> {
  const text = await boundedText(request, FEEDBACK_BODY);
  let value: unknown;
  try {
    value = text === "" ? {} : JSON.parse(text);
  } catch {
    throw new HttpError(400, "the body is not JSON");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "the body is a JSON object");
  }
  return value as Record<string, unknown>;
}

/** A list's cursor and limit, as its query gives them. */
function pageAsk(url: URL): { cursor?: string; limit?: number } {
  const cursor = url.searchParams.get("cursor");
  const limit = Number(url.searchParams.get("limit") ?? Number.NaN);
  return {
    ...(cursor === null ? {} : { cursor }),
    ...(Number.isFinite(limit) ? { limit } : {}),
  };
}

/** A path segment, percent-decoded; "" when it cannot be. */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
}

/** Answers a request under /review/, for the maintainer alone. */
/** The read model's routes: where it stands, its backfill, its verification. */
const READS_PATH = "/review/reads";

/**
 * The read model (reads/, mirror/), for the maintainer: GET answers
 * what waits in the PublicDomain's outbox; POST backfill and verify
 * each take one step, {"side": "writer" | "read-model", "cursor"},
 * and answer the step's keys, the next cursor (null at the end), what
 * still waits, and, verifying, every difference found.
 */
async function readsRoute(
  env: Env,
  request: Request,
  path: string,
): Promise<Response> {
  const pd = publicDomain(env);
  if (path === READS_PATH) {
    if (request.method !== "GET") {
      throw new HttpError(405, "read where the read model stands with GET");
    }
    return json(await pd.mirrorStatus());
  }
  const step = /^\/review\/reads\/(backfill|verify)$/.exec(path)?.[1];
  if (step === undefined) {
    throw new HttpError(404, "no such review path");
  }
  if (request.method !== "POST") {
    throw new HttpError(405, `take a step of the ${step} with POST`);
  }
  const body = (await request.json().catch(() => null)) as {
    side?: unknown;
    cursor?: unknown;
  } | null;
  const side = body?.side;
  const cursor = body?.cursor ?? "";
  if (
    (side !== "writer" && side !== "read-model") ||
    typeof cursor !== "string" ||
    cursor.length > 400
  ) {
    throw new HttpError(
      400,
      'a step names its side, "writer" or "read-model", and a cursor',
    );
  }
  return json(
    step === "backfill"
      ? await pd.mirrorBackfill(side, cursor)
      : await pd.mirrorVerify(side, cursor),
  );
}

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
  if (url.pathname === SHELVE_PATH) {
    if (request.method !== "POST") {
      throw new HttpError(405, "shelve with POST");
    }
    const body = (await request.json().catch(() => null)) as {
      id?: unknown;
      category?: unknown;
      dryRun?: unknown;
    } | null;
    const done = await shelve(
      env,
      body?.id,
      body?.category,
      body?.dryRun === true,
    );
    return done.ok
      ? Response.json({ moved: done.moved })
      : Response.json({ error: done.error }, { status: done.status });
  }
  if (
    url.pathname === FEEDBACK_PREFIX ||
    url.pathname.startsWith(`${FEEDBACK_PREFIX}/`)
  ) {
    return feedbackRoute(env, request, url);
  }
  if (url.pathname.startsWith(ASSETS_PREFIX)) {
    return assetsRoute(env, request, url.pathname);
  }
  if (
    url.pathname === READS_PATH ||
    url.pathname.startsWith(`${READS_PATH}/`)
  ) {
    return readsRoute(env, request, url.pathname);
  }
  if (
    url.pathname === AUDIT_PATH ||
    url.pathname.startsWith(`${AUDIT_PATH}/`)
  ) {
    return auditRoute(env, request, url);
  }
  if (
    url.pathname === STATS_PATH ||
    url.pathname.startsWith(`${STATS_PATH}/`)
  ) {
    return statsRoute(env, request, url);
  }
  if (
    url.pathname === POSTERS_PATH ||
    url.pathname.startsWith(`${POSTERS_PATH}/`)
  ) {
    return postersRoute(env, request, url);
  }
  if (url.pathname === AGENT_PATH) {
    return agentRoute(env, request);
  }
  if (url.pathname === `${AGENT_PATH}/disagreements`) {
    if (request.method !== "GET") {
      throw new HttpError(405, "read disagreements with GET");
    }
    return json({
      disagreements: await publicDomain(env).reviewDisagreements(),
    });
  }
  if (url.pathname === `${AGENT_PATH}/withdrawn`) {
    return withdrawnRoute(env, request);
  }
  if (
    url.pathname === SERIES_PATH ||
    url.pathname.startsWith(`${SERIES_PATH}/`)
  ) {
    return seriesRoute(env, request, url);
  }
  if (
    url.pathname === ISSUERS_PATH ||
    url.pathname.startsWith(`${ISSUERS_PATH}/`)
  ) {
    return issuersRoute(env, request, url);
  }
  if (
    url.pathname === PROMO_PATH ||
    url.pathname.startsWith(`${PROMO_PATH}/`)
  ) {
    return promoRoute(env, request, url);
  }
  if (
    url.pathname === MEMBERS_PATH ||
    url.pathname.startsWith(`${MEMBERS_PATH}/`)
  ) {
    return membersRoute(env, request, url);
  }
  const minutes = MINUTES_PATH.exec(url.pathname);
  if (minutes !== null) {
    return minutesRoute(env, request, minutes[1]!);
  }
  const m = PATH.exec(url.pathname);
  if (m === null) {
    throw new HttpError(404, "no such review path");
  }
  const [, galleryId, part, frame] = m;
  const pd = publicDomain(env);
  if (galleryId === undefined) {
    if (request.method !== "GET") {
      throw new HttpError(405, "list submissions with GET");
    }
    const state = url.searchParams.get("state") ?? "in-review";
    if (!STATES.includes(state as Publication.State)) {
      throw new HttpError(400, `state: one of ${STATES.join(", ")}`);
    }
    const cursor = url.searchParams.get("cursor");
    const limit = Number(url.searchParams.get("limit") ?? Number.NaN);
    const page = (await pd.submissions(state as Publication.State, {
      ...(cursor === null ? {} : { cursor }),
      ...(Number.isFinite(limit) ? { limit } : {}),
    })) as SubmissionPage;
    const found = (await pd.reviewLatest(
      page.submissions.map((s) => s.galleryId),
    )) as { latest: Verdict.Val[]; urgent: Verdict.Val[] };
    const latest = new Map(found.latest.map((v) => [v.galleryId, v]));
    return json({
      ...page,
      submissions: page.submissions.map((s) => {
        const v = latest.get(s.galleryId);
        return { ...s, agent: v === undefined ? null : agentSummary(v) };
      }),
      urgent: found.urgent.map((v) => ({
        galleryId: v.galleryId,
        decidedAt: new Date(v.decidedAt).toISOString(),
      })),
    });
  }
  if (!isPublicId(galleryId)) {
    throw new HttpError(404, "no such submission");
  }
  if (part === "/rerun") {
    if (request.method !== "POST") {
      throw new HttpError(405, "rerun with POST");
    }
    if (!agentConfigured(env) || env.REVIEW_WORKFLOW === undefined) {
      throw new HttpError(409, "the review agent is not running here");
    }
    const task = await pd.reviewRerun(galleryId);
    if (task === null) {
      throw new HttpError(404, "no such submission");
    }
    return json(task, 202);
  }
  if (part === "/verdicts") {
    const verdicts = (await pd.reviewVerdicts(galleryId)) as Verdict.Val[];
    const agent = verdicts.find((v) => v.source === "agent");
    const pictures =
      agent === undefined
        ? []
        : ((await VerdictR2.getPictures(
            env.media,
            agent.storyId,
            agent.revision,
          )) ?? []);
    return json({ verdicts, pictures });
  }
  if (frame !== undefined) {
    const verdicts = (await pd.reviewVerdicts(galleryId)) as Verdict.Val[];
    const agent = verdicts.find((v) => v.source === "agent");
    const served =
      agent === undefined
        ? null
        : await VerdictR2.servePicture(
            env.media,
            agent.storyId,
            agent.revision,
            Number(frame),
          );
    if (served === null) {
      throw new HttpError(404, "no such picture");
    }
    return served;
  }
  if (request.method === "POST" && part === undefined) {
    const body = (await request.json().catch(() => null)) as {
      decision?: unknown;
      reason?: unknown;
      target?: unknown;
      withdrawn?: unknown;
    } | null;
    const decision = body?.decision;
    if (!DECISIONS.includes(decision as Publication.Decision)) {
      throw new HttpError(400, `decision: one of ${DECISIONS.join(", ")}`);
    }
    // A decline that judges nothing of the content, as a duplicate's.
    const withdrawn = body?.withdrawn === true;
    if (withdrawn && decision !== "decline") {
      throw new HttpError(400, "withdrawn: only a decline is withdrawn");
    }
    const reason = typeof body?.reason === "string" ? body.reason : null;
    // A series' page names no story: its decision is the series'
    // (review-series.ts), on the series itself with target "story".
    if ((await pd.submission(galleryId)) === null) {
      const series = await decideSeries(
        env,
        galleryId,
        decision as Publication.Decision,
        reason,
        body?.target === "story",
      );
      if (series !== null) {
        return series;
      }
    }
    const decided = (await pd.decide(
      galleryId,
      decision as Publication.Decision,
      reason,
      targetOf(body?.target),
      withdrawn,
    )) as Decided;
    if (!decided.ok) {
      throw new HttpError(decided.status, decided.error);
    }
    // A version a change replaced, or a change gone with its story.
    for (const revision of decided.superseded) {
      await PublicationR2.deleteSnapshot(
        env.media,
        { storyId: decided.submission.storyId },
        revision,
      );
    }
    return json(decided.submission);
  }
  if (request.method !== "GET") {
    throw new HttpError(405, "decide with POST, read with GET");
  }
  const found = (await pd.submission(
    galleryId,
    targetOf(url.searchParams.get("target") ?? undefined),
  )) as Submission | null;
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
