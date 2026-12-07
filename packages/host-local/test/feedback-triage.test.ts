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

  void test("lists a page at a time, fetching only that page, holding still as reports are triaged between pages", async () => {
    const entries = Array.from({ length: 9 }, (_, i) => ({
      session: "dev",
      beat: `b${i}`,
      message: `report ${i}`,
      at: `2026-12-0${i + 1}T10:00:00.000Z`,
    }));
    const { store } = await install(entries);
    const all = (await listReports(store)).map((r) => r.id);
    assert.equal(all.length, 9);
    let fetched = 0;
    const counting: TriageStore = {
      where: store.where,
      reportIds: () => store.reportIds(),
      report: (id) => {
        fetched++;
        return store.report(id);
      },
      forget: (id) => store.forget(id),
      markIds: (s) => store.markIds(s),
      readMark: (s, id) => store.readMark(s, id),
      mark: (s, id, r) => store.mark(s, id, r),
    };
    const page = async (...argv: string[]) => {
      const r = await run(counting, "list", "--json", "--limit", "4", ...argv);
      assert.equal(r.code, 0, r.err);
      return {
        ids: r.out
          .trim()
          .split("\n")
          .filter((l) => l !== "")
          .map((l) => (JSON.parse(l) as { id: string }).id),
        next: /--cursor (\S+)/.exec(r.err)?.[1],
      };
    };
    const first = await page();
    assert.deepEqual(first.ids, all.slice(0, 4));
    assert.equal(fetched, 4, "only the page's reports are fetched");
    assert.equal(first.next, all[3]);
    // Between pages, one shown is cleared and one to come acknowledged.
    await clear(store, all[0]!, { disposition: "dismissed", reason: "seen" });
    assert.equal((await run(store, "ack", all[5]!, "--yes")).code, 0);
    const second = await page("--cursor", first.next!);
    assert.deepEqual(second.ids, all.slice(4, 8));
    const third = await page("--cursor", second.next!);
    assert.deepEqual(third.ids, all.slice(8));
    assert.equal(third.next, undefined, "no more after the last");
    // In words, the next page's command is the page's last line.
    const words = await run(store, "list", "--limit", "2");
    assert.match(words.out, /\nmore: run it again with --cursor \S+\n$/);

    // Dispositions, newest report first, a page at a time.
    for (const id of all.slice(1, 6)) {
      await clear(store, id, { disposition: "dismissed", reason: "seen" });
    }
    const shown = await run(store, "dispositions", "--limit", "4", "--json");
    const records = shown.out
      .trim()
      .split("\n")
      .map((l) => (JSON.parse(l) as { id: string }).id);
    assert.deepEqual(records, all.slice(2, 6).reverse());
    const rest = await run(
      store,
      "dispositions",
      "--limit",
      "4",
      "--cursor",
      /--cursor (\S+)/.exec(shown.err)![1]!,
    );
    assert.match(rest.out, new RegExp(`  ${all[1]}  dismissed: seen\\n`));
    assert.match(rest.out, new RegExp(`  ${all[0]}  dismissed: seen\\n$`));

    // A cursor or limit given wrongly is refused before reading anything.
    for (const argv of [
      ["--cursor", "nonsense"],
      ["--cursor", all[0]!.slice(0, -2)],
      ["--limit", "0"],
      ["--limit", "100000"],
      ["--limit", "two"],
    ]) {
      const r = await run(store, "list", ...argv);
      assert.equal(r.code, 2, argv.join(" "));
      assert.match(r.err, /usage:/);
    }
  });

  void test("shows one report wherever it stands, and lists by --state as the hosted command does", async () => {
    const { store } = await install([report(1, "Shown."), report(2)]);
    const [a, b] = (await listReports(store)).map((r) => r.id) as [
      string,
      string,
    ];
    const fresh = await run(store, "show", a, "--json");
    assert.equal(fresh.code, 0, fresh.err);
    assert.deepEqual(JSON.parse(fresh.out), {
      id: a,
      state: "new",
      filedAt: "2026-12-06T11:00:00.000Z",
      report: report(1, "Shown."),
      record: null,
    });
    assert.equal(
      (await run(store, "show", a)).out,
      `${a}  new  dev b1\n  Shown.\n\n`,
    );
    assert.equal((await run(store, "ack", b, "--yes")).code, 0);
    const acked = await run(store, "list", "--state", "acknowledged", "--json");
    assert.deepEqual(
      acked.out
        .trim()
        .split("\n")
        .map((l) => (JSON.parse(l) as { id: string }).id),
      [b],
    );
    assert.equal((await run(store, "list", "--state", "cleared")).code, 2);

    await clear(store, a, { disposition: "issue", issue: ISSUE });
    const gone = await run(store, "show", a);
    assert.equal(gone.code, 0, gone.err);
    assert.match(
      gone.out,
      new RegExp(
        `^${a}  cleared  filed 2026-12-06T11:00:00.000Z  \\S+  issue ${ISSUE}\\n  \\(its message is deleted\\)\\n\\n$`,
      ),
    );
    assert.doesNotMatch(gone.out, /Shown/);

    const none = await run(
      store,
      "show",
      "2001-01-01T00:00:00.000Z-00000000",
      "--json",
    );
    assert.equal(none.code, 1);
    assert.equal(
      (JSON.parse(none.out) as { error: string }).error,
      "there is no such report",
    );
    assert.equal((await run(store, "show", "not-an-id")).code, 2);
    assert.equal((await run(store, "show")).code, 2);
  });
});

const ISSUE = "https://github.com/vizmode/vizmode/issues/1";
