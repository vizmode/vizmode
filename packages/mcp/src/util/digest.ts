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
