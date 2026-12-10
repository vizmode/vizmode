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
import type { TaskParams } from "./verdict/verdict.ts";
import type { VoiceDomain } from "./voice/voice-domain.ts";
export interface Env {
  /**
   * vizmode-auth's RPC, over a service binding: tokens checked for this
   * resource, viewers' sessions, and sign-in handed to a viewer.
   */
  readonly AUTH: Service<AuthRpc>;
  /** MCP calls per person; tool calls can be costly engine jobs. */
  readonly MCP_LIMIT: RateLimit;
  /** The in-chat views' reads per person (service.ts's VIEW_READS). */
  readonly VIEW_LIMIT: RateLimit;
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
  /**
   * One for everyone: the gate every story's speech requests pass
   * (voice/).
   */
  readonly VoiceDomain: DurableObjectNamespace<VoiceDomain>;
  /** Loads the engine, rasterizer and compiler isolates. */
  readonly LOADER: WorkerLoader;
  /** The viewer's page and assets, and the fonts (dist/public). */
  readonly ASSETS: Fetcher;
  /** Narration audio and pictures, by content key. */
  readonly media: R2Bucket;
  /**
   * The read model (reads/): what is public, mirrored by the
   * PublicDomain, its only writer (mirror/), and read by every page of
   * the site without reaching a Durable Object.
   */
  readonly reads: D1Database;
  /**
   * A secret: an API token with Cache Purge on the site's zone, which
   * the PublicDomain purges the edge's caches with (purge/). Optional:
   * the site's deploy turns its edge cache on only where it is set;
   * unset, nothing is kept at the edge and purges are only logged.
   */
  readonly CLOUDFLARE_PURGE_TOKEN?: string;
  /** The site's zone, by name, that purges reach: vizmode.ai. */
  readonly VIZMODE_PURGE_ZONE?: string;
  /** A secret, in `.dev.vars` locally; read here and never sent on. */
  readonly ELEVENLABS_API_KEY?: string;
  /**
   * A secret: the maintainer's token for the gallery's review routes
   * (review/review-api.ts). Unset, or shorter than 32 characters, and
   * the routes do not exist.
   */
  readonly VIZMODE_REVIEW_TOKEN?: string;
  /**
   * The gallery's review agent (reviewer/review-workflow.ts): one
   * instance per submission's revision, made by the PublicDomain's
   * sweep. Absent where Workflows are not run, and then nothing is
   * reviewed by the agent.
   */
  readonly REVIEW_WORKFLOW?: Workflow<TaskParams>;
  /**
   * A secret: the review agent's Anthropic API key. Unset, and the agent
   * does not run: submissions wait for the maintainer, as before it.
   * Read only by the review Workflow, never sent to an isolate.
   */
  readonly ANTHROPIC_API_KEY?: string;
  /** The model the review agent asks: claude-haiku-5-5 unless set. */
  readonly REVIEW_MODEL?: string;
  /** How hard the review agent thinks: "high" unless set. */
  readonly REVIEW_EFFORT?: string;
  /** Agent reviews one person may have in a day: 20 unless set. */
  readonly REVIEW_DAILY_PER_PERSON?: string;
  /**
   * Set only by the tests, and taken only with VIZMODE_NO_NETWORK: the
   * length, in ms, of the day the daily reviews are counted in, a UTC
   * day otherwise (reviewer-env.ts's budgetDayMsOf).
   */
  readonly VIZMODE_REVIEW_DAY_MS?: string;
  /**
   * Set only by the tests, and taken only with VIZMODE_NO_NETWORK:
   * "fixture" reviews with reviewer-fixture.ts, never the network.
   */
  readonly VIZMODE_REVIEWER?: string;
  /**
   * Set only by the tests: how long, in ms, the review Workflow waits
   * before asking the model again, 30 seconds otherwise.
   */
  readonly VIZMODE_REVIEW_RETRY_MS?: string;
  /**
   * Set only by the tests: how long, in ms, a deleted account's studio
   * waits before running its last sweep again, from a minute to six
   * hours otherwise (studio-domain.ts).
   */
  readonly VIZMODE_CLOSE_RETRY_MS?: string;
  /** "off" silences speech, as VIZMODE_TTS does locally. */
  readonly VIZMODE_TTS?: string;
  readonly VIZMODE_VOICE?: string;
  readonly VIZMODE_MODEL?: string;
  /**
   * The ElevenLabs account's requests open at once, until ElevenLabs
   * says the account's own (gate/): 10 unless set.
   */
  readonly VIZMODE_VOICE_CONCURRENCY?: string;
  /**
   * Set only by the tests, and taken only with VIZMODE_NO_NETWORK: how
   * long, in ms, the gate lets a slot be held before taking it back, a
   * minute otherwise (gate/gate.ts's SLOT_MS).
   */
  readonly VIZMODE_TEST_SLOT_MS?: string;
  /**
   * Set only by the tests: any fetch to the network fails, and says so
   * in the log, so that a test that would reach it fails (net.ts).
   */
  readonly VIZMODE_NO_NETWORK?: string;
  /**
   * Set only by the tests: how long, in ms, an explainer nothing was
   * made in lies idle before it is discarded, a day otherwise
   * (studio-ops.ts).
   */
  readonly VIZMODE_EMPTY_IDLE_MS?: string;
  /**
   * Set only by the tests: how long, in ms, a draft that never showed a
   * beat lies idle before it is deleted, 30 days otherwise
   * (studio-ops.ts).
   */
  readonly VIZMODE_DRAFT_IDLE_MS?: string;
  /**
   * Set only by the tests, and taken only with VIZMODE_NO_NETWORK: the
   * parts of a readout, and steps after a change is stored, to fail on
   * purpose, comma-separated (core's Host faults); and "prepare-waits",
   * which leaves a submission's snapshot to the story's alarm's next
   * run for another reason, so a test sees the moment before it is kept
   * (StoryDomain's prepare); and "engine-overrun", which ends every
   * engine call whose job names "ENGINE-OVERRUN" as the platform ends one
   * past its CPU limit, which workerd does not enforce locally
   * (engine/isolates.ts's loaderTransport).
   */
  readonly VIZMODE_TEST_FAULTS?: string;
  /**
   * Set only by the tests: how often, in ms, the gallery is ranked
   * again and views are counted while votes and views come in, five
   * minutes otherwise (rank/rank-ops.ts).
   */
  readonly VIZMODE_RANK_EVERY_MS?: string;
  /**
   * Set only by the tests, read only with VIZMODE_NO_NETWORK: "later"
   * leaves the census untold as stories and series change, as before it
   * existed, for the backfill to count (@vizmode/auth/census).
   */
  readonly VIZMODE_TEST_CENSUS?: string;
  /**
   * Set only by the tests and the read path's measurements, taken only
   * with VIZMODE_NO_NETWORK: "1" counts every call the site's service
   * makes into a Durable Object (util/do-count.ts).
   */
  readonly VIZMODE_COUNT_DO?: string;
}
