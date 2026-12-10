/**
 * Keeping public pages at Cloudflare's edge, through the Workers Cache
 * API, so a visitor's page view is answered near them without reaching
 * the story service, and its writer purges them the moment what a
 * visitor may see changes (vizmode-mcp's purge/, by tag).
 *
 * What is kept, and for whom:
 *
 * - A page opts in by a header only this Worker reads (EDGE_HEADER):
 *   how long the edge may keep it, and its tags, each naming what it
 *   shows: `p:<page>` a story, `s:<page>` a series, `h:<handle>` a
 *   person's byline or profile, `lists` every list of stories. The
 *   header never leaves this Worker.
 * - Only a request with no session cookie reads or fills the cache, so
 *   an owner's page, a signed-in visitor's vote, and anything else a
 *   cookie changes is never kept and never served from it. The key is
 *   the address alone, with no cookie in it, because no request that
 *   carries one ever reaches the cache.
 * - A revision's parts (/story/<page>/r/<revision>/...) are the same
 *   for everyone, signed in or not, read by no cookie, so every request
 *   reads and fills them. Only a part served public and immutable is
 *   kept (a published story's), never a private one (a story shared by
 *   link alone), so unsharing never waits on the edge.
 * - Only a 200 with no Set-Cookie is kept.
 * - The edge's copy says how long the edge keeps it; the visitor's
 *   browser gets the page's own Cache-Control, unchanged, from either.
 * - Pages are kept only where VIZMODE_EDGE_CACHE is "on" (production's
 *   with a purge token), since only a purge, through the zone's API,
 *   empties them as what they show changes. A revision's public parts
 *   are kept either way, since what they hold never changes: where a
 *   purge reaches them, until one does (REVISION_SECONDS at most);
 *   where none does, for UNPURGED_SECONDS, which bounds how long one
 *   answers after its story leaves view.
 */

/** The header a page sets to be kept: seconds, then its tags. */
export const EDGE_HEADER = "x-vizmode-edge";

/** Says on a response whether the edge answered it: "hit" or "miss". */
export const CACHE_STATUS = "x-vizmode-cache";

/** The page's own Cache-Control, kept beside the edge's copy. */
const CLIENT_CACHE = "x-vizmode-client-cache";

/** How a page asks to be kept. */
export interface Edge {
  /** How long the edge may keep it, in seconds. */
  readonly seconds: number;
  /** What it shows, as purge tags (mirror.ts's in vizmode-mcp). */
  readonly tags: readonly string[];
}

/** How long a public page is kept: a purge empties it before then. */
export const PAGE_SECONDS = 60;

/**
 * How long the edge keeps a revision's part: what is kept under a
 * revision never changes, and a purge empties it as the story leaves
 * view; a day bounds what a purge that kept failing could leave.
 */
export const REVISION_SECONDS = 86_400;

/**
 * How long the edge keeps a revision's part where no purge reaches it
 * (VIZMODE_EDGE_CACHE off): what a revision holds never changes, but
 * its story can leave view, and then its parts answer from the edge
 * for at most this long, no longer than the gallery itself may be kept
 * by a cache after it stops listing the story (its
 * stale-while-revalidate, pages/gallery/index.astro).
 */
export const UNPURGED_SECONDS = 600;

/** A tag as it may be sent: no comma or space, at most 1024 bytes. */
function isTag(tag: string): boolean {
  return /^[\w:@.-]{1,1024}$/.test(tag);
}

/** Marks a page to be kept at the edge, as EDGE_HEADER says. */
export function markEdge(headers: Headers, edge: Edge): void {
  const tags = edge.tags.filter(isTag);
  if (tags.length > 0 && edge.seconds > 0) {
    headers.set(EDGE_HEADER, `${Math.floor(edge.seconds)} ${tags.join(" ")}`);
  }
}

/** A mark read back; undefined for none or one malformed. */
export function readEdge(value: string | null): Edge | undefined {
  if (value === null) {
    return undefined;
  }
  const [seconds, ...tags] = value.split(" ");
  const s = Number(seconds);
  return Number.isInteger(s) && s > 0 && tags.length > 0 && tags.every(isTag)
    ? { seconds: s, tags }
    : undefined;
}

/**
 * Whether a revision's part may be kept at the edge, as its service
 * said: the same for anyone and for good (public, immutable), never
 * one for its owner alone or a link they may revoke (private), nor one
 * to ask again (no-cache, no-store).
 */
export function keptForGood(cacheControl: string | null): boolean {
  const c = (cacheControl ?? "").toLowerCase();
  return (
    /\bpublic\b/.test(c) &&
    /\bimmutable\b/.test(c) &&
    !/\b(private|no-store|no-cache)\b/.test(c)
  );
}

/** Whether a path's answer is the same for everyone, cookie or not. */
export function sameForEveryone(pathname: string): boolean {
  return /^\/story\/[\w-]{1,64}\/r\/[\w-]{1,128}\//.test(pathname);
}

/**
 * The query parameters a page reads, by path: the only ones its key
 * keeps, sorted, so an address with others added is the same page.
 */
function paramsOf(pathname: string): readonly string[] {
  if (pathname === "/gallery" || pathname === "/gallery.json") {
    return ["category", "cursor", "limit", "q", "sort"];
  }
  if (pathname === "/oembed") {
    return ["format", "maxheight", "maxwidth", "url"];
  }
  if (pathname.startsWith("/@")) {
    return ["cursor"];
  }
  if (/^\/story\/[\w-]{1,64}$/.test(pathname)) {
    return ["play"];
  }
  return [];
}

/** The key a request is kept by: the site's origin, its path and the parameters its page reads. */
export function cacheKey(url: URL, origin: string): string {
  const key = new URL(url.pathname, origin);
  for (const name of paramsOf(url.pathname)) {
    for (const value of url.searchParams.getAll(name)) {
      key.searchParams.append(name, value);
    }
  }
  key.searchParams.sort();
  return key.toString();
}

/** The Cache API, as far as this needs it. */
export interface EdgeStore {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

export interface Through {
  readonly request: Request;
  readonly url: URL;
  /** The site's own origin, which every key is made under. */
  readonly origin: string;
  /**
   * Whether a purge reaches what the edge keeps (VIZMODE_EDGE_CACHE on):
   * then pages are kept too; else only a revision's public parts, for
   * UNPURGED_SECONDS at most.
   */
  readonly enabled: boolean;
  /** Whether the request carries a session cookie. */
  readonly signedIn: boolean;
  readonly store: EdgeStore;
  /** Renders the page, as the Worker would without the edge. */
  readonly render: () => Promise<Response>;
  /** Work after the answer: the copy's write. */
  readonly later: (work: Promise<unknown>) => void;
}

function withoutMark(r: Response, status?: string): Response {
  const headers = new Headers(r.headers);
  headers.delete(EDGE_HEADER);
  if (status !== undefined) {
    headers.set(CACHE_STATUS, status);
  }
  return new Response(r.body, {
    status: r.status,
    statusText: r.statusText,
    headers,
  });
}

/**
 * The page, from the edge where it may be, else rendered, and kept
 * there if it asked to be and may be (the rules above).
 */
export async function throughEdge(t: Through): Promise<Response> {
  const method = t.request.method;
  const anyone = sameForEveryone(t.url.pathname);
  if (method !== "GET" || (!anyone && (!t.enabled || t.signedIn))) {
    return withoutMark(await t.render());
  }
  const key = cacheKey(t.url, t.origin);
  let hit: Response | undefined;
  try {
    hit = await t.store.match(key);
  } catch (error) {
    console.error("reading the edge cache", error);
  }
  if (hit !== undefined) {
    const headers = new Headers(hit.headers);
    const client = headers.get(CLIENT_CACHE);
    headers.delete(CLIENT_CACHE);
    headers.delete("cache-tag");
    if (client === null) {
      headers.delete("cache-control");
    } else {
      headers.set("cache-control", client);
    }
    headers.set(CACHE_STATUS, "hit");
    return new Response(hit.body, { status: hit.status, headers });
  }
  const rendered = await t.render();
  const edge = readEdge(rendered.headers.get(EDGE_HEADER));
  if (
    edge !== undefined &&
    rendered.status === 200 &&
    !rendered.headers.has("set-cookie") &&
    rendered.body !== null &&
    (!anyone || keptForGood(rendered.headers.get("cache-control")))
  ) {
    const seconds = t.enabled
      ? edge.seconds
      : Math.min(edge.seconds, UNPURGED_SECONDS);
    const [mine, theirs] = rendered.body.tee();
    const headers = new Headers(rendered.headers);
    headers.delete(EDGE_HEADER);
    const client = headers.get("cache-control");
    if (client !== null) {
      headers.set(CLIENT_CACHE, client);
    }
    headers.set("cache-control", `public, max-age=${seconds}`);
    headers.set("cache-tag", edge.tags.join(","));
    t.later(
      t.store
        .put(key, new Response(mine, { status: 200, headers }))
        .catch((error: unknown) =>
          console.error("writing the edge cache", error),
        ),
    );
    return withoutMark(
      new Response(theirs, {
        status: rendered.status,
        statusText: rendered.statusText,
        headers: rendered.headers,
      }),
      "miss",
    );
  }
  return withoutMark(rendered, "miss");
}

/** The Worker's own cache, as the Cache API gives it. */
export function defaultStore(): EdgeStore {
  const cache = (globalThis as unknown as { caches: { default: Cache } }).caches
    .default;
  return {
    match: (key) => cache.match(key),
    put: (key, response) => cache.put(key, response),
  };
}

interface Cache {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}
