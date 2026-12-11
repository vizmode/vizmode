/**
 * The sandbox's fetch (src/sandbox/sandbox.ts), on its own: within the
 * mark, every origin but the service's own is refused and logged;
 * outside it, fetch is as it was, and so is it for work the mark set
 * off later, in its promises and timers.
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import {
  SANDBOX_REFUSED,
  asRequest,
  guardSandbox,
  sandboxNow,
} from "../src/sandbox/sandbox.ts";

void suite("the sandbox's fetch", () => {
  const reached: string[] = [];
  const errors: string[] = [];
  const was = globalThis.fetch;
  const wasError = console.error;

  before(() => {
    globalThis.fetch = (input) => {
      reached.push(input instanceof Request ? input.url : String(input));
      return Promise.resolve(new Response("ok"));
    };
    console.error = (line: string) => errors.push(line);
    guardSandbox({
      VIZMODE_ORIGIN: "https://mcp.vizmode.ai",
      VIZMODE_APP_ORIGIN: "https://vizmode.ai",
      VIZMODE_ISSUER: "https://vizmode.ai/",
    });
  });

  after(() => {
    globalThis.fetch = was;
    console.error = wasError;
  });

  void test("refuses another origin within the mark, however it is named, and logs it", async () => {
    for (const input of [
      "https://api.elevenlabs.io/v1/text-to-speech",
      new URL("https://images.example.com/dot.png"),
      new Request("https://api.anthropic.com/v1/messages"),
      "http://vizmode.ai/",
      "https://vizmode.ai.example.com/",
    ]) {
      await assert.rejects(
        asRequest(true, () => fetch(input)),
        /the sandbox calls no one outside VizMode/,
      );
    }
    assert.deepEqual(reached, []);
    assert.equal(errors.length, 5);
    assert.ok(errors.every((e) => e.startsWith(SANDBOX_REFUSED)));
  });

  void test("lets the service's own origins through within the mark", async () => {
    reached.length = 0;
    await asRequest(true, async () => {
      await fetch("https://mcp.vizmode.ai/viewer/shell.html");
      await fetch("https://vizmode.ai/mcp");
    });
    assert.deepEqual(reached, [
      "https://mcp.vizmode.ai/viewer/shell.html",
      "https://vizmode.ai/mcp",
    ]);
  });

  void test("holds for what the mark sets off later, and not outside it", async () => {
    reached.length = 0;
    const later = await asRequest(
      true,
      () =>
        new Promise<{ reply: Promise<Response> }>((resolve) =>
          setTimeout(
            () => resolve({ reply: fetch("https://api.elevenlabs.io/") }),
            5,
          ),
        ),
    );
    await assert.rejects(later.reply);
    assert.equal(sandboxNow(), false);
    await fetch("https://api.elevenlabs.io/");
    await asRequest(false, () => fetch("https://images.example.com/"));
    assert.deepEqual(reached, [
      "https://api.elevenlabs.io/",
      "https://images.example.com/",
    ]);
  });
});
