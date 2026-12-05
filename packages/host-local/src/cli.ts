#!/usr/bin/env node
/**
 * The vizmode command.
 *
 *     vizmode beat <beat.json|->  [-s session]   validate and commit a beat
 *     vizmode frame [-o out.png] [--beat b2] [--step 3] [-s session]
 *     vizmode snapshot [-s session]
 *     vizmode library [name] [-s session]
 *     vizmode reset [-s session]
 *
 * Sessions live under ~/.vizmode/sessions (or $VIZMODE_HOME/sessions).
 */

import fs from "node:fs/promises";
import { parseArgs } from "node:util";
import { Session } from "@vizmode/core";
import { loadShaper } from "./fonts.ts";
import { localHost } from "./host.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    session: { type: "string", short: "s", default: "dev" },
    out: { type: "string", short: "o" },
    beat: { type: "string" },
    step: { type: "string" },
    width: { type: "string" },
    "no-speech": { type: "boolean" },
  },
});

const [command, arg] = positionals;

async function open(): Promise<Session> {
  const shaper = await loadShaper();
  const host = localHost({
    session: values.session,
    shaper,
    ...(values["no-speech"] === true ? { tts: null } : {}),
  });
  return Session.open(values.session, host);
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
    console.log(session.snapshot({ markSeen: false }));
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
  case "reset": {
    const session = await open();
    await session.reset();
    console.log(`reset ${values.session}`);
    break;
  }
  default:
    fail("usage: vizmode <beat|frame|snapshot|library|reset> [options]");
}

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}
