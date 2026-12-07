/**
 * The fonts chunk: the faces text is drawn in, cut to the characters
 * text may draw (scripts/cut-fonts.ts), packed into one binary file the
 * site's player is handed whole. Its layout: the length of a JSON
 * header as four bytes, little-endian; the header, naming each face's
 * offset and length in what follows; then the faces' bytes.
 */

/** The faces, by face name (`sans-regular`, …), as one file. */
export function packFonts(
  faces: Readonly<Record<string, Uint8Array>>,
): Uint8Array<ArrayBuffer> {
  const index: Record<string, [number, number]> = {};
  let at = 0;
  const names = Object.keys(faces).sort();
  for (const name of names) {
    index[name] = [at, faces[name]!.length];
    at += faces[name]!.length;
  }
  const header = new TextEncoder().encode(JSON.stringify(index));
  const out = new Uint8Array(4 + header.length + at);
  new DataView(out.buffer).setUint32(0, header.length, true);
  out.set(header, 4);
  for (const name of names) {
    out.set(faces[name]!, 4 + header.length + index[name]![0]);
  }
  return out;
}

/**
 * The faces of a file {@link packFonts} made; throws on any other, as a
 * file cut short would be.
 */
export function unpackFonts(file: ArrayBuffer): Record<string, Uint8Array> {
  const fail = () => {
    throw new Error("the player's fonts are damaged");
  };
  if (file.byteLength < 4) {
    fail();
  }
  const length = new DataView(file).getUint32(0, true);
  if (4 + length > file.byteLength) {
    fail();
  }
  let index: unknown;
  try {
    index = JSON.parse(
      new TextDecoder().decode(new Uint8Array(file, 4, length)),
    );
  } catch {
    fail();
  }
  const body = 4 + length;
  const out: Record<string, Uint8Array> = {};
  for (const [name, span] of Object.entries(index as object)) {
    const [offset, size] = span as [number, number];
    if (
      !Number.isInteger(offset) ||
      !Number.isInteger(size) ||
      offset < 0 ||
      size < 0 ||
      body + offset + size > file.byteLength
    ) {
      fail();
    }
    out[name] = new Uint8Array(file, body + offset, size);
  }
  return out;
}
