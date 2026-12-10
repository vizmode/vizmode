/**
 * Where to report a security problem (RFC 9116), answered by the
 * site's Worker: Wrangler uploads no hidden directory as a static
 * asset, so a file under public/.well-known would never reach the
 * edge. The address is the one the privacy policy and terms give.
 */

import type { APIRoute } from "astro";

export const prerender = false;

const SECURITY_TXT = `Contact: mailto:vizmodeai@gmail.com
Expires: 2027-12-10T00:00:00Z
Preferred-Languages: en
Canonical: https://vizmode.ai/.well-known/security.txt
Policy: https://github.com/vizmode/vizmode/blob/main/SECURITY.md
`;

export const GET: APIRoute = () =>
  new Response(SECURITY_TXT, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=86400",
    },
  });
