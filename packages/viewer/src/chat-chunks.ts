/**
 * How the view in Claude gets the player's chunks, its fonts and
 * MathJax (chunks/loader.ts), which it no longer carries inside itself:
 * the page a host relays to the device is a third of the size, and a
 * story with no formula never loads MathJax at all.
 *
 * Two ways, tried in order:
 *
 * - **From the site,** where the hosted service names one in the page
 *   (share.ts's SITE_META) and declares its origin in the resource's
 *   `connectDomains`: the site serves every chunk of the last 30 days,
 *   compressed and kept by the device for good, since a chunk's name is
 *   its digest (packages/site's scripts/chunks.ts).
 * - **Through the host,** as the view gets everything else: the hidden
 *   tool scene_view_chunk, in pieces small enough for any host to
 *   relay, gzipped. A local server's view has only this way, since
 *   Claude Desktop lets it reach no server; so does a view whose host
 *   refused the site, or where the site failed.
 *
 * Either way the loader checks the bytes against the digest in the
 * chunk's name, and a chunk that fails is tried again a little later.
 */

import type { App } from "@modelcontextprotocol/ext-apps";
import type { ChunkGetter } from "./chunks/loader.ts";
import { isChunk } from "./chunks/parts.ts";
import { CHUNK_PATH } from "./relay.ts";

/** The hidden tool that hands out a chunk in pieces (core's tools.ts). */
export const CHUNK_TOOL = "scene_view_chunk";

/** How many pieces of a chunk are asked for at once. */
const AT_ONCE = 4;

/** How long a fetch from the site may take before the host is asked instead. */
const FETCH_FOR = 30_000;

/**
 * The view's way to its chunks: from `site` while that works, else
 * through the host. `note` hears how each chunk came, and how long it
 * took, for the server's log.
 */
export function chatChunks(
  app: App,
  site: string | null,
  note: (line: string) => void,
): ChunkGetter {
  let direct = site !== null && siteAllowed(app, site);
  return async (file) => {
    const start = performance.now();
    const took = () => `${Math.round(performance.now() - start)} ms`;
    if (direct && site !== null) {
      try {
        const bytes = await fromSite(site, file);
        if (!(await isChunk(file, bytes))) {
          throw new Error("it arrived damaged");
        }
        note(`chunk ${file} from the site in ${took()}`);
        return bytes;
      } catch (error) {
        // The host's policy refused the site, or the site failed: the
        // host's way serves the rest of this view's chunks.
        direct = false;
        note(
          `chunk ${file}: the site did not serve it (${messageOf(error)}); asking through the host`,
        );
      }
    }
    const bytes = await throughHost(app, file);
    note(`chunk ${file} through the host in ${took()}`);
    return bytes;
  };
}

/**
 * Whether the host may let the view reach the site: unless it reports
 * the origins it allows and the site is not among them, it may.
 */
function siteAllowed(app: App, site: string): boolean {
  const allowed = app.getHostCapabilities()?.sandbox?.csp?.connectDomains;
  return allowed === undefined || allowed.includes(new URL(site).origin);
}

async function fromSite(site: string, file: string): Promise<ArrayBuffer> {
  const res = await fetch(new URL(`${CHUNK_PATH}${file}`, site), {
    priority: "high",
    signal: AbortSignal.timeout(FETCH_FOR),
  });
  if (!res.ok) {
    throw new Error(`${res.status}`);
  }
  return res.arrayBuffer();
}

/** One piece of a chunk, as scene_view_chunk answers. */
interface Piece {
  readonly size: number;
  readonly bytes: Uint8Array;
}

/**
 * A chunk through the host, in the pieces the server hands out: the
 * first says how many there are, and the rest are asked for a few at a
 * time. Gzipped where the view can undo it, which a browser of the
 * last few years can.
 */
async function throughHost(app: App, file: string): Promise<ArrayBuffer> {
  const gzip = typeof DecompressionStream === "function";
  const piece = async (offset: number): Promise<Piece> => {
    const r = await app.callServerTool({
      name: CHUNK_TOOL,
      arguments: { file, offset, encoding: gzip ? "gzip" : "identity" },
    });
    const p = r.structuredContent as
      | { size?: unknown; data?: unknown }
      | undefined;
    if (
      r.isError === true ||
      typeof p?.size !== "number" ||
      typeof p.data !== "string"
    ) {
      const said = r.content
        ?.map((c) => (c.type === "text" ? c.text : ""))
        .join(" ");
      throw new Error(`${file} did not come through the host: ${said ?? ""}`);
    }
    return { size: p.size, bytes: fromBase64(p.data) };
  };
  const first = await piece(0);
  const step = first.bytes.length;
  if (step === 0) {
    throw new Error(`${file} came through the host empty`);
  }
  const offsets: number[] = [];
  for (let at = step; at < first.size; at += step) {
    offsets.push(at);
  }
  const rest: Uint8Array[] = new Array<Uint8Array>(offsets.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < offsets.length) {
      const i = next++;
      const at = offsets[i]!;
      const p = await piece(at);
      if (
        p.size !== first.size ||
        p.bytes.length !== Math.min(step, first.size - at)
      ) {
        throw new Error(
          `${file} came through the host in pieces that do not fit`,
        );
      }
      rest[i] = p.bytes;
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, offsets.length) }, worker),
  );
  const whole = new Uint8Array(first.size);
  whole.set(first.bytes, 0);
  for (let i = 0; i < rest.length; i++) {
    whole.set(rest[i]!, offsets[i]);
  }
  return gzip ? gunzip(whole) : whole.buffer;
}

function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}

/** Base64's bytes, natively where the browser can (it is much faster). */
function fromBase64(text: string): Uint8Array {
  const native = Uint8Array as unknown as {
    fromBase64?: (s: string) => Uint8Array;
  };
  if (typeof native.fromBase64 === "function") {
    return native.fromBase64(text);
  }
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
