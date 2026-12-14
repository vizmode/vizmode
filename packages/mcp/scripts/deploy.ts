/**
 * Deploys the hosted service to production: vizmode-auth on
 * vizmode.ai's sign-in paths, then vizmode-mcp on mcp.vizmode.ai,
 * whose service binding needs vizmode-auth to exist first, then the
 * site (packages/site, the `vizmode` Worker) on the rest of the apex,
 * whose bindings need both.
 *
 *   pnpm --filter @vizmode/mcp deploy:production --dry-run
 *   pnpm --filter @vizmode/mcp deploy:production
 *
 * It builds everything, checks every Worker's `env.production` against
 * scripts/production.ts, and prints what a deploy creates. With
 * --dry-run it then bundles each Worker as wrangler would upload it,
 * and stops. Otherwise it asks before deploying (--yes does not ask).
 *
 * Before the Workers, a deploy publishes the catalog's assets
 * (scripts/catalog.ts): every anatomy figure's version not yet in R2
 * and D1. A dry run checks them against the contract, in memory.
 *
 * A deploy, not a dry run, first requires that HEAD is on GitHub, that
 * the tree has no changes to it, and that CI's fast lane passed it,
 * waiting while that run is in progress (scripts/ci-gate.ts).
 * --skip-ci=<reason> deploys without asking CI, and prints the reason.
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
 *
 * The site is an Astro app, built for production with CLOUDFLARE_ENV
 * into a temporary folder of the deploy's own (VIZMODE_SITE_BUILD,
 * packages/site's scripts/build-dir.ts), never into the checkout's
 * dist/ and public/, which local development and the tests serve
 * (#212). Wrangler deploys it from the config Astro's build writes
 * there (dist/server/wrangler.json), with the production env already
 * applied. It has no resources, so nothing is written back. Its
 * wrangler.deploy.jsonc copy is made all the same, for the checks.
 *
 * So a deploy leaves the checkout's builds as `pnpm build` leaves them:
 * it builds the viewer, vizmode-mcp and the site as `pnpm build` does,
 * since the viewer and vizmode-mcp are built alike for production, and
 * then checks that its build for production changed none of them
 * (scripts/checkout-builds.ts). Its folder, with the dry run's bundles,
 * goes when the deploy ends, however it ends.
 */

import { spawnSync } from "node:child_process";
import dns from "node:dns/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { experimental_readRawConfig } from "wrangler";
import {
  CHUNK_INDEX,
  isChunk,
  KEEP_DAYS,
  keepLiveChunks,
} from "../../site/scripts/chunks.ts";
import { featuredStories } from "@vizmode/site/featured";
import { featuredGone } from "../../site/scripts/featured-gallery.ts";
import {
  CHUNK_PUBLIC,
  chunkBuild,
  playerBuild,
} from "../../site/scripts/player-build.ts";
import { SITE_BUILD, siteBuildDirs } from "../../site/scripts/build-dir.ts";
import { tempDir } from "../../host-local/test/temp.ts";
import { publishCatalog } from "../src/catalog/catalog-publish.ts";
import {
  BUCKET as CATALOG_BUCKET,
  DATABASE as CATALOG_DATABASE,
  assetFiles,
  productionTarget,
} from "./catalog.ts";
import { memoryTarget } from "./catalog-memory.ts";
import { changedBuilds, digestBuilds, keepFile } from "./checkout-builds.ts";
import { requireCi } from "./ci-gate.ts";
import type { Config, Worker } from "./production.ts";
import {
  ENV,
  WORKERS,
  astroKeyProblem,
  billingState,
  problems,
  readAll,
  readConfig,
  resourceMetadataUrl,
  routesOf,
  varOf,
} from "./production.ts";

const DEPLOY_CONFIG = "wrangler.deploy.jsonc";

/**
 * The site's server-island key (production.ts's astroKeyProblem says
 * why it is fixed): the ASTRO_KEY environment variable, or the file the
 * maintainer keeps it in beside the other secrets, outside the repo.
 */
const ASTRO_KEY_FILE = path.join(
  os.homedir(),
  "<private folder>",
);
const astroKey =
  process.env["ASTRO_KEY"] ??
  (fs.existsSync(ASTRO_KEY_FILE)
    ? fs
        .readFileSync(ASTRO_KEY_FILE, "utf8")
        .trim()
        .replace(/^ASTRO_KEY=/, "")
    : undefined);
const root = fileURLToPath(new URL("../../../", import.meta.url));
/** Cloudflare's limit on a Worker's uncompressed upload. */
const SIZE_LIMIT_KIB = 64 * 1024;

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
    "skip-ci": { type: "string" },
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
function run(
  cwd: string,
  command: string,
  argv: string[],
  env: Record<string, string> = {},
): void {
  // A key's value never reaches the terminal.
  const vars = Object.entries(env).map(
    ([k, v]) => `${k}=${/KEY|SECRET/.test(k) ? "(hidden)" : v} `,
  );
  console.log(
    `\n$ ${vars.join("")}${command} ${argv.join(" ")}   (in ${path.relative(root, cwd) || "."})`,
  );
  const r = spawnSync(command, argv, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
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
 * Where this deploy builds what only production runs, and the dry
 * run's bundles: a folder of its own, outside the checkout, removed
 * when the deploy ends.
 */
const build = await tempDir("vizmode-deploy-");

/** The site's build for production, in `build` (site's build-dir.ts). */
const siteDir = path.join(build, "site");
const siteBuild = siteBuildDirs({ [SITE_BUILD]: siteDir });

/**
 * The config wrangler deploys a Worker from: its deploy copy, under the
 * production env; or, for the Astro site, the config the production
 * build wrote, whose env is applied already.
 */
function deployFrom(w: Worker): string[] {
  return w.astro === true
    ? ["-c", path.join(siteBuild.out, "server", "wrangler.json")]
    : ["-c", DEPLOY_CONFIG, "--env", ENV];
}

/**
 * Whether the site keeps public pages at the edge (its edge-cache.ts):
 * only where vizmode-mcp has CLOUDFLARE_PURGE_TOKEN to purge them with
 * (src/purge/), as the account says. Without it, or with the account
 * unread, nothing is kept at the edge, so nothing needs purging, and
 * "at once" holds. The committed config says off (production.ts checks
 * it); the site's deploy says on, with --var, only here.
 */
function edgeCacheOn(account: Account | undefined): boolean {
  return (
    account?.secrets.get("vizmode-mcp")?.includes("CLOUDFLARE_PURGE_TOKEN") ===
    true
  );
}

/** The site's edge cache, as the deploy's plan says it. */
function edgeCacheLine(account: Account | undefined): string {
  return edgeCacheOn(account)
    ? "Edge cache: on (vizmode-mcp has CLOUDFLARE_PURGE_TOKEN: public pages are kept at the edge and purged by tag as they change)"
    : account === undefined
      ? "Edge cache: on only if vizmode-mcp has CLOUDFLARE_PURGE_TOKEN; off otherwise"
      : "Edge cache: off (vizmode-mcp has no CLOUDFLARE_PURGE_TOKEN: nothing is kept at the edge, and purges are only logged; set the secret and deploy again to turn it on)";
}

/** What the site's deploy adds: its edge cache on, where it may be. */
function siteVars(w: Worker, account: Account | undefined): string[] {
  return w.name === "vizmode" && edgeCacheOn(account)
    ? ["--var", "VIZMODE_EDGE_CACHE:on"]
    : [];
}

/**
 * The copy wrangler deploys from: wrangler.jsonc as wrangler reads it,
 * comments dropped, with the KV namespace's id where a failed first
 * deploy left one. Its paths are relative, so it sits beside the
 * original.
 */
function writeDeployConfig(
  w: Worker,
  kvIds: Map<string, string>,
  d1Ids: Map<string, string>,
): void {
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
  // A D1 database by its name: the one the account has, or one wrangler
  // provisions on the first deploy.
  for (const d1 of production?.d1_databases ?? []) {
    const id = d1Ids.get(d1.database_name ?? "");
    if (id !== undefined) {
      d1.database_id = id;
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
  /** D1 database names to ids. */
  readonly d1: Map<string, string>;
  /** Each R2 bucket's state. */
  readonly r2: Map<string, "exists" | "absent" | "r2-disabled">;
}

function lookAtAccount(): Account | undefined {
  const auth = WORKERS[0]!;
  // wrangler whoami exits 0 when not logged in, too.
  const who = wrangler(auth, ["whoami"]);
  if (!who.ok || who.out.includes("You are not authenticated")) {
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
  const d1 = new Map<string, string>();
  const databases = wrangler(auth, ["d1", "list", "--json"]);
  if (databases.ok) {
    for (const db of JSON.parse(databases.out) as {
      uuid: string;
      name: string;
    }[]) {
      d1.set(db.name, db.uuid);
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
  return { secrets, kv, d1, r2 };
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
    if (r.customDomain && exists === true) {
      lines.push(`Custom domain ${r.pattern}: kept`);
    } else if (r.customDomain && (await resolves(r.pattern))) {
      // The apex has the placeholder record vizmode-auth's routes
      // needed. A custom domain replaces it with its own record:
      // wrangler asks first when run in a terminal, and replaces it
      // without asking otherwise. Routes on the host keep their paths.
      lines.push(
        `Custom domain ${r.pattern}: the host has a DNS record already (the apex's placeholder, for vizmode-auth's routes); the custom domain replaces it with its own, and wrangler asks before it does. Routes on the host keep their paths, and every other path is this Worker's`,
      );
    } else if (r.customDomain) {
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
  for (const d of c.d1_databases) {
    const name = d.database_name ?? "";
    lines.push(
      `D1 database ${d.binding}: "${name}" ${
        account === undefined
          ? "is created unless the account has it"
          : account.d1.has(name)
            ? "exists and is used"
            : "is created"
      }; then \`review reads backfill --yes\` fills it (scripts/review-reads.ts)`,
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
  if (classes.length > 0) {
    lines.push(
      `Durable Objects: ${classes.join(", ")} (SQLite; migrations ${tags}, applied once)`,
    );
  }
  for (const s of c.services ?? []) {
    lines.push(
      `Service binding ${s.binding}: ${s.service}#${s.entrypoint ?? "default"}`,
    );
  }
  for (const l of c.worker_loaders) {
    lines.push(`Worker Loader ${l.binding} (Workers Paid)`);
  }
  for (const w of c.workflows ?? []) {
    lines.push(
      `Workflow ${w.binding}: "${w.name}" (${w.class_name}), made by the deploy if new`,
    );
  }
  for (const rl of c.ratelimits) {
    lines.push(
      `Rate limit ${rl.name}: ${rl.simple.limit} per ${rl.simple.period} s (namespace ${rl.namespace_id})`,
    );
  }
  if (w.astro === true) {
    const problem = astroKeyProblem(astroKey);
    lines.push(
      `Server islands' key ASTRO_KEY: ${problem === null ? "set, the same for every deploy" : "not usable"}`,
    );
    if (problem !== null) {
      blockers.push(`${w.name}: ${problem}`);
    }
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
    required.length === 0
      ? "Secrets required: none"
      : `Secrets required: ${required.join(", ")}${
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
  if (w.name === "vizmode") {
    lines.push(edgeCacheLine(account));
  }
  if (w.name === "vizmode-mcp") {
    lines.push(
      "Read model: after deploying, fill it with `pnpm --filter @vizmode/mcp review reads backfill --yes`, then `review reads verify` (scripts/review-reads.ts)",
    );
  }
  if (w.name === "vizmode-auth") {
    // Billing is off, and nobody offered minutes to buy, until both
    // Stripe keys exist; that is never a blocker. A secret's value
    // can't be read here, so the Worker itself keeps billing off if
    // the key isn't a restricted one (vizmode-auth's billing.ts).
    const billing = billingState(
      c,
      account === undefined ? undefined : (account.secrets.get(w.name) ?? []),
    );
    lines.push(
      billing.on
        ? "Billing: on if STRIPE_SECRET_KEY is a restricted key (rk_); Stripe's keys are set, so minutes can be bought"
        : account === undefined
          ? "Billing: on only if STRIPE_SECRET_KEY (a restricted key, rk_) and STRIPE_WEBHOOK_SECRET are set"
          : `Billing: off, free minutes only (unset: ${billing.lacks.join(", ")}; README.md, "Billing")`,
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

if (!dryRun) {
  const reason = args["skip-ci"];
  if (reason === undefined) {
    await requireCi(root, fail);
  } else {
    console.log(
      `vizmode deploy: NOT ASKING CI whether HEAD passed, because: ${reason.trim() === "" ? "(no reason given)" : reason}`,
    );
  }
}

// Build everything the Workers load: the viewer, then vizmode-mcp's
// isolates and static assets. vizmode-auth needs no build. Then the
// site again, for production, in this deploy's own folder, since the
// root build makes its local development's.
run(root, "pnpm", ["build"]);
const checkout = digestBuilds(root);
for (const w of WORKERS) {
  if (w.astro === true) {
    // The player's chunks the live site still serves for pages made
    // before this deploy, which this one must go on serving
    // (site/scripts/chunks.ts). Read only; a dry run fetches them too,
    // so what it bundles is what a deploy would upload.
    const live = varOf(readConfig(w.dir, ENV), "VIZMODE_ORIGIN");
    if (live !== undefined) {
      const kept = await keepLiveChunks(live, siteBuild.kept!);
      console.log(
        `vizmode deploy: keeping ${kept.length} chunk${kept.length === 1 ? "" : "s"} of earlier builds that ${live} serves${kept.length === 0 ? "" : `: ${kept.join(", ")}`}`,
      );
      // The home page's featured stories are a copy made at build
      // (site/src/featured.ts): one its author has since taken out of
      // the gallery, or deleted, must come off at this deploy. A dry
      // run, as CI's, says so; a deploy refuses.
      const gone = await featuredGone(
        live,
        featuredStories().map(({ story }) => ({
          id: story.id,
          title: story.title,
        })),
      ).catch((err: unknown) => [
        `could not check the featured stories: ${err instanceof Error ? err.message : String(err)}`,
      ]);
      if (gone !== null) {
        if (!dryRun) {
          fail(gone);
        }
        console.log(gone.map((l) => `vizmode deploy: ${l}`).join("\n"));
      }
    }
    // The Cloudflare plugin points the package's .wrangler/deploy at
    // the build it last made, whatever its folder: put back as the
    // checkout had it, after the build, or as the deploy exits.
    const pointer = keepFile(
      path.join(w.dir, ".wrangler", "deploy", "config.json"),
    );
    process.once("exit", pointer);
    run(w.dir, "pnpm", ["run", "build"], {
      CLOUDFLARE_ENV: ENV,
      [SITE_BUILD]: siteDir,
      ...(astroKey === undefined ? {} : { ASTRO_KEY: astroKey }),
    });
    pointer();
    process.off("exit", pointer);
  }
}
// The build for production changed nothing the checkout serves (#212).
const touched = changedBuilds(checkout, digestBuilds(root));
if (touched.length > 0) {
  fail([
    `the build for production changed the checkout's own build, which it must leave as \`pnpm build\` left it (run \`pnpm build\` to restore it):`,
    ...touched.slice(0, 10).map((f) => `  ${f}`),
    ...(touched.length > 10 ? [`  and ${touched.length - 10} more`] : []),
  ]);
}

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
  writeDeployConfig(w, kvIds, account?.d1 ?? new Map<string, string>());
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

// The catalog's assets (scripts/catalog.ts), checked against the
// contract as a publish would check them, in memory.
{
  const files = assetFiles();
  const checked = await publishCatalog(
    memoryTarget(),
    files,
    new Date().toISOString(),
  ).catch((err: unknown) =>
    fail([err instanceof Error ? err.message : String(err)]),
  );
  console.log(
    `\nvizmode deploy: the catalog's ${files.length} asset files check (${checked.indexed} assets); a deploy publishes any new version to ${CATALOG_BUCKET} and ${CATALOG_DATABASE} before the Workers`,
  );
}

if (dryRun) {
  for (const w of WORKERS) {
    const outdir = path.join(build, "dry-run", w.name);
    const r = wrangler(w, [
      "deploy",
      "--dry-run",
      ...deployFrom(w),
      ...siteVars(w, account),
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
    "\nDeploy all three Workers to production? [y/N] ",
  );
  rl.close();
  if (answer.trim().toLowerCase() !== "y") {
    fail(["not confirmed"]);
  }
}

// The catalog's assets first, so no Worker is live before a version it
// may be asked for (scripts/catalog.ts). It only adds.
{
  const done = await publishCatalog(
    await productionTarget(),
    assetFiles(),
    new Date().toISOString(),
  ).catch((err: unknown) =>
    fail([`the catalog: ${err instanceof Error ? err.message : String(err)}`]),
  );
  console.log(
    `\nvizmode deploy: the catalog: ${done.uploaded} objects uploaded, ${done.current.length} assets made current${done.current.length === 0 ? "" : ` (${done.current.join(", ")})`}, ${done.indexed} in the index`,
  );
}

// Without --keep-vars, so that vars set by hand in the dashboard go.
for (const w of WORKERS) {
  run(w.dir, "pnpm", [
    "exec",
    "wrangler",
    "deploy",
    ...deployFrom(w),
    ...siteVars(w, account),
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
const site = varOf(copies["vizmode"]!.production, "VIZMODE_ORIGIN");
if (site !== undefined) {
  for (const p of ["/", "/mcp", "/privacy", "/terms", "/gallery"]) {
    console.log(`  ${site}${p}: ${await probe(`${site}${p}`, 12)}`);
  }
  // The viewer's API answers on the site, as JSON: signed out, 401. A
  // route that never reaches the Worker gets the 404 page instead, and
  // the owner's player loads nothing.
  {
    const r = await fetch(`${site}/api/explainers`).catch(() => undefined);
    const json = (r?.headers.get("content-type") ?? "").includes("json");
    const answered = r?.status === 401 && json;
    console.log(
      `  ${site}/api/explainers: ${answered ? "the viewer API answers (401 signed out)" : `NOT THE VIEWER API: ${r?.status ?? "unreachable"} ${r?.headers.get("content-type") ?? ""}`}`,
    );
    if (!answered) {
      process.exitCode = 1;
    }
  }
  // The site's player, where it is really served: static assets
  // redirect a .html address, and only the production edge does, so no
  // local test sees the document's own headers. It must be sandboxed
  // and reach nothing, and be kept for good, since its address is its
  // digest; and it must be this build's, the one every story page frames.
  const player = playerBuild();
  if (player === null) {
    console.log("  the site's player: NOT BUILT");
    process.exitCode = 1;
  } else {
    const r = await fetch(`${site}${player.path}`).catch(() => undefined);
    const csp = r?.headers.get("content-security-policy") ?? "";
    const cache = r?.headers.get("cache-control") ?? "";
    const sealed =
      r?.ok === true &&
      csp.startsWith("sandbox allow-scripts;") &&
      csp.includes("connect-src 'none'") &&
      !csp.includes(",");
    const kept = /\bimmutable\b/.test(cache) && /max-age=31536000/.test(cache);
    console.log(
      `  ${site}${player.path}: ${sealed ? `sandboxed at ${r.url}` : `NOT SANDBOXED at ${r?.url ?? "nowhere"} (${r?.status ?? "unreachable"}): ${csp}`}; ${kept ? "kept for good" : `NOT KEPT: cache-control ${cache}`}`,
    );
    if (!sealed || !kept) {
      process.exitCode = 1;
    }
    // Every page that plays a story frames this build's player. The
    // edge may serve its copy of the home page until it revalidates, a
    // moment after the deploy, so this asks again for up to 30 seconds.
    let framed = false;
    for (let tries = 0; tries < 10 && !framed; tries += 1) {
      if (tries > 0) {
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
      const home = await fetch(site, { cache: "no-store" })
        .then((h) => h.text())
        .catch(() => "");
      framed = home.includes(player.path);
    }
    console.log(
      `  ${site}/: ${framed ? "frames this build's player" : `DOES NOT FRAME ${player.path}`}`,
    );
    if (!framed) {
      process.exitCode = 1;
    }
  }
  // The player's chunks, which the page around it fetches for it: each
  // of this build's, and of the earlier builds kept for pages made
  // before this deploy (site/scripts/chunks.ts), served whole, as the
  // bytes its digest names, kept for good and readable from any
  // origin; and their index, never kept.
  const own = Object.values(chunkBuild() ?? {});
  const index = await fetch(`${site}/${CHUNK_PUBLIC}/${CHUNK_INDEX}`)
    .then(async (r) => ({
      cache: r.headers.get("cache-control") ?? "",
      chunks: Object.keys(
        ((await r.json()) as { chunks?: Record<string, string> }).chunks ?? {},
      ),
    }))
    .catch(() => null);
  if (own.length === 0 || index === null) {
    console.log(
      `  ${site}/${CHUNK_PUBLIC}/: ${own.length === 0 ? "NO CHUNKS BUILT" : `NO ${CHUNK_INDEX}`}`,
    );
    process.exitCode = 1;
  } else {
    const fresh = !/\bimmutable\b/.test(index.cache);
    const listed = own.every((f) => index.chunks.includes(f));
    console.log(
      `  ${site}/${CHUNK_PUBLIC}/${CHUNK_INDEX}: ${listed ? `lists this build's ${own.length} chunks and ${index.chunks.length - own.length} kept of the last ${KEEP_DAYS} days` : "DOES NOT LIST THIS BUILD'S CHUNKS"}; ${fresh ? "not kept" : `KEPT: ${index.cache}`}`,
    );
    if (!listed || !fresh) {
      process.exitCode = 1;
    }
    for (const file of index.chunks) {
      const r = await fetch(`${site}/${CHUNK_PUBLIC}/${file}`).catch(
        () => undefined,
      );
      const bytes =
        r?.ok === true ? new Uint8Array(await r.arrayBuffer()) : null;
      const whole = bytes !== null && isChunk(file, bytes);
      const cache = r?.headers.get("cache-control") ?? "";
      const kept =
        /\bimmutable\b/.test(cache) && /max-age=31536000/.test(cache);
      const open = r?.headers.get("access-control-allow-origin") === "*";
      console.log(
        `  ${site}/${CHUNK_PUBLIC}/${file}: ${whole ? "whole" : `NOT ITS BYTES (${r?.status ?? "unreachable"})`}; ${kept ? "kept for good" : `NOT KEPT: ${cache}`}; ${open ? "readable from any origin" : "NOT READABLE FROM OTHER ORIGINS"}`,
      );
      if (!whole || !kept || !open) {
        process.exitCode = 1;
      }
    }
  }
}
console.log(`\n${edgeCacheLine(account)}`);
console.log(
  "Next: fill the read model the site reads, until which the gallery is empty and stories are not found:\n  pnpm --filter @vizmode/mcp review reads backfill --yes\n  pnpm --filter @vizmode/mcp review reads verify",
);
console.log(
  process.exitCode === 1
    ? "\nvizmode deploy: done, but a check above failed."
    : "\nvizmode deploy: done.",
);
