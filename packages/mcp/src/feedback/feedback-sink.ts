/**
 * Where an explainer's scene_feedback reports go: R2, for VizMode's
 * developers, indexed in the PublicDomain for triage, which the
 * maintainer runs with `pnpm --filter @vizmode/mcp review feedback`
 * (feedback-ops.ts, review-api.ts). Workers Logs alone kept a report
 * seven days, and wrangler cannot query past logs.
 */

import type { FeedbackSink, SessionRecord } from "@vizmode/core/hosted";
import { publicDomain } from "../public/public-client.ts";
import type * as Story from "../story/story.ts";
import * as Feedback from "./feedback.ts";
import * as FeedbackR2 from "./feedback-r2.ts";

interface FeedbackContextAccess {
  readonly context: Story.Context;
}

/** What the story knows of a report beyond core's entry. */
export interface FeedbackAbout {
  /** The session's record once it is open, for its title and length. */
  record(): SessionRecord | undefined;
  /** The client's name, if a request into the story said it. */
  client(): string | undefined;
}

/** The sink the explainer's Host gives core (story-ops.ts). */
export function sink(
  access: FeedbackContextAccess,
  about: FeedbackAbout,
): FeedbackSink {
  const { context } = access;
  const kept = {
    where: "for VizMode's developers, who read every report",
    reachesDevelopers: true,
  } as const;
  return {
    record: async (entry) => {
      const record = about.record();
      const client = about.client();
      const report: Feedback.Val = {
        ...entry,
        person: context.entity.studioId,
        beats: record?.beats.length ?? 0,
        ...(client === undefined ? {} : { client }),
        ...(record?.title === undefined ? {} : { title: record.title }),
      };
      // One line still goes to the log, for whoever is tailing it live.
      console.log(`vizmode feedback ${JSON.stringify(report)}`);
      let key: string;
      try {
        key = await FeedbackR2.putFeedback(context.env.media, report);
      } catch (err) {
        console.error(err);
        // Said as it is: the log line above is all that holds it.
        return {
          where:
            "only in the service's log, which VizMode's developers can read for seven days: storing it failed",
          reachesDevelopers: true,
        };
      }
      const reportId = Feedback.reportId(key);
      try {
        if (reportId === undefined) {
          throw new Error(`${key} names no report`);
        }
        await publicDomain(context.env).fileFeedback({
          reportId,
          personId: report.person,
          filedAt: Feedback.filedAtOf(reportId),
        });
      } catch (err) {
        // The report is kept; the backfill indexes whatever R2 holds
        // that the index lacks (FeedbackOps.backfill), so it is triaged
        // once that runs again.
        console.error(`vizmode feedback: ${key} is kept but not indexed`, err);
      }
      return kept;
    },
  };
}

export type { FeedbackContextAccess as ContextAccess };
