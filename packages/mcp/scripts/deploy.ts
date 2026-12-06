/**
 * Deploys the hosted service to production: vizmode-auth on
 * vizmode.ai's sign-in paths, then vizmode-mcp on mcp.vizmode.ai,
 * whose service binding needs vizmode-auth to exist first.
 *
 *   pnpm --filter @vizmode/mcp deploy:production --dry-run
 *   pnpm --filter @vizmode/mcp deploy:production
 *
 * It builds everything, checks both Workers' `env.production` against
 * scripts/production.ts, and prints what a deploy creates. With
 * --dry-run it then bundles each Worker as wrangler would upload it,
 * and stops. Otherwise it asks before deploying (--yes does not ask).
 *
 * Whenever wrangler is logged in, both modes also look at the account,
 * reading only: which required secrets are set, whether the KV
 * namespace and R2 bucket exist, whether R2 is enabled at all, and
 * whether vizmode.ai has the DNS record its routes need. A deploy
 * refuses to start while anything it would fail on is missing.
 *
 * Wrangler writes the ids of resources it creates back into the config
 * it deployed from, so it deploys from wrangler.deploy.jsonc, a copy
 * made here beside each wrangler.jsonc and ignored by git. Nothing
 * account-specific reaches a committed file. Later deploys need no ids:
 * a Worker keeps the resources it is bound to, and the R2 bucket is
 * found by name. If a first deploy failed after creating the KV
 * namespace, the copy names it by id, found by the title wrangler gave
 * it, so a second attempt does not make another.
 */

import { spawnSync } from "node:child_process";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { experimental_readRawConfig } from "wrangler";
import type { Config, Worker } from "./production.ts";
import {
  ENV,
  WORKERS,
  problems,
  readAll,
  readConfig,
  resourceMetadataUrl,
  routesOf,
  varOf,
} from "./production.ts";

const DEPLOY_CONFIG = "wrangler.deploy.jsonc";
const root = fileURLToPath(new URL("../../../", import.meta.url));
/** Cloudflare's limit on a Worker's uncompressed upload. */
const SIZE_LIMIT_KIB = 64 * 1024;

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});
const dryRun = args["dry-run"];

/** Runs wrangler in a Worker's directory, its output captured. */
function wrangler(
  w: Worker,
  argv: string[],
): { ok: boolean; out: string; err: string } {
  const r = spawnSync("pnpm", ["exec", "wrangler", ...argv], {
    cwd: w.dir,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  return { ok: r.status === 0, out: r.stdout, err: r.stderr };
}

/** Runs a command where the maintainer sees it; exits if it fails. */
function run(cwd: string, command: string, argv: string[]): void {
  console.log(
    `\n$ ${command} ${argv.join(" ")}   (in ${path.relative(root, cwd) || "."})`,
  );
  const r = spawnSync(command, argv, { cwd, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`\nvizmode deploy: that failed; nothing after it ran.`);
    process.exit(r.status ?? 1);
  }
}

function fail(lines: string[]): never {
  console.error(`\nvizmode deploy: not deploying.\n  ${lines.join("\n  ")}`);
  process.exit(1);
}

/**
 * The copy wrangler deploys from: wrangler.jsonc as wrangler reads it,
 * comments dropped, with the KV namespace's id where a failed first
 * deploy left one. Its paths are relative, so it sits beside the
 * original.
 */
function writeDeployConfig(w: Worker, kvIds: Map<string, string>): void {
  const { rawConfig } = experimental_readRawConfig({
    config: path.join(w.dir, "wrangler.jsonc"),
  });
  const production = rawConfig.env?.[ENV];
  for (const kv of production?.kv_namespaces ?? []) {
    const id = kvIds.get(kv.binding);
    if (id !== undefined) {
      kv.id = id;
    }
  }
  fs.writeFileSync(
    path.join(w.dir, DEPLOY_CONFIG),
    `// Made by packages/mcp/scripts/deploy.ts from wrangler.jsonc for one\n` +
      `// deploy, and ignored by git: wrangler writes resource ids here.\n` +
      `// Edit wrangler.jsonc instead.\n` +
      `${JSON.stringify(rawConfig, null, 2)}\n`,
  );
}

/** The KV namespace title wrangler gives a binding it provisions. */
function provisionedName(worker: string, binding: string): string {
  return `${worker}-${binding.toLowerCase().replaceAll("_", "-")}`;
}

// What the account holds, read only; undefined where it could not be read.
interface Account {
  /** Each Worker's secret names; null for a Worker that does not exist. */
  readonly secrets: Map<string, string[] | null>;
  /** KV titles to ids. */
  readonly kv: Map<string, string>;
  /** Each R2 bucket's state. */
  readonly r2: Map<string, "exists" | "absent" | "r2-disabled">;
}

function lookAtAccount(): Account | undefined {
  const auth = WORKERS[0]!;
  if (!wrangler(auth, ["whoami"]).ok) {
    return undefined;
  }
  const secrets = new Map<string, string[] | null>();
  for (const w of WORKERS) {
    const r = wrangler(w, [
      "secret",
      "list",
      "-c",
      "wrangler.jsonc",
      "--env",
      ENV,
      "--format",
      "json",
    ]);
    secrets.set(
      w.name,
      r.ok
        ? (JSON.parse(r.out) as { name: string }[]).map((s) => s.name)
        : null,
    );
  }
  const kv = new Map<string, string>();
  const listed = wrangler(auth, ["kv", "namespace", "list"]);
  if (listed.ok) {
    for (const ns of JSON.parse(listed.out) as {
      id: string;
      title: string;
    }[]) {
      kv.set(ns.title, ns.id);
    }
  }
  const r2 = new Map<string, "exists" | "absent" | "r2-disabled">();
  for (const w of WORKERS) {
    for (const b of readConfig(w.dir, ENV).r2_buckets) {
      if (b.bucket_name !== undefined) {
        const r = wrangler(w, ["r2", "bucket", "info", b.bucket_name]);
        r2.set(
          b.bucket_name,
          r.ok
            ? "exists"
            : `${r.out}${r.err}`.includes("10042")
              ? "r2-disabled"
              : "absent",
        );
      }
    }
  }
  return { secrets, kv, r2 };
}

/** Whether a hostname resolves, as routes need for vizmode.ai. */
async function resolves(host: string): Promise<boolean> {
  try {
    await dns.lookup(host);
    return true;
  } catch {
    return false;
  }
}

/**
 * What deploying a Worker makes or changes, line by line, and what
 * stands in the way of it.
 */
async function planOf(
  w: Worker,
  c: Config,
  account: Account | undefined,
): Promise<{ lines: string[]; blockers: string[] }> {
  const lines: string[] = [];
  const blockers: string[] = [];
  const exists =
    account === undefined ? undefined : account.secrets.get(w.name) !== null;
  lines.push(
    `Worker ${c.name}: ${exists === undefined ? "created, or updated if it exists" : exists ? "updated" : "created"}; workers.dev and preview URLs off`,
  );
  for (const r of routesOf(c)) {
    if (r.customDomain) {
      lines.push(
        `Custom domain ${r.pattern}: its DNS record and certificate are made on the first deploy`,
      );
    } else {
      lines.push(`Route ${r.pattern}`);
    }
  }
  const routeHosts = new Set(
    routesOf(c)
      .filter((r) => !r.customDomain)
      .map((r) => r.pattern.split("/")[0]!),
  );
  for (const host of routeHosts) {
    if (!(await resolves(host))) {
      blockers.push(
        `${host} has no DNS record, so its routes would never run: add a proxied AAAA record for it to 100:: (README.md)`,
      );
    }
  }
  for (const kv of c.kv_namespaces) {
    const title = provisionedName(w.name, kv.binding);
    const found = account?.kv.get(title);
    lines.push(
      `KV namespace ${kv.binding}: ${
        account === undefined
          ? `"${title}" is created unless the Worker is bound to one already`
          : found !== undefined
            ? `"${title}" exists and is used`
            : exists === true
              ? `the one the Worker is bound to is kept`
              : `"${title}" is created`
      }`,
    );
  }
  for (const b of c.r2_buckets) {
    const state = account?.r2.get(b.bucket_name ?? "");
    lines.push(
      `R2 bucket ${b.binding}: "${b.bucket_name}" ${
        state === "exists"
          ? "exists and is used"
          : state === "absent"
            ? "is created"
            : state === "r2-disabled"
              ? "cannot be made: R2 is not enabled"
              : "is created if the account has none by that name"
      }`,
    );
    if (state === "r2-disabled") {
      blockers.push(
        "R2 is not enabled on the account: enable it in the dashboard (R2 Object Storage) first",
      );
    }
  }
  const classes = c.durable_objects.bindings.map((b) => b.class_name);
  const tags = c.migrations.map((m) => m.tag).join(", ");
  lines.push(
    `Durable Objects: ${classes.join(", ")} (SQLite; migrations ${tags}, applied once)`,
  );
  for (const s of c.services ?? []) {
    lines.push(
      `Service binding ${s.binding}: ${s.service}#${s.entrypoint ?? "default"}`,
    );
  }
  for (const l of c.worker_loaders) {
    lines.push(`Worker Loader ${l.binding} (Workers Paid)`);
  }
  for (const rl of c.ratelimits) {
    lines.push(
      `Rate limit ${rl.name}: ${rl.simple.limit} per ${rl.simple.period} s (namespace ${rl.namespace_id})`,
    );
  }
  if (c.assets !== undefined) {
    lines.push(`Static assets from ${c.assets.directory ?? ""}`);
  }
  for (const [k, v] of Object.entries(c.vars)) {
    lines.push(`Var ${k} = ${JSON.stringify(v)}`);
  }
  const required = c.secrets?.required ?? [];
  const set = account?.secrets.get(w.name) ?? [];
  const missing = required.filter((s) => !set.includes(s));
  lines.push(
    `Secrets required: ${required.join(", ")}${
      account === undefined
        ? ""
        : missing.length === 0
          ? " (all set)"
          : ` (unset: ${missing.join(", ")})`
    }`,
  );
  if (account !== undefined && missing.length > 0) {
    blockers.push(
      `${w.name} lacks ${missing.join(", ")}: in packages/${path.basename(w.dir)}, run \`pnpm exec wrangler secret put <NAME> --env ${ENV}\` for each (README.md)`,
    );
  }
  if (set.includes("VIZMODE_STANDIN")) {
    blockers.push(
      `${w.name} has a VIZMODE_STANDIN secret: delete it with \`pnpm exec wrangler secret delete VIZMODE_STANDIN --env ${ENV}\``,
    );
  }
  const o = c.observability;
  lines.push(
    `Workers Logs: ${o?.enabled === true ? `on, ${(o.head_sampling_rate ?? 1) * 100}% of requests, query strings ${o.redact_query_string === true ? "redacted" : "kept"}` : "off"}`,
  );
  return { lines, blockers };
}

/** Reads a URL until it answers 200 or the tries run out. */
async function probe(url: string, tries: number): Promise<string> {
  let last = "";
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { redirect: "manual" });
      last = `${r.status}`;
      if (r.ok) {
        return `${r.status} ${(await r.text()).slice(0, 120)}`;
      }
    } catch (error) {
      last = String(error);
    }
    await new Promise((done) => setTimeout(done, 10_000));
  }
  return last;
}

// Build everything the Workers load: the viewer, then vizmode-mcp's
// isolates and static assets. vizmode-auth needs no build.
run(root, "pnpm", ["build"]);

const found = problems(readAll());
if (found.length > 0) {
  fail(found);
}

const account = lookAtAccount();
for (const w of WORKERS) {
  const kvIds = new Map<string, string>();
  for (const kv of readConfig(w.dir, ENV).kv_namespaces) {
    const id = account?.kv.get(provisionedName(w.name, kv.binding));
    if (id !== undefined) {
      kvIds.set(kv.binding, id);
    }
  }
  writeDeployConfig(w, kvIds);
}
// The copies are what wrangler reads, so they are what is checked.
const copies = readAll(DEPLOY_CONFIG);
const copyProblems = problems(copies, { deployCopy: true });
if (copyProblems.length > 0) {
  fail(copyProblems);
}

console.log(
  `\nvizmode deploy: ${dryRun ? "a dry run of " : ""}production, ${
    account === undefined
      ? "without looking at the account (wrangler is not logged in)"
      : "after reading the account"
  }`,
);
const blockers: string[] = [];
for (const w of WORKERS) {
  const plan = await planOf(w, copies[w.name]!.production, account);
  console.log(
    `\n${w.name} (packages/${path.basename(w.dir)}/wrangler.jsonc, env.${ENV}):\n  ${plan.lines.join("\n  ")}`,
  );
  blockers.push(...plan.blockers);
}
if (blockers.length > 0) {
  console.log(`\nBefore a deploy can succeed:\n  ${blockers.join("\n  ")}`);
}

if (dryRun) {
  for (const w of WORKERS) {
    const outdir = path.join(w.dir, ".wrangler", "deploy-dry-run");
    const r = wrangler(w, [
      "deploy",
      "--dry-run",
      "-c",
      DEPLOY_CONFIG,
      "--env",
      ENV,
      "--outdir",
      outdir,
    ]);
    if (!r.ok) {
      console.error(r.out, r.err);
      fail([`${w.name}: wrangler deploy --dry-run failed`]);
    }
    const size = /Total Upload: ([\d.]+) KiB \/ gzip: ([\d.]+) KiB/.exec(r.out);
    console.log(
      `\n${w.name}: bundled and validated, ${
        size === null
          ? "size unknown"
          : `${(Number(size[1]) / 1024).toFixed(2)} MiB (${(Number(size[2]) / 1024).toFixed(2)} MiB gzipped) of ${SIZE_LIMIT_KIB / 1024} MiB`
      }`,
    );
  }
  console.log(
    "\nvizmode deploy: dry run done; nothing was uploaded or created.",
  );
  process.exit(0);
}

if (account === undefined) {
  fail(["wrangler is not logged in: run `pnpm exec wrangler login`"]);
}
if (blockers.length > 0) {
  fail(blockers);
}
if (!args.yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    "\nDeploy both Workers to production? [y/N] ",
  );
  rl.close();
  if (answer.trim().toLowerCase() !== "y") {
    fail(["not confirmed"]);
  }
}

// Without --keep-vars, so that vars set by hand in the dashboard go.
for (const w of WORKERS) {
  run(w.dir, "pnpm", [
    "exec",
    "wrangler",
    "deploy",
    "-c",
    DEPLOY_CONFIG,
    "--env",
    ENV,
  ]);
}

// What a client meets first, on each host. A new custom domain's
// certificate can take a minute or two, hence the retries.
const issuer = varOf(copies["vizmode-auth"]!.production, "VIZMODE_ISSUER");
const origin = varOf(copies["vizmode-mcp"]!.production, "VIZMODE_ORIGIN");
console.log("\nChecking the endpoints:");
for (const url of [
  `${issuer ?? ""}/.well-known/oauth-authorization-server`,
  ...(origin === undefined ? [] : [resourceMetadataUrl(origin)]),
]) {
  console.log(`  ${url}: ${await probe(url, 12)}`);
}
if (issuer !== undefined) {
  const www = `https://www.${new URL(issuer).host}/signin?from=deploy`;
  const r = await fetch(www, { redirect: "manual" }).catch(() => undefined);
  console.log(
    `  ${www}: ${r === undefined ? "unreachable" : `${r.status} to ${r.headers.get("location") ?? "nowhere"}`}`,
  );
}
console.log("\nvizmode deploy: done.");
