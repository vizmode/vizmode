/**
 * A browser, as far as sign-in needs one: it keeps cookies per host
 * (and, as browsers do, not per port), follows redirects by hand so a
 * test can see each step, and fills in the stand-in's form and the
 * consent page. Requests go through `fetch`, which a test points at
 * its Workers.
 */

import assert from "node:assert/strict";

export type Fetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export class Browser {
  readonly #fetch: Fetch;
  /** Cookies by host name, then by cookie name. */
  readonly #jar = new Map<string, Map<string, string>>();
  /** Every URL visited, in order, for assertions about the path taken. */
  readonly visited: string[] = [];
  /**
   * The address Cloudflare would report for this browser, so that the
   * Workers' per-address rate limits count each test browser apart.
   */
  readonly address = `198.51.100.${Math.floor(Math.random() * 254) + 1}`;

  constructor(fetch: Fetch) {
    this.#fetch = fetch;
  }

  cookie(url: string | URL, name: string): string | undefined {
    return this.#jar.get(new URL(url).hostname)?.get(name);
  }

  cookies(url: string | URL): Map<string, string> {
    return new Map(this.#jar.get(new URL(url).hostname) ?? []);
  }

  setCookie(url: string | URL, name: string, value: string): void {
    const host = new URL(url).hostname;
    const jar = this.#jar.get(host) ?? new Map<string, string>();
    jar.set(name, value);
    this.#jar.set(host, jar);
  }

  /** One request, cookies sent and kept; never follows a redirect. */
  async request(url: string | URL, init: RequestInit = {}): Promise<Response> {
    const u = new URL(url);
    this.visited.push(`${init.method ?? "GET"} ${u.toString()}`);
    const headers = new Headers(init.headers);
    headers.set("cf-connecting-ip", this.address);
    const jar = this.#jar.get(u.hostname);
    if (jar !== undefined && jar.size > 0) {
      headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    }
    const response = await this.#fetch(u, {
      ...init,
      headers,
      redirect: "manual",
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const eq = pair!.indexOf("=");
      const name = pair!.slice(0, eq).trim();
      const value = pair!.slice(eq + 1).trim();
      const cleared = attrs.some((a) => /^\s*max-age=0\s*$/i.test(a));
      const host = this.#jar.get(u.hostname) ?? new Map<string, string>();
      if (cleared) {
        host.delete(name);
      } else {
        host.set(name, value);
      }
      this.#jar.set(u.hostname, host);
    }
    return response;
  }

  /**
   * Follows redirects from `url` until a response is not one, or until
   * `stop` says a location is where to stop (a client's redirect URI,
   * which no Worker here serves). Answers the last response, or the
   * location stopped at.
   */
  async follow(
    url: string | URL,
    stop: (location: URL) => boolean = () => false,
    init: RequestInit = {},
  ): Promise<{ response: Response; url: URL; stopped?: URL }> {
    let at = new URL(url);
    let response = await this.request(at, init);
    for (let hops = 0; hops < 20; hops++) {
      const location = response.headers.get("location");
      if (
        response.status < 300 ||
        response.status >= 400 ||
        location === null
      ) {
        return { response, url: at };
      }
      await response.body?.cancel();
      const next = new URL(location, at);
      if (stop(next)) {
        return { response, url: at, stopped: next };
      }
      at = next;
      response = await this.request(at);
    }
    assert.fail(`too many redirects from ${url.toString()}`);
  }

  /** Posts a form from the page at `page`, as a browser would. */
  async submit(
    page: URL,
    action: string,
    fields: Record<string, string>,
    stop?: (location: URL) => boolean,
  ): Promise<{ response: Response; url: URL; stopped?: URL }> {
    const target = new URL(action, page);
    const first = await this.request(target, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: page.origin,
      },
      body: new URLSearchParams(fields).toString(),
    });
    const location = first.headers.get("location");
    if (first.status < 300 || first.status >= 400 || location === null) {
      return { response: first, url: target };
    }
    await first.body?.cancel();
    const next = new URL(location, target);
    if (stop?.(next) === true) {
      return { response: first, url: target, stopped: next };
    }
    return this.follow(next, stop);
  }
}

/** The hidden fields and the action of the first form on a page. */
export function formOf(
  html: string,
  index = 0,
): {
  action: string;
  fields: Record<string, string>;
} {
  const forms = [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)];
  const form = forms[index];
  assert.ok(form !== undefined, `no form ${index} in the page`);
  const action = /action="([^"]*)"/.exec(form[1]!)?.[1] ?? "";
  const fields: Record<string, string> = {};
  for (const m of form[2]!.matchAll(
    /<input type="hidden" name="([^"]+)" value="([^"]*)">/g,
  )) {
    fields[m[1]!] = unescape(m[2]!);
  }
  return { action, fields };
}

function unescape(value: string): string {
  return value.replace(/&#(\d+);/g, (_, n: string) =>
    String.fromCharCode(Number(n)),
  );
}

/**
 * Signs in through the stand-in from wherever `start` leads (a sign-in
 * page, or a page that sends the browser to one), as `email`, and
 * approves consent if a consent page comes. Stops at a location `stop`
 * names, or where the redirects end.
 */
export async function signInThroughStandin(
  browser: Browser,
  start: string | URL,
  email: string,
  stop: (location: URL) => boolean = () => false,
  options: { readonly verified?: boolean; readonly approve?: boolean } = {},
): Promise<{ response: Response; url: URL; stopped?: URL }> {
  let at = await browser.follow(start, stop);
  for (let step = 0; step < 6 && at.stopped === undefined; step++) {
    if (at.response.status !== 200) {
      return at;
    }
    const html = await at.response.text();
    if (html.includes('href="/signin/standin?')) {
      const href = /href="(\/signin\/standin\?[^"]+)"/.exec(html)![1]!;
      at = await browser.follow(new URL(unescape(href), at.url), stop);
    } else if (html.includes("Stand-in sign-in")) {
      const form = formOf(html);
      at = await browser.submit(
        at.url,
        form.action,
        {
          ...form.fields,
          email,
          name: email.split("@")[0]!,
          ...(options.verified === false ? {} : { verified: "1" }),
          decision: "allow",
        },
        stop,
      );
    } else if (html.includes('name="decision" value="approve"')) {
      const form = formOf(html);
      at = await browser.submit(
        at.url,
        form.action,
        {
          ...form.fields,
          decision: options.approve === false ? "deny" : "approve",
        },
        stop,
      );
    } else {
      return { ...at, response: new Response(html, at.response) };
    }
  }
  return at;
}
