/**
 * A measuring probe, not part of the service: an isolate that imports
 * what a Durable Object keeping sessions imports, core as a host that
 * evaluates elsewhere loads it (`@vizmode/core/hosted`), beside
 * core.ts, which imports the whole of core. Their memory, side by side,
 * is what widening the seam saved.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import * as core from "@vizmode/core/hosted";

export default class HostedProbe extends WorkerEntrypoint {
  ping(): number {
    return Object.keys(core).length;
  }
}
