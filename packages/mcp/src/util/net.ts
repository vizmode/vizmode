/**
 * The tests' guard against the network. With VIZMODE_NO_NETWORK set,
 * which only the tests set, the Worker's fetch refuses any address
 * that is not this Worker's own, and logs a line the tests look for,
 * so a test that would have reached the network fails even if the code
 * that fetched swallowed the error. It is installed on the first
 * request, since only then does the Worker see its bindings; the
 * engine, rasterizer and compiler isolates have no network at all.
 */

/** What the guard logs, for the tests to find. */
export const NETWORK_REFUSED = "vizmode: network refused in a test:";

let installed = false;

export function guardNetwork(env: {
  readonly VIZMODE_NO_NETWORK?: string | undefined;
}): void {
  if (installed || env.VIZMODE_NO_NETWORK === undefined) {
    return;
  }
  installed = true;
  const inner = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      console.error(`${NETWORK_REFUSED} ${url.origin}${url.pathname}`);
      return Promise.reject(
        new Error(`${NETWORK_REFUSED} ${url.origin}${url.pathname}`),
      );
    }
    return inner(input, init);
  };
}
