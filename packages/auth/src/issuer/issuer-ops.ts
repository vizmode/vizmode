/**
 * The maintainer's registry of issuers: an organization's own identity
 * provider, trusted only once registered here, and optionally a Claude
 * issuer, to name its organization or require the tenant id its admin
 * entered. The issuer's own object holds the registration that counts
 * (issuer-domain.ts); the directory lists them all.
 *
 * Registered before listed, and unlisted after unregistered, so a run
 * that stops part way leaves the listing showing at least everything
 * trusted, and the maintainer can run it again.
 */

import type { Env } from "../cloudflare.ts";
import { directory } from "../directory/directory-client.ts";
import { person } from "../person/person-client.ts";
import { HttpError } from "../util/http.ts";
import type * as Issuer from "./issuer.ts";
import { issuerProblem } from "./issuer.ts";
import { issuer } from "./issuer-client.ts";

/** What the maintainer sends to register an issuer. */
export interface Registering {
  readonly issuer: string;
  readonly name: string;
  readonly tenant?: string | null;
}

const MAX_NAME = 200;
const MAX_TENANT = 200;

export async function register(
  env: Env,
  input: Registering,
): Promise<Issuer.Val> {
  if (typeof input?.issuer !== "string") {
    throw new HttpError(400, "issuer: the issuer URL its assertions name");
  }
  const problem = issuerProblem(input.issuer);
  if (problem !== undefined) {
    throw new HttpError(400, problem);
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name === "" || name.length > MAX_NAME) {
    throw new HttpError(
      400,
      `name: the organization's name, 1 to ${MAX_NAME} characters`,
    );
  }
  const tenant = input.tenant ?? null;
  if (
    tenant !== null &&
    (typeof tenant !== "string" || tenant === "" || tenant.length > MAX_TENANT)
  ) {
    throw new HttpError(
      400,
      `tenant: the tenant id as the admin entered it, 1 to ${MAX_TENANT} characters`,
    );
  }
  const def: Issuer.Def = { issuer: input.issuer, name, tenant };
  const val = await issuer(env, def).register(def);
  await directory(env).list(val);
  console.log(`vizmode-auth: registered the issuer ${val.issuer}`);
  return val;
}

export async function remove(env: Env, ref: Issuer.Ref): Promise<boolean> {
  if (
    typeof ref?.issuer !== "string" ||
    issuerProblem(ref.issuer) !== undefined
  ) {
    throw new HttpError(400, "issuer: the issuer URL, exactly as registered");
  }
  const removed = await issuer(env, ref).unregister(ref.issuer);
  const unlisted = await directory(env).unlist({ issuer: ref.issuer });
  if (removed) {
    console.log(`vizmode-auth: removed the issuer ${ref.issuer}`);
  }
  return removed || unlisted;
}

export async function list(env: Env): Promise<Issuer.Val[]> {
  return directory(env).listings();
}

/** An issuer URL the maintainer named, checked, or a 400 saying what is wrong. */
function named(iss: unknown): string {
  if (typeof iss !== "string" || issuerProblem(iss) !== undefined) {
    throw new HttpError(
      400,
      "issuer: the issuer URL, exactly as its assertions name it",
    );
  }
  return iss;
}

/** What the maintainer has done about an issuer, and its registration. */
export interface Standing {
  readonly issuer: string;
  readonly registered: Issuer.Val | null;
  readonly standing: Issuer.Standing | null;
}

export async function standing(env: Env, iss: unknown): Promise<Standing> {
  const ref = { issuer: named(iss) };
  const stub = issuer(env, ref);
  return {
    issuer: ref.issuer,
    registered: await stub.registration(ref.issuer),
    standing: await stub.standing(ref.issuer),
  };
}

/**
 * Blocks an issuer, so its assertions are refused (access_denied) and
 * its members' links make no session, and ends every session its
 * members hold on the site; or, with `blocked` false, trusts it again.
 * Blocked first, then the sessions ended, so a run that stops part way
 * leaves the block standing, and running it again ends the rest.
 */
export async function block(
  env: Env,
  iss: unknown,
  blocked: boolean,
): Promise<{ readonly standing: Issuer.Standing; readonly ended: number }> {
  const ref = { issuer: named(iss) };
  const now = await issuer(env, ref).block(ref.issuer, blocked);
  let ended = 0;
  if (blocked) {
    let after = "";
    while (true) {
      const page = await directory(env).membersOf(ref.issuer, after);
      if (page.length === 0) {
        break;
      }
      for (const m of page) {
        ended += await person(env, m).endSessions(m.personId);
      }
      after = page.at(-1)!.personId;
    }
  }
  console.log(
    `vizmode-auth: ${blocked ? "blocked" : "unblocked"} the issuer ${ref.issuer}`,
  );
  return { standing: now, ended };
}

/** The longest note of whom a proof code went to. */
const MAX_CONTACT = 200;

/**
 * A code for whoever asks to administer an organization's connection
 * to prove it by (issuer.ts's Standing): the maintainer gives it to
 * them, they enter it as the Tenant ID in Claude's auto-connect setup,
 * and the issuer's next assertion that carries it proves them.
 */
export async function prove(
  env: Env,
  iss: unknown,
  contact: unknown,
): Promise<Issuer.Standing> {
  const ref = { issuer: named(iss) };
  const who = typeof contact === "string" ? contact.trim() : "";
  if (who === "" || who.length > MAX_CONTACT) {
    throw new HttpError(
      400,
      `contact: whom the code is for, 1 to ${MAX_CONTACT} characters`,
    );
  }
  return issuer(env, ref).beginProof(ref.issuer, who);
}

/** One of an organization's accounts, as its proven admin may see it. */
export interface MemberAccount {
  readonly personId: string;
  /** The address Claude vouched for; "" where an identity provider sent none. */
  readonly email: string;
  readonly createdAt: number;
  /** When an assertion last vouched for it: its last use through Claude. */
  readonly lastUsedAt: number;
}

/**
 * Every account an issuer's assertions made, with its email and when
 * it was made and last used, for the maintainer to give the
 * organization's admin once they have proved it (prove). Accounts the
 * directory lists but whose person is gone are left out.
 */
export async function members(
  env: Env,
  iss: unknown,
): Promise<MemberAccount[]> {
  const ref = { issuer: named(iss) };
  const out: MemberAccount[] = [];
  let after = "";
  while (true) {
    const page = await directory(env).membersOf(ref.issuer, after);
    if (page.length === 0) {
      break;
    }
    for (const m of page) {
      const found = await person(env, m).member(m.personId);
      if (found !== null) {
        out.push({
          personId: found.personId,
          email: found.email,
          createdAt: found.createdAt,
          lastUsedAt: found.signedInAt,
        });
      }
    }
    after = page.at(-1)!.personId;
  }
  return out;
}
