/** The Worker as Cloudflare loads it: its Durable Object and entrypoints. */

export { DirectoryDomain } from "./directory/directory-domain.ts";
export { IssuerDomain } from "./issuer/issuer-domain.ts";
export { PersonDomain } from "./person/person-domain.ts";
export { PromoDomain } from "./promo/promo-domain.ts";
export { AuthRpc, AuthService, AuthService as default } from "./service.ts";
