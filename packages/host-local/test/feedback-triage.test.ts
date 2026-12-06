import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { FeedbackEntry } from "@vizmode/core";
import { FileTriage, localReportId } from "../src/feedback-store.ts";
import type { TriageStore } from "../src/feedback-triage.ts";
import { REPORT_ID, clear, listReports } from "../src/feedback-triage.ts";
import { run, triageContract } from "./triage-contract.ts";

void suite("vizmode feedback triage, locally", () => {
  let home: string;
  let n = 0;

  before(async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-triage-"));
  });

  after(async () => {
    await fs.rm(home, { recursive: true, force: true });
  });

  /** A fresh ~/.vizmode holding these reports in feedback.jsonl. */
  async function install(
    entries: readonly FeedbackEntry[],
  ): Promise<{ root: string; store: FileTriage; file: string }> {
    const root = path.join(home, String(n++));
    await fs.mkdir(path.join(root, "sessions"), { recursive: true });
    const file = path.join(root, "feedback.jsonl");
    await fs.writeFile(
      file,
      entries.map((e) => `${JSON.stringify(e)}\n`).join(""),
    );
    return { root, store: new FileTriage(path.join(root, "sessions")), file };
  }

  const report = (i: number, message = `report ${i}`): FeedbackEntry => ({
    session: "dev",
    beat: `b${i}`,
    message,
    at: `2026-12-06T1${i}:00:00.000Z`,
  });

  void test("a report's id is its time and its message's hash, the shape of a hosted one", () => {
    const id = localReportId(report(1, "The arrow's label overlapped."));
    assert.match(id, REPORT_ID);
    assert.ok(id.startsWith("2026-12-06T11:00:00.000Z-"));
    assert.equal(id, localReportId(report(1, "The arrow's label overlapped.")));
    assert.notEqual(id, localReportId(report(1, "Another.")));
  });

  void test("takes reports through acknowledging, clearing and escalating, as the hosted store does", async () => {
    const { store, file, root } = await install([
      report(1),
      report(2),
      report(3),
      report(4, "left alone"),
    ]);
    const ids = (await listReports(store)).map((r) => r.id);
    assert.equal(ids.length, 4);
    await triageContract(store, [ids[0]!, ids[1]!, ids[2]!]);
    // Only the report left alone keeps its line.
    assert.equal(
      await fs.readFile(file, "utf8"),
      `${JSON.stringify(report(4, "left alone"))}\n`,
    );
    const records = await fs.readdir(path.join(root, "feedback-triage"));
    assert.deepEqual(records.sort(), ["acknowledged", "cleared", "escalated"]);
  });

  void test("an escalation that a dismissal overtook says the report is cleared, not kept", async () => {
    const { store } = await install([report(1)]);
    const [id] = (await listReports(store)).map((r) => r.id);
    // Another run dismisses it between this run's look and its write.
    const racing: TriageStore = {
      where: store.where,
      reportIds: () => store.reportIds(),
      report: (i) => store.report(i),
      forget: (i) => store.forget(i),
      markIds: (s) => store.markIds(s),
      readMark: (s, i) => store.readMark(s, i),
      mark: async (state, i, record) => {
        if (state === "escalated") {
          await clear(store, i, { disposition: "dismissed", reason: "noise" });
        }
        return store.mark(state, i, record);
      },
    };
    const outcome = await clear(racing, id!, {
      disposition: "escalated",
      reason: "serious",
    });
    assert.equal(outcome.ok, false);
    assert.equal(outcome.ok ? "" : outcome.error, "it is already cleared");
    assert.equal(await store.report(id!), null);
  });

  void test("clears many reports at once without bringing back another's line", async () => {
    const entries = [1, 2, 3, 4, 5, 6].map((i) => report(i));
    const { store, file } = await install(entries);
    const ids = entries.map(localReportId);
    const outcomes = await Promise.all(
      ids
        .slice(0, 5)
        .map((id) =>
          clear(store, id, { disposition: "dismissed", reason: "tested" }),
        ),
    );
    assert.ok(outcomes.every((o) => o.ok));
    assert.equal(
      await fs.readFile(file, "utf8"),
      `${JSON.stringify(entries[5])}\n`,
    );
    assert.equal(await fs.stat(`${file}.lock`).catch(() => null), null);
  });

  void test("lists a report that only a session's events hold, from before feedback.jsonl", async () => {
    const { root, store } = await install([]);
    const dir = path.join(root, "sessions", "old");
    await fs.mkdir(dir);
    await fs.writeFile(
      path.join(dir, "events.jsonl"),
      `${JSON.stringify({ kind: "feedback", beat: "b1", message: "old one", at: "2026-11-01T00:00:00.000Z" })}\n`,
    );
    const listed = await run(store, "list", "--new", "--json");
    assert.equal(listed.code, 0);
    const [r] = listed.out
      .trim()
      .split("\n")
      .map(
        (l) =>
          JSON.parse(l) as {
            id: string;
            state: string;
            message: string;
            session: string;
          },
      );
    assert.equal(r?.message, "old one");
    assert.equal(r?.session, "old");
    assert.equal(r?.state, "new");
    const cleared = await run(
      store,
      "clear",
      r.id,
      "--dismissed",
      "old",
      "--yes",
    );
    assert.equal(cleared.code, 0, cleared.err);
    assert.equal((await run(store, "list", "--new")).out, "");
  });

  void test("prints each step in words, and refuses what is given wrongly before writing", async () => {
    const { store } = await install([report(1, "first line\nsecond line")]);
    const [id] = (await listReports(store)).map((r) => r.id);
    assert.equal(
      (await run(store)).out,
      `${id}  new  dev b1\n  first line\n  second line\n\n`,
    );
    const ack = await run(store, "ack", id!, "--yes");
    assert.deepEqual(ack, { code: 0, out: `acknowledged ${id}\n`, err: "" });
    assert.equal(
      (await run(store, "--acknowledged")).out.split("\n")[0],
      `${id}  acknowledged  dev b1`,
    );
    for (const argv of [
      ["ack"],
      ["ack", "nope", "--yes"],
      ["clear", id!, "--yes"],
      ["clear", id!, "--issue", "not a link", "--yes"],
      ["clear", id!, "--dismissed", " ", "--yes"],
      [
        "clear",
        id!,
        "--issue",
        "https://x.test/1",
        "--dismissed",
        "both",
        "--yes",
      ],
      ["clear", id!, "--escalated", "why", "--resolve", "--yes"],
      ["ack", id!, "--issue", "https://x.test/1", "--yes"],
      ["list", "--since", "soon"],
      ["shout"],
    ]) {
      const r = await run(store, ...argv);
      assert.equal(r.code, 2, argv.join(" "));
      assert.match(r.err, /usage:/);
    }
    const done = await run(
      store,
      "clear",
      id!,
      "--issue",
      "https://github.com/vizmode/vizmode/issues/7",
      "--yes",
    );
    assert.equal(
      done.out,
      `cleared ${id}: issue https://github.com/vizmode/vizmode/issues/7; its report is deleted\n`,
    );
    const shown = await run(store, "dispositions");
    assert.match(
      shown.out,
      new RegExp(
        `^\\S+Z  ${id}  issue https://github.com/vizmode/vizmode/issues/7\\n$`,
      ),
    );
    assert.equal(
      (await run(store, "dispositions", "--since", "2001-01-01")).out,
      shown.out,
    );
    assert.equal(
      (await run(store, "dispositions", "--since", "2999-01-01")).out,
      "",
    );
  });
});
