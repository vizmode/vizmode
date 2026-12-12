import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { promisify } from "node:util";
import { findFfmpeg } from "../src/video.ts";
import { tempDir } from "./temp.ts";

const exec = promisify(execFile);
/**
 * How long a command may run. With the machine loaded to 60–200, the
 * commands here took 2 to 7 s each, and the suite 51 to 90 s
 * (notebooks/ci.md, 2026-12-11).
 */
const COMMAND_MS = 60_000;
/**
 * Runs a command, ended after a minute: one that hangs fails its test,
 * saying so, rather than holding the whole run.
 */
const run = (
  file: string,
  args: readonly string[],
  o: { readonly env?: NodeJS.ProcessEnv; readonly cwd?: string } = {},
): Promise<{ stdout: string; stderr: string }> =>
  exec(file, args, { ...o, encoding: "utf8", timeout: COMMAND_MS });
/**
 * A test's bound: as long as the commands it runs may take. A budget
 * for the whole suite ran out on a loaded machine with nothing hung,
 * cancelling the tests still to come (#210).
 */
const runs = (commands: number) => ({ timeout: commands * COMMAND_MS });
const cli = new URL("../src/cli.ts", import.meta.url).pathname;

void suite("the vizmode command", () => {
  void test(
    "beat --draft, frame and film write nothing where they run unless asked",
    runs(5),
    async () => {
      const home = await tempDir("vizmode-cli-");
      const cwd = await tempDir("vizmode-cwd-");
      const beat = path.join(home, "beat.json");
      await fs.writeFile(
        beat,
        JSON.stringify({
          script: [
            { say: "A dot." },
            { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
          ],
        }),
      );
      const vizmode = async (...args: string[]) =>
        (
          await run(process.execPath, [cli, ...args, "-s", "t"], {
            cwd,
            env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
          })
        ).stdout;
      const printed = (out: string): string => {
        const match = /(\/\S+\.png)/.exec(out);
        assert.ok(match !== null, `no path in ${out}`);
        return match[1]!;
      };
      const drafted = await vizmode("beat", "--draft", beat);
      const checked = printed(drafted);
      // The draft is kept with the story, so the next command commits it
      // by its id alone.
      const id = /^kept as draft (d[0-9a-f]{6}): /m.exec(drafted)?.[1];
      assert.ok(id !== undefined, drafted);
      assert.match(
        await vizmode("beat", JSON.stringify({ commit: id })),
        new RegExp(`^ok: committed b1, draft ${id} in \\d+ ms$`, "m"),
      );
      const framed = printed(await vizmode("frame"));
      const filmed = printed(await vizmode("film", "--frames", "2"));
      for (const file of [checked, framed, filmed]) {
        assert.ok((await fs.stat(file)).size > 0, `${file} was written`);
        assert.ok(!file.startsWith(cwd));
      }
      assert.deepEqual(await fs.readdir(cwd), []);
      // -o still writes where it says.
      const asked = path.join(cwd, "end.png");
      assert.equal(
        printed(
          await vizmode(
            "beat",
            "--draft",
            beat,
            "--replace",
            "b1",
            "-o",
            asked,
          ),
        ),
        asked,
      );
      assert.deepEqual(await fs.readdir(cwd), ["end.png"]);
      // What the commands made in temporary folders of their own.
      for (const dir of [checked, framed, filmed].map(path.dirname)) {
        await fs.rm(dir, { recursive: true });
      }
    },
  );

  void test(
    "VizMode's home is its user's alone, even one made open before",
    runs(1),
    async () => {
      const home = await tempDir("vizmode-cli-");
      // As the default umask made ~/.vizmode: open to every user.
      await fs.chmod(home, 0o755);
      await run(
        process.execPath,
        [
          cli,
          "beat",
          JSON.stringify({ script: [{ say: "A private line." }] }),
          "-s",
          "p",
        ],
        { env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" } },
      );
      assert.ok(
        (await fs.stat(path.join(home, "sessions", "p", "session.json"))).size >
          0,
      );
      assert.equal((await fs.stat(home)).mode & 0o777, 0o700);
    },
  );

  void test(
    "a change set says what it did, not a beat it never committed",
    runs(4),
    async () => {
      const home = await tempDir("vizmode-cli-");
      const vizmode = async (input: unknown) =>
        (
          await run(
            process.execPath,
            [cli, "beat", JSON.stringify(input), "-s", "c"],
            {
              env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
            },
          )
        ).stdout.split("\n")[0] ?? "";
      const dot = (say: string) => ({
        script: [{ say }, { add: { id: "d", use: "Dot" } }],
      });
      assert.match(await vizmode(dot("One.")), /^ok: committed b1 in \d+ ms$/);
      assert.match(
        await vizmode({ script: [{ say: "Two." }] }),
        /^ok: committed b2 in/,
      );
      // A story alone, and a removal, write no beat: they were answered
      // "committed b2" and, before any beat, "committed  in".
      const story = await vizmode({ story: { description: "Dots." } });
      assert.doesNotMatch(story, /committed b2/);
      assert.match(story, /^ok: .*story.* in \d+ ms$/);
      const removed = await vizmode({ remove: "b2" });
      assert.match(removed, /^ok: removed b2.* in \d+ ms$/);
    },
  );

  void test("the command ends as its work does, never by process.exit", async () => {
    // Exiting while V8 still compiles on its background threads could
    // wait on them for good (notebooks/ci.md, 2026-12-09): a refused
    // command hung until the test killed it.
    const source = await fs.readFile(cli, "utf8");
    assert.doesNotMatch(source, /process\.(exit|reallyExit)\(/);
  });

  void test(
    "delete takes a session's folder, whole, only with --yes, and nothing else",
    runs(10),
    async () => {
      const home = await tempDir("vizmode-cli-");
      const beat = path.join(home, "beat.json");
      await fs.writeFile(
        beat,
        JSON.stringify({
          story: { title: "One dot" },
          script: [
            { say: "A dot." },
            { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
          ],
        }),
      );
      const env = { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" };
      /** The command's exit code and what it printed. */
      const vizmode = async (...args: string[]) => {
        try {
          const r = await run(process.execPath, [cli, ...args], { env });
          return { code: 0, out: r.stdout, err: r.stderr };
        } catch (err) {
          const e = err as { code: number; stdout: string; stderr: string };
          return { code: e.code, out: e.stdout, err: e.stderr };
        }
      };
      assert.equal((await vizmode("beat", beat, "-s", "gone")).code, 0);
      assert.equal((await vizmode("beat", beat, "-s", "kept")).code, 0);
      const sessions = path.join(home, "sessions");
      const exists = (p: string) =>
        fs.stat(p).then(
          () => true,
          () => false,
        );

      // Without --yes, it says what it would delete, and deletes nothing.
      const asked = await vizmode("delete", "gone");
      assert.equal(asked.code, 2);
      assert.match(
        asked.err,
        /^this deletes gone \("One dot"\), 1 beat, at .*sessions\/gone, with its narration, pictures and history, for good: add --yes/,
      );
      assert.ok(await exists(path.join(sessions, "gone", "session.json")));

      const done = await vizmode("delete", "gone", "--yes");
      assert.equal(done.code, 0, done.err);
      assert.match(done.out, /^deleted gone \("One dot"\), 1 beat, at /);
      assert.equal(await exists(path.join(sessions, "gone")), false);
      assert.ok(await exists(path.join(sessions, "kept", "session.json")));

      // Twice, or a name that is no session's or no name at all.
      const again = await vizmode("delete", "gone", "--yes");
      assert.equal(again.code, 2);
      assert.match(again.err, /^no session named gone in /);
      for (const bad of ["../kept", "..", "a/b", ""]) {
        const r = await vizmode("delete", bad, "--yes");
        assert.equal(r.code, 2, bad);
        assert.match(r.err, /^usage: vizmode delete <session> --yes/, bad);
      }
      // A folder holding no session is not one to delete.
      await fs.mkdir(path.join(sessions, "empty"));
      assert.match(
        (await vizmode("delete", "empty", "--yes")).err,
        /^no session/,
      );
      assert.ok(await exists(path.join(sessions, "empty")));
      assert.ok(await exists(path.join(sessions, "kept", "session.json")));
    },
  );

  void test(
    "delete takes away what was made of the session elsewhere, and its name in the log",
    runs(8),
    async () => {
      const home = await tempDir("vizmode-cli-");
      const env = { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" };
      const tag = Math.random().toString(36).slice(2, 8);
      const [gone, kept] = [`gone-${tag}`, `gone-${tag}-2`];
      const vizmode = async (...args: string[]) =>
        (await run(process.execPath, [cli, ...args], { env })).stdout;
      const beat = JSON.stringify({
        story: { title: "A private dot" },
        script: [
          { say: "A dot." },
          { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
        ],
      });
      const made: Record<string, string[]> = {};
      for (const s of [gone, kept]) {
        await vizmode("beat", beat, "-s", s);
        made[s] = [
          /(\/\S+\.html)/.exec(await vizmode("export", "html", "-s", s))![1]!,
          /(\/\S+\.png)/.exec(await vizmode("frame", "-s", s))![1]!,
        ];
      }
      const exists = (p: string) =>
        fs.stat(p).then(
          () => true,
          () => false,
        );
      for (const file of [...made[gone]!, ...made[kept]!]) {
        assert.ok(await exists(file), file);
      }
      // The server's log, as viewers' requests wrote it.
      const log = path.join(home, "logs", "server.log");
      await fs.mkdir(path.dirname(log), { recursive: true });
      await fs.writeFile(
        log,
        [
          `2026-12-08T10:00:00.000Z 1 GET /s/${gone} origin=-`,
          `2026-12-08T10:00:01.000Z 1 websocket ${gone}`,
          `2026-12-08T10:00:02.000Z 1 GET /s/${kept} origin=-`,
          "",
        ].join("\n"),
      );

      await vizmode("delete", gone, "--yes");
      for (const file of made[gone]!) {
        assert.equal(await exists(path.dirname(file)), false, file);
      }
      for (const file of made[kept]!) {
        assert.ok(await exists(file), `${file}, another session's, stays`);
      }
      const left = await fs.readFile(log, "utf8");
      assert.equal(
        left,
        [
          "2026-12-08T10:00:00.000Z 1 GET /s/(deleted) origin=-",
          "2026-12-08T10:00:01.000Z 1 websocket (deleted)",
          `2026-12-08T10:00:02.000Z 1 GET /s/${kept} origin=-`,
          "",
        ].join("\n"),
      );
      await vizmode("delete", kept, "--yes");
    },
  );

  void test(
    "exports a video into a temporary folder, with progress on stderr",
    runs(4),
    async (t) => {
      if ((await findFfmpeg().catch(() => null)) === null) {
        t.skip("ffmpeg is not installed");
        return;
      }
      const home = await tempDir("vizmode-cli-");
      const cwd = await tempDir("vizmode-cwd-");
      const beat = path.join(home, "beat.json");
      await fs.writeFile(
        beat,
        JSON.stringify({
          story: { title: "One dot" },
          script: [
            { say: "A dot." },
            { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
          ],
        }),
      );
      const env = { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" };
      await run(process.execPath, [cli, "beat", beat, "-s", "t"], { cwd, env });
      const { stdout, stderr } = await run(
        process.execPath,
        [cli, "export", "video", "--width", "640", "--fps", "10", "-s", "t"],
        { cwd, env },
      );
      const file = /^(\/\S+\/one-dot\.mp4): 0:0\d, 640×360 at 10 fps/.exec(
        stdout,
      )?.[1];
      assert.ok(file !== undefined, stdout);
      assert.ok(!file.startsWith(cwd));
      assert.ok((await fs.stat(file)).size > 0);
      assert.match(stderr, /finishing the file \(100%\)/);
      assert.deepEqual(await fs.readdir(cwd), []);
      const usage = await run(process.execPath, [cli, "export", "gif"], {
        cwd,
        env,
      }).catch((err: unknown) => err as { stderr: string });
      assert.match(
        usage.stderr,
        /^usage: vizmode export html[^]*\n +vizmode export video \[-o story\.mp4\]/,
      );
      await fs.rm(path.dirname(file), { recursive: true });
    },
  );
});
