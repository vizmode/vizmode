/** Who an account signs in as. */

/**
 * The person an account signs in as: a digest of the provider and its
 * subject, so the same account is always the same person and the id
 * reveals neither. The same email at two providers is two people until
 * accounts can be linked on purpose: linking by email alone would let
 * whoever controls an address at one provider into the other's studio.
 */
export async function personIdOf(
  provider: string,
  subject: string,
): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        `vizmode-person\u0000${provider}\u0000${subject}`,
      ),
    ),
  );
  return [...bytes.subarray(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
