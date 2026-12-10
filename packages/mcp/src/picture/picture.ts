/**
 * Pictures a beat gives by https address, fetched by a story's object
 * on the hosted service: which addresses it reaches, and its bounds.
 *
 * The model chooses the address, so the fetch must reach no more than
 * any visitor's browser could. A Worker's fetch leaves from
 * Cloudflare's edge onto the public internet: it has no route into a
 * private network without a binding (VPC, Tunnel), refuses
 * Cloudflare's own addresses (error 1024), and answers a bare IP
 * address with 1003. What it can reach that a visitor could not is
 * this service's own zone: a fetch to a Custom Domain on the same zone
 * is a subrequest that skips the zone's WAF rules, so vizmode.ai and
 * its hosts are refused by name, whatever an address or a redirect
 * says. Addresses are refused before any is fetched, again at every
 * redirect, and the resolver is never asked about a name that cannot
 * be public: an IP literal, a single label, or a reserved name.
 */

/** Redirects followed before giving up, as the local fetcher does. */
export const REDIRECTS = 3;

/**
 * How long a fetch may take, redirects and body included, in ms. A
 * picture on a CDN arrives in well under a second; the deadline
 * bounds how long one call holds the story.
 */
export const TIMEOUT_MS = 10_000;

/** The zone this service is served from, refused by name. */
export const OWN_ZONE = "vizmode.ai";

/**
 * Names that are never public: special-use and private-use names
 * (RFC 6761, 6762, 7686, 8375, 9476), and suffixes used inside
 * networks by custom.
 */
const PRIVATE_SUFFIXES: readonly string[] = [
  "localhost",
  "local",
  "internal",
  "intranet",
  "private",
  "corp",
  "home",
  "lan",
  "home.arpa",
  "arpa",
  "test",
  "example",
  "invalid",
  "onion",
  "alt",
];

/** Whether `name` is `zone` or a name under it. */
function under(name: string, zone: string): boolean {
  return name === zone || name.endsWith(`.${zone}`);
}

/**
 * Why an address is not fetched, in words for the model, or null if it
 * may be. `own` names the hosts this service runs on, besides its zone.
 */
export function addressRefusal(
  url: URL,
  own: readonly string[],
): string | null {
  if (url.protocol !== "https:") {
    return `only https addresses are fetched, not ${url.protocol.replace(":", "")}`;
  }
  if (url.username !== "" || url.password !== "") {
    return "an address with a name or password in it is not fetched";
  }
  if (url.port !== "") {
    return `only the standard https port is fetched, not :${url.port}`;
  }
  // The URL parser has written any IPv4 form (hex, octal, one number)
  // as four decimals, and IPv6 in brackets.
  const name = url.hostname.toLowerCase().replace(/\.$/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name) || name.startsWith("[")) {
    return `${name} is an IP address, which is not fetched; give the picture's address by name`;
  }
  if (!name.includes(".")) {
    return `${name} is not a public host`;
  }
  if (PRIVATE_SUFFIXES.some((s) => under(name, s))) {
    return `${name} is a private or reserved name, not a public host`;
  }
  if ([OWN_ZONE, ...own].some((h) => under(name, h.toLowerCase()))) {
    return `${name} is VizMode's own, which is not fetched; give the address where the picture itself is published`;
  }
  return null;
}

/** The hosts of this service's own origins, as Env names them. */
export function ownHosts(
  origins: readonly (string | undefined)[],
): readonly string[] {
  const hosts: string[] = [];
  for (const o of origins) {
    try {
      if (o !== undefined && o !== "") {
        hosts.push(new URL(o).hostname);
      }
    } catch {
      // Not an origin: nothing to add.
    }
  }
  return hosts;
}
