/**
 * The one module of the Workers runtime the site imports, declared by
 * hand (env.ts says why), as untyped as it is: env.ts gives it its type.
 */
declare module "cloudflare:workers" {
  export const env: unknown;
}
