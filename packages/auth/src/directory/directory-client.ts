/** Reaching the directory's object from this Worker. */

import type { Env } from "../cloudflare.ts";
import { DIRECTORY } from "./directory.ts";
import type { DirectoryDomain } from "./directory-domain.ts";

export function directory(
  env: Pick<Env, "DirectoryDomain">,
): DurableObjectStub<DirectoryDomain> {
  return env.DirectoryDomain.get(env.DirectoryDomain.idFromName(DIRECTORY));
}

/** The digest the directory finds an account's email by. */
export async function emailHash(email: string): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        `vizmode-member-email\u0000${email.trim().toLowerCase()}`,
      ),
    ),
  );
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
