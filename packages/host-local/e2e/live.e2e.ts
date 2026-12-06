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
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { chromium } from "playwright-core";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

void suite("live loop", () => {
  void test("a beat committed over MCP plays in an open viewer", async () => {
    const home =
      process.env.VIZMODE_E2E_HOME ??
      (await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-e2e-")));
    const out = process.env.VIZMODE_E2E_OUT ?? home;
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "e2e", "--port", "4791"],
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
      await page.goto("http://127.0.0.1:4791/s/e2e");
      await page.waitForSelector(".status:not([hidden])");

      const first = await client.callTool({
        name: "scene_beat",
        arguments: {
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
});
