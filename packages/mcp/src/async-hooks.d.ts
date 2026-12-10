/**
 * The one Node module the Worker uses, which workerd gives it under
 * the `nodejs_als` flag (wrangler.jsonc): AsyncLocalStorage, which
 * story-unvoiced.ts carries an unvoiced request's mark in. Only what
 * it uses is declared; the tests, which load @types/node, see Node's.
 */
declare module "node:async_hooks" {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, work: () => R): R;
    getStore(): T | undefined;
  }
}
