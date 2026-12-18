/**
 * The reviewer isolate: the review agent's call to Claude
 * (reviewer-anthropic.ts) with Anthropic's SDK, whose 1.2 MB only a
 * review needs. Loaded when a story is reviewed, it costs every other
 * start of the Worker nothing (notebooks/ci.md, "the Worker's startup").
 * It is the one isolate with a network, to reach Anthropic's API, and it
 * runs no one's code but VizMode's.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import Anthropic from "@anthropic-ai/sdk";
import type { ReviewAnswer, ReviewRequest } from "./reviewer.ts";
import type { AnthropicReviewerOptions } from "./reviewer-anthropic.ts";
import { AnthropicReviewer } from "./reviewer-anthropic.ts";

export default class ReviewerIsolate extends WorkerEntrypoint {
  /**
   * The key comes with each call: an isolate outlives a deploy's
   * secrets, so one made with a key would go on using it once changed.
   */
  async review(
    options: Pick<AnthropicReviewerOptions, "apiKey" | "model" | "effort">,
    request: ReviewRequest,
  ): Promise<ReviewAnswer> {
    try {
      return { outcome: await new AnthropicReviewer(options).review(request) };
    } catch (err) {
      // An error keeps its message over RPC but not its class, so one
      // the API would give again is answered rather than thrown.
      if (
        err instanceof Anthropic.BadRequestError ||
        err instanceof Anthropic.AuthenticationError ||
        err instanceof Anthropic.PermissionDeniedError ||
        err instanceof Anthropic.NotFoundError
      ) {
        return { refused: err.message };
      }
      throw err;
    }
  }
}
