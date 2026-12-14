/**
 * Runs the hosted stack locally: vizmode-auth on :8788 and vizmode-mcp
 * on :8787, each its own `wrangler dev`, which find each other through
 * wrangler's dev registry, so this Worker's service binding reaches
 * vizmode-auth's RPC. Two processes rather than one `wrangler dev -c …
 * -c …`, because one exposes only its first Worker, and the browser
 * must reach both: one serves MCP (and, until the web app does, the
 * viewer), the other sign-in.
 *
 * VIZMODE_MCP_PORT and VIZMODE_AUTH_PORT move them, and each Worker is
 * told the other's origin to match. Arguments are passed on to both
 * (`--persist-to`, `--var`), as export-memory.ts passes them. Builds
 * nothing; `pnpm dev` builds the viewer and the isolates first. It
 * publishes the catalog's assets into wrangler's local state first
 * (scripts/catalog.ts --local). Ctrl-C stops both.
 */

import type { ChildProcess } from "node:child_process";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const mcpDir = fileURLToPath(new URL("..", import.meta.url));
const authDir = fileURLToPath(new URL("../../auth", import.meta.url));
const mcpPort = process.env["VIZMODE_MCP_PORT"] ?? "8787";
const authPort = process.env["VIZMODE_AUTH_PORT"] ?? "8788";
const mcpOrigin = `http://localhost:${mcpPort}`;
const issuer = `http://localhost:${authPort}`;
// Where viewer links point: this Worker itself, which serves the viewer
// until the web app does; VIZMODE_APP_ORIGIN names the app's dev server
// once it serves it.
const appOrigin = process.env["VIZMODE_APP_ORIGIN"] ?? mcpOrigin;

const children: ChildProcess[] = [];

/** Runs one Worker, its lines tagged; resolves once it is ready. */
function run(name: string, cwd: string, args: string[]): Promise<void> {
  return new Promise((ready) => {
    const child = spawn("pnpm", args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);
    const tag = (chunk: Buffer, out: NodeJS.WriteStream) => {
      for (const line of chunk.toString().split("\n")) {
        if (line !== "") {
          out.write(`[${name}] ${line}\n`);
        }
        if (line.includes("Ready on")) {
          ready();
        }
      }
    };
    child.stdout?.on("data", (c: Buffer) => tag(c, process.stdout));
    child.stderr?.on("data", (c: Buffer) => tag(c, process.stderr));
    child.on("exit", (code) => {
      console.log(`[${name}] exited ${code ?? ""}`);
      for (const c of children) {
        c.kill("SIGTERM");
      }
      process.exit(code ?? 1);
    });
  });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    for (const c of children) {
      c.kill(signal);
    }
  });
}

const vars = [
  ...[
    `VIZMODE_ISSUER:${issuer}`,
    `VIZMODE_MCP_ORIGIN:${mcpOrigin}`,
    `VIZMODE_ORIGIN:${mcpOrigin}`,
    `VIZMODE_APP_ORIGIN:${appOrigin}`,
    // Opens vizmode-auth's stand-in sign-in, which no committed config
    // does, so that no config wrangler could deploy carries it.
    "VIZMODE_STANDIN:1",
  ].flatMap((v) => ["--var", v]),
  ...process.argv.slice(2),
];

// The catalog's assets, the anatomy figures, published into the state
// wrangler dev keeps (scripts/catalog.ts), where it keeps it.
{
  const at = process.argv.indexOf("--persist-to");
  const persist = at < 0 ? [] : ["--persist-to", process.argv[at + 1] ?? ""];
  spawnSync("node", ["scripts/catalog.ts", "publish", "--local", ...persist], {
    cwd: mcpDir,
    stdio: "inherit",
  });
}

// vizmode-auth's keys, made if it has none, then vizmode-auth itself,
// before vizmode-mcp, so that vizmode-mcp finds it connected.
spawnSync("node", ["scripts/dev-vars.ts"], { cwd: authDir, stdio: "inherit" });
await run("auth", authDir, [
  "exec",
  "wrangler",
  "dev",
  "--port",
  authPort,
  ...vars,
]);
await run("mcp", mcpDir, [
  "exec",
  "wrangler",
  "dev",
  "--port",
  mcpPort,
  ...vars,
]);
console.log(
  `vizmode: MCP at ${mcpOrigin}, stories at ${appOrigin}, sign-in at ${issuer}`,
);
