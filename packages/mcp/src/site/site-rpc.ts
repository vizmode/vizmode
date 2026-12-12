/**
 * The story service vizmode.ai's pages use (the site's contract,
 * @vizmode/site/contract), over a service binding to this named
 * entrypoint; nothing on the network reaches it. As with ViewerRpc,
 * only the app may call, as its binding's props name it, which only a
 * Worker's own configuration can set:
 *
 *   "services": [{ "binding": "STORIES", "service": "vizmode-mcp",
 *                  "entrypoint": "SiteRpc",
 *                  "props": { "caller": "vizmode" } }]
 *
 * The app signs the person in and names them; every `personId` is
 * taken on that trust, checked only for its shape, and every story of
 * theirs is checked against their own studio (site-ops.ts).
 *
 * What anyone may see is read from the read model in D1 and from R2
 * (reads/), never from a Durable Object: only a person's own story,
 * their account, and every change reach one.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { CategoryId } from "@vizmode/core/categories";
import type { StoryName } from "@vizmode/core/naming";
import type {
  Account,
  AccountOutcome,
  Deletion,
  HandleCheck,
  ProfileView,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
  MediaOf,
  MediaPart,
  MyStory,
  MyStoryPage,
  Outcome,
  PublishRequest,
  RenameOutcome,
  RevisionPart,
  SharedStory,
  StoryService,
  StoryView,
  Viewing,
  Vote,
  VoteOutcome,
} from "@vizmode/site/contract";
import type {
  MySeries,
  NewSeries,
  SeriesChange,
  SeriesOutcome,
  SeriesPublishRequest,
  SeriesPublishing,
  SeriesService,
  SeriesView,
} from "@vizmode/site/series";
import type {
  BillingLink,
  BillingService,
  CodeOutcome,
  CreditsOutcome,
  CreditsView,
  TopUpSetting,
} from "@vizmode/site/billing";
import * as AccountOps from "../account/account-ops.ts";
import type { Env } from "../cloudflare.ts";
import { countedEnv, counting, doCalls } from "../util/do-count.ts";
import { HttpError } from "../util/http.ts";
import * as SiteOps from "./site-ops.ts";
import * as SiteSeries from "./site-series.ts";
import * as SiteSeriesPublish from "./site-series-publish.ts";

/** The one Worker allowed to call, as its binding's props name it. */
const CALLER = "vizmode";

/** A person id, as vizmode-auth makes them: 32 hex digits. */
const PERSON = /^[0-9a-f]{32}$/;

export class SiteRpc
  extends WorkerEntrypoint<Env, { caller?: string }>
  implements StoryService, SeriesService, BillingService
{
  #caller(): void {
    if (this.ctx.props.caller !== CALLER) {
      throw new HttpError(403, "not a caller of vizmode-mcp's site service");
    }
  }

  /** The environment, every Durable Object call counted where asked. */
  get #env(): Env {
    return counting(this.env) ? countedEnv(this.env) : this.env;
  }

  /**
   * The calls into Durable Objects counted since the last ask, by
   * binding: for the tests and the read path's measurements alone.
   */
  async doCalls(reset: boolean): Promise<Record<string, number>> {
    this.#caller();
    if (!counting(this.env)) {
      throw new HttpError(404, "not counting");
    }
    return doCalls(reset);
  }

  #person(personId: string): string {
    this.#caller();
    if (typeof personId !== "string" || !PERSON.test(personId)) {
      throw new HttpError(400, "not a person id");
    }
    return personId;
  }

  async listGallery(query: GalleryQuery): Promise<GalleryPage> {
    this.#caller();
    return SiteOps.listGallery(this.#env, query ?? {});
  }

  async galleryStory(id: string): Promise<GalleryStory | null> {
    this.#caller();
    return SiteOps.galleryStory(this.#env, id);
  }

  async sharedStory(shareId: string): Promise<SharedStory | null> {
    this.#caller();
    return SiteOps.sharedStory(this.#env, shareId);
  }

  async story(
    page: string,
    personId: string | null,
  ): Promise<StoryView | null> {
    if (personId !== null) {
      this.#person(personId);
    }
    this.#caller();
    return SiteOps.story(this.#env, page, personId);
  }

  /**
   * A part of a story's revision, by its page and revision (site-ops.ts's
   * revision): what the site serves at /story/<page>/r/<revision>/, the
   * same for anyone, from the read model and R2 alone.
   */
  async revision(
    page: string,
    revision: string,
    part: RevisionPart,
  ): Promise<Response | null> {
    this.#caller();
    if (
      typeof page !== "string" ||
      typeof revision !== "string" ||
      (part !== "story" &&
        part !== "poster" &&
        part !== "poster-light" &&
        part !== "card" &&
        part !== "fork")
    ) {
      return null;
    }
    return SiteOps.revision(this.#env, page, revision, part);
  }

  /** A narration or picture of a story's revision, by its key. */
  async revisionAsset(
    page: string,
    revision: string,
    key: string,
  ): Promise<Response | null> {
    this.#caller();
    if (
      typeof page !== "string" ||
      typeof revision !== "string" ||
      typeof key !== "string"
    ) {
      return null;
    }
    return SiteOps.revisionAsset(this.#env, page, revision, key);
  }

  async media(of: MediaOf, part: MediaPart): Promise<Response | null> {
    this.#caller();
    if (
      part !== "story" &&
      part !== "page" &&
      part !== "poster" &&
      part !== "poster-light" &&
      part !== "card" &&
      part !== "fork"
    ) {
      return null;
    }
    if (typeof of !== "object" || of === null) {
      return null;
    }
    if ("personId" in of) {
      this.#person(of.personId);
    }
    return SiteOps.media(this.#env, of, part);
  }

  async asset(of: MediaOf, key: string): Promise<Response | null> {
    this.#caller();
    if (typeof of !== "object" || of === null || typeof key !== "string") {
      return null;
    }
    if ("personId" in of) {
      this.#person(of.personId);
    }
    return SiteOps.asset(this.#env, of, key);
  }

  async myStories(personId: string, cursor?: string): Promise<MyStoryPage> {
    return SiteOps.myStories(this.#env, this.#person(personId), cursor);
  }

  async myStory(personId: string, storyId: string): Promise<MyStory | null> {
    return SiteOps.myStory(this.#env, this.#person(personId), storyId);
  }

  async share(personId: string, storyId: string): Promise<Outcome> {
    return SiteOps.share(this.#env, this.#person(personId), storyId);
  }

  async unshare(personId: string, storyId: string): Promise<Outcome> {
    return SiteOps.unshare(this.#env, this.#person(personId), storyId);
  }

  async setCategory(
    personId: string,
    storyId: string,
    category: CategoryId,
  ): Promise<Outcome> {
    return SiteOps.setCategory(
      this.#env,
      this.#person(personId),
      storyId,
      category,
    );
  }

  async rename(
    personId: string,
    storyId: string,
    name: StoryName,
  ): Promise<RenameOutcome> {
    return SiteOps.rename(this.#env, this.#person(personId), storyId, name);
  }

  async publish(
    personId: string,
    storyId: string,
    request: PublishRequest,
  ): Promise<Outcome> {
    return SiteOps.publish(
      this.#env,
      this.#person(personId),
      storyId,
      request ?? {},
    );
  }

  async unpublish(personId: string, storyId: string): Promise<Outcome> {
    return SiteOps.unpublish(this.#env, this.#person(personId), storyId);
  }

  async deleteStory(personId: string, storyId: string): Promise<Deletion> {
    return SiteOps.deleteStory(this.#env, this.#person(personId), storyId);
  }

  async vote(
    personId: string,
    page: string,
    vote: Vote | null,
  ): Promise<VoteOutcome> {
    return SiteOps.vote(this.#env, this.#person(personId), page, vote ?? null);
  }

  async view(
    page: string,
    viewing: Viewing,
    personId: string | null,
  ): Promise<void> {
    if (personId !== null) {
      this.#person(personId);
    }
    this.#caller();
    // Counted after the answer: a view never waits on its count.
    this.ctx.waitUntil(
      SiteOps.view(this.#env, page, viewing, personId).catch((err: unknown) =>
        console.error("counting a view", err),
      ),
    );
  }

  // Series (@vizmode/site/series): reads by page as the person may see
  // them, and the owner's operations, each on their own series alone.

  async series(
    page: string,
    personId: string | null,
  ): Promise<SeriesView | null> {
    if (personId !== null) {
      this.#person(personId);
    }
    this.#caller();
    return SiteSeries.series(this.#env, page, personId);
  }

  async seriesCard(page: string): Promise<Response | null> {
    this.#caller();
    return SiteSeries.seriesCard(this.#env, page);
  }

  async mySeries(personId: string): Promise<readonly MySeries[]> {
    return SiteSeries.mySeries(this.#env, this.#person(personId));
  }

  async createSeries(
    personId: string,
    series: NewSeries,
  ): Promise<SeriesOutcome> {
    return SiteSeries.createSeries(this.#env, this.#person(personId), series);
  }

  async updateSeries(
    personId: string,
    page: string,
    change: SeriesChange,
  ): Promise<SeriesOutcome> {
    return SiteSeries.updateSeries(
      this.#env,
      this.#person(personId),
      page,
      change,
    );
  }

  async placeStory(
    personId: string,
    storyId: string,
    page: string | null,
  ): Promise<SeriesOutcome> {
    return SiteSeries.placeStory(
      this.#env,
      this.#person(personId),
      storyId,
      page ?? null,
    );
  }

  async orderSeries(
    personId: string,
    page: string,
    stories: readonly string[],
  ): Promise<SeriesOutcome> {
    return SiteSeries.orderSeries(
      this.#env,
      this.#person(personId),
      page,
      stories,
    );
  }

  async deleteSeries(personId: string, page: string): Promise<Deletion> {
    return SiteSeries.deleteSeries(this.#env, this.#person(personId), page);
  }

  async shareSeries(
    personId: string,
    page: string,
    shared: boolean,
  ): Promise<SeriesOutcome> {
    return SiteSeries.shareSeries(
      this.#env,
      this.#person(personId),
      page,
      // Whatever the binding was sent, only true shares.
      (shared as unknown) === true,
    );
  }

  async seriesPublishing(
    personId: string,
    page: string,
  ): Promise<SeriesPublishing | null> {
    return SiteSeriesPublish.seriesPublishing(
      this.#env,
      this.#person(personId),
      page,
    );
  }

  async publishSeries(
    personId: string,
    page: string,
    request: SeriesPublishRequest,
  ): Promise<SeriesOutcome> {
    return SiteSeriesPublish.publishSeries(
      this.#env,
      this.#person(personId),
      page,
      request,
    );
  }

  async unpublishSeries(
    personId: string,
    page: string,
    stories: boolean,
  ): Promise<SeriesOutcome> {
    return SiteSeriesPublish.unpublishSeries(
      this.#env,
      this.#person(personId),
      page,
      // Whatever the binding was sent, only true takes its stories out.
      (stories as unknown) === true,
    );
  }

  // Voice minutes and billing (@vizmode/site/billing), kept by the
  // person's object in vizmode-auth, which alone holds Stripe's keys.

  async credits(personId: string): Promise<CreditsView> {
    return this.#env.AUTH.creditsOf(this.#person(personId));
  }

  async buyMinutes(
    personId: string,
    pack: string,
    code?: string | null,
    address?: string,
  ): Promise<BillingLink> {
    return this.#env.AUTH.buyMinutes(
      this.#person(personId),
      typeof pack === "string" ? pack : "",
      typeof code === "string" ? code.slice(0, 64) : null,
      typeof address === "string" ? address.slice(0, 64) : "unknown",
    );
  }

  /** A promo code typed in "Have a code?" (vizmode-auth's redemption/). */
  async redeemCode(
    personId: string,
    code: string,
    attempt: string | null,
    address: string,
  ): Promise<CodeOutcome> {
    return this.#env.AUTH.redeemCode(
      this.#person(personId),
      typeof code === "string" ? code.slice(0, 64) : "",
      typeof attempt === "string" ? attempt.slice(0, 64) : null,
      typeof address === "string" ? address.slice(0, 64) : "unknown",
    );
  }

  async setAutoTopUp(
    personId: string,
    setting: TopUpSetting,
  ): Promise<CreditsOutcome> {
    const given = (setting ?? {}) as Partial<TopUpSetting>;
    return this.#env.AUTH.setAutoTopUp(this.#person(personId), {
      on: given.on === true,
      pack: typeof given.pack === "string" ? given.pack : "",
      ceilingCents:
        typeof given.ceilingCents === "number" ? given.ceilingCents : NaN,
    });
  }

  async setNarrateNew(personId: string, on: boolean): Promise<CreditsView> {
    return this.#env.AUTH.setNarrateNew(
      this.#person(personId),
      (on as unknown) === true,
    );
  }

  async forgetBilling(
    personId: string,
  ): Promise<{ readonly customer: boolean }> {
    return this.#env.AUTH.forgetBilling(this.#person(personId));
  }

  // ---- The person's account (account/). ----

  async handleOf(personId: string): Promise<string> {
    return AccountOps.handleOf(this.#env, this.#person(personId));
  }

  async account(personId: string): Promise<Account> {
    return AccountOps.account(this.#env, this.#person(personId));
  }

  async checkHandle(personId: string, handle: string): Promise<HandleCheck> {
    return AccountOps.checkHandle(this.#env, this.#person(personId), handle);
  }

  async changeHandle(
    personId: string,
    handle: string,
  ): Promise<AccountOutcome> {
    return AccountOps.changeHandle(this.#env, this.#person(personId), handle);
  }

  async setCredit(
    personId: string,
    credit: string | null,
  ): Promise<AccountOutcome> {
    return AccountOps.setCredit(this.#env, this.#person(personId), credit);
  }

  async profile(handle: string, cursor?: string): Promise<ProfileView | null> {
    this.#caller();
    return AccountOps.profile(this.#env, handle, cursor);
  }

  async deleteAccount(personId: string, last?: boolean): Promise<Deletion> {
    const id = this.#person(personId);
    return last === true
      ? AccountOps.finishDeletion(this.#env, id)
      : AccountOps.deleteAccount(this.#env, id);
  }
}
