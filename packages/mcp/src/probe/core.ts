/**
 * A measuring probe, not part of the service: an isolate that imports
 * the whole of core, as a Durable Object holding a Session would, and
 * makes no shaper. Its memory says what a session's object costs
 * before it evaluates anything, MathJax's code included, since the
 * scene package imports MathJax whether or not it is used.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import * as core from "@vizmode/core";

export default class CoreProbe extends WorkerEntrypoint {
  ping(): number {
    return Object.keys(core).length;
  }
}
