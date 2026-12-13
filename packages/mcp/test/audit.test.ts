/**
 * The billing audit from this Worker's side (vizmode-auth keeps the
 * rest; its test/audit.test.ts): what ElevenLabs billed, read from a
 * recorded answer in the shape its reference gives, never from
 * ElevenLabs; the daily run passing it on; and `review audit`'s output,
 * against the routes' answers, faked.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type * as Audit from "@vizmode/auth/audit";
import { dailyAudit, voiceBilled } from "../src/audit/audit-daily.ts";
import { runReview } from "../scripts/review.ts";

const DAY = "2026-12-10";
const D = Date.parse(`${DAY}T00:00:00Z`);
/** A key in no real key's shape: it opens nothing. */
const KEY = "test-elevenlabs-key";

/** A fetch that answers one recorded body and keeps what was asked. */
function recorded(status: number, body: unknown) {
  const asked: { url: string; headers: Headers }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    asked.push({
      url: input instanceof Request ? input.url : input.toString(),
      headers: new Headers(init?.headers),
    });
    return Promise.resolve(Response.json(body, { status }));
  };
  return { fetcher, asked };
}

void suite("what ElevenLabs billed", () => {
  void test("asks for the day's characters, the whole workspace's, and sums the day's bucket", async () => {
    const { fetcher, asked } = recorded(200, {
      time: [D - 86_400_000, D, D + 86_400_000],
      usage: { All: [5, 123_456, 7] },
    });
    assert.deepEqual(await voiceBilled(KEY, DAY, fetcher), {
      day: DAY,
      chars: 123_456,
      error: null,
    });
    const url = new URL(asked[0]!.url);
    assert.equal(
      url.origin + url.pathname,
      "https://api.elevenlabs.io/v1/usage/character-stats",
    );
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      start_unix: String(D),
      end_unix: String(D + 86_400_000 - 1000),
      include_workspace_metrics: "true",
      breakdown_type: "none",
      aggregation_interval: "day",
      metric: "tts_characters",
    });
    assert.equal(asked[0]!.headers.get("xi-api-key"), KEY);
  });

  void test("reads an axis in seconds too, and sums every breakdown", async () => {
    const { fetcher } = recorded(200, {
      time: [D / 1000],
      usage: { a: [100], b: [23.4] },
    });
    assert.equal((await voiceBilled(KEY, DAY, fetcher)).chars, 123);
  });

  void test("a refusal, a strange answer, or no key is said, never a number", async () => {
    assert.deepEqual(await voiceBilled(KEY, DAY, recorded(401, {}).fetcher), {
      day: DAY,
      chars: null,
      error: "ElevenLabs answered 401",
    });
    assert.equal(
      (await voiceBilled(KEY, DAY, recorded(200, { rows: [] }).fetcher)).error,
      "not a usage answer",
    );
    const none = recorded(200, {});
    assert.equal(
      (await voiceBilled(undefined, DAY, none.fetcher)).error,
      "no ElevenLabs key here",
    );
    assert.equal(none.asked.length, 0);
  });

  void test("the daily run reconciles the day two days back, and passes what was billed on", async () => {
    const passed: (Audit.VoiceBilled | null)[] = [];
    const runs: Audit.Run[] = [
      {
        day: "2026-12-12",
        part: "anchor",
        at: 0,
        state: "unbound",
        detail: "",
      },
    ];
    const env = {
      ELEVENLABS_API_KEY: KEY,
      AUTH: {
        auditDaily: (voice: Audit.VoiceBilled | null) => {
          passed.push(voice);
          return Promise.resolve(runs);
        },
      },
    };
    const { fetcher } = recorded(200, { time: [D], usage: { All: [42] } });
    const got = await dailyAudit(
      env,
      D + 2 * 86_400_000 + 3 * 3_600_000,
      fetcher,
    );
    assert.deepEqual(got, runs);
    assert.deepEqual(passed, [{ day: DAY, chars: 42, error: null }]);
  });
});

const LEDGER = "ab".repeat(32);
const GONE = "cd".repeat(32);

function report(o: Partial<Audit.Report> = {}): Audit.Report {
  return {
    log: {
      rows: 12,
      ledgers: 2,
      closed: 0,
      head: { n: 12, logHash: "9f".repeat(32) },
      broken: [],
    },
    bucket: true,
    anchors: [
      { day: "2026-12-12", n: 12, logHash: "9f".repeat(32), check: "matches" },
      { day: "2026-12-11", n: 9, logHash: "1e".repeat(32), check: "matches" },
    ],
    anchorCount: 2,
    anchorFailures: 0,
    runs: [
      {
        day: "2026-12-12",
        part: "anchor",
        at: 0,
        state: "written",
        detail: "anchors/2026-12-12.json: row 12",
      },
      {
        day: "2026-12-10",
        part: "stripe",
        at: 0,
        state: "skipped",
        detail: "billing is off",
      },
      {
        day: "2026-12-10",
        part: "voice",
        at: 0,
        state: "matched",
        detail: "ElevenLabs billed 5,000 characters; the ledger spent 5,000",
      },
    ],
    discrepancies: [],
    open: [LEDGER],
    ...o,
  };
}

/** The review routes, faked: the report, and each batch of the visit. */
function routes(
  r: Audit.Report,
  visits: Audit.Visited[] = [],
  tellings: Audit.Told[] = [],
) {
  const asked: string[] = [];
  let out = "";
  let err = "";
  const io = {
    origin: "http://localhost:8787",
    token: "test-review-token",
    out: (t: string) => {
      out += t;
    },
    err: (t: string) => {
      err += t;
    },
    fetch: (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname;
      asked.push(`${init?.method ?? "GET"} ${path}`);
      if (path === "/review/audit") {
        return Promise.resolve(Response.json(r));
      }
      if (path === "/review/audit/people") {
        return Promise.resolve(Response.json(visits.shift()));
      }
      if (path === "/review/audit/tell") {
        return Promise.resolve(Response.json(tellings.shift()));
      }
      if (path === "/review/audit/run") {
        return Promise.resolve(Response.json({ runs: r.runs }));
      }
      return Promise.resolve(new Response("no", { status: 404 }));
    },
  };
  return { io, asked, out: () => out, err: () => err };
}

void suite("review audit", () => {
  void test("tell asks every person's object, a batch at a time, and sums what the log took", async () => {
    const r = routes(
      report(),
      [],
      [
        { visited: 100, told: 600, failed: [] },
        { visited: 20, told: 241, failed: [] },
      ],
    );
    const objects = Array.from({ length: 120 }, (_, i) =>
      i.toString(16).padStart(64, "0"),
    );
    const io = { ...r.io, objects: () => Promise.resolve(objects) };
    assert.equal(await runReview(["audit", "tell"], io), 2, "asks for --yes");
    assert.deepEqual(r.asked, []);
    assert.equal(await runReview(["audit", "tell", "--yes"], io), 0);
    assert.deepEqual(r.asked, [
      "POST /review/audit/tell",
      "POST /review/audit/tell",
    ]);
    assert.equal(r.out(), "told the log 841 entries, from 120 records\n");
  });

  void test("tell says which objects could not be asked, and fails", async () => {
    const r = routes(
      report(),
      [],
      [{ visited: 2, told: 3, failed: ["the object was reset"] }],
    );
    const io = {
      ...r.io,
      objects: () => Promise.resolve(["0".repeat(64), "1".repeat(64)]),
    };
    assert.equal(await runReview(["audit", "tell", "--yes"], io), 1);
    assert.equal(
      r.out(),
      "told the log 3 entries, from 2 records; 1 could not be asked: the object was reset\n",
    );
  });

  void test("a log that verifies, its anchors, and its runs, locally without the visit", async () => {
    const r = routes(report());
    assert.equal(await runReview(["audit", "--local"], r.io), 0);
    assert.equal(
      r.out(),
      [
        "log: 12 rows, 2 ledgers (0 closed); head row 12, 9f9f9f9f9f9f…",
        "  verified end to end: every row and every entry holds",
        "people's own chains: not visited: they are listed through Cloudflare's API, which a local stack has none of",
        "anchors: 2 in the bucket, every one matching the log; the latest:",
        "  2026-12-12  row 12  9f9f9f9f9f9f…  matches",
        "  2026-12-11  row 9  1e1e1e1e1e1e…  matches",
        "runs:",
        "  2026-12-12 anchor written       anchors/2026-12-12.json: row 12",
        "  2026-12-10 stripe skipped       billing is off",
        "  2026-12-10 voice  matched       ElevenLabs billed 5,000 characters; the ledger spent 5,000",
        "discrepancies: none",
        "",
      ].join("\n"),
    );
  });

  void test("every person's chain visited; a break, a disagreement and a missing ledger fail it", async () => {
    const r = routes(report({ open: [LEDGER, GONE] }), [
      {
        visited: 2,
        empty: 1,
        ledgers: [
          {
            ledger: LEDGER,
            entries: 7,
            broken: {
              seq: 4,
              reason: "changed: what it records no longer hashes to its hash",
            },
            agrees: false,
            disagreement:
              "#7 differs from the log's: it was changed after it was told",
            untold: 1,
          },
        ],
        failed: [],
      },
    ]);
    const io = {
      ...r.io,
      objects: () => Promise.resolve(["0".repeat(64), "1".repeat(64)]),
    };
    assert.equal(await runReview(["audit"], io), 1);
    assert.deepEqual(r.asked, [
      "GET /review/audit",
      "POST /review/audit/people",
    ]);
    assert.match(
      r.out(),
      /people's own chains: 2 records visited, 1 ledgers, 7 entries, 1 not yet told to the log\n  ledger abababababab…: breaks at #4: changed: what it records no longer hashes to its hash\n  ledger cdcdcdcdcdcd…: the log holds it open, and no record holds it: its ledger was removed\n/,
    );
  });

  void test("a broken log, an anchor that disagrees, and discrepancies are shown", async () => {
    const r = routes(
      report({
        log: {
          rows: 12,
          ledgers: 2,
          closed: 1,
          head: { n: 12, logHash: "9f".repeat(32) },
          broken: [
            {
              n: 5,
              ledger: LEDGER,
              seq: 3,
              reason: "changed: the row no longer hashes to its hash",
            },
          ],
        },
        bucket: true,
        anchorFailures: 1,
        anchors: [
          {
            day: "2026-12-11",
            n: 9,
            logHash: "1e".repeat(32),
            check:
              "row 9 no longer hashes as anchored: the log was changed after 2026-12-11",
          },
        ],
        anchorCount: 1,
        discrepancies: [
          {
            id: 2,
            foundAt: Date.UTC(2026, 11, 12, 3),
            source: "stripe",
            day: "2026-12-10",
            subject: "pi_test1",
            detail:
              "paid, 2026-12-09 to 2026-12-11: Stripe 1000¢, the ledger 0¢",
          },
          {
            id: 1,
            foundAt: Date.UTC(2026, 11, 12, 3),
            source: "chain",
            day: "2026-12-12",
            subject: LEDGER,
            detail: "#3 as told: changed",
          },
        ],
      }),
    );
    assert.equal(await runReview(["audit", "--log-only"], r.io), 1);
    const out = r.out();
    assert.match(
      out,
      /BROKEN, first at row 5:\n    row 5, ledger abababababab… #3: changed/,
    );
    assert.match(out, /people's own chains: not visited \(--log-only\)/);
    assert.match(out, /anchors: 1 in the bucket, 1 NOT matching the log/);
    assert.match(
      out,
      /discrepancies \(2, the newest first; recorded, not acted on\):\n  2026-12-12 stripe 2026-12-10 pi_test1: paid, 2026-12-09 to 2026-12-11: Stripe 1000¢, the ledger 0¢\n  2026-12-12 chain 2026-12-12 abababababab…: #3 as told: changed\n/,
    );
  });

  void test("with no bucket bound it says so; --json answers the report", async () => {
    const r = routes(report({ bucket: false, anchors: [], anchorCount: 0 }));
    assert.equal(await runReview(["audit", "--log-only"], r.io), 0);
    assert.match(
      r.out(),
      /anchors: none: the AUDIT_ANCHORS bucket is not bound/,
    );
    const j = routes(report());
    assert.equal(await runReview(["audit", "--log-only", "--json"], j.io), 0);
    const got = JSON.parse(j.out()) as {
      ok: boolean;
      log: { rows: number };
      open?: unknown;
    };
    assert.equal(got.ok, true);
    assert.equal(got.log.rows, 12);
    assert.equal(got.open, undefined);
  });

  void test("run needs --yes, and prints each part", async () => {
    const r = routes(report());
    assert.equal(await runReview(["audit", "run"], r.io), 2);
    assert.deepEqual(r.asked, []);
    assert.equal(await runReview(["audit", "run", "--yes"], r.io), 0);
    assert.deepEqual(r.asked, ["POST /review/audit/run"]);
    assert.match(
      r.out(),
      /^2026-12-12 anchor written {7}anchors\/2026-12-12\.json: row 12\n/,
    );
  });
});
