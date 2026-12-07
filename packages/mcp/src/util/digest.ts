/** A digest of text, as hex: the first 16 bytes of its SHA-256. */
export async function digestOf(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(bytes).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * A value as JSON with every object's keys in order, so the same value
 * reads the same however it was built or parsed: what a digest of a
 * value, or a comparison of two, is taken over. Undefined properties
 * are left out, as JSON.stringify leaves them.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v === null || typeof v !== "object" || Array.isArray(v)
      ? v
      : Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        ),
  );
}
