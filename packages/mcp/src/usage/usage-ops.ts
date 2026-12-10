/**
 * A story's costly work, metered in its person's object in vizmode-auth
 * (its usage/ and credits/): admitted there once, before the work, and
 * reported after it, in batches, never as a round trip in the way of
 * what the person is waiting for.
 *
 * What the story did is kept in its own storage first (usage-sql.ts),
 * numbered, and sent when the work is over; a report that fails is
 * sent again by the story's alarm, and one that arrives twice counts
 * once. Voice is counted exactly where speech is made (core's #speak,
 * through the SpeechMeter here): the characters of each line voiced,
 * against the hold its admission made.
 *
 * Only a person's studio is metered. The maintainer's curated studio
 * (review-ops.ts) is not a person, and its imports make no speech.
 */

import type {
  Admission,
  MeteredKind,
  Refusal,
  Work,
} from "@vizmode/auth/usage";
import type { SpeechGrant, SpeechMeter } from "@vizmode/core/hosted";
import * as NarrationOps from "../narration/narration-ops.ts";
import type * as Story from "../story/story.ts";
import * as UsageSql from "./usage-sql.ts";
import { voiceNote } from "./usage-text.ts";

interface UsageContextAccess {
  readonly context: Story.Context;
}

/**
 * Whether a studio is a person's: its id is a person id, as
 * vizmode-auth makes them, 32 hex digits.
 */
export function isPerson(studioId: string): boolean {
  return /^[0-9a-f]{32}$/.test(studioId);
}

/** How long a report that failed waits before the alarm sends it again. */
const RETRY_MS = 60_000;

/** The most entries one report carries. */
const BATCH = 200;

/** The person whose usage the story's work is, or null if none's. */
export function personOf(context: Story.Context): string | null {
  return isPerson(context.entity.studioId) ? context.entity.studioId : null;
}

/**
 * How much of some work the story's person may do now, asked once
 * before it. Work in a studio that is no person's is all admitted.
 */
export async function admit(
  access: UsageContextAccess,
  work: Work,
): Promise<Admission> {
  const { context } = access;
  const personId = personOf(context);
  if (personId === null) {
    return { granted: work.amount, hold: null, refusal: null };
  }
  const answer = await context.env.AUTH.admitWork(personId, work);
  // An object an RPC returns holds its call open until it is disposed,
  // which in an object that stays in memory would keep it from ever
  // being evicted; a copy is kept instead.
  try {
    return {
      granted: answer.granted,
      hold: answer.hold,
      refusal: answer.refusal === null ? null : { ...answer.refusal },
      ...(answer.left === undefined ? {} : { left: { ...answer.left } }),
    };
  } finally {
    (answer as Partial<Disposable>)[Symbol.dispose]?.();
  }
}

/** Keeps a note of work done, to report; nothing for a deleted story. */
export function record(
  access: UsageContextAccess,
  kind: MeteredKind,
  amount: number,
  hold: string | null = null,
  release = false,
): void {
  const { context } = access;
  if (context.deleted || personOf(context) === null) {
    return;
  }
  UsageSql.appendEntry(context.sql, context.entity, {
    kind,
    amount,
    at: Date.now(),
    hold,
    release,
  });
}

const flushing = new WeakMap<Story.Context, Promise<void>>();

/**
 * Reports what the story did and has not reported, in batches, and
 * forgets what the person's object applied. One report at a time: a
 * second asker waits for the first, then sends what came after.
 */
export function flush(access: UsageContextAccess): Promise<void> {
  const { context } = access;
  const before = flushing.get(context) ?? Promise.resolve();
  const run = before
    .catch(() => undefined)
    .then(() => send(access))
    .finally(() => {
      if (flushing.get(context) === run) {
        flushing.delete(context);
      }
    });
  flushing.set(context, run);
  return run;
}

async function send(access: UsageContextAccess): Promise<void> {
  const { context } = access;
  const personId = personOf(context);
  if (personId === null) {
    return;
  }
  for (;;) {
    const entries = UsageSql.selectEntries(context.sql, context.entity, BATCH);
    if (entries.length === 0) {
      return;
    }
    const applied = await context.env.AUTH.reportUsage(personId, {
      source: context.entity.storyId,
      entries,
    });
    if (context.deleted) {
      return;
    }
    UsageSql.deleteThrough(context.sql, context.entity, applied);
    if (applied < entries.at(-1)!.seq) {
      return;
    }
  }
}

/**
 * Reports soon, without anyone waiting on it; a report that fails is
 * sent again from the story's alarm (story-domain.ts).
 */
export function flushSoon(access: UsageContextAccess): void {
  const { context } = access;
  flush(access).catch(async (err: unknown) => {
    console.error(
      `vizmode usage ${context.entity.storyId}: a report failed`,
      err,
    );
    if (context.deleted) {
      return;
    }
    if ((await context.storage.getAlarm()) === null) {
      await context.storage.setAlarm(Date.now() + RETRY_MS);
    }
  });
}

/** The story's meter, and the refusal its readout line says. */
export interface StoryMeter extends SpeechMeter {
  /** The latest admission's refusal, while it still stands. */
  refusal(): Refusal | undefined;
}

/**
 * How long a refusal until next month holds voice back in the story
 * before it asks again, as opening or playing it does: minutes bought
 * may let it voice before then.
 */
export const RECHECK_MS = 5 * 60 * 1000;

/**
 * A pause that ends within this is waited out by the story's alarm,
 * which then voices the lines it left with captions (narration-ops.ts);
 * a longer one, by opening or playing the story after it.
 */
export const HEAL_WITHIN_MS = 60 * 60 * 1000;

/**
 * The meter core's session admits a beat's new speech through: one
 * admission per beat, the characters of each line voiced kept as they
 * are, and the hold released once the beat's speech is over, when the
 * whole is reported. `site` is where the user can buy minutes.
 *
 * A refusal holds new lines back with captions while it stands: until
 * the hour's limit has room, when the story's alarm voices them; or,
 * for minutes, until it is asked again, after RECHECK_MS, as the story
 * is opened or played (core's revoice).
 */
export function speechMeter(
  access: UsageContextAccess,
  site: string,
): StoryMeter {
  let latest: { refusal: Refusal; at: number } | undefined;
  // What the latest admission left, and when.
  let left: { month: number; hour: number; at: number } | undefined;
  // What the readout last said of voice, so it is said once.
  let told: string | undefined;
  const standing = (): Refusal | undefined => {
    if (latest === undefined) {
      return undefined;
    }
    const now = Date.now();
    const r = latest.refusal;
    const until =
      r.reason === "rate" ? r.until : Math.min(r.until, latest.at + RECHECK_MS);
    return until > now ? r : undefined;
  };
  return {
    async admit(characters: number): Promise<SpeechGrant> {
      const admitted = await admit(access, {
        kind: "voice",
        amount: characters,
      });
      const now = Date.now();
      latest =
        admitted.refusal === null
          ? undefined
          : { refusal: admitted.refusal, at: now };
      const until = admitted.refusal?.until;
      if (until !== undefined && until - now <= HEAL_WITHIN_MS) {
        // The lines it leaves with captions are voiced once it ends.
        NarrationOps.later(
          { context: access.context },
          now,
          Math.max(0, until - now) + 1000,
        ).catch((err: unknown) => console.error(err));
      }
      left =
        admitted.left === undefined
          ? undefined
          : { ...admitted.left, at: Date.now() };
      const hold = admitted.hold;
      return {
        characters: admitted.granted,
        voiced: (n) => record(access, "voice", n, hold),
        done: () => {
          if (hold !== null) {
            record(access, "voice", 0, hold, true);
            flushSoon(access);
          }
        },
      };
    },
    note() {
      const now = Date.now();
      const said = voiceNote(told, standing(), left, site, now);
      told = said.told;
      return said.text;
    },
    paused: () => standing() !== undefined,
    refusal: standing,
  };
}

export type { UsageContextAccess as ContextAccess };
