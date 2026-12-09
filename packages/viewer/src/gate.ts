/**
 * The gate between the in-chat view and its host.
 *
 * A story carries components Claude wrote, and a malicious prompt can
 * make Claude write anything; a story copied from someone else's link
 * carries what its author wrote. Hosts like claude.ai forbid generated
 * code, so the view runs components in an interpreter (library.ts), but
 * an interpreter written in JavaScript shares the page's own objects:
 * a callback's `this` is the page's window, so a component could post
 * the host whatever the view itself may, as the view. That is opening
 * links, calling the service's tools as the person, and writing what
 * the model reads.
 *
 * So the page a host loads (app.html, scripts/gate-shell.ts) is only
 * this gate. It runs the view, the whole player, in a frame of its own
 * with `sandbox="allow-scripts"`: an opaque origin, under the host's
 * own policy, whose messages the host never hears, since a host answers
 * only the window it made. The gate carries the view's messages to the
 * host and back, and lets through only what the view needs:
 *
 * - its handshake, its size and its display mode;
 * - the view tools, and those only for the session the host's own tool
 *   result named; the view's Share needs the sharing tools, but a work
 *   account's "Open on vizmode.ai" is a sign-in link, whose code never
 *   reaches the frame: it gets one of the same shape, which the gate
 *   swaps back when the view opens it;
 * - links to open: the story's sources and its site's pages, never an
 *   address made up as the story plays;
 * - what the model hears of the person's clicks, which the gate writes
 *   itself, from the events it carried, with only names and numbers in.
 *
 * Everything else the frame posts is dropped, and a request among it is
 * refused, so the view's promise settles. The host's messages all reach
 * the frame.
 */

/** The tools the view calls, all hidden from the model. */
export const VIEW_TOOLS: ReadonlySet<string> = new Set([
  "scene_view_state",
  "scene_view_asset",
  "scene_view_event",
  "scene_view_report",
  "scene_view_chunk",
  "scene_view_sharing",
  "scene_view_set_sharing",
  "scene_view_embed",
  "scene_view_site_link",
]);

/** The view tools that name no session. */
const SESSIONLESS: ReadonlySet<string> = new Set(["scene_view_chunk"]);

/** What the view may ask of its host besides tools and links. */
const PASSED: ReadonlySet<string> = new Set([
  "ui/initialize",
  "ui/notifications/initialized",
  "ui/notifications/size-changed",
  "ui/request-display-mode",
  "ping",
]);

type Id = string | number;

/** A JSON-RPC message, as either side posts one. */
interface Message {
  readonly jsonrpc?: unknown;
  readonly id?: unknown;
  readonly method?: unknown;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: unknown;
}

export interface GateOptions {
  /** Posts to the host: the window the host made. */
  readonly toHost: (message: unknown) => void;
  /** Posts to the view in its frame. */
  readonly toView: (message: unknown) => void;
  /**
   * The site this service names (share.ts's SITE_META), whose pages the
   * view may open; null for a local server's view.
   */
  readonly site: string | null;
}

export interface Gate {
  /** A message the view posted. */
  fromView(data: unknown): void;
  /** A message the host posted. */
  fromHost(data: unknown): void;
}

export function gate(o: GateOptions): Gate {
  /** The session the host's tool result named, once it has. */
  let session: string | null = null;
  /** The view's tool calls on their way, by the view's request id. */
  const calls = new Map<Id, string>();
  /** The host's requests to the view, which it may answer. */
  const asked = new Set<Id>();
  /** The gate's own requests, whose answers stop here. */
  const own = new Set<Id>();
  let ownId = 0;
  /** Addresses the story cites, which the view may open. */
  const cited = new Set<string>();
  /** Sign-in links the site link tool gave, by the stand-in the view has. */
  const signins = new Map<string, string>();
  /** What the person did, latest last, for the model (modelContext). */
  const seen: string[] = [];

  const refuse = (id: unknown, why: string) => {
    if (isId(id)) {
      o.toView({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `the VizMode view may not ${why}` },
      });
    }
  };

  /** Whether the view may open `href`, as it asked. */
  const openable = (href: string): boolean => {
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      return false;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return false;
    }
    if (cited.has(url.href) || cited.has(href)) {
      return true;
    }
    return o.site !== null && url.origin === new URL(o.site).origin;
  };

  const tell = (line: string) => {
    // Repeated moves of one param collapse into the latest.
    const key = line.replace(/ to .*/, "");
    const at = seen.findIndex((l) => l.startsWith(key));
    if (at >= 0) {
      seen.splice(at, 1);
    }
    seen.push(line);
    const id = `vizmode-gate-${++ownId}`;
    own.add(id);
    o.toHost({
      jsonrpc: "2.0",
      id,
      method: "ui/update-model-context",
      params: {
        content: [
          {
            type: "text",
            text: `In the VizMode scene, the user ${seen.slice(-6).join("; ")}. Call scene_get for the details.`,
          },
        ],
      },
    });
  };

  const call = (m: Message): void => {
    const params = record(m.params);
    const name = params?.name;
    const args = record(params?.arguments) ?? {};
    if (typeof name !== "string" || !VIEW_TOOLS.has(name)) {
      refuse(m.id, `call ${typeof name === "string" ? name : "that tool"}`);
      return;
    }
    if (!SESSIONLESS.has(name)) {
      const named = args.session;
      if (session === null || named !== session) {
        refuse(m.id, `call ${name} for another session`);
        return;
      }
    }
    if (isId(m.id)) {
      calls.set(m.id, name);
    }
    o.toHost(m);
    if (name === "scene_view_event") {
      const line = describe(args);
      if (line !== null) {
        tell(line);
      }
    }
  };

  const open = (m: Message): void => {
    const url = record(m.params)?.url;
    if (typeof url !== "string") {
      refuse(m.id, "open that");
      return;
    }
    const signin = signins.get(url);
    if (signin !== undefined) {
      o.toHost({ ...m, params: { ...record(m.params), url: signin } });
      return;
    }
    if (!openable(url)) {
      refuse(
        m.id,
        `open ${url.slice(0, 200)}: only the story's sources and its site's pages open`,
      );
      return;
    }
    o.toHost(m);
  };

  return {
    fromView(data) {
      const m = record(data) as Message | null;
      if (m === null || m.jsonrpc !== "2.0") {
        return;
      }
      if (typeof m.method !== "string") {
        // An answer: only to what the host asked.
        if (isId(m.id) && asked.delete(m.id)) {
          o.toHost(m);
        }
        return;
      }
      if (PASSED.has(m.method)) {
        o.toHost(m);
      } else if (m.method === "tools/call") {
        call(m);
      } else if (m.method === "ui/open-link") {
        open(m);
      } else if (m.method === "ui/update-model-context") {
        // The gate tells the model itself (tell); the view's own words
        // could be anything.
        if (isId(m.id)) {
          o.toView({ jsonrpc: "2.0", id: m.id, result: {} });
        }
      } else {
        refuse(m.id, `ask its host for ${m.method.slice(0, 80)}`);
      }
    },

    fromHost(data) {
      const m = record(data) as Message | null;
      if (m === null) {
        return;
      }
      if (typeof m.method === "string") {
        if (m.method === "ui/notifications/tool-result" && session === null) {
          const named = record(record(m.params)?.structuredContent)?.session;
          if (typeof named === "string") {
            session = named;
          }
        }
        if (isId(m.id)) {
          asked.add(m.id);
        }
        o.toView(m);
        return;
      }
      if (isId(m.id) && own.delete(m.id)) {
        return;
      }
      const name = isId(m.id) ? calls.get(m.id) : undefined;
      if (isId(m.id)) {
        calls.delete(m.id);
      }
      const result = record(m.result);
      if (name === "scene_view_state") {
        citations(result?.structuredContent, cited);
      } else if (name === "scene_view_site_link") {
        const content = record(result?.structuredContent);
        const stand =
          typeof content?.url === "string" ? standIn(content.url) : null;
        if (stand !== null) {
          signins.set(stand, content!.url as string);
          o.toView({
            ...m,
            result: {
              ...result,
              content: [{ type: "text", text: "ok" }],
              structuredContent: { ...content, url: stand },
            },
          });
          return;
        }
      }
      o.toView(m);
    },
  };
}

/**
 * Collects every source address a session's state cites: each `url`
 * of a story's `sources`, wherever in its beats a story names them.
 */
export function citations(state: unknown, into: Set<string>): void {
  const visit = (v: unknown, depth: number, inSources: boolean): void => {
    if (depth > 12 || typeof v !== "object" || v === null) {
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) {
        visit(x, depth + 1, inSources);
      }
      return;
    }
    for (const [k, x] of Object.entries(v)) {
      if (inSources && k === "url" && typeof x === "string") {
        into.add(x);
        try {
          into.add(new URL(x).href);
        } catch {
          // Not an address; the view never opens it.
        }
      } else {
        visit(x, depth + 1, inSources || k === "sources");
      }
    }
  };
  visit(state, 0, false);
}

/** A name or id as the model may read it, or null for anything else. */
const NAME = /^[\w.:#-]{1,64}$/;
/** Notes played on a key, "C4 E4 G4". */
const NOTES = /^[\w#♯♭ ,.'/-]{1,80}$/;

/**
 * What the model hears of a view event, as the view's
 * withModelContext said it, with only names and numbers in: anything
 * else the view sends is not said.
 */
export function describe(event: Record<string, unknown>): string | null {
  const name = (v: unknown) =>
    typeof v === "string" && NAME.test(v) ? v : null;
  const beat = name(event.beat);
  if (beat === null) {
    return null;
  }
  const value = event.value;
  if (event.kind === "param") {
    const param = name(event.param);
    return param === null ||
      (typeof value !== "number" && typeof value !== "boolean")
      ? null
      : `set ${param} to ${String(value)} (on ${beat})`;
  }
  if (event.kind === "click") {
    const node = name(event.node);
    if (node === null) {
      return null;
    }
    if (event.param === undefined && event.notes !== undefined) {
      return typeof event.notes === "string" && NOTES.test(event.notes)
        ? `played ${event.notes} on ${node} (on ${beat})`
        : null;
    }
    return `clicked ${node} (on ${beat})`;
  }
  if (event.kind === "replay") {
    return `replayed ${beat}`;
  }
  return null;
}

/**
 * A link like `url` whose sign-in code is another of the same shape,
 * random, or null for a link with no code: the view checks a sign-in
 * link's shape (share.ts's siteLinkOf), but only the gate need hold the
 * code that signs the person in.
 */
export function standIn(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const code = parsed.searchParams.get("code");
  if (code === null) {
    return null;
  }
  // vizmode-auth's codes are hex, a dot, then base64url (share.ts's CODE).
  const random = (n: number, alphabet: string) =>
    [...crypto.getRandomValues(new Uint8Array(n))]
      .map((b) => alphabet[b % alphabet.length])
      .join("");
  const [head = "", ...rest] = code.split(".");
  const other = [
    random(head.length, "0123456789abcdef"),
    ...rest.map((part) =>
      random(
        part.length,
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-",
      ),
    ),
  ].join(".");
  parsed.searchParams.set("code", other);
  return parsed.href;
}

function isId(v: unknown): v is Id {
  return typeof v === "string" || (typeof v === "number" && Number.isFinite(v));
}

function record(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}
