/**
 * Every page and state sign-in and consent can show (pages.ts), as
 * HTML: the headers that keep it safe, the markup that keeps it usable,
 * and what each state must say. ../e2e/pages.e2e.ts looks at the same
 * pages in Chrome and WebKit, with axe.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { formTarget } from "../src/authorize/consent.ts";
import { STYLE } from "../src/page/page-style.ts";
import { STATES } from "./pages.ts";

async function rendered(name: string) {
  const state = STATES.find((s) => s.name === name);
  assert.ok(state !== undefined, name);
  const response = state.render();
  return { response, html: await response.text() };
}

function cspOf(response: Response): Map<string, string> {
  const csp = response.headers.get("content-security-policy") ?? "";
  return new Map(
    csp.split(";").map((d) => {
      const [k, ...v] = d.trim().split(/\s+/);
      return [k!, v.join(" ")] as const;
    }),
  );
}

void suite("every page", () => {
  for (const state of STATES) {
    void test(`${state.name}: safe headers, one heading, labeled controls`, async () => {
      const { response, html } = await rendered(state.name);
      const csp = cspOf(response);
      assert.equal(csp.get("default-src"), "'none'");
      assert.equal(csp.get("frame-ancestors"), "'none'");
      assert.equal(csp.get("base-uri"), "'none'");
      assert.equal(csp.get("font-src"), "'self'");
      assert.equal(csp.get("img-src"), "'self'");
      assert.equal(csp.get("style-src"), "'unsafe-inline'");
      assert.equal(csp.has("script-src"), false, "no script, ever");
      assert.match(csp.get("form-action") ?? "", /^'self'( \S+)?$/);
      assert.equal(response.headers.get("x-frame-options"), "DENY");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        response.headers.get("cache-control"),
        "no-store, no-transform",
        "never cached, and no beacon injected at the edge",
      );
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.match(response.headers.get("content-type")!, /^text\/html/);

      assert.doesNotMatch(html, /<script/i, "no script element");
      assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+=/i, "no event handler");
      assert.match(html, /^<!doctype html>\n<html lang="en">/);
      assert.match(
        html,
        /<meta name="viewport" content="width=device-width, initial-scale=1">/,
      );
      assert.match(html, /<title>[^<]+ · VizMode<\/title>/);
      assert.equal(html.match(/<h1\b/g)?.length, 1, "one heading");
      assert.match(
        html,
        /<svg class="lockup"[^>]*role="img" aria-label="VizMode"/,
      );
      for (const img of html.match(/<img\b[^>]*>/g) ?? []) {
        assert.match(img, /\balt="[^"]*"/, img);
      }
      for (const input of html.match(/<input\b[^>]*>/g) ?? []) {
        if (/type="hidden"/.test(input)) {
          continue;
        }
        const id = /\bid="([^"]+)"/.exec(input)?.[1];
        const wrapped = new RegExp(
          `<label class="check">${escapeRe(input)}`,
        ).test(html);
        assert.ok(
          wrapped || (id !== undefined && html.includes(`<label for="${id}">`)),
          input,
        );
      }
      for (const button of html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ??
        []) {
        assert.match(
          button.replace(/<[^>]+>/g, ""),
          /\S/,
          `${button} has words`,
        );
      }
      // Everything the page loads is this Worker's own.
      for (const url of html.match(/(?:href|src)="([^"]+)"/g) ?? []) {
        assert.doesNotMatch(url, /="(?:https?:)?\/\/(?!github\.com)/, url);
      }
    });
  }
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

void suite("sign-in", () => {
  void test("offers Google and GitHub as their guidelines draw them, and says what for", async () => {
    const { html } = await rendered("signin-connect");
    assert.match(
      html,
      /Sign in <span class="unsaid">to connect Claude Code<\/span>/,
    );
    assert.match(html, /published by <b>claude\.ai<\/b>/);
    assert.match(
      html,
      /<a class="provider" href="\/signin\/google\?return_to=x"><img class="provider-logo" src="\/signin\/assets\/google-g\.svg" width="20" height="20" alt=""><span>Continue with Google<\/span><\/a>/,
    );
    assert.match(
      html,
      /<a class="provider" href="\/signin\/github\?return_to=x"><svg class="provider-logo invertocat"[^>]*aria-hidden="true">/,
    );
    assert.match(html, /<span>Continue with GitHub<\/span>/);
    assert.match(html, /only for your name and verified email address/);
    assert.match(
      html,
      /rel="preload" href="\/signin\/assets\/google-sans-500\.woff2"/,
    );
  });

  void test("a registered app is named without a domain, a viewer signs in for stories", async () => {
    const unverified = await rendered("signin-connect-unverified");
    assert.match(unverified.html, /to connect Example Client/);
    assert.doesNotMatch(unverified.html, /published by/);
    assert.match(
      (await rendered("signin-stories")).html,
      /to see your stories/,
    );
    assert.match((await rendered("signin-unknown")).html, /to VizMode/);
  });

  void test("the stand-in's form carries the client's request and allows its viewer", async () => {
    const { response, html } = await rendered("standin");
    assert.match(html, /<title>Stand-in sign-in · VizMode<\/title>/);
    assert.match(
      html,
      /<input type="hidden" name="code_challenge_method" value="S256">/,
    );
    assert.match(
      html,
      /<button class="button primary" name="decision" value="allow">Sign in<\/button>/,
    );
    assert.match(html, /value="deny" formnovalidate>Cancel/);
    assert.equal(
      cspOf(response).get("form-action"),
      "'self' http://localhost:38787",
    );
    assert.match(
      (await rendered("signin-local")).html,
      /Continue with the stand-in/,
    );
  });
});

void suite("consent", () => {
  void test("a client on this computer: its domain, the warning, both choices, and its one redirect", async () => {
    const { response, html } = await rendered("consent-loopback");
    assert.match(
      html,
      /Allow Claude Code <span class="unsaid">to use your VizMode account\?<\/span>/,
    );
    assert.match(html, /Published by <b>claude\.ai<\/b>/);
    assert.match(html, /This sends access to a program on this computer/);
    assert.match(html, /Either way, you go back to <b>127\.0\.0\.1<\/b>/);
    assert.match(html, /<form method="post" action="\/authorize">/);
    assert.match(
      html,
      /<input type="hidden" name="handle" value="h4ndle-of-the-consent">/,
    );
    assert.match(html, /name="decision" value="deny">Deny</);
    assert.match(html, /name="decision" value="approve">Allow</);
    assert.match(
      html,
      /formaction="\/signout">Switch<span class="vh"> account<\/span>/,
    );
    assert.match(html, /<span class="vh">Signed in as <\/span>/);
    assert.match(html, /ada\.lovelace@<wbr>example\.com/);
    assert.match(html, /Make and edit your stories/);
    assert.match(html, /Stay connected/);
    assert.match(html, /It will not get your Google password/);
    assert.equal(
      cspOf(response).get("form-action"),
      "'self' http://127.0.0.1:33418",
    );
  });

  void test("a client on the web: no warning, no refresh token, its origin alone", async () => {
    const { response, html } = await rendered("consent-https");
    assert.doesNotMatch(html, /program on this computer/);
    assert.doesNotMatch(html, /Stay connected/);
    assert.match(html, /you go back to <b>app\.client\.example<\/b>/);
    assert.match(html, /GitHub password/);
    assert.equal(
      cspOf(response).get("form-action"),
      "'self' https://app.client.example",
    );
  });

  void test("a registered client is unverified", async () => {
    const { html } = await rendered("consent-unverified");
    assert.match(html, /<b>Unverified app\.<\/b>/);
    assert.doesNotMatch(html, /Published by/);
  });

  void test("whatever a client or an account calls itself is escaped, and cut short", async () => {
    const { html } = await rendered("consent-hostile");
    assert.doesNotMatch(html, /<script>|<img src=x/);
    assert.match(
      html,
      /&#60;script&#62;alert\(&#34;x&#34;\)&#60;\/script&#62;/,
    );
    assert.match(
      html,
      /&#34;&#62;&#60;img src=x onerror=alert\(1\)&#62;@<wbr>example\.com/,
    );
    assert.match(
      html,
      /runs on and o…/,
      "a name of more than 60 characters is cut",
    );
    assert.match(html, /<span class="monogram">&#60;<\/span>/);
  });

  void test("the redirect a form may follow is one CSP source, or none", () => {
    assert.deepEqual(formTarget("http://127.0.0.1:33418/callback?x=1"), [
      "http://127.0.0.1:33418",
    ]);
    assert.deepEqual(formTarget("http://localhost/cb"), ["http://localhost"]);
    assert.deepEqual(formTarget("https://claude.ai/api/mcp/auth_callback"), [
      "https://claude.ai",
    ]);
    assert.deepEqual(formTarget("com.example.app:/callback"), [
      "com.example.app:",
    ]);
    assert.deepEqual(
      formTarget("http://[::1]:8080/cb"),
      [],
      "CSP cannot name an IPv6 host",
    );
    assert.deepEqual(formTarget("not a url"), []);
  });
});

void suite("problems", () => {
  void test("each says what happened and what to do, and offers a way when there is one", async () => {
    for (const state of STATES.filter((s) => s.name.startsWith("error-"))) {
      const { response, html } = await rendered(state.name);
      assert.ok(response.status >= 400, state.name);
      assert.match(html, /<div class="state">/);
      assert.match(html, /<p class="lede">[^<]+<\/p>/, state.name);
      assert.doesNotMatch(html, /something went wrong|sorry|oops/i, state.name);
    }
    const expired = await rendered("error-expired");
    assert.match(
      expired.html,
      /<a class="button primary" href="\/signin\?return_to=[^"]+">Start again<\/a>/,
    );
    const limited = await rendered("error-rate-limited");
    assert.equal(limited.response.status, 429);
    assert.equal(limited.response.headers.get("retry-after"), "60");
    const detail = await rendered("error-bad-client-request");
    assert.match(
      detail.html,
      /<details class="detail"><summary>Details for the app’s developer<\/summary><code>Invalid redirect URI\./,
    );
  });
});

/** The style's rules, as selector and declarations, media queries opened. */
function rules(): { selector: string; body: string }[] {
  const flat = STYLE.replace(/\/\*[\s\S]*?\*\//g, "").replace(
    /@media[^{]+\{([\s\S]*?\})\s*\}/g,
    "$1",
  );
  return [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim(),
    body: m[2]!,
  }));
}

void suite("the design system", () => {
  void test("every class a page uses is styled, and every style is used", async () => {
    const used = new Set<string>();
    for (const state of STATES) {
      const html = await state.render().text();
      for (const m of html.matchAll(/class="([^"]+)"/g)) {
        for (const c of m[1]!.split(/\s+/)) {
          used.add(c);
        }
      }
    }
    const styled = new Set(
      rules().flatMap((r) =>
        [...r.selector.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((m) => m[1]!),
      ),
    );
    // Hooks for markup and tests, not looks.
    const hooks = new Set(["tile-mark"]);
    assert.deepEqual(
      [...used].filter((c) => !styled.has(c) && !hooks.has(c)),
      [],
      "unstyled",
    );
    assert.deepEqual(
      [...styled].filter((c) => !used.has(c)),
      [],
      "unused",
    );
  });

  void test("spacing comes from the scale, but for the site's and Google's own measures", () => {
    // The site's button, badge and note, and Google's button, keep
    // their owners' numbers; the masthead's top is a clamp.
    const owned =
      /^\.(button|badge|note|provider)( |$)|^\.masthead$|^\.check input$/;
    const off: string[] = [];
    for (const { selector, body } of rules()) {
      for (const d of body.matchAll(
        /(?:^|;)\s*((?:margin|padding|gap)[a-z-]*):\s*([^;]+)/g,
      )) {
        const value = d[2]!.replace(
          /var\(--space-\d\)|calc\([^)]*var\(--space-\d\)[^)]*\)/g,
          "",
        );
        if (/\d+px/.test(value) && !owned.test(selector)) {
          off.push(`${selector} { ${d[1]}: ${d[2]} }`);
        }
      }
    }
    assert.deepEqual(off, []);
  });

  void test("every color is a token", () => {
    for (const { selector, body } of rules()) {
      if (selector === ":root") {
        continue;
      }
      for (const d of body.matchAll(
        /(?:^|;)\s*((?:color|background|fill|border[a-z-]*|box-shadow|outline)):\s*([^;]+)/g,
      )) {
        assert.doesNotMatch(
          d[2]!,
          /#[0-9a-f]{3,6}\b|rgba?\(/i,
          `${selector} { ${d[1]}: ${d[2]} }`,
        );
      }
    }
  });
});

void suite("the design system's tokens", () => {
  void test("the colors the pages share with the site are the site's, in both themes", () => {
    // packages/ui's tokens, each stated once as light-dark(light, dark).
    const ui = fs.readFileSync(
      path.join(import.meta.dirname, "../../ui/src/tokens.css"),
      "utf8",
    );
    const at = STYLE.indexOf("@media (prefers-color-scheme: light)");
    const dark = STYLE.slice(0, at);
    const light = STYLE.slice(at);
    const value = (css: string, name: string) =>
      new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
    const color = String.raw`(#[0-9a-f]+|rgba\([^)]*\))`;
    for (const name of [
      "vm-page",
      "vm-surface",
      "vm-well",
      "vm-line",
      "vm-ink",
      "vm-dim-text",
      "vm-cue",
    ]) {
      const pair = new RegExp(
        String.raw`--${name}:\s*light-dark\(${color},\s*${color}\);`,
      ).exec(ui);
      assert.ok(pair !== null, `${name} is in packages/ui`);
      assert.equal(value(light, name), pair[1], `${name} light`);
      assert.equal(value(dark, name), pair[2], `${name} dark`);
    }
  });
});

void suite("the style", () => {
  void test("loads nothing from another origin, and follows the system's theme", () => {
    for (const url of STYLE.match(/url\("([^"]+)"\)/g) ?? []) {
      assert.match(url, /^url\("\/signin\/assets\/[a-z0-9-]+\.woff2"\)$/, url);
    }
    assert.match(STYLE, /@media \(prefers-color-scheme: light\)/);
    assert.match(STYLE, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(STYLE, /@media \(forced-colors: active\)/);
    assert.match(
      STYLE,
      /:focus-visible \{\n {2}outline: 2px solid var\(--vm-cue\);/,
    );
  });
});
