/**
 * Keyset cursors: where a list's next page starts, named by the last
 * row shown's place in the list's order, never by an offset. A row
 * added, changed or deleted between two pages moves no other row's
 * place, so pages neither skip nor repeat. The gallery's cursor (the
 * site's search.ts) is the model; this is the same for every other
 * list vizmode-mcp pages.
 *
 * A cursor is opaque to whoever carries it: base64url of a short JSON
 * array, `[1, list, ...key]`. `list` names the list and whose it is
 * (scope), so a cursor carried to another list, or another person's,
 * is not read against the wrong order. A cursor only ever names a
 * place in a list its reader already chose: the reader's query still
 * says whose rows it reads, so no cursor widens what anyone sees.
 *
 * Anything a cursor cannot be read as (made up, truncated, too long,
 * another list's) reads as no cursor at all, and the list starts again
 * from its first page.
 */

/** What one part of a key is: a time or count, or an id. */
export type KeyPart = "int" | "id";

/** A key's values, by its parts. */
export type Key<S extends readonly KeyPart[]> = {
  -readonly [I in keyof S]: S[I] extends "int" ? number : string;
};

/** The longest cursor read; one made here is well under. */
export const MAX_CURSOR = 200;

/** An id a key may hold: as explainers, gallery ids and report ids are. */
const ID = /^[\w.:-]{1,64}$/;

/**
 * Which list a cursor continues, as its kind and a short digest
 * (FNV-1a) of whose it is: the digest says only whether two owners
 * differ, never who either is.
 */
export function listScope(kind: string, owner: string): string {
  let h = 0x811c9dc5;
  for (const ch of owner) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${kind}:${h.toString(16).padStart(8, "0")}`;
}

export function encodeKeyset(
  list: string,
  key: readonly (number | string)[],
): string {
  const json = JSON.stringify([1, list, ...key]);
  return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * A cursor read back, if it is one of `list`'s and its key has the
 * parts `shape` says; undefined for anything else.
 */
export function decodeKeyset<const S extends readonly KeyPart[]>(
  cursor: unknown,
  list: string,
  shape: S,
): Key<S> | undefined {
  if (
    typeof cursor !== "string" ||
    cursor.length === 0 ||
    cursor.length > MAX_CURSOR ||
    !/^[A-Za-z0-9_-]+$/.test(cursor)
  ) {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(atob(cursor.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return undefined;
  }
  if (
    !Array.isArray(value) ||
    value.length !== shape.length + 2 ||
    value[0] !== 1 ||
    value[1] !== list
  ) {
    return undefined;
  }
  const key = value.slice(2) as unknown[];
  const fits = shape.every((part, i) => {
    const v = key[i];
    return part === "int"
      ? Number.isSafeInteger(v) && (v as number) >= 0
      : typeof v === "string" && ID.test(v);
  });
  return fits ? (key as Key<S>) : undefined;
}

/**
 * How many rows a page holds: what was asked, as a whole number from 1
 * to `max`; `fallback` when nothing usable was asked.
 */
export function pageSize(
  asked: unknown,
  fallback: number,
  max: number,
): number {
  const n =
    typeof asked === "number" && Number.isFinite(asked)
      ? Math.floor(asked)
      : fallback;
  return Math.max(1, Math.min(n, max));
}
