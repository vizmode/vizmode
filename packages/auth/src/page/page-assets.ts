/**
 * The files sign-in's pages load, served by this Worker under
 * /signin/assets/, a path production already routes here, so the
 * pages need nothing from another origin:
 *
 *   inter-400, inter-600         the brand's text faces, cut to Latin
 *   inter-display-600            its headline face (brand/fonts)
 *   google-sans-500              Google's button face, cut to its words
 *   google-g.svg                 Google's "G"
 *   favicon.svg                  the brand's 16 px drawing
 *
 * scripts/fonts.ts cuts the fonts into assets/fonts/, beside their
 * licenses. The "G" is Google's own, from the bundle its branding
 * guidelines link (developers.google.com/static/identity/images/
 * signin-assets.zip, "Android + Web/SVG/Light", the square button with
 * no text), with the button's fill and stroke taken away and its view
 * box cropped to the 20 px logo; nothing of the logo is changed.
 */

import favicon from "../../../../brand/kit/favicon/favicon.svg";
import interDisplay600 from "../../../../brand/fonts/InterDisplay-SemiBold.woff2";
import googleSans500 from "../../assets/fonts/google-sans-500.woff2";
import inter400 from "../../assets/fonts/inter-400.woff2";
import inter600 from "../../assets/fonts/inter-600.woff2";
import googleG from "../../assets/google-g.svg";

const PREFIX = "/signin/assets/";

const FILES: Readonly<
  Record<string, { readonly body: ArrayBuffer | string; readonly type: string }>
> = {
  "inter-400.woff2": { body: inter400, type: "font/woff2" },
  "inter-600.woff2": { body: inter600, type: "font/woff2" },
  "inter-display-600.woff2": { body: interDisplay600, type: "font/woff2" },
  "google-sans-500.woff2": { body: googleSans500, type: "font/woff2" },
  "google-g.svg": { body: googleG, type: "image/svg+xml" },
  "favicon.svg": { body: favicon, type: "image/svg+xml" },
};

/** Whether a path is one of these files' (served or not). */
export function isAsset(pathname: string): boolean {
  return pathname.startsWith(PREFIX);
}

export function serveAsset(request: Request, pathname: string): Response {
  const file = FILES[pathname.slice(PREFIX.length)];
  if (file === undefined) {
    return new Response("Not found", { status: 404 });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { allow: "GET, HEAD" },
    });
  }
  return new Response(request.method === "HEAD" ? null : file.body, {
    headers: {
      "content-type": file.type,
      // A day: the files change rarely, and their names stay put.
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
      // An SVG opened on its own is a document: it may draw, not run.
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    },
  });
}
