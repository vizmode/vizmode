/**
 * The few primitives sign-in needs: random tokens, digests, a
 * comparison that takes the same time however early it differs, and
 * AES-GCM sealing for state that travels through a provider and back.
 */

const encoder = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) {
    s += String.fromCharCode(b);
  }
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Throws on anything that is not base64url. */
export function fromBase64url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) {
    throw new Error("not base64url");
  }
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** A random token of `size` bytes, base64url. */
export function randomToken(size = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(size)));
}

export async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(text)),
  );
}

/** A digest to store in place of a secret, or to send as a challenge. */
export async function digest(text: string): Promise<string> {
  return base64url(await sha256(text));
}

/**
 * Whether two strings are equal, compared by their digests so that the
 * time taken says nothing of where they differ, nor of their lengths.
 */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  return crypto.subtle.timingSafeEqual(x, y);
}

async function aesKey(
  secret: string,
  use: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  if (raw.length !== 32) {
    throw new Error("VIZMODE_AUTH_KEY must be 32 bytes, base64");
  }
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [use]);
}

/**
 * Seals a value with AES-256-GCM, its purpose bound in as additional
 * data so that what was sealed for one use cannot be opened as another
 * (sign-in state as a stand-in code, say): iv and ciphertext, base64url.
 */
export async function seal(
  secret: string,
  purpose: string,
  value: unknown,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(purpose) },
      await aesKey(secret, "encrypt"),
      encoder.encode(JSON.stringify(value)),
    ),
  );
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv, 0);
  out.set(sealed, iv.length);
  return base64url(out);
}

/** The value sealed for `purpose`, or undefined for anything else. */
export async function unseal<T>(
  secret: string,
  purpose: string,
  text: string,
): Promise<T | undefined> {
  try {
    const bytes = fromBase64url(text);
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes.subarray(0, 12),
        additionalData: encoder.encode(purpose),
      },
      await aesKey(secret, "decrypt"),
      bytes.subarray(12),
    );
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    // Tampered, truncated, sealed with another key or for another use:
    // all the same to the caller, which refuses it.
    return undefined;
  }
}

/** The PKCE S256 challenge of a verifier (RFC 7636). */
export function pkceChallenge(verifier: string): Promise<string> {
  return digest(verifier);
}
