/**
 * Compares a source's credit (src/sources.ts) with the record a
 * registry keeps of the paper it names: what check-sources.ts asks the
 * registries for, and what counts as a fault. No network is used here.
 */

import type { AssetSource } from "../src/catalog.ts";

/** What a registry, or a paper's own page, says of it. */
export interface PaperRecord {
  /** Its title, with its subtitle if the record keeps that apart. */
  readonly title: string;
  readonly subtitle?: string;
  /** Its authors in order, by family name and the rest. */
  readonly authors: readonly {
    readonly family: string;
    readonly given: string;
  }[];
  /** The years it came out in: online, in print. */
  readonly years: readonly number[];
  /** The journal's or book's names; none for a copy in a repository. */
  readonly journals: readonly string[];
  readonly publisher?: string;
  readonly volume?: string;
  /** Its first page, or its article number. */
  readonly page?: string;
  readonly doi?: string;
}

/** Where a source's link says its record is. */
export type RecordId =
  | { readonly kind: "doi"; readonly id: string }
  | { readonly kind: "pmid"; readonly id: string }
  | { readonly kind: "pmcid"; readonly id: string }
  | { readonly kind: "page" };

/** What a publisher's address adds after a DOI. */
const AFTER_DOI =
  /(?:\/(?:full|pdf|abstract|epdf|epub|html|meta|fulltext|full-text|summary|download|tables?\/?\d*|figures?\/?\d*|references))+\/?$|\.(?:full(?:\.pdf)?|pdf|html?|xml|short|long|abstract)$|[/.,;]+$/i;

/** The DOI in a link's address, without what the address adds to it. */
export function doiOf(url: string): string | undefined {
  const arxiv = /arxiv\.org\/(?:abs|pdf|html)\/([\w.-]+(?:\/\d+)?)/i.exec(
    url,
  )?.[1];
  if (arxiv !== undefined) {
    return `10.48550/arXiv.${arxiv.replace(/\.pdf$/, "").replace(/v\d+$/, "")}`;
  }
  const zenodo = /zenodo\.org\/records?\/(\d+)/.exec(url)?.[1];
  if (zenodo !== undefined) {
    return `10.5281/zenodo.${zenodo}`;
  }
  let doi = /10\.\d{4,9}\/[^\s?#&]+/.exec(decodeURIComponent(url))?.[0];
  while (doi !== undefined && AFTER_DOI.test(doi)) {
    doi = doi.replace(AFTER_DOI, "");
  }
  // A preprint's versions share a DOI.
  doi = doi?.replace(/^(10\.(?:1101|64898)\/.*\d)v\d+$/, "$1");
  return doi;
}

/** Where a link's record is: by its DOI, PubMed or PMC id, or its page. */
export function recordIdOf(url: string): RecordId {
  const pmcid = /\bPMC\d+/.exec(url)?.[0];
  if (pmcid !== undefined) {
    return { kind: "pmcid", id: pmcid };
  }
  const pmid =
    /pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)|ncbi\.nlm\.nih\.gov\/pubmed\/(\d+)/.exec(
      url,
    );
  if (pmid !== null) {
    return { kind: "pmid", id: (pmid[1] ?? pmid[2])! };
  }
  const doi = doiOf(url);
  return doi === undefined ? { kind: "page" } : { kind: "doi", id: doi };
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
};

/** Text without its markup, its entities read. */
export function plain(text: string): string {
  const read = (s: string) =>
    s.replace(/&(#x?)?(\w+);/gi, (all: string, code: string, name: string) =>
      code === undefined
        ? (ENTITIES[name.toLowerCase()] ??
          // An accented letter by its name, "eacute".
          /^([a-z])(?:acute|grave|circ|uml|tilde|cedil|ring|caron|slash)$/i.exec(
            name,
          )?.[1] ??
          all)
        : String.fromCodePoint(
            Number.parseInt(name, code === "#" ? 10 : 16) || 0xfffd,
          ),
    );
  // Entities may hold markup, and markup entities.
  return read(read(text).replace(/<\/?[a-z][^<>]*>/gi, " "))
    .replace(/\s+/g, " ")
    .trim();
}

const GREEK: Readonly<Record<string, string>> = {
  α: "alpha",
  β: "beta",
  γ: "gamma",
  δ: "delta",
  ε: "epsilon",
  ζ: "zeta",
  θ: "theta",
  κ: "kappa",
  λ: "lambda",
  μ: "mu",
  σ: "sigma",
  τ: "tau",
  φ: "phi",
  ω: "omega",
};

/** Letters the decomposition of accents leaves whole. */
const LETTERS: Readonly<Record<string, string>> = {
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ı: "i",
  þ: "th",
};

/** Words without markup, case, accents or punctuation. */
export function words(text: string): string[] {
  return plain(text)
    .replace(/['’‘ʻʼ`]/g, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}+/gu, "")
    .replace(/[α-ω]/g, (c) => GREEK[c] ?? c)
    .replace(/[øłđðßæœıþ]/g, (c) => LETTERS[c]!)
    .replace(/&/g, " and ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
}

/** Words run together: H<sub>2</sub>O and H2O are one. */
const run = (text: string) => words(text).join("");

/** A title without the year put after it, "… (2022)". */
const undated = (title: string) =>
  title.replace(/\s*\((?:1[5-9]|20)\d\d\)$/, "");

/** The main part of a title that has a subtitle, each way it may divide. */
function mains(title: string): string[] {
  const text = plain(title);
  return [...text.matchAll(/[:.?!;]\s|\s[-–—]\s?|—|\s\(/g)].map((m) =>
    text.slice(0, m.index),
  );
}

/**
 * Whether two titles are one: but for markup, case and accents, and a
 * subtitle only one of them gives.
 */
export function sameTitle(ours: string, theirs: string): boolean {
  const a = undated(ours);
  const [x, y] = [run(a), run(theirs)];
  return (
    x !== "" &&
    (x === y ||
      (y.startsWith(x) && mains(theirs).some((m) => run(m) === x)) ||
      (x.startsWith(y) && y !== "" && mains(a).some((m) => run(m) === y)))
  );
}

/** Words of a credit that name no author and no journal. */
const CREDIT_WORDS = new Set(
  "and und others the with et al table figure manuscript authors in of on a an from for as no vol volume part article published online print suppl supplement first ed eds jr sr".split(
    " ",
  ),
);

/** Authors a credit gives another given initial than the record. */
function misnamed(by: string, record: PaperRecord): string[] {
  const out: string[] = [];
  for (const part of by
    .replace(/\(.*/, "")
    .split(/,|;| and | & | with | et al/)) {
    const own = words(part);
    const named = record.authors.filter((a) => {
      const family = words(a.family);
      return family.length > 0 && family.every((w) => own.includes(w));
    });
    // Two may share a family name.
    const given = named.flatMap((a) => words(a.given));
    const [ours, ...more] = own.filter(
      (w) => !named.some((a) => words(a.family).includes(w)),
    );
    if (ours === undefined || given.length === 0 || more.length > 2) {
      continue;
    }
    const agrees = given.some((g) => g[0] === ours[0]);
    if (!agrees) {
      out.push(part.trim());
    }
  }
  return out;
}

/** The years a credit gives. */
const yearsIn = (text: string) =>
  [...text.matchAll(/(?<![\d:-])(?:1[5-9]|20)\d\d(?![\d-])/g)].map((m) =>
    Number(m[0]),
  );

/** A record's title with its subtitle. */
const whole = (r: PaperRecord): string =>
  r.subtitle === undefined ? r.title : `${r.title}: ${r.subtitle}`;

/** What of a source's credit its record contradicts, or it lacks. */
export function faultsOf(
  source: Pick<AssetSource, "title" | "by">,
  record: PaperRecord,
): string[] {
  const faults: string[] = [];
  const full = whole(record);
  if (record.title === "") {
    faults.push("the record has no title");
  } else if (
    !sameTitle(source.title, record.title) &&
    !sameTitle(source.title, full)
  ) {
    faults.push(
      namesOnlyJournal(source.title, new Set(record.journals.map(run)))
        ? "the title names only a journal"
        : "the title differs",
    );
  }
  const first = record.authors[0];
  if (first !== undefined) {
    // The authors come first, and each has their family name.
    const lead = source.by.split(/,|;| and | & | with | \(|: /)[0]!;
    const named =
      run(lead).includes(run(first.family)) ||
      // A group's own name may have an "and" in it.
      run(source.by).startsWith(run(first.family)) ||
      // A record may have the two names the other way round.
      words(first.given).some((w) => w.length > 2 && words(lead).includes(w));
    if (!named) {
      faults.push(
        run(source.by).includes(run(first.family))
          ? "the first author is not named first"
          : "the first author is not named",
      );
    }
    const wrong = misnamed(source.by, record);
    if (wrong.length > 0) {
      faults.push(`the record has another initial: ${wrong.join(", ")}`);
    }
    const known = record.authors.flatMap((a) => [
      ...words(a.family),
      ...words(a.given),
      run(a.family),
      // Initials together, "Tyser RCV".
      words(a.given.replace(/(\p{Lu})(?=\p{Lu})/gu, "$1 "))
        .map((w) => w[0])
        .join(""),
    ]);
    // A title may name the society that wrote it.
    known.push(...words(full), ...words(record.publisher ?? ""));
    const joined = record.journals.map(run);
    // An author's name in full where the record has an initial.
    const initial = (w: string) =>
      record.authors.some((a) => {
        const given = words(a.given);
        return (
          given.length > 0 &&
          given.every((g) => g.length === 1) &&
          given[0] === w[0]
        );
      });
    // Its name's words, and the letters they make, as PNAS and PLOS.
    const journal = record.journals.flatMap((j) => {
      const own = words(j);
      const letters = own
        .filter((w) => !CREDIT_WORDS.has(w))
        .map((w) => w[0])
        .join("");
      return [...own, letters, letters.slice(0, 4)];
    });
    const strange = words(source.by.replace(/['’]s\b/g, "")).filter(
      (w) =>
        w.length > 2 &&
        !/\d/.test(w) &&
        !CREDIT_WORDS.has(w) &&
        !known.includes(w) &&
        !initial(w) &&
        !journal.some((j) => j.startsWith(w) || w.startsWith(j)) &&
        // A name run together, TheScientificWorldJournal.
        !(w.length > 4 && joined.some((j) => j.includes(w))),
    );
    // A repository's record of its copy says nothing of the journal.
    // One that names a single author may have left out the rest.
    if (
      journal.length > 0 &&
      strange.length > 0 &&
      !(record.authors.length === 1 && /,| and /.test(source.by))
    ) {
      faults.push(`neither an author nor the journal: ${strange.join(", ")}`);
    }
  }
  const years = [...yearsIn(source.by), ...yearsIn(source.title)];
  if (record.years.length > 0) {
    if (years.length === 0) {
      faults.push("no year is given");
    } else if (
      !years.some(
        (y) =>
          record.years.includes(y) ||
          // A copy may be put in a repository years later.
          (record.journals.length === 0 && y < record.years[0]!),
      )
    ) {
      faults.push("the year differs");
    }
  }
  // A volume and a page, where the credit gives them.
  const numbers = source.by.match(/[A-Za-z]*\d[\dA-Za-z.]*/g) ?? [];
  const digits = (n: string) => n.replace(/^\D+/, "");
  const given = (n: string) =>
    numbers.some(
      (m) =>
        digits(m) === digits(n) ||
        // The EMBO Journal's e99852 is its EMBJ201899852.
        (digits(m).length > 4 && digits(n).endsWith(digits(m))),
    );
  const placed = /\d+\s*(?:\([^)]*\))?\s*:\s*[A-Za-z]*\d/.test(source.by);
  if (placed && record.volume !== undefined && !given(record.volume)) {
    faults.push("the volume differs");
  }
  const page = record.page?.split(/[-–]/)[0]?.trim();
  // An article's number, where the record counts its pages from 1.
  const own = numbers.some(
    (n) => n.length > 4 && record.doi?.endsWith(n) === true,
  );
  if (placed && page !== undefined && page !== "" && !given(page) && !own) {
    faults.push("the page or article number differs");
  }
  return faults;
}

/** A journal's place for an article: "433: 421 (2005)", "11 (2017)". */
const PLACE =
  /[\s,]+(?:vol(?:ume|\.)?\s*)?\d+\s*(?:\([^)]*\))?\s*(?:[:,]\s*[A-Za-z]*\d[\w.–-]*)?\s*(?:\((?:1[5-9]|20)\d\d\)|,\s*(?:1[5-9]|20)\d\d)?(?:,\s*(?:table|fig(?:ure|\.)?)\s*\w+)?$/i;

/**
 * Whether a title is a journal's name with a volume, or with only a
 * year where `journals` has the name, and names no article.
 */
export function namesOnlyJournal(
  title: string,
  journals: ReadonlySet<string> = new Set(),
): boolean {
  if (
    /^[^:?!]+?\s\d+\s*(?:\([^)]*\))?\s*:\s*[A-Za-z]*\d[\w.–-]*(?:,[^,]*)?(?:\s*\(\d{4}\)|,\s*\d{4})?(?:,.*)?$/.test(
      title,
    ) ||
    /^[^:?!]+?\s\d+\s*(?:\([^)]*\))?\s*(?:\((?:1[5-9]|20)\d\d\)|,\s*(?:1[5-9]|20)\d\d)$/.test(
      title,
    )
  ) {
    return true;
  }
  const name = undated(title).replace(PLACE, "");
  return name !== title && journals.has(run(name));
}

/**
 * The journals credits name: what stands between the authors and a
 * volume or a year, by namesOnlyJournal's measure of a name.
 */
export function journalsIn(credits: Iterable<string>): Set<string> {
  const names = new Set<string>();
  for (const by of credits) {
    const m =
      /(?:^|, |\)\. |\. )([^,.()\d]+?),?\s+(?:\d|\((?:1[5-9]|20)\d\d\))/.exec(
        by,
      );
    if (m !== null) {
      names.add(run(m[1]!));
    }
  }
  return names;
}

/** A record's credit on one line, for whoever corrects ours. */
export function described(r: PaperRecord): string {
  const who = r.authors
    .map((a) => [a.given, a.family].filter((s) => s !== "").join(" "))
    .join(", ");
  const at = [r.volume, r.page].filter((s) => s !== undefined).join(": ");
  return [
    plain(whole(r)),
    who,
    [plain(r.journals[0] ?? ""), at].filter((s) => s !== "").join(" "),
    r.years.join("/"),
    ...(r.doi === undefined ? [] : [r.doi]),
  ].join(" | ");
}
