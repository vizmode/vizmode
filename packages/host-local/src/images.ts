/**
 * Fetching pictures a beat names by URL, on this machine.
 *
 * Claude chooses the address, so the fetch must not become a way into
 * the person's own network: only https is fetched, every address a
 * name resolves to must be public, and the check is made in the lookup
 * the connection itself uses, so a name that answers differently the
 * second time (DNS rebinding) is caught where it connects. Redirects
 * are followed a few times, each checked the same way. The body stops
 * at the most a picture may be, and the server must call it an image;
 * the session then checks the bytes themselves (core images.ts).
 */

import dns from "node:dns";
import https from "node:https";
import net from "node:net";
import type { ImageFetcher } from "@vizmode/core";
import { MAX_IMAGE_BYTES } from "@vizmode/core";

/** Redirects followed before giving up. */
const REDIRECTS = 3;

/** How long a fetch may take in all, in milliseconds. */
const TIMEOUT = 15_000;

/**
 * Whether an address is on the public internet: not this machine, not
 * a private or link-local network, not shared, documentation, multicast
 * or reserved space. IPv4 inside IPv6 (mapped, or NAT64) is judged as
 * the IPv4 address it carries.
 */
export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number) as [number, number, number];
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (!net.isIPv6(ip)) {
    return false;
  }
  const words = expand(ip);
  if (words === null) {
    return false;
  }
  const v4 = (hi: number, lo: number) =>
    `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  // ::ffff:a.b.c.d and 64:ff9b::a.b.c.d carry an IPv4 address.
  if (words.slice(0, 5).every((w) => w === 0) && words[5] === 0xffff) {
    return isPublicAddress(v4(words[6]!, words[7]!));
  }
  if (
    words[0] === 0x64 &&
    words[1] === 0xff9b &&
    words.slice(2, 6).every((w) => w === 0)
  ) {
    return isPublicAddress(v4(words[6]!, words[7]!));
  }
  const first = words[0]!;
  return !(
    words.every((w) => w === 0) ||
    (words.slice(0, 7).every((w) => w === 0) && words[7] === 1) ||
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xff00) === 0xff00 ||
    (first === 0x2001 && words[1] === 0x0db8) ||
    (first === 0x0100 && words.slice(1, 4).every((w) => w === 0))
  );
}

/** An IPv6 address as its eight 16-bit words, its IPv4 tail included. */
function expand(ip: string): number[] | null {
  let text = ip.split("%")[0]!;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail !== null) {
    const [a, b, c, d] = tail[1]!.split(".").map(Number) as [
      number,
      number,
      number,
      number,
    ];
    text = `${text.slice(0, -tail[1]!.length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, rest] = text.split("::") as [string, string | undefined];
  const parse = (s: string) =>
    s === "" ? [] : s.split(":").map((w) => parseInt(w, 16));
  const h = parse(head);
  const r = rest === undefined ? [] : parse(rest);
  const fill = 8 - h.length - r.length;
  if (fill < 0 || (rest === undefined && fill !== 0)) {
    return null;
  }
  const out = [...h, ...Array<number>(fill).fill(0), ...r];
  return out.every((w) => Number.isInteger(w) && w >= 0 && w <= 0xffff)
    ? out
    : null;
}

/**
 * The lookup a connection makes, refusing a name with any address
 * that is not public: one bad answer among good ones could be the one
 * a later connection gets.
 */
function publicLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | dns.LookupAddress[],
    family?: number,
  ) => void,
): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err !== null) {
      callback(err, "");
      return;
    }
    const bad = addresses.find((a) => !isPublicAddress(a.address));
    if (bad !== undefined) {
      callback(
        Object.assign(
          new Error(
            `${hostname} is a private address (${bad.address}), which is not fetched`,
          ),
          {
            code: "EPRIVATE",
          },
        ),
        "",
      );
      return;
    }
    if (options.all === true) {
      callback(null, addresses);
    } else {
      callback(null, addresses[0]!.address, addresses[0]!.family);
    }
  });
}

/**
 * A response's body, whole, by the deadline and within a picture's
 * size: a server that drips bytes slowly is cut off at the deadline, as
 * one that answers slowly is, rather than holding the call for as long
 * as it likes (the socket's own timeout counts only silence).
 */
export function readBounded(
  body: NodeJS.ReadableStream & { destroy(): void },
  deadline: number,
  most: number = MAX_IMAGE_BYTES,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let done = false;
    const settle = (err: Error | null) => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      if (err === null) {
        resolve(new Uint8Array(Buffer.concat(chunks)));
      } else {
        body.destroy();
        reject(err);
      }
    };
    const timer = setTimeout(
      () => settle(new Error("it took too long to arrive")),
      Math.max(1, deadline - Date.now()),
    );
    body.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > most) {
        settle(new Error(`it is more than the ${most} bytes a picture may be`));
        return;
      }
      chunks.push(chunk);
    });
    body.on("end", () => settle(null));
    body.on("error", (err: Error) => settle(err));
  });
}

/** Fetches pictures from public https addresses. */
export class WebImages implements ImageFetcher {
  async fetch(url: string): Promise<Uint8Array> {
    let at: URL;
    try {
      at = new URL(url);
    } catch {
      throw new Error(`"${url}" is not an address`);
    }
    const deadline = Date.now() + TIMEOUT;
    for (let hop = 0; hop <= REDIRECTS; hop++) {
      const got = await this.#get(at, deadline);
      if (got.redirect === undefined) {
        return got.bytes!;
      }
      at = new URL(got.redirect, at);
    }
    throw new Error(`it redirects more than ${REDIRECTS} times`);
  }

  #get(
    url: URL,
    deadline: number,
  ): Promise<{ bytes?: Uint8Array; redirect?: string }> {
    if (url.protocol !== "https:") {
      return Promise.reject(
        new Error(
          `only https addresses are fetched, not ${url.protocol.replace(":", "")}`,
        ),
      );
    }
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // A literal address is never looked up, so it is checked here.
    if (net.isIP(host) !== 0 && !isPublicAddress(host)) {
      return Promise.reject(
        new Error(`${host} is a private address, which is not fetched`),
      );
    }
    return new Promise((resolve, reject) => {
      const req = https.get(
        url,
        {
          lookup: publicLookup,
          timeout: Math.max(1, deadline - Date.now()),
          headers: {
            accept: "image/png, image/jpeg, image/gif, image/webp",
            "user-agent": "VizMode",
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (
            status >= 300 &&
            status < 400 &&
            res.headers.location !== undefined
          ) {
            res.resume();
            resolve({ redirect: res.headers.location });
            return;
          }
          if (status !== 200) {
            res.resume();
            reject(new Error(`the server answered ${status}`));
            return;
          }
          const type = (res.headers["content-type"] ?? "")
            .split(";")[0]!
            .trim()
            .toLowerCase();
          if (!type.startsWith("image/")) {
            res.resume();
            reject(
              new Error(
                `the server calls it ${type === "" ? "nothing" : type}, not a picture; give the address of the image itself`,
              ),
            );
            return;
          }
          const length = Number(res.headers["content-length"] ?? 0);
          if (length > MAX_IMAGE_BYTES) {
            res.destroy();
            reject(
              new Error(`it is ${length} bytes, more than a picture may be`),
            );
            return;
          }
          readBounded(res, deadline).then(
            (bytes) => resolve({ bytes }),
            (err: unknown) => {
              req.destroy();
              reject(err instanceof Error ? err : new Error(String(err)));
            },
          );
        },
      );
      req.on("timeout", () =>
        req.destroy(new Error("it took too long to answer")),
      );
      req.on("error", (err: NodeJS.ErrnoException) =>
        reject(
          err.code === "EPRIVATE"
            ? err
            : new Error(`it could not be reached: ${err.message}`),
        ),
      );
    });
  }
}
