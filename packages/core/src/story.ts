/**
 * A story exported whole: everything a page needs to play a session's
 * story with no server and no network, and nothing about the session it
 * came from. The beats, the compiled components they render with, the
 * narration audio with its timing, the story's name and its poster go
 * into one bundle, and the bundle into one HTML file with the viewer.
 *
 * The assembly is the same on every host. A host supplies only what
 * differs: the viewer's export template, which it has built or stored,
 * and the fonts, cut to the characters the story needs (storyText),
 * since subsetting a font takes a tool each host runs its own way.
 *
 * It imports little at run time (data.ts, which imports none of the
 * session), so the viewer can read its constants without carrying the
 * core.
 */

import type { ScriptFonts } from "@vizmode/scene/font-files";
import {
  FONT_RANGES,
  scriptFaceDraws,
  scriptFontsFor,
  scriptsIn,
} from "@vizmode/scene/font-files";
import { assetFile, storyPins } from "@vizmode/scene/catalog";
import type { DrawingTable } from "@vizmode/scene/drawings";
import { storyFamilies } from "@vizmode/scene/drawings";
import { runnable } from "./data.ts";
import type { BeatEntry, LibraryVersion, Session } from "./session.ts";

/** A story as an exported page plays it. */
export interface StoryBundle {
  readonly title?: string;
  readonly description?: string;
  /**
   * The moment that stands for the story, as Session.poster() resolves
   * it: a beat, and "start", "end" or a word of its narration. The page
   * shows it until the story is played.
   */
  readonly poster?: { readonly beat: string; readonly at: string };
  /**
   * The voice the story is told in, by our key (voices.ts); absent for
   * the default. Each line's audio says which voice made it.
   */
  readonly voice?: string;
  readonly beats: readonly BeatEntry[];
  /**
   * The library versions the beats render with, compiled code only: a
   * viewer runs nothing else, and the sources would double their size.
   * The story's data is in it as the modules that give its JSON
   * (data.ts's runnable), so a page needs nothing else to run them.
   */
  readonly libraries: readonly LibraryVersion[];
  /** Each line's narration audio by asset key, base64. */
  readonly audio: Readonly<
    Record<string, { readonly type: string; readonly data: string }>
  >;
  /**
   * The pictures the beats show, by asset key, base64: a page reaches
   * nothing outside itself. Absent when they show none.
   */
  readonly images?: Readonly<
    Record<string, { readonly type: string; readonly data: string }>
  >;
}

/** What an exported page carries: the story, and its fonts by face, base64. */
export interface StoryPageData extends StoryBundle {
  readonly fonts: Readonly<Record<string, string>>;
  /**
   * The faces of scripts' fonts the story draws from, each cut to the
   * characters of the story it may draw, by "script/face" (packages/
   * viewer's scriptChunkKey), base64. Absent when it draws from none.
   */
  readonly scriptFaces?: Readonly<Record<string, string>>;
  /**
   * The assets the story draws (scene's catalog.ts), each version as
   * its object, by its file ("knee/0c2657e8715e4bbd.json"), so a page
   * reaches nothing outside itself. Absent when it draws none.
   */
  readonly assets?: Readonly<Record<string, unknown>>;
  /**
   * The player's chunks the story needs (storyChunks), each a script by
   * its file, so the page holds the code of its own drawings and of no
   * others. Absent when it needs none.
   */
  readonly chunks?: Readonly<Record<string, string>>;
}

/**
 * The files of the player's chunks a story's page carries: the code of
 * the drawings it uses, and the credits it owes for its assets. `chunks`
 * and `drawings` are of the viewer's build that made the page's template
 * (packages/viewer's dist-chunks/, manifest.json and drawings.json).
 */
export function storyChunks(
  bundle: Pick<StoryBundle, "beats" | "libraries">,
  chunks: Readonly<Record<string, string>>,
  drawings: DrawingTable,
): string[] {
  return storyFamilies(bundle, drawings).map((family) => {
    const file = chunks[family];
    if (file === undefined) {
      throw new Error(
        `the viewer's build has no chunk ${family}; build the viewer again (pnpm build)`,
      );
    }
    return file;
  });
}

/**
 * The assets a story draws, each in the version its beats pinned (or,
 * made before pins, the migration's): every name a beat gives an
 * asset-drawing component, as a node's props or a step that sets them.
 * A name with no pin is left out, so a story that misspells a figure
 * still exports, and says so as it plays.
 */
export function storyAssets(bundle: Pick<StoryBundle, "beats">): {
  readonly name: string;
  readonly version: string;
  readonly file: string;
}[] {
  return Object.entries(storyPins(bundle.beats))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, pin]) => ({
      name,
      version: pin.version,
      file: assetFile(name, pin.version),
    }));
}

/** The id of the element in the export template that carries the story. */
export const STORY_ELEMENT = "vizmode-story";

/** Where the page's title, description and sharing tags go in the template. */
const HEAD_MARK = "<!--vizmode:head-->";

/** The element the story's data goes into, empty in the template. */
const DATA_MARK = `<script type="application/json" id="${STORY_ELEMENT}"></script>`;

/** A page's title when the story has none. */
export const UNTITLED = "A VizMode story";

/**
 * The commit time every beat carries once its story leaves its author:
 * in an exported page, and in the content and form the site serves.
 * Each beat's own time says to the millisecond when its author worked,
 * which a viewer of a finished story has no need of: a player only
 * asks whether a beat was committed moments ago, and this answers no.
 */
export const UNDATED = "1970-01-01T00:00:00.000Z";

/** Beats as they leave their author, each committed at UNDATED. */
export function undated<B extends { readonly committed: string }>(
  beats: readonly B[],
): B[] {
  return beats.map((b) => ({ ...b, committed: UNDATED }));
}

/**
 * Gathers a session's story for export. Narration still being made in
 * this process is waited for, so a story exported just after a commit
 * keeps its voice. A line whose audio is missing from storage plays on
 * its timing in silence, with its caption, as a viewer would play it.
 */
export async function storyBundle(session: Session): Promise<StoryBundle> {
  const { record } = session;
  if (record.beats.length === 0) {
    throw new Error(
      "the story has no beats yet, so there is nothing to export",
    );
  }
  await Promise.all(record.beats.map((b) => session.speech(b.id)));
  const audio: Record<string, { type: string; data: string }> = {};
  const beats: BeatEntry[] = [];
  for (const entry of record.beats) {
    const lines: BeatEntry["lines"] = [];
    for (const line of entry.lines) {
      const key = line.audio;
      if (key !== undefined && audio[key] === undefined) {
        const asset = await session.host.store.getAsset(key);
        if (asset !== null) {
          audio[key] = { type: asset.type, data: base64(asset.bytes) };
        }
      }
      lines.push(
        key === undefined || key in audio
          ? line
          : {
              id: line.id,
              text: line.text,
              ...(line.say === undefined ? {} : { say: line.say }),
              ...(line.alignment === undefined
                ? {}
                : { alignment: line.alignment }),
            },
      );
    }
    beats.push({ ...entry, committed: UNDATED, lines });
  }
  // Every picture the session held when the latest beat was committed:
  // the beats take theirs from that table, as a viewer does.
  const images: Record<string, { type: string; data: string }> = {};
  for (const { key } of Object.values(record.beats.at(-1)?.images ?? {})) {
    const asset = await session.host.store.getAsset(key);
    if (asset !== null) {
      images[key] = { type: asset.type, data: base64(asset.bytes) };
    }
  }
  const used = new Set(beats.map((b) => b.library));
  const libraries = record.libraries
    .filter((v) => used.has(v.version))
    .map((v) => ({
      version: v.version,
      sources: {},
      compiled: runnable(v.compiled, session.dataJson),
    }));
  const poster = session.poster();
  return {
    ...(record.title === undefined ? {} : { title: record.title }),
    ...(record.description === undefined
      ? {}
      : { description: record.description }),
    ...(poster === undefined
      ? {}
      : { poster: { beat: poster.beat, at: poster.at } }),
    ...(record.voice === undefined ? {} : { voice: record.voice }),
    beats,
    libraries,
    audio,
    ...(Object.keys(images).length === 0 ? {} : { images }),
  };
}

/**
 * Characters a page may draw whatever the story says: every character
 * any player draws from the faces it always carries (scene's
 * FONT_RANGES). A component may make any of them as it runs, as a
 * number's sign, an arrow it picks, or a symbol it builds from a code
 * point, which no reading of the story's text finds; so a page carries
 * them all, as every player does (#144). The symbols those faces lack,
 * which a player loads only for a story that writes them (#161), are
 * not among them: a page carries those as it carries a script's
 * letters, only where the story writes them.
 */
const ALWAYS = FONT_RANGES;

/**
 * Every character a story's page may need its fonts to draw: the
 * characters any player draws (ALWAYS), and the story's name, its beats
 * (narration, labels, TeX, code) and the strings in its components'
 * code, with their escapes read as the characters they stand for
 * (compiled code writes most characters past ASCII as escapes). A host
 * cuts the fonts to these, a fraction of their size, without losing a
 * glyph the story draws in any player.
 */
export function storyText(bundle: StoryBundle): string {
  const chars = new Set<string>();
  const add = (text: string) => {
    for (const ch of text) {
      chars.add(ch);
    }
  };
  for (const [from, to] of ALWAYS) {
    for (let cp = from; cp <= to; cp++) {
      if (scriptFontsFor(cp) === null) {
        chars.add(String.fromCodePoint(cp));
      }
    }
  }
  add(bundle.title ?? UNTITLED);
  add(bundle.description ?? "");
  add(JSON.stringify(bundle.beats));
  for (const text of bundle.libraries.flatMap((v) =>
    Object.values(v.compiled),
  )) {
    add(text);
    add(unescape(text));
  }
  return [...chars].sort().join("");
}

/** A face of a script's fonts a page carries, and what it is cut to. */
export interface StoryScriptFace {
  readonly fonts: ScriptFonts;
  readonly face: string;
  /** The characters of the story it may draw. */
  readonly text: string;
}

/**
 * The faces of scripts' fonts a story's page carries, for the text
 * storyText gives: every face of each script the story writes in that
 * may draw one of its characters, since which of them a character is
 * drawn from depends on the style it is set in. A host cuts each to its
 * `text`, as it cuts the fonts every page carries to storyText. Unlike
 * those, a page carries no more of a script than the story writes: a
 * letter a component makes as it runs, which no text of the story
 * says, the page leaves out, as it would a script it carries none of.
 */
export function storyScriptFaces(text: string): StoryScriptFace[] {
  return scriptsIn(text).flatMap((fonts) =>
    Object.keys(fonts.faces).flatMap((face) => {
      const drawn = Array.from(text)
        .filter((ch) => scriptFaceDraws(fonts, face, ch.codePointAt(0)!))
        .join("");
      return drawn === "" ? [] : [{ fonts, face, text: drawn }];
    }),
  );
}

/** The characters a script's escapes stand for: \u2192, \u{1F600}, \xB0. */
function unescape(code: string): string {
  let out = "";
  for (const m of code.matchAll(
    /\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g,
  )) {
    const cp = Number.parseInt(m[1] ?? m[2] ?? m[3]!, 16);
    if (cp <= 0x10ffff) {
      out += String.fromCodePoint(cp);
    }
  }
  return out;
}

/**
 * The exported page: the template with the story's title, description
 * and sharing tags in its head, and the story with its fonts in its
 * body. The template is the viewer's export build, which carries the
 * whole viewer and leaves these places empty.
 *
 * There is no og:image. A data: URL is not one sharing services fetch,
 * and the page has no address of its own to point one at, so a host
 * that publishes the page at an address adds the image there. Until it
 * plays, the page shows the poster itself, drawn by the viewer.
 */
export function storyPage(
  template: string,
  bundle: StoryBundle,
  fonts: Readonly<Record<string, Uint8Array>>,
  scriptFaces: Readonly<Record<string, Uint8Array>> = {},
  assets: Readonly<Record<string, unknown>> = {},
  chunks: Readonly<Record<string, string>> = {},
): string {
  // Each place is there exactly once, or the template is not the one
  // this code fills: a mark inside the viewer's own script would
  // otherwise take the story in the wrong place.
  const [before, rest, ...heads] = template.split(HEAD_MARK);
  const [between, after, ...datas] = rest?.split(DATA_MARK) ?? [];
  if (
    before === undefined ||
    between === undefined ||
    after === undefined ||
    heads.length > 0 ||
    datas.length > 0 ||
    before.includes(DATA_MARK)
  ) {
    throw new Error(
      "the viewer's export template does not have one place each for the story's head and data; build the viewer again (pnpm build)",
    );
  }
  const title = bundle.title ?? UNTITLED;
  const description = bundle.description ?? opening(bundle);
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    meta("name", "description", description),
    meta("name", "generator", "VizMode"),
    meta("property", "og:type", "website"),
    meta("property", "og:title", title),
    meta("property", "og:description", description),
    meta("name", "twitter:card", "summary"),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", description),
  ].join("\n    ");
  const data: StoryPageData = {
    ...bundle,
    fonts: Object.fromEntries(
      Object.entries(fonts).map(([face, bytes]) => [face, base64(bytes)]),
    ),
    ...(Object.keys(scriptFaces).length === 0
      ? {}
      : {
          scriptFaces: Object.fromEntries(
            Object.entries(scriptFaces).map(([key, bytes]) => [
              key,
              base64(bytes),
            ]),
          ),
        }),
    ...(Object.keys(assets).length === 0 ? {} : { assets }),
    ...(Object.keys(chunks).length === 0 ? {} : { chunks }),
  };
  // In a script element, "</script>" or "<!--" would end or confuse
  // it; JSON may write "<" as an escape instead, which reads the same.
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return [
    before,
    head,
    between,
    `<script type="application/json" id="${STORY_ELEMENT}">${json}</script>`,
    after,
  ].join("");
}

/**
 * A story as a player loads it on VizMode's site: what an exported page
 * carries, but with each narration and picture named by its asset key
 * rather than carried inside, so the player, one static page for every
 * story, takes the story as data and fetches each asset as it needs it.
 * The content is the story's own; the player around it is code, always
 * the site's current build.
 */
export interface StoryContent {
  readonly title?: string;
  readonly description?: string;
  /** The moment that stands for the story until it is played. */
  readonly poster?: { readonly beat: string; readonly at: string };
  readonly beats: readonly BeatEntry[];
  /**
   * The library versions the beats render with, compiled code only, its
   * data the modules that give its JSON, as an exported page has them.
   */
  readonly libraries: readonly LibraryVersion[];
}

/**
 * A story's content from its beats and library, as a session or a
 * public form holds them, and the poster it resolves to: only the
 * versions its beats render with, without their sources, as a page
 * carries them. `json` gives the JSON of the story's data by the key
 * it is stored under (Session.dataJson), which the content carries.
 */
export function storyContent(
  story: {
    readonly title?: string;
    readonly description?: string;
    readonly beats: readonly BeatEntry[];
    readonly libraries: readonly LibraryVersion[];
  },
  poster: { readonly beat: string; readonly at: string } | undefined,
  json: (key: string) => string | undefined = () => undefined,
): StoryContent {
  const used = new Set(story.beats.map((b) => b.library));
  return {
    ...(story.title === undefined ? {} : { title: story.title }),
    ...(story.description === undefined
      ? {}
      : { description: story.description }),
    ...(poster === undefined
      ? {}
      : { poster: { beat: poster.beat, at: poster.at } }),
    beats: story.beats,
    libraries: story.libraries
      .filter((v) => used.has(v.version))
      .map((v) => ({
        version: v.version,
        sources: {},
        compiled: runnable(v.compiled, json),
      })),
  };
}

/**
 * Every asset key the content names: each line's narration and each
 * picture a beat shows. A player of the content may fetch these and
 * no others.
 */
export function contentKeys(content: StoryContent): Set<string> {
  const keys = new Set<string>();
  for (const beat of content.beats) {
    for (const line of beat.lines) {
      if (line.audio !== undefined) {
        keys.add(line.audio);
      }
    }
    for (const image of Object.values(beat.images ?? {})) {
      keys.add(image.key);
    }
  }
  return keys;
}

/**
 * The content an exported page carries, read back from the page: what
 * a page kept before the content itself was kept beside it. Null for a
 * page that carries no story.
 */
export function contentOfPage(html: string): StoryContent | null {
  // The element as storyPage fills it: its JSON begins at once, which
  // no mention of the element in the viewer's own code does.
  const open = `<script type="application/json" id="${STORY_ELEMENT}">{`;
  const start = html.indexOf(open);
  const end = start < 0 ? -1 : html.indexOf("</script>", start);
  if (end < 0) {
    return null;
  }
  const data = JSON.parse(
    html.slice(start + open.length - 1, end),
  ) as StoryPageData;
  return storyContent(data, data.poster);
}

/** A file name for the story's page: its title as a slug, or the session's id. */
export function storyFileName(
  title: string | undefined,
  session: string,
  extension: string,
): string {
  const slug = (title ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${slug === "" ? `vizmode-${session}` : slug}.${extension}`;
}

/** The most an opening says (openingOf). */
export const OPENING_MAX = 64;

/**
 * What a story says first, to stand in for a title it lacks where its
 * owner lists it: its first line of narration, cut at a word to at most
 * OPENING_MAX characters with an ellipsis where it was cut, and without
 * a closing period; '' for a story that says nothing.
 */
export function openingOf(
  beats: readonly { readonly lines: readonly { readonly text: string }[] }[],
): string {
  const said =
    beats
      .flatMap((b) => b.lines)
      .map((l) => l.text.replace(/\s+/g, " ").trim())
      .find((t) => t !== "") ?? "";
  if (said.length <= OPENING_MAX) {
    return said.replace(/(?<!\.)\.$/, "");
  }
  const cut = said.slice(0, OPENING_MAX - 1);
  const space = cut.lastIndexOf(" ");
  const whole = space < OPENING_MAX / 2 ? cut : cut.slice(0, space);
  return `${whole.replace(/[\s,;:.–—-]+$/, "")}…`;
}

/** What an untitled story says first, as its description. */
function opening(bundle: StoryBundle): string {
  const said = bundle.beats
    .flatMap((b) => b.lines.map((l) => l.text))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (said.length <= 200) {
    return said;
  }
  const cut = said.slice(0, 200);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 120))}…`;
}

function meta(attribute: string, name: string, content: string): string {
  return `<meta ${attribute}="${name}" content="${escapeHtml(content)}" />`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Bytes as base64, in pieces, since one call takes only so many arguments. */
export function base64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
