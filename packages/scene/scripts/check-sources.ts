/**
 * Checks the credits in src/sources.ts against what they name:
 *
 *     node packages/scene/scripts/check-sources.ts [--keep <file>] [id…]
 *
 * Run by hand after adding a source, with its id; with none, it checks
 * every source, which takes several minutes. It needs the network, so
 * no test and no CI job runs it.
 *
 * A paper, linked by its DOI, PubMed or PMC id or by a page that names
 * its DOI, is compared with its record in Crossref, Europe PMC or
 * whichever registry holds its DOI: its title, first author and year,
 * the other names credited, and the volume and page where they are
 * given (source-records.ts). Any other page is asked only whether it
 * answers and is titled as the source says. It prints only what needs a
 * person: a credit its record contradicts, with the record, and a link
 * it could not check, with why. It never reads what a paper says.
 *
 * It asks a host for one thing at a time, a few a second at most, and
 * for no page its robots.txt closes. --keep keeps the answers in a file
 * outside the repository and asks again only for what isn't in it.
 */

import fs from "node:fs/promises";
import { parseArgs } from "node:util";
import type { AssetSource } from "../src/catalog.ts";
import { SOURCES } from "../src/sources.ts";
import type { PaperRecord } from "./source-records.ts";
import {
  described,
  faultsOf,
  plain,
  recordIdOf,
  sameTitle,
  words,
} from "./source-records.ts";

/** The least time between two requests to a host. */
const GAP_MS = 350;
/** How many hosts are asked at once. */
const AT_ONCE = 6;
const TIMEOUT_MS = 30_000;
/** The most of a page that is read: its head and its first headings. */
const PAGE_BYTES = 600_000;
const AGENT = "source-check/1.0";

/** Hosts whose pages are never fetched. */
const LEFT = ["openstax.org"];

interface Answer {
  readonly status: number;
  /** Where it was answered from, after any redirect. */
  readonly url: string;
  readonly type: string;
  readonly body: string;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { keep: { type: "string" } },
});

const kept = new Map<string, Answer>(
  values.keep === undefined
    ? []
    : Object.entries(
        JSON.parse(
          await fs.readFile(values.keep, "utf8").catch(() => "{}"),
        ) as Record<string, Answer>,
      ),
);

/** Each host's last request, which the next waits for. */
const lines = new Map<string, Promise<unknown>>();

/** Asks for an address, after the host's other requests, and waits. */
async function ask(url: string, accept = "*/*"): Promise<Answer> {
  const key = `${accept} ${url}`;
  const had = kept.get(key);
  if (had !== undefined) {
    return had;
  }
  const { host } = new URL(url);
  const turn = (lines.get(host) ?? Promise.resolve()).then(async () => {
    const answer = await request(url, accept);
    await new Promise((r) => setTimeout(r, GAP_MS));
    return answer;
  });
  lines.set(
    host,
    turn.catch(() => null),
  );
  const answer = await turn;
  // A busy or failing server may answer next time.
  if (answer.status !== 429 && answer.status < 500) {
    kept.set(key, answer);
  }
  return answer;
}

async function request(url: string, accept: string): Promise<Answer> {
  for (let tries = 0; ; tries++) {
    const r = await fetch(url, {
      headers: { "user-agent": AGENT, accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if ((r.status === 429 || r.status === 503) && tries < 3) {
      await r.body?.cancel();
      const after = Number(r.headers.get("retry-after"));
      await new Promise((done) =>
        setTimeout(done, 1000 * Math.min(after > 0 ? after : 5, 30)),
      );
      continue;
    }
    const type = r.headers.get("content-type") ?? "";
    return { status: r.status, url: r.url, type, body: await textOf(r, type) };
  }
}

/** An answer's text, as much of it as is read; nothing of a file's. */
async function textOf(r: Response, type: string): Promise<string> {
  if (r.body === null || !/html|json|xml|text/.test(type)) {
    await r.body?.cancel();
    return "";
  }
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
  const most = /json/.test(type) ? Infinity : PAGE_BYTES;
  const parts: Uint8Array[] = [];
  let length = 0;
  for await (const part of r.body as AsyncIterable<Uint8Array>) {
    parts.push(part);
    length += part.length;
    if (length > most) {
      break;
    }
  }
  return new TextDecoder(charset).decode(Buffer.concat(parts));
}

interface CrossrefWork {
  readonly type?: string;
  readonly DOI?: string;
  readonly title?: readonly string[] | string;
  readonly subtitle?: readonly string[];
  readonly author?: readonly {
    readonly family?: string;
    readonly given?: string;
    readonly name?: string;
    readonly literal?: string;
  }[];
  readonly editor?: CrossrefWork["author"];
  readonly "container-title"?: readonly string[] | string;
  readonly "short-container-title"?: readonly string[];
  readonly publisher?: string;
  readonly volume?: string;
  readonly page?: string;
  readonly "article-number"?: string;
  readonly [date: `${"issued" | "published"}${string}`]: {
    readonly "date-parts"?: readonly (readonly (number | string | null)[])[];
  };
}

const listed = (x: readonly string[] | string | undefined): string[] =>
  x === undefined ? [] : typeof x === "string" ? [x] : [...x];

/** Years, each once, in order, without what isn't one. */
const ranked = (years: readonly number[]): number[] =>
  [...new Set(years.filter((y) => y > 0))].sort((a, b) => a - b);

/** A record as Crossref keeps it, or doi.org gives it for any registry. */
function fromWork(m: CrossrefWork): PaperRecord {
  const years = (
    ["issued", "published-print", "published-online", "published"] as const
  ).map((k) => Number(m[k]?.["date-parts"]?.[0]?.[0]));
  const written = m.author ?? [];
  const people = written.length > 0 ? written : (m.editor ?? []);
  const subtitle = listed(m.subtitle)[0] ?? "";
  const page = m["article-number"] ?? m.page;
  return {
    title: listed(m.title)[0] ?? "",
    ...(subtitle === "" ? {} : { subtitle }),
    // A registry may list a nameless author among the rest.
    authors: people
      .map((a) => ({
        family: a.family ?? a.name ?? a.literal ?? "",
        given: a.given ?? "",
      }))
      .filter((a) => a.family !== ""),
    years: ranked(years),
    journals: [
      ...listed(m["container-title"]),
      ...listed(m["short-container-title"]),
      // A book has no journal, and its publisher is credited.
      ...(m.type?.includes("book") === true && m.publisher !== undefined
        ? [m.publisher]
        : []),
    ],
    ...(m.publisher === undefined ? {} : { publisher: m.publisher }),
    ...(m.volume === undefined ? {} : { volume: m.volume }),
    ...(page === undefined ? {} : { page }),
    ...(m.DOI === undefined ? {} : { doi: m.DOI }),
  };
}

/** A DOI's record: Crossref's, or that of the registry that holds it. */
async function byDoi(doi: string): Promise<PaperRecord | string> {
  const crossref = await ask(
    `https://api.crossref.org/works/${encodeURIComponent(doi)}`,
  );
  if (crossref.status === 200) {
    return fromWork(
      (JSON.parse(crossref.body) as { message: CrossrefWork }).message,
    );
  }
  const other = await ask(
    `https://doi.org/${encodeURI(doi)}`,
    "application/vnd.citationstyles.csl+json",
  );
  return other.status === 200 && /json/.test(other.type)
    ? fromWork(JSON.parse(other.body) as CrossrefWork)
    : `no registry gives a record of ${doi} (${crossref.status}, ${other.status})`;
}

interface EuropePmcResult {
  readonly doi?: string;
  readonly title?: string;
  readonly pubYear?: string;
  readonly firstPublicationDate?: string;
  readonly authorList?: {
    readonly author: readonly {
      readonly lastName?: string;
      readonly firstName?: string;
      readonly initials?: string;
      readonly collectiveName?: string;
    }[];
  };
  readonly journalInfo?: {
    readonly volume?: string;
    readonly journal?: {
      readonly title?: string;
      readonly isoabbreviation?: string;
    };
  };
  readonly pageInfo?: string;
}

/** Europe PMC's record; or, where it has none, that of the paper's DOI. */
async function byPubMed(
  kind: "pmid" | "pmcid" | "doi",
  id: string,
): Promise<PaperRecord | string> {
  const query =
    kind === "pmid"
      ? `ext_id:${id} src:med`
      : kind === "pmcid"
        ? `PMCID:${id}`
        : `DOI:"${id}"`;
  const answer = await ask(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=${encodeURIComponent(query)}`,
  );
  const m = (
    JSON.parse(answer.body) as {
      resultList?: { result?: readonly EuropePmcResult[] };
    }
  ).resultList?.result?.[0];
  if (m === undefined && kind === "doi") {
    return `Europe PMC gives no record of ${id}`;
  }
  if (m === undefined) {
    const ids = await ask(
      `https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?format=json&ids=${id}`,
    );
    const doi = (
      JSON.parse(ids.body) as { records?: readonly { doi?: string }[] }
    ).records?.[0]?.doi;
    return doi === undefined
      ? `neither Europe PMC nor PMC gives a record of ${id}`
      : await byDoi(doi);
  }
  const journal = m.journalInfo?.journal;
  return {
    title: m.title ?? "",
    authors: (m.authorList?.author ?? []).map((a) => ({
      family: a.lastName ?? a.collectiveName ?? "",
      given: [a.firstName, a.initials].filter(Boolean).join(" "),
    })),
    years: [
      ...new Set(
        [m.pubYear, m.firstPublicationDate?.slice(0, 4)]
          .map(Number)
          .filter((y) => y > 0),
      ),
    ].sort((a, b) => a - b),
    journals: [journal?.title, journal?.isoabbreviation].filter(
      (s) => s !== undefined,
    ),
    ...(m.journalInfo?.volume === undefined
      ? {}
      : { volume: m.journalInfo.volume }),
    ...(m.pageInfo === undefined ? {} : { page: m.pageInfo }),
    ...(m.doi === undefined ? {} : { doi: m.doi }),
  };
}

/** Whether a host's robots.txt lets any client read an address. */
async function open(url: string): Promise<boolean> {
  const { origin, pathname, search } = new URL(url);
  const answer = await ask(`${origin}/robots.txt`).catch(() => null);
  if (answer?.status !== 200 || /html/.test(answer.type)) {
    return true;
  }
  let ours = false;
  let agents = true;
  let best = { length: -1, allow: true };
  for (const line of answer.body.split(/\r?\n/)) {
    const m = /^\s*([\w-]+)\s*:\s*([^#]*?)\s*(?:#.*)?$/.exec(line);
    const [key, value] = [m?.[1]?.toLowerCase(), m?.[2] ?? ""];
    if (key === "user-agent") {
      ours = agents && ours ? true : value === "*";
      agents = true;
      continue;
    }
    if (key !== "allow" && key !== "disallow") {
      continue;
    }
    agents = false;
    if (!ours || value === "") {
      continue;
    }
    const rule = new RegExp(
      `^${value
        .replace(/[.+?^{}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\\?\$$/, "$")}`,
    );
    if (rule.test(pathname + search) && value.length > best.length) {
      best = { length: value.length, allow: key === "allow" };
    }
  }
  return best.allow;
}

/** A page's `<meta>` contents of a name, in order. */
function metas(html: string, name: string): string[] {
  const out: string[] = [];
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const of = /\b(?:name|property)\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (of?.toLowerCase() === name && content !== null) {
      out.push(plain(content[1] ?? content[2] ?? ""));
    }
  }
  return out;
}

/** The record a paper's own page keeps in its head, if it is a paper's. */
function fromPage(html: string): PaperRecord | undefined {
  const [title] = metas(html, "citation_title");
  if (title === undefined) {
    return undefined;
  }
  const dates = [
    ...metas(html, "citation_publication_date"),
    ...metas(html, "citation_online_date"),
    ...metas(html, "citation_date"),
    ...metas(html, "citation_year"),
  ];
  const [volume] = metas(html, "citation_volume");
  const [page] = metas(html, "citation_firstpage");
  return {
    title,
    authors: metas(html, "citation_author").map((name) => {
      const a = plain(name);
      const [family, given] = a.split(/,\s*/);
      return given === undefined
        ? {
            family: a.split(" ").at(-1)!,
            given: a.split(" ").slice(0, -1).join(" "),
          }
        : { family: family!, given };
    }),
    years: ranked(dates.map((d) => Number(/\d{4}/.exec(d)?.[0]))),
    journals: [
      ...metas(html, "citation_journal_title"),
      ...metas(html, "citation_journal_abbrev"),
    ],
    ...(volume === undefined ? {} : { volume }),
    ...(page === undefined ? {} : { page }),
  };
}

/** The part of our title found in what a page calls itself, 0 to 1. */
function share(ours: string, theirs: string): number {
  const said = new Set(words(theirs));
  const asked = words(ours).filter((w) => w.length > 2);
  return asked.filter((w) => said.has(w)).length / Math.max(1, asked.length);
}

/** An address by its host and path, however it is written. */
const place = (url: string) =>
  url
    .toLowerCase()
    .replace(/^https?:\/\/(?:www\.)?/, "")
    .replace(/[?#].*$|\/$/g, "");

/**
 * The record of a paper whose page can't be read, found in Crossref by
 * its title and credit, and taken only if it is at the same address or
 * has the same title.
 */
async function bySearch(s: AssetSource): Promise<PaperRecord | undefined> {
  const answer = await ask(
    `https://api.crossref.org/works?rows=5&query.bibliographic=${encodeURIComponent(`${s.title} ${s.by}`)}`,
  );
  if (answer.status !== 200) {
    return undefined;
  }
  const works = (
    JSON.parse(answer.body) as {
      message: {
        items: readonly (CrossrefWork & {
          resource?: { primary?: { URL?: string } };
        })[];
      };
    }
  ).message.items;
  const found =
    works.find((w) => {
      const at = w.resource?.primary?.URL;
      return at !== undefined && place(at) === place(s.url);
    }) ??
    works.find((w) => {
      const r = fromWork(w);
      // A review of a book has the book's title, and others share one.
      return (
        words(r.title).length > 3 &&
        sameTitle(s.title, r.title) &&
        !faultsOf(s, r).some((f) => /first author is not named$|year/.test(f))
      );
    });
  return found === undefined ? undefined : fromWork(found);
}

/** What a source came to: nothing, or what a person should look at. */
type Finding =
  | { readonly kind: "ok"; readonly as: "paper" | "page" }
  | {
      readonly kind: "fault";
      readonly faults: string[];
      readonly record: string;
    }
  | { readonly kind: "unread"; readonly why: string };

/**
 * Compares a credit with its record and, where they differ, with the
 * other registry's: each leaves out or misspells what the other has, so
 * a credit is at fault only where it agrees with neither.
 */
async function compared(s: AssetSource, record: PaperRecord): Promise<Finding> {
  let [least, at] = [faultsOf(s, record), record];
  if (least.length > 0 && record.doi !== undefined) {
    for (const other of [
      await byDoi(record.doi),
      await byPubMed("doi", record.doi),
    ]) {
      if (typeof other !== "string") {
        const faults = faultsOf(s, other);
        if (faults.length < least.length) {
          [least, at] = [faults, other];
        }
      }
    }
  }
  return least.length === 0
    ? { kind: "ok", as: "paper" }
    : { kind: "fault", faults: least, record: described(at) };
}

/** Checks a link to a page: a paper's by its record, any other as it is. */
async function checkPage(s: AssetSource): Promise<Finding> {
  const { hostname } = new URL(s.url);
  if (LEFT.some((h) => hostname === h || hostname.endsWith(`.${h}`))) {
    return { kind: "unread", why: "this site is not fetched" };
  }
  let why: string;
  if (!(await open(s.url))) {
    why = "its robots.txt closes the page";
  } else {
    const page = await ask(s.url).catch((err: unknown) => {
      const { message, cause } = err as Error;
      return `no answer: ${(cause as Error | undefined)?.message ?? message}`;
    });
    if (typeof page === "string") {
      why = page;
    } else if (page.status !== 200) {
      why = `it answers ${page.status}`;
    } else if (/html/.test(page.type)) {
      const [doi] = metas(page.body, "citation_doi");
      const record =
        doi === undefined
          ? undefined
          : await byDoi(
              doi.replace(/^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/)/i, ""),
            );
      if (record !== undefined && typeof record !== "string") {
        return await compared(s, record);
      }
      const head = fromPage(page.body);
      if (head !== undefined) {
        return await compared(s, head);
      }
      const says = [
        /<title[^>]*>([\s\S]*?)<\/title>/i.exec(page.body)?.[1] ?? "",
        ...metas(page.body, "og:title"),
        ...[...page.body.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)].map(
          (m) => m[1]!,
        ),
      ].map(plain);
      const own = (says.find((t) => t !== "") ?? "").split(/ [|–—-] /)[0]!;
      if (
        share(s.title, `${says.join(" ")} ${place(page.url)}`) >= 0.6 ||
        share(own, `${s.title} ${s.by}`) >= 0.6
      ) {
        return { kind: "ok", as: "page" };
      }
      why = `the page is titled ${JSON.stringify(says.find((t) => t !== "") ?? "")}`;
    } else {
      why = `it answers with a file (${page.type || "of no type"})`;
    }
  }
  // Refused, or a file: it may be a paper a registry has.
  const record = await bySearch(s);
  return record === undefined
    ? { kind: "unread", why }
    : await compared(s, record);
}

async function check(s: AssetSource): Promise<Finding> {
  const id = recordIdOf(s.url);
  if (id.kind === "page") {
    return await checkPage(s);
  }
  const record =
    id.kind === "doi" ? await byDoi(id.id) : await byPubMed(id.kind, id.id);
  if (typeof record !== "string") {
    return await compared(s, record);
  }
  const found = await bySearch(s);
  return found === undefined
    ? { kind: "unread", why: record }
    : await compared(s, found);
}

const unknown = positionals.filter((id) => !Object.hasOwn(SOURCES, id));
if (unknown.length > 0) {
  throw new Error(`no source is named ${unknown.join(", ")}`);
}
const ids = positionals.length > 0 ? positionals : Object.keys(SOURCES);
const found = new Map<string, Finding>();
const waiting = [...ids];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
      found.set(
        id,
        await check(SOURCES[id]!).catch((err: unknown) => ({
          kind: "unread" as const,
          why: (err as Error).message,
        })),
      );
    }
  }),
);
if (values.keep !== undefined) {
  await fs.writeFile(values.keep, JSON.stringify(Object.fromEntries(kept)));
}

const count = { paper: 0, page: 0, fault: 0, unread: 0 };
for (const id of ids) {
  const s = SOURCES[id]!;
  const f = found.get(id)!;
  count[f.kind === "ok" ? f.as : f.kind]++;
  if (f.kind === "fault") {
    console.log(
      `${id}: ${f.faults.join("; ")}\n  ours:   ${s.title} | ${s.by}\n  record: ${f.record}\n  ${s.url}`,
    );
  } else if (f.kind === "unread") {
    console.log(
      `${id}: not checked: ${f.why}\n  ours:   ${s.title} | ${s.by}\n  ${s.url}`,
    );
  }
}
console.log(
  `${count.paper} papers agree with their records and ${count.page} pages with their titles; ${count.fault} differ, and ${count.unread} were not checked.`,
);
process.exitCode = count.fault > 0 ? 1 : 0;
