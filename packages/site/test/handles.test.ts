/**
 * Handles as the site and the service both read them (the contract's
 * handles.ts): their form, the reserved words, which hold every
 * top-level page of the site and of vizmode-auth beside it; the
 * Account page's guard on posts from anywhere but the site's own
 * pages; and the fixtures, which keep the service's rules for a
 * handle and a credit.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { clearedSession, fromThisSite, sessionToken } from "../src/account.ts";
import {
  HANDLE_MAX,
  HANDLE_MIN,
  RESERVED,
  handleProblem,
  isHandle,
  isHandleForm,
  profilePath,
} from "../src/contract/handles.ts";
import type { Env } from "../src/env.ts";
import { FixtureStories } from "../src/fixtures/service.ts";

const SITE = "https://vizmode.ai";
const env = { VIZMODE_ORIGIN: SITE } as Env;

void suite("a handle's form", () => {
  void test("takes lowercase letters and digits with single hyphens between, 3 to 39", () => {
    for (const ok of [
      "ada",
      "a1b",
      "quiet-otter-482",
      "x".repeat(HANDLE_MAX),
      "007",
    ]) {
      assert.equal(handleProblem(ok), null, ok);
      assert.ok(isHandle(ok));
    }
    const bad: [string, RegExp][] = [
      ["", /Choose/],
      ["x".repeat(HANDLE_MIN - 1), /at least/],
      ["x".repeat(HANDLE_MAX + 1), /at most/],
      ["Ada", /lowercase/],
      ["ad a", /lowercase/],
      ["ad_a", /lowercase/],
      ["adä", /lowercase/],
      ["ada.lovelace", /lowercase/],
      ["-ada", /hyphen/],
      ["ada-", /hyphen/],
      ["a--da", /hyphen/],
      ["admin", /reserved/],
    ];
    for (const [handle, said] of bad) {
      assert.match(handleProblem(handle) ?? "", said, handle);
      assert.equal(isHandle(handle), false, handle);
    }
    assert.equal(isHandle(7), false);
    assert.equal(
      isHandleForm("vizmode"),
      true,
      "reserved, but a page may name it",
    );
    assert.equal(isHandleForm("../x"), false);
    assert.equal(profilePath("ada"), "/@ada");
  });

  void test("reserves every top-level page of the site and of sign-in, and VizMode's names", () => {
    const pages = fs
      .readdirSync(new URL("../src/pages/", import.meta.url))
      .map((f) => f.replace(/\.(astro|ts)$/, "").replace(/\.json$/, ""))
      .filter((f) => !f.startsWith("@") && !f.startsWith("["));
    const signIn = [
      "authorize",
      "oauth",
      "signin",
      "signout",
      "standin",
      "well-known",
    ];
    for (const name of [
      ...pages,
      ...signIn,
      "vizmode",
      "claude",
      "anthropic",
      "admin",
    ]) {
      if (isHandleForm(name)) {
        assert.ok(RESERVED.has(name), `${name} is reserved`);
      }
    }
    for (const word of RESERVED) {
      assert.ok(isHandleForm(word), `${word} has a handle's form`);
    }
  });
});

void suite("the Account page's posts", () => {
  const post = (headers: Record<string, string>) =>
    new Request(`${SITE}/account`, { method: "POST", headers });

  void test("are taken only from the site's own pages", () => {
    assert.equal(fromThisSite(post({ origin: SITE }), env), true);
    assert.equal(
      fromThisSite(
        post({ origin: SITE, "sec-fetch-site": "same-origin" }),
        env,
      ),
      true,
    );
    assert.equal(
      fromThisSite(post({ "sec-fetch-site": "same-origin" }), env),
      true,
    );
    for (const headers of [
      {},
      { origin: "https://evil.example" },
      { origin: "https://mcp.vizmode.ai" },
      { origin: "http://vizmode.ai" },
      { origin: "null" },
      { origin: "null", "sec-fetch-site": "cross-site" },
      { origin: SITE, "sec-fetch-site": "cross-site" },
      { origin: SITE, "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "none" },
    ]) {
      assert.equal(
        fromThisSite(post(headers), env),
        false,
        JSON.stringify(headers),
      );
    }
  });

  void test("read the session cookie, and clear it once the account is gone", () => {
    const token = `${"a".repeat(32)}.${"b".repeat(43)}`;
    assert.equal(
      sessionToken(
        post({ cookie: `x=1; __Host-vizmode-session=${token}; y=2` }),
      ),
      token,
    );
    assert.equal(sessionToken(post({})), undefined);
    assert.match(
      clearedSession(),
      /^__Host-vizmode-session=; Max-Age=0; Path=\/; Secure/,
    );
  });
});

void suite("the fixtures' account", () => {
  void test("keeps the service's rules for a handle and a credit", async () => {
    const f = new FixtureStories();
    const before = await f.account("p");
    assert.equal(handleProblem(before.handle), null);
    assert.deepEqual(await f.changeHandle("p", "ada"), {
      ok: false,
      problems: ["That handle is taken."],
    });
    assert.equal((await f.changeHandle("p", "admin")).ok, false);
    const changed = await f.changeHandle("p", "ada-draws");
    assert.ok(changed.ok);
    assert.equal(changed.account.handle, "ada-draws");
    assert.equal(changed.account.previous[0]?.handle, before.handle);
    assert.equal((await f.setCredit("p", "Pen Name")).ok, true);
    assert.equal((await f.account("p")).credit, "Pen Name");
    assert.equal((await f.setCredit("p", "ada-draws")).ok, true);
    assert.equal(
      (await f.account("p")).credit,
      null,
      "the handle is the default",
    );
    assert.equal((await f.setCredit("p", "")).ok, false);
  });
});
