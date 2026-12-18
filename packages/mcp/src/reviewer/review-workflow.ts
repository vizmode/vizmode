/**
 * The gallery's review agent, as a Workflow: one instance per revision
 * a story is submitted at (verdict.ts's instanceIdOf), made by the
 * PublicDomain's sweep. A Workflow rather than a Queue because it keeps
 * each step's result: a retry after the model has answered never asks,
 * or pays, again.
 *
 * 1. load: the submission, if it is still in review at this revision;
 *    its frozen content, and the input document (core's review.ts),
 *    kept in R2; its digest, and an earlier verdict for exactly that
 *    input to reuse.
 * 2. gate: the mode, the person's daily cap, the monthly ceiling. Past
 *    the cap, it waits until the person's next day and asks again,
 *    while the submission is still in review at this revision.
 * 3. render: the pictures, drawn in the engine and raster isolates from
 *    the frozen content, kept in R2 for the maintainer.
 * 4. ask: the model, through the Reviewer (reviewer-anthropic.ts).
 * 5. decide: recorded, spend settled, and the decision applied as the
 *    mode allows, in one step of the PublicDomain, only if the
 *    submission is still that revision in review.
 *
 * Any step's final failure, and the gate's refusal (the daily cap's
 * only after CAP_WAITS days), is recorded as a hold: failure holds,
 * never approves.
 */

import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { resolveVoice } from "@vizmode/core/hosted";
import type { ReviewInput } from "@vizmode/core/review";
import { REVIEW_FRAME, drawReview, reviewInput } from "@vizmode/core/review";
import { STANDARDS_VERSION } from "@vizmode/core/standards";
import type { Env } from "../cloudflare.ts";
import {
  CPU_MS,
  IsolateRasterizer,
  IsolateReviewer,
  engine,
} from "../engine/isolates.ts";
import * as MediaR2 from "../media/media-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import { canonicalJson, digestOf } from "../util/digest.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Verdict from "../verdict/verdict.ts";
import { DAY_TURNED } from "../verdict/verdict.ts";
import type { Begun, Gate, Settle, Settled } from "../verdict/verdict-ops.ts";
import type { PictureRef } from "../verdict/verdict-r2.ts";
import * as VerdictR2 from "../verdict/verdict-r2.ts";
import type {
  AutomaticHold,
  FailureKind,
  ReviewOutcome,
  Reviewer,
} from "./reviewer.ts";
import {
  PROMPT_VERSION,
  RefusedRequest,
  SERIES_FIRST_TURN,
} from "./reviewer.ts";
import { effortOf, fixture, modelOf } from "./reviewer-env.ts";
import { FixtureReviewer } from "./reviewer-fixture.ts";

/**
 * What the agent reads of a series: its title and description, its
 * shelf, and for context each of its published stories' titles, each a
 * chapter's one line, in order. Those stories were reviewed as
 * themselves; the first turn (SERIES_FIRST_TURN) says only the series'
 * own words are judged.
 */
export function seriesInput(begun: Begun): ReviewInput {
  return {
    title: begun.title,
    description: begun.description,
    category: begun.category,
    audience: "general",
    credit: null,
    license: null,
    forkedFrom: null,
    chapters: (begun.stories ?? []).map((title, i) => ({
      chapter: i + 1,
      lines: [{ text: title }],
      screen: [],
    })),
    pronounce: {},
    sources: [],
    componentStrings: [],
    pictures: [],
  };
}

/** How long the ask step waits before asking again, unless the tests say. */
const RETRY_MS = 30_000;

/**
 * How many of the person's days a review past their daily cap waits
 * for room before it is held for the maintainer, as every other gate's
 * refusal is.
 */
const CAP_WAITS = 7;

/** The least a step may wait for an event, in ms: a second. */
const WAIT_MIN_MS = 1000;

/**
 * How long a review past the daily cap waits for the person's next day:
 * from when the gate was asked until the day turns, on the clock that
 * counts the days, and at least the second a Workflow's wait must be
 * (a turn less than a second off waits that much past it). A gate kept
 * from before it recorded when it was asked waits from now.
 */
function untilTurn(gate: {
  readonly retryAt: number;
  readonly at?: number;
}): number {
  const ms = gate.retryAt - (gate.at ?? Date.now());
  return Math.max(WAIT_MIN_MS, ms);
}

/**
 * The digest of exactly what the agent is sent: the input document,
 * the content's own digest (which the pictures are drawn from), the
 * picture sizes, the standards, the prompt, the model and its effort.
 */
export async function reviewDigest(
  input: ReviewInput,
  revision: string,
  model: string,
  effort: string,
): Promise<string> {
  return digestOf(
    canonicalJson({
      input,
      revision,
      frames: REVIEW_FRAME,
      standards: STANDARDS_VERSION,
      prompt: PROMPT_VERSION,
      model,
      effort,
    }),
  );
}

/** The reviewer the configuration names, or null where none runs. */
function reviewerOf(env: Env): Reviewer | null {
  if (fixture(env)) {
    return new FixtureReviewer();
  }
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (apiKey === undefined || apiKey === "") {
    return null;
  }
  return new IsolateReviewer(
    env.LOADER,
    { apiKey, model: modelOf(env), effort: effortOf(env) },
    // The tests' guard is on this Worker's fetch, which an isolate does
    // not call, so under it the isolate has no network at all.
    env.VIZMODE_NO_NETWORK === undefined ? {} : { outbound: null },
  );
}

interface Loaded {
  readonly studioId: string;
  readonly digest: string;
  readonly model: string;
  readonly reused: ReviewOutcome | null;
}

/**
 * Deletes what review kept of a story or series that is gone: deleting
 * it deleted what was there then, but a review still running writes
 * its pictures and the agent's answer after, which nothing would ever
 * delete or read.
 */
async function forgetGone(env: Env, storyId: string): Promise<void> {
  await VerdictR2.deleteReviews(env.media, storyId);
}

/** What a step that failed for good comes to, as a hold's record. */
function failureOf(err: unknown): { kind: FailureKind; error: string } {
  const message = err instanceof Error ? err.message : String(err);
  return { kind: "api", error: message.slice(0, 500) };
}

export class ReviewWorkflow extends WorkflowEntrypoint<
  Env,
  Verdict.TaskParams
> {
  override async run(
    event: Readonly<WorkflowEvent<Verdict.TaskParams>>,
    step: WorkflowStep,
  ): Promise<string> {
    guardNetwork(this.env);
    const p = event.payload;
    const env = this.env;
    const pd = publicDomain(env);
    const instanceId = event.instanceId;
    const model = modelOf(env);
    let loaded: Loaded | null = null;
    let reserved = 0;
    let pictures = 0;
    let holds: AutomaticHold[] = [];
    const settle = (
      s: Omit<
        Settle,
        | "params"
        | "instanceId"
        | "studioId"
        | "model"
        | "digest"
        | "reservedMicros"
        | "pictures"
        | "holds"
      >,
    ) =>
      step.do("decide", async () => {
        const settled = (await pd.reviewSettle({
          params: p,
          instanceId,
          studioId: loaded!.studioId,
          digest: loaded!.digest,
          model: loaded!.model,
          reservedMicros: reserved,
          pictures,
          holds,
          ...s,
        })) as Settled;
        for (const revision of settled.superseded) {
          await PublicationR2.deleteSnapshot(
            env.media,
            { storyId: p.storyId },
            revision,
          );
        }
        const v = settled.verdict;
        if (v === null) {
          await forgetGone(env, p.storyId);
          return "the story is gone";
        }
        return `${v.decision}${v.applied ? "" : " (not applied)"}`;
      });
    try {
      loaded = await step.do("load", async (): Promise<Loaded | null> => {
        const begun = (await pd.reviewBegin(p)) as Begun | null;
        if (begun === null) {
          return null;
        }
        if (p.target === "series") {
          // A series' words alone, as text: nothing is drawn.
          const input = seriesInput(begun);
          await VerdictR2.putInput(env.media, p.storyId, p.revision, input);
          const digest = await reviewDigest(
            input,
            p.revision,
            model,
            effortOf(env),
          );
          const reused = p.rerun
            ? null
            : ((await pd.reviewReusable(digest)) as ReviewOutcome | null);
          return { studioId: begun.studioId, digest, model, reused };
        }
        const ref = { storyId: p.storyId };
        const [content, form] = await Promise.all([
          PublicationR2.getContent(env.media, ref, p.revision),
          PublicationR2.getPublicStory(env.media, ref, p.revision),
        ]);
        if (content === null) {
          throw new NonRetryableError("the submission's content is gone");
        }
        const input = reviewInput(
          content,
          {
            title: begun.title,
            description: begun.description,
            category: begun.category,
            audience: begun.audience,
            credit: begun.credit,
            license: begun.license,
            sources: begun.sources,
            forkedFrom: begun.forkedFrom,
            pronounce: form?.pronounce ?? {},
          },
          // What the story's voice is sent, as it takes a pronunciation.
          resolveVoice(form?.voice, undefined, (line) =>
            console.log(`review ${p.storyId}: ${line}`),
          ).pronunciation,
        );
        await VerdictR2.putInput(env.media, p.storyId, p.revision, input);
        const digest = await reviewDigest(
          input,
          p.revision,
          model,
          effortOf(env),
        );
        const reused = p.rerun
          ? null
          : ((await pd.reviewReusable(digest)) as ReviewOutcome | null);
        return { studioId: begun.studioId, digest, model, reused };
      });
      /** Ends a review whose submission is no longer in review. */
      const gone = async (name: string) => {
        await step.do(name, async () => {
          await pd.reviewEnded(p.storyId, instanceId);
          return "ended";
        });
        return "no longer in review at this revision";
      };
      if (loaded === null) {
        return await gone("end");
      }
      if (loaded.reused !== null) {
        return await settle({
          outcome: loaded.reused,
          failure: null,
          reused: true,
        });
      }
      const askGate = (name: string) =>
        step.do(
          name,
          async () =>
            (await pd.reviewGate({
              studioId: loaded!.studioId,
              model,
              rerun: p.rerun,
            })) as Gate,
        );
      let gate = await askGate("gate");
      // Past the person's daily cap, it waits for their next day, in
      // review all the while, and asks again if it still is.
      for (
        let day = 1;
        !gate.go && gate.why === "daily-cap" && day <= CAP_WAITS;
        day++
      ) {
        // The wait times out as the day turns, and waitForEvent throws
        // when it times out: that is the turn, not a failure. A test
        // that turns the day on its own clock sends DAY_TURNED instead,
        // and is not kept waiting for the wall clock's. Either way the
        // gate is asked again, and decides.
        try {
          await step.waitForEvent(`wait for day ${day}`, {
            type: DAY_TURNED,
            timeout: untilTurn(gate),
          });
        } catch {
          // The day turned.
        }
        const still = await step.do(
          `still in review on day ${day}`,
          async () => (await pd.reviewBegin(p)) !== null,
        );
        if (!still) {
          return await gone(`end on day ${day}`);
        }
        gate = await askGate(`gate on day ${day}`);
      }
      if (!gate.go) {
        return await settle({
          outcome: null,
          failure: { kind: "over-budget", error: `not asked: ${gate.why}` },
          reused: false,
        });
      }
      reserved = gate.reservedMicros;
      const drawn = await step.do(
        "render",
        {
          retries: { limit: 3, delay: "10 seconds", backoff: "exponential" },
          timeout: "5 minutes",
        },
        async () => {
          if (p.target === "series") {
            await VerdictR2.putPictures(env.media, p.storyId, p.revision, []);
            return { count: 0, holds: [] as AutomaticHold[] };
          }
          const ref = { storyId: p.storyId };
          const content = await PublicationR2.getContent(
            env.media,
            ref,
            p.revision,
          );
          if (content === null) {
            throw new NonRetryableError("the submission's content is gone");
          }
          const versions = Object.fromEntries(
            content.libraries.map((v) => [v.version, v.compiled]),
          );
          // An isolate of the submission's own, as a story's is its
          // person's (isolates.ts's engine).
          const rpc = await engine(
            env.LOADER,
            versions,
            undefined,
            `review-${p.storyId}`,
            CPU_MS.engine,
          );
          const raster = new IsolateRasterizer(env.LOADER);
          const poster = await PublicationR2.getPoster(
            env.media,
            ref,
            p.revision,
          );
          const out = await drawReview(content, poster, {
            draw: (job) => rpc.call("draw", job),
            png: (svg) => raster.png(svg),
            asset: (key) => MediaR2.getAsset(env.media, key),
          });
          const refs: PictureRef[] = [];
          for (const [n, pic] of out.pictures.entries()) {
            await VerdictR2.putPicture(
              env.media,
              p.storyId,
              p.revision,
              n,
              pic.png,
            );
            refs.push({
              n,
              kind: pic.kind,
              chapter: pic.chapter,
              label: pic.label,
              width: pic.width,
              height: pic.height,
            });
          }
          await VerdictR2.putPictures(env.media, p.storyId, p.revision, refs);
          return { count: refs.length, holds: out.holds };
        },
      );
      pictures = drawn.count;
      holds = drawn.holds;
      const retryMs = Number(env.VIZMODE_REVIEW_RETRY_MS ?? RETRY_MS);
      const outcome = await step.do(
        "ask",
        {
          retries: {
            limit: 1,
            delay: Number.isFinite(retryMs) ? retryMs : RETRY_MS,
            backoff: "constant",
          },
          timeout: "10 minutes",
        },
        async (): Promise<ReviewOutcome> => {
          const reviewer = reviewerOf(env);
          if (reviewer === null) {
            throw new NonRetryableError("the review agent has no API key");
          }
          const input = await VerdictR2.getInput(
            env.media,
            p.storyId,
            p.revision,
          );
          const refs = await VerdictR2.getPictures(
            env.media,
            p.storyId,
            p.revision,
          );
          if (input === null || refs === null) {
            throw new Error("the review's input is not kept yet");
          }
          const pngs = [];
          for (const r of refs) {
            const png = await VerdictR2.getPicture(
              env.media,
              p.storyId,
              p.revision,
              r.n,
            );
            if (png === null) {
              throw new Error(`picture ${r.n} is not kept`);
            }
            pngs.push({ label: r.label, png });
          }
          let result: ReviewOutcome;
          try {
            result = await reviewer.review({
              input,
              pictures: pngs,
              ...(p.target === "series"
                ? { firstTurn: SERIES_FIRST_TURN }
                : {}),
            });
          } catch (err) {
            // It fails the same way again: hold now rather than retry.
            if (err instanceof RefusedRequest) {
              throw new NonRetryableError(err.message.slice(0, 500));
            }
            throw err;
          }
          await VerdictR2.putOutcome(env.media, p.storyId, p.revision, result);
          return result;
        },
      );
      return await settle({ outcome, failure: null, reused: false });
    } catch (err) {
      return await step.do("hold on failure", async () => {
        const settled = (await pd.reviewSettle({
          params: p,
          instanceId,
          studioId: loaded?.studioId ?? null,
          digest: loaded?.digest ?? null,
          model: loaded?.model ?? model,
          reservedMicros: reserved,
          pictures,
          holds,
          outcome: null,
          failure: failureOf(err),
          reused: false,
        })) as Settled;
        if (settled.verdict === null) {
          await forgetGone(env, p.storyId);
        }
        return `${settled.verdict?.decision ?? "nothing"} after a failure`;
      });
    }
  }
}
