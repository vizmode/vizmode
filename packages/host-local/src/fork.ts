/**
 * Forking on this computer: a new session copied from a story shared on
 * vizmode.ai (or in its gallery), read over HTTPS in its public form
 * (core's fork.ts), with its narration and pictures carried inside, so
 * nothing is voiced again.
 *
 * The story's own components are code its author's Claude wrote, and
 * here they would run in this process's engine (loader.ts), whose V8
 * context keeps a component deterministic but is no sandbox against a
 * component written to escape it, and in the local viewer, which is no
 * sandbox either. So a story that carries any is copied only once the
 * user has said they trust its author ("trust"). The hosted service
 * runs components in isolates of their own, and asks nothing.
 */

import type {
  Carried,
  ForkLink,
  ForkOrigin,
  ForkRequest,
  PublicStory,
} from "@vizmode/core";
import {
  checkCarriedInto,
  forkLink,
  forkedRecord,
  ownComponents,
  readPublicStory,
  transferKeys,
} from "@vizmode/core";
import type { AssetPin } from "@vizmode/scene/catalog";
import { storyPins } from "@vizmode/scene/catalog";
import { FileStore } from "./store.ts";

/** Where VizMode's stories are shared, unless VIZMODE_SITE says otherwise. */
export const DEFAULT_SITE = "https://vizmode.ai";

/** The most bytes a story's public form may have: its audio and pictures are inside. */
export const MAX_FORM_BYTES = 96 * 1024 * 1024;

/**
 * The site stories are copied from: VIZMODE_SITE, for a site run for
 * development, or vizmode.ai. Only https, or http to this computer.
 */
export function siteOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const given = env.VIZMODE_SITE?.trim();
  if (given === undefined || given === "") {
    return DEFAULT_SITE;
  }
  let url: URL;
  try {
    url = new URL(given);
  } catch {
    throw new Error(`VIZMODE_SITE is "${given}", which is not an address`);
  }
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error(
      `VIZMODE_SITE is "${given}"; give an https address, or an http one on this computer`,
    );
  }
  return url.origin;
}

/** What a fork made: the new session's record is saved, its assets stored. */
export interface Forked {
  readonly title: string | undefined;
  readonly beats: number;
}

/**
 * Copies the story `request` names into a new session `id` under
 * `root`: reads its public form from `site`, refuses one that carries
 * components of its own unless the user trusts its author, or one
 * that has its own by a name `carried` brings, and writes
 * the record and every asset it names. Throws an Error written for the
 * model, naming the field, and leaves nothing behind when it does.
 */
export async function forkInto(o: {
  readonly request: ForkRequest;
  readonly id: string;
  readonly site: string;
  readonly root?: string;
  readonly fetch?: typeof fetch;
  /** What scene_new's `library` brings into the copy, checked against it. */
  readonly carried?: Carried;
  /** Fetches the asset versions the story draws, to draw them here. */
  readonly catalog?: {
    fetchAll(pins: Readonly<Record<string, AssetPin>>): Promise<void>;
  };
}): Promise<Forked> {
  const link = forkLink(o.request.from, [o.site]);
  const { story, from } = await fetchStory(link, o.site, o.fetch ?? fetch);
  if (o.carried !== undefined) {
    checkCarriedInto(story, o.carried);
  }
  const own = ownComponents(story);
  if (own.length > 0 && !o.request.trust) {
    const names =
      own.length > 6
        ? `${own.slice(0, 6).join(", ")} and ${own.length - 6} more`
        : own.join(", ");
    throw new Error(
      `trust: ${story.title === undefined ? "the story" : `"${story.title}"`} has ${own.length === 1 ? "a component" : `${own.length} components`} of its own (${names}): code its author's Claude wrote, which would run on this computer outside any sandbox. Ask the user whether they trust whoever made it. Only if they say so, call scene_new again with the same "from" and "trust": true. Nothing was copied.`,
    );
  }
  const store = new FileStore(o.id, o.root);
  try {
    const wanted = new Set(transferKeys(story));
    for (const [key, asset] of Object.entries(story.assets ?? {})) {
      if (wanted.has(key)) {
        await store.putAsset(
          key,
          new Uint8Array(Buffer.from(asset.data, "base64")),
          asset.type,
        );
      }
    }
    const { assets: _, ...form } = story;
    // The figures it draws, in the versions it was made with.
    await o.catalog?.fetchAll(storyPins(form.beats));
    await store.save(
      forkedRecord(form, {
        id: o.id,
        created: new Date().toISOString(),
        from,
      }),
    );
  } catch (err) {
    await store.remove();
    throw err;
  }
  return { title: story.title, beats: story.beats.length };
}

/**
 * The public form of the story a link names, and where it came from:
 * a share link's or a gallery page's, a bare id tried as either.
 */
async function fetchStory(
  link: ForkLink,
  site: string,
  get: typeof fetch,
): Promise<{ story: PublicStory; from: ForkOrigin }> {
  const kinds: ("share" | "gallery")[] =
    link.kind === "either" ? ["share", "gallery"] : [link.kind];
  for (const kind of kinds) {
    const path = kind === "share" ? "shared" : "gallery";
    const url = `${site}/${path}/${link.id}/fork.json`;
    let r: Response;
    try {
      r = await get(url, {
        redirect: "error",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      throw new Error(
        `from: ${site} could not be reached to copy the story (${err instanceof Error ? err.message : String(err)}); try again in a minute`,
      );
    }
    if (r.status === 404) {
      await r.body?.cancel();
      continue;
    }
    if (!r.ok) {
      await r.body?.cancel();
      throw new Error(
        `from: ${site} did not give the story (HTTP ${r.status}); try again in a minute`,
      );
    }
    const story = readPublicStory(JSON.parse(await bounded(r)) as unknown);
    return {
      story,
      from: {
        ...(story.title === undefined ? {} : { title: story.title }),
        ...(kind === "share" ? { share: link.id } : { gallery: link.id }),
        // Published, the form says its license, which the copy keeps.
        ...(story.license === undefined ? {} : { license: story.license }),
      },
    };
  }
  throw new Error(
    link.kind === "gallery"
      ? `from: no story is in the gallery at that link: it may have been taken out of it. Ask the user for the link again.`
      : `from: no story is shared at that link: it may have been unshared, or never shared. Ask the user for the link again.`,
  );
}

/** A response's text, refused past MAX_FORM_BYTES. */
async function bounded(r: Response): Promise<string> {
  const declared = Number(r.headers.get("content-length") ?? "0");
  if (declared > MAX_FORM_BYTES) {
    await r.body?.cancel();
    throw tooLarge();
  }
  if (r.body === null) {
    return "";
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the body.
  for await (const value of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += value.byteLength;
    if (size > MAX_FORM_BYTES) {
      throw tooLarge();
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}

function tooLarge(): Error {
  return new Error(
    `from: the story is larger than ${MAX_FORM_BYTES / 1024 / 1024} MB, more than VizMode copies`,
  );
}
