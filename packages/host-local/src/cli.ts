#!/usr/bin/env node
/**
 * The vizmode command.
 *
 *     vizmode serve [-s session] [--port 4777] [--no-open]
 *         the stdio MCP server for Claude, with the local viewer server
 *     vizmode view [-s session] [--port 4777]
 *         serve the viewer for sessions on disk, without MCP
 *     vizmode beat <beat.json|->  [-s session]   validate and commit a beat
 *     vizmode check <beat.json|-> [-o end.png] [-s session]   validate only, and draw the end
 *     vizmode frame [-o out.png] [--beat b2] [--step 3] [-s session]
 *     vizmode snapshot [-s session]
 *     vizmode library [name] [-s session]
 *     vizmode reset [-s session]
 *     vizmode film [-o sheet.png] [--beat b2] [--fps 4] [--sequence] [-s session]
 *         a contact sheet of a beat's frames over time, to check motion
 *
 * Sessions live under ~/.vizmode/sessions (or $VIZMODE_HOME/sessions).
 */

import fs from "node:fs/promises";
import { parseArgs } from "node:util";
import { Session } from "@vizmode/core";
import { frameToSvg } from "@vizmode/scene";
import { loadShaper } from "./fonts.ts";
import { localHost } from "./host.ts";
import { serve } from "./mcp.ts";
import { LocalServer } from "./server.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    session: { type: "string", short: "s" },
    out: { type: "string", short: "o" },
    beat: { type: "string" },
    step: { type: "string" },
    width: { type: "string" },
    "no-speech": { type: "boolean" },
    fps: { type: "string" },
    sequence: { type: "boolean" },
    columns: { type: "string" },
    port: { type: "string" },
    "no-open": { type: "boolean" },
  },
});

const [command, arg] = positionals;

const sessionId = values.session ?? "dev";

async function open(): Promise<Session> {
  const shaper = await loadShaper();
  const host = localHost({
    session: sessionId,
    shaper,
    ...(values["no-speech"] === true ? { tts: null } : {}),
  });
  return Session.open(sessionId, host);
}

async function readInput(file: string): Promise<unknown> {
  const text =
    file === "-" ? await readStdin() : await fs.readFile(file, "utf8");
  return JSON.parse(text) as unknown;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

switch (command) {
  case "beat": {
    if (arg === undefined) {
      fail("usage: vizmode beat <beat.json|->");
    }
    const session = await open();
    const t0 = performance.now();
    const result = await session.submit(await readInput(arg));
    const ms = Math.round(performance.now() - t0);
    if (result.ok) {
      console.log(`ok: committed ${result.beat} in ${ms} ms`);
      for (const w of result.warnings) {
        console.log(`warning: ${w}`);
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
  case "check": {
    if (arg === undefined) {
      fail("usage: vizmode check <beat.json|-> [-o end.png]");
    }
    const session = await open();
    const result = await session.check(await readInput(arg));
    if (result.ok) {
      const out = values.out ?? "check.png";
      await fs.writeFile(out, result.png);
      console.log(`ok: the beat would commit; its end is drawn in ${out}`);
    } else {
      for (const e of result.errors) {
        console.log(`error: ${e}`);
      }
      process.exitCode = 1;
    }
    for (const w of result.warnings) {
      console.log(`warning: ${w}`);
    }
    break;
  }
  case "frame": {
    const session = await open();
    const png = await session.frame({
      ...(values.beat === undefined ? {} : { beat: values.beat }),
      ...(values.step === undefined ? {} : { step: Number(values.step) }),
      ...(values.width === undefined ? {} : { width: Number(values.width) }),
    });
    const out = values.out ?? "frame.png";
    await fs.writeFile(out, png);
    console.log(out);
    break;
  }
  case "snapshot": {
    const session = await open();
    console.log(await session.snapshot({ markSeen: false }));
    break;
  }
  case "library": {
    const session = await open();
    const v = session.record.libraries.at(-1);
    if (arg !== undefined) {
      const src = v?.sources[arg];
      if (src === undefined) {
        fail(`no component "${arg}" in the session's library`);
      }
      console.log(src);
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
    const player = session.player();
    const id = values.beat ?? player.ids().at(-1);
    const index = id === undefined ? -1 : player.index(id);
    if (index < 0) {
      fail(`no beat ${id ?? ""} to film`);
    }
    const mode = values.sequence === true ? "sequence" : "alone";
    const fps = Number(values.fps ?? 4);
    const duration = player.duration(index, mode);
    const columns = Number(values.columns ?? 6);
    const tile = 320;
    const tileH = 180;
    const times: number[] = [];
    for (let t = 0; t <= duration + 1e-9; t += 1 / fps) {
      times.push(t);
    }
    const rows = Math.ceil(times.length / columns);
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${columns * tile}" height="${rows * (tileH + 18)}">`,
      `<rect width="100%" height="100%" fill="#000"/>`,
    ];
    times.forEach((t, i) => {
      const f = player.frame(index, t, mode);
      const svg = frameToSvg(f, { width: tile })
        .replace(/^<svg [^>]*>/, "")
        .replace(/<\/svg>$/, "");
      const x = (i % columns) * tile;
      const y = Math.floor(i / columns) * (tileH + 18);
      const cap =
        f.caption === null
          ? ""
          : ` · ${f.caption.text.split(" ")[f.caption.word] ?? ""}`;
      parts.push(
        `<g transform="translate(${x},${y})">${svg}</g>`,
        `<text x="${x + 4}" y="${y + tileH + 13}" font-family="monospace" font-size="11" fill="#9aa">${t.toFixed(2)}s${escapeXml(cap)}</text>`,
      );
    });
    parts.push("</svg>");
    const out = values.out ?? "film.png";
    await fs.writeFile(out, await session.host.rasterizer.png(parts.join("")));
    console.log(
      `${out}: ${id} ${mode}, ${duration.toFixed(2)} s, ${times.length} frames`,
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
    await session.reset();
    console.log(`reset ${sessionId}`);
    break;
  }
  default:
    fail(
      "usage: vizmode <beat|check|frame|film|snapshot|library|reset> [options]",
    );
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}
