/**
 * Choices made in steps: a search too long to make at once on a page
 * someone is reading, such as Callouts' for where labels stand.
 *
 * A search is written as a generator that stops often, wherever another
 * piece of work could go first, and returns what it chose. An engine
 * runs it through (`atOnce`). A viewer gives its Player `Searches`,
 * which run it a few milliseconds at a time, the page drawing and
 * hearing its reader between. Until the search is done the picture that
 * needs it is pending, as one whose font is still loading is, and what
 * is on screen stays. Either way it is the same search of the same
 * drawing, so it finds the same choice; only when it is made differs.
 */

import type { Library } from "./component.ts";
import { PendingError } from "./shape.ts";

/** A search under way: it stops where the page may take its turn. */
export type Steps<T> = Generator<void, T, void>;

/** A choice made in steps, for `RenderContext.steady`. */
export class InSteps<T> {
  readonly steps: () => Steps<T>;

  constructor(steps: () => Steps<T>) {
    this.steps = steps;
  }
}

/** Runs a search through, and gives what it chose. */
export function atOnce<T>(steps: Steps<T>): T {
  while (true) {
    const step = steps.next();
    if (step.done === true) {
      return step.value;
    }
  }
}

/** What a picture waits for while a choice it needs is searched for. */
export class SearchPending extends PendingError {
  constructor(ready: Promise<unknown>) {
    super(ready, "a search");
    this.name = "SearchPending";
  }
}

/** How searches share a page with everything else on it. */
export interface Turns {
  /** The time now, in milliseconds. */
  now(): number;
  /** Resolves once the page has had a turn. */
  next(): Promise<void>;
}

/**
 * How long a search runs before the page has its turn, in milliseconds:
 * half a frame at 60 a second, so that drawing keeps the other half.
 */
const SLICE = 8;

/**
 * How many pictures' searches are kept, those asked for latest. All of a
 * picture's are kept together, however many nodes search in it: it is
 * drawn again after each, and one let go before the last is made would
 * be made again, and the picture never drawn. A drawing needs a few
 * pictures at most, those at rest on either side of a change, each
 * twice where a clock runs; once it is drawn whole the evaluator keeps
 * what was chosen.
 */
const KEPT = 16;

/** A search, under way or done: what it chose, or how it failed. */
interface Search {
  readonly steps: Steps<unknown>;
  readonly ready: Promise<void>;
  readonly settle: () => void;
  found?: { readonly value: unknown } | { readonly error: unknown };
}

/** Searches run in slices between a page's other work. */
export class Searches {
  readonly #turns: Turns;
  /** Those made, by the picture and then by name. */
  readonly #made = new WeakMap<Library, Map<string, Map<string, Search>>>();
  /** Those under way, the one asked for last at the end: it goes first. */
  #under: Search[] = [];
  #running = false;

  constructor(turns: Turns) {
    this.#turns = turns;
  }

  /** Whether any search is under way. */
  get busy(): boolean {
    return this.#under.length > 0;
  }

  /**
   * What the search `name` of `picture` chose. One not done yet runs for
   * a slice, so a short one is done at once, and then throws a
   * SearchPending that settles when it is. The two name all the search
   * reads, so one asked for again goes on rather than start afresh.
   */
  find<T>(
    library: Library,
    picture: string,
    name: string,
    choice: InSteps<T>,
  ): T {
    const made = this.#of(library, picture);
    let search = made.get(name);
    if (search === undefined) {
      let settle: () => void = () => undefined;
      const ready = new Promise<void>((resolve) => (settle = resolve));
      search = { steps: choice.steps(), ready, settle };
      made.set(name, search);
      this.#run(search);
    }
    if (search.found === undefined) {
      this.#under = [...this.#under.filter((s) => s !== search), search];
      void this.#goOn();
      throw new SearchPending(search.ready);
    }
    if ("error" in search.found) {
      throw search.found.error;
    }
    return search.found.value as T;
  }

  /** The searches of a picture, now the one asked for latest. */
  #of(library: Library, picture: string): Map<string, Search> {
    let pictures = this.#made.get(library);
    if (pictures === undefined) {
      pictures = new Map();
      this.#made.set(library, pictures);
    }
    const made = pictures.get(picture) ?? new Map<string, Search>();
    pictures.delete(picture);
    pictures.set(picture, made);
    if (pictures.size > KEPT) {
      for (const [k, searches] of pictures) {
        if (
          searches !== made &&
          [...searches.values()].every((s) => s.found !== undefined)
        ) {
          pictures.delete(k);
          break;
        }
      }
    }
    return made;
  }

  /** Runs a search for a slice. */
  #run(search: Search): void {
    const end = this.#turns.now() + SLICE;
    try {
      do {
        const step = search.steps.next();
        if (step.done === true) {
          search.found = { value: step.value };
        }
      } while (search.found === undefined && this.#turns.now() < end);
    } catch (error) {
      // Told when it is asked for again, as a failure to draw.
      search.found = { error };
    }
    if (search.found !== undefined) {
      this.#under = this.#under.filter((s) => s !== search);
      search.settle();
    }
  }

  async #goOn(): Promise<void> {
    if (this.#running) {
      return;
    }
    this.#running = true;
    try {
      while (this.#under.length > 0) {
        await this.#turns.next();
        const search = this.#under.at(-1);
        if (search !== undefined) {
          this.#run(search);
        }
      }
    } finally {
      this.#running = false;
    }
  }
}
