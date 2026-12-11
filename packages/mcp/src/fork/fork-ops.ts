/**
 * Forking (#102) and new stories (#107): scene_new, which the Worker
 * answers by making a new explainer in the caller's studio before the
 * call reaches it (service.ts), copied from the story a pasted link
 * names when it names one, and carrying components and modules by name
 * from the story the conversation is on (#170); and the public form of a shared or
 * published story, which a local server reads over HTTPS to make its
 * own copy (core's fork.ts).
 *
 * Who may copy what:
 *
 * - A link is the only thing a forker brings. It is looked up in the
 *   PublicDomain, never trusted for whose story it is: a share link
 *   copies the story as it stands while it is shared, a gallery id the
 *   revision review approved while it is published. A story no link
 *   reaches, private or unshared, can't be named, since a story's own
 *   name is never a share or gallery id.
 * - The copy is made server-side, into a new explainer of the forker's
 *   own studio, from the original's record: no client says what it
 *   holds, so it holds only assets its original held.
 * - The public form carries nothing of where the story was made: not
 *   its author, studio or name, nor what its viewers did (fork.ts).
 * - A published story's copy records the license it was published
 *   under and whom it credits, as its form says them, so the copy
 *   keeps crediting it and, published, follows its license.
 */

import type {
  Carried,
  ForkLink,
  ForkOrigin,
  PublicStory,
} from "@vizmode/core/hosted";
import {
  base64,
  carryLibrary,
  checkCarriedInto,
  forkLink,
  transferKeys,
  undatedStory,
} from "@vizmode/core/hosted";
import type { MediaOf } from "@vizmode/site/contract";
import type { Env } from "../cloudflare.ts";
import { COPY_GONE } from "../media/media-ops.ts";
import * as MediaR2 from "../media/media-r2.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import type { ReadEnv } from "../reads/reads.ts";
import * as ReadsOps from "../reads/reads-ops.ts";
import * as ShareR2 from "../share/share-r2.ts";
import { isPublicId } from "../share/share.ts";
import * as StoryClient from "../story/story-client.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import { isPerson } from "../usage/usage-ops.ts";
import { storyRefused } from "../usage/usage-text.ts";

/** A story's public form, and where it came from, as a fork records it. */
export interface Found {
  readonly story: PublicStory;
  readonly from: ForkOrigin;
}

/**
 * The public form of the story a page id (a share link's) names, as
 * anyone but its owner may see it: what review approved while it is
 * published, or the snapshot of it visitors play while it is shared
 * (share-r2.ts), from the read model and R2 alone.
 */
async function shared(env: ReadEnv, shareId: string): Promise<Found | null> {
  if (!isPublicId(shareId)) {
    return null;
  }
  const found = await ReadsOps.pageOf(ReadsOps.dbOf(env), shareId);
  if (found === null) {
    return null;
  }
  if (found.galleryId !== null) {
    const approved = await published(env, found.galleryId);
    if (approved !== null && approved !== undefined) {
      return { ...approved, from: { ...approved.from, share: shareId } };
    }
  }
  if (!found.shared || found.snapshot === null) {
    return null;
  }
  const kept = await ShareR2.get(
    env.media,
    { storyId: found.storyId },
    found.snapshot.revision,
    "fork",
  );
  if (kept === null) {
    return null;
  }
  const story = await kept.json<PublicStory>();
  return {
    story,
    from: {
      ...(story.title === undefined ? {} : { title: story.title }),
      share: shareId,
      ...(found.galleryId === null ? {} : { gallery: found.galleryId }),
    },
  };
}

/**
 * The public form of the story a gallery id names, while it is in the
 * gallery: the revision review approved, kept as it was submitted.
 * Undefined when it is published but has no form kept, as a story
 * submitted before forks were.
 */
async function published(
  env: ReadEnv,
  galleryId: string,
): Promise<Found | null | undefined> {
  if (!isPublicId(galleryId)) {
    return null;
  }
  const kept = await ReadsOps.snapshotOf(ReadsOps.dbOf(env), galleryId);
  if (kept === null) {
    return null;
  }
  const story = await PublicationR2.getPublicStory(
    env.media,
    { storyId: kept.storyId },
    kept.revision,
  );
  if (story === null) {
    return undefined;
  }
  // Its category as it stands, which its author may change unreviewed
  // and the kept form leaves out, and its license.
  const license = kept.license ?? undefined;
  const form = { ...story, category: kept.category };
  return {
    story: license === undefined ? form : { ...form, license },
    from: {
      ...(story.title === undefined ? {} : { title: story.title }),
      gallery: galleryId,
      ...(license === undefined ? {} : { license }),
    },
  };
}

/** What a link finds: the story, or the reason for the model there is none. */
type Lookup = Found | { readonly error: string };

/** The story a link names, as a share or a gallery id, or why not. */
async function lookUp(env: Env, link: ForkLink): Promise<Lookup> {
  if (link.kind !== "gallery") {
    const s = await shared(env, link.id);
    if (s !== null) {
      return s;
    }
    if (link.kind === "share") {
      return {
        error:
          "from: no story is shared at that link: it may have been unshared, or never shared. Ask the user for the link again.",
      };
    }
  }
  const g = await published(env, link.id);
  if (g === undefined) {
    return {
      error:
        "from: that gallery story was published before stories could be copied, and can be copied once its author publishes it again.",
    };
  }
  if (g === null) {
    return {
      error:
        link.kind === "gallery"
          ? "from: no story is in the gallery at that link: it may have been taken out of it. Ask the user for the link again."
          : "from: no story is shared at that link: it may have been unshared, or never shared. Ask the user for the link again.",
    };
  }
  return g;
}

/**
 * What scene_new's `library` asks to carry (#170): its names, and the
 * explainer of the person's the conversation is on, which they come
 * from, if the Worker knows one (service.ts).
 */
export interface CarryAsk {
  readonly library: readonly string[];
  readonly source: string | undefined;
}

/**
 * scene_new, as the Worker answers it before routing the call: a new
 * explainer in the person's studio, copied from the story `from` names
 * if it names one, with the components and modules `carry` names from
 * the story the conversation is on. Answers the new explainer's name
 * and what was carried, or the reason, for the model, that nothing was
 * made: every name is found, and a copy checked against them, first.
 * A call to the sandbox (`sandbox`) opens the new story asking for no
 * speech. Every lookup here is the service's own, through bindings: the
 * read model (D1), R2 and the stories' objects, never a fetch.
 */
export async function startStory(
  env: Env,
  person: Studio.Ref,
  from: string | undefined,
  carry?: CarryAsk,
  sandbox = false,
): Promise<
  | { readonly storyId: string; readonly carried?: Carried }
  | { readonly error: string }
> {
  let carried: Carried | undefined;
  if (carry !== undefined) {
    if (carry.source === undefined) {
      return {
        error:
          'library: this call names no story to copy from; pass "session", the name on the "session:" line of the readouts of the story this conversation is on. Nothing was made.',
      };
    }
    const own = await StoryClient.ownLibrary(
      env,
      { storyId: carry.source },
      person,
    );
    try {
      carried = carryLibrary(
        {
          id: carry.source,
          ...(own.title === undefined ? {} : { title: own.title }),
          library: own.library,
        },
        carry.library,
      );
    } catch (err) {
      return { error: (err as Error).message };
    }
  }
  let found: Found | undefined;
  if (from !== undefined) {
    let link: ForkLink;
    try {
      link = forkLink(from, [env.VIZMODE_APP_ORIGIN]);
    } catch (err) {
      return { error: (err as Error).message };
    }
    const looked = await lookUp(env, link);
    if ("error" in looked) {
      return looked;
    }
    found = looked;
    if (carried !== undefined) {
      try {
        checkCarriedInto(found.story, carried);
      } catch (err) {
        return { error: (err as Error).message };
      }
    }
    // A copy is a new story made, limited as new stories are; a story
    // started empty is admitted at its first beat (mcp-ops.ts).
    if (isPerson(person.studioId)) {
      const admitted = await env.AUTH.admitWork(person.studioId, {
        kind: "story",
        amount: 1,
      });
      if (admitted.refusal !== null) {
        return {
          error: storyRefused(admitted.refusal, Date.now(), "scene_new"),
        };
      }
    }
  }
  const storyId = await studio(env, person).start();
  if (found !== undefined) {
    try {
      await StoryClient.fork(env, { storyId }, person, found.story, found.from);
    } catch (err) {
      // Its original was deleted between being found and being copied:
      // the new story is left empty, and goes as empty ones do.
      if (err instanceof Error && err.message.endsWith(COPY_GONE)) {
        return {
          error:
            "from: the story at that link was deleted while it was being copied. Ask the user for the link again; it may be gone for good.",
        };
      }
      throw err;
    }
  }
  if (carried !== undefined) {
    await StoryClient.carry(env, { storyId }, person, carried.sources, sandbox);
  }
  return { storyId, ...(carried === undefined ? {} : { carried }) };
}

/** The base64 written at a time: a multiple of three bytes, so pieces join. */
const PIECE = 3 * 32 * 1024;

/**
 * A shared or published story's public form as JSON, with every asset
 * it names inside, for a local server to copy (host-local's fork.ts);
 * null for a link that finds none. The assets are those the story's
 * own record names, read by key, and streamed one at a time, so a
 * story's narration is never all in memory at once. Never cached: a
 * story unshared or taken out of the gallery stops being copied at once.
 */
export async function serveForm(
  env: ReadEnv,
  of: MediaOf,
): Promise<Response | null> {
  let found: Found | null | undefined;
  if ("gallery" in of && typeof of.gallery === "string") {
    found = await published(env, of.gallery);
  } else if ("share" in of && typeof of.share === "string") {
    found = await shared(env, of.share);
  }
  if (found === null || found === undefined) {
    return null;
  }
  // As it leaves its author: no beat or picture says when it was made.
  const story = undatedStory(found.story);
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const write = (text: string) => writer.write(encoder.encode(text));
  const written = (async () => {
    const head = JSON.stringify({ ...story, assets: undefined });
    await write(`${head.slice(0, -1)},"assets":{`);
    let first = true;
    for (const key of transferKeys(story)) {
      const asset = await MediaR2.getAsset(env.media, key);
      if (asset === null) {
        continue;
      }
      await write(
        `${first ? "" : ","}${JSON.stringify(key)}:{"type":${JSON.stringify(asset.type)},"data":"`,
      );
      for (let i = 0; i < asset.bytes.length; i += PIECE) {
        await write(base64(asset.bytes.subarray(i, i + PIECE)));
      }
      await write(`"}`);
      first = false;
    }
    await write("}}");
    await writer.close();
  })();
  written.catch((err: unknown) => {
    console.error(err);
    void writer.abort(err).catch(() => undefined);
  });
  return new Response(readable, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
