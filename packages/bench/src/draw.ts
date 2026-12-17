/**
 * Draws a finished story once, as its reviewers and people will see it,
 * and keeps the drawings beside its record, so a story is judged again
 * months later from the same pictures, whatever the renderer has become
 * (notebooks/bench.md, "What is recorded"):
 *
 * - review/input.json: the story's words, as the gallery's review reads
 *   them (core's reviewInput);
 * - review/NN-<kind>.png and review/pictures.json: what the reviewer is
 *   shown, in order. The poster; for each chapter a storyboard (the
 *   frame as each line begins, then its end), its six moments and its
 *   end frame; then the story's own pictures. All but the storyboard are
 *   drawReview's, as the gallery's review draws them;
 * - sheet-dark-N.png and sheet-light-N.png: every beat's end, for people
 *   (scene_film's "story" sheet), in both themes;
 * - story.html: the whole story as one page that plays with no server.
 *
 * Run in a process of its own for each story, `node draw.ts <story
 * folder>`, with VIZMODE_HOME at the story's home, so the engine and
 * resvg's memory go with it.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { ReviewInput } from "@vizmode/core";
import {
  Session,
  drawReview,
  publicContent,
  publicStory,
  resolveVoice,
  reviewInput,
} from "@vizmode/core";
import {
  FileStore,
  NullChannel,
  ResvgRasterizer,
  loadShaper,
  localHost,
  localReviewDrawing,
} from "@vizmode/host-local";
import { writePage } from "../../host-local/src/export.ts";

/** One picture the reviewer is shown, as review/pictures.json lists it. */
export interface ReviewPictureFile {
  readonly file: string;
  readonly label: string;
  readonly kind: "poster" | "end-frame" | "film" | "storyboard" | "picture";
  readonly chapter: number | null;
}

/** A line's first word as a frame's `at` names it: `l2:the`. */
export function lineStart(line: { id: string; text: string }): string | null {
  const word = line.text
    .trim()
    .split(/\s+/)[0]
    ?.toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return word === undefined || word === "" ? null : `${line.id}:${word}`;
}

async function main(dir: string): Promise<void> {
  const sessions = path.join(dir, "home", "sessions");
  const meta = JSON.parse(
    await fs.readFile(path.join(dir, "meta.json"), "utf8"),
  ) as { session: string | null };
  if (meta.session === null) {
    console.log(JSON.stringify({ drawn: 0 }));
    return;
  }
  const id = meta.session;
  const rasterizer = new ResvgRasterizer();
  const host = localHost({
    session: id,
    shaper: await loadShaper(),
    channel: new NullChannel(),
    tts: null,
    root: sessions,
  });
  const session = await Session.open(id, host);
  const form = publicStory(session.record);
  const content = publicContent(form);
  const out = path.join(dir, "review");
  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(out, { recursive: true });

  const input: ReviewInput = reviewInput(
    content,
    {
      title: form.title ?? "",
      description: form.description ?? "",
      category: form.category ?? "",
      audience: form.audience ?? "general",
      credit: null,
      license: null,
      sources: Object.values(form.sources ?? {}).map((s) => ({
        title: s.title,
        ...(s.url === undefined ? {} : { url: s.url }),
      })),
      forkedFrom: null,
      pronounce: form.pronounce ?? {},
    },
    resolveVoice(form.voice).pronunciation,
  );
  await fs.writeFile(
    path.join(out, "input.json"),
    `${JSON.stringify(input, null, 2)}\n`,
  );

  const poster = (await session.posterFrame(1280)).png;
  const drawn = await drawReview(
    content,
    poster,
    localReviewDrawing(content, rasterizer, new FileStore(id, sessions)),
  );
  // Each chapter's storyboard: the frame as each of its lines begins,
  // nine lines to a sheet, since a frame takes at most 11 moments.
  const boards = new Map<number, { png: Uint8Array; label: string }[]>();
  for (const [i, beat] of session.record.beats.entries()) {
    const tryAt = async (refs: string[]) =>
      session
        .frame({ beat: beat.id, at: refs, width: 1024, columns: 3 })
        .catch(() => null);
    const all = beat.lines
      .map(lineStart)
      .filter((a): a is string => a !== null);
    const sheets = Math.ceil(all.length / 9);
    const drawn: { png: Uint8Array; label: string }[] = [];
    for (let k = 0; k < sheets; k++) {
      const chunk = all.slice(k * 9, (k + 1) * 9);
      let still = await tryAt(chunk);
      if (still === null) {
        // A line whose first word the beat names otherwise is left out.
        const found: string[] = [];
        for (const ref of chunk) {
          if ((await tryAt([ref])) !== null) {
            found.push(ref);
          }
        }
        still = found.length === 0 ? null : await tryAt(found);
      }
      if (still !== null) {
        drawn.push({
          png: still.png,
          label: `Chapter ${i + 1}, storyboard${sheets === 1 ? "" : `, part ${k + 1} of ${sheets}`}: the frame as each line begins, then the chapter's end, in reading order${still.labels === undefined ? "" : ` (${still.labels.join("; ")})`}`,
        });
      }
    }
    boards.set(i + 1, drawn);
  }
  const pictures: ReviewPictureFile[] = [];
  const write = async (
    png: Uint8Array,
    kind: ReviewPictureFile["kind"],
    chapter: number | null,
    label: string,
  ) => {
    const file = `${String(pictures.length).padStart(2, "0")}-${kind}${chapter === null ? "" : `-${chapter}`}.png`;
    await fs.writeFile(path.join(out, file), png);
    pictures.push({ file, label, kind, chapter });
  };
  let chapter: number | null = null;
  for (const p of drawn.pictures) {
    if (p.chapter !== null && p.chapter !== chapter && p.kind !== "picture") {
      chapter = p.chapter;
      for (const board of boards.get(p.chapter) ?? []) {
        await write(board.png, "storyboard", p.chapter, board.label);
      }
    }
    await write(p.png, p.kind, p.chapter, p.label);
  }
  await fs.writeFile(
    path.join(out, "pictures.json"),
    `${JSON.stringify({ pictures, holds: drawn.holds }, null, 2)}\n`,
  );

  // For people: every beat's end, in both themes, a sheet at a time.
  for (const light of [false, true]) {
    let from: string | undefined;
    let n = 1;
    do {
      const sheet = await session.storySheet({
        columns: 4,
        width: 1600,
        ...(from === undefined ? {} : { from }),
        ...(light ? { light: true } : {}),
      });
      await fs.writeFile(
        path.join(dir, `sheet-${light ? "light" : "dark"}-${n++}.png`),
        sheet.png,
      );
      from = sheet.next;
    } while (from !== undefined);
  }
  const page = await writePage(session, path.join(dir, "story.html"));
  console.log(
    JSON.stringify({
      drawn: pictures.length,
      page: page.bytes,
      holds: drawn.holds,
    }),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (dir === undefined) {
    console.error("usage: node draw.ts <story folder>");
    process.exitCode = 2;
  } else {
    try {
      await main(path.resolve(dir));
    } catch (err) {
      console.error(err instanceof Error ? (err.stack ?? err.message) : err);
      process.exitCode = 1;
    }
  }
}
