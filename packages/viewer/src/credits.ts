/**
 * The credits a story owes for the assets it draws, loaded as its turns
 * come to owe them. One that fails to load stays failed, as state, until
 * a real need asks again, a press of Play or a turn that owes another,
 * and never on a clock.
 */

import type { AssetSource } from "@vizmode/scene";

export type CreditLoader = (
  ids: readonly string[],
) => Promise<Readonly<Record<string, AssetSource>>>;

export class Credits {
  /** Those that have loaded, by source id. */
  held: Readonly<Record<string, AssetSource>> = {};
  /** Whether some that are owed failed to load. */
  failed = false;
  readonly #load: CreditLoader;
  readonly #changed: () => void;
  readonly #asked = new Set<string>();
  #owed: readonly string[] = [];

  /** `changed` hears that some loaded, or that some failed to. */
  constructor(load: CreditLoader, changed: () => void) {
    this.#load = load;
    this.#changed = changed;
  }

  /** Asks for the credits of `ids`, if any was never asked for. */
  owe(ids: readonly string[]): void {
    this.#owed = ids;
    if (ids.some((id) => !this.#asked.has(id))) {
      this.#ask();
    }
  }

  /** Asks again for those that failed to load. */
  retry(): void {
    if (this.failed) {
      this.#ask();
    }
  }

  #ask(): void {
    const ids = this.#owed.filter((id) => !Object.hasOwn(this.held, id));
    for (const id of ids) {
      this.#asked.add(id);
    }
    this.failed = false;
    this.#load(ids).then(
      (loaded) => {
        this.held = { ...this.held, ...loaded };
        this.#changed();
      },
      () => {
        this.failed = true;
        this.#changed();
      },
    );
  }
}
