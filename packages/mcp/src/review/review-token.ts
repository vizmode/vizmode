/**
 * The maintainer's token for the gallery's review (review-api.ts), as
 * checked: nothing here needs a Worker, so the rule is tested alone.
 */

/** The shortest secret taken as one: 32 characters. */
export const MIN_TOKEN = 32;

/**
 * Whether the request carries the maintainer's token: compared as
 * digests, in constant time, so neither its length nor a prefix leaks.
 */
export async function authorized(
  secret: string | undefined,
  header: string | null,
): Promise<boolean> {
  if (secret === undefined || secret.length < MIN_TOKEN) {
    return false;
  }
  const given = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
  if (given === undefined) {
    return false;
  }
  const digest = async (text: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    );
  const [a, b] = await Promise.all([digest(secret), digest(given)]);
  return timingSafeEqual(a, b);
}

/** Workers' constant-time compare, or the same by hand under Node. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (x: Uint8Array, y: Uint8Array) => boolean;
  };
  if (subtle.timingSafeEqual !== undefined) {
    return subtle.timingSafeEqual(a, b);
  }
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}
