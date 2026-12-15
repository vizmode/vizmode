/**
 * The production configs of both Workers, through the checks
 * scripts/deploy.ts runs before it deploys (scripts/production.ts):
 * they pass as committed, and each kind of mistake they exist for is
 * caught. vizmode-auth's own production test runs its Worker under the
 * production config, to show the stand-in stays closed there.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BuiltSite, Pair } from "../scripts/production.ts";
import {
  AUTH_PATHS,
  astroKeyProblem,
  billingState,
  builtSiteProblems,
  mcpResource,
  problems,
  readAll,
  resourceMetadataUrl,
  routeMatches,
  runsWorkerFirst,
  siteConfig,
  TEST_ONLY_VARS,
} from "../scripts/production.ts";

/** Every Worker's configs as committed. */
const committed = await readAll();

/** Both configs, a fresh copy each time, for a test to spoil. */
function configs(): Record<string, Pair> {
  return structuredClone(committed);
}

void suite("production config", () => {
  void test("passes every check as committed", () => {
    assert.deepEqual(problems(configs()), []);
  });

  void test("keeps every Worker's name, which the service bindings and secrets use", () => {
    const all = configs();
    assert.equal(all["vizmode-auth"]!.production.name, "vizmode-auth");
    assert.equal(all["vizmode-mcp"]!.production.name, "vizmode-mcp");
    assert.equal(all["vizmode"]!.production.name, "vizmode");
  });

  void test("gives the site the apex beneath vizmode-auth's routes, the root included", () => {
    const all = configs();
    const routes = all["vizmode-auth"]!.production.routes ?? [];
    all["vizmode-auth"]!.production.routes = [
      ...routes,
      { pattern: "vizmode.ai/", zone_name: "vizmode.ai" },
    ];
    assert.ok(
      problems(all).some((p) => p.includes("a route reaches /,")),
      "the root is the site's home page now",
    );
    const noDomain = configs();
    noDomain["vizmode"]!.production.routes = [
      { pattern: "vizmode.ai/*", zone_name: "vizmode.ai" },
    ];
    assert.ok(
      problems(noDomain).some((p) =>
        p.includes("vizmode: its one route must be a custom domain"),
      ),
    );
  });

  void test("refuses a site the other Workers don't name, or one serving fixtures", () => {
    const elsewhere = configs();
    (elsewhere["vizmode"]!.production.vars as Record<string, string>)[
      "VIZMODE_ORIGIN"
    ] = "https://app.vizmode.ai";
    const found = problems(elsewhere);
    assert.ok(found.some((p) => p.includes("must be the issuer's")));
    assert.ok(found.some((p) => p.includes("VIZMODE_APP_ORIGIN")));
    assert.ok(found.some((p) => p.includes("VIZMODE_SITE_ORIGIN")));
    const fixtures = configs();
    (fixtures["vizmode"]!.production.vars as Record<string, string>)[
      "VIZMODE_STORIES"
    ] = "fixtures";
    assert.ok(problems(fixtures).some((p) => p.includes("never the fixtures")));
  });

  void test("refuses a site that keeps pages at the edge as committed: only the deploy turns that on, where vizmode-mcp can purge", () => {
    const on = configs();
    (on["vizmode"]!.production.vars as Record<string, string>)[
      "VIZMODE_EDGE_CACHE"
    ] = "on";
    assert.ok(
      problems(on).some((p) => p.includes('VIZMODE_EDGE_CACHE must be "off"')),
    );
    // The purge token is the owner's to make: never required to deploy.
    const required =
      configs()["vizmode-mcp"]!.production.secrets?.required ?? [];
    assert.ok(!required.includes("CLOUDFLARE_PURGE_TOKEN"));
  });

  void test("refuses a site binding that does not name the site as its caller", () => {
    const all = configs();
    all["vizmode"]!.production.services = (
      all["vizmode"]!.production.services ?? []
    ).map((s) => (s.binding === "VIEWER" ? { ...s, props: {} } : s));
    assert.ok(
      problems(all).some((p) =>
        p.includes("VIEWER must bind vizmode-mcp#ViewerRpc"),
      ),
    );
    // The story service, which production serves its pages from.
    const stories = configs();
    stories["vizmode"]!.production.services = (
      stories["vizmode"]!.production.services ?? []
    ).map((s) =>
      s.binding === "STORIES" ? { ...s, entrypoint: "ViewerRpc" } : s,
    );
    assert.ok(
      problems(stories).some((p) =>
        p.includes("STORIES must bind vizmode-mcp#SiteRpc"),
      ),
    );
  });

  void test("keeps Stripe's keys secret and optional, the packs readable and none under $5, and the minutes numbers", () => {
    const vars = (c: Record<string, Pair>) =>
      c["vizmode-auth"]!.production.vars as Record<string, string>;
    assert.deepEqual(problems(configs()), []);
    const asVar = configs();
    vars(asVar)["STRIPE_SECRET_KEY"] = "sk_live_oops";
    assert.ok(
      problems(asVar).some((p) => p.includes("STRIPE_SECRET_KEY is a var")),
    );
    const required = configs();
    required["vizmode-auth"]!.production.secrets = {
      required: ["STRIPE_WEBHOOK_SECRET"],
    };
    assert.ok(
      problems(required).some((p) =>
        p.includes("STRIPE_WEBHOOK_SECRET is required"),
      ),
    );
    const unreadable = configs();
    vars(unreadable)["VIZMODE_PACKS"] = "75 minutes for $10";
    assert.ok(
      problems(unreadable).some((p) =>
        p.includes("VIZMODE_PACKS must be packs as minutes:cents"),
      ),
    );
    const cheap = configs();
    vars(cheap)["VIZMODE_PACKS"] = "10:200,75:1000";
    assert.ok(problems(cheap).some((p) => p.includes("a pack under $5")));
    const unset = configs();
    delete vars(unset)["VIZMODE_FREE_MINUTES"];
    const found = problems(unset).filter((p) =>
      p.includes("must be set to a whole number"),
    );
    assert.equal(found.length, 1);
    const few = configs();
    vars(few)["VIZMODE_FREE_MINUTES"] = "a few";
    assert.ok(
      problems(few).some((p) => p.includes("must be set to a whole number")),
    );
  });

  void test("says whether billing will be on, which is never a problem", () => {
    const c = configs()["vizmode-auth"]!.production;
    assert.deepEqual(billingState(c, []), {
      on: false,
      lacks: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
    });
    // No price to make in Stripe: the two keys are all billing needs.
    assert.deepEqual(
      billingState(c, ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "OTHER"]),
      { on: true, lacks: [] },
    );
    // Not logged in: the secrets are unknown, so it is not said to be on.
    assert.equal(billingState(c, undefined).on, false);
  });

  void test("cannot set a var only the tests set, as a var, a required secret, or at the top level", () => {
    for (const name of ["vizmode-mcp", "vizmode-auth"]) {
      for (const v of TEST_ONLY_VARS) {
        const asVar = configs();
        (asVar[name]!.production.vars as Record<string, string>)[v] = "1";
        assert.ok(
          problems(asVar).some((p) => p.includes(v)),
          `${name} ${v} as a production var`,
        );
        const asSecret = configs();
        asSecret[name]!.production.secrets = { required: [v] };
        assert.ok(
          problems(asSecret).some((p) => p.includes(v)),
          `${name} ${v} as a required secret`,
        );
        const atTop = configs();
        (atTop[name]!.local.vars as Record<string, string>)[v] = "1";
        assert.ok(
          problems(atTop).some((p) => p.includes(v)),
          `${name} ${v} at the top level`,
        );
      }
    }
  });

  void test("cannot set VIZMODE_STANDIN, as a var or a required secret", () => {
    const asVar = configs();
    (asVar["vizmode-auth"]!.production.vars as Record<string, string>)[
      "VIZMODE_STANDIN"
    ] = "1";
    assert.ok(
      problems(asVar).some((p) => p.includes("VIZMODE_STANDIN")),
      "a production var",
    );
    const asSecret = configs();
    asSecret["vizmode-auth"]!.production.secrets = {
      required: ["VIZMODE_STANDIN"],
    };
    assert.ok(
      problems(asSecret).some((p) => p.includes("VIZMODE_STANDIN")),
      "a required secret",
    );
    const atTop = configs();
    (atTop["vizmode-auth"]!.local.vars as Record<string, string>)[
      "VIZMODE_STANDIN"
    ] = "1";
    assert.ok(
      problems(atTop).some((p) => p.includes("top level")),
      "the top level, which a plain `wrangler deploy` would ship",
    );
  });

  void test("sends viewers to the web app, never to vizmode-mcp's own origin", () => {
    const own = configs();
    const vars = own["vizmode-mcp"]!.production.vars as Record<string, string>;
    assert.equal(vars["VIZMODE_APP_ORIGIN"], "https://vizmode.ai");
    vars["VIZMODE_APP_ORIGIN"] = vars["VIZMODE_ORIGIN"]!;
    assert.ok(problems(own).some((p) => p.includes("the web app's")));
    const http = configs();
    (http["vizmode-mcp"]!.production.vars as Record<string, string>)[
      "VIZMODE_APP_ORIGIN"
    ] = "http://localhost:8787";
    assert.ok(problems(http).some((p) => p.includes("VIZMODE_APP_ORIGIN")));
  });

  void test("refuses an issuer or origin that is not https, or that the Workers disagree on", () => {
    const http = configs();
    (http["vizmode-auth"]!.production.vars as Record<string, string>)[
      "VIZMODE_ISSUER"
    ] = "http://localhost:8788";
    assert.ok(problems(http).some((p) => p.includes("https origin")));
    const apart = configs();
    (apart["vizmode-mcp"]!.production.vars as Record<string, string>)[
      "VIZMODE_ORIGIN"
    ] = "https://elsewhere.vizmode.ai";
    assert.ok(problems(apart).some((p) => p.includes("differ")));
  });

  void test("finds a binding local development has and production lacks", () => {
    const all = configs();
    all["vizmode-mcp"]!.production.worker_loaders = [];
    assert.ok(
      problems(all).some((p) =>
        p.includes("vizmode-mcp (env.production): lacks loader:LOADER"),
      ),
    );
  });

  void test("refuses resource ids and workers.dev", () => {
    const all = configs();
    all["vizmode-auth"]!.production.kv_namespaces = [
      { binding: "OAUTH_KV", id: "0123456789abcdef" },
    ];
    all["vizmode-mcp"]!.production.workers_dev = true;
    const found = problems(all);
    assert.ok(found.some((p) => p.includes("names an id")));
    assert.ok(found.some((p) => p.includes("workers_dev")));
    // The deploy's own copy names the namespace an earlier deploy made.
    const copy = problems(all, { deployCopy: true });
    assert.ok(!copy.some((p) => p.includes("names an id")));
    assert.ok(copy.some((p) => p.includes("workers_dev")));
  });

  void test("refuses auth routes that miss a path, or reach the stand-in", () => {
    const missing = configs();
    missing["vizmode-auth"]!.production.routes = [
      { pattern: "vizmode.ai/authorize", zone_name: "vizmode.ai" },
    ];
    assert.ok(
      problems(missing).some((p) => p.includes("no route reaches /authorize?")),
      "a query needs the trailing *",
    );
    const all = configs();
    all["vizmode-auth"]!.production.routes = [
      { pattern: "vizmode.ai/*", zone_name: "vizmode.ai" },
    ];
    const found = problems(all);
    assert.ok(found.some((p) => p.includes("reaches /standin/")));
    assert.ok(
      found.some((p) => p.includes("reaches /privacy")),
      "the whole apex takes the app's pages",
    );
  });

  void test("serves MCP at the origin's root, its metadata beside it", () => {
    const m = configs()["vizmode-mcp"]!.production;
    const origin = m.vars["VIZMODE_ORIGIN"] as string;
    assert.equal(mcpResource(origin), "https://mcp.vizmode.ai");
    assert.equal(
      resourceMetadataUrl(origin),
      "https://mcp.vizmode.ai/.well-known/oauth-protected-resource",
    );
  });

  void test("refuses assets that would answer the endpoint, its metadata or the old paths", () => {
    for (const path of ["/", "/.well-known/*", "/mcp", "/s/*", "/api/*"]) {
      const all = configs();
      const assets = all["vizmode-mcp"]!.production.assets!;
      assets.run_worker_first = (assets.run_worker_first as string[]).filter(
        (p) => p !== path,
      );
      assert.ok(
        problems(all).some((p) => p.includes("run_worker_first")),
        path,
      );
    }
    const m = configs()["vizmode-mcp"]!.production;
    assert.ok(runsWorkerFirst(m, "/"));
    assert.ok(!runsWorkerFirst(m, "/viewer/app.js"), "the viewer's code");
  });

  void test("requires www to reach vizmode-auth, which sends it to the apex", () => {
    const all = configs();
    all["vizmode-auth"]!.production.routes = (
      all["vizmode-auth"]!.production.routes ?? []
    ).filter((r) => typeof r === "string" || !r.pattern.startsWith("www."));
    assert.ok(problems(all).some((p) => p.includes("www.vizmode.ai")));
  });
});

void suite("the site's two modes (its cloudflare.config.ts)", () => {
  void test("keeps public pages at the edge in production only where the deploy says so", async () => {
    const before = process.env["VIZMODE_DEPLOY_EDGE_CACHE"];
    try {
      process.env["VIZMODE_DEPLOY_EDGE_CACHE"] = "on";
      assert.equal(
        (await siteConfig("production")).vars["VIZMODE_EDGE_CACHE"],
        "on",
      );
      assert.equal(
        (await siteConfig("development")).vars["VIZMODE_EDGE_CACHE"],
        "off",
      );
      process.env["VIZMODE_DEPLOY_EDGE_CACHE"] = "yes";
      assert.equal(
        (await siteConfig("production")).vars["VIZMODE_EDGE_CACHE"],
        "off",
      );
    } finally {
      if (before === undefined) {
        delete process.env["VIZMODE_DEPLOY_EDGE_CACHE"];
      } else {
        process.env["VIZMODE_DEPLOY_EDGE_CACHE"] = before;
      }
    }
  });

  void test("refuses a mode it does not have, rather than run one of the two under it", async () => {
    await assert.rejects(siteConfig("staging"), /two modes.*"staging"/);
  });
});

void suite("the site's Build Output, which cf deploys", () => {
  /** A Build Output as production's build makes it from `source`. */
  function built(source = committed["vizmode"]!.production): BuiltSite {
    const config = structuredClone(source);
    return {
      mode: "production",
      raw: {},
      config: { ...config, assets: { binding: "ASSETS" } },
    };
  }

  void test("is its source, with the adapter's ASSETS binding", () => {
    assert.deepEqual(
      builtSiteProblems(built(), committed["vizmode"]!.production),
      [],
    );
  });

  void test("is refused when built in another mode, or for another config", () => {
    const source = committed["vizmode"]!.production;
    const local = built();
    (local as { mode: string }).mode = "development";
    assert.match(
      builtSiteProblems(local, source).join("\n"),
      /built in mode "development", not production/,
    );
    const stale = built({
      ...source,
      vars: { ...source.vars, VIZMODE_EDGE_CACHE: "on" },
    });
    assert.match(
      builtSiteProblems(stale, source).join("\n"),
      /has vars .*"VIZMODE_EDGE_CACHE":"on".* where cloudflare.config.ts has/,
    );
    const bare = built();
    delete (bare.config as { assets?: unknown }).assets;
    assert.match(
      builtSiteProblems(bare, source).join("\n"),
      /no ASSETS binding/,
    );
  });
});

void suite("the site's server-island key", () => {
  void test("is required, and must be one astro create-key makes", () => {
    assert.match(astroKeyProblem(undefined) ?? "", /not set/);
    assert.match(astroKeyProblem("") ?? "", /not set/);
    assert.match(astroKeyProblem("short") ?? "", /32 bytes/);
    assert.equal(astroKeyProblem(Buffer.alloc(32, 7).toString("base64")), null);
  });
});

void suite("route matching", () => {
  const route = (pattern: string, customDomain = false) => ({
    pattern,
    customDomain,
  });

  void test("matches the query too, so only a trailing * takes one", () => {
    assert.ok(routeMatches(route("vizmode.ai/signout*"), "vizmode.ai/signout"));
    assert.ok(
      routeMatches(route("vizmode.ai/authorize*"), "vizmode.ai/authorize?a=b"),
    );
    assert.ok(!routeMatches(route("vizmode.ai/"), "vizmode.ai/?a=b"));
    assert.ok(!routeMatches(route("vizmode.ai/"), "vizmode.ai/standin/token"));
    assert.ok(
      !routeMatches(route("vizmode.ai/oauth/*"), "vizmode.ai/oauthx/token"),
    );
  });

  void test("a custom domain takes its whole host and no other", () => {
    assert.ok(
      routeMatches(route("mcp.vizmode.ai", true), "mcp.vizmode.ai/s/x?y"),
    );
    assert.ok(!routeMatches(route("mcp.vizmode.ai", true), "vizmode.ai/mcp"));
  });

  void test("the committed auth routes reach every path vizmode-auth serves", () => {
    const routes = committed["vizmode-auth"]!.production.routes ?? [];
    for (const path of AUTH_PATHS) {
      assert.ok(
        routes.some(
          (r) =>
            typeof r !== "string" &&
            routeMatches(route(r.pattern), `vizmode.ai${path}`),
        ),
        path,
      );
    }
  });
});
