/**
 * Cutting a font to the characters a page draws, with HarfBuzz's
 * subsetter, as the local export does through subset-font. That package
 * reads its WebAssembly from the file system and converts formats with
 * Node's Buffer, neither of which an isolate has, so this makes the
 * same calls into the same `harfbuzz-subset.wasm`, with subset-font's
 * defaults: every layout feature kept, no flags, no tables dropped, and
 * the font in and out as it is (both are sfnt here, TrueType or CFF).
 * The same calls on the same build give the same bytes, which the
 * export's parity test holds this to (test/subset.test.ts).
 */

/** The functions of `harfbuzz-subset.wasm` this calls. */
export interface Harfbuzz {
  readonly memory: WebAssembly.Memory;
  malloc(size: number): number;
  free(pointer: number): void;
  hb_blob_create(
    data: number,
    length: number,
    mode: number,
    user: number,
    destroy: number,
  ): number;
  hb_blob_destroy(blob: number): void;
  hb_blob_get_data(blob: number, length: number): number;
  hb_blob_get_length(blob: number): number;
  hb_face_create(blob: number, index: number): number;
  hb_face_destroy(face: number): void;
  hb_face_reference_blob(face: number): number;
  hb_set_add(set: number, value: number): void;
  hb_set_clear(set: number): void;
  hb_set_invert(set: number): void;
  hb_subset_input_create_or_fail(): number;
  hb_subset_input_destroy(input: number): void;
  hb_subset_input_set(input: number, which: number): number;
  hb_subset_input_unicode_set(input: number): number;
  hb_subset_input_get_flags(input: number): number;
  hb_subset_input_set_flags(input: number, flags: number): void;
  hb_subset_or_fail(face: number, input: number): number;
}

const HB_MEMORY_MODE_WRITABLE = 2;
const HB_SUBSET_SETS_LAYOUT_FEATURE_TAG = 6;
const HB_SUBSET_FLAGS_NO_LAYOUT_CLOSURE = 0x200;

/** Instantiates the subsetter, which imports nothing. */
export async function harfbuzz(module: WebAssembly.Module): Promise<Harfbuzz> {
  const instance = await WebAssembly.instantiate(module, {});
  const exports = instance.exports as unknown as Harfbuzz & {
    _initialize(): void;
  };
  exports._initialize();
  return exports;
}

/**
 * The font cut to the characters of `text`, kerning and ligatures kept;
 * `plain`, without the alternates layout may substitute, as subset-font's
 * noLayoutClosure cuts Chinese, Japanese and Korean.
 */
export function subsetFont(
  hb: Harfbuzz,
  font: Uint8Array,
  text: string,
  plain = false,
): Uint8Array {
  // The memory can grow while subsetting, which detaches a view made
  // before, so a view is made fresh wherever one is used.
  const heap = () => new Uint8Array(hb.memory.buffer);
  const input = hb.hb_subset_input_create_or_fail();
  if (input === 0) {
    throw new Error("HarfBuzz could not make a subset input");
  }
  const buffer = hb.malloc(font.byteLength);
  heap().set(font, buffer);
  const blob = hb.hb_blob_create(
    buffer,
    font.byteLength,
    HB_MEMORY_MODE_WRITABLE,
    0,
    0,
  );
  const face = hb.hb_face_create(blob, 0);
  hb.hb_blob_destroy(blob);
  // Every layout feature, as subset-font keeps by default.
  const features = hb.hb_subset_input_set(
    input,
    HB_SUBSET_SETS_LAYOUT_FEATURE_TAG,
  );
  hb.hb_set_clear(features);
  hb.hb_set_invert(features);
  if (plain) {
    hb.hb_subset_input_set_flags(
      input,
      hb.hb_subset_input_get_flags(input) | HB_SUBSET_FLAGS_NO_LAYOUT_CLOSURE,
    );
  }
  const unicodes = hb.hb_subset_input_unicode_set(input);
  for (const ch of text) {
    hb.hb_set_add(unicodes, ch.codePointAt(0)!);
  }
  let subset: number;
  try {
    subset = hb.hb_subset_or_fail(face, input);
  } finally {
    hb.hb_subset_input_destroy(input);
  }
  if (subset === 0) {
    hb.hb_face_destroy(face);
    hb.free(buffer);
    throw new Error("HarfBuzz could not cut the font");
  }
  const result = hb.hb_face_reference_blob(subset);
  const offset = hb.hb_blob_get_data(result, 0);
  const length = hb.hb_blob_get_length(result);
  const out = heap().slice(offset, offset + length);
  hb.hb_blob_destroy(result);
  hb.hb_face_destroy(subset);
  hb.hb_face_destroy(face);
  hb.free(buffer);
  if (length === 0) {
    throw new Error("HarfBuzz cut the font to nothing");
  }
  return out;
}
