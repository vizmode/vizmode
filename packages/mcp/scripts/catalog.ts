/**
 * Publishes the catalog of assets (src/catalog/): every figure in the
 * scene package's anatomy/figures/ and every species in rigs/species/,
 * each its asset's current version, and every version anatomy/kept/ and
 * rigs/kept/ keep for the stories pinned to them.
 *
 *   node packages/mcp/scripts/catalog.ts publish --dry-run
 *   node packages/mcp/scripts/catalog.ts publish --production
 *   node packages/mcp/scripts/catalog.ts publish --local [--persist-to dir]
 *
 * --production writes to the account wrangler is logged in to, through
 * Cloudflare's API: the objects into the R2 bucket vizmode-media, under
 * catalog/, and the index into the D1 database vizmode-reads, whose
 * catalog tables it makes the first time. The deploy runs it before it
 * deploys the Workers (scripts/deploy.ts), so no Worker is ever live
 * before the versions it may be asked for. --local writes to the state
 * `wrangler dev` keeps on this computer (scripts/dev.ts runs it).
 * --dry-run checks every file against the contract and says what it
 * would publish, reaching nothing.
 *
 * It only adds: a version once published is kept for good, since a
 * story may pin it. Running it again publishes nothing new.
 */

import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type {
  AssetFile,
  PublishBindings,
  PublishTarget,
  Stmt,
} from "../src/catalog/catalog-publish.ts";
import {
  bindingsTarget,
  publishCatalog,
  versionOf,
} from "../src/catalog/catalog-publish.ts";
import { API, accountId, wranglerToken } from "./cloudflare-api.ts";

const SCENE = fileURLToPath(new URL("../../scene/", import.meta.url));

/** The bucket and database production publishes into. */
export const BUCKET = "vizmode-media";
export const DATABASE = "vizmode-reads";

/**
 * The families' folders in the scene package, each with its current
 * versions and those kept for the stories that pinned them.
 */
const FAMILIES: readonly { current: string; kept: string }[] = [
  { current: "anatomy/figures", kept: "anatomy/kept" },
  { current: "rigs/species", kept: "rigs/kept" },
];

/** Every asset file the repository holds: current, then kept. */
export function assetFiles(): AssetFile[] {
  const files: AssetFile[] = [];
  const kept: AssetFile[] = [];
  for (const family of FAMILIES) {
    const current = path.join(SCENE, family.current);
    if (fs.existsSync(current)) {
      for (const f of fs.readdirSync(current).sort()) {
        if (f.endsWith(".json")) {
          files.push({
            text: fs.readFileSync(path.join(current, f), "utf8"),
            current: true,
            from: `${family.current}/${f}`,
          });
        }
      }
    }
    const old = path.join(SCENE, family.kept);
    if (fs.existsSync(old)) {
      for (const name of fs.readdirSync(old).sort()) {
        for (const f of fs.readdirSync(path.join(old, name)).sort()) {
          if (f.endsWith(".json")) {
            kept.push({
              text: fs.readFileSync(path.join(old, name, f), "utf8"),
              current: false,
              from: `${family.kept}/${name}/${f}`,
            });
          }
        }
      }
    }
  }
  return [...files, ...kept];
}

/**
 * What one call to Cloudflare's API answered, or an Error saying why not.
 * A read, and a write of a whole object, end the same however often they
 * run, so when the API has trouble of its own they are tried up to three
 * times more, `pause` ms apart and then twice as long each time.
 */
export async function api(
  token: string,
  url: string,
  init: RequestInit,
  what: string,
  pause = 1000,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  const repeats = init.method === "POST" ? 0 : 3;
  for (let tried = 0; ; tried++) {
    const r = await fetch(url, { ...init, headers });
    if (r.ok || r.status === 404) {
      return r;
    }
    const why = `${what} failed (${r.status}): ${await r.text()}`;
    if (tried === repeats || (r.status < 500 && r.status !== 429)) {
      throw new Error(why);
    }
    console.error(`${why}; trying again`);
    await sleep(pause * 2 ** tried);
  }
}

/** The production target: R2 and D1 through Cloudflare's API. */
export async function productionTarget(): Promise<PublishTarget> {
  const token = wranglerToken();
  const account = await accountId(token);
  const listed = (await (
    await api(
      token,
      `${API}/accounts/${account}/d1/database?name=${DATABASE}`,
      {},
      "listing D1 databases",
    )
  ).json()) as { result?: { uuid: string; name: string }[] };
  const db = listed.result?.find((d) => d.name === DATABASE)?.uuid;
  if (db === undefined) {
    throw new Error(
      `the account has no D1 database ${DATABASE}; deploy vizmode-mcp once to make it`,
    );
  }
  const query = async (s: Stmt): Promise<Record<string, unknown>[]> => {
    const r = await api(
      token,
      `${API}/accounts/${account}/d1/database/${db}/query`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sql: s.sql, params: s.params }),
      },
      "a D1 query",
    );
    const body = (await r.json()) as {
      success: boolean;
      errors?: { message: string }[];
      result?: { results?: Record<string, unknown>[] }[];
    };
    if (!body.success) {
      throw new Error(
        `a D1 query failed: ${body.errors?.map((e) => e.message).join("; ") ?? ""}`,
      );
    }
    return body.result?.[0]?.results ?? [];
  };
  const object = (key: string) =>
    `${API}/accounts/${account}/r2/buckets/${BUCKET}/objects/${key
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  return {
    // One statement at a time: an entry the API ran only part of is
    // put right by the next publish, which writes any entry whose
    // words are not indexed (catalog-publish.ts).
    run: async (statements) => {
      for (const s of statements) {
        await query(s);
      }
    },
    all: (sql, params) => query({ sql, params }),
    hasObject: async (key) =>
      (await api(token, object(key), { method: "GET" }, `reading ${key}`))
        .status !== 404,
    putObject: async (key, text, type) => {
      await api(
        token,
        object(key),
        { method: "PUT", headers: { "content-type": type }, body: text },
        `writing ${key}`,
      );
    },
  };
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean", default: false },
      production: { type: "boolean", default: false },
      local: { type: "boolean", default: false },
      "persist-to": { type: "string" },
    },
  });
  if (
    positionals[0] !== "publish" ||
    [values["dry-run"], values.production, values.local].filter(Boolean)
      .length !== 1
  ) {
    console.error(
      "usage: catalog.ts publish --dry-run | --production | --local [--persist-to dir]",
    );
    process.exit(2);
  }
  const files = assetFiles();
  const now = new Date().toISOString();
  if (values["dry-run"]) {
    // An in-memory database and bucket, as a test's, so the dry run
    // checks exactly what a publish would.
    const { memoryTarget } = await import("./catalog-memory.ts");
    const done = await publishCatalog(memoryTarget(), files, now);
    console.log(
      `catalog: ${files.length} asset files check; a first publish would make ${done.current.length} assets current and upload ${done.uploaded} objects`,
    );
    for (const f of files) {
      console.log(`  ${f.from} ${await versionOf(f.text)}`);
    }
    return;
  }
  let target: PublishTarget;
  let dispose = async (): Promise<void> => undefined;
  if (values.production) {
    target = await productionTarget();
  } else {
    const { getPlatformProxy } = await import("wrangler");
    const proxy = await getPlatformProxy({
      configPath: fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)),
      ...(values["persist-to"] === undefined
        ? {}
        : { persist: { path: values["persist-to"] } }),
    });
    target = bindingsTarget(proxy.env as unknown as PublishBindings);
    dispose = () => proxy.dispose();
  }
  try {
    const done = await publishCatalog(target, files, now);
    console.log(
      `catalog: published ${files.length} asset files; ${done.uploaded} objects uploaded, ${done.current.length} assets made current${done.current.length === 0 ? "" : ` (${done.current.join(", ")})`}, ${done.unchanged} unchanged, ${done.indexed} in the index`,
    );
  } finally {
    await dispose();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
