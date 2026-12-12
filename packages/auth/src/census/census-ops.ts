/**
 * vizmode-auth's census (census.ts): what a person's object counts of
 * itself, and the totals the DirectoryDomain answers the maintainer.
 *
 * A personal account counts once, under how it signs in, on the day it
 * was made, from the moment it is made to the moment it is deleted.
 * Work accounts are not counted here: the directory's own index of them
 * (Member) already holds each, and is exact. What a person used counts
 * by month and kind, and stays counted after their account is deleted,
 * as the month's total, which names no one.
 */

import type { Env } from "../cloudflare.ts";
import * as DirectorySql from "../directory/directory-sql.ts";
import type * as Person from "../person/person.ts";
import { isWork } from "../person/person.ts";
import * as UsageSql from "../usage/usage-sql.ts";
import type { Activity, Count, PeopleCensus, Visited } from "./census.ts";
import {
  dayOf,
  monthBefore,
  monthOf,
  windowStart,
  windowStartMs,
} from "./census.ts";
import * as CensusSql from "./census-sql.ts";

const ACCOUNT = "account.";
const USAGE = "usage.";

/**
 * What a person's object holds, as the census counts it: their usage,
 * and their account while it is here (not `gone`) and personal.
 */
export function personCounts(
  sql: SqlStorage,
  person: Person.Val | undefined,
  gone: boolean,
): Count[] {
  const counts: Count[] = UsageSql.selectAllMonths(sql).map((u) => ({
    name: `${USAGE}${u.kind}`,
    period: u.month,
    count: u.amount,
  }));
  if (person !== undefined && !gone && !isWork(person)) {
    counts.push({
      name: `${ACCOUNT}${person.provider}`,
      period: dayOf(person.createdAt),
      count: 1,
    });
  }
  return counts;
}

/** The most objects one backfill or activity call visits. */
export const VISIT_BATCH = 100;

/** A Durable Object's id, as Cloudflare's API lists a namespace's objects. */
const OBJECT_ID = /^[0-9a-f]{64}$/;

/** The objects a call names, checked: at most VISIT_BATCH ids. */
export function objectsOf(objects: unknown): string[] {
  if (
    !Array.isArray(objects) ||
    objects.length > VISIT_BATCH ||
    !objects.every((o) => typeof o === "string" && OBJECT_ID.test(o))
  ) {
    throw new Error(`objects: at most ${VISIT_BATCH} PersonDomain object ids`);
  }
  return objects as string[];
}

/**
 * The backfill's batch: each person's object tells the census what it
 * lacks (PersonDomain's census). Answers counts alone, and each failure's
 * reason without the object it was.
 */
export async function visitPeople(
  env: Pick<Env, "PersonDomain">,
  objects: unknown,
): Promise<Visited> {
  const ids = objectsOf(objects);
  let changed = 0;
  const errors: string[] = [];
  for (const id of ids) {
    try {
      const told = await env.PersonDomain.get(
        env.PersonDomain.idFromString(id),
      ).census();
      if (told.changed > 0) {
        changed++;
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { asked: ids.length, changed, failed: errors.length, errors };
}

/** How many of these objects hold a person, and how many were active since. */
export async function activity(
  env: Pick<Env, "PersonDomain">,
  objects: unknown,
  since: number,
): Promise<Activity> {
  const ids = objectsOf(objects);
  let people = 0;
  let active = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      const was = await env.PersonDomain.get(
        env.PersonDomain.idFromString(id),
      ).activeSince(since);
      if (was !== null) {
        people++;
        active += was ? 1 : 0;
      }
    } catch {
      failed++;
    }
  }
  return { people, active, failed };
}

/** The totals, as the DirectoryDomain keeps them, at `now`. */
export function peopleCensus(sql: SqlStorage, now: number): PeopleCensus {
  const week = DirectorySql.countMembers(sql, windowStartMs(now, 7));
  const month = DirectorySql.countMembers(sql, windowStartMs(now, 30));
  return {
    personal: CensusSql.selectTotals(sql, ACCOUNT),
    personalNew7: CensusSql.sumFrom(sql, ACCOUNT, windowStart(now, 7)),
    personalNew30: CensusSql.sumFrom(sql, ACCOUNT, windowStart(now, 30)),
    work: week.members,
    workNew7: week.recent,
    workNew30: month.recent,
    organizations: week.issuers,
    registered: DirectorySql.countListings(sql),
    months: [monthOf(now), monthBefore(now)].map((m) => ({
      month: m,
      used: CensusSql.selectPeriod(sql, USAGE, m),
    })),
    backfilledAt: CensusSql.selectBackfilled(sql, "people"),
  };
}
