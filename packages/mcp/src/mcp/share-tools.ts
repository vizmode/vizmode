/**
 * Sharing a story from the in-chat view, without leaving it: the
 * view's Share popover (packages/viewer's share.ts) reads whether the
 * story is shared, turns its link on and off, and gets its embed code
 * through these tools, which the host forwards from the view to this
 * service, signed in as the conversation's person.
 *
 * They are the app's alone (`visibility: ["app"]`): a host lists them
 * to its view and never to the model, so Claude can neither see nor
 * call them, and their words count against no budget the model reads
 * (test/view-sharing.test.ts holds both).
 *
 * Who may do what is decided here, never by the view: the Worker sent
 * the call to this story only because the `session` it names is the
 * person's (service.ts), the story let it in only for its own studio
 * (story-domain.ts), and each tool asks the person's studio again, as
 * the site does (site-ops.ts), before the PublicDomain, which refuses a
 * change to any other studio's row, is asked to change anything. The
 * link and the embed are the site's, as its own share sheet makes them.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Session } from "@vizmode/core/hosted";
import { embedCode } from "@vizmode/site/embed";
import type { MyStory } from "@vizmode/site/contract";
import { storyUrl } from "@vizmode/site/story-paths";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import * as SiteOps from "../site/site-ops.ts";
import type * as Story from "../story/story.ts";

/** The tools' names, as the view calls them. */
export const SHARE_TOOLS = {
  sharing: "scene_view_sharing",
  setSharing: "scene_view_set_sharing",
  embed: "scene_view_embed",
} as const;

/** What the view is told of the story's sharing. */
export interface ViewSharing {
  /** The story's one page on the site: the link it is shared by. */
  readonly url: string;
  /** Whether anyone with the link may watch the story as it stands. */
  readonly shared: boolean;
  /** Whether it is in the gallery, where anyone may watch what review approved. */
  readonly published: boolean;
}

/** What a refusal says, in the words the view shows the person. */
const NO_BEATS =
  "The story has nothing in it yet, so there is nothing to share.";
const NOT_EMBEDDABLE =
  "An embed plays from the story's link. Turn on link sharing to get the code.";
const UNKNOWN = "This story isn't one of yours.";

export interface ShareToolsStory {
  readonly env: Env;
  readonly caller: Story.Caller;
  session(): Promise<Session>;
}

/** Registers the view's three sharing tools on `server`. */
export function registerShareTools(
  server: McpServer,
  s: ShareToolsStory,
): void {
  const app = { ui: { visibility: ["app"] } };
  const site = s.env.VIZMODE_APP_ORIGIN;
  const session = z.string().min(1).max(64);

  /**
   * The story the call names as the person's own, as the site lists
   * it, or a refusal: a name that is not this story's, or a story the
   * person's studio does not hold.
   */
  const mine = async (named: string): Promise<MyStory | string> => {
    const current = await s.session();
    if (named !== current.record.id) {
      return UNKNOWN;
    }
    const story = await SiteOps.myStory(s.env, s.caller.studioId, named);
    return story ?? UNKNOWN;
  };
  const answer = (story: MyStory) => {
    const sharing: ViewSharing = {
      url: storyUrl(site, story.page),
      shared: story.share !== null,
      published: story.publication?.state === "published",
    };
    return {
      content: [
        {
          type: "text" as const,
          text: sharing.shared ? "shared by link" : "not shared",
        },
      ],
      structuredContent: { ...sharing },
    };
  };
  const refusal = (text: string) => ({
    isError: true,
    content: [{ type: "text" as const, text }],
  });

  server.registerTool(
    SHARE_TOOLS.sharing,
    {
      title: "VizMode view: sharing",
      description:
        "For the VizMode view only: the story's link and whether it is shared.",
      inputSchema: z.object({ session }),
      annotations: { readOnlyHint: true },
      _meta: app,
    },
    async ({ session: named }) => {
      const story = await mine(named);
      return typeof story === "string" ? refusal(story) : answer(story);
    },
  );

  server.registerTool(
    SHARE_TOOLS.setSharing,
    {
      title: "VizMode view: link sharing",
      description:
        "For the VizMode view only: turns sharing by link on or off.",
      inputSchema: z.object({ session, shared: z.boolean() }),
      annotations: { idempotentHint: true },
      _meta: app,
    },
    async ({ session: named, shared }) => {
      const story = await mine(named);
      if (typeof story === "string") {
        return refusal(story);
      }
      const owner = { storyId: story.id, studioId: s.caller.studioId };
      if (shared) {
        if ((await s.session()).record.beats.length === 0) {
          return refusal(NO_BEATS);
        }
        await publicDomain(s.env).share(owner);
      } else {
        await publicDomain(s.env).unshare(owner);
      }
      const now = await SiteOps.myStory(s.env, owner.studioId, owner.storyId);
      return now === null ? refusal(UNKNOWN) : answer(now);
    },
  );

  server.registerTool(
    SHARE_TOOLS.embed,
    {
      title: "VizMode view: embed code",
      description:
        "For the VizMode view only: the code that embeds the story in a web page.",
      inputSchema: z.object({ session }),
      annotations: { readOnlyHint: true },
      _meta: app,
    },
    async ({ session: named }) => {
      const story = await mine(named);
      if (typeof story === "string") {
        return refusal(story);
      }
      if (story.share === null && story.publication?.state !== "published") {
        return refusal(NOT_EMBEDDABLE);
      }
      const code = embedCode(site, { shareId: story.page, title: story.title });
      return {
        content: [{ type: "text" as const, text: "the embed code" }],
        structuredContent: { code },
      };
    },
  );
}
