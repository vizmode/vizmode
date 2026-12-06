/**
 * Queries typed by the rows they return. SqlStorage's own typing wants
 * a row type with an index signature, which the named entity types do
 * not have; the columns a query selects are what make its rows that
 * type, so the cast is made here, once, beside the query.
 */

export function rows<T>(
  sql: SqlStorage,
  query: string,
  ...bindings: unknown[]
): T[] {
  return sql.exec(query, ...bindings).toArray() as unknown as T[];
}

export function first<T>(
  sql: SqlStorage,
  query: string,
  ...bindings: unknown[]
): T | undefined {
  return rows<T>(sql, query, ...bindings)[0];
}

/** The one row a query returns, as an insert or update RETURNING does. */
export function one<T>(
  sql: SqlStorage,
  query: string,
  ...bindings: unknown[]
): T {
  return sql.exec(query, ...bindings).one() as unknown as T;
}
