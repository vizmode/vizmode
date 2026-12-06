/**
 * Lists the feedback Claude filed with scene_feedback on the hosted
 * service, read only, as `vizmode feedback` lists a local install's:
 *
 *     pnpm --filter @vizmode/mcp feedback [--since 7d] [--json]
 *
 * Reports are objects under `feedback/` in production's media bucket
 * (src/feedback/). Wrangler can fetch an R2 object but not list a
 * bucket, so this reads both through Cloudflare's REST API, with the
 * token of the maintainer's wrangler login (`wrangler auth token`), and
 * changes nothing. CLOUDFLARE_ACCOUNT_ID picks the account when the
 * login has more than one.
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { FeedbackEntry } from "@vizmode/core";
import {
  feedbackFrom,
  feedbackSince,
  formatFeedback,
} from "@vizmode/host-local";
import * as Feedback from "../src/feedback/feedback.ts";
import { ENV, readConfig } from "./production.ts";

/** What the lister needs of a bucket: R2's REST API, or a test's binding. */
export interface FeedbackBucket {
  /** One page of the keys under `prefix`, and the cursor to the next. */
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ keys: string[]; cursor?: string }>;
  /** An object's text, or null when it is gone. */
  get(key: string): Promise<string | null>;
}

/** How many reports are fetched at once, well inside the API's limit. */
const FETCHING = 8;

/**
 * Every report in the bucket filed at or after `since`, oldest first.
 * A key carries its report's time, so reports before `since` are never
 * fetched.
 */
export async function readFeedback(
  bucket: FeedbackBucket,
  since?: number,
): Promise<FeedbackEntry[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list(Feedback.PREFIX, cursor);
    for (const key of page.keys) {
      const at = Feedback.filedAt(key);
      if (since === undefined || at === undefined || at >= since) {
        keys.push(key);
      }
    }
    cursor = page.cursor;
  } while (cursor !== undefined);
  const entries: FeedbackEntry[] = [];
  for (let i = 0; i < keys.length; i += FETCHING) {
    const texts = await Promise.all(
      keys.slice(i, i + FETCHING).map((k) => bucket.get(k)),
    );
    for (const text of texts) {
      if (text !== null) {
        entries.push(JSON.parse(text) as FeedbackEntry);
      }
    }
  }
  return feedbackFrom(entries, since);
}

const API = "https://api.cloudflare.com/client/v4";

/** A bucket through Cloudflare's REST API, as the dashboard reads it. */
export function restBucket(
  token: string,
  accountId: string,
  name: string,
): FeedbackBucket {
  const base = `${API}/accounts/${accountId}/r2/buckets/${name}/objects`;
  const headers = { authorization: `Bearer ${token}` };
  return {
    list: async (prefix, cursor) => {
      const url = new URL(base);
      url.searchParams.set("prefix", prefix);
      url.searchParams.set("per_page", "1000");
      if (cursor !== undefined) {
        url.searchParams.set("cursor", cursor);
      }
      const r = await fetch(url, { headers });
      const body = (await r.json()) as {
        success: boolean;
        errors?: { message: string }[];
        result?: { key: string }[];
        result_info?: { cursor?: string; is_truncated?: boolean };
      };
      if (!r.ok || !body.success) {
        throw new Error(
          `listing ${name}/${prefix} failed (${r.status}): ${body.errors?.map((e) => e.message).join("; ") ?? ""}`,
        );
      }
      const next = body.result_info;
      return {
        keys: (body.result ?? []).map((o) => o.key),
        ...(next?.is_truncated === true && next.cursor !== undefined
          ? { cursor: next.cursor }
          : {}),
      };
    },
    get: async (key) => {
      const r = await fetch(`${base}/${encodeURIComponent(key)}`, {
        headers,
      });
      if (r.status === 404) {
        return null;
      }
      if (!r.ok) {
        throw new Error(`reading ${name}/${key} failed (${r.status})`);
      }
      return r.text();
    },
  };
}

const here = fileURLToPath(new URL("../", import.meta.url));

/** The login's token, as wrangler gives it; it is never printed. */
function wranglerToken(): string {
  const r = spawnSync("pnpm", ["exec", "wrangler", "auth", "token", "--json"], {
    cwd: here,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  const token =
    r.status === 0
      ? (JSON.parse(r.stdout) as { token?: string }).token
      : undefined;
  if (token === undefined) {
    fail("wrangler is not logged in: run `pnpm exec wrangler login` first");
  }
  return token;
}

async function accountId(token: string): Promise<string> {
  const given = process.env["CLOUDFLARE_ACCOUNT_ID"];
  if (given !== undefined && given !== "") {
    return given;
  }
  const r = await fetch(`${API}/accounts`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const accounts =
    ((await r.json()) as { result?: { id: string; name: string }[] }).result ??
    [];
  if (accounts.length !== 1) {
    fail(
      `the login reaches ${accounts.length} accounts; set CLOUDFLARE_ACCOUNT_ID to one of ${accounts.map((a) => `${a.id} (${a.name})`).join(", ")}`,
    );
  }
  return accounts[0]!.id;
}

function fail(message: string): never {
  console.error(`vizmode feedback: ${message}`);
  process.exit(1);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { since: { type: "string" }, json: { type: "boolean" } },
  });
  const since =
    values.since === undefined ? undefined : feedbackSince(values.since);
  if (values.since !== undefined && since === undefined) {
    fail("--since: give a span such as 7d, 12h or 30m, or a date");
  }
  // The bucket production binds as `media`, by the name its config gives.
  const bucket = readConfig(here, ENV).r2_buckets.find(
    (b) => b.binding === "media",
  )?.bucket_name;
  if (bucket === undefined) {
    fail("production's config binds no media bucket");
  }
  const token = wranglerToken();
  const entries = await readFeedback(
    restBucket(token, await accountId(token), bucket),
    since,
  );
  process.stdout.write(formatFeedback(entries, values.json));
}
