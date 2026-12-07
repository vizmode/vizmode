/**
 * What a triage store must do, run over a local install's files
 * (feedback-triage.test.ts). The hosted service's index keeps the same
 * rules, and packages/mcp/test/feedback.test.ts takes its reports
 * through the same steps, so that the scheduled task tried locally
 * behaves as it will in production.
 */

import assert from "node:assert/strict";
import type {
  DispositionRecord,
  FeedbackIO,
  Outcome,
  TriageStore,
} from "../src/feedback-triage.ts";
import {
  acknowledge,
  clear,
  listDispositions,
  listReports,
  runFeedback,
} from "../src/feedback-triage.ts";

/** A command's exit code and what it printed. */
export async function run(
  store: TriageStore,
  ...argv: string[]
): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: FeedbackIO = {
    out: (t) => (out += t),
    err: (t) => (err += t),
  };
  const code = await runFeedback(store, argv, io);
  return { code, out, err };
}

const ISSUE = "https://github.com/vizmode/vizmode/issues/1";

function winners(outcomes: readonly Outcome[]): Outcome[] {
  return outcomes.filter((o) => o.ok);
}

/** Ids of the listed reports among `ids`, in order. */
async function listed(
  store: TriageStore,
  ids: readonly string[],
  ...states: ("new" | "acknowledged" | "escalated")[]
): Promise<string[]> {
  const reports = await listReports(
    store,
    states.length === 0 ? {} : { states: new Set(states) },
  );
  return reports.map((r) => r.id).filter((id) => ids.includes(id));
}

/**
 * Takes three new reports, by id, through every transition: two runs
 * at once never both acknowledge or clear one, clearing deletes the
 * content and keeps a record without it, an escalation keeps the
 * content until it is resolved, and listing new skips the rest.
 */
export async function triageContract(
  store: TriageStore,
  ids: readonly [string, string, string],
): Promise<void> {
  const [a, b, c] = ids;
  const messages = await Promise.all(
    ids.map(async (id) => (await store.report(id))!.message),
  );
  assert.deepEqual(await listed(store, ids, "new"), [...ids].sort());

  // The CLI asks for --yes before it writes anything.
  const unasked = await run(store, "ack", a, "--json");
  assert.equal(unasked.code, 2);
  assert.match(unasked.err, /run it again with --yes/);
  assert.equal(unasked.out, "");
  assert.deepEqual(await listed(store, ids, "new"), [...ids].sort());

  // Four runs acknowledge one report at once: one takes it.
  const acks = await Promise.all([0, 1, 2, 3].map(() => acknowledge(store, a)));
  assert.equal(winners(acks).length, 1);
  for (const o of acks.filter((o) => !o.ok)) {
    assert.deepEqual(
      { state: o.ok ? "" : o.state, error: o.ok ? "" : o.error },
      { state: "acknowledged", error: "it is already acknowledged" },
    );
  }
  assert.deepEqual(await listed(store, ids, "new"), [b, c].sort());
  assert.deepEqual(await listed(store, ids, "acknowledged"), [a]);

  // Three runs clear it at once, each its own way: one disposition
  // stands, and the report's content is gone.
  const clears = await Promise.all([
    clear(store, a, { disposition: "issue", issue: ISSUE }),
    clear(store, a, { disposition: "dismissed", reason: "a duplicate" }),
    clear(store, a, { disposition: "issue", issue: `${ISSUE}0` }),
  ]);
  const won = winners(clears);
  assert.equal(won.length, 1);
  for (const o of clears.filter((o) => !o.ok)) {
    assert.equal(o.ok ? "" : o.error, "it is already cleared");
  }
  assert.equal(await store.report(a), null);
  assert.deepEqual(await listed(store, ids), [b, c].sort());
  const again = await run(store, "clear", a, "--dismissed", "late", "--yes");
  assert.equal(again.code, 1);
  assert.match(again.err, /already cleared/);
  assert.equal(await store.report(a), null);

  // Escalated: kept, listed apart, and only --resolve clears it.
  const up = await run(
    store,
    "clear",
    b,
    "--escalated",
    "names a person",
    "--yes",
    "--json",
  );
  assert.equal(up.code, 0, up.err);
  assert.equal((JSON.parse(up.out) as Outcome).ok, true);
  assert.equal((await store.report(b))?.message, messages[1]);
  assert.deepEqual(await listed(store, ids, "escalated"), [b]);
  assert.deepEqual(await listed(store, ids, "new"), [c]);
  assert.equal((await acknowledge(store, b)).ok, false);
  const twice = await clear(store, b, {
    disposition: "escalated",
    reason: "again",
  });
  assert.equal(twice.ok ? "" : twice.error, "it is already escalated");
  const unresolved = await run(
    store,
    "clear",
    b,
    "--dismissed",
    "fine",
    "--yes",
    "--json",
  );
  assert.equal(unresolved.code, 1);
  assert.match(
    (JSON.parse(unresolved.out) as { error: string }).error,
    /maintainer's to clear, with --resolve/,
  );
  assert.equal((await store.report(b))?.message, messages[1]);
  const resolved = await run(
    store,
    "clear",
    b,
    "--dismissed",
    "handled",
    "--resolve",
    "--yes",
    "--json",
  );
  assert.equal(resolved.code, 0, resolved.err);
  assert.equal(await store.report(b), null);

  // A new report clears without being acknowledged first.
  assert.equal(
    (await clear(store, c, { disposition: "dismissed", reason: "not a bug" }))
      .ok,
    true,
  );
  assert.deepEqual(await listed(store, ids), []);

  // No such report: refused, and nothing recorded.
  const ghost = "2001-01-01T00:00:00.000Z-00000000";
  const none = await run(
    store,
    "clear",
    ghost,
    "--issue",
    ISSUE,
    "--yes",
    "--json",
  );
  assert.equal(none.code, 1);
  assert.equal(
    (JSON.parse(none.out) as { error: string }).error,
    "there is no such report",
  );

  // The record: each report once, its disposition, and none of its
  // message.
  const records = (await listDispositions(store)).filter((r) =>
    ids.includes(r.id),
  );
  assert.deepEqual(records.map((r) => r.id).sort(), [...ids].sort());
  const byId = new Map(records.map((r) => [r.id, r]));
  const first = won[0]!;
  assert.deepEqual(byId.get(a), first.ok ? first.record : undefined);
  assert.deepEqual(strip(byId.get(b)!), {
    id: b,
    disposition: "dismissed",
    reason: "handled",
    escalated: { reason: "names a person" },
  });
  assert.deepEqual(strip(byId.get(c)!), {
    id: c,
    disposition: "dismissed",
    reason: "not a bug",
  });
  const printed = await run(store, "dispositions", "--json");
  assert.equal(printed.code, 0);
  for (const message of messages) {
    assert.ok(!printed.out.includes(message), "no message in a record");
  }
  assert.equal(
    (await listDispositions(store)).some((r) => r.id === ghost),
    false,
  );
}

/** A record without its times, which a test cannot know. */
function strip(r: DispositionRecord): object {
  const { at: _, escalated, ...rest } = r;
  return {
    ...rest,
    ...(escalated === undefined
      ? {}
      : { escalated: { reason: escalated.reason } }),
  };
}
