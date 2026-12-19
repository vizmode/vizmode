/**
 * Search over the manual and the guides: scene_guide {"search": "…"}.
 * The manual is a summary, and a model that needs one component's
 * props or one pattern should not have to read a whole guide page to
 * find it. Search answers with the few sections that match best, whole,
 * each headed with the page it is on, so the model can read the page.
 *
 * Sections are the manual's and every guide page's, cut at their
 * headings, and one per standard component: its whole reference (every
 * prop, what it is, its parts as its description gives them) and the
 * guide section that teaches it. It is deterministic and needs no
 * service, so the local and hosted servers answer alike.
 */

import type { Library } from "@vizmode/scene/fold";
import {
  GUIDE_ANSWER_BUDGET,
  GUIDE_PAGES,
  TOPICS,
  guideFor,
  guideIndex,
  guidePageFor,
  guideParts,
  guideSections,
} from "./guides.ts";
import { signature } from "./signature.ts";

/** The most characters of sections one answer returns, besides the best. */
export const SEARCH_BUDGET = 6_000;

/** The most sections one answer returns whole. */
const MOST_SECTIONS = 6;

/** The most further matches named after those returned. */
const MOST_ALSO = 8;

/** The longest search taken. */
export const SEARCH_MAX = 200;

/** One section of the manual or a guide page, or one component. */
interface Section {
  /** The page it is on: "manual", a topic, or "topic/part". */
  readonly page: string;
  readonly heading: string;
  /** What it answers with. */
  readonly text: string;
  /** The component it is the reference of, if it is one. */
  readonly component?: string;
  readonly headingTerms: ReadonlySet<string>;
  readonly terms: ReadonlyMap<string, number>;
  /** The words of its prose, its examples left out. */
  readonly said: ReadonlySet<string>;
  /** How many words it has, for weighing a match in a long one less. */
  readonly length: number;
  /** For a component's reference, the guide section that teaches it. */
  readonly taught?: Section;
}

/** Words that say nothing about what is wanted. */
const STOP = new Set(
  "a an and are as at be by can do does for from how i in into is it its me my of on or the this to use using what when where which with you your".split(
    " ",
  ),
);

/** Words that, beside a component's name, only ask for its reference. */
const ABOUT = new Set(
  "api component components doc docs documentation example prop props reference signature usage".split(
    " ",
  ),
);

/**
 * A word reduced to a stem, so "labels" finds "label" and "labeling",
 * and "animate" finds "animating".
 */
function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) {
    w = `${w.slice(0, -3)}y`;
  } else if (w.length > 5 && w.endsWith("ing")) {
    w = w.slice(0, -3);
  } else if (w.length > 4 && w.endsWith("ed")) {
    w = w.slice(0, -2);
  } else if (w.length > 4 && /(?:ches|shes|xes|sses)$/.test(w)) {
    w = w.slice(0, -2);
  } else if (w.length > 3 && w.endsWith("s") && !/(?:ss|us|is)$/.test(w)) {
    w = w.slice(0, -1);
  }
  return w.length > 3 && w.endsWith("e") ? w.slice(0, -1) : w;
}

/** The words of a text, lower case, camelCase names also apart. */
function words(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(/[A-Za-z0-9]+/g) ?? []) {
    out.push(raw.toLowerCase());
    const parts = raw.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|[0-9]+/g) ?? [];
    if (parts.length > 1) {
      out.push(...parts.map((p) => p.toLowerCase()));
    }
  }
  return out;
}

/**
 * How often each stem comes in a text. A key written in quotes, as
 * {"pulse": …} is, counts three times: it is the format itself.
 */
function terms(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (w: string, n: number) => {
    if (!STOP.has(w)) {
      const s = stem(w);
      counts.set(s, (counts.get(s) ?? 0) + n);
    }
  };
  for (const w of words(text)) {
    add(w, 1);
  }
  for (const [, key] of text.matchAll(/"([A-Za-z][A-Za-z0-9]*)":/g)) {
    add(key!.toLowerCase(), 2);
  }
  return counts;
}

/** A line of an example: indented JSON. */
const EXAMPLE = /^ +[{["].*$/gm;

function section(
  page: string,
  heading: string,
  text: string,
  component?: string,
): Section {
  return {
    page,
    heading,
    text,
    ...(component === undefined ? {} : { component }),
    headingTerms: new Set(terms(heading).keys()),
    terms: terms(text),
    said: new Set(terms(text.replace(EXAMPLE, "")).keys()),
    length: words(text).length,
  };
}

/** A heading line of the manual: a line in capitals, perhaps a note after. */
const MANUAL_HEADING = /^([A-Z][A-Z0-9 ,'&-]*[A-Z])(?: \(.*\))?$/;

/** The manual's sections, but its component list and guide index. */
function manualSections(manual: string): Section[] {
  const out: Section[] = [];
  let heading = "VIZMODE";
  let lines: string[] = [];
  const close = () => {
    const text = lines.join("\n").trim();
    if (text !== "" && heading !== "COMPONENTS" && heading !== "GUIDES") {
      out.push(section("manual", heading, text));
    }
  };
  for (const line of manual.split("\n")) {
    const m = MANUAL_HEADING.exec(line);
    if (m !== null) {
      close();
      heading = m[1]!;
      lines = [line];
    } else {
      lines.push(line);
    }
  }
  close();
  return out;
}

/** Every guide page's sections, each on the page that holds it. */
function guideSectionList(): Section[] {
  const out: Section[] = [];
  for (const topic of TOPICS) {
    const { intro, sections } = guideSections(topic);
    const parts = guideParts(topic);
    if (intro !== "") {
      out.push(section(topic, topic.toUpperCase(), intro));
    }
    for (const [heading, text] of sections) {
      const part = parts.find((p) => p.sections.includes(heading));
      out.push(
        section(
          part === undefined ? topic : `${topic}/${part.name}`,
          heading,
          text,
        ),
      );
    }
  }
  return out;
}

/**
 * The guide section that teaches a component: on its page, the first
 * that uses it, else the first that names it.
 */
function teachingSection(
  name: string,
  sections: readonly Section[],
): Section | undefined {
  const page = guidePageFor(name);
  if (page === undefined) {
    return undefined;
  }
  const topic = guideFor(name)!;
  const on = sections.filter(
    (s) =>
      s.page === page || s.page.startsWith(`${topic}/`) || s.page === topic,
  );
  const named = new RegExp(`\\b${name}\\b`);
  return (
    on.find((s) => s.page === page && s.text.includes(`"use": "${name}"`)) ??
    on.find((s) => s.text.includes(`"use": "${name}"`)) ??
    on.find((s) => s.page === page && named.test(s.text)) ??
    on.find((s) => named.test(s.text))
  );
}

/** Each standard component's reference, with where it is taught. */
function componentSections(
  library: Library,
  sections: readonly Section[],
): Section[] {
  const out: Section[] = [];
  for (const [name, comp] of library) {
    if (comp.aliasOf !== undefined) {
      continue;
    }
    const taught = teachingSection(name, sections);
    const page = taught?.page ?? guidePageFor(name) ?? "manual";
    const where =
      taught === undefined
        ? page === "manual"
          ? "the manual's COMPONENTS give it in full"
          : `taught on ${page}`
        : `taught in ${taught.page} › ${taught.heading}`;
    const reference = section(
      page,
      name,
      `${signature(name, comp)}\n(${where})`,
      name,
    );
    out.push(taught === undefined ? reference : { ...reference, taught });
  }
  return out;
}

interface Index {
  readonly sections: readonly Section[];
  readonly df: ReadonlyMap<string, number>;
  readonly averageLength: number;
  /** How many different words a heading has. */
  readonly averageHeading: number;
  readonly names: ReadonlyMap<string, string>;
}

const indexes = new WeakMap<Library, Map<string, Index>>();

/** The sections of the manual given, the guides and the library. */
function indexOf(manual: string, library: Library): Index {
  const byManual = indexes.get(library) ?? new Map<string, Index>();
  indexes.set(library, byManual);
  const known = byManual.get(manual);
  if (known !== undefined) {
    return known;
  }
  const guides = guideSectionList();
  const sections = [
    ...componentSections(library, guides),
    ...manualSections(manual),
    ...guides,
  ];
  // How many sections speak of a word. Examples don't count: nearly every
  // drawing's has an "animate" in it, and is no more about animating.
  const df = new Map<string, number>();
  for (const s of sections) {
    for (const t of new Set([...s.said, ...s.headingTerms])) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const names = new Map<string, string>();
  for (const s of sections) {
    if (s.component !== undefined) {
      names.set(s.component.toLowerCase(), s.component);
    }
  }
  const averageLength =
    sections.reduce((n, s) => n + s.length, 0) / Math.max(1, sections.length);
  const averageHeading =
    sections.reduce((n, s) => n + s.headingTerms.size, 0) /
    Math.max(1, sections.length);
  const index = { sections, df, names, averageLength, averageHeading };
  byManual.set(manual, index);
  return index;
}

/** BM25's term for a text's length, given as a share of the average. */
function saturation(length: number): number {
  return 1.2 * (0.25 + 0.75 * length);
}

/** How well a section answers a query; 0 for not at all. */
function score(
  s: Section,
  query: readonly string[],
  phrase: string,
  named: ReadonlySet<string>,
  index: Index,
): number {
  let total = 0;
  // How much of the query it answers, each word weighed by how rare it is.
  let covered = 0;
  let possible = 0;
  for (const t of query) {
    const idf = Math.log(
      1 + index.sections.length / (1 + (index.df.get(t) ?? 0)),
    );
    const tf = s.terms.get(t) ?? 0;
    const inHeading = s.headingTerms.has(t);
    possible += idf;
    if (tf > 0 || inHeading) {
      covered += idf;
    }
    // BM25: a word found again counts for less each time, and in a long
    // section, or a long heading, for less than in a short one. A heading
    // that is the word asked for is about it; one of five words may only
    // mention it.
    const norm = saturation(s.length / index.averageLength);
    const inHeadings = saturation(s.headingTerms.size / index.averageHeading);
    total +=
      (inHeading ? (5 * (1 + saturation(1))) / (1 + inHeadings) : 0) * idf +
      (3 * idf * tf) / (tf + norm);
  }
  if (covered === 0 && (s.component === undefined || !named.has(s.component))) {
    return 0;
  }
  if (query.length > 1 && s.text.toLowerCase().includes(phrase)) {
    total += 5;
  }
  const weighed = total * (0.5 + (0.5 * covered) / Math.max(1e-9, possible));
  // A component named comes before anything else, in the order named.
  const at = s.component === undefined ? -1 : [...named].indexOf(s.component);
  return at === -1 ? weighed : weighed + 1000 * (named.size - at);
}

/**
 * The components a query names: a word written as a component's name,
 * or, in a query of names alone (and words such as "props"), a name in
 * any case.
 */
function namedIn(query: string, index: Index): Set<string> {
  const raw = query.match(/[A-Za-z0-9]+/g) ?? [];
  const named = new Set<string>();
  const lower = raw.map((w) => index.names.get(w.toLowerCase()));
  const onlyNames = raw.every(
    (w, i) =>
      lower[i] !== undefined ||
      ABOUT.has(w.toLowerCase()) ||
      STOP.has(w.toLowerCase()),
  );
  raw.forEach((w, i) => {
    const name = lower[i];
    if (name !== undefined && (name === w || onlyNames)) {
      named.add(name);
    }
  });
  return named;
}

/** What a section is headed with in an answer. */
function headed(s: Section): string {
  return `[${s.page} › ${s.component ?? s.heading}]`;
}

/** A section's text without its heading line, which `headed` gives. */
function body(s: Section): string {
  const nl = s.text.indexOf("\n");
  return nl > 0 && s.text.slice(0, nl) === s.heading
    ? s.text.slice(nl + 1)
    : s.text;
}

/**
 * scene_guide's answer to a search: the sections of the manual and the
 * guides that match best, whole, best first, up to SEARCH_BUDGET
 * characters, then the next few by where they are; or, when nothing
 * matches, the pages to read instead.
 */
export function searchGuides(
  query: string,
  manual: string,
  library: Library,
): string {
  const index = indexOf(manual, library);
  const named = namedIn(query, index);
  const wanted = [
    ...new Set(
      words(query)
        .filter((w) => !STOP.has(w) && !(named.size > 0 && ABOUT.has(w)))
        .map(stem),
    ),
  ];
  const phrase = query.trim().toLowerCase();
  const ranked = index.sections
    .map((s, order) => ({
      s,
      order,
      score: score(s, wanted, phrase, named, index),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order);
  if (ranked.length === 0) {
    return [
      `Nothing in the manual or the guides matches "${query}". Search with other words, or read a guide page, scene_guide {"topic": "…"}:`,
      guideIndex(),
      `Pages of guides in parts: ${GUIDE_PAGES.filter((p) => p.includes("/")).join(", ")}.`,
    ].join("\n");
  }
  // Sections well below the best are noise, unless a name asked for them.
  // Measured against the best section a name did not lift.
  const isNamed = (s: Section) =>
    s.component !== undefined && named.has(s.component);
  const best = ranked.find((r) => !isNamed(r.s))?.score ?? 0;
  const relevant = ranked.filter((r) => isNamed(r.s) || r.score >= best / 4);
  const shown: Section[] = [];
  let size = 0;
  let full = false;
  const also: Section[] = [];
  const lengthOf = (s: Section) => body(s).length + headed(s).length + 2;
  // A component named comes whole with the section that teaches it,
  // past the cap if need be, within what one answer may hold.
  for (const { s } of relevant.filter((r) => isNamed(r.s))) {
    for (const t of [s, ...(s.taught === undefined ? [] : [s.taught])]) {
      if (shown.includes(t)) {
        continue;
      }
      if (
        shown.length > 0 &&
        size + lengthOf(t) > GUIDE_ANSWER_BUDGET - 2_000
      ) {
        also.push(t);
        continue;
      }
      shown.push(t);
      size += lengthOf(t);
    }
  }
  const named0 = shown.length;
  for (const { s } of relevant) {
    if (shown.includes(s) || also.includes(s)) {
      continue;
    }
    const length = lengthOf(s);
    if (
      !full &&
      (shown.length === 0 ||
        (size + length <= SEARCH_BUDGET &&
          shown.length - named0 < MOST_SECTIONS))
    ) {
      shown.push(s);
      size += length;
    } else {
      full = true;
      also.push(s);
    }
  }
  const more = also.slice(0, MOST_ALSO);
  return [
    `SEARCH "${query}": ${shown.length === 1 ? "the best match" : `the best ${shown.length} matches`}, whole. [page › section] says where each is: scene_guide {"topic": "<page>"} reads its page, and "manual" is scene_guide with no topic.`,
    ...shown.map((s) => `\n${headed(s)}\n${body(s)}`),
    ...(more.length === 0
      ? []
      : [
          `\nAlso matching: ${more.map((s) => `${s.page} › ${s.component ?? s.heading}`).join("; ")}`,
        ]),
  ].join("\n");
}
