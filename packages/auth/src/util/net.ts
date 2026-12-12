/**
 * The tests' guard against the network, as vizmode-mcp has one. With
 * VIZMODE_NO_NETWORK set, which only the tests set, the Worker's fetch
 * answers the URLs the tests list as fixtures (a client's metadata
 * document, say, by its URL; or a fake of Stripe's API, by method and
 * URL, as "POST https://api.stripe.com/v1/customers") and refuses
 * everything else, logging a line the tests look for, so a test that
 * would have reached the network fails even if the code that fetched
 * swallowed the error.
 *
 * Fixtures are VIZMODE_TEST_FIXTURES, and any a test adds once the
 * stack runs, through TEST_FIXTURES_PATH: an object Stripe's API is to
 * answer with something only known then, as a promo code's use, made
 * at random, in a Checkout Session's metadata.
 */

export const NETWORK_REFUSED = "vizmode: network refused in a test:";

/**
 * Where a test adds fixtures: `POST` a JSON object of them. It exists
 * only with VIZMODE_NO_NETWORK set and a loopback http issuer, as the
 * tests run this Worker; production's routes never send it here.
 */
export const TEST_FIXTURES_PATH = "/test/fixtures";

interface GuardEnv {
  readonly VIZMODE_NO_NETWORK?: string | undefined;
  readonly VIZMODE_TEST_FIXTURES?: string | undefined;
}

let installed = false;
const fixtures = new Map<string, string>();

export function guardNetwork(env: GuardEnv): void {
  if (installed || env.VIZMODE_NO_NETWORK === undefined) {
    return;
  }
  installed = true;
  for (const [k, v] of Object.entries(
    JSON.parse(env.VIZMODE_TEST_FIXTURES ?? "{}") as Record<string, string>,
  )) {
    fixtures.set(k, v);
  }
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

/**
 * Adds the fixtures a test posts to TEST_FIXTURES_PATH, or answers 404
 * as any path that is not one, unless this is the tests' Worker.
 */
export async function handleTestFixtures(
  request: Request,
  env: GuardEnv & { readonly VIZMODE_ISSUER: string },
): Promise<Response> {
  const issuer = new URL(env.VIZMODE_ISSUER);
  if (
    env.VIZMODE_NO_NETWORK === undefined ||
    issuer.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(issuer.hostname) ||
    request.method !== "POST"
  ) {
    return new Response("not found", { status: 404 });
  }
  guardNetwork(env);
  const added = await request.json<Record<string, unknown>>();
  for (const [k, v] of Object.entries(added)) {
    if (typeof v === "string") {
      fixtures.set(k, v);
    }
  }
  return new Response(null, { status: 204 });
}
