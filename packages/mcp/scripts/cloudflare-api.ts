/**
 * Cloudflare's REST API as the maintainer's scripts reach it: with the
 * token of their wrangler login, or CLOUDFLARE_API_TOKEN where it is
 * set (as in CI's deploy job), in the account the login reaches, or the
 * one CLOUDFLARE_ACCOUNT_ID names. Each function throws an Error that
 * says what to do, for the script to print.
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const API = "https://api.cloudflare.com/client/v4";

const here = fileURLToPath(new URL("../", import.meta.url));

/** The login's token, as wrangler gives it; it is never printed. */
export function wranglerToken(): string {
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
    throw new Error(
      "wrangler is not logged in: run `pnpm exec wrangler login` first",
    );
  }
  return token;
}

/**
 * CLOUDFLARE_API_TOKEN, which wrangler and cf both take over any stored
 * login; undefined where it is unset or empty.
 */
export function envToken(): string | undefined {
  const token = process.env["CLOUDFLARE_API_TOKEN"];
  return token === undefined || token === "" ? undefined : token;
}

/** Whether a token is an account's own (account-owned) or a user's. */
export type TokenKind = "account" | "user";

/**
 * Asks Cloudflare whether `token` is active, and whose it is. An
 * account-owned token is verified at the account's own endpoint and
 * cannot read /user, where a user's token is verified; so the account's
 * endpoint is asked first, then the user's. Neither needs a permission.
 * Throws an Error with Cloudflare's own words if neither calls it active.
 */
export async function verifyToken(
  token: string,
  account: string,
): Promise<TokenKind> {
  const said: string[] = [];
  for (const [kind, url] of [
    ["account", `${API}/accounts/${account}/tokens/verify`],
    ["user", `${API}/user/tokens/verify`],
  ] as const) {
    const r = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await r.json().catch(() => ({}))) as {
      success?: boolean;
      errors?: { code?: number; message: string }[];
      result?: { status?: string };
    };
    if (r.ok && body.success === true && body.result?.status === "active") {
      return kind;
    }
    said.push(
      `as ${kind === "account" ? "the account's" : "a user's"} token, ${r.status} ${body.result?.status ?? body.errors?.map((e) => e.message).join("; ") ?? ""}`.trim(),
    );
  }
  throw new Error(
    `Cloudflare does not call CLOUDFLARE_API_TOKEN active for the account CLOUDFLARE_ACCOUNT_ID names (${said.join("; ")}): check both values`,
  );
}

export function givenAccount(): string | undefined {
  const given = process.env["CLOUDFLARE_ACCOUNT_ID"];
  return given === undefined || given === "" ? undefined : given;
}

/** The account: CLOUDFLARE_ACCOUNT_ID's, or the login's only one. */
export async function accountId(token: string): Promise<string> {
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
    throw new Error(
      `the login reaches ${accounts.length} accounts; set CLOUDFLARE_ACCOUNT_ID to one of ${accounts.map((a) => `${a.id} (${a.name})`).join(", ")}`,
    );
  }
  return accounts[0]!.id;
}

/** One page of a list from the API, or an Error saying why not. */
async function page<T>(
  token: string,
  url: URL,
  what: string,
): Promise<{ result: T[]; cursor: string | undefined }> {
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  const body = (await r.json()) as {
    success: boolean;
    errors?: { message: string }[];
    result?: T[];
    result_info?: { cursor?: string };
  };
  if (!r.ok || !body.success) {
    throw new Error(
      `listing ${what} failed (${r.status}): ${body.errors?.map((e) => e.message).join("; ") ?? ""}`,
    );
  }
  const cursor = body.result_info?.cursor;
  return {
    result: body.result ?? [],
    cursor: cursor === undefined || cursor === "" ? undefined : cursor,
  };
}

/**
 * The id of every object of a Durable Object class that holds stored
 * data: every one there is, page by page.
 */
export async function durableObjects(
  token: string,
  account: string,
  script: string,
  className: string,
): Promise<string[]> {
  const namespaces = await page<{
    id: string;
    script?: string;
    class?: string;
  }>(
    token,
    new URL(`${API}/accounts/${account}/workers/durable_objects/namespaces`),
    "Durable Object namespaces",
  );
  const ns = namespaces.result.find(
    (n) => n.script === script && n.class === className,
  );
  if (ns === undefined) {
    throw new Error(`no Durable Object namespace of ${script}'s ${className}`);
  }
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const url = new URL(
      `${API}/accounts/${account}/workers/durable_objects/namespaces/${ns.id}/objects`,
    );
    url.searchParams.set("limit", "10000");
    if (cursor !== undefined) {
      url.searchParams.set("cursor", cursor);
    }
    const listed = await page<{ id: string; hasStoredData?: boolean }>(
      token,
      url,
      `${className} objects`,
    );
    ids.push(
      ...listed.result
        .filter((o) => o.hasStoredData !== false)
        .map((o) => o.id),
    );
    cursor = listed.cursor;
  } while (cursor !== undefined);
  return ids;
}
