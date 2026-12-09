/**
 * Promo codes, end to end in workerd: the maintainer's `review promo`
 * against vizmode-mcp's review routes and vizmode-auth's code objects,
 * the site's "Have a code?" through SiteRpc into each person's object,
 * and a discount through Checkout (Stripe's API faked by the network
 * guard) and its signed webhooks. Real Durable Objects, so concurrent
 * redemptions are concurrent; nothing reaches Stripe, ElevenLabs or
 * Anthropic, and no log line names a code.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import { CHARS_PER_MINUTE } from "@vizmode/auth/usage";
import type {
  BillingLink,
  CodeOutcome,
  CreditsView,
} from "@vizmode/site/billing";
import { runReview } from "../scripts/review.ts";
import type { Stack } from "./stack.ts";
import { AUTH, MCP, built, person, refused, stack } from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";
const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";

/** The fake of Stripe's API the network guard serves, by method and URL. */
const STRIPE_FIXTURES = {
  "POST https://api.stripe.com/v1/customers": JSON.stringify({
    id: "cus_fixture",
    object: "customer",
  }),
  "POST https://api.stripe.com/v1/checkout/sessions": JSON.stringify({
    id: "cs_test_fixture",
    object: "checkout.session",
    url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
  }),
  // A second checkout with the same code reads the first, still open,
  // and expires it.
  "https://api.stripe.com/v1/checkout/sessions/cs_test_fixture": JSON.stringify(
    { id: "cs_test_fixture", object: "checkout.session", status: "open" },
  ),
  "POST https://api.stripe.com/v1/checkout/sessions/cs_test_fixture/expire":
    JSON.stringify({
      id: "cs_test_fixture",
      object: "checkout.session",
      status: "expired",
    }),
};

interface Someone {
  readonly id: string;
  /** Their session on the issuer, as the site's cookie carries it. */
  readonly session: string;
  readonly close: () => Promise<void>;
}

/** Someone signed in, by their id as their session cookie carries it. */
async function someone(s: Stack, email: string): Promise<Someone> {
  const p = await person(s, email, true, "claude-ai");
  const session = p.browser.cookie(AUTH, "__Host-vizmode-session") ?? "";
  const id = session.split(".")[0]!;
  assert.match(id, /^[0-9a-f]{32}$/);
  return { id, session, close: () => p.client.close() };
}

/** A method of the site's services, as the site calls it. */
async function site<T>(
  s: Stack,
  method: string,
  ...args: unknown[]
): Promise<T> {
  const r = await s.site(`/stories/${method}`, {
    method: "POST",
    body: JSON.stringify(args),
  });
  assert.equal(
    r.status,
    200,
    `${method}: ${r.status} ${await r.clone().text()}`,
  );
  return (await r.json()) as T;
}

/** "Have a code?", from an address. */
function redeem(
  s: Stack,
  who: Someone,
  code: string,
  address = "198.51.100.7",
  attempt: string | null = null,
): Promise<CodeOutcome> {
  return site<CodeOutcome>(s, "redeemCode", who.id, code, attempt, address);
}

/** The maintainer's command line, against the stack. */
async function review(
  s: Stack,
  ...argv: string[]
): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await runReview(argv, {
    fetch: (url, init) => s.fetch(url, init),
    origin: MCP,
    token: TOKEN,
    out: (t) => (out += t),
    err: (t) => (err += t),
  });
  return { code, out, err };
}

interface Shown {
  readonly promo: {
    readonly uses: {
      readonly reserved: number;
      readonly committed: number;
      readonly released: number;
    };
  };
  readonly uses: readonly {
    readonly useId: string;
    readonly personId: string;
    readonly state: string;
    readonly purpose: string;
    readonly handle: string | null;
  }[];
}

async function shown(s: Stack, code: string): Promise<Shown> {
  const r = await review(s, "promo", "show", code, "--json");
  assert.equal(r.code, 0, r.err);
  return JSON.parse(r.out) as Shown;
}

/** No log line of any Worker names any of these codes. */
function unlogged(s: Stack, codes: readonly string[]): void {
  const logs = s.server.getLogs().map((l) => JSON.stringify(l));
  for (const code of codes) {
    const found = logs.filter((l) => l.toUpperCase().includes(code));
    assert.deepEqual(found, [], `a log names ${code}`);
  }
}

void suite(
  "promo codes for free minutes, with billing off",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let people: Someone[] = [];

    before(async () => {
      s = await stack({
        mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: { VIZMODE_FREE_MINUTES: "10" },
      });
      people = await Promise.all(
        ["ada", "bob", "cy", "di", "ed"].map((n) =>
          someone(s, `${n}@example.com`),
        ),
      );
    });

    after(async () => {
      await Promise.all(people.map((p) => p.close()));
      await s?.server.close();
    });

    void test("the maintainer makes a code, once, only with --yes and whole options", async () => {
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "TEACHER",
            "--minutes",
            "180",
            "--uses",
            "3",
          )
        ).code,
        2,
      );
      assert.equal(
        (await review(s, "promo", "create", "TEACHER", "--uses", "3", "--yes"))
          .code,
        2,
      );
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "TEACHER",
            "--percent",
            "100",
            "--uses",
            "3",
            "--yes",
          )
        ).code,
        1,
      );
      const made = await review(
        s,
        "promo",
        "create",
        "teacher",
        "--minutes",
        "180",
        "--uses",
        "3",
        "--note",
        "for the pilot class",
        "--yes",
      );
      assert.equal(made.code, 0, made.err);
      assert.match(
        made.out,
        /^made: TEACHER {2}active · 180 free minutes · 0 of 3 used · 1 per account · now to no end · work accounts no\n {4}for the pilot class\n$/,
      );
      const again = await review(
        s,
        "promo",
        "create",
        "Teacher",
        "--minutes",
        "5",
        "--uses",
        "100",
        "--yes",
      );
      assert.equal(again.code, 1);
      assert.match(again.err, /refused \(409\): .*exists already/);
      const list = await review(s, "promo", "list");
      assert.match(
        list.out,
        /^TEACHER {2}active · 180 free minutes · 0 of 3 used/,
      );
    });

    void test("redeemed: minutes at once, named in the history; once per account; then used up", async () => {
      const [ada, bob, cy, di] = people;
      const got = await redeem(s, ada!, "  teacher ");
      assert.equal(got.ok, true, JSON.stringify(got));
      assert.ok(got.ok && got.kind === "minutes");
      assert.equal(got.minutes, 180);
      assert.equal(got.credits.bought, 180 * CHARS_PER_MINUTE);
      assert.deepEqual(
        got.credits.history.map((h) => [h.kind, h.minutes, h.code]),
        [["code", 180, "TEACHER"]],
      );
      assert.deepEqual(await redeem(s, ada!, "TEACHER"), {
        ok: false,
        reason: "You've already used this code.",
      });
      assert.equal((await redeem(s, bob!, "TEACHER")).ok, true);
      assert.equal((await redeem(s, cy!, "TEACHER")).ok, true);
      assert.deepEqual(await redeem(s, di!, "TEACHER"), {
        ok: false,
        reason: "That code has been used as many times as it can be.",
      });
      const credits = await site<CreditsView>(s, "credits", ada!.id);
      assert.equal(credits.bought, 180 * CHARS_PER_MINUTE);
    });

    void test("eight people at once at a code with five uses: five granted", async () => {
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "RUSH",
            "--minutes",
            "5",
            "--uses",
            "5",
            "--yes",
          )
        ).code,
        0,
      );
      const more = await Promise.all(
        ["fa", "gu", "hi"].map((n) => someone(s, `${n}@example.com`)),
      );
      people.push(...more);
      const crowd = people.slice(0, 8);
      const outs = await Promise.all(crowd.map((p) => redeem(s, p, "RUSH")));
      assert.equal(outs.filter((o) => o.ok).length, 5);
      for (const o of outs.filter((x) => !x.ok)) {
        assert.deepEqual(o, {
          ok: false,
          reason: "That code has been used as many times as it can be.",
        });
      }
      const counted = await shown(s, "RUSH");
      assert.deepEqual(counted.promo.uses, {
        reserved: 0,
        committed: 5,
        released: 0,
      });
    });

    void test("a code paused reads exactly as one that doesn't exist; resumed, it works", async () => {
      assert.equal((await review(s, "promo", "pause", "RUSH")).code, 2);
      assert.equal(
        (await review(s, "promo", "pause", "RUSH", "--yes")).code,
        0,
      );
      const [, , , , ed] = people;
      const paused = await redeem(s, ed!, "TEACHER-X");
      const unknown = await redeem(s, ed!, "RUSH");
      assert.deepEqual(paused, unknown);
      assert.deepEqual(unknown, {
        ok: false,
        reason: "That code isn't valid. Check how it's spelled and try again.",
      });
      assert.equal(
        (await review(s, "promo", "resume", "RUSH", "--yes")).code,
        0,
      );
      const list = await review(s, "promo", "list");
      assert.match(list.out, /RUSH {2}used up · 5 free minutes · 5 of 5 used/);
    });

    void test("show lists each use with the account's handle; change moves the end and the uses, never below those used", async () => {
      const [ada] = people;
      const handle = await site<string>(s, "handleOf", ada!.id);
      const out = await review(s, "promo", "show", "teacher");
      assert.equal(out.code, 0, out.err);
      assert.match(out.out, new RegExp(`committed +redeem +@${handle}\\n`));
      const below = await review(
        s,
        "promo",
        "change",
        "TEACHER",
        "--uses",
        "2",
        "--yes",
      );
      assert.equal(below.code, 1);
      assert.match(below.err, /at least 3/);
      const changed = await review(
        s,
        "promo",
        "change",
        "TEACHER",
        "--uses",
        "4",
        "--ends",
        "2099-01-31",
        "--yes",
      );
      assert.equal(changed.code, 0, changed.err);
      assert.match(
        changed.out,
        /3 of 4 used · 1 per account · now to 2099-01-31/,
      );
      const [, , , di] = people;
      assert.equal((await redeem(s, di!, "TEACHER")).ok, true);
      // Ended yesterday: expired, and said when.
      const yesterday = new Date(Date.now() - 86_400_000)
        .toISOString()
        .slice(0, 10);
      assert.equal(
        (
          await review(
            s,
            "promo",
            "change",
            "RUSH",
            "--ends",
            yesterday,
            "--yes",
          )
        ).code,
        0,
      );
      const late = await redeem(s, people[7]!, "RUSH");
      assert.equal(late.ok, false);
      assert.match(
        !late.ok ? late.reason : "",
        /^That code expired on \w+ \d+, \d{4}\.$/,
      );
    });

    void test("a discount code while buying isn't open says what it would take off", async () => {
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "HALF",
            "--percent",
            "50",
            "--uses",
            "9",
            "--yes",
          )
        ).code,
        0,
      );
      assert.deepEqual(await redeem(s, people[4]!, "half"), {
        ok: false,
        reason:
          "That code takes 50% off a pack of minutes, and buying minutes isn't open yet.",
      });
    });

    void test("an address may miss twenty times an hour, whoever is signed in; another address may go on", async () => {
      const guessers = people.slice(5, 8);
      let misses = 0;
      for (const g of guessers) {
        for (let i = 0; i < 7; i++) {
          const o = await redeem(s, g, `GUESS-${misses}`, "203.0.113.9");
          misses++;
          if (misses <= 20) {
            assert.equal(o.ok, false);
            assert.match(!o.ok ? o.reason : "", /^That code isn't valid/);
          } else {
            assert.deepEqual(o, {
              ok: false,
              reason:
                "A lot of codes were tried from your network in the last hour. Try again later.",
            });
          }
        }
      }
      const elsewhere = await redeem(
        s,
        people[4]!,
        "GUESS-ELSEWHERE",
        "192.0.2.4",
      );
      assert.match(
        !elsewhere.ok ? elsewhere.reason : "",
        /^That code isn't valid/,
      );
    });

    void test("an account deleted: the code forgets who used it, still counts the use, and an account made again may redeem it", async () => {
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "ONCE",
            "--minutes",
            "5",
            "--uses",
            "2",
            "--yes",
          )
        ).code,
        0,
      );
      const zoe = await someone(s, "zoe@example.com");
      assert.equal((await redeem(s, zoe, "ONCE", "192.0.2.50")).ok, true);
      // The site's Delete: vizmode-mcp's part, then vizmode-auth's.
      assert.deepEqual(await site(s, "deleteAccount", zoe.id), { ok: true });
      const closed = await s.site(
        `/auth/close?token=${encodeURIComponent(zoe.session)}`,
      );
      assert.equal(await closed.json(), true);
      await zoe.close();
      const forgotten = await shown(s, "ONCE");
      assert.deepEqual(
        forgotten.uses.map((u) => [u.personId, u.state]),
        [["", "committed"]],
      );
      assert.deepEqual(forgotten.promo.uses, {
        reserved: 0,
        committed: 1,
        released: 0,
      });
      const out = await review(s, "promo", "show", "ONCE");
      assert.match(out.out, /committed +redeem +a deleted account\n/);
      assert.doesNotMatch(out.out, new RegExp(zoe.id));
      // Zoe again, the same sign-in, the same id: the code is hers to
      // redeem again, and then it is used up.
      const again = await someone(s, "zoe@example.com");
      people.push(again);
      assert.equal(again.id, zoe.id);
      assert.equal((await redeem(s, again, "ONCE", "192.0.2.50")).ok, true);
      assert.deepEqual(await redeem(s, people[0]!, "ONCE", "192.0.2.50"), {
        ok: false,
        reason: "That code has been used as many times as it can be.",
      });
    });

    void test("only the app may redeem, and only for a person", async () => {
      const r = await s.site("/stranger-stories/redeemCode", {
        method: "POST",
        body: JSON.stringify([people[0]!.id, "TEACHER", null, "1.2.3.4"]),
      });
      assert.equal(r.status, 403);
      const forged = await s.site("/stories/redeemCode", {
        method: "POST",
        body: JSON.stringify(["../../someone", "TEACHER", null, "1.2.3.4"]),
      });
      assert.equal(forged.status, 403);
      // Without the maintainer's token, the routes aren't there.
      const r2 = await s.fetch(`${MCP}/review/promo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: "FREE",
          kind: "minutes",
          amount: 9999,
          maxUses: 9,
        }),
      });
      assert.equal(r2.status, 404);
    });

    void test("no log names a code, and nothing left the computer", () => {
      unlogged(s, ["TEACHER", "RUSH", "HALF", "GUESS-", "ONCE"]);
      assert.deepEqual(refused(s.server), []);
    });
  },
);

let serial = 0;
function event(
  type: string,
  object: Record<string, unknown>,
): Record<string, unknown> {
  return {
    id: `evt_promo${++serial}_${randomBytes(4).toString("hex")}`,
    object: "event",
    api_version: "2026-11-18.endive",
    type,
    created: Math.floor(Date.now() / 1000),
    data: { object },
  };
}

async function deliver(s: Stack, e: Record<string, unknown>) {
  const body = JSON.stringify(e);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${t}.${body}`)
    .digest("hex");
  const r = await s.fetch(`${AUTH}/stripe/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": `t=${t},v1=${v1}`,
    },
    body,
  });
  assert.equal(r.status, 200, await r.clone().text());
  return (await r.json()) as Record<string, unknown>;
}

/** A discounted Checkout's session, as Stripe sends it, paid or ended. */
function session(type: string, personId: string, promo: string, cents: number) {
  const paid = type === "checkout.session.completed";
  return event(type, {
    id: "cs_test_fixture",
    object: "checkout.session",
    mode: "payment",
    status: paid ? "complete" : "expired",
    payment_status: paid ? "paid" : "unpaid",
    amount_total: cents,
    currency: "usd",
    customer: "cus_fixture",
    client_reference_id: personId,
    payment_intent: paid ? `pi_${promo.slice(0, 8)}` : null,
    metadata: {
      personId,
      pack: "70",
      chars: String(70 * CHARS_PER_MINUTE),
      kind: "checkout",
      promo,
    },
  });
}

void suite(
  "a discount on a pack, with test keys and Stripe's API faked",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Someone;
    let bob: Someone;

    before(async () => {
      s = await stack({
        mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: {
          STRIPE_SECRET_KEY: SECRET_KEY,
          STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
          VIZMODE_TEST_FIXTURES: JSON.stringify(STRIPE_FIXTURES),
        },
      });
      [ada, bob] = await Promise.all([
        someone(s, "ada@example.com"),
        someone(s, "bob@example.com"),
      ]);
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "SPRING",
            "--percent",
            "20",
            "--uses",
            "2",
            "--yes",
          )
        ).code,
        0,
      );
    });

    after(async () => {
      await ada?.close();
      await bob?.close();
      await s?.server.close();
    });

    void test("typed in Have a code?, it gives each pack's price, and holds nothing", async () => {
      assert.deepEqual(await redeem(s, ada, "spring"), {
        ok: true,
        kind: "discount",
        code: "SPRING",
        percent: 20,
        offCents: null,
        prices: [
          { pack: "30", cents: 400 },
          { pack: "70", cents: 800 },
          { pack: "150", cents: 1600 },
        ],
      });
      assert.deepEqual((await shown(s, "SPRING")).promo.uses, {
        reserved: 0,
        committed: 0,
        released: 0,
      });
    });

    void test("held when Checkout opens, counted when Stripe says it was paid, and in the history", async () => {
      assert.deepEqual(
        await site<BillingLink>(
          s,
          "buyMinutes",
          ada.id,
          "70",
          "SPRING",
          "198.51.100.7",
        ),
        { ok: true, url: "https://checkout.stripe.com/c/pay/cs_test_fixture" },
      );
      const held = await shown(s, "SPRING");
      assert.deepEqual(held.promo.uses, {
        reserved: 1,
        committed: 0,
        released: 0,
      });
      const use = held.uses[0]!;
      assert.equal(use.purpose, "checkout");
      const applied = await deliver(
        s,
        session("checkout.session.completed", ada.id, use.useId, 800),
      );
      assert.equal(applied["applied"], "applied");
      assert.deepEqual((await shown(s, "SPRING")).promo.uses, {
        reserved: 0,
        committed: 1,
        released: 0,
      });
      const credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.bought, 70 * CHARS_PER_MINUTE);
      assert.deepEqual(
        credits.history.map((h) => [h.kind, h.cents, h.code]),
        [["purchase", 800, "SPRING"]],
      );
      // Once per account, as it was made.
      assert.deepEqual(await redeem(s, ada, "SPRING"), {
        ok: false,
        reason: "You've already used this code.",
      });
    });

    void test("released when the session expires; and a second checkout with the code expires the first", async () => {
      assert.equal(
        (
          await site<BillingLink>(
            s,
            "buyMinutes",
            bob.id,
            "30",
            "spring",
            "198.51.100.8",
          )
        ).ok,
        true,
      );
      // Back from Checkout, Bob picks the larger pack: the first
      // session is expired, and its use given back, before the next.
      assert.equal(
        (
          await site<BillingLink>(
            s,
            "buyMinutes",
            bob.id,
            "150",
            "spring",
            "198.51.100.8",
          )
        ).ok,
        true,
      );
      const two = await shown(s, "SPRING");
      assert.deepEqual(two.promo.uses, {
        reserved: 1,
        committed: 1,
        released: 1,
      });
      const open = two.uses.find((u) => u.state === "reserved")!;
      await deliver(
        s,
        session("checkout.session.expired", bob.id, open.useId, 1600),
      );
      assert.deepEqual((await shown(s, "SPRING")).promo.uses, {
        reserved: 0,
        committed: 1,
        released: 2,
      });
      assert.equal((await site<CreditsView>(s, "credits", bob.id)).bought, 0);
    });

    void test("a discount that would take a pack below Stripe's least charge is refused, with nothing held", async () => {
      assert.equal(
        (
          await review(
            s,
            "promo",
            "create",
            "BIG",
            "--off",
            "4.80",
            "--uses",
            "5",
            "--yes",
          )
        ).code,
        0,
      );
      assert.deepEqual(
        await site<BillingLink>(
          s,
          "buyMinutes",
          bob.id,
          "30",
          "BIG",
          "198.51.100.8",
        ),
        {
          ok: false,
          reason:
            "With that code, 30 minutes would cost less than Stripe's smallest charge, $0.50. Choose a larger pack.",
        },
      );
      assert.deepEqual((await shown(s, "BIG")).promo.uses, {
        reserved: 0,
        committed: 0,
        released: 0,
      });
      const priced = await redeem(s, bob, "big");
      assert.ok(priced.ok && priced.kind === "discount");
      assert.deepEqual(priced.prices, [
        { pack: "30", cents: null },
        { pack: "70", cents: 520 },
        { pack: "150", cents: 1520 },
      ]);
    });

    void test("no log names a code, and nothing left the computer", () => {
      unlogged(s, ["SPRING", "BIG"]);
      assert.deepEqual(refused(s.server), []);
    });
  },
);
