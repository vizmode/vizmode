/**
 * How a host gets assets (catalog.ts), by name and version: each host
 * says once how an asset reaches it (setAssetLoader), as it does a
 * script's fonts, and an asset asked for before it has come makes the
 * picture wait (PendingError), never draw without it. A version is
 * immutable, so one that has come is kept for the life of the process.
 */

import type { Asset } from "./catalog.ts";
import { PendingError, onRetryFailed } from "./pending.ts";
import { RenderError } from "./render-error.ts";

/**
 * How a host gets an asset's version: undefined for one it has no such
 * version of; a Promise while it fetches one.
 */
export type AssetLoader = (
  name: string,
  version: string,
) => Asset | undefined | Promise<Asset | undefined>;

type AssetState =
  | { readonly asset: Asset }
  | { readonly loading: Promise<unknown> }
  | { readonly missing: true }
  | { readonly failed: string };

let loader: AssetLoader | null = null;
const assets = new Map<string, AssetState>();

/** Says how this host gets assets, and forgets what came before. */
export function setAssetLoader(load: AssetLoader): void {
  loader = load;
  assets.clear();
}

// An asset that failed to come is asked for again at the next real need
// for it, as a font is (Shaper's retryFailed): until then the story
// says it could not be loaded.
onRetryFailed(() => {
  let any = false;
  for (const [key, state] of assets) {
    if ("failed" in state) {
      assets.delete(key);
      any = true;
    }
  }
  return any;
});

function stateOf(name: string, version: string): AssetState {
  const key = `${name}@${version}`;
  let state = assets.get(key);
  if (state !== undefined) {
    return state;
  }
  if (loader === null) {
    state = { failed: "this host has no way to its assets" };
  } else {
    const checked = (asset: Asset | undefined): AssetState =>
      asset === undefined
        ? { missing: true }
        : asset.name !== name
          ? { failed: `it came as "${asset.name}"` }
          : { asset };
    try {
      const got = loader(name, version);
      if (got instanceof Promise) {
        const loading = got.then(
          (asset) => assets.set(key, checked(asset)),
          (err: unknown) =>
            assets.set(key, {
              failed: err instanceof Error ? err.message : String(err),
            }),
        );
        state = { loading };
      } else {
        state = checked(got);
      }
    } catch (err) {
      state = { failed: err instanceof Error ? err.message : String(err) };
    }
  }
  assets.set(key, state);
  return state;
}

/**
 * An asset's version, if it has come; throws PendingError while it
 * comes, and a RenderError, in words naming `what` and `prop`, for one
 * there is no such version of or that failed to come.
 */
export function assetOf(
  name: string,
  version: string,
  what: string,
  prop: string,
): Asset {
  const state = stateOf(name, version);
  if ("asset" in state) {
    return state.asset;
  }
  if ("loading" in state) {
    throw new PendingError(state.loading, what);
  }
  if ("missing" in state) {
    throw new RenderError(`${what} could not be found`, prop);
  }
  throw new RenderError(`${what} could not be loaded: ${state.failed}`, prop);
}

/**
 * Starts loading an asset's version ahead of the picture that draws it,
 * as a story that names it is read; settles once it has come or failed.
 */
export function preloadAsset(name: string, version: string): Promise<void> {
  const state = stateOf(name, version);
  return "loading" in state
    ? state.loading.then(() => undefined)
    : Promise.resolve();
}
