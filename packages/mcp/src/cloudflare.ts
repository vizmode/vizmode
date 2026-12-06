/**
 * The Worker's bindings, by hand rather than generated, and named
 * rather than global, so that another Worker binding this one's Durable
 * Objects can import the type without a collision.
 */

import type { StoryDomain } from "./story/story-domain.ts";
import type { StudioDomain } from "./studio/studio-domain.ts";

export interface Env {
  /** One per explainer: its record, viewers and narration. */
  readonly StoryDomain: DurableObjectNamespace<StoryDomain>;
  /** One per person: their explainers, settings and conversations. */
  readonly StudioDomain: DurableObjectNamespace<StudioDomain>;
  /** Loads the engine, rasterizer and compiler isolates. */
  readonly LOADER: WorkerLoader;
  /** The viewer's page and assets, and the fonts (dist/public). */
  readonly ASSETS: Fetcher;
  /** Narration audio and pictures, by content key. */
  readonly media: R2Bucket;
  /** A secret, in `.dev.vars` locally; read here and never sent on. */
  readonly ELEVENLABS_API_KEY?: string;
  /** "off" silences speech, as VIZMODE_TTS does locally. */
  readonly VIZMODE_TTS?: string;
  readonly VIZMODE_VOICE?: string;
  readonly VIZMODE_MODEL?: string;
  /**
   * Set only by the tests: any fetch to the network fails, and says so
   * in the log, so that a test that would reach it fails (net.ts).
   */
  readonly VIZMODE_NO_NETWORK?: string;
}
