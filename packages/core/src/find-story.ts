/**
 * Finding one of the person's own stories for scene_open, on every
 * host: by its name (the session id every readout heads), by a link to
 * it the user pasted, or by words from its title. A host reads the
 * argument with `openAsk`, looks up what it names among the person's
 * own stories alone, and answers with `findStories` and the refusals
 * here, so every host says the same.
 *
 * What the person never learns of anyone else's story: a link or name
 * of another person's private story is answered exactly as one that
 * names nothing (NONE's answer, which never repeats what was asked),
 * and title words search the person's own stories only. Another
 * person's story shared by link or published may be acknowledged, and
 * is pointed at scene_new's `from`, which copies it.
 *
 * Words match as the gallery's search matches them (the site's
 * contract/search.ts): folded (compatibility forms, no accents, lower
 * case, no apostrophes), a word a run of letters and digits, common
 * English words dropped, a term matching any word it begins, and a
 * plural its singular. Every term must match.
 */

/** One of the person's stories, as scene_open finds and lists them. */
export interface StoryListing {
  /** Its name: what scene_open takes, and its readouts' "session:". */
  readonly id: string;
  readonly title: string | null;
  /** The person's or the model's sentence on what it explains. */
  readonly description: string | null;
  /** Its first line of narration, which stands in for a missing title. */
  readonly opening: string | null;
  /** When it last changed, in milliseconds since the epoch. */
  readonly changedAt: number;
}

/** The most stories a list of matches shows; the rest are counted. */
export const OPEN_LIST_MAX = 10;

/** How many of the person's latest stories a refusal lists. */
export const OPEN_RECENT = 5;

/** What scene_open's argument names, as read before any lookup. */
export type OpenAsk =
  /**
   * One token that may be a story's name; if the person has none by
   * it, its words are searched for, as `words`.
   */
  | { readonly kind: "name"; readonly name: string }
  /** A link on a site this host serves stories from. */
  | { readonly kind: "link"; readonly link: OpenLink }
  /** A link to somewhere else. */
  | { readonly kind: "elsewhere"; readonly url: string }
  /** Words from a title. */
  | { readonly kind: "words"; readonly text: string };

/**
 * What a link on a story site names: a story by its own name (the
 * owner's /s/<id> and /mine/<id>, and /api/sessions/<id>/…), by its
 * page (/story/<page>, /shared/<page>, /embed/<page>), or by its
 * gallery id (/gallery/<id>); or nothing scene_open can open.
 */
export type OpenLink =
  | { readonly by: "story" | "page" | "gallery"; readonly id: string }
  | { readonly by: "none" };

/** A name, page or gallery id as VizMode makes them: never a path. */
const ID = /^[\w-]{1,64}$/;

/**
 * What scene_open's argument names. `origins` are the sites this host
 * serves stories at (the hosted app's, with or without www.); a local
 * server passes its own, and any port of localhost is its own too,
 * since a link from an earlier run may name another port.
 */
export function openAsk(text: string, origins: readonly string[]): OpenAsk {
  const given = text.trim();
  if (ID.test(given)) {
    return { kind: "name", name: given };
  }
  const url = urlIn(given);
  if (url === undefined) {
    return { kind: "words", text: given };
  }
  const ours = new Set(origins.flatMap(sameSite));
  const local = origins.some((o) => URL.canParse(o) && isLocal(new URL(o)));
  if (!ours.has(url.origin) && !(local && isLocal(url))) {
    return { kind: "elsewhere", url: url.origin };
  }
  const m =
    /^\/(s|mine|story|shared|embed|gallery|api\/sessions)\/([^/]+)(?:\/.*)?$/.exec(
      url.pathname,
    );
  const id = m === null ? undefined : decoded(m[2]!);
  if (m === null || id === undefined || !ID.test(id)) {
    return { kind: "link", link: { by: "none" } };
  }
  const by =
    m[1] === "gallery"
      ? "gallery"
      : m[1] === "story" || m[1] === "shared" || m[1] === "embed"
        ? "page"
        : "story";
  return { kind: "link", link: { by, id } };
}

/** The URL a text is, with or without its scheme; undefined for words. */
function urlIn(text: string): URL | undefined {
  if (/\s/.test(text)) {
    return undefined;
  }
  const withScheme = /^https?:\/\//i.test(text)
    ? text
    : /^(?:www\.)?[\w-]+(?:\.[\w-]+)+(?::\d+)?\//i.test(text) ||
        /^localhost(?::\d+)?\//i.test(text)
      ? `https://${text}`
      : undefined;
  if (withScheme === undefined) {
    return undefined;
  }
  try {
    const url = new URL(withScheme);
    // A link typed without its scheme is read as https, and a local
    // server's as http, which is what it serves.
    if (!/^https?:\/\//i.test(text) && onThisComputer(url)) {
      url.protocol = "http:";
    }
    return url;
  } catch {
    return undefined;
  }
}

function decoded(part: string): string | undefined {
  try {
    return decodeURIComponent(part);
  } catch {
    return undefined;
  }
}

/** An origin, and its www. form or the one without, as the same site. */
function sameSite(origin: string): string[] {
  try {
    const u = new URL(origin);
    const other = u.hostname.startsWith("www.")
      ? u.hostname.slice(4)
      : `www.${u.hostname}`;
    return [
      u.origin,
      `${u.protocol}//${other}${u.port === "" ? "" : `:${u.port}`}`,
    ];
  } catch {
    return [];
  }
}

/** Whether a link is to this computer, by its host alone. */
function onThisComputer(url: URL): boolean {
  return (
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "[::1]"
  );
}

/** Whether a link is to a server on this computer, as a local one serves. */
function isLocal(url: URL): boolean {
  return url.protocol === "http:" && onThisComputer(url);
}

/** What words found among the person's stories. */
export type StoryFind =
  | { readonly kind: "one"; readonly story: StoryListing }
  | {
      readonly kind: "several";
      /** The latest to change first, at most OPEN_LIST_MAX. */
      readonly stories: readonly StoryListing[];
      /** How many more matched. */
      readonly more: number;
    }
  | {
      readonly kind: "none";
      /** The person's latest to change, at most OPEN_RECENT. */
      readonly recent: readonly StoryListing[];
    };

/**
 * The person's stories that words name. A story matches when every
 * term is in its title (its opening standing in for a title it lacks);
 * only when none matches so are its description and opening searched
 * as well, so a word of a title is never crowded out by stories that
 * merely mention it. Text of nothing but common words finds none.
 */
export function findStories(
  stories: readonly StoryListing[],
  text: string,
): StoryFind {
  const latest = [...stories].sort(
    (a, b) => b.changedAt - a.changedAt || (a.id < b.id ? 1 : -1),
  );
  const terms = termsOf(text);
  const none: StoryFind = {
    kind: "none",
    recent: latest.slice(0, OPEN_RECENT),
  };
  if (terms.length === 0) {
    return none;
  }
  const by = (fields: (s: StoryListing) => (string | null)[]) =>
    latest.filter((s) => {
      const found = fields(s).flatMap((f) => (f === null ? [] : words(f)));
      return terms.every((t) => {
        const forms = stems(t);
        return found.some((w) => forms.some((f) => w.startsWith(f)));
      });
    });
  let matched = by((s) => [s.title ?? s.opening]);
  if (matched.length === 0) {
    matched = by((s) => [s.title, s.description, s.opening]);
  }
  if (matched.length === 0) {
    return none;
  }
  if (matched.length === 1) {
    return { kind: "one", story: matched[0]! };
  }
  return {
    kind: "several",
    stories: matched.slice(0, OPEN_LIST_MAX),
    more: Math.max(0, matched.length - OPEN_LIST_MAX),
  };
}

/** Words too common to name a story, as the gallery's search drops them. */
const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    "a an and are as at be by can do does for from how i in into is it " +
    "its me my of on or so that the this to what when where which who " +
    "why with work works you your"
  ).split(" "),
);

/** The most terms a text is read for. */
const MAX_TERMS = 8;

function termsOf(text: string): string[] {
  return [...new Set(words(text))]
    .filter((w) => !STOP_WORDS.has(w))
    .slice(0, MAX_TERMS);
}

function words(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/['’ʼ]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
}

/** The forms of a term that may begin a word: itself, and its singular. */
function stems(term: string): string[] {
  const out = [term];
  if (term.length > 4 && term.endsWith("es")) {
    out.push(term.slice(0, -2));
  }
  if (term.length > 3 && term.endsWith("s") && !term.endsWith("ss")) {
    out.push(term.slice(0, -1));
  }
  return out;
}

/** How long ago, in words: "today", "yesterday", "3 days ago". */
export function changedWords(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  const plural = (n: number, unit: string) =>
    `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return plural(minutes, "minute");
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return plural(hours, "hour");
  }
  const days = Math.floor(hours / 24);
  if (days === 1) {
    return "yesterday";
  }
  if (days < 14) {
    return plural(days, "day");
  }
  if (days < 60) {
    return plural(Math.floor(days / 7), "week");
  }
  if (days < 730) {
    return plural(Math.floor(days / 30), "month");
  }
  return plural(Math.floor(days / 365), "year");
}

/** One story as a list shows it: its title, when it changed, its name. */
function listed(s: StoryListing, now: number): string {
  const title =
    s.title !== null && s.title !== ""
      ? `"${s.title}"`
      : s.opening !== null && s.opening !== ""
        ? `untitled, beginning "${s.opening}"`
        : "untitled";
  return `- ${title} · changed ${changedWords(s.changedAt, now)} · session ${s.id}`;
}

/** What scene_open says when words name several of the person's stories. */
export function severalFound(
  found: Extract<StoryFind, { kind: "several" }>,
  now: number,
): string {
  const count = found.stories.length + found.more;
  return [
    `session: ${count} of the user's stories match, so none was opened. Ask the user which they mean, unless it is plain, and pass its session name to scene_open:`,
    ...found.stories.map((s) => listed(s, now)),
    ...(found.more === 0
      ? []
      : [
          `and ${found.more} more, the longest unchanged; more words from the title narrow them.`,
        ]),
  ].join("\n");
}

/**
 * What scene_open says when nothing it was given is one of the
 * person's stories: a name or link that names none of theirs, whether
 * it names nothing or another person's private story, and words no
 * title of theirs holds. It never repeats what was asked, so every
 * such answer is the same.
 */
export function noneFound(
  found: Extract<StoryFind, { kind: "none" }>,
  now: number,
): string {
  const tail =
    'For a story in a series, scene_series lists the user\'s series and their stories. To build on a story someone shared, scene_new with "from": the link copies it.';
  if (found.recent.length === 0) {
    return `session: none of the user's stories matches that, and they have none yet: scene_beat starts one. ${tail}`;
  }
  return [
    `session: none of the user's stories matches that. Their latest:`,
    ...found.recent.map((s) => listed(s, now)),
    `Pass one's session name to scene_open, or other words from its title. ${tail}`,
  ].join("\n");
}

/**
 * What scene_open says of a link to another person's story that they
 * shared or published, which the user may copy but not open.
 */
export const OTHERS_SHARED =
  "session: that link is to a story another person shared, which only they can change, so it was not opened. To build on it, scene_new with \"from\": the link makes a copy, the user's own; to go on with one of the user's stories, pass its session name or words from its title.";

/** What scene_open says of a link on a story site that names no story. */
export function notAStory(site: string): string {
  return `session: that link is to no story; pass a story's session name, a link to its page on ${site}, or words from its title.`;
}

/**
 * What scene_open says of a link to somewhere that keeps none of the
 * user's stories here; `copies` when it is on the site scene_new's
 * `from` copies shared stories from, as a local server's VizMode site.
 */
export function notHere(site: string, url: string, copies: boolean): string {
  return `session: that link is on ${url}, not ${site}, where this VizMode keeps the user's stories; pass a story's session name, a link to it on ${site}, or words from its title.${copies ? ' To build on a story shared there, scene_new with "from": the link copies it here.' : ""}`;
}
