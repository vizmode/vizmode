/**
 * A published story's web page, as a visitor downloads it, carrying its
 * license: the license's link and the author's name in its head, where
 * machines look (rel="license"), and the notice in a strip beneath the
 * player, where people do (license.ts). Added as the page streams from
 * the service, so every published page has it, those published before
 * licenses included, and the page review froze is never rewritten.
 *
 * Where each goes: the head's before the page's own <title>, which the
 * export writes near the top (core's storyPage); the strip before the
 * last </body>, after the story's data, at the very end. Only the start
 * and the last few bytes are held, so a page of megabytes passes
 * through without being kept in memory whole. A page with no <title>
 * near its start gets no head's tags, since nothing may go before its
 * doctype, and keeps the strip's rel="license" link; one with no
 * </body> gets the strip at its end, which browsers read the same.
 */

import type { PageLicense } from "./license.ts";
import { licenseFooter, licenseHead } from "./license.ts";

const encoder = new TextEncoder();

/** How far into a page its <title> is looked for. */
const HEAD_LIMIT = 64 * 1024;

/** How much of a page's end is held back to find its last </body> in. */
const TAIL = 4096;

const TITLE = encoder.encode("<title>");
const BODY_END = encoder.encode("</body>");

function indexOf(bytes: Uint8Array, mark: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= bytes.length - mark.length; i++) {
    for (let j = 0; j < mark.length; j++) {
      if (bytes[i + j] !== mark[j]) {
        continue outer;
      }
    }
    return i;
  }
  return -1;
}

function lastIndexOf(bytes: Uint8Array, mark: Uint8Array): number {
  let found = -1;
  for (
    let at = indexOf(bytes, mark);
    at !== -1;
    at = indexOf(bytes, mark, at + 1)
  ) {
    found = at;
  }
  return found;
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (a.length === 0) {
    return b;
  }
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** The page's bytes, with its license's head and strip added as they pass. */
export function licenseStream(
  license: PageLicense,
): TransformStream<Uint8Array, Uint8Array> {
  const head = encoder.encode(`${licenseHead(license)}\n    `);
  const strip = encoder.encode(licenseFooter(license));
  let inHead = true;
  let held: Uint8Array = new Uint8Array(0);
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      let bytes = concat(held, chunk);
      if (inHead) {
        const at = indexOf(bytes, TITLE);
        if (at === -1 && bytes.length < HEAD_LIMIT) {
          held = bytes;
          return;
        }
        if (at !== -1) {
          out.enqueue(bytes.subarray(0, at));
          out.enqueue(head);
          bytes = bytes.subarray(at);
        }
        inHead = false;
      }
      if (bytes.length > TAIL) {
        out.enqueue(bytes.subarray(0, bytes.length - TAIL));
        held = bytes.slice(bytes.length - TAIL);
      } else {
        held = bytes;
      }
    },
    flush(out) {
      let bytes = held;
      const at = inHead ? indexOf(bytes, TITLE) : -1;
      if (at !== -1) {
        out.enqueue(bytes.subarray(0, at));
        out.enqueue(head);
        bytes = bytes.subarray(at);
      }
      const end = lastIndexOf(bytes, BODY_END);
      if (end === -1) {
        out.enqueue(bytes);
        out.enqueue(strip);
      } else {
        out.enqueue(bytes.subarray(0, end));
        out.enqueue(strip);
        out.enqueue(bytes.subarray(end));
      }
    },
  });
}

/**
 * The service's answer for a page to download, carrying its license;
 * anything but a page served whole (a redirect, a refusal) as it was.
 */
export function licensedPage(page: Response, license: PageLicense): Response {
  if (page.status !== 200 || page.body === null) {
    return page;
  }
  const headers = new Headers(page.headers);
  // The bytes change, so their length and tag do too.
  headers.delete("content-length");
  headers.delete("etag");
  return new Response(page.body.pipeThrough(licenseStream(license)), {
    status: page.status,
    statusText: page.statusText,
    headers,
  });
}
