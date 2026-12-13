/**
 * The ledger's SHA-256, in a module of its own with nothing of the
 * Workers runtime in it: the ledger's code is also checked and run
 * under Node, by vizmode-mcp's scripts and tests, where the rest of
 * util/crypto.ts (AES-GCM keys, WebCrypto's timingSafeEqual) is not
 * there.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * The SHA-256 of some text, in hex, synchronously, by @noble/hashes (an
 * audited pure-JavaScript implementation): for a ledger entry hashed in
 * the same run that appends it. WebCrypto's digest is asynchronous, and
 * an await there would let another request into the Durable Object
 * between reading the last entry and writing the next (credits/
 * credits-chain.ts).
 */
export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}
