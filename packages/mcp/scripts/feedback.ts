/**
 * Triage of the feedback Claude filed with scene_feedback on the hosted
 * service, with the commands `vizmode feedback` runs on a local
 * install's (feedback-triage.ts in @vizmode/host-local):
 *
 *     pnpm --filter @vizmode/mcp feedback [list] [--new] [--since 7d] [--json]
 *     pnpm --filter @vizmode/mcp feedback ack <id> --yes
 *     pnpm --filter @vizmode/mcp feedback clear <id> --issue <url> --yes
 *     pnpm --filter @vizmode/mcp feedback dispositions [--json]
 *
 * Reports are objects under `feedback/` in production's media bucket
 * (src/feedback/), and triage's records objects under
 * `feedback-triage/`. With R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY,
 * an R2 token's S3 credentials, and CLOUDFLARE_ACCOUNT_ID, it reads and
 * writes through R2's S3 API (r2-s3.ts), whose create-only writes keep
 * two runs from both claiming one report. Without them it only reads,
 * through Cloudflare's REST API with the token of the maintainer's
 * wrangler login, since wrangler can fetch an R2 object but not list a
 * bucket; CLOUDFLARE_ACCOUNT_ID picks the account when the login has
 * more than one.
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { FeedbackEntry } from "@vizmode/core";
import type { MarkedState, TriageStore } from "@vizmode/host-local";
import { runFeedback } from "@vizmode/host-local";
import * as Feedback from "../src/feedback/feedback.ts";
import { ENV, readConfig } from "./production.ts";
import { r2Endpoint, s3Bucket } from "./r2-s3.ts";

/**
 * What triage needs of a bucket: R2's S3 API, its REST API (which this
 * script only reads through), or a test's binding.
 */
export interface FeedbackBucket {
  /** One page of the keys under `prefix`, and the cursor to the next. */
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ keys: string[]; cursor?: string }>;
  /** An object's text, or null when it is gone. */
  get(key: string): Promise<string | null>;
  /** Writes `text` only if `key` is absent, atomically; false if not. */
  create?(key: string, text: string): Promise<boolean>;
  delete?(key: string): Promise<void>;
}

/** Every key under `prefix`, page by page. */
async function keysUnder(
  bucket: FeedbackBucket,
  prefix: string,
): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list(prefix, cursor);
    keys.push(...page.keys);
    cursor = page.cursor;
  } while (cursor !== undefined);
  return keys;
}

/**
 * The bucket as triage's store: each report one object, each record
 * another (src/feedback/feedback.ts has the keys). `readOnly` says why
 * a bucket that cannot write does not.
 */
export function bucketStore(
  bucket: FeedbackBucket,
  where: string,
  readOnly?: string,
): TriageStore {
  const json = async (key: string): Promise<unknown> => {
    const text = await bucket.get(key);
    return text === null ? null : (JSON.parse(text) as unknown);
  };
  const writer = <K extends "create" | "delete">(
    name: K,
  ): NonNullable<FeedbackBucket[K]> => {
    const f = bucket[name];
    if (f === undefined || readOnly !== undefined) {
      throw new Error(readOnly ?? `the bucket cannot ${name}`);
    }
    return f.bind(bucket) as NonNullable<FeedbackBucket[K]>;
  };
  return {
    where,
    ...(readOnly === undefined ? {} : { readOnly }),
    reportIds: async () =>
      (await keysUnder(bucket, Feedback.PREFIX))
        .map(Feedback.reportId)
        .filter((id) => id !== undefined),
    report: async (id) =>
      (await json(Feedback.reportKey(id))) as FeedbackEntry | null,
    forget: (id) => writer("delete")(Feedback.reportKey(id)),
    markIds: async (state: MarkedState) => {
      const prefix = `${Feedback.TRIAGE_PREFIX}${state}/`;
      return (await keysUnder(bucket, prefix))
        .map((k) => /^[^/]+\/[^/]+\/([^/]+)\.json$/.exec(k)?.[1])
        .filter((id) => id !== undefined);
    },
    readMark: (state, id) => json(Feedback.triageKey(state, id)),
    mark: (state, id, record) =>
      writer("create")(
        Feedback.triageKey(state, id),
        `${JSON.stringify(record)}\n`,
      ),
  };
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

function givenAccount(): string | undefined {
  const given = process.env["CLOUDFLARE_ACCOUNT_ID"];
  return given === undefined || given === "" ? undefined : given;
}

async function accountId(token: string): Promise<string> {
  const given = givenAccount();
  if (given !== undefined) {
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
  // The bucket production binds as `media`, by the name its config gives.
  const name = readConfig(here, ENV).r2_buckets.find(
    (b) => b.binding === "media",
  )?.bucket_name;
  if (name === undefined) {
    fail("production's config binds no media bucket");
  }
  const where = `production's ${name} bucket`;
  const accessKeyId = process.env["R2_ACCESS_KEY_ID"] ?? "";
  const secretAccessKey = process.env["R2_SECRET_ACCESS_KEY"] ?? "";
  let store: TriageStore;
  if (accessKeyId !== "" && secretAccessKey !== "") {
    const account = givenAccount();
    if (account === undefined) {
      fail("set CLOUDFLARE_ACCOUNT_ID beside the R2 token's credentials");
    }
    store = bucketStore(
      s3Bucket(r2Endpoint(account), name, { accessKeyId, secretAccessKey }),
      where,
    );
  } else {
    const token = wranglerToken();
    store = bucketStore(
      restBucket(token, await accountId(token), name),
      where,
      `acknowledging and clearing write through R2's S3 API, whose create-only writes keep two runs from both taking a report: set R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY to an R2 token's credentials with Object Read & Write on ${name}, and CLOUDFLARE_ACCOUNT_ID (README, Feedback)`,
    );
  }
  process.exitCode = await runFeedback(store, process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
}
