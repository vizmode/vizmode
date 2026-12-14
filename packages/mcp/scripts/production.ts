/**
 * The production configuration of the three Workers, as wrangler
 * resolves vizmode-auth's and vizmode-mcp's `env.production`, and the
 * site's cloudflare.config.ts gives its `production` mode, and the
 * checks it must pass before scripts/deploy.ts deploys it.
 * test/production.test.ts runs the same checks, so a change that breaks
 * one fails the tests first.
 *
 * The checks are what review alone would miss: a binding added at the
 * top level for local development and forgotten in production (which
 * wrangler does not inherit), the Workers disagreeing about each
 * other's origins, the site and vizmode-auth dividing the apex wrongly, an id or a workers.dev address slipping in, static
 * assets answering where the MCP endpoint should, and anything that
 * could open the stand-in sign-in.
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import type { ParsedWorkerConfig } from "@cloudflare/config";
import {
  BuildOutputWorkerConfigSchema,
  convertToWranglerConfig,
  loadAndParseConfig,
} from "@cloudflare/config";
import { MIN_PACK_CENTS, packsOf } from "@vizmode/auth/pricing";
import type { Unstable_Config } from "wrangler";
import { unstable_defaultWranglerConfig, unstable_readConfig } from "wrangler";
import { buildOutput } from "../../site/scripts/build-dir.ts";

export type Config = Unstable_Config;

/** The environment every production command names. */
export const ENV = "production";

/** A Worker this procedure deploys, in the order it deploys them. */
export interface Worker {
  readonly name: string;
  /** Its package's directory, where its wrangler.jsonc is. */
  readonly dir: string;
  /**
   * An Astro app, configured in cloudflare.config.ts rather than
   * wrangler.jsonc, as @astrojs/cloudflare 15 requires: built for
   * production into a Build Output, which `cf deploy` deploys.
   */
  readonly astro?: boolean;
}

/**
 * vizmode-auth before vizmode-mcp, whose service binding names it, and
 * the site last, whose bindings name both.
 */
export const WORKERS: readonly Worker[] = [
  {
    name: "vizmode-auth",
    dir: fileURLToPath(new URL("../../auth/", import.meta.url)),
  },
  { name: "vizmode-mcp", dir: fileURLToPath(new URL("../", import.meta.url)) },
  {
    name: "vizmode",
    dir: fileURLToPath(new URL("../../site/", import.meta.url)),
    astro: true,
  },
];

/** A Worker's config, as `wrangler --env <env>` would read it. */
export function readConfig(
  dir: string,
  env?: string,
  file = "wrangler.jsonc",
): Config {
  return unstable_readConfig(
    { config: `${dir}${file}`, ...(env === undefined ? {} : { env }) },
    { hideWarnings: true },
  );
}

/** The site's configuration, in its two modes. */
export const SITE_CONFIG = fileURLToPath(
  new URL("../../site/cloudflare.config.ts", import.meta.url),
);

/**
 * A Worker's config in cloudflare.config.ts's shape, as wrangler would
 * read the same settings: Cloudflare's own conversion, over wrangler's
 * defaults, so the site is checked by the same code as the others.
 */
function asWranglerConfig(worker: ParsedWorkerConfig): Config {
  return {
    ...structuredClone(unstable_defaultWranglerConfig),
    ...convertToWranglerConfig({ worker }),
  } as Config;
}

/** The site's config in a mode of its cloudflare.config.ts. */
export async function siteConfig(mode: string): Promise<Config> {
  const { config } = await loadAndParseConfig(SITE_CONFIG, {
    mode,
    isPreview: false,
  });
  if (config.worker === undefined) {
    throw new Error(`${SITE_CONFIG} names no Worker in mode ${mode}`);
  }
  return asWranglerConfig(config.worker);
}

/** Wrangler's raw config, as Cloudflare's conversion gives it. */
export type RawConfig = ReturnType<typeof convertToWranglerConfig>;

/** The site as a build made it (builtSite). */
export interface BuiltSite {
  /** The mode it was built in, as its Build Output records it. */
  readonly mode: string | undefined;
  /** Its Worker's settings and bindings, as wrangler's raw config. */
  readonly raw: RawConfig;
  /** The same, as wrangler would read them, for the checks. */
  readonly config: Config;
}

/**
 * The site as a build made it, from its Build Output (a
 * `.cloudflare/output`): what `cf deploy --prebuilt` uploads, and what
 * the tests run (test/stack.ts's builtSiteWorker).
 */
export function builtSite(output: string): BuiltSite {
  const files = buildOutput(output);
  const root = JSON.parse(fs.readFileSync(files.config, "utf8")) as {
    buildContext?: { mode?: string };
  };
  const { manifest: _manifest, ...worker } =
    BuildOutputWorkerConfigSchema.parse(
      JSON.parse(fs.readFileSync(files.worker, "utf8")),
    );
  return {
    mode: root.buildContext?.mode,
    raw: convertToWranglerConfig({ worker }),
    config: asWranglerConfig(worker),
  };
}

/**
 * What makes the site's Build Output other than its source, the config
 * cloudflare.config.ts gives for the mode it was built in: the adapter
 * adds the ASSETS binding, and nothing else may differ.
 */
export function builtSiteProblems(built: BuiltSite, source: Config): string[] {
  const out: string[] = [];
  if (built.mode !== ENV) {
    out.push(
      `vizmode: the site's Build Output was built in mode ${JSON.stringify(built.mode)}, not ${ENV}`,
    );
  }
  if (built.config.assets?.binding !== "ASSETS") {
    out.push("vizmode: the site's Build Output has no ASSETS binding");
  }
  const { assets: _built, ...b } = built.config;
  const { assets: _source, ...s } = source;
  for (const key of new Set([...Object.keys(b), ...Object.keys(s)])) {
    const x = JSON.stringify(b[key as keyof typeof b]);
    const y = JSON.stringify(s[key as keyof typeof s]);
    if (x !== y) {
      out.push(
        `vizmode: the site's Build Output has ${key} ${x ?? "unset"}, where cloudflare.config.ts has ${y ?? "unset"}`,
      );
    }
  }
  return out;
}

/**
 * Every Worker's local and production configs: vizmode-auth's and
 * vizmode-mcp's from `file` (wrangler.jsonc, or the deploy's copies),
 * the site's from cloudflare.config.ts's `development` and `production`.
 */
export async function readAll(file?: string): Promise<Record<string, Pair>> {
  const pairs = await Promise.all(
    WORKERS.map(async (w): Promise<[string, Pair]> => [
      w.name,
      w.astro === true
        ? {
            local: await siteConfig("development"),
            production: await siteConfig(ENV),
          }
        : {
            local: readConfig(w.dir, undefined, file),
            production: readConfig(w.dir, ENV, file),
          },
    ]),
  );
  return Object.fromEntries(pairs);
}

export interface Pair {
  readonly local: Config;
  readonly production: Config;
}

/** The binding names of each kind a config declares, as one sorted list. */
export function bindingNames(c: Config): string[] {
  return [
    ...c.kv_namespaces.map((b) => `kv:${b.binding}`),
    ...c.r2_buckets.map((b) => `r2:${b.binding}`),
    ...c.d1_databases.map((b) => `d1:${b.binding}=${b.database_name ?? ""}`),
    ...c.durable_objects.bindings.map((b) => `do:${b.name}=${b.class_name}`),
    ...(c.services ?? []).map(
      (b) => `service:${b.binding}=${b.service}#${b.entrypoint ?? ""}`,
    ),
    ...c.ratelimits.map(
      (b) =>
        `ratelimit:${b.name}=${b.namespace_id}:${b.simple.limit}/${b.simple.period}`,
    ),
    ...c.worker_loaders.map((b) => `loader:${b.binding}`),
    ...(c.workflows ?? []).map(
      (b) => `workflow:${b.binding}=${b.name}#${b.class_name}`,
    ),
    ...Object.keys(c.vars).map((v) => `var:${v}`),
    ...(c.assets?.binding === undefined ? [] : [`assets:${c.assets.binding}`]),
  ].sort();
}

/** A route's pattern, and whether it is a custom domain. */
export function routesOf(
  c: Config,
): { pattern: string; customDomain: boolean }[] {
  return (c.routes ?? []).map((r) =>
    typeof r === "string"
      ? { pattern: r, customDomain: false }
      : {
          pattern: r.pattern,
          customDomain: "custom_domain" in r && r.custom_domain,
        },
  );
}

/**
 * Requests vizmode-auth must receive on the issuer's host (its
 * service.ts), each with the query it is sent with, since a route's
 * pattern is matched against the query too.
 */
export const AUTH_PATHS = [
  "/.well-known/oauth-authorization-server",
  "/authorize?response_type=code&client_id=x",
  "/oauth/token",
  "/oauth/register",
  "/signin?return_to=x",
  "/signin/google?return_to=x",
  "/signin/google/callback?code=x&state=y",
  "/signin/github/callback?code=x&state=y",
  "/signout",
  "/stripe/webhook",
];

/**
 * Paths on the issuer's host vizmode-auth must never take: the
 * stand-in's, and the site's, which its custom domain on the apex
 * answers (#88 registers /privacy and /terms with Google; a browser
 * that opens mcp.vizmode.ai is sent to /mcp; the viewer moved to /s/
 * and /api/; mcp.vizmode.ai's old /auth/* redirect here).
 */
export const NOT_AUTH_PATHS = [
  "/standin/authorize?client_id=x",
  "/standin/token",
  "/",
  "/?ref=x",
  "/privacy",
  "/terms",
  "/mcp",
  "/gallery",
  "/gallery/x",
  "/shared/x",
  "/mine",
  "/s/x",
  "/api/explainers",
  "/api/sessions/x/live",
  "/viewer/assets/x.js",
  "/auth/callback?code=x",
];

/** Whether a Cloudflare pattern, whose `*` is any run, matches whole. */
function globMatches(pattern: string, value: string): boolean {
  const glob = pattern
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${glob}$`).test(value);
}

/**
 * Whether a route takes a request, by Cloudflare's rules: the pattern
 * is matched against the host, path and query, and `*` matches any
 * run of characters. A custom domain takes its whole host.
 */
export function routeMatches(
  route: { pattern: string; customDomain: boolean },
  hostPathQuery: string,
): boolean {
  if (route.customDomain) {
    return hostPathQuery.split("/")[0] === route.pattern;
  }
  return globMatches(route.pattern, hostPathQuery);
}

/**
 * The protected resource MCP is served as: vizmode-mcp's origin, whose
 * root is the endpoint. vizmode-auth binds every token to this value
 * (its src/oauth/oauth-resource.ts), and vizmode-mcp's 401 points at
 * its metadata.
 */
export function mcpResource(origin: string): string {
  return new URL(origin).origin;
}

/**
 * Where the resource's RFC 9728 metadata is: the well-known path with
 * no suffix, since the resource has no path.
 */
export function resourceMetadataUrl(origin: string): string {
  return `${mcpResource(origin)}/.well-known/oauth-protected-resource`;
}

/**
 * Paths on vizmode-mcp's host that its Worker must answer before the
 * static assets are looked in, each matched as a request would be:
 * MCP's endpoint (where a browser is sent on to the app), the
 * resource's metadata, the old endpoint, which redirects to the new
 * one, the viewer's old paths, which redirect to the app, and the
 * gallery's review.
 */
export const MCP_WORKER_PATHS = [
  "/",
  "/.well-known/oauth-protected-resource",
  "/mcp",
  "/s/x",
  "/api/sessions/x",
  "/auth/callback",
  "/review/submissions",
];

/**
 * Whether an assets config's `run_worker_first` sends a path to the
 * Worker: true, or a pattern in its list that matches the path and
 * none of its exclusions (a leading `!`) that do.
 */
export function runsWorkerFirst(c: Config, path: string): boolean {
  const first = c.assets?.run_worker_first;
  if (first === true) {
    return true;
  }
  if (!Array.isArray(first)) {
    return false;
  }
  return (
    first.some((p) => !p.startsWith("!") && globMatches(p, path)) &&
    !first.some((p) => p.startsWith("!") && globMatches(p.slice(1), path))
  );
}

/**
 * What is wrong with the key the site's build encrypts its server
 * islands' props with, `ASTRO_KEY`, or null when it is fine. Astro makes
 * a new key for every build unless given one, and a page built by one
 * deploy, cached in a browser, would then ask the next deploy for its
 * islands with props it cannot read: the header's account link would
 * fail until a reload. One fixed key, made once with `astro create-key`,
 * keeps every deploy able to read every page's. It is 32 bytes, base64.
 */
export function astroKeyProblem(key: string | undefined): string | null {
  if (key === undefined || key === "") {
    return "ASTRO_KEY is not set: make one once with `pnpm --filter @vizmode/site exec astro create-key`, keep it in <private folder> (or the ASTRO_KEY environment variable), and use it for every deploy";
  }
  if (!/^[A-Za-z0-9+/]{43}=$/.test(key)) {
    return "ASTRO_KEY is not a key `astro create-key` makes (32 bytes, base64)";
  }
  return null;
}

/** A var's value, if it is a string. */
export function varOf(c: Config, name: string): string | undefined {
  const v = c.vars[name];
  return typeof v === "string" ? v : undefined;
}

/** An https origin, or undefined for anything else. */
function httpsOrigin(value: string | undefined): URL | undefined {
  if (value === undefined) {
    return undefined;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value ? url : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Vars only the tests set, through wrangler's test harness: a deployed
 * Worker with any of them would refuse the network, take faults or
 * fixtures from its configuration, discard idle explainers within
 * moments, or re-rank the gallery on a test's clock.
 */
export const TEST_ONLY_VARS = [
  "VIZMODE_NO_NETWORK",
  "VIZMODE_TEST_FAULTS",
  "VIZMODE_TEST_FIXTURES",
  "VIZMODE_EMPTY_IDLE_MS",
  "VIZMODE_RANK_EVERY_MS",
  "VIZMODE_REVIEWER",
  "VIZMODE_REVIEW_RETRY_MS",
] as const;

/**
 * Everything wrong with the production configs, each as a sentence
 * naming the Worker and the key; empty when they may be deployed.
 * `deployCopy` checks deploy.ts's copies, which may name the id of the
 * KV namespace an earlier deploy made, as the committed configs never
 * may: once the namespace exists, every later deploy names it there.
 */
export function problems(
  all: Record<string, Pair>,
  o: { readonly deployCopy?: boolean } = {},
): string[] {
  const out: string[] = [];
  const auth = all["vizmode-auth"];
  const mcp = all["vizmode-mcp"];
  const site = all["vizmode"];
  if (auth === undefined || mcp === undefined || site === undefined) {
    return ["vizmode-auth, vizmode-mcp and vizmode must all be read"];
  }

  for (const [name, { local, production }] of Object.entries(all)) {
    const p = `${name} (env.${ENV})`;
    // One name in both, so the service binding, `wrangler secret put
    // --env production` and the dashboard all mean the same Worker.
    if (production.name !== name) {
      out.push(`${p}: name is "${production.name}", not "${name}"`);
    }
    const missing = bindingNames(local).filter(
      (b) => !bindingNames(production).includes(b),
    );
    const extra = bindingNames(production).filter(
      (b) => !bindingNames(local).includes(b),
    );
    for (const b of missing) {
      out.push(`${p}: lacks ${b}, which local development has`);
    }
    for (const b of extra) {
      out.push(`${p}: has ${b}, which local development lacks`);
    }
    for (const kv of production.kv_namespaces) {
      if (
        kv.preview_id !== undefined ||
        (kv.id !== undefined && o.deployCopy !== true)
      ) {
        out.push(`${p}: kv_namespaces ${kv.binding} names an id`);
      }
    }
    for (const d1 of production.d1_databases) {
      if (
        d1.preview_database_id !== undefined ||
        (d1.database_id !== undefined && o.deployCopy !== true)
      ) {
        out.push(`${p}: d1_databases ${d1.binding} names an id`);
      }
    }
    if (production.account_id !== undefined) {
      out.push(`${p}: names an account_id`);
    }
    if (production.workers_dev !== false) {
      out.push(`${p}: workers_dev must be false, one origin only`);
    }
    if (production.preview_urls !== false) {
      out.push(`${p}: preview_urls must be false, one origin only`);
    }
    if (
      production.observability?.enabled !== true ||
      production.observability.logs?.enabled === false
    ) {
      out.push(`${p}: observability must be enabled, with logs`);
    }
    if (production.observability?.redact_query_string !== true) {
      out.push(`${p}: observability.redact_query_string must be true`);
    }
    if (
      production.vars["VIZMODE_STANDIN"] !== undefined ||
      production.secrets?.required?.includes("VIZMODE_STANDIN") === true
    ) {
      out.push(`${p}: sets VIZMODE_STANDIN, which only local tools may`);
    }
    if (local.vars["VIZMODE_STANDIN"] !== undefined) {
      out.push(
        `${name}: the top level sets VIZMODE_STANDIN; pass it on the command line instead`,
      );
    }
    // What only the tests set: the network guard, and with it what a
    // guarded Worker takes from the tests (faults made on purpose,
    // fixtures in place of the network).
    for (const v of TEST_ONLY_VARS) {
      if (
        production.vars[v] !== undefined ||
        production.secrets?.required?.includes(v) === true
      ) {
        out.push(`${p}: sets ${v}, which only the tests may`);
      }
      if (local.vars[v] !== undefined) {
        out.push(`${name}: the top level sets ${v}, which only the tests may`);
      }
    }
  }

  const a = auth.production;
  const m = mcp.production;
  const issuer = httpsOrigin(varOf(a, "VIZMODE_ISSUER"));
  const mcpOrigin = httpsOrigin(varOf(m, "VIZMODE_ORIGIN"));
  if (issuer === undefined) {
    out.push("vizmode-auth: VIZMODE_ISSUER must be an https origin");
  }
  if (mcpOrigin === undefined) {
    out.push("vizmode-mcp: VIZMODE_ORIGIN must be an https origin");
  }
  // The viewer lives on the web app in production; only local
  // development serves it from vizmode-mcp's own origin.
  const appOrigin = httpsOrigin(varOf(m, "VIZMODE_APP_ORIGIN"));
  if (appOrigin === undefined) {
    out.push("vizmode-mcp: VIZMODE_APP_ORIGIN must be an https origin");
  } else if (appOrigin.origin === mcpOrigin?.origin) {
    out.push(
      "vizmode-mcp: VIZMODE_APP_ORIGIN must be the web app's, not VIZMODE_ORIGIN",
    );
  }
  if (varOf(a, "VIZMODE_MCP_ORIGIN") !== varOf(m, "VIZMODE_ORIGIN")) {
    out.push(
      "vizmode-auth's VIZMODE_MCP_ORIGIN and vizmode-mcp's VIZMODE_ORIGIN differ",
    );
  }
  if (varOf(m, "VIZMODE_ISSUER") !== varOf(a, "VIZMODE_ISSUER")) {
    out.push(
      "vizmode-mcp's VIZMODE_ISSUER and vizmode-auth's VIZMODE_ISSUER differ",
    );
  }
  // The issuer's routes are paths on its host, never the whole host,
  // which the app takes in step 6, plus all of its www host, which
  // vizmode-auth sends to the apex. They reach every path vizmode-auth
  // serves to a browser or a client, and never the stand-in's or the
  // pages the app will serve.
  const www = issuer === undefined ? undefined : `www.${issuer.host}/*`;
  for (const r of routesOf(a)) {
    if (
      issuer === undefined ||
      r.customDomain ||
      !(r.pattern.startsWith(`${issuer.host}/`) || r.pattern === www)
    ) {
      out.push(
        `vizmode-auth: route ${r.pattern} is neither a path on the issuer nor its www host`,
      );
    }
  }
  if (issuer !== undefined) {
    const reaches = (hostPath: string) =>
      routesOf(a).some((r) => routeMatches(r, hostPath));
    for (const path of AUTH_PATHS) {
      if (!reaches(`${issuer.host}${path}`)) {
        out.push(`vizmode-auth: no route reaches ${path}`);
      }
    }
    for (const path of NOT_AUTH_PATHS) {
      if (reaches(`${issuer.host}${path}`)) {
        out.push(
          `vizmode-auth: a route reaches ${path}, which is not its to serve`,
        );
      }
    }
    if (!reaches(`www.${issuer.host}/signin?return_to=x`)) {
      out.push(`vizmode-auth: no route sends www.${issuer.host} to the apex`);
    }
  }
  // vizmode-mcp is the whole of its origin's host.
  const domains = routesOf(m);
  if (
    mcpOrigin === undefined ||
    domains.length !== 1 ||
    !domains[0]!.customDomain ||
    domains[0]!.pattern !== mcpOrigin.host
  ) {
    out.push(
      "vizmode-mcp: its one route must be a custom domain on VIZMODE_ORIGIN's host",
    );
  }
  // MCP is served at the root of vizmode-mcp's origin, where static
  // assets must never answer first, nor at the metadata or at the old
  // paths' redirects.
  for (const path of MCP_WORKER_PATHS) {
    if (!runsWorkerFirst(m, path)) {
      out.push(
        `vizmode-mcp: assets.run_worker_first does not take ${path}, which the Worker must answer`,
      );
    }
  }
  const binding = (m.services ?? []).find((s) => s.binding === "AUTH");
  if (binding?.service !== a.name) {
    out.push(`vizmode-mcp: AUTH must bind ${a.name}, the Worker deployed`);
  }
  // A work account's retention: its alarm in vizmode-auth asks
  // vizmode-mcp to delete it, stories first.
  const members = (a.services ?? []).find((s) => s.binding === "MEMBERS");
  if (
    members === undefined ||
    members.service !== m.name ||
    members.entrypoint !== "MemberRpc" ||
    (members.props as { caller?: unknown } | undefined)?.caller !==
      "vizmode-auth"
  ) {
    out.push(
      `vizmode-auth: MEMBERS must bind ${m.name}#MemberRpc with props { caller: "vizmode-auth" }`,
    );
  }
  out.push(...billingProblems(a));
  out.push(...siteProblems(site.production, a, m));
  return out;
}

/** The Stripe secrets, which are secrets: never a var, never required. */
export const BILLING_SECRETS = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"];

/**
 * vizmode-auth's voice minutes and billing (its credits/ and billing/):
 * the free minutes set, as a whole number; the packs readable, none
 * under the least a pack may cost; and Stripe's keys never vars, and
 * never required, since billing stays off until they exist.
 */
export function billingProblems(a: Config): string[] {
  const out: string[] = [];
  for (const name of ["VIZMODE_FREE_MINUTES"]) {
    const value = varOf(a, name);
    if (value === undefined || !/^\d+$/.test(value)) {
      out.push(`vizmode-auth: ${name} must be set to a whole number`);
    }
  }
  const packs = packsOf(varOf(a, "VIZMODE_PACKS"));
  if (packs === null) {
    out.push(
      "vizmode-auth: VIZMODE_PACKS must be packs as minutes:cents, separated by commas",
    );
  } else if (packs.some((p) => p.cents < MIN_PACK_CENTS)) {
    out.push(
      `vizmode-auth: VIZMODE_PACKS has a pack under $${MIN_PACK_CENTS / 100}, where Stripe's fixed fee takes too much (notebooks/costs.md)`,
    );
  }
  for (const name of BILLING_SECRETS) {
    if (a.vars[name] !== undefined) {
      out.push(
        `vizmode-auth: ${name} is a var; it is a secret, set with \`wrangler secret put\``,
      );
    }
    if (a.secrets?.required?.includes(name) === true) {
      out.push(
        `vizmode-auth: ${name} is required; billing is off until it is set, and a deploy without it must still succeed`,
      );
    }
  }
  return out;
}

/**
 * Whether billing will be on once deployed, and if not, what it lacks:
 * both Stripe secrets, as the account has them. Billing off is not a
 * problem: everyone has their free minutes, and none to buy.
 */
export function billingState(
  _a: Config,
  secretsSet: readonly string[] | undefined,
): { readonly on: boolean; readonly lacks: string[] } {
  const lacks: string[] = [];
  for (const name of BILLING_SECRETS) {
    if (secretsSet !== undefined && !secretsSet.includes(name)) {
      lacks.push(name);
    }
  }
  return { on: lacks.length === 0 && secretsSet !== undefined, lacks };
}

/**
 * The site's own checks: it is the whole apex, the issuer's host, as a
 * custom domain beneath vizmode-auth's routes; the other Workers name
 * it as the app; and its bindings name it as their caller, which each
 * refuses a binding without.
 */
function siteProblems(s: Config, a: Config, m: Config): string[] {
  const out: string[] = [];
  const origin = httpsOrigin(varOf(s, "VIZMODE_ORIGIN"));
  if (origin === undefined) {
    out.push("vizmode: VIZMODE_ORIGIN must be an https origin");
  } else {
    if (origin.origin !== varOf(a, "VIZMODE_ISSUER")) {
      out.push(
        "vizmode: VIZMODE_ORIGIN must be the issuer's, the apex, so it receives sign-in's cookie",
      );
    }
    const domains = routesOf(s);
    if (
      domains.length !== 1 ||
      !domains[0]!.customDomain ||
      domains[0]!.pattern !== origin.host
    ) {
      out.push(
        "vizmode: its one route must be a custom domain on VIZMODE_ORIGIN's host",
      );
    }
  }
  if (varOf(s, "VIZMODE_ISSUER") !== varOf(a, "VIZMODE_ISSUER")) {
    out.push("vizmode's VIZMODE_ISSUER and vizmode-auth's differ");
  }
  if (varOf(a, "VIZMODE_SITE_ORIGIN") !== varOf(s, "VIZMODE_ORIGIN")) {
    out.push(
      "vizmode-auth's VIZMODE_SITE_ORIGIN and vizmode's VIZMODE_ORIGIN differ",
    );
  }
  if (varOf(m, "VIZMODE_APP_ORIGIN") !== varOf(s, "VIZMODE_ORIGIN")) {
    out.push(
      "vizmode-mcp's VIZMODE_APP_ORIGIN and vizmode's VIZMODE_ORIGIN differ",
    );
  }
  if (varOf(s, "VIZMODE_EDGE_CACHE") !== "off") {
    out.push(
      'vizmode: VIZMODE_EDGE_CACHE must be "off" as committed; deploy.ts turns it on only where vizmode-mcp can purge (CLOUDFLARE_PURGE_TOKEN)',
    );
  }
  const stories = varOf(s, "VIZMODE_STORIES");
  if (stories !== "viewer" && stories !== "service") {
    out.push(
      `vizmode: VIZMODE_STORIES is "${stories ?? ""}"; production serves real stories, never the fixtures`,
    );
  }
  for (const [binding, service, entrypoint] of [
    ["AUTH", a.name, "AuthRpc"],
    ["VIEWER", m.name, "ViewerRpc"],
    // The story service, which "service" serves the pages from.
    ...(stories === "service"
      ? ([["STORIES", m.name, "SiteRpc"]] as const)
      : []),
  ] as const) {
    const b = (s.services ?? []).find((x) => x.binding === binding);
    const props = b?.props as { caller?: unknown } | undefined;
    if (
      b === undefined ||
      b.service !== service ||
      b.entrypoint !== entrypoint ||
      props?.caller !== "vizmode"
    ) {
      out.push(
        `vizmode: ${binding} must bind ${service}#${entrypoint} with props { caller: "vizmode" }`,
      );
    }
  }
  return out;
}
