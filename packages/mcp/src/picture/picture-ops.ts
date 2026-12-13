/**
 * The hosted ImageFetcher (core's host.ts): a picture a beat gives by
 * https address, fetched from a story's object, under the same contract
 * as the local one (host-local's images.ts). Only https; every address
 * and every redirect checked before it is fetched (picture.ts); a few
 * redirects; one deadline for the whole; the body read no further than
 * a picture may be. Whether the bytes are a picture, and their pixels,
 * the session checks after, the same for every host (core's images.ts),
 * and it stores what it takes as any asset: held first in the registry,
 * then in R2 (story-ops.ts's putAsset).
 *
 * Each fetch is admitted against the person's hourly picture limit
 * first (auth's usage-limit.ts), refused or not, since a failed fetch
 * costs the same reach.
 */

import type { ImageFetcher } from "@vizmode/core/hosted";
import { MAX_IMAGE_BYTES } from "@vizmode/core/hosted";
import { REDIRECTS, TIMEOUT_MS, addressRefusal } from "./picture.ts";

export interface PictureWeb {
  /** The fetch to reach the web through: the Worker's own, or the tests'. */
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Hosts this service runs on, refused besides its zone (picture.ts). */
  readonly own: readonly string[];
  /** Admits one fetch for the story's person: null, or why not. */
  readonly admit: () => Promise<string | null>;
  /** The deadline; TIMEOUT_MS but in tests. */
  readonly timeoutMs?: number;
}

/** Fetches pictures from public https addresses, from the edge. */
export class HostedImages implements ImageFetcher {
  readonly #web: PictureWeb;

  constructor(web: PictureWeb) {
    this.#web = web;
  }

  async fetch(url: string): Promise<Uint8Array> {
    let at: URL;
    try {
      at = new URL(url);
    } catch {
      throw new Error(`"${url}" is not an address`);
    }
    // An address that is never fetched costs the person nothing.
    const refused = addressRefusal(at, this.#web.own);
    if (refused !== null) {
      throw new Error(refused);
    }
    const admitted = await this.#web.admit();
    if (admitted !== null) {
      throw new Error(admitted);
    }
    const ms = this.#web.timeoutMs ?? TIMEOUT_MS;
    const signal = AbortSignal.timeout(ms);
    const late = () =>
      new Error(`it took more than ${ms / 1000} seconds to arrive`);
    for (let hop = 0; hop <= REDIRECTS; hop++) {
      if (hop > 0) {
        const again = addressRefusal(at, this.#web.own);
        if (again !== null) {
          throw new Error(`it redirects to ${at.href}, and ${again}`);
        }
      }
      let res: Response;
      try {
        res = await this.#web.fetch(at.href, {
          redirect: "manual",
          signal,
          headers: {
            accept: "image/png, image/jpeg, image/gif, image/webp",
            "user-agent": "VizMode",
          },
        });
      } catch (err) {
        throw signal.aborted
          ? late()
          : new Error(`it could not be reached: ${(err as Error).message}`);
      }
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location !== null) {
        await res.body?.cancel();
        try {
          at = new URL(location, at);
        } catch {
          throw new Error(
            `it redirects to "${location}", which is not an address`,
          );
        }
        continue;
      }
      if (res.status !== 200) {
        await res.body?.cancel();
        throw new Error(`the server answered ${res.status}`);
      }
      const type = (res.headers.get("content-type") ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      if (!type.startsWith("image/")) {
        await res.body?.cancel();
        throw new Error(
          `the server calls it ${type === "" ? "nothing" : type}, not a picture; give the address of the image itself`,
        );
      }
      const length = Number(res.headers.get("content-length") ?? 0);
      if (length > MAX_IMAGE_BYTES) {
        await res.body?.cancel();
        throw new Error(
          `it is ${mb(length)}, more than the ${mb(MAX_IMAGE_BYTES)} a picture may be`,
        );
      }
      return readBounded(res, signal, late);
    }
    throw new Error(`it redirects more than ${REDIRECTS} times`);
  }
}

/**
 * A response's body, whole, by the deadline and within a picture's
 * size: a server that drips bytes, or sends more than its length said,
 * is cut off rather than held for as long as it likes.
 */
export async function readBounded(
  res: Response,
  signal: AbortSignal,
  late: () => Error,
  most: number = MAX_IMAGE_BYTES,
): Promise<Uint8Array> {
  if (res.body === null) {
    return new Uint8Array(0);
  }
  const reader = res.body.getReader();
  const abort = () => {
    reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", abort);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      let read: ReadableStreamReadResult<Uint8Array>;
      try {
        read = await reader.read();
      } catch (err) {
        throw signal.aborted
          ? late()
          : new Error(`it stopped arriving: ${(err as Error).message}`);
      }
      if (signal.aborted) {
        throw late();
      }
      if (read.done) {
        break;
      }
      total += read.value.byteLength;
      if (total > most) {
        abort();
        throw new Error(
          `it is more than the ${mb(most)} a picture may be; make it smaller`,
        );
      }
      chunks.push(read.value);
    }
  } finally {
    signal.removeEventListener("abort", abort);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

function mb(n: number): string {
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
