/**
 * A work account's sign-in links and the sessions they open, over the
 * session aspect's own SQL in Node's SQLite, with a clock the tests
 * set (src/session/session-ops.ts): a link works once and for 5
 * minutes, only while an assertion vouched for the member within an
 * access token's hour, at most 30 an hour; its session ends 8 hours
 * after that assertion, whenever it was opened, and a second use ends
 * it. Then where links may lead, and when a work account is deleted
 * for going unused (src/person/person-ops.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const SessionOps = await import("../src/session/session-ops.ts");
const SessionSql = await import("../src/session/session-sql.ts");
const {
  SITE_LINK_TTL_MS,
  SITE_LINKS_PER_HOUR,
  VOUCHED_WITHIN_MS,
  WORK_SESSION_MS,
  destinationPath,
  personOf,
} = await import("../src/session/session.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");
const { WORK_RETENTION_MS, isWork, issuerOf } =
  await import("../src/person/person.ts");
const { deletedAt, retentionOf } = await import("../src/person/person-ops.ts");

const ISSUER = "https://vizmode.test";
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const T0 = Date.parse("2026-12-07T09:00:00Z");

const MEMBER = {
  personId: "a".repeat(32),
  provider: "claude",
  subject: "https://identity.anthropic.com/issuers/iss_acme#alex@acme.example",
  email: "alex@acme.example",
  name: null,
  assertedSubject: "sub-1",
  createdAt: T0 - 30 * 24 * HOUR,
  signedInAt: T0,
};

/** A person's object's storage, migrated, for `entity`. */
function access(entity = MEMBER) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, SessionSql.migrations);
  return { context: { sql, entity } };
}

async function mint(a: ReturnType<typeof access>, now: number, vouchedAt = T0) {
  const made = await SessionOps.mintSiteLink(
    a,
    "/mine/s1?share",
    vouchedAt,
    now,
  );
  assert.ok(made.ok, "a link was made");
  return made;
}

void suite("sign-in links", () => {
  void test("are made for the member, carry their id, and work for 5 minutes", async () => {
    const a = access();
    const made = await mint(a, T0 + MINUTE);
    assert.equal(personOf(made.code), MEMBER.personId);
    assert.equal(made.expiresAt, T0 + MINUTE + SITE_LINK_TTL_MS);
    const ready = await SessionOps.siteLinkOf(a, made.code, T0 + 2 * MINUTE);
    assert.deepEqual(ready, {
      state: "ready",
      destination: "/mine/s1?share",
      sessionEndsAt: T0 + WORK_SESSION_MS,
    });
    const late = await SessionOps.siteLinkOf(a, made.code, made.expiresAt);
    assert.deepEqual(late, { state: "expired" });
    const spent = await SessionOps.redeemSiteLink(
      a,
      made.code,
      ISSUER,
      made.expiresAt + 1,
    );
    assert.deepEqual(spent, { ok: false, reason: "expired" });
  });

  void test("are refused once no assertion has vouched for the member within a token's hour", async () => {
    const a = access();
    const fresh = await SessionOps.mintSiteLink(
      a,
      "/mine",
      T0,
      T0 + VOUCHED_WITHIN_MS,
    );
    assert.equal(fresh.ok, true);
    const stale = await SessionOps.mintSiteLink(
      a,
      "/mine",
      T0,
      T0 + VOUCHED_WITHIN_MS + 1,
    );
    assert.deepEqual(stale, { ok: false, reason: "unvouched" });
    assert.ok(
      VOUCHED_WITHIN_MS >= HOUR && VOUCHED_WITHIN_MS <= HOUR + 5 * MINUTE,
      "an access token's hour, and a little skew",
    );
  });

  void test("are limited to 30 an hour, and the limit refills as the hour passes", async () => {
    const a = access();
    for (let i = 0; i < SITE_LINKS_PER_HOUR; i++) {
      await mint(a, T0 + i * 1000, T0 + i * 1000);
    }
    const more = await SessionOps.mintSiteLink(
      a,
      "/mine",
      T0 + 40_000,
      T0 + 40_000,
    );
    assert.deepEqual(more, { ok: false, reason: "busy" });
    const later = T0 + HOUR + 1000;
    const again = await SessionOps.mintSiteLink(a, "/mine", later, later);
    assert.equal(again.ok, true);
  });

  void test("read without spending: reading as often as a preview does leaves the link working", async () => {
    const a = access();
    const made = await mint(a, T0);
    for (let i = 0; i < 5; i++) {
      assert.equal(
        (await SessionOps.siteLinkOf(a, made.code, T0 + i)).state,
        "ready",
      );
    }
    const spent = await SessionOps.redeemSiteLink(
      a,
      made.code,
      ISSUER,
      T0 + 10,
    );
    assert.equal(spent.ok, true);
  });

  void test("name nothing when changed, or when another person's", async () => {
    const a = access();
    const made = await mint(a, T0);
    const changed = `${made.code.slice(0, -1)}${made.code.endsWith("A") ? "B" : "A"}`;
    assert.deepEqual(await SessionOps.siteLinkOf(a, changed, T0), {
      state: "unknown",
    });
    assert.deepEqual(await SessionOps.redeemSiteLink(a, changed, ISSUER, T0), {
      ok: false,
      reason: "unknown",
    });
  });
});

void suite("a work account's session", () => {
  void test("ends 8 hours after the assertion that vouched for the member, however late the link was spent", async () => {
    const a = access();
    const vouchedAt = T0;
    const made = await mint(a, T0 + 50 * MINUTE, vouchedAt);
    const spentAt = T0 + 52 * MINUTE;
    const spent = await SessionOps.redeemSiteLink(
      a,
      made.code,
      ISSUER,
      spentAt,
    );
    assert.ok(spent.ok);
    assert.equal(spent.destination, "/mine/s1?share");
    assert.equal(spent.issued.expiresAt, vouchedAt + WORK_SESSION_MS);
    assert.equal(spent.issued.personId, MEMBER.personId);
    const token = spent.issued.token;
    const live = (at: number) => SessionOps.recognize(a, token, ISSUER, at);
    assert.notEqual(await live(vouchedAt + WORK_SESSION_MS - 1), undefined);
    assert.equal(await live(vouchedAt + WORK_SESSION_MS), undefined);
    // Only on the origin it was made for.
    assert.equal(
      await SessionOps.recognize(a, token, "https://elsewhere.test", spentAt),
      undefined,
    );
  });

  void test("is renewed only by a new link, which a newer assertion stands behind", async () => {
    const a = access();
    const first = await mint(a, T0, T0);
    const one = await SessionOps.redeemSiteLink(a, first.code, ISSUER, T0 + 1);
    assert.ok(one.ok);
    // Using the session changes nothing: it is read, never extended.
    for (const at of [T0 + HOUR, T0 + 4 * HOUR, T0 + 7 * HOUR]) {
      assert.notEqual(
        await SessionOps.recognize(a, one.issued.token, ISSUER, at),
        undefined,
      );
    }
    assert.equal(
      await SessionOps.recognize(
        a,
        one.issued.token,
        ISSUER,
        T0 + WORK_SESSION_MS,
      ),
      undefined,
    );
    // Seven hours on, Claude vouched for them again: a new link, and a
    // session 8 hours from that assertion.
    const vouched = T0 + 7 * HOUR;
    const second = await mint(a, vouched + MINUTE, vouched);
    const two = await SessionOps.redeemSiteLink(
      a,
      second.code,
      ISSUER,
      vouched + 2 * MINUTE,
    );
    assert.ok(two.ok);
    assert.equal(two.issued.expiresAt, vouched + WORK_SESSION_MS);
  });

  void test("a second use of its link is refused and ends the session the first use opened", async () => {
    const a = access();
    const made = await mint(a, T0);
    const first = await SessionOps.redeemSiteLink(a, made.code, ISSUER, T0 + 1);
    assert.ok(first.ok);
    assert.notEqual(
      await SessionOps.recognize(a, first.issued.token, ISSUER, T0 + 2),
      undefined,
    );
    const second = await SessionOps.redeemSiteLink(
      a,
      made.code,
      ISSUER,
      T0 + 3,
    );
    assert.deepEqual(second, { ok: false, reason: "used" });
    assert.equal(
      await SessionOps.recognize(a, first.issued.token, ISSUER, T0 + 4),
      undefined,
      "the first session ended",
    );
    assert.deepEqual(await SessionOps.siteLinkOf(a, made.code, T0 + 5), {
      state: "used",
    });
  });

  void test("links are kept while their session could last, so a late second use still ends it", async () => {
    const a = access();
    const made = await mint(a, T0);
    const first = await SessionOps.redeemSiteLink(a, made.code, ISSUER, T0 + 1);
    assert.ok(first.ok);
    // Sweeping two hours on keeps the spent link: its session lives.
    SessionSql.deleteExpired(a.context.sql, T0 + 2 * HOUR);
    const late = await SessionOps.redeemSiteLink(
      a,
      made.code,
      ISSUER,
      T0 + 2 * HOUR,
    );
    assert.deepEqual(late, { ok: false, reason: "used" });
    assert.equal(
      await SessionOps.recognize(a, first.issued.token, ISSUER, T0 + 2 * HOUR),
      undefined,
    );
    // Once no session it opened could last, it goes.
    SessionSql.deleteExpired(a.context.sql, T0 + WORK_SESSION_MS);
    assert.equal(SessionSql.countSiteLinksSince(a.context.sql, 0), 0);
    assert.deepEqual(
      await SessionOps.siteLinkOf(a, made.code, T0 + WORK_SESSION_MS),
      { state: "unknown" },
    );
  });

  void test("endAll ends every session of the person's, as blocking their issuer does", async () => {
    const a = access();
    const tokens: string[] = [];
    for (let i = 0; i < 3; i++) {
      const made = await mint(a, T0 + i, T0);
      const spent = await SessionOps.redeemSiteLink(
        a,
        made.code,
        ISSUER,
        T0 + i,
      );
      assert.ok(spent.ok);
      tokens.push(spent.issued.token);
    }
    assert.equal(SessionOps.endAll(a), 3);
    for (const t of tokens) {
      assert.equal(
        await SessionOps.recognize(a, t, ISSUER, T0 + 10),
        undefined,
      );
    }
  });
});

void suite("where a link may lead", () => {
  void test("a story's own page with its Share sheet, My stories, or Account, and nowhere else", () => {
    assert.equal(
      destinationPath({ kind: "story", storyId: "s_9-x" }),
      "/mine/s_9-x?share",
    );
    // Or its Narrate choice, from a view that makes no narration.
    assert.equal(
      destinationPath({ kind: "story", storyId: "s_9-x", then: "narrate" }),
      "/mine/s_9-x?narrate",
    );
    assert.equal(destinationPath({ kind: "mine" }), "/mine");
    assert.equal(destinationPath({ kind: "account" }), "/account");
    for (const bad of [
      null,
      "/mine",
      { kind: "story" },
      { kind: "story", storyId: "s1", then: "delete" },
      { kind: "story", storyId: "s1", then: "../account" },
      { kind: "story", storyId: "../account" },
      { kind: "story", storyId: "a/b" },
      { kind: "story", storyId: "x".repeat(65) },
      { kind: "page", path: "https://evil.example/" },
    ]) {
      assert.equal(destinationPath(bad), null, JSON.stringify(bad));
    }
  });
});

void suite("work accounts, and when one is deleted", () => {
  void test("a work account is one an assertion made, whose issuer its subject names", () => {
    assert.equal(isWork(MEMBER), true);
    assert.equal(isWork({ provider: "organization" }), true);
    assert.equal(isWork({ provider: "google" }), false);
    assert.equal(
      issuerOf(MEMBER),
      "https://identity.anthropic.com/issuers/iss_acme",
    );
    assert.equal(
      issuerOf({ provider: "github", subject: "https://x#y" }),
      null,
    );
  });

  void test("180 days after its last assertion, and never for a personal account", () => {
    assert.equal(WORK_RETENTION_MS, 180 * 24 * HOUR);
    const at = deletedAt(MEMBER, WORK_RETENTION_MS);
    assert.equal(at, T0 + 180 * 24 * HOUR);
    // Each assertion moves it on.
    assert.equal(
      deletedAt(
        { ...MEMBER, signedInAt: T0 + 90 * 24 * HOUR },
        WORK_RETENTION_MS,
      ),
      T0 + 270 * 24 * HOUR,
    );
    assert.equal(
      deletedAt({ provider: "google", signedInAt: T0 }, WORK_RETENTION_MS),
      null,
    );
  });

  void test("only the tests may shorten it, and only where nothing reaches the network", () => {
    assert.equal(retentionOf({}), WORK_RETENTION_MS);
    assert.equal(
      retentionOf({ VIZMODE_TEST_RETENTION_MS: "2000" }),
      WORK_RETENTION_MS,
      "not in a deployed Worker",
    );
    assert.equal(
      retentionOf({
        VIZMODE_NO_NETWORK: "1",
        VIZMODE_TEST_RETENTION_MS: "2000",
      }),
      2000,
    );
    assert.equal(
      retentionOf({
        VIZMODE_NO_NETWORK: "1",
        VIZMODE_TEST_RETENTION_MS: "soon",
      }),
      WORK_RETENTION_MS,
    );
  });
});
