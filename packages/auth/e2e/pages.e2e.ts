/**
 * Sign-in's and consent's pages in real browsers, Chromium and WebKit,
 * dark and light, at a desktop's width and a phone's, served with the
 * headers the Worker sends them with:
 *
 * - each page loads with no CSP violation, its fonts from this origin,
 *   and no axe-core violation at WCAG 2.2 AA;
 * - at 400% zoom, which is a 320 px viewport, nothing scrolls sideways;
 * - a consent page's Allow and Deny, and the stand-in's Sign in, land
 *   on where their form is answered with: a client on this computer, a
 *   client on the web, a viewer on another port. A browser holds a
 *   form's redirects to its page's form-action, which these pages allow
 *   for their one target alone.
 *
 * Set VIZMODE_AUTH_SHOTS to a folder to keep a screenshot of each page
 * in each browser, theme and width.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import axe from "axe-core";
import type { Browser, Page } from "playwright-core";
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import {
  HTTPS_REDIRECT,
  LOOPBACK_REDIRECT,
  STATES,
  VIEWER_ORIGIN,
} from "../test/pages.ts";

const repo = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const shots = process.env["VIZMODE_AUTH_SHOTS"];

/** The Worker's /signin/assets/ (src/page/page-assets.ts), from disk. */
const ASSETS: Readonly<Record<string, readonly [string, string]>> = {
  "inter-400.woff2": [
    "packages/auth/assets/fonts/inter-400.woff2",
    "font/woff2",
  ],
  "inter-600.woff2": [
    "packages/auth/assets/fonts/inter-600.woff2",
    "font/woff2",
  ],
  "inter-display-600.woff2": [
    "brand/fonts/InterDisplay-SemiBold.woff2",
    "font/woff2",
  ],
  "google-sans-500.woff2": [
    "packages/auth/assets/fonts/google-sans-500.woff2",
    "font/woff2",
  ],
  "google-g.svg": ["packages/auth/assets/google-g.svg", "image/svg+xml"],
  "favicon.svg": ["brand/kit/favicon/favicon.svg", "image/svg+xml"],
};

/** Where a consent page's form is answered with, for the one last shown. */
let consentTarget = LOOPBACK_REDIRECT;

async function send(res: http.ServerResponse, response: Response) {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((v, k) => {
    headers[k] = v;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) {
    headers["set-cookie"] = cookies;
  }
  res.writeHead(response.status, headers);
  res.end(new Uint8Array(await response.arrayBuffer()));
}

async function serve(): Promise<{ origin: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const asset = /^\/signin\/assets\/(.+)$/.exec(url.pathname)?.[1];
      if (asset !== undefined && ASSETS[asset] !== undefined) {
        const [file, type] = ASSETS[asset];
        res.writeHead(200, {
          "content-type": type,
          "x-content-type-options": "nosniff",
        });
        res.end(await fs.readFile(path.join(repo, file)));
        return;
      }
      if (url.pathname === "/control/consent-loopback") {
        // The consent page as it was, its form allowed only this origin:
        // the control, which a browser must stop.
        const page = STATES.find(
          (s) => s.name === "consent-loopback",
        )!.render();
        const csp = page.headers.get("content-security-policy")!;
        page.headers.set(
          "content-security-policy",
          csp.replace(/form-action [^;]+/, "form-action 'self'"),
        );
        consentTarget = LOOPBACK_REDIRECT;
        await send(res, page);
        return;
      }
      const name = /^\/states\/([a-z-]+)$/.exec(url.pathname)?.[1];
      const state = STATES.find((s) => s.name === name);
      if (state !== undefined && req.method === "GET") {
        if (name === "consent-https") {
          consentTarget = HTTPS_REDIRECT;
        } else if (name?.startsWith("consent-") === true) {
          consentTarget = LOOPBACK_REDIRECT;
        }
        await send(res, state.render());
        return;
      }
      if (req.method === "POST" && url.pathname === "/authorize") {
        // As the Worker answers Allow or Deny: the client's redirect URI.
        const body = new URLSearchParams(await text(req));
        const to = new URL(consentTarget);
        to.searchParams.set(
          body.get("decision") === "approve" ? "code" : "error",
          body.get("decision") === "approve" ? "c0de" : "access_denied",
        );
        res.writeHead(302, { location: to.toString() });
        res.end();
        return;
      }
      if (req.method === "POST" && url.pathname === "/states/standin") {
        // As the stand-in answers: sign-in's callback, on this origin...
        res.writeHead(302, { location: "/signin/standin/callback" });
        res.end();
        return;
      }
      if (url.pathname === "/signin/standin/callback") {
        // ...which hands a viewer its code on vizmode-mcp's origin.
        res.writeHead(302, {
          location: `${VIEWER_ORIGIN}/auth/callback?code=v13wer`,
        });
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://localhost:${port}`, close: () => server.close() };
}

function text(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (c: unknown) => (body += String(c)));
    req.on("end", () => resolve(body));
  });
}

const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
} as const;

interface Violation {
  readonly id: string;
  readonly impact: string | null;
  readonly help: string;
  readonly nodes: { readonly target: unknown[] }[];
}

/*
 * What runs in the page, as source: this package's code is checked
 * against Workers' types, not a browser's, so the page's own script is
 * written as the browser reads it.
 */

/** axe at WCAG 2.2 AA and its best practices: the violations alone. */
const AXE = `axe.run(document, {
  runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
  resultTypes: ["violations"],
}).then((r) => r.violations.map((v) => ({
  id: v.id, impact: v.impact, help: v.help,
  nodes: v.nodes.map((n) => ({ target: n.target })),
})))`;

/** The page's faces, by what became of them, and its images. */
const FONTS = `document.fonts.ready.then(() => ({
  failed: [...document.fonts].filter((f) => f.status === "error").map((f) => f.family + " " + f.weight),
  loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family + " " + f.weight),
  google: document.querySelector(".provider:not(.plain)") !== null,
  images: [...document.images].every((i) => i.complete && i.naturalWidth > 0),
}))`;

/** How far the page scrolls sideways. */
const SIDEWAYS = "document.documentElement.scrollWidth - window.innerWidth";

async function audit(page: Page): Promise<Violation[]> {
  // Evaluated by the driver, which a page's CSP does not govern.
  await page.evaluate(axe.source);
  return page.evaluate<Violation[]>(AXE);
}

async function lookAtEveryPage(browser: Browser, engine: string) {
  const { origin, close } = await serve();
  const problems: string[] = [];
  try {
    for (const scheme of ["dark", "light"] as const) {
      for (const [width, viewport] of Object.entries(VIEWPORTS)) {
        const context = await browser.newContext({
          colorScheme: scheme,
          viewport,
          deviceScaleFactor: 2,
        });
        const page = await context.newPage();
        const csp: string[] = [];
        page.on("console", (m) => {
          if (/Content.Security.Policy|Refused to/i.test(m.text())) {
            csp.push(m.text());
          }
        });
        for (const state of STATES) {
          const at = `${engine} ${scheme} ${width} ${state.name}`;
          csp.length = 0;
          await page.goto(`${origin}/states/${state.name}`);
          // Every face the page used came from this origin and decoded;
          // a face nothing on the page needs is never fetched.
          const fonts = await page.evaluate<{
            failed: string[];
            loaded: string[];
            google: boolean;
            images: boolean;
          }>(FONTS);
          const want = [
            '"Inter" 400',
            ...(fonts.google ? ['"Google Sans" 500'] : []),
          ];
          for (const face of want) {
            if (
              !fonts.loaded.some(
                (f) => f.replaceAll('"', "") === face.replaceAll('"', ""),
              )
            ) {
              problems.push(
                `${at}: ${face} did not load (${fonts.loaded.join(", ")})`,
              );
            }
          }
          if (fonts.failed.length > 0 || !fonts.images) {
            problems.push(
              `${at}: failed ${fonts.failed.join(", ")}; images ${String(fonts.images)}`,
            );
          }
          if (csp.length > 0) {
            problems.push(`${at}: ${csp.join(" | ")}`);
          }
          for (const v of await audit(page)) {
            problems.push(
              `${at}: axe ${v.id} (${v.impact}): ${v.help} at ${JSON.stringify(v.nodes.map((n) => n.target))}`,
            );
          }
          if (shots !== undefined) {
            const file = path.join(
              shots,
              `${engine}-${scheme}-${width}`,
              `${state.name}.png`,
            );
            await fs.mkdir(path.dirname(file), { recursive: true });
            await page.screenshot({ path: file, fullPage: true });
          }
        }
        await context.close();
      }
    }
    // 400% zoom on a 1280 px window: a 320 px viewport, at 4x.
    const zoomed = await browser.newContext({
      viewport: { width: 320, height: 640 },
      deviceScaleFactor: 4,
    });
    const page = await zoomed.newPage();
    for (const state of STATES) {
      await page.goto(`${origin}/states/${state.name}`);
      const wide = await page.evaluate<number>(SIDEWAYS);
      if (wide > 0) {
        problems.push(
          `${engine} 400% ${state.name}: scrolls ${wide} px sideways`,
        );
      }
      if (shots !== undefined) {
        const file = path.join(shots, `${engine}-zoom400`, `${state.name}.png`);
        await fs.mkdir(path.dirname(file), { recursive: true });
        await page.screenshot({ path: file, fullPage: true });
      }
    }
    await zoomed.close();
  } finally {
    close();
  }
  assert.deepEqual(problems, [], problems.join("\n"));
}

/**
 * Real listeners where a form's answer may send the browser on this
 * computer: the loopback client, and the viewer on another port. Each
 * records the URLs it was asked for.
 */
async function listeners(): Promise<{
  readonly seen: string[];
  readonly close: () => void;
}> {
  const seen: string[] = [];
  const servers: http.Server[] = [];
  const targets = [
    [new URL(LOOPBACK_REDIRECT), ["127.0.0.1"]],
    [new URL(VIEWER_ORIGIN), ["127.0.0.1", "::1"]],
  ] as const;
  for (const [url, hosts] of targets) {
    for (const host of hosts) {
      const server = http.createServer((req, res) => {
        seen.push(`${url.origin}${req.url ?? ""}`);
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("landed");
      });
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(Number(url.port), host, resolve);
      });
      servers.push(server);
    }
  }
  return { seen, close: () => servers.forEach((s) => s.close()) };
}

/**
 * Submits the form of `state` with `button`, and answers where the
 * browser went once it left this origin: the first request it made
 * elsewhere, which a browser makes only if form-action allows it. A
 * page stopped by its CSP makes none, and answers its own URL.
 */
async function landing(
  browser: Browser,
  origin: string,
  state: string,
  button: string,
): Promise<string> {
  const context = await browser.newContext();
  const page = await context.newPage();
  // The web client has no server; Chrome may still try its name once
  // before the route answers, which is the request this looks for.
  await page.route(`${new URL(HTTPS_REDIRECT).origin}/**`, (route) =>
    route.fulfill({ status: 200, body: "landed", contentType: "text/plain" }),
  );
  let away: string | undefined;
  page.on("request", (r) => {
    if (away === undefined && !r.url().startsWith(origin)) {
      away = r.url();
    }
  });
  try {
    await page.goto(
      `${origin}/${state.includes("/") ? state : `states/${state}`}`,
    );
    await Promise.all([
      page
        .waitForEvent("request", {
          predicate: (r) => !r.url().startsWith(origin),
          timeout: 5000,
        })
        .catch(() => undefined),
      page.click(button),
    ]);
    return away ?? page.url();
  } finally {
    await context.close();
  }
}

async function formsLand(browser: Browser) {
  const { origin, close } = await serve();
  const at = await listeners();
  try {
    assert.equal(
      await landing(
        browser,
        origin,
        "consent-loopback",
        'button[value="approve"]',
      ),
      `${LOOPBACK_REDIRECT}?code=c0de`,
      "Allow, a client on this computer",
    );
    assert.equal(
      await landing(
        browser,
        origin,
        "consent-loopback",
        'button[value="deny"]',
      ),
      `${LOOPBACK_REDIRECT}?error=access_denied`,
      "Deny",
    );
    assert.equal(
      await landing(
        browser,
        origin,
        "consent-https",
        'button[value="approve"]',
      ),
      `${HTTPS_REDIRECT}?code=c0de`,
      "Allow, a client on the web",
    );
    assert.equal(
      await landing(browser, origin, "standin", 'button[value="allow"]'),
      `${VIEWER_ORIGIN}/auth/callback?code=v13wer`,
      "the stand-in, to a viewer on another port",
    );
    assert.ok(
      at.seen.includes(`${LOOPBACK_REDIRECT}?code=c0de`),
      at.seen.join(" "),
    );
    // The control: with form-action 'self' alone, the browser stays put.
    assert.equal(
      await landing(
        browser,
        origin,
        "control/consent-loopback",
        'button[value="approve"]',
      ),
      `${origin}/control/consent-loopback`,
      "form-action 'self' alone stops the redirect",
    );
  } finally {
    close();
    at.close();
  }
}

async function inEach(
  t: { skip: (message: string) => void },
  engine: Engine,
  run: (browser: Browser, engine: string) => Promise<void>,
) {
  let browser: Browser;
  if (engine === "chromium") {
    browser = await launchChromium();
  } else {
    const wk = await launchWebkit().catch(() => null);
    if (wk === null) {
      t.skip("Playwright's WebKit is not installed");
      return;
    }
    browser = wk;
  }
  try {
    await run(browser, engine);
  } finally {
    await browser.close();
  }
}

type Engine = "chromium" | "webkit";

void suite("sign-in's and consent's pages in browsers", () => {
  for (const [engine, name] of [
    ["chromium", "Chromium"],
    ["webkit", "WebKit"],
  ] as const) {
    void test(`${name}: every page loads within its CSP, and axe finds nothing`, (t) =>
      inEach(t, engine, lookAtEveryPage));
    void test(`${name}: Allow, Deny and the stand-in land where their forms are answered`, (t) =>
      inEach(t, engine, formsLand));
  }
});
