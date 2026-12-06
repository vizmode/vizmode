/**
 * Where a viewer's sign-in on mcp.vizmode.ai came back to, before the
 * viewer moved to the apex. vizmode-mcp now sends its /auth/* here, so
 * a sign-in begun there just before the move lands on this path. The
 * site needs no handoff code (session.ts): the person is signed in
 * already, on this host, so this only goes on to the page they wanted.
 */

import type { APIRoute } from "astro";
import { localPath } from "../../routes.ts";

export const prerender = false;

export const GET: APIRoute = ({ url, redirect }) =>
  redirect(localPath(url.searchParams.get("to"), "/mine"), 302);
