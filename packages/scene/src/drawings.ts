/**
 * Which of the library's drawings a story needs, and the chunks their
 * code comes in: every player carries the forms any story draws with,
 * and loads the code of a drawing, a red fox's or a cell's, only for a
 * story that draws it (packages/viewer/scripts/drawings.ts). The one
 * place this is worked out, for a player that loads them and for an
 * export that carries them.
 */

import type { AssetTable } from "./catalog.ts";
import { owedSources } from "./catalog.ts";

/** How a build of the player divides what it loads by the story. */
export interface DrawingTable {
  /**
   * The components whose code a player loads, each with the chunks it
   * comes in, by family, in the order they run.
   */
  readonly drawings: Readonly<Record<string, readonly string[]>>;
  /** How many chunks the sources' credits are divided among. */
  readonly sources: number;
}

/** A story, as far as what it draws can be read from it. */
export interface DrawnStory {
  /** Its beats, or their entries. */
  readonly beats: readonly unknown[];
  /** The code of its own components, compiled. */
  readonly libraries: readonly {
    readonly compiled: Readonly<Record<string, string>>;
  }[];
}

/**
 * Which of `names` a story draws, sorted: those its nodes use, and in a
 * story with components of its own, which may draw with the library's
 * (`use("Plant", …)`), those its code names in a string, or its beats
 * do, as a prop that tells a component what to draw does. A name a
 * component puts together as it runs isn't found: a player loads its
 * code when it is first drawn, and an exported page draws without it.
 */
export function drawingsOf(
  story: DrawnStory,
  names: Iterable<string>,
): string[] {
  const code = story.libraries.flatMap((v) => Object.values(v.compiled));
  const beats = JSON.stringify(story.beats) ?? "";
  const said = new Set<string>();
  const read = (text: string, strings: RegExp) => {
    for (const m of text.matchAll(strings)) {
      said.add(m[1]!);
    }
  };
  read(beats, /"use":"(\w+)"/g);
  if (code.length > 0) {
    read(beats, /"(\w+)"/g);
    // A lookahead, so that one string's closing quote may open the next.
    read(code.join("\n"), /["'`](\w+)(?=["'`])/g);
  }
  return [...new Set(names)].filter((n) => said.has(n)).sort();
}

/** The family of the chunk that holds a source's credit. */
export function sourceFamily(id: string, chunks: number): string {
  // FNV-1a: spreads the ids evenly, and the same everywhere.
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  }
  return `sources${h % chunks}`;
}

/**
 * The chunks a finished story needs, by family, the code of its
 * drawings in the order it runs, then the credits it owes: what an
 * exported page carries.
 */
export function storyFamilies(
  story: {
    readonly beats: readonly {
      readonly beat: unknown;
      readonly assets?: AssetTable;
    }[];
    readonly libraries: DrawnStory["libraries"];
  },
  table: DrawingTable,
): string[] {
  return [
    ...new Set([
      ...drawingsOf(story, Object.keys(table.drawings)).flatMap(
        (name) => table.drawings[name]!,
      ),
      ...owedSources(story.beats).map((id) => sourceFamily(id, table.sources)),
    ]),
  ];
}
