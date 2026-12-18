import type { RenderContext } from "../src/component.ts";

/**
 * What a body plan's render reads of its context at rest: nothing of
 * the scene, so a context that has none of it is enough.
 */
export const AT_REST = new Proxy({} as RenderContext, {
  get: (_t, key) =>
    key === "asset" || key === "image" || key === "nodeInfo"
      ? () => undefined
      : key === "assetNames" || key === "imageNames" || key === "neighbors"
        ? () => []
        : undefined,
});
