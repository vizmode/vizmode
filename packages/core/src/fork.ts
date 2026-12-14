/**
 * Forking: a new story started from a copy of one shared by link or
 * published to the gallery, which its new author then changes or adds
 * to. The original never changes.
 *
 * What travels is a story's public form (PublicStory): what its shared
 * page already shows, plus what editing it needs, and nothing of where
 * it was made. The beats as committed, with their narration's audio by
 * key and the voice that made each, so nothing is voiced again; the
 * component library with its TypeScript sources, so a component can be
 * edited; the story's name, description, category, poster, lexicon,
 * sources, the confidence its citations take, whether it closes on a
 * sources card, its audience and its voice; the pictures the beats show;
 * and the data its components import, which the libraries name by key
 * (data.ts). Never what viewers did, the replies that
 * showed it, its edit history, its drafts, components carried in and
 * not yet committed, pictures no beat had, or where a picture came from, which may be a
 * file on the author's computer.
 *
 * The hosted service copies a public form server-side, keys only,
 * since its assets are one space of content keys. A local server reads
 * one over HTTPS, its assets carried inside as base64.
 *
 * Pure: no Node or Workers APIs, so both hosts run the same rules.
 */

import type { Audience, Confidence } from "@vizmode/scene/fold";
import type { AssetPin, AssetTable } from "@vizmode/scene/catalog";
import { isAssetTable } from "@vizmode/scene/catalog";
import {
  AUDIENCES,
  CONFIDENCES,
  isDataName,
  isModuleName,
  moduleImports,
} from "@vizmode/scene/fold";
import { dataKeys, dataNameOf } from "./data.ts";
import type { CategoryId } from "./categories.ts";
import { isCategoryId } from "./categories.ts";
import type { ImageEntry, ImageType } from "./images.ts";
import type { StoryLicense } from "./licenses.ts";
import { licenseFor, readStoryLicense } from "./licenses.ts";
import type {
  BeatEntry,
  LibraryVersion,
  LineEntry,
  SessionRecord,
} from "./session.ts";
import type { SourceEntry } from "./sources.ts";
import type { StoryContent } from "./story.ts";
import { withoutControls } from "./naming.ts";
import { isVoiceKeyShape } from "./voices.ts";
import { UNDATED, storyContent, undated } from "./story.ts";

/** The version of the public form this code writes and reads. */
export const PUBLIC_STORY_FORMAT = 1;

/** A story's public form: what a fork copies. */
export interface PublicStory {
  readonly format: typeof PUBLIC_STORY_FORMAT;
  readonly title?: string;
  readonly description?: string;
  readonly category?: CategoryId;
  readonly poster?: { readonly beat: string; readonly at?: string };
  readonly pronounce?: Readonly<Record<string, string>>;
  readonly sources?: Readonly<Record<string, SourceEntry>>;
  readonly confidence?: Confidence;
  readonly sourcesCard?: true;
  readonly audience?: Audience;
  /**
   * The voice the story is told in, by our key (voices.ts); absent for
   * the default. A copy is told in it too, and a key the copy's VizMode
   * lacks is told in its default.
   */
  readonly voice?: string;
  readonly beats: readonly BeatEntry[];
  /**
   * Every library version up to the latest a beat renders with, sources
   * and compiled code. A version no beat renders with is empty: its
   * number is kept, since versions are counted, and its code is not,
   * since nothing shown was made with it.
   */
  readonly libraries: readonly LibraryVersion[];
  /** The pictures the latest beat had, by name; absent when none. */
  readonly images?: Readonly<Record<string, ImageEntry>>;
  /**
   * The license it is published under, and whom it credits: present
   * only where the form is served for a published story (the hosted
   * service's fork.json), so a copy made elsewhere records it too.
   * Never part of a story's record, and never written by publicStory.
   */
  readonly license?: StoryLicense;
  /**
   * The assets themselves, by key, base64: present only when the form
   * travels to another computer (transferKeys says which).
   */
  readonly assets?: Readonly<Record<string, PublicAsset>>;
}

export interface PublicAsset {
  readonly type: string;
  readonly data: string;
}

/**
 * Where a fork came from, as its record keeps it, so the gallery can
 * credit the original. Only `gallery` is ever shown to anyone else, and
 * only while the original is in the gallery; `share` is the link its
 * author was given, kept to find a gallery page the original gets
 * later. Never part of a public form: a fork of a fork names only the
 * story it was copied from.
 */
export interface ForkOrigin {
  readonly title?: string;
  /** The original's gallery id, if it was published when copied. */
  readonly gallery?: string;
  /** The share link's id, if it was copied from one. */
  readonly share?: string;
  /**
   * The license the original was published under when it was copied,
   * and whom it credits, which the copy keeps crediting and, published,
   * follows (licenses.ts); absent for one copied while not published.
   */
  readonly license?: StoryLicense;
}

/**
 * The story a fork came from, as a readout names it: its title, and,
 * where it was published, whom it credits and its license, in one
 * clause.
 */
export function originLabel(origin: ForkOrigin): string {
  const title =
    origin.title === undefined ? "an untitled story" : `"${origin.title}"`;
  const given = origin.license;
  const license = given === undefined ? undefined : licenseFor(given);
  return given === undefined || license === undefined
    ? title
    : `${title}, by ${given.credit} under ${license.name}`;
}

/**
 * A public form as it leaves its author (story.ts's UNDATED): no beat
 * or picture says when it was made. A copy takes its own times anyway.
 */
export function undatedStory(story: PublicStory): PublicStory {
  return {
    ...story,
    beats: undated(story.beats),
    ...(story.images === undefined
      ? {}
      : {
          images: Object.fromEntries(
            Object.entries(story.images).map(([name, image]) => [
              name,
              { ...image, added: UNDATED },
            ]),
          ),
        }),
  };
}

/** A story's public form, from its record. */
export function publicStory(record: SessionRecord): PublicStory {
  const used = new Set(record.beats.map((b) => b.library));
  const top = Math.max(0, ...used);
  const libraries = record.libraries
    .slice(0, top)
    .map((v): LibraryVersion =>
      used.has(v.version)
        ? { version: v.version, sources: v.sources, compiled: v.compiled }
        : { version: v.version, sources: {}, compiled: {} },
    );
  const beats = record.beats.map((b): BeatEntry => ({
    id: b.id,
    beat: b.beat,
    library: b.library,
    scene: b.scene,
    committed: b.committed,
    lines: b.lines.map(publicLine),
    ...(b.images === undefined ? {} : { images: b.images }),
    ...(b.assets === undefined ? {} : { assets: b.assets }),
    ...(b.sources === undefined ? {} : { sources: b.sources }),
    ...(b.sourcesCard === true ? { sourcesCard: true as const } : {}),
    ...(b.audience === undefined ? {} : { audience: b.audience }),
  }));
  // The pictures a beat shows are those of its own table, which holds
  // every picture the story had when the beat was committed: the latest
  // beat's names them all, as an exported page carries them.
  const shown = record.beats.at(-1)?.images ?? {};
  const images: Record<string, ImageEntry> = {};
  for (const [name, info] of Object.entries(shown)) {
    const had = record.images?.[name];
    if (had !== undefined && had.key === info.key) {
      images[name] = {
        key: had.key,
        type: had.type,
        width: had.width,
        height: had.height,
        bytes: had.bytes,
        from: name,
        added: had.added,
      };
    }
  }
  return {
    format: PUBLIC_STORY_FORMAT,
    ...(record.title === undefined ? {} : { title: record.title }),
    ...(record.description === undefined
      ? {}
      : { description: record.description }),
    ...(record.category === undefined ? {} : { category: record.category.id }),
    ...(record.poster === undefined ? {} : { poster: record.poster }),
    ...(record.pronounce === undefined ? {} : { pronounce: record.pronounce }),
    ...(record.sources === undefined ? {} : { sources: record.sources }),
    ...(record.confidence === undefined
      ? {}
      : { confidence: record.confidence }),
    ...(record.sourcesCard === true ? { sourcesCard: true as const } : {}),
    ...(record.audience === undefined ? {} : { audience: record.audience }),
    ...(record.voice === undefined ? {} : { voice: record.voice }),
    beats,
    libraries,
    ...(Object.keys(images).length === 0 ? {} : { images }),
  };
}

/**
 * What a player of a public form plays: its beats and the components
 * they render with, its name, and its poster where the form names one
 * of its beats. A word the beat no longer says leaves the player at
 * the beat's end, as it does an exported page.
 */
export function publicContent(
  story: PublicStory,
  json: (key: string) => string | undefined = () => undefined,
): StoryContent {
  const p = story.poster;
  const poster =
    p !== undefined && story.beats.some((b) => b.id === p.beat)
      ? { beat: p.beat, at: p.at ?? "end" }
      : undefined;
  return storyContent(story, poster, json);
}

function publicLine(l: LineEntry): LineEntry {
  return {
    id: l.id,
    text: l.text,
    ...(l.say === undefined ? {} : { say: l.say }),
    ...(l.audio === undefined ? {} : { audio: l.audio }),
    ...(l.alignment === undefined ? {} : { alignment: l.alignment }),
    // The voice that made the audio goes with it, and only with it.
    ...(l.audio === undefined || l.voice === undefined
      ? {}
      : { voice: l.voice }),
    ...(l.audio === undefined || l.model === undefined
      ? {}
      : { model: l.model }),
  };
}

/**
 * The record of a new story copied from a public form: its beats,
 * components, narration and the rest, as its own, committed when it
 * was made. The category is the model's to change; the person who
 * forked it has chosen none. `from` is null for a story its own author
 * brought in (the maintainer's import of a local story), which credits
 * nothing.
 */
export function forkedRecord(
  story: PublicStory,
  fork: {
    readonly id: string;
    readonly created: string;
    readonly from: ForkOrigin | null;
  },
): SessionRecord {
  return {
    id: fork.id,
    created: fork.created,
    beats: story.beats.map((b) => ({
      ...b,
      committed: fork.created,
      lines: b.lines.map(publicLine),
    })),
    libraries: story.libraries.map((v) => ({ ...v })),
    // The versions its beats drew, which the copy keeps drawing.
    ...(story.beats.some((b) => b.assets !== undefined)
      ? {
          assets: Object.assign(
            {},
            ...story.beats.map((b) => b.assets ?? {}),
          ) as Record<string, AssetPin>,
        }
      : {}),
    eventsSeen: 0,
    edits: [],
    ...(story.title === undefined ? {} : { title: story.title }),
    ...(story.description === undefined
      ? {}
      : { description: story.description }),
    ...(story.category === undefined
      ? {}
      : { category: { id: story.category, by: "model" as const } }),
    ...(story.poster === undefined ? {} : { poster: { ...story.poster } }),
    ...(story.pronounce === undefined
      ? {}
      : { pronounce: { ...story.pronounce } }),
    ...(story.sources === undefined ? {} : { sources: { ...story.sources } }),
    ...(story.confidence === undefined ? {} : { confidence: story.confidence }),
    ...(story.sourcesCard === true ? { sourcesCard: true } : {}),
    ...(story.audience === undefined ? {} : { audience: story.audience }),
    ...(story.voice === undefined ? {} : { voice: story.voice }),
    ...(story.images === undefined ? {} : { images: { ...story.images } }),
    ...(fork.from === null ? {} : { forkedFrom: fork.from }),
  };
}

/**
 * The assets a public form names, to carry with it to another
 * computer: each line's audio and the timing kept beside it (which
 * lets an edit that leaves a line's words alone keep its voice), each
 * picture a beat shows, and the data its components import.
 */
export function transferKeys(story: PublicStory): string[] {
  const keys = new Set<string>();
  for (const beat of story.beats) {
    for (const line of beat.lines) {
      if (line.audio !== undefined) {
        keys.add(line.audio);
        keys.add(`${line.audio}.json`);
      }
    }
    for (const image of Object.values(beat.images ?? {})) {
      keys.add(image.key);
    }
  }
  for (const key of dataKeys(story.libraries)) {
    keys.add(key);
  }
  return [...keys];
}

/** The components of its own a story carries: code its author's Claude wrote. */
export function ownComponents(story: PublicStory): string[] {
  const names = new Set<string>();
  for (const v of story.libraries) {
    for (const name of Object.keys(v.compiled)) {
      if (!isDataName(name)) {
        names.add(name);
      }
    }
  }
  return [...names].sort();
}

/**
 * What scene_new's `library` brought into a new story from the story
 * the conversation was on (#170): components and modules by name, each
 * with whatever it imports or draws, as their TypeScript sources. They
 * go in as carried, so the first beat commits them, compiled in the new
 * story as any beat's are.
 */
export interface Carried {
  /** The story they came from, by its session name. */
  readonly from: string;
  readonly title?: string;
  /** The names asked for, in the order given. */
  readonly named: readonly string[];
  /** What those import or draw that was not asked for, sorted. */
  readonly needed: readonly string[];
  /** Every entry's source, by name. */
  readonly sources: Readonly<Record<string, string>>;
}

/**
 * The components and modules `names` asks for from a story's library,
 * the one its latest beat renders with, and every own component or
 * module they import ("./name") or draw (`use("Name")`), however
 * deep. Throws an Error written for the model, naming the field and
 * listing the story's own names, for a name it does not have; nothing
 * is made then.
 */
export function carryLibrary(
  story: {
    readonly id: string;
    readonly title?: string;
    readonly library: Pick<LibraryVersion, "sources" | "compiled"> | undefined;
  },
  names: readonly string[],
): Carried {
  const sources = story.library?.sources ?? {};
  const compiled = story.library?.compiled ?? {};
  const own = Object.keys(sources).sort();
  const named = [...new Set(names)];
  const unknown = named.filter((n) => !Object.hasOwn(sources, n));
  if (unknown.length > 0) {
    const which =
      story.title === undefined
        ? `the story this conversation is on (${story.id})`
        : `"${story.title}" (${story.id}), the story this conversation is on,`;
    throw new Error(
      `library: ${which} has no component or module named ${unknown.map((n) => `"${n}"`).join(", ")}; ${own.length === 0 ? "it has none of its own" : `its own are ${own.join(", ")}`}. Standard components are in every story and need no copying. Nothing was made.`,
    );
  }
  const taken = new Set<string>();
  const take = (name: string): void => {
    if (taken.has(name) || !Object.hasOwn(sources, name)) {
      return;
    }
    taken.add(name);
    // Imports are read from both forms, draws from the source alone:
    // each compiler calls an imported function its own way.
    const source = sources[name] ?? "";
    for (const m of [
      ...moduleImports(compiled[name] ?? ""),
      ...sourceImports(source),
    ]) {
      take(m);
    }
    for (const c of drawnComponents(source)) {
      take(c);
    }
  };
  for (const name of named) {
    take(name);
  }
  const needed = [...taken].filter((n) => !named.includes(n)).sort();
  return {
    from: story.id,
    ...(story.title === undefined ? {} : { title: story.title }),
    named,
    needed,
    sources: Object.fromEntries(
      [...named, ...needed].map((n) => [n, sources[n]!]),
    ),
  };
}

/**
 * What a new story's answer says `library` brought: how many of each,
 * from where, by name, and how they are kept, as one clause and a
 * sentence: `2 components from "Ratios" (20261208-…): Seq, Lane. They
 * are carried, …`.
 */
export function carriedLine(c: Omit<Carried, "sources">): string {
  const names = [...c.named, ...c.needed];
  const modules = names.filter(isModuleName).length;
  const data = names.filter(isDataName).length;
  const components = names.length - modules - data;
  const counts = [
    components === 0
      ? ""
      : `${components} ${components === 1 ? "component" : "components"}`,
    modules === 0 ? "" : `${modules} ${modules === 1 ? "module" : "modules"}`,
    data === 0 ? "" : `${data} data ${data === 1 ? "set" : "sets"}`,
  ]
    .filter((p) => p !== "")
    .join(" and ");
  const from =
    c.title === undefined ? `the story ${c.from}` : `"${c.title}" (${c.from})`;
  const needed =
    c.needed.length === 0
      ? ""
      : `, with ${c.needed.map(nameOf).join(", ")}, which ${c.named.length === 1 ? "it uses" : "they use"}`;
  return `${counts} from ${from}: ${c.named.join(", ")}${needed}. They are carried: the next beat or draft draws with them, edits change them, and the next commit commits them.`;
}

/** The components a source draws by name, `use("Name", …)`, whatever they are. */
function drawnComponents(source: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(/\buse\(\s*["']([A-Z][A-Za-z0-9]*)["']/g)) {
    out.add(m[1]!);
  }
  return [...out];
}

/**
 * The session modules and data a source imports, `from "./name"` and
 * `from "data:name"`.
 */
function sourceImports(source: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(
    /\b(?:from|import)\s*["'](?:\.\/([a-z][A-Za-z0-9]*)(?:\.ts)?|(data:[A-Za-z0-9][A-Za-z0-9._-]*))["']/g,
  )) {
    out.add(m[1] ?? m[2]!);
  }
  return [...out];
}

/** A library entry as a line names it: data as `data "coasts"`. */
function nameOf(entry: string): string {
  return isDataName(entry) ? `data "${dataNameOf(entry)}"` : entry;
}

/**
 * Refuses what `library` carries into a copy (scene_new with both
 * `from` and `library`) when the copy has an own component or module
 * by one of its names already, different: its beats draw with theirs,
 * and the one carried would take its place from the next beat on,
 * unasked. One the same as the copy's is no change. Throws
 * an Error written for the model; nothing is made then.
 */
export function checkCarriedInto(story: PublicStory, carried: Carried): void {
  const latest = story.beats.at(-1)?.library ?? 0;
  const has = story.libraries[latest - 1]?.sources ?? {};
  const both = Object.entries(carried.sources)
    .filter(([n, source]) => Object.hasOwn(has, n) && has[n] !== source)
    .map(([n]) => n);
  if (both.length > 0) {
    const one = both.length === 1;
    throw new Error(
      `library: the story in "from" has its own ${both.join(", ")} already, which its beats draw with, and "library" would bring ${one ? "another" : "others"} by the same ${one ? "name" : "names"}. Leave out of "library" what brings ${one ? "it" : "them"} to keep the copy's, or start an empty story with "library" alone. Nothing was made.`,
    );
  }
}

/**
 * A story a link names: by its page or a share link (both `share`, as
 * a story's page id is its link's), a gallery page, or a bare id of
 * either.
 */
export interface ForkLink {
  readonly kind: "share" | "gallery" | "either";
  readonly id: string;
}

/** A share or gallery id, as the site makes them: never a path or a pattern. */
const PUBLIC_ID = /^[\w-]{1,64}$/;

/**
 * The story a link the user pasted names, read against the sites that
 * serve VizMode's stories (`origins`, the first of which the errors
 * name): `<site>/story/<id>`, `<site>/shared/<id>`, `<site>/embed/<id>`
 * or `<site>/gallery/<id>`, with anything after the id, or the id alone.
 * Throws an Error that names the field and says what to give.
 */
export function forkLink(text: string, origins: readonly string[]): ForkLink {
  const given = text.trim();
  const site = origins[0] ?? "https://vizmode.ai";
  const refuse = (why: string) =>
    new Error(
      `from: "${given.slice(0, 200)}" ${why}; give the link the user pasted to a story's page (${site}/story/…), or an older link to a shared story (${site}/shared/…) or a gallery story (${site}/gallery/…)`,
    );
  if (PUBLIC_ID.test(given)) {
    return { kind: "either", id: given };
  }
  let url: URL;
  try {
    url = new URL(given);
  } catch {
    throw refuse("is not a link to a VizMode story");
  }
  const allowed = new Set(origins.flatMap(originsOf));
  if (!allowed.has(url.origin)) {
    throw refuse(`is not on ${site}, where VizMode's stories are`);
  }
  const m = /^\/(story|shared|embed|gallery)\/([^/]+)(?:\/.*)?$/.exec(
    url.pathname,
  );
  if (m === null || !PUBLIC_ID.test(m[2]!)) {
    throw refuse("is not a link to a VizMode story");
  }
  return { kind: m[1] === "gallery" ? "gallery" : "share", id: m[2]! };
}

/** An origin, and its www. form or the one without, as the same site. */
function originsOf(origin: string): string[] {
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

/** A key, as a store keeps assets: no path out of its folder. */
const ASSET_KEY = /^[\w][\w./-]{0,200}$/;

const IMAGE_TYPES: ReadonlySet<string> = new Set<ImageType>([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

/**
 * A public form read from elsewhere, checked for its shape before
 * anything is made of it: every field a record needs, of its type,
 * library versions counted from 1, beats rendering with versions that
 * exist, and asset keys a store accepts. What is not a story is
 * refused with an Error saying what was wrong; the beats themselves
 * are checked again when the session opens, as any record's are.
 */
export function readPublicStory(value: unknown): PublicStory {
  const fail = (what: string): never => {
    throw new Error(`the shared story is not one VizMode can copy: ${what}`);
  };
  const o = objectOr(value, () => fail("not a story"));
  if (o["format"] !== PUBLIC_STORY_FORMAT) {
    fail(
      `it is in format ${JSON.stringify(o["format"])}, and this VizMode reads format ${PUBLIC_STORY_FORMAT}; update VizMode`,
    );
  }
  const libraries = arrayOr(o["libraries"], () => fail("no libraries")).map(
    (v, i): LibraryVersion => {
      const lib = objectOr(v, () => fail(`library ${i + 1}`));
      if (lib["version"] !== i + 1) {
        fail(`library ${i + 1} is numbered ${String(lib["version"])}`);
      }
      return {
        version: i + 1,
        sources: stringsOr(lib["sources"], () => fail(`library ${i + 1}`)),
        compiled: stringsOr(lib["compiled"], () => fail(`library ${i + 1}`)),
      };
    },
  );
  const beats = arrayOr(o["beats"], () => fail("no beats")).map(
    (v, i): BeatEntry => {
      const b = objectOr(v, () => fail(`beat ${i + 1}`));
      const id = b["id"];
      const library = b["library"];
      if (
        typeof id !== "string" ||
        !/^[a-z][a-z0-9-]{0,63}$/.test(id) ||
        typeof b["scene"] !== "string" ||
        typeof b["committed"] !== "string" ||
        typeof library !== "number" ||
        !Number.isInteger(library) ||
        library < 0 ||
        library > libraries.length
      ) {
        return fail(`beat ${i + 1}`);
      }
      const lines = arrayOr(b["lines"], () => fail(`${id}'s lines`)).map(
        (l): LineEntry => {
          const line = objectOr(l, () => fail(`a line of ${id}`));
          const audio = line["audio"];
          const say = line["say"];
          if (
            typeof line["id"] !== "string" ||
            typeof line["text"] !== "string" ||
            (say !== undefined && typeof say !== "string") ||
            (audio !== undefined &&
              (typeof audio !== "string" || !isAssetKey(audio)))
          ) {
            return fail(`a line of ${id}`);
          }
          const alignment = line["alignment"];
          const voice = line["voice"];
          const model = line["model"];
          return {
            id: line["id"],
            text: line["text"],
            ...(typeof say === "string" ? { say } : {}),
            ...(typeof audio === "string" ? { audio } : {}),
            ...(alignment !== undefined && isAlignment(alignment)
              ? { alignment }
              : {}),
            // Which voice made the audio, kept only with it; a form from
            // before lines said so has none, which means LEGACY_VOICE.
            ...(typeof audio === "string" && isVoiceKeyShape(voice)
              ? { voice }
              : {}),
            ...(typeof audio === "string" && isModelShape(model)
              ? { model }
              : {}),
          };
        },
      );
      const images = b["images"];
      if (images !== undefined) {
        for (const info of Object.values(
          objectOr(images, () => fail(`${id}'s pictures`)),
        )) {
          const key = objectOr(info, () => fail(`${id}'s pictures`))["key"];
          if (typeof key !== "string" || !isAssetKey(key)) {
            fail(`${id}'s pictures`);
          }
        }
      }
      const audience = b["audience"];
      const pins = b["assets"];
      if (pins !== undefined && !isAssetTable(pins)) {
        fail(`${id}'s assets`);
      }
      return {
        id,
        beat: objectOr(b["beat"], () =>
          fail(`beat ${id}`),
        ) as unknown as BeatEntry["beat"],
        library,
        scene: b["scene"],
        committed: b["committed"],
        lines,
        ...(images === undefined
          ? {}
          : { images: images as NonNullable<BeatEntry["images"]> }),
        ...(pins === undefined ? {} : { assets: pins as AssetTable }),
        ...(b["sources"] === undefined
          ? {}
          : {
              sources: objectOr(b["sources"], () =>
                fail(`${id}'s sources`),
              ) as unknown as NonNullable<BeatEntry["sources"]>,
            }),
        ...(b["sourcesCard"] === true ? { sourcesCard: true as const } : {}),
        ...(isAudience(audience) ? { audience } : {}),
      };
    },
  );
  const images: Record<string, ImageEntry> = {};
  if (o["images"] !== undefined) {
    for (const [name, v] of Object.entries(
      objectOr(o["images"], () => fail("pictures")),
    )) {
      const e = objectOr(v, () => fail(`picture ${name}`));
      if (
        typeof e["key"] !== "string" ||
        !isAssetKey(e["key"]) ||
        typeof e["type"] !== "string" ||
        !IMAGE_TYPES.has(e["type"]) ||
        typeof e["width"] !== "number" ||
        typeof e["height"] !== "number" ||
        typeof e["bytes"] !== "number"
      ) {
        fail(`picture ${name}`);
      }
      images[name] = {
        key: e["key"] as string,
        type: e["type"] as ImageType,
        width: e["width"] as number,
        height: e["height"] as number,
        bytes: e["bytes"] as number,
        from: name,
        added: typeof e["added"] === "string" ? e["added"] : "",
      };
    }
  }
  const assets: Record<string, PublicAsset> = {};
  if (o["assets"] !== undefined) {
    for (const [key, v] of Object.entries(
      objectOr(o["assets"], () => fail("assets")),
    )) {
      const a = objectOr(v, () => fail(`asset ${key}`));
      if (
        !isAssetKey(key) ||
        typeof a["type"] !== "string" ||
        typeof a["data"] !== "string" ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(a["data"])
      ) {
        fail(`asset ${key}`);
      }
      assets[key] = { type: a["type"] as string, data: a["data"] as string };
    }
  }
  const poster = o["poster"];
  const posterOf =
    poster !== null &&
    typeof poster === "object" &&
    typeof (poster as { beat?: unknown }).beat === "string"
      ? {
          beat: (poster as { beat: string }).beat,
          ...(typeof (poster as { at?: unknown }).at === "string"
            ? { at: (poster as { at: string }).at }
            : {}),
        }
      : undefined;
  const license = readStoryLicense(o["license"]);
  const sources =
    o["sources"] === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(objectOr(o["sources"], () => fail("sources"))).map(
            ([id, s]) => {
              const e = objectOr(s, () => fail(`source ${id}`));
              if (typeof e["title"] !== "string") {
                fail(`source ${id}`);
              }
              return [id, e as unknown as SourceEntry];
            },
          ),
        );
  return {
    format: PUBLIC_STORY_FORMAT,
    // Taken as any name is taken, without bidirectional controls or
    // zero widths, wherever the form came from (naming.ts).
    ...(typeof o["title"] === "string"
      ? { title: withoutControls(o["title"]) }
      : {}),
    ...(typeof o["description"] === "string"
      ? { description: withoutControls(o["description"]) }
      : {}),
    ...(isCategoryId(o["category"]) ? { category: o["category"] } : {}),
    ...(posterOf === undefined ? {} : { poster: posterOf }),
    ...(o["pronounce"] === undefined
      ? {}
      : { pronounce: stringsOr(o["pronounce"], () => fail("pronounce")) }),
    ...(sources === undefined ? {} : { sources }),
    ...(CONFIDENCES.includes(o["confidence"] as Confidence)
      ? { confidence: o["confidence"] as Confidence }
      : {}),
    ...(o["sourcesCard"] === true ? { sourcesCard: true as const } : {}),
    ...(isAudience(o["audience"]) ? { audience: o["audience"] } : {}),
    ...(isVoiceKeyShape(o["voice"]) ? { voice: o["voice"] } : {}),
    beats,
    libraries,
    ...(Object.keys(images).length === 0 ? {} : { images }),
    ...(license === undefined ? {} : { license }),
    ...(Object.keys(assets).length === 0 ? {} : { assets }),
  };
}

/** Whether a string is an asset key a store takes: no way out of its folder. */
export function isAssetKey(key: string): boolean {
  return ASSET_KEY.test(key) && !key.includes("..");
}

/** Whether a value is shaped as a speech model's name, such as eleven_v4_turbo. */
function isModelShape(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(value);
}

function isAudience(value: unknown): value is Audience {
  return (AUDIENCES as readonly unknown[]).includes(value);
}

function isAlignment(
  value: unknown,
): value is NonNullable<LineEntry["alignment"]> {
  const a = value as { chars?: unknown; starts?: unknown; ends?: unknown };
  return (
    value !== null &&
    typeof value === "object" &&
    Array.isArray(a.chars) &&
    Array.isArray(a.starts) &&
    Array.isArray(a.ends)
  );
}

function objectOr(
  value: unknown,
  otherwise: () => never,
): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : otherwise();
}

function arrayOr(value: unknown, otherwise: () => never): unknown[] {
  return Array.isArray(value) ? value : otherwise();
}

function stringsOr(
  value: unknown,
  otherwise: () => never,
): Record<string, string> {
  const o = objectOr(value, otherwise);
  return Object.values(o).every((v) => typeof v === "string")
    ? (o as Record<string, string>)
    : otherwise();
}
