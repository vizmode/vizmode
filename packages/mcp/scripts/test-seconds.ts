/**
 * How long each test file took, for test-shard.ts's table of seconds.
 *
 * As a reporter of `node --test`, which test-shard.ts adds beside the
 * usual one, it ends a run with a line for each file of 2 s or more:
 * `took 125 s packages/scene/test/species.test.ts`. A file's time is
 * that of its outermost tests and suites added up, with the share's
 * other files beside it.
 *
 * As a script it reads a CI run's log and prints the table those lines
 * make, longest first, to put in test-shard.ts:
 * `gh run view <run> --log | node packages/mcp/scripts/test-seconds.ts`.
 * The drawings' files run on both of CI's kinds of machine, and count
 * for the longer.
 */

import path from "node:path";
import type { TestEvent } from "node:test/reporters";

const ROOT = path.resolve(import.meta.dirname, "../../..");

/** The shortest time worth a line: a file under it counts as a light one. */
const LEAST = 2;

/** Each file's seconds, longest first, whole, from `LEAST` up. */
function ranked(seconds: ReadonlyMap<string, number>): [string, number][] {
  return [...seconds]
    .map(([f, s]): [string, number] => [f, Math.round(s)])
    .filter(([, s]) => s >= LEAST)
    .sort(([a, s], [b, t]) => t - s || (a < b ? -1 : 1));
}

/** The seconds a log's `took` lines give each file, the longer of two. */
export function tookIn(log: string): [string, number][] {
  const seconds = new Map<string, number>();
  for (const m of log.matchAll(/\btook (\d+) s (packages\/\S+\.test\.ts)/g)) {
    seconds.set(m[2]!, Math.max(seconds.get(m[2]!) ?? 0, Number(m[1])));
  }
  return ranked(seconds);
}

export default async function* took(
  events: AsyncIterable<TestEvent>,
): AsyncGenerator<string> {
  const seconds = new Map<string, number>();
  for await (const { type, data } of events) {
    if (
      (type === "test:pass" || type === "test:fail") &&
      data.nesting === 0 &&
      (data.entryFile ?? data.file) !== undefined
    ) {
      // The file run, not one it calls, as cell-labels-1.test.ts does.
      const file = path
        .relative(ROOT, (data.entryFile ?? data.file)!)
        .split(path.sep)
        .join("/");
      const s = data.details.duration_ms / 1000;
      seconds.set(file, (seconds.get(file) ?? 0) + s);
    }
  }
  for (const [file, s] of ranked(seconds)) {
    yield `took ${s} s ${file}\n`;
  }
}

if (import.meta.main) {
  let log = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    log += chunk as string;
  }
  process.stdout.write(
    tookIn(log)
      .map(([f, s]) => `  "${f}": ${s},\n`)
      .join(""),
  );
}
