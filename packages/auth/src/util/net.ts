/**
 * The tests' guard against the network, as vizmode-mcp has one. With
 * VIZMODE_NO_NETWORK set, which only the tests set, the Worker's fetch
 * answers the URLs the tests list as fixtures (a client's metadata
 * document, say, by its URL; or a fake of Stripe's API, by method and
 * URL, as "POST https://api.stripe.com/v1/customers") and refuses
 * everything else, logging a line the tests look for, so a test that
 * would have reached the network fails even if the code that fetched
 * swallowed the error.
 */

export const NETWORK_REFUSED = "vizmode: network refused in a test:";

let installed = false;

export function guardNetwork(env: {
  readonly VIZMODE_NO_NETWORK?: string | undefined;
  readonly VIZMODE_TEST_FIXTURES?: string | undefined;
}): void {
  if (installed || env.VIZMODE_NO_NETWORK === undefined) {
    return;
  }
  installed = true;
  const fixtures = new Map<string, string>(
    Object.entries(
      JSON.parse(env.VIZMODE_TEST_FIXTURES ?? "{}") as Record<string, string>,
    ),
  );
  globalThis.fetch = (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    const method = init?.method ?? "GET";
    const body =
      method === "GET"
        ? fixtures.get(url.toString())
        : fixtures.get(`${method} ${url.toString()}`);
    if (body !== undefined) {
      return Promise.resolve(
        new Response(body, {
          headers: {
            "content-type": "application/json",
            "cache-control": "no-store",
          },
        }),
      );
    }
    console.error(`${NETWORK_REFUSED} ${url.origin}${url.pathname}`);
    return Promise.reject(
      new Error(`${NETWORK_REFUSED} ${url.origin}${url.pathname}`),
    );
  };
}
