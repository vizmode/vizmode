/**
 * Purging tags from the zone's cache (purge.ts): through Cloudflare's
 * API with the purge token, or logged where there is none.
 */

import type { PurgeEnv } from "./purge.ts";
import { PURGE_LOGGED, PurgeError, TAGS_PER_PURGE } from "./purge.ts";

const API = "https://api.cloudflare.com/client/v4";

/** What purges tags, for the PublicDomain to hold. */
export interface Purger {
  /** Purges at most TAGS_PER_PURGE tags; throws PurgeError on failure. */
  purge(tags: readonly string[]): Promise<void>;
}

/** The purger the environment says: the API's, or the log's. */
export function purgerOf(env: PurgeEnv): Purger {
  const token = env.CLOUDFLARE_PURGE_TOKEN;
  const zone = env.VIZMODE_PURGE_ZONE;
  if (
    token === undefined ||
    token === "" ||
    zone === undefined ||
    zone === ""
  ) {
    return {
      purge: (tags) => {
        console.log(`${PURGE_LOGGED} ${tags.join(" ")}`);
        return Promise.resolve();
      },
    };
  }
  let zoneId: Promise<string> | undefined;
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
  const idOf = (): Promise<string> => {
    zoneId ??= (async () => {
      const r = await fetch(`${API}/zones?name=${encodeURIComponent(zone)}`, {
        headers,
      });
      const body = await r.json<{
        success?: boolean;
        result?: { id: string }[];
      }>();
      const id = body.result?.[0]?.id;
      if (!r.ok || body.success !== true || id === undefined) {
        throw new PurgeError(
          `the purge token can't find the zone ${zone} (${r.status})`,
          null,
        );
      }
      return id;
    })();
    // A failure is asked again next time.
    zoneId.catch(() => {
      zoneId = undefined;
    });
    return zoneId;
  };
  return {
    async purge(tags) {
      if (tags.length === 0) {
        return;
      }
      if (tags.length > TAGS_PER_PURGE) {
        throw new PurgeError(`at most ${TAGS_PER_PURGE} tags a purge`, null);
      }
      const r = await fetch(`${API}/zones/${await idOf()}/purge_cache`, {
        method: "POST",
        headers,
        body: JSON.stringify({ tags }),
      });
      if (r.ok) {
        await r.body?.cancel();
        return;
      }
      const after = Number(r.headers.get("retry-after"));
      const text = (await r.text()).slice(0, 300);
      throw new PurgeError(
        `purging ${tags.length} tags failed (${r.status}): ${text}`,
        Number.isFinite(after) && after > 0 ? after * 1000 : null,
      );
    },
  };
}
