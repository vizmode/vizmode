/**
 * Where an explainer's scene_feedback reports go: R2, for VizMode's
 * developers, who list them with `pnpm --filter @vizmode/mcp feedback`
 * (scripts/feedback.ts). Workers Logs alone kept a report seven days,
 * and wrangler cannot query past logs.
 */

import type { FeedbackSink, SessionRecord } from "@vizmode/core/hosted";
import type * as Story from "../story/story.ts";
import type * as Feedback from "./feedback.ts";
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
      try {
        await FeedbackR2.putFeedback(context.env.media, report);
        return {
          where: "for VizMode's developers, who read every report",
          reachesDevelopers: true,
        };
      } catch (err) {
        console.error(err);
        // Said as it is: the log line above is all that holds it.
        return {
          where:
            "only in the service's log, which VizMode's developers can read for seven days: storing it failed",
          reachesDevelopers: true,
        };
      }
    },
  };
}

export type { FeedbackContextAccess as ContextAccess };
