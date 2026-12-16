/**
 * The review agent's records in the PublicDomain (verdict/), over
 * Node's SQLite (sqlite.ts): a submission waits once per revision; the
 * gates reserve before any spending; a decision applies only to the
 * revision still in review, and only as the mode allows; an unchanged
 * story's verdict is reused; and the maintainer's decisions are kept
 * beside the agent's.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import { STANDARDS } from "@vizmode/core/standards";
import type * as Publication from "../src/publication/publication.ts";
import type {
  ReviewOutcome,
  Verdict as ModelVerdict,
} from "../src/reviewer/reviewer.ts";
import type * as Verdict from "../src/verdict/verdict.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";
import { preparedAtOnce } from "./prepared.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const PublicationSql = await import("../src/publication/publication-sql.ts");
const VerdictSql = await import("../src/verdict/verdict-sql.ts");
const RankSql = await import("../src/rank/rank-sql.ts");
// The ops are typed here by what the tests call: their own types bring
// in the Worker's, which this project leaves out.
interface Access {
  readonly context: { readonly sql: SqlStorage };
}
interface Submission {
  readonly storyId: string;
  readonly galleryId: string;
  readonly state: Publication.State;
  readonly revision: string;
  readonly target: Publication.Target;
  readonly author: string;
}
interface Standing {
  readonly galleryId: string;
  readonly state: Publication.State;
}
interface PublicationOpsT {
  submit(access: Access, def: Publication.Def): { readonly standing: Standing };
  submission(access: Access, galleryId: string): Submission | null;
  decide(
    access: Access,
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
  ):
    | { readonly ok: true; readonly submission: Submission }
    | { readonly ok: false };
}
type Gate =
  | { readonly go: true; readonly reservedMicros: number }
  | { readonly go: false; readonly why: string; readonly retryAt?: number };
interface SettleT {
  readonly params: Verdict.TaskParams;
  readonly instanceId: string;
  readonly studioId: string | null;
  readonly digest: string | null;
  readonly model: string;
  readonly outcome: ReviewOutcome | null;
  readonly failure: null;
  readonly holds: readonly never[];
  readonly reservedMicros: number;
  readonly reused: boolean;
  readonly pictures: number;
}
interface VerdictOpsT {
  request(
    access: Access,
    standing: Standing,
    studioId: string,
    now: number,
  ): boolean;
  waiting(access: Access, limit: number): Verdict.Task[];
  started(access: Access, ids: readonly string[], now: number): void;
  ended(access: Access, storyId: string, instanceId: string): void;
  begin(access: Access, params: Verdict.TaskParams): unknown;
  setSettings(
    access: Access,
    change: Partial<Verdict.Settings>,
    now: number,
  ): Verdict.Settings;
  gate(
    access: Access,
    ask: {
      studioId: string;
      model: string;
      rerun: boolean;
      dailyCap: number;
      dayMs?: number;
    },
    now: number,
  ): Gate;
  room(
    access: Access,
    ask: {
      studioId: string;
      running: boolean;
      dailyCap: number;
      dayMs?: number | undefined;
    },
    now: number,
  ): {
    readonly room: number | null;
    readonly retryAt: number | null;
    readonly perDay: number | null;
  };
  settle(
    access: Access,
    s: SettleT,
    now: number,
  ): { readonly verdict: Verdict.Val | null };
  reusable(access: Access, digest: string): ReviewOutcome | null;
  recordMaintainer(
    access: Access,
    sub: Submission,
    decision: Publication.Decision,
    reason: string | null,
    now: number,
  ): void;
  verdicts(access: Access, galleryId: string): Verdict.Val[];
  status(
    access: Access,
    now: number,
  ): {
    readonly spend: Verdict.Spend;
    readonly agreement: {
      readonly compared: number;
      readonly agreed: number;
      readonly falseApprovals: number;
      readonly falseHolds: number;
    };
  };
}
/** The ops as the Worker has them: a submission waits to be prepared. */
const Unprepared = (await import(
  new URL("../src/publication/publication-ops.ts", import.meta.url).href
)) as PublicationOpsT & {
  prepared(
    access: Access,
    owner: { readonly storyId: string; readonly studioId: string },
    revision: string,
  ): { readonly wanted: boolean; readonly ready: boolean };
  standings(access: Access, storyIds: readonly string[]): Standing[];
};
const PublicationOps = preparedAtOnce(Unprepared as PublicationOpsT);
const VerdictOps = (await import(
  new URL("../src/verdict/verdict-ops.ts", import.meta.url).href
)) as VerdictOpsT;

const STUDIO = "b".repeat(32);
const NOW = Date.parse("2026-12-07T12:00:00Z");

let access: Access;
let made = 0;

beforeEach(() => {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...PublicationSql.migrations,
    ...VerdictSql.migrations,
    ...RankSql.migrations,
  ]);
  access = { context: { sql } };
});

function def(revision: string, storyId: string): Publication.Def {
  return {
    storyId,
    studioId: STUDIO,
    category: "science",
    revision,
    forkedFrom: null,
    license: { id: "by", version: "4.0", credit: "Ada" },
    pictures: false,
    origin: null,
    entry: {
      title: `A story at ${revision}`,
      description: "What it explains.",
      audience: "general",
      beats: 1,
      durationSeconds: 10,
      sources: [],
      narration: ["One line."],
    },
  };
}

/** Submits a story; answers its task's params. */
function submit(revision = `rev${++made}`, storyId = `story-${made}`) {
  const { standing } = PublicationOps.submit(access, def(revision, storyId));
  assert.equal(VerdictOps.request(access, standing, STUDIO, NOW), true);
  const task = VerdictOps.waiting(access, 10).find(
    (t) => t.storyId === storyId,
  )!;
  return { standing, task };
}

function params(task: Verdict.Task): Verdict.TaskParams {
  return {
    storyId: task.storyId,
    galleryId: task.galleryId,
    target: task.target,
    revision: task.revision,
    rerun: task.rerun,
  };
}

const approve: ModelVerdict = {
  recommendation: "approve",
  confidence: "high",
  items: STANDARDS.map((s) => ({
    policy: s.id,
    finding: "clear",
    evidence: [],
    note: "",
  })),
  injection_suspected: false,
  urgent: false,
  author_reason: "",
  maintainer_note: "",
  category_fits: true,
  suggested_category: null,
};

const OUTCOME: ReviewOutcome = {
  ok: true,
  verdict: approve,
  usage: {
    inputTokens: 20_000,
    outputTokens: 4_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  },
  model: "claude-haiku-5-5",
};

function settle(task: Verdict.Task, outcome: ReviewOutcome | null = OUTCOME) {
  const gate = VerdictOps.gate(
    access,
    { studioId: STUDIO, model: "claude-haiku-5-5", rerun: false, dailyCap: 5 },
    NOW,
  );
  assert.ok(gate.go);
  return VerdictOps.settle(
    access,
    {
      params: params(task),
      instanceId: task.instanceId,
      studioId: STUDIO,
      digest: `digest-${task.revision}`,
      model: "claude-haiku-5-5",
      outcome,
      failure: null,
      holds: [],
      reservedMicros: gate.reservedMicros,
      reused: false,
      pictures: 3,
    },
    NOW,
  );
}

void suite("the review agent's records", () => {
  void test("a submission goes to the agent only once its snapshot is kept, and the agent reads none before", () => {
    const d = def("rev-p", "being-prepared");
    const { standing } = Unprepared.submit(access, d);
    assert.equal(VerdictOps.request(access, standing, STUDIO, NOW), false);
    assert.deepEqual(VerdictOps.waiting(access, 10), []);
    const asked: Verdict.TaskParams = {
      storyId: d.storyId,
      galleryId: standing.galleryId,
      target: "story",
      revision: "rev-p",
      rerun: false,
    };
    assert.equal(VerdictOps.begin(access, asked), null, "nothing to read yet");
    assert.deepEqual(Unprepared.prepared(access, d, "rev-p"), {
      wanted: true,
      ready: true,
    });
    const now = Unprepared.standings(access, [d.storyId])[0]!;
    assert.equal(VerdictOps.request(access, now, STUDIO, NOW), true);
    assert.notEqual(VerdictOps.begin(access, asked), null);
  });

  void test("a revision waits once, however often it is asked; a new revision replaces it", () => {
    const { standing, task } = submit("rev-a", "s1");
    assert.equal(task.instanceId, `r-${standing.galleryId}-rev-a`);
    // Asked again before the sweep: the same task, still waiting.
    assert.equal(VerdictOps.request(access, standing, STUDIO, NOW), true);
    VerdictOps.started(access, [task.instanceId], NOW);
    // Asked again after: nothing new to start.
    assert.equal(VerdictOps.request(access, standing, STUDIO, NOW), false);
    assert.deepEqual(VerdictOps.waiting(access, 10), []);
    const again = submit("rev-b", "s1");
    assert.equal(again.task.instanceId, `r-${standing.galleryId}-rev-b`);
  });

  void test("shadow, the default, records and changes nothing", () => {
    const { task } = submit();
    const settled = settle(task);
    assert.equal(settled.verdict?.decision, "approve");
    assert.equal(settled.verdict?.applied, false);
    assert.equal(
      PublicationOps.submission(access, task.galleryId)?.state,
      "in-review",
    );
    assert.deepEqual(VerdictOps.waiting(access, 10), []);
  });

  void test("auto applies, but never to a revision no longer in review", () => {
    VerdictOps.setSettings(access, { mode: "auto" }, NOW);
    const { task } = submit("rev-1", "moving");
    VerdictOps.started(access, [task.instanceId], NOW);
    // The author submits other content while the agent reads the first.
    const fresh = submit("rev-2", "moving");
    const late = settle(task);
    assert.equal(late.verdict?.applied, false);
    assert.equal(
      PublicationOps.submission(access, task.galleryId)?.state,
      "in-review",
    );
    // The old review's end leaves the new one waiting.
    assert.deepEqual(
      VerdictOps.waiting(access, 10).map((t) => t.instanceId),
      [fresh.task.instanceId],
    );
    assert.equal(settle(fresh.task).verdict?.applied, true);
    assert.equal(
      PublicationOps.submission(access, task.galleryId)?.state,
      "published",
    );
  });

  void test("assist holds and declines, and leaves an approval to the maintainer", () => {
    VerdictOps.setSettings(access, { mode: "assist" }, NOW);
    const { task } = submit();
    assert.equal(settle(task).verdict?.applied, false);
    const failing = submit();
    const held = settle(failing.task, null);
    assert.equal(held.verdict?.decision, "hold");
    assert.equal(held.verdict?.applied, true);
    assert.equal(
      PublicationOps.submission(access, failing.task.galleryId)?.state,
      "held",
    );
  });

  void test("the gates: the person's daily cap, and the monthly ceiling, reserved before and settled after", () => {
    const ask = {
      studioId: STUDIO,
      model: "claude-haiku-5-5",
      rerun: false,
      dailyCap: 2,
    };
    assert.ok(VerdictOps.gate(access, ask, NOW).go);
    assert.ok(VerdictOps.gate(access, ask, NOW).go);
    // Past the cap: when the person's next day begins, to wait for.
    assert.deepEqual(VerdictOps.gate(access, ask, NOW), {
      go: false,
      why: "daily-cap",
      retryAt: Date.parse("2026-12-08T00:00:00Z"),
      at: NOW,
    });
    assert.ok(
      VerdictOps.gate(access, ask, Date.parse("2026-12-08T00:00:00Z")).go,
    );
    // The maintainer's rerun isn't the person's.
    assert.ok(VerdictOps.gate(access, { ...ask, rerun: true }, NOW).go);
    VerdictOps.setSettings(access, { ceilingMicros: 100_000 }, NOW);
    assert.deepEqual(
      VerdictOps.gate(access, { ...ask, studioId: "c".repeat(32) }, NOW),
      { go: false, why: "ceiling" },
    );
    assert.deepEqual(
      VerdictOps.gate(
        access,
        { ...ask, model: "gpt-5", studioId: "d".repeat(32) },
        NOW,
      ),
      { go: false, why: "unpriced" },
    );
  });

  void test("room for a series' stories: the cap, less the day's reviews and those begun; none needed where the agent doesn't run", () => {
    const ask = {
      studioId: STUDIO,
      running: true,
      dailyCap: 4,
      dayMs: 60_000,
    };
    assert.deepEqual(VerdictOps.room(access, ask, NOW), {
      room: 4,
      retryAt: null,
      perDay: 4,
    });
    // One waiting for the agent, one still being prepared: both begun.
    submit();
    Unprepared.submit(access, def("rev-unprepared", "being-prepared"));
    assert.equal(VerdictOps.room(access, ask, NOW).room, 2);
    // Two counted today: none left, and while two are begun, it asks
    // again within minutes, or as the day turns if sooner.
    const gate = { studioId: STUDIO, model: "claude-haiku-5-5", rerun: false };
    assert.ok(
      VerdictOps.gate(access, { ...gate, dailyCap: 4, dayMs: 60_000 }, NOW).go,
    );
    assert.ok(
      VerdictOps.gate(access, { ...gate, dailyCap: 4, dayMs: 60_000 }, NOW).go,
    );
    const full = VerdictOps.room(access, ask, NOW);
    assert.equal(full.room, 0);
    assert.equal(full.retryAt, (Math.floor(NOW / 60_000) + 1) * 60_000);
    // The next day's reviews are counted afresh.
    assert.equal(VerdictOps.room(access, ask, NOW + 60_000).room, 2);
    // A UTC day: past the cap with nothing begun, it asks as the day turns.
    const other = { ...ask, studioId: "f".repeat(32), dayMs: undefined };
    for (let i = 0; i < 4; i++) {
      VerdictOps.gate(
        access,
        { ...gate, studioId: other.studioId, dailyCap: 4 },
        NOW,
      );
    }
    assert.deepEqual(VerdictOps.room(access, other, NOW), {
      room: 0,
      retryAt: Date.parse("2026-12-08T00:00:00Z"),
      perDay: 4,
    });
    // No agent, or mode off: no limit.
    assert.equal(
      VerdictOps.room(access, { ...ask, running: false }, NOW).room,
      null,
    );
    VerdictOps.setSettings(access, { mode: "off" }, NOW);
    assert.equal(VerdictOps.room(access, ask, NOW).room, null);
  });

  void test("a review waiting past the cap takes one of the next day's reviews, not two, and none once it ends", () => {
    const dayMs = 60_000;
    const ask = { studioId: STUDIO, running: true, dailyCap: 2, dayMs };
    const gateAt = (now: number) =>
      VerdictOps.gate(
        access,
        {
          studioId: STUDIO,
          model: "claude-haiku-5-5",
          rerun: false,
          dailyCap: 2,
          dayMs,
        },
        now,
      );
    const end = (task: Verdict.Task, reservedMicros: number, now: number) =>
      VerdictOps.settle(
        access,
        {
          params: params(task),
          instanceId: task.instanceId,
          studioId: STUDIO,
          digest: null,
          model: "claude-haiku-5-5",
          outcome: OUTCOME,
          failure: null,
          holds: [],
          reservedMicros,
          reused: false,
          pictures: 0,
        },
        now,
      );
    const [a, b, c, d] = [submit(), submit(), submit(), submit()];
    VerdictOps.started(
      access,
      [a, b, c, d].map((x) => x.task.instanceId),
      NOW,
    );
    // Two reviewed today; the third and fourth wait for the next day.
    for (const x of [a, b]) {
      const g = gateAt(NOW);
      assert.ok(g.go);
      end(x.task, g.reservedMicros, NOW);
    }
    const tomorrow = NOW + dayMs;
    assert.deepEqual(gateAt(NOW), {
      go: false,
      why: "daily-cap",
      retryAt: tomorrow,
      at: NOW,
    });
    assert.equal(VerdictOps.room(access, ask, NOW).room, 0);
    // The fourth is withdrawn while it waits; waking, its review ends.
    VerdictOps.ended(access, d.task.storyId, d.task.instanceId);
    // The next day, the one still waiting takes one of its two reviews.
    assert.equal(VerdictOps.room(access, ask, tomorrow).room, 1);
    const g = gateAt(tomorrow);
    assert.ok(g.go);
    end(c.task, g.reservedMicros, tomorrow);
    assert.equal(VerdictOps.room(access, ask, tomorrow).room, 1);
    // Ending names its own review: a newer one of the story stays.
    const again = submit("rev-again", a.task.storyId);
    VerdictOps.ended(access, a.task.storyId, a.task.instanceId);
    assert.equal(VerdictOps.room(access, ask, tomorrow).room, 0);
    assert.deepEqual(
      VerdictOps.waiting(access, 10).map((t) => t.instanceId),
      [again.task.instanceId],
    );
  });

  void test("spend settles to what was used, and an unchanged story's verdict is reused", () => {
    const { task } = submit();
    settle(task);
    const status = VerdictOps.status(access, NOW);
    assert.equal(status.spend.reservedMicros, 0);
    assert.equal(status.spend.spentMicros, 2000 + 2000);
    assert.equal(status.spend.reviews, 1);
    const reused = VerdictOps.reusable(access, `digest-${task.revision}`);
    assert.equal(reused?.ok, true);
    assert.equal(VerdictOps.reusable(access, "another"), null);
  });

  void test("the maintainer's decision is kept beside the agent's, and counted for agreement", () => {
    const { task } = submit();
    settle(task, null);
    const decided = PublicationOps.decide(
      access,
      task.galleryId,
      "approve",
      null,
    );
    assert.ok(decided.ok);
    VerdictOps.recordMaintainer(
      access,
      decided.submission,
      "approve",
      null,
      NOW,
    );
    assert.deepEqual(
      VerdictOps.verdicts(access, task.galleryId).map(
        (v) => `${v.source} ${v.decision}`,
      ),
      ["maintainer approve", "agent hold"],
    );
    const a = VerdictOps.status(access, NOW + 1).agreement;
    assert.deepEqual(a, {
      compared: 1,
      agreed: 0,
      falseApprovals: 0,
      falseHolds: 1,
    });
  });

  void test("off: nothing waits", () => {
    VerdictOps.setSettings(access, { mode: "off" }, NOW);
    const { standing } = PublicationOps.submit(access, def("x", "off-story"));
    assert.equal(VerdictOps.request(access, standing, STUDIO, NOW), false);
  });
});
