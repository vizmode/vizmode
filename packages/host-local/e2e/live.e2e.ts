/**
 * The whole local loop, in a real browser: Claude's MCP calls commit
 * beats, the open viewer receives them live, narration arrives, and the
 * page plays it. Needs Google Chrome installed; speaks through
 * ElevenLabs when ELEVENLABS_API_KEY is set.
 *
 *     node --test packages/host-local/e2e/live.e2e.ts
 *
 * Screenshots go to $VIZMODE_E2E_OUT (default: a temp directory).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { chromium } from "playwright-core";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/**
 * A port nothing is listening on. Fixed ports collided when several
 * checkouts ran these tests at once, and the runs hung.
 */
async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as net.AddressInfo;
  await new Promise((r) => server.close(r));
  return port;
}

void suite("live loop", () => {
  void test("a beat committed over MCP plays in an open viewer", async () => {
    const home =
      process.env.VIZMODE_E2E_HOME ??
      (await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-")));
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const port1 = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "e2e", "--port", String(port1)],
      env: { ...process.env, VIZMODE_HOME: home },
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await chromium.launch({
      channel: "chrome",
      args: ["--autoplay-policy=no-user-gesture-required"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const frames: string[] = [];
      page.on("websocket", (ws) => {
        ws.on("framereceived", (f) =>
          frames.push(String(f.payload).slice(0, 60)),
        );
      });
      await page.goto(`http://127.0.0.1:${port1}/s/e2e`);
      await page.waitForSelector(".status:not([hidden])");

      const first = await client.callTool({
        name: "scene_beat",
        arguments: {
          story: {
            title: "Gradient descent",
            description: "Why a learning rate too large diverges.",
          },
          params: {
            lr: {
              value: 0.3,
              min: 0,
              max: 1.2,
              label: "learning rate",
            },
          },
          script: [
            { say: "Here is a loss curve: a bowl, lowest in the middle." },
            {
              add: {
                id: "loss",
                use: "Plot",
                props: { f: "x^2", x: [-3, 3], y: [-0.5, 9] },
                place: { at: "left", margin: 0.8 },
              },
              at: "bowl",
            },
            {
              say: "Each step moves against the slope, scaled by the learning rate.",
            },
            {
              add: {
                id: "rule",
                use: "Math",
                props: {
                  tex: "\\theta \\leftarrow \\theta - \\cssId{lr}{\\eta}\\,\\nabla L",
                  colors: { lr: "yellow" },
                },
                place: { beside: "loss", gap: 1 },
              },
              at: "step",
            },
            {
              add: {
                id: "lrSlider",
                use: "Slider",
                props: { param: "lr", color: "yellow" },
                place: { beside: "rule", side: "below", gap: 0.8 },
              },
              at: "learning",
            },
          ],
        },
      });
      assert.equal(
        first.isError ?? false,
        false,
        JSON.stringify(first.content),
      );

      // The viewer receives the beat live and starts drawing.
      try {
        await page.waitForFunction(
          () => document.querySelectorAll("svg.stage path").length > 0,
          null,
          {
            timeout: 15000,
          },
        );
      } catch (err) {
        await page.screenshot({ path: path.join(out, "live-timeout.png") });
        const state = await page.evaluate(() => ({
          paths: document.querySelectorAll("svg.stage path").length,
          status: document.querySelector(".status")?.textContent,
          start:
            (document.querySelector(".start") as HTMLElement).hidden !== true,
        }));
        throw new Error(
          `viewer never drew: ${JSON.stringify(state)}; page errors: ${errors.join(" | ")}`,
          { cause: err },
        );
      }
      const t0 = Date.now();
      const shots: string[] = [];
      for (const at of [1, 3, 5, 8]) {
        await page.waitForTimeout(Math.max(0, at * 1000 - (Date.now() - t0)));
        const file = path.join(out, `live-${at}s.png`);
        await page.screenshot({ path: file });
        shots.push(file);
      }
      const audio = await page.evaluate(
        () =>
          performance
            .getEntriesByType("resource")
            .filter((e) => e.name.includes("/assets/audio/")).length,
      );
      if (process.env.ELEVENLABS_API_KEY !== undefined) {
        assert.equal(
          audio,
          2,
          `both lines' narration was fetched; frames: ${frames.join(" || ")}`,
        );
      }
      // The story's name is the page's title.
      assert.equal(await page.title(), "Gradient descent");
      // The slider enters on the word "learning", near the end of the turn.
      await page.waitForSelector(".scene-control", { timeout: 15000 });
      const controls = await page.$$eval(".scene-control", (els) =>
        els.map((e) => e.getAttribute("aria-label")),
      );
      assert.deepEqual(
        controls,
        ["learning rate"],
        "the scene's slider takes input",
      );
      assert.deepEqual(errors, []);
      console.log(shots.join("\n"));
    } finally {
      await browser.close();
      await client.close();
    }
  });

  void test("a turn committed while one plays follows it, without cutting it off", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-"));
    const port2 = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        cli,
        "serve",
        "--no-open",
        "-s",
        "follow",
        "--port",
        String(port2),
      ],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await chromium.launch({
      channel: "chrome",
      args: ["--autoplay-policy=no-user-gesture-required"],
    });
    const events = async () =>
      (
        await fs
          .readFile(
            path.join(home, "sessions", "follow", "events.jsonl"),
            "utf8",
          )
          .catch(() => "")
      )
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map(
          (l) => JSON.parse(l) as { kind: string; beat: string; at: string },
        );
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      await page.goto(`http://127.0.0.1:${port2}/s/follow`);
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            {
              say: "Here is the first idea, said slowly enough to take a while to play.",
            },
            {
              add: {
                id: "a",
                use: "Dot",
                props: { at: [-2, 0], label: "first" },
              },
            },
            {
              say: "And it goes on a little longer, so the second turn arrives mid-sentence.",
            },
          ],
        },
      });
      await page.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length > 0,
      );
      await page.waitForTimeout(1500);
      // Claude adds the next turn while the viewer is still playing the first.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "Then the second." },
            {
              add: {
                id: "b",
                use: "Dot",
                props: { at: [2, 0], label: "second" },
              },
            },
          ],
        },
      });
      const deadline = Date.now() + 30_000;
      while (
        !(await events()).some((e) => e.kind === "play" && e.beat === "b2")
      ) {
        assert.ok(
          Date.now() < deadline,
          `b2 never played: ${JSON.stringify(await events())}`,
        );
        await page.waitForTimeout(250);
      }
      const log = await events();
      const order = log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
      assert.deepEqual(
        order.slice(0, 3),
        ["play b1", "ended b1", "play b2"],
        log.map((e) => `${e.at.slice(17, 23)} ${e.kind} ${e.beat}`).join(", "),
      );
      const played = Date.parse(
        log.find((e) => e.kind === "play" && e.beat === "b1")!.at,
      );
      const ended = Date.parse(
        log.find((e) => e.kind === "ended" && e.beat === "b1")!.at,
      );
      assert.ok(
        ended - played > 5000,
        `b1 played in full, ${ended - played} ms`,
      );

      // A slider in the scene, dragged while its turn plays: playback goes on.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { k: { value: 1, min: 0, max: 4, label: "size" } },
          script: [
            {
              add: {
                id: "k",
                use: "Slider",
                props: { param: "k" },
                place: { at: "bottom", margin: 1.3 },
              },
            },
            {
              say: "Drag the size while this sentence keeps playing, and it keeps on playing to the end.",
            },
            {
              add: {
                id: "c",
                use: "Dot",
                props: { at: [0, 1.5], r: { $: "0.1 * k" }, color: "teal" },
              },
            },
          ],
        },
      });
      const slider = await page.waitForSelector(
        '.scene-control[role="slider"]',
        { timeout: 20_000 },
      );
      await page.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') !==
          null,
        null,
        { timeout: 20_000 },
      );
      const box = (await slider.boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2, {
        steps: 5,
      });
      await page.mouse.up();
      assert.ok(
        (await page.$('.transport button[aria-label^="Pause"]')) !== null,
        "still playing after the drag",
      );
      assert.notEqual(await slider.getAttribute("aria-valuenow"), "1");

      // The chapters menu marks the chapter on screen.
      await page.click('.transport button[aria-label="Chapters"]');
      const current = await page.$$eval(
        '.menu [role=menuitem][aria-current="true"]',
        (els) => els.map((e) => e.textContent ?? ""),
      );
      assert.equal(current.length, 1);
      assert.match(current[0]!, /Drag the size/);
      const shots = process.env.VIZMODE_E2E_OUT ?? home;
      await page.screenshot({ path: path.join(shots, "follow-menu.png") });
      await page.keyboard.press("Escape");

      // Light mode follows the system's color scheme.
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(shots, "follow-light.png") });

      // Direct manipulation: the point on the curve is the control.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { a: { value: 0.5, min: -2, max: 2, label: "a" } },
          scene: { name: "drag", transition: "cut" },
          script: [
            {
              add: {
                id: "curve",
                use: "Plot",
                props: {
                  f: "x^2",
                  x: [-2.5, 2.5],
                  y: [-0.5, 5],
                  points: { pt: { x: { $: "a" }, y: { $: "a^2" } } },
                },
                place: { center: [0, 0.6] },
                drag: { param: "a", anchor: "pt" },
              },
            },
            { say: "Grab the point and slide it along the curve." },
          ],
        },
      });
      const handle = await page.waitForSelector(".scene-control.handle", {
        timeout: 30_000,
      });
      const before = (await handle.boundingBox())!;
      const cx = before.x + before.width / 2;
      const cy = before.y + before.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 160, cy - 200, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(150);
      const value = Number(await handle.getAttribute("aria-valuenow"));
      assert.ok(value > 1, `dragging right raised a (${value})`);
      const after = (await handle.boundingBox())!;
      assert.ok(after.y < before.y - 40, "the point rode up the parabola");
      await page.screenshot({ path: path.join(shots, "follow-drag.png") });

      // Orbiting a 3D drawing: dragging across it turns its yaw and pitch.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: {
            yaw: { value: 30, min: -180, max: 180 },
            pitch: { value: 25 },
          },
          library: {
            Cube: `import { component, z, polyline, camera3d } from "vizmode";
export default component({
  props: z.object({ yaw: z.number(), pitch: z.number() }),
  render(p) {
    const cam = camera3d({ yaw: p.yaw, pitch: p.pitch, scale: 1.6 });
    const c = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
    const faces = [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,3,7,4]];
    return faces.map((f, i) => {
      const pts = f.map((k) => cam.project(c[k]));
      const depth = pts.reduce((t, q) => t + q[2], 0) / 4;
      return polyline(pts.map((q) => [q[0], q[1]]), { key: "f" + i, depth, color: "teal", fill: "#123", width: 0.04 });
    });
  },
});`,
          },
          scene: { name: "cube", transition: "cut" },
          script: [
            {
              add: {
                id: "cube",
                use: "Cube",
                props: { yaw: { $: "yaw" }, pitch: { $: "pitch" } },
                place: { center: [0, 0.8] },
                orbit: { yaw: "yaw", pitch: "pitch" },
              },
            },
            { say: "Turn the cube to see it from any side." },
          ],
        },
      });
      const orbit = await page.waitForSelector(".scene-control.orbit", {
        timeout: 30_000,
      });
      const ob = (await orbit.boundingBox())!;
      await page.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
      await page.mouse.down();
      await page.mouse.move(
        ob.x + ob.width / 2 + 120,
        ob.y + ob.height / 2 + 40,
        { steps: 6 },
      );
      await page.mouse.up();
      // The final value is sent on release and stored a moment later;
      // until then the log holds only the throttled values sent mid-drag.
      const lastYaw = async () =>
        (await events())
          .filter(
            (e) =>
              e.kind === "param" && (e as { param?: string }).param === "yaw",
          )
          .at(-1) as { value?: number } | undefined;
      const turnedBy = Date.now() + 5_000;
      let yaw = await lastYaw();
      while ((yaw?.value ?? 0) <= 60 && Date.now() < turnedBy) {
        await page.waitForTimeout(100);
        yaw = await lastYaw();
      }
      assert.ok(
        yaw !== undefined && (yaw.value ?? 0) > 60,
        `yaw turned: ${JSON.stringify(yaw)}`,
      );
      // A mouse drag shows no keyboard focus ring, and the drawing says
      // it can be turned.
      const ring = await orbit.evaluate((el) => getComputedStyle(el).boxShadow);
      assert.equal(ring, "none", "no focus ring after a mouse drag");
      assert.ok(
        (await orbit.$(".orbit-hint")) !== null,
        "a hint says the drawing turns",
      );
      await page.screenshot({ path: path.join(shots, "follow-orbit.png") });

      // A clock keeps the scene moving once its turn has ended.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { t: { value: 0, clock: true } },
          scene: { name: "moon", transition: "cut" },
          script: [
            { say: "The moon keeps circling." },
            {
              add: {
                id: "moon",
                use: "Dot",
                props: { at: { $: "[2 * cos(2 * t), 2 * sin(2 * t)]" } },
              },
            },
          ],
        },
      });
      const endedBy = Date.now() + 30_000;
      while (
        !(await events()).some((e) => e.kind === "ended" && e.beat === "b6")
      ) {
        assert.ok(Date.now() < endedBy, "b6 never ended");
        await page.waitForTimeout(250);
      }
      const drawing = () =>
        page.$$eval("svg.stage path", (els) =>
          els.map((el) => el.getAttribute("d")).join(" "),
        );
      await page.waitForTimeout(300);
      const resting = await drawing();
      await page.waitForTimeout(400);
      assert.notEqual(
        await drawing(),
        resting,
        "the moon moves on after its turn ends",
      );
    } finally {
      await browser.close();
      await client.close();
    }
  });

  void test("an open viewer plays a replaced beat in place, and drops a removed one", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-"));
    const port = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "edit", "--port", String(port)],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await chromium.launch({
      channel: "chrome",
      args: ["--autoplay-policy=no-user-gesture-required"],
    });
    const events = async () =>
      (
        await fs
          .readFile(path.join(home, "sessions", "edit", "events.jsonl"), "utf8")
          .catch(() => "")
      )
        .split("\n")
        .filter((l) => l.trim() !== "")
        .map(
          (l) => JSON.parse(l) as { kind: string; beat: string; at: string },
        );
    const until = async (what: string, done: () => Promise<boolean>) => {
      const deadline = Date.now() + 30_000;
      while (!(await done())) {
        assert.ok(
          Date.now() < deadline,
          `${what}: ${JSON.stringify(await events())}`,
        );
        await new Promise((r) => setTimeout(r, 200));
      }
    };
    const plays = async (beat: string) =>
      (await events()).filter((e) => e.kind === "play" && e.beat === beat);
    const ended = async (beat: string, after = "") =>
      (await events()).some(
        (e) => e.kind === "ended" && e.beat === beat && e.at > after,
      );
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${port}/s/edit`);
      const drawing = () =>
        page.$$eval("svg.stage path", (els) =>
          els.map((el) => el.getAttribute("d")).join(" "),
        );
      const chapters = async () => {
        await page.click('.transport button[aria-label="Chapters"]');
        const items = await page.$$eval(".menu [role=menuitem]", (els) =>
          els.map((e) => e.textContent ?? ""),
        );
        await page.keyboard.press("Escape");
        await page.waitForSelector(".menu", { state: "detached" });
        return items;
      };
      const dot = (say: string, x: number) => ({
        script: [
          { say },
          { add: { id: "a", use: "Dot", props: { at: [x, 0], r: 0.4 } } },
        ],
      });
      await client.callTool({
        name: "scene_beat",
        arguments: dot("The first version of this turn.", -4),
      });
      await until("b1 never ended", () => ended("b1"));
      const first = await drawing();
      assert.match((await chapters())[0]!, /The first version/);

      // Claude fixes the turn the user just watched: the window, at
      // rest, plays the new version in place of the old.
      const replaced = await client.callTool({
        name: "scene_beat",
        arguments: { replace: "b1", ...dot("The fixed version.", 4) },
      });
      assert.equal(
        replaced.isError ?? false,
        false,
        JSON.stringify(replaced.content),
      );
      await until("the new b1 never played", async () => {
        return (await plays("b1")).length >= 2;
      });
      const replay = (await plays("b1"))[1]!.at;
      await until("the new b1 never ended", () => ended("b1", replay));
      const fixed = await drawing();
      assert.notEqual(fixed, first, "the dot moved");
      const items = await chapters();
      assert.equal(items.length, 1);
      assert.match(items[0]!, /The fixed version/);

      // A second turn, then taken back: the window drops it and shows
      // the end of the turn before.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "A second dot." },
            { add: { id: "b", use: "Dot", props: { at: [0, 2] } } },
          ],
        },
      });
      await until(
        "b2 never played",
        async () => (await plays("b2")).length > 0,
      );
      const removed = await client.callTool({
        name: "scene_remove_beat",
        arguments: { beat: "b2" },
      });
      assert.equal(
        removed.isError ?? false,
        false,
        JSON.stringify(removed.content),
      );
      await page.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') ===
          null,
      );
      assert.equal((await chapters()).length, 1);
      await page.waitForTimeout(300);
      assert.equal(await drawing(), fixed, "back at the end of b1");
      assert.deepEqual(errors, []);
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "edit.png"),
      });
    } finally {
      await browser.close();
      await client.close();
    }
  });

  void test("a page running an older viewer build reloads once, then says so", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-"));
    const stamp = fileURLToPath(
      new URL("../../viewer/.build-id", import.meta.url),
    );
    const real = await fs.readFile(stamp, "utf8");
    // A build on disk that no bundle carries: as if the bundles failed to build.
    await fs.writeFile(stamp, "a-newer-build\n");
    const port3 = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "stale", "--port", String(port3)],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "One dot." }, { add: { id: "d", use: "Dot" } }],
        },
      });
      const page = await browser.newPage();
      let loads = 0;
      // Count navigations, not loads: the reload can come before the first
      // page has finished loading.
      page.on("framenavigated", (f) => {
        if (f === page.mainFrame()) {
          loads++;
        }
      });
      await page.goto(`http://127.0.0.1:${port3}/s/stale`);
      await page.waitForFunction(
        () =>
          document
            .querySelector(".notice")
            ?.textContent?.includes("VizMode was updated") === true,
        null,
        { timeout: 15_000 },
      );
      assert.equal(loads, 2, "reloaded once for the newer build, and no more");
    } finally {
      await fs.writeFile(stamp, real);
      await browser.close();
      await client.close();
    }
  });

  void test("the Play overlay goes whenever sound is unlocked, not only by its own button", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-"));
    const port = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        cli,
        "serve",
        "--no-open",
        "-s",
        "overlay",
        "--port",
        String(port),
      ],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage();
      // The policy browsers apply to pages: sound starts suspended, and
      // resumes only once the page has had a real user gesture. Chrome
      // under automation lets audio run from the start, whatever the
      // flags, so the page gets the policy from this script instead.
      const policy = () => {
        // Pages under automation report a user activation from the start,
        // so count gestures here.
        let gestured = false;
        for (const kind of ["pointerdown", "keydown"]) {
          window.addEventListener(kind, () => (gestured = true), true);
        }
        const Base = window.AudioContext;
        const resume = Base.prototype.resume;
        Base.prototype.resume = function (this: AudioContext) {
          return gestured ? resume.call(this) : Promise.resolve();
        };
        window.AudioContext = class extends Base {
          constructor(options?: AudioContextOptions) {
            super(options);
            void this.suspend();
          }
        };
      };
      await page.addInitScript(policy);
      await page.goto(`http://127.0.0.1:${port}/s/overlay`);
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            {
              say: "A dot, and a long sentence so the turn is still playing when we look.",
            },
            { add: { id: "d", use: "Dot" } },
          ],
        },
      });
      await page.waitForSelector(".start", { timeout: 15_000 });
      // While it waits for sound, the turn rests at its start, ready.
      await page.waitForSelector('.transport button[aria-label^="Play"]');
      // The bar's play button, not the overlay's: sound unlocks, so the
      // overlay must go and the turn play.
      await page.click('.transport button[aria-label^="Play"]');
      await page.waitForSelector(".start", {
        state: "detached",
        timeout: 5000,
      });
      await page.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: 5000,
      });
      // And the overlay's own button: one click must unlock sound and
      // play the turn, not leave it resting at its start.
      const fresh = await browser.newPage();
      await fresh.addInitScript(policy);
      await fresh.goto(`http://127.0.0.1:${port}/s/overlay`);
      await fresh.waitForSelector(".transport");
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "A second dot, with a sentence long enough to watch." },
            { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
          ],
        },
      });
      await fresh.click(".start", { timeout: 15_000 });
      await fresh.waitForSelector(".start", {
        state: "detached",
        timeout: 5000,
      });
      await fresh.waitForSelector('.transport button[aria-label^="Pause"]', {
        timeout: 5000,
      });
      // A click on the scene with the chapters open closes the menu and
      // nothing else: the turn plays on.
      await fresh.click('.transport button[aria-label="Chapters"]');
      // Radix listens for an outside click from a timer it sets as the
      // menu opens, so the click that opened it cannot close it. Input
      // goes before timers, so wait out that timer as a person would.
      await fresh.waitForSelector(".menu");
      await fresh.evaluate(() => new Promise((r) => setTimeout(r, 0)));
      await fresh.mouse.click(200, 200);
      await fresh.waitForSelector(".menu", { state: "detached" });
      await fresh.waitForTimeout(300);
      assert.ok(
        await fresh.$('.transport button[aria-label^="Pause"]'),
        "still playing after the click that closed the menu",
      );
    } finally {
      await browser.close();
      await client.close();
    }
  });

  void test("captions and sound stay as the user left them, across a reload", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-"));
    const port = await freePort();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "prefs", "--port", String(port)],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
        },
      });
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${port}/s/prefs`);
      await page.click('.transport button[aria-label="Hide captions"]');
      await page.click('.transport button[aria-label="Mute"]');
      await page.reload();
      await page.waitForSelector(
        '.transport button[aria-label="Show captions"]',
        { timeout: 10_000 },
      );
      await page.waitForSelector('.transport button[aria-label="Unmute"]', {
        timeout: 10_000,
      });
    } finally {
      await browser.close();
      await client.close();
    }
  });
});
