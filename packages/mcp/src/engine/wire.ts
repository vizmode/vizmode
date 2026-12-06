/**
 * Engine calls as JSON, for the harness, which Node reaches over HTTP.
 * The service passes calls by RPC, which keeps `undefined`; JSON turns
 * an `undefined` in a list into `null`, and a hook given `undefined`
 * props may answer differently from one given `null`. So an
 * `undefined` in a list is written as a marker, and read back as one.
 */

const MARK = "$vizmode:undefined";

export function wire(value: unknown): string {
  return JSON.stringify(value, function (this: unknown, _key, v: unknown) {
    return Array.isArray(this) && v === undefined ? { [MARK]: 1 } : v;
  });
}

export function unwire(text: string): unknown {
  return JSON.parse(text, (_key, v: unknown) =>
    typeof v === "object" && v !== null && MARK in v ? undefined : v,
  );
}
