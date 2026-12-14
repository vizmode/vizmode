/**
 * Handles: a person's public name on VizMode, as in vizmode.ai/@handle
 * and "Shared by @handle" (PLAN.md, "Handles"). One list of rules, read
 * by the service that keeps the one index of handles (vizmode-mcp's
 * handle aspect) and by the Account page, which says what is wrong
 * with a handle as it is typed.
 *
 * The form: 3 to 39 characters, lowercase letters and digits, with
 * single hyphens between them, never at either end; and never a word
 * the site or the service reserves (RESERVED). Nobody has to choose
 * one: everyone is given a neutral one when their account is made
 * (`quiet-otter-482`), never made from their name, email or a
 * provider's username, since a handle is public.
 */

/** The fewest characters a handle has. */
export const HANDLE_MIN = 3;

/** The most characters a handle has. */
export const HANDLE_MAX = 39;

/**
 * How long a handle someone gave up still leads to them, and stays
 * theirs: nobody else may claim it meanwhile, so a link to their page
 * or a credit naming it never reaches someone else while people still
 * follow it. A handle of a deleted account is held as long, leading
 * nowhere.
 */
export const HANDLE_HOLD_DAYS = 90;

/** HANDLE_HOLD_DAYS, in milliseconds. */
export const HANDLE_HOLD_MS = HANDLE_HOLD_DAYS * 24 * 60 * 60 * 1000;

/**
 * The most handles a person can hold at once besides their own: each
 * change holds the old one for HANDLE_HOLD_DAYS, so this many changes
 * in that time is the limit, which keeps anyone from holding a crowd
 * of handles by changing theirs over and over.
 */
export const HANDLE_HELD_MAX = 3;

const FORM = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Words no person may take as their handle: each top-level path of
 * vizmode.ai and of the service beside it (a handle's page is
 * /@handle, but a handle should never read as one of the site's own
 * pages), the words of running a service, and VizMode's name and the
 * names a person could pass themselves off as. test/handles.test.ts
 * checks that every top-level page of the site is here.
 */
export const RESERVED: ReadonlySet<string> = new Set([
  // The site's pages and routes, and vizmode-auth's on the same host.
  "404",
  "500",
  "about",
  "account",
  "accounts",
  "api",
  "apps",
  "assets",
  "auth",
  "authorize",
  "callback",
  "catalog",
  "catalogs",
  "changelog",
  "docs",
  "embed",
  "embeds",
  "explore",
  "export",
  "exports",
  "favicon",
  "fork",
  "forks",
  "gallery",
  "galleries",
  "home",
  "icons",
  "index",
  "install",
  "mcp",
  "mine",
  "oauth",
  "oembed",
  "player",
  "poster",
  "posters",
  "privacy",
  "profile",
  "profiles",
  "review",
  "reviews",
  "settings",
  "share",
  "shared",
  "shares",
  "signin",
  "sign-in",
  "signout",
  "sign-out",
  "signup",
  "sign-up",
  "series",
  "standards",
  "standin",
  "stories",
  "story",
  "terms",
  "type",
  "viewer",
  "viewers",
  "well-known",
  "www",
  // What running a service calls for.
  "abuse",
  "admin",
  "administrator",
  "billing",
  "blog",
  "checkout",
  "contact",
  "copyright",
  "dashboard",
  "developer",
  "developers",
  "dmca",
  "download",
  "downloads",
  "email",
  "feedback",
  "help",
  "legal",
  "license",
  "licenses",
  "login",
  "logout",
  "mail",
  "moderation",
  "moderator",
  "moderators",
  "news",
  "noreply",
  "no-reply",
  "null",
  "official",
  "owner",
  "payment",
  "payments",
  "plan",
  "plans",
  "postmaster",
  "pricing",
  "press",
  "publish",
  "published",
  "register",
  "report",
  "reports",
  "root",
  "safety",
  "search",
  "security",
  "staff",
  "status",
  "subscribe",
  "subscription",
  "support",
  "system",
  "team",
  "trust",
  "undefined",
  "upgrade",
  "user",
  "users",
  "webmaster",
  // VizMode's own name, and the names of those it works with.
  "anthropic",
  "chatgpt",
  "claude",
  "cloudflare",
  "elevenlabs",
  "github",
  "google",
  "openai",
  "viz-mode",
  "vizmode",
  "vizmode-ai",
  "vizmodeai",
]);

/**
 * What is wrong with a handle's form, as a sentence for the person
 * choosing it, or null for none. Whether it is free is the service's
 * to say.
 */
export function handleProblem(handle: string): string | null {
  if (handle === "") {
    return "Choose a handle.";
  }
  if (handle.length < HANDLE_MIN) {
    return `A handle has at least ${HANDLE_MIN} characters.`;
  }
  if (handle.length > HANDLE_MAX) {
    return `A handle has at most ${HANDLE_MAX} characters.`;
  }
  if (!/^[a-z0-9-]+$/.test(handle)) {
    return "Use only lowercase letters, digits and hyphens.";
  }
  if (!FORM.test(handle)) {
    return "A hyphen goes between two letters or digits, one at a time.";
  }
  if (RESERVED.has(handle)) {
    return "That handle is reserved.";
  }
  return null;
}

/** Whether a string is a handle anyone may hold, by its form alone. */
export function isHandle(handle: unknown): handle is string {
  return typeof handle === "string" && handleProblem(handle) === null;
}

/**
 * Whether a string could name a handle's page at all, reserved or not,
 * checked before any lookup: a reserved handle is still a handle the
 * service may hold for itself (its curated stories', `vizmode`).
 */
export function isHandleForm(handle: unknown): handle is string {
  return (
    typeof handle === "string" &&
    handle.length >= HANDLE_MIN &&
    handle.length <= HANDLE_MAX &&
    FORM.test(handle)
  );
}

/** A handle's public page on the site. */
export function profilePath(handle: string): string {
  return `/@${handle}`;
}
