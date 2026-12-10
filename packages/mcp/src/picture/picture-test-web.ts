/**
 * The web as the tests' pictures see it, made in the Worker, since the
 * tests' network guard lets no request off the machine: taken only with
 * the test fault `test-web` (util/test-faults.ts), which no deployed
 * Worker has. Free of the Worker's bindings, so the tests read its
 * constants too.
 */

/** What the test web logs for every address it is asked for. */
export const TEST_WEB_ASKED = "vizmode test web:";

/** A 4 by 3 red PNG, which the test web serves as /dot.png. */
export const TEST_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGO4Y6MBRww4OQAtJg8B98vfNQAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

/**
 * The test web's fetch: every host answers by path alone, and each
 * address asked for is logged, so a test can see that one was never
 * reached. `picture-ms:N` sets the fetcher's deadline.
 *
 * - /dot.png: TEST_PNG; /to-dot.png: a redirect to it;
 * - /drawing.svg: an SVG; /page.html: a web page;
 * - /wide.png: a PNG header 10,000 pixels wide;
 * - /huge.png: 9 MB; /endless.png: never ends, saying no length;
 * - /to-http.png, /to-own.png, /loop.png: redirects to http, to
 *   VizMode's own host, and to itself;
 * - /slow.png: answers only when its deadline cuts it off;
 * - anything else: 404.
 */
export function testWeb(url: string, init: RequestInit): Promise<Response> {
  console.log(`${TEST_WEB_ASKED} ${url}`);
  const path = new URL(url).pathname;
  const png = (body: BodyInit, headers: Record<string, string> = {}) =>
    new Response(body, {
      headers: { "content-type": "image/png", ...headers },
    });
  const to = (location: string) =>
    new Response(null, { status: 302, headers: { location } });
  switch (path) {
    case "/dot.png":
      return Promise.resolve(png(TEST_PNG.slice()));
    case "/to-dot.png":
      return Promise.resolve(to("/dot.png"));
    case "/drawing.svg":
      return Promise.resolve(
        new Response(
          '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
          { headers: { "content-type": "image/svg+xml" } },
        ),
      );
    case "/page.html":
      return Promise.resolve(
        new Response("<!doctype html><p>hello</p>", {
          headers: { "content-type": "text/html" },
        }),
      );
    case "/wide.png": {
      const wide = TEST_PNG.slice();
      new DataView(wide.buffer).setUint32(16, 10_000);
      return Promise.resolve(png(wide));
    }
    case "/huge.png": {
      const huge = new Uint8Array(9 * 1024 * 1024);
      huge.set(TEST_PNG);
      return Promise.resolve(png(huge));
    }
    case "/endless.png": {
      const piece = new Uint8Array(1024 * 1024);
      piece.set(TEST_PNG);
      return Promise.resolve(
        png(
          new ReadableStream<Uint8Array>({
            pull: (c) => c.enqueue(piece.slice()),
          }),
        ),
      );
    }
    case "/to-http.png":
      return Promise.resolve(to(url.replace(/^https:/, "http:")));
    case "/to-own.png":
      return Promise.resolve(to("https://mcp.vizmode.ai/dot.png"));
    case "/loop.png":
      return Promise.resolve(to("/loop.png"));
    case "/slow.png":
      return new Promise((_, reject) => {
        const signal = init.signal;
        signal?.addEventListener("abort", () =>
          reject(
            signal.reason instanceof Error
              ? signal.reason
              : new Error("aborted"),
          ),
        );
      });
    default:
      return Promise.resolve(new Response("not here", { status: 404 }));
  }
}
