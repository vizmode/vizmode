import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const cli = new URL("../src/cli.ts", import.meta.url).pathname;

void suite("the vizmode command", () => {
  void test("check, frame and film write nothing where they run unless asked", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-cli-"));
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-cwd-"));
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
    const checked = printed(await vizmode("check", beat));
    await vizmode("beat", beat);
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
      printed(await vizmode("check", beat, "--replace", "b1", "-o", asked)),
      asked,
    );
    assert.deepEqual(await fs.readdir(cwd), ["end.png"]);
    for (const dir of [
      home,
      cwd,
      ...[checked, framed, filmed].map(path.dirname),
    ]) {
      await fs.rm(dir, { recursive: true });
    }
  });
});
