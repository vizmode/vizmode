/**
 * The gallery's review, by hand, until the review agent (#103) does it:
 *
 *     pnpm --filter @vizmode/mcp review [list] [--state in-review] [--json]
 *         the submissions in a state (in-review, held, published,
 *         declined), oldest first
 *     pnpm --filter @vizmode/mcp review show <id> [--json]
 *         one submission: its card, its sources and every line it says
 *     pnpm --filter @vizmode/mcp review page <id> [-o story.html]
 *         its page as review sees it, to open in a browser; without -o,
 *         into a new temporary folder
 *     pnpm --filter @vizmode/mcp review approve <id> --yes
 *     pnpm --filter @vizmode/mcp review hold <id> --reason "…" --yes
 *     pnpm --filter @vizmode/mcp review decline <id> --reason "…" --yes
 *         a decision; a reason, required to hold or decline, is
 *         written for the story's author, who reads it on the site
 *     pnpm --filter @vizmode/mcp review import <session> [--category id] [--again] --yes
 *         a story on this computer (~/.vizmode/sessions/<session>, or
 *         under VIZMODE_HOME), with its narration and pictures, into
 *         the service's curated studio and its review, as any story
 *         submitted; approve publishes it. Its category is the
 *         session's own unless --category says one. A title imported
 *         before is refused unless --again.
 *
 * It speaks to vizmode-mcp's review routes (src/review/review-api.ts):
 * production's, or with --local the local stack's (or --origin's),
 * with the maintainer's token from VIZMODE_REVIEW_TOKEN or, for
 * production, ~/.config/vizmode/secrets/review-token. The token is the
 * Worker's VIZMODE_REVIEW_TOKEN secret; nothing is reachable without it.
 * Writes need --yes. Exits 1 when a request is refused, 2 on usage.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CATEGORY_IDS, isCategoryId } from "@vizmode/core/categories";
import { publicStory, transferKeys } from "@vizmode/core";
import { FileStore, sessionsDir } from "@vizmode/host-local";
import { MAX_UPLOAD_BYTES } from "../src/review/review-upload.ts";
import { ENV, readConfig, varOf } from "./production.ts";

/** A submission as the routes answer (publication-ops.ts's Submission). */
export interface Submission {
  readonly storyId: string;
  readonly galleryId: string;
  readonly state: string;
  readonly category: string;
  readonly submittedAt: string;
  readonly publishedAt: string | null;
  readonly reason: string | null;
  readonly author: string;
  readonly revision: string;
  readonly entry: {
    readonly title: string;
    readonly description: string;
    readonly audience: string;
    readonly beats: number;
    readonly durationSeconds: number;
    readonly sources: readonly {
      readonly title: string;
      readonly by?: string;
      readonly year?: string;
      readonly url?: string;
    }[];
    readonly narration: readonly string[];
  };
}

export interface ReviewIo {
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
  readonly origin: string;
  readonly token: string;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  /** Where local sessions are, for import; sessionsDir() unless said. */
  readonly sessions?: string;
}

const USAGE = `usage: review [list] [--state in-review|held|published|declined] [--json]
       review show <id> [--json]
       review page <id> [-o story.html]
       review approve <id> --yes
       review hold <id> --reason "…" --yes
       review decline <id> --reason "…" --yes
       review import <session> [--category <id>] [--again] --yes
       (--local or --origin <url> for a local stack)
`;

/** Runs one command; answers the exit code. */
export async function runReview(
  argv: readonly string[],
  io: ReviewIo,
): Promise<number> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (err) {
    io.err(`${(err as Error).message}\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command = "list", id] = positionals;
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/submissions${route}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${io.token}`,
      },
    });
  const refused = async (r: Response) => {
    io.err(
      r.status === 404 && id === undefined
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${(await r.text()).trim()}\n`,
    );
    return 1;
  };
  if (command === "list") {
    const r = await call(
      `?state=${encodeURIComponent(values.state ?? "in-review")}`,
    );
    if (!r.ok) {
      return refused(r);
    }
    const all = (await r.json()) as Submission[];
    io.out(
      values.json === true
        ? `${JSON.stringify(all, null, 2)}\n`
        : all.length === 0
          ? `none ${values.state ?? "in-review"}\n`
          : all.map(line).join(""),
    );
    return 0;
  }
  if (command === "import") {
    return importSession(id, values, io);
  }
  if (id === undefined || !/^[\w-]{1,64}$/.test(id)) {
    io.err(`a gallery id, as list shows them\n${USAGE}`);
    return 2;
  }
  if (command === "show") {
    const r = await call(`/${id}`);
    if (!r.ok) {
      return refused(r);
    }
    const s = (await r.json()) as Submission;
    io.out(values.json === true ? `${JSON.stringify(s, null, 2)}\n` : shown(s));
    return 0;
  }
  if (command === "page") {
    const r = await call(`/${id}/play`);
    if (!r.ok) {
      return refused(r);
    }
    const file =
      values.out ??
      path.join(
        await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-review-")),
        `${id}.html`,
      );
    await fs.writeFile(file, new Uint8Array(await r.arrayBuffer()));
    io.out(`${file}\n`);
    return 0;
  }
  if (command === "approve" || command === "hold" || command === "decline") {
    if (values.yes !== true) {
      io.err(`${command} changes the gallery: add --yes\n`);
      return 2;
    }
    const r = await call(`/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        decision: command,
        ...(values.reason === undefined ? {} : { reason: values.reason }),
      }),
    });
    if (!r.ok) {
      return refused(r);
    }
    io.out(line((await r.json()) as Submission));
    return 0;
  }
  io.err(USAGE);
  return 2;
}

const OPTIONS = {
  state: { type: "string" },
  json: { type: "boolean" },
  out: { type: "string", short: "o" },
  reason: { type: "string" },
  yes: { type: "boolean" },
  local: { type: "boolean" },
  origin: { type: "string" },
  category: { type: "string" },
  again: { type: "boolean" },
} as const;

/**
 * The arguments with every word that is not one of the options moved
 * after "--". A gallery id is base64url and may begin with "-", which
 * parseArgs would otherwise read as an unknown option.
 */
export function positionalsLast(argv: readonly string[]): string[] {
  const options: string[] = [];
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i]!;
    const name = word.startsWith("--")
      ? word.slice(2).split("=")[0]!
      : word === "-o"
        ? "out"
        : undefined;
    const option =
      name !== undefined && Object.hasOwn(OPTIONS, name)
        ? OPTIONS[name as keyof typeof OPTIONS]
        : undefined;
    if (option === undefined) {
      positionals.push(word);
      continue;
    }
    options.push(word);
    if (
      option.type === "string" &&
      !word.includes("=") &&
      i + 1 < argv.length
    ) {
      options.push(argv[++i]!);
    }
  }
  return [...options, "--", ...positionals];
}

function parse(argv: readonly string[]) {
  return parseArgs({
    args: positionalsLast(argv),
    allowPositionals: true,
    options: OPTIONS,
  });
}

/**
 * `import`: a story on this computer, sent to the service and into
 * review. Its public form (core's fork.ts) with every asset it names,
 * as a fork carries them; the service checks it all again
 * (src/review/review-upload.ts), makes it a story of its curated
 * studio, and submits it.
 */
async function importSession(
  name: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  if (name === undefined || !/^[\w-]{1,64}$/.test(name)) {
    io.err(`a local session's name, as ~/.vizmode/sessions has them\n${USAGE}`);
    return 2;
  }
  if (values.category !== undefined && !isCategoryId(values.category)) {
    io.err(`--category: one of ${CATEGORY_IDS.join(", ")}\n`);
    return 2;
  }
  if (values.yes !== true) {
    io.err("import sends a story to the gallery's review: add --yes\n");
    return 2;
  }
  const root = io.sessions ?? sessionsDir();
  const store = new FileStore(name, root);
  const record = await store.load();
  if (record === null) {
    io.err(`no session ${name} in ${root}\n`);
    return 1;
  }
  const form = publicStory(record);
  const category = values.category ?? form.category;
  const problems = [
    ...((form.title ?? "").trim() === "" ? ["it has no title"] : []),
    ...((form.description ?? "").trim() === ""
      ? ["it has no description"]
      : []),
    ...(category === undefined
      ? [
          `it has no category: add --category, one of ${CATEGORY_IDS.join(", ")}`,
        ]
      : []),
    ...(form.beats.length === 0 ? ["it has no beats"] : []),
    ...form.beats.flatMap((b) =>
      b.lines
        .filter((l) => l.audio === undefined)
        .map((l) => `${b.id} ${l.id} has no voice`),
    ),
  ];
  const assets: Record<string, { type: string; data: string }> = {};
  for (const key of transferKeys(form)) {
    const asset = await store.getAsset(key);
    if (asset === null) {
      problems.push(`its asset ${key} is missing`);
    } else {
      assets[key] = {
        type: asset.type,
        data: Buffer.from(asset.bytes).toString("base64"),
      };
    }
  }
  if (problems.length > 0) {
    io.err(`${name} can't go to the gallery: ${problems.join("; ")}\n`);
    return 1;
  }
  const body = JSON.stringify({
    story: { ...form, assets },
    category,
    ...(values.again === true ? { again: true } : {}),
  });
  if (Buffer.byteLength(body) > MAX_UPLOAD_BYTES) {
    io.err(
      `${name} is ${Buffer.byteLength(body)} bytes with its narration and pictures, more than the ${MAX_UPLOAD_BYTES} an import takes\n`,
    );
    return 1;
  }
  const r = await io.fetch(`${io.origin}/review/import`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${io.token}`,
      "content-type": "application/json",
    },
    body,
  });
  if (!r.ok) {
    io.err(
      r.status === 404
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${(await r.text()).trim()}\n`,
    );
    return 1;
  }
  const s = (await r.json()) as Submission;
  io.out(line(s));
  const where =
    values.origin !== undefined
      ? ` --origin ${values.origin}`
      : values.local === true
        ? " --local"
        : "";
  io.out(
    `in review; to publish it: review approve ${s.galleryId} --yes${where}\n`,
  );
  return 0;
}

function line(s: Submission): string {
  const why = s.reason === null ? "" : ` · ${s.reason}`;
  return `${s.galleryId}  ${s.state}  ${s.category}  "${s.entry.title}"  submitted ${s.submittedAt}${why}\n`;
}

function shown(s: Submission): string {
  const e = s.entry;
  const minutes = `${Math.floor(e.durationSeconds / 60)}:${String(e.durationSeconds % 60).padStart(2, "0")}`;
  return [
    `${s.galleryId}: ${s.state}${s.reason === null ? "" : ` (${s.reason})`}`,
    `title: ${e.title}`,
    `description: ${e.description}`,
    `category: ${s.category} · audience: ${e.audience} · ${e.beats} beats · ${minutes}`,
    `submitted ${s.submittedAt} by ${s.author}${s.publishedAt === null ? "" : ` · published ${s.publishedAt}`}`,
    ...(e.sources.length === 0
      ? []
      : [
          "sources:",
          ...e.sources.map(
            (src) =>
              `  ${src.title}${src.by === undefined ? "" : `, ${src.by}`}${src.year === undefined ? "" : ` (${src.year})`}${src.url === undefined ? "" : ` <${src.url}>`}`,
          ),
        ]),
    "narration:",
    ...e.narration.map((l, i) => `  ${i + 1}. ${l}`),
    "",
  ].join("\n");
}

/** The local stack's vizmode-mcp, as `pnpm dev` runs it. */
const LOCAL = "http://localhost:8787";

async function tokenFor(local: boolean): Promise<string> {
  const given = process.env["VIZMODE_REVIEW_TOKEN"];
  if (given !== undefined && given !== "") {
    return given;
  }
  if (!local) {
    const file = path.join(
      os.homedir(),
      ".config",
      "vizmode",
      "secrets",
      "review-token",
    );
    const text = await fs.readFile(file, "utf8").catch(() => "");
    if (text.trim() !== "") {
      return text.trim();
    }
  }
  console.error(
    "vizmode review: set VIZMODE_REVIEW_TOKEN to the maintainer's token (for production, or keep it in ~/.config/vizmode/secrets/review-token)",
  );
  process.exit(2);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  let flags: ReturnType<typeof parse>["values"];
  try {
    flags = parse(argv).values;
  } catch (err) {
    console.error(`${(err as Error).message}\n${USAGE}`);
    process.exit(2);
  }
  const local = flags.local === true || flags.origin !== undefined;
  const here = fileURLToPath(new URL("../", import.meta.url));
  const origin =
    flags.origin ??
    (local ? LOCAL : varOf(readConfig(here, ENV), "VIZMODE_ORIGIN"));
  if (origin === undefined) {
    console.error("vizmode review: production's config names no origin");
    process.exit(2);
  }
  process.exitCode = await runReview(argv, {
    fetch: (url, init) => fetch(url, init),
    origin: origin.replace(/\/$/, ""),
    token: await tokenFor(local),
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
}
