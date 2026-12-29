#!/usr/bin/env node
/**
 * The vizmode command.
 *
 *     vizmode serve [-s session] [--port 4777] [--no-open]
 *         the stdio MCP server for Claude, with the local viewer server
 *     vizmode view [-s session] [--port 4777]
 *         serve the viewer for sessions on disk, without MCP
 *     vizmode beat <beat.json|-|{json}>  [--replace b2] [-s session]
 *         validate and commit a beat, after the latest or in place of
 *         b2; {"commit": "d3f9a2b"} commits a draft, as scene_beat does
 *         any change set scene_beat takes: {"before": "chip", …},
 *         {"remove": "adc"}, {"move": "stack", "before": "fetch"},
 *         {"beats": [...]}, {"story": {…}}, {"undo": true};
 *         {"discard": "d3f9a2b"} drops a draft
 *     vizmode beat --draft <beat.json|-|{json}> [--replace b2] [-o end.png]
 *                  [--region x0,y0,x1,y1] [-s session]
 *         keep the change as a draft, and draw its end;
 *         {"draft": "d3f9a2b", "edits": [...]} revises that draft
 *         instead; frame and film draw a draft by its id
 *     vizmode remove <b3> [-s session]   take a beat out, as {"remove"}
 *     vizmode frame [-o out.png] [--beat b2|d3f9a2b] [--step 3 | --at word[,word…]]
 *                   [--param name=value ...] [--sweep name=v1,v2,... ...]
 *                   [--parts node,node,...] [--region x0,y0,x1,y1]
 *                   [--light] [-s session]
 *     vizmode poster [-o poster.png] [--light] [-s session]
 *         the moment that stands for the story, as a gallery would show it;
 *         --light draws it as a light theme shows it, for a light page
 *     vizmode feedback [list] [--new] [--acknowledged] [--escalated]
 *                      [--since 7d] [--limit 50] [--cursor <id>] [--json]
 *         the reports Claude filed with scene_feedback and not yet
 *         cleared, with their ids, oldest first, a page at a time (50
 *         unless --limit says); --since takes a span (7d, 12h, 30m) or
 *         a date, and --cursor the id a page's `more:` line gives;
 *         --state new (or acknowledged, escalated) as the hosted
 *         service's `review feedback list` says it, the same as --new
 *     vizmode feedback show <id> [--json]
 *     vizmode feedback ack <id> --yes
 *     vizmode feedback clear <id> (--issue <url> | --dismissed <why> |
 *                                  --escalated <why>) [--resolve] --yes
 *     vizmode feedback dispositions [--since 7d] [--limit 50] [--cursor <id>] [--json]
 *         triage, as feedback-triage.ts describes it; dispositions
 *         newest report first, a page at a time
 *     vizmode snapshot [-s session]
 *     vizmode library [name] [-s session]
 *     vizmode image <file> [--name dog] [-s session]
 *         add a picture (PNG, JPEG, GIF or WebP) for Image nodes to show
 *     vizmode category [id] [-s session]
 *         the story's category, or set it as yours: the model sets one
 *         with "story": {"category"} and never changes yours
 *     vizmode rename [--title "…"] [--description "…"] [-s session]
 *         the story's name, or rename it as yours: the model names it
 *         with "story": {"title", "description"} and never changes what
 *         you set; an empty one is the model's to name again
 *     vizmode reset [-s session]
 *     vizmode delete <session> --yes
 *         delete a session and everything in it, for good; without
 *         --yes, say what that would delete
 *     vizmode film [-o sheet.png] [--beat b2] [--fps 4 | --frames 8]
 *                  [--from word] [--to word] [--sequence] [--columns 6]
 *                  [--param name=value ...] [--light] [-s session]
 *         a contact sheet of a beat's frames over time, to check motion
 *     vizmode film --story [-o sheet.png] [--from b1] [--to b12]
 *                  [--frames 12] [--columns 4] [--beat <draft>] [--light]
 *         every beat's end in order, 12 to a sheet, with its lines
 *     vizmode export html [-o story.html] [-s session]
 *         the whole story as one web page that plays with no server
 *     vizmode export video [-o story.mp4] [--width 1920] [--fps 30]
 *                          [--captions soft|burn|off] [-s session]
 *         the whole story as an MP4, narrated, as the viewer plays it;
 *         needs ffmpeg
 *
 * Sessions live under ~/.vizmode/sessions (or $VIZMODE_HOME/sessions).
 * Without -o, beat --draft, frame, film and export write into a new
 * temporary folder and print the file's path, so nothing lands where
 * the command ran.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { CaptionMode, Region, VideoProgress } from "@vizmode/core";
import {
  CATEGORY_IDS,
  Session,
  imageName,
  imageNameProblem,
  isCategoryId,
  nameProblems,
  regionProblem,
} from "@vizmode/core";
import { writePage } from "./export.ts";
import { FileTriage } from "./feedback-store.ts";
import { runFeedback } from "./feedback-triage.ts";
import { loadShaper } from "./fonts.ts";
import { catalogFromEnv } from "./catalog.ts";
import {
  localEngineProcess,
  localHost,
  ttsFromEnv,
  voicesFromEnv,
} from "./host.ts";
import { EngineNotStarted } from "./child-engine.ts";
import { serve } from "./mcp.ts";
import { LocalServer } from "./server.ts";
import { FileSeries } from "./series.ts";
import {
  forgetSession,
  keepHomePrivate,
  sessionTemp,
  sessionsDir,
} from "./store.ts";
import { writeVideo } from "./video.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  // `feedback` parses its own options (feedback-triage.ts).
  args: process.argv[2] === "feedback" ? ["feedback"] : process.argv.slice(2),
  options: {
    session: { type: "string", short: "s" },
    out: { type: "string", short: "o" },
    beat: { type: "string" },
    replace: { type: "string" },
    draft: { type: "boolean" },
    step: { type: "string" },
    width: { type: "string" },
    "no-speech": { type: "boolean" },
    at: { type: "string" },
    param: { type: "string", multiple: true },
    sweep: { type: "string", multiple: true },
    fps: { type: "string" },
    frames: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    sequence: { type: "boolean" },
    columns: { type: "string" },
    port: { type: "string" },
    "no-open": { type: "boolean" },
    captions: { type: "string" },
    name: { type: "string" },
    parts: { type: "string" },
    region: { type: "string" },
    yes: { type: "boolean" },
    light: { type: "boolean" },
    story: { type: "boolean" },
    title: { type: "string" },
    description: { type: "string" },
  },
});

const [command, arg] = positionals;

const sessionId = values.session ?? "dev";

// Before anything is written there, serve's sessions included.
await keepHomePrivate();

async function open(): Promise<Session> {
  const shaper = await loadShaper();
  const host = localHost({
    session: sessionId,
    shaper,
    tts: values["no-speech"] === true ? null : ttsFromEnv(),
    voices: voicesFromEnv(process.env, (line) => console.error(line)),
    catalog: catalogFromEnv(),
    // A fault in VizMode, stack and all, for whoever drives it by hand.
    fault: (line) => console.error(line),
  });
  return Session.open(sessionId, host);
}

/** `--sweep st=3.5,3.56` as a draft takes it: {"st": [3.5, 3.56]}. */
function parseSweep(
  given: readonly string[],
): Record<string, (number | boolean)[]> {
  const out: Record<string, (number | boolean)[]> = {};
  for (const g of given) {
    const [name = "", list = ""] = g.split("=");
    out[name] = list
      .split(",")
      .map((v) => (v === "true" ? true : v === "false" ? false : Number(v)));
  }
  return out;
}

/** A beat from a file or stdin, with `--replace` added as scene_beat takes it. */
async function readInput(file: string): Promise<unknown> {
  // A beat may be given inline, as JSON, as well as by a file or "-".
  const text =
    file === "-"
      ? await readStdin()
      : file.trimStart().startsWith("{")
        ? file
        : await fs
            .readFile(file, "utf8")
            .catch(() =>
              fail(
                `no file "${file}": give a beat as a JSON file, "-" for stdin, or the JSON itself`,
              ),
            );
  const input = JSON.parse(text) as unknown;
  return values.replace === undefined ||
    typeof input !== "object" ||
    input === null
    ? input
    : { ...input, replace: values.replace };
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function runCommand(): Promise<void> {
  switch (command) {
    case "beat": {
      if (arg === undefined) {
        fail("usage: vizmode beat <beat.json|-|{json}>");
      }
      const input = await readInput(arg);
      if (typeof input === "object" && input !== null && "discard" in input) {
        const result = await (await open()).discard(input);
        if (!result.ok) {
          console.log(
            ["rejected:", ...result.errors.map((e) => `error: ${e}`)].join(
              "\n",
            ),
          );
          process.exitCode = 1;
          break;
        }
        console.log(`ok: discarded ${result.discarded.join(" · ")}`);
        console.log(result.drafts === "" ? "no draft is left" : result.drafts);
        break;
      }
      if (
        values.draft === true ||
        (typeof input === "object" && input !== null && "draft" in input)
      ) {
        await runDraft(input);
        break;
      }
      const session = await open();
      const t0 = performance.now();
      const result = await session.submit(input);
      const ms = Math.round(performance.now() - t0);
      if (result.ok) {
        // A change set says what it did, as scene_beat's answer does: a
        // story alone, a removal or a move commits no beat of its own.
        const did =
          result.set !== undefined
            ? result.set.did
            : `${result.replaced === undefined ? "committed" : "replaced"} ${result.beat}`;
        const from =
          result.draft === undefined ? "" : `, draft ${result.draft.id}`;
        console.log(`ok: ${did}${from} in ${ms} ms`);
        for (const f of result.faults ?? []) {
          console.log(`fault after the commit: ${f}`);
        }
        for (const w of result.warnings) {
          console.log(`warning: ${w}`);
        }
        for (const n of result.notes ?? []) {
          console.log(`note: ${n}`);
        }
        console.log(`\n${result.snapshot}`);
        // Let speech for the beat land before exiting.
        await session.speech(result.beat);
        const entry = session.record.beats.find((b) => b.id === result.beat);
        const spoken =
          entry?.lines.filter((l) => l.audio !== undefined).length ?? 0;
        if (
          session.host.tts !== null &&
          entry !== undefined &&
          entry.lines.length > 0
        ) {
          console.log(`\nspeech: ${spoken} of ${entry.lines.length} lines`);
        }
      } else {
        console.log(`rejected in ${ms} ms:`);
        for (const e of result.errors) {
          console.log(`error: ${e}`);
        }
        for (const w of result.warnings) {
          console.log(`warning: ${w}`);
        }
        process.exitCode = 1;
      }
      break;
    }
    case "frame": {
      const session = await open();
      const still = await orFail(
        session.frame({
          ...(values.beat === undefined ? {} : { beat: values.beat }),
          ...(values.step === undefined ? {} : { step: Number(values.step) }),
          ...(values.at === undefined
            ? {}
            : {
                at: values.at.includes(",") ? values.at.split(",") : values.at,
              }),
          ...(values.width === undefined
            ? {}
            : { width: Number(values.width) }),
          ...paramOption(),
          ...(values.sweep === undefined
            ? {}
            : { sweep: parseSweep(values.sweep) }),
          ...(values.parts === undefined
            ? {}
            : { parts: values.parts.split(",") }),
          ...(values.light === true ? { light: true } : {}),
          ...regionOption(),
        }),
      );
      const out = await outPath("frame.png");
      await fs.writeFile(out, still.png);
      console.log(`${out}: ${still.label}`);
      if (still.versions !== undefined) {
        console.log(`versions drawn: ${still.versions}`);
      }
      if (still.parts !== undefined) {
        console.log(still.parts);
      }
      break;
    }
    case "poster": {
      const session = await open();
      const still = await orFail(
        session.posterFrame(
          values.width === undefined ? undefined : Number(values.width),
          { light: values.light === true },
        ),
      );
      const out = await outPath("poster.png");
      await fs.writeFile(out, still.png);
      console.log(`${out}: poster, ${still.label}`);
      break;
    }
    case "feedback": {
      process.exitCode = await runFeedback(
        new FileTriage(),
        process.argv.slice(3),
        {
          out: (text) => process.stdout.write(text),
          err: (text) => process.stderr.write(text),
        },
      );
      break;
    }
    case "snapshot": {
      const session = await open();
      console.log(await session.snapshot({ markSeen: false, full: true }));
      break;
    }
    case "remove": {
      if (arg === undefined) {
        fail("usage: vizmode remove <beat>, naming any beat of the story");
      }
      const session = await open();
      const result = await session.remove(arg);
      if (!result.ok) {
        fail(result.errors.join("\n"));
      }
      console.log(`ok: removed ${result.beat}`);
      for (const f of result.faults ?? []) {
        console.log(`fault after the removal: ${f}`);
      }
      console.log(`\n${result.snapshot}`);
      break;
    }
    case "image": {
      if (arg === undefined) {
        fail("usage: vizmode image <file> [--name dog]");
      }
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await fs.readFile(arg));
      } catch (err) {
        fail(`could not read ${arg}: ${(err as Error).message}`);
      }
      const name = values.name ?? imageName(arg);
      const problem = imageNameProblem(name);
      if (problem !== null) {
        fail(problem);
      }
      const session = await open();
      try {
        const e = await session.addImage(name, bytes, path.basename(arg));
        console.log(
          `ok: added "${name}" to ${session.record.id}, ${e.width} by ${e.height} pixels (${e.type.replace("image/", "")}, ${Math.round(e.bytes / 1024)} KB)\nshow it with {"use": "Image", "props": {"src": "${name}"}}`,
        );
      } catch (err) {
        fail((err as Error).message);
      }
      break;
    }
    case "library": {
      const session = await open();
      const v = session.record.libraries[session.libraryVersion - 1];
      if (arg !== undefined) {
        const src = v?.sources[arg];
        if (src === undefined) {
          fail(`no component "${arg}" in the session's library`);
        }
        // The story's data, "data:coasts", is its JSON, by its key.
        console.log(session.dataJson(src) ?? src);
      } else {
        console.log(
          Object.keys(v?.sources ?? {}).join("\n") ||
            "(no components of its own)",
        );
      }
      break;
    }
    case "film": {
      const session = await open();
      if (values.story === true) {
        // Each beat's end, as scene_film's "story" draws them, four to
        // a row unless told.
        const columns = Number(values.columns ?? 4);
        const sheet = await orFail(
          session.storySheet({
            ...(values.beat === undefined ? {} : { draft: values.beat }),
            ...(values.from === undefined ? {} : { from: values.from }),
            ...(values.to === undefined ? {} : { to: values.to }),
            ...(values.frames === undefined
              ? {}
              : { per: Number(values.frames) }),
            columns,
            width: Number(values.width ?? columns * 400),
            ...(values.light === true ? { light: true } : {}),
          }),
        );
        const out = await outPath("story.png");
        await fs.writeFile(out, sheet.png);
        const last = sheet.first + sheet.beats.length - 1;
        console.log(
          `${out}: beats ${sheet.first} to ${last} of ${sheet.count}${sheet.next === undefined ? "" : `; --from ${sheet.next} draws the next`}`,
        );
        for (const [k, b] of sheet.beats.entries()) {
          console.log(`${sheet.first + k}. ${b.id} ${b.version}`);
          for (const l of b.lines) {
            console.log(`  ${l.id}: ${l.text}`);
          }
        }
        break;
      }
      const columns = Number(values.columns ?? 6);
      // Without --frames the CLI keeps its way: four frames a second.
      const film = await orFail(
        session.film({
          ...(values.beat === undefined ? {} : { beat: values.beat }),
          ...(values.frames === undefined
            ? { fps: Number(values.fps ?? 4) }
            : { frames: Number(values.frames) }),
          ...(values.from === undefined ? {} : { from: values.from }),
          ...(values.to === undefined ? {} : { to: values.to }),
          ...(values.sequence === true ? { mode: "sequence" as const } : {}),
          columns,
          width: Number(values.width ?? columns * 320),
          ...paramOption(),
          ...(values.light === true ? { light: true } : {}),
        }),
      );
      const out = await outPath("film.png");
      await fs.writeFile(out, film.png);
      console.log(
        `${out}: ${film.beat} ${film.mode}, ${film.duration.toFixed(2)} s, ${film.times.length} frames`,
      );
      break;
    }
    case "export": {
      if (arg !== "html" && arg !== "video") {
        fail(
          "usage: vizmode export html [-o story.html] [-s session]\n       vizmode export video [-o story.mp4] [--width 1920] [--fps 30] [--captions soft|burn|off] [-s session]",
        );
      }
      const session = await open();
      if (arg === "html") {
        const page = await orFail(writePage(session, values.out));
        console.log(
          `${page.file}: the story as one web page, ${(page.bytes / 1_000_000).toFixed(1)} MB`,
        );
        break;
      }
      const video = await orFail(
        writeVideo(session, {
          out: values.out,
          ...(values.width === undefined
            ? {}
            : { width: Number(values.width) }),
          ...(values.fps === undefined ? {} : { fps: Number(values.fps) }),
          ...(values.captions === undefined
            ? {}
            : { captions: values.captions as CaptionMode }),
          progress: progressLine(),
        }).finally(clearProgress),
      );
      const silent = video.lines - video.voiced;
      console.log(
        `${video.path}: ${clock(video.duration)}, ${video.width}×${video.height} at ${video.fps} fps, ${(video.bytes / 1e6).toFixed(1)} MB; narration ${video.voiced === 0 ? "none (silent)" : `${video.voiced} of ${video.lines} lines`}${silent > 0 && video.voiced > 0 ? `, ${silent} silent` : ""}; captions ${video.captions}; ${video.frames} frames in ${video.seconds.toFixed(1)} s (${video.rate.toFixed(1)} frames a second)`,
      );
      break;
    }
    case "serve": {
      await serve({
        ...(values.session === undefined ? {} : { session: values.session }),
        ...(values.port === undefined ? {} : { port: Number(values.port) }),
        open: values["no-open"] !== true,
      });
      break;
    }
    case "view": {
      const server = new LocalServer(
        values.port === undefined ? {} : { port: Number(values.port) },
      );
      const url = await server.start();
      console.log(`${url}/s/${sessionId}`);
      break;
    }
    case "reset": {
      const session = await open();
      const reset = await session.reset();
      console.log(`reset ${sessionId}`);
      for (const f of reset.faults) {
        console.log(`fault after the reset: ${f}`);
      }
      break;
    }
    case "delete": {
      await deleteSession(arg, values.yes === true);
      break;
    }
    case "category": {
      const session = await open();
      if (arg === undefined) {
        const c = session.record.category;
        console.log(
          c === undefined
            ? `none; one of ${CATEGORY_IDS.join(", ")}`
            : `${c.id} (set by ${c.by === "person" ? "you" : "the model"})`,
        );
        break;
      }
      if (!isCategoryId(arg)) {
        fail(`usage: vizmode category [${CATEGORY_IDS.join("|")}]`);
      }
      await session.setCategory(arg);
      console.log(`${sessionId}: ${arg}, yours, which the model keeps`);
      break;
    }
    case "rename": {
      const session = await open();
      const asked = {
        ...(values.title === undefined ? {} : { title: values.title }),
        ...(values.description === undefined
          ? {}
          : { description: values.description }),
      };
      if (Object.keys(asked).length > 0) {
        const problems = nameProblems(asked);
        if (problems.length > 0) {
          fail(problems.join(" "));
        }
        await session.rename(asked);
      }
      const r = session.record;
      const by = (field: "title" | "description") =>
        r.named?.includes(field) === true ? "set by you" : "set by the model";
      console.log(
        r.title === undefined
          ? "title: none"
          : `title: ${r.title} (${by("title")})`,
      );
      console.log(
        r.description === undefined
          ? "description: none"
          : `description: ${r.description} (${by("description")})`,
      );
      break;
    }
    default:
      fail(
        "usage: vizmode <beat|remove|frame|film|export|snapshot|library|category|rename|reset|delete> [options]",
      );
  }
}

/** What a command refuses, said on stderr; the command ends with code 2. */
class Refusal extends Error {}

// The command ends as its work does, never by `process.exit`: called
// while V8 still compiles on its background threads, Node 26 waits for
// those threads to finish, and each can be waiting for a garbage
// collection that only the exiting main thread could run, so the process
// never ends (notebooks/ci.md, 2026-12-09).
try {
  await runCommand();
} catch (err) {
  if (err instanceof Refusal || err instanceof EngineNotStarted) {
    console.error(err.message);
    process.exitCode = err instanceof Refusal ? 2 : 1;
  } else {
    console.error(err);
    process.exitCode = 1;
  }
} finally {
  // A command that ran to its end, or was refused, ends the engine's
  // process too (a server's keeps it, warm): nothing of it may hold
  // this one open.
  if (command !== "serve" && command !== "view") {
    await localEngineProcess().close();
  }
}

/**
 * `vizmode beat --draft`: the beat kept as a draft, or the draft it
 * names revised, its picture written to a file, as scene_beat with
 * "draft" does.
 */
async function runDraft(input: unknown): Promise<void> {
  const session = await open();
  const result = await session.draft(
    typeof input !== "object" || input === null
      ? input
      : {
          ...("draft" in input ? {} : { draft: true }),
          ...input,
        },
    regionOption(),
  );
  const named =
    result.draft === undefined ? "the beat" : `draft ${result.draft.id}`;
  if (result.ok) {
    const out = await outPath("draft.png");
    await fs.writeFile(out, result.png);
    console.log(
      `ok: ${named} would commit; its end is drawn in ${out}${result.outline === undefined ? "" : `; the story would be ${result.outline.join(", ")}`}`,
    );
    for (const n of result.notes ?? []) {
      console.log(`note: ${n}`);
    }
  } else {
    for (const e of result.errors) {
      console.log(`error: ${e}`);
    }
    process.exitCode = 1;
  }
  for (const w of result.warnings) {
    console.log(`warning: ${w}`);
  }
  const d = result.draft;
  if (d !== undefined) {
    console.log(
      d.unchanged === true
        ? `draft ${d.id} is as it was: its edits did not apply`
        : `kept as draft ${d.id}: vizmode beat '{"commit": "${d.id}"}' commits it`,
    );
  }
}

/**
 * `--region=x0,y0,x1,y1`: the part of the frame to draw, enlarged; the
 * "=" keeps a first number below 0 from reading as an option.
 */
function regionOption(): { region?: Region } {
  if (values.region === undefined) {
    return {};
  }
  const [x0, y0, x1, y1, ...rest] = values.region.split(",").map(Number);
  if (y1 === undefined || rest.length > 0) {
    fail(
      `--region takes x0,y0,x1,y1, such as --region=-8,0,0,4.5, not "${values.region}"`,
    );
  }
  const region: Region = [x0!, y0!, x1!, y1];
  const problem = regionProblem(region);
  if (problem !== undefined) {
    fail(problem);
  }
  return { region };
}

/**
 * Param overrides from repeated `--param name=value`. A value that is
 * neither a number nor true or false is passed on as written, so the
 * session's error can quote it.
 */
function paramOption(): { params?: Record<string, unknown> } {
  if (values.param === undefined) {
    return {};
  }
  const params: Record<string, unknown> = {};
  for (const pair of values.param) {
    const eq = pair.indexOf("=");
    if (eq <= 0) {
      fail(`--param takes name=value, not "${pair}"`);
    }
    const raw = pair.slice(eq + 1);
    const n = Number(raw);
    params[pair.slice(0, eq)] =
      raw === "true"
        ? true
        : raw === "false"
          ? false
          : raw.trim() !== "" && Number.isFinite(n)
            ? n
            : raw;
  }
  return { params };
}

/**
 * Where a picture goes: the -o path, or a file in a new temporary
 * folder. A default in the current directory left check.png files in
 * whatever folder a session happened to run the CLI from, the repo's
 * own included, so a picture nobody asked to keep goes to a temporary
 * place, and every command prints the path it wrote.
 */
async function outPath(name: string): Promise<string> {
  if (values.out !== undefined) {
    return values.out;
  }
  return path.join(await sessionTemp(sessionId), name);
}

/**
 * Progress on stderr, so stdout keeps only the result: one line
 * rewritten in place on a terminal, a line every tenth otherwise.
 */
function progressLine(): (p: VideoProgress) => void {
  let tenth = -1;
  return (p) => {
    const pct = Math.floor((100 * p.done) / Math.max(1, p.total));
    if (process.stderr.isTTY) {
      process.stderr.write(`\r\u001b[K${p.message} (${pct}%)`);
    } else if (Math.floor(pct / 10) !== tenth || p.done === p.total) {
      tenth = Math.floor(pct / 10);
      process.stderr.write(`${p.message} (${pct}%)\n`);
    }
  };
}

/** Takes the progress line away, before the result or an error. */
function clearProgress(): void {
  if (process.stderr.isTTY) {
    process.stderr.write("\r\u001b[K");
  }
}

/** `2:13` for 133 seconds. */
function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * `vizmode delete <session> --yes`: the session's folder, everything
 * in it (its record, history, narration, pictures and what the viewer
 * did), for good. A session's files are the person's own, so nothing
 * else keeps a copy; feedback Claude filed about it stays in
 * feedback.jsonl, the person's to clear. Without --yes it says what it
 * would delete and deletes nothing.
 */
async function deleteSession(
  name: string | undefined,
  yes: boolean,
): Promise<void> {
  if (name === undefined || !/^[\w-]+$/.test(name)) {
    fail(
      'usage: vizmode delete <session> --yes, with the name a "session: ..." line gives',
    );
  }
  const dir = path.join(sessionsDir(), name);
  let record: { title?: unknown; beats?: unknown };
  try {
    record = JSON.parse(
      await fs.readFile(path.join(dir, "session.json"), "utf8"),
    ) as typeof record;
  } catch {
    fail(`no session named ${name} in ${sessionsDir()}`);
  }
  const beats = Array.isArray(record.beats) ? record.beats.length : 0;
  const title =
    typeof record.title === "string" && record.title !== ""
      ? ` ("${record.title}")`
      : "";
  const what = `${name}${title}, ${beats} ${beats === 1 ? "beat" : "beats"}, at ${dir}`;
  if (!yes) {
    fail(
      `this deletes ${what}, with its narration, pictures and history, for good: add --yes. A server with it open would write it again, so end that conversation first.`,
    );
  }
  await fs.rm(dir, { recursive: true, force: true });
  // Out of its series too, the rest closing up; the series stays.
  await new FileSeries().forget(name);
  // And what was made of it elsewhere, and its name in the log.
  await forgetSession(name);
  console.log(`deleted ${what}`);
}

/** Settles a session request, or refuses with what it found wrong. */
async function orFail<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
}

/** Refuses the command: what it says is printed and it ends with code 2. */
function fail(message: string): never {
  throw new Refusal(message);
}
