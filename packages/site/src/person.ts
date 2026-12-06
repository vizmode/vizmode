/**
 * The header that names the signed-in person to vizmode-mcp's ViewerRpc
 * (its PERSON_HEADER). Only the site sets it, from vizmode-auth's
 * session; one arriving from a browser is always dropped (viewer.ts).
 */
export const PERSON_HEADER = "x-vizmode-person";
