/**
 * The Worker's bindings, by hand rather than generated, and named
 * rather than global, so that another Worker binding this one's Durable
 * Objects can import the type without a collision.
 */

import type { AuthRpc } from "@vizmode/auth/service";
import type { AssetDomain } from "./asset/asset-domain.ts";
import type { PublicDomain } from "./public/public-domain.ts";
import type { StoryDomain } from "./story/story-domain.ts";
import type { StudioDomain } from "./studio/studio-domain.ts";

export interface Env {
  /**
   * vizmode-auth's RPC, over a service binding: tokens checked for this
   * resource, viewers' sessions, and sign-in handed to a viewer.
   */
  readonly AUTH: Service<AuthRpc>;
  /** MCP calls per person; tool calls can be costly engine jobs. */
  readonly MCP_LIMIT: RateLimit;
  /** Viewer sign-in callbacks per address. */
  readonly SIGNIN_LIMIT: RateLimit;
  /** This Worker's origin: the resource tokens are for, MCP at its root. */
  readonly VIZMODE_ORIGIN: string;
  /**
   * The web app's origin, vizmode.ai, where people see their stories:
   * every viewer, share and export link points there, and this host
   * sends the viewer's old paths there. In local development, until
   * the app serves the viewer, it is VIZMODE_ORIGIN, and this Worker
   * serves the viewer itself (service.ts).
   */
  readonly VIZMODE_APP_ORIGIN: string;
  /** vizmode-auth's issuer, where a viewer's browser signs in. */
  readonly VIZMODE_ISSUER: string;
  /** One per explainer: its record, viewers and narration. */
  readonly StoryDomain: DurableObjectNamespace<StoryDomain>;
  /** One per person: their explainers, settings and conversations. */
  readonly StudioDomain: DurableObjectNamespace<StudioDomain>;
  /** One for everyone: share links and the gallery (public/). */
  readonly PublicDomain: DurableObjectNamespace<PublicDomain>;
  /**
   * The asset registry, in shards (asset/): which stories hold each
   * asset, so a story is deleted without an asset another plays.
   */
  readonly AssetDomain: DurableObjectNamespace<AssetDomain>;
  /** Loads the engine, rasterizer and compiler isolates. */
  readonly LOADER: WorkerLoader;
  /** The viewer's page and assets, and the fonts (dist/public). */
  readonly ASSETS: Fetcher;
  /** Narration audio and pictures, by content key. */
  readonly media: R2Bucket;
  /** A secret, in `.dev.vars` locally; read here and never sent on. */
  readonly ELEVENLABS_API_KEY?: string;
  /**
   * A secret: the maintainer's token for the gallery's review routes
   * (review/review-api.ts). Unset, or shorter than 32 characters, and
   * the routes do not exist.
   */
  readonly VIZMODE_REVIEW_TOKEN?: string;
  /** "off" silences speech, as VIZMODE_TTS does locally. */
  readonly VIZMODE_TTS?: string;
  readonly VIZMODE_VOICE?: string;
  readonly VIZMODE_MODEL?: string;
  /**
   * Set only by the tests: any fetch to the network fails, and says so
   * in the log, so that a test that would reach it fails (net.ts).
   */
  readonly VIZMODE_NO_NETWORK?: string;
  /**
   * Set only by the tests: how long, in ms, an explainer nothing was
   * made in lies idle before it is discarded, a week otherwise
   * (studio-ops.ts).
   */
  readonly VIZMODE_EMPTY_IDLE_MS?: string;
  /**
   * Set only by the tests, and taken only with VIZMODE_NO_NETWORK: the
   * parts of a readout, and steps after a change is stored, to fail on
   * purpose, comma-separated (core's Host faults).
   */
  readonly VIZMODE_TEST_FAULTS?: string;
  /**
   * Set only by the tests: how often, in ms, the gallery is ranked
   * again and views are counted while votes and views come in, five
   * minutes otherwise (rank/rank-ops.ts).
   */
  readonly VIZMODE_RANK_EVERY_MS?: string;
}
