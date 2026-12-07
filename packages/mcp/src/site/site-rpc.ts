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
  SharedStory,
  StoryService,
  StoryView,
  Viewing,
  Vote,
  VoteOutcome,
} from "@vizmode/site/contract";
import type {
  BillingLink,
  BillingService,
  PlanView,
} from "@vizmode/site/billing";
import * as AccountOps from "../account/account-ops.ts";
import type { Env } from "../cloudflare.ts";
import { HttpError } from "../util/http.ts";
import * as SiteOps from "./site-ops.ts";

/** The one Worker allowed to call, as its binding's props name it. */
const CALLER = "vizmode";

/** A person id, as vizmode-auth makes them: 32 hex digits. */
const PERSON = /^[0-9a-f]{32}$/;

export class SiteRpc
  extends WorkerEntrypoint<Env, { caller?: string }>
  implements StoryService, BillingService
{
  #caller(): void {
    if (this.ctx.props.caller !== CALLER) {
      throw new HttpError(403, "not a caller of vizmode-mcp's site service");
    }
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
    return SiteOps.listGallery(this.env, query ?? {});
  }

  async galleryStory(id: string): Promise<GalleryStory | null> {
    this.#caller();
    return SiteOps.galleryStory(this.env, id);
  }

  async sharedStory(shareId: string): Promise<SharedStory | null> {
    this.#caller();
    return SiteOps.sharedStory(this.env, shareId);
  }

  async story(
    page: string,
    personId: string | null,
  ): Promise<StoryView | null> {
    if (personId !== null) {
      this.#person(personId);
    }
    this.#caller();
    return SiteOps.story(this.env, page, personId);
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
    return SiteOps.media(this.env, of, part);
  }

  async asset(of: MediaOf, key: string): Promise<Response | null> {
    this.#caller();
    if (typeof of !== "object" || of === null || typeof key !== "string") {
      return null;
    }
    if ("personId" in of) {
      this.#person(of.personId);
    }
    return SiteOps.asset(this.env, of, key);
  }

  async myStories(personId: string, cursor?: string): Promise<MyStoryPage> {
    return SiteOps.myStories(this.env, this.#person(personId), cursor);
  }

  async myStory(personId: string, storyId: string): Promise<MyStory | null> {
    return SiteOps.myStory(this.env, this.#person(personId), storyId);
  }

  async share(personId: string, storyId: string): Promise<Outcome> {
    return SiteOps.share(this.env, this.#person(personId), storyId);
  }

  async unshare(personId: string, storyId: string): Promise<Outcome> {
    return SiteOps.unshare(this.env, this.#person(personId), storyId);
  }

  async setCategory(
    personId: string,
    storyId: string,
    category: CategoryId,
  ): Promise<Outcome> {
    return SiteOps.setCategory(
      this.env,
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
    return SiteOps.rename(this.env, this.#person(personId), storyId, name);
  }

  async publish(
    personId: string,
    storyId: string,
    request: PublishRequest,
  ): Promise<Outcome> {
    return SiteOps.publish(
      this.env,
      this.#person(personId),
      storyId,
      request ?? {},
    );
  }

  async unpublish(personId: string, storyId: string): Promise<Outcome> {
    return SiteOps.unpublish(this.env, this.#person(personId), storyId);
  }

  async deleteStory(personId: string, storyId: string): Promise<Deletion> {
    return SiteOps.deleteStory(this.env, this.#person(personId), storyId);
  }

  async vote(
    personId: string,
    page: string,
    vote: Vote | null,
  ): Promise<VoteOutcome> {
    return SiteOps.vote(this.env, this.#person(personId), page, vote ?? null);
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
    await SiteOps.view(this.env, page, viewing, personId);
  }

  // The plan and billing (@vizmode/site/billing), kept by the person's
  // object in vizmode-auth, which alone holds Stripe's keys.

  async plan(personId: string): Promise<PlanView> {
    return this.env.AUTH.planOf(this.#person(personId));
  }

  async startCheckout(
    personId: string,
    interval?: "month" | "year",
  ): Promise<BillingLink> {
    return this.env.AUTH.checkout(
      this.#person(personId),
      interval === "year" ? "year" : "month",
    );
  }

  async openPortal(personId: string): Promise<BillingLink> {
    return this.env.AUTH.portal(this.#person(personId));
  }

  async forgetBilling(
    personId: string,
  ): Promise<{ readonly customer: boolean }> {
    return this.env.AUTH.forgetBilling(this.#person(personId));
  }

  // ---- The person's account (account/). ----

  async handleOf(personId: string): Promise<string> {
    return AccountOps.handleOf(this.env, this.#person(personId));
  }

  async account(personId: string): Promise<Account> {
    return AccountOps.account(this.env, this.#person(personId));
  }

  async checkHandle(personId: string, handle: string): Promise<HandleCheck> {
    return AccountOps.checkHandle(this.env, this.#person(personId), handle);
  }

  async changeHandle(
    personId: string,
    handle: string,
  ): Promise<AccountOutcome> {
    return AccountOps.changeHandle(this.env, this.#person(personId), handle);
  }

  async setCredit(
    personId: string,
    credit: string | null,
  ): Promise<AccountOutcome> {
    return AccountOps.setCredit(this.env, this.#person(personId), credit);
  }

  async profile(handle: string, cursor?: string): Promise<ProfileView | null> {
    this.#caller();
    return AccountOps.profile(this.env, handle, cursor);
  }

  async deleteAccount(personId: string): Promise<Deletion> {
    return AccountOps.deleteAccount(this.env, this.#person(personId));
  }
}
