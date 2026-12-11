/**
 * What drawing and exporting a story costs the hosted service's engine
 * and exporter isolates, against the 128 MB an isolate may hold: a
 * story in English, then one in every script VizMode draws (#208), in
 * one explainer, read through workerd's own inspector as
 * export-memory.ts reads it. For each: the engine isolate's heap and
 * buffers after the beat is checked and a frame drawn, and the
 * exporter isolate's at its largest while the page is made and after.
 *
 * The stack runs under `wrangler dev` on its own ports, state and dev
 * registry, with the network guard on and speech off. Needs
 * `pnpm build`. Then:
 *   node scripts/script-memory.ts
 */

import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Browser } from "../../auth/test/browser.ts";
import { TestOAuthProvider, connectSignedIn } from "../test/oauth-client.ts";
import { SCRIPTS_BEAT } from "../../host-local/e2e/scripts-story.ts";
import type { Target, Usage } from "./inspect.ts";
import { findInspector, heapOf, mb, targets, usageOf } from "./inspect.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const here = fileURLToPath(new URL("..", import.meta.url));
const MCP_PORT = "8767";
const AUTH_PORT = "8768";
const MCP = `http://localhost:${MCP_PORT}`;
const work = await tempDir("vizmode-script-mem-");

/** Starts the stack (scripts/dev.ts); resolves once both Workers are up. */
async function start(): Promise<ChildProcess> {
  const child = spawn(
    "node",
    [
      "scripts/dev.ts",
      "--persist-to",
      `${work}/state`,
      "--var",
      "VIZMODE_NO_NETWORK:1",
      "--var",
      "VIZMODE_TTS:off",
    ],
    {
      cwd: here,
      env: {
        ...process.env,
        VIZMODE_MCP_PORT: MCP_PORT,
        VIZMODE_AUTH_PORT: AUTH_PORT,
        WRANGLER_REGISTRY_PATH: `${work}/registry`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  await new Promise<void>((resolve, reject) => {
    child.stdout?.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("vizmode: MCP at")) {
        resolve();
      }
    });
    child.on("exit", (code) => reject(new Error(`dev exited ${code}`)));
  });
  return child;
}

/** Reads an isolate's usage until `done`, keeping the largest. */
async function peakOf(
  find: () => Promise<Target | undefined>,
  done: () => boolean,
): Promise<Usage | undefined> {
  let peak: Usage | undefined;
  while (!done()) {
    const t = await find();
    const u =
      t === undefined ? undefined : await usageOf(t).catch(() => undefined);
    if (
      u !== undefined &&
      (peak === undefined || u.used + u.backing > peak.used + peak.backing)
    ) {
      peak = u;
    }
  }
  return peak;
}

function said(u: Usage | undefined): string {
  return u === undefined
    ? "not seen"
    : `${mb(u.used)} MB heap, ${mb(u.backing)} MB buffers`;
}

const child = await start();
try {
  const inspector = await findInspector("vizmode-mcp");
  if (inspector === undefined) {
    throw new Error("no inspector for vizmode-mcp");
  }
  const browser = new Browser((input, init) => fetch(input, init));
  const signIn = {
    browser,
    email: "ada@example.com",
    fetch: (input: string | URL, init?: RequestInit) => fetch(input, init),
  };
  const { client } = await connectSignedIn(new URL("/", MCP), {
    ...signIn,
    provider: new TestOAuthProvider(signIn),
    modern: true,
  });
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      content: { type: string; text?: string }[];
    };
    if (r.isError === true) {
      throw new Error(`${name}: ${r.content[0]?.text ?? ""}`);
    }
    return r.content[0]?.text ?? "";
  };
  const storyId = /^session: ([\w-]+)$/m.exec(await call("scene_get"))![1]!;
  const named = (prefix: string) => async () =>
    (await targets(inspector)).find((t) => t.id.startsWith(prefix));
  const { signInThroughStandin } = await import("../../auth/test/browser.ts");
  await signInThroughStandin(browser, `${MCP}/s/${storyId}`, "ada@example.com");

  for (const [what, beat] of [
    [
      "a story in English",
      {
        story: { title: "Levers" },
        script: [
          { say: "A lever turns about a fixed point." },
          {
            add: { id: "t", use: "Text", props: { text: "Force × distance" } },
          },
          { add: { id: "bar", use: "Box", props: { width: 8, height: 0.3 } } },
        ],
      },
    ],
    ["then a story in every script", SCRIPTS_BEAT],
  ] as const) {
    if (what !== "a story in English") {
      await call("scene_reset", { session: storyId });
    }
    const checked = await call("scene_beat", {
      ...(beat as unknown as Record<string, unknown>),
      session: storyId,
    });
    await call("scene_frame", { session: storyId });
    const fontWarnings = checked.split("\n").filter((l) => /font/.test(l));
    console.log(
      `  the check's font warnings: ${fontWarnings.length === 0 ? "none" : fontWarnings.join("; ")}`,
    );
    const engine = await named("LOADER:engine-")();
    const drawn = engine === undefined ? undefined : await heapOf(engine);
    let done = false;
    const exporterPeak = peakOf(named("LOADER:exporter-"), () => done);
    const res = await browser.request(
      `${MCP}/api/sessions/${storyId}/export.html`,
    );
    const page = await res.arrayBuffer();
    if (!res.ok) {
      console.log(
        `  export: ${res.status} ${new TextDecoder().decode(page).slice(0, 300)}`,
      );
    }
    done = true;
    const peak = await exporterPeak;
    const exporter = await named("LOADER:exporter-")();
    const after = exporter === undefined ? undefined : await heapOf(exporter);
    console.log(
      `${what}:\n  engine isolate after a check and a frame: ${said(drawn?.after)} after GC (${said(drawn?.before)} as found)\n  exporter isolate: ${res.status}, ${mb(page.byteLength)} MB page; at most ${said(peak)}; ${said(after?.after)} after GC`,
    );
  }
  await client.close();
} finally {
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGINT");
  await exited;
}
