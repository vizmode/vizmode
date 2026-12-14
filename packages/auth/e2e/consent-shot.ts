/**
 * The consent page as vizmode-auth renders it when Claude on the web
 * connects for someone signed in with Google, printed as JSON (its
 * status, headers and HTML) for the docs' screenshot of it
 * (packages/mcp/scripts/docs-shots/shots.ts). Claude's name and domain
 * come from its client metadata document, which a stack on this
 * computer cannot fetch, so the page is rendered here, as the page
 * tests render theirs.
 *
 *   node packages/auth/e2e/consent-shot.ts
 */

import { consentPage } from "../src/authorize/consent.ts";

const scopes = ["explainers", "offline_access"];
const page = consentPage({
  details: {
    clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata",
    clientName: "Claude",
    clientDomain: "claude.ai",
    redirectUri: "https://claude.ai/api/mcp/auth_callback",
    redirectHost: "claude.ai",
    redirectIsLoopback: false,
    scope: scopes,
  },
  handle: "docs-shot",
  headers: new Headers(),
  person: {
    personId: "0".repeat(32),
    provider: "google",
    subject: "1",
    email: "sam@example.com",
    name: "Sam Rivera",
    createdAt: 0,
    signedInAt: 0,
  },
  scopes,
  returnTo: "http://localhost:8788/authorize",
});
process.stdout.write(
  JSON.stringify({
    status: page.status,
    headers: Object.fromEntries(page.headers),
    body: await page.text(),
  }),
);
