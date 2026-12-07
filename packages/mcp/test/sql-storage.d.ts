/**
 * A Durable Object's SqlStorage, as much of it as the storage layers
 * the unit tests load use (sqlite.ts gives one over Node's SQLite).
 * The tests' project leaves Workers' types out, since they clash with
 * Node's.
 */

interface SqlStorageCursor {
  next(): {
    done?: boolean | undefined;
    value?: Record<string, unknown> | undefined;
  };
  toArray(): Record<string, unknown>[];
  one(): Record<string, unknown>;
}

interface SqlStorage {
  exec(query: string, ...bindings: unknown[]): SqlStorageCursor;
}
