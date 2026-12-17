/**
 * An isolate's modules packed into one Data module, as the engine's are
 * (scripts/build.ts's splitIsolate): a first line listing each module's
 * name and length in bytes, then their code, one after another. Wrangler
 * takes a Data module as it is, so the Worker holds the engine's chunks
 * as bytes, and hands them to the Worker Loader as modules of their own.
 */

/** The modules `pack` packed, by name. */
export function unpack(data: ArrayBuffer | Uint8Array): Record<string, string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const decoder = new TextDecoder();
  const end = bytes.indexOf(10);
  const files = JSON.parse(decoder.decode(bytes.subarray(0, end))) as [
    string,
    number,
  ][];
  const out: Record<string, string> = {};
  let at = end + 1;
  for (const [name, length] of files) {
    out[name] = decoder.decode(bytes.subarray(at, at + length));
    at += length;
  }
  return out;
}

/** Modules packed in the order given, as `unpack` reads them. */
export function pack(
  files: readonly { readonly name: string; readonly code: string }[],
): Uint8Array {
  const encoder = new TextEncoder();
  const codes = files.map((f) => encoder.encode(f.code));
  const header = encoder.encode(
    `${JSON.stringify(files.map((f, i) => [f.name, codes[i]!.length]))}\n`,
  );
  const out = new Uint8Array(
    header.length + codes.reduce((n, c) => n + c.length, 0),
  );
  out.set(header);
  let at = header.length;
  for (const c of codes) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
