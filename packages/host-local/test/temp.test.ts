/**
 * Tests leave nothing in the temporary directory (#184): every folder
 * they, the benches and the scripts make is made by temp.ts, and goes
 * when its process ends, after a failure or a signal too; and
 * with-temp.ts, which `pnpm test` and `pnpm e2e` run under, takes
 * whatever is left with the run's own folder.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tempDir } from "./temp.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const packages = path.join(here, "..", "..");
const temp = path.join(here, "temp.ts");
const withTemp = path.join(here, "with-temp.ts");

/**
 * The files that may name the temporary directory themselves, and why.
 * Every other one makes its folders with temp.ts.
 */
const ALLOWED: Record<string, string> = {
  "host-local/test/temp.ts": "the helper",
  "host-local/test/with-temp.ts": "the run's own folder",
  "host-local/test/temp.test.ts": "this test",
  "host-local/test/fixtures/escape-probe.ts":
    "an engine's attempt to write there, which must be refused",
  "mcp/scripts/drive.ts": "a page the person opens, kept",
  "mcp/scripts/review.ts": "frames and a page the person opens, kept",
};

const MAKES_TEMP = /\bmkdtemp(Sync)?\(|\btmpdir\(\)|env\.TMPDIR|\["TMPDIR"\]/;

async function sources(): Promise<string[]> {
  const found: string[] = [];
  for (const pkg of await fs.readdir(packages)) {
    for (const dir of ["test", "e2e", "scripts"]) {
      const root = path.join(packages, pkg, dir);
      const names = await fs
        .readdir(root, { recursive: true })
        .catch(() => [] as string[]);
      for (const name of names) {
        if (/\.ts$/.test(name) && !name.includes("node_modules")) {
          found.push(path.join(pkg, dir, name));
        }
      }
    }
  }
  return found;
}

/** Whether a path exists. */
async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(
    () => true,
    () => false,
  );
}

/**
 * How long a child process may take to end and close its output. Generous,
 * because a loaded computer starts Node slowly: the bound is there to turn
 * a hang into a failure, not to time anything.
 */
const CHILD_MS = 60_000;

/**
 * The process groups of the children not yet closed. Each child leads a
 * group, so a hung one is killed with whatever it started, and none
 * outlives this file.
 */
const groups = new Set<number>();
process.on("exit", () => {
  for (const group of groups) {
    killGroup(group);
  }
});

function killGroup(group: number): void {
  try {
    process.kill(-group, "SIGKILL");
  } catch {
    // Gone already.
  }
}

/** A child's arguments as a failure names them: files by name, scripts elided. */
function named(args: string[]): string {
  return args
    .map((a, i) =>
      args[i - 1] === "-e" || args[i - 1] === "--import"
        ? "<script>"
        : path.isAbsolute(a)
          ? path.basename(a)
          : a,
    )
    .join(" ");
}

/**
 * Runs a module in a new Node process; answers what it printed and how it
 * ended. A process that has not ended and closed its output within
 * {@link CHILD_MS} is killed with everything it started, and the test fails
 * naming what it waited for.
 */
function node(
  args: string[],
  o: {
    env?: NodeJS.ProcessEnv;
    /** Sent once the process prints its first line. */
    signal?: NodeJS.Signals;
  } = {},
): Promise<{
  out: string;
  err: string;
  code: number | null;
  signal: NodeJS.Signals | null;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      env: o.env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    const group = child.pid;
    if (group !== undefined) {
      groups.add(group);
    }
    let out = "";
    let err = "";
    let ended: string | undefined;
    child.stdout.on("data", (chunk: Buffer) => {
      const first = out === "";
      out += chunk.toString();
      if (first && o.signal !== undefined) {
        child.kill(o.signal);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      err += chunk.toString();
      process.stderr.write(chunk);
    });
    child.on("exit", (code, signal) => {
      ended = signal ?? `code ${code}`;
    });
    const timer = setTimeout(() => {
      if (group !== undefined) {
        killGroup(group);
        groups.delete(group);
      }
      const sent =
        o.signal === undefined ? "" : `, sent ${o.signal} at its first output,`;
      reject(
        new Error(
          `node ${named(args)}${sent} did not end and close its output within ${CHILD_MS / 1000} s: ` +
            (ended === undefined
              ? "it was still running"
              : `it ended (${ended}), but a process it started still held its output`) +
            `. It printed: ${JSON.stringify(out)}`,
        ),
      );
    }, CHILD_MS);
    const settle = () => {
      clearTimeout(timer);
      if (group !== undefined) {
        groups.delete(group);
      }
    };
    child.on("error", (e) => {
      settle();
      reject(e);
    });
    child.on("close", (code, signal) => {
      settle();
      resolve({ out, err, code, signal });
    });
  });
}

void suite("temporary folders", () => {
  void test("tests, benches and scripts make their temporary folders with temp.ts", async () => {
    const offenders: string[] = [];
    for (const file of await sources()) {
      if (file in ALLOWED) {
        continue;
      }
      const text = await fs.readFile(path.join(packages, file), "utf8");
      text.split("\n").forEach((line, i) => {
        if (MAKES_TEMP.test(line)) {
          offenders.push(`${file}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    assert.deepEqual(
      offenders,
      [],
      "make temporary folders with tempDir (host-local/test/temp.ts)",
    );
    for (const file of Object.keys(ALLOWED)) {
      assert.ok(await exists(path.join(packages, file)), `${file} is gone`);
    }
  });

  void test("a home made in a suite's before hook lasts through its tests, and goes with the file", async () => {
    const dir = await tempDir("vizmode-temp-fixture-");
    const file = path.join(dir, "home.test.mjs");
    await fs.writeFile(
      file,
      `
        import assert from "node:assert/strict";
        import fs from "node:fs";
        import { before, suite, test } from "node:test";
        import { tempDir } from ${JSON.stringify(pathToFileURL(temp).href)};
        suite("a suite with a home", () => {
          let home;
          before(async () => {
            home = await tempDir("vizmode-temp-test-");
            fs.writeFileSync(home + "/x", "x");
            console.log("home " + home);
          });
          test("one", () => assert.ok(fs.existsSync(home + "/x")));
          test("two", () => assert.ok(fs.existsSync(home + "/x")));
        });
      `,
    );
    // Run as a file of its own, not as a part of this run.
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const r = await node([file], { env });
    assert.equal(r.code, 0, r.out);
    const home = /^home (\S+)$/m.exec(r.out)?.[1];
    assert.ok(home !== undefined, r.out);
    assert.equal(await exists(home), false, `${home} was left`);
  });

  const script = (end: string) => `
    const { tempDir } = await import(${JSON.stringify(temp)});
    const fs = await import("node:fs");
    const dir = await tempDir("vizmode-temp-test-");
    fs.writeFileSync(dir + "/x", "x");
    console.log(dir);
    ${end}
  `;

  for (const [how, end, signal] of [
    ["ends", "", undefined],
    ["throws", "throw new Error('failed');", undefined],
    ["is interrupted", "setInterval(() => {}, 1000);", "SIGINT"],
    ["is terminated", "setInterval(() => {}, 1000);", "SIGTERM"],
  ] as const) {
    void test(`a process's folder goes when the process ${how}`, async () => {
      const r = await node(
        ["--input-type=module", "-e", script(end)],
        signal === undefined ? {} : { signal },
      );
      const dir = r.out.trim();
      // It said where, and nothing else: no test report.
      assert.match(dir, /^\/\S+\/vizmode-temp-test-\w+$/);
      assert.equal(await exists(dir), false, `${dir} was left`);
      // It ends as it would have without temp.ts.
      assert.equal(r.signal, signal ?? null);
      assert.equal(r.code, signal !== undefined ? null : end === "" ? 0 : 1);
    });
  }

  void test("with-temp.ts gives a run a folder of its own, removes it, and ends as the run did", async () => {
    const base = await tempDir("vizmode-temp-base-");
    const env = { ...process.env, TMPDIR: base };
    const r = await node(
      [
        withTemp,
        "--input-type=module",
        "-e",
        `
          const os = await import("node:os");
          const fs = await import("node:fs");
          fs.mkdirSync(os.tmpdir() + "/vizmode-forgotten-home");
          console.log(os.tmpdir(), process.env.MAC_CHROMIUM_TMPDIR);
          process.exitCode = 3;
        `,
      ],
      { env },
    );
    const [dir, chrome] = r.out.trim().split(" ");
    assert.equal(chrome, dir);
    assert.equal(path.dirname(dir!), base);
    assert.match(path.basename(dir!), /^vizmode-run-\d+-/);
    assert.equal(r.code, 3);
    assert.deepEqual(await fs.readdir(base), []);
  });

  /**
   * Preloaded into with-temp.ts, holds it for a second as soon as it has
   * started the run, as a loaded computer may: the run prints, and the
   * signal comes, while with-temp.ts is between the two.
   */
  const stall = `data:text/javascript,${encodeURIComponent(`
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    const spawn = cp.spawn;
    cp.spawn = (...args) => {
      const child = spawn(...args);
      const until = Date.now() + 1000;
      while (Date.now() < until) {}
      return child;
    };
    syncBuiltinESMExports();
  `)}`;

  for (const [when, preload] of [
    ["", []],
    [" that comes as it starts the run", ["--import", stall]],
  ] as const) {
    void test(`with-temp.ts passes a signal${when} on and still removes the folder`, async () => {
      const base = await tempDir("vizmode-temp-base-");
      const r = await node(
        [
          ...preload,
          withTemp,
          "--input-type=module",
          "-e",
          `console.log((await import("node:os")).tmpdir()); setInterval(() => {}, 1000);`,
        ],
        { env: { ...process.env, TMPDIR: base }, signal: "SIGTERM" },
      );
      assert.equal(r.signal, "SIGTERM");
      assert.deepEqual(await fs.readdir(base), []);
    });
  }

  void test("with-temp.ts removes the folder a killed run left, and not a running one's", async () => {
    const base = await tempDir("vizmode-temp-base-");
    // A process that has ended, its number not yet used again.
    const gone = (await node(["-e", "console.log(process.pid)"])).out.trim();
    await fs.mkdir(path.join(base, `vizmode-run-${gone}-abcdef`));
    const running = `vizmode-run-${process.pid}-abcdef`;
    await fs.mkdir(path.join(base, running));
    await fs.mkdir(path.join(base, "something-else"));
    const r = await node([withTemp, "-e", ""], {
      env: { ...process.env, TMPDIR: base },
    });
    assert.equal(r.err, "");
    assert.deepEqual((await fs.readdir(base)).sort(), [
      "something-else",
      running,
    ]);
  });
});
