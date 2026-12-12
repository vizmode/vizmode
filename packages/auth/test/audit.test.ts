/**
 * The billing audit trail (src/audit/audit.ts), each part over Node's
 * SQLite as the objects keep it: the hash every ledger entry carries
 * and what tampering with one does to it; the migration that seals the
 * entries from before; the directory's log of what ledgers tell it;
 * the daily anchor in a bucket that refuses overwrites, as a bucket
 * lock does; and reconciliation against Stripe's balance transactions
 * and ElevenLabs' billed characters, both faked. Nothing here reaches
 * Stripe, ElevenLabs or anything else.
 */

import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";
import { FakeStripe } from "./stripe.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const { sha256, sha256Hex } = await import("../src/util/sha256.ts");
const Chain = await import("../src/credits/credits-chain.ts");
const CreditsOps = await import("../src/credits/credits-ops.ts");
const CreditsSql = await import("../src/credits/credits-sql.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const { DEFAULT_PRICING } = await import("../src/credits/credits.ts");
const Audit = await import("../src/audit/audit.ts");
const AuditOps = await import("../src/audit/audit-ops.ts");
const AuditSql = await import("../src/audit/audit-sql.ts");
const { reconcileStripe, reconcileVoice } =
  await import("../src/audit/audit-reconcile.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");
type Move = import("../src/billing/stripe.ts").Move;
type Row = import("../src/audit/audit.ts").Row;

const ADA = "a".repeat(32);
/** Mid-December, so a test's hours never cross into January. */
const T0 = Date.UTC(2026, 11, 10, 12);
const HOUR = 60 * 60 * 1000;

/** A person's object: their ledger, as their PersonDomain keeps it. */
function person() {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...CreditsSql.migrations,
    ...BillingSql.migrations,
    ...AuditSql.toldMigrations,
  ]);
  const access = {
    context: {
      sql,
      personId: ADA,
      pricing: DEFAULT_PRICING,
      billing: true,
      canBuy: true,
    },
  };
  return { sql, access };
}

/** A ledger with five entries: a grant, a purchase, a spend, a refund, a grant. */
function filled() {
  const p = person();
  CreditsOps.left(p.access, T0); // the month's free grant
  CreditsOps.credit(
    p.access,
    { intent: "pi_one", cents: 1000, chars: 60_200 },
    T0 + HOUR,
  );
  CreditsOps.spend(
    p.access,
    [{ chars: 5000, at: T0 + 2 * HOUR }],
    T0 + 2 * HOUR,
  );
  CreditsOps.refund(
    p.access,
    { intent: "pi_one", refunded: 500 },
    T0 + 3 * HOUR,
  );
  CreditsOps.grant(p.access, 5, "for a test", T0 + 4 * HOUR);
  return p;
}

const chainOf = (sql: SqlStorage) => CreditsSql.selectChain(sql);
const verify = (sql: SqlStorage) =>
  Chain.verifyChain(CreditsSql.selectLedger(sql)!, chainOf(sql));

/** The directory's object: the audit log. */
function directory() {
  const { sql } = memorySql();
  applyAspectMigrations(sql, AuditSql.migrations);
  return sql;
}

/** Tells the directory everything the ledger hasn't, as PersonDomain does. */
function tell(person: SqlStorage, dir: SqlStorage, now = T0 + 5 * HOUR) {
  return AuditOps.tellLedger(person, (ledger, entries) =>
    AuditOps.record(dir, ledger, entries, now),
  );
}

void suite("SHA-256", async () => {
  void test("is Node's on every length across four blocks, and on random text", async () => {
    for (let n = 0; n <= 260; n++) {
      const bytes = randomBytes(n);
      assert.equal(
        [...sha256(bytes)].map((b) => b.toString(16).padStart(2, "0")).join(""),
        createHash("sha256").update(bytes).digest("hex"),
        `length ${n}`,
      );
    }
    const text = "ledger ✓ 账本 \u0000 " + randomBytes(40).toString("base64");
    assert.equal(
      sha256Hex(text),
      createHash("sha256").update(text).digest("hex"),
    );
    assert.equal(
      sha256Hex(""),
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
});

void suite("the ledger's chain", async () => {
  void test("every entry appended links to the one before it, and the whole verifies", async () => {
    const { sql } = filled();
    const chain = chainOf(sql);
    assert.equal(chain.length, 5);
    assert.deepEqual(
      chain.map((e) => e.seq),
      [1, 2, 3, 4, 5],
    );
    assert.equal(chain[0]!.prevHash, Chain.GENESIS);
    for (let i = 1; i < chain.length; i++) {
      assert.equal(chain[i]!.prevHash, chain[i - 1]!.hash);
    }
    const v = verify(sql);
    assert.equal(v.broken, null);
    assert.deepEqual(v.head, { seq: 5, hash: chain[4]!.hash });
  });

  void test("the hash covers every field, the link, and the ledger", async () => {
    const { sql } = filled();
    const e = chainOf(sql)[1]!;
    const ledger = CreditsSql.selectLedger(sql)!;
    assert.equal(Chain.hashOf(ledger, e), e.hash);
    for (const change of [
      { chars: e.chars + 1 },
      { cents: 999 },
      { kind: "grant" as const },
      { at: e.at + 1 },
      { paymentIntent: "pi_other" },
      { note: "x" },
      { prevHash: Chain.GENESIS },
      { seq: 9 },
    ]) {
      assert.notEqual(Chain.hashOf(ledger, { ...e, ...change }), e.hash);
    }
    assert.notEqual(Chain.hashOf(Chain.ledgerOf(ADA, 1), e), e.hash);
  });

  void test("an entry changed is caught at its place", async () => {
    const { sql } = filled();
    sql.exec("UPDATE CreditEntry SET chars = 600000 WHERE seq = 2");
    assert.deepEqual(verify(sql).broken, {
      seq: 2,
      reason: "changed: what it records no longer hashes to its hash",
    });
  });

  void test("an entry changed and hashed again is caught at the next, naming it", async () => {
    const { sql } = filled();
    const ledger = CreditsSql.selectLedger(sql)!;
    const e = { ...chainOf(sql)[2]!, chars: -1 };
    sql.exec(
      "UPDATE CreditEntry SET chars = ?, hash = ? WHERE seq = 3",
      e.chars,
      Chain.hashOf(ledger, e),
    );
    assert.deepEqual(verify(sql).broken, {
      seq: 4,
      reason:
        "it links to another entry than #3: #3 was changed, or entries were reordered",
    });
  });

  void test("an entry deleted is caught at the next, naming the gap", async () => {
    const { sql } = filled();
    sql.exec("DELETE FROM CreditEntry WHERE seq = 3");
    assert.deepEqual(verify(sql).broken, {
      seq: 4,
      reason: "it links to another entry than #2: #3–#3 are missing",
    });
  });

  void test("two entries reordered are caught at the first", async () => {
    const { sql } = filled();
    sql.exec("UPDATE CreditEntry SET seq = 100 WHERE seq = 3");
    sql.exec("UPDATE CreditEntry SET seq = 3 WHERE seq = 4");
    sql.exec("UPDATE CreditEntry SET seq = 4 WHERE seq = 100");
    const broken = verify(sql).broken;
    assert.equal(broken?.seq, 3);
    assert.match(broken?.reason ?? "", /links to another entry than #2/);
  });

  void test("the first entry removed renames the ledger, and nothing verifies", async () => {
    const { sql } = filled();
    sql.exec("DELETE FROM CreditEntry WHERE seq = 1");
    assert.equal(verify(sql).broken?.seq, 2);
  });

  void test("a ledger made again for the same person is another ledger", async () => {
    const a = filled();
    const b = person();
    CreditsOps.left(b.access, T0 + 30 * 24 * HOUR);
    assert.notEqual(
      CreditsSql.selectLedger(a.sql),
      CreditsSql.selectLedger(b.sql),
    );
  });
});

void suite("the migration that seals the entries from before", async () => {
  /** A ledger as it was before the chain: migrated through credits 6. */
  function before() {
    const { sql } = memorySql();
    applyAspectMigrations(sql, [
      ...UsageSql.migrations,
      ...CreditsSql.migrations.filter(
        (m) => !(m.aspect === "credits" && m.version >= 7),
      ),
      ...BillingSql.migrations,
    ]);
    const insert = (
      at: number,
      kind: string,
      chars: number,
      cents: number | null,
    ) =>
      sql.exec(
        "INSERT INTO CreditEntry (personId, at, kind, pot, month, chars, cents, paymentIntent) " +
          "VALUES (?, ?, ?, 'bought', '2026-12', ?, ?, ?)",
        ADA,
        at,
        kind,
        chars,
        cents,
        cents === null ? null : "pi_old",
      );
    insert(T0, "purchase", 60_200, 1000);
    insert(T0 + HOUR, "spend", -1000, null);
    insert(T0 + 2 * HOUR, "refund", -30_000, -500);
    return sql;
  }

  void test("seals every entry in order, as if each had been appended so", async () => {
    const sql = before();
    assert.equal(
      sql
        .exec(
          "SELECT COUNT(*) AS n FROM pragma_table_info('CreditEntry') WHERE name = 'hash'",
        )
        .one().n,
      0,
    );
    applyAspectMigrations(sql, CreditsSql.migrations);
    const chain = chainOf(sql);
    assert.equal(chain.length, 3);
    assert.ok(
      chain.every((e) => e.hash !== null && /^[0-9a-f]{64}$/.test(e.hash)),
    );
    assert.equal(chain[0]!.prevHash, Chain.GENESIS);
    const ledger = Chain.ledgerOf(ADA, T0);
    assert.equal(CreditsSql.selectLedger(sql), ledger);
    assert.equal(chain[0]!.hash, Chain.hashOf(ledger, chain[0]!));
    assert.equal(verify(sql).broken, null);
  });

  void test("entries appended after it continue the chain", async () => {
    const sql = before();
    applyAspectMigrations(sql, [
      ...CreditsSql.migrations,
      ...AuditSql.toldMigrations,
    ]);
    const access = {
      context: {
        sql,
        personId: ADA,
        pricing: DEFAULT_PRICING,
        billing: true,
        canBuy: true,
      },
    };
    CreditsOps.grant(access, 3, null, T0 + 3 * HOUR);
    const chain = chainOf(sql);
    assert.equal(chain.length, 4);
    assert.equal(chain[3]!.prevHash, chain[2]!.hash);
    assert.equal(verify(sql).broken, null);
  });

  void test("runs once: applied again, it changes nothing", async () => {
    const sql = before();
    applyAspectMigrations(sql, CreditsSql.migrations);
    const hashes = chainOf(sql).map((e) => e.hash);
    applyAspectMigrations(sql, CreditsSql.migrations);
    assert.equal(CreditsSql.sealChain(sql), 0);
    assert.deepEqual(
      chainOf(sql).map((e) => e.hash),
      hashes,
    );
  });

  void test("an empty ledger migrates to an empty chain", async () => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, [
      ...UsageSql.migrations,
      ...CreditsSql.migrations,
    ]);
    assert.deepEqual(chainOf(sql), []);
  });
});

void suite("the directory's log", async () => {
  void test("holds every entry told, once, and verifies end to end", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    await tell(p.sql, dir); // told again: nothing new
    const v = AuditOps.verifyLog(dir);
    assert.equal(v.rows, 5);
    assert.equal(v.ledgers, 1);
    assert.deepEqual(v.broken, []);
    const ledger = CreditsSql.selectLedger(p.sql)!;
    assert.deepEqual(
      { ...AuditSql.selectLedgerHead(dir, ledger) },
      {
        seq: 5,
        hash: chainOf(p.sql)[4]!.hash,
      },
    );
    assert.deepEqual(AuditSql.selectDiscrepancies(dir, 10), []);
    // Nothing in it names the person.
    const all = JSON.stringify(dir.exec("SELECT * FROM AuditLog").toArray());
    assert.equal(all.includes(ADA), false);
  });

  void test("a told entry that doesn't hash or link is logged as told, and recorded", async () => {
    const p = filled();
    const dir = directory();
    const batch = AuditOps.untold(p.sql)!;
    const forged = batch.entries.map((e) =>
      e.seq === 3 ? { ...e, chars: -1 } : e,
    );
    AuditOps.record(dir, batch.ledger, forged, T0 + 5 * HOUR);
    assert.equal(AuditOps.verifyLog(dir).broken[0]?.seq, 3);
    const found = AuditSql.selectDiscrepancies(dir, 10);
    assert.equal(found.length, 1);
    assert.equal(found[0]!.source, "chain");
    assert.match(found[0]!.detail, /#3 as told: changed/);
  });

  void test("an entry told again with another hash is not logged again, and is recorded", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const batch = CreditsSql.selectEntriesAfter(p.sql, 0, 10).map(
      ({ personId: _, ...e }) => e,
    );
    const changed = { ...batch[1]!, hash: "f".repeat(64) };
    AuditOps.record(
      dir,
      CreditsSql.selectLedger(p.sql)!,
      [changed as never],
      T0 + 6 * HOUR,
    );
    assert.equal(AuditOps.verifyLog(dir).rows, 5);
    assert.match(
      AuditSql.selectDiscrepancies(dir, 10)[0]!.detail,
      /#2 was told again with another hash/,
    );
  });

  void test("a row changed, changed and hashed again, or removed breaks the log at its place", async () => {
    for (const [tamper, n, reason] of [
      ["UPDATE AuditLog SET chars = 1 WHERE n = 3", 3, /changed/],
      ["DELETE FROM AuditLog WHERE n = 3", 4, /rows 3–3 are missing/],
      [
        "UPDATE AuditLog SET logHash = '" + "e".repeat(64) + "' WHERE n = 2",
        2,
        /changed/,
      ],
    ] as const) {
      const p = filled();
      const dir = directory();
      await tell(p.sql, dir);
      dir.exec(tamper);
      const broken = AuditOps.verifyLog(dir).broken;
      assert.equal(broken[0]?.n, n, tamper);
      assert.match(broken[0]?.reason ?? "", reason, tamper);
    }
  });

  void test("a ledger closed ends there: nothing told after it is logged", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const ledger = CreditsSql.selectLedger(p.sql)!;
    assert.equal(AuditOps.close(dir, ledger, T0 + 6 * HOUR), true);
    assert.equal(AuditOps.close(dir, ledger, T0 + 7 * HOUR), false);
    CreditsOps.grant(p.access, 1, null, T0 + 8 * HOUR);
    await tell(p.sql, dir);
    const v = AuditOps.verifyLog(dir);
    assert.equal(v.rows, 6);
    assert.equal(v.closed, 1);
    assert.deepEqual(v.broken, []);
    assert.deepEqual(AuditSql.selectOpen(dir), []);
    assert.match(
      AuditSql.selectDiscrepancies(dir, 10)[0]!.detail,
      /after the ledger was closed/,
    );
  });
});

void suite("a person's chain against the log", async () => {
  void test("agrees when every entry is as told, and counts what is untold", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    CreditsOps.grant(p.access, 1, null, T0 + 6 * HOUR);
    const ledger = CreditsSql.selectLedger(p.sql)!;
    const checked = AuditOps.checkPerson(
      p.sql,
      AuditSql.selectLedgerHead(dir, ledger) ?? null,
    );
    assert.deepEqual(checked, {
      ledger,
      entries: 6,
      broken: null,
      agrees: true,
      disagreement: null,
      untold: 1,
    });
  });

  void test("a ledger rewritten whole, hashes and all, verifies alone but not against the log", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const ledger = CreditsSql.selectLedger(p.sql)!;
    // Every entry from #2 on, its amount changed and the chain rebuilt.
    sql_rewrite(p.sql, ledger);
    assert.equal(verify(p.sql).broken, null);
    const checked = AuditOps.checkPerson(
      p.sql,
      AuditSql.selectLedgerHead(dir, ledger)!,
    );
    assert.equal(checked?.agrees, false);
    assert.match(checked?.disagreement ?? "", /#5 differs from the log's/);
  });

  void test("its last entries removed: the log holds what it no longer has", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    p.sql.exec("DELETE FROM CreditEntry WHERE seq >= 4");
    assert.equal(verify(p.sql).broken, null);
    const ledger = CreditsSql.selectLedger(p.sql)!;
    const checked = AuditOps.checkPerson(
      p.sql,
      AuditSql.selectLedgerHead(dir, ledger)!,
    );
    assert.equal(checked?.agrees, false);
    assert.match(
      checked?.disagreement ?? "",
      /holds #5 of it, which it no longer has/,
    );
  });

  /** Rewrites a ledger from #2 on, every hash made again to match. */
  function sql_rewrite(sql: SqlStorage, ledger: string) {
    let prev = chainOf(sql)[0]!.hash!;
    for (const e of chainOf(sql).slice(1)) {
      const forged = { ...e, chars: e.chars * 2, prevHash: prev };
      const hash = Chain.hashOf(ledger, forged);
      sql.exec(
        "UPDATE CreditEntry SET chars = ?, prevHash = ?, hash = ? WHERE seq = ?",
        forged.chars,
        prev,
        hash,
        e.seq,
      );
      prev = hash;
    }
  }
});

/**
 * R2 as a bucket lock leaves it: a key once written is never written
 * again. A write under `If-None-Match: *` to a key there answers null,
 * as a failed precondition does; with `lockThrows`, it throws, as R2
 * does when the lock is checked before the precondition.
 */
class LockedBucket {
  readonly objects = new Map<string, string>();
  readonly refused: string[] = [];
  lockThrows = false;

  put(
    key: string,
    value: string,
    options: { onlyIf: Headers },
  ): Promise<{ key: string } | null> {
    if (this.objects.has(key)) {
      this.refused.push(key);
      if (this.lockThrows) {
        return Promise.reject(new Error("ObjectLockedByBucketPolicy (409)"));
      }
      assert.equal(options.onlyIf.get("if-none-match"), "*");
      return Promise.resolve(null);
    }
    this.objects.set(key, value);
    return Promise.resolve({ key });
  }

  get(key: string) {
    const value = this.objects.get(key);
    return Promise.resolve(
      value === undefined ? null : { text: () => Promise.resolve(value) },
    );
  }

  list(options: { prefix: string }) {
    return Promise.resolve({
      objects: [...this.objects.keys()]
        .filter((k) => k.startsWith(options.prefix))
        .map((key) => ({ key })),
      truncated: false,
    });
  }

  /** As only an account's admin could, removing the lock first. */
  overwrite(key: string, value: string) {
    this.objects.set(key, value);
  }
}

void suite("the daily anchor", async () => {
  void test("with no bucket bound, writes nothing and says why", async () => {
    const dir = directory();
    const run = await AuditOps.anchor(dir, undefined, T0);
    assert.equal(run.state, "unbound");
    assert.match(run.detail, /AUDIT_ANCHORS bucket is not bound/);
    assert.deepEqual(
      AuditSql.selectRuns(dir, 5).map((r) => ({ ...r })),
      [run],
    );
  });

  void test("writes the log's head once a day, naming no one", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const bucket = new LockedBucket();
    const run = await AuditOps.anchor(dir, bucket, T0 + 6 * HOUR);
    assert.equal(run.state, "written");
    const anchor: unknown = JSON.parse(
      bucket.objects.get("anchors/2026-12-10.json")!,
    );
    const head = AuditSql.selectHead(dir)!;
    assert.deepEqual(anchor, {
      version: "vizmode.anchor.1",
      day: "2026-12-10",
      n: 5,
      logHash: head.logHash,
      ledgers: 1,
      entries: 5,
      at: new Date(T0 + 6 * HOUR).toISOString(),
    });
    assert.equal(JSON.stringify(anchor).includes(ADA), false);
  });

  void test("a second run the same day leaves the first anchor as it is", async () => {
    for (const lockThrows of [false, true]) {
      const p = filled();
      const dir = directory();
      await tell(p.sql, dir);
      const bucket = new LockedBucket();
      bucket.lockThrows = lockThrows;
      await AuditOps.anchor(dir, bucket, T0 + 6 * HOUR);
      const first = bucket.objects.get("anchors/2026-12-10.json");
      CreditsOps.grant(p.access, 1, null, T0 + 7 * HOUR);
      await tell(p.sql, dir);
      const run = await AuditOps.anchor(dir, bucket, T0 + 8 * HOUR);
      assert.equal(run.state, "exists");
      assert.deepEqual(bucket.refused, ["anchors/2026-12-10.json"]);
      assert.equal(bucket.objects.get("anchors/2026-12-10.json"), first);
    }
  });

  void test("a write that fails with nothing there is a failure, said", async () => {
    const dir = directory();
    const bucket = new LockedBucket();
    bucket.put = () => Promise.reject(new Error("R2 is down"));
    const run = await AuditOps.anchor(dir, bucket, T0);
    assert.equal(run.state, "failed");
    assert.match(run.detail, /R2 is down/);
  });

  void test("every anchor is checked against the log; a log changed after disagrees", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const bucket = new LockedBucket();
    await AuditOps.anchor(dir, bucket, T0 + 6 * HOUR);
    CreditsOps.grant(p.access, 1, null, T0 + 30 * HOUR);
    await tell(p.sql, dir);
    await AuditOps.anchor(dir, bucket, T0 + 30 * HOUR);
    let checked = await AuditOps.checkAnchors(dir, bucket, T0 + 31 * HOUR);
    assert.equal(checked.count, 2);
    assert.equal(checked.failures, 0);
    assert.deepEqual(
      checked.anchors.map((a) => [a.day, a.n, a.check]),
      [
        ["2026-12-11", 6, "matches"],
        ["2026-12-10", 5, "matches"],
      ],
    );
    // The log rewritten from row 3 on, every row hashed again to match:
    // the log verifies alone, and both anchors say it changed.
    rehashLogFrom(dir, 3);
    assert.deepEqual(AuditOps.verifyLog(dir).broken, []);
    checked = await AuditOps.checkAnchors(dir, bucket, T0 + 31 * HOUR);
    assert.equal(checked.failures, 2);
    assert.match(
      checked.anchors[1]!.check,
      /row 5 no longer hashes as anchored/,
    );
    assert.equal(
      AuditSql.selectDiscrepancies(dir, 10).filter((d) => d.source === "anchor")
        .length,
      2,
    );
  });

  void test("rows removed after an anchor, or an anchor replaced, disagree", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const bucket = new LockedBucket();
    await AuditOps.anchor(dir, bucket, T0 + 6 * HOUR);
    dir.exec("DELETE FROM AuditLog WHERE n >= 4");
    let checked = await AuditOps.checkAnchors(dir, bucket, T0 + 7 * HOUR);
    assert.match(checked.anchors[0]!.check, /has no row 5: rows were removed/);
    bucket.overwrite("anchors/2026-12-10.json", "{}");
    checked = await AuditOps.checkAnchors(dir, bucket, T0 + 7 * HOUR);
    assert.equal(checked.anchors[0]!.check, "not an anchor");
  });

  /** Rewrites the log from row `n`, its chain hashed again to match. */
  function rehashLogFrom(dir: SqlStorage, n: number) {
    let prev = AuditSql.selectRow(dir, n - 1)!.logHash;
    for (const r of AuditSql.selectRows(dir, n - 1, 100)) {
      const row = { ...r, toldAt: r.toldAt + 1, logPrev: prev };
      const logHash = Audit.logHashOf(row);
      dir.exec(
        "UPDATE AuditLog SET toldAt = ?, logPrev = ?, logHash = ? WHERE n = ?",
        row.toldAt,
        prev,
        logHash,
        r.n,
      );
      prev = logHash;
    }
  }
});

/** A log row, for reconciliation's tests. */
function row(o: Partial<Row> & Pick<Row, "kind" | "at">): Row {
  return {
    n: 1,
    toldAt: o.at,
    event: "entry",
    ledger: "1".repeat(64),
    seq: 1,
    pot: "bought",
    month: "2026-12",
    chars: 0,
    cents: null,
    paymentIntent: null,
    note: null,
    lot: null,
    expiresAt: null,
    prevHash: Chain.GENESIS,
    hash: Chain.GENESIS,
    logPrev: Chain.GENESIS,
    logHash: Chain.GENESIS,
    ...o,
  };
}

/** A balance transaction, in seconds' precision as Stripe's are. */
function move(
  o: Partial<Move> & Pick<Move, "category" | "amount" | "created">,
): Move {
  return {
    id: `txn_${o.created}`,
    currency: "usd",
    paymentIntent: "pi_a",
    ...o,
  };
}

const DAY = "2026-12-10";
const D = Date.parse(`${DAY}T00:00:00Z`);

void suite("reconciliation with Stripe", async () => {
  void test("a payment and its refund that agree find nothing", async () => {
    const { compared, findings } = reconcileStripe(
      DAY,
      [
        move({ category: "charge", amount: 1080, created: D + HOUR }),
        move({ category: "fee", amount: -66, created: D + HOUR }),
        move({ category: "refund", amount: -540, created: D + 5 * HOUR }),
      ],
      [
        row({
          kind: "purchase",
          at: D + HOUR + 4000,
          cents: 1080,
          paymentIntent: "pi_a",
        }),
        row({
          kind: "refund",
          at: D + 5 * HOUR,
          cents: -540,
          paymentIntent: "pi_a",
        }),
      ],
    );
    assert.equal(compared, 1);
    assert.deepEqual(findings, []);
  });

  void test("a payment credited the next day still agrees, over the span", async () => {
    const { findings } = reconcileStripe(
      DAY,
      [move({ category: "charge", amount: 1000, created: D + 23 * HOUR })],
      [
        row({
          kind: "purchase",
          at: D + 25 * HOUR,
          cents: 1000,
          paymentIntent: "pi_a",
        }),
      ],
    );
    assert.deepEqual(findings, []);
  });

  void test("a charge the ledger never credited, and a purchase Stripe never charged", async () => {
    const { compared, findings } = reconcileStripe(
      DAY,
      [
        move({
          category: "charge",
          amount: 1000,
          created: D + HOUR,
          paymentIntent: "pi_stripe",
        }),
      ],
      [
        row({
          kind: "purchase",
          at: D + 2 * HOUR,
          cents: 500,
          paymentIntent: "pi_ledger",
        }),
      ],
    );
    assert.equal(compared, 2);
    assert.deepEqual(
      findings.map((f) => [f.subject, f.detail]),
      [
        [
          "pi_ledger",
          "paid, 2026-12-09 to 2026-12-11: Stripe 0¢, the ledger 500¢",
        ],
        [
          "pi_stripe",
          "paid, 2026-12-09 to 2026-12-11: Stripe 1000¢, the ledger 0¢",
        ],
      ],
    );
    assert.ok(findings.every((f) => f.source === "stripe" && f.day === DAY));
  });

  void test("amounts that differ, refunds not taken back, and chargebacks are each found", async () => {
    const { findings } = reconcileStripe(
      DAY,
      [
        move({ category: "charge", amount: 2000, created: D - 20 * HOUR }),
        move({ category: "refund", amount: -700, created: D + HOUR }),
        move({ category: "dispute", amount: -1300, created: D + 2 * HOUR }),
      ],
      [
        row({
          kind: "purchase",
          at: D - 20 * HOUR,
          cents: 2000,
          paymentIntent: "pi_a",
        }),
        row({
          kind: "refund",
          at: D + HOUR,
          cents: -500,
          paymentIntent: "pi_a",
        }),
      ],
    );
    assert.deepEqual(
      findings.map((f) => f.detail.split(",")[0]),
      ["refunded", "taken by a chargeback"],
    );
  });

  void test("a chargeback won agrees with its restoral", async () => {
    const { findings } = reconcileStripe(
      DAY,
      [
        move({ category: "charge", amount: 1000, created: D - 10 * HOUR }),
        move({ category: "dispute", amount: -1000, created: D + HOUR }),
        move({
          category: "dispute_reversal",
          amount: 1000,
          created: D + 20 * HOUR,
        }),
      ],
      [
        row({
          kind: "purchase",
          at: D - 10 * HOUR,
          cents: 1000,
          paymentIntent: "pi_a",
        }),
        row({
          kind: "refund",
          at: D + HOUR,
          cents: -1000,
          paymentIntent: "pi_a",
          note: "disputed",
        }),
        row({
          kind: "restore",
          at: D + 20 * HOUR,
          cents: 1000,
          paymentIntent: "pi_a",
          note: "dispute won",
        }),
      ],
    );
    assert.deepEqual(findings, []);
  });

  void test("the daily part reads the span from Stripe and records each finding once", async () => {
    const dir = directory();
    const stripe = new FakeStripe();
    stripe.moves = [
      move({
        category: "charge",
        amount: 1000,
        created: D + HOUR,
        paymentIntent: "pi_x",
      }),
    ];
    const run = await AuditOps.reconcileWithStripe(
      dir,
      stripe,
      DAY,
      D + 50 * HOUR,
    );
    assert.equal(run.state, "discrepancies");
    assert.deepEqual(stripe.spans, [[D - 24 * HOUR, D + 48 * HOUR]]);
    await AuditOps.reconcileWithStripe(dir, stripe, DAY, D + 51 * HOUR);
    assert.equal(AuditSql.selectDiscrepancies(dir, 10).length, 1);
  });

  void test("with billing off it is skipped; with Stripe failing, said", async () => {
    const dir = directory();
    assert.equal(
      (await AuditOps.reconcileWithStripe(dir, null, DAY, D)).state,
      "skipped",
    );
    const stripe = new FakeStripe();
    stripe.balanceTransactions = () =>
      Promise.reject(new Error("Stripe could not be reached"));
    const run = await AuditOps.reconcileWithStripe(dir, stripe, DAY, D);
    assert.equal(run.state, "failed");
    assert.match(run.detail, /could not be reached/);
    assert.deepEqual(AuditSql.selectDiscrepancies(dir, 10), []);
  });
});

void suite("reconciliation with ElevenLabs", async () => {
  const spends = [
    row({ kind: "spend", at: D + HOUR, chars: -60_000 }),
    row({ kind: "spend", at: D + 2 * HOUR, chars: -40_000 }),
    row({ kind: "spend", at: D + 30 * HOUR, chars: -99_999 }), // the next day
    row({ kind: "grant", at: D + HOUR, chars: 8600 }),
  ];

  void test("within 2% agrees", async () => {
    const got = reconcileVoice(
      { day: DAY, chars: 101_500, error: null },
      spends,
    );
    assert.equal(got.state, "matched");
    assert.equal(
      got.detail,
      "ElevenLabs billed 101,500 characters; the ledger spent 100,000",
    );
    assert.equal(got.finding, null);
  });

  void test("past it is a discrepancy, recorded", async () => {
    const got = reconcileVoice(
      { day: DAY, chars: 130_000, error: null },
      spends,
    );
    assert.equal(got.state, "discrepancies");
    assert.equal(
      got.finding?.detail,
      "ElevenLabs billed 130,000 characters; the ledger spent 100,000: 30,000 apart, past the 2,600 allowed",
    );
    // Through the log: the ledger's one spend that day was 5,000.
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const run = AuditOps.reconcileWithVoice(
      dir,
      { day: DAY, chars: 50_000, error: null },
      D + 50 * HOUR,
    );
    assert.equal(run.state, "discrepancies");
    assert.equal(AuditSql.selectDiscrepancies(dir, 10)[0]?.source, "voice");
  });

  void test("ElevenLabs unreachable is a failure said, never a discrepancy", async () => {
    const got = reconcileVoice(
      { day: DAY, chars: null, error: "ElevenLabs answered 401" },
      spends,
    );
    assert.equal(got.state, "failed");
    assert.equal(got.finding, null);
    assert.match(got.detail, /401/);
  });
});

void suite("the daily run and the report", async () => {
  void test("anchors, reconciles, and reports it all", async () => {
    const p = filled();
    const dir = directory();
    await tell(p.sql, dir);
    const bucket = new LockedBucket();
    const now = T0 + 2 * 24 * HOUR;
    const runs = await AuditOps.daily(
      dir,
      bucket,
      null,
      { day: Audit.reconciledDay(now), chars: 5000, error: null },
      now,
    );
    assert.deepEqual(
      runs.map((r) => [r.day, r.part, r.state]),
      [
        ["2026-12-12", "anchor", "written"],
        ["2026-12-10", "stripe", "skipped"],
        ["2026-12-10", "voice", "matched"],
      ],
    );
    const report = await AuditOps.report(dir, bucket, now);
    assert.equal(report.log.rows, 5);
    assert.deepEqual(report.log.broken, []);
    assert.equal(report.bucket, true);
    assert.equal(report.anchorCount, 1);
    assert.equal(report.anchors[0]!.check, "matches");
    assert.equal(report.runs.length, 3);
    assert.deepEqual(report.open, [CreditsSql.selectLedger(p.sql)]);
  });
});
