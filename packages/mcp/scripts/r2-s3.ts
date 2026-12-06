/**
 * The few calls the feedback command makes through R2's S3 API, signed
 * with AWS Signature Version 4 by hand rather than with an SDK.
 *
 * The S3 API is the one surface where R2 documents `If-None-Match: *`
 * as atomic: of two writes racing to create a key, exactly one
 * succeeds. The feedback command's state transitions rest on that. It
 * is also the one surface a bucket-scoped R2 token can use: Cloudflare's
 * REST API refuses object-level tokens.
 */

import { createHash, createHmac } from "node:crypto";

export interface S3Credentials {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

/** A bucket over the S3 API, at `endpoint` (no trailing slash). */
export interface S3Bucket {
  /** One page of the keys under `prefix`, and the token to the next. */
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ keys: string[]; cursor?: string }>;
  /** An object's text, or null when there is none. */
  get(key: string): Promise<string | null>;
  /** Writes `text` only if `key` is absent; false if it was there. */
  create(key: string, text: string): Promise<boolean>;
  /** Deletes `key`; deleting what is not there succeeds. */
  delete(key: string): Promise<void>;
}

/** R2's S3 endpoint for an account. */
export function r2Endpoint(accountId: string): string {
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

export function s3Bucket(
  endpoint: string,
  bucket: string,
  credentials: S3Credentials,
  now: () => Date = () => new Date(),
): S3Bucket {
  const base = new URL(endpoint);
  const send = async (
    method: string,
    key: string | undefined,
    query: Record<string, string> = {},
    body = "",
    extra: Record<string, string> = {},
  ): Promise<Response> => {
    const segments = [bucket, ...(key === undefined ? [] : key.split("/"))];
    const path = `${base.pathname.replace(/\/$/, "")}/${segments.map(encode).join("/")}`;
    const search = Object.keys(query)
      .sort()
      .map((k) => `${encode(k)}=${encode(query[k]!)}`)
      .join("&");
    const headers: Record<string, string> = {
      host: base.host,
      "x-amz-content-sha256": sha256(body),
      "x-amz-date": amzDate(now()),
      ...Object.fromEntries(
        Object.entries(extra).map(([k, v]) => [k.toLowerCase(), v]),
      ),
    };
    headers["authorization"] = authorization(
      method,
      path,
      search,
      headers,
      credentials,
    );
    const { host: _, ...sent } = headers;
    return fetch(`${base.origin}${path}${search === "" ? "" : `?${search}`}`, {
      method,
      headers: sent,
      ...(method === "PUT" ? { body } : {}),
    });
  };
  const failed = async (what: string, r: Response): Promise<never> => {
    const text = await r.text().catch(() => "");
    const code = /<Code>([^<]*)<\/Code>/.exec(text)?.[1];
    throw new Error(
      `${what} failed (${r.status}${code === undefined ? "" : ` ${code}`})`,
    );
  };
  return {
    list: async (prefix, cursor) => {
      const r = await send("GET", undefined, {
        "list-type": "2",
        prefix,
        "max-keys": "1000",
        ...(cursor === undefined ? {} : { "continuation-token": cursor }),
      });
      if (!r.ok) {
        return failed(`listing ${bucket}/${prefix}`, r);
      }
      const xml = await r.text();
      const keys = [...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map((m) =>
        unescapeXml(m[1]!),
      );
      const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
      const next =
        /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(
          xml,
        )?.[1];
      return {
        keys,
        ...(truncated && next !== undefined
          ? { cursor: unescapeXml(next) }
          : {}),
      };
    },
    get: async (key) => {
      const r = await send("GET", key);
      if (r.status === 404) {
        await r.body?.cancel();
        return null;
      }
      if (!r.ok) {
        return failed(`reading ${bucket}/${key}`, r);
      }
      return r.text();
    },
    create: async (key, text) => {
      const r = await send("PUT", key, {}, text, {
        "content-type": "application/json",
        "if-none-match": "*",
      });
      if (r.status === 412) {
        await r.body?.cancel();
        return false;
      }
      if (!r.ok) {
        return failed(`writing ${bucket}/${key}`, r);
      }
      await r.body?.cancel();
      return true;
    },
    delete: async (key) => {
      const r = await send("DELETE", key);
      if (!r.ok && r.status !== 404) {
        return failed(`deleting ${bucket}/${key}`, r);
      }
      await r.body?.cancel();
    },
  };
}

/** RFC 3986 encoding, as SigV4 wants it: only unreserved characters bare. */
function encode(s: string): string {
  return encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function hmac(key: Buffer | string, s: string): Buffer {
  return createHmac("sha256", key).update(s).digest();
}

/** `20261206T120000Z`. */
function amzDate(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** SigV4's Authorization header, region `auto` as R2 takes it. */
function authorization(
  method: string,
  path: string,
  search: string,
  headers: Record<string, string>,
  credentials: S3Credentials,
): string {
  const names = Object.keys(headers).sort();
  const canonical = [
    method,
    path,
    search,
    ...names.map((n) => `${n}:${headers[n]!.trim()}`),
    "",
    names.join(";"),
    headers["x-amz-content-sha256"]!,
  ].join("\n");
  const date = headers["x-amz-date"]!;
  const scope = `${date.slice(0, 8)}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", date, scope, sha256(canonical)].join(
    "\n",
  );
  const key = ["auto", "s3", "aws4_request"].reduce(
    (k, part) => hmac(k, part),
    hmac(`AWS4${credentials.secretAccessKey}`, date.slice(0, 8)),
  );
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  return `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`;
}
