/**
 * The Worker's bindings and vars (cloudflare.config.ts), typed by hand.
 *
 * The bindings are typed as the narrow shapes the site calls, rather
 * than through @cloudflare/workers-types, whose globals clash with the
 * DOM's in a project that also has browser islands, or through the
 * other Workers' own classes, which would pull their runtime types in.
 * Each shape names the class it mirrors, so a change there is found by
 * the stack test (README.md).
 */

import { env as cloudflareEnv } from "cloudflare:workers";
import type { BillingService } from "./contract/billing.ts";
import type { StoryService } from "./contract/contract.ts";
import type { SeriesService } from "./contract/series.ts";
import type { RateLimiter } from "./limits.ts";

/**
 * Who is signed in, as vizmode-auth's `AuthRpc.siteVisitor` answers it
 * (its SiteVisitor).
 */
export interface Visitor {
  readonly personId: string;
  readonly email: string;
  readonly name: string | null;
  /**
   * How they signed in: "google", "github", or "standin" in
   * development; for a work account, "claude" or "organization".
   */
  readonly provider: string;
  /**
   * A personal account, signed in with Google or GitHub, or a work
   * account, which auto-connect made for an organization's member and
   * a link from their Claude signed in here: it neither publishes nor
   * votes in the gallery, and has no paid plan.
   */
  readonly account: "personal" | "work";
  /** When this browser's session ends: 8 hours at most for a work account. */
  readonly sessionEndsAt: number;
  /** A work account's organization, where VizMode knows its name; else null. */
  readonly organization: string | null;
  /**
   * Where their voice minutes stand (vizmode-auth's Minutes), for the
   * account menu's badge and row while low or out; absent from a
   * vizmode-auth that doesn't say.
   */
  readonly minutes?: VisitorMinutes;
}

/** A person's voice minutes, as vizmode-auth's usage.ts's Minutes. */
export interface VisitorMinutes {
  /** `low` at a few stories' worth or fewer; `out` at none. */
  readonly state: "ok" | "low" | "out";
  /** Characters left, of every kind of minute, less what is being voiced. */
  readonly left: number;
  readonly free: number;
  /** The characters free this month. */
  readonly allowance: number;
  /** When the free minutes refill, in ms. */
  readonly refillsAt: number;
  readonly buy: boolean;
  readonly stories: number;
  /**
   * "Narrate new beats": false once the person turned it off; absent
   * from a service that doesn't say, taken as on.
   */
  readonly narrateNew?: boolean;
}

/** vizmode-auth's AuthRpc, as a binding whose props name this Worker. */
export interface AuthBinding {
  siteVisitor(token: string): Promise<Visitor | null>;
  /**
   * Deletes the account whose live session this is (its sign-in, every
   * browser and every assistant's access); false for a token that is
   * no live session.
   */
  closeAccount(token: string): Promise<boolean>;
}

/** One of a person's explainers, as vizmode-mcp's ExplainerSummary. */
export interface ExplainerSummary {
  readonly id: string;
  readonly title: string | null;
  /** What an untitled story says first; null where it says nothing. */
  readonly opening: string | null;
  readonly beats: number;
  readonly created: string;
  readonly updated: string;
  readonly page: string;
  readonly poster: string | null;
}

/**
 * vizmode-mcp's ViewerRpc (its src/viewer/viewer-rpc.ts): a person's
 * explainers, and the viewer API passed on whole with the person in
 * PERSON_HEADER (viewer.ts).
 */
export interface ViewerBinding {
  /** One page of them, newest first; `cursor` is a page's `next`. */
  explainers(
    personId: string,
    cursor?: string,
  ): Promise<{
    readonly explainers: readonly ExplainerSummary[];
    readonly next: string | null;
  }>;
  explainer(
    personId: string,
    storyId: string,
  ): Promise<ExplainerSummary | null>;
  has(personId: string, storyId: string): Promise<boolean>;
  latest(personId: string): Promise<string | null>;
  fetch(request: Request): Promise<Response>;
}

/**
 * Where the gallery and a person's stories come from:
 *
 * - `fixtures`: src/fixtures/, in development;
 * - `viewer`: vizmode-mcp's ViewerRpc alone, with no sharing or
 *   publishing: a person's own stories are real, the gallery is empty,
 *   and sharing and publishing say they are not available yet;
 * - `service`: vizmode-mcp's SiteRpc, the whole contract
 *   (contract/contract.ts), over the STORIES binding; production's.
 */
export type StoriesSource = "fixtures" | "viewer" | "service";

export interface Env {
  readonly AUTH: AuthBinding;
  readonly VIEWER: ViewerBinding;
  /** vizmode-mcp's SiteRpc, which `service` serves from. */
  readonly STORIES?: StoryService & SeriesService & BillingService;
  readonly VIZMODE_ORIGIN: string;
  readonly VIZMODE_ISSUER: string;
  readonly VIZMODE_STORIES: StoriesSource;
  /**
   * The site token of Cloudflare Web Analytics (analytics.ts): public,
   * not a secret. Unset or empty, no page carries the beacon.
   */
  readonly VIZMODE_WEB_ANALYTICS_TOKEN?: string;
  /** The static files (public/), as the adapter binds them. */
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
  /**
   * "on" keeps public pages at the edge (edge-cache.ts), which only
   * production's, where vizmode-mcp can purge them, may say.
   */
  readonly VIZMODE_EDGE_CACHE?: string;
  /** Requests per address, at the edge (limits.ts). */
  readonly PAGE_LIMIT?: RateLimiter;
}

/** The Worker's environment, for the request being served. */
export function siteEnv(): Env {
  return cloudflareEnv as Env;
}
