import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { API, verifyToken } from "../scripts/cloudflare-api.ts";

/** A token's shape, built here, never a real one's. */
const TOKEN = ["test", "token", "0"].join("-");
const ACCOUNT = "a".repeat(32);

/**
 * Runs `body` with fetch answering each verify endpoint as `answers`
 * says (an absent one answers as Cloudflare does for a token it doesn't
 * know there), and records the URLs asked.
 */
async function answering<T>(
  answers: Record<string, { status: number; body: unknown }>,
  body: () => Promise<T>,
): Promise<{ asked: string[]; result: T | Error }> {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push(url);
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      `Bearer ${TOKEN}`,
    );
    const a = answers[url] ?? {
      status: 401,
      body: {
        success: false,
        errors: [{ code: 1000, message: "Invalid API Token" }],
      },
    };
    return Promise.resolve(Response.json(a.body, { status: a.status }));
  };
  try {
    return { asked, result: await body() };
  } catch (error) {
    return { asked, result: error as Error };
  } finally {
    globalThis.fetch = real;
  }
}

const ACCOUNT_VERIFY = `${API}/accounts/${ACCOUNT}/tokens/verify`;
const USER_VERIFY = `${API}/user/tokens/verify`;
const active = {
  status: 200,
  body: { success: true, result: { id: "t", status: "active" } },
};

void suite("verifying CLOUDFLARE_API_TOKEN", () => {
  void test("an account's own token is verified at the account, and /user is never asked", async () => {
    const { asked, result } = await answering(
      { [ACCOUNT_VERIFY]: active },
      () => verifyToken(TOKEN, ACCOUNT),
    );
    assert.equal(result, "account");
    assert.deepEqual(asked, [ACCOUNT_VERIFY]);
  });

  void test("a user's token is verified at /user, after the account's endpoint", async () => {
    const { asked, result } = await answering({ [USER_VERIFY]: active }, () =>
      verifyToken(TOKEN, ACCOUNT),
    );
    assert.equal(result, "user");
    assert.deepEqual(asked, [ACCOUNT_VERIFY, USER_VERIFY]);
  });

  void test("a token active at neither is refused with Cloudflare's words", async () => {
    const disabled = {
      status: 200,
      body: { success: true, result: { id: "t", status: "disabled" } },
    };
    const { result } = await answering({ [ACCOUNT_VERIFY]: disabled }, () =>
      verifyToken(TOKEN, ACCOUNT),
    );
    assert.ok(result instanceof Error);
    assert.match(result.message, /does not call CLOUDFLARE_API_TOKEN active/);
    assert.match(result.message, /account's token, 200 disabled/);
    assert.match(result.message, /user's token, 401 Invalid API Token/);
    assert.doesNotMatch(result.message, new RegExp(TOKEN));
  });
});
