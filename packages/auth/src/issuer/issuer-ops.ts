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
