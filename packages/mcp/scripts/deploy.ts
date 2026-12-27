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
 * It builds everything, checks every Worker's production config
 * against scripts/production.ts, and prints what a deploy creates. With
 * --dry-run it then bundles each Worker as it would be uploaded
 * (wrangler's dry run, and `cf deploy --dry-run` for the site), checks
 * that vizmode-auth's and vizmode-mcp's startup, as Cloudflare would
 * time it, is within its budget, well inside the one second past which
 * an upload is refused (scripts/startup.ts), and stops. Otherwise it
 * asks before deploying (--yes does not ask), and a deploy that
 * Cloudflare timed over that budget ends failed, though deployed.
 *
 * Before the Workers, a deploy publishes the catalog's assets
 * (scripts/catalog.ts): every anatomy figure's version not yet in R2
 * and D1. A dry run checks them against the contract, in memory.
 *
 * Main deploys itself: CI's deploy job (.github/workflows/ci.yml) runs
 * this with --yes once every other job of the commit's run has passed.
 * Run by hand it is the deliberate path, for a deploy when CI can't, a
 * hotfix with GitHub down for one.
 *
 * A deploy, not a dry run, first requires that the tree has no changes
 * to it and that CI's fast lane passed HEAD (scripts/ci-gate.ts). In
 * CI's deploy job its `needs` says so, and nothing is asked. Elsewhere
 * HEAD must be on GitHub, and the gate waits while its run is in
 * progress. --skip-ci=<reason> deploys without asking CI, and prints
 * the reason.
 *
 * It signs in one of two ways. CLOUDFLARE_API_TOKEN, with the account
 * in CLOUDFLARE_ACCOUNT_ID, as CI's deploy job has them: wrangler and
 * `cf` both take the token over any stored login, so they reach the
 * same account by construction. The token is verified at the account's
 * endpoint, or the user's, since an account-owned token cannot read
 * /user, which `wrangler whoami` asks; so whoami is not asked. Otherwise
 * the logins on this computer: wrangler's, read with whoami, and `cf`'s
 * own profile, checked to reach the same account.
 *
 * Signed in either way, both modes also look at the account, reading
 * only: which required secrets are set, whether the KV namespace and R2
 * bucket exist, whether R2 is enabled at all, and whether vizmode.ai has
 * the DNS record its routes need. A deploy refuses to start while
 * anything it would fail on is missing.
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
 * The site is an Astro app on @astrojs/cloudflare 15, configured in its
 * cloudflare.config.ts, not wrangler.jsonc. It is built in that file's
 * `production` mode (`pnpm run build:production`) into a temporary
 * folder of the deploy's own (VIZMODE_SITE_BUILD, packages/site's
 * scripts/build-dir.ts), never into the checkout's dist/ and public/,
 * which local development and the tests serve (#212). The Cloudflare
 * plugin writes its Build Output under the site's package whatever the
 * folder, so the deploy keeps the checkout's aside while it builds,
 * moves its own into its folder, and puts the checkout's back. `cf`
 * deploys that Build Output (`cf deploy --prebuilt`), as the adapter
 * now requires: wrangler refuses one. Its edge cache is a var of the
 * build (VIZMODE_DEPLOY_EDGE_CACHE), since `cf deploy` takes no --var.
 * The site has no resources, so nothing is written back, and no copy.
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
import {
  BUILD_OUTPUT,
  SITE_BUILD,
  siteBuildDirs,
} from "../../site/scripts/build-dir.ts";
import { tempDir } from "../../host-local/test/temp.ts";
import { publishCatalog } from "../src/catalog/catalog-publish.ts";
import {
  BUCKET as CATALOG_BUCKET,
  DATABASE as CATALOG_DATABASE,
  assetFiles,
  productionTarget,
} from "./catalog.ts";
import { memoryTarget } from "./catalog-memory.ts";
import {
  changedBuilds,
  digestBuilds,
  keepFolder,
  moveFolder,
} from "./checkout-builds.ts";
import { requireCi } from "./ci-gate.ts";
import type { Metafile, Startup } from "./startup.ts";
import {
  STARTUP_BUDGET_MS,
  STARTUP_LIMIT_MS,
  estimate,
  estimateLine,
  measureReference,
  measureStartup,
  reportedStartup,
  scriptProblems,
  scriptSummary,
  startupProblems,
} from "./startup.ts";
import { envToken, givenAccount, verifyToken } from "./cloudflare-api.ts";
import type { Config, Pair, Worker } from "./production.ts";
import {
  ENV,
  WORKERS,
  astroKeyProblem,
  billingState,
  builtSite,
  builtSiteProblems,
  problems,
  readAll,
  resourceMetadataUrl,
  routesOf,
  varOf,
} from "./production.ts";

const DEPLOY_CONFIG = "wrangler.deploy.jsonc";

/**
 * The site's server-island key (production.ts's astroKeyProblem says
 * why it is fixed), from the ASTRO_KEY environment variable: the
 * maintainer keeps it with the other secrets, outside the repo.
 */
const astroKey = process.env["ASTRO_KEY"]?.trim();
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

/** The site's Worker (packages/site), the one `cf` deploys. */
const SITE = WORKERS.find((w) => w.astro === true)!;

/** The site's own `cf`, which deploys it (packages/site's devDependency). */
const CF = path.join(SITE.dir, "node_modules", ".bin", "cf");

/**
 * The `cf` profile VizMode's deploys sign in with on a computer: a login
 * kept apart from any other Cloudflare account there, named in every
 * call, since the deploy runs `cf` in a folder outside the checkout,
 * where a profile bound to the checkout (`cf auth activate`) does not
 * reach. CLOUDFLARE_AUTH_PROFILE names another. With CLOUDFLARE_API_TOKEN
 * set, `cf` takes the token over any profile, so none is named.
 */
const CF_PROFILE = process.env["CLOUDFLARE_AUTH_PROFILE"] ?? "vizmode";

/** How to sign that profile in, for a blocker to say. */
const CF_SIGN_IN = `\`pnpm --filter @vizmode/site exec cf auth create ${CF_PROFILE}\``;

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
  // A key's value never reaches the terminal, nor an account's id, so
  // a deploy's log can be shared as it is.
  const vars = Object.entries(env).map(
    ([k, v]) => `${k}=${/KEY|SECRET|TOKEN|ACCOUNT/.test(k) ? "(hidden)" : v} `,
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

/**
 * Deploys a Worker with wrangler as `run` runs a command, and returns
 * what wrangler printed, shown once it ends, for its report to be read:
 * Cloudflare's startup time, for one.
 */
function deployWithWrangler(w: Worker): string {
  const argv = [
    "exec",
    "wrangler",
    "deploy",
    "-c",
    DEPLOY_CONFIG,
    "--env",
    ENV,
  ];
  console.log(
    `\n$ pnpm ${argv.join(" ")}   (in ${path.relative(root, w.dir) || "."})`,
  );
  const r = spawnSync("pnpm", argv, {
    cwd: w.dir,
    stdio: ["inherit", "pipe", "pipe"],
    encoding: "utf8",
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  process.stdout.write(r.stdout ?? "");
  process.stderr.write(r.stderr ?? "");
  if (r.status !== 0) {
    console.error(`\nvizmode deploy: that failed; nothing after it ran.`);
    process.exit(r.status ?? 1);
  }
  return `${r.stdout}${r.stderr}`;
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

/**
 * The site's build for production, in `build` (site's build-dir.ts):
 * its Build Output moved to `siteDir`'s `.cloudflare/output`, where
 * `cf deploy --prebuilt`, run in `siteDir`, finds it.
 */
const siteDir = path.join(build, "site");
const siteBuild = siteBuildDirs({ [SITE_BUILD]: siteDir });

/**
 * Where the checkout's own Build Output waits while production's is
 * built: beside it, in the checkout, so it outlives the deploy's
 * folder however the deploy ends, and is put back from there.
 */
const CHECKOUT_OUTPUT_KEPT = path.join(
  path.dirname(BUILD_OUTPUT),
  "output-kept",
);

/**
 * Runs the site's `cf`, its output captured: in `siteDir`, where it
 * reads cloudflare.config.ts, unless `cwd` says otherwise.
 */
function cf(
  argv: string[],
  env: Record<string, string> = {},
  cwd: string = siteDir,
): { ok: boolean; out: string; err: string } {
  const r = spawnSync(CF, argv, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0", ...env },
  });
  return { ok: r.status === 0, out: r.stdout, err: r.stderr };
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

/**
 * What the site's build for production is told: its edge cache on,
 * where it may be (cloudflare.config.ts reads it), and the server
 * islands' key.
 */
function siteBuildEnv(account: Account | undefined): Record<string, string> {
  return {
    [SITE_BUILD]: siteDir,
    ...(astroKey === undefined ? {} : { ASTRO_KEY: astroKey }),
    ...(edgeCacheOn(account) ? { VIZMODE_DEPLOY_EDGE_CACHE: "on" } : {}),
  };
}

/**
 * The copy wrangler deploys vizmode-auth or vizmode-mcp from:
 * wrangler.jsonc as wrangler reads it, comments dropped, with the KV
 * namespace's id where a failed first deploy left one. Its paths are
 * relative, so it sits beside the original.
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
  /**
   * How wrangler and `cf` sign in: the logins on this computer, or
   * CLOUDFLARE_API_TOKEN, an account's own token or a user's.
   */
  readonly credential: "login" | "account token" | "user token";
  /**
   * The account wrangler deploys vizmode-auth and vizmode-mcp to, which
   * `cf` is told to deploy the site to (CLOUDFLARE_ACCOUNT_ID); null
   * where wrangler's login reaches several and none is named.
   */
  readonly id: string | null;
  /**
   * The accounts `cf`'s own login reaches; null when it could not say;
   * "shared" where `cf` signs in with wrangler's token and account, from
   * the environment.
   */
  readonly cf: string[] | "shared" | null;
  /** What `cf` said when it could not list them: often, no sign-in. */
  readonly cfError: string | null;
  /** Each Worker's secret names; null for a Worker that does not exist. */
  readonly secrets: Map<string, string[] | null>;
  /** KV titles to ids. */
  readonly kv: Map<string, string>;
  /** D1 database names to ids. */
  readonly d1: Map<string, string>;
  /** Each R2 bucket's state. */
  readonly r2: Map<string, "exists" | "absent" | "r2-disabled">;
}

/**
 * What `cf` is told about signing in: the profile, on a computer; with
 * CLOUDFLARE_API_TOKEN, nothing, since it takes the token itself.
 */
function cfAuth(account: Account | undefined): Record<string, string> {
  return account !== undefined && account.credential !== "login"
    ? {}
    : { CLOUDFLARE_AUTH_PROFILE: CF_PROFILE };
}

/**
 * How wrangler and `cf` sign in, and the account they reach: with
 * CLOUDFLARE_API_TOKEN, verified, in the account CLOUDFLARE_ACCOUNT_ID
 * names; otherwise with the logins on this computer. Undefined where
 * wrangler has no login and there is no token.
 */
async function signIn(): Promise<
  Pick<Account, "credential" | "id" | "cf" | "cfError"> | undefined
> {
  const token = envToken();
  if (token !== undefined) {
    const named = givenAccount();
    if (named === undefined) {
      fail([
        "CLOUDFLARE_API_TOKEN is set without CLOUDFLARE_ACCOUNT_ID: a token deploys to the one account named beside it",
      ]);
    }
    const kind = await verifyToken(token, named).catch((err: unknown) =>
      fail([err instanceof Error ? err.message : String(err)]),
    );
    // `cf` reads the same two variables as wrangler, and takes the token
    // over any profile: it reaches this account because wrangler does.
    return {
      credential: `${kind} token`,
      id: named,
      cf: "shared",
      cfError: null,
    };
  }
  const auth = WORKERS[0]!;
  // With --json, wrangler whoami exits 1 when not logged in.
  const who = wrangler(auth, ["whoami", "--json"]);
  if (!who.ok) {
    return undefined;
  }
  const accounts = (
    JSON.parse(who.out) as { accounts?: { id: string }[] }
  ).accounts?.map((a) => a.id);
  const named = givenAccount();
  const id =
    named !== undefined ? named : accounts?.length === 1 ? accounts[0]! : null;
  // `cf` keeps its own login, which may be another account's, or none.
  // Asked from the repository's root, which holds no project, since in
  // the site's folder cf loads cloudflare.config.ts, which refuses to
  // load without a mode, for an API command too.
  const signedIn = cf(
    ["accounts", "list"],
    { CLOUDFLARE_AUTH_PROFILE: CF_PROFILE },
    root,
  );
  let cfAccounts: string[] | null = null;
  let cfError: string | null = null;
  try {
    cfAccounts = (
      JSON.parse(signedIn.ok ? signedIn.out : "") as { id: string }[]
    ).map((a) => a.id);
  } catch {
    cfError =
      signedIn.err
        .split("\n")
        .map((l) => l.replace(/^[│┌└\s]+/, "").trim())
        .find((l) => l !== "" && l !== "Error") ?? "no answer";
  }
  return { credential: "login", id, cf: cfAccounts, cfError };
}

async function lookAtAccount(
  configs: Record<string, Pair>,
): Promise<Account | undefined> {
  const signed = await signIn();
  if (signed === undefined) {
    return undefined;
  }
  const auth = WORKERS[0]!;
  const secrets = new Map<string, string[] | null>();
  for (const w of WORKERS) {
    const r = wrangler(
      w,
      w.astro === true
        ? // The site has no wrangler.jsonc: it is named.
          ["secret", "list", "--name", w.name, "--format", "json"]
        : [
            "secret",
            "list",
            "-c",
            "wrangler.jsonc",
            "--env",
            ENV,
            "--format",
            "json",
          ],
    );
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
    for (const b of configs[w.name]!.production.r2_buckets) {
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
  return { ...signed, secrets, kv, d1, r2 };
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
    lines.push(
      `Static assets from ${c.assets.directory ?? "its Build Output"}`,
    );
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
  if (w.astro === true) {
    lines.push(edgeCacheLine(account));
    lines.push(
      `Deployed by \`cf deploy --prebuilt\` from its Build Output, built in cloudflare.config.ts's ${ENV} mode${
        account === undefined
          ? ""
          : account.id === null
            ? ""
            : `, to wrangler's account${account.cf === "shared" ? ", with the same token" : account.cf === null ? " (cf could not list its accounts)" : account.cf.includes(account.id) ? ", which cf reaches" : " (cf DOES NOT reach it)"}`
      }`,
    );
    if (account !== undefined) {
      if (account.id === null) {
        blockers.push(
          "wrangler's login reaches several accounts: name the one to deploy to in CLOUDFLARE_ACCOUNT_ID",
        );
      } else if (account.cf === "shared") {
        // One token and one account, read by both from the environment.
      } else if (account.cf === null) {
        blockers.push(
          `cf could not list the accounts its profile "${CF_PROFILE}" reaches ("${account.cfError ?? ""}"); if it is not signed in (cf keeps logins of its own, apart from wrangler's), run ${CF_SIGN_IN}`,
        );
      } else if (!account.cf.includes(account.id)) {
        blockers.push(
          `cf's profile "${CF_PROFILE}" does not reach the account wrangler deploys to: sign it in to that account, with ${CF_SIGN_IN}`,
        );
      }
    }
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

// The configs as committed, checked before anything is built.
const committed = await readAll();
const found = problems(committed);
if (found.length > 0) {
  fail(found);
}

// Read before the site's build, which is told whether its edge cache
// may be on.
const account = await lookAtAccount(committed);

// Build everything the Workers load: the viewer, then vizmode-mcp's
// isolates and static assets. vizmode-auth needs no build. Then the
// site again, for production, in this deploy's own folder, since the
// root build makes its local development's.
run(root, "pnpm", ["build"]);
const checkout = digestBuilds(root);
{
  // The player's chunks the live site still serves for pages made
  // before this deploy, which this one must go on serving
  // (site/scripts/chunks.ts). Read only; a dry run fetches them too,
  // so what it bundles is what a deploy would upload.
  const live = varOf(committed[SITE.name]!.production, "VIZMODE_ORIGIN");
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
  // The Cloudflare plugin writes its Build Output under the site's
  // package whatever the build's folder: the checkout's is kept aside
  // while production's is built, and put back after, or as the deploy
  // exits.
  const restore = keepFolder(BUILD_OUTPUT, CHECKOUT_OUTPUT_KEPT);
  process.once("exit", restore);
  run(SITE.dir, "pnpm", ["run", "build:production"], siteBuildEnv(account));
  moveFolder(BUILD_OUTPUT, siteBuild.output);
  restore();
  process.off("exit", restore);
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

// What `cf` uploads is the Build Output: it must be the committed
// production config, with the edge cache this deploy chose.
const built = builtSite(siteBuild.output);
{
  const source = committed[SITE.name]!.production;
  const builtProblems = builtSiteProblems(built, {
    ...source,
    vars: {
      ...source.vars,
      VIZMODE_EDGE_CACHE: edgeCacheOn(account) ? "on" : "off",
    },
  });
  if (builtProblems.length > 0) {
    fail(builtProblems);
  }
}

for (const w of WORKERS) {
  if (w.astro === true) {
    continue;
  }
  const kvIds = new Map<string, string>();
  for (const kv of committed[w.name]!.production.kv_namespaces) {
    const id = account?.kv.get(provisionedName(w.name, kv.binding));
    if (id !== undefined) {
      kvIds.set(kv.binding, id);
    }
  }
  writeDeployConfig(w, kvIds, account?.d1 ?? new Map<string, string>());
}
// The copies are what wrangler reads, so they are what is checked; the
// site's is its source, its Build Output checked against it above.
const copies = await readAll(DEPLOY_CONFIG);
const copyProblems = problems(copies, { deployCopy: true });
if (copyProblems.length > 0) {
  fail(copyProblems);
}

console.log(
  `\nvizmode deploy: ${dryRun ? "a dry run of " : ""}production, ${
    account === undefined
      ? "without looking at the account (wrangler is not logged in)"
      : `after reading the account (signed in with ${account.credential === "login" ? "this computer's logins" : `CLOUDFLARE_API_TOKEN, ${account.credential === "account token" ? "the account's own token" : "a user's token"}`})`
  }`,
);
const blockers: string[] = [];
for (const w of WORKERS) {
  const plan = await planOf(
    w,
    w.astro === true ? built.config : copies[w.name]!.production,
    account,
  );
  console.log(
    `\n${w.name} (packages/${path.basename(w.dir)}/${w.astro === true ? `cloudflare.config.ts, mode ${ENV}` : `wrangler.jsonc, env.${ENV}`}):\n  ${plan.lines.join("\n  ")}`,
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
  let reference: Startup | undefined;
  for (const w of WORKERS) {
    const outdir = path.join(build, "dry-run", w.name);
    const r =
      w.astro === true
        ? cf(["deploy", "--prebuilt", "--mode", ENV, "--dry-run"])
        : wrangler(w, [
            "deploy",
            "--dry-run",
            "-c",
            DEPLOY_CONFIG,
            "--env",
            ENV,
            "--outdir",
            outdir,
            // The upload as it would be sent, for its startup to be
            // measured, and esbuild's account of the script.
            "--outfile",
            `${outdir}.bundle`,
            "--metafile",
            `${outdir}.meta.json`,
          ]);
    if (!r.ok) {
      console.error(r.out, r.err);
      fail([
        `${w.name}: ${w.astro === true ? "cf" : "wrangler"} deploy --dry-run failed`,
      ]);
    }
    // cf writes its report to stderr, wrangler to stdout.
    const size = /Total Upload: ([\d.]+) KiB \/ gzip: ([\d.]+) KiB/.exec(
      r.out + r.err,
    );
    // Its startup, as Cloudflare will time it when it is uploaded
    // (scripts/startup.ts): its script's size and what it holds, then
    // the startup itself.
    let startupLine = "";
    if (w.astro !== true) {
      const meta = JSON.parse(
        fs.readFileSync(`${outdir}.meta.json`, "utf8"),
      ) as Metafile;
      // The reference Worker, measured once on this machine, takes
      // its speed out of the estimate.
      reference ??= measureReference(w.dir, path.join(build, "reference"));
      const startup = estimate(
        measureStartup(w.dir, `${outdir}.bundle`),
        reference,
      );
      const found = [
        // The metafile names modules from the Worker's directory.
        ...scriptProblems(meta, (input) =>
          fs.readFileSync(path.resolve(w.dir, input), "utf8"),
        ),
        ...startupProblems(w.name, startup),
      ];
      if (found.length > 0) {
        fail(found.map((p) => `${w.name}: ${p}`));
      }
      startupLine = `; ${estimateLine(startup)}; ${scriptSummary(meta)}`;
    }
    console.log(
      `\n${w.name}: bundled and validated, ${
        size === null
          ? "size unknown"
          : `${(Number(size[1]) / 1024).toFixed(2)} MiB (${(Number(size[2]) / 1024).toFixed(2)} MiB gzipped) of ${SIZE_LIMIT_KIB / 1024} MiB`
      }${startupLine}`,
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

// Without --keep-vars, so that vars set by hand in the dashboard go;
// `cf deploy` keeps none. It deploys the site's Build Output to the
// account wrangler deploys the others to, never one of its choosing.
for (const w of WORKERS) {
  if (w.astro === true) {
    run(
      siteDir,
      CF,
      ["deploy", "--prebuilt", "--mode", ENV, "--no-provision"],
      { CLOUDFLARE_ACCOUNT_ID: account.id!, ...cfAuth(account) },
    );
  } else {
    const said = deployWithWrangler(w);
    // Cloudflare's own startup figure for what it took, which it
    // refuses past STARTUP_LIMIT_MS (scripts/startup.ts). Deployed
    // nearer the limit than the budget, the run fails, so that it is
    // seen before the next deploy is refused.
    const ms = reportedStartup(said);
    if (ms !== undefined && ms > STARTUP_BUDGET_MS) {
      console.error(
        `\nvizmode deploy: ${w.name} DEPLOYED, BUT CLOUDFLARE TIMED ITS STARTUP AT ${ms} ms, over the ${STARTUP_BUDGET_MS} ms budget and near the ${STARTUP_LIMIT_MS} ms limit past which an upload is refused: see scripts/startup.ts and notebooks/ci.md.`,
      );
      process.exitCode = 1;
    } else if (ms !== undefined) {
      console.log(
        `vizmode deploy: ${w.name} starts in ${ms} ms on Cloudflare, of a ${STARTUP_BUDGET_MS} ms budget`,
      );
    }
  }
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
    // As a browser asks: it arrives compressed, which the Worker does
    // (site/src/player-serve.ts), and with nothing injected at the edge.
    // For a moment after the deploy the edge may still run the last
    // Worker, which sends this address to its own build's player, so
    // this asks again every 3 seconds, for up to 2 minutes, until the
    // player at this address answers.
    const ask = (): Promise<Response | undefined> =>
      fetch(`${site}${player.path}`, {
        headers: { "accept-encoding": "gzip, deflate, br" },
      }).catch(() => undefined);
    const own = (a: Response | undefined): boolean =>
      a?.ok === true && new URL(a.url).pathname === player.path;
    let r = await ask();
    for (let tries = 1; tries < 40 && !own(r); tries += 1) {
      await r?.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      r = await ask();
    }
    const encoding = r?.headers.get("content-encoding") ?? null;
    const body = (await r?.text().catch(() => "")) ?? "";
    const plain =
      body !== "" && !body.includes("static.cloudflareinsights.com");
    const csp = r?.headers.get("content-security-policy") ?? "";
    const cache = r?.headers.get("cache-control") ?? "";
    const sealed =
      own(r) &&
      csp.startsWith("sandbox allow-scripts;") &&
      csp.includes("connect-src 'none'") &&
      !csp.includes(",");
    const kept = /\bimmutable\b/.test(cache) && /max-age=31536000/.test(cache);
    console.log(
      `  ${site}${player.path}: ${sealed ? "this build's, sandboxed" : `NOT THIS BUILD'S, SANDBOXED: at ${r?.url ?? "nowhere"} (${r?.status ?? "unreachable"}): ${csp}`}; ${kept ? "kept for good" : `NOT KEPT: cache-control ${cache}`}; ${encoding === null ? "NOT COMPRESSED" : `compressed (${encoding})`}; ${plain ? "no beacon" : body === "" ? "EMPTY" : "CARRIES THE ANALYTICS BEACON"}`,
    );
    if (!sealed || !kept || encoding === null || !plain) {
      process.exitCode = 1;
    }
    // Every page that plays a story frames this build's player. The
    // edge may serve its copy of the home page until it revalidates, a
    // moment after the deploy and at times over a minute, so this asks
    // again every 3 seconds for up to 2 minutes.
    let framed = false;
    for (let tries = 0; tries < 40 && !framed; tries += 1) {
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
  const askIndex = (): Promise<{ cache: string; chunks: string[] } | null> =>
    fetch(`${site}/${CHUNK_PUBLIC}/${CHUNK_INDEX}`, { cache: "no-store" })
      .then(async (r) => ({
        cache: r.headers.get("cache-control") ?? "",
        chunks: Object.keys(
          ((await r.json()) as { chunks?: Record<string, string> }).chunks ??
            {},
        ),
      }))
      .catch(() => null);
  const lists = (i: { chunks: string[] } | null): boolean =>
    i !== null && own.every((f) => i.chunks.includes(f));
  // The index keeps its address from build to build, so for a moment
  // after the deploy the edge may still answer with the last build's.
  // This asks again every 3 seconds for up to 2 minutes, as for the
  // home page above.
  let index = await askIndex();
  for (let tries = 1; tries < 40 && !lists(index); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    index = await askIndex();
  }
  if (own.length === 0 || index === null) {
    console.log(
      `  ${site}/${CHUNK_PUBLIC}/: ${own.length === 0 ? "NO CHUNKS BUILT" : `NO ${CHUNK_INDEX}`}`,
    );
    process.exitCode = 1;
  } else {
    const fresh = !/\bimmutable\b/.test(index.cache);
    const listed = lists(index);
    console.log(
      `  ${site}/${CHUNK_PUBLIC}/${CHUNK_INDEX}: ${listed ? `lists this build's ${own.length} chunks and ${index.chunks.length - own.length} kept of the last ${KEEP_DAYS} days` : "DOES NOT LIST THIS BUILD'S CHUNKS"}; ${fresh ? "not kept" : `KEPT: ${index.cache}`}`,
    );
    if (!listed || !fresh) {
      process.exitCode = 1;
    }
    // A file just uploaded may not have reached the edge that answers,
    // which says 404 for a moment (3 of 280 did, 20 seconds after a
    // deploy). One that isn't whole is asked for again every 3 seconds,
    // for up to 2 minutes over all of them.
    let asksLeft = 40;
    const askChunk = async (
      file: string,
    ): Promise<{ r: Response | undefined; whole: boolean }> => {
      const r = await fetch(`${site}/${CHUNK_PUBLIC}/${file}`).catch(
        () => undefined,
      );
      const bytes =
        r?.ok === true
          ? await r.arrayBuffer().then(
              (b) => new Uint8Array(b),
              () => null,
            )
          : null;
      return { r, whole: bytes !== null && isChunk(file, bytes) };
    };
    for (const file of index.chunks) {
      let { r, whole } = await askChunk(file);
      for (; !whole && asksLeft > 0; asksLeft -= 1) {
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        ({ r, whole } = await askChunk(file));
      }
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
